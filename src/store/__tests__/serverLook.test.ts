import { describe, expect, it, jest } from '@jest/globals';
import { accentHex, lookFromRow, moveSection, premiumPrice, toggleFeatured } from '../serverLook';

jest.mock('@/lib/supabase', () => ({ supabase: null, isServerMode: () => false }));

describe('apparence Premium (US-33)', () => {
  it('garde 3 vedettes au plus', () => {
    expect(toggleFeatured(['a', 'b', 'c'], 'd')).toEqual(['a', 'b', 'c']);
    expect(toggleFeatured(['a', 'b'], 'c')).toEqual(['a', 'b', 'c']);
    expect(toggleFeatured(['a', 'b'], 'a')).toEqual(['b']);
  });
  it('déplace une section sans sortir de la liste', () => {
    expect(moveSection(['featured', 'collections', 'reviews'], 'reviews', -1)).toEqual(['featured', 'reviews', 'collections']);
    expect(moveSection(['featured', 'collections', 'reviews'], 'featured', -1)).toEqual(['featured', 'collections', 'reviews']);
  });
  it('n’invente pas de prix', () => {
    expect(premiumPrice({ premium_price_usd_month: null })).toEqual({ month: null, year: null });
    expect(premiumPrice({ premium_price_usd_month: 5, premium_price_usd_year: 48 })).toEqual({ month: 5, year: 48 });
  });
  it('ne montre pas les sections masquées et revient à l’orange YA YO', () => {
    const l = lookFromRow({ banner_path: null, accent: 'green', slogan: null, featured: [], sections: ['reviews', 'featured', 'collections'], hidden: ['featured'] }, () => undefined);
    expect(l.sections).toEqual(['reviews', 'collections']);
    expect(accentHex('green')).toBe('#00957a');
    expect(accentHex('pink')).toBe('#fb7800');
  });
});
