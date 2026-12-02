import { describe, expect, it, jest } from '@jest/globals';
import { attachReferral, parseRefCode, refUrl, shopShare } from '../serverAffiliate';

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
});
