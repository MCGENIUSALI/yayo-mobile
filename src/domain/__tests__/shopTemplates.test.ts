import { describe, expect, it } from '@jest/globals';
import { BUTTONS, CARDS, FONTS, PALETTES, TEMPLATES, accentReadable, contrast, countdown, dropDate, resolveTheme, textOn } from '../shopTemplates';

describe('templates Premium (US-33b)', () => {
  it('6 mises en page ; la Vitrine est celle par défaut', () => {
    expect(TEMPLATES.map((t) => t.key)).toEqual(['vitrine', 'douce', 'grille', 'liste', 'rayons', 'mosaique']);
    expect(TEMPLATES.find((t) => t.badge === 'Par défaut')?.key).toBe('vitrine');
    for (const t of TEMPLATES) expect(resolveTheme({ template: t.key }).template.key).toBe(t.key);
    expect(resolveTheme({ template: 'inconnu' }).template.key).toBe('vitrine');
  });

  it('6 polices, 4 coins, 3 cartes, 3 fonds ; les textes courants restent en Inter', () => {
    expect(FONTS.map((f) => f.key)).toEqual(['moderne', 'elegant', 'prestige', 'affiche', 'tech', 'amical']);
    for (const f of FONTS) expect(f.body).toBe('Inter_400Regular');
    expect(BUTTONS.map((b) => [b.key, b.radius])).toEqual([['arrondi', 16], ['leger', 10], ['carre', 0], ['pilule', 22]]);
    expect(CARDS.map((c) => c.key)).toEqual(['contour', 'ombre', 'plat']);
    expect(PALETTES.map((p) => p.key)).toEqual(['blanc', 'gris', 'noir']);
    const th = resolveTheme({ buttons: 'pilule', cards: 'plat', font: 'prestige', palette: 'noir' });
    expect(th).toMatchObject({ radius: 22, buttonRadius: 999, card: 'plat', dark: true });
    expect(th.font.key).toBe('prestige');
    expect(resolveTheme({}).card).toBe('contour');
  });

  it('contraste : même calcul que la base', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(contrast('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
    expect(accentReadable('#f2f0ee', '#FFFFFF')).toBe(false);
    expect(accentReadable('#f2f2f2', '#0B0B0B')).toBe(true);
  });

  it('chaque palette garde un bouton lisible', () => {
    for (const p of PALETTES) {
      expect(contrast(p.ink, p.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.accent, p.bg)).toBeGreaterThanOrEqual(3);
      expect(contrast(textOn(p.accent), p.accent)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.mute, p.bg)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('« Ma couleur » illisible : la couleur du fond reprend la main', () => {
    expect(resolveTheme({ customAccent: '#F2F2F2' }).accent).toBe('#111111');
    expect(resolveTheme({ customAccent: '#0F7B5A' }).accent).toBe('#0F7B5A');
    expect(resolveTheme({ palette: 'noir', customAccent: '#111111' }).accent).toBe('#F2F2F2');
    expect(resolveTheme({ palette: 'noir' }).dark).toBe(true);
    expect(resolveTheme({}).dark).toBe(false);
  });

  it('compte à rebours du drop', () => {
    const now = new Date('2026-12-02T10:00:00Z');
    expect(countdown('2026-12-04T14:00:00Z', now)).toBe('dans 2 j 4 h');
    expect(countdown('2026-12-02T15:00:00Z', now)).toBe('dans 5 h');
    expect(countdown('2026-12-02T10:20:00Z', now)).toBe('dans 20 min');
    expect(countdown('2026-12-01T10:00:00Z', now)).toBe('maintenant');
    const at = new Date(dropDate(7, 18, now));
    expect(at.getHours()).toBe(18);
    expect(Math.round((at.getTime() - now.getTime()) / 86400000)).toBeGreaterThanOrEqual(7);
  });
});
