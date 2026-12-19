// Taux du jour de la Banque Centrale du Congo (USD → CDF), rangé dans public.fx_rates.
// Appelée par la tâche planifiée yayo-taux-bcc (supabase/cron.sql). « Verify JWT » coupé :
// sans secret, car elle ne fait que lire le site public de la BCC et écrire une ligne par jour ;
// elle ne relit pas la BCC plus d'une fois toutes les 30 minutes, quel que soit l'appelant.
import { admin } from '../_shared/pawapay.ts';
import { BCC_PAGES, kinshasaDay, parseBccUsdRate } from '../_shared/bcc.ts';

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const THROTTLE_MS = 30 * 60 * 1000;

Deno.serve(async () => {
  const db = admin();
  const { data: last } = await db.from('fx_rates').select('rate_date, cdf_per_usd, fetched_at').order('fetched_at', { ascending: false }).limit(1).maybeSingle();
  if (last && Date.now() - new Date(last.fetched_at).getTime() < THROTTLE_MS) return reply({ ok: true, cached: true, ...last });

  const errors: string[] = [];
  for (const page of BCC_PAGES) {
    try {
      const res = await fetch(page, { headers: { 'User-Agent': 'YAYO-taux/1.0', Accept: 'text/html' }, signal: AbortSignal.timeout(15000) });
      if (!res.ok) {
        errors.push(`${page} → HTTP ${res.status}`);
        continue;
      }
      const rate = parseBccUsdRate(await res.text());
      if (!rate) {
        errors.push(`${page} → cours USD introuvable`);
        continue;
      }
      const row = { rate_date: rate.rateDate ?? kinshasaDay(), cdf_per_usd: rate.cdfPerUsd, source: page, fetched_at: new Date().toISOString() };
      const { error } = await db.from('fx_rates').upsert(row, { onConflict: 'rate_date' });
      if (error) return reply({ ok: false, error: error.message }, 500);
      return reply({ ok: true, ...row });
    } catch (e) {
      errors.push(`${page} → ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  // Rien de lisible : l'app garde le dernier taux connu.
  console.error('bcc-rate', errors);
  return reply({ ok: false, errors }, 502);
});
