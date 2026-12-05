-- C2b · Prix de la livraison à la distance (note de passation, OpenRouteService, gratuit, choisi le 2026-12-01).
-- Devis = (forfait + prix_km × km + prix_min × minutes de trajet) × pointe,
-- arrondi au 500 FC supérieur, borné par un minimum et un maximum, garanti 15 min.
-- Les distances et durées viennent d'OpenRouteService (fonction Edge delivery-quote) ;
-- la base calcule le prix et le recontrôle au paiement. Le téléphone ne calcule rien.
-- Fermé par défaut (distance_pricing_enabled = false) : le forfait reste en place
-- tant qu'un devis réel n'a pas été vérifié.

insert into public.app_settings (key, value, label) values
  ('distance_pricing_enabled', 'false', 'Livraison au prix de la distance (sinon forfait par vendeur)'),
  ('delivery_base_fee', '1500', 'Livraison : forfait (FC)'),
  ('delivery_per_km', '300', 'Livraison : prix par km (FC)'),
  ('delivery_per_minute', '50', 'Livraison : prix par minute avec trafic (FC)'),
  ('delivery_peak_multiplier', '1.2', 'Livraison : multiplicateur aux heures de pointe'),
  ('delivery_peak_windows', '[]', 'Livraison : heures de pointe, heure de Kinshasa (ex. ["07:00-09:30"]), à fixer'),
  ('delivery_min_fee', '1500', 'Livraison : prix minimum (FC)'),
  ('delivery_max_fee', 'null', 'Livraison : prix maximum (FC), à fixer'),
  ('delivery_quote_minutes', '15', 'Durée de validité d’un devis de livraison (min)')
on conflict (key) do nothing;

/** Détail du prix (C2b), recalculable par tous : mêmes réglages pour l'app et la base. */
create or replace function public.delivery_price(p_km numeric, p_minutes numeric, p_at timestamptz default now()) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r jsonb := public.rules();
  base int := (r ->> 'delivery_base_fee')::int;
  by_km int := round(p_km * (r ->> 'delivery_per_km')::numeric)::int;
  by_min int := round(p_minutes * (r ->> 'delivery_per_minute')::numeric)::int;
  local_t time := (p_at at time zone 'Africa/Kinshasa')::time;
  peak boolean := false;
  w text;
  mult numeric := 1;
  sub int;
  peaked int;
  price int;
begin
  for w in select jsonb_array_elements_text(coalesce(r -> 'delivery_peak_windows', '[]'::jsonb)) loop
    if local_t >= split_part(w, '-', 1)::time and local_t < split_part(w, '-', 2)::time then peak := true; end if;
  end loop;
  if peak then mult := (r ->> 'delivery_peak_multiplier')::numeric; end if;
  sub := base + by_km + by_min;
  peaked := ceil(sub * mult)::int;
  price := (ceil(peaked / 500.0) * 500)::int;
  price := greatest(price, coalesce((r ->> 'delivery_min_fee')::int, 0));
  if jsonb_typeof(r -> 'delivery_max_fee') = 'number' then price := least(price, (r ->> 'delivery_max_fee')::int); end if;
  return jsonb_build_object('base', base, 'km', p_km, 'by_km', by_km, 'minutes', p_minutes, 'by_minute', by_min,
                            'peak', peak, 'multiplier', mult, 'peak_extra', peaked - sub, 'fee', price);
end $$;

/** Un devis par vendeur et par adresse, écrit par la fonction Edge (rôle service). */
create table public.delivery_quotes (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  address_id uuid not null references public.addresses (id) on delete cascade,
  shop_id uuid not null references public.shops (id) on delete cascade,
  distance_km numeric(5, 1) not null check (distance_km >= 0),
  minutes int not null check (minutes >= 0),
  fee int not null check (fee >= 0),
  detail jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index delivery_quotes_lookup on public.delivery_quotes (buyer_id, address_id, shop_id, created_at desc);
alter table public.delivery_quotes enable row level security;
create policy "devis : l'acheteur lit les siens" on public.delivery_quotes for select using (buyer_id = auth.uid());
revoke all on public.delivery_quotes from public, anon, authenticated;
grant select on public.delivery_quotes to authenticated;
grant all on public.delivery_quotes to service_role;

/** Écrit le devis d'un vendeur (appelée par la fonction Edge seulement). */
create or replace function public.save_delivery_quote(p_buyer uuid, p_address uuid, p_shop uuid, p_km numeric, p_minutes int) returns public.delivery_quotes
language plpgsql security definer set search_path = '' as $$
declare d jsonb := public.delivery_price(p_km, p_minutes); q public.delivery_quotes;
begin
  if not exists (select 1 from public.addresses where id = p_address and user_id = p_buyer) then
    perform public.fail('NO_ADDRESS', 'Choisis une adresse de livraison.');
  end if;
  insert into public.delivery_quotes (buyer_id, address_id, shop_id, distance_km, minutes, fee, detail, expires_at)
  values (p_buyer, p_address, p_shop, round(p_km, 1), p_minutes, (d ->> 'fee')::int, d,
          now() + make_interval(mins => public.setting_int('delivery_quote_minutes')))
  returning * into q;
  return q;
end $$;
revoke execute on function public.save_delivery_quote(uuid, uuid, uuid, numeric, int) from public, anon, authenticated;
grant execute on function public.save_delivery_quote(uuid, uuid, uuid, numeric, int) to service_role;

-- Le paiement relit le devis (prix figé) : nouvel argument p_quotes, le reste ne change pas.
drop function if exists public.place_checkout(jsonb, uuid, text, public.payment_method, text, text, text);

create or replace function public.place_checkout(
  p_lines jsonb, p_address uuid, p_slot text, p_method public.payment_method,
  p_msisdn text default null, p_promo text default null, p_note text default null,
  p_quotes uuid[] default null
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
begin
  if me is null then perform public.fail('NOT_SIGNED_IN', 'Connecte-toi pour commander.'); end if;
  select * into me_profile from public.profiles where id = me;
  if me_profile.suspended then perform public.fail('SUSPENDED', 'Ton compte est en cours d’examen. Contacte le support YA YO.'); end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then perform public.fail('EMPTY_CART', 'Ton panier est vide.'); end if;

  select * into addr from public.addresses where id = p_address and user_id = me;
  if addr.id is null then perform public.fail('NO_ADDRESS', 'Choisis une adresse de livraison.'); end if;
  if not exists (select 1 from public.delivery_slots where id = p_slot and active) then perform public.fail('NO_SLOT', 'Choisis un créneau de livraison.'); end if;

  if p_method = 'mobile_money' then
    v_msisdn := public.normalize_phone(p_msisdn);
    op := public.operator_of(v_msisdn);
    if op is null then perform public.fail('UNKNOWN_OPERATOR', 'Ce numéro n’est ni M-Pesa, ni Orange Money, ni Airtel Money.'); end if;
  end if;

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

  insert into public.checkouts (buyer_id, amount, method, operator, msisdn, status, attempt, requested_at, expires_at)
  values (me, items_sum + fees_total - discount_total, p_method, op, v_msisdn,
          case when p_method = 'cash' then 'succeeded' else 'pending' end::public.checkout_status,
          case when p_method = 'cash' then 0 else 1 end,
          case when p_method = 'cash' then null else now() end,
          case when p_method = 'cash' then null else now() + make_interval(secs => (public.rules() ->> 'momo_request_seconds')::int) end)
  returning id into ck_id;

  -- Une commande par vendeur ; la remise est répartie au prorata, le reste sur la dernière.
  for shop in select shop_id, sum(price * qty)::int as items from _lines group by shop_id order by shop_id loop
    i := i + 1;
    part := case when i = n_shops then discount_total - given else floor(discount_total::numeric * shop.items / items_sum)::int end;
    given := given + part;
    select f.fee, f.km into s_fee, s_km from _fees f where f.shop_id = shop.shop_id;
    insert into public.orders (checkout_id, buyer_id, shop_id, items_total, delivery_fee, discount, total, method, payment,
                               address_id, dropoff, dropoff_phone, buyer_label, buyer_commune, slot_id, courier_note, distance_km)
    values (ck_id, me, shop.shop_id, shop.items, s_fee, part, shop.items + s_fee - part, p_method,
            case when p_method = 'cash' then 'pending' else 'initiated' end::public.payment_status,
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
  perform public.log_event(null, ck_id, 'buyer', 'checkout.created', p_method::text);
  return ck_id;
end $$;


revoke execute on function public.place_checkout(jsonb, uuid, text, public.payment_method, text, text, text, uuid[]) from public, anon;
grant execute on function public.place_checkout(jsonb, uuid, text, public.payment_method, text, text, text, uuid[]) to authenticated;

-- Le lien de paiement suit la même règle : devis de livraison relu au paiement.
drop function if exists public.pay_payment_link(text, uuid, uuid, text, public.payment_method, text, text);
create or replace function public.pay_payment_link(
  p_code text, p_variant uuid, p_address uuid, p_slot text, p_method public.payment_method,
  p_msisdn text default null, p_note text default null, p_quotes uuid[] default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare l public.payment_links; v uuid; ck uuid;
begin
  select * into l from public.payment_links where code = upper(trim(p_code)) for update;
  if l.id is null then perform public.fail('LINK_NOT_FOUND', 'Ce lien de paiement n’existe pas.'); end if;
  if l.paid_at is not null then perform public.fail('LINK_PAID', 'Ce lien a déjà été payé.'); end if;
  if l.expires_at <= now() then perform public.fail('LINK_EXPIRED', 'Ce lien a expiré. Demande un nouveau lien au vendeur.'); end if;
  v := coalesce(l.variant_id, p_variant);
  if v is null or not exists (select 1 from public.product_variants where id = v and product_id = l.product_id) then
    perform public.fail('BAD_VARIANT', 'Choisis une couleur.');
  end if;
  ck := public.place_checkout(jsonb_build_array(jsonb_build_object('variant_id', v, 'qty', l.qty)), p_address, p_slot, p_method, p_msisdn, null, p_note, p_quotes);
  update public.payment_links set checkout_id = ck where id = l.id;
  insert into public.payment_link_events (link_id, type, detail) values (l.id, 'payment_started', p_method::text);
  -- Le cash est confirmé tout de suite ; Mobile Money attend la réponse de l'opérateur.
  if (select status from public.checkouts where id = ck) = 'succeeded' then
    update public.payment_links set paid_at = now() where id = l.id;
    insert into public.payment_link_events (link_id, type, detail) values (l.id, 'paid', p_method::text);
  end if;
  return ck;
end $$;

revoke execute on function public.pay_payment_link(text, uuid, uuid, text, public.payment_method, text, text, uuid[]) from public, anon, authenticated;
grant execute on function public.pay_payment_link(text, uuid, uuid, text, public.payment_method, text, text, uuid[]) to authenticated;
grant execute on function public.delivery_price(numeric, numeric, timestamptz) to anon, authenticated;
grant execute on all functions in schema public to service_role;
