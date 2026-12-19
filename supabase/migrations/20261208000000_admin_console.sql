-- Console YA YO (demandée le 2026-12-03) : valider boutiques, livreurs et images Premium
-- sans passer par le SQL Editor. Tout est réservé aux comptes admin (profiles.is_admin).

/** File d'attente : boutiques et livreurs « pending », images Premium en attente. */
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
        'zone', c.zone, 'id_document_path', c.id_document_path, 'license_path', c.license_path, 'created_at', c.created_at
      ) order by c.created_at)
      from public.couriers c join public.profiles p on p.id = c.user_id
      where c.status = 'pending'), '[]'::jsonb),
    'looks', coalesce((select jsonb_agg(to_jsonb(l)) from public.admin_pending_looks() l), '[]'::jsonb)
  );
end $$;

/** Décision sur une boutique : approved, rejected ou suspended (note facultative, gardée avec les pièces). */
create or replace function public.admin_decide_shop(p_shop uuid, p_status public.review_status, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then perform public.fail('FORBIDDEN', 'Réservé à YA YO.'); end if;
  if p_status = 'pending' then perform public.fail('BAD_STATUS', 'Choisis valider, refuser ou suspendre.'); end if;
  update public.shops set status = p_status where id = p_shop;
  if not found then perform public.fail('NOT_FOUND', 'Boutique introuvable.'); end if;
  update public.shop_kyc set reviewed_at = now(), review_note = nullif(trim(p_note), '') where shop_id = p_shop;
end $$;

/** Décision sur un livreur. */
create or replace function public.admin_decide_courier(p_user uuid, p_status public.review_status) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then perform public.fail('FORBIDDEN', 'Réservé à YA YO.'); end if;
  if p_status = 'pending' then perform public.fail('BAD_STATUS', 'Choisis valider, refuser ou suspendre.'); end if;
  update public.couriers set status = p_status where user_id = p_user;
  if not found then perform public.fail('NOT_FOUND', 'Livreur introuvable.'); end if;
end $$;

revoke execute on function public.admin_review_queue(), public.admin_decide_shop(uuid, public.review_status, text),
  public.admin_decide_courier(uuid, public.review_status) from public, anon;
grant execute on function public.admin_review_queue(), public.admin_decide_shop(uuid, public.review_status, text),
  public.admin_decide_courier(uuid, public.review_status) to authenticated;
grant execute on all functions in schema public to service_role;
