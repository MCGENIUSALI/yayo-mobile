/**
 * YA YO design tokens, copied 1:1 from the Figma variables of
 * "marketplace-YAYO" (collection `yy-*`, page 07_App_Mobile_User_Stories).
 * Never hardcode a colour, radius or spacing in a screen: import from here.
 */

const lightColor = {
  text: {
    primary: '#0a0a0b',
    secondary: '#56565d',
    tertiary: '#76767e',
    inverse: '#ffffff',
    /** Texte posé sur l'orange, le rouge ou le vert plein : blanc dans les deux modes. */
    onAccent: '#ffffff',
    accent: '#db6200',
    success: '#007a64',
    info: '#12519a',
    warning: '#a36d00',
    danger: '#c42a23',
  },
  bg: {
    canvas: '#fafafa',
    surface: '#ffffff',
    surfaceMuted: '#f5f5f6',
    surfaceSunken: '#eeeef0',
    brand: '#0a0a0b',
    inverse: '#0a0a0b',
    accent: '#fb7800',
    accentSubtle: '#fff4e6',
    success: '#00957a',
    successSubtle: '#e6f7f3',
    info: '#1f7ae0',
    infoSubtle: '#eaf3ff',
    warningSubtle: '#fff8e1',
    dangerSubtle: '#feecec',
    /** Fond plein des boutons de danger. */
    danger: '#c42a23',
    /** Carte « Partage et gagne » (pointillés orange). */
    earn: '#fff7ed',
    accentSoft: '#ffedd5',
    /** Bulle d'aperçu WhatsApp. */
    whatsappBubble: '#e7f8e5',
  },
  border: {
    subtle: '#eeeef0',
    default: '#e2e2e5',
    strong: '#c9c9ce',
    focus: '#0a0a0b',
    accent: '#fb7800',
    success: '#00957a',
    earn: '#fdba74',
  },
  icon: {
    primary: '#0a0a0b',
    secondary: '#76767e',
    disabled: '#a1a1a8',
    inverse: '#ffffff',
    onAccent: '#ffffff',
    accent: '#fb7800',
    success: '#00957a',
    info: '#1f7ae0',
    warning: '#f5a400',
    danger: '#e5372f',
  },
  /** Focus/Accent effect: 3 px ring, #FB7800 at 25 %. */
  focusRing: 'rgba(251,120,0,0.25)',
}

/** Mode « Dark » de la collection Figma YY Color (page 08_Mode_sombre). */
const darkColor: Palette = {
  text: {
    primary: '#ffffff',
    secondary: '#c9c9ce',
    tertiary: '#a1a1a8',
    inverse: '#0a0a0b',
    onAccent: '#ffffff',
    accent: '#ffa54d',
    success: '#5cccb0',
    info: '#7db4f5',
    warning: '#ffd15c',
    danger: '#f28c87',
  },
  bg: {
    canvas: '#0a0a0b',
    surface: '#141417',
    surfaceMuted: '#232327',
    surfaceSunken: '#232327',
    brand: '#ffffff',
    inverse: '#ffffff',
    accent: '#fb7800',
    accentSubtle: '#592600',
    success: '#00957a',
    successSubtle: '#00332a',
    info: '#1f7ae0',
    infoSubtle: '#0a2a52',
    warningSubtle: '#4d3300',
    dangerSubtle: '#4d0f0d',
    danger: '#e5372f',
    earn: '#2a1606',
    accentSoft: '#592600',
    whatsappBubble: '#123321',
  },
  border: {
    subtle: '#232327',
    default: '#3a3a40',
    strong: '#56565d',
    focus: '#ffffff',
    accent: '#ff8f1f',
    success: '#5cccb0',
    earn: '#8a4a12',
  },
  icon: {
    primary: '#ffffff',
    secondary: '#a1a1a8',
    disabled: '#56565d',
    inverse: '#0a0a0b',
    onAccent: '#ffffff',
    accent: '#ff8f1f',
    success: '#5cccb0',
    info: '#7db4f5',
    warning: '#ffd15c',
    danger: '#f28c87',
  },
  focusRing: 'rgba(251,120,0,0.25)',
};

type Palette = { [G in keyof typeof lightColor]: (typeof lightColor)[G] extends string ? string : { [K in keyof (typeof lightColor)[G]]: string } };

export type ColorScheme = 'light' | 'dark';
const palettes: Record<ColorScheme, Palette> = { light: lightColor, dark: darkColor };
let active: ColorScheme = 'light';

/** Mode affiché maintenant. Changé seulement par AppearanceProvider (src/store/appearance.tsx). */
export function activeScheme(): ColorScheme {
  return active;
}
export function setActiveScheme(scheme: ColorScheme) {
  active = scheme;
}

/**
 * Couleurs du mode affiché : `color.text.primary` se lit au rendu et suit le mode
 * (clair ou sombre). Les couleurs fixes, quel que soit le mode, sont dans `fixed`.
 */
export const color: Palette = new Proxy({} as Palette, {
  get: (_t, key) => (palettes[active] as Record<string | symbol, unknown>)[key],
  has: (_t, key) => key in palettes[active],
  ownKeys: () => Reflect.ownKeys(palettes[active]),
  getOwnPropertyDescriptor: (_t, key) => ({ ...Object.getOwnPropertyDescriptor(palettes[active], key), configurable: true }),
});

/** Couleurs qui ne changent pas avec le mode : texte sur photo ou vidéo, écran de démarrage, fil vidéo. */
export const fixed = {
  white: '#ffffff',
  black: '#0a0a0b',
  /** Fond du fil vidéo et du splash, noir dans les deux modes. */
  night: '#0a0a0b',
} as const;

/**
 * Styles qui suivent le mode : `const styles = themed(() => StyleSheet.create({...}))`.
 * La fabrique est rejouée une fois par mode, puis gardée.
 */
export function themed<T extends object>(factory: () => T): T {
  const cache: Partial<Record<ColorScheme, T>> = {};
  const current = () => (cache[active] ??= factory());
  return new Proxy({} as T, {
    get: (_t, key) => (current() as Record<string | symbol, unknown>)[key],
    has: (_t, key) => key in current(),
    ownKeys: () => Reflect.ownKeys(current()),
    getOwnPropertyDescriptor: (_t, key) => ({ ...Object.getOwnPropertyDescriptor(current(), key), configurable: true }),
  });
}

export const space = {
  '2xs': 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  /** Screen horizontal padding used by every content area in Figma. */
  screen: 24,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  full: 999,
} as const;

/** Elevation/1 and Elevation/2 (two drop shadows in Figma, approximated by one native shadow + Android elevation). */
export const elevation = {
  1: {
    shadowColor: '#0a0a0d',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 1,
  },
  2: {
    shadowColor: '#0a0a0d',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
} as const;

export const font = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

type TypeStyle = {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
};

/** Figma letter spacing is in % of the font size. */
const ls = (size: number, percent: number) => (size * percent) / 100;

/** Text styles, named exactly like the Figma text styles. */
export const type = {
  display: { fontFamily: font.bold, fontSize: 32, lineHeight: 40, letterSpacing: ls(32, -1) },
  h1: { fontFamily: font.bold, fontSize: 28, lineHeight: 36, letterSpacing: ls(28, -0.5) },
  h2: { fontFamily: font.bold, fontSize: 24, lineHeight: 32, letterSpacing: ls(24, -0.5) },
  h3: { fontFamily: font.semibold, fontSize: 20, lineHeight: 28, letterSpacing: 0 },
  h4: { fontFamily: font.semibold, fontSize: 18, lineHeight: 24, letterSpacing: 0 },
  bodyL: { fontFamily: font.regular, fontSize: 16, lineHeight: 24, letterSpacing: 0 },
  bodyM: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, letterSpacing: 0 },
  bodyS: { fontFamily: font.regular, fontSize: 12, lineHeight: 16, letterSpacing: 0 },
  labelL: { fontFamily: font.semibold, fontSize: 16, lineHeight: 24, letterSpacing: 0 },
  labelM: { fontFamily: font.semibold, fontSize: 14, lineHeight: 20, letterSpacing: 0 },
  labelS: { fontFamily: font.medium, fontSize: 12, lineHeight: 16, letterSpacing: 0 },
  caption: { fontFamily: font.medium, fontSize: 11, lineHeight: 14, letterSpacing: 0 },
  priceL: { fontFamily: font.bold, fontSize: 24, lineHeight: 32, letterSpacing: ls(24, -0.5) },
  priceM: { fontFamily: font.bold, fontSize: 16, lineHeight: 24, letterSpacing: 0 },
  priceS: { fontFamily: font.bold, fontSize: 14, lineHeight: 20, letterSpacing: 0 },
  priceStrike: { fontFamily: font.regular, fontSize: 12, lineHeight: 16, letterSpacing: 0 },
  code: { fontFamily: font.bold, fontSize: 32, lineHeight: 40, letterSpacing: ls(32, -1) },
} as const satisfies Record<string, TypeStyle>;

export type TypeVariant = keyof typeof type;

/** Minimum touch target (Figma "Icon Button" description: ≥ 44 px). */
export const HIT = 44;
