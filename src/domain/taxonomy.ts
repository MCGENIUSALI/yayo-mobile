import type { Department, Product } from './types';

/**
 * Taxonomie YA YO (Figma US-02b) : Univers › Catégorie › Type, la même pour
 * tous les univers. Les filtres sont de deux sortes : communs à tout YA YO
 * (prix, état, note, vendeur vérifié, 24 h, promo) et propres à un univers
 * (Mode : pour qui, taille, couleur, style, matière).
 *
 * Les identifiants sont des chemins : « mode », « mode/chaussures »,
 * « mode/chaussures/sneakers ». En base, le nom de la catégorie est le
 * libellé complet « Mode › Chaussures › Sneakers » (table categories).
 */

export type UniverseId = Department;

/** Système de tailles d'une catégorie : vêtements (XS à 4XL / âge), chaussures (pointures), aucun. */
export type SizeSystem = 'clothing' | 'shoes' | 'none';

export interface TypeNode {
  id: string;
  label: string;
}

export interface CategoryNode {
  /** « mode/chaussures ». */
  id: string;
  universe: UniverseId;
  label: string;
  /** Clé d'icône (voir ui/categoryIcons). */
  icon: string;
  sizes: SizeSystem;
  types: TypeNode[];
}

export interface Universe {
  id: UniverseId;
  label: string;
  /** Libellé court des raccourcis de l'accueil (B1). */
  short: string;
  icon: string;
  /** L'univers a des filtres propres (Pour, Taille, Couleur, Style, Matière). */
  fashion: boolean;
}

/** Tous les univers connus (lecture des noms en base). */
export const allUniverses: Universe[] = [
  { id: 'mode', label: 'Mode', short: 'Mode', icon: 'shirt', fashion: true },
  { id: 'electronique', label: 'Électronique', short: 'Électro', icon: 'smartphone', fashion: false },
  { id: 'beaute', label: 'Beauté', short: 'Beauté', icon: 'sparkles', fashion: false },
  { id: 'maison', label: 'Maison', short: 'Maison', icon: 'home', fashion: false },
];

/** Univers affichés dans l'app. Décision de Rich-man (2026-12-05) : on ne reste que sur la Mode. */
export const OPEN_UNIVERSES: UniverseId[] = ['mode'];
export const universes: Universe[] = allUniverses.filter((u) => OPEN_UNIVERSES.includes(u.id));
/** Un seul univers ouvert : l'app part directement de ses catégories. */
export const singleUniverse: UniverseId | undefined = universes.length === 1 ? universes[0]!.id : undefined;

const t = (label: string, id = slug(label)): TypeNode => ({ id, label });

function cat(universe: UniverseId, label: string, icon: string, sizes: SizeSystem, types: TypeNode[] = [], id = slug(label)): CategoryNode {
  return { id: `${universe}/${id}`, universe, label, icon, sizes, types };
}

export const categoryTree: CategoryNode[] = [
  cat('mode', 'Robes', 'dress', 'clothing'),
  cat('mode', 'Hauts et t-shirts', 'shirt', 'clothing', [], 'hauts'),
  cat('mode', 'Chemises', 'chemise', 'clothing'),
  cat('mode', 'Pantalons et jeans', 'pants', 'clothing', [], 'pantalons'),
  cat('mode', 'Jupes et shorts', 'skirt', 'clothing', [], 'jupes'),
  cat('mode', 'Ensembles', 'layers', 'clothing'),
  cat('mode', 'Vestes et manteaux', 'jacket', 'clothing', [], 'vestes'),
  cat('mode', 'Costumes et abacost', 'briefcase', 'clothing', [], 'costumes'),
  cat('mode', 'Sous-vêtements et pyjamas', 'moon', 'clothing', [], 'sous-vetements'),
  cat('mode', 'Chaussures', 'shoe', 'shoes', [t('Sneakers'), t('Talons'), t('Sandales et mules', 'sandales'), t('Mocassins'), t('Bottes')]),
  cat('mode', 'Sacs', 'handbag', 'none', [t('Sacs à main', 'sacs-a-main'), t('Sacs à dos', 'sacs-a-dos'), t('Pochettes')]),
  cat('mode', 'Bijoux, montres et accessoires', 'gem', 'none', [t('Bijoux'), t('Montres'), t('Lunettes'), t('Ceintures'), t('Casquettes et chapeaux', 'casquettes'), t('Foulards')], 'accessoires'),
  cat('mode', 'Tissus et pagnes', 'spool', 'none', [t('Wax'), t('Bazin'), t('Dentelle'), t('Autres tissus', 'autres')], 'tissus'),
  cat('electronique', 'Téléphones et tablettes', 'smartphone', 'none', [], 'telephones'),
  cat('electronique', 'Audio', 'headphones', 'none', [t('Enceintes'), t('Casques'), t('Écouteurs')]),
  cat('electronique', 'Accessoires', 'cable', 'none', [t('Batteries et chargeurs', 'batteries'), t('Câbles'), t('Coques et protections', 'coques')]),
  cat('beaute', 'Soins', 'droplet', 'none'),
  cat('beaute', 'Maquillage', 'sparkles', 'none'),
  cat('beaute', 'Parfums', 'spray', 'none'),
  cat('beaute', 'Cheveux', 'sparkles', 'none'),
  cat('maison', 'Déco', 'home', 'none', [], 'deco'),
  cat('maison', 'Éclairage', 'lamp', 'none'),
  cat('maison', 'Cuisine', 'cooking', 'none'),
  cat('maison', 'Linge de maison', 'bed', 'none', [], 'linge'),
];

export function slug(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export const isUniverseId = (v: unknown): v is UniverseId => typeof v === 'string' && allUniverses.some((u) => u.id === v);
export const getUniverse = (id: UniverseId) => allUniverses.find((u) => u.id === id)!;
export const categoriesOf = (u: UniverseId) => categoryTree.filter((c) => c.universe === u);
export const getCategoryNode = (id: string | undefined) => categoryTree.find((c) => c.id === id);

/** « mode/chaussures/sneakers » → ses trois niveaux (ceux qui existent). */
export function splitPath(path: string | undefined): { universe?: UniverseId; category?: CategoryNode; type?: TypeNode } {
  if (!path) return {};
  const [u, c, ty] = path.split('/');
  if (!isUniverseId(u)) return {};
  const category = c ? getCategoryNode(`${u}/${c}`) : undefined;
  const type = category && ty ? category.types.find((x) => x.id === ty) : undefined;
  return { universe: u, category, type };
}

/** Libellé en base : « Mode › Chaussures › Sneakers ». */
export function dbName(path: string): string {
  const { universe, category, type } = splitPath(path);
  if (!universe) return '';
  return [getUniverse(universe).label, category?.label, type?.label].filter(Boolean).join(' › ');
}

/** Anciens noms gardés en base avant la migration du 2026-12-05. */
const LEGACY: Record<string, string> = {
  'Mode › Vêtements': 'mode',
  'Électronique › Enceintes': 'electronique/audio/enceintes',
  'Électronique › Audio': 'electronique/audio',
  'Électronique › Accessoires': 'electronique/accessoires',
  'Beauté › Soins': 'beaute/soins',
  'Maison › Déco': 'maison/deco',
};

/** « Mode › Chaussures › Sneakers » → « mode/chaussures/sneakers » ; nom inconnu : l'univers seul ou rien. */
export function pathFromDbName(name: string | undefined | null): string | undefined {
  if (!name) return undefined;
  const parts = name.split('›').map((s) => s.trim());
  const u = allUniverses.find((x) => x.label === parts[0]);
  if (!u) return LEGACY[name];
  const c = parts[1] ? categoriesOf(u.id).find((x) => x.label === parts[1]) : undefined;
  if (!c) return LEGACY[name] ?? u.id;
  const ty = parts[2] ? c.types.find((x) => x.label === parts[2]) : undefined;
  return ty ? `${c.id}/${ty.id}` : c.id;
}

/** Catégories proposées au vendeur (V9) : « Mode › Robes »… dans l'ordre de l'arbre, univers ouverts seulement. */
export const sellerCategoryOptions = (u?: UniverseId) =>
  (u ? categoriesOf(u) : categoryTree.filter((c) => OPEN_UNIVERSES.includes(c.universe))).map((c) => dbName(c.id));

/* ---------- Attributs produit (filtres propres à la Mode) ---------- */

export type Audience = 'femme' | 'homme' | 'mixte' | 'fille' | 'garcon' | 'bebe';
export type FashionStyle = 'decontracte' | 'chic' | 'soiree' | 'sport' | 'traditionnel';
export type Material = 'coton' | 'wax' | 'bazin' | 'jean' | 'lin' | 'soie' | 'cuir' | 'synthetique';
export type Condition = 'neuf' | 'occasion';

export interface ProductAttributes {
  for?: Audience;
  sizes?: string[];
  style?: FashionStyle;
  material?: Material;
  condition?: Condition;
}

type Options<K extends string> = { id: K; label: string }[];

export const audiences: Options<Audience> = [
  { id: 'femme', label: 'Femme' },
  { id: 'homme', label: 'Homme' },
  { id: 'mixte', label: 'Mixte' },
  { id: 'fille', label: 'Fille' },
  { id: 'garcon', label: 'Garçon' },
  { id: 'bebe', label: 'Bébé' },
];
export const styles: Options<FashionStyle> = [
  { id: 'decontracte', label: 'Décontracté' },
  { id: 'chic', label: 'Chic' },
  { id: 'soiree', label: 'Soirée' },
  { id: 'sport', label: 'Sport' },
  { id: 'traditionnel', label: 'Traditionnel' },
];
export const materials: Options<Material> = [
  { id: 'coton', label: 'Coton' },
  { id: 'wax', label: 'Wax' },
  { id: 'bazin', label: 'Bazin' },
  { id: 'jean', label: 'Jean' },
  { id: 'lin', label: 'Lin' },
  { id: 'soie', label: 'Soie' },
  { id: 'cuir', label: 'Cuir' },
  { id: 'synthetique', label: 'Synthétique' },
];
export const conditions: Options<Condition> = [
  { id: 'neuf', label: 'Neuf' },
  { id: 'occasion', label: 'Seconde main' },
];

const KIDS: Audience[] = ['fille', 'garcon', 'bebe'];
export const isKids = (a?: Audience) => a != null && KIDS.includes(a);

export const ADULT_SIZES = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL'];
export const SHOE_SIZES = ['36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46'];
export const KID_SHOE_SIZES = ['18', '20', '22', '24', '26', '28', '30', '32', '34', '35'];
export const BABY_SIZES = ['0-3 mois', '3-6 mois', '6-12 mois', '12-24 mois'];
export const CHILD_SIZES = ['2 ans', '3-4 ans', '5-6 ans', '7-8 ans', '9-10 ans', '11-12 ans', '13-14 ans'];

/**
 * Tailles proposées pour une catégorie et un public : XS à 4XL, pointures
 * 36 à 46, âge pour Fille, Garçon et Bébé. Plusieurs publics : l'union.
 */
export function sizeOptions(categoryId: string | undefined, forWhom: Audience[] = []): string[] {
  const c = getCategoryNode(categoryId);
  if (!c || c.sizes === 'none') return [];
  const pick = forWhom.length ? forWhom : (['femme'] as Audience[]);
  const out: string[] = [];
  const add = (list: string[]) => list.forEach((s) => (out.includes(s) ? null : out.push(s)));
  for (const a of pick) {
    if (c.sizes === 'shoes') add(isKids(a) ? KID_SHOE_SIZES : SHOE_SIZES);
    else if (a === 'bebe') add(BABY_SIZES);
    else if (isKids(a)) add(CHILD_SIZES);
    else add(ADULT_SIZES);
  }
  return out;
}

/** Titre du groupe de tailles : « Pointures » pour les chaussures, « Âge » pour les enfants. */
export function sizeTitle(categoryId: string | undefined, forWhom: Audience[] = []): string {
  const c = getCategoryNode(categoryId);
  if (c?.sizes === 'shoes') return 'Pointure';
  return forWhom.length && forWhom.every(isKids) ? 'Âge' : 'Taille';
}

/** Couleurs proposées au vendeur et au filtre ; « Multicolore » couvre le wax. */
export const COLOR_HEX: Record<string, string> = {
  Noir: '#1c1c1e',
  Blanc: '#f2f2f2',
  Rouge: '#d93b30',
  Orange: '#fb7800',
  Jaune: '#f2c230',
  Vert: '#2e9b5b',
  Bleu: '#2f7be5',
  Rose: '#ef7fb0',
  Violet: '#7b4bc4',
  Marron: '#7a4a2a',
  Beige: '#e3d3b5',
  Gris: '#8e8e93',
  Doré: '#c9a441',
  Multicolore: 'multi',
};
export const COLOR_NAMES = Object.keys(COLOR_HEX);

/* ---------- Produit → chemin ---------- */

/** Familles du catalogue de démonstration (avant la taxonomie). */
const FAMILY_PATH: Record<string, string> = {
  Enceintes: 'electronique/audio/enceintes',
  Casques: 'electronique/audio/casques',
  Écouteurs: 'electronique/audio/ecouteurs',
  Batteries: 'electronique/accessoires/batteries',
  Vestes: 'mode/vestes',
  Chaussures: 'mode/chaussures',
  Soins: 'beaute/soins',
  Éclairage: 'maison/eclairage',
};

/** Chemin de la catégorie d'un produit (le plus précis connu). */
export function productPath(p: Pick<Product, 'department' | 'family'> & { category?: string }): string {
  return p.category ?? FAMILY_PATH[p.family] ?? p.department;
}

/** Le produit est-il dans ce chemin (univers, catégorie ou type) ? */
export function inPath(p: Pick<Product, 'department' | 'family'> & { category?: string }, path: string): boolean {
  const mine = productPath(p);
  return mine === path || mine.startsWith(`${path}/`);
}

/** Lit les attributs venus du serveur (jsonb) en ne gardant que les valeurs connues. */
export function parseAttributes(raw: unknown): ProductAttributes {
  if (!raw || typeof raw !== 'object') return {};
  const r = raw as Record<string, unknown>;
  const pick = <K extends string>(list: { id: K }[], v: unknown): K | undefined => list.find((o) => o.id === v)?.id;
  const out: ProductAttributes = {};
  const forWhom = pick(audiences, r.for);
  if (forWhom) out.for = forWhom;
  if (Array.isArray(r.sizes)) out.sizes = r.sizes.filter((s): s is string => typeof s === 'string').slice(0, 30);
  const style = pick(styles, r.style);
  if (style) out.style = style;
  const material = pick(materials, r.material);
  if (material) out.material = material;
  const condition = pick(conditions, r.condition);
  if (condition) out.condition = condition;
  return out;
}

/** Couleur d'affichage d'un nom de couleur (pastilles produit) ; « Multicolore » prend l'orange YA YO. */
export const colorHex = (name: string) => {
  const h = COLOR_HEX[name];
  return !h ? undefined : h === 'multi' ? '#fb7800' : h;
};
