-- Bascule sandbox → production des paiements, préparée mais PAS activée.
-- Deux verrous à tourner ensemble, sinon les fonctions Edge refusent tout paiement :
--   1. ce réglage payment_mode = 'production' (lisible par l'admin seulement) ;
--   2. le secret PAYMENT_MODE=production des fonctions Edge, avec les clés de production
--      (PAWAPAY_API_TOKEN_LIVE pour pawaPay, ou les clés MAKUTA_* pour Makuta).
-- payment_provider choisit l'agrégateur : 'pawapay' (en place) ou 'makuta' (adaptateur prêt, pas branché).
insert into public.app_settings (key, value, label, public) values
  ('payment_mode', '"sandbox"', 'Paiements : sandbox (test) ou production (vrai argent)', false),
  ('payment_provider', '"pawapay"', 'Paiements : agrégateur Mobile Money (pawapay ou makuta)', false)
on conflict (key) do nothing;

/** Ce que les fonctions Edge comparent à leurs secrets avant chaque paiement. */
create or replace function public.payment_config() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('mode', coalesce(public.rules() ->> 'payment_mode', 'sandbox'),
                            'provider', coalesce(public.rules() ->> 'payment_provider', 'pawapay'))
$$;
revoke execute on function public.payment_config() from public, anon, authenticated;
grant execute on function public.payment_config() to service_role;
