import crypto from 'node:crypto';

import { DUPLICATE_THRESHOLD, PROBABLE_THRESHOLD, similarity } from './pdf-dedup';

// Publication of an analysed upload into the catalogue (Module 27), with the
// reward of a student contribution, in one transaction on one client.
// The reward is paid by batch: 50 coins once 5 published PDFs have not been
// rewarded yet. Each of them then gets its share (10 coins) in
// contribution_rewards, whose key upload_id makes a second payment impossible.
// The duplicates are looked up again here: the catalogue may have changed since
// the analysis, and documents.file_sha256 only catches identical files.

export const CONTRIBUTION_REWARD_COINS = 50; // = CONTRIBUTION_REWARD in pricing.ts (test)
export const CONTRIBUTION_REWARD_EVERY = 5; // = CONTRIBUTION_REWARD_EVERY in pricing.ts (test)

export class PublishError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'PublishError';
    this.status = status;
  }
}

type Query = (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, any>[] }>;
export type PublishClient = { query: Query };

export type PublishResult = {
  documentId: string;
  credited: boolean;
  alreadyPublished: boolean;
  contributorId: string | null;
  title: string;
  /** Published PDFs waiting for the next reward (0 when it has just been paid). */
  pending: number;
};

const str = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

// Closest catalogue document by text, whatever its file.
const closestDocument = async (client: PublishClient, upload: Record<string, any>) => {
  if (!upload.text_fingerprint && !upload.minhash) return null;
  const { rows } = await client.query(
    `select id, title, text_fingerprint, minhash from public.documents
      where status <> 'archived' and (text_fingerprint = $1 or minhash is not null)`,
    [upload.text_fingerprint ?? null],
  );
  let best: { id: string; title: string; score: number } | null = null;
  for (const row of rows) {
    const same = upload.text_fingerprint && row.text_fingerprint === upload.text_fingerprint;
    const score = same ? 1 : upload.minhash && row.minhash ? similarity(upload.minhash.map(Number), row.minhash.map(Number)) : 0;
    if (!best || score > best.score) best = { id: String(row.id), title: String(row.title ?? ''), score };
  }
  return best;
};

// Pays the batch when it is complete. The student's row is locked: two PDFs
// published at the same time cannot both miss, or both pay, the fifth one.
// "no key": a plain "for update" deadlocks with the documents.contributor_id check.
const rewardStudent = async (client: PublishClient, userId: string, uploadId: string) => {
  await client.query('select id from public.app_users where id = $1 for no key update', [userId]);
  const { rows } = await client.query(
    `select u.id from public.pdf_uploads u
      where u.uploader_id = $1 and u.source = 'student' and u.status = 'published'
        and not exists (select 1 from public.contribution_rewards r where r.upload_id = u.id)
      order by u.reviewed_at, u.id`,
    [userId],
  );
  if (rows.length < CONTRIBUTION_REWARD_EVERY) return { credited: false, pending: rows.length };

  const batch = rows.slice(0, CONTRIBUTION_REWARD_EVERY).map((row) => row.id);
  await client.query(
    `insert into public.contribution_rewards (upload_id, user_id, amount_coins)
     select id, $2, $3 from unnest($1::uuid[]) as id`,
    [batch, userId, CONTRIBUTION_REWARD_COINS / CONTRIBUTION_REWARD_EVERY],
  );
  await client.query(
    `insert into public.app_wallets (user_id, balance_coins) values ($1, $2)
     on conflict (user_id) do update set balance_coins = public.app_wallets.balance_coins + excluded.balance_coins, updated_at = now()`,
    [userId, CONTRIBUTION_REWARD_COINS],
  );
  await client.query(
    `insert into public.app_wallet_transactions (user_id, type, amount_coins, reference_id, status, note)
     values ($1, 'contribution_reward', $2, $3, 'success', $4)`,
    [userId, CONTRIBUTION_REWARD_COINS, `contribution:${uploadId}`, `${CONTRIBUTION_REWARD_EVERY} PDF publiés`],
  );
  return { credited: true, pending: rows.length - CONTRIBUTION_REWARD_EVERY };
};

const formatSize = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;

export const publishUpload = async (
  client: PublishClient,
  options: { uploadId: string; adminAppUserId: string; force?: boolean },
): Promise<PublishResult> => {
  await client.query('begin');
  try {
    const { rows } = await client.query('select * from public.pdf_uploads where id = $1 for update', [options.uploadId]);
    const upload = rows[0];
    if (!upload) throw new PublishError('Envoi introuvable.', 404);
    const sheet = (upload.ai_sheet ?? {}) as Record<string, unknown>;
    const title = str(sheet.title, 200) || upload.original_name;

    if (upload.status === 'published') {
      await client.query('commit');
      return { documentId: upload.document_id, credited: false, alreadyPublished: true, contributorId: null, title, pending: 0 };
    }
    if (!['ready', 'pending_review', 'probable_duplicate'].includes(upload.status)) {
      throw new PublishError('Cet envoi ne peut pas être publié.', 409);
    }
    if (!upload.storage_url) throw new PublishError("Le fichier de cet envoi n'est pas stocké.", 409);
    const student = upload.source === 'student';

    const closest = await closestDocument(client, upload);
    if (closest && closest.score > DUPLICATE_THRESHOLD) {
      await client.query(
        `update public.pdf_uploads set status = 'duplicate', reject_reason = 'Ce PDF existe déjà dans le catalogue.',
                duplicate_of_document = $2, similarity = $3, updated_at = now() where id = $1`,
        [options.uploadId, closest.id, closest.score],
      );
      await client.query('commit');
      throw new PublishError(`Ce PDF existe déjà dans le catalogue : « ${closest.title} ».`, 409);
    }
    if (closest && closest.score >= PROBABLE_THRESHOLD && upload.status !== 'probable_duplicate') {
      // New since the analysis: the admin has not seen it, even when forcing.
      await client.query(
        `update public.pdf_uploads set status = 'probable_duplicate', duplicate_of_document = $2, similarity = $3,
                updated_at = now() where id = $1`,
        [options.uploadId, closest.id, closest.score],
      );
      await client.query('commit');
      throw new PublishError(`Ce PDF ressemble à « ${closest.title} ». Comparez les deux avant de publier.`, 409);
    }
    const needsConfirmation =
      upload.status === 'probable_duplicate' ||
      upload.copyright_flag ||
      upload.personal_data_flag ||
      (student && sheet.value !== undefined && sheet.value !== 'forte');
    if (needsConfirmation && !options.force) throw new PublishError('Confirmation explicite requise.', 409);

    const documentId = `pdf_${crypto.randomBytes(9).toString('hex')}`;
    const keywords = Array.isArray(sheet.keywords) ? sheet.keywords.filter((k) => typeof k === 'string').slice(0, 8) : [];
    const kind = str(sheet.kind, 20) || 'autre';
    await client.query('savepoint doc');
    try {
      await client.query(
        `insert into public.documents
           (id, title, description, university, faculty, subject, level, academic_year, price_coins, page_count,
            file_path, preview_path, file_size, status, ai_summary, ai_tags, kind, always_free,
            file_sha256, text_fingerprint, minhash, source, contributor_id, updated_at)
         values ($1,$2,$3,$4,'',$5,$6,$7,0,$8,$9,$9,$10,'published',$11,$12::jsonb,$13,$14,$15,$16,$17,$18,$19,now())`,
        [
          documentId,
          title,
          str(sheet.summary, 800) || title,
          str(sheet.school, 160),
          str(sheet.subject, 120),
          str(sheet.level, 80),
          str(sheet.year, 9),
          Math.max(1, Number(upload.page_count) || 1),
          upload.storage_url,
          formatSize(Number(upload.file_size) || 0),
          str(sheet.summary, 800),
          JSON.stringify(keywords),
          kind,
          student, // D27.6 : un PDF partagé par un étudiant reste gratuit.
          upload.file_sha256,
          upload.text_fingerprint,
          upload.minhash,
          upload.source,
          student ? upload.uploader_id : null,
        ],
      );
    } catch (error) {
      if ((error as { code?: string }).code !== '23505') throw error;
      await client.query('rollback to savepoint doc');
      await client.query(
        `update public.pdf_uploads set status = 'duplicate', reject_reason = 'Ce PDF existe déjà dans le catalogue.',
                updated_at = now() where id = $1`,
        [options.uploadId],
      );
      await client.query('commit');
      throw new PublishError('Ce PDF existe déjà dans le catalogue.', 409);
    }

    await client.query(
      `update public.pdf_uploads set status = 'published', document_id = $2,
              reviewed_by = $3, reviewed_at = now(), updated_at = now() where id = $1`,
      [options.uploadId, documentId, options.adminAppUserId],
    );
    const { credited, pending } = student
      ? await rewardStudent(client, upload.uploader_id, options.uploadId)
      : { credited: false, pending: 0 };
    await client.query('commit');
    return { documentId, credited, alreadyPublished: false, contributorId: student ? upload.uploader_id : null, title, pending };
  } catch (error) {
    if (!(error instanceof PublishError && error.status === 409 && /existe déjà|ressemble à/.test(error.message))) {
      await client.query('rollback').catch(() => undefined);
    }
    throw error;
  }
};

export const rejectUpload = async (client: PublishClient, options: { uploadId: string; adminAppUserId: string; reason: string }) => {
  const reason = options.reason.trim();
  if (reason.length < 3 || reason.length > 300) throw new PublishError('Indiquez une raison (3 à 300 caractères).', 400);
  const { rows } = await client.query(
    `update public.pdf_uploads set status = 'rejected', reject_reason = $2, reviewed_by = $3, reviewed_at = now(), updated_at = now()
      where id = $1 and status in ('analyzing', 'ready', 'pending_review', 'probable_duplicate') returning id`,
    [options.uploadId, reason, options.adminAppUserId],
  );
  if (!rows.length) throw new PublishError('Cet envoi ne peut pas être refusé.', 409);
};
