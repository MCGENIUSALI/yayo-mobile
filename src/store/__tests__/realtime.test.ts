import { describe, expect, it, jest } from '@jest/globals';
import { buyerNotices, unreadNotices } from '@/domain/notices';
import { createInitialState, reducer } from '@/domain/state';
import { debouncer, LIVE_TABLES } from '../realtime';
import { toEvents, toOrder, type OrderRow } from '../serverOrders';

jest.mock('@/lib/supabase', () => ({ supabase: null, isServerMode: () => false }));

const AT = '2026-12-05T10:00:00.000Z';
const order = (id: string, number: string, buyer: string): OrderRow =>
  ({
    id,
    number,
    checkout_id: 'ck-' + number,
    buyer_id: buyer,
    shop_id: 's1',
    items_total: 1000,
    delivery_fee: 0,
    discount: 0,
    total: 1000,
    method: 'mobile_money',
    payment: 'held_in_escrow',
    seller: 'ready',
    delivery: 'delivering',
    address_id: null,
    dropoff: 'Gombe',
    buyer_label: 'Jean',
    buyer_commune: 'Gombe',
    slot_id: null,
    courier_note: null,
    cash_collected: null,
    cancel_reason: null,
    cancel_note: null,
    refund: null,
    created_at: AT,
    paid_at: AT,
    prepared_at: null,
    accepted_at: null,
    picked_up_at: null,
    arrived_at: null,
    delivered_at: null,
    released_at: null,
    disputed_at: null,
    cancelled_at: null,
    order_lines: [],
  }) as unknown as OrderRow;

describe('temps réel : journal de la base → alertes', () => {
  const mine = order('u-1', 'YY-1', 'me');
  const sold = order('u-2', 'YY-2', 'someone');
  const events = toEvents(
    [
      { id: 3, order_id: 'u-1', checkout_id: null, actor: 'courier', type: 'courier.collect', detail: null, at: '2026-12-05T10:05:00Z' },
      { id: 1, order_id: null, checkout_id: 'ck-YY-1', actor: 'payment_provider', type: 'payment.held_in_escrow', detail: null, at: '2026-12-05T10:01:00Z' },
      { id: 2, order_id: 'u-2', checkout_id: null, actor: 'seller', type: 'seller.mark_ready', detail: null, at: '2026-12-05T10:02:00Z' },
    ],
    (uuid) => ({ 'u-1': 'YY-1', 'u-2': 'YY-2' })[uuid],
  );

  it('remet le journal dans l’ordre et nomme la commande par son numéro', () => {
    expect(events.map((e) => e.id)).toEqual(['SE-1', 'SE-2', 'SE-3']);
    expect(events[2]?.orderId).toBe('YY-1');
  });

  it('ne montre à l’acheteur que ses commandes, la plus récente d’abord', () => {
    let s = createInitialState(AT);
    s = reducer(s, {
      type: 'ordersServer/loaded',
      orders: { 'YY-1': toOrder(mine), 'YY-2': toOrder(sold) },
      checkouts: { 'ck-YY-1': { id: 'ck-YY-1', orderIds: ['YY-1'], amount: 1000, method: 'mobile_money', status: 'succeeded', attempt: 1 } },
      events,
      at: AT,
    });
    const list = buyerNotices(s, 'me');
    expect(list.map((n) => n.title)).toEqual(['Commande #YY-1 en route', 'Paiement sécurisé']);
    expect(list[1]?.orderId).toBe('YY-1');
    expect(unreadNotices(list, '2026-12-05T10:03:00Z', AT)).toBe(1);
    s = reducer(s, { type: 'alerts/seen', accountId: 'me', at: '2026-12-05T10:06:00Z' });
    expect(unreadNotices(list, s.alertsSeen?.me, AT)).toBe(0);
  });

  it('garde le journal précédent si la base n’a pas pu le relire', () => {
    let s = createInitialState(AT);
    s = reducer(s, { type: 'ordersServer/loaded', orders: {}, checkouts: {}, events, at: AT });
    s = reducer(s, { type: 'ordersServer/loaded', orders: {}, checkouts: {}, at: AT });
    expect(s.events).toHaveLength(3);
  });
});

describe('temps réel : abonnement', () => {
  it('relit les commandes, le fil et le catalogue selon la table', () => {
    expect(LIVE_TABLES.order_events).toBe('orders');
    expect(LIVE_TABLES.comments).toBe('content');
    expect(LIVE_TABLES.products).toBe('catalog');
  });

  it('une rafale de changements donne une seule relecture', () => {
    jest.useFakeTimers();
    const run = jest.fn();
    const fire = debouncer(run, 400);
    fire();
    fire();
    fire();
    jest.advanceTimersByTime(399);
    expect(run).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });
});
