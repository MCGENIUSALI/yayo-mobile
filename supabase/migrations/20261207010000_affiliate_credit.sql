-- Payer avec ses gains d'affiliation (demande du 2026-12-03).
-- Le solde utilisable = gains « disponibles » (séquestre libéré) − gains déjà dépensés + gains rendus.
-- À la commande, l'acheteur peut utiliser ses gains pour tout ou partie du panier :
--   · le solde couvre tout  → moyen « credit », commande payée tout de suite (en séquestre), aucun Mobile Money ;
--   · le solde couvre une partie → Mobile Money pour le reste (checkouts.amount - credit_used).
-- Pas de cumul avec le paiement à la livraison. Gains réservés dès la commande ;
-- rendus si le paiement du reste échoue (fin du délai de 30 min) ou si la commande est remboursée.
-- Le retrait des gains reste un autre chemin (pas encore là). Toujours sous affiliation_enabled.

alter table public.checkouts add column credit_used int not null default 0 check (credit_used >= 0);
alter table public.orders add column credit_used int not null default 0 check (credit_used >= 0);

create table public.affiliate_credit_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id),
  checkout_id uuid references public.checkouts (id),
  order_id uuid references public.orders (id),
  amount int not null check (amount > 0),
  kind text not null check (kind in ('spend', 'return')),
  created_at timestamptz not null default now()
);
alter table public.affiliate_credit_ledger enable row level security;
revoke all on public.affiliate_credit_ledger from anon, authenticated;
create index affiliate_credit_ledger_user_idx on public.affiliate_credit_ledger (user_id);
-- Un seul « rendu » par commande et un seul par paiement entier.
create unique index affiliate_credit_return_order on public.affiliate_credit_ledger (order_id) where kind = 'return' and order_id is not null;
create unique index affiliate_credit_return_checkout on public.affiliate_credit_ledger (checkout_id) where kind = 'return' and order_id is null;
create unique index affiliate_credit_spend_checkout on public.affiliate_credit_ledger (checkout_id) where kind = 'spend';

/** Solde utilisable d'un utilisateur. */
create or replace function public.affiliate_balance(p_user uuid) returns int
language sql stable security definer set search_path = '' as $$
  select greatest(0,
    coalesce((select sum(o.affiliate_fee) from public.orders o where o.affiliate_id = p_user and o.payment = 'released'), 0)
    - coalesce((select sum(case when l.kind = 'spend' then l.amount else - l.amount end) from public.affiliate_credit_ledger l where l.user_id = p_user), 0)
  )::int
$$;

create or replace function public.my_credit_balance() returns int
language sql stable security definer set search_path = '' as $$
  select case when public.affiliation_open() and auth.uid() is not null then public.affiliate_balance(auth.uid()) else 0 end
$$;

/** Commande remboursée : la part payée avec les gains retourne dans le solde. */
create or replace function public.return_credit_on_refund() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.payment = 'refunded' and old.payment is distinct from 'refunded' and new.credit_used > 0 then
    insert into public.affiliate_credit_ledger (user_id, checkout_id, order_id, amount, kind)
    values (new.buyer_id, new.checkout_id, new.id, new.credit_used, 'return') on conflict do nothing;
  end if;
  return new;
end $$;
create trigger orders_return_credit after update of payment on public.orders
  for each row execute function public.return_credit_on_refund();

-- place_checkout : nouveau paramètre p_use_credit (le moyen « credit » le force).
drop function if exists public.place_checkout(jsonb, uuid, text, public.payment_method, text, text, text, uuid[]);
create or replace function public.place_checkout(
  p_lines jsonb, p_address uuid, p_slot text, p_method public.payment_method,
  p_msisdn text default null, p_promo text default null, p_note text default null,
  p_quotes uuid[] default null, p_use_credit boolean default false
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  me_profile public.profiles;
  addr public.addresses;
  ck_id uuid;
  v_msisdn text;
  op public.mobile_money_operator;
  items_sum int := 0;
  discount_total int;
  given int := 0;
  shop record;
  n_shops int;
  i int := 0;
  part int;
  o_id uuid;
  flat_fee int := public.setting_int('delivery_fee_per_seller');
  by_distance boolean := coalesce((public.rules() ->> 'distance_pricing_enabled')::boolean, false);
  fees_total int;
  s_fee int;
  s_km numeric;
  total_all int;
  credit int := 0;
  eff_method public.payment_method := p_method;
  credit_left int;
  total_left int;
  o_credit int;
begin
  if me is null then perform public.fail('NOT_SIGNED_IN', 'Connecte-toi pour commander.'); end if;
  select * into me_profile from public.profiles where id = me;
  if me_profile.suspended then perform public.fail('SUSPENDED', 'Ton compte est en cours d’examen. Contacte le support YA YO.'); end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then perform public.fail('EMPTY_CART', 'Ton panier est vide.'); end if;

  select * into addr from public.addresses where id = p_address and user_id = me;
  if addr.id is null then perform public.fail('NO_ADDRESS', 'Choisis une adresse de livraison.'); end if;
  if not exists (select 1 from public.delivery_slots where id = p_slot and active) then perform public.fail('NO_SLOT', 'Choisis un créneau de livraison.'); end if;

  if p_method = 'credit' then p_use_credit := true; end if;
  if p_use_credit and p_method = 'cash' then perform public.fail('CREDIT_CASH', 'Tes gains ne se cumulent pas avec le paiement à la livraison.'); end if;

  -- Lignes du panier, verrouillées pour réserver le stock sans course.
  if to_regclass('pg_temp._lines') is not null then drop table _lines; end if;
  create temp table _lines on commit drop as
    select v.id as variant_id, v.product_id, v.color, p.shop_id, coalesce(p.short_name, p.name) as name, p.price,
           (l ->> 'qty')::int as qty, p.stock
    from jsonb_array_elements(p_lines) l
    join public.product_variants v on v.id = (l ->> 'variant_id')::uuid
    join public.products p on p.id = v.product_id
    where p.status = 'active' and public.shop_is_public(p.shop_id)
    for update of p;

  if (select count(*) from _lines) <> jsonb_array_length(p_lines) then
    perform public.fail('UNAVAILABLE', 'Un article de ton panier n’est plus disponible.');
  end if;
  if exists (select 1 from _lines where qty < 1 or qty > 20) then perform public.fail('BAD_QTY', 'Quantité entre 1 et 20.'); end if;
  if exists (select 1 from (select sum(qty) as wanted, max(stock) as stock from _lines group by product_id) t where wanted > stock) then perform public.fail('OUT_OF_STOCK', 'Le stock d’un article a changé. Vérifie ton panier.'); end if;
  if exists (select 1 from _lines where shop_id = public.my_shop_id()) then perform public.fail('OWN_PRODUCT', 'Tu ne peux pas acheter dans ta propre boutique.'); end if;
  if p_method = 'cash' and exists (select 1 from _lines l join public.shops s on s.id = l.shop_id where not s.accepts_cash) then
    perform public.fail('CASH_REFUSED', 'Un vendeur de ton panier n’accepte pas le paiement à la livraison.');
  end if;

  select sum(price * qty) into items_sum from _lines;
  select count(distinct shop_id) into n_shops from _lines;

  -- C2b : prix de la livraison par vendeur. À la distance, chaque vendeur a son
  -- devis encore valide (calculé par la fonction delivery-quote) ; sinon forfait.
  if to_regclass('pg_temp._fees') is not null then drop table _fees; end if;
  create temp table _fees on commit drop as
    select s.shop_id,
           case when by_distance then q.quoted else flat_fee end as fee,
           case when by_distance then q.quoted_km end as km
    from (select distinct shop_id from _lines) s
    left join lateral (
      select dq.fee as quoted, dq.distance_km as quoted_km from public.delivery_quotes dq
      where dq.id = any(coalesce(p_quotes, '{}')) and dq.buyer_id = me and dq.address_id = addr.id
        and dq.shop_id = s.shop_id and dq.expires_at > now()
      order by dq.created_at desc limit 1
    ) q on true;
  if exists (select 1 from _fees where fee is null) then
    perform public.fail('QUOTE_EXPIRED', 'Le prix de la livraison a expiré. Recalcule-le avant de payer.');
  end if;
  select sum(f.fee)::int into fees_total from _fees f;
  discount_total := case when p_promo is null then 0 else public.promo_discount(p_promo, items_sum) end;
  if p_promo is not null and discount_total = 0 then perform public.fail('BAD_PROMO', 'Ce code promo n’est pas valide.'); end if;

  total_all := items_sum + fees_total - discount_total;
  -- Gains d'affiliation : utilisés d'abord, Mobile Money pour le reste. Si le solde couvre tout, aucun Mobile Money.
  if p_use_credit then
    if not public.affiliation_open() then perform public.fail('CREDIT_CLOSED', 'Les gains ne sont pas encore utilisables.'); end if;
    perform pg_advisory_xact_lock(hashtext('credit:' || me::text));
    credit := least(public.affiliate_balance(me), total_all);
    if credit <= 0 then perform public.fail('CREDIT_EMPTY', 'Tu n’as pas de gains disponibles.'); end if;
    if credit = total_all then eff_method := 'credit'; end if;
  end if;
  if p_method = 'credit' and credit <> total_all then perform public.fail('CREDIT_SHORT', 'Tes gains ne couvrent pas tout le panier.'); end if;
  if eff_method = 'mobile_money' then
    v_msisdn := public.normalize_phone(p_msisdn);
    op := public.operator_of(v_msisdn);
    if op is null then perform public.fail('UNKNOWN_OPERATOR', 'Ce numéro n’est ni M-Pesa, ni Orange Money, ni Airtel Money.'); end if;
  end if;

  insert into public.checkouts (buyer_id, amount, credit_used, method, operator, msisdn, status, attempt, requested_at, expires_at)
  values (me, total_all, credit, eff_method, op, v_msisdn,
          case when eff_method in ('cash', 'credit') then 'succeeded' else 'pending' end::public.checkout_status,
          case when eff_method in ('cash', 'credit') then 0 else 1 end,
          case when eff_method in ('cash', 'credit') then null else now() end,
          case when eff_method in ('cash', 'credit') then null else now() + make_interval(secs => (public.rules() ->> 'momo_request_seconds')::int) end)
  returning id into ck_id;

  credit_left := credit;
  total_left := total_all;
  -- Une commande par vendeur ; la remise est répartie au prorata, le reste sur la dernière.
  for shop in select shop_id, sum(price * qty)::int as items from _lines group by shop_id order by shop_id loop
    i := i + 1;
    part := case when i = n_shops then discount_total - given else floor(discount_total::numeric * shop.items / items_sum)::int end;
    given := given + part;
    select f.fee, f.km into s_fee, s_km from _fees f where f.shop_id = shop.shop_id;
    o_credit := case when i = n_shops then credit_left else floor(credit::numeric * (shop.items + s_fee - part) / total_all)::int end;
    credit_left := credit_left - o_credit;
    insert into public.orders (checkout_id, buyer_id, shop_id, items_total, delivery_fee, discount, total, credit_used, method, payment, paid_at,
                               address_id, dropoff, dropoff_phone, buyer_label, buyer_commune, slot_id, courier_note, distance_km)
    values (ck_id, me, shop.shop_id, shop.items, s_fee, part, shop.items + s_fee - part, o_credit, eff_method,
            case when eff_method = 'cash' then 'pending' when eff_method = 'credit' then 'held_in_escrow' else 'initiated' end::public.payment_status,
            case when eff_method = 'credit' then now() end,
            addr.id, concat_ws(', ', addr.street, addr.commune, addr.city) || coalesce(' · ' || addr.landmark, ''), addr.phone,
            coalesce(nullif(split_part(me_profile.name, ' ', 1), ''), 'Client')
              || coalesce(' ' || nullif(left(split_part(me_profile.name, ' ', 2), 1), '') || '.', ''),
            addr.commune, p_slot, nullif(trim(p_note), ''), s_km)
    returning id into o_id;
    insert into public.order_lines (order_id, product_id, variant_id, name, color, qty, unit_price)
      select o_id, product_id, variant_id, name, color, qty, price from _lines where shop_id = shop.shop_id;
    insert into public.order_codes (order_id, receipt_code, pickup_code) values (o_id, public.random_receipt_code(), public.random_pickup_code());
    perform public.log_event(o_id, ck_id, 'buyer', 'order.created');
  end loop;

  update public.products p set stock = p.stock - t.qty
    from (select product_id, sum(qty)::int as qty from _lines group by product_id) t where p.id = t.product_id;
  if credit > 0 then
    insert into public.affiliate_credit_ledger (user_id, checkout_id, amount, kind) values (me, ck_id, credit, 'spend');
    perform public.log_event(null, ck_id, 'buyer', 'credit.spent', credit::text);
  end if;
  perform public.log_event(null, ck_id, 'buyer', 'checkout.created', eff_method::text);
  if eff_method = 'credit' then perform public.log_event(null, ck_id, 'system', 'payment.held_in_escrow', 'credit'); end if;
  return ck_id;
end $$;

revoke execute on function public.place_checkout(jsonb, uuid, text, public.payment_method, text, text, text, uuid[], boolean) from public, anon;
grant execute on function public.place_checkout(jsonb, uuid, text, public.payment_method, text, text, text, uuid[], boolean) to authenticated;

-- Le délai de 30 min rend aussi les gains réservés.
create or replace function public.expire_payments() returns int
language plpgsql security definer set search_path = '' as $$
declare ck record; n int := 0;
begin
  for ck in select id, attempt from public.checkouts where status = 'pending' and expires_at < now() loop
    perform public.payment_result(ck.id, ck.attempt, 'expired');
    n := n + 1;
  end loop;
  for ck in select id from public.checkouts where status in ('failed', 'expired') and hold_until < now() for update loop
    update public.products p set stock = p.stock + t.qty
      from (select ol.product_id, sum(ol.qty)::int as qty from public.order_lines ol join public.orders o on o.id = ol.order_id
            where o.checkout_id = ck.id group by ol.product_id) t
      where p.id = t.product_id;
    -- Gains réservés pour cette commande : rendus à l'acheteur.
    insert into public.affiliate_credit_ledger (user_id, checkout_id, amount, kind)
      select c.buyer_id, c.id, c.credit_used, 'return' from public.checkouts c
      where c.id = ck.id and c.credit_used > 0
      on conflict do nothing;
    update public.checkouts set hold_until = null where id = ck.id;
    perform public.log_event(null, ck.id, 'system', 'checkout.released_stock');
    n := n + 1;
  end loop;
  return n;
end $$;



/** Réessayer ou changer de moyen : les gains réservés ne se cumulent pas avec le paiement à la livraison. */
create or replace function public.retry_payment(p_checkout uuid, p_method public.payment_method, p_msisdn text default null) returns int
language plpgsql security definer set search_path = '' as $$
declare ck public.checkouts; v_msisdn text; op public.mobile_money_operator;
begin
  select * into ck from public.checkouts where id = p_checkout and buyer_id = auth.uid() for update;
  if ck.id is null then perform public.fail('NOT_FOUND', 'Paiement introuvable.'); end if;
  if ck.status = 'succeeded' then perform public.fail('ALREADY_PAID', 'Cette commande est déjà payée.'); end if;
  if ck.status = 'pending' and ck.expires_at > now() then perform public.fail('PENDING', 'Valide d’abord la demande sur ton téléphone.'); end if;
  if ck.hold_until is not null and ck.hold_until < now() then perform public.fail('HOLD_EXPIRED', 'Ta commande a expiré. Reprends depuis le panier.'); end if;
  if p_method not in ('cash', 'mobile_money') then perform public.fail('BAD_METHOD', 'Ce moyen de paiement n’est pas disponible.'); end if;
  if p_method = 'cash' and ck.credit_used > 0 then perform public.fail('CREDIT_CASH', 'Tes gains ne se cumulent pas avec le paiement à la livraison.'); end if;

  if p_method = 'cash' then
    if exists (select 1 from public.orders o join public.shops s on s.id = o.shop_id where o.checkout_id = ck.id and not s.accepts_cash) then
      perform public.fail('CASH_REFUSED', 'Un vendeur de ton panier n’accepte pas le paiement à la livraison.');
    end if;
    update public.checkouts set method = 'cash', operator = null, msisdn = null, status = 'succeeded', failure_reason = null, hold_until = null where id = ck.id;
    update public.orders set method = 'cash', payment = 'pending' where checkout_id = ck.id;
    perform public.log_event(null, ck.id, 'buyer', 'payment.cash_confirmed');
    return ck.attempt;
  end if;

  if p_method = 'mobile_money' then
    v_msisdn := public.normalize_phone(p_msisdn);
    op := public.operator_of(v_msisdn);
    if op is null then perform public.fail('UNKNOWN_OPERATOR', 'Ce numéro n’est ni M-Pesa, ni Orange Money, ni Airtel Money.'); end if;
  end if;
  update public.checkouts
    set method = p_method, operator = op, msisdn = v_msisdn, status = 'pending', attempt = ck.attempt + 1, failure_reason = null,
        requested_at = now(), expires_at = now() + make_interval(secs => (public.rules() ->> 'momo_request_seconds')::int)
    where id = ck.id;
  update public.orders set method = p_method, payment = 'initiated' where checkout_id = ck.id;
  perform public.log_event(null, ck.id, 'buyer', 'payment.requested', p_method::text);
  return ck.attempt + 1;
end $$;

create or replace function public.my_affiliate_summary() returns jsonb
language sql stable security definer set search_path = '' as $$
  with mine as (
    select o.number, o.created_at, o.released_at, o.affiliate_fee as fee, o.affiliate_rate as rate, o.items_total - o.discount as base, s.name as shop,
           case when o.payment = 'released' then 'available'
                when o.payment in ('refunded', 'failed') or o.cancelled_at is not null then 'cancelled'
                when o.payment in ('held_in_escrow', 'in_delivery', 'delivered', 'disputed') then 'pending'
                else 'unpaid' end as state
    from public.orders o join public.shops s on s.id = o.shop_id
    where o.affiliate_id = auth.uid()
  )
  select jsonb_build_object(
    'balance', case when public.affiliation_open() then public.affiliate_balance(auth.uid()) else 0 end,
    'available', coalesce((select sum(fee) from mine where state = 'available'), 0),
    'pending', coalesce((select sum(fee) from mine where state = 'pending'), 0),
    'month', coalesce((select sum(fee) from mine where state in ('available', 'pending') and created_at >= date_trunc('month', now())), 0),
    'orders', (select count(*) from mine where state in ('available', 'pending')),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('number', number, 'shop', shop, 'fee', fee, 'rate', rate, 'base', base, 'state', state, 'at', coalesce(released_at, created_at)) order by created_at desc)
                        from (select * from mine where state <> 'unpaid' order by created_at desc limit 20) r), '[]'::jsonb)
  )
$$;

revoke execute on function public.affiliate_balance(uuid), public.my_credit_balance(), public.return_credit_on_refund(), public.my_affiliate_summary(), public.expire_payments(),
  public.retry_payment(uuid, public.payment_method, text) from public, anon, authenticated;
grant execute on function public.my_credit_balance(), public.my_affiliate_summary(), public.retry_payment(uuid, public.payment_method, text) to authenticated;
grant execute on all functions in schema public to service_role;
