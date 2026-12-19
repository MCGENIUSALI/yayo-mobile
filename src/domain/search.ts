import { getShop, products as catalogue } from './catalog';
import { categoryTree, getUniverse, inPath, productPath, universes, splitPath, type Audience, type Condition, type FashionStyle, type Material } from './taxonomy';
import type { Product, Shop } from './types';

/**
 * Explorer domain (Figma B2 · Résultats, B3 · Filtres, E3 · Catégories,
 * E4 · Recherche en cours, E5 · Aucun résultat). Pure functions, tested.
 */

/* ---------- Univers et catégories (E3, US-02b) ---------- */

/** Nombre affiché sous un univers ou une catégorie : « 1 240 produits », « Bientôt » à zéro. */
export function countLabel(n: number): string {
  if (n === 0) return 'Bientôt';
  return `${n.toLocaleString('fr-FR').replace(/[\u202f\u00a0]/g, ' ')} produit${n > 1 ? 's' : ''}`;
}

export const isOnSale = (p: Product) => p.compareAt != null && p.compareAt > p.price;

/** "-20 %" badge on cards. */
export function discountPercent(p: Product): number {
  return isOnSale(p) ? Math.round((1 - p.price / p.compareAt!) * 100) : 0;
}

/** Libellé d'un chemin : « Robes », « Sneakers », « Mode ». */
export function pathLabel(path: string | undefined): string {
  const { universe, category, type } = splitPath(path);
  return type?.label ?? category?.label ?? (universe ? getUniverse(universe).label : '');
}

/* ---------- Filters (B3) ---------- */

export type MinRating = 0 | 4 | 4.5;

export interface SearchFilters {
  /** Univers, catégorie ou type : « mode », « mode/robes », « mode/chaussures/sneakers ». */
  path?: string;
  minPrice?: number;
  maxPrice?: number;
  minRating: MinRating;
  verifiedOnly: boolean;
  fastDelivery: boolean;
  onSale: boolean;
  condition?: Condition;
  /* Filtres Mode : plusieurs choix possibles dans un groupe (OU), les groupes se cumulent (ET). */
  audience: Audience[];
  sizes: string[];
  colors: string[];
  styles: FashionStyle[];
  materials: Material[];
}

export const noFilters: SearchFilters = {
  minRating: 0,
  verifiedOnly: false,
  fastDelivery: false,
  onSale: false,
  audience: [],
  sizes: [],
  colors: [],
  styles: [],
  materials: [],
};

/** Tranches de prix toutes faites (FC), en plus de Min et Max. */
export const PRICE_PRESETS: { label: string; min?: number; max?: number }[] = [
  { label: 'Moins de 20 000', max: 20_000 },
  { label: '20 000 – 50 000', min: 20_000, max: 50_000 },
  { label: '50 000 – 100 000', min: 50_000, max: 100_000 },
  { label: 'Plus de 100 000', min: 100_000 },
];

/** Filtres de la feuille (le chemin a sa propre rangée de puces sur B2). */
export function sheetFilterCount(f: SearchFilters): number {
  return (
    (f.minPrice != null || f.maxPrice != null ? 1 : 0) +
    (f.minRating > 0 ? 1 : 0) +
    (f.verifiedOnly ? 1 : 0) +
    (f.fastDelivery ? 1 : 0) +
    (f.onSale ? 1 : 0) +
    (f.condition ? 1 : 0) +
    (f.audience.length ? 1 : 0) +
    (f.sizes.length ? 1 : 0) +
    (f.colors.length ? 1 : 0) +
    (f.styles.length ? 1 : 0) +
    (f.materials.length ? 1 : 0)
  );
}

export function hasAnyFilter(f: SearchFilters): boolean {
  return f.path != null || sheetFilterCount(f) > 0;
}

/** Changer de chemin garde les filtres communs ; ceux de la Mode tombent hors Mode, la taille dépend de la catégorie. */
export function withPath(f: SearchFilters, path: string | undefined): SearchFilters {
  const before = splitPath(f.path);
  const after = splitPath(path);
  const fashion = after.universe ? getUniverse(after.universe).fashion : false;
  const sameCategory = before.category?.id === after.category?.id;
  return {
    ...f,
    path,
    audience: fashion ? f.audience : [],
    styles: fashion ? f.styles : [],
    materials: fashion ? f.materials : [],
    colors: fashion ? f.colors : [],
    sizes: fashion && sameCategory ? f.sizes : [],
  };
}

/** Error shown under the price fields, or null. */
export function priceRangeError(f: Pick<SearchFilters, 'minPrice' | 'maxPrice'>): string | null {
  if (f.minPrice != null && f.maxPrice != null && f.minPrice > f.maxPrice) return 'Le minimum dépasse le maximum.';
  return null;
}

/** "24 h" lead times only: same-day or next-day delivery in Kinshasa. */
export const deliversIn24h = (s: Shop) => s.deliveryLead === '24 h';

/** « Bleu brut » compte comme Bleu ; un article Mixte répond à Femme comme à Homme. */
function colorMatches(p: Product, wanted: string[]): boolean {
  return p.colors.some((c) => wanted.some((w) => normalize(c.name).startsWith(normalize(w))));
}

function audienceMatches(p: Product, wanted: Audience[]): boolean {
  const mine = p.attributes?.for;
  if (!mine) return false;
  if (wanted.includes(mine)) return true;
  return mine === 'mixte' && wanted.some((w) => w === 'femme' || w === 'homme');
}

function passes(p: Product, f: SearchFilters): boolean {
  const shop = getShop(p.shopId);
  const a = p.attributes ?? {};
  if (f.path && !inPath(p, f.path)) return false;
  if (f.minPrice != null && p.price < f.minPrice) return false;
  if (f.maxPrice != null && p.price > f.maxPrice) return false;
  if (p.rating < f.minRating) return false;
  if (f.verifiedOnly && !shop.verified) return false;
  if (f.fastDelivery && !deliversIn24h(shop)) return false;
  if (f.onSale && !isOnSale(p)) return false;
  if (f.condition && (a.condition ?? 'neuf') !== f.condition) return false;
  if (f.audience.length && !audienceMatches(p, f.audience)) return false;
  if (f.sizes.length && !(a.sizes ?? []).some((s) => f.sizes.includes(s))) return false;
  if (f.colors.length && !colorMatches(p, f.colors)) return false;
  if (f.styles.length && !(a.style && f.styles.includes(a.style))) return false;
  if (f.materials.length && !(a.material && f.materials.includes(a.material))) return false;
  return true;
}

/** Nombre d'articles d'un chemin (E3, tuiles de catégorie). */
export function countInPath(path: string, all: Product[] = Object.values(catalogue)): number {
  return all.filter((p) => inPath(p, path)).length;
}

/* ---------- Text search ---------- */

/** Lowercase, no accents, no punctuation: "Écouteurs" → "ecouteurs". */
export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Very small French stemmer: plural "s"/"x" so that "casques" finds "casque". */
const stem = (w: string) => (w.length > 3 ? w.replace(/[sx]$/, '') : w);

const tokens = (s: string) => normalize(s).split(' ').filter(Boolean).map(stem);

interface Indexed {
  product: Product;
  strong: string[];
  medium: string[];
  weak: string[];
}

function index(p: Product): Indexed {
  const shop = getShop(p.shopId);
  const { universe, category, type } = splitPath(productPath(p));
  const cats = [universe ? getUniverse(universe).label : '', category?.label ?? '', type?.label ?? ''];
  return {
    product: p,
    strong: tokens(`${p.name} ${p.shortName}`),
    medium: tokens(`${p.family} ${cats.join(' ')} ${shop.name} ${p.colors.map((c) => c.name).join(' ')}`),
    weak: tokens(p.description),
  };
}

const hit = (words: string[], q: string) => words.some((w) => w.startsWith(q));

/** Relevance of a product for a query; 0 means "does not match". Every query word must match somewhere. */
function score(ix: Indexed, query: string[]): number {
  let total = 0;
  for (const q of query) {
    const s = hit(ix.strong, q) ? 3 : hit(ix.medium, q) ? 2 : hit(ix.weak, q) ? 1 : 0;
    if (s === 0) return 0;
    total += s;
  }
  return total;
}

export type SortKey = 'relevance' | 'new' | 'price-asc' | 'price-desc' | 'rating';

export const sortLabels: Record<SortKey, string> = {
  relevance: 'Pertinence',
  new: 'Nouveautés',
  'price-asc': 'Prix croissant',
  'price-desc': 'Prix décroissant',
  rating: 'Mieux notés',
};

export function searchProducts(
  query: string,
  filters: SearchFilters,
  sort: SortKey = 'relevance',
  all: Product[] = Object.values(catalogue),
): Product[] {
  const q = tokens(query);
  const scored = all
    .filter((p) => passes(p, filters))
    .map((p) => ({ p, s: q.length ? score(index(p), q) : 1 }))
    .filter((x) => x.s > 0);
  const byRating = (a: Product, b: Product) => b.rating - a.rating || b.reviews - a.reviews;
  scored.sort((a, b) => {
    switch (sort) {
      case 'price-asc':
        return a.p.price - b.p.price;
      case 'price-desc':
        return b.p.price - a.p.price;
      case 'rating':
        return byRating(a.p, b.p);
      case 'new':
        // Le catalogue arrive du plus récent au plus ancien ; createdAt départage quand il est connu.
        return a.p.createdAt && b.p.createdAt ? b.p.createdAt.localeCompare(a.p.createdAt) : 0;
      default:
        return b.s - a.s || byRating(a.p, b.p);
    }
  });
  return scored.map((x) => x.p);
}

/** Products shown under E5 so that "Aucun résultat" is never a dead end: same category first, then best rated. */
export function nearbyProducts(filters: SearchFilters, limit = 4, all: Product[] = Object.values(catalogue)): Product[] {
  const inStock = all.filter((p) => p.stock > 0);
  const same = filters.path ? inStock.filter((p) => inPath(p, filters.path!)) : [];
  const rest = inStock.filter((p) => !same.includes(p)).sort((a, b) => b.rating - a.rating || b.reviews - a.reviews);
  return [...same, ...rest].slice(0, limit);
}

/**
 * E4 suggestions while typing: product names, families, categories and
 * shops that start with (or contain a word starting with) what was typed.
 */
export function suggestions(query: string, limit = 5, all: Product[] = Object.values(catalogue)): string[] {
  const q = normalize(query);
  if (!q) return [];
  const pool = new Set<string>();
  for (const p of all) {
    pool.add(p.family);
    pool.add(p.shortName);
    pool.add(getShop(p.shopId).name);
  }
  for (const u of universes) pool.add(u.label);
  for (const c of categoryTree) if (all.some((p) => inPath(p, c.id))) pool.add(c.label);
  const starts: string[] = [];
  const contains: string[] = [];
  for (const label of pool) {
    const n = normalize(label);
    if (n === q) continue;
    if (n.startsWith(q)) starts.push(label);
    else if (n.split(' ').some((w) => w.startsWith(q))) contains.push(label);
  }
  const byLength = (a: string, b: string) => a.length - b.length || a.localeCompare(b, 'fr');
  return [...starts.sort(byLength), ...contains.sort(byLength)].slice(0, limit);
}

/** Recent searches: most recent first, unique (case and accents ignored), at most 6. */
export function rememberQuery(recent: readonly string[], query: string, max = 6): string[] {
  const clean = query.trim().replace(/\s+/g, ' ');
  if (!clean) return [...recent];
  const key = normalize(clean);
  return [clean, ...recent.filter((r) => normalize(r) !== key)].slice(0, max);
}

/* ---------- Shop (B5) ---------- */

export function shopProducts(shopId: string, all: Product[] = Object.values(catalogue)): Product[] {
  return all.filter((p) => p.shopId === shopId);
}

/** Shop rating: the shop's own figure when known, else the review-weighted mean of its products. */
export function shopRating(shop: Shop, all: Product[] = Object.values(catalogue)): { value: number; reviews: number } {
  if (shop.rating != null && shop.reviews != null) return { value: shop.rating, reviews: shop.reviews };
  const items = shopProducts(shop.id, all);
  const reviews = items.reduce((n, p) => n + p.reviews, 0);
  if (!reviews) return { value: 0, reviews: 0 };
  const value = items.reduce((n, p) => n + p.rating * p.reviews, 0) / reviews;
  return { value: Math.round(value * 10) / 10, reviews };
}

/** Tabs of the shop page: "Tous (N)", then each product family, then "Promos" when there are any. */
export function shopTabs(items: Product[]): { id: string; label: string; count: number }[] {
  const families = [...new Set(items.map((p) => p.family))];
  const tabs = [{ id: 'all', label: 'Tous', count: items.length }];
  for (const f of families) tabs.push({ id: `family:${f}`, label: f, count: items.filter((p) => p.family === f).length });
  const promos = items.filter(isOnSale).length;
  if (promos) tabs.push({ id: 'promos', label: 'Promos', count: promos });
  return tabs;
}

export function filterShopTab(items: Product[], tab: string): Product[] {
  if (tab === 'all') return items;
  if (tab === 'promos') return items.filter(isOnSale);
  if (tab.startsWith('family:')) return items.filter((p) => p.family === tab.slice('family:'.length));
  return items;
}

/** Shops whose name or handle matches the query (shown above B2 results). */
export function shopsMatching(query: string, all: Shop[]): Shop[] {
  const q = tokens(query);
  if (!q.length) return [];
  return all.filter((s) => {
    const words = tokens(`${s.name} ${s.handle ?? ''}`);
    return q.every((t) => hit(words, t));
  });
}
