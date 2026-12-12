import type { SupabaseClient } from '@supabase/supabase-js';
import type { PayLink, PayLinkChannel, PayLinkPage, PayLinkStatus } from '@/domain/payLinks';
import type { PaymentMethod } from '@/domain/types';
import { supabase } from '@/lib/supabase';
import { PAYMENT_CLOSED, rpcFailure, type OrdersFailure } from './serverOrders';

/** Liens de paiement sur Supabase (migration 20261130000000_settings_paylinks.sql). */

const OFFLINE: OrdersFailure = { ok: false, code: 'NO_SERVER', message: 'Les liens de paiement demandent le serveur YA YO.' };
const NETWORK: OrdersFailure = { ok: false, code: 'NETWORK', message: 'Pas de connexion au serveur YA YO. Vérifie ton réseau puis réessaie.' };

type Result<T> = { ok: true; value: T } | OrdersFailure;

async function rpc<T>(c: SupabaseClient | null | undefined, fn: string, args: Record<string, unknown>): Promise<Result<T>> {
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

interface PageRow {
  code: string;
  status: PayLinkStatus;
  expires_at: string;
  qty: number;
  variant_id: string | null;
  available: boolean;
  product: { id: string; name: string; price: number; compare_at: number | null; photo: string | null; variants: { id: string; color: string }[] };
  shop: { id: string; name: string; verified: boolean; commune: string; accepts_cash: boolean };
  delivery_fee: number;
  cash_enabled: boolean;
}

export function toPage(r: PageRow, publicUrl: (path: string) => string): PayLinkPage {
  return {
    code: r.code,
    status: r.status,
    expiresAt: r.expires_at,
    qty: r.qty,
    variantId: r.variant_id ?? undefined,
    available: r.available,
    product: {
      id: r.product.id,
      name: r.product.name,
      price: r.product.price,
      compareAt: r.product.compare_at ?? undefined,
      photo: r.product.photo ? publicUrl(r.product.photo) : undefined,
      variants: r.product.variants ?? [],
    },
    shop: { id: r.shop.id, name: r.shop.name, verified: r.shop.verified, commune: r.shop.commune, acceptsCash: r.shop.accepts_cash },
    deliveryFee: r.delivery_fee,
    cashEnabled: r.cash_enabled,
  };
}

/** Page d'un lien ; `track` compte une ouverture (pas pour la boutique elle-même, la base le sait). */
export async function openLink(code: string, track = true, c?: SupabaseClient | null): Promise<Result<PayLinkPage>> {
  const db = c ?? supabase;
  const r = await rpc<PageRow>(db, 'open_payment_link', { p_code: code, p_track: track });
  if (!r.ok || !db) return r as OrdersFailure;
  return { ok: true, value: toPage(r.value, (p) => db.storage.from('media').getPublicUrl(p).data.publicUrl) };
}

export function createLink(
  input: { productId: string; variantId?: string; qty?: number; recipient?: string; channel?: PayLinkChannel },
  c?: SupabaseClient | null,
): Promise<Result<string>> {
  return rpc<string>(c, 'create_payment_link', {
    p_product: input.productId,
    p_variant: input.variantId ?? null,
    p_qty: input.qty ?? 1,
    p_recipient: input.recipient?.trim() || null,
    p_channel: input.channel ?? 'whatsapp',
  });
}

export function extendLink(code: string, c?: SupabaseClient | null): Promise<Result<string>> {
  return rpc<string>(c, 'extend_payment_link', { p_code: code });
}

/** Le client paie : mêmes contrôles que le panier ; Mobile Money seulement si YA YO l'a ouvert, carte fermée. */
export async function payLink(
  input: { code: string; variantId?: string; addressId?: string; slotId?: string; method: PaymentMethod; note?: string; msisdn?: string; momoOpen?: boolean; quoteIds?: string[] },
  c?: SupabaseClient | null,
): Promise<Result<string>> {
  // Plus de cash (décision du 2026-12-01) : Mobile Money seulement, quand YA YO l'a ouvert.
  if (!(input.method === 'mobile_money' && input.momoOpen)) return PAYMENT_CLOSED;
  return rpc<string>(c, 'pay_payment_link', {
    p_code: input.code,
    p_variant: input.variantId ?? null,
    p_address: input.addressId ?? null,
    p_slot: input.slotId ?? null,
    p_method: input.method,
    p_msisdn: input.method === 'mobile_money' ? (input.msisdn ?? null) : null,
    p_note: input.note?.trim() || null,
    p_quotes: input.quoteIds?.length ? input.quoteIds : null,
  });
}

interface LinkRow {
  id: string;
  code: string;
  product_id: string;
  product_name: string;
  price: number;
  qty: number;
  recipient: string | null;
  channel: PayLinkChannel;
  status: PayLinkStatus;
  opened_count: number;
  created_at: string;
  expires_at: string;
  paid_at: string | null;
  paid_total: number | null;
}

export function toLink(r: LinkRow): PayLink {
  return {
    id: r.id,
    code: r.code,
    productId: r.product_id,
    productName: r.product_name,
    price: r.price,
    qty: r.qty,
    recipient: r.recipient ?? undefined,
    channel: r.channel,
    status: r.status,
    openedCount: r.opened_count,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
    paidAt: r.paid_at ?? undefined,
    paidTotal: r.paid_total ?? undefined,
  };
}

export async function loadMyLinks(c?: SupabaseClient | null): Promise<Result<PayLink[]>> {
  const db = c ?? supabase;
  if (!db) return OFFLINE;
  try {
    const { data, error } = await db
      .from('my_payment_links')
      .select('id, code, product_id, product_name, price, qty, recipient, channel, status, opened_count, created_at, expires_at, paid_at, paid_total')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) return rpcFailure(error);
    return { ok: true, value: ((data ?? []) as LinkRow[]).map(toLink) };
  } catch {
    return NETWORK;
  }
}

export interface LinkEvent {
  type: 'created' | 'opened' | 'payment_started' | 'payment_failed' | 'paid' | 'extended';
  detail?: string;
  at: string;
}

export async function loadLinkEvents(linkId: string, c?: SupabaseClient | null): Promise<Result<LinkEvent[]>> {
  const db = c ?? supabase;
  if (!db) return OFFLINE;
  try {
    const { data, error } = await db.from('payment_link_events').select('type, detail, created_at').eq('link_id', linkId).order('created_at');
    if (error) return rpcFailure(error);
    return { ok: true, value: ((data ?? []) as { type: LinkEvent['type']; detail: string | null; created_at: string }[]).map((e) => ({ type: e.type, detail: e.detail ?? undefined, at: e.created_at })) };
  } catch {
    return NETWORK;
  }
}
