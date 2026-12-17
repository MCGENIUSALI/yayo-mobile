-- Makuta (Wolf Technologies) : une ligne par demande de paiement envoyée à Makuta.
-- Même rôle que pawapay_deposits : réservé au rôle service (fonctions Edge), jamais lu par l'app.
-- id = thirdPartyReference envoyé à Makuta ; makuta_id = l'id que Makuta renvoie.
-- Rien ne change pour les paiements tant que payment_provider vaut 'pawapay'.
create table if not exists public.makuta_transactions (
  id uuid primary key default gen_random_uuid(),
  checkout_id uuid references public.checkouts (id) on delete cascade,
  premium_payment_id uuid references public.premium_payments (id) on delete cascade,
  attempt int not null default 1,
  operator text not null,
  phone text not null,
  amount numeric not null check (amount > 0),
  currency text not null default 'CDF',
  -- initiating → accepted | rejected, puis completed | failed | review (statut relu chez Makuta).
  status text not null default 'initiating',
  makuta_id text unique,
  redirect_url text,
  failure_code text,
  message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint makuta_transactions_one_target check ((checkout_id is null) <> (premium_payment_id is null))
);
create unique index if not exists makuta_transactions_checkout_idx on public.makuta_transactions (checkout_id, attempt) where checkout_id is not null;
create unique index if not exists makuta_transactions_premium_idx on public.makuta_transactions (premium_payment_id) where premium_payment_id is not null;

alter table public.makuta_transactions enable row level security;
revoke all on public.makuta_transactions from public, anon, authenticated;
grant all on public.makuta_transactions to service_role;
