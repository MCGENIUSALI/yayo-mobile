import { describe, expect, it, jest } from '@jest/globals';
import { depositFunction, momoOpen, payoutFunction, requestDeposit, retryPayment } from '../serverPayments';

jest.mock('@/lib/supabase', () => ({ supabase: null, isServerMode: () => false }));

describe('Mobile Money (pawaPay)', () => {
  it('reste fermé tant que le réglage momo_enabled n’est pas vrai', () => {
    expect(momoOpen(null)).toBe(false);
    expect(momoOpen({ momo_enabled: false })).toBe(false);
    expect(momoOpen({ momo_enabled: true })).toBe(true);
  });

  it('demande envoyée : seul l’id du paiement part vers la fonction', async () => {
    const invoke = jest.fn(async (_fn: string, _args: unknown) => ({ data: { ok: true, status: 'accepted' }, error: null }));
    expect(await requestDeposit('ck1', { functions: { invoke } } as never)).toEqual({ ok: true, status: 'accepted' });
    expect(invoke).toHaveBeenCalledWith('pawapay-deposit', { body: { checkoutId: 'ck1' } });
  });

  it('agrégateur choisi par le réglage payment_provider (pawaPay par défaut)', () => {
    expect(depositFunction(null)).toBe('pawapay-deposit');
    expect(depositFunction({ payment_provider: 'pawapay' })).toBe('pawapay-deposit');
    expect(depositFunction({ payment_provider: 'makuta' })).toBe('makuta-deposit');
    expect(payoutFunction(null)).toBe('pawapay-payout');
    expect(payoutFunction({ payment_provider: 'makuta' })).toBe('makuta-payout');
  });

  it('refus de l’opérateur : le message français de la fonction est gardé', async () => {
    const invoke = jest.fn(async () => ({ data: { ok: false, code: 'INVALID_PHONE_NUMBER', message: 'Ce numéro n’est pas reconnu par l’opérateur.' }, error: null }));
    expect(await requestDeposit('ck1', { functions: { invoke } } as never)).toMatchObject({ ok: false, code: 'INVALID_PHONE_NUMBER' });
  });

  it('erreur HTTP : le corps de la réponse donne le code', async () => {
    const context = { json: async () => ({ code: 'NOT_SIGNED_IN', message: 'Connecte-toi pour payer.' }) };
    const invoke = jest.fn(async () => ({ data: null, error: { context } }));
    expect(await requestDeposit('ck1', { functions: { invoke } } as never)).toMatchObject({ ok: false, code: 'NOT_SIGNED_IN' });
  });

  it('réessayer : nouvel essai en base puis nouvelle demande', async () => {
    const rpc = jest.fn(async (_fn: string, _args: unknown) => ({ data: 2, error: null }));
    const invoke = jest.fn(async (_fn: string, _args: unknown) => ({ data: { ok: true, status: 'accepted' }, error: null }));
    expect(await retryPayment('ck1', 'mobile_money', '+243812345678', { rpc, functions: { invoke } } as never)).toMatchObject({ ok: true });
    expect(rpc).toHaveBeenCalledWith('retry_payment', { p_checkout: 'ck1', p_method: 'mobile_money', p_msisdn: '+243812345678' });
    expect(invoke).toHaveBeenCalled();
  });

  it('réessayer après expiration de la garde : erreur de la base, pas de demande', async () => {
    const rpc = jest.fn(async () => ({ data: null, error: { code: 'P0001', hint: 'HOLD_EXPIRED', message: 'Ta commande a expiré. Reprends depuis le panier.' } }));
    const invoke = jest.fn();
    expect(await retryPayment('ck1', 'mobile_money', undefined, { rpc, functions: { invoke } } as never)).toMatchObject({ ok: false, code: 'HOLD_EXPIRED' });
    expect(invoke).not.toHaveBeenCalled();
  });
});
