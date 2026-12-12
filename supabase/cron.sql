-- Tâches planifiées de YA YO (à lancer une fois dans le SQL Editor de Supabase ; répétable sans risque).
--   · yayo-paiements : demandes Mobile Money sans réponse, commandes non payées après 30 min
--     (stock rendu, gains d'affiliation rendus à l'acheteur).
--   · yayo-dispatch  : commandes prêtes sans livreur, proposées de nouveau.
-- Hors du dossier migrations : la base de test locale n'a pas pg_cron.
create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname in ('yayo-paiements', 'yayo-dispatch');
select cron.schedule('yayo-paiements', '* * * * *', 'select public.expire_payments()');
select cron.schedule('yayo-dispatch', '* * * * *', 'select public.dispatch_waiting()');
