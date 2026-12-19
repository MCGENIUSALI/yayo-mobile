import type { RealtimeChannel } from '@supabase/supabase-js';
import { useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase';

/**
 * Temps réel (Supabase Realtime) : l'app écoute les changements de la base et
 * relit aussitôt ce qui a bougé, au lieu d'attendre le retour au premier plan.
 *
 * - commandes, paiements et journal (order_events) → commandes, suivi D2,
 *   alertes D6, tableau et notifications vendeur V13 ;
 * - publications et commentaires → fil et commentaires ;
 * - produits → catalogue (prix, stock, mise en ligne).
 *
 * La base ne transmet que les lignes que le compte a le droit de lire (RLS).
 * Une rafale de changements donne une seule relecture (anti-rebond). Après une
 * coupure, la reconnexion relit tout pour rattraper ce qui a été manqué.
 */

export type LiveTopic = 'orders' | 'content' | 'catalog';

/** Table de la base → ce qu'il faut relire. */
export const LIVE_TABLES: Record<string, LiveTopic> = {
  orders: 'orders',
  checkouts: 'orders',
  order_events: 'orders',
  posts: 'content',
  comments: 'content',
  products: 'catalog',
};

/** Délai d'anti-rebond par sujet (ms) : le catalogue est plus lourd à relire. */
export const LIVE_DEBOUNCE: Record<LiveTopic, number> = { orders: 400, content: 800, catalog: 2000 };

export type LiveReloaders = Record<LiveTopic, () => void>;

/** Regroupe les appels rapprochés : un seul appel à la fin de la rafale. */
export function debouncer(run: () => void, ms: number) {
  let t: ReturnType<typeof setTimeout> | null = null;
  const fire = () => {
    if (t) clearTimeout(t);
    t = setTimeout(() => {
      t = null;
      run();
    }, ms);
  };
  fire.cancel = () => {
    if (t) clearTimeout(t);
    t = null;
  };
  return fire;
}

/**
 * Abonne l'app aux changements de la base. Un canal par compte : à la connexion
 * ou à la déconnexion, l'ancien canal est fermé et un nouveau s'ouvre avec les
 * droits du compte (le jeton de session est transmis par le client Supabase).
 */
export function useRealtime(accountId: string | undefined, reloaders: LiveReloaders) {
  const latest = useRef(reloaders);
  useEffect(() => {
    latest.current = reloaders;
  });

  useEffect(() => {
    const db = supabase;
    if (!db) return;
    const topics = Object.keys(LIVE_DEBOUNCE) as LiveTopic[];
    const fire = Object.fromEntries(topics.map((k) => [k, debouncer(() => latest.current[k](), LIVE_DEBOUNCE[k])])) as Record<LiveTopic, ReturnType<typeof debouncer>>;

    let channel: RealtimeChannel = db.channel(`yayo-live-${accountId ?? 'invite'}-${Date.now()}`);
    for (const [table, topic] of Object.entries(LIVE_TABLES)) {
      // Sans compte, seul ce qui est public intéresse (fil, catalogue).
      if (!accountId && topic === 'orders') continue;
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => fire[topic]());
    }
    let dropped = false;
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        // Revenu après une coupure : ce qui a changé entre-temps est relu.
        if (dropped) topics.forEach((k) => fire[k]());
        dropped = false;
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        dropped = true;
      }
    });

    return () => {
      topics.forEach((k) => fire[k].cancel());
      void db.removeChannel(channel);
    };
  }, [accountId]);
}
