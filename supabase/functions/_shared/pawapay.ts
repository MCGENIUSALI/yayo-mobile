// Appels à pawaPay (API v2) partagés par les fonctions Edge.
// Le jeton vit dans le secret PAWAPAY_API_TOKEN, jamais dans l'app ni dans le dépôt.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { resolvePaymentEnv, sameConfig } from './paymentEnv.ts';
import { type PawaRefund, type RefundRow, refundOutcome } from './refunds.ts';
export type { PawaRefund, RefundRow } from './refunds.ts';

/** Sandbox par défaut ; production seulement avec PAYMENT_MODE=production et PAWAPAY_API_TOKEN_LIVE (voir paymentEnv.ts). */
export const PAYMENT_ENV = resolvePaymentEnv(Deno.env.toObject());
export const PAWAPAY_BASE = PAYMENT_ENV.ok ? PAYMENT_ENV.baseUrl : 'https://api.sandbox.pawapay.io';

/** Opérateur YA YO → code fournisseur pawaPay en RD Congo. */
export const PROVIDER: Record<string, string> = {
  'M-Pesa': 'VODACOM_MPESA_COD',
  'Orange Money': 'ORANGE_COD',
  'Airtel Money': 'AIRTEL_COD',
};

export type PawaDeposit = {
  depositId: string;
  status: 'ACCEPTED' | 'PROCESSING' | 'IN_RECONCILIATION' | 'COMPLETED' | 'FAILED';
  amount: string;
  currency: string;
  providerTransactionId?: string;
  failureReason?: { failureCode?: string; failureMessage?: string };
};

/** Clé d'API du projet : nouvelles clés (SUPABASE_*_KEYS, JSON) d'abord, anciennes ensuite. */
export function projectKey(kind: 'secret' | 'publishable'): string {
  const keys = Deno.env.get(kind === 'secret' ? 'SUPABASE_SECRET_KEYS' : 'SUPABASE_PUBLISHABLE_KEYS');
  if (keys) {
    try {
      const k = JSON.parse(keys) as Record<string, string>;
      const v = k.default ?? Object.values(k)[0];
      if (v) return v;
    } catch { /* format inattendu : clé historique ci-dessous */ }
  }
  return Deno.env.get(kind === 'secret' ? 'SUPABASE_SERVICE_ROLE_KEY' : 'SUPABASE_ANON_KEY')!;
}

export function admin() {
  return createClient(Deno.env.get('SUPABASE_URL')!, projectKey('secret'), {
    auth: { persistSession: false },
  });
}

export async function pawa(path: string, init: RequestInit = {}): Promise<Response> {
  if (!PAYMENT_ENV.ok) throw new Error(PAYMENT_ENV.reason);
  if (PAYMENT_ENV.provider !== 'pawapay') throw new Error('PAYMENT_PROVIDER n’est pas pawapay');
  return fetch(`${PAYMENT_ENV.baseUrl}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${PAYMENT_ENV.token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
}

/**
 * Deux verrous avant tout envoi d'argent : les secrets (PAYMENT_MODE, PAYMENT_PROVIDER)
 * et la base (réglages payment_mode, payment_provider) doivent dire la même chose.
 * Renvoie null si tout concorde, sinon la raison (écrite dans les journaux, jamais montrée à l'app).
 */
export async function paymentConfigProblem(db: ReturnType<typeof admin>): Promise<string | null> {
  const { data, error } = await db.rpc('payment_config');
  // Base pas encore migrée (20261216010000) : on garde le sandbox d'avant, et seulement lui.
  if (error) return PAYMENT_ENV.ok && PAYMENT_ENV.mode === 'sandbox' && PAYMENT_ENV.provider === 'pawapay' ? null : error.message;
  return sameConfig(PAYMENT_ENV, data as { mode?: string; provider?: string });
}

export const CONFIG_REFUSED = { code: 'PAYMENT_CONFIG', message: 'Le paiement Mobile Money est en maintenance. Réessaie dans un moment.' };

/** Statut lu chez pawaPay : la seule source crue pour valider un paiement. */
export async function fetchDeposit(depositId: string): Promise<PawaDeposit | null> {
  const r = await pawa(`/v2/deposits/${depositId}`);
  if (!r.ok) throw new Error(`pawaPay ${r.status}`);
  const body = await r.json();
  return body?.status === 'FOUND' ? (body.data as PawaDeposit) : null;
}

/** Échec pawaPay → payment_failure de la base. */
export function outcomeOf(failureCode?: string): 'insufficient_funds' | 'declined' {
  return failureCode === 'INSUFFICIENT_BALANCE' ? 'insufficient_funds' : 'declined';
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Applique un statut final vérifié auprès de pawaPay. Un paiement réussi dont
 * le montant ou la devise ne correspond pas n'est pas validé : la ligne passe
 * en « review » pour l'équipe YA YO (l'argent a bougé, la commande non).
 */
export async function settle(
  db: ReturnType<typeof admin>,
  row: { deposit_id: string; checkout_id: string | null; premium_payment_id?: string | null; attempt: number; amount: number; currency: string },
  d: PawaDeposit,
): Promise<'waiting' | 'completed' | 'failed' | 'review'> {
  if (d.status !== 'COMPLETED' && d.status !== 'FAILED') return 'waiting';
  const amountOk = Number(d.amount) === Number(row.amount) && d.currency === row.currency;
  const status = d.status === 'FAILED' ? 'failed' : amountOk ? 'completed' : 'review';
  const failureCode = status === 'failed' ? (d.failureReason?.failureCode ?? 'UNKNOWN') : status === 'review' ? 'AMOUNT_MISMATCH' : null;
  await db
    .from('pawapay_deposits')
    .update({ status, failure_code: failureCode, provider_tx: d.providerTransactionId ?? null, updated_at: new Date().toISOString() })
    .eq('deposit_id', row.deposit_id);
  if (status === 'review') return status;
  if (row.premium_payment_id) {
    // Abonnement Premium (SV20) : un succès prolonge Premium.
    const { error } = await db.rpc('premium_payment_result', {
      p_payment: row.premium_payment_id,
      p_outcome: status === 'completed' ? 'approved' : outcomeOf(failureCode ?? undefined),
      p_reason: failureCode,
    });
    if (error) throw error;
    return status;
  }
  const { error } = await db.rpc('payment_result', {
    p_checkout: row.checkout_id,
    p_attempt: row.attempt,
    p_outcome: status === 'completed' ? 'approved' : outcomeOf(failureCode ?? undefined),
    p_provider_ref: row.deposit_id,
  });
  if (error) throw error;
  return status;
}

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

export type PawaPayout = {
  payoutId: string;
  status: 'ACCEPTED' | 'PROCESSING' | 'ENQUEUED' | 'IN_RECONCILIATION' | 'COMPLETED' | 'FAILED';
  amount: string;
  currency: string;
  failureReason?: { failureCode?: string; failureMessage?: string };
};

/** Statut d'un versement lu chez pawaPay : la seule source crue pour conclure un retrait. */
export async function fetchPayout(payoutId: string): Promise<PawaPayout | null> {
  const r = await pawa(`/v2/payouts/${payoutId}`);
  if (!r.ok) throw new Error(`pawaPay ${r.status}`);
  const body = await r.json();
  return body?.status === 'FOUND' ? (body.data as PawaPayout) : null;
}

/**
 * Applique le statut final d'un retrait. Versé avec un autre montant ou une autre devise :
 * « review » pour l'équipe YA YO (l'argent a bougé, les gains restent retirés du solde).
 */
export async function settleWithdrawal(
  db: ReturnType<typeof admin>,
  row: { id: string; amount: number },
  p: PawaPayout,
): Promise<'waiting' | 'completed' | 'failed' | 'review'> {
  if (p.status !== 'COMPLETED' && p.status !== 'FAILED') return 'waiting';
  const amountOk = Number(p.amount) === Number(row.amount) && p.currency === 'CDF';
  const status = p.status === 'FAILED' ? 'failed' : amountOk ? 'completed' : 'review';
  const failureCode = status === 'failed' ? (p.failureReason?.failureCode ?? 'UNKNOWN') : status === 'review' ? 'AMOUNT_MISMATCH' : null;
  await db.from('affiliate_withdrawals').update({ status, failure_code: failureCode, updated_at: new Date().toISOString() }).eq('id', row.id).in('status', ['requested', 'accepted']);
  return status;
}

/** Statut d'un remboursement lu chez pawaPay : la seule source crue pour le conclure. */
export async function fetchRefund(refundId: string): Promise<PawaRefund | null> {
  const r = await pawa(`/v2/refunds/${refundId}`);
  if (!r.ok) throw new Error(`pawaPay ${r.status}`);
  const body = await r.json();
  return body?.status === 'FOUND' ? (body.data as PawaRefund) : null;
}

/**
 * Applique le statut final d'un remboursement. Réussi : la commande passe en « remboursement reçu »
 * (refund_received, D19). Échoué ou montant différent : journal de la commande, YA YO reprend la main.
 */
export async function settleRefund(
  db: ReturnType<typeof admin>,
  row: Pick<RefundRow, 'refund_id' | 'order_id' | 'amount' | 'currency'>,
  r: PawaRefund,
): Promise<'waiting' | 'completed' | 'failed' | 'review'> {
  const out = refundOutcome(row, r);
  if (out.status === 'waiting') return 'waiting';
  const { data: changed } = await db
    .from('pawapay_refunds')
    .update({ status: out.status, failure_code: out.failure_code, provider_tx: r.providerTransactionId ?? null, updated_at: new Date().toISOString() })
    .eq('refund_id', row.refund_id)
    .in('status', ['queued', 'accepted'])
    .select('refund_id');
  if (!changed?.length) return out.status; // déjà conclu (rappel en double)
  if (out.status === 'completed') {
    const { error } = await db.rpc('refund_received', { p_order: row.order_id });
    if (error && !/Aucun remboursement en cours/.test(error.message)) throw error;
  } else {
    await db.from('order_events').insert({ order_id: row.order_id, actor: 'payment_provider', type: `refund.${out.status}`, detail: out.failure_code });
  }
  return out.status;
}
