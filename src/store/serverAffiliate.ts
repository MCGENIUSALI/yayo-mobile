import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_WEB_URL } from '@/domain/payLinks';
import { supabase } from '@/lib/supabase';
import { rpcFailure, type OrdersFailure } from './serverOrders';
import { payoutFunction } from './serverPayments';
import { loadRules, type ServerRules } from './serverRules';

/**
 * US-34 · Affiliation (migration 20261203000000_affiliation.sql). La base
 * décide de tout : code personnel, clic gardé 7 jours, code saisi prioritaire,
 * taux de la boutique, gain crédité à la libération du séquestre. L'app garde
 * seulement l'identifiant du dernier clic sur ce téléphone.
 */

export const affiliationOpen = (rules: ServerRules | null) => rules?.affiliation_enabled === true;
/** Retrait des gains vers Mobile Money : fermé tant que YA YO n'a pas ouvert withdrawal_enabled. */
export const withdrawalOpen = (rules: ServerRules | null) => affiliationOpen(rules) && rules?.withdrawal_enabled === true;
export const withdrawalMin = (rules: ServerRules | null) => Number(rules?.withdrawal_min_fc ?? 5000);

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

/**
 * Lien à partager : une page d'aperçu (photo, nom, prix) pour WhatsApp et les réseaux, qui renvoie ensuite
 * vers l'app. Avec le code de l'acheteur, le clic compte pour son affiliation.
 */
export function previewUrl(kind: 'p' | 'b', id: string, code?: string | null, base: string = process.env.EXPO_PUBLIC_WEB_URL?.trim() || DEFAULT_WEB_URL): string {
  return `${base.replace(/\/+$/, '')}/s/${kind}/${encodeURIComponent(id)}${kind === 'p' && code ? `?r=${code}` : ''}`;
}

/** Gain estimé pour une vente à ce prix, au taux de la boutique. */
export const estimatedGain = (price: number, rate: number | null | undefined) => (rate ? Math.floor((price * rate) / 100) : 0);

/** Taux d'affiliation d'une boutique (public), null si elle n'en propose pas. */
export async function shopAffiliateRate(shopId: string, c?: SupabaseClient | null): Promise<number | null> {
  const db = c ?? supabase;
  if (!db) return null;
  try {
    const { data } = await db.from('shops').select('affiliate_rate').eq('id', shopId).maybeSingle();
    const r = data?.affiliate_rate;
    return r == null ? null : Number(r);
  } catch {
    return null;
  }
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


/* ---------- Retrait des gains (migration 20261209010000) ---------- */

export type WithdrawalStatus = 'requested' | 'accepted' | 'completed' | 'failed' | 'review';
export interface Withdrawal {
  id: string;
  amount: number;
  operator: string;
  msisdn: string;
  status: WithdrawalStatus;
  at: string;
}

export const WITHDRAWAL_LABEL: Record<WithdrawalStatus, string> = {
  requested: 'Envoi en cours',
  accepted: 'En cours de versement',
  completed: 'Versé',
  failed: 'Échoué : gains rendus',
  review: 'Vérification par YA YO',
};

export async function loadWithdrawals(c?: SupabaseClient | null): Promise<Result<Withdrawal[]>> {
  const db = c ?? supabase;
  if (!db) return OFFLINE;
  try {
    const { data, error } = await db.from('affiliate_withdrawals').select('id, amount, operator, msisdn, status, created_at').order('created_at', { ascending: false }).limit(5);
    if (error) return rpcFailure(error);
    const rows = (data ?? []) as { id: string; amount: number; operator: string; msisdn: string; status: WithdrawalStatus; created_at: string }[];
    return { ok: true, value: rows.map((r) => ({ id: r.id, amount: r.amount, operator: r.operator, msisdn: r.msisdn, status: r.status, at: r.created_at })) };
  } catch {
    return NETWORK;
  }
}

/** Envoie (ou relit) un retrait déjà demandé : la fonction Edge relit montant et numéro dans la base. */
export async function sendWithdrawal(id: string, c?: SupabaseClient | null): Promise<Result<WithdrawalStatus>> {
  const db = c ?? supabase;
  if (!db) return OFFLINE;
  try {
    const { data, error } = await db.functions.invoke(payoutFunction(await loadRules()), { body: { withdrawalId: id } });
    const body = (data ?? (await (error as { context?: Response } | null)?.context?.json?.().catch(() => null))) as
      | { ok?: boolean; status?: WithdrawalStatus; code?: string; message?: string }
      | null;
    if (body?.ok && body.status) return { ok: true, value: body.status };
    if (body?.code && body.message) return { ok: false, code: body.code, message: body.message };
    return { ok: false, code: 'PROVIDER_ERROR', message: 'Le retrait n’a pas pu être lancé. Réessaie dans un instant.' };
  } catch {
    return NETWORK;
  }
}

/** Demande de retrait : la base réserve les gains, puis le versement part chez pawaPay. */
export async function requestWithdrawal(amount: number, msisdn: string, c?: SupabaseClient | null): Promise<Result<WithdrawalStatus>> {
  const r = await rpc<string>(c, 'request_withdrawal', { p_amount: amount, p_msisdn: msisdn });
  if (!r.ok) return r;
  return sendWithdrawal(r.value, c);
}
