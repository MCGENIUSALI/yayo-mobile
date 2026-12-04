import { describe, expect, it } from '@jest/globals';
import { bestToShare, productShareText, productShareUrl, shareGain } from '../affiliate';

describe('affiliation acheteur', () => {
  it('calcule le gain d’un partage (arrondi vers le bas), rien si la boutique n’offre rien', () => {
    expect(shareGain(95_000, 5)).toBe(4_750);
    expect(shareGain(28_000, 4.5)).toBe(1_260);
    expect(shareGain(28_000, null)).toBeNull();
    expect(shareGain(0, 5)).toBeNull();
  });
  it('le lien partagé est la fiche produit, avec le code de l’acheteur', () => {
    expect(productShareUrl('abc', 'K7F2Q9')).toMatch(/\/produit\/abc\?ref=K7F2Q9$/);
    expect(productShareUrl('abc')).toMatch(/\/produit\/abc$/);
    expect(productShareText({ name: 'JBL Go 3', price: '95 000 FC', shop: 'JBL Store Kin' }, 'https://x/p').split('\n').pop()).toBe('https://x/p');
  });
  it('propose d’abord les produits qui rapportent le plus', () => {
    const items = [
      { id: 'a', price: 10_000, stock: 1, shopId: 's1' },
      { id: 'b', price: 100_000, stock: 1, shopId: 's1' },
      { id: 'c', price: 200_000, stock: 0, shopId: 's1' },
      { id: 'd', price: 300_000, stock: 2, shopId: 's2' },
    ];
    expect(bestToShare(items, (s) => (s === 's1' ? 5 : null)).map((p) => [p.id, p.gain])).toEqual([
      ['b', 5_000],
      ['a', 500],
    ]);
  });
});
