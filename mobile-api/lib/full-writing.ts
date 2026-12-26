// AI writing of a whole document: which sections, in which order, and the state kept in
// app_documents.writing_job. Every section is saved as soon as it is ready, and only over
// an empty one, so a failure or a restart never costs the text already there.
// Pure rules and SQL on the caller's client; no imports, for tests.

type Client = { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> };
type Section = { id: string; title: string; content_html?: string | null };

export type WritingJob = {
  id: string;
  state: 'running' | 'done' | 'partial' | 'failed';
  scope: 'first_part' | 'full';
  planned: { id: string; title: string }[];
  done: string[];
  failed: string[];
  /** Last sign of life. */
  beat: string;
  /** The discussion the text is written from, for a relaunch. Never sent to the app. */
  messages?: { role: 'user' | 'assistant' | 'system'; content: string }[];
};

export const STALE_AFTER_MS = 5 * 60_000;

const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

/** Built by the app and the export: never sent to the AI. */
export const isAutomaticPage = (title: string): boolean =>
  /^(page de garde|sommaire|table des matieres)$/.test(fold(title));
export const isAbstract = (title: string): boolean => /^abstract\b/.test(fold(title));
/** Résumé and Abstract: written last, from the text that is really there. */
export const isSummary = (title: string): boolean => /^resume\b/.test(fold(title)) || isAbstract(title);

export const writingOrder = <T extends Section>(sections: T[]): { body: T[]; summaries: T[] } => ({
  body: sections.filter((s) => !isAutomaticPage(s.title) && !isSummary(s.title)),
  summaries: sections.filter((s) => isSummary(s.title)),
});

export const summaryRules = (title: string): string =>
  isAbstract(title)
    ? 'This section is the Abstract: write it in English, 150 to 250 words, one or two paragraphs, then « Keywords: » with 4 to 6 keywords. It sums up the text of the document given below and adds no fact.'
    : isSummary(title)
      ? 'Cette section est le résumé : 150 à 250 mots, un ou deux paragraphes, puis « Mots-clés : » avec 4 à 6 mots-clés. Elle résume le texte du document donné ci-dessous et n’ajoute aucun fait.'
      : '';

const blank = (html: string | null | undefined) =>
  !/<(img|table|figure)\b/i.test(html ?? '') && !(html ?? '').replace(/<[^>]*>|&nbsp;/g, '').trim();

const isStale = (job: WritingJob, now: number) => job.state === 'running' && now - Date.parse(job.beat) > STALE_AFTER_MS;

/** Sections already paid (or offered) that the AI still owes. */
export const owedSections = (job: WritingJob | null | undefined, now = Date.now()): string[] => {
  if (!job) return [];
  if (job.state === 'partial') return job.failed;
  return isStale(job, now) ? job.planned.map((s) => s.id).filter((id) => !job.done.includes(id)) : [];
};

/** What the app shows. */
export const jobView = (job: WritingJob | null | undefined, now = Date.now()) => {
  if (!job) return null;
  const owed = owedSections(job, now);
  return {
    id: job.id,
    state: isStale(job, now) ? ('interrupted' as const) : job.state,
    scope: job.scope,
    total: job.planned.length,
    done: job.done.length,
    owed: job.planned.filter((s) => owed.includes(s.id)),
  };
};

/** Takes the document for one writing. False when another one is alive. */
export const startJobOn = async (client: Client, documentId: string, job: WritingJob, now = Date.now()): Promise<boolean> => {
  const taken = await client.query(
    `update public.app_documents set writing_job = $2::jsonb
      where id = $1 and (writing_job is null or writing_job->>'state' <> 'running' or writing_job->>'beat' < $3)
      returning id`,
    [documentId, JSON.stringify(job), new Date(now - STALE_AFTER_MS).toISOString()],
  );
  return Boolean(taken.rows[0]);
};

/** Writes the state, unless another writing took the document since. */
export const saveJobOn = async (client: Client, documentId: string, jobId: string, job: WritingJob | null): Promise<void> => {
  await client.query(
    `update public.app_documents set writing_job = $3::jsonb where id = $1 and writing_job->>'id' = $2`,
    [documentId, jobId, job ? JSON.stringify(job) : null],
  );
};

/** Saves an AI text over an empty section. False: the student wrote there meanwhile, their text stays. */
export const saveIfEmptyOn = async (client: Client, documentId: string, sectionId: string, html: string): Promise<boolean> => {
  const current = await client.query(
    'select content_html from public.app_document_sections where id = $1 and document_id = $2 for update',
    [sectionId, documentId],
  );
  if (!current.rows[0] || !blank(current.rows[0].content_html)) return false;
  await client.query('update public.app_document_sections set content_html = $1, updated_at = now() where id = $2', [html, sectionId]);
  return true;
};

/** The cover as the student filled it; the AI only completes the empty fields. */
export const mergeCover = (current: Record<string, unknown> | null | undefined, found: Record<string, string>): Record<string, unknown> => {
  const merged: Record<string, unknown> = { ...found };
  for (const [key, value] of Object.entries(current ?? {})) {
    if (typeof value !== 'string' || value.trim()) merged[key] = value;
  }
  return merged;
};

/**
 * Writes the sections one after the other (`concurrency` at a time), the summaries last.
 * `write` returns the HTML; `save` stores it. One failure does not stop the others.
 */
export const writeSections = async <T extends Section>(input: {
  sections: T[];
  concurrency: number;
  write: (section: T) => Promise<string>;
  save: (section: T, html: string) => Promise<void>;
  onProgress: (progress: { done: string[]; failed: string[] }) => void;
}): Promise<{ done: string[]; failed: string[]; error: unknown }> => {
  const done: string[] = [];
  const failed: string[] = [];
  let error: unknown = null;
  const { body, summaries } = writingOrder(input.sections);
  for (const group of [body, summaries]) {
    let next = 0;
    await Promise.all(
      Array.from({ length: Math.min(input.concurrency, group.length) }, async () => {
        while (next < group.length) {
          const section = group[next++];
          try {
            await input.save(section, await input.write(section));
            done.push(section.id);
          } catch (e) {
            error = error ?? e;
            failed.push(section.id);
          }
          input.onProgress({ done: [...done], failed: [...failed] });
        }
      }),
    );
  }
  return { done, failed, error };
};
