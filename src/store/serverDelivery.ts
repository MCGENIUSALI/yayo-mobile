import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { OrdersFailure } from './serverOrders';
import type { ServerRules } from './serverRules';

/**
 * C2b · Livraison au prix de la distance. La fonction Edge delivery-quote
 * demande la distance et la durée de trajet à OpenRouteService ; la base calcule
 * le prix (delivery_price) et le relit au paiement. L'app affiche le détail et
 * renvoie seulement les identifiants des devis.
 */

/** Fermé tant que YA YO n'a pas ouvert le réglage distance_pricing_enabled : le forfait par vendeur reste en place. */
export const distanceOpen = (rules: ServerRules | null) => rules?.distance_pricing_enabled === true;

export interface QuoteDetail {
  base: number;
  km: number;
  by_km: number;
  minutes: number;
  by_minute: number;
  peak: boolean;
  multiplier: number;
  peak_extra: number;
  fee: number;
}
export interface DeliveryQuote {
  id: string;
  shopId: string;
  km: number;
  minutes: number;
  fee: number;
  detail: QuoteDetail;
  expiresAt: string;
}
export type QuotesResult = { ok: true; quotes: DeliveryQuote[] } | OrdersFailure;

const NETWORK: OrdersFailure = { ok: false, code: 'NETWORK', message: 'Pas de connexion au serveur YA YO. Vérifie ton réseau puis réessaie.' };

interface QuoteRow {
  id: string;
  shop_id: string;
  distance_km: number | string;
  minutes: number;
  fee: number;
  detail: QuoteDetail;
  expires_at: string;
}

/** Ces refus viennent de l'acheteur ou du panier : l'estimation de secours n'y changerait rien. */
const FINAL = new Set(['NOT_SIGNED_IN', 'BAD_REQUEST', 'NO_ADDRESS', 'UNAVAILABLE']);

/**
 * Secours quand OpenRouteService ne répond pas (clé, quota, point hors route…) :
 * la base estime la distance à vol d'oiseau entre le point de l'adresse (ou le
 * centre de sa commune) et la boutique, majorée pour les détours, puis applique
 * le même barème (delivery_price). Le prix reste calculé et relu par le serveur.
 */
export async function estimateQuotes(addressId: string, shopIds: string[], c?: SupabaseClient | null): Promise<QuotesResult> {
  const db = c ?? supabase;
  if (!db) return NETWORK;
  try {
    const { data, error } = await db.rpc('estimate_delivery_quotes', { p_address: addressId, p_shops: shopIds });
    if (error || !Array.isArray(data) || data.length === 0) {
      // public.fail() : le code est dans hint, le message pour l'acheteur dans message.
      if (error?.hint && /^[A-Z_]+$/.test(error.hint)) return { ok: false, code: error.hint, message: error.message };
      return { ok: false, code: 'QUOTE_FAILED', message: 'Impossible de calculer la livraison pour l’instant. Réessaie.' };
    }
    return {
      ok: true,
      quotes: (data as QuoteRow[]).map((q) => ({
        id: q.id,
        shopId: q.shop_id,
        km: Number(q.distance_km),
        minutes: q.minutes,
        fee: q.fee,
        detail: q.detail,
        expiresAt: q.expires_at,
      })),
    };
  } catch {
    return NETWORK;
  }
}

export async function requestQuotes(addressId: string, shopIds: string[], c?: SupabaseClient | null): Promise<QuotesResult> {
  const first = await requestRoutedQuotes(addressId, shopIds, c);
  if (first.ok || FINAL.has(first.code)) return first;
  const backup = await estimateQuotes(addressId, shopIds, c);
  return backup.ok ? backup : first;
}

async function requestRoutedQuotes(addressId: string, shopIds: string[], c?: SupabaseClient | null): Promise<QuotesResult> {
  const db = c ?? supabase;
  if (!db) return NETWORK;
  try {
    const { data, error } = await db.functions.invoke('delivery-quote', { body: { addressId, shopIds } });
    const body = (data ?? (await (error as { context?: Response } | null)?.context?.json?.().catch(() => null))) as
      | { quotes?: DeliveryQuote[]; code?: string; message?: string }
      | null;
    if (body?.quotes) return { ok: true, quotes: body.quotes };
    if (body?.code && body.message) return { ok: false, code: body.code, message: body.message };
    return { ok: false, code: 'QUOTE_FAILED', message: 'Impossible de calculer la livraison pour l’instant. Réessaie.' };
  } catch {
    return NETWORK;
  }
}

/** Valid quotes covering every seller of the cart, for this address. */
export function usableQuotes(quotes: DeliveryQuote[] | undefined, shopIds: string[], now = Date.now()): DeliveryQuote[] | undefined {
  if (!quotes) return undefined;
  const picked = shopIds.map((s) => quotes.find((q) => q.shopId === s && new Date(q.expiresAt).getTime() > now));
  return picked.every(Boolean) ? (picked as DeliveryQuote[]) : undefined;
}

/** Le point de la carte d'une adresse, en clé de devis : le déplacer redemande les prix. */
export const pointKey = (a?: { point?: { lat: number; lng: number } }) => (a?.point ? `${a.point.lat.toFixed(5)},${a.point.lng.toFixed(5)}` : '');

/* Devis gardés entre C2 et C3 (le temps de leur validité). */
let kept: { key: string; quotes: DeliveryQuote[] } | null = null;
const keyOf = (addressId: string, shopIds: string[], point = '') => `${addressId}|${point}|${[...shopIds].sort().join(',')}`;
/** `point` : le point placé sur la carte (« lat,lng ») ; le déplacer redemande les devis. */
export const keptQuotes = (addressId: string | undefined, shopIds: string[], point = '') =>
  addressId && kept?.key === keyOf(addressId, shopIds, point) ? usableQuotes(kept.quotes, shopIds) : undefined;

export type QuotesState = { status: 'off' } | { status: 'loading' } | { status: 'ready'; quotes: DeliveryQuote[] } | { status: 'error'; message: string };

/** C2b : demande les devis quand l'adresse ou le panier change ; `retry` relance (devis expiré, réseau). */
export function useDeliveryQuotes(enabled: boolean, addressId: string | undefined, shopIds: string[], point = ''): [QuotesState, () => void] {
  const [got, setGot] = useState<{ key: string; round: number; result: QuotesResult } | null>(null);
  const [round, setRound] = useState(0);
  const key = enabled && addressId && shopIds.length ? keyOf(addressId, shopIds, point) : '';
  const ready = key && round === 0 ? keptQuotes(addressId, shopIds, point) : undefined;
  const fetchNeeded = !!key && !ready;
  useEffect(() => {
    if (!fetchNeeded || !addressId) return;
    let live = true;
    void requestQuotes(addressId, shopIds).then((r) => {
      if (!live) return;
      if (r.ok) kept = { key, quotes: r.quotes };
      setGot({ key, round, result: r });
    });
    return () => {
      live = false;
    };
    // shopIds is summarised by key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchNeeded, key, round]);
  const retry = () => setRound((n) => n + 1);
  if (!key) return [{ status: 'off' }, retry];
  if (ready) return [{ status: 'ready', quotes: ready }, retry];
  if (!got || got.key !== key || got.round !== round) return [{ status: 'loading' }, retry];
  return [got.result.ok ? { status: 'ready', quotes: got.result.quotes } : { status: 'error', message: got.result.message }, retry];
}
