-- US-40 · Musique sur les publications photo (bibliothèque YA YO, morceaux libres de droits).
-- La publication garde l'identifiant du morceau (embarqué dans l'app) et le début de son extrait de 15 s.
-- Sans ce SQL, l'app publie et lit les photos comme avant, sans musique.

alter table public.posts
  add column if not exists music jsonb
  check (
    music is null
    or (
      jsonb_typeof(music) = 'object'
      and jsonb_typeof(music -> 'trackId') = 'string'
      and length(music ->> 'trackId') between 1 and 60
      and jsonb_typeof(music -> 'start') = 'number'
      and (music ->> 'start')::numeric between 0 and 600
    )
  );

comment on column public.posts.music is 'US-40 : { trackId, start } d''un morceau de la bibliothèque YA YO ; photos seulement.';

-- Une vidéo garde son propre son.
alter table public.posts drop constraint if exists posts_music_photo_only;
alter table public.posts add constraint posts_music_photo_only check (music is null or kind = 'photo');

grant insert (music), update (music) on public.posts to authenticated;

notify pgrst, 'reload schema';
