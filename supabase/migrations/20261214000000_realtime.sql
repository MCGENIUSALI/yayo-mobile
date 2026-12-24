-- Temps réel (point 8, 2026-12-05) : l'app reçoit les changements de la base
-- par Supabase Realtime et relit aussitôt les commandes, les alertes, le fil et
-- le catalogue. Realtime applique les règles de lecture (RLS) de chaque table :
-- un compte ne reçoit que les lignes qu'il a le droit de lire.

-- 1. Journal : l'acheteur lit aussi les événements de ses paiements (sans
--    commande, ex. « payment.held_in_escrow »), pour l'alerte « Paiement sécurisé ».
drop policy if exists "journal : ses paiements" on public.order_events;
create policy "journal : ses paiements" on public.order_events for select
  using (order_id is null and checkout_id is not null
         and exists (select 1 from public.checkouts c where c.id = checkout_id and c.buyer_id = auth.uid()));

create index if not exists order_events_checkout_idx on public.order_events (checkout_id);
create index if not exists order_events_order_idx on public.order_events (order_id);

-- 2. Tables diffusées en temps réel (publication de Supabase Realtime).
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array['orders', 'checkouts', 'order_events', 'posts', 'comments', 'products'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
