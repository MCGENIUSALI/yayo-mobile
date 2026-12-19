-- Le numéro de versement d'un vendeur n'est plus lisible par les visiteurs ni par les autres comptes.
-- Seule la boutique elle-même le relit (my_payout_phone) ; les fonctions du serveur y accèdent comme avant.
revoke select on public.shops from anon, authenticated;
grant select (id, owner_id, name, handle, category, tagline, city, commune, pickup_address, avatar_path, prep_min_hours, prep_max_hours, accepts_cash, status, verified, created_at, affiliate_rate, premium_until, premium_trial_at, pickup_hours) on public.shops to anon, authenticated;

create or replace function public.my_payout_phone() returns text
language sql stable security definer set search_path = '' as $$
  select s.payout_phone from public.shops s where s.owner_id = auth.uid()
$$;
revoke execute on function public.my_payout_phone() from public, anon;
grant execute on function public.my_payout_phone() to authenticated;
