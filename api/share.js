// Aperçu des liens partagés (WhatsApp, Facebook, etc.) : /s/p/:id (produit) et /s/b/:id (boutique).
// Les robots lisent les balises og:*; une personne est renvoyée tout de suite vers l'app web.
const SUPABASE = 'https://yllteyygjmetckkcxfxx.supabase.co';
const KEY = 'sb_publishable_pWzKFkZxxmaMchNE6nrrZw_ZATVLXnX';
const SITE = 'https://yayo-mobile.vercel.app';
const UUID = /^[0-9a-f-]{36}$/i;
const CODE = /^[A-Z0-9]{6}$/;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fc = (n) => `${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FC`;
const media = (p) => (p ? `${SUPABASE}/storage/v1/object/public/media/${p}` : null);

async function get(path) {
  const r = await fetch(`${SUPABASE}/rest/v1/${path}`, { headers: { apikey: KEY } });
  if (!r.ok) return null;
  const rows = await r.json();
  return rows[0] ?? null;
}

module.exports = async (req, res) => {
  const t = String(req.query.t ?? '');
  const id = String(req.query.id ?? '');
  const ref = String(req.query.r ?? '').toUpperCase();
  const code = CODE.test(ref) ? ref : null;
  let target = SITE;
  let title = 'YA YO';
  let desc = 'La marketplace de Kinshasa : paiement protégé jusqu’à la livraison.';
  let image = null;
  if (UUID.test(id)) {
    try {
      if (t === 'p') {
        const p = await get(`products?select=name,price,shops(name),product_photos(path,position)&id=eq.${id}&status=eq.active&product_photos.order=position.asc`);
        if (p) {
          title = `${p.name} · ${fc(p.price)}`;
          desc = `${p.shops?.name ? `Chez ${p.shops.name} sur YA YO` : 'Sur YA YO'} · paiement protégé jusqu’à la livraison.`;
          image = media(p.product_photos?.[0]?.path);
        }
        target = code ? `${SITE}/r/${code}?p=${id}` : `${SITE}/produit/${id}`;
      } else if (t === 'b') {
        const s = await get(`shops?select=name,tagline,category,commune,avatar_path&id=eq.${id}&status=eq.approved`);
        if (s) {
          title = `${s.name} sur YA YO`;
          desc = s.tagline || [s.category, s.commune].filter(Boolean).join(' · ') || 'Découvre la boutique sur YA YO.';
          image = media(s.avatar_path);
        }
        target = `${SITE}/boutique/${id}`;
      }
    } catch {
      /* aperçu générique */
    }
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
  res.status(200).send(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(title)}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta property="og:site_name" content="YA YO"><meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
${image ? `<meta property="og:image" content="${esc(image)}"><meta name="twitter:card" content="summary_large_image">` : '<meta name="twitter:card" content="summary">'}
<meta property="og:url" content="${esc(`${SITE}${req.url}`)}"><meta name="description" content="${esc(desc)}">
<meta http-equiv="refresh" content="0;url=${esc(target)}"></head>
<body><script>location.replace(${JSON.stringify(target)})</script><p><a href="${esc(target)}">Ouvrir sur YA YO</a></p></body></html>`);
};
