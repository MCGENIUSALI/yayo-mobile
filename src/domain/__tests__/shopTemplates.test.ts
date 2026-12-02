import { describe, expect, it } from '@jest/globals';
import { PALETTES, TEMPLATES, accentReadable, contrast, countdown, dropDate, resolveTheme, textOn } from '../shopTemplates';

describe('templates Premium (US-33b)', () => {
  it('5 templates épurés, chacun avec une palette, une police et des boutons connus', () => {
    expect(TEMPLATES.map((t) => t.key)).toEqual(['lin', 'papier', 'sable', 'galerie', 'nuit']);
    for (const t of TEMPLATES) {
      const th = resolveTheme({ template: t.key });
      expect(th.template.key).toBe(t.key);
      expect(th.palette.key).toBe(t.palette);
      expect(th.font.key).toBe(t.font);
    }
  });

  it('contraste : même calcul que la base', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(contrast('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
    expect(accentReadable('#f2f0ee', '#FAF8F5')).toBe(false);
    expect(accentReadable('#f2f2f2', '#121212')).toBe(true);
  });

  it('chaque palette garde un bouton lisible', () => {
    for (const p of PALETTES) {
      expect(contrast(p.ink, p.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.accent, p.bg)).toBeGreaterThanOrEqual(3);
      expect(contrast(textOn(p.accent), p.accent)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.mute, p.bg)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('« Ma couleur » illisible : la couleur de la palette reprend la main', () => {
    expect(resolveTheme({ template: 'lin', customAccent: '#F2F2F2' }).accent).toBe('#2B2724');
    expect(resolveTheme({ template: 'lin', customAccent: '#0F7B3F' }).accent).toBe('#0F7B3F');
    expect(resolveTheme({ template: 'nuit' }).dark).toBe(true);
    expect(resolveTheme({ template: 'lin', palette: 'nuit' }).dark).toBe(true);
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
