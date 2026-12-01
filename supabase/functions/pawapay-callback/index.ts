// Rappel de pawaPay quand une demande atteint son statut final.
// Le contenu reçu n'est pas cru : seul le depositId sert, et le statut est relu
// chez pawaPay avec notre jeton avant de valider ou refuser le paiement.
import { admin, fetchDeposit, settle, UUID } from '../_shared/pawapay.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('POST attendu', { status: 405 });
  const body = await req.json().catch(() => null);
  const depositId = body?.depositId;
  // Inconnu ou mal formé : 200 pour que pawaPay n'insiste pas, rien n'est changé.
  if (typeof depositId !== 'string' || !UUID.test(depositId)) return new Response('ignoré', { status: 200 });

  const db = admin();
  const { data: row } = await db.from('pawapay_deposits').select('*').eq('deposit_id', depositId).maybeSingle();
  if (!row) return new Response('ignoré', { status: 200 });
  if (row.status === 'completed' || row.status === 'failed' || row.status === 'review') return new Response('déjà traité', { status: 200 });

  try {
    const d = await fetchDeposit(depositId);
    if (!d) return new Response('introuvable chez pawaPay', { status: 200 });
    const s = await settle(db, row, d);
    return new Response(s, { status: 200 });
  } catch (e) {
    // Erreur passagère : 500 pour que pawaPay renvoie le rappel plus tard.
    console.error('pawapay-callback', depositId, e instanceof Error ? e.message : e);
    return new Response('réessayer', { status: 500 });
  }
});
