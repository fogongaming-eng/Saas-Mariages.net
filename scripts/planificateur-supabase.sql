-- Tâches planifiées gratuites avec Supabase (extensions pg_cron + pg_net), à exécuter UNE fois dans
-- Supabase → SQL Editor, après avoir remplacé les deux valeurs ci-dessous :
--   https://VOTRE-ADRESSE   → l'adresse publique d'Aumatly (BASE_URL)
--   VOTRE_CRON_SECRET       → la valeur de CRON_SECRET (variables de l'hébergeur)
-- Relève des demandes Gmail toutes les 3 minutes, relances dues toutes les heures.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobname) from cron.job where jobname in ('aumatly-releve', 'aumatly-relances');

select cron.schedule('aumatly-releve', '*/3 * * * *', $$
  select net.http_get(
    url := 'https://VOTRE-ADRESSE/api/cron/boite',
    headers := jsonb_build_object('Authorization', 'Bearer VOTRE_CRON_SECRET'),
    timeout_milliseconds := 55000
  );
$$);

select cron.schedule('aumatly-relances', '7 * * * *', $$
  select net.http_get(
    url := 'https://VOTRE-ADRESSE/api/cron/relances',
    headers := jsonb_build_object('Authorization', 'Bearer VOTRE_CRON_SECRET'),
    timeout_milliseconds := 55000
  );
$$);

-- Vérifier : select status_code, created from net._http_response order by created desc limit 10;  (200 attendu)
--           select * from cron.job_run_details order by start_time desc limit 10;   (exécutions)
