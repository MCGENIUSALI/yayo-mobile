/**
 * US-33b · Mise en page et style des boutiques Premium, selon le PDF « Maquettes et
 * cartographie » (pages 29 et 35 à 39). Six mises en page pour l'accueil ; le vendeur règle
 * ensuite la couleur de sa marque, la police des titres, les coins, les cartes et le fond de
 * page. Les mêmes listes sont vérifiées par la base (migration 20261210000000_premium_layouts.sql).
 */

export type TemplateKey = 'vitrine' | 'douce' | 'grille' | 'liste' | 'rayons' | 'mosaique';
/** Fond de page : blanc, gris doux, noir. */
export type PaletteKey = 'blanc' | 'gris' | 'noir';
export type FontKey = 'moderne' | 'elegant' | 'prestige' | 'affiche' | 'tech' | 'amical';
/** Coins : arrondi (16), léger (10), carré (0), pilule (22 ; boutons en pilule). */
export type ButtonKey = 'arrondi' | 'leger' | 'carre' | 'pilule';
export type CardKey = 'contour' | 'ombre' | 'plat';

export interface Palette {
  key: PaletteKey;
  label: string;
  bg: string;
  surface: string;
  ink: string;
  mute: string;
  line: string;
  accent: string;
}

export const PALETTES: Palette[] = [
  { key: 'blanc', label: 'Blanc', bg: '#FFFFFF', surface: '#F4F4F4', ink: '#111111', mute: '#6B6B6B', line: '#EDEDED', accent: '#111111' },
  { key: 'gris', label: 'Gris doux', bg: '#F4F2EE', surface: '#FFFFFF', ink: '#1A1916', mute: '#67635B', line: '#E2DED6', accent: '#111111' },
  { key: 'noir', label: 'Noir', bg: '#0B0B0B', surface: '#1A1A1A', ink: '#F2F2F2', mute: '#A0A0A0', line: '#2E2E2E', accent: '#F2F2F2' },
];

export interface FontStyle {
  key: FontKey;
  label: string;
  /** Sous-titre du choix dans l'écran Style (PDF p. 35). */
  hint: string;
  /** Nom, titres. */
  title: string;
  /** Slogan (italique quand la police en a une). */
  slogan: string;
  /** Petits textes de la page (chiffres, prix, onglets) : toujours Inter, pour rester lisible. */
  body: string;
  bodyStrong: string;
  upper?: boolean;
}

export const FONTS: FontStyle[] = [
  { key: 'moderne', label: 'Moderne', hint: 'Sans serif', title: 'Inter_700Bold', slogan: 'Inter_400Regular', body: 'Inter_400Regular', bodyStrong: 'Inter_500Medium' },
  { key: 'elegant', label: 'Élégant', hint: 'Serif', title: 'Fraunces_400Regular', slogan: 'Fraunces_400Regular_Italic', body: 'Inter_400Regular', bodyStrong: 'Inter_500Medium' },
  { key: 'prestige', label: 'Prestige', hint: 'Serif contrasté', title: 'PlayfairDisplay_700Bold', slogan: 'PlayfairDisplay_700Bold', body: 'Inter_400Regular', bodyStrong: 'Inter_500Medium' },
  { key: 'affiche', label: 'Affiche', hint: 'Haute et serrée', title: 'BebasNeue_400Regular', slogan: 'Inter_400Regular', body: 'Inter_400Regular', bodyStrong: 'Inter_500Medium', upper: true },
  { key: 'tech', label: 'Tech', hint: 'Géométrique', title: 'Sora_400Regular', slogan: 'Sora_300Light', body: 'Inter_400Regular', bodyStrong: 'Inter_500Medium' },
  { key: 'amical', label: 'Amical', hint: 'Arrondie', title: 'Fredoka_500Medium', slogan: 'Fredoka_500Medium', body: 'Inter_400Regular', bodyStrong: 'Inter_500Medium' },
];

/** `radius` : bannière, cartes, images ; les boutons en pilule restent tout ronds. */
export const BUTTONS: { key: ButtonKey; label: string; radius: number; px: string }[] = [
  { key: 'arrondi', label: 'Arrondi', radius: 16, px: '16 px' },
  { key: 'leger', label: 'Léger', radius: 10, px: '10 px' },
  { key: 'carre', label: 'Carré', radius: 0, px: '0 px' },
  { key: 'pilule', label: 'Pilule', radius: 22, px: '22 px' },
];

export const CARDS: { key: CardKey; label: string; hint: string }[] = [
  { key: 'contour', label: 'Contour', hint: 'Par défaut. Léger et propre.' },
  { key: 'ombre', label: 'Ombre', hint: 'Les cartes flottent, effet plus « app ».' },
  { key: 'plat', label: 'Plat', hint: 'Sans bordure, cartes sur fond gris très clair.' },
];

export interface Template {
  key: TemplateKey;
  label: string;
  /** Pastille sous le nom dans le choix des mises en page. */
  badge?: 'Par défaut' | 'Nouveau';
  /** Ce que montre l'accueil. */
  pitch: string;
  /** « Idéal pour » (PDF p. 29). */
  ideal: string;
}

export const TEMPLATES: Template[] = [
  {
    key: 'vitrine',
    label: 'Vitrine',
    badge: 'Par défaut',
    pitch: 'Bannière pleine couleur qui défile, dossiers, puis nouveautés en cartes.',
    ideal: 'Toutes les boutiques : c’est le choix proposé à l’ouverture.',
  },
  {
    key: 'douce',
    label: 'Douce',
    badge: 'Nouveau',
    pitch: 'Bannière en carte claire, dossiers en tuiles compactes. Plus calme, plus d’air.',
    ideal: 'Beauté, santé, bébé, maison : les boutiques qui veulent un ton doux.',
  },
  {
    key: 'grille',
    label: 'Grille',
    pitch: 'Bannière fine, dossiers en onglets, puis une grille de cartes à 2 colonnes.',
    ideal: 'Grands catalogues : électronique, accessoires, beauté.',
  },
  {
    key: 'liste',
    label: 'Liste',
    pitch: 'Produits en lignes avec le stock, prix en capsule et bouton « + ». On compare d’un coup d’œil.',
    ideal: 'Téléphones, accessoires, pièces : les vendeurs qui jouent sur le prix.',
  },
  {
    key: 'rayons',
    label: 'Rayons',
    pitch: 'Une vidéo en vitrine, puis une rangée qui défile pour chaque dossier, comme les rayons d’un magasin.',
    ideal: 'Boutiques de plusieurs univers : audio, mode, maison.',
  },
  {
    key: 'mosaique',
    label: 'Mosaïque',
    pitch: 'Photos et vidéos de tailles variées, prix en capsule posée sur l’image.',
    ideal: 'Mode, déco, créateurs : quand l’image fait la vente.',
  },
];

export const templateOf = (k: string | null | undefined) => TEMPLATES.find((t) => t.key === k) ?? TEMPLATES[0]!;
export const paletteOf = (k: string | null | undefined) => PALETTES.find((p) => p.key === k);
export const fontOf = (k: string | null | undefined) => FONTS.find((f) => f.key === k);
export const buttonRadius = (k: string | null | undefined) => BUTTONS.find((b) => b.key === k)?.radius;
export const cardOf = (k: string | null | undefined): CardKey => (CARDS.some((c) => c.key === k) ? (k as CardKey) : 'contour');

/** Réglages de départ (« partir de zéro », PDF p. 36 : par défaut). */
export const DEFAULT_STYLE = { template: 'vitrine', palette: 'blanc', font: 'moderne', buttons: 'arrondi', cards: 'contour' } as const;

/* ---------- Contraste (WCAG), même calcul que public.contrast_ratio ---------- */

const HEX = /^#[0-9a-f]{6}$/i;
export const isHex = (s: string | null | undefined): s is string => !!s && HEX.test(s);

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** « Ma couleur » doit se voir sur le fond de la boutique (3:1, comme les boutons). */
export const MIN_ACCENT_CONTRAST = 3;
export const accentReadable = (hex: string, bg: string) => isHex(hex) && contrast(hex, bg) >= MIN_ACCENT_CONTRAST;
/** Texte posé sur une couleur : blanc ou presque noir, le plus lisible. */
export const textOn = (bg: string) => (contrast(bg, '#FFFFFF') >= contrast(bg, '#111111') ? '#FFFFFF' : '#111111');

/** Couleur de la marque (PDF p. 39 : noir, bleu, rouge, vert, ocre, violet ; orange en plus). */
export const CUSTOM_COLORS = ['#111111', '#1F4FE0', '#B91C1C', '#0F7B5A', '#A8620A', '#7C2AD9', '#E8590C'];

export interface ResolvedTheme {
  template: Template;
  palette: Palette;
  font: FontStyle;
  /** Coins de la bannière, des cartes et des images. */
  radius: number;
  /** Coins des boutons et des capsules de prix. */
  buttonRadius: number;
  card: CardKey;
  /** Bouton principal, prix barrés, badges et onglet actif. */
  accent: string;
  onAccent: string;
  dark: boolean;
}

/** Réglages publiés → thème prêt à dessiner. Un réglage vide prend la valeur par défaut. */
export function resolveTheme(look: { template?: string | null; palette?: string | null; font?: string | null; buttons?: string | null; cards?: string | null; customAccent?: string | null }): ResolvedTheme {
  const template = templateOf(look.template);
  const palette = paletteOf(look.palette) ?? paletteOf(DEFAULT_STYLE.palette)!;
  const font = fontOf(look.font) ?? fontOf(DEFAULT_STYLE.font)!;
  const accent = isHex(look.customAccent) && accentReadable(look.customAccent, palette.bg) ? look.customAccent : palette.accent;
  const key = (BUTTONS.find((b) => b.key === look.buttons) ?? BUTTONS[0]!).key;
  const radius = buttonRadius(key)!;
  return {
    template,
    palette,
    font,
    radius,
    buttonRadius: key === 'pilule' ? 999 : radius,
    card: cardOf(look.cards),
    accent,
    onAccent: textOn(accent),
    dark: luminance(palette.bg) < 0.2,
  };
}

/** Rubrique « Drop à venir » : « dans 2 j 14 h », « dans 5 h », « dans 20 min ». */
export function countdown(at: string, now = new Date()): string {
  const ms = new Date(at).getTime() - now.getTime();
  if (!(ms > 0)) return 'maintenant';
  const min = Math.floor(ms / 60000);
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  if (d > 0) return h ? `dans ${d} j ${h} h` : `dans ${d} j`;
  if (h > 0) return `dans ${h} h`;
  return `dans ${Math.max(1, min)} min`;
}

/** P4 · Date du drop : dans N jours, à une heure ronde (heure du téléphone). */
export function dropDate(days: number, hour: number, now = new Date()): string {
  const d = new Date(now);
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}
