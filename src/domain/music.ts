/**
 * US-40 · Bibliothèque musicale YA YO (choix de Rich-man, 2026-12-20) : des morceaux libres de
 * droits choisis par YA YO, jamais un fichier importé par le vendeur. Au lancement : 6 morceaux
 * de démo originaux de 30 s, composés pour l'app (assets/music). Une publication photo en garde
 * un extrait de 15 s.
 */
export type MusicMood = 'afro' | 'rumba' | 'chill' | 'fete';

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  mood: MusicMood;
  /** Seconds. */
  duration: number;
  /** Pochette : deux teintes d'un dégradé. */
  colors: [string, string];
}

/** La musique d'une publication : un morceau de la bibliothèque et le début de son extrait (s). */
export interface PostMusic {
  trackId: string;
  start: number;
}

export const EXTRACT_SECONDS = 15;

export const MOODS: { id: MusicMood | 'all'; label: string }[] = [
  { id: 'all', label: 'Tout' },
  { id: 'afro', label: 'Afro' },
  { id: 'rumba', label: 'Rumba' },
  { id: 'chill', label: 'Chill' },
  { id: 'fete', label: 'Fête' },
];

export const MOOD_LABEL: Record<MusicMood, string> = { afro: 'Afro', rumba: 'Rumba', chill: 'Chill', fete: 'Fête' };

export const TRACKS: MusicTrack[] = [
  { id: 'kin-groove', title: 'Kin Groove', artist: 'YA YO Sons', mood: 'afro', duration: 30, colors: ['#FF8C1A', '#7F460D'] },
  { id: 'rumba-du-fleuve', title: 'Rumba du Fleuve', artist: 'YA YO Sons', mood: 'rumba', duration: 30, colors: ['#D94C59', '#6C262C'] },
  { id: 'soleil-de-gombe', title: 'Soleil de Gombe', artist: 'YA YO Sons', mood: 'chill', duration: 30, colors: ['#F2BF33', '#79601A'] },
  { id: 'matonge-nights', title: 'Matonge Nights', artist: 'YA YO Sons', mood: 'fete', duration: 30, colors: ['#734DD9', '#3A276C'] },
  { id: 'wax-et-pagne', title: 'Wax et Pagne', artist: 'YA YO Sons', mood: 'afro', duration: 30, colors: ['#269973', '#134D3A'] },
  { id: 'douce-kinshasa', title: 'Douce Kinshasa', artist: 'YA YO Sons', mood: 'chill', duration: 30, colors: ['#4080E6', '#204073'] },
];

export const getTrack = (id: string | undefined): MusicTrack | undefined => TRACKS.find((t) => t.id === id);

/** Recherche par titre ou ambiance, sans accents ni majuscules. */
export function searchTracks(query: string, mood: MusicMood | 'all' = 'all'): MusicTrack[] {
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const q = norm(query.trim());
  return TRACKS.filter((t) => (mood === 'all' || t.mood === mood) && (!q || norm(`${t.title} ${t.artist} ${MOOD_LABEL[t.mood]}`).includes(q)));
}

/** Le début d'extrait reste dans le morceau (0 … durée − 15 s), à la seconde. */
export const clampStart = (track: MusicTrack, start: number) => (Number.isFinite(start) ? Math.max(0, Math.min(track.duration - EXTRACT_SECONDS, Math.round(start))) : 0);

/** « 0:12 – 0:27 ». */
export function extractLabel(start: number): string {
  const f = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
  return `${f(start)} – ${f(start + EXTRACT_SECONDS)}`;
}

/** Une musique lue sur le serveur ou dans un brouillon : gardée seulement si le morceau existe. */
export function validMusic(m: unknown): PostMusic | undefined {
  if (!m || typeof m !== 'object') return undefined;
  const { trackId, start } = m as { trackId?: unknown; start?: unknown };
  const track = typeof trackId === 'string' ? getTrack(trackId) : undefined;
  if (!track) return undefined;
  return { trackId: track.id, start: clampStart(track, typeof start === 'number' ? start : 0) };
}

/** Barres de l'onde (0…1), stables pour un morceau : c'est un dessin, pas une analyse du son. */
export function waveform(trackId: string, bars = 44): number[] {
  let seed = [...trackId].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  return Array.from({ length: bars }, (_, i) => {
    seed = (seed * 1103515245 + 12345) >>> 0;
    const noise = (seed % 1000) / 1000;
    return Math.max(0.15, Math.min(1, 0.35 + 0.4 * Math.abs(Math.sin(i * 0.9)) + 0.3 * noise));
  });
}
