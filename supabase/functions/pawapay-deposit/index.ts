// Envoie la demande Mobile Money à pawaPay pour l'essai en cours d'un paiement.
// Appelée par l'app (acheteur connecté) juste après place_checkout ou retry_payment.
// Le montant, le numéro et l'opérateur sont relus dans la base, jamais pris de l'app.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { admin, CONFIG_REFUSED, cors, projectKey, fetchDeposit, json, pawa, paymentConfigProblem, PROVIDER, settle, UUID } from '../_shared/pawapay.ts';

const REJECTED_MESSAGE = (code: string) =>
  code === 'INVALID_PHONE_NUMBER' ? 'Ce numéro n’est pas reconnu par l’opérateur.'
  : code === 'PROVIDER_TEMPORARILY_UNAVAILABLE' ? 'L’opérateur ne répond pas pour le moment. Réessaie dans quelques minutes.'
  : code === 'AMOUNT_OUT_OF_BOUNDS' ? 'Ce montant dépasse ce que l’opérateur accepte.'
  : 'L’opérateur a refusé la demande. Réessaie ou change de numéro.';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ code: 'METHOD', message: 'POST attendu.' }, 405);

  const auth = req.headers.get('Authorization') ?? '';
  const asUser = createClient(Deno.env.get('SUPABASE_URL')!, projectKey('publishable'), {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false },
  });
  const { data: who } = await asUser.auth.getUser();
  if (!who?.user) return json({ code: 'NOT_SIGNED_IN', message: 'Connecte-toi pour payer.' }, 401);

  const { checkoutId, premiumPaymentId } = await req.json().catch(() => ({}));
  const db = admin();
  const problem = await paymentConfigProblem(db);
  if (problem) {
    console.error('pawapay-deposit : configuration refusée :', problem);
    return json(CONFIG_REFUSED, 503);
  }
  if (typeof premiumPaymentId === 'string' && UUID.test(premiumPaymentId)) return premium(db, who.user.id, premiumPaymentId);
  if (typeof checkoutId !== 'string' || !UUID.test(checkoutId)) return json({ code: 'BAD_REQUEST', message: 'Paiement introuvable.' }, 400);

  const { data: ck } = await db.from('checkouts').select('id, buyer_id, amount, credit_used, method, operator, msisdn, status, attempt, expires_at').eq('id', checkoutId).maybeSingle();
  if (!ck || ck.buyer_id !== who.user.id) return json({ code: 'NOT_FOUND', message: 'Paiement introuvable.' }, 404);
  if (ck.method !== 'mobile_money' || ck.status !== 'pending') return json({ code: 'NOT_PENDING', message: 'Ce paiement n’attend pas de demande Mobile Money.' }, 409);
  if (ck.expires_at && new Date(ck.expires_at) < new Date()) return json({ code: 'EXPIRED', message: 'La demande a expiré. Réessaie.' }, 409);
  const provider = PROVIDER[ck.operator as string];
  const phone = String(ck.msisdn ?? '').replace(/\D/g, '');
  if (!provider || !/^243\d{9}$/.test(phone)) return json({ code: 'UNKNOWN_OPERATOR', message: 'Ce numéro n’est ni M-Pesa, ni Orange Money, ni Airtel Money.' }, 422);

  // Un essai = une demande : un deuxième appel renvoie la même (pawaPay ignore les doublons).
  const { data: existing } = await db.from('pawapay_deposits').select('*').eq('checkout_id', ck.id).eq('attempt', ck.attempt).maybeSingle();
  let row = existing;
  if (!row) {
    const ins = await db
      .from('pawapay_deposits')
      .insert({ deposit_id: crypto.randomUUID(), checkout_id: ck.id, attempt: ck.attempt, provider, phone, amount: ck.amount - (ck.credit_used ?? 0), currency: 'CDF' })
      .select('*')
      .single();
    if (ins.error) {
      // Course entre deux appels : on reprend la ligne gagnante.
      const again = await db.from('pawapay_deposits').select('*').eq('checkout_id', ck.id).eq('attempt', ck.attempt).maybeSingle();
      if (!again.data) return json({ code: 'SERVER', message: 'Le serveur YA YO n’a pas pu lancer le paiement.' }, 500);
      row = again.data;
    } else row = ins.data;
  }
  if (row.status === 'accepted') return json({ ok: true, depositId: row.deposit_id, status: await recheck(db, row) });
  if (row.status !== 'initiating') return json({ ok: true, depositId: row.deposit_id, status: row.status });

  let res: Response;
  try {
    res = await pawa('/v2/deposits', {
      method: 'POST',
      body: JSON.stringify({
        depositId: row.deposit_id,
        payer: { type: 'MMO', accountDetails: { phoneNumber: phone, provider } },
        amount: String(row.amount),
        currency: 'CDF',
        customerMessage: 'YA YO commande',
        clientReferenceId: ck.id,
      }),
    });
  } catch {
    // Réseau coupé : on ne conclut rien, le rappel ou la vérification tranchera.
    return json({ ok: true, depositId: row.deposit_id, status: 'initiating' });
  }
  const body = await res.json().catch(() => ({}));

  if (body?.status === 'ACCEPTED' || body?.status === 'DUPLICATE_IGNORED') {
    await db.from('pawapay_deposits').update({ status: 'accepted', updated_at: new Date().toISOString() }).eq('deposit_id', row.deposit_id);
    await db.from('checkouts').update({ provider_ref: row.deposit_id }).eq('id', ck.id);
    return json({ ok: true, depositId: row.deposit_id, status: 'accepted' });
  }
  if (body?.status === 'REJECTED') {
    const code = body.failureReason?.failureCode ?? 'REJECTED';
    await db.from('pawapay_deposits').update({ status: 'rejected', failure_code: code, updated_at: new Date().toISOString() }).eq('deposit_id', row.deposit_id);
    await db.rpc('payment_result', { p_checkout: ck.id, p_attempt: ck.attempt, p_outcome: 'declined', p_provider_ref: row.deposit_id });
    return json({ ok: false, code, message: REJECTED_MESSAGE(code) }, 200);
  }
  // Erreur inconnue (500) : ne pas supposer l'échec, vérifier le statut chez pawaPay.
  try {
    const d = await fetchDeposit(row.deposit_id);
    if (d) {
      await db.from('pawapay_deposits').update({ status: 'accepted', updated_at: new Date().toISOString() }).eq('deposit_id', row.deposit_id);
      const s = await settle(db, row, d);
      return json({ ok: true, depositId: row.deposit_id, status: s === 'waiting' ? 'accepted' : s });
    }
  } catch { /* statut illisible : la demande reste « initiating », l'expiration la clôturera */ }
  return json({ ok: false, code: 'PROVIDER_ERROR', message: 'Le paiement n’a pas pu être lancé. Réessaie dans un instant.' }, 502);
});


/** SV20 · Abonnement Premium : montant (en dollars), numéro et opérateur relus dans la base. */
async function premium(db: ReturnType<typeof admin>, userId: string, paymentId: string): Promise<Response> {
  const { data: p } = await db.from('premium_payments').select('id, shop_id, amount, currency, operator, msisdn, status, created_at, shops(owner_id)').eq('id', paymentId).maybeSingle();
  const owner = (p?.shops as { owner_id?: string } | null)?.owner_id;
  if (!p || owner !== userId) return json({ code: 'NOT_FOUND', message: 'Paiement introuvable.' }, 404);
  if (p.status !== 'pending') return json({ code: 'NOT_PENDING', message: 'Ce paiement n’attend pas de demande Mobile Money.' }, 409);
  const provider = PROVIDER[p.operator as string];
  const phone = String(p.msisdn ?? '').replace(/\D/g, '');
  if (!provider || !/^243\d{9}$/.test(phone)) return json({ code: 'UNKNOWN_OPERATOR', message: 'Ce numéro n’est ni M-Pesa, ni Orange Money, ni Airtel Money.' }, 422);
  // pawaPay attend un montant en texte : « 5 », « 48 », « 4.5 ».
  const amount = String(Number(p.amount));

  const { data: existing } = await db.from('pawapay_deposits').select('*').eq('premium_payment_id', p.id).maybeSingle();
  let row = existing;
  if (!row) {
    const ins = await db
      .from('pawapay_deposits')
      .insert({ deposit_id: crypto.randomUUID(), checkout_id: null, premium_payment_id: p.id, attempt: 1, provider, phone, amount: Number(p.amount), currency: p.currency })
      .select('*')
      .single();
    if (ins.error) {
      const again = await db.from('pawapay_deposits').select('*').eq('premium_payment_id', p.id).maybeSingle();
      if (!again.data) return json({ code: 'SERVER', message: 'Le serveur YA YO n’a pas pu lancer le paiement.' }, 500);
      row = again.data;
    } else row = ins.data;
  }
  if (row.status === 'accepted') return json({ ok: true, depositId: row.deposit_id, status: await recheck(db, row) });
  if (row.status !== 'initiating') return json({ ok: true, depositId: row.deposit_id, status: row.status });

  let res: Response;
  try {
    res = await pawa('/v2/deposits', {
      method: 'POST',
      body: JSON.stringify({
        depositId: row.deposit_id,
        payer: { type: 'MMO', accountDetails: { phoneNumber: phone, provider } },
        amount,
        currency: p.currency,
        customerMessage: 'YA YO Premium',
        clientReferenceId: p.id,
      }),
    });
  } catch {
    return json({ ok: true, depositId: row.deposit_id, status: 'initiating' });
  }
  const body = await res.json().catch(() => ({}));
  if (body?.status === 'ACCEPTED' || body?.status === 'DUPLICATE_IGNORED') {
    await db.from('pawapay_deposits').update({ status: 'accepted', updated_at: new Date().toISOString() }).eq('deposit_id', row.deposit_id);
    return json({ ok: true, depositId: row.deposit_id, status: 'accepted' });
  }
  if (body?.status === 'REJECTED') {
    const code = body.failureReason?.failureCode ?? 'REJECTED';
    await db.from('pawapay_deposits').update({ status: 'rejected', failure_code: code, updated_at: new Date().toISOString() }).eq('deposit_id', row.deposit_id);
    await db.rpc('premium_payment_result', { p_payment: p.id, p_outcome: 'declined', p_reason: code });
    return json({ ok: false, code, message: REJECTED_MESSAGE(code) }, 200);
  }
  return json({ ok: false, code: 'PROVIDER_ERROR', message: 'Le paiement n’a pas pu être lancé. Réessaie dans un instant.' }, 502);
}

/**
 * Demande déjà acceptée : l'app la relit pendant l'attente (C4). Si le rappel de pawaPay
 * n'est pas arrivé, le statut est lu chez pawaPay et appliqué, comme le ferait le rappel.
 */
async function recheck(db: ReturnType<typeof admin>, row: Parameters<typeof settle>[1]): Promise<string> {
  try {
    const d = await fetchDeposit(row.deposit_id);
    if (!d) return 'accepted';
    const s = await settle(db, row, d);
    return s === 'waiting' ? 'accepted' : s;
  } catch {
    return 'accepted';
  }
}
