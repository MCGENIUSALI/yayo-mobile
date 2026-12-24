// Send SMS Hook de Supabase Auth : Supabase génère le code de connexion (6 chiffres,
// 10 min) et appelle cette fonction, qui l'envoie par SMS via Infobip.
// Brancher : Authentication → Hooks → Send SMS hook → HTTPS → URL de cette fonction ;
// copier le secret affiché (v1,whsec_…) dans le secret SEND_SMS_HOOK_SECRET.
import { Webhook } from 'npm:standardwebhooks@1.0.0';
import { infobipDestination, infobipRequest, otpText, readInfobipResponse } from '../_shared/infobip.ts';

const hookSecret = (Deno.env.get('SEND_SMS_HOOK_SECRET') ?? '').replace('v1,whsec_', '');

const fail = (status: number, message: string) =>
  new Response(JSON.stringify({ error: { http_code: status, message } }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return fail(405, 'POST attendu');
  if (!hookSecret) return fail(500, 'SEND_SMS_HOOK_SECRET manquant');

  // Seul Supabase Auth, qui connaît le secret du hook, peut demander un envoi.
  const raw = await req.text();
  let event: { user?: { phone?: string }; sms?: { otp?: string } };
  try {
    event = new Webhook(hookSecret).verify(raw, Object.fromEntries(req.headers)) as typeof event;
  } catch {
    return fail(401, 'Signature du hook invalide');
  }

  const otp = event.sms?.otp ?? '';
  const to = infobipDestination(event.user?.phone ?? '');
  if (!/^\d{4,10}$/.test(otp)) return fail(400, 'Code manquant');
  // Message lu par l'app : seuls les numéros mobiles +243 sont servis.
  if (!to) return fail(400, 'YA YO envoie les codes seulement aux numéros mobiles congolais (+243).');

  const baseUrl = Deno.env.get('INFOBIP_BASE_URL');
  const apiKey = Deno.env.get('INFOBIP_API_KEY');
  const sender = Deno.env.get('INFOBIP_SENDER') ?? 'YAYO';
  if (!baseUrl || !apiKey) return fail(500, 'INFOBIP_BASE_URL ou INFOBIP_API_KEY manquant');

  try {
    const { url, init } = infobipRequest({ baseUrl, apiKey, sender }, to, otpText(otp));
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(8000) });
    const body = await res.json().catch(() => null);
    const r = readInfobipResponse(res.status, body);
    if (!r.ok) {
      // Le numéro est masqué dans les journaux.
      console.error('send-sms-infobip', to.slice(0, 5) + '…', r.reason);
      return fail(502, 'Le SMS n’a pas pu partir. Réessaie ou connecte-toi avec ton e-mail.');
    }
    return new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    console.error('send-sms-infobip', e instanceof Error ? e.message : e);
    return fail(502, 'Le SMS n’a pas pu partir. Réessaie ou connecte-toi avec ton e-mail.');
  }
});
