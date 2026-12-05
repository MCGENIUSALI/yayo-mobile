-- Horaires de collecte de la boutique : texte libre saisi par le vendeur.
alter table public.shops
  add column if not exists pickup_hours text check (char_length(pickup_hours) <= 80);

grant update (pickup_hours) on public.shops to authenticated;
grant insert (pickup_hours) on public.shops to authenticated;
