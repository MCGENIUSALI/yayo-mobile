-- US-33d · Renouveler Premium et fin de l'abonnement (règles validées par Rich-man le 13 déc.).
--   · L'apparence Premium s'arrête d'elle-même à l'échéance : tout passe par
--     premium_active() (premium_until > now()). Produits, avis et commandes ne
--     bougent pas ; les réglages Premium sont gardés pour la réactivation.
--   · Rappel J-3 et avis de fin par SMS : une ligne premium_notices par boutique,
--     par type et par échéance (jamais deux fois le même SMS). La fonction Edge
--     premium-reminders les envoie, appelée par la tâche planifiée yayo-premium
--     (supabase/cron.sql).

insert into public.app_settings (key, value, label) values
  ('premium_reminder_days', '3', 'Premium : rappel par SMS avant la fin (jours)'),
  ('premium_sms_enabled', 'true', 'Premium : SMS de rappel et de fin envoyés')
on conflict (key) do nothing;

create table public.premium_notices (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  kind text not null check (kind in ('reminder', 'expired')),
  -- L'échéance concernée : un renouvellement ouvre une nouvelle échéance, donc un nouveau rappel.
  period_until timestamptz not null,
  -- pending → sent | failed | no_phone
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'no_phone')),
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (shop_id, kind, period_until)
);
alter table public.premium_notices enable row level security;
revoke all on public.premium_notices from public, anon, authenticated;
grant all on public.premium_notices to service_role;

/**
 * Prépare les SMS dus et les rend à la fonction Edge : rappel quand l'échéance
 * tombe dans les N jours, avis de fin quand elle est passée (depuis moins de
 * 2 jours, pour ne pas écrire aux anciennes boutiques). Un envoi raté est
 * retenté au passage suivant, pendant 24 h.
 */
create or replace function public.premium_notices_due() returns table (id uuid, kind text, phone text, period_until timestamptz)
language plpgsql security definer set search_path = '' as $$
declare days int := coalesce(public.setting_int('premium_reminder_days'), 3);
begin
  if not coalesce((public.rules() ->> 'premium_sms_enabled')::boolean, false) then return; end if;
  insert into public.premium_notices (shop_id, kind, period_until)
    select s.id, 'reminder', s.premium_until from public.shops s
    where s.status = 'approved' and s.premium_until > now() and s.premium_until <= now() + make_interval(days => days)
  on conflict do nothing;
  insert into public.premium_notices (shop_id, kind, period_until)
    select s.id, 'expired', s.premium_until from public.shops s
    where s.status = 'approved' and s.premium_until <= now() and s.premium_until > now() - interval '2 days'
  on conflict do nothing;
  -- Un rappel devenu inutile (boutique renouvelée ou déjà terminée) n'est pas envoyé.
  update public.premium_notices n set status = 'failed', error = 'OUTDATED'
    from public.shops s
    where s.id = n.shop_id and n.status = 'pending'
      and (s.premium_until is distinct from n.period_until or (n.kind = 'reminder' and s.premium_until <= now()));
  return query
    select n.id, n.kind, coalesce(p.phone, s.payout_phone), n.period_until
    from public.premium_notices n
    join public.shops s on s.id = n.shop_id
    join public.profiles p on p.id = s.owner_id
    where n.status = 'pending' and n.created_at > now() - interval '24 hours'
    order by n.created_at
    limit 200;
end $$;

/** Résultat d'un envoi (fonction Edge). */
create or replace function public.premium_notice_done(p_notice uuid, p_status text, p_error text default null) returns void
language sql security definer set search_path = '' as $$
  update public.premium_notices
  set status = p_status, error = left(p_error, 300), sent_at = case when p_status = 'sent' then now() end
  where id = p_notice and status = 'pending' and p_status in ('sent', 'failed', 'no_phone')
$$;

revoke execute on function public.premium_notices_due(), public.premium_notice_done(uuid, text, text) from public, anon, authenticated;
grant execute on function public.premium_notices_due(), public.premium_notice_done(uuid, text, text) to service_role;
