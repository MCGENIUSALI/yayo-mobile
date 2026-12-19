import { describe, expect, it } from '@jest/globals';
import { captionCut } from '../ExpandableCaption';

describe('US-36 · captionCut', () => {
  it('a short caption is shown whole', () => {
    expect(captionCut('Nouvelle robe wax 🧡', 370, 3)).toBeNull();
  });

  it('a long caption is cut on a word, before its 3rd line ends', () => {
    const text = 'Nouvelle collection wax, vestes taillées sur mesure, livraison 48 h partout à Kinshasa. '.repeat(4);
    const cut = captionCut(text, 370, 3)!;
    expect(cut).toBeGreaterThan(60);
    expect(cut).toBeLessThan(3 * Math.floor(370 / 7.3));
    expect(text[cut]).toBe(' ');
  });

  it('line breaks count as lines', () => {
    expect(captionCut('a\nb\nc', 370, 3)).toBeNull();
    expect(captionCut('a\nb\nc\nd', 370, 3)).not.toBeNull();
  });
});
