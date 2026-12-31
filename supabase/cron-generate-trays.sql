-- ViralTray: run generate-trays every 15 minutes.
-- DO NOT run this until GEMINI_API_KEY and CRON_SECRET are set in
-- Supabase Dashboard > Edge Functions > Secrets.
--
-- Before running, store the cron secret in Vault (same value as CRON_SECRET).
-- Run this once in the SQL Editor, replacing the placeholder:
--   select vault.create_secret('PASTE_THE_CRON_SECRET_HERE', 'viraltray_cron_secret');
--
-- Safe to run twice: the job is replaced if it already exists.

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'viraltray-generate-trays') then
    perform cron.unschedule('viraltray-generate-trays');
  end if;
end $$;

select cron.schedule(
  'viraltray-generate-trays',
  '*/15 * * * *',
  $job$
  select net.http_post(
    url := 'https://pxgnntwyxljkbicybdhc.supabase.co/functions/v1/generate-trays',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'viraltray_cron_secret' limit 1)
    ),
    body := '{"mode":"cron"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $job$
);

-- Check later:
--   select jobid, jobname, schedule, active from cron.job where jobname = 'viraltray-generate-trays';
--   select status_code, created from net._http_response order by created desc limit 5;
