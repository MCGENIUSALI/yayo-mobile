// Envoi d'un SMS par Infobip (API SMS v3), pour les codes de connexion.
// Les identifiants vivent dans les secrets des fonctions Edge, jamais dans l'app ni dans le dépôt :
//   INFOBIP_BASE_URL   l'URL de base propre au compte, par ex. https://xxxxx.api.infobip.com
//   INFOBIP_API_KEY    clé d'API avec le droit sms:message:send
//   INFOBIP_SENDER     expéditeur affiché (par ex. YAYO), enregistré chez Infobip pour la RDC
// Ce fichier n'importe rien de Deno : il est aussi testé avec Jest.

/** YA YO ne couvre que Kinshasa : seuls les numéros mobiles congolais reçoivent un code. */
const CD_MOBILE = /^\+?243(8[0-9]|9[0-9])\d{7}$/;

/** "+243812345678" ou "243812345678" → "243812345678" (format Infobip), sinon null. */
export function infobipDestination(phone: string): string | null {
  const p = phone.replace(/[\s-]/g, '');
  if (!CD_MOBILE.test(p)) return null;
  return p.replace(/^\+/, '');
}

/** Texte du SMS : court (un seul SMS), sans lien, avec la durée de validité. */
export function otpText(otp: string): string {
  return `${otp} est ton code YA YO. Il expire dans 10 minutes. Ne le partage avec personne.`;
}

export interface InfobipConfig {
  baseUrl: string;
  apiKey: string;
  sender: string;
}

export function infobipRequest(cfg: InfobipConfig, to: string, text: string): { url: string; init: RequestInit } {
  const base = /^https?:\/\//.test(cfg.baseUrl) ? cfg.baseUrl : `https://${cfg.baseUrl}`;
  return {
    url: `${base.replace(/\/+$/, '')}/sms/3/messages`,
    init: {
      method: 'POST',
      headers: {
        Authorization: `App ${cfg.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        messages: [{ sender: cfg.sender, destinations: [{ to }], content: { text } }],
      }),
    },
  };
}

type InfobipStatus = { groupName?: string; name?: string; description?: string };

/**
 * Lit la réponse d'Infobip. PENDING (ou DELIVERED) = accepté ; REJECTED, UNDELIVERABLE
 * ou EXPIRED = refusé tout de suite (expéditeur non enregistré, solde, numéro bloqué…).
 */
export function readInfobipResponse(httpStatus: number, body: unknown): { ok: true; messageId?: string } | { ok: false; reason: string } {
  const b = (body ?? {}) as {
    messages?: { messageId?: string; status?: InfobipStatus }[];
    requestError?: { serviceException?: { messageId?: string; text?: string } };
    errorCode?: string;
    description?: string;
  };
  if (httpStatus < 200 || httpStatus >= 300) {
    const e = b.requestError?.serviceException;
    const why = e?.text ?? b.description ?? e?.messageId ?? b.errorCode ?? 'erreur inconnue';
    return { ok: false, reason: `Infobip HTTP ${httpStatus} : ${why}` };
  }
  const m = b.messages?.[0];
  const group = m?.status?.groupName ?? '';
  if (group === 'PENDING' || group === 'DELIVERED') return { ok: true, messageId: m?.messageId };
  return { ok: false, reason: `Infobip a refusé le SMS : ${m?.status?.name ?? group ?? '?'} ${m?.status?.description ?? ''}`.trim() };
}
