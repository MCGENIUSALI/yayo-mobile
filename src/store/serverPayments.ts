import type { SupabaseClient } from '@supabase/supabase-js';
import type { PaymentMethod } from '@/domain/types';
import { supabase } from '@/lib/supabase';
import { rpcFailure, type OrdersFailure } from './serverOrders';
import { loadRules, type ServerRules } from './serverRules';

/**
 * Mobile Money via pawaPay (C4, C6). La demande part de la fonction Edge
 * pawapay-deposit, qui relit montant, numéro et opérateur dans la base ; la
 * réponse arrive par le rappel pawaPay et l'app la voit en relisant le paiement.
 * Avec le réglage payment_provider = 'makuta', la même demande part de makuta-deposit
 * (même contrat) : YA YO change d'agrégateur sans nouvelle version de l'app.
 */

/** Fonction Edge de l'agrégateur choisi par YA YO (pawaPay par défaut). */
export const depositFunction = (rules: ServerRules | null) => (rules?.payment_provider === 'makuta' ? 'makuta-deposit' : 'pawapay-deposit');

/** Retrait des gains : même règle (makuta-payout ou pawapay-payout, même contrat). */
export const payoutFunction = (rules: ServerRules | null) => (rules?.payment_provider === 'makuta' ? 'makuta-payout' : 'pawapay-payout');

/** Fermé tant que YA YO n'a pas ouvert le réglage momo_enabled (après un paiement vérifié de bout en bout). */
export const momoOpen = (rules: ServerRules | null) => rules?.momo_enabled === true;

export type DepositResult = { ok: true; status: string } | OrdersFailure;
const NETWORK: OrdersFailure = { ok: false, code: 'NETWORK', message: 'Pas de connexion au serveur YA YO. Vérifie ton réseau puis réessaie.' };

function client(c?: SupabaseClient | null): SupabaseClient {
  const x = c ?? supabase;
  if (!x) throw new Error('Supabase non configuré');
  return x;
}

/** Envoie (ou renvoie, sans doublon) la demande de l'essai en cours. */
export async function requestDeposit(checkoutId: string, c?: SupabaseClient | null): Promise<DepositResult> {
  try {
    const fn = depositFunction(await loadRules());
    const { data, error } = await client(c).functions.invoke(fn, { body: { checkoutId } });
    // Réponse d'erreur HTTP : le corps porte code et message en français.
    const body = (data ?? (await (error as { context?: Response } | null)?.context?.json?.().catch(() => null))) as
      | { ok?: boolean; status?: string; code?: string; message?: string }
      | null;
    if (body?.ok) return { ok: true, status: body.status ?? 'accepted' };
    if (body?.code && body.message) return { ok: false, code: body.code, message: body.message };
    return { ok: false, code: 'PROVIDER_ERROR', message: 'Le paiement n’a pas pu être lancé. Réessaie dans un instant.' };
  } catch {
    return NETWORK;
  }
}

/** C4 « Renvoyer » / C6 « Réessayer » : nouvel essai sur les mêmes commandes, puis la demande. */
export async function retryPayment(checkoutId: string, method: PaymentMethod, msisdn: string | undefined, c?: SupabaseClient | null): Promise<DepositResult> {
  try {
    const { error } = await client(c).rpc('retry_payment', { p_checkout: checkoutId, p_method: method, p_msisdn: msisdn ?? null });
    if (error) return rpcFailure(error);
  } catch {
    return NETWORK;
  }
  return method === 'mobile_money' ? requestDeposit(checkoutId, c) : { ok: true, status: 'succeeded' };
}
