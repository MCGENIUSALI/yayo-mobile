// Envoie à pawaPay les remboursements en file (table pawapay_refunds) et relit ceux restés sans rappel.
// Appelée par la tâche planifiée yayo-remboursements (supabase/cron.sql), jamais par l'app.
// « Verify JWT » coupé : la fonction exige l'en-tête x-cron-secret = secret CRON_SECRET.
// Rejouable sans risque : refundId = clé de la ligne, pawaPay ignore les doublons.
import { admin, fetchRefund, paymentConfigProblem, pawa, settleRefund } from '../_shared/pawapay.ts';
import { readSendResponse, refundRequest, type RefundRow } from '../_shared/refunds.ts';

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply({ error: 'POST attendu' }, 405);
  const secret = Deno.env.get('CRON_SECRET');
  if (!secret || req.headers.get('x-cron-secret') !== secret) return reply({ error: 'Non autorisé' }, 401);

  const db = admin();
  // Mêmes deux verrous que les paiements : base et secrets doivent dire la même chose.
  const problem = await paymentConfigProblem(db);
  if (problem) {
    console.error('pawapay-refund : configuration refusée :', problem);
    return reply({ error: 'configuration' }, 503);
  }
  const now = () => new Date().toISOString();
  const done = { accepted: 0, retry: 0, rejected: 0, checked: 0 };

  // 1) Remboursements en file : un seul par paiement à la fois (pawaPay refuse le suivant tant que le premier tourne).
  const { data: due, error } = await db.rpc('pawapay_refunds_due', { p_limit: 20 });
  if (error) return reply({ error: error.message }, 500);
  for (const row of (due ?? []) as RefundRow[]) {
    const tries = row.tries + 1;
    let httpStatus = 0;
    let body: unknown = null;
    try {
      const res = await pawa('/v2/refunds', { method: 'POST', body: JSON.stringify(refundRequest(row)), signal: AbortSignal.timeout(15000) });
      httpStatus = res.status;
      body = await res.json().catch(() => null);
    } catch {
      // Réseau coupé : rien n'est conclu, la ligne reste en file.
      await db.from('pawapay_refunds').update({ tries, failure_code: 'NETWORK', updated_at: now() }).eq('refund_id', row.refund_id).eq('status', 'queued');
      done.retry++;
      continue;
    }
    let out = readSendResponse(httpStatus, body, tries);
    if (out.status === 'check') {
      // Réponse inconnue : l'argent a peut-être bougé. Si pawaPay connaît la demande, elle est partie.
      const known = await fetchRefund(row.refund_id).catch(() => null);
      out = known ? { status: 'accepted' } : { status: 'queued', failure_code: `HTTP_${httpStatus}` };
    }
    const failure = 'failure_code' in out ? out.failure_code : null;
    await db.from('pawapay_refunds').update({ status: out.status, failure_code: failure, tries, updated_at: now() }).eq('refund_id', row.refund_id).eq('status', 'queued');
    if (out.status === 'rejected') {
      await db.from('order_events').insert({ order_id: row.order_id, actor: 'payment_provider', type: 'refund.rejected', detail: failure });
      console.error('pawapay-refund : refusé', row.refund_id, failure);
      done.rejected++;
    } else if (out.status === 'accepted') done.accepted++;
    else done.retry++;
  }

  // 2) Envoyés sans rappel depuis 3 min : on relit le statut chez pawaPay.
  const { data: stale } = await db.rpc('pawapay_refunds_to_check', { p_limit: 20 });
  for (const row of (stale ?? []) as RefundRow[]) {
    try {
      const r = await fetchRefund(row.refund_id);
      if (r) await settleRefund(db, row, r);
      else await db.from('pawapay_refunds').update({ updated_at: now() }).eq('refund_id', row.refund_id);
      done.checked++;
    } catch (e) {
      console.error('pawapay-refund : relecture', row.refund_id, e instanceof Error ? e.message : e);
    }
  }
  return reply({ ok: true, ...done });
});
