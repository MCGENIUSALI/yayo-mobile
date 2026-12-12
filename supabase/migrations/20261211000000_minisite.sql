-- Mini-site Premium (maquettes « YAYO-Maquettes-et-cartographie », p. 29 à 45, demandé le 2026-12-04) :
-- l'éditeur « Mon site » sur téléphone. Une couleur de marque, la police des titres, l'une des
-- 6 mises en page finales, les coins, les cartes, le fond de page, et les blocs de l'accueil
-- (bandeau d'annonce, grande image, produits, collections, vidéos, avis). « Garanties » et le
-- pied de page sont verrouillés : ils ne sont pas dans la liste. Les images (grande image, logo)
-- et les textes « À propos » restent ceux de publish_look (vérification YA YO des images).
-- Brouillon → « Publier » ; la version précédente peut être restaurée.

alter table public.shop_looks
  add column if not exists site jsonb,
  add column if not exists site_prev jsonb,
  add column if not exists site_published_at timestamptz;

/** Vérifie les réglages du mini-site (mêmes listes que src/domain/minisite.ts). Renvoie la version propre. */
create or replace function public.clean_site(p jsonb, p_shop uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b jsonb; out_blocks jsonb := '[]'; kind text; t text; ids jsonb; n int := 0;
  txt text[];
begin
  if p is null or jsonb_typeof(p) <> 'object' then perform public.fail('BAD_SITE', 'Réglages du site illisibles.'); end if;
  if coalesce(p ->> 'color', '') not in ('noir', 'bleu', 'rouge', 'vert', 'ocre', 'violet', 'orange', 'sarcelle') then perform public.fail('BAD_COLOR', 'Choisis une des couleurs proposées.'); end if;
  if coalesce(p ->> 'font', '') not in ('moderne', 'elegant', 'prestige', 'affiche', 'tech', 'amical') then perform public.fail('BAD_FONT', 'Cette police n’existe pas.'); end if;
  if coalesce(p ->> 'layout', '') not in ('vitrine', 'douce', 'grille', 'liste', 'rayons', 'mosaique') then perform public.fail('BAD_LAYOUT', 'Cette mise en page n’existe pas.'); end if;
  if coalesce(p ->> 'corners', '') not in ('arrondi', 'leger', 'carre', 'pilule') then perform public.fail('BAD_CORNERS', 'Ce style de coins n’existe pas.'); end if;
  if coalesce(p ->> 'cards', '') not in ('contour', 'ombre', 'plat') then perform public.fail('BAD_CARDS', 'Ce style de cartes n’existe pas.'); end if;
  if coalesce(p ->> 'background', '') not in ('blanc', 'gris', 'noir') then perform public.fail('BAD_BACKGROUND', 'Ce fond n’existe pas.'); end if;
  if char_length(p ->> 'name') > 40 then perform public.fail('NAME_TOO_LONG', 'Le nom affiché fait 40 caractères maximum.'); end if;
  if char_length(p ->> 'shareTitle') > 60 then perform public.fail('SHARE_TOO_LONG', 'Le titre du partage fait 60 caractères maximum.'); end if;
  if coalesce(jsonb_typeof(p -> 'blocks'), '') <> 'array' or (case when jsonb_typeof(p -> 'blocks') = 'array' then jsonb_array_length(p -> 'blocks') else 0 end) > 10 then perform public.fail('BAD_BLOCKS', 'Ton accueil compte 10 blocs au maximum.'); end if;

  txt := array[p ->> 'name', p ->> 'shareTitle'];
  for b in select * from jsonb_array_elements(p -> 'blocks') loop
    n := n + 1;
    kind := b ->> 'kind';
    if kind not in ('annonce', 'hero', 'produits', 'collections', 'videos', 'avis') then perform public.fail('BAD_BLOCKS', 'Bloc inconnu.'); end if;
    if char_length(b ->> 'text') > 80 then perform public.fail('ANNOUNCE_TOO_LONG', 'Le bandeau d’annonce fait 80 caractères maximum.'); end if;
    if char_length(b ->> 'kicker') > 30 or char_length(b ->> 'title') > 60 or char_length(b ->> 'cta') > 20 then
      perform public.fail('HERO_TOO_LONG', 'Petit titre : 30 caractères, titre : 60, bouton : 20.');
    end if;
    t := b ->> 'target';
    if t is not null and t <> 'all' and not exists (select 1 from public.collections c where c.id::text = t and c.shop_id = p_shop) then t := 'all'; end if;
    -- Une sélection à la main ne garde que les produits en ligne de la boutique.
    ids := (select coalesce(jsonb_agg(x), '[]') from (select x from jsonb_array_elements_text(coalesce(b -> 'productIds', '[]')) x
      where exists (select 1 from public.products pr where pr.id::text = x and pr.shop_id = p_shop and pr.status = 'active') limit 8) s);
    txt := txt || array[b ->> 'text', b ->> 'kicker', b ->> 'title', b ->> 'cta'];
    out_blocks := out_blocks || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'id', coalesce(nullif(b ->> 'id', ''), kind || '-' || n), 'kind', kind, 'on', coalesce((b ->> 'on')::boolean, true),
      'text', b ->> 'text', 'kicker', b ->> 'kicker', 'title', b ->> 'title', 'cta', b ->> 'cta', 'target', t,
      'source', case when b ->> 'source' in ('nouveautes', 'meilleures', 'selection') then b ->> 'source' end,
      'productIds', case when b ->> 'source' = 'selection' then ids end)));
  end loop;
  if exists (select 1 from unnest(txt) x where x is not null and (public.mask_contacts(x)).hit) then
    perform public.fail('TEXT_CONTACT', 'Pas de numéro, de lien ni de WhatsApp dans tes textes : les échanges passent par YA YO.');
  end if;

  return jsonb_strip_nulls(jsonb_build_object('v', 1, 'preset', p ->> 'preset', 'name', nullif(trim(p ->> 'name'), ''),
    'color', p ->> 'color', 'font', p ->> 'font', 'layout', p ->> 'layout', 'corners', p ->> 'corners', 'cards', p ->> 'cards',
    'background', p ->> 'background', 'shareTitle', nullif(trim(p ->> 'shareTitle'), ''), 'blocks', out_blocks));
end $$;

/** « Mon site » · Publier les changements (après publish_look pour les images et les textes). */
create or replace function public.publish_site(p_site jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare sh uuid; clean jsonb;
begin
  select id into sh from public.shops where owner_id = auth.uid() and status = 'approved';
  if sh is null then perform public.fail('NOT_APPROVED', 'Le mini-site est réservé aux boutiques validées.'); end if;
  if not public.premium_active(sh) then perform public.fail('NOT_PREMIUM', 'Ton abonnement Premium n’est pas actif.'); end if;
  clean := public.clean_site(p_site, sh);
  insert into public.shop_looks as l (shop_id, site, site_published_at) values (sh, clean, now())
  on conflict (shop_id) do update set
    site_prev = case when l.site is distinct from excluded.site then l.site else l.site_prev end,
    site = excluded.site, site_published_at = now(), visible = true;
  return public.my_look();
end $$;

/** « Ton site est à jour » · Version précédente → Restaurer (les deux versions s'échangent). */
create or replace function public.restore_site() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare sh uuid;
begin
  select id into sh from public.shops where owner_id = auth.uid();
  if sh is null then perform public.fail('NOT_SELLER', 'Pas de boutique.'); end if;
  if not public.premium_active(sh) then perform public.fail('NOT_PREMIUM', 'Ton abonnement Premium n’est pas actif.'); end if;
  if not exists (select 1 from public.shop_looks where shop_id = sh and site_prev is not null) then
    perform public.fail('NO_PREVIOUS', 'Il n’y a pas de version précédente.');
  end if;
  update public.shop_looks set site = site_prev, site_prev = site, site_published_at = now() where shop_id = sh;
  return public.my_look();
end $$;

/** Vue acheteur : le mini-site publié (même visibilité que shop_look, qui reste inchangée). */
create or replace function public.shop_site(p_shop uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select l.site from public.shop_looks l
  where l.shop_id = p_shop and l.visible and public.shop_is_public(p_shop) and public.premium_active(p_shop)
$$;

revoke execute on function public.clean_site(jsonb, uuid) from public, anon, authenticated;
revoke execute on function public.publish_site(jsonb), public.restore_site() from public, anon;
grant execute on function public.publish_site(jsonb), public.restore_site() to authenticated;
grant execute on function public.shop_site(uuid) to anon, authenticated;
