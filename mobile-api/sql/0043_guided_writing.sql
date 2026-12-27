-- Migration 0043 : rédaction guidée par le plan (plan.md, module 46)
-- 1. app_documents : longueur visée, filière écrite par l'étudiant, style de citation, plan détaillé
--    et date de validation. Tout est vide sur un document existant : il garde son fonctionnement.
-- 2. app_document_sections : sous-parties du plan validé et pages visées.
-- 3. app_document_references : ouvrages du document (source, Crossref ou saisie à la main).
-- 4. filières : quatre de plus, et « autre » (son nom est dans custom_field).
-- Idempotent : peut être exécuté plusieurs fois sans erreur.

alter table public.app_documents add column if not exists target_pages smallint;
alter table public.app_documents add column if not exists custom_field text;
alter table public.app_documents add column if not exists citation_style text;
alter table public.app_documents add column if not exists writing_plan jsonb;
alter table public.app_documents add column if not exists plan_validated_at timestamptz;

alter table public.app_documents drop constraint if exists app_documents_field_check;
alter table public.app_documents add constraint app_documents_field_check
  check (field is null or field in (
    'informatique', 'gestion', 'marketing', 'btp', 'droit',
    'sante', 'agronomie', 'education', 'genie_electrique', 'autre'));

alter table public.app_documents drop constraint if exists app_documents_target_pages_check;
alter table public.app_documents add constraint app_documents_target_pages_check
  check (target_pages is null or target_pages between 1 and 240);

alter table public.app_documents drop constraint if exists app_documents_custom_field_check;
alter table public.app_documents add constraint app_documents_custom_field_check
  check (custom_field is null or char_length(custom_field) between 2 and 80);

alter table public.app_documents drop constraint if exists app_documents_citation_style_check;
alter table public.app_documents add constraint app_documents_citation_style_check
  check (citation_style is null or citation_style in ('apa', 'ieee'));

alter table public.app_document_sections add column if not exists subparts jsonb;
alter table public.app_document_sections add column if not exists target_pages numeric(5, 1);

create table if not exists public.app_document_references (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.app_documents(id) on delete cascade,
  -- The source it was read in. Removing the source keeps the reference.
  file_id uuid references public.app_document_files(id) on delete set null,
  origin text not null check (origin in ('source', 'crossref', 'manual')),
  authors text[] not null default '{}',
  year text,
  title text not null check (char_length(title) between 1 and 500),
  container text,
  publisher text,
  doi text,
  url text,
  -- What the AI may attribute to a work found with Crossref: its title and this summary.
  abstract text,
  -- Corrected by the student: a new reading of the source never replaces it.
  edited boolean not null default false,
  verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists app_document_references_document_idx
  on public.app_document_references (document_id, created_at);
create unique index if not exists app_document_references_file_uidx
  on public.app_document_references (document_id, file_id) where file_id is not null;
create unique index if not exists app_document_references_doi_uidx
  on public.app_document_references (document_id, lower(doi)) where doi is not null;
create index if not exists app_document_references_file_idx
  on public.app_document_references (file_id) where file_id is not null;

-- Table lue et écrite par mobile-api seulement : rien par l'API publique de Supabase.
alter table public.app_document_references enable row level security;
