-- YA YO · réglages modifiables et liens de paiement (« pay by link »).
--  1. Réglages de l'app (`app_settings`) : les règles chiffrées ne sont plus
--     écrites dans le code. Valeurs de départ = règles actuelles, inchangées
--     (commission 10 %, livraison 5 000 FC par vendeur, cash ouvert…). Une
--     décision (commission 15/10, fin du cash…) devient un simple changement
--     de valeur par un admin, sans republier l'app.
--  2. Liens de paiement (note de passation, maquettes p. 27 et 46) : le vendeur
--     crée un lien pour un produit, le partage sur WhatsApp ; le client ouvre la
--     page, se connecte et paie avec le même parcours que dans l'app (prix
--     calculé par la base). États : envoyé, ouvert, paiement lancé, payé, expiré.

-- ───────────────────────── 1. Réglages ─────────────────────────

create table public.app_settings (
  key text primary key check (key ~ '^[a-z_]{3,40}$'),
  value jsonb not null,
  label text not null,
  -- Lisible par l'app (et par les invités) ; sinon seulement par les admins.
  public boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id)
);

insert into public.app_settings (key, value, label) values
  ('delivery_fee_per_seller', '5000', 'Frais de livraison par colis vendeur (FC)'),
  ('commission_rate', '0.10', 'Commission YA YO, boutique standard'),
  ('premium_commission_rate', '0.10', 'Commission YA YO, boutique Premium'),
  ('seller_delivery_rate', '0.05', 'Participation du vendeur à la livraison'),
  ('courier_base_pay', '3000', 'Rémunération de base d’une mission (FC)'),
  ('courier_pay_per_km', '500', 'Rémunération par kilomètre (FC)'),
  ('momo_request_seconds', '105', 'Validité d’une demande Mobile Money (s)'),
  ('failed_hold_minutes', '30', 'Commandes gardées après un échec de paiement (min)'),
  ('max_receipt_attempts', '5', 'Essais du code de réception avant blocage'),
  ('cash_enabled', 'true', 'Paiement à la livraison ouvert'),
  ('escrow_release_hours', '48', 'Délai avant de verser le vendeur après la livraison (h)'),
  ('payment_link_hours', '24', 'Durée de validité d’un lien de paiement (h)'),
  ('payment_link_extend_hours', '24', 'Prolongation d’un lien expiré (h)'),
  ('premium_price_usd_month', 'null', 'Prix Premium par mois ($), à fixer'),
  ('premium_price_usd_year', 'null', 'Prix Premium par an ($), à fixer');

alter table public.app_settings enable row level security;
create policy "réglages : lecture" on public.app_settings for select using (public or public.is_admin());
create policy "réglages : admin" on public.app_settings for update using (public.is_admin()) with check (public.is_admin());
grant select on public.app_settings to anon, authenticated;
grant update (value) on public.app_settings to authenticated;

create or replace function public.touch_setting() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
create trigger app_settings_touch before update on public.app_settings for each row execute function public.touch_setting();

/** Les règles chiffrées, lues dans les réglages (mêmes clés qu'avant). */
create or replace function public.rules() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) from public.app_settings
$$;

create or replace function public.setting_int(p_key text) returns int
language sql stable as $$ select (public.rules() ->> p_key)::int $$;
create or replace function public.setting_num(p_key text) returns numeric
language sql stable as $$ select (public.rules() ->> p_key)::numeric $$;

/** Ce que touche le vendeur sur une commande (V6), avec les taux des réglages. */
create or replace function public.order_net(p_items_total int) returns jsonb
language sql stable as $$
  with r as (select round(p_items_total * public.setting_num('commission_rate'))::int as c,
                    round(p_items_total * public.setting_num('seller_delivery_rate'))::int as d)
  select jsonb_build_object('items', p_items_total, 'commission', c, 'delivery', d, 'net', p_items_total - c - d) from r
$$;

/** Rémunération du livreur (L4) : base + tarif au km arrondi à la centaine ; base seule si échec. */
create or replace function public.mission_pay(p_distance_km numeric, p_failed boolean) returns int
language sql stable as $$
  select case when p_distance_km is null then 0
              when p_failed then public.setting_int('courier_base_pay')
              else public.setting_int('courier_base_pay')
                   + (round(p_distance_km * public.setting_int('courier_pay_per_km') / 100) * 100)::int end
$$;

/** Le cash peut être fermé par un admin : la commande et le changement de moyen le refusent alors. */
create or replace function public.guard_cash_checkout() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.method = 'cash' and (tg_op = 'INSERT' or old.method <> 'cash')
     and not coalesce((public.rules() ->> 'cash_enabled')::boolean, true) then
    perform public.fail('CASH_CLOSED', 'Le paiement à la livraison n’est plus proposé. Choisis Mobile Money.');
  end if;
  return new;
end $$;
create trigger checkouts_guard_cash before insert or update of method on public.checkouts
  for each row execute function public.guard_cash_checkout();

-- ───────────────────────── 2. Liens de paiement ─────────────────────────

create type public.pay_link_channel as enum ('whatsapp', 'facebook', 'instagram', 'tiktok', 'sms', 'other');
create type public.pay_link_event as enum ('created', 'opened', 'payment_started', 'payment_failed', 'paid', 'extended');

create table public.payment_links (
  id uuid primary key default gen_random_uuid(),
  -- yayo.cd/p/K7F2Q9 : court, sans lettres ambiguës.
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  shop_id uuid not null references public.shops (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  -- Couleur imposée par le vendeur, sinon le client choisit.
  variant_id uuid references public.product_variants (id) on delete set null,
  qty int not null default 1 check (qty between 1 and 20),
  -- « Envoyé à Patrick » : prénom ou surnom tapé par le vendeur, jamais un numéro.
  recipient text check (char_length(recipient) <= 40),
  channel public.pay_link_channel not null default 'whatsapp',
  expires_at timestamptz not null,
  opened_count int not null default 0,
  opened_at timestamptz,
  checkout_id uuid references public.checkouts (id),
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index payment_links_shop_idx on public.payment_links (shop_id, created_at desc);

create table public.payment_link_events (
  id bigint generated always as identity primary key,
  link_id uuid not null references public.payment_links (id) on delete cascade,
  type public.pay_link_event not null,
  detail text,
  created_at timestamptz not null default now()
);
create index payment_link_events_link_idx on public.payment_link_events (link_id, created_at);

alter table public.payment_links enable row level security;
alter table public.payment_link_events enable row level security;
-- Le vendeur voit ses liens et leur historique ; les clients passent par open_payment_link.
create policy "lien : sa boutique" on public.payment_links for select using (shop_id = public.my_shop_id() or public.is_admin());
create policy "historique : sa boutique" on public.payment_link_events for select
  using (exists (select 1 from public.payment_links l where l.id = link_id and (l.shop_id = public.my_shop_id() or public.is_admin())));
grant select on public.payment_links, public.payment_link_events to authenticated;

/** État montré au vendeur (maquette p. 46). */
create or replace function public.pay_link_status(l public.payment_links) returns text
language sql stable as $$
  select case
    when l.paid_at is not null then 'paid'
    when l.expires_at <= now() then 'expired'
    when exists (select 1 from public.payment_link_events e where e.link_id = l.id and e.type = 'payment_started') then 'started'
    when l.opened_count > 0 then 'opened'
    else 'sent' end
$$;

create or replace view public.my_payment_links with (security_invoker = true) as
  select l.id, l.code, l.product_id, l.variant_id, l.qty, l.recipient, l.channel, l.expires_at, l.opened_count,
         l.opened_at, l.paid_at, l.created_at, public.pay_link_status(l) as status,
         coalesce(p.short_name, p.name) as product_name, p.price,
         (select o.total from public.orders o where o.checkout_id = l.checkout_id and o.shop_id = l.shop_id limit 1) as paid_total
  from public.payment_links l join public.products p on p.id = l.product_id;
grant select on public.my_payment_links to authenticated;

create or replace function public.random_link_code() returns text
language sql volatile as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
  from generate_series(1, 6)
$$;

/** Le vendeur crée un lien pour un de ses produits en ligne. Renvoie le code. */
create or replace function public.create_payment_link(
  p_product uuid, p_variant uuid default null, p_qty int default 1,
  p_recipient text default null, p_channel public.pay_link_channel default 'whatsapp'
) returns text
language plpgsql security definer set search_path = '' as $$
declare shop uuid := public.my_shop_id(); p public.products; v_code text; v_id uuid;
begin
  if auth.uid() is null then perform public.fail('NOT_SIGNED_IN', 'Connecte-toi pour créer un lien.'); end if;
  select * into p from public.products where id = p_product;
  if p.id is null or shop is null or p.shop_id <> shop then perform public.fail('NOT_YOUR_PRODUCT', 'Ce produit n’est pas dans ta boutique.'); end if;
  if not public.shop_is_public(shop) then perform public.fail('SHOP_NOT_APPROVED', 'Ta boutique doit être validée par YA YO avant de vendre.'); end if;
  if p.status <> 'active' then perform public.fail('PRODUCT_OFFLINE', 'Mets d’abord ce produit en ligne.'); end if;
  if p_variant is not null and not exists (select 1 from public.product_variants where id = p_variant and product_id = p_product) then
    perform public.fail('BAD_VARIANT', 'Cette couleur n’existe pas pour ce produit.');
  end if;
  if p_qty is null or p_qty < 1 or p_qty > 20 then perform public.fail('BAD_QTY', 'Quantité entre 1 et 20.'); end if;
  if p_recipient is not null and (public.mask_contacts(p_recipient)).hit then
    perform public.fail('CONTACT_IN_TEXT', 'Écris seulement un prénom : pas de numéro ni de lien.');
  end if;
  loop
    v_code := public.random_link_code();
    exit when not exists (select 1 from public.payment_links where code = v_code);
  end loop;
  insert into public.payment_links (code, shop_id, product_id, variant_id, qty, recipient, channel, expires_at)
  values (v_code, shop, p_product, p_variant, p_qty, nullif(trim(p_recipient), ''), coalesce(p_channel, 'whatsapp'),
          now() + make_interval(hours => public.setting_int('payment_link_hours')))
  returning id into v_id;
  insert into public.payment_link_events (link_id, type) values (v_id, 'created');
  return v_code;
end $$;

/**
 * Page d'un lien, ouverte par n'importe qui (même sans compte). Renvoie ce que
 * la page affiche, jamais l'identité du client ni le téléphone du vendeur.
 * p_track = false pour relire la page sans compter une ouverture.
 */
create or replace function public.open_payment_link(p_code text, p_track boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.payment_links; p public.products; s public.shops; st text;
begin
  select * into l from public.payment_links where code = upper(trim(p_code));
  if l.id is null then perform public.fail('LINK_NOT_FOUND', 'Ce lien de paiement n’existe pas.'); end if;
  select * into p from public.products where id = l.product_id;
  select * into s from public.shops where id = l.shop_id;
  st := public.pay_link_status(l);
  if p_track and st in ('sent', 'opened', 'started') and (s.owner_id is distinct from auth.uid()) then
    update public.payment_links set opened_count = opened_count + 1, opened_at = coalesce(opened_at, now()) where id = l.id;
    insert into public.payment_link_events (link_id, type) values (l.id, 'opened');
  end if;
  return jsonb_build_object(
    'code', l.code, 'status', st, 'expires_at', l.expires_at, 'qty', l.qty, 'variant_id', l.variant_id,
    'available', p.status = 'active' and public.shop_is_public(s.id),
    'product', jsonb_build_object('id', p.id, 'name', p.name, 'price', p.price, 'compare_at', p.compare_at,
                                  'photo', (select path from public.product_photos where product_id = p.id order by position limit 1),
                                  'variants', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'color', v.color) order by v.color)
                                                        from public.product_variants v where v.product_id = p.id), '[]'::jsonb)),
    'shop', jsonb_build_object('id', s.id, 'name', s.name, 'verified', s.verified, 'commune', s.commune, 'accepts_cash', s.accepts_cash),
    'delivery_fee', public.setting_int('delivery_fee_per_seller'),
    'cash_enabled', coalesce((public.rules() ->> 'cash_enabled')::boolean, true));
end $$;

/**
 * Le client paie le lien : même règles que le panier (place_checkout), le lien
 * garde la trace de la commande. Le client doit être connecté (son numéro sert
 * au suivi et au code de réception).
 */
create or replace function public.pay_payment_link(
  p_code text, p_variant uuid, p_address uuid, p_slot text, p_method public.payment_method,
  p_msisdn text default null, p_note text default null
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
  ck := public.place_checkout(jsonb_build_array(jsonb_build_object('variant_id', v, 'qty', l.qty)), p_address, p_slot, p_method, p_msisdn, null, p_note);
  update public.payment_links set checkout_id = ck where id = l.id;
  insert into public.payment_link_events (link_id, type, detail) values (l.id, 'payment_started', p_method::text);
  -- Le cash est confirmé tout de suite ; Mobile Money attend la réponse de l'opérateur.
  if (select status from public.checkouts where id = ck) = 'succeeded' then
    update public.payment_links set paid_at = now() where id = l.id;
    insert into public.payment_link_events (link_id, type, detail) values (l.id, 'paid', p_method::text);
  end if;
  return ck;
end $$;

/** Réponse de l'opérateur ou passage au cash : le lien suit le paiement. */
create or replace function public.sync_link_payment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'succeeded' and old.status <> 'succeeded' then
    update public.payment_links set paid_at = now() where checkout_id = new.id and paid_at is null;
    insert into public.payment_link_events (link_id, type, detail)
      select id, 'paid', new.method::text from public.payment_links where checkout_id = new.id;
  elsif new.status in ('failed', 'expired') and old.status = 'pending' then
    insert into public.payment_link_events (link_id, type, detail)
      select id, 'payment_failed', coalesce(new.failure_reason::text, new.status::text) from public.payment_links where checkout_id = new.id;
  end if;
  return new;
end $$;
create trigger checkouts_sync_link after update of status on public.checkouts
  for each row execute function public.sync_link_payment();

/** « Prolonger 24 h » (maquette p. 47) : un lien non payé repart pour la durée réglée. */
create or replace function public.extend_payment_link(p_code text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare l public.payment_links; until timestamptz;
begin
  select * into l from public.payment_links where code = upper(trim(p_code)) and shop_id = public.my_shop_id() for update;
  if l.id is null then perform public.fail('LINK_NOT_FOUND', 'Ce lien n’est pas à ta boutique.'); end if;
  if l.paid_at is not null then perform public.fail('LINK_PAID', 'Ce lien a déjà été payé.'); end if;
  until := greatest(l.expires_at, now()) + make_interval(hours => public.setting_int('payment_link_extend_hours'));
  update public.payment_links set expires_at = until where id = l.id;
  insert into public.payment_link_events (link_id, type) values (l.id, 'extended');
  return until;
end $$;

-- ───────────────────────── Droits ─────────────────────────
-- Supabase donne EXECUTE à tout le monde par défaut : on retire puis on ouvre au cas par cas.

revoke execute on function public.random_link_code(), public.touch_setting(), public.guard_cash_checkout(),
  public.sync_link_payment(), public.rules(), public.setting_int(text), public.setting_num(text),
  public.order_net(int), public.mission_pay(numeric, boolean), public.pay_link_status(public.payment_links),
  public.open_payment_link(text, boolean),
  public.create_payment_link(uuid, uuid, int, text, public.pay_link_channel),
  public.pay_payment_link(text, uuid, uuid, text, public.payment_method, text, text),
  public.extend_payment_link(text)
  from public, anon, authenticated;
grant execute on function public.rules(), public.setting_int(text), public.setting_num(text), public.order_net(int),
  public.mission_pay(numeric, boolean), public.pay_link_status(public.payment_links), public.open_payment_link(text, boolean)
  to anon, authenticated;
grant execute on function public.create_payment_link(uuid, uuid, int, text, public.pay_link_channel),
  public.pay_payment_link(text, uuid, uuid, text, public.payment_method, text, text),
  public.extend_payment_link(text) to authenticated;
grant execute on all functions in schema public to service_role;
