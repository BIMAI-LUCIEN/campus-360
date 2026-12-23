-- Migration 0040 : rappels quotidiens (contexte-code.md, module 42)
-- 1. app_daily_visits : un jour d'ouverture par étudiant (heure de Douala), pour la série de jours.
--    Les coins du jour ne suffisent pas : ils s'arrêtent à 300 par mois.
-- 2. app_reminders : rappel réservé avant l'envoi, un seul par étudiant, jour et créneau.
-- 3. app_users.reminders_enabled : interrupteur « Rappels quotidiens » de l'app.
-- Idempotent : peut être exécuté plusieurs fois sans erreur.

create table if not exists public.app_daily_visits (
  user_id uuid not null references public.app_users(id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);

create table if not exists public.app_reminders (
  user_id uuid not null references public.app_users(id) on delete cascade,
  day date not null,
  slot text not null check (slot in ('midday', 'evening')),
  message_key text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, day, slot)
);

alter table public.app_users
  add column if not exists reminders_enabled boolean not null default true;

-- Tables lues et écrites par mobile-api seulement : rien par l'API publique de Supabase.
alter table public.app_daily_visits enable row level security;
alter table public.app_reminders enable row level security;
