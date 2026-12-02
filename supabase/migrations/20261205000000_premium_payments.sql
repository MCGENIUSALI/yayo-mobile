-- SV20 · Payer l'abonnement Premium par Mobile Money (pawaPay), en dollars.
-- 5 $ pour un mois, 48 $ pour un an (réglages premium_price_usd_*). Le prix est
-- relu dans la base, jamais pris de l'app. Pas de cash, pas de prélèvement
-- automatique : Mobile Money demande l'accord du vendeur à chaque paiement, donc
-- le vendeur renouvelle depuis Ma boutique. Payé avant la fin : la nouvelle
-- période s'ajoute à celle en cours.

create table public.premium_payments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  plan text not null check (plan in ('month', 'year')),
  amount numeric(8, 2) not null check (amount > 0),
  currency text not null default 'USD',
  operator public.mobile_money_operator not null,
  msisdn text not null,
  -- pending → succeeded | failed
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'failed')),
  failure_reason text,
  period_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index premium_payments_shop_idx on public.premium_payments (shop_id, created_at desc);
alter table public.premium_payments enable row level security;
revoke all on public.premium_payments from anon, authenticated;
grant all on public.premium_payments to service_role;

-- Une demande pawaPay sert soit un paiement de commandes, soit un abonnement.
alter table public.pawapay_deposits alter column checkout_id drop not null,
  alter column amount type numeric(12, 2),
  add column premium_payment_id uuid references public.premium_payments (id) on delete cascade,
  add constraint pawapay_deposits_one_target check ((checkout_id is null) <> (premium_payment_id is null));
create unique index pawapay_deposits_premium_idx on public.pawapay_deposits (premium_payment_id) where premium_payment_id is not null;

/** SV20 « Payer et activer » : crée le paiement ; la fonction Edge pawapay-deposit envoie la demande. */
create or replace function public.start_premium_payment(p_plan text, p_msisdn text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s public.shops; v_msisdn text; op public.mobile_money_operator; price numeric; k uuid;
begin
  select * into s from public.shops where owner_id = auth.uid();
  if s.id is null or s.status <> 'approved' then perform public.fail('NOT_APPROVED', 'L’apparence Premium est réservée aux boutiques validées.'); end if;
  if not coalesce((public.rules() ->> 'premium_enabled')::boolean, false) and not public.premium_active(s.id) then
    perform public.fail('PREMIUM_CLOSED', 'Premium ouvre bientôt sur YA YO.');
  end if;
  if not ((public.my_look() ->> 'eligible')::boolean) then perform public.fail('PREMIUM_CATEGORY', 'Premium est d’abord proposé aux boutiques Mode.'); end if;
  if not coalesce((public.rules() ->> 'momo_enabled')::boolean, false) then perform public.fail('MOMO_CLOSED', 'Le paiement Mobile Money arrive bientôt sur YA YO.'); end if;
  if p_plan not in ('month', 'year') then perform public.fail('BAD_PLAN', 'Choisis un abonnement mensuel ou annuel.'); end if;
  price := (public.rules() ->> case p_plan when 'month' then 'premium_price_usd_month' else 'premium_price_usd_year' end)::numeric;
  if price is null or price <= 0 then perform public.fail('NO_PRICE', 'Le prix de Premium n’est pas encore fixé.'); end if;
  v_msisdn := public.normalize_phone(p_msisdn);
  op := public.operator_of(v_msisdn);
  if op is null then perform public.fail('UNKNOWN_OPERATOR', 'Ce numéro n’est ni M-Pesa, ni Orange Money, ni Airtel Money.'); end if;
  if exists (select 1 from public.premium_payments where shop_id = s.id and status = 'pending' and created_at > now() - interval '10 minutes') then
    perform public.fail('PAYMENT_PENDING', 'Un paiement Premium est déjà en cours. Valide-le sur ton téléphone.');
  end if;
  insert into public.premium_payments (shop_id, plan, amount, operator, msisdn) values (s.id, p_plan, price, op, v_msisdn) returning id into k;
  return k;
end $$;

/** Statut vérifié chez pawaPay (fonctions Edge, rôle service) : un succès prolonge Premium. */
create or replace function public.premium_payment_result(p_payment uuid, p_outcome text, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.premium_payments; until_ timestamptz;
begin
  select * into p from public.premium_payments where id = p_payment for update;
  if p.id is null or p.status <> 'pending' then return; end if;
  if p_outcome = 'approved' then
    update public.shops set premium_until = greatest(coalesce(premium_until, now()), now()) + case p.plan when 'month' then interval '1 month' else interval '1 year' end
      where id = p.shop_id returning premium_until into until_;
    update public.premium_payments set status = 'succeeded', period_until = until_, updated_at = now() where id = p.id;
  else
    update public.premium_payments set status = 'failed', failure_reason = coalesce(p_reason, p_outcome), updated_at = now() where id = p.id;
  end if;
end $$;

/** SV20 : où en est mon paiement (l'app le relit pendant que le vendeur valide sur son téléphone). */
create or replace function public.my_premium_payment(p_payment uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('status', p.status, 'failure', p.failure_reason, 'until', p.period_until)
  from public.premium_payments p join public.shops s on s.id = p.shop_id
  where p.id = p_payment and s.owner_id = auth.uid()
$$;

revoke execute on function public.start_premium_payment(text, text), public.premium_payment_result(uuid, text, text), public.my_premium_payment(uuid)
  from public, anon, authenticated;
grant execute on function public.start_premium_payment(text, text), public.my_premium_payment(uuid) to authenticated;
grant execute on function public.premium_payment_result(uuid, text, text) to service_role;
