import { describe, expect, it } from '@jest/globals';
import { clampStart, extractLabel, getTrack, searchTracks, TRACKS, validMusic, waveform } from '../music';

describe('US-40 · bibliothèque musicale YA YO', () => {
  it('cherche sans accents, par titre ou ambiance', () => {
    expect(searchTracks('fete').map((t) => t.id)).toEqual(['matonge-nights']);
    expect(searchTracks('kin').map((t) => t.id)).toEqual(['kin-groove', 'douce-kinshasa']);
    expect(searchTracks('', 'chill').every((t) => t.mood === 'chill')).toBe(true);
    expect(searchTracks('')).toHaveLength(TRACKS.length);
  });

  it("garde l'extrait de 15 s dans le morceau", () => {
    const t = getTrack('kin-groove')!;
    expect(clampStart(t, -3)).toBe(0);
    expect(clampStart(t, 12.4)).toBe(12);
    expect(clampStart(t, 29)).toBe(15);
    expect(extractLabel(12)).toBe('0:12 – 0:27');
  });

  it("refuse un morceau inconnu venu du serveur et corrige l'extrait", () => {
    expect(validMusic({ trackId: 'inconnu', start: 0 })).toBeUndefined();
    expect(validMusic(null)).toBeUndefined();
    expect(validMusic({ trackId: 'kin-groove', start: 99 })).toEqual({ trackId: 'kin-groove', start: 15 });
  });

  it('dessine une onde stable', () => {
    expect(waveform('kin-groove')).toEqual(waveform('kin-groove'));
    expect(waveform('kin-groove')).toHaveLength(44);
  });
});
