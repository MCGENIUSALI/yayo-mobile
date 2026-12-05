import { describe, expect, it } from '@jest/globals';
import { addProductsBlock, blankSite, blocksSummary, LIMITS, moveBlock, normalizeSite, PRESETS, presetSite, siteTheme, siteUrl } from '../minisite';

describe('mini-site Premium', () => {
  it('part de zéro avec les réglages les plus sobres et les 6 blocs de la maquette', () => {
    const s = blankSite('JBL Store Kin');
    expect(s).toMatchObject({ color: 'noir', font: 'moderne', layout: 'vitrine', corners: 'arrondi', cards: 'contour', background: 'blanc' });
    expect(s.blocks.map((b) => b.kind)).toEqual(['annonce', 'hero', 'collections', 'produits', 'videos', 'avis']);
    expect(blocksSummary(s.blocks)).toBe('6 blocs, 5 affichés');
  });

  it('un modèle change l’allure mais garde les blocs et les textes du vendeur', () => {
    const mine = { ...blankSite('Ndaku'), name: 'NDAKU', shareTitle: 'Ndaku sur YA YO' };
    mine.blocks[0]!.text = 'Nouvelle collection · livraison 24 h';
    const s = presetSite('grille', 'Ndaku', mine);
    expect(s).toMatchObject({ layout: 'grille', font: 'affiche', corners: 'carre', name: 'NDAKU', shareTitle: 'Ndaku sur YA YO' });
    expect(s.blocks[0]!.text).toBe('Nouvelle collection · livraison 24 h');
    expect(PRESETS.map((p) => p.site.layout)).toEqual(expect.arrayContaining(['vitrine', 'douce', 'grille', 'liste', 'rayons', 'mosaique']));
  });

  it('glisse un bloc d’une place à une autre', () => {
    const b = blankSite().blocks;
    expect(moveBlock(b, 0, 2).map((x) => x.kind)).toEqual(['hero', 'collections', 'annonce', 'produits', 'videos', 'avis']);
    expect(moveBlock(b, 5, 0)[0]!.kind).toBe('avis');
    expect(moveBlock(b, 1, 1)).toBe(b);
  });

  it('ajoute un bloc Produits, 10 blocs au plus', () => {
    let b = blankSite().blocks;
    b = addProductsBlock(b, 'selection');
    expect(b[b.length - 1]).toMatchObject({ kind: 'produits', source: 'selection', productIds: [] });
    for (let i = 0; i < 10; i++) b = addProductsBlock(b, 'nouveautes');
    expect(b.length).toBe(LIMITS.blocks);
  });

  it('relit des réglages abîmés sans casser la page', () => {
    const s = normalizeSite({ color: 'rose', font: 'affiche', layout: 'liste', blocks: [{ kind: 'pub' }, { kind: 'annonce', text: 'x'.repeat(200) }] });
    expect(s).toMatchObject({ color: 'noir', font: 'affiche', layout: 'liste', background: 'blanc' });
    expect(s!.blocks).toHaveLength(1);
    expect(s!.blocks[0]!.text).toHaveLength(LIMITS.announce);
    expect(normalizeSite(null)).toBeNull();
  });

  it('thème : coins, capsules et fond', () => {
    const t = siteTheme({ ...blankSite(), corners: 'pilule', background: 'noir', color: 'violet' });
    expect(t.radius).toBe(22);
    expect(t.pill).toBe(999);
    expect(t.bg.dark).toBe(true);
    expect(siteTheme({ ...blankSite(), corners: 'carre' }).pill).toBe(0);
  });

  it('lien réel du site', () => {
    expect(siteUrl('abc', 'https://yayo.example/')).toBe('https://yayo.example/boutique/abc');
  });
});
