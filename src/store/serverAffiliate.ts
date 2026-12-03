import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_WEB_URL } from '@/domain/payLinks';
import { supabase } from '@/lib/supabase';
import { rpcFailure, type OrdersFailure } from './serverOrders';
import type { ServerRules } from './serverRules';

/**
 * US-34 · Affiliation (migration 20261203000000_affiliation.sql). La base
 * décide de tout : code personnel, clic gardé 7 jours, code saisi prioritaire,
 * taux de la boutique, gain crédité à la libération du séquestre. L'app garde
 * seulement l'identifiant du dernier clic sur ce téléphone.
 */

export const affiliationOpen = (rules: ServerRules | null) => rules?.affiliation_enabled === true;

const OFFLINE: OrdersFailure = { ok: false, code: 'NO_SERVER', message: 'L’affiliation demande le serveur YA YO.' };
const NETWORK: OrdersFailure = { ok: false, code: 'NETWORK', message: 'Pas de connexion au serveur YA YO. Vérifie ton réseau puis réessaie.' };
type Result<T> = { ok: true; value: T } | OrdersFailure;

async function rpc<T>(c: SupabaseClient | null | undefined, fn: string, args: Record<string, unknown> = {}): Promise<Result<T>> {
  const db = c ?? supabase;
  if (!db) return OFFLINE;
  try {
    const { data, error } = await db.rpc(fn, args);
    if (error) return rpcFailure(error);
    return { ok: true, value: data as T };
  } catch {
    return NETWORK;
  }
}

/** « yayo…/r/k7f2q9 », « k7f2q9 » → « K7F2Q9 » ; sinon null. */
export function parseRefCode(raw: string): string | null {
  const m = raw.trim().toUpperCase().match(/(?:\/R\/)?([A-Z0-9]{6})\/?(?:\?.*)?$/);
  return m ? (m[1] ?? null) : null;
}

/** Lien personnel, avec le produit partagé si besoin. */
export function refUrl(code: string, productId?: string, base: string = process.env.EXPO_PUBLIC_WEB_URL?.trim() || DEFAULT_WEB_URL): string {
  return `${base.replace(/\/+$/, '')}/r/${code}${productId ? `?p=${encodeURIComponent(productId)}` : ''}`;
}

/* ---------- Dernier clic sur ce téléphone ---------- */

const CLICK_KEY = 'yayo.ref.click';
const WINDOW_MS = 7 * 24 * 3600 * 1000;
export interface RefClick {
  id: string;
  at: string;
}

export async function lastClick(now = Date.now()): Promise<RefClick | null> {
  try {
    const raw = await AsyncStorage.getItem(CLICK_KEY);
    const c = raw ? (JSON.parse(raw) as RefClick) : null;
    return c && now - new Date(c.at).getTime() < WINDOW_MS ? c : null;
  } catch {
    return null;
  }
}

/** /r/CODE : la base garde le clic (rien si l'affiliation est fermée ou le code inconnu). */
export async function trackRef(code: string, productId?: string, c?: SupabaseClient | null): Promise<RefClick | null> {
  const r = await rpc<string | null>(c, 'track_ref', { p_code: code, p_product: productId ?? null });
  if (!r.ok || !r.value) return null;
  const click = { id: r.value, at: new Date().toISOString() };
  await AsyncStorage.setItem(CLICK_KEY, JSON.stringify(click)).catch(() => undefined);
  return click;
}

export const refCodeValid = (code: string, c?: SupabaseClient | null) => rpc<boolean>(c, 'ref_code_valid', { p_code: code });

export interface Attachment {
  attached: boolean;
  reason: 'closed' | 'none' | 'self' | 'shop_off' | 'code' | 'link';
  fee?: number;
}

/** Après la création de la commande, avant le paiement : code saisi d'abord, sinon le dernier clic. */
export async function attachReferral(checkoutId: string, input: { code?: string; clickId?: string }, c?: SupabaseClient | null): Promise<Result<Attachment>> {
  const code = input.code?.trim() || null;
  if (!code && !input.clickId) return { ok: true, value: { attached: false, reason: 'none' } };
  return rpc<Attachment>(c, 'attach_referral', { p_checkout: checkoutId, p_code: code, p_click: input.clickId ?? null });
}

export const myRefCode = (c?: SupabaseClient | null) => rpc<string>(c, 'my_ref_code');

export type GainState = 'available' | 'pending' | 'cancelled';
export interface AffiliateSummary {
  /** Solde utilisable pour acheter : gains disponibles moins ceux déjà dépensés. */
  balance: number;
  available: number;
  pending: number;
  month: number;
  orders: number;
  recent: { number: string; shop: string; fee: number; rate: number; base: number; state: GainState; at: string }[];
}
/** Solde des gains utilisable au paiement (0 si l'affiliation est fermée). */
export async function loadCreditBalance(c?: SupabaseClient | null): Promise<number> {
  const r = await rpc<number>(c, 'my_credit_balance');
  return r.ok && typeof r.value === 'number' ? r.value : 0;
}

export const loadAffiliateSummary = (c?: SupabaseClient | null) => rpc<AffiliateSummary>(c, 'my_affiliate_summary');

/* ---------- Boutique : taux d'affiliation ---------- */

export const RATE_CHOICES = [3, 5, 8, 10, 15] as const;

export async function loadShopRate(c?: SupabaseClient | null): Promise<Result<number | null>> {
  const db = c ?? supabase;
  if (!db) return OFFLINE;
  try {
    const { data: u } = await db.auth.getUser();
    if (!u?.user) return { ok: false, code: 'NOT_SIGNED_IN', message: 'Connecte-toi.' };
    const { data, error } = await db.from('shops').select('affiliate_rate').eq('owner_id', u.user.id).maybeSingle();
    if (error) return rpcFailure(error);
    const rate = (data as { affiliate_rate: number | string | null } | null)?.affiliate_rate;
    return { ok: true, value: rate == null ? null : Number(rate) };
  } catch {
    return NETWORK;
  }
}

export async function saveShopRate(rate: number | null, c?: SupabaseClient | null): Promise<Result<null>> {
  const db = c ?? supabase;
  if (!db) return OFFLINE;
  try {
    const { data: u } = await db.auth.getUser();
    if (!u?.user) return { ok: false, code: 'NOT_SIGNED_IN', message: 'Connecte-toi.' };
    const { error } = await db.from('shops').update({ affiliate_rate: rate }).eq('owner_id', u.user.id);
    if (error) return rpcFailure(error);
    return { ok: true, value: null };
  } catch {
    return NETWORK;
  }
}

/** Ce que touche la boutique sur une vente, affiliation comprise (commission YA YO de 10 % à part). */
export function shopShare(price: number, rate: number | null, commission = 0.1) {
  const yayo = Math.round(price * commission);
  const affiliate = rate == null ? 0 : Math.floor((price * rate) / 100);
  return { price, yayo, affiliate, net: price - yayo - affiliate };
}
