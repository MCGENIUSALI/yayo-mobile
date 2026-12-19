import { describe, expect, it, jest } from '@jest/globals';
import { attachReferral, estimatedGain, previewUrl, parseRefCode, refUrl, requestWithdrawal, shopShare, withdrawalOpen } from '../serverAffiliate';

jest.mock('@/lib/supabase', () => ({ supabase: null, isServerMode: () => false }));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: async () => null, setItem: async () => undefined }));

describe('affiliation', () => {
  it('reads a code typed, pasted or shared as a link', () => {
    expect(parseRefCode('k7f2q9')).toBe('K7F2Q9');
    expect(parseRefCode(' https://yayo-mobile.vercel.app/r/k7f2q9?p=abc ')).toBe('K7F2Q9');
    expect(parseRefCode('123')).toBeNull();
  });

  it('builds the personal link, with the shared product', () => {
    expect(refUrl('K7F2Q9', undefined, 'https://x.app/')).toBe('https://x.app/r/K7F2Q9');
    expect(refUrl('K7F2Q9', 'p 1', 'https://x.app')).toBe('https://x.app/r/K7F2Q9?p=p%201');
  });

  it('the affiliate is paid from the shop share, YA YO keeps its 10 %', () => {
    expect(shopShare(45000, 5)).toEqual({ price: 45000, yayo: 4500, affiliate: 2250, net: 38250 });
    expect(shopShare(45000, null)).toMatchObject({ affiliate: 0, net: 40500 });
  });

  it('a typed code is sent before the click; nothing to send stays local', async () => {
    const calls: [string, Record<string, unknown>][] = [];
    const db = { rpc: async (fn: string, args: Record<string, unknown>) => (calls.push([fn, args]), { data: { attached: true, reason: 'code', fee: 2250 }, error: null }) } as never;
    expect(await attachReferral('ck1', {}, db)).toEqual({ ok: true, value: { attached: false, reason: 'none' } });
    expect(calls).toHaveLength(0);
    expect(await attachReferral('ck1', { code: ' K7F2Q9 ', clickId: 'c1' }, db)).toMatchObject({ ok: true, value: { reason: 'code' } });
    expect(calls[0]).toEqual(['attach_referral', { p_checkout: 'ck1', p_code: 'K7F2Q9', p_click: 'c1' }]);
  });

  it('withdrawal: closed until YA YO opens it; the request is reserved in the base, then sent to the payout function', async () => {
    expect(withdrawalOpen({ affiliation_enabled: true })).toBe(false);
    expect(withdrawalOpen({ affiliation_enabled: true, withdrawal_enabled: true })).toBe(true);
    const calls: string[] = [];
    const db = {
      rpc: async (fn: string, args: Record<string, unknown>) => (calls.push(`${fn}:${args.p_amount}`), { data: 'w1', error: null }),
      functions: { invoke: async (fn: string, o: { body: unknown }) => (calls.push(`${fn}:${JSON.stringify(o.body)}`), { data: { ok: true, status: 'accepted' }, error: null }) },
    } as never;
    expect(await requestWithdrawal(20000, '81 234 5678', db)).toEqual({ ok: true, value: 'accepted' });
    expect(calls).toEqual(['request_withdrawal:20000', 'pawapay-payout:{"withdrawalId":"w1"}']);
    const refused = { rpc: async () => ({ data: null, error: { message: 'Le retrait des gains arrive bientôt sur YA YO.', hint: 'WITHDRAWAL_CLOSED', code: 'P0001' } }) } as never;
    expect(await requestWithdrawal(20000, '81 234 5678', refused)).toMatchObject({ ok: false, code: 'WITHDRAWAL_CLOSED' });
  });
});

describe('partage avec aperçu', () => {
  it('le lien produit porte le code, celui de la boutique non', () => {
    expect(previewUrl('p', 'abc', 'K7F2Q9', 'https://x.app/')).toBe('https://x.app/s/p/abc?r=K7F2Q9');
    expect(previewUrl('p', 'abc', null, 'https://x.app')).toBe('https://x.app/s/p/abc');
    expect(previewUrl('b', 'abc', 'K7F2Q9', 'https://x.app')).toBe('https://x.app/s/b/abc');
  });
  it('estime le gain au taux de la boutique', () => {
    expect(estimatedGain(65000, 5)).toBe(3250);
    expect(estimatedGain(65000, null)).toBe(0);
  });
});
