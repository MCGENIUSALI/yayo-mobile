-- Affiliation (US-34, note de passation du 25/11 ; demandé le 2026-12-02).
-- Tout utilisateur a un code personnel. Un acheteur arrive par un lien
-- (/r/CODE, clic gardé 7 jours) ou saisit un code au paiement : le code saisi
-- l'emporte sur le lien. Jamais si l'acheteur est l'affilié.
-- Taux fixé par la boutique (5 % par défaut, 3 à 15 %, null = pas d'affiliation),
-- sur le montant payé pour les articles (hors livraison), pris sur la part du
-- vendeur et pas sur la commission YA YO. Gain « en attente » tant que le
-- séquestre n'est pas libéré, « disponible » ensuite, annulé si remboursé.
-- Fermé par défaut (affiliation_enabled = false) : YA YO l'ouvre après un test.
-- Le retrait des gains n'est pas encore là (même écrans que le vendeur, V16).

insert into public.app_settings (key, value, label) values
  ('affiliation_enabled', 'false', 'Affiliation : liens et codes de parrainage'),
  ('affiliate_default_rate', '5', 'Affiliation : taux par défaut d''une boutique (%)'),
  ('affiliate_min_rate', '3', 'Affiliation : taux minimum (%)'),
  ('affiliate_max_rate', '15', 'Affiliation : taux maximum (%)'),
  ('affiliate_window_days', '7', 'Affiliation : durée d''un lien cliqué (jours)')
on conflict (key) do nothing;

alter table public.profiles add column ref_code text unique check (ref_code ~ '^[A-Z0-9]{6}$');

alter table public.shops add column affiliate_rate numeric(4, 1) default 5 check (affiliate_rate is null or affiliate_rate > 0);
grant update (affiliate_rate) on public.shops to authenticated;

alter table public.orders
  add column affiliate_id uuid references public.profiles (id),
  add column affiliate_rate numeric(4, 1),
  add column affiliate_fee int check (affiliate_fee >= 0),
  add column affiliate_via text check (affiliate_via in ('code', 'link'));
create index orders_affiliate_idx on public.orders (affiliate_id, created_at desc) where affiliate_id is not null;

/** Clics sur un lien d'affilié : lus seulement par les fonctions ci-dessous. */
create table public.affiliate_clicks (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null references public.profiles (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.affiliate_clicks enable row level security;
revoke all on public.affiliate_clicks from anon, authenticated;

create or replace function public.affiliation_open() returns boolean
language sql stable as $$ select coalesce((public.rules() ->> 'affiliation_enabled')::boolean, false) $$;

/** La boutique choisit son taux dans les bornes des réglages (null = pas d'affiliation). */
create or replace function public.guard_affiliate_rate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.affiliate_rate is not null and new.affiliate_rate is distinct from old.affiliate_rate
     and (new.affiliate_rate < public.setting_num('affiliate_min_rate') or new.affiliate_rate > public.setting_num('affiliate_max_rate')) then
    perform public.fail('AFFILIATE_RATE', format('Choisis un taux entre %s et %s %%.', public.setting_num('affiliate_min_rate'), public.setting_num('affiliate_max_rate')));
  end if;
  return new;
end $$;
create trigger shops_guard_affiliate_rate before update of affiliate_rate on public.shops
  for each row execute function public.guard_affiliate_rate();

/** Mon code personnel (créé au premier appel). */
create or replace function public.my_ref_code() returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); c text;
begin
  if me is null then perform public.fail('NOT_SIGNED_IN', 'Connecte-toi pour avoir ton lien.'); end if;
  select ref_code into c from public.profiles where id = me;
  while c is null loop
    -- Sans 0/O ni 1/I : se lit et se dicte sans erreur.
    c := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 6));
    begin
      update public.profiles set ref_code = c where id = me and ref_code is null;
      select ref_code into c from public.profiles where id = me;
    exception when unique_violation then c := null;
    end;
  end loop;
  return c;
end $$;

/** Un visiteur ouvre /r/CODE : le clic est gardé (sans compte). Rien si fermé ou code inconnu. */
create or replace function public.track_ref(p_code text, p_product uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a uuid; k uuid;
begin
  if not public.affiliation_open() then return null; end if;
  select id into a from public.profiles where ref_code = upper(trim(p_code)) and not suspended;
  if a is null or a = auth.uid() then return null; end if;
  insert into public.affiliate_clicks (affiliate_id, product_id)
    values (a, (select id from public.products where id = p_product)) returning id into k;
  return k;
end $$;

/**
 * Attribue une commande payée par l'acheteur à un affilié, avant le paiement.
 * Le code saisi l'emporte sur le clic ; un clic compte 7 jours. Le taux de
 * chaque boutique est figé sur sa commande.
 */
create or replace function public.attach_referral(p_checkout uuid, p_code text default null, p_click uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); a uuid; via text; total int := 0; n int := 0;
begin
  if not public.affiliation_open() then return jsonb_build_object('attached', false, 'reason', 'closed'); end if;
  if not exists (select 1 from public.checkouts where id = p_checkout and buyer_id = me) then
    perform public.fail('NOT_FOUND', 'Commande introuvable.');
  end if;
  if exists (select 1 from public.orders where checkout_id = p_checkout and payment not in ('initiated', 'pending')) then
    perform public.fail('ALREADY_PAID', 'Le code se saisit avant de payer.');
  end if;
  if nullif(trim(p_code), '') is not null then
    select id into a from public.profiles where ref_code = upper(trim(p_code)) and not suspended;
    if a is null then perform public.fail('REF_UNKNOWN', 'Ce code de parrainage n’existe pas. Vérifie-le ou laisse le champ vide.'); end if;
    via := 'code';
  elsif p_click is not null then
    select affiliate_id into a from public.affiliate_clicks
      where id = p_click and created_at > now() - make_interval(days => public.setting_int('affiliate_window_days'));
    via := 'link';
  end if;
  if a is null or a = me then
    update public.orders set affiliate_id = null, affiliate_rate = null, affiliate_fee = null, affiliate_via = null where checkout_id = p_checkout;
    return jsonb_build_object('attached', false, 'reason', case when a = me then 'self' else 'none' end);
  end if;
  update public.orders o set affiliate_id = a, affiliate_via = via, affiliate_rate = s.affiliate_rate,
         affiliate_fee = floor((o.items_total - o.discount) * s.affiliate_rate / 100)::int
    from public.shops s where s.id = o.shop_id and o.checkout_id = p_checkout and s.affiliate_rate is not null;
  get diagnostics n = row_count;
  update public.orders o set affiliate_id = null, affiliate_rate = null, affiliate_fee = null, affiliate_via = null
    from public.shops s where s.id = o.shop_id and o.checkout_id = p_checkout and s.affiliate_rate is null;
  select coalesce(sum(affiliate_fee), 0) into total from public.orders where checkout_id = p_checkout and affiliate_id = a;
  return jsonb_build_object('attached', n > 0, 'reason', case when n > 0 then via else 'shop_off' end, 'fee', total);
end $$;

/** C3 : le code saisi existe-t-il (vérifié avant de créer la commande) ? */
create or replace function public.ref_code_valid(p_code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.affiliation_open() and exists (select 1 from public.profiles where ref_code = upper(trim(p_code)) and not suspended and id <> auth.uid())
$$;

/** D20 · Mes gains : soldes et derniers gains, sans rien dire des acheteurs. */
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
    'available', coalesce((select sum(fee) from mine where state = 'available'), 0),
    'pending', coalesce((select sum(fee) from mine where state = 'pending'), 0),
    'month', coalesce((select sum(fee) from mine where state in ('available', 'pending') and created_at >= date_trunc('month', now())), 0),
    'orders', (select count(*) from mine where state in ('available', 'pending')),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('number', number, 'shop', shop, 'fee', fee, 'rate', rate, 'base', base, 'state', state, 'at', coalesce(released_at, created_at)) order by created_at desc)
                        from (select * from mine where state <> 'unpaid' order by created_at desc limit 20) r), '[]'::jsonb)
  )
$$;

revoke execute on function public.affiliation_open(), public.guard_affiliate_rate(), public.my_ref_code(), public.track_ref(text, uuid),
  public.attach_referral(uuid, text, uuid), public.my_affiliate_summary(), public.ref_code_valid(text) from public, anon, authenticated;
grant execute on function public.affiliation_open() to anon, authenticated;
grant execute on function public.track_ref(text, uuid) to anon, authenticated;
grant execute on function public.my_ref_code(), public.attach_referral(uuid, text, uuid), public.my_affiliate_summary(), public.ref_code_valid(text) to authenticated;
