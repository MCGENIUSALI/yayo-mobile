// Appels à Makuta partagés par makuta-deposit et makuta-callback (Deno).
// Les secrets (MAKUTA_CLIENT_ID, MAKUTA_CLIENT_SECRET, MAKUTA_PRIVATE_KEY, MAKUTA_EXTENSION) ne quittent pas le serveur.
import { admin, outcomeOf, PAYMENT_ENV } from './pawapay.ts';
import {
  makutaAmountOk, makutaConfig, makutaOutcome, makutaPaymentBody, makutaRequest, makutaTokenRequest, readPayoutResponse,
  type MakutaOperation, type MakutaTransaction,
} from './makuta.ts';

export const MAKUTA = makutaConfig(Deno.env.toObject());

// Jeton valable 300 s : gardé le temps de vie de l'instance, renouvelé 30 s avant la fin.
const tokens = new Map<MakutaOperation, { value: string; until: number }>();

async function token(op: MakutaOperation): Promise<string> {
  const t = tokens.get(op);
  if (t && t.until > Date.now()) return t.value;
  const { url, init } = makutaTokenRequest(MAKUTA, op);
  const r = await fetch(url, init);
  if (!r.ok) throw new Error(`Makuta jeton ${r.status}`);
  const b = await r.json();
  if (!b?.access_token) throw new Error('Makuta jeton absent');
  tokens.set(op, { value: b.access_token, until: Date.now() + (Number(b.expires_in ?? 300) - 30) * 1000 });
  return b.access_token;
}

function assertMakuta() {
  if (!PAYMENT_ENV.ok) throw new Error(PAYMENT_ENV.reason);
  if (PAYMENT_ENV.provider !== 'makuta') throw new Error('PAYMENT_PROVIDER n’est pas makuta');
}

/** POST /api/transactions/ctob (paiement du client vers YA YO). */
export async function makutaCreate(body: unknown): Promise<{ status: number; data: MakutaTransaction & Record<string, unknown> }> {
  assertMakuta();
  const { url, init } = await makutaRequest(MAKUTA, await token('ctob'), 'POST', '/api/transactions/ctob', body);
  const r = await fetch(url, init);
  return { status: r.status, data: await r.json().catch(() => ({})) };
}

/** GET /api/transactions/{id} : la seule source crue pour conclure un paiement. */
export async function makutaFetch(makutaId: string): Promise<MakutaTransaction | null> {
  assertMakuta();
  const path = `/api/transactions/${encodeURIComponent(makutaId)}`;
  const { url, init } = await makutaRequest(MAKUTA, await token('txn'), 'GET', path);
  const r = await fetch(url, init);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Makuta statut ${r.status}`);
  return (await r.json()) as MakutaTransaction;
}

export type MakutaRow = {
  id: string; checkout_id: string | null; premium_payment_id: string | null; attempt: number;
  amount: number; currency: string; status: string; makuta_id: string | null;
};

/** Applique un statut relu chez Makuta. Payé avec un autre montant : « review » pour l'équipe YA YO. */
export async function makutaSettle(db: ReturnType<typeof admin>, row: MakutaRow, t: MakutaTransaction): Promise<'waiting' | 'completed' | 'failed' | 'review'> {
  const o = makutaOutcome(t);
  if (o === 'waiting') return 'waiting';
  const status = o === 'failed' ? 'failed' : makutaAmountOk(t, row) ? 'completed' : 'review';
  const failureCode = status === 'failed' ? 'MAKUTA_TF' : status === 'review' ? 'AMOUNT_MISMATCH' : null;
  const upd = await db
    .from('makuta_transactions')
    .update({ status, failure_code: failureCode, message: t.message ?? null, updated_at: new Date().toISOString() })
    .eq('id', row.id)
    .in('status', ['initiating', 'accepted'])
    .select('id');
  // Déjà conclu par un autre appel (rappel répété) : rien à refaire.
  if (!upd.data?.length) return status;
  if (status === 'review') return status;
  if (row.premium_payment_id) {
    const { error } = await db.rpc('premium_payment_result', {
      p_payment: row.premium_payment_id,
      p_outcome: status === 'completed' ? 'approved' : outcomeOf(undefined),
      p_reason: failureCode,
    });
    if (error) throw error;
    return status;
  }
  const { error } = await db.rpc('payment_result', {
    p_checkout: row.checkout_id,
    p_attempt: row.attempt,
    p_outcome: status === 'completed' ? 'approved' : 'declined',
    p_provider_ref: row.makuta_id ?? row.id,
  });
  if (error) throw error;
  return status;
}

/** POST /api/transactions/btoc (versement de YA YO vers un portefeuille Mobile Money). */
export async function makutaPayout(body: unknown): Promise<{ status: number; data: unknown }> {
  assertMakuta();
  const { url, init } = await makutaRequest(MAKUTA, await token('btoc'), 'POST', '/api/transactions/btoc', body);
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(15000) });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}

export type MakutaPayoutRow = {
  id: string; kind: 'withdrawal' | 'refund'; withdrawal_id: string | null; order_id: string | null;
  operator: string; phone: string; amount: number; currency: string; status: string; makuta_id: string | null; tries: number;
};

/** Envoie une ligne en file à Makuta et note la réponse. Rejouable : thirdPartyReference = id de la ligne. */
export async function makutaSendPayout(db: ReturnType<typeof admin>, row: MakutaPayoutRow, reason: string): Promise<'accepted' | 'queued' | 'rejected'> {
  const tries = row.tries + 1;
  const now = new Date().toISOString();
  let res: { status: number; data: unknown };
  try {
    res = await makutaPayout(makutaPaymentBody({ operator: row.operator, phone: row.phone, currency: row.currency, amount: Number(row.amount), reference: row.id, reason }));
  } catch {
    await db.from('makuta_payouts').update({ tries, failure_code: 'NETWORK', updated_at: now }).eq('id', row.id).eq('status', 'queued');
    return 'queued';
  }
  const out = readPayoutResponse(res.status, res.data, tries);
  if (out.status === 'accepted') {
    await db.from('makuta_payouts').update({ status: 'accepted', makuta_id: out.makutaId, tries, failure_code: null, updated_at: now }).eq('id', row.id).eq('status', 'queued');
    if (row.withdrawal_id) await db.from('affiliate_withdrawals').update({ status: 'accepted', updated_at: now }).eq('id', row.withdrawal_id).eq('status', 'requested');
    return 'accepted';
  }
  if (out.status === 'queued') {
    await db.from('makuta_payouts').update({ tries, failure_code: out.failure_code, updated_at: now }).eq('id', row.id).eq('status', 'queued');
    return 'queued';
  }
  await db.from('makuta_payouts').update({ status: 'rejected', tries, failure_code: out.failure_code, message: out.message, updated_at: now }).eq('id', row.id).eq('status', 'queued');
  await concludeTarget(db, row, 'failed', out.failure_code);
  return 'rejected';
}

/** Applique un statut de versement relu chez Makuta (rappel ou relecture). */
export async function makutaSettlePayout(db: ReturnType<typeof admin>, row: MakutaPayoutRow, t: MakutaTransaction): Promise<'waiting' | 'completed' | 'failed' | 'review'> {
  const o = makutaOutcome(t);
  if (o === 'waiting') return 'waiting';
  const status = o === 'failed' ? 'failed' : makutaAmountOk(t, { amount: Number(row.amount), currency: row.currency }) ? 'completed' : 'review';
  const failureCode = status === 'failed' ? 'MAKUTA_TF' : status === 'review' ? 'AMOUNT_MISMATCH' : null;
  const upd = await db
    .from('makuta_payouts')
    .update({ status, failure_code: failureCode, message: t.message ?? null, updated_at: new Date().toISOString() })
    .eq('id', row.id)
    .in('status', ['queued', 'accepted'])
    .select('id');
  if (!upd.data?.length) return status; // déjà conclu (rappel répété)
  await concludeTarget(db, row, status, failureCode);
  return status;
}

/**
 * Retrait : le statut du retrait suit (failed = gains rendus au solde, voir affiliate_balance).
 * Remboursement : réussi → refund_received (D19) ; sinon journal de la commande, YA YO reprend la main.
 */
async function concludeTarget(db: ReturnType<typeof admin>, row: MakutaPayoutRow, status: 'completed' | 'failed' | 'review', failureCode: string | null) {
  const now = new Date().toISOString();
  if (row.kind === 'withdrawal' && row.withdrawal_id) {
    await db.from('affiliate_withdrawals').update({ status, failure_code: failureCode, updated_at: now }).eq('id', row.withdrawal_id).in('status', ['requested', 'accepted']);
    return;
  }
  if (!row.order_id) return;
  if (status === 'completed') {
    const { error } = await db.rpc('refund_received', { p_order: row.order_id });
    if (error && !/Aucun remboursement en cours/.test(error.message)) throw error;
  } else {
    await db.from('order_events').insert({ order_id: row.order_id, actor: 'payment_provider', type: `refund.${status}`, detail: failureCode });
  }
}
