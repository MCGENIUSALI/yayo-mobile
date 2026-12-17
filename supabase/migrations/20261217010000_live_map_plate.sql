-- D2 v2 « Suivi en direct » (2026-12-17) : la carte renvoie aussi la plaque et le
-- véhicule du livreur pendant la mission (feuille du bas, comme validé dans le Figma).

/**
 * D2 · Ce que la carte de suivi affiche : la boutique, le point de livraison et,
 * pendant la mission, la dernière position du livreur. Les points sans GPS
 * prennent le centre de leur commune (place_point).
 */
create or replace function public.order_live_map(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o public.orders; s public.shops; a public.addresses; sp record; ap record; pos public.courier_positions; cr public.couriers;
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
  if o.courier_id is not null and o.delivery in ('picking_up', 'delivering') then
    select * into cr from public.couriers where user_id = o.courier_id;
  end if;
  return jsonb_build_object(
    'courier_id', case when o.delivery in ('picking_up', 'delivering') then o.courier_id end,
    'shop', jsonb_build_object('lat', sp.lat, 'lng', sp.lng),
    'dropoff', jsonb_build_object('lat', ap.lat, 'lng', ap.lng),
    -- D2 v2 : plaque et véhicule, montrés sur la feuille du bas pendant la mission.
    'plate', cr.plate,
    'transport', cr.transport,
    'courier', case when pos.courier_id is null then null else jsonb_build_object(
      'lat', pos.lat, 'lng', pos.lng, 'heading', pos.heading, 'speed_kmh', pos.speed_kmh,
      'accuracy_m', pos.accuracy_m, 'updated_at', pos.updated_at) end
  );
end $$;

