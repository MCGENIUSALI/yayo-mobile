import { describe, expect, it, jest } from '@jest/globals';
import { createInitialState, reducer } from '@/domain/state';
import { placeCheckout, rpcFailure, toAddressBook, toOrder, type AddressRow, type OrderRow } from '../serverOrders';

jest.mock('@/lib/supabase', () => ({ supabase: null, isServerMode: () => false }));

const AT = '2026-11-21T10:00:00.000Z';

const row: OrderRow = {
  id: '6f1c0000-0000-0000-0000-000000000001',
  number: 'YY-24880',
  checkout_id: 'ck1',
  buyer_id: 'u1',
  shop_id: 's1',
  items_total: 45000,
  delivery_fee: 3000,
  discount: 0,
  total: 48000,
  method: 'cash',
  payment: 'pending',
  seller: 'new',
  delivery: 'unassigned',
  address_id: 'a1',
  dropoff: '12, av. Kasa-Vubu, Kalamu, Kinshasa',
  buyer_label: 'Jean M.',
  buyer_commune: 'Kalamu',
  slot_id: 'asap',
  courier_note: null,
  cash_collected: null,
  cancel_reason: null,
  cancel_note: null,
  refund: null,
  created_at: AT,
  paid_at: null,
  prepared_at: null,
  accepted_at: null,
  picked_up_at: null,
  arrived_at: null,
  delivered_at: null,
  released_at: null,
  disputed_at: null,
  cancelled_at: null,
  order_lines: [{ product_id: 'p1', name: 'Robe wax', color: 'Rouge', qty: 1, unit_price: 45000 }],
};

describe('serverOrders mapping', () => {
  it('order row → app order, shown by its number', () => {
    const o = toOrder(row, { receipt: '4821' });
    expect(o).toMatchObject({ id: 'YY-24880', serverId: row.id, shopId: 's1', receiptCode: '4821', buyer: { name: 'Jean M.', commune: 'Kalamu' } });
    expect(o.lines).toEqual([{ productId: 'p1', name: 'Robe wax', color: 'Rouge', qty: 1, unitPrice: 45000 }]);
    expect(o.cancellation).toBeUndefined();
    expect(toOrder({ ...row, cancel_reason: 'too_slow', cancelled_at: AT, refund: 'none' }).cancellation).toMatchObject({ reason: 'too_slow', refund: 'none' });
  });

  it('address rows → book, default first choice', () => {
    const base: AddressRow = { id: 'a1', label: 'Maison', street: '12, av. Kasa-Vubu', commune: 'Kalamu', city: 'Kinshasa', landmark: null, phone: '+243812345678', is_default: false, created_at: AT };
    const book = toAddressBook([{ ...base, id: 'a2', is_default: true, created_at: '2026-11-21T11:00:00.000Z' }, base]);
    expect(book.items.map((a) => a.id)).toEqual(['a1', 'a2']);
    expect(book.defaultId).toBe('a2');
    expect(book.items[0]).toMatchObject({ phone: '+243 81 234 5678', line: '12, av. Kasa-Vubu, Kalamu' });
    expect(toAddressBook([base]).defaultId).toBe('a1');
  });

  it('rule errors from the base keep their code and French message', () => {
    expect(rpcFailure({ code: 'P0001', hint: 'OUT_OF_STOCK', message: 'Le stock d’un article a changé.' })).toEqual({ ok: false, code: 'OUT_OF_STOCK', message: 'Le stock d’un article a changé.' });
    expect(rpcFailure({ code: '42501', message: 'permission denied' })).toMatchObject({ code: 'SERVER' });
  });
});

const variantsRow = { select: () => ({ in: async () => ({ data: [{ id: 'v1', product_id: 'p1', color: 'Rouge' }], error: null }) }) };
const ckRow = (method: string, credit: number) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { method, credit_used: credit }, error: null }) }) }) });

describe('placeCheckout', () => {
  const req = { cart: [{ productId: 'p1', color: 'Rouge', qty: 2 }], addressId: 'a1', slotId: 'asap', method: 'cash' as const, note: '' };

  it('mobile money and card wait for the aggregator: nothing is written', async () => {
    const from = jest.fn();
    expect(await placeCheckout({ ...req, method: 'mobile_money' }, { from } as never)).toMatchObject({ ok: false, code: 'PAYMENT_CLOSED' });
    expect(from).not.toHaveBeenCalled();
  });

  it('sends variant ids and quantities, the base prices everything', async () => {
    const rpc = jest.fn(async (_fn: string, _args: unknown) => ({ data: 'ck1', error: null }));
    const db = {
      from: (t: string) => (t === 'checkouts' ? ckRow('cash', 0) : variantsRow),
      rpc,
    } as never;
    expect(await placeCheckout(req, db)).toEqual({ ok: true, checkoutId: 'ck1', paidByCredit: false, creditUsed: 0 });
    expect(rpc).toHaveBeenCalledWith('place_checkout', {
      p_lines: [{ variant_id: 'v1', qty: 2 }],
      p_address: 'a1',
      p_slot: 'asap',
      p_method: 'cash',
      p_msisdn: null,
      p_promo: null,
      p_note: null,
      p_quotes: null,
      p_use_credit: false,
    });
  });

  it('mobile money, once opened, sends the number; the base re-checks everything', async () => {
    const rpc = jest.fn(async (_fn: string, _args: unknown) => ({ data: 'ck2', error: null }));
    const db = {
      from: (t: string) => (t === 'checkouts' ? ckRow('cash', 0) : variantsRow),
      rpc,
    } as never;
    expect(await placeCheckout({ ...req, method: 'mobile_money', msisdn: '812345678', momoOpen: true }, db)).toEqual({ ok: true, checkoutId: 'ck2', paidByCredit: false, creditUsed: 0 });
    expect(rpc).toHaveBeenCalledWith('place_checkout', expect.objectContaining({ p_method: 'mobile_money', p_msisdn: '812345678' }));
  });

  it('gains: the base decides the share, the app learns whether Mobile Money is still needed', async () => {
    const rpc = jest.fn(async (_fn: string, _args: unknown) => ({ data: 'ck3', error: null }));
    const mk = (method: string, credit: number) => ({ from: (t: string) => (t === 'checkouts' ? ckRow(method, credit) : variantsRow), rpc }) as never;
    // Tout en gains : méthode « credit », pas de numéro, même si Mobile Money est fermé.
    expect(await placeCheckout({ ...req, method: 'credit' }, mk('credit', 5000))).toEqual({ ok: true, checkoutId: 'ck3', paidByCredit: true, creditUsed: 5000 });
    expect(rpc).toHaveBeenLastCalledWith('place_checkout', expect.objectContaining({ p_method: 'credit', p_msisdn: null, p_use_credit: true }));
    // Une partie en gains, le reste en Mobile Money.
    expect(await placeCheckout({ ...req, method: 'mobile_money', msisdn: '812345678', momoOpen: true, useCredit: true }, mk('mobile_money', 2000))).toEqual({ ok: true, checkoutId: 'ck3', paidByCredit: false, creditUsed: 2000 });
    expect(rpc).toHaveBeenLastCalledWith('place_checkout', expect.objectContaining({ p_method: 'mobile_money', p_msisdn: '812345678', p_use_credit: true }));
  });

  it('card stays closed even when mobile money is open', async () => {
    const from = jest.fn();
    expect(await placeCheckout({ ...req, method: 'card', momoOpen: true }, { from } as never)).toMatchObject({ ok: false, code: 'PAYMENT_CLOSED' });
    expect(from).not.toHaveBeenCalled();
  });

  it('a colour no longer sold makes the line unavailable', async () => {
    const db = { from: () => ({ select: () => ({ in: async () => ({ data: [{ id: 'v1', product_id: 'p1', color: 'Bleu' }], error: null }) }) }), rpc: jest.fn() } as never;
    expect(await placeCheckout(req, db)).toMatchObject({ ok: false, code: 'UNAVAILABLE' });
  });
});

describe('ordersServer/loaded', () => {
  it('replaces the orders and empties what the checkout bought from the cart', () => {
    let s = createInitialState(AT);
    s = { ...s, cart: [{ productId: 'p1', color: 'Rouge', qty: 1 }, { productId: 'p2', color: '', qty: 1 }], promoCode: 'YAYO10' };
    const order = toOrder(row);
    const next = reducer(s, {
      type: 'ordersServer/loaded',
      orders: { [order.id]: order },
      checkouts: { ck1: { id: 'ck1', orderIds: [order.id], amount: 48000, method: 'cash', status: 'succeeded', attempt: 0 } },
      activeCheckoutId: 'ck1',
      at: AT,
    });
    expect(Object.keys(next.orders)).toEqual(['YY-24880']);
    expect(next.cart).toEqual([{ productId: 'p2', color: '', qty: 1 }]);
    expect(next.promoCode).toBeUndefined();
    expect(next.activeCheckoutId).toBe('ck1');
  });
});
