-- Livraison, carte et communes (2026-12-05).
-- 1. Les 24 communes de Kinshasa, avec un point central approximatif, servies à l'app
--    (liste des communes) et au calcul de la livraison. YA YO ne couvre que Kinshasa.
-- 2. Le point placé sur la carte par l'acheteur (C2b « Point placé sur la carte ») est
--    gardé sur l'adresse ; une boutique peut aussi avoir un point (rempli plus tard).
-- 3. estimate_delivery_quotes : devis de secours quand OpenRouteService ne répond pas
--    (clé, quota, point hors route). Distance à vol d'oiseau × 1,35 pour les détours,
--    durée à 18 km/h de moyenne, même barème (delivery_price) que les devis routés.

create table if not exists public.communes (
  city text not null default 'Kinshasa',
  name text not null,
  lat numeric(8, 5) not null,
  lng numeric(8, 5) not null,
  primary key (city, name)
);
alter table public.communes enable row level security;
drop policy if exists "communes : lecture publique" on public.communes;
create policy "communes : lecture publique" on public.communes for select using (true);
grant select on public.communes to anon, authenticated;

insert into public.communes (city, name, lat, lng) values
  ('Kinshasa', 'Bandalungwa', -4.3434, 15.2853),
  ('Kinshasa', 'Barumbu', -4.3145, 15.3262),
  ('Kinshasa', 'Bumbu', -4.3720, 15.2910),
  ('Kinshasa', 'Gombe', -4.3040, 15.3000),
  ('Kinshasa', 'Kalamu', -4.3445, 15.3125),
  ('Kinshasa', 'Kasa-Vubu', -4.3350, 15.2985),
  ('Kinshasa', 'Kimbanseke', -4.4300, 15.3950),
  ('Kinshasa', 'Kinshasa', -4.3250, 15.3120),
  ('Kinshasa', 'Kintambo', -4.3300, 15.2700),
  ('Kinshasa', 'Kisenso', -4.4050, 15.3450),
  ('Kinshasa', 'Lemba', -4.3800, 15.3200),
  ('Kinshasa', 'Limete', -4.3550, 15.3450),
  ('Kinshasa', 'Lingwala', -4.3220, 15.2980),
  ('Kinshasa', 'Makala', -4.3750, 15.3050),
  ('Kinshasa', 'Maluku', -4.0630, 15.5300),
  ('Kinshasa', 'Masina', -4.3850, 15.3900),
  ('Kinshasa', 'Matete', -4.3900, 15.3400),
  ('Kinshasa', 'Mont-Ngafula', -4.4400, 15.2700),
  ('Kinshasa', 'Ndjili', -4.4000, 15.3700),
  ('Kinshasa', 'Ngaba', -4.3850, 15.3200),
  ('Kinshasa', 'Ngaliema', -4.3600, 15.2400),
  ('Kinshasa', 'Ngiri-Ngiri', -4.3550, 15.2970),
  ('Kinshasa', 'Nsele', -4.3750, 15.4900),
  ('Kinshasa', 'Selembao', -4.3900, 15.2850)
on conflict (city, name) do update set lat = excluded.lat, lng = excluded.lng;

-- Point de l'adresse (dans les limites de Kinshasa).
alter table public.addresses
  add column if not exists lat numeric(8, 5),
  add column if not exists lng numeric(8, 5),
  add column if not exists accuracy_m int,
  add column if not exists located_at timestamptz;
alter table public.addresses drop constraint if exists addresses_point_kinshasa;
alter table public.addresses add constraint addresses_point_kinshasa check (
  (lat is null and lng is null)
  or (lat between -5.1 and -3.9 and lng between 15.0 and 16.7)
);
grant insert (lat, lng, accuracy_m, located_at), update (lat, lng, accuracy_m, located_at) on public.addresses to authenticated;

alter table public.shops
  add column if not exists lat numeric(8, 5),
  add column if not exists lng numeric(8, 5);

/** Point de départ ou d'arrivée : le point placé, sinon le centre de la commune, sinon le centre de Kinshasa. */
create or replace function public.place_point(p_lat numeric, p_lng numeric, p_city text, p_commune text, out lat numeric, out lng numeric)
language sql stable set search_path = '' as $$
  select coalesce(p_lat, c.lat, -4.325), coalesce(p_lng, c.lng, 15.312)
  from (select 1) one
  left join public.communes c on c.city = coalesce(p_city, 'Kinshasa') and lower(c.name) = lower(trim(p_commune))
  limit 1
$$;

/** Distance à vol d'oiseau en km (formule de haversine). */
create or replace function public.crow_km(a_lat numeric, a_lng numeric, b_lat numeric, b_lng numeric) returns numeric
language sql immutable set search_path = '' as $$
  select (2 * 6371 * asin(sqrt(
    power(sin(radians((b_lat - a_lat)::float8) / 2), 2)
    + cos(radians(a_lat::float8)) * cos(radians(b_lat::float8)) * power(sin(radians((b_lng - a_lng)::float8) / 2), 2)
  )))::numeric
$$;

create or replace function public.estimate_delivery_quotes(p_address uuid, p_shops uuid[]) returns setof public.delivery_quotes
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  addr public.addresses;
  s public.shops;
  a_pt record;
  s_pt record;
  km numeric;
  n int;
begin
  if me is null then perform public.fail('NOT_SIGNED_IN', 'Connecte-toi pour calculer la livraison.'); end if;
  select * into addr from public.addresses where id = p_address and user_id = me;
  if addr.id is null then perform public.fail('NO_ADDRESS', 'Choisis une adresse de livraison.'); end if;
  n := coalesce(array_length(p_shops, 1), 0);
  if n = 0 or n > 10 then perform public.fail('BAD_REQUEST', 'Adresse ou boutiques manquantes.'); end if;
  if (select count(*) from public.shops where id = any (p_shops)) <> (select count(distinct x) from unnest(p_shops) x) then
    perform public.fail('UNAVAILABLE', 'Une boutique de ton panier n’est plus disponible.');
  end if;
  select * into a_pt from public.place_point(addr.lat, addr.lng, addr.city, addr.commune);
  for s in select * from public.shops where id = any (p_shops) loop
    if s.status <> 'approved' then perform public.fail('UNAVAILABLE', 'Une boutique de ton panier n’est plus disponible.'); end if;
    select * into s_pt from public.place_point(s.lat, s.lng, s.city, s.commune);
    km := greatest(0.5, public.crow_km(s_pt.lat, s_pt.lng, a_pt.lat, a_pt.lng) * 1.35);
    return next public.save_delivery_quote(me, addr.id, s.id, km, ceil(km / 18 * 60)::int);
  end loop;
end $$;
revoke execute on function public.estimate_delivery_quotes(uuid, uuid[]) from public, anon;
grant execute on function public.estimate_delivery_quotes(uuid, uuid[]) to authenticated;
