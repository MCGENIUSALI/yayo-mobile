// Bascule sandbox → production des paiements (préparée, PAS activée).
// Ce fichier n'importe rien de Deno : il est testé avec Jest.
//
// Secrets des fonctions Edge lus ici :
//   PAYMENT_PROVIDER   pawapay (par défaut) | makuta
//   PAYMENT_MODE       sandbox (par défaut) | production
//   pawaPay  sandbox     PAWAPAY_API_TOKEN        (en place)  → https://api.sandbox.pawapay.io
//   pawaPay  production  PAWAPAY_API_TOKEN_LIVE   (à créer)   → https://api.pawapay.io
//   Makuta               MAKUTA_CLIENT_ID, MAKUTA_CLIENT_SECRET, MAKUTA_PRIVATE_KEY, MAKUTA_EXTENSION
//                        sandbox → dev-pg.makuta.cash, production → pg.makuta.cash (voir makuta.ts)
//
// Règles de sûreté :
//   · la production n'utilise jamais le jeton sandbox, et inversement : une clé manquante bloque,
//     elle ne retombe pas sur l'autre mode (un faux succès sandbox passerait pour un vrai paiement) ;
//   · la base doit dire la même chose (réglages payment_mode / payment_provider) : deux verrous.

export type PaymentProvider = 'pawapay' | 'makuta';
export type PaymentMode = 'sandbox' | 'production';

export const PAWAPAY_URL: Record<PaymentMode, string> = {
  sandbox: 'https://api.sandbox.pawapay.io',
  production: 'https://api.pawapay.io',
};

export type PaymentEnv =
  | { ok: true; provider: PaymentProvider; mode: PaymentMode; baseUrl: string; token: string }
  | { ok: false; provider: string; mode: string; reason: string };

type Env = Record<string, string | undefined>;

export function resolvePaymentEnv(env: Env): PaymentEnv {
  const provider = (env.PAYMENT_PROVIDER ?? 'pawapay').trim().toLowerCase();
  const mode = (env.PAYMENT_MODE ?? 'sandbox').trim().toLowerCase();
  if (provider !== 'pawapay' && provider !== 'makuta') return { ok: false, provider, mode, reason: `PAYMENT_PROVIDER inconnu : ${provider}` };
  if (mode !== 'sandbox' && mode !== 'production') return { ok: false, provider, mode, reason: `PAYMENT_MODE inconnu : ${mode}` };

  if (provider === 'pawapay') {
    const token = mode === 'production' ? env.PAWAPAY_API_TOKEN_LIVE : env.PAWAPAY_API_TOKEN;
    if (!token) return { ok: false, provider, mode, reason: mode === 'production' ? 'PAWAPAY_API_TOKEN_LIVE manquant' : 'PAWAPAY_API_TOKEN manquant' };
    // PAWAPAY_BASE_URL ne sert qu'en sandbox (tests) : la production vise toujours l'URL officielle.
    const baseUrl = mode === 'production' ? PAWAPAY_URL.production : (env.PAWAPAY_BASE_URL ?? PAWAPAY_URL.sandbox);
    if (mode === 'sandbox' && !/sandbox/.test(baseUrl)) return { ok: false, provider, mode, reason: 'PAWAPAY_BASE_URL doit viser le sandbox en mode sandbox' };
    return { ok: true, provider, mode, baseUrl: baseUrl.replace(/\/+$/, ''), token };
  }

  const missing = ['MAKUTA_CLIENT_ID', 'MAKUTA_CLIENT_SECRET', 'MAKUTA_PRIVATE_KEY', 'MAKUTA_EXTENSION'].filter((k) => !env[k]);
  if (missing.length) return { ok: false, provider, mode, reason: `${missing.join(', ')} manquant` };
  // Une URL de remplacement ne sert qu'en sandbox, et doit viser le dev de Makuta ou un faux serveur de test.
  const baseUrl = mode === 'production' ? 'https://pg.makuta.cash' : (env.MAKUTA_BASE_URL ?? 'https://dev-pg.makuta.cash').replace(/\/+$/, '');
  if (mode === 'sandbox' && baseUrl === 'https://pg.makuta.cash') return { ok: false, provider, mode, reason: 'MAKUTA_BASE_URL vise la production en mode sandbox' };
  return { ok: true, provider, mode, baseUrl, token: '' };
}

/** Deuxième verrou : la base (payment_config) et les secrets doivent dire la même chose. */
export function sameConfig(env: PaymentEnv, db: { mode?: string; provider?: string } | null): string | null {
  if (!env.ok) return env.reason;
  if (!db) return 'payment_config illisible';
  if (db.mode !== env.mode) return `Mode différent : base = ${db.mode}, secrets = ${env.mode}`;
  if (db.provider !== env.provider) return `Agrégateur différent : base = ${db.provider}, secrets = ${env.provider}`;
  return null;
}
