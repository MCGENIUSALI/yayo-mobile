// Envoie à Makuta les remboursements en file (makuta_payouts, kind = refund) et relit les
// versements restés sans rappel. Appelée par la tâche planifiée yayo-remboursements
// (supabase/cron.sql), jamais par l'app. « Verify JWT » coupé : en-tête x-cron-secret = CRON_SECRET.
// Rejouable sans risque : une ligne n'est envoyée que tant qu'elle est « queued ».
import { admin, paymentConfigProblem } from '../_shared/pawapay.ts';
import { makutaFetch, makutaSendPayout, makutaSettlePayout, type MakutaPayoutRow } from '../_shared/makutaFlow.ts';

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply({ error: 'POST attendu' }, 405);
  const secret = Deno.env.get('CRON_SECRET');
  if (!secret || req.headers.get('x-cron-secret') !== secret) return reply({ error: 'Non autorisé' }, 401);

  const db = admin();
  // Mêmes deux verrous que les paiements : base et secrets doivent dire la même chose.
  const problem = await paymentConfigProblem(db);
  if (problem) {
    console.error('makuta-refund : configuration refusée :', problem);
    return reply({ error: 'configuration' }, 503);
  }
  const done = { accepted: 0, retry: 0, rejected: 0, checked: 0 };

  const { data: due, error } = await db.rpc('makuta_refunds_due', { p_limit: 20 });
  if (error) return reply({ error: error.message }, 500);
  for (const row of (due ?? []) as MakutaPayoutRow[]) {
    const s = await makutaSendPayout(db, row, 'YA YO remboursement');
    if (s === 'accepted') done.accepted++;
    else if (s === 'rejected') done.rejected++;
    else done.retry++;
  }

  // Remboursements ET retraits envoyés sans rappel depuis 3 min : statut relu chez Makuta.
  const { data: stale } = await db.rpc('makuta_payouts_to_check', { p_limit: 20 });
  for (const row of (stale ?? []) as MakutaPayoutRow[]) {
    try {
      const t = await makutaFetch(row.makuta_id!);
      if (t && (await makutaSettlePayout(db, row, t)) === 'waiting') {
        await db.from('makuta_payouts').update({ updated_at: new Date().toISOString() }).eq('id', row.id);
      }
      done.checked++;
    } catch (e) {
      console.error('makuta-refund : relecture', row.id, e instanceof Error ? e.message : e);
    }
  }
  return reply({ ok: true, ...done });
});
