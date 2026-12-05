-- Mobile Money via pawaPay (bac à sable d'abord).
-- Les fonctions Edge pawapay-deposit et pawapay-callback écrivent ici avec le
-- rôle service ; l'app ne lit ni n'écrit cette table.

-- Mobile Money reste fermé tant qu'un paiement de bout en bout n'a pas été vérifié.
insert into public.app_settings (key, value, label, public) values
  ('momo_enabled', 'false', 'Paiement Mobile Money ouvert (pawaPay)', true)
on conflict (key) do nothing;

/** Une demande envoyée à pawaPay : une par essai (checkout + attempt). */
create table public.pawapay_deposits (
  deposit_id uuid primary key,
  checkout_id uuid not null references public.checkouts (id) on delete cascade,
  attempt int not null,
  provider text not null,
  phone text not null,
  amount int not null check (amount > 0),
  currency text not null default 'CDF',
  -- initiating → accepted | rejected, puis completed | failed (réponse finale vérifiée auprès de pawaPay).
  status text not null default 'initiating',
  failure_code text,
  provider_tx text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (checkout_id, attempt)
);
alter table public.pawapay_deposits enable row level security;
revoke all on public.pawapay_deposits from public, anon, authenticated;
grant all on public.pawapay_deposits to service_role;

/** Mobile Money et carte refusés tant que le réglage ne les ouvre pas (le serveur, pas seulement l'app). */
create or replace function public.guard_online_checkout() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.method = 'card' and (tg_op = 'INSERT' or old.method <> 'card' or new.attempt <> old.attempt) then
    perform public.fail('CARD_CLOSED', 'Le paiement par carte n’est pas encore ouvert.');
  end if;
  if new.method = 'mobile_money' and (tg_op = 'INSERT' or old.method <> 'mobile_money' or new.attempt <> old.attempt)
     and not coalesce((public.rules() ->> 'momo_enabled')::boolean, false) then
    perform public.fail('MOMO_CLOSED', 'Le paiement Mobile Money arrive bientôt sur YA YO.');
  end if;
  return new;
end $$;
create trigger checkouts_guard_online before insert or update of method, attempt on public.checkouts
  for each row execute function public.guard_online_checkout();

revoke execute on function public.guard_online_checkout() from public, anon, authenticated;
grant execute on function public.guard_online_checkout() to service_role;
