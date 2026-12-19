import { describe, expect, it } from '@jest/globals';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import { makutaConfig, makutaRequest, makutaSign, makutaTokenRequest } from '../makuta';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const verify = (data: string, sig: string) => createVerify('RSA-SHA256').update(data).verify(publicKey, Buffer.from(sig, 'base64'));

describe('Adaptateur Makuta (pas branché)', () => {
  const cfg = makutaConfig({ MAKUTA_BASE_URL: 'https://makuta.test/', MAKUTA_CLIENT_ID: 'id', MAKUTA_CLIENT_SECRET: 'secret', MAKUTA_PRIVATE_KEY: pem, MAKUTA_EXTENSION: 'ext' });

  it('signe en RSA PKCS#1 v1.5 + SHA-256, vérifiable avec la clé publique', async () => {
    const sig = await makutaSign(pem, '/payments/123');
    expect(verify('/payments/123', sig)).toBe(true);
    expect(verify('/payments/124', sig)).toBe(false);
  });

  it('POST : signe exactement le JSON compact envoyé', async () => {
    const { url, init } = await makutaRequest(cfg, 'tok', 'POST', cfg.depositPath, { amount: 5, currency: 'USD' });
    expect(url).toBe('https://makuta.test/payments');
    expect(init.body).toBe('{"amount":5,"currency":"USD"}');
    const h = init.headers as Record<string, string>;
    expect(h['X-Extension']).toBe('ext');
    expect(verify(init.body as string, h['X-Signature'])).toBe(true);
  });

  it('GET : signe le chemin', async () => {
    const { init } = await makutaRequest(cfg, 'tok', 'GET', '/payments/9');
    expect(verify('/payments/9', (init.headers as Record<string, string>)['X-Signature'])).toBe(true);
  });

  it('jeton en Basic Auth', () => {
    const { init } = makutaTokenRequest(cfg);
    expect((init.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from('id:secret').toString('base64')}`);
  });

  it('refuse une clé PKCS#1 avec la commande de conversion', async () => {
    await expect(makutaSign('-----BEGIN RSA PRIVATE KEY-----\nAAAA\n-----END RSA PRIVATE KEY-----', 'x')).rejects.toThrow(/pkcs8/);
  });
});
