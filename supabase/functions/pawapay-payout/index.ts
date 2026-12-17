// Envoie un retrait de gains d'affiliation à pawaPay (versement Mobile Money).
// Appelée par l'app (utilisateur connecté) juste après request_withdrawal, et à nouveau
// pour lire le statut d'un retrait déjà envoyé. Montant et numéro sont relus dans la base.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { admin, CONFIG_REFUSED, cors, fetchPayout, json, pawa, paymentConfigProblem, PROVIDER, projectKey, settleWithdrawal, UUID } from '../_shared/pawapay.ts';

const REJECTED_MESSAGE = (code: string) =>
  code === 'INVALID_PHONE_NUMBER' ? 'Ce numéro n’est pas reconnu par l’opérateur.'
  : code === 'PROVIDER_TEMPORARILY_UNAVAILABLE' ? 'L’opérateur ne répond pas pour le moment. Réessaie dans quelques minutes.'
  : code === 'AMOUNT_OUT_OF_BOUNDS' ? 'Ce montant dépasse ce que l’opérateur accepte.'
  : 'L’opérateur a refusé le versement. Réessaie ou change de numéro.';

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
    console.error('pawapay-payout : configuration refusée :', problem);
    return json(CONFIG_REFUSED, 503);
  }
  const now = () => new Date().toISOString();
  const statusOf = async (id: string) => (await db.from('affiliate_withdrawals').select('status').eq('id', id).single()).data?.status as string;
  const { data: w } = await db.from('affiliate_withdrawals').select('id, user_id, amount, operator, msisdn, status').eq('id', withdrawalId).maybeSingle();
  if (!w || w.user_id !== who.user.id) return json({ code: 'NOT_FOUND', message: 'Retrait introuvable.' }, 404);

  // Déjà envoyé : on relit le statut chez pawaPay (le rappel peut ne pas être arrivé).
  if (w.status !== 'requested') {
    if (w.status === 'accepted') {
      try {
        const p = await fetchPayout(w.id);
        if (p) await settleWithdrawal(db, w, p);
      } catch { /* statut illisible : on garde « accepted » */ }
    }
    return json({ ok: true, status: await statusOf(w.id) });
  }

  const provider = PROVIDER[w.operator as string];
  const phone = String(w.msisdn ?? '').replace(/\D/g, '');
  if (!provider || !/^243\d{9}$/.test(phone)) {
    await db.from('affiliate_withdrawals').update({ status: 'failed', failure_code: 'UNKNOWN_OPERATOR', updated_at: now() }).eq('id', w.id);
    return json({ code: 'UNKNOWN_OPERATOR', message: 'Ce numéro n’est ni M-Pesa, ni Orange Money, ni Airtel Money.' }, 422);
  }

  let res: Response;
  try {
    // payoutId = id du retrait : un deuxième appel renvoie la même demande (pawaPay ignore les doublons).
    res = await pawa('/v2/payouts', {
      method: 'POST',
      body: JSON.stringify({
        payoutId: w.id,
        recipient: { type: 'MMO', accountDetails: { phoneNumber: phone, provider } },
        amount: String(w.amount),
        currency: 'CDF',
        customerMessage: 'YA YO gains',
      }),
    });
  } catch {
    // Réseau coupé : rien n'est conclu, le retrait reste « requested » et peut être renvoyé.
    return json({ ok: true, status: 'requested' });
  }
  const body = await res.json().catch(() => ({}));

  if (body?.status === 'ACCEPTED' || body?.status === 'DUPLICATE_IGNORED') {
    await db.from('affiliate_withdrawals').update({ status: 'accepted', updated_at: now() }).eq('id', w.id).eq('status', 'requested');
    return json({ ok: true, status: 'accepted' });
  }
  if (body?.status === 'REJECTED') {
    const code = body.failureReason?.failureCode ?? 'REJECTED';
    await db.from('affiliate_withdrawals').update({ status: 'failed', failure_code: code, updated_at: now() }).eq('id', w.id);
    return json({ ok: false, code, message: REJECTED_MESSAGE(code) }, 200);
  }
  // Réponse inconnue : ne pas supposer l'échec (l'argent a peut-être bougé), vérifier chez pawaPay.
  try {
    const p = await fetchPayout(w.id);
    if (p) {
      await db.from('affiliate_withdrawals').update({ status: 'accepted', updated_at: now() }).eq('id', w.id).eq('status', 'requested');
      await settleWithdrawal(db, w, p);
      return json({ ok: true, status: await statusOf(w.id) });
    }
  } catch { /* illisible : le retrait reste « requested », YA YO le voit dans la console */ }
  return json({ ok: false, code: 'PROVIDER_ERROR', message: 'Le retrait n’a pas pu être lancé. Réessaie dans un instant.' }, 502);
});
