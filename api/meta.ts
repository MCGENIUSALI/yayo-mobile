import { metaTags, previewFor } from './_shared';

export const config = { runtime: 'edge' };

/**
 * /produit/:id, /boutique/:id, /p/:code, /r/:code : la page de l'app web, avec l'aperçu du lien
 * dans le <head> (vercel.json envoie ces adresses ici). Les visiteurs ont la même app qu'avant.
 */
export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const kind = url.searchParams.get('kind');
  const id = url.searchParams.get('id');
  const product = url.searchParams.get('p');
  const origin = `${req.headers.get('x-forwarded-proto') ?? 'https'}://${req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? url.host}`;
  const [shell, preview] = await Promise.all([
    fetch(`${origin}/index.html`).then((r) => (r.ok ? r.text() : null)).catch(() => null),
    previewFor(kind, id, product),
  ]);
  if (!shell) return Response.redirect(`${origin}/`, 302);
  // La carte image est celle du produit partagé, de la boutique ou du lien de paiement.
  const cardId = kind === 'ref' && product ? product : (id ?? '');
  const q = new URLSearchParams({ kind: preview.kind, id: cardId, v: '1' });
  const tags = metaTags(preview, origin, `${origin}/api/card?${q.toString()}`);
  const html = shell.replace(/<title>[^<]*<\/title>/i, '').replace(/<head>/i, `<head>\n    ${tags}`).replace('<html lang="en">', '<html lang="fr">');
  return new Response(html, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400' },
  });
}
