-- Migration 0042 : texte des PDF et « Mes cours » (plan.md, module 45)
-- 1. app_courses : PDF privés d'un étudiant (fichier sur le disque du VPS, jamais public).
-- 2. app_pdf_texts : un texte par PDF, du catalogue ou de Mes cours, jamais les deux.
--    source_path garde l'adresse du fichier lu : si l'admin remplace le fichier, le texte est à relire.
-- 3. app_pdf_text_pages : le texte page par page, avec l'index de recherche français.
-- 4. app_pdf_study : notes de chaque partie d'un cours long, résumé, plan et quiz préparés.
-- 5. app_document_files : un PDF du catalogue ou de Mes cours peut servir de source, une seule fois par document.
-- Idempotent : peut être exécuté plusieurs fois sans erreur.

create table if not exists public.app_courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  title text not null,
  original_name text not null default '',
  storage_key text not null,
  bytes bigint not null default 0,
  page_count integer not null default 0,
  file_sha256 text not null,
  text_fingerprint text,
  minhash integer[],
  -- Contribution créée quand l'étudiant propose ce cours au catalogue.
  upload_id uuid references public.pdf_uploads(id) on delete set null,
  -- Proposition en cours : deux appuis en même temps ne font qu'une contribution.
  proposing_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Le même fichier importé deux fois reste un seul cours.
create unique index if not exists app_courses_user_sha_uidx on public.app_courses (user_id, file_sha256);

create table if not exists public.app_pdf_texts (
  id uuid primary key default gen_random_uuid(),
  document_id text references public.documents(id) on delete cascade,
  course_id uuid references public.app_courses(id) on delete cascade,
  source_path text not null,
  status text not null default 'reading' check (status in ('reading', 'ready', 'scan', 'failed')),
  method text not null default 'text' check (method in ('text', 'image')),
  page_count integer not null default 0,
  pages_read integer not null default 0,
  error text check (error in ('protected', 'damaged', 'download')),
  -- Début de la lecture en cours : passé un délai, une lecture coupée peut être reprise.
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint app_pdf_texts_one_owner_check check (num_nonnulls(document_id, course_id) = 1)
);

create unique index if not exists app_pdf_texts_document_uidx on public.app_pdf_texts (document_id) where document_id is not null;
create unique index if not exists app_pdf_texts_course_uidx on public.app_pdf_texts (course_id) where course_id is not null;

create table if not exists public.app_pdf_text_pages (
  text_id uuid not null references public.app_pdf_texts(id) on delete cascade,
  page integer not null check (page >= 1),
  status text not null default 'readable' check (status in ('readable', 'unreadable')),
  content text not null default '',
  -- Sans accents, comme la question (lib/pdf-search.ts) : « integrale » trouve « intégrale ».
  tsv tsvector generated always as (
    to_tsvector('french', translate(lower(content), 'àâäáãéèêëíìîïóòôöõúùûüçñ’', 'aaaaaeeeeiiiiooooouuuucn'''))
  ) stored,
  primary key (text_id, page)
);

create index if not exists app_pdf_text_pages_tsv_idx on public.app_pdf_text_pages using gin (tsv);

create table if not exists public.app_pdf_study (
  text_id uuid not null references public.app_pdf_texts(id) on delete cascade,
  kind text not null check (kind in ('notes', 'summary', 'plan', 'quiz')),
  -- Numéro de la partie du cours pour les notes, 0 pour le reste.
  part integer not null default 0,
  content jsonb not null,
  created_at timestamptz not null default now(),
  primary key (text_id, kind, part)
);

alter table public.app_document_files
  add column if not exists catalogue_id text references public.documents(id) on delete set null,
  add column if not exists course_id uuid references public.app_courses(id) on delete set null;

alter table public.app_document_files drop constraint if exists app_document_files_origin_check;
alter table public.app_document_files add constraint app_document_files_origin_check
  check (origin in ('upload', 'url', 'text', 'catalogue', 'course'));

create unique index if not exists app_document_files_catalogue_uidx
  on public.app_document_files (document_id, catalogue_id) where catalogue_id is not null;
create unique index if not exists app_document_files_course_uidx
  on public.app_document_files (document_id, course_id) where course_id is not null;

-- Tables lues et écrites par mobile-api seulement : sans politique, rien ne sort par
-- l'API publique de Supabase (le texte des cours privés y serait lisible).
alter table public.app_courses enable row level security;
alter table public.app_pdf_texts enable row level security;
alter table public.app_pdf_text_pages enable row level security;
alter table public.app_pdf_study enable row level security;
