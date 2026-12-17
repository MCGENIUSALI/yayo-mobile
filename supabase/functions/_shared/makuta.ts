// Adaptateur Makuta (Wolf Technologies) : PRÊT MAIS PAS BRANCHÉ.
// Aucune fonction Edge ne l'appelle tant que PAYMENT_PROVIDER ≠ makuta, et pawapay-deposit
// refuse encore Makuta (« pas encore branché ») : il manque les clés client_id / client_secret
// et l'extension que Makuta donne après le formulaire intégrateur, et les chemins exacts de
// l'API (collection Postman wolftech-online/makuta-payment-gateway-en).
//
// Ce qu'on sait (note de Makuta, 12 déc.) :
//   · jeton : POST {base}{MAKUTA_TOKEN_PATH} en Basic Auth client_id:client_secret → access_token (Bearer) ;
//   · chaque appel porte X-Extension et X-Signature ;
//   · X-Signature = Base64( RSA PKCS#1 v1.5 + SHA-256 ) du chemin pour un GET, du JSON compact pour un POST ;
//   · la clé privée (PKCS#8, « BEGIN PRIVATE KEY ») vit dans le secret MAKUTA_PRIVATE_KEY, jamais dans le dépôt.
// Ce fichier n'importe rien de Deno : il est testé avec Jest (WebCrypto).

export interface MakutaConfig {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  privateKeyPem: string;
  extension: string;
  /** Chemins à confirmer dans la doc Postman ; modifiables par secret sans redéployer. */
  tokenPath: string;
  depositPath: string;
  scope: string;
}

export function makutaConfig(env: Record<string, string | undefined>): MakutaConfig {
  return {
    baseUrl: (env.MAKUTA_BASE_URL ?? '').replace(/\/+$/, ''),
    clientId: env.MAKUTA_CLIENT_ID ?? '',
    clientSecret: env.MAKUTA_CLIENT_SECRET ?? '',
    privateKeyPem: env.MAKUTA_PRIVATE_KEY ?? '',
    extension: env.MAKUTA_EXTENSION ?? '',
    tokenPath: env.MAKUTA_TOKEN_PATH ?? '/oauth/token',
    depositPath: env.MAKUTA_DEPOSIT_PATH ?? '/payments',
    scope: env.MAKUTA_SCOPE ?? 'ctob',
  };
}

/** JSON compact (sans espaces) : c'est ce texte exact qui est signé ET envoyé. */
export const compactJson = (body: unknown) => JSON.stringify(body);

function pemBody(pem: string): Uint8Array {
  if (/BEGIN RSA PRIVATE KEY/.test(pem)) {
    throw new Error('Clé au format PKCS#1 : la convertir avec « openssl pkcs8 -topk8 -nocrypt -in makuta_private.pem »');
  }
  const b64 = pem.replace(/-----(BEGIN|END) [A-Z ]+-----/g, '').replace(/\s+/g, '');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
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
  return {
    url: `${cfg.baseUrl}${path}`,
    init: {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Extension': cfg.extension,
        'X-Signature': signature,
      },
      body: text,
    },
  };
}

/** Demande de jeton (Basic Auth). */
export function makutaTokenRequest(cfg: MakutaConfig): { url: string; init: RequestInit } {
  return {
    url: `${cfg.baseUrl}${cfg.tokenPath}`,
    init: {
      method: 'POST',
      headers: { Authorization: `Basic ${btoa(`${cfg.clientId}:${cfg.clientSecret}`)}`, 'Content-Type': 'application/json' },
      body: compactJson({ grant_type: 'client_credentials', scope: cfg.scope }),
    },
  };
}
