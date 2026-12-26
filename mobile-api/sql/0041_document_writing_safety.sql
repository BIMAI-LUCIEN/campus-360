-- Migration 0041 : texte protégé pendant la rédaction (plan.md, module 43)
-- 1. app_document_section_versions : ancien texte d'une section, gardé avant un remplacement par l'IA
--    ou une restauration (10 par section, nettoyage fait par lib/section-versions-core.ts).
-- 2. app_documents.writing_job : rédaction en cours (sections prévues, faites, en échec, signe de vie).
-- 3. app_documents.origin_key : identifiant de création, pour ne jamais créer deux fois le même document.
-- 4. app_document_sections.later_part : chapitre de la partie payante, même renommé ou déplacé.
-- Idempotent : peut être exécuté plusieurs fois sans erreur.

create table if not exists public.app_document_section_versions (
  id bigint generated always as identity primary key,
  section_id uuid not null references public.app_document_sections(id) on delete cascade,
  content_html text not null,
  reason text not null check (reason in ('ai_replace', 'ai_edit', 'restore')),
  created_at timestamptz not null default now()
);

create index if not exists app_document_section_versions_section_idx
  on public.app_document_section_versions (section_id, id desc);

alter table public.app_documents add column if not exists writing_job jsonb;
alter table public.app_documents add column if not exists origin_key text;

alter table public.app_document_sections add column if not exists later_part boolean not null default false;

create unique index if not exists app_documents_origin_key_idx
  on public.app_documents (user_id, origin_key) where origin_key is not null;

-- Table lue et écrite par mobile-api seulement : rien par l'API publique de Supabase.
alter table public.app_document_section_versions enable row level security;
