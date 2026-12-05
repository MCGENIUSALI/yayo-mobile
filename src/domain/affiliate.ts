import { DEFAULT_WEB_URL } from './payLinks';

/**
 * Affiliation acheteur (maquettes « Mes gains » p. 20-21 et « Mes ventes d'affiliée » p. 22) :
 * rien à activer. Le système se déclenche quand l'acheteur partage un produit : son lien
 * personnel est créé tout seul, et il gagne la part offerte par la boutique sur chaque achat
 * fait avec ce lien, une fois la commande livrée.
 */

const base = () => (process.env.EXPO_PUBLIC_WEB_URL?.trim() || DEFAULT_WEB_URL).replace(/\/+$/, '');

/** Ce que rapporte le partage d'un produit (FC), ou null si la boutique n'offre pas d'affiliation. */
export function shareGain(price: number, rate: number | null | undefined): number | null {
  if (rate == null || !(rate > 0) || !(price > 0)) return null;
  return Math.floor((price * rate) / 100);
}

/**
 * Lien partagé d'un produit : l'adresse de la fiche produit, avec le code de l'acheteur.
 * C'est cette adresse qui donne l'aperçu (photo, nom, prix) dans WhatsApp.
 */
export function productShareUrl(productId: string, code?: string | null): string {
  return `${base()}/produit/${encodeURIComponent(productId)}${code ? `?ref=${encodeURIComponent(code)}` : ''}`;
}
export function shopShareUrl(shopId: string, code?: string | null): string {
  return `${base()}/boutique/${encodeURIComponent(shopId)}${code ? `?ref=${encodeURIComponent(code)}` : ''}`;
}

/**
 * Lien d'une publication du fil : l'aperçu montre la photo de la publication et le produit lié.
 * Le code de l'acheteur suit, comme pour un produit : partager une publication, c'est partager son produit.
 */
export function postShareUrl(postId: string, code?: string | null): string {
  return `${base()}/publication/${encodeURIComponent(postId)}${code ? `?ref=${encodeURIComponent(code)}` : ''}`;
}

/** Texte du message : court, le lien en dernier pour que l'aperçu s'affiche sous le texte. */
export function productShareText(p: { name: string; price: string; shop: string }, url: string): string {
  return `${p.name} à ${p.price} chez ${p.shop} sur YA YO. Paiement protégé : le vendeur n’est payé qu’après la livraison.\n${url}`;
}
export function postShareText(p: { shop: string; caption: string; product?: { name: string; price: string } }, url: string): string {
  const caption = p.caption.replace(/\s+/g, ' ').trim();
  const short = caption.length > 80 ? `${caption.slice(0, 78)}…` : caption;
  const what = p.product ? `${p.product.name} à ${p.product.price} chez ${p.shop}` : p.shop;
  return `${short ? `« ${short} » · ` : ''}${what} sur YA YO. Paiement protégé jusqu’à la livraison.\n${url}`;
}
export function shopShareText(s: { name: string; slogan?: string }, url: string): string {
  return `${s.name} sur YA YO${s.slogan ? ` · ${s.slogan}` : ''}. Paiement protégé jusqu’à la livraison.\n${url}`;
}

/** Les produits à partager en premier : ceux qui rapportent le plus. */
export function bestToShare<T extends { id: string; price: number; stock: number; shopId: string }>(items: T[], rateOf: (shopId: string) => number | null | undefined, n = 3): (T & { gain: number })[] {
  return items
    .filter((p) => p.stock > 0)
    .map((p) => ({ ...p, gain: shareGain(p.price, rateOf(p.shopId)) ?? 0 }))
    .filter((p) => p.gain > 0)
    .sort((a, b) => b.gain - a.gain)
    .slice(0, n);
}
