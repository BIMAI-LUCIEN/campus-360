-- Migration 0037 : lien de partage personnel et visites
-- Les 50 coins du partage sont crédités quand quelqu'un d'autre ouvre le lien de l'étudiant,
-- plus quand la feuille de partage se ferme (Android ne dit pas si le message est parti).
-- Aucune adresse IP en clair : empreintes HMAC, effacées après 30 jours (mobile-api/lib/share-core.ts).
-- Idempotent : peut être exécuté plusieurs fois sans erreur.

create table if not exists public.app_share_links (
  user_id uuid primary key references public.app_users(id) on delete cascade,
  code text not null unique,
  owner_ip_hash text,
  created_at timestamptz not null default now()
);

create table if not exists public.app_share_visits (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.app_users(id) on delete cascade,
  visitor_hash text not null,
  ip_hash text not null,
  created_at timestamptz not null default now()
);

create index if not exists app_share_visits_user_created
  on public.app_share_visits (user_id, created_at);

-- Tables lues et écrites par mobile-api seulement : rien par l'API publique de Supabase.
create index if not exists app_share_visits_created on public.app_share_visits (created_at);

alter table public.app_share_links enable row level security;
alter table public.app_share_visits enable row level security;
