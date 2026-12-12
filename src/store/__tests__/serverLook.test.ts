import { describe, expect, it, jest } from '@jest/globals';
import { accentHex, lookFromRow, lookPayload, moveSection, pickTemplate, premiumPrice, toDraft, toggleFeatured, withAllSections } from '../serverLook';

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

describe('templates Premium (US-33b)', () => {
  const url = (p: string | null) => (p ? `https://x/${p}` : undefined);
  it('une apparence US-33 garde ses 3 rubriques ; les nouvelles arrivent masquées', () => {
    expect(withAllSections(['reviews', 'featured', 'collections'], ['collections'])).toEqual({
      sections: ['reviews', 'featured', 'collections', 'drop', 'story', 'hours'],
      hidden: ['collections', 'drop', 'story', 'hours'],
    });
    expect(withAllSections([], undefined).hidden).toEqual(['drop', 'story', 'hours']);
  });
  it('le vendeur retrouve ses images en attente de vérification', () => {
    const d = toDraft(
      { banner_path: 'u/old.jpg', accent: 'orange', slogan: null, featured: [], sections: ['featured', 'collections', 'reviews'], pending: { banner_path: 'u/new.jpg' }, template: 'douce' },
      url,
    )!;
    expect(d.banner).toBe('https://x/u/new.jpg');
    expect(d.pending?.banner).toBe('https://x/u/new.jpg');
    expect(d.template).toBe('douce');
  });
  it('l’acheteur ne voit pas une rubrique vide', () => {
    const l = lookFromRow(
      { banner_path: null, accent: 'orange', slogan: null, featured: [], sections: ['drop', 'featured', 'collections', 'reviews', 'story', 'hours'], hidden: [], template: 'rayons', hours_text: 'Lun–sam' },
      url,
    );
    expect(l.sections).toEqual(['featured', 'collections', 'reviews', 'hours']);
    expect(l.template).toBe('rayons');
  });
  it('n’envoie pas une couleur devenue illisible ; une nouvelle mise en page garde le style', () => {
    const d = { ...toDraft({ banner_path: null, accent: 'orange', slogan: null, featured: [], sections: [] }, url)!, template: 'douce' as const, customAccent: '#F2F2F2' };
    expect(lookPayload(d, { banner: null, logo: null, storyPhoto: null }).custom_accent).toBeNull();
    expect(lookPayload({ ...d, palette: 'noir' }, { banner: null, logo: null, storyPhoto: null }).custom_accent).toBe('#f2f2f2');
    expect(pickTemplate({ ...d, palette: 'gris', font: 'affiche' }, 'liste')).toEqual({ template: 'liste' });
    expect(lookPayload({ ...d, cards: 'ombre', buttons: 'leger' }, { banner: null, logo: null, storyPhoto: null })).toMatchObject({ cards: 'ombre', buttons: 'leger' });
  });
});
