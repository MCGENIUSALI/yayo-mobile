-- Retrait des gains d'affiliation vers Mobile Money (pawaPay).
-- Fermé par défaut (withdrawal_enabled = false) : YA YO l'ouvre après un test en bac à sable.
-- Les gains retirés sortent du solde dès la demande ; une demande refusée ou échouée les rend.

insert into public.app_settings (key, value, label) values
  ('withdrawal_enabled', 'false', 'Retrait des gains d’affiliation vers Mobile Money'),
  ('withdrawal_min_fc', '5000', 'Montant minimum d’un retrait (FC)')
on conflict (key) do nothing;

create table public.affiliate_withdrawals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id),
  amount int not null check (amount > 0),
  operator public.mobile_money_operator not null,
  msisdn text not null check (msisdn ~ '^\+243[0-9]{9}$'),
  -- requested : demandée, pas encore envoyée à pawaPay ; accepted : envoyée ; completed : versée ;
  -- failed : refusée ou échouée (gains rendus) ; review : à vérifier par YA YO (montant ou statut inattendu).
  status text not null default 'requested' check (status in ('requested', 'accepted', 'completed', 'failed', 'review')),
  failure_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index affiliate_withdrawals_user_idx on public.affiliate_withdrawals (user_id, created_at desc);
alter table public.affiliate_withdrawals enable row level security;
revoke all on public.affiliate_withdrawals from anon, authenticated;
grant select on public.affiliate_withdrawals to authenticated;
create policy "retraits : les siens" on public.affiliate_withdrawals for select using (user_id = auth.uid() or public.is_admin());

-- Le solde retire les retraits en cours ou versés (pas ceux qui ont échoué).
create or replace function public.affiliate_balance(p_user uuid) returns int
language sql stable security definer set search_path = '' as $$
  select greatest(0,
    coalesce((select sum(o.affiliate_fee) from public.orders o where o.affiliate_id = p_user and o.payment = 'released'), 0)
    - coalesce((select sum(case when l.kind = 'spend' then l.amount else - l.amount end) from public.affiliate_credit_ledger l where l.user_id = p_user), 0)
    - coalesce((select sum(w.amount) from public.affiliate_withdrawals w where w.user_id = p_user and w.status <> 'failed'), 0)
  )::int
$$;

/** Demande de retrait : réserve les gains et crée la ligne que la fonction Edge enverra à pawaPay. */
create or replace function public.request_withdrawal(p_amount int, p_msisdn text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_phone text;
  v_id uuid;
begin
  if me is null then perform public.fail('NOT_SIGNED_IN', 'Connecte-toi pour retirer tes gains.'); end if;
  if not public.affiliation_open() or not coalesce((public.rules() ->> 'withdrawal_enabled')::boolean, false) then
    perform public.fail('WITHDRAWAL_CLOSED', 'Le retrait des gains arrive bientôt sur YA YO.');
  end if;
  v_phone := public.normalize_phone(p_msisdn);
  if v_phone is null or public.operator_of(v_phone) is null then
    perform public.fail('UNKNOWN_OPERATOR', 'Ce numéro n’est ni M-Pesa, ni Orange Money, ni Airtel Money.');
  end if;
  if p_amount is null or p_amount < public.setting_int('withdrawal_min_fc') then
    perform public.fail('AMOUNT_TOO_LOW', format('Le retrait minimum est de %s FC.', public.setting_int('withdrawal_min_fc')));
  end if;
  -- Verrou par utilisateur : deux demandes en même temps ne dépassent pas le solde.
  perform 1 from public.profiles where id = me for update;
  if p_amount > public.affiliate_balance(me) then perform public.fail('BALANCE_SHORT', 'Ton solde de gains est plus petit que ce montant.'); end if;
  if exists (select 1 from public.affiliate_withdrawals where user_id = me and status in ('requested', 'accepted')) then
    perform public.fail('WITHDRAWAL_PENDING', 'Un retrait est déjà en cours. Attends qu’il soit terminé.');
  end if;
  insert into public.affiliate_withdrawals (user_id, amount, operator, msisdn)
  values (me, p_amount, public.operator_of(v_phone), v_phone) returning id into v_id;
  return v_id;
end $$;

revoke execute on function public.request_withdrawal(int, text) from public, anon, authenticated;
grant execute on function public.request_withdrawal(int, text) to authenticated;
grant execute on function public.affiliate_balance(uuid) to service_role;
grant all on public.affiliate_withdrawals to service_role;
