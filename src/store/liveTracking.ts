import * as Location from 'expo-location';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { parseFix, parseLiveMap, SHARE_EVERY_M, SHARE_EVERY_MS, shouldShare, type LiveMapData, type LivePoint } from '@/domain/liveTracking';
import { supabase } from '@/lib/supabase';

/**
 * Suivi du livreur en direct (D2, L5, L6).
 * - Côté livreur : pendant une mission, le GPS du téléphone (expo-location) est
 *   envoyé à la base (courier_report_position), qui ne le garde que s'il a une
 *   mission en cours.
 * - Côté acheteur / vendeur : la carte lit order_live_map, puis écoute la table
 *   courier_positions par Supabase Realtime (la base n'envoie la ligne qu'aux
 *   comptes qui ont le droit de la lire).
 */

/** D2 · Boutique, point de livraison et position du livreur, en direct. */
export function useLiveMap(orderServerId: string | undefined, delivery: string): LiveMapData | null {
  const [data, setData] = useState<LiveMapData | null>(null);
  const courierId = data?.courierId ?? null;

  // Relue quand la commande change d'étape (livreur assigné, collecte, livraison).
  useEffect(() => {
    const db = supabase;
    if (!db || !orderServerId) return;
    let live = true;
    void db.rpc('order_live_map', { p_order: orderServerId }).then(({ data: raw, error }) => {
      if (live && !error) setData(parseLiveMap(raw));
    });
    return () => {
      live = false;
    };
  }, [orderServerId, delivery]);

  useEffect(() => {
    const db = supabase;
    if (!db || !courierId || !orderServerId) return;
    const channel = db
      .channel(`yayo-position-${orderServerId}-${Date.now()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'courier_positions', filter: `courier_id=eq.${courierId}` }, (payload) => {
        if (payload.eventType === 'DELETE') {
          setData((d) => (d ? { ...d, courier: null } : d));
          return;
        }
        const fix = parseFix(payload.new);
        if (fix) setData((d) => (d ? { ...d, courier: fix } : d));
      })
      .subscribe();
    return () => {
      void db.removeChannel(channel);
    };
  }, [courierId, orderServerId]);

  return data;
}

export type ShareStatus = 'off' | 'starting' | 'sharing' | 'denied' | 'unavailable';

/**
 * L5 / L6 · Partage de la position du livreur tant qu'il a une mission en
 * cours (`active`). Dans Expo Go, l'envoi ne marche qu'app ouverte (premier
 * plan) : le suivi en arrière-plan demandera une vraie version de l'app.
 */
export function useShareCourierPosition(active: boolean): void {
  const setStatus = publishShare;
  const last = useRef<{ at: number; point: LivePoint } | null>(null);

  useEffect(() => {
    const db = supabase;
    if (!active || !db) {
      setStatus('off');
      return;
    }
    let sub: Location.LocationSubscription | null = null;
    let stopped = false;
    setStatus('starting');
    void (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (stopped) return;
        if (!perm.granted) {
          setStatus('denied');
          return;
        }
        sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, timeInterval: SHARE_EVERY_MS, distanceInterval: SHARE_EVERY_M },
          (loc) => {
            const point = { lat: loc.coords.latitude, lng: loc.coords.longitude };
            const now = Date.now();
            if (!shouldShare(last.current, now, point)) return;
            last.current = { at: now, point };
            const speed = loc.coords.speed;
            void db
              .rpc('courier_report_position', {
                p_lat: point.lat,
                p_lng: point.lng,
                p_heading: loc.coords.heading !== null && loc.coords.heading >= 0 ? loc.coords.heading : null,
                p_speed_kmh: speed !== null && speed >= 0 ? speed * 3.6 : null,
                p_accuracy_m: loc.coords.accuracy,
              })
              .then(({ error }) => {
                if (!stopped && !error) setStatus('sharing');
              });
          },
          () => {
            if (!stopped) setStatus('unavailable');
          },
        );
        if (stopped) sub.remove();
      } catch {
        if (!stopped) setStatus('unavailable');
      }
    })();
    return () => {
      stopped = true;
      sub?.remove();
      last.current = null;
    };
  }, [active, setStatus]);
}

// L'envoi tourne une seule fois pour toute l'app (monté dans src/app/_layout.tsx) ;
// les écrans de mission lisent son état pour la pastille « Position partagée ».
let shareStatus: ShareStatus = 'off';
const shareListeners = new Set<() => void>();
function publishShare(s: ShareStatus) {
  if (s === shareStatus) return;
  shareStatus = s;
  shareListeners.forEach((l) => l());
}
const subscribeShare = (l: () => void) => {
  shareListeners.add(l);
  return () => {
    shareListeners.delete(l);
  };
};
/** État du partage de position du livreur. */
export function useShareStatus(): ShareStatus {
  return useSyncExternalStore(subscribeShare, () => shareStatus, () => shareStatus);
}
