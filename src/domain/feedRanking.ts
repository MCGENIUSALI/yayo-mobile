import type { Post } from './types';
import type { AppState } from './state';

/**
 * Classement du fil (« Pour toi », « Abonnements », fil vidéo) inspiré des
 * principes publics du fil d'actualité de Facebook : pour chaque publication,
 * on estime la valeur qu'elle a pour l'acheteur, puis on trie.
 *
 *   score = affinité(boutique) × intérêt(publication) × format préféré × fraîcheur × déjà vu
 *
 * 1. Affinité : boutique suivie, puis tout ce que l'acheteur a déjà fait avec
 *    elle (j'aime, enregistrements, commentaires, commandes, favoris).
 * 2. Intérêt : les interactions « qui comptent » pèsent plus qu'un j'aime
 *    (commentaire ×4, partage ×5, enregistrement ×3, clic sur le produit ×2).
 * 3. Format : vidéo ou photo, selon ce avec quoi l'acheteur interagit le plus.
 * 4. Fraîcheur : la valeur baisse de moitié toutes les 36 h.
 * 5. Déjà aimé ou enregistré : moins prioritaire (il l'a déjà vu).
 * 6. Diversité : jamais deux publications de suite de la même boutique quand
 *    une autre est disponible, et chaque nouvelle publication d'une boutique
 *    déjà montrée perd un peu de poids.
 *
 * Fonction pure : mêmes entrées, même ordre (testée dans __tests__/feedRanking).
 */

export interface FeedSignals {
  /** Boutiques suivies. */
  following: readonly string[];
  /** Publications aimées, enregistrées, repartagées par l'acheteur. */
  liked: readonly string[];
  saved: readonly string[];
  reposted: readonly string[];
  /** Publications que l'acheteur a commentées. */
  commented: readonly string[];
  /** Nombre de commandes par boutique. */
  orders: Readonly<Record<string, number>>;
  /** Produits en favoris (cœur). */
  wishlist: readonly string[];
  /** Clics « Acheter » par publication (tous acheteurs), quand on les connaît. */
  clicks?: Readonly<Record<string, number>>;
}

export const RANKING = {
  /** Demi-vie de la fraîcheur, en heures. */
  halfLifeHours: 36,
  follow: 3,
  perLike: 0.4,
  perSave: 0.6,
  perComment: 0.8,
  perOrder: 1.2,
  perWish: 0.3,
  /** Plafond de l'affinité tirée des interactions (hors abonnement). */
  interactionCap: 4,
  weights: { like: 1, comment: 4, save: 3, share: 5, click: 2 },
  /** Publication déjà aimée ou enregistrée. */
  seen: 0.6,
  /** Poids gardé à chaque nouvelle publication d'une boutique déjà montrée. */
  repeat: 0.75,
} as const;

const HOUR = 3_600_000;

function countBy<T>(list: readonly T[], key: (x: T) => string | undefined): Map<string, number> {
  const m = new Map<string, number>();
  for (const x of list) {
    const k = key(x);
    if (k) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

/** Score de chaque publication, avant la passe de diversité. */
export function scorePosts(posts: readonly Post[], s: FeedSignals, now: string): Map<string, number> {
  const byId = new Map(posts.map((p) => [p.id, p]));
  const shopOf = (id: string) => byId.get(id)?.shopId;
  const kindOf = (id: string) => byId.get(id)?.kind;
  const productShop = new Map<string, string>();
  for (const p of posts) for (const id of p.productIds) productShop.set(id, p.shopId);

  const follows = new Set(s.following);
  const likes = countBy(s.liked, shopOf);
  const saves = countBy([...s.saved, ...s.reposted], shopOf);
  const comments = countBy(s.commented, shopOf);
  const wishes = countBy(s.wishlist, (id) => productShop.get(id));

  // Format préféré : part des interactions sur des vidéos ou des photos (lissée).
  const touched = [...s.liked, ...s.saved, ...s.reposted, ...s.commented];
  const kinds = countBy(touched, kindOf);
  const totalKinds = [...kinds.values()].reduce((a, b) => a + b, 0);

  const liked = new Set(s.liked);
  const saved = new Set(s.saved);
  const t = Date.parse(now);
  const out = new Map<string, number>();

  for (const p of posts) {
    const R = RANKING;
    const interactions =
      (likes.get(p.shopId) ?? 0) * R.perLike +
      (saves.get(p.shopId) ?? 0) * R.perSave +
      (comments.get(p.shopId) ?? 0) * R.perComment +
      (s.orders[p.shopId] ?? 0) * R.perOrder +
      (wishes.get(p.shopId) ?? 0) * R.perWish;
    const affinity = 1 + (follows.has(p.shopId) ? R.follow : 0) + Math.min(interactions, R.interactionCap);

    const w = R.weights;
    const engagement = p.likes * w.like + p.comments * w.comment + p.saves * w.save + p.reposts * w.share + (s.clicks?.[p.id] ?? 0) * w.click;
    const interest = 1 + Math.log10(1 + Math.max(0, engagement));

    const format = 0.8 + 0.4 * (((kinds.get(p.kind) ?? 0) + 1) / (totalKinds + 2));

    const ageHours = Math.max(0, (t - Date.parse(p.createdAt)) / HOUR);
    const freshness = Math.pow(0.5, ageHours / R.halfLifeHours);

    const seen = liked.has(p.id) || saved.has(p.id) ? R.seen : 1;

    out.set(p.id, affinity * interest * format * freshness * seen);
  }
  return out;
}

/** Ordre du fil : meilleur score d'abord, avec la passe de diversité. */
export function rankFeed(posts: readonly Post[], signals: FeedSignals, now: string): Post[] {
  const scores = scorePosts(posts, signals, now);
  // Égalité : la plus récente, puis l'id, pour un ordre stable.
  const pool = [...posts].sort((a, b) => scores.get(b.id)! - scores.get(a.id)! || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
  const shown = new Map<string, number>();
  const out: Post[] = [];
  while (pool.length) {
    const prev = out[out.length - 1]?.shopId;
    let best = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i]!;
      if (p.shopId === prev && pool.some((q) => q.shopId !== prev)) continue;
      const v = scores.get(p.id)! * Math.pow(RANKING.repeat, shown.get(p.shopId) ?? 0);
      if (v > bestScore) {
        bestScore = v;
        best = i;
      }
    }
    const [pick] = pool.splice(best, 1);
    out.push(pick!);
    shown.set(pick!.shopId, (shown.get(pick!.shopId) ?? 0) + 1);
  }
  return out;
}

/** Signaux de l'acheteur connecté (ou de l'invité) tirés de l'état de l'app. */
export function feedSignals(state: AppState): FeedSignals {
  const me = state.auth.session?.accountId;
  const commented: string[] = [];
  for (const [postId, list] of Object.entries(state.content.comments)) if (me && list.some((c) => c.authorId === me)) commented.push(postId);
  const orders: Record<string, number> = {};
  for (const o of Object.values(state.orders)) if (!o.buyerId || o.buyerId === me) orders[o.shopId] = (orders[o.shopId] ?? 0) + 1;
  const clicks: Record<string, number> = {};
  for (const it of Object.values(state.content.items)) if (it.stats.productClicks) clicks[it.id] = it.stats.productClicks;
  const { following, liked, saved, reposted, wishlist } = state.social;
  return { following, liked, saved, reposted, wishlist, commented, orders, clicks };
}

/**
 * Garde l'ordre déjà affiché pendant que l'acheteur fait défiler (comme
 * Facebook, un j'aime ne réordonne pas le fil sous ses doigts) : les
 * publications déjà classées restent à leur place, les nouvelles arrivent en
 * haut dans l'ordre du classement, celles qui ont disparu sont retirées.
 */
export function keepOrder(previous: readonly string[], ranked: readonly Post[]): Post[] {
  if (!previous.length) return [...ranked];
  const at = new Map(previous.map((id, i) => [id, i]));
  const fresh = ranked.filter((p) => !at.has(p.id));
  const kept = ranked.filter((p) => at.has(p.id)).sort((a, b) => at.get(a.id)! - at.get(b.id)!);
  return [...fresh, ...kept];
}
