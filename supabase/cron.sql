-- Tâches planifiées de YA YO (à lancer une fois dans le SQL Editor de Supabase ; répétable sans risque).
--   · yayo-paiements : demandes Mobile Money sans réponse, commandes non payées après 30 min
--     (stock rendu, gains d'affiliation rendus à l'acheteur).
--   · yayo-dispatch  : commandes prêtes sans livreur, proposées de nouveau.
-- Hors du dossier migrations : la base de test locale n'a pas pg_cron.
create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname in ('yayo-paiements', 'yayo-dispatch');
select cron.schedule('yayo-paiements', '* * * * *', 'select public.expire_payments()');
select cron.schedule('yayo-dispatch', '* * * * *', 'select public.dispatch_waiting()');

-- · yayo-premium (US-33d) : SMS Premium (rappel J-3, avis de fin), toutes les heures de 9 h à 19 h à Kinshasa.
--   L'apparence Premium s'arrête seule à l'échéance (premium_active) ; cette tâche n'envoie que les SMS.
--   Avant : 1) déployer la fonction Edge premium-reminders (Verify JWT coupé) ;
--           2) choisir un secret long et le ranger à deux endroits :
--              secret des fonctions Edge CRON_SECRET, et coffre de la base :
--              select vault.create_secret('<le même secret>', 'yayo_cron_secret');
create extension if not exists pg_net;
select cron.unschedule(jobid) from cron.job where jobname = 'yayo-premium';
select cron.schedule('yayo-premium', '0 8-18 * * *', $job$
  select net.http_post(
    url := 'https://yllteyygjmetckkcxfxx.supabase.co/functions/v1/premium-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'yayo_cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000)
$job$);

-- · yayo-taux-bcc : taux du jour de la Banque Centrale du Congo (USD → CDF) dans public.fx_rates,
--   à 9 h 05, 12 h 05 et 16 h 05 à Kinshasa (la BCC publie le cours du jour le matin).
--   Avant : déployer la fonction Edge bcc-rate (Verify JWT coupé ; pas de secret).
select cron.unschedule(jobid) from cron.job where jobname = 'yayo-taux-bcc';
select cron.schedule('yayo-taux-bcc', '5 8,11,15 * * *', $job$
  select net.http_post(
    url := 'https://yllteyygjmetckkcxfxx.supabase.co/functions/v1/bcc-rate',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000)
$job$);

-- · yayo-remboursements (Makuta) : remboursements Mobile Money des commandes annulées ou des litiges
--   (file public.makuta_payouts, kind = refund), envoyés à Makuta toutes les 2 minutes ; les versements
--   restés sans rappel (remboursements et retraits de gains) sont relus chez Makuta.
--   Même secret que yayo-premium (CRON_SECRET + yayo_cron_secret).
--   Avant : déployer la fonction Edge makuta-refund (Verify JWT coupé).
select cron.unschedule(jobid) from cron.job where jobname = 'yayo-remboursements';
select cron.schedule('yayo-remboursements', '*/2 * * * *', $job$
  select net.http_post(
    url := 'https://yllteyygjmetckkcxfxx.supabase.co/functions/v1/makuta-refund',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'yayo_cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000)
$job$);
