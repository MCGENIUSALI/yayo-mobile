// Remboursements pawaPay (API v2) : la logique pure, sans Deno, testée avec Jest.
// Les appels réseau et la base vivent dans pawapay.ts et pawapay-refund/index.ts.

export type RefundRow = {
  refund_id: string;
  order_id: string;
  deposit_id: string;
  amount: number;
  currency: string;
  status: string;
  tries: number;
};

export type PawaRefund = {
  refundId: string;
  status: 'ACCEPTED' | 'ENQUEUED' | 'PROCESSING' | 'IN_RECONCILIATION' | 'COMPLETED' | 'FAILED';
  amount: string;
  currency: string;
  providerTransactionId?: string;
  failureReason?: { failureCode?: string; failureMessage?: string };
};

/** Au-delà, un remboursement refusé « en cours » ou injoignable reste pour YA YO (console). */
export const MAX_TRIES = 20;

/** Corps de POST /v2/refunds : toujours un montant précis (remboursement partiel d'un paiement à plusieurs commandes). */
export function refundRequest(row: RefundRow) {
  return { refundId: row.refund_id, depositId: row.deposit_id, amount: String(row.amount), currency: row.currency };
}

export type SendOutcome =
  | { status: 'accepted' }
  | { status: 'queued'; failure_code: string } // réessayer à la prochaine tâche
  | { status: 'rejected'; failure_code: string } // refus définitif : YA YO regarde
  | { status: 'check' }; // réponse inconnue : relire chez pawaPay avant de conclure

/** Ce qu'on fait de la réponse de pawaPay à POST /v2/refunds. */
export function readSendResponse(httpStatus: number, body: unknown, tries: number): SendOutcome {
  const b = (body ?? {}) as { status?: string; rejectionReason?: { rejectionCode?: string }; failureReason?: { failureCode?: string } };
  if (b.status === 'ACCEPTED' || b.status === 'DUPLICATE_IGNORED') return { status: 'accepted' };
  if (b.status === 'REJECTED') {
    const code = b.rejectionReason?.rejectionCode ?? b.failureReason?.failureCode ?? 'REJECTED';
    // Un autre remboursement du même dépôt est en cours, ou l'opérateur est indisponible : on réessaie.
    const transient = code === 'REFUND_IN_PROGRESS' || code === 'PROVIDER_TEMPORARILY_UNAVAILABLE';
    if (transient && tries < MAX_TRIES) return { status: 'queued', failure_code: code };
    return { status: 'rejected', failure_code: code };
  }
  if (httpStatus >= 500 || httpStatus === 429) return tries < MAX_TRIES ? { status: 'queued', failure_code: `HTTP_${httpStatus}` } : { status: 'rejected', failure_code: `HTTP_${httpStatus}` };
  return { status: 'check' };
}

/**
 * Statut final relu chez pawaPay. Remboursé avec un autre montant ou une autre devise :
 * « review » (l'argent a bougé, la commande n'est pas marquée « reçu »).
 */
export function refundOutcome(row: Pick<RefundRow, 'amount' | 'currency'>, r: PawaRefund):
  | { status: 'waiting' }
  | { status: 'completed' | 'failed' | 'review'; failure_code: string | null } {
  if (r.status !== 'COMPLETED' && r.status !== 'FAILED') return { status: 'waiting' };
  if (r.status === 'FAILED') return { status: 'failed', failure_code: r.failureReason?.failureCode ?? 'UNKNOWN' };
  const same = Number(r.amount) === Number(row.amount) && r.currency === row.currency;
  return same ? { status: 'completed', failure_code: null } : { status: 'review', failure_code: 'AMOUNT_MISMATCH' };
}
