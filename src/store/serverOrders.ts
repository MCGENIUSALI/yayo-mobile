import type { SupabaseClient } from '@supabase/supabase-js';
import { addressError, toAddress, type AddressBook, type AddressInput } from '@/domain/account';
import { normalizePhone } from '@/domain/auth';
import type { CartLine, Checkout, DomainEvent, Order, PaymentMethod } from '@/domain/types';
import { supabase } from '@/lib/supabase';

/**
 * Adresses, passage de commande et suivi en mode serveur (C2, C3, C5, D1, D2,
 * V4 à V7). Les prix, le stock, la remise et les frais sont recalculés par la
 * base (place_checkout) : l'app n'envoie que les lignes, l'adresse et le moyen.
 */

export type OrdersFailure = { ok: false; code: string; message: string };
const fail = (code: string, message: string): OrdersFailure => ({ ok: false, code, message });
const NETWORK = fail('NETWORK', 'Pas de connexion au serveur YA YO. Vérifie ton réseau puis réessaie.');
const SERVER = fail('SERVER', 'Le serveur YA YO n’a pas pu enregistrer. Réessaie dans un instant.');
/** Card is not open; Mobile Money only once YA YO opens it (momo_enabled). */
export const PAYMENT_CLOSED = fail(
  'PAYMENT_CLOSED',
  'Le paiement par carte n’est pas encore ouvert. Choisis Mobile Money pour commander.',
);

function client(c?: SupabaseClient | null): SupabaseClient {
  const x = c ?? supabase;
  if (!x) throw new Error('Supabase non configuré');
  return x;
}

/** Errors raised by public.fail(): errcode P0001, the rule code in the hint, the French message as is. */
export function rpcFailure(error: { message?: string; code?: string; hint?: string | null } | null): OrdersFailure {
  if (error?.code === 'P0001' && error.hint && error.message) return fail(error.hint, error.message);
  if (!error?.code && /fetch|network/i.test(error?.message ?? '')) return NETWORK;
  return SERVER;
}

/* ---------- Adresses (C2, D13 à D15) ---------- */

export interface AddressRow {
  id: string;
  label: string;
  street: string;
  commune: string;
  city: string;
  landmark: string | null;
  phone: string;
  is_default: boolean;
  created_at: string;
  lat?: number | null;
  lng?: number | null;
  accuracy_m?: number | null;
}

export function toAddressBook(rows: AddressRow[]): AddressBook {
  const sorted = [...rows].sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  const items = sorted.map((r) => {
    const a = toAddress(r.id, { label: r.label, street: r.street, commune: r.commune, city: r.city, landmark: r.landmark ?? undefined, phone: r.phone });
    return r.lat != null && r.lng != null ? { ...a, point: { lat: Number(r.lat), lng: Number(r.lng), accuracy: r.accuracy_m ?? undefined } } : a;
  });
  return { items, defaultId: sorted.find((r) => r.is_default)?.id ?? items[0]?.id };
}

export async function loadAddresses(userId: string, c?: SupabaseClient | null): Promise<AddressBook> {
  const { data, error } = await client(c)
    .from('addresses')
    // « * » : lit aussi lat/lng/accuracy_m quand la migration 20261214010000 est appliquée, sans casser avant.
    .select('*')
    .eq('user_id', userId);
  if (error) throw error;
  return toAddressBook((data ?? []) as AddressRow[]);
}

export type AddressWrite = { ok: true; id: string } | OrdersFailure;

export async function saveAddress(
  userId: string,
  id: string | undefined,
  input: AddressInput,
  makeDefault: boolean,
  c?: SupabaseClient | null,
): Promise<AddressWrite> {
  const err = addressError(input);
  if (err) return fail('INVALID_ADDRESS', err.message);
  const db = client(c);
  const a = toAddress(id ?? '', input);
  const row = { label: a.label, street: a.street!, commune: a.commune!, city: a.city!, landmark: a.landmark ?? null, phone: normalizePhone(input.phone)! };
  try {
    // One default per account (unique index): the old one is cleared first.
    if (makeDefault) await db.from('addresses').update({ is_default: false }).eq('user_id', userId).eq('is_default', true);
    if (id) {
      const { error } = await db.from('addresses').update(makeDefault ? { ...row, is_default: true } : row).eq('id', id);
      if (error) return SERVER;
      return { ok: true, id };
    }
    const { count } = await db.from('addresses').select('id', { count: 'exact', head: true }).eq('user_id', userId);
    const { data, error } = await db
      .from('addresses')
      .insert({ ...row, user_id: userId, is_default: makeDefault || !count })
      .select('id')
      .single();
    if (error || !data) return SERVER;
    return { ok: true, id: (data as { id: string }).id };
  } catch {
    return NETWORK;
  }
}

/** C2b · Point placé sur la carte : enregistré sur l'adresse, relu par le devis de livraison. */
export async function saveAddressPoint(id: string, point: { lat: number; lng: number; accuracy?: number }, c?: SupabaseClient | null): Promise<AddressWrite> {
  try {
    const { error } = await client(c)
      .from('addresses')
      .update({ lat: point.lat, lng: point.lng, accuracy_m: point.accuracy != null ? Math.round(point.accuracy) : null, located_at: new Date().toISOString() })
      .eq('id', id);
    return error ? SERVER : { ok: true, id };
  } catch {
    return NETWORK;
  }
}

export async function deleteAddress(id: string, c?: SupabaseClient | null): Promise<AddressWrite> {
  try {
    const { error } = await client(c).from('addresses').delete().eq('id', id);
    return error ? SERVER : { ok: true, id };
  } catch {
    return NETWORK;
  }
}

export async function setDefaultAddress(userId: string, id: string, c?: SupabaseClient | null): Promise<AddressWrite> {
  const db = client(c);
  try {
    await db.from('addresses').update({ is_default: false }).eq('user_id', userId).eq('is_default', true);
    const { error } = await db.from('addresses').update({ is_default: true }).eq('id', id);
    return error ? SERVER : { ok: true, id };
  } catch {
    return NETWORK;
  }
}

/* ---------- Commande (C3 → C5) ---------- */

export interface CheckoutRequest {
  cart: CartLine[];
  addressId: string;
  slotId: string;
  method: PaymentMethod;
  promoCode?: string;
  note: string;
  msisdn?: string;
  /** Mobile Money ouvert par le réglage momo_enabled ; la base le revérifie. */
  momoOpen?: boolean;
  /** C2b : devis de livraison à la distance, un par vendeur ; la base les relit. */
  quoteIds?: string[];
  /** Gains d'affiliation utilisés d'abord (le solde est relu par la base). */
  useCredit?: boolean;
}

/** paidByCredit : le solde a tout couvert, aucune demande Mobile Money à envoyer. */
export type CheckoutWrite = { ok: true; checkoutId: string; paidByCredit: boolean; creditUsed: number } | OrdersFailure;

export async function placeCheckout(req: CheckoutRequest, c?: SupabaseClient | null): Promise<CheckoutWrite> {
  if (req.method !== 'cash' && req.method !== 'credit' && !(req.method === 'mobile_money' && req.momoOpen)) return PAYMENT_CLOSED;
  if (req.cart.length === 0) return fail('EMPTY_CART', 'Ton panier est vide.');
  const db = client(c);
  try {
    // The cart keeps product + colour; the order line needs the variant.
    const ids = [...new Set(req.cart.map((l) => l.productId))];
    const { data: variants, error: vErr } = await db.from('product_variants').select('id, product_id, color').in('product_id', ids);
    if (vErr) return SERVER;
    const rows = (variants ?? []) as { id: string; product_id: string; color: string }[];
    const lines: { variant_id: string; qty: number }[] = [];
    for (const l of req.cart) {
      const v = rows.find((r) => r.product_id === l.productId && r.color === l.color) ?? (l.color ? undefined : rows.find((r) => r.product_id === l.productId));
      if (!v) return fail('UNAVAILABLE', 'Un article de ton panier n’est plus disponible.');
      lines.push({ variant_id: v.id, qty: l.qty });
    }
    const { data, error } = await db.rpc('place_checkout', {
      p_lines: lines,
      p_address: req.addressId,
      p_slot: req.slotId,
      p_method: req.method,
      p_msisdn: req.method === 'mobile_money' ? (req.msisdn || null) : null,
      p_promo: req.promoCode ?? null,
      p_note: req.note.trim() || null,
      p_quotes: req.quoteIds?.length ? req.quoteIds : null,
      p_use_credit: req.useCredit === true || req.method === 'credit',
    });
    if (error) return rpcFailure(error);
    const checkoutId = data as string;
    // La base a décidé de la part des gains : on la relit pour savoir si Mobile Money reste à demander.
    const { data: ck } = await db.from('checkouts').select('method, credit_used').eq('id', checkoutId).maybeSingle();
    const row = ck as { method?: string; credit_used?: number } | null;
    return { ok: true, checkoutId, paidByCredit: row?.method === 'credit', creditUsed: row?.credit_used ?? 0 };
  } catch {
    return NETWORK;
  }
}

/* ---------- Commandes visibles (acheteur, vendeur) ---------- */

export interface OrderRow {
  id: string;
  number: string;
  checkout_id: string;
  buyer_id: string;
  shop_id: string;
  items_total: number;
  delivery_fee: number;
  discount: number;
  total: number;
  method: PaymentMethod;
  payment: Order['payment'];
  seller: Order['seller'];
  delivery: Order['delivery'];
  address_id: string | null;
  dropoff: string;
  buyer_label: string;
  buyer_commune: string;
  slot_id: string | null;
  courier_note: string | null;
  cash_collected: boolean | null;
  cancel_reason: string | null;
  cancel_note: string | null;
  refund: 'none' | 'sent' | 'received' | null;
  created_at: string;
  paid_at: string | null;
  prepared_at: string | null;
  accepted_at: string | null;
  picked_up_at: string | null;
  arrived_at: string | null;
  delivered_at: string | null;
  released_at: string | null;
  disputed_at: string | null;
  cancelled_at: string | null;
  /** Mission du livreur (L4 à L9) ; absentes si la colonne n'est pas lue. */
  courier_id?: string | null;
  mission_number?: string | null;
  distance_km?: number | string | null;
  proposed_at?: string | null;
  declined_by?: string[] | null;
  incident_reason?: string | null;
  incident_photo_path?: string | null;
  incident_at?: string | null;
  order_lines: { product_id: string | null; name: string; color: string; qty: number; unit_price: number }[];
}

export interface CheckoutRow {
  id: string;
  amount: number;
  method: PaymentMethod;
  operator: Checkout['operator'] | null;
  msisdn: string | null;
  status: Checkout['status'];
  attempt: number;
  requested_at: string | null;
  expires_at: string | null;
  hold_until: string | null;
  failure_reason: Checkout['failureReason'] | null;
}

const opt = <T>(v: T | null): T | undefined => (v === null ? undefined : v);

/** Carte du livreur (order_courier_cards) : prénom + initiale, véhicule, note ; jamais son téléphone. */
export interface CourierCardRow {
  order_id: string;
  name: string;
  vehicle: string;
  rating: number | string | null;
}

export interface OrderExtras {
  receipt?: string;
  pickup?: string;
  /** Carte du livreur assigné, quand la base l'a donnée. */
  courier?: CourierCardRow;
  /** Compte connecté : ses missions de livreur ont une carte même sans order_courier_cards. */
  me?: string;
  /** Adresse de collecte de la boutique (missions du livreur). */
  pickupAddress?: string;
}

const initialsOf = (name: string) =>
  name
    .replace(/\./g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

function courierOf(r: OrderRow, x: OrderExtras): Order['courier'] {
  if (!r.courier_id) return undefined;
  if (x.courier) {
    const rating = Number(x.courier.rating ?? 0);
    return { id: r.courier_id, name: x.courier.name, initials: initialsOf(x.courier.name) || 'YY', vehicle: x.courier.vehicle, rating: rating > 0 ? rating : 0 };
  }
  // Sans la carte (base pas encore à jour), seul le livreur lui-même reconnaît ses missions.
  return r.courier_id === x.me ? { id: r.courier_id, name: 'Livreur YA YO', initials: 'YY', vehicle: '', rating: 0 } : undefined;
}

export function toOrder(r: OrderRow, codes: OrderExtras = {}): Order {
  return {
    id: r.number,
    serverId: r.id,
    checkoutId: r.checkout_id,
    shopId: r.shop_id,
    lines: r.order_lines.map((l) => ({ productId: l.product_id ?? '', name: l.name, color: l.color, qty: l.qty, unitPrice: l.unit_price })),
    itemsTotal: r.items_total,
    deliveryFee: r.delivery_fee,
    discount: r.discount,
    total: r.total,
    method: r.method,
    payment: r.payment,
    seller: r.seller,
    delivery: r.delivery,
    // Only the buyer gets it, while the parcel is on its way (my_receipt_code).
    receiptCode: codes.receipt ?? '',
    pickupCode: codes.pickup,
    buyerId: r.buyer_id,
    buyer: { name: r.buyer_label, commune: r.buyer_commune },
    addressId: r.address_id ?? '',
    dropoff: r.dropoff,
    slotId: r.slot_id ?? 'asap',
    courierNote: opt(r.courier_note),
    cashCollected: opt(r.cash_collected),
    courier: courierOf(r, codes),
    mission: r.mission_number
      ? { id: r.mission_number, distanceKm: Number(r.distance_km ?? 0), proposedAt: r.proposed_at ?? r.prepared_at ?? r.created_at, declinedBy: r.declined_by ?? [] }
      : undefined,
    incident:
      r.incident_at && r.incident_reason
        ? { reason: r.incident_reason as NonNullable<Order['incident']>['reason'], photo: r.incident_photo_path ?? '', at: r.incident_at }
        : undefined,
    pickupAddress: codes.pickupAddress,
    cancellation:
      r.cancelled_at && r.cancel_reason
        ? {
            reason: r.cancel_reason as NonNullable<Order['cancellation']>['reason'],
            note: opt(r.cancel_note),
            at: r.cancelled_at,
            refund: r.refund ?? 'none',
          }
        : undefined,
    milestones: {
      createdAt: r.created_at,
      paidAt: opt(r.paid_at),
      preparedAt: opt(r.prepared_at),
      acceptedAt: opt(r.accepted_at),
      pickedUpAt: opt(r.picked_up_at),
      arrivedAt: opt(r.arrived_at),
      deliveredAt: opt(r.delivered_at),
      releasedAt: opt(r.released_at),
      disputedAt: opt(r.disputed_at),
      cancelledAt: opt(r.cancelled_at),
      failedAt: r.delivery === 'failed' ? opt(r.incident_at ?? null) : undefined,
    },
  };
}

export function toCheckout(r: CheckoutRow, orderIds: string[]): Checkout {
  return {
    id: r.id,
    orderIds,
    amount: r.amount,
    method: r.method,
    operator: opt(r.operator),
    msisdn: opt(r.msisdn),
    status: r.status,
    attempt: r.attempt,
    requestedAt: opt(r.requested_at),
    expiresAt: opt(r.expires_at),
    holdUntil: opt(r.hold_until),
    failureReason: opt(r.failure_reason),
  };
}

export interface ServerOrders {
  orders: Record<string, Order>;
  checkouts: Record<string, Checkout>;
  /** Journal des commandes visibles (alertes D6), du plus ancien au plus récent ; absent s'il n'a pas pu être lu. */
  events?: DomainEvent[];
}

export interface OrderEventRow {
  id: number;
  order_id: string | null;
  checkout_id: string | null;
  actor: string;
  type: string;
  detail: string | null;
  at: string;
}

const ACTORS = new Set<DomainEvent['actor']>(['buyer', 'seller', 'courier', 'system', 'payment_provider']);

/** order_events → journal de l'app : la commande est nommée par son numéro (« YY-… »), comme partout dans l'app. */
export function toEvents(rows: OrderEventRow[], numberOf: (orderUuid: string) => string | undefined): DomainEvent[] {
  return [...rows]
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id - b.id))
    .map((r) => ({
      id: `SE-${r.id}`,
      at: r.at,
      actor: ACTORS.has(r.actor as DomainEvent['actor']) ? (r.actor as DomainEvent['actor']) : 'system',
      type: r.type,
      orderId: r.order_id ? numberOf(r.order_id) : undefined,
      checkoutId: r.checkout_id ?? undefined,
      detail: r.detail ?? undefined,
    }));
}

/** Les 150 derniers événements lisibles par le compte (la base filtre : ses commandes, ses paiements). */
async function loadEvents(db: SupabaseClient, numberOf: (orderUuid: string) => string | undefined): Promise<DomainEvent[] | undefined> {
  const { data, error } = await db.from('order_events').select('id, order_id, checkout_id, actor, type, detail, at').order('at', { ascending: false }).limit(150);
  // Sans journal, les commandes restent à jour ; les alertes gardent la dernière copie.
  if (error) return undefined;
  return toEvents((data ?? []) as OrderEventRow[], numberOf);
}

const ORDER_COLUMNS =
  'id, number, checkout_id, buyer_id, shop_id, items_total, delivery_fee, discount, total, method, payment, seller, delivery, address_id, dropoff, buyer_label, buyer_commune, slot_id, courier_note, cash_collected, cancel_reason, cancel_note, refund, created_at, paid_at, prepared_at, accepted_at, picked_up_at, arrived_at, delivered_at, released_at, disputed_at, cancelled_at, courier_id, mission_number, distance_km, proposed_at, declined_by, incident_reason, incident_photo_path, incident_at, order_lines(product_id, name, color, qty, unit_price)';

/** Every order the account may see (as buyer and as seller), with the codes it is allowed to read. */
export async function loadOrders(userId: string, shopId: string | undefined, c?: SupabaseClient | null): Promise<ServerOrders> {
  const db = client(c);
  const { data, error } = await db.from('orders').select(ORDER_COLUMNS).order('created_at', { ascending: false }).limit(200);
  if (error) throw error;
  const rows = (data ?? []) as unknown as OrderRow[];
  const { data: ckData, error: ckErr } = await db
    .from('checkouts')
    .select('id, amount, method, operator, msisdn, status, attempt, requested_at, expires_at, hold_until, failure_reason')
    .eq('buyer_id', userId);
  if (ckErr) throw ckErr;

  const codes = await Promise.all(
    rows.map(async (r) => {
      const out: { receipt?: string; pickup?: string } = {};
      if (r.buyer_id === userId && ['pending', 'held_in_escrow', 'in_delivery'].includes(r.payment) && !r.cancelled_at) {
        const { data: code } = await db.rpc('my_receipt_code', { p_order: r.id });
        if (typeof code === 'string') out.receipt = code;
      }
      if (shopId && r.shop_id === shopId && (r.seller === 'preparing' || r.seller === 'ready')) {
        const { data: code } = await db.rpc('my_pickup_code', { p_order: r.id });
        if (typeof code === 'string') out.pickup = code;
      }
      return out;
    }),
  );

  // Livreur assigné : sa carte (acheteur D2, vendeur V6/V7) ; ses missions : l'adresse de collecte.
  const withCourier = rows.filter((r) => r.courier_id);
  const cards = new Map<string, CourierCardRow>();
  if (withCourier.length) {
    const { data: cardData } = await db.rpc('order_courier_cards', { p_orders: withCourier.map((r) => r.id) });
    for (const c of (cardData ?? []) as CourierCardRow[]) cards.set(c.order_id, c);
  }
  const pickups = new Map<string, string>();
  const missionShops = [...new Set(rows.filter((r) => r.courier_id === userId).map((r) => r.shop_id))];
  if (missionShops.length) {
    const { data: shopData } = await db.from('shops').select('id, pickup_address, commune').in('id', missionShops);
    for (const sh of (shopData ?? []) as { id: string; pickup_address: string | null; commune: string | null }[]) {
      const line = [sh.pickup_address, sh.commune].filter(Boolean).join(', ');
      if (line) pickups.set(sh.id, line);
    }
  }

  const orders: Record<string, Order> = {};
  rows.forEach((r, i) => {
    const mine = r.courier_id === userId;
    orders[r.number] = toOrder(r, { ...codes[i], courier: cards.get(r.id), me: userId, pickupAddress: mine ? pickups.get(r.shop_id) : undefined });
  });
  const checkouts: Record<string, Checkout> = {};
  for (const ck of (ckData ?? []) as CheckoutRow[]) {
    checkouts[ck.id] = toCheckout(
      ck,
      rows.filter((r) => r.checkout_id === ck.id).map((r) => r.number),
    );
  }
  // A seller sees orders of checkouts it cannot read: a settled stand-in keeps them in "Commandes".
  for (const r of rows) {
    if (!checkouts[r.checkout_id])
      checkouts[r.checkout_id] = {
        id: r.checkout_id,
        orderIds: rows.filter((x) => x.checkout_id === r.checkout_id).map((x) => x.number),
        amount: r.total,
        method: r.method,
        status: r.payment === 'initiated' || r.payment === 'failed' ? 'failed' : 'succeeded',
        attempt: 1,
      };
  }
  const numbers = new Map(rows.map((r) => [r.id, r.number]));
  const events = await loadEvents(db, (uuid) => numbers.get(uuid));
  return { orders, checkouts, events };
}

/* ---------- Vendeur (V5 à V7) et annulation (D18) ---------- */

export type OrderWrite = { ok: true } | OrdersFailure;

async function call(fn: string, args: Record<string, unknown>, c?: SupabaseClient | null): Promise<OrderWrite> {
  try {
    const { error } = await client(c).rpc(fn, args);
    return error ? rpcFailure(error) : { ok: true };
  } catch {
    return NETWORK;
  }
}

export const sellerStartPreparing = (orderUuid: string, c?: SupabaseClient | null) => call('seller_start_preparing', { p_order: orderUuid }, c);
export const sellerMarkReady = (orderUuid: string, c?: SupabaseClient | null) => call('seller_mark_ready', { p_order: orderUuid }, c);
/* ---------- Livreur (L4 à L9) ---------- */

export const courierAccept = (orderUuid: string, c?: SupabaseClient | null) => call('courier_accept', { p_order: orderUuid }, c);
export const courierDecline = (orderUuid: string, c?: SupabaseClient | null) => call('courier_decline', { p_order: orderUuid }, c);
export const courierCollect = (orderUuid: string, code: string, c?: SupabaseClient | null) =>
  call('courier_collect', { p_order: orderUuid, p_code: code.trim().toUpperCase() }, c);
export const courierArrive = (orderUuid: string, c?: SupabaseClient | null) => call('courier_arrive', { p_order: orderUuid }, c);
export const courierReportIncident = (orderUuid: string, reason: string, photoPath: string, c?: SupabaseClient | null) =>
  call('courier_report_incident', { p_order: orderUuid, p_reason: reason, p_photo_path: photoPath }, c);

/** L7 · Code de réception : la base garde les essais ratés et rend false au lieu d'échouer. */
export async function courierConfirmDelivery(orderUuid: string, code: string, c?: SupabaseClient | null): Promise<OrderWrite> {
  try {
    const { data, error } = await client(c).rpc('courier_confirm_delivery', { p_order: orderUuid, p_code: code.trim(), p_cash_collected: false });
    if (error) return rpcFailure(error);
    return data === false ? fail('WRONG_RECEIPT_CODE', 'Code incorrect. Vérifie avec le client le code affiché dans son app.') : { ok: true };
  } catch {
    return NETWORK;
  }
}

export const buyerCancel = (orderUuid: string, reason: string, note: string | undefined, c?: SupabaseClient | null) =>
  call('buyer_cancel', { p_order: orderUuid, p_reason: reason, p_note: note ?? null }, c);
