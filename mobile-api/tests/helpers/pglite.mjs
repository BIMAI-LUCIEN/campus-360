// A throwaway Postgres in memory, when @electric-sql/pglite is at hand (PGLITE=path of
// its dist/index.js, or installed). Without it the database tests are skipped.
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const found = await import(process.env.PGLITE ? pathToFileURL(process.env.PGLITE).href : '@electric-sql/pglite').catch(() => null);
export const skip = found ? false : 'PGlite absent (variable PGLITE)';

export const U = '00000000-0000-4000-8000-000000000001';
export const D = '00000000-0000-4000-8000-0000000000d1';
export const S = (n) => `00000000-0000-4000-8000-00000000000${n}`;

export const openDb = async (fs, sections = 1) => {
  const db = new found.PGlite();
  await db.exec(`create table app_documents (id uuid primary key, user_id uuid not null, title text, cover_data jsonb);
    create table app_document_sections (id uuid primary key, document_id uuid references app_documents(id) on delete cascade, title text, content_html text, updated_at timestamptz);
    insert into app_documents values ('${D}', '${U}', 'Rapport', '{}');`);
  for (let i = 1; i <= sections; i += 1) await db.query('insert into app_document_sections values ($1, $2, $3, $4)', [S(i), D, `Section ${i}`, '']);
  const sql = fs.readFileSync('sql/0041_document_writing_safety.sql', 'utf8');
  await db.exec(sql);
  await db.exec(sql);
  return db;
};

export const A = '00000000-0000-4000-8000-0000000000a1';
export const B = '00000000-0000-4000-8000-0000000000b1';

// The real schema: every migration of sql/ in order, on two accounts (A and B). Playing
// them takes seconds: the result is kept in the temp folder, under a key made of their content.
export const openFullDb = async (fs) => {
  const files = fs.readdirSync('sql').filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();
  const scripts = files.map((file) => fs.readFileSync(`sql/${file}`, 'utf8'));
  const key = createHash('sha256').update(JSON.stringify([process.env.PGLITE ?? '', files, scripts])).digest('hex').slice(0, 16);
  const cache = path.join(os.tmpdir(), `campus360-schema-${key}.tar`);
  let db;
  if (fs.existsSync(cache)) {
    db = await found.PGlite.create({ loadDataDir: new Blob([fs.readFileSync(cache)]) });
  } else {
    db = new found.PGlite();
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create table public.schema_migrations (name text primary key, checksum text, applied_at timestamptz default now());`);
    for (const [i, file] of files.entries()) {
      try {
        // gen_random_uuid() is built in: the extension PGlite does not have is not needed.
        await db.exec(scripts[i].replace(/create extension[^;]*pgcrypto[^;]*;/gi, ''));
      } catch (error) {
        throw new Error(`${file}: ${error.message}`);
      }
    }
    const dump = await db.dumpDataDir('none');
    // Written aside then renamed: a test file running at the same time never reads half of it.
    fs.writeFileSync(`${cache}.${process.pid}`, Buffer.from(await dump.arrayBuffer()));
    fs.renameSync(`${cache}.${process.pid}`, cache);
  }
  for (const [id, mail] of [[A, 'a@example.com'], [B, 'b@example.com']]) {
    await db.query('insert into public.app_users (id, email, better_auth_user_id) values ($1, $2, $2)', [id, mail]);
  }
  return db;
};

export const addCatalogPdf = (db, id, filePath, title = 'Cours') =>
  db.query(
    `insert into public.documents (id, title, description, university, faculty, subject, level, academic_year, file_path, status)
     values ($1, $2, '', '', '', '', '', '', $3, 'published')`,
    [id, title, filePath],
  );

export const addCourse = async (db, userId, sha, title = 'Mon cours') =>
  (await db.query(
    `insert into public.app_courses (user_id, title, storage_key, file_sha256) values ($1, $2, $3, $4) returning id`,
    [userId, title, `${userId}/${sha}.pdf`, sha],
  )).rows[0].id;

// PGlite has one connection: transactions wait for each other, as `connect` of a pool of one.
export const asPool = (db) => {
  let last = Promise.resolve();
  return {
    query: (sql, params) => db.query(sql, params),
    connect: async () => {
      let release;
      const previous = last;
      last = new Promise((done) => { release = done; });
      await previous;
      return { query: (sql, params) => db.query(sql, params), release };
    },
  };
};
