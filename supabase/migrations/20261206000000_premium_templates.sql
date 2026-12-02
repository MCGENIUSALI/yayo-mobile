-- US-33b · Templates Premium et personnalisation avancée (Figma page 07, section 1321:9891).
-- 5 templates épurés (Lin, Papier, Sable, Galerie, Nuit), couverture façon Facebook
-- (photo recadrable ou mosaïque de 3 produits), palette, police, forme des boutons,
-- rubriques en plus (Drop à venir, Notre histoire, Horaires et zones).
-- Règles : tout est vérifié ici ; « Ma couleur » doit rester lisible (contraste) ;
-- couverture, logo et photo de « Notre histoire » ne sont visibles qu'après la
-- vérification YA YO (réglage premium_image_review) ; textes sans numéro ni lien.

insert into public.app_settings (key, value, label) values
  ('premium_image_review', 'true', 'Premium : images vérifiées par YA YO avant d’être visibles')
on conflict (key) do nothing;

alter table public.shop_looks
  add column template text check (template in ('lin', 'papier', 'sable', 'galerie', 'nuit')),
  add column palette text check (palette in ('lin', 'papier', 'sable', 'nuit', 'indigo', 'foret', 'corail')),
  add column custom_accent text check (custom_accent ~ '^#[0-9a-f]{6}$'),
  add column font text check (font in ('elegante', 'douce', 'moderne', 'epuree', 'affiche')),
  add column buttons text check (buttons in ('carre', 'arrondi', 'pilule')),
  add column cover_mode text not null default 'photo' check (cover_mode in ('photo', 'mosaic')),
  add column cover_focus real not null default 0.5 check (cover_focus between 0 and 1),
  add column cover_zoom real not null default 1 check (cover_zoom between 1 and 2),
  add column drop_title text check (char_length(drop_title) <= 40),
  add column drop_at timestamptz,
  add column story_text text check (char_length(story_text) <= 280),
  add column story_photo_path text,
  add column hours_text text check (char_length(hours_text) <= 200),
  -- Images envoyées, en attente de la vérification YA YO : {banner_path, logo_path, story_photo_path}.
  add column pending jsonb not null default '{}',
  add column images_rejected_at timestamptz;

/** Fond de chaque palette (même liste que src/domain/shopTemplates.ts). */
create or replace function public.palette_bg(p text) returns text language sql immutable set search_path = '' as $$
  select case p when 'papier' then '#ffffff' when 'sable' then '#efe9e1' when 'nuit' then '#121212'
    when 'indigo' then '#eef1f8' when 'foret' then '#eef5ef' when 'corail' then '#fff1ec' else '#faf8f5' end
$$;

/** Luminance relative d'une couleur #rrggbb (WCAG). */
create or replace function public.rel_luminance(h text) returns numeric language plpgsql immutable set search_path = '' as $$
declare c numeric[] := '{}'; v numeric;
begin
  for i in 0..2 loop
    v := ('x' || substr(lower(h), 2 + i * 2, 2))::bit(8)::int / 255.0;
    c := c || case when v <= 0.03928 then v / 12.92 else power((v + 0.055) / 1.055, 2.4) end;
  end loop;
  return 0.2126 * c[1] + 0.7152 * c[2] + 0.0722 * c[3];
end $$;

/** Contraste WCAG entre deux couleurs #rrggbb (1 à 21). */
create or replace function public.contrast_ratio(a text, b text) returns numeric language sql immutable set search_path = '' as $$
  select (greatest(public.rel_luminance(a), public.rel_luminance(b)) + 0.05) / (least(public.rel_luminance(a), public.rel_luminance(b)) + 0.05)
$$;

/** Ma boutique : comme avant, avec l'état de la vérification des images. */
create or replace function public.my_look() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'premium_until', s.premium_until,
    'active', coalesce(s.premium_until > now(), false),
    'trial_used', s.premium_trial_at is not null,
    'eligible', s.status = 'approved' and (jsonb_array_length(coalesce(public.rules() -> 'premium_categories', '[]')) = 0
      or exists (select 1 from jsonb_array_elements_text(public.rules() -> 'premium_categories') c where s.category = c)),
    'logo_path', s.avatar_path,
    'look', (select to_jsonb(l) - 'shop_id' from public.shop_looks l where l.shop_id = s.id)
  ) from public.shops s where s.owner_id = auth.uid()
$$;

/** P5 · Publier mon style. */
create or replace function public.publish_look(p_look jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); sh uuid; cur public.shop_looks; cur_logo text;
  known text[] := '{featured,collections,reviews,drop,story,hours}';
  feat uuid[] := coalesce(array(select (jsonb_array_elements_text(coalesce(p_look -> 'featured', '[]'::jsonb)))::uuid), '{}');
  secs text[] := coalesce(array(select jsonb_array_elements_text(coalesce(p_look -> 'sections', '["featured","collections","reviews"]'::jsonb))), '{}');
  hid text[] := coalesce(array(select jsonb_array_elements_text(coalesce(p_look -> 'hidden', '[]'::jsonb))), '{}');
  slogan text := nullif(trim(p_look ->> 'slogan'), '');
  banner text := nullif(p_look ->> 'banner_path', '');
  logo text := nullif(p_look ->> 'logo_path', '');
  story_photo text := nullif(p_look ->> 'story_photo_path', '');
  tpl text := nullif(p_look ->> 'template', '');
  pal text := nullif(p_look ->> 'palette', '');
  custom text := lower(nullif(p_look ->> 'custom_accent', ''));
  drop_title text := nullif(trim(p_look ->> 'drop_title'), '');
  drop_at timestamptz := nullif(p_look ->> 'drop_at', '')::timestamptz;
  story text := nullif(trim(p_look ->> 'story_text'), '');
  hours text := nullif(trim(p_look ->> 'hours_text'), '');
  review boolean := coalesce((public.rules() ->> 'premium_image_review')::boolean, true);
  pend jsonb := '{}'; v_banner text; v_story_photo text;
  shows text[];
begin
  select id, avatar_path into sh, cur_logo from public.shops where owner_id = me and status = 'approved';
  if sh is null then perform public.fail('NOT_APPROVED', 'L’apparence Premium est réservée aux boutiques validées.'); end if;
  if not public.premium_active(sh) then perform public.fail('NOT_PREMIUM', 'Ton abonnement Premium n’est pas actif.'); end if;
  select * into cur from public.shop_looks where shop_id = sh;

  if char_length(slogan) > 60 then perform public.fail('SLOGAN_TOO_LONG', 'Le slogan fait 60 caractères maximum.'); end if;
  if slogan is not null and (public.mask_contacts(slogan)).hit then perform public.fail('SLOGAN_CONTACT', 'Pas de numéro ni de lien dans le slogan : les échanges passent par YA YO.'); end if;
  if cardinality(feat) > 3 then perform public.fail('TOO_MANY_FEATURED', 'Choisis 3 produits vedettes au maximum.'); end if;
  if exists (select 1 from unnest(feat) f where not exists (select 1 from public.products p where p.id = f and p.shop_id = sh and p.status = 'active')) then
    perform public.fail('FEATURED_NOT_ONLINE', 'Les produits vedettes doivent être des produits en ligne de ta boutique.');
  end if;
  if cardinality(secs) <> (select count(distinct x) from unnest(secs) x) or not (known @> secs) or not (secs @> '{featured,collections,reviews}') or not (known @> hid) then
    perform public.fail('BAD_SECTIONS', 'Sections inconnues.');
  end if;
  if (banner is not null and split_part(banner, '/', 1) <> me::text) or (logo is not null and split_part(logo, '/', 1) <> me::text)
     or (story_photo is not null and split_part(story_photo, '/', 1) <> me::text) then
    perform public.fail('BAD_FILE', 'Cette image n’est pas à toi.');
  end if;
  if not coalesce(p_look ->> 'accent', 'orange') in ('orange', 'blue', 'green', 'red', 'violet', 'black') then perform public.fail('BAD_ACCENT', 'Choisis une des couleurs YA YO.'); end if;
  if tpl is not null and tpl not in ('lin', 'papier', 'sable', 'galerie', 'nuit') then perform public.fail('BAD_TEMPLATE', 'Ce template n’existe pas.'); end if;
  if pal is not null and pal not in ('lin', 'papier', 'sable', 'nuit', 'indigo', 'foret', 'corail') then perform public.fail('BAD_PALETTE', 'Cette palette n’existe pas.'); end if;
  if coalesce(p_look ->> 'font', 'elegante') not in ('elegante', 'douce', 'moderne', 'epuree', 'affiche') then perform public.fail('BAD_FONT', 'Cette police n’existe pas.'); end if;
  if coalesce(p_look ->> 'buttons', 'arrondi') not in ('carre', 'arrondi', 'pilule') then perform public.fail('BAD_BUTTONS', 'Cette forme de bouton n’existe pas.'); end if;
  if coalesce(p_look ->> 'cover_mode', 'photo') not in ('photo', 'mosaic') then perform public.fail('BAD_COVER', 'Couverture inconnue.'); end if;
  if custom is not null then
    if custom !~ '^#[0-9a-f]{6}$' then perform public.fail('BAD_COLOR', 'Couleur inconnue.'); end if;
    if public.contrast_ratio(custom, public.palette_bg(coalesce(pal, tpl, 'lin'))) < 3 then
      perform public.fail('LOW_CONTRAST', 'Cette couleur se voit mal sur le fond de ta boutique. Choisis-en une plus foncée ou plus claire.');
    end if;
  end if;

  shows := array(select x from unnest(secs) x where not x = any (hid));
  if 'drop' = any (shows) then
    if drop_title is null or drop_at is null then perform public.fail('DROP_INCOMPLETE', 'Donne un nom et une date à ton drop.'); end if;
    if drop_at <= now() or drop_at > now() + interval '90 days' then perform public.fail('DROP_DATE', 'La date du drop doit être dans les 90 prochains jours.'); end if;
  end if;
  if char_length(drop_title) > 40 then perform public.fail('DROP_TOO_LONG', 'Le nom du drop fait 40 caractères maximum.'); end if;
  if 'story' = any (shows) and story is null then perform public.fail('STORY_EMPTY', 'Écris quelques mots pour « Notre histoire ».'); end if;
  if char_length(story) > 280 then perform public.fail('STORY_TOO_LONG', '« Notre histoire » fait 280 caractères maximum.'); end if;
  if 'hours' = any (shows) and hours is null then perform public.fail('HOURS_EMPTY', 'Indique tes horaires et les communes servies.'); end if;
  if char_length(hours) > 200 then perform public.fail('HOURS_TOO_LONG', 'Horaires et zones : 200 caractères maximum.'); end if;
  if (drop_title is not null and (public.mask_contacts(drop_title)).hit) or (story is not null and (public.mask_contacts(story)).hit)
     or (hours is not null and (public.mask_contacts(hours)).hit) then
    perform public.fail('TEXT_CONTACT', 'Pas de numéro ni de lien dans tes textes : les échanges passent par YA YO.');
  end if;

  -- Images : une nouvelle image attend la vérification YA YO ; l'image déjà vérifiée reste en place.
  -- Une image retirée disparaît tout de suite (et n'attend plus rien).
  pend := coalesce(cur.pending, '{}');
  v_banner := banner; v_story_photo := story_photo;
  if banner is null or banner is not distinct from cur.banner_path then pend := pend - 'banner_path';
  elsif review then pend := pend || jsonb_build_object('banner_path', banner); v_banner := cur.banner_path; end if;
  if story_photo is null or story_photo is not distinct from cur.story_photo_path then pend := pend - 'story_photo_path';
  elsif review then pend := pend || jsonb_build_object('story_photo_path', story_photo); v_story_photo := cur.story_photo_path; end if;
  if logo is null or logo is not distinct from cur_logo then pend := pend - 'logo_path'; logo := null;
  elsif review then pend := pend || jsonb_build_object('logo_path', logo); logo := null; end if;

  insert into public.shop_looks as l (shop_id, banner_path, accent, slogan, featured, sections, hidden, visible, published_at,
      template, palette, custom_accent, font, buttons, cover_mode, cover_focus, cover_zoom, drop_title, drop_at, story_text, story_photo_path, hours_text, pending)
    values (sh, v_banner, coalesce(p_look ->> 'accent', 'orange'), slogan, feat, secs, hid, true, now(),
      tpl, pal, custom, p_look ->> 'font', p_look ->> 'buttons', coalesce(p_look ->> 'cover_mode', 'photo'),
      least(greatest(coalesce((p_look ->> 'cover_focus')::real, 0.5), 0), 1), least(greatest(coalesce((p_look ->> 'cover_zoom')::real, 1), 1), 2),
      drop_title, drop_at, story, v_story_photo, hours, pend)
  on conflict (shop_id) do update set banner_path = excluded.banner_path, accent = excluded.accent, slogan = excluded.slogan,
    featured = excluded.featured, sections = excluded.sections, hidden = excluded.hidden, visible = true, published_at = now(),
    template = excluded.template, palette = excluded.palette, custom_accent = excluded.custom_accent, font = excluded.font, buttons = excluded.buttons,
    cover_mode = excluded.cover_mode, cover_focus = excluded.cover_focus, cover_zoom = excluded.cover_zoom, drop_title = excluded.drop_title,
    drop_at = excluded.drop_at, story_text = excluded.story_text, story_photo_path = excluded.story_photo_path, hours_text = excluded.hours_text,
    pending = excluded.pending,
    images_rejected_at = case when excluded.pending = '{}'::jsonb then l.images_rejected_at end;
  if logo is not null then update public.shops set avatar_path = logo where id = sh; end if;
  return public.my_look();
end $$;

/** Vue acheteur : sans les images en attente. */
create or replace function public.shop_look(p_shop uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'banner_path', l.banner_path, 'accent', l.accent, 'slogan', l.slogan,
    'featured', (select coalesce(jsonb_agg(f), '[]'::jsonb) from unnest(l.featured) f join public.products p on p.id = f and p.status = 'active'),
    'sections', to_jsonb(l.sections), 'hidden', to_jsonb(l.hidden),
    'template', l.template, 'palette', l.palette, 'custom_accent', l.custom_accent, 'font', l.font, 'buttons', l.buttons,
    'cover_mode', l.cover_mode, 'cover_focus', l.cover_focus, 'cover_zoom', l.cover_zoom,
    'drop_title', case when l.drop_at > now() then l.drop_title end, 'drop_at', case when l.drop_at > now() then l.drop_at end,
    'story_text', l.story_text, 'story_photo_path', l.story_photo_path, 'hours_text', l.hours_text,
    'followers', (select count(*) from public.follows fo where fo.shop_id = l.shop_id),
    'reviews', (select coalesce(jsonb_agg(jsonb_build_object('rating', r.seller_rating, 'comment', (public.mask_contacts(r.comment)).masked, 'at', r.at) order by r.at desc), '[]'::jsonb)
      from (select r.* from public.order_ratings r join public.orders o on o.id = r.order_id where o.shop_id = l.shop_id order by r.at desc limit 10) r)
  ) from public.shop_looks l
  where l.shop_id = p_shop and l.visible and public.shop_is_public(p_shop) and public.premium_active(p_shop)
$$;

/** YA YO : boutiques dont des images attendent la vérification (SQL Editor ou back-office). */
create or replace function public.admin_pending_looks() returns table (shop_id uuid, shop_name text, pending jsonb, published_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then perform public.fail('FORBIDDEN', 'Réservé à YA YO.'); end if;
  return query select l.shop_id, s.name, l.pending, l.published_at from public.shop_looks l join public.shops s on s.id = l.shop_id
    where l.pending <> '{}'::jsonb order by l.published_at;
end $$;

/** YA YO : accepter (les images deviennent visibles) ou refuser les images en attente. */
create or replace function public.admin_review_look(p_shop uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare p jsonb;
begin
  if not public.is_admin() then perform public.fail('FORBIDDEN', 'Réservé à YA YO.'); end if;
  select pending into p from public.shop_looks where shop_id = p_shop for update;
  if p is null or p = '{}'::jsonb then return; end if;
  if p_approve then
    update public.shop_looks set banner_path = coalesce(p ->> 'banner_path', banner_path), story_photo_path = coalesce(p ->> 'story_photo_path', story_photo_path),
      pending = '{}', images_rejected_at = null where shop_id = p_shop;
    if p ? 'logo_path' then update public.shops set avatar_path = p ->> 'logo_path' where id = p_shop; end if;
  else
    update public.shop_looks set pending = '{}', images_rejected_at = now() where shop_id = p_shop;
  end if;
end $$;

revoke execute on function public.palette_bg(text), public.rel_luminance(text), public.contrast_ratio(text, text), public.admin_pending_looks(), public.admin_review_look(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.admin_pending_looks(), public.admin_review_look(uuid, boolean) to authenticated;
