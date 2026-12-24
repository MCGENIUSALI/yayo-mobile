-- Remboursements Mobile Money automatiques (pawaPay, API v2 /v2/refunds).
--
-- Avant : une commande annulée (D18) ou un litige tranché « remboursement » passait en
-- payment = 'refunded', mais l'argent ne repartait pas vers l'acheteur.
-- Maintenant : la base met chaque remboursement dans une file (pawapay_refunds), la fonction
-- Edge pawapay-refund (tâche planifiée yayo-remboursements) l'envoie à pawaPay, et le rappel
-- pawaPay (pawapay-callback) conclut avec refund_received une fois le statut relu chez pawaPay.
--
-- Montant remboursé = ce que l'acheteur a payé en Mobile Money pour CETTE commande :
-- orders.total - orders.credit_used (la part payée avec les gains revient déjà dans le solde,
-- trigger return_credit_on_refund). Plusieurs commandes d'un même paiement = remboursements
-- partiels du même dépôt, envoyés l'un après l'autre (pawaPay n'en accepte qu'un à la fois).

create table public.pawapay_refunds (
  refund_id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders (id) on delete cascade,
  deposit_id uuid not null references public.pawapay_deposits (deposit_id),
  amount int not null check (amount > 0),
  currency text not null default 'CDF',
  -- queued → accepted → completed | failed ; rejected = refusé par pawaPay (à voir par YA YO) ;
  -- review = remboursé avec un autre montant ou une autre devise (l'argent a bougé).
  status text not null default 'queued' check (status in ('queued', 'accepted', 'completed', 'failed', 'rejected', 'review')),
  failure_code text,
  tries int not null default 0,
  provider_tx text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index pawapay_refunds_open on public.pawapay_refunds (status, updated_at) where status in ('queued', 'accepted');
alter table public.pawapay_refunds enable row level security;
revoke all on public.pawapay_refunds from public, anon, authenticated;
grant all on public.pawapay_refunds to service_role;

/** Une commande payée en ligne qui passe en « refunded » est toujours marquée « remboursement envoyé ». */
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

/** Met le remboursement dans la file, sur le dépôt pawaPay réussi de ce paiement. */
create or replace function public.queue_pawapay_refund() returns trigger
language plpgsql security definer set search_path = '' as $$
declare dep public.pawapay_deposits; due int := new.total - new.credit_used;
begin
  if not (new.payment = 'refunded' and old.payment is distinct from 'refunded' and new.method = 'mobile_money' and due > 0) then
    return new;
  end if;
  select * into dep from public.pawapay_deposits
    where checkout_id = new.checkout_id and status = 'completed'
    order by attempt desc limit 1;
  if dep.deposit_id is null then
    -- Pas de dépôt pawaPay réussi (paiement simulé, autre agrégateur) : YA YO rembourse à la main.
    perform public.log_event(new.id, null, 'system', 'refund.manual', 'NO_DEPOSIT');
    return new;
  end if;
  insert into public.pawapay_refunds (order_id, deposit_id, amount, currency)
  values (new.id, dep.deposit_id, least(due, dep.amount), dep.currency)
  on conflict (order_id) do nothing;
  perform public.log_event(new.id, null, 'system', 'refund.queued');
  return new;
end $$;
create trigger orders_queue_pawapay_refund after update of payment on public.orders
  for each row execute function public.queue_pawapay_refund();

/**
 * Remboursements à envoyer maintenant (fonction pawapay-refund) : un seul par dépôt,
 * le plus ancien d'abord, et jamais deux pour un dépôt qui en a déjà un chez pawaPay.
 */
create or replace function public.pawapay_refunds_due(p_limit int default 20)
returns setof public.pawapay_refunds
language sql stable security definer set search_path = '' as $$
  select distinct on (r.deposit_id) r.*
  from public.pawapay_refunds r
  where r.status = 'queued'
    and not exists (select 1 from public.pawapay_refunds o where o.deposit_id = r.deposit_id and o.status = 'accepted')
  order by r.deposit_id, r.created_at
  limit greatest(p_limit, 1)
$$;

/** Remboursement envoyé sans rappel depuis 3 minutes : statut à relire chez pawaPay. */
create or replace function public.pawapay_refunds_to_check(p_limit int default 20)
returns setof public.pawapay_refunds
language sql stable security definer set search_path = '' as $$
  select * from public.pawapay_refunds
  where status = 'accepted' and updated_at < now() - interval '3 minutes'
  order by updated_at limit greatest(p_limit, 1)
$$;

revoke execute on function public.mark_refund_sent(), public.queue_pawapay_refund(),
  public.pawapay_refunds_due(int), public.pawapay_refunds_to_check(int) from public, anon, authenticated;
grant execute on function public.pawapay_refunds_due(int), public.pawapay_refunds_to_check(int) to service_role;
