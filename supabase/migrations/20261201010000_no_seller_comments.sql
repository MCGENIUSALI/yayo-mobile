-- La boutique ne répond pas dans les commentaires (décision du 2026-12-01) :
-- elle modère seulement (masquer, réafficher, épingler). Les acheteurs gardent
-- les réponses entre eux.

create or replace function public.guard_comment_author() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.posts p join public.shops s on s.id = p.shop_id
    where p.id = new.post_id and s.owner_id = new.author_id
  ) then
    perform public.fail('SELLER_NO_COMMENT', 'Ta boutique ne commente pas ses publications : tu peux masquer ou épingler les commentaires.');
  end if;
  return new;
end $$;
drop trigger if exists comments_guard_author on public.comments;
create trigger comments_guard_author before insert on public.comments
  for each row execute function public.guard_comment_author();

revoke execute on function public.guard_comment_author() from public, anon, authenticated;
