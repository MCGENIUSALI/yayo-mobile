-- Makuta : versements vers un portefeuille Mobile Money (opération btoc, « Business to Customer »).
-- Deux usages, une seule table (rôle service seulement, jamais lue par l'app) :
--   · withdrawal : retrait des gains d'affiliation (même rôle que pawapay-payout) ;
--   · refund     : remboursement d'une commande annulée (D18) ou d'un litige tranché « remboursement ».
--     Makuta n'a pas d'API de remboursement : on reverse le montant au numéro qui a payé.
-- id = thirdPartyReference envoyé à Makuta (un deuxième envoi de la même ligne est reconnu) ;
-- makuta_id = l'id que Makuta renvoie. Rien ne bouge tant que payment_provider vaut 'pawapay'.

create table public.makuta_payouts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('withdrawal', 'refund')),
  withdrawal_id uuid unique references public.affiliate_withdrawals (id) on delete cascade,
  order_id uuid unique references public.orders (id) on delete cascade,
  operator text not null,
  phone text not null,
  amount numeric not null check (amount > 0),
  currency text not null default 'CDF',
  -- queued → accepted → completed | failed ; rejected = refusé par Makuta (YA YO regarde) ;
  -- review = versé avec un autre montant (l'argent a bougé).
  status text not null default 'queued' check (status in ('queued', 'accepted', 'completed', 'failed', 'rejected', 'review')),
  makuta_id text unique,
  failure_code text,
  message text,
  tries int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint makuta_payouts_one_target check (
    (kind = 'withdrawal' and withdrawal_id is not null and order_id is null)
    or (kind = 'refund' and order_id is not null and withdrawal_id is null))
);
create index makuta_payouts_open on public.makuta_payouts (status, updated_at) where status in ('queued', 'accepted');
alter table public.makuta_payouts enable row level security;
revoke all on public.makuta_payouts from public, anon, authenticated;
grant all on public.makuta_payouts to service_role;

/** Une commande payée en ligne qui passe en « refunded » est toujours marquée « remboursement envoyé » (D19). */
create or replace function public.mark_refund_sent() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.payment = 'refunded' and old.payment is distinct from 'refunded' and new.method <> 'cash' and new.refund is null then
    new.refund := 'sent';
  end if;
  return new;
end $$;
create trigger orders_mark_refund_sent before update of payment on public.orders
  for each row execute function public.mark_refund_sent();

/**
 * Remboursement mis en file sur le paiement Makuta réussi de cette commande : même numéro,
 * même opérateur, même devise. Montant = part payée en Mobile Money (total - gains utilisés ;
 * les gains reviennent déjà dans le solde, trigger return_credit_on_refund).
 * Payée par pawaPay (avant le passage à Makuta) : rien ici, YA YO rembourse à la main.
 */
create or replace function public.queue_makuta_refund() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t public.makuta_transactions; due numeric := new.total - new.credit_used;
begin
  if not (new.payment = 'refunded' and old.payment is distinct from 'refunded' and new.method = 'mobile_money' and due > 0) then
    return new;
  end if;
  select * into t from public.makuta_transactions
    where checkout_id = new.checkout_id and status = 'completed'
    order by attempt desc limit 1;
  if t.id is null then
    perform public.log_event(new.id, null, 'system', 'refund.manual', 'NO_MAKUTA_PAYMENT');
    return new;
  end if;
  insert into public.makuta_payouts (kind, order_id, operator, phone, amount, currency)
  values ('refund', new.id, t.operator, t.phone, least(due, t.amount), t.currency)
  on conflict (order_id) do nothing;
  perform public.log_event(new.id, null, 'system', 'refund.queued');
  return new;
end $$;
create trigger orders_queue_makuta_refund after update of payment on public.orders
  for each row execute function public.queue_makuta_refund();

/** Remboursements à envoyer (fonction makuta-refund), les plus anciens d'abord. */
create or replace function public.makuta_refunds_due(p_limit int default 20)
returns setof public.makuta_payouts
language sql stable security definer set search_path = '' as $$
  select * from public.makuta_payouts
  where kind = 'refund' and status = 'queued'
  order by created_at limit greatest(p_limit, 1)
$$;

/** Versements envoyés sans rappel depuis 3 minutes : statut à relire chez Makuta. */
create or replace function public.makuta_payouts_to_check(p_limit int default 20)
returns setof public.makuta_payouts
language sql stable security definer set search_path = '' as $$
  select * from public.makuta_payouts
  where status = 'accepted' and makuta_id is not null and updated_at < now() - interval '3 minutes'
  order by updated_at limit greatest(p_limit, 1)
$$;

revoke execute on function public.mark_refund_sent(), public.queue_makuta_refund(),
  public.makuta_refunds_due(int), public.makuta_payouts_to_check(int) from public, anon, authenticated;
grant execute on function public.makuta_refunds_due(int), public.makuta_payouts_to_check(int) to service_role;
