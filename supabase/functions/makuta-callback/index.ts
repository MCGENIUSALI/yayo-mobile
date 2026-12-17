// Rappel de Makuta : { scope, status, message, txnId, callbackReference }, envoyé SANS signature.
// Le contenu n'est donc pas cru : txnId sert seulement à retrouver la ligne, et le statut
// est relu chez Makuta par un GET signé avant de valider ou refuser le paiement.
import { admin } from '../_shared/pawapay.ts';
import { makutaFetch, makutaSettle } from '../_shared/makutaFlow.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('POST attendu', { status: 405 });
  const body = await req.json().catch(() => null);
  const txnId = typeof body?.txnId === 'string' ? body.txnId.slice(0, 200) : '';
  // Inconnu ou mal formé : 200 pour que Makuta n'insiste pas, rien n'est changé.
  if (!txnId) return new Response('ignoré', { status: 200 });

  const db = admin();
  // La doc ne dit pas clairement si txnId est l'id Makuta ou notre thirdPartyReference : on accepte les deux.
  let { data: row } = await db.from('makuta_transactions').select('*').eq('makuta_id', txnId).maybeSingle();
  if (!row && UUID.test(txnId)) ({ data: row } = await db.from('makuta_transactions').select('*').eq('id', txnId).maybeSingle());
  if (!row || !row.makuta_id) return new Response('ignoré', { status: 200 });
  if (!['initiating', 'accepted'].includes(row.status)) return new Response('déjà traité', { status: 200 });

  try {
    const t = await makutaFetch(row.makuta_id);
    if (!t) return new Response('introuvable chez Makuta', { status: 200 });
    return new Response(await makutaSettle(db, row, t), { status: 200 });
  } catch (e) {
    // Erreur passagère : 500 pour que Makuta renvoie le rappel plus tard.
    console.error('makuta-callback', txnId, e instanceof Error ? e.message : e);
    return new Response('réessayer', { status: 500 });
  }
});
