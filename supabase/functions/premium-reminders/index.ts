// US-33d · SMS Premium : rappel 3 jours avant la fin, puis avis de fin à l'échéance.
// Appelée par la tâche planifiée yayo-premium (supabase/cron.sql), jamais par l'app.
// « Verify JWT » coupé : la fonction exige l'en-tête x-cron-secret = secret CRON_SECRET
// (même valeur rangée dans le coffre de la base sous le nom yayo_cron_secret).
// Rejouable sans risque : la base ne rend que les SMS pas encore envoyés.
import { admin } from '../_shared/pawapay.ts';
import { infobipDestination, infobipRequest, premiumExpiredText, premiumReminderText, readInfobipResponse } from '../_shared/infobip.ts';

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply({ error: 'POST attendu' }, 405);
  const secret = Deno.env.get('CRON_SECRET');
  if (!secret || req.headers.get('x-cron-secret') !== secret) return reply({ error: 'Non autorisé' }, 401);

  const baseUrl = Deno.env.get('INFOBIP_BASE_URL');
  const apiKey = Deno.env.get('INFOBIP_API_KEY');
  const sender = Deno.env.get('INFOBIP_SENDER') ?? 'YAYO';
  if (!baseUrl || !apiKey) return reply({ error: 'INFOBIP_BASE_URL ou INFOBIP_API_KEY manquant' }, 500);

  const db = admin();
  const { data, error } = await db.rpc('premium_notices_due');
  if (error) return reply({ error: error.message }, 500);
  const due = (data ?? []) as { id: string; kind: 'reminder' | 'expired'; phone: string | null; period_until: string }[];

  const done = { sent: 0, failed: 0, no_phone: 0 };
  for (const n of due) {
    const to = infobipDestination(n.phone ?? '');
    if (!to) {
      await db.rpc('premium_notice_done', { p_notice: n.id, p_status: 'no_phone' });
      done.no_phone++;
      continue;
    }
    const text = n.kind === 'reminder' ? premiumReminderText(n.period_until) : premiumExpiredText();
    let status: 'sent' | 'failed' = 'failed';
    let why: string | null = null;
    try {
      const { url, init } = infobipRequest({ baseUrl, apiKey, sender }, to, text);
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(8000) });
      const r = readInfobipResponse(res.status, await res.json().catch(() => null));
      if (r.ok) status = 'sent';
      else why = r.reason;
    } catch (e) {
      why = e instanceof Error ? e.message : String(e);
    }
    // Échec (compte d'essai Infobip : seul le numéro vérifié reçoit) : noté, retenté au passage suivant pendant 24 h.
    if (status === 'sent') await db.rpc('premium_notice_done', { p_notice: n.id, p_status: 'sent' });
    else console.error('premium-reminders', to.slice(0, 5) + '…', why);
    done[status]++;
  }
  return reply({ ok: true, due: due.length, ...done });
});
