// Appels à Makuta partagés par makuta-deposit et makuta-callback (Deno).
// Les secrets (MAKUTA_CLIENT_ID, MAKUTA_CLIENT_SECRET, MAKUTA_PRIVATE_KEY, MAKUTA_EXTENSION) ne quittent pas le serveur.
import { admin, outcomeOf, PAYMENT_ENV } from './pawapay.ts';
import {
  makutaAmountOk, makutaConfig, makutaOutcome, makutaRequest, makutaTokenRequest,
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
