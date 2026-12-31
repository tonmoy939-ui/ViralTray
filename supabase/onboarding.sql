-- New-user onboarding. Existing profiles remain usable by the current engine.
alter table public.profiles
  add column if not exists onboarding_completed_at timestamptz default null,
  add column if not exists creator_goal text;

update public.profiles
set onboarding_completed_at = coalesce(onboarding_completed_at, updated_at, created_at, now()),
    onboarding_completed = true
where onboarding_completed_at is null
  and (nullif(btrim(niche), '') is not null or onboarding_completed = true);

grant select (onboarding_completed_at, creator_goal),
      insert (onboarding_completed_at, creator_goal),
      update (onboarding_completed_at, creator_goal)
  on public.profiles to authenticated;

-- Keep the existing engine flag and the new timestamp consistent,
-- including for browsers still running the previous login flow.
create or replace function public.profiles_sync_onboarding()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.onboarding_completed = true and new.onboarding_completed_at is null then
    new.onboarding_completed_at := now();
  elsif new.onboarding_completed_at is not null then
    new.onboarding_completed := true;
  end if;
  return new;
end;
$$;

revoke all on function public.profiles_sync_onboarding() from public, anon, authenticated;

drop trigger if exists profiles_sync_onboarding on public.profiles;
create trigger profiles_sync_onboarding
before insert or update on public.profiles
for each row execute function public.profiles_sync_onboarding();

notify pgrst, 'reload schema';

-- Optional interface language preference.
alter table public.profiles
add column if not exists preferred_language text
constraint profiles_preferred_language_check check (preferred_language in ('en','bn'));
grant select (preferred_language), insert (preferred_language), update (preferred_language)
on public.profiles to authenticated;
notify pgrst, 'reload schema';
