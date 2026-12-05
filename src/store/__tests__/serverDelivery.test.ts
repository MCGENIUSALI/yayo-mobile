import { describe, expect, it, jest } from '@jest/globals';
import { distanceOpen, usableQuotes, type DeliveryQuote } from '../serverDelivery';

jest.mock('@/lib/supabase', () => ({ supabase: null, isServerMode: () => true }));

const q = (shopId: string, expiresAt: string, fee = 4000): DeliveryQuote => ({
  id: `q-${shopId}`,
  shopId,
  km: 4.2,
  minutes: 18,
  fee,
  expiresAt,
  detail: { base: 1500, km: 4.2, by_km: 1260, minutes: 18, by_minute: 900, peak: false, multiplier: 1, peak_extra: 0, fee },
});

describe('serverDelivery (C2b)', () => {
  it('distance pricing stays closed until YA YO opens it', () => {
    expect(distanceOpen(null)).toBe(false);
    expect(distanceOpen({ distance_pricing_enabled: false })).toBe(false);
    expect(distanceOpen({ distance_pricing_enabled: true })).toBe(true);
  });

  it('uses quotes only when every seller has a valid one', () => {
    const now = Date.parse('2026-12-01T16:00:00Z');
    const later = '2026-12-01T16:10:00Z';
    const past = '2026-12-01T15:50:00Z';
    expect(usableQuotes([q('a', later), q('b', later)], ['a', 'b'], now)?.map((x) => x.id)).toEqual(['q-a', 'q-b']);
    expect(usableQuotes([q('a', later), q('b', past)], ['a', 'b'], now)).toBeUndefined();
    expect(usableQuotes([q('a', later)], ['a', 'b'], now)).toBeUndefined();
    expect(usableQuotes(undefined, ['a'], now)).toBeUndefined();
  });
});
