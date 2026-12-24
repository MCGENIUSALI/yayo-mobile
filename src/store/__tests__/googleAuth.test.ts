import { describe, expect, it, jest } from '@jest/globals';
import type { SupabaseClient } from '@supabase/supabase-js';
import { authGate, authReduce, createAuthState } from '@/domain/auth';
import { finishGoogle, oauthReturn, signInWithGoogle } from '../serverAuth';

jest.mock('@/lib/supabase', () => ({ supabase: null, isServerMode: () => false }));

const at = new Date(Date.UTC(2026, 11, 10, 12)).toISOString();

function fakeClient(opts: { oauthError?: { message: string; code?: string } } = {}) {
  const calls: { oauth: unknown[]; setSession: unknown[]; exchange: unknown[] } = { oauth: [], setSession: [], exchange: [] };
  const session = { user: { id: 'g1', email: 'awa@gmail.com', user_metadata: { full_name: 'Awa Lisanga' } } };
  const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: null, error: null }) };
  const c = {
    auth: {
      signInWithOAuth: async (args: unknown) => {
        calls.oauth.push(args);
        return opts.oauthError ? { data: { url: null }, error: opts.oauthError } : { data: { url: 'https://accounts.google.com/x' }, error: null };
      },
      setSession: async (args: unknown) => {
        calls.setSession.push(args);
        return { data: { session }, error: null };
      },
      exchangeCodeForSession: async (code: unknown) => {
        calls.exchange.push(code);
        return { data: { session }, error: null };
      },
    },
    from: () => query,
  };
  return { c: c as unknown as SupabaseClient, calls };
}

describe('Continuer avec Google', () => {
  it('reads the tokens or the code Google sends back', () => {
    expect(oauthReturn('https://yayo-mobile.vercel.app/#access_token=a&refresh_token=r&expires_in=3600')).toEqual({ accessToken: 'a', refreshToken: 'r' });
    expect(oauthReturn('exp://192.168.1.2:8081/--/?code=xyz')).toEqual({ code: 'xyz' });
    expect(oauthReturn('https://yayo-mobile.vercel.app/?error=access_denied')).toEqual({ error: 'access_denied' });
    expect(oauthReturn('https://yayo-mobile.vercel.app/produit/1')).toBeNull();
  });

  it('opens the session and asks for A7 when the profile is still to create', async () => {
    const { c, calls } = fakeClient();
    const r = await finishGoogle('yayo://#access_token=a&refresh_token=r', c);
    expect(calls.setSession).toEqual([{ access_token: 'a', refresh_token: 'r' }]);
    expect(r).toEqual({ ok: true, userId: 'g1', email: 'awa@gmail.com', name: 'Awa Lisanga', account: null });
  });

  it('a refusal on Google is silent, other errors are explained', async () => {
    expect(await finishGoogle('yayo://?error=access_denied', fakeClient().c)).toMatchObject({ ok: false, code: 'CANCELLED', message: '' });
    expect(await finishGoogle('yayo://?error=server_error', fakeClient().c)).toMatchObject({ ok: false, code: 'GOOGLE_UNAVAILABLE' });
  });

  it('on a phone, goes through the browser window and back', async () => {
    const { c, calls } = fakeClient();
    const open = jest.fn(async (_url: string, back: string) => ({ type: 'success', url: `${back}?code=k` }));
    const r = await signInWithGoogle('yayo://', open, c);
    expect(open).toHaveBeenCalledWith('https://accounts.google.com/x', 'yayo://');
    expect(calls.oauth[0]).toMatchObject({ provider: 'google', options: { redirectTo: 'yayo://', skipBrowserRedirect: true } });
    expect(calls.exchange).toEqual(['k']);
    expect(r.ok).toBe(true);
    const closed = await signInWithGoogle('yayo://', async () => ({ type: 'cancel' }), c);
    expect(closed).toMatchObject({ ok: false, code: 'CANCELLED' });
  });

  it('says when the Google provider is not open on the server', async () => {
    const { c } = fakeClient({ oauthError: { message: 'Unsupported provider: provider is not enabled', code: 'validation_failed' } });
    expect(await signInWithGoogle('yayo://', null, c)).toMatchObject({ ok: false, code: 'GOOGLE_UNAVAILABLE' });
  });

  it('a new Google account goes to A7 with its name prefilled', () => {
    const r = authReduce({ ...createAuthState(), onboardingDone: true }, {
      type: 'auth/serverVerified',
      userId: 'g1',
      account: null,
      at,
      via: { kind: 'email', target: 'awa@gmail.com', name: 'Awa Lisanga' },
    });
    expect(r.ok && r.auth.signup).toMatchObject({ kind: 'email', target: 'awa@gmail.com', userId: 'g1', name: 'Awa Lisanga' });
    expect(r.ok && authGate(r.auth)).toBe('guest');
  });
});
