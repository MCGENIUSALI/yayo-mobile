import { fc, previewFor, type Preview } from './_shared';

// Node (et non Edge) : le moteur d'image de @vercel/og ne se charge pas dans une fonction Edge hors Next.js.
export const config = { runtime: 'nodejs', maxDuration: 20 };

/**
 * Carte 1200 × 630 de l'aperçu : la photo du produit à gauche, le nom, le prix et la boutique à
 * droite, la garantie YA YO en bas. Pour une boutique : son logo, son nom et sa phrase.
 */

type Node = { type: string; props: Record<string, unknown> };
const h = (type: string, props: Record<string, unknown>, ...children: (Node | string | null | false)[]): Node => {
  const kids = children.filter((c) => c !== null && c !== false);
  return { type, props: { ...props, children: kids.length === 0 ? undefined : kids.length === 1 ? kids[0] : kids } };
};
const ORANGE = '#FB7800';
const W = 800;
const H = 420;
const k = W / 1200;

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

function badge(): Node {
  return h(
    'div',
    { style: { display: 'flex', alignItems: 'center', gap: 10 } },
    h('div', { style: { display: 'flex', fontSize: 34, fontWeight: 700, color: INK } }, 'YA'),
    h('div', { style: { display: 'flex', fontSize: 30, fontWeight: 700, color: '#fff', background: INK, borderRadius: 10, padding: '2px 12px' } }, 'YO!'),
  );
}

function guarantee(text: string): Node {
  return h(
    'div',
    { style: { display: 'flex', alignItems: 'center', gap: 12, background: '#E6F6F1', color: '#00795F', borderRadius: 999, padding: '12px 22px', fontSize: 24, fontWeight: 600 } },
    h('div', { style: { display: 'flex', width: 14, height: 14, borderRadius: 7, background: '#00957A' } }),
    text,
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

function productCard(p: Preview): Node {
  const pr = p.product!;
  const off = pr.compareAt && pr.compareAt > pr.price ? Math.round((1 - pr.price / pr.compareAt) * 100) : 0;
  return h(
    'div',
    { style: { display: 'flex', width: 1200, height: 630, background: '#fff' } },
    pr.photo
      ? h('img', { src: pr.photo, width: 630, height: 630, style: { objectFit: 'cover' } })
      : h('div', { style: { display: 'flex', width: 630, height: 630, background: '#F2F2F4' } }),
    h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: 570, padding: '48px 52px' } },
      h(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: 22 } },
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 14 } },
          logo(p, 56),
          h('div', { style: { display: 'flex', fontSize: 28, color: MUTE, fontWeight: 600 } }, p.shop!.name),
        ),
        h('div', { style: { display: 'flex', fontSize: 54, lineHeight: 1.1, fontWeight: 700, color: INK } }, pr.name.length > 48 ? `${pr.name.slice(0, 46)}…` : pr.name),
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' } },
          h('div', { style: { display: 'flex', fontSize: 60, fontWeight: 700, color: INK, whiteSpace: 'nowrap' } }, fc(pr.price * (p.qty && p.qty > 1 ? p.qty : 1))),
          off ? h('div', { style: { display: 'flex', fontSize: 30, color: MUTE, textDecoration: 'line-through', whiteSpace: 'nowrap' } }, fc(pr.compareAt!)) : null,
          off ? h('div', { style: { display: 'flex', fontSize: 28, fontWeight: 700, color: '#fff', background: ORANGE, borderRadius: 10, padding: '4px 12px' } }, `-${off}\u00a0%`) : null,
        ),
        p.kind === 'publication' && p.caption
          ? h('div', { style: { display: 'flex', fontSize: 28, lineHeight: 1.3, color: MUTE } }, `« ${p.caption.length > 70 ? `${p.caption.slice(0, 68)}…` : p.caption} »`)
          : null,
        p.kind === 'lien' ? h('div', { style: { display: 'flex', fontSize: 28, color: ORANGE, fontWeight: 700 } }, p.qty && p.qty > 1 ? `Lien de paiement · ${p.qty} articles` : 'Lien de paiement') : null,
      ),
      h('div', { style: { display: 'flex', flexDirection: 'column', gap: 26 } }, guarantee('Payé au vendeur après ta livraison'), badge()),
    ),
  );
}

function shopCard(p: Preview): Node {
  const s = p.shop!;
  return h(
    'div',
    { style: { display: 'flex', width: 1200, height: 630, background: INK, position: 'relative' } },
    s.cover ? h('img', { src: s.cover, width: 1200, height: 630, style: { position: 'absolute', top: 0, left: 0, objectFit: 'cover', opacity: 0.45 } }) : null,
    h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: 1200, height: 630, padding: '56px 64px' } },
      h(
        'div',
        { style: { display: 'flex', alignItems: 'center', gap: 28 } },
        logo(p, 132),
        h(
          'div',
          { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
          h('div', { style: { display: 'flex', fontSize: 30, color: 'rgba(255,255,255,0.75)' } }, 'Bienvenue chez'),
          h('div', { style: { display: 'flex', fontSize: 72, fontWeight: 700, color: '#fff' } }, s.name),
        ),
      ),
      s.tagline ? h('div', { style: { display: 'flex', fontSize: 38, color: '#fff', maxWidth: 1000 } }, s.tagline) : null,
      h(
        'div',
        { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' } },
        h(
          'div',
          { style: { display: 'flex', gap: 16 } },
          s.products ? h('div', { style: { display: 'flex', fontSize: 26, color: INK, background: '#fff', borderRadius: 999, padding: '12px 22px', fontWeight: 700 } }, `${s.products} produit${s.products > 1 ? 's' : ''}`) : null,
          h('div', { style: { display: 'flex', fontSize: 26, color: '#fff', background: ORANGE, borderRadius: 999, padding: '12px 22px', fontWeight: 700 } }, 'Paiement protégé'),
        ),
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 10 } },
          h('div', { style: { display: 'flex', fontSize: 34, fontWeight: 700, color: '#fff' } }, 'YA'),
          h('div', { style: { display: 'flex', fontSize: 30, fontWeight: 700, color: INK, background: '#fff', borderRadius: 10, padding: '2px 12px' } }, 'YO!'),
        ),
      ),
    ),
  );
}

function genericCard(): Node {
  return h(
    'div',
    { style: { display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 30, width: 1200, height: 630, background: '#fff', padding: '0 90px' } },
    h(
      'div',
      { style: { display: 'flex', alignItems: 'center', gap: 16 } },
      h('div', { style: { display: 'flex', fontSize: 96, fontWeight: 700, color: INK } }, 'YA'),
      h('div', { style: { display: 'flex', fontSize: 86, fontWeight: 700, color: '#fff', background: INK, borderRadius: 20, padding: '4px 26px' } }, 'YO!'),
    ),
    h('div', { style: { display: 'flex', fontSize: 46, fontWeight: 700, color: INK } }, 'Achète en toute confiance à Kinshasa'),
    guarantee('Le vendeur n’est payé qu’après ta livraison'),
  );
}

export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const origin = `${req.headers.get('x-forwarded-proto') ?? 'https'}://${req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? url.host}`;
  const kind = url.searchParams.get('kind');
  const p = await previewFor(kind, url.searchParams.get('id'), null);
  const node = p.product ? productCard(p) : (p.kind === 'boutique' || p.kind === 'publication') && p.shop ? shopCard(p) : genericCard();
  // Dessinée en 1200 × 630, rendue en 800 × 420 : l'image reste légère (WhatsApp ignore les images trop lourdes).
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
