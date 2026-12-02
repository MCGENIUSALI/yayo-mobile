/**
 * US-33b · Templates Premium (Figma page 07, section 1321:9891, ligne « templates épurés »).
 * Chaque template fixe la mise en page ; le vendeur choisit ensuite palette, police,
 * forme des boutons et « Ma couleur » parmi ces listes. Les mêmes listes sont
 * vérifiées par la base (migration 20261206000000_premium_templates.sql).
 */

export type TemplateKey = 'lin' | 'papier' | 'sable' | 'galerie' | 'nuit';
export type PaletteKey = 'lin' | 'papier' | 'sable' | 'nuit' | 'indigo' | 'foret' | 'corail';
export type FontKey = 'elegante' | 'douce' | 'moderne' | 'epuree' | 'affiche';
export type ButtonKey = 'carre' | 'arrondi' | 'pilule';
/** Lin et Nuit : 2 produits par ligne ; Papier : liste ; Sable : mosaïque ; Galerie : grille de photos. */
export type LayoutKey = 'grid' | 'list' | 'mosaic' | 'gallery';
export type TabStyle = 'underline' | 'chips' | 'bar' | 'icons';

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
  {
    key: 'lin',
    label: 'Lin',
    bg: '#FAF8F5',
    surface: '#EFE9E2',
    ink: '#2B2724',
    mute: '#746C64',
    line: '#DDD6CE',
    accent: '#2B2724',
  },
  {
    key: 'papier',
    label: 'Papier',
    bg: '#FFFFFF',
    surface: '#F4F4F4',
    ink: '#111111',
    mute: '#6B6B6B',
    line: '#EDEDED',
    accent: '#111111',
  },
  {
    key: 'sable',
    label: 'Sable',
    bg: '#EFE9E1',
    surface: '#E3DBD0',
    ink: '#3A342C',
    mute: '#625A4F',
    line: '#D8CFC3',
    accent: '#6E7552',
  },
  {
    key: 'nuit',
    label: 'Nuit',
    bg: '#121212',
    surface: '#1E1E1E',
    ink: '#F2F2F2',
    mute: '#9A9A9A',
    line: '#333333',
    accent: '#F2F2F2',
  },
  {
    key: 'indigo',
    label: 'Indigo',
    bg: '#EEF1F8',
    surface: '#DDE3F0',
    ink: '#1B2A4A',
    mute: '#55617C',
    line: '#CBD3E4',
    accent: '#3D5AFE',
  },
  {
    key: 'foret',
    label: 'Forêt',
    bg: '#EEF5EF',
    surface: '#DCEADF',
    ink: '#14301F',
    mute: '#4D6857',
    line: '#C9DCCD',
    accent: '#0F7B3F',
  },
  {
    key: 'corail',
    label: 'Corail',
    bg: '#FFF1EC',
    surface: '#FBDCD2',
    ink: '#3A1712',
    mute: '#7A544D',
    line: '#F1CFC4',
    accent: '#CF2B23',
  },
];

export interface FontStyle {
  key: FontKey;
  label: string;
  /** Nom, titres. */
  title: string;
  /** Slogan (italique quand la police en a une). */
  slogan: string;
  /** Petits textes de la page (chiffres, prix, onglets). */
  body: string;
  bodyStrong: string;
  upper?: boolean;
}

export const FONTS: FontStyle[] = [
  {
    key: 'elegante',
    label: 'Élégante',
    title: 'CormorantGaramond_500Medium',
    slogan: 'CormorantGaramond_500Medium_Italic',
    body: 'Inter_400Regular',
    bodyStrong: 'Inter_500Medium',
  },
  {
    key: 'douce',
    label: 'Douce',
    title: 'Fraunces_400Regular',
    slogan: 'Fraunces_400Regular_Italic',
    body: 'Inter_400Regular',
    bodyStrong: 'Inter_500Medium',
  },
  {
    key: 'moderne',
    label: 'Moderne',
    title: 'Sora_400Regular',
    slogan: 'Sora_300Light',
    body: 'Sora_300Light',
    bodyStrong: 'Sora_400Regular',
  },
  {
    key: 'epuree',
    label: 'Épurée',
    title: 'Manrope_700Bold',
    slogan: 'Manrope_400Regular',
    body: 'Manrope_400Regular',
    bodyStrong: 'Manrope_700Bold',
  },
  {
    key: 'affiche',
    label: 'Affiche',
    title: 'Syne_700Bold',
    slogan: 'Inter_400Regular',
    body: 'Inter_400Regular',
    bodyStrong: 'Inter_500Medium',
    upper: true,
  },
];

export const BUTTONS: { key: ButtonKey; label: string; radius: number }[] = [
  { key: 'carre', label: 'Carré', radius: 2 },
  { key: 'arrondi', label: 'Arrondi', radius: 10 },
  { key: 'pilule', label: 'Pilule', radius: 999 },
];

export interface Template {
  key: TemplateKey;
  label: string;
  /** Ligne sous le nom dans P1. */
  pitch: string;
  palette: PaletteKey;
  font: FontKey;
  buttons: ButtonKey;
  layout: LayoutKey;
  tabs: TabStyle;
}

export const TEMPLATES: Template[] = [
  {
    key: 'lin',
    label: 'Lin',
    pitch: 'Clair et doux, beaucoup d’espace · idéal couture',
    palette: 'lin',
    font: 'elegante',
    buttons: 'pilule',
    layout: 'grid',
    tabs: 'underline',
  },
  {
    key: 'papier',
    label: 'Papier',
    pitch: 'Blanc pur, tes produits en liste avec leur prix',
    palette: 'papier',
    font: 'epuree',
    buttons: 'arrondi',
    layout: 'list',
    tabs: 'bar',
  },
  {
    key: 'sable',
    label: 'Sable',
    pitch: 'Beige et olive, une grande vedette et deux petites',
    palette: 'sable',
    font: 'douce',
    buttons: 'pilule',
    layout: 'mosaic',
    tabs: 'chips',
  },
  {
    key: 'galerie',
    label: 'Galerie',
    pitch: 'Une grille de photos, sans texte',
    palette: 'papier',
    font: 'affiche',
    buttons: 'carre',
    layout: 'gallery',
    tabs: 'icons',
  },
  {
    key: 'nuit',
    label: 'Nuit',
    pitch: 'Sombre et sobre, texte fin',
    palette: 'nuit',
    font: 'moderne',
    buttons: 'pilule',
    layout: 'grid',
    tabs: 'underline',
  },
];

export const templateOf = (k: string | null | undefined) => TEMPLATES.find((t) => t.key === k) ?? TEMPLATES[0]!;
export const paletteOf = (k: string | null | undefined) => PALETTES.find((p) => p.key === k);
export const fontOf = (k: string | null | undefined) => FONTS.find((f) => f.key === k);
export const buttonRadius = (k: string | null | undefined) => BUTTONS.find((b) => b.key === k)?.radius;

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

/** Couleurs proposées dans « Ma couleur ». */
export const CUSTOM_COLORS = ['#B4532A', '#8A5A44', '#C9A24A', '#6E7552', '#0F7B3F', '#00957A', '#1F7AE0', '#3D5AFE', '#7C3AED', '#C2185B', '#E5372F', '#FB7800', '#F2F2F2', '#F5B700'];

export interface ResolvedTheme {
  template: Template;
  palette: Palette;
  font: FontStyle;
  radius: number;
  /** Bouton principal et onglet actif. */
  accent: string;
  onAccent: string;
  dark: boolean;
}

/** Réglages publiés → thème prêt à dessiner. Un réglage vide prend la valeur du template. */
export function resolveTheme(look: { template?: string | null; palette?: string | null; font?: string | null; buttons?: string | null; customAccent?: string | null }): ResolvedTheme {
  const template = templateOf(look.template);
  const palette = paletteOf(look.palette) ?? paletteOf(template.palette)!;
  const font = fontOf(look.font) ?? fontOf(template.font)!;
  const accent = isHex(look.customAccent) && accentReadable(look.customAccent, palette.bg) ? look.customAccent : palette.accent;
  return {
    template,
    palette,
    font,
    radius: buttonRadius(look.buttons) ?? buttonRadius(template.buttons)!,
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
