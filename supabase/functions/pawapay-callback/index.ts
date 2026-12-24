// Rappel de pawaPay quand une demande atteint son statut final.
// Le contenu reçu n'est pas cru : seul le depositId sert, et le statut est relu
// chez pawaPay avec notre jeton avant de valider ou refuser le paiement.
import { admin, fetchDeposit, fetchPayout, fetchRefund, settle, settleRefund, settleWithdrawal, UUID } from '../_shared/pawapay.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('POST attendu', { status: 405 });
  const body = await req.json().catch(() => null);
  const depositId = body?.depositId;
  // Versement d'un retrait de gains : même règle, statut relu chez pawaPay.
  const payoutId = body?.payoutId;
  if (typeof payoutId === 'string' && UUID.test(payoutId)) return settlePayout(payoutId);
  // Remboursement d'une commande (annulée ou litige) : même règle, statut relu chez pawaPay.
  const refundId = body?.refundId;
  if (typeof refundId === 'string' && UUID.test(refundId)) return settleRefundCallback(refundId);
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

async function settlePayout(payoutId: string): Promise<Response> {
  const db = admin();
  const { data: w } = await db.from('affiliate_withdrawals').select('id, amount, status').eq('id', payoutId).maybeSingle();
  // pawaPay nomme parfois « payoutId » l'identifiant d'un remboursement : on regarde aussi la file des remboursements.
  if (!w) return settleRefundCallback(payoutId);
  if (w.status !== 'requested' && w.status !== 'accepted') return new Response('déjà traité', { status: 200 });
  try {
    const p = await fetchPayout(payoutId);
    if (!p) return new Response('introuvable chez pawaPay', { status: 200 });
    return new Response(await settleWithdrawal(db, w, p), { status: 200 });
  } catch (e) {
    console.error('pawapay-callback payout', payoutId, e instanceof Error ? e.message : e);
    return new Response('réessayer', { status: 500 });
  }
}

async function settleRefundCallback(refundId: string): Promise<Response> {
  const db = admin();
  const { data: row } = await db.from('pawapay_refunds').select('refund_id, order_id, amount, currency, status').eq('refund_id', refundId).maybeSingle();
  if (!row) return new Response('ignoré', { status: 200 });
  if (row.status !== 'queued' && row.status !== 'accepted') return new Response('déjà traité', { status: 200 });
  try {
    const r = await fetchRefund(refundId);
    if (!r) return new Response('introuvable chez pawaPay', { status: 200 });
    return new Response(await settleRefund(db, row, r), { status: 200 });
  } catch (e) {
    console.error('pawapay-callback refund', refundId, e instanceof Error ? e.message : e);
    return new Response('réessayer', { status: 500 });
  }
}
