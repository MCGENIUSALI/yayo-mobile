/**
 * Mini-site Premium (maquettes « YAYO-Maquettes-et-cartographie », p. 29 à 45) :
 * l'éditeur sur téléphone (« Mon site »), les 6 mises en page finales, les polices
 * des titres, les coins, les cartes et le fond. Une seule couleur de marque, le
 * texte courant reste en Inter. Mêmes listes vérifiées par la base
 * (migration 20261210000000_minisite.sql, fonction publish_site).
 */

export type BrandColorKey = 'noir' | 'bleu' | 'rouge' | 'vert' | 'ocre' | 'violet' | 'orange' | 'sarcelle';
export type TitleFontKey = 'moderne' | 'elegant' | 'prestige' | 'affiche' | 'tech' | 'amical';
export type LayoutKey = 'vitrine' | 'douce' | 'grille' | 'liste' | 'rayons' | 'mosaique';
export type CornerKey = 'arrondi' | 'leger' | 'carre' | 'pilule';
export type CardKey = 'contour' | 'ombre' | 'plat';
export type BackgroundKey = 'blanc' | 'gris' | 'noir';
export type BlockKind = 'annonce' | 'hero' | 'produits' | 'collections' | 'videos' | 'avis';
export type ProductSource = 'nouveautes' | 'meilleures' | 'selection';

/** « Une seule couleur : boutons, bandeau, prix barrés. Le reste reste noir et blanc. » */
export const BRAND_COLORS: {
  key: BrandColorKey;
  label: string;
  hex: string;
}[] = [
  { key: 'noir', label: 'Noir', hex: '#111111' },
  { key: 'bleu', label: 'Bleu', hex: '#1D4ED8' },
  { key: 'rouge', label: 'Rouge', hex: '#B91C1C' },
  { key: 'vert', label: 'Vert', hex: '#047857' },
  { key: 'ocre', label: 'Ocre', hex: '#A16207' },
  { key: 'violet', label: 'Violet', hex: '#7E22CE' },
  { key: 'orange', label: 'Orange', hex: '#EA580C' },
  { key: 'sarcelle', label: 'Sarcelle', hex: '#0F766E' },
];

/** p. 35 et 38 : la police change le nom de la boutique et les titres ; prix, boutons et textes longs restent en Inter. */
export const TITLE_FONTS: {
  key: TitleFontKey;
  label: string;
  kind: string;
  pitch: string;
  family: string;
  upper?: boolean;
}[] = [
  {
    key: 'moderne',
    label: 'Moderne',
    kind: 'Sans serif',
    pitch: 'Par défaut. Net et lisible, va avec tout.',
    family: 'Inter_700Bold',
  },
  {
    key: 'elegant',
    label: 'Élégant',
    kind: 'Serif',
    pitch: 'Chaleureux et raffiné : mode, bijoux, cosmétiques.',
    family: 'Fraunces_600SemiBold',
  },
  {
    key: 'prestige',
    label: 'Prestige',
    kind: 'Serif contrasté',
    pitch: 'Luxe et haut de gamme : parfums, montres, tissus.',
    family: 'PlayfairDisplay_700Bold',
  },
  {
    key: 'affiche',
    label: 'Affiche',
    kind: 'Haute et serrée',
    pitch: 'Impact maximum : streetwear, sport, sneakers.',
    family: 'BebasNeue_400Regular',
    upper: true,
  },
  {
    key: 'tech',
    label: 'Tech',
    kind: 'Géométrique',
    pitch: 'Précis et actuel : téléphones, gaming, accessoires.',
    family: 'SpaceGrotesk_700Bold',
  },
  {
    key: 'amical',
    label: 'Amical',
    kind: 'Arrondie',
    pitch: 'Doux et accueillant : bébé, jouets, pâtisserie, beauté.',
    family: 'Fredoka_600SemiBold',
  },
];

/** p. 29 · Les mises en page finales. */
export const LAYOUTS: {
  key: LayoutKey;
  label: string;
  tag?: string;
  pitch: string;
  ideal: string;
}[] = [
  {
    key: 'vitrine',
    label: 'Vitrine',
    tag: 'Par défaut',
    pitch: 'Bannière pleine couleur qui défile, dossiers, puis nouveautés en cartes.',
    ideal: 'Toutes les boutiques : c’est le choix proposé à l’ouverture.',
  },
  {
    key: 'douce',
    label: 'Douce',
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
    ideal: 'Boutiques à plusieurs univers : audio et mode, maison et cuisine.',
  },
  {
    key: 'mosaique',
    label: 'Mosaïque',
    pitch: 'Photos de tailles variées, prix en capsule posée sur l’image.',
    ideal: 'Vintage, décoration, créateurs : quand l’ambiance vend.',
  },
];

/** p. 36 · « S'applique à la bannière, aux cartes, aux images, aux boutons et aux capsules de prix. » */
export const CORNERS: {
  key: CornerKey;
  label: string;
  px: number;
  pitch: string;
}[] = [
  {
    key: 'arrondi',
    label: 'Arrondi',
    px: 16,
    pitch: 'Par défaut. Doux et moderne.',
  },
  {
    key: 'leger',
    label: 'Léger',
    px: 10,
    pitch: 'Plus sobre, un peu plus pro.',
  },
  {
    key: 'carre',
    label: 'Carré',
    px: 0,
    pitch: 'Net et éditorial, style magazine.',
  },
  {
    key: 'pilule',
    label: 'Pilule',
    px: 22,
    pitch: 'Très rond : boutons en pilule, cartes bien arrondies.',
  },
];

/** p. 37 · Le style des cartes produit. */
export const CARDS: { key: CardKey; label: string; pitch: string }[] = [
  { key: 'contour', label: 'Contour', pitch: 'Par défaut. Léger et propre.' },
  {
    key: 'ombre',
    label: 'Ombre',
    pitch: 'Les cartes flottent, effet plus « app ».',
  },
  {
    key: 'plat',
    label: 'Plat',
    pitch: 'Sans bordure, cartes sur fond gris très clair.',
  },
];

/** p. 37 · La couleur du fond de page. */
export const BACKGROUNDS: {
  key: BackgroundKey;
  label: string;
  pitch: string;
  bg: string;
  surface: string;
  ink: string;
  mute: string;
  line: string;
  dark: boolean;
}[] = [
  {
    key: 'blanc',
    label: 'Blanc',
    pitch: 'Par défaut. Le plus lisible.',
    bg: '#FFFFFF',
    surface: '#FFFFFF',
    ink: '#111111',
    mute: '#6B6B6B',
    line: '#ECECEC',
    dark: false,
  },
  {
    key: 'gris',
    label: 'Gris doux',
    pitch: 'Un fond chaud et calme, les cartes ressortent en blanc.',
    bg: '#F4F3F0',
    surface: '#FFFFFF',
    ink: '#111111',
    mute: '#6B6B6B',
    line: '#E6E4DF',
    dark: false,
  },
  {
    key: 'noir',
    label: 'Noir',
    pitch: 'Pour le haut de gamme, la nuit, le vintage.',
    bg: '#0B0B0B',
    surface: '#1A1A1A',
    ink: '#F5F5F5',
    mute: '#A3A3A3',
    line: '#2A2A2A',
    dark: true,
  },
];

/** p. 39 · Les blocs de l'accueil (« Garanties » et le pied de page sont verrouillés, hors liste). */
export const BLOCK_INFO: Record<BlockKind, { label: string; hint: string }> = {
  annonce: { label: 'Bandeau d’annonce', hint: 'Texte court, en couleur' },
  hero: { label: 'Grande image ou vidéo', hint: 'Photo ou vidéo de 30 s max' },
  produits: { label: 'Produits', hint: 'Nouveautés' },
  collections: { label: 'Collections', hint: 'Tuiles vers vos catégories' },
  videos: { label: 'Vidéos', hint: 'Vos vidéos du feed' },
  avis: { label: 'Avis clients', hint: 'Notes vérifiées' },
};
export const SOURCE_LABEL: Record<ProductSource, string> = {
  nouveautes: 'Nouveautés',
  meilleures: 'Meilleures ventes',
  selection: 'Sélection à la main',
};

export const LIMITS = {
  name: 40,
  announce: 80,
  kicker: 30,
  title: 60,
  cta: 20,
  shareTitle: 60,
  blocks: 10,
  selection: 8,
} as const;

export interface SiteBlock {
  id: string;
  kind: BlockKind;
  on: boolean;
  /** annonce */
  text?: string;
  /** hero : petit titre (facultatif), titre, texte du bouton, où mène le bouton (« all » ou id de collection). */
  kicker?: string;
  title?: string;
  cta?: string;
  target?: string;
  /** produits */
  source?: ProductSource;
  /** Titre affiché à la place de « Nouveautés » (dossier ouvert). */
  heading?: string;
  productIds?: string[];
}

export interface SiteSettings {
  v: 1;
  /** Modèle de départ, ou « zero ». */
  preset?: string;
  name?: string;
  color: BrandColorKey;
  font: TitleFontKey;
  layout: LayoutKey;
  corners: CornerKey;
  cards: CardKey;
  background: BackgroundKey;
  blocks: SiteBlock[];
  shareTitle?: string;
}

const block = (kind: BlockKind, on: boolean, extra: Partial<SiteBlock> = {}): SiteBlock => ({ id: kind, kind, on, ...extra });

/** Accueil de départ : les 6 blocs, dans l'ordre de la maquette (p. 29 et 39). */
export function defaultBlocks(shopName = 'Ma boutique'): SiteBlock[] {
  return [
    block('annonce', true, { text: 'Livraison partout à Kinshasa' }),
    block('hero', true, {
      kicker: '',
      title: shopName,
      cta: 'Découvrir',
      target: 'all',
    }),
    // p. 29 : la bannière, les dossiers, puis les nouveautés. Sans dossier publié, le bloc ne s'affiche pas.
    block('collections', true),
    block('produits', true, { source: 'nouveautes' }),
    block('videos', true),
    block('avis', false),
  ];
}

/** « Partir de zéro » : réglages les plus sobres, que le vendeur complète en 3 étapes. */
export function blankSite(shopName?: string): SiteSettings {
  return {
    v: 1,
    preset: 'zero',
    color: 'noir',
    font: 'moderne',
    layout: 'vitrine',
    corners: 'arrondi',
    cards: 'contour',
    background: 'blanc',
    blocks: defaultBlocks(shopName),
  };
}

/** Modèles de départ : une boutique d'exemple par mise en page (p. 38 à 40). */
export const PRESETS: {
  key: string;
  label: string;
  example: string;
  pitch: string;
  site: Omit<SiteSettings, 'v' | 'blocks' | 'preset'>;
}[] = [
  {
    key: 'vitrine',
    label: 'Vitrine',
    example: 'JBL Store Kin',
    pitch: 'Bleu · Moderne · Arrondi',
    site: {
      color: 'bleu',
      font: 'moderne',
      layout: 'vitrine',
      corners: 'arrondi',
      cards: 'contour',
      background: 'blanc',
    },
  },
  {
    key: 'douce',
    label: 'Douce',
    example: 'Maison Lisanga',
    pitch: 'Ocre · Prestige · Léger · Ombre · Gris doux',
    site: {
      color: 'ocre',
      font: 'prestige',
      layout: 'douce',
      corners: 'leger',
      cards: 'ombre',
      background: 'gris',
    },
  },
  {
    key: 'grille',
    label: 'Grille',
    example: 'Kin Sneakers',
    pitch: 'Orange · Affiche · Carré · Contour',
    site: {
      color: 'orange',
      font: 'affiche',
      layout: 'grille',
      corners: 'carre',
      cards: 'contour',
      background: 'blanc',
    },
  },
  {
    key: 'liste',
    label: 'Liste',
    example: 'Tech Lingwala',
    pitch: 'Vert · Tech · Léger',
    site: {
      color: 'vert',
      font: 'tech',
      layout: 'liste',
      corners: 'leger',
      cards: 'contour',
      background: 'blanc',
    },
  },
  {
    key: 'rayons',
    label: 'Rayons',
    example: 'Ndaku Couture',
    pitch: 'Rouge · Élégant · Ombre',
    site: {
      color: 'rouge',
      font: 'elegant',
      layout: 'rayons',
      corners: 'arrondi',
      cards: 'ombre',
      background: 'blanc',
    },
  },
  {
    key: 'mosaique',
    label: 'Mosaïque',
    example: 'Kin Vintage',
    pitch: 'Ocre · Élégant · Plat · Noir',
    site: {
      color: 'ocre',
      font: 'elegant',
      layout: 'mosaique',
      corners: 'carre',
      cards: 'plat',
      background: 'noir',
    },
  },
  {
    key: 'amical',
    label: 'Douce · Amical',
    example: 'Bébé Mbote',
    pitch: 'Sarcelle · Amical · Pilule · Plat',
    site: {
      color: 'sarcelle',
      font: 'amical',
      layout: 'douce',
      corners: 'pilule',
      cards: 'plat',
      background: 'blanc',
    },
  },
  {
    key: 'gamer',
    label: 'Vitrine · Noir',
    example: 'Gamer Kin',
    pitch: 'Violet · Tech · Arrondi · Noir',
    site: {
      color: 'violet',
      font: 'tech',
      layout: 'vitrine',
      corners: 'arrondi',
      cards: 'contour',
      background: 'noir',
    },
  },
];

export function presetSite(key: string, shopName?: string, keep?: SiteSettings): SiteSettings {
  const p = PRESETS.find((x) => x.key === key) ?? PRESETS[0]!;
  // Changer de modèle garde les blocs et les textes du vendeur : seule l'allure change.
  return {
    v: 1,
    preset: p.key,
    ...p.site,
    name: keep?.name,
    shareTitle: keep?.shareTitle,
    blocks: keep?.blocks ?? defaultBlocks(shopName),
  };
}

const known = <T extends string>(list: { key: T }[], v: unknown, d: T): T => (list.some((x) => x.key === v) ? (v as T) : d);
const KINDS: BlockKind[] = ['annonce', 'hero', 'produits', 'collections', 'videos', 'avis'];
const cut = (s: unknown, n: number) => (typeof s === 'string' ? s.slice(0, n) : undefined);

/** Lit des réglages venus du serveur (ou d'une ancienne version) sans jamais casser l'affichage. */
export function normalizeSite(raw: unknown, shopName?: string): SiteSettings | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const blocks = Array.isArray(r.blocks)
    ? (r.blocks as Record<string, unknown>[])
        .filter((b) => b && KINDS.includes(b.kind as BlockKind))
        .slice(0, LIMITS.blocks)
        .map((b, i) => ({
          id: typeof b.id === 'string' && b.id ? b.id : `${String(b.kind)}-${i}`,
          kind: b.kind as BlockKind,
          on: b.on !== false,
          text: cut(b.text, LIMITS.announce),
          kicker: cut(b.kicker, LIMITS.kicker),
          title: cut(b.title, LIMITS.title),
          cta: cut(b.cta, LIMITS.cta),
          target: typeof b.target === 'string' ? b.target : undefined,
          source: (['nouveautes', 'meilleures', 'selection'] as const).find((s) => s === b.source),
          productIds: Array.isArray(b.productIds)
            ? (b.productIds as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, LIMITS.selection)
            : undefined,
        }))
    : defaultBlocks(shopName);
  return {
    v: 1,
    preset: typeof r.preset === 'string' ? r.preset : undefined,
    name: cut(r.name, LIMITS.name) || undefined,
    color: known(BRAND_COLORS, r.color, 'noir'),
    font: known(TITLE_FONTS, r.font, 'moderne'),
    layout: known(LAYOUTS, r.layout, 'vitrine'),
    corners: known(CORNERS, r.corners, 'arrondi'),
    cards: known(CARDS, r.cards, 'contour'),
    background: known(BACKGROUNDS, r.background, 'blanc'),
    blocks,
    shareTitle: cut(r.shareTitle, LIMITS.shareTitle) || undefined,
  };
}

/* ---------- Thème prêt à dessiner ---------- */

export interface SiteTheme {
  brand: string;
  onBrand: string;
  /** Teinte très claire de la couleur (bannière « Douce », capsules). */
  brandSoft: string;
  font: (typeof TITLE_FONTS)[number];
  radius: number;
  /** Petits éléments (capsules, boutons) : pilule = tout rond. */
  pill: number;
  cards: CardKey;
  bg: (typeof BACKGROUNDS)[number];
}

function mix(hex: string, withHex: string, t: number): string {
  const p = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16);
  const c = [1, 3, 5].map((i) => Math.round(p(hex, i) * (1 - t) + p(withHex, i) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export function siteTheme(s: SiteSettings): SiteTheme {
  const brand = BRAND_COLORS.find((c) => c.key === s.color)!.hex;
  const bg = BACKGROUNDS.find((b) => b.key === s.background)!;
  const corners = CORNERS.find((c) => c.key === s.corners)!;
  return {
    brand,
    onBrand: '#FFFFFF',
    brandSoft: bg.dark ? mix(brand, '#000000', 0.55) : mix(brand, '#FFFFFF', 0.88),
    font: TITLE_FONTS.find((f) => f.key === s.font)!,
    radius: corners.px,
    pill: s.corners === 'carre' ? 0 : s.corners === 'pilule' ? 999 : Math.max(8, corners.px),
    cards: s.cards,
    bg,
  };
}

/** Titre dans la police choisie (Affiche : en capitales). */
export const titleText = (t: SiteTheme, s: string) => (t.font.upper ? s.toUpperCase() : s);

/** « Page d'accueil · 6 blocs, 5 affichés ». */
export function blocksSummary(blocks: SiteBlock[]): string {
  const on = blocks.filter((b) => b.on).length;
  return `${blocks.length} blocs, ${on} affiché${on > 1 ? 's' : ''}`;
}

/** Glisser un bloc : de la place `from` à la place `to`. */
export function moveBlock(blocks: SiteBlock[], from: number, to: number): SiteBlock[] {
  if (from === to || from < 0 || from >= blocks.length) return blocks;
  const next = [...blocks];
  const [b] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(next.length, to)), 0, b!);
  return next;
}

/** « + Ajouter un bloc Produits ou Collection ». */
export function addProductsBlock(blocks: SiteBlock[], source: ProductSource): SiteBlock[] {
  if (blocks.length >= LIMITS.blocks) return blocks;
  return [
    ...blocks,
    {
      id: `produits-${Date.now().toString(36)}`,
      kind: 'produits',
      on: true,
      source,
      productIds: source === 'selection' ? [] : undefined,
    },
  ];
}

/** Adresse affichée du mini-site : « jblstore.yayo.cd ». */
export function siteHost(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 24);
  return `${slug || 'boutique'}.yayo.cd`;
}

/** Lien réel du mini-site (page boutique de la version web YA YO), à partager sur WhatsApp. */
export function siteUrl(shopId: string, base: string = process.env.EXPO_PUBLIC_WEB_URL?.trim() || 'https://yayo-mobile.vercel.app'): string {
  return `${base.replace(/\/+$/, '')}/boutique/${shopId}`;
}
export const shortUrl = (url: string) => url.replace(/^https?:\/\//, '');
