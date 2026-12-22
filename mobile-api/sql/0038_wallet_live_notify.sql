-- Migration 0038 : solde et recharge en temps réel
-- Chaque changement de solde ou de statut de transaction prévient mobile-api (LISTEN wallet_changed),
-- quel que soit l'auteur de l'écriture (webhook SasPay, bonus, achat, admin).
-- La charge utile ne contient que l'identifiant de l'utilisateur : le serveur relit le solde.
-- Idempotent : peut être exécuté plusieurs fois sans erreur.

create or replace function public.notify_wallet_changed() returns trigger
language plpgsql as $$
begin
  perform pg_notify('wallet_changed', new.user_id::text);
  return new;
end;
$$;

drop trigger if exists app_wallets_live_insert on public.app_wallets;
create trigger app_wallets_live_insert
  after insert on public.app_wallets
  for each row execute function public.notify_wallet_changed();

drop trigger if exists app_wallets_live_update on public.app_wallets;
create trigger app_wallets_live_update
  after update of balance_coins on public.app_wallets
  for each row when (old.balance_coins is distinct from new.balance_coins)
  execute function public.notify_wallet_changed();

drop trigger if exists app_wallet_transactions_live_status on public.app_wallet_transactions;
create trigger app_wallet_transactions_live_status
  after update of status on public.app_wallet_transactions
  for each row when (old.status is distinct from new.status)
  execute function public.notify_wallet_changed();
