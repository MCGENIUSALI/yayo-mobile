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

/* ---------- US-33d · SMS Premium (rappel J-3 et fin) ---------- */
// Alphabet GSM-7 seulement (apostrophe droite, pas de « ’ ») pour tenir dans un seul SMS de 160 caractères.

/** "2026-12-16T…" → "16/12" (heure de Kinshasa, UTC+1). */
export function shortDate(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 3_600_000);
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function premiumReminderText(until: string): string {
  return `YA YO : ton Premium se termine le ${shortDate(until)}. Renouvelle dans Ma boutique > Renouveler Premium pour garder ton mini-site. Tes produits restent en ligne.`;
}

export function premiumExpiredText(): string {
  return "YA YO : ton Premium est terminé. Ta boutique a repris l'apparence standard, tes produits restent en ligne. Renouvelle dans Ma boutique > Renouveler Premium.";
}

const GSM7 = /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà]*$/;
/** Un seul SMS : GSM-7 et 160 caractères au plus. */
export const fitsOneSms = (t: string) => GSM7.test(t) && t.length <= 160;
