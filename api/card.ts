import { fc, previewFor, type Preview } from './_shared';

// Node (et non Edge) : le moteur d'image de @vercel/og ne se charge pas dans une fonction Edge hors Next.js.
export const config = { runtime: 'nodejs', maxDuration: 20 };

/**
 * Carte de l'aperçu en portrait (4:5) : la photo du produit en grand, le nom, le prix et la boutique
 * dessous. Pour une boutique : sa grande image en fond, son logo, son nom et sa phrase.
 */

type Node = { type: string; props: Record<string, unknown> };
const h = (type: string, props: Record<string, unknown>, ...children: (Node | string | null | false)[]): Node => {
  const kids = children.filter((c) => c !== null && c !== false);
  return { type, props: { ...props, children: kids.length === 0 ? undefined : kids.length === 1 ? kids[0] : kids } };
};
const ORANGE = '#FB7800';
// Aperçu en portrait (4:5), comme une photo de mode : dessiné en 1080 × 1350, rendu en 480 × 600
// (moins de pixels que l'ancienne carte 800 × 420, l'image reste légère pour WhatsApp).
const DW = 1080;
const DH = 1350;
const W = 480;
const H = 600;
const k = W / DW;

/** Inter (la police de l'app), servie par le site (dossier public/fonts) : sans elle, la carte n'a pas de gras. */
async function fonts(origin: string) {
  const load = async (file: string) => {
    try {
      const r = await fetch(`${origin}/fonts/${file}`);
      if (!r.ok) return null;
      const buf = await r.arrayBuffer();
      // Un vrai fichier TrueType commence par 00 01 00 00 : sinon (page HTML…), on s'en passe.
      const head = new Uint8Array(buf, 0, 4);
      return head[0] === 0 && head[1] === 1 && head[2] === 0 && head[3] === 0 ? buf : null;
    } catch {
      return null;
    }
  };
  const [regular, bold] = await Promise.all([load('Inter_400Regular.ttf'), load('Inter_700Bold.ttf')]);
  return [
    ...(regular ? [{ name: 'Inter', data: regular, weight: 400 as const, style: 'normal' as const }] : []),
    ...(bold ? [{ name: 'Inter', data: bold, weight: 700 as const, style: 'normal' as const }] : []),
  ];
}

const INK = '#0A0A0B';
const MUTE = '#6B6B72';

function badge(dark = false): Node {
  return h(
    'div',
    { style: { display: 'flex', alignItems: 'center', gap: 10 } },
    h('div', { style: { display: 'flex', fontSize: 40, fontWeight: 700, color: dark ? '#fff' : INK } }, 'YA'),
    h('div', { style: { display: 'flex', fontSize: 36, fontWeight: 700, color: dark ? INK : '#fff', background: dark ? '#fff' : INK, borderRadius: 12, padding: '2px 14px' } }, 'YO!'),
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((w) => w[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function logo(p: Preview, size: number): Node {
  const s = p.shop!;
  if (s.logo) return h('img', { src: s.logo, width: size, height: size, style: { borderRadius: size / 4, objectFit: 'cover' } });
  return h(
    'div',
    { style: { display: 'flex', width: size, height: size, borderRadius: size / 4, background: INK, color: '#fff', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.4, fontWeight: 700 } },
    initials(s.name),
  );
}

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 2)}…` : s);

/** Produit, publication liée à un produit, lien de paiement : la photo en grand, le nom et le prix dessous. */
function productCard(p: Preview): Node {
  const pr = p.product!;
  const off = pr.compareAt && pr.compareAt > pr.price ? Math.round((1 - pr.price / pr.compareAt) * 100) : 0;
  const PHOTO = 960;
  const note =
    p.kind === 'publication' && p.caption
      ? `« ${cut(p.caption, 54)} »`
      : p.kind === 'lien'
        ? p.qty && p.qty > 1
          ? `Lien de paiement · ${p.qty} articles`
          : 'Lien de paiement'
        : null;
  return h(
    'div',
    { style: { display: 'flex', flexDirection: 'column', width: DW, height: DH, background: '#fff' } },
    h(
      'div',
      { style: { display: 'flex', width: DW, height: PHOTO, position: 'relative', background: '#F2F2F4' } },
      pr.photo ? h('img', { src: pr.photo, width: DW, height: PHOTO, style: { objectFit: 'cover' } }) : null,
      off
        ? h('div', { style: { display: 'flex', position: 'absolute', top: 40, left: 40, fontSize: 44, fontWeight: 700, color: '#fff', background: ORANGE, borderRadius: 14, padding: '6px 18px' } }, `-${off}\u00a0%`)
        : null,
    ),
    h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', justifyContent: 'space-between', flexGrow: 1, padding: '34px 52px 40px' } },
      h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: 12 } },
        h('div', { style: { display: 'flex', fontSize: 52, lineHeight: 1.12, fontWeight: 700, color: INK } }, cut(pr.name, 34)),
        h(
          'div',
          { style: { display: 'flex', alignItems: 'baseline', gap: 20 } },
          h('div', { style: { display: 'flex', fontSize: 64, fontWeight: 700, color: INK, whiteSpace: 'nowrap' } }, fc(pr.price * (p.qty && p.qty > 1 ? p.qty : 1))),
          off ? h('div', { style: { display: 'flex', fontSize: 36, color: MUTE, textDecoration: 'line-through', whiteSpace: 'nowrap' } }, fc(pr.compareAt!)) : null,
        ),
        note ? h('div', { style: { display: 'flex', fontSize: 34, color: p.kind === 'lien' ? ORANGE : MUTE, fontWeight: p.kind === 'lien' ? 700 : 400 } }, note) : null,
      ),
      h(
        'div',
        { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' } },
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 16 } },
          logo(p, 64),
          h('div', { style: { display: 'flex', fontSize: 34, color: MUTE, fontWeight: 700 } }, cut(p.shop!.name, 26)),
        ),
        badge(),
      ),
    ),
  );
}

/** Boutique (ou publication sans produit) : la grande image en fond, le logo, le nom et la phrase. */
function shopCard(p: Preview): Node {
  const s = p.shop!;
  return h(
    'div',
    { style: { display: 'flex', width: DW, height: DH, background: INK, position: 'relative' } },
    s.cover ? h('img', { src: s.cover, width: DW, height: DH, style: { position: 'absolute', top: 0, left: 0, objectFit: 'cover' } }) : null,
    h('div', { style: { display: 'flex', position: 'absolute', top: 0, left: 0, width: DW, height: DH, backgroundImage: 'linear-gradient(180deg, rgba(10,10,11,0.15) 0%, rgba(10,10,11,0) 35%, rgba(10,10,11,0.85) 100%)' } }),
    h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: DW, height: DH, padding: '56px 60px' } },
      h('div', { style: { display: 'flex', justifyContent: 'flex-end' } }, badge(true)),
      h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: 26 } },
        logo(p, 140),
        h('div', { style: { display: 'flex', fontSize: 84, lineHeight: 1.05, fontWeight: 700, color: '#fff' } }, cut(s.name, 28)),
        p.kind === 'publication' && p.caption
          ? h('div', { style: { display: 'flex', fontSize: 40, lineHeight: 1.25, color: '#fff' } }, `« ${cut(p.caption, 80)} »`)
          : s.tagline
            ? h('div', { style: { display: 'flex', fontSize: 40, lineHeight: 1.25, color: '#fff' } }, cut(s.tagline, 80))
            : null,
        s.products
          ? h('div', { style: { display: 'flex' } }, h('div', { style: { display: 'flex', fontSize: 32, color: INK, background: '#fff', borderRadius: 999, padding: '12px 26px', fontWeight: 700 } }, `${s.products} produit${s.products > 1 ? 's' : ''}`))
          : null,
      ),
    ),
  );
}

function genericCard(): Node {
  return h(
    'div',
    { style: { display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: 40, width: DW, height: DH, background: '#fff', padding: '0 90px' } },
    h(
      'div',
      { style: { display: 'flex', alignItems: 'center', gap: 20 } },
      h('div', { style: { display: 'flex', fontSize: 150, fontWeight: 700, color: INK } }, 'YA'),
      h('div', { style: { display: 'flex', fontSize: 134, fontWeight: 700, color: '#fff', background: INK, borderRadius: 28, padding: '6px 36px' } }, 'YO!'),
    ),
    h('div', { style: { display: 'flex', fontSize: 56, fontWeight: 700, color: INK, textAlign: 'center' } }, 'La mode de Kinshasa'),
    h('div', { style: { display: 'flex', fontSize: 38, color: MUTE, textAlign: 'center' } }, 'Des boutiques vérifiées, livrées chez toi'),
  );
}

export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const origin = `${req.headers.get('x-forwarded-proto') ?? 'https'}://${req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? url.host}`;
  const kind = url.searchParams.get('kind');
  const p = await previewFor(kind, url.searchParams.get('id'), null);
  const node = p.product ? productCard(p) : (p.kind === 'boutique' || p.kind === 'publication') && p.shop ? shopCard(p) : genericCard();
  // Dessinée en 1080 × 1350, rendue en 480 × 600 : l'image reste légère (WhatsApp ignore les images trop lourdes).
  const root = h('div', { style: { display: 'flex', width: W, height: H, overflow: 'hidden' } }, h('div', { style: { display: 'flex', transform: `scale(${k})`, transformOrigin: 'top left' } }, node));
  // @vercel/og n'existe qu'en module ES : import dynamique, la fonction Vercel étant compilée en CommonJS.
  const { ImageResponse } = await import('@vercel/og');
  const loaded = await fonts(origin);
  return new ImageResponse(root as unknown as React.ReactElement, {
    width: W,
    height: H,
    // Une liste vide remplacerait la police par défaut et la carte sortirait vide.
    ...(loaded.length ? { fonts: loaded } : {}),
    headers: { 'cache-control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800' },
  });
}
