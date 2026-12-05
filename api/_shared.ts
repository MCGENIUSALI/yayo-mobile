/**
 * Aperçus des liens partagés (WhatsApp, Facebook, SMS…) : les robots de ces applis ne lancent
 * pas le JavaScript de l'app web, ils lisent seulement les balises <meta> de la page. Ces
 * fonctions Vercel lisent le produit, la boutique ou le lien de paiement dans Supabase (clé
 * publique, mêmes droits qu'un visiteur) et écrivent ces balises.
 */

// Clé publique (« publishable ») : déjà dans vercel.json et dans l'app, elle n'ouvre que ce qu'un visiteur voit.
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://yllteyygjmetckkcxfxx.supabase.co';
const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_pWzKFkZxxmaMchNE6nrrZw_ZATVLXnX';

export type Kind = 'produit' | 'boutique' | 'lien' | 'ref' | 'publication';

export interface Preview {
  kind: Kind;
  title: string;
  description: string;
  /** Adresse publique de la page (balise og:url). */
  path: string;
  /** Pour la carte image. */
  product?: { name: string; price: number; compareAt: number | null; photo: string | null };
  shop?: { name: string; logo: string | null; tagline: string | null; products?: number; cover?: string | null };
  /** Lien de paiement : quantité. */
  qty?: number;
  /** Publication : sa légende, montrée sur la carte image. */
  caption?: string;
}

export const mediaUrl = (path: string | null | undefined) => (path ? `${SUPABASE_URL}/storage/v1/object/public/media/${path.split('/').map(encodeURIComponent).join('/')}` : null);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE = /^[A-Za-z0-9_-]{4,40}$/;

async function rest<T>(path: string): Promise<T | null> {
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${SUPABASE_KEY}` } });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}
async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T | null> {
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${SUPABASE_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify(args),
    });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

export const fc = (n: number) => `${Math.round(n).toLocaleString('fr-FR').replace(/ | /g, ' ')} FC`;

const GENERIC: Preview = {
  kind: 'ref',
  title: 'YA YO! · Achète en toute confiance à Kinshasa',
  description: 'Mode, électronique, beauté : des boutiques vérifiées. Le vendeur n’est payé qu’après ta livraison.',
  path: '/',
};

interface ProductRow {
  id: string;
  name: string;
  short_name: string | null;
  price: number;
  compare_at: number | null;
  description: string | null;
  status: string;
  product_photos: { path: string; position: number }[];
  shops: { id: string; name: string; avatar_path: string | null; tagline: string | null; status: string } | null;
}

export async function productPreview(id: string): Promise<Preview> {
  if (!UUID.test(id)) return GENERIC;
  const rows = await rest<ProductRow[]>(
    `products?id=eq.${id}&status=eq.active&select=id,name,short_name,price,compare_at,description,status,product_photos(path,position),shops(id,name,avatar_path,tagline,status)`,
  );
  const p = rows?.[0];
  if (!p || p.shops?.status !== 'approved') return GENERIC;
  const photo = [...(p.product_photos ?? [])].sort((a, b) => a.position - b.position)[0]?.path ?? null;
  const off = p.compare_at && p.compare_at > p.price ? ` (-${Math.round((1 - p.price / p.compare_at) * 100)} %)` : '';
  return {
    kind: 'produit',
    title: `${p.name} · ${fc(p.price)}${off}`,
    description: `Chez ${p.shops.name} sur YA YO. Paiement protégé : le vendeur n’est payé qu’après ta livraison.`,
    path: `/produit/${p.id}`,
    product: { name: p.name, price: p.price, compareAt: p.compare_at, photo: mediaUrl(photo) },
    shop: { name: p.shops.name, logo: mediaUrl(p.shops.avatar_path), tagline: p.shops.tagline },
  };
}

interface PostRow {
  id: string;
  kind: string;
  caption: string;
  media_paths: string[];
  poster_path: string | null;
  shop_id: string;
  post_products: { position: number; product_id: string }[];
}

/**
 * Publication du fil (photo ou vidéo) liée à un produit : l'aperçu montre la photo de la
 * publication, sa légende, et le nom et le prix du produit lié.
 */
export async function postPreview(id: string): Promise<Preview> {
  if (!UUID.test(id)) return GENERIC;
  // La politique « publication : visible » ne laisse lire que les publications publiées.
  const rows = await rest<PostRow[]>(`posts?id=eq.${id}&select=id,kind,caption,media_paths,poster_path,shop_id,post_products(position,product_id)`);
  const post = rows?.[0];
  if (!post) return GENERIC;
  const linked = [...(post.post_products ?? [])].sort((a, b) => a.position - b.position)[0]?.product_id;
  const caption = post.caption.replace(/\s+/g, ' ').trim();
  const short = caption.length > 90 ? `${caption.slice(0, 88)}…` : caption;
  const photo = mediaUrl(post.kind === 'video' ? (post.poster_path ?? post.media_paths[0]) : (post.media_paths[0] ?? post.poster_path));
  const path = `/publication/${post.id}`;
  if (linked) {
    const p = await productPreview(linked);
    if (p.kind === 'produit' && p.product) {
      return {
        ...p,
        kind: 'publication',
        description: `${short ? `« ${short} » · ` : ''}Chez ${p.shop?.name ?? 'YA YO'}. Paiement protégé : le vendeur n’est payé qu’après ta livraison.`,
        path,
        caption: short || undefined,
        product: { ...p.product, photo: photo ?? p.product.photo },
      };
    }
  }
  const shop = await shopPreview(post.shop_id);
  if (shop.kind !== 'boutique') return GENERIC;
  return {
    ...shop,
    kind: 'publication',
    title: short ? `${shop.shop!.name} : ${short}` : `${shop.shop!.name} sur YA YO`,
    description: 'Publication sur YA YO. Paiement protégé jusqu’à la livraison.',
    path,
    caption: short || undefined,
    shop: { ...shop.shop!, cover: photo ?? shop.shop!.cover },
  };
}

interface ShopRow {
  id: string;
  name: string;
  avatar_path: string | null;
  tagline: string | null;
  commune: string | null;
  category: string | null;
  products: { count: number }[];
}

export async function shopPreview(id: string): Promise<Preview> {
  if (!UUID.test(id)) return GENERIC;
  const rows = await rest<ShopRow[]>(`shops?id=eq.${id}&status=eq.approved&select=id,name,avatar_path,tagline,commune,category,products(count)`);
  const s = rows?.[0];
  if (!s) return GENERIC;
  const count = s.products?.[0]?.count ?? 0;
  const look = await rpc<{ slogan?: string | null; banner_path?: string | null; site?: { name?: string; shareTitle?: string } | null } | null>('shop_look', { p_shop: id });
  const firstPhoto = await rest<{ path: string }[]>(`product_photos?select=path,products!inner(shop_id,status)&products.shop_id=eq.${id}&products.status=eq.active&position=eq.0&limit=1`);
  const name = look?.site?.name || s.name;
  const where = [s.category, s.commune].filter(Boolean).join(' · ');
  return {
    kind: 'boutique',
    title: look?.site?.shareTitle || `${name} sur YA YO`,
    description: [look?.slogan || s.tagline, `${count} produit${count > 1 ? 's' : ''}${where ? ` · ${where}` : ''}`, 'Paiement protégé jusqu’à la livraison.'].filter(Boolean).join(' · '),
    path: `/boutique/${s.id}`,
    shop: { name, logo: mediaUrl(s.avatar_path), tagline: look?.slogan || s.tagline, products: count, cover: mediaUrl(look?.banner_path ?? firstPhoto?.[0]?.path ?? null) },
  };
}

interface PayLinkRow {
  code: string;
  qty: number;
  available: boolean;
  product: { id: string; name: string; price: number; compare_at: number | null; photo: string | null };
  shop: { id: string; name: string };
}

export async function payLinkPreview(code: string): Promise<Preview> {
  if (!CODE.test(code)) return GENERIC;
  const r = await rpc<PayLinkRow>('open_payment_link', { p_code: code, p_track: false });
  if (!r?.product) return { ...GENERIC, kind: 'lien', title: 'Lien de paiement YA YO', path: `/p/${code}` };
  const total = r.product.price * Math.max(1, r.qty);
  return {
    kind: 'lien',
    title: `${r.product.name}${r.qty > 1 ? ` × ${r.qty}` : ''} · ${fc(total)}`,
    description: `Lien de paiement de ${r.shop.name}. Paie par Mobile Money sur YA YO : le vendeur n’est payé qu’après ta livraison.`,
    path: `/p/${r.code}`,
    qty: r.qty,
    product: { name: r.product.name, price: r.product.price, compareAt: r.product.compare_at, photo: r.product.photo ? (r.product.photo.startsWith('http') ? r.product.photo : mediaUrl(r.product.photo)) : null },
    shop: { name: r.shop.name, logo: null, tagline: null },
  };
}

/** Le bon aperçu selon l'adresse ouverte. */
export async function previewFor(kind: string | null, id: string | null, product: string | null): Promise<Preview> {
  if (!id) return GENERIC;
  if (kind === 'produit') return productPreview(id);
  if (kind === 'boutique') return shopPreview(id);
  if (kind === 'lien') return payLinkPreview(id);
  if (kind === 'publication') return postPreview(id);
  // Lien d'affilié « /r/CODE?p=PRODUIT » : l'aperçu du produit partagé.
  if (kind === 'ref' && product) return { ...(await productPreview(product)), path: `/r/${id}?p=${encodeURIComponent(product)}` };
  return { ...GENERIC, path: `/r/${id}` };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Balises à poser dans le <head> de la page. */
export function metaTags(p: Preview, origin: string, image: string): string {
  const url = `${origin}${p.path}`;
  return [
    `<title>${esc(p.title)}</title>`,
    `<meta name="description" content="${esc(p.description)}" />`,
    `<meta property="og:site_name" content="YA YO!" />`,
    `<meta property="og:type" content="${p.kind === 'produit' || p.kind === 'lien' ? 'product' : p.kind === 'publication' ? 'article' : 'website'}" />`,
    `<meta property="og:locale" content="fr_FR" />`,
    `<meta property="og:title" content="${esc(p.title)}" />`,
    `<meta property="og:description" content="${esc(p.description)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:image" content="${esc(image)}" />`,
    `<meta property="og:image:width" content="800" />`,
    `<meta property="og:image:height" content="420" />`,
    `<meta property="og:image:alt" content="${esc(p.title)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(p.title)}" />`,
    `<meta name="twitter:description" content="${esc(p.description)}" />`,
    `<meta name="twitter:image" content="${esc(image)}" />`,
    p.product ? `<meta property="product:price:amount" content="${p.product.price}" /><meta property="product:price:currency" content="CDF" />` : '',
  ].join('\n    ');
}
