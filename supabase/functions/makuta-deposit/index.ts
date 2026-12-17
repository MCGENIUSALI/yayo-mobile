// Envoie la demande Mobile Money à Makuta pour l'essai en cours d'un paiement.
// Même contrat que pawapay-deposit ({ checkoutId } ou { premiumPaymentId } → { ok, depositId, status }) :
// l'app appelle l'une ou l'autre selon le réglage payment_provider.
// Le montant, le numéro et l'opérateur sont relus dans la base, jamais pris de l'app.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { admin, CONFIG_REFUSED, cors, json, paymentConfigProblem, projectKey, UUID } from '../_shared/pawapay.ts';
import { makutaPaymentBody, MAKUTA_OPERATOR } from '../_shared/makuta.ts';
import { makutaCreate, makutaFetch, makutaSettle, type MakutaRow } from '../_shared/makutaFlow.ts';

type Target = { kind: 'checkout'; id: string; attempt: number } | { kind: 'premium'; id: string };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ code: 'METHOD', message: 'POST attendu.' }, 405);

  const asUser = createClient(Deno.env.get('SUPABASE_URL')!, projectKey('publishable'), {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
  const { data: who } = await asUser.auth.getUser();
  if (!who?.user) return json({ code: 'NOT_SIGNED_IN', message: 'Connecte-toi pour payer.' }, 401);

  const { checkoutId, premiumPaymentId } = await req.json().catch(() => ({}));
  const db = admin();
  const problem = await paymentConfigProblem(db);
  if (problem) {
    console.error('makuta-deposit : configuration refusée :', problem);
    return json(CONFIG_REFUSED, 503);
  }

  let target: Target, operator: string, phone: string, amount: number, currency: string, reason: string;
  if (typeof premiumPaymentId === 'string' && UUID.test(premiumPaymentId)) {
    const { data: p } = await db.from('premium_payments').select('id, amount, currency, operator, msisdn, status, shops(owner_id)').eq('id', premiumPaymentId).maybeSingle();
    if (!p || (p.shops as { owner_id?: string } | null)?.owner_id !== who.user.id) return json({ code: 'NOT_FOUND', message: 'Paiement introuvable.' }, 404);
    if (p.status !== 'pending') return json({ code: 'NOT_PENDING', message: 'Ce paiement n’attend pas de demande Mobile Money.' }, 409);
    target = { kind: 'premium', id: p.id };
    operator = p.operator; phone = String(p.msisdn ?? ''); amount = Number(p.amount); currency = p.currency; reason = 'YA YO Premium';
  } else if (typeof checkoutId === 'string' && UUID.test(checkoutId)) {
    const { data: ck } = await db.from('checkouts').select('id, buyer_id, amount, credit_used, method, operator, msisdn, status, attempt, expires_at').eq('id', checkoutId).maybeSingle();
    if (!ck || ck.buyer_id !== who.user.id) return json({ code: 'NOT_FOUND', message: 'Paiement introuvable.' }, 404);
    if (ck.method !== 'mobile_money' || ck.status !== 'pending') return json({ code: 'NOT_PENDING', message: 'Ce paiement n’attend pas de demande Mobile Money.' }, 409);
    if (ck.expires_at && new Date(ck.expires_at) < new Date()) return json({ code: 'EXPIRED', message: 'La demande a expiré. Réessaie.' }, 409);
    target = { kind: 'checkout', id: ck.id, attempt: ck.attempt };
    operator = ck.operator; phone = String(ck.msisdn ?? ''); amount = ck.amount - (ck.credit_used ?? 0); currency = 'CDF'; reason = 'YA YO commande';
  } else return json({ code: 'BAD_REQUEST', message: 'Paiement introuvable.' }, 400);

  const code = MAKUTA_OPERATOR[operator];
  phone = phone.replace(/\D/g, '');
  if (!code || !/^243\d{9}$/.test(phone)) return json({ code: 'UNKNOWN_OPERATOR', message: 'Ce numéro n’est ni M-Pesa, ni Orange Money, ni Airtel Money.' }, 422);

  // Un essai = une ligne : un deuxième appel reprend la même (relecture du statut pendant l'attente).
  const find = () => {
    const q = db.from('makuta_transactions').select('*');
    return (target.kind === 'premium' ? q.eq('premium_payment_id', target.id) : q.eq('checkout_id', target.id).eq('attempt', target.attempt)).maybeSingle();
  };
  let row = (await find()).data as MakutaRow & { redirect_url?: string | null } | null;
  if (!row) {
    const ins = await db
      .from('makuta_transactions')
      .insert({
        checkout_id: target.kind === 'checkout' ? target.id : null,
        premium_payment_id: target.kind === 'premium' ? target.id : null,
        attempt: target.kind === 'checkout' ? target.attempt : 1,
        operator: code, phone, amount, currency,
      })
      .select('*')
      .single();
    row = ins.error ? (await find()).data : ins.data;
    if (!row) return json({ code: 'SERVER', message: 'Le serveur YA YO n’a pas pu lancer le paiement.' }, 500);
  }
  if (row.status === 'accepted') return json({ ok: true, depositId: row.id, status: await recheck(db, row), url: row.redirect_url ?? undefined });
  if (row.status !== 'initiating') return json({ ok: true, depositId: row.id, status: row.status });
  // Déjà envoyée mais réponse perdue : on ne renvoie pas une deuxième demande.
  if (row.makuta_id) return json({ ok: true, depositId: row.id, status: 'initiating' });

  let res: Awaited<ReturnType<typeof makutaCreate>>;
  try {
    res = await makutaCreate(makutaPaymentBody({ operator: code, phone, currency, amount, reference: row.id, reason }));
  } catch (e) {
    console.error('makuta-deposit', row.id, e instanceof Error ? e.message : e);
    return json({ ok: false, code: 'PROVIDER_ERROR', message: 'Le paiement n’a pas pu être lancé. Réessaie dans un instant.' }, 502);
  }
  const t = res.data;
  if (res.status >= 200 && res.status < 300 && typeof t?.id === 'string') {
    const url = typeof t.url === 'string' ? t.url : null;
    await db.from('makuta_transactions').update({ status: 'accepted', makuta_id: t.id, redirect_url: url, updated_at: new Date().toISOString() }).eq('id', row.id);
    if (target.kind === 'checkout') await db.from('checkouts').update({ provider_ref: t.id }).eq('id', target.id);
    return json({ ok: true, depositId: row.id, status: 'accepted', url: url ?? undefined });
  }
  // 4xx : Makuta refuse la demande (numéro, montant, opérateur).
  if (res.status >= 400 && res.status < 500) {
    const msg = String((t as { message?: unknown })?.message ?? `HTTP ${res.status}`).slice(0, 300);
    await db.from('makuta_transactions').update({ status: 'rejected', failure_code: `HTTP_${res.status}`, message: msg, updated_at: new Date().toISOString() }).eq('id', row.id);
    if (target.kind === 'checkout') await db.rpc('payment_result', { p_checkout: target.id, p_attempt: target.attempt, p_outcome: 'declined', p_provider_ref: row.id });
    else await db.rpc('premium_payment_result', { p_payment: target.id, p_outcome: 'declined', p_reason: `HTTP_${res.status}` });
    return json({ ok: false, code: 'REJECTED', message: 'L’opérateur a refusé la demande. Réessaie ou change de numéro.' }, 200);
  }
  return json({ ok: false, code: 'PROVIDER_ERROR', message: 'Le paiement n’a pas pu être lancé. Réessaie dans un instant.' }, 502);
});

/** Demande acceptée : l'app la relit pendant l'attente (C4). Sans rappel, on lit le statut chez Makuta. */
async function recheck(db: ReturnType<typeof admin>, row: MakutaRow): Promise<string> {
  if (!row.makuta_id) return 'accepted';
  try {
    const t = await makutaFetch(row.makuta_id);
    if (!t) return 'accepted';
    const s = await makutaSettle(db, row, t);
    return s === 'waiting' ? 'accepted' : s;
  } catch {
    return 'accepted';
  }
}
