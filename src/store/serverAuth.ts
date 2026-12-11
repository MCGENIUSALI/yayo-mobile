import type { SupabaseClient } from '@supabase/supabase-js';
import type { Account, IdentifierKind, OtpChannel, Role } from '@/domain/auth';
import { supabase } from '@/lib/supabase';

/**
 * Connexion par code avec Supabase Auth (A5–A7, E8, E9).
 * Le serveur génère, envoie et vérifie le code ; l'app n'en voit jamais la valeur.
 * Le profil (nom, ville, commune) vit dans la table `profiles`.
 */

export type ServerFailure = { ok: false; code: string; message: string };

const NETWORK = 'Pas de connexion au serveur YA YO. Vérifie ton réseau puis réessaie.';

/** Supabase error codes → message shown on A5/A6. */
export function authErrorMessage(code: string | undefined, kind: IdentifierKind): ServerFailure {
  switch (code) {
    case 'otp_expired':
      // Supabase uses the same code for a wrong code and an expired one.
      return { ok: false, code: 'WRONG_CODE', message: 'Code incorrect ou expiré. Vérifie les chiffres, ou demande un nouveau code.' };
    case 'over_sms_send_rate_limit':
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return { ok: false, code: 'RATE_LIMITED', message: 'Trop de codes demandés. Réessaie dans une heure ou contacte le support.' };
    case 'phone_provider_disabled':
      return { ok: false, code: 'SMS_UNAVAILABLE', message: 'L’envoi de SMS n’est pas encore ouvert. Connecte-toi avec ton e-mail.' };
    // Le SMS est parti chez Infobip mais a été refusé, ou le hook n'a pas répondu à temps.
    case 'sms_send_failed':
    case 'hook_timeout':
    case 'hook_timeout_after_retry':
    case 'hook_payload_invalid_content_type':
    case 'hook_payload_over_size_limit':
      return { ok: false, code: 'SMS_FAILED', message: 'Le SMS n’a pas pu partir. Réessaie dans un instant, ou connecte-toi avec ton e-mail.' };
    case 'email_provider_disabled':
    case 'email_address_invalid':
      return { ok: false, code: 'EMAIL_UNAVAILABLE', message: kind === 'email' ? 'Cette adresse e-mail n’est pas acceptée.' : 'Connexion impossible pour l’instant.' };
    case 'user_banned':
      return { ok: false, code: 'SUSPENDED', message: 'Ton compte est en cours d’examen. Contacte le support YA YO.' };
    case 'network':
      return { ok: false, code: 'NETWORK', message: NETWORK };
    default:
      return { ok: false, code: 'SERVER', message: 'Le serveur YA YO n’a pas pu répondre. Réessaie dans un instant.' };
  }
}

const codeOf = (e: unknown): string | undefined => {
  if (!e || typeof e !== 'object') return undefined;
  const err = e as { code?: string; name?: string; status?: number };
  if (err.code) return err.code;
  if (err.name === 'AuthRetryableFetchError' || err.status === 0) return 'network';
  return undefined;
};

function client(c?: SupabaseClient | null): SupabaseClient {
  const x = c ?? supabase;
  if (!x) throw new Error('Supabase non configuré');
  return x;
}

/** A5 / A6 « Recevoir un nouveau code ». Supabase envoie par SMS ou par e-mail ; pas d'appel vocal. */
export async function sendCode(kind: IdentifierKind, target: string, _channel: OtpChannel, c?: SupabaseClient | null): Promise<{ ok: true } | ServerFailure> {
  try {
    const { error } = await client(c).auth.signInWithOtp(
      kind === 'phone' ? { phone: target, options: { shouldCreateUser: true } } : { email: target, options: { shouldCreateUser: true } },
    );
    return error ? authErrorMessage(codeOf(error), kind) : { ok: true };
  } catch (e) {
    return authErrorMessage(codeOf(e) ?? 'network', kind);
  }
}

export type VerifyResult = { ok: true; userId: string; account: Account | null } | ServerFailure;

/** A6 : vérifie le code, puis charge le compte (null s'il reste à créer le profil, A7). */
export async function verifyCode(kind: IdentifierKind, target: string, code: string, c?: SupabaseClient | null): Promise<VerifyResult> {
  try {
    const { data, error } = await client(c).auth.verifyOtp(
      kind === 'phone' ? { phone: target, token: code, type: 'sms' } : { email: target, token: code, type: 'email' },
    );
    if (error || !data.user) return authErrorMessage(codeOf(error), kind);
    const account = await loadAccount(data.user.id, c);
    return { ok: true, userId: data.user.id, account };
  } catch (e) {
    return authErrorMessage(codeOf(e) ?? 'network', kind);
  }
}

interface ProfileRow {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  city: string | null;
  commune: string | null;
  is_admin: boolean;
  suspended: boolean;
  onboarded_at: string | null;
  created_at: string;
}

/** Profile row + shop / courier status → the app's Account. Null until A7 is done. */
export function toAccount(p: ProfileRow, shop?: { status: string } | null, courier?: { status: string } | null): Account | null {
  if (!p.onboarded_at || !p.name.trim()) return null;
  const roles: Role[] = ['buyer'];
  const pendingRoles: Role[] = [];
  if (shop?.status === 'approved') roles.push('seller');
  else if (shop?.status === 'pending') pendingRoles.push('seller');
  if (courier?.status === 'approved') roles.push('courier');
  else if (courier?.status === 'pending') pendingRoles.push('courier');
  if (p.is_admin) roles.push('admin');
  return {
    id: p.id,
    phone: p.phone ?? undefined,
    email: p.email ?? undefined,
    name: p.name,
    city: p.city ?? '',
    commune: p.commune ?? '',
    roles,
    pendingRoles,
    status: p.suspended ? 'suspended' : 'active',
    createdAt: p.created_at,
    termsAcceptedAt: p.onboarded_at,
  };
}

export async function loadAccount(userId: string, c?: SupabaseClient | null): Promise<Account | null> {
  const db = client(c);
  const [profile, shop, courier] = await Promise.all([
    db.from('profiles').select('id, name, phone, email, city, commune, is_admin, suspended, onboarded_at, created_at').eq('id', userId).maybeSingle(),
    db.from('shops').select('status').eq('owner_id', userId).maybeSingle(),
    db.from('couriers').select('status').eq('user_id', userId).maybeSingle(),
  ]);
  if (profile.error) throw profile.error;
  if (!profile.data) return null;
  return toAccount(profile.data as ProfileRow, shop.data, courier.data);
}

/** A7 : enregistre le profil. L'e-mail facultatif d'un compte téléphone va dans le profil. */
export async function saveProfile(
  userId: string,
  profile: { name: string; city: string; commune: string; email?: string },
  c?: SupabaseClient | null,
): Promise<{ ok: true; account: Account } | ServerFailure> {
  try {
    const db = client(c);
    const fields: Record<string, string> = {
      name: profile.name.trim().replace(/\s+/g, ' '),
      city: profile.city,
      commune: profile.commune,
      onboarded_at: new Date().toISOString(),
    };
    const { error } = await db.from('profiles').update(fields).eq('id', userId);
    if (error) return authErrorMessage(codeOf(error), 'phone');
    if (profile.email?.trim()) {
      // Never linked without proof: Supabase e-mails a confirmation link, and the
      // address reaches the profile only once confirmed (trigger on auth.users).
      // A failure here does not block the account.
      await db.auth.updateUser({ email: profile.email.trim() }).catch(() => undefined);
    }
    const account = await loadAccount(userId, c);
    if (!account) return { ok: false, code: 'SERVER', message: 'Le profil n’a pas été enregistré. Réessaie.' };
    return { ok: true, account };
  } catch (e) {
    return authErrorMessage(codeOf(e) ?? 'network', 'phone');
  }
}

export async function signOutServer(c?: SupabaseClient | null): Promise<void> {
  try {
    await client(c).auth.signOut();
  } catch {
    // Already signed out or offline: the local session is closed anyway.
  }
}

/* ───────────────────────── Continuer avec Google ───────────────────────── */

export type GoogleResult =
  | { ok: true; userId: string; email: string; name: string; account: Account | null }
  | { ok: false; code: 'CANCELLED' | 'GOOGLE_UNAVAILABLE' | 'NETWORK' | 'SERVER' | 'REDIRECTING'; message: string };

const GOOGLE_FAILED = 'La connexion Google n’a pas abouti. Réessaie, ou connecte-toi avec ton numéro ou ton e-mail.';

/** Lit le retour de Google (jetons dans le « # » du flux implicite, ou `code` du flux PKCE). */
export function oauthReturn(url: string): { accessToken: string; refreshToken: string } | { code: string } | { error: string } | null {
  const params = new URLSearchParams();
  const q = url.indexOf('?');
  const h = url.indexOf('#');
  if (q >= 0) new URLSearchParams(url.slice(q + 1, h > q ? h : undefined)).forEach((v, k) => params.set(k, v));
  if (h >= 0) new URLSearchParams(url.slice(h + 1)).forEach((v, k) => params.set(k, v));
  const err = params.get('error_description') ?? params.get('error');
  if (err) return { error: err };
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  if (accessToken && refreshToken) return { accessToken, refreshToken };
  const code = params.get('code');
  return code ? { code } : null;
}

/** Ouvre la session Supabase à partir du retour de Google, puis charge le compte (null s'il reste A7). */
export async function finishGoogle(url: string, c?: SupabaseClient | null): Promise<GoogleResult | null> {
  const back = oauthReturn(url);
  if (!back) return null;
  if ('error' in back) {
    const cancelled = /access_denied|cancel/i.test(back.error);
    return { ok: false, code: cancelled ? 'CANCELLED' : 'GOOGLE_UNAVAILABLE', message: cancelled ? '' : GOOGLE_FAILED };
  }
  try {
    const auth = client(c).auth;
    const { data, error } =
      'code' in back ? await auth.exchangeCodeForSession(back.code) : await auth.setSession({ access_token: back.accessToken, refresh_token: back.refreshToken });
    const user = data.session?.user;
    if (error || !user) return { ok: false, code: 'SERVER', message: GOOGLE_FAILED };
    const meta = (user.user_metadata ?? {}) as { full_name?: string; name?: string };
    const account = await loadAccount(user.id, c);
    return { ok: true, userId: user.id, email: user.email ?? '', name: (meta.full_name ?? meta.name ?? '').trim(), account };
  } catch (e) {
    return { ok: false, code: codeOf(e) === 'network' ? 'NETWORK' : 'SERVER', message: codeOf(e) === 'network' ? NETWORK : GOOGLE_FAILED };
  }
}

/**
 * « Continuer avec Google » (A5, A9). Supabase Auth fait l'échange avec Google.
 * - Web : la page part chez Google puis revient sur l'app (`returnTo`) ; le retour est lu au lancement.
 * - iPhone / Android : Google s'ouvre dans une fenêtre du navigateur, qui revient sur le lien yayo:// (ou exp:// dans Expo Go).
 */
export async function signInWithGoogle(
  returnTo: string,
  openAuthSession: ((url: string, returnTo: string) => Promise<{ type: string; url?: string }>) | null,
  c?: SupabaseClient | null,
): Promise<GoogleResult> {
  try {
    const { data, error } = await client(c).auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: returnTo, skipBrowserRedirect: !!openAuthSession, queryParams: { prompt: 'select_account' } },
    });
    if (error || !data.url) {
      const provider = codeOf(error) === 'validation_failed' || /provider is not enabled/i.test(error?.message ?? '');
      return { ok: false, code: provider ? 'GOOGLE_UNAVAILABLE' : 'SERVER', message: provider ? 'La connexion Google n’est pas encore ouverte. Utilise ton numéro ou ton e-mail.' : GOOGLE_FAILED };
    }
    // Web : le navigateur est déjà parti chez Google.
    if (!openAuthSession) return { ok: false, code: 'REDIRECTING', message: '' };
    const res = await openAuthSession(data.url, returnTo);
    if (res.type !== 'success' || !res.url) return { ok: false, code: 'CANCELLED', message: '' };
    return (await finishGoogle(res.url, c)) ?? { ok: false, code: 'SERVER', message: GOOGLE_FAILED };
  } catch (e) {
    return { ok: false, code: codeOf(e) === 'network' ? 'NETWORK' : 'SERVER', message: codeOf(e) === 'network' ? NETWORK : GOOGLE_FAILED };
  }
}
