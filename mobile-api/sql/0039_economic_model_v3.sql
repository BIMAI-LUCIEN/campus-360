-- Migration 0039 : modèle économique v3 (contexte.md §27)
-- 1. Coins offerts comptés à part dans le solde : ils ne paient que des candidatures.
--    Les coins déjà distribués gardent leurs droits (bonus_coins vaut 0 pour eux).
-- 2. Rapport inclus dans le Pack Soutenance.
-- 3. Limite quotidienne du Pass Révision.
-- 4. Nombre d'usages du modèle premium par document ou candidature.
-- 5. Coût réel de chaque appel IA.
-- Idempotent : peut être exécuté plusieurs fois sans erreur.

alter table public.app_wallets
  add column if not exists bonus_coins integer not null default 0 check (bonus_coins >= 0);
-- Existait en production sans migration : une base neuve faisait échouer /account.
alter table public.app_wallets
  add column if not exists report_credits integer not null default 0;

comment on column public.app_wallets.bonus_coins is
  'Part de balance_coins offerte (inscription, connexion, partage) : utilisable pour les candidatures seulement.';
comment on column public.app_wallets.report_credits is
  'Rapports complets déjà payés par un Pack Soutenance, pas encore rédigés.';

-- Part de coins offerts dans un débit, rendue telle quelle en cas de remboursement.
alter table public.app_wallet_transactions
  add column if not exists bonus_coins integer not null default 0;

alter table public.app_ai_free_actions
  add column if not exists pass_uses integer not null default 0;

create table if not exists public.app_premium_uses (
  user_id uuid not null references public.app_users(id) on delete cascade,
  key text not null,
  uses integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

create table if not exists public.app_ai_costs (
  id bigint generated always as identity primary key,
  user_id uuid references public.app_users(id) on delete set null,
  feature text not null,
  model text not null,
  prompt_tokens integer not null default 0,
  cached_tokens integer not null default 0,
  completion_tokens integer not null default 0,
  cost_usd numeric(12, 8),
  created_at timestamptz not null default now()
);
create index if not exists app_ai_costs_created on public.app_ai_costs (created_at);

-- Tables lues et écrites par mobile-api seulement : rien par l'API publique de Supabase.
alter table public.app_premium_uses enable row level security;
alter table public.app_ai_costs enable row level security;
