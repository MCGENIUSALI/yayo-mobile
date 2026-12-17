-- Suivi du livreur en direct (D2, L5, L6 · 2026-12-17).
--   · Le téléphone du livreur envoie sa position GPS pendant une mission
--     (vers la boutique, puis vers le client) : toutes les ~10 s ou tous les 30 m.
--   · Une seule ligne par livreur : la dernière position. Pas d'historique.
--   · Lue seulement par le livreur lui-même, l'acheteur et le vendeur d'une
--     commande qu'il transporte en ce moment (picking_up, delivering), et YA YO.
--     Dès la livraison, plus personne d'autre ne la voit.
--   · Diffusée par Supabase Realtime (la base applique ces règles de lecture
--     à chaque abonné).

create table if not exists public.courier_positions (
  courier_id uuid primary key references public.profiles (id) on delete cascade,
  lat numeric(8, 5) not null,
  lng numeric(8, 5) not null,
  heading smallint check (heading between 0 and 359),
  speed_kmh smallint check (speed_kmh between 0 and 250),
  accuracy_m int check (accuracy_m >= 0),
  updated_at timestamptz not null default now(),
  -- Même limite que les adresses : Kinshasa seulement.
  constraint courier_positions_kinshasa check (lat between -5.1 and -3.9 and lng between 15.0 and 16.7)
);

alter table public.courier_positions enable row level security;

/** Le compte peut-il voir la position de ce livreur maintenant ? */
create or replace function public.can_see_courier_position(p_courier uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_courier = auth.uid()
      or public.is_admin()
      or exists (select 1 from public.orders o
                 where o.courier_id = p_courier
                   and o.delivery in ('picking_up', 'delivering')
                   and o.cancelled_at is null
                   and (o.buyer_id = auth.uid() or o.shop_id = public.my_shop_id()))
$$;

drop policy if exists "position : livreur, client et vendeur de la mission" on public.courier_positions;
create policy "position : livreur, client et vendeur de la mission" on public.courier_positions
  for select using (public.can_see_courier_position(courier_id));

-- Écriture uniquement par la fonction ci-dessous.
revoke all on public.courier_positions from anon, authenticated;
grant select on public.courier_positions to authenticated;

/**
 * L5 / L6 · Le téléphone du livreur envoie sa position. Rangée seulement s'il a
 * une mission en cours ; sinon sa dernière position est effacée. Renvoie true
 * si la position est partagée.
 */
create or replace function public.courier_report_position(
  p_lat numeric, p_lng numeric, p_heading numeric default null, p_speed_kmh numeric default null, p_accuracy_m numeric default null
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); last timestamptz;
begin
  if me is null or not exists (select 1 from public.couriers where user_id = me and status = 'approved') then
    perform public.fail('NOT_COURIER', 'Réservé aux livreurs validés.');
  end if;
  if not exists (select 1 from public.orders where courier_id = me and delivery in ('picking_up', 'delivering') and cancelled_at is null) then
    delete from public.courier_positions where courier_id = me;
    return false;
  end if;
  if p_lat is null or p_lng is null or p_lat not between -5.1 and -3.9 or p_lng not between 15.0 and 16.7 then
    -- Hors de Kinshasa ou GPS faux : on garde la dernière bonne position.
    return false;
  end if;
  -- Pas plus d'une position toutes les 3 s (protège Realtime).
  select updated_at into last from public.courier_positions where courier_id = me;
  if last is not null and last > now() - interval '3 seconds' then return true; end if;
  insert into public.courier_positions as cp (courier_id, lat, lng, heading, speed_kmh, accuracy_m, updated_at)
  values (me, round(p_lat, 5), round(p_lng, 5),
          case when p_heading between 0 and 360 then (round(p_heading)::int % 360) end,
          case when p_speed_kmh between 0 and 250 then round(p_speed_kmh) end,
          case when p_accuracy_m >= 0 then least(round(p_accuracy_m), 100000) end,
          now())
  on conflict (courier_id) do update
    set lat = excluded.lat, lng = excluded.lng, heading = excluded.heading,
        speed_kmh = excluded.speed_kmh, accuracy_m = excluded.accuracy_m, updated_at = excluded.updated_at;
  return true;
end $$;

/**
 * D2 · Ce que la carte de suivi affiche : la boutique, le point de livraison et,
 * pendant la mission, la dernière position du livreur. Les points sans GPS
 * prennent le centre de leur commune (place_point).
 */
create or replace function public.order_live_map(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o public.orders; s public.shops; a public.addresses; sp record; ap record; pos public.courier_positions;
begin
  if not public.can_see_order(p_order) then perform public.fail('FORBIDDEN', 'Commande introuvable.'); end if;
  select * into o from public.orders where id = p_order;
  select * into s from public.shops where id = o.shop_id;
  select * into a from public.addresses where id = o.address_id;
  select * into sp from public.place_point(s.lat, s.lng, s.city, s.commune);
  select * into ap from public.place_point(a.lat, a.lng, coalesce(a.city, 'Kinshasa'), coalesce(a.commune, o.buyer_commune));
  if o.courier_id is not null and public.can_see_courier_position(o.courier_id) and o.delivery in ('picking_up', 'delivering') then
    select * into pos from public.courier_positions where courier_id = o.courier_id;
  end if;
  return jsonb_build_object(
    'courier_id', case when o.delivery in ('picking_up', 'delivering') then o.courier_id end,
    'shop', jsonb_build_object('lat', sp.lat, 'lng', sp.lng),
    'dropoff', jsonb_build_object('lat', ap.lat, 'lng', ap.lng),
    'courier', case when pos.courier_id is null then null else jsonb_build_object(
      'lat', pos.lat, 'lng', pos.lng, 'heading', pos.heading, 'speed_kmh', pos.speed_kmh,
      'accuracy_m', pos.accuracy_m, 'updated_at', pos.updated_at) end
  );
end $$;

-- Mission terminée, annulée ou repassée à un autre livreur : la position s'efface
-- si le livreur n'a plus aucune mission en cours.
create or replace function public.clear_courier_position() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.courier_id is not null
     and (new.courier_id is distinct from old.courier_id or new.delivery not in ('picking_up', 'delivering') or new.cancelled_at is not null)
     and not exists (select 1 from public.orders where courier_id = old.courier_id and delivery in ('picking_up', 'delivering') and cancelled_at is null) then
    delete from public.courier_positions where courier_id = old.courier_id;
  end if;
  return new;
end $$;

drop trigger if exists orders_clear_courier_position on public.orders;
create trigger orders_clear_courier_position after update of delivery, courier_id, cancelled_at on public.orders
  for each row execute function public.clear_courier_position();

revoke execute on function public.can_see_courier_position(uuid), public.courier_report_position(numeric, numeric, numeric, numeric, numeric),
  public.order_live_map(uuid), public.clear_courier_position() from public, anon;
grant execute on function public.can_see_courier_position(uuid), public.courier_report_position(numeric, numeric, numeric, numeric, numeric),
  public.order_live_map(uuid) to authenticated;
grant execute on all functions in schema public to service_role;

-- Diffusion en temps réel.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'courier_positions') then
    alter publication supabase_realtime add table public.courier_positions;
  end if;
end $$;
