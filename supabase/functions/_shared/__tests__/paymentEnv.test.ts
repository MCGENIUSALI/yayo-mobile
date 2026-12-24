import { describe, expect, it } from '@jest/globals';
import { resolvePaymentEnv, sameConfig } from '../paymentEnv';

describe('Bascule sandbox → production des paiements', () => {
  it('par défaut : pawaPay sandbox avec le jeton en place', () => {
    const e = resolvePaymentEnv({ PAWAPAY_API_TOKEN: 'sbx' });
    expect(e).toEqual({ ok: true, provider: 'pawapay', mode: 'sandbox', baseUrl: 'https://api.sandbox.pawapay.io', token: 'sbx' });
  });
  it('production : URL officielle et jeton LIVE, jamais le jeton sandbox', () => {
    expect(resolvePaymentEnv({ PAYMENT_MODE: 'production', PAWAPAY_API_TOKEN: 'sbx' })).toMatchObject({ ok: false, reason: 'PAWAPAY_API_TOKEN_LIVE manquant' });
    expect(resolvePaymentEnv({ PAYMENT_MODE: 'production', PAWAPAY_API_TOKEN_LIVE: 'live', PAWAPAY_BASE_URL: 'https://api.sandbox.pawapay.io' })).toMatchObject({
      ok: true,
      baseUrl: 'https://api.pawapay.io',
      token: 'live',
    });
  });
  it('sandbox : refuse une URL qui n’est pas le sandbox', () => {
    expect(resolvePaymentEnv({ PAWAPAY_API_TOKEN: 'sbx', PAWAPAY_BASE_URL: 'https://api.pawapay.io' })).toMatchObject({ ok: false });
  });
  it('valeurs inconnues refusées', () => {
    expect(resolvePaymentEnv({ PAYMENT_MODE: 'live' })).toMatchObject({ ok: false });
    expect(resolvePaymentEnv({ PAYMENT_PROVIDER: 'flexpay' })).toMatchObject({ ok: false });
  });
  it('Makuta : toutes les clés exigées', () => {
    expect(resolvePaymentEnv({ PAYMENT_PROVIDER: 'makuta', MAKUTA_BASE_URL: 'https://x' })).toMatchObject({ ok: false });
    expect(
      resolvePaymentEnv({ PAYMENT_PROVIDER: 'makuta', MAKUTA_BASE_URL: 'https://x/', MAKUTA_CLIENT_ID: 'a', MAKUTA_CLIENT_SECRET: 'b', MAKUTA_PRIVATE_KEY: 'k' }),
    ).toMatchObject({ ok: true, provider: 'makuta', baseUrl: 'https://x' });
  });
  it('deux verrous : la base doit dire la même chose que les secrets', () => {
    const live = resolvePaymentEnv({ PAYMENT_MODE: 'production', PAWAPAY_API_TOKEN_LIVE: 'live' });
    expect(sameConfig(live, { mode: 'sandbox', provider: 'pawapay' })).toMatch(/Mode différent/);
    expect(sameConfig(live, { mode: 'production', provider: 'pawapay' })).toBeNull();
    const sbx = resolvePaymentEnv({ PAWAPAY_API_TOKEN: 'sbx' });
    expect(sameConfig(sbx, { mode: 'sandbox', provider: 'makuta' })).toMatch(/Agrégateur/);
    expect(sameConfig(sbx, null)).not.toBeNull();
  });
});
