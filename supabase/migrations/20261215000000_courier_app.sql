-- App livreur branchée sur le serveur (L1 à L14).
--   · L2 : la carte grise et le selfie avec la pièce sont gardés avec le dossier.
--   · L4 / L12 : « Disponible » passe par courier_set_online : en ligne, les
--     commandes prêtes qui attendent un livreur sont proposées tout de suite ;
--     hors ligne, les missions encore proposées partent à un autre livreur.
--   · D2, V6, V7 : la carte du livreur (prénom + initiale, véhicule, note) est
--     lisible par l'acheteur et le vendeur de la commande, jamais son téléphone.

alter table public.couriers
  add column if not exists registration_path text,
  add column if not exists selfie_path text;

grant insert (registration_path, selfie_path) on public.couriers to authenticated;
grant update (registration_path, selfie_path) on public.couriers to authenticated;

/** L4 / L12 · Disponible ou non. */
create or replace function public.courier_set_online(p_online boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.couriers; r record;
begin
  select * into c from public.couriers where user_id = auth.uid() for update;
  if c.user_id is null then perform public.fail('NOT_COURIER', 'Inscris-toi d’abord comme livreur.'); end if;
  if c.status <> 'approved' then perform public.fail('NOT_VERIFIED', 'Ton compte livreur doit être validé pour recevoir des missions.'); end if;
  update public.couriers set online = coalesce(p_online, false) where user_id = c.user_id;
  if coalesce(p_online, false) then
    perform public.dispatch_waiting();
  else
    -- Les missions proposées et pas encore acceptées partent à un autre livreur.
    for r in select id from public.orders where courier_id = c.user_id and delivery = 'assigned' and cancelled_at is null for update loop
      update public.orders set courier_id = null, delivery = 'unassigned', proposed_at = null where id = r.id;
      perform public.log_event(r.id, null, 'courier', 'courier.offline');
      perform public.dispatch_order(r.id);
    end loop;
  end if;
end $$;

/** Carte du livreur des commandes que le compte peut voir (acheteur, vendeur, le livreur lui-même, YA YO). */
create or replace function public.order_courier_cards(p_orders uuid[])
returns table (order_id uuid, name text, vehicle text, rating numeric)
language sql stable security definer set search_path = '' as $$
  select o.id,
         coalesce(nullif(split_part(trim(p.name), ' ', 1), ''), 'Livreur')
           || case when trim(p.name) like '% %' then ' ' || left(regexp_replace(trim(p.name), '^.*\s', ''), 1) || '.' else '' end,
         c.transport::text, c.rating
  from public.orders o
  join public.couriers c on c.user_id = o.courier_id
  join public.profiles p on p.id = o.courier_id
  where o.id = any (p_orders) and public.can_see_order(o.id)
$$;

/** Console YA YO : la file des livreurs montre aussi la carte grise et le selfie. */
create or replace function public.admin_review_queue() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then perform public.fail('FORBIDDEN', 'Réservé à YA YO.'); end if;
  return jsonb_build_object(
    'shops', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'handle', s.handle, 'category', s.category, 'commune', s.commune,
        'owner', p.name, 'phone', p.phone, 'email', p.email, 'submitted_at', k.submitted_at,
        'id_document_path', k.id_document_path, 'selfie_path', k.selfie_path, 'created_at', s.created_at
      ) order by coalesce(k.submitted_at, s.created_at))
      from public.shops s join public.profiles p on p.id = s.owner_id left join public.shop_kyc k on k.shop_id = s.id
      where s.status = 'pending'), '[]'::jsonb),
    'couriers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', c.user_id, 'name', p.name, 'phone', p.phone, 'email', p.email, 'transport', c.transport, 'plate', c.plate,
        'zone', c.zone, 'id_document_path', c.id_document_path, 'license_path', c.license_path,
        'registration_path', c.registration_path, 'selfie_path', c.selfie_path, 'created_at', c.created_at
      ) order by c.created_at)
      from public.couriers c join public.profiles p on p.id = c.user_id
      where c.status = 'pending'), '[]'::jsonb),
    'looks', coalesce((select jsonb_agg(to_jsonb(l)) from public.admin_pending_looks() l), '[]'::jsonb)
  );
end $$;

revoke execute on function public.courier_set_online(boolean), public.order_courier_cards(uuid[]) from public, anon;
grant execute on function public.courier_set_online(boolean), public.order_courier_cards(uuid[]) to authenticated;
grant execute on all functions in schema public to service_role;
