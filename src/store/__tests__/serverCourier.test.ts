import { describe, expect, it, jest } from '@jest/globals';
import { courierMissions, createInitialState, reducer } from '@/domain/state';
import { missionPay, missionStage } from '@/domain/courier';
import { toCourierSpace, type CourierRow } from '../serverCourier';
import { toOrder, type OrderRow } from '../serverOrders';

jest.mock('@/lib/supabase', () => ({ supabase: null, isServerMode: () => false }));

const AT = '2026-12-06T10:00:00.000Z';
const ME = '00000000-0000-0000-0000-0000000000c1';

const courierRow: CourierRow = {
  user_id: ME,
  transport: 'Moto',
  plate: 'KN 1234 BB',
  zone: 'Gombe, Kalamu',
  payout_phone: '+243998765432',
  id_document_path: `${ME}/courier/piece.jpg`,
  license_path: `${ME}/courier/permis.jpg`,
  registration_path: `${ME}/courier/carte-grise.jpg`,
  selfie_path: null,
  status: 'approved',
  online: true,
  rating: '4.8',
  created_at: AT,
};

const orderRow = (over: Partial<OrderRow> = {}): OrderRow => ({
  id: '6f1c0000-0000-0000-0000-000000000001',
  number: 'YY-24880',
  checkout_id: 'ck1',
  buyer_id: 'u1',
  shop_id: 's1',
  items_total: 45000,
  delivery_fee: 3000,
  discount: 0,
  total: 48000,
  method: 'mobile_money',
  payment: 'held_in_escrow',
  seller: 'ready',
  delivery: 'assigned',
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
  paid_at: AT,
  prepared_at: AT,
  accepted_at: null,
  picked_up_at: null,
  arrived_at: null,
  delivered_at: null,
  released_at: null,
  disputed_at: null,
  cancelled_at: null,
  courier_id: ME,
  mission_number: 'M-5123-24880',
  distance_km: '4.3',
  proposed_at: AT,
  declined_by: [],
  incident_reason: null,
  incident_photo_path: null,
  incident_at: null,
  order_lines: [{ product_id: 'p1', name: 'Robe wax', color: 'Rouge', qty: 1, unit_price: 45000 }],
  ...over,
});

describe('dossier livreur (serveur)', () => {
  it('approved → validé, disponible, zones et pièces', () => {
    const s = toCourierSpace(courierRow, { [`${ME}/courier/piece.jpg`]: 'https://signed/piece' });
    expect(s.status).toBe('verified');
    expect(s.available).toBe(true);
    expect(s.profile.zones).toEqual(['Gombe', 'Kalamu']);
    expect(s.docs.idDoc).toBe('https://signed/piece');
    expect(s.docs.registration).toBe(`${ME}/courier/carte-grise.jpg`);
    expect(s.docs.selfie).toBeUndefined();
    expect(s.rating).toBe(4.8);
  });

  it('pending ou refusé : pas de missions', () => {
    expect(toCourierSpace({ ...courierRow, status: 'pending' }).status).toBe('submitted');
    expect(toCourierSpace({ ...courierRow, status: 'suspended' }).available).toBe(false);
  });

  it('le dossier lu remplace le brouillon ; sans dossier, le brouillon L1 reste', () => {
    let st = createInitialState(AT);
    st = reducer(st, { type: 'courierServer/loaded', accountId: ME, space: toCourierSpace(courierRow), at: AT });
    expect(st.courier[ME]?.status).toBe('verified');
    st = reducer(st, { type: 'courierServer/loaded', accountId: ME, space: null, at: AT });
    expect(st.courier[ME]).toBeUndefined();
  });
});

describe('missions lues sur le serveur', () => {
  it('mission proposée au livreur connecté', () => {
    const o = toOrder(orderRow(), { me: ME, pickupAddress: 'Av. du Commerce 18, Gombe' });
    expect(o.courier?.id).toBe(ME);
    expect(o.mission).toEqual({ id: 'M-5123-24880', distanceKm: 4.3, proposedAt: AT, declinedBy: [] });
    expect(o.pickupAddress).toBe('Av. du Commerce 18, Gombe');
    expect(missionStage(o)).toBe('proposed');
    expect(missionPay(o)).toBe(5200);
  });

  it('carte du livreur pour l’acheteur, jamais inventée sans la base', () => {
    const card = { order_id: 'x', name: 'Patrick K.', vehicle: 'Moto', rating: '4.8' };
    expect(toOrder(orderRow(), { me: 'u1', courier: card }).courier).toEqual({ id: ME, name: 'Patrick K.', initials: 'PK', vehicle: 'Moto', rating: 4.8 });
    expect(toOrder(orderRow(), { me: 'u1' }).courier).toBeUndefined();
  });

  it('échec déclaré (L9) : motif, photo, tarif de base', () => {
    const o = toOrder(orderRow({ delivery: 'failed', seller: 'handed_over', incident_reason: 'absent', incident_photo_path: 'p.jpg', incident_at: AT }), { me: ME });
    expect(o.incident).toEqual({ reason: 'absent', photo: 'p.jpg', at: AT });
    expect(o.milestones.failedAt).toBe(AT);
    expect(missionPay(o)).toBe(3000);
  });

  it('les missions du livreur validé apparaissent dans son app', () => {
    let st = createInitialState(AT);
    const o = toOrder(orderRow(), { me: ME });
    st = reducer(st, { type: 'ordersServer/loaded', orders: { [o.id]: o }, checkouts: {}, at: AT });
    expect(courierMissions(st, ME).map((m) => m.id)).toEqual(['YY-24880']);
  });
});
