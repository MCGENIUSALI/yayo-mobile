-- Taux du jour de la Banque Centrale du Congo pour l'équivalent en dollars affiché sous les prix en FC.
-- Une ligne par jour de valeur, écrite par la fonction Edge bcc-rate (tâche yayo-taux-bcc de cron.sql).
-- L'app lit la ligne la plus récente ; sans réseau, elle garde le dernier taux qu'elle a lu.
create table if not exists public.fx_rates (
  rate_date date primary key,
  cdf_per_usd numeric(12, 4) not null check (cdf_per_usd between 500 and 20000),
  source text not null,
  fetched_at timestamptz not null default now()
);
alter table public.fx_rates enable row level security;
drop policy if exists fx_rates_read on public.fx_rates;
create policy fx_rates_read on public.fx_rates for select to anon, authenticated using (true);
revoke insert, update, delete on public.fx_rates from anon, authenticated;
grant select on public.fx_rates to anon, authenticated;

-- Dernier cours connu au 19/12/2026 (page d'accueil www.bcc.cd : 1 USD = 2 267,0000 CDF, cours indicatif du 21/12/2026).
insert into public.fx_rates (rate_date, cdf_per_usd, source)
values ('2026-12-21', 2267.0000, 'https://www.bcc.cd/')
on conflict (rate_date) do nothing;
