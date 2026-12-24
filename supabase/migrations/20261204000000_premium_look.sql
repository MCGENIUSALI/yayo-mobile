-- Apparence Premium de la boutique (US-33, SV21 à SV23, B5b ; demandé le 2026-12-02).
-- Dans le cadre YA YO : bannière, logo (avatar de la boutique), une des 6
-- couleurs d'accent, slogan de 60 caractères, 3 produits vedettes au plus et
-- ordre des sections (« Tous les produits » toujours en dernier). Rien n'est
-- visible avant « Publier les changements ». L'accent ne colore que la page
-- boutique. Pas de badge « Premium » côté acheteur.
-- Premium actif = shops.premium_until dans le futur. Fin ou échec du
-- renouvellement : la page redevient standard, les réglages sont gardés.
-- Prix décidé par Rich-man le 2026-12-02 : 5 $ par mois, 48 $ par an, premier
-- mois offert (une fois par boutique). Le paiement du renouvellement par
-- Mobile Money (SV20) vient ensuite ; en attendant, l'essai et un admin
-- donnent Premium.

insert into public.app_settings (key, value, label) values
  ('premium_enabled', 'false', 'Premium : offre ouverte aux boutiques'),
  ('premium_categories', '["Mode"]', 'Premium : catégories de lancement ([] = toutes)'),
  ('premium_trial_days', '30', 'Premium : essai offert (jours)')
on conflict (key) do nothing;
update public.app_settings set value = '5' where key = 'premium_price_usd_month' and value = 'null'::jsonb;
update public.app_settings set value = '48' where key = 'premium_price_usd_year' and value = 'null'::jsonb;

alter table public.shops add column premium_until timestamptz, add column premium_trial_at timestamptz;

create table public.shop_looks (
  shop_id uuid primary key references public.shops (id) on delete cascade,
  banner_path text,
  accent text not null default 'orange' check (accent in ('orange', 'blue', 'green', 'red', 'violet', 'black')),
  slogan text check (char_length(slogan) <= 60),
  featured uuid[] not null default '{}' check (cardinality(featured) <= 3),
  sections text[] not null default '{featured,collections,reviews}',
  hidden text[] not null default '{}',
  -- false : le vendeur est revenu à l'apparence standard (réglages gardés).
  visible boolean not null default true,
  published_at timestamptz not null default now()
);
alter table public.shop_looks enable row level security;
revoke all on public.shop_looks from anon, authenticated;

create or replace function public.premium_active(p_shop uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select premium_until > now() from public.shops where id = p_shop), false)
$$;

/** Ma boutique : Premium, jusqu'à quand, et l'apparence publiée (pour reprendre SV21). */
create or replace function public.my_look() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'premium_until', s.premium_until,
    'active', coalesce(s.premium_until > now(), false),
    'trial_used', s.premium_trial_at is not null,
    'eligible', s.status = 'approved' and (jsonb_array_length(coalesce(public.rules() -> 'premium_categories', '[]')) = 0
                 or exists (select 1 from jsonb_array_elements_text(public.rules() -> 'premium_categories') c where s.category = c)),
    'look', (select to_jsonb(l) - 'shop_id' from public.shop_looks l where l.shop_id = s.id)
  )
  from public.shops s where s.owner_id = auth.uid()
$$;

/** SV23 · Publier les changements. Tout est vérifié ici, pas dans l'app. */
create or replace function public.publish_look(p_look jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  sh uuid;
  feat uuid[] := coalesce(array(select (jsonb_array_elements_text(coalesce(p_look -> 'featured', '[]'::jsonb)))::uuid), '{}');
  secs text[] := coalesce(array(select jsonb_array_elements_text(coalesce(p_look -> 'sections', '["featured","collections","reviews"]'::jsonb))), '{}');
  hid text[] := coalesce(array(select jsonb_array_elements_text(coalesce(p_look -> 'hidden', '[]'::jsonb))), '{}');
  slogan text := nullif(trim(p_look ->> 'slogan'), '');
  banner text := nullif(p_look ->> 'banner_path', '');
  logo text := nullif(p_look ->> 'logo_path', '');
begin
  select id into sh from public.shops where owner_id = me and status = 'approved';
  if sh is null then perform public.fail('NOT_APPROVED', 'L’apparence Premium est réservée aux boutiques validées.'); end if;
  if not public.premium_active(sh) then perform public.fail('NOT_PREMIUM', 'Ton abonnement Premium n’est pas actif.'); end if;
  if char_length(slogan) > 60 then perform public.fail('SLOGAN_TOO_LONG', 'Le slogan fait 60 caractères maximum.'); end if;
  if slogan is not null and (public.mask_contacts(slogan)).hit then
    perform public.fail('SLOGAN_CONTACT', 'Pas de numéro ni de lien dans le slogan : les échanges passent par YA YO.');
  end if;
  if cardinality(feat) > 3 then perform public.fail('TOO_MANY_FEATURED', 'Choisis 3 produits vedettes au maximum.'); end if;
  if exists (select 1 from unnest(feat) f where not exists (select 1 from public.products p where p.id = f and p.shop_id = sh and p.status = 'active')) then
    perform public.fail('FEATURED_NOT_ONLINE', 'Les produits vedettes doivent être des produits en ligne de ta boutique.');
  end if;
  if cardinality(secs) <> 3 or not (secs @> '{featured,collections,reviews}') or not ('{featured,collections,reviews}' @> hid) then
    perform public.fail('BAD_SECTIONS', 'Sections inconnues.');
  end if;
  if (banner is not null and split_part(banner, '/', 1) <> me::text) or (logo is not null and split_part(logo, '/', 1) <> me::text) then
    perform public.fail('BAD_FILE', 'Cette image n’est pas à toi.');
  end if;
  if not coalesce(p_look ->> 'accent', 'orange') in ('orange', 'blue', 'green', 'red', 'violet', 'black') then
    perform public.fail('BAD_ACCENT', 'Choisis une des couleurs YA YO.');
  end if;
  insert into public.shop_looks as l (shop_id, banner_path, accent, slogan, featured, sections, hidden, visible, published_at)
    values (sh, banner, coalesce(p_look ->> 'accent', 'orange'), slogan, feat, secs, hid, true, now())
  on conflict (shop_id) do update set banner_path = excluded.banner_path, accent = excluded.accent, slogan = excluded.slogan,
    featured = excluded.featured, sections = excluded.sections, hidden = excluded.hidden, visible = true, published_at = now();
  if logo is not null then update public.shops set avatar_path = logo where id = sh; end if;
  return public.my_look();
end $$;

/** B5b : l'apparence vue par l'acheteur, seulement si la boutique est publique et Premium. Avec les derniers avis. */
create or replace function public.shop_look(p_shop uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'banner_path', l.banner_path, 'accent', l.accent, 'slogan', l.slogan,
    'featured', (select coalesce(jsonb_agg(f), '[]'::jsonb) from unnest(l.featured) f join public.products p on p.id = f and p.status = 'active'),
    'sections', to_jsonb(l.sections), 'hidden', to_jsonb(l.hidden),
    'reviews', (select coalesce(jsonb_agg(jsonb_build_object('rating', r.seller_rating, 'comment', (public.mask_contacts(r.comment)).masked, 'at', r.at) order by r.at desc), '[]'::jsonb)
                from (select r.* from public.order_ratings r join public.orders o on o.id = r.order_id
                      where o.shop_id = l.shop_id order by r.at desc limit 10) r)
  )
  from public.shop_looks l
  where l.shop_id = p_shop and l.visible and public.shop_is_public(p_shop) and public.premium_active(p_shop)
$$;

/** Ma boutique · Revenir à l'apparence standard (les réglages restent pour plus tard). */
create or replace function public.hide_look() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update public.shop_looks set visible = false where shop_id = (select id from public.shops where owner_id = auth.uid());
  return public.my_look();
end $$;

/** SV19 · Essayer Premium : premier mois offert, une seule fois par boutique. */
create or replace function public.start_premium_trial() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.shops;
begin
  select * into s from public.shops where owner_id = auth.uid();
  if s.id is null or s.status <> 'approved' then perform public.fail('NOT_APPROVED', 'L’apparence Premium est réservée aux boutiques validées.'); end if;
  if not coalesce((public.rules() ->> 'premium_enabled')::boolean, false) then perform public.fail('PREMIUM_CLOSED', 'Premium ouvre bientôt sur YA YO.'); end if;
  if not ((public.my_look() ->> 'eligible')::boolean) then perform public.fail('PREMIUM_CATEGORY', 'Premium est d’abord proposé aux boutiques Mode.'); end if;
  if s.premium_trial_at is not null then perform public.fail('TRIAL_USED', 'Ton mois offert a déjà été utilisé.'); end if;
  update public.shops set premium_trial_at = now(),
    premium_until = greatest(coalesce(premium_until, now()), now()) + make_interval(days => public.setting_int('premium_trial_days'))
  where id = s.id;
  return public.my_look();
end $$;

/** Admin (test, en attendant l'abonnement payant) : donner ou retirer Premium. */
create or replace function public.admin_set_premium(p_shop uuid, p_until timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then perform public.fail('FORBIDDEN', 'Réservé à YA YO.'); end if;
  update public.shops set premium_until = p_until where id = p_shop;
end $$;

revoke execute on function public.premium_active(uuid), public.my_look(), public.publish_look(jsonb), public.shop_look(uuid), public.hide_look(), public.start_premium_trial(), public.admin_set_premium(uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.shop_look(uuid) to anon, authenticated;
grant execute on function public.my_look(), public.publish_look(jsonb), public.hide_look(), public.start_premium_trial(), public.admin_set_premium(uuid, timestamptz) to authenticated;
