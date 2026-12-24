// Adaptateur Makuta (Wolf Technologies), d'après la doc officielle :
// https://wolftech-online.docs.buildwithfern.com (collection « Makuta Payment Gateway(En) »)
// et la note « Makuta signature specification » v1.0.0 du 20/06/2025.
//
//   · jeton   : POST {auth}/oauth2/token, Basic client_id:client_secret, x-www-form-urlencoded
//               grant_type=client_credentials & scope=<env>/<operation> (dev/ctob, dev/txn…), valable 300 s ;
//   · paiement: POST {pg}/api/transactions/ctob, Bearer + X-Signature + X-Extension ;
//   · statut  : GET  {pg}/api/transactions/{id}, signature = le chemin exact ;
//   · rappel  : POST sur notre callback { scope, status: TS|TF|TP, message, txnId, callbackReference },
//               SANS signature : il n'est jamais cru, le statut est relu par GET signé ;
//   · X-Signature = Base64( RSA PKCS#1 v1.5 + SHA-256 ) du JSON compact (POST) ou du chemin (GET).
// La clé privée (PKCS#8, « BEGIN PRIVATE KEY ») vit dans le secret MAKUTA_PRIVATE_KEY, jamais dans le dépôt.
// Ce fichier n'importe rien de Deno : il est testé avec Jest (WebCrypto).

export type MakutaEnv = 'dev' | 'prod';

export const MAKUTA_URLS: Record<MakutaEnv, { auth: string; pg: string }> = {
  dev: { auth: 'https://auth-dev-pg.makuta.cash', pg: 'https://dev-pg.makuta.cash' },
  prod: { auth: 'https://auth-pg.makuta.cash', pg: 'https://pg.makuta.cash' },
};

export interface MakutaConfig {
  env: MakutaEnv;
  authUrl: string;
  pgUrl: string;
  clientId: string;
  clientSecret: string;
  privateKeyPem: string;
  extension: string;
}

/** PAYMENT_MODE=production → prod ; sinon dev. Les URL de dev peuvent être remplacées pour les tests, jamais celles de prod. */
export function makutaConfig(env: Record<string, string | undefined>): MakutaConfig {
  const e: MakutaEnv = (env.PAYMENT_MODE ?? 'sandbox').trim().toLowerCase() === 'production' ? 'prod' : 'dev';
  const urls = MAKUTA_URLS[e];
  const trim = (u: string) => u.replace(/\/+$/, '');
  return {
    env: e,
    authUrl: trim(e === 'dev' ? (env.MAKUTA_AUTH_URL ?? urls.auth) : urls.auth),
    pgUrl: trim(e === 'dev' ? (env.MAKUTA_BASE_URL ?? urls.pg) : urls.pg),
    clientId: env.MAKUTA_CLIENT_ID ?? '',
    clientSecret: env.MAKUTA_CLIENT_SECRET ?? '',
    privateKeyPem: env.MAKUTA_PRIVATE_KEY ?? '',
    extension: env.MAKUTA_EXTENSION ?? '',
  };
}

/** Opérateur YA YO → code Makuta (sensible à la casse). */
export const MAKUTA_OPERATOR: Record<string, string> = {
  'M-Pesa': 'DRC_MPESA',
  'Orange Money': 'DRC_ORANGE_MONEY',
  'Airtel Money': 'DRC_AIRTEL_MONEY',
  Afrimoney: 'DRC_AFRIMONEY',
};

/** JSON compact (sans espaces) : c'est ce texte exact qui est signé ET envoyé. */
export const compactJson = (body: unknown) => JSON.stringify(body);

function pemBody(pem: string): Uint8Array<ArrayBuffer> {
  // Un secret collé sur une ligne peut porter des « \n » littéraux.
  const text = pem.replace(/\\n/g, '\n');
  if (/BEGIN RSA PRIVATE KEY/.test(text)) {
    throw new Error('Clé au format PKCS#1 : la convertir avec « openssl pkcs8 -topk8 -nocrypt -in makuta_private.pem »');
  }
  const b64 = text.replace(/-----(BEGIN|END) [A-Z ]+-----/g, '').replace(/\s+/g, '');
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const toB64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf)));

/** X-Signature : RSA PKCS#1 v1.5 + SHA-256, en Base64. */
export async function makutaSign(privateKeyPem: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey('pkcs8', pemBody(privateKeyPem), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  return toB64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(payload)));
}

/** Requête signée prête pour fetch : un GET signe le chemin, un POST signe le JSON compact. */
export async function makutaRequest(cfg: MakutaConfig, accessToken: string, method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ url: string; init: RequestInit }> {
  const text = method === 'POST' ? compactJson(body ?? {}) : undefined;
  const signature = await makutaSign(cfg.privateKeyPem, text ?? path);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    Accept: 'application/json',
    'X-Extension': cfg.extension,
    'X-Signature': signature,
  };
  if (text !== undefined) headers['Content-Type'] = 'application/json';
  return { url: `${cfg.pgUrl}${path}`, init: { method, headers, body: text } };
}

export type MakutaOperation = 'ctob' | 'btoc' | 'btob' | 'txn' | 'bulk';

/** Demande de jeton : Basic Auth, formulaire grant_type + scope « env/opération ». */
export function makutaTokenRequest(cfg: MakutaConfig, operation: MakutaOperation): { url: string; init: RequestInit } {
  return {
    url: `${cfg.authUrl}/oauth2/token`,
    init: {
      method: 'POST',
      headers: { Authorization: `Basic ${btoa(`${cfg.clientId}:${cfg.clientSecret}`)}`, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({ grant_type: 'client_credentials', scope: `${cfg.env}/${operation}` }).toString(),
    },
  };
}

/** Corps de POST /api/transactions/ctob. thirdPartyReference = notre id de ligne makuta_transactions. */
export function makutaPaymentBody(p: { operator: string; phone: string; currency: string; amount: number; reference: string; reason: string }) {
  return { operator: p.operator, accountNumber: p.phone, currency: p.currency, amount: p.amount, thirdPartyReference: p.reference, reason: p.reason };
}

export type MakutaTransaction = {
  id: string;
  thirdPartyReference?: string;
  currency?: string;
  amount?: string | number;
  amountDebited?: string | number;
  url?: string | null;
  qr?: string | null;
  status?: string;
  otp?: unknown;
  message?: string;
};

/** TS = réussi, TF = échoué, TP (ou absent) = en cours. */
export function makutaOutcome(t: Pick<MakutaTransaction, 'status'>): 'completed' | 'failed' | 'waiting' {
  const s = String(t.status ?? '').toUpperCase();
  return s === 'TS' ? 'completed' : s === 'TF' ? 'failed' : 'waiting';
}

/** Le montant et la devise lus chez Makuta doivent être ceux de la base, sinon : revue par YA YO. */
export function makutaAmountOk(t: MakutaTransaction, row: { amount: number; currency: string }): boolean {
  return Number(t.amount) === Number(row.amount) && String(t.currency ?? '').toUpperCase() === row.currency.toUpperCase();
}

// ───────────── Versements btoc (retraits de gains, remboursements) ─────────────

export type PayoutSend =
  | { status: 'accepted'; makutaId: string }
  | { status: 'queued'; failure_code: string } // réessayer plus tard (réseau, 5xx, 429)
  | { status: 'rejected'; failure_code: string; message: string }; // refus définitif : YA YO regarde

/** Au-delà, un versement injoignable passe en « rejected » pour la console YA YO. */
export const MAX_PAYOUT_TRIES = 20;

/** Ce qu'on fait de la réponse de Makuta à POST /api/transactions/btoc. */
export function readPayoutResponse(httpStatus: number, body: unknown, tries: number): PayoutSend {
  const b = (body ?? {}) as { id?: unknown; message?: unknown };
  if (httpStatus >= 200 && httpStatus < 300 && typeof b.id === 'string' && b.id) return { status: 'accepted', makutaId: b.id };
  const code = `HTTP_${httpStatus || 0}`;
  if (httpStatus >= 400 && httpStatus < 500 && httpStatus !== 429) {
    return { status: 'rejected', failure_code: code, message: String(b.message ?? code).slice(0, 300) };
  }
  if (tries >= MAX_PAYOUT_TRIES) return { status: 'rejected', failure_code: code, message: 'Trop d’essais sans réponse de Makuta' };
  return { status: 'queued', failure_code: code };
}
