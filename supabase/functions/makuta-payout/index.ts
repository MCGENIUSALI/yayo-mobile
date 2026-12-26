// Retrait des gains d'affiliation par Makuta (versement btoc). Même contrat que pawapay-payout :
// { withdrawalId } → { ok, status } ; l'app appelle l'une ou l'autre selon le réglage payment_provider.
// Appelée juste après request_withdrawal, puis pour relire le statut. Montant et numéro relus en base.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { admin, CONFIG_REFUSED, cors, json, paymentConfigProblem, projectKey, UUID } from '../_shared/pawapay.ts';
import { MAKUTA_OPERATOR } from '../_shared/makuta.ts';
import { makutaFetch, makutaSendPayout, makutaSettlePayout, type MakutaPayoutRow } from '../_shared/makutaFlow.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ code: 'METHOD', message: 'POST attendu.' }, 405);

  const asUser = createClient(Deno.env.get('SUPABASE_URL')!, projectKey('publishable'), {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
  const { data: who } = await asUser.auth.getUser();
  if (!who?.user) return json({ code: 'NOT_SIGNED_IN', message: 'Connecte-toi pour retirer tes gains.' }, 401);

  const { withdrawalId } = await req.json().catch(() => ({}));
  if (typeof withdrawalId !== 'string' || !UUID.test(withdrawalId)) return json({ code: 'BAD_REQUEST', message: 'Retrait introuvable.' }, 400);

  const db = admin();
  const problem = await paymentConfigProblem(db);
  if (problem) {
    console.error('makuta-payout : configuration refusée :', problem);
    return json(CONFIG_REFUSED, 503);
  }
  const statusOf = async () => (await db.from('affiliate_withdrawals').select('status').eq('id', withdrawalId).single()).data?.status as string;
  const { data: w } = await db.from('affiliate_withdrawals').select('id, user_id, amount, operator, msisdn, status').eq('id', withdrawalId).maybeSingle();
  if (!w || w.user_id !== who.user.id) return json({ code: 'NOT_FOUND', message: 'Retrait introuvable.' }, 404);

  const find = async () => (await db.from('makuta_payouts').select('*').eq('withdrawal_id', w.id).maybeSingle()).data as MakutaPayoutRow | null;
  let row = await find();

  // Déjà envoyé : on relit le statut chez Makuta (le rappel peut ne pas être arrivé).
  if (row && row.status === 'accepted' && row.makuta_id) {
    try {
      const t = await makutaFetch(row.makuta_id);
      if (t) await makutaSettlePayout(db, row, t);
    } catch { /* statut illisible : on garde « accepted » */ }
    return json({ ok: true, status: await statusOf() });
  }
  if (w.status !== 'requested' && (!row || row.status !== 'queued')) return json({ ok: true, status: w.status });

  const operator = MAKUTA_OPERATOR[w.operator as string];
  const phone = String(w.msisdn ?? '').replace(/\D/g, '');
  if (!operator || !/^243\d{9}$/.test(phone)) {
    await db.from('affiliate_withdrawals').update({ status: 'failed', failure_code: 'UNKNOWN_OPERATOR', updated_at: new Date().toISOString() }).eq('id', w.id);
    return json({ code: 'UNKNOWN_OPERATOR', message: 'Ce numéro n’est pas pris en charge pour les retraits.' }, 422);
  }
  if (!row) {
    const ins = await db
      .from('makuta_payouts')
      .insert({ kind: 'withdrawal', withdrawal_id: w.id, operator, phone, amount: w.amount, currency: 'CDF' })
      .select('*')
      .single();
    row = ins.error ? await find() : (ins.data as MakutaPayoutRow);
    if (!row) return json({ code: 'SERVER', message: 'Le serveur YA YO n’a pas pu lancer le retrait.' }, 500);
  }
  const sent = await makutaSendPayout(db, row, 'YA YO gains');
  if (sent === 'rejected') return json({ ok: false, code: 'REJECTED', message: 'L’opérateur a refusé le versement. Réessaie ou change de numéro.' }, 200);
  if (sent === 'queued') return json({ ok: false, code: 'PROVIDER_ERROR', message: 'Le retrait n’a pas pu être lancé. Réessaie dans un instant.' }, 502);
  return json({ ok: true, status: await statusOf() });
});
