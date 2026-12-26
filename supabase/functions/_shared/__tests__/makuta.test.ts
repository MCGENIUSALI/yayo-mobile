import { describe, expect, it } from '@jest/globals';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import { MAX_PAYOUT_TRIES, makutaAmountOk, makutaConfig, makutaOutcome, makutaPaymentBody, makutaRequest, makutaSign, makutaTokenRequest, MAKUTA_OPERATOR, readPayoutResponse } from '../makuta';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const verify = (data: string, sig: string) => createVerify('RSA-SHA256').update(data).verify(publicKey, Buffer.from(sig, 'base64'));
const keys = { MAKUTA_CLIENT_ID: 'id', MAKUTA_CLIENT_SECRET: 'secret', MAKUTA_PRIVATE_KEY: pem, MAKUTA_EXTENSION: 'ext' };

describe('Adaptateur Makuta', () => {
  const cfg = makutaConfig(keys);

  it('sandbox → dev, production → prod (sans remplacement possible)', () => {
    expect(cfg).toMatchObject({ env: 'dev', authUrl: 'https://auth-dev-pg.makuta.cash', pgUrl: 'https://dev-pg.makuta.cash' });
    expect(makutaConfig({ ...keys, PAYMENT_MODE: 'production', MAKUTA_BASE_URL: 'https://x', MAKUTA_AUTH_URL: 'https://y' })).toMatchObject({
      env: 'prod', authUrl: 'https://auth-pg.makuta.cash', pgUrl: 'https://pg.makuta.cash',
    });
  });

  it('signe l’exemple de la note (JSON compact) en RSA-SHA256 Base64', async () => {
    const payload = '{"owner":"John Doe","email":"john.doe@example.com"}';
    expect(verify(payload, await makutaSign(pem, payload))).toBe(true);
  });

  it('accepte une clé collée avec des \\n littéraux', async () => {
    const oneLine = pem.trim().replace(/\n/g, '\\n');
    expect(verify('x', await makutaSign(oneLine, 'x'))).toBe(true);
  });

  it('POST /api/transactions/ctob : le corps envoyé est exactement celui signé', async () => {
    const body = makutaPaymentBody({ operator: MAKUTA_OPERATOR['M-Pesa'], phone: '243813456789', currency: 'CDF', amount: 30500, reference: 'ref-1', reason: 'YA YO commande' });
    const { url, init } = await makutaRequest(cfg, 'tok', 'POST', '/api/transactions/ctob', body);
    expect(url).toBe('https://dev-pg.makuta.cash/api/transactions/ctob');
    expect(init.body).toBe('{"operator":"DRC_MPESA","accountNumber":"243813456789","currency":"CDF","amount":30500,"thirdPartyReference":"ref-1","reason":"YA YO commande"}');
    const h = init.headers as Record<string, string>;
    expect(h.Authorization).toBe('Bearer tok');
    expect(h['X-Extension']).toBe('ext');
    expect(verify(init.body as string, h['X-Signature'])).toBe(true);
  });

  it('GET signe le chemin exact', async () => {
    const { init } = await makutaRequest(cfg, 'tok', 'GET', '/api/transactions/abc');
    expect(init.body).toBeUndefined();
    expect(verify('/api/transactions/abc', (init.headers as Record<string, string>)['X-Signature'])).toBe(true);
  });

  it('jeton : Basic Auth, formulaire, scope env/opération', () => {
    const { url, init } = makutaTokenRequest(cfg, 'ctob');
    expect(url).toBe('https://auth-dev-pg.makuta.cash/oauth2/token');
    const h = init.headers as Record<string, string>;
    expect(h.Authorization).toBe(`Basic ${btoa('id:secret')}`);
    expect(h['Content-Type']).toBe('application/x-www-form-urlencoded');
    expect(init.body).toBe('grant_type=client_credentials&scope=dev%2Fctob');
  });

  it('statuts TS / TF / TP et contrôle du montant', () => {
    expect(makutaOutcome({ status: 'TS' })).toBe('completed');
    expect(makutaOutcome({ status: 'TF' })).toBe('failed');
    expect(makutaOutcome({ status: 'TP' })).toBe('waiting');
    expect(makutaOutcome({})).toBe('waiting');
    expect(makutaAmountOk({ id: 'x', amount: '5.00', currency: 'USD' }, { amount: 5, currency: 'USD' })).toBe(true);
    expect(makutaAmountOk({ id: 'x', amount: '5.00', currency: 'CDF' }, { amount: 5, currency: 'USD' })).toBe(false);
  });

  it('refuse une clé PKCS#1 avec la commande de conversion', async () => {
    await expect(makutaSign('-----BEGIN RSA PRIVATE KEY-----\nAAAA\n-----END RSA PRIVATE KEY-----', 'x')).rejects.toThrow(/pkcs8/);
  });
});

describe('Versements Makuta (btoc)', () => {
  it('2xx avec id : versement accepté', () => {
    expect(readPayoutResponse(200, { id: 'mk-1' }, 1)).toEqual({ status: 'accepted', makutaId: 'mk-1' });
  });
  it('4xx : refus définitif, avec le message de Makuta', () => {
    expect(readPayoutResponse(422, { message: 'Numéro invalide' }, 1)).toEqual({ status: 'rejected', failure_code: 'HTTP_422', message: 'Numéro invalide' });
  });
  it('5xx, 429 ou réponse sans id : on réessaie, puis on abandonne', () => {
    expect(readPayoutResponse(503, null, 1)).toEqual({ status: 'queued', failure_code: 'HTTP_503' });
    expect(readPayoutResponse(429, null, 1)).toEqual({ status: 'queued', failure_code: 'HTTP_429' });
    expect(readPayoutResponse(200, {}, 1)).toEqual({ status: 'queued', failure_code: 'HTTP_200' });
    expect(readPayoutResponse(503, null, MAX_PAYOUT_TRIES)).toMatchObject({ status: 'rejected', failure_code: 'HTTP_503' });
  });
});
