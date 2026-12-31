-- Vault holds viraltray_cron_secret. Only the Edge Function (service role) may verify it.
create or replace function public.verify_viraltray_cron_secret(candidate text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  expected text;
  diff integer := 0;
  i integer;
begin
  select s.decrypted_secret into expected
    from vault.decrypted_secrets s
   where s.name = 'viraltray_cron_secret'
   limit 1;
  if candidate is null or expected is null or candidate = '' or length(candidate) <> length(expected) then
    return false;
  end if;
  for i in 1..length(expected) loop
    diff := diff | (ascii(substr(candidate, i, 1)) # ascii(substr(expected, i, 1)));
  end loop;
  return diff = 0;
end;
$$;

revoke all on function public.verify_viraltray_cron_secret(text) from public, anon, authenticated;
grant execute on function public.verify_viraltray_cron_secret(text) to service_role;
