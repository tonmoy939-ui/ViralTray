-- ViralTray: 3-day free trial + admin dashboard
-- Safe to run more than once. Paste into Supabase > SQL Editor and run.
-- Browser clients can never change plan, trial_ends_at or is_admin.

-- 1. New columns
alter table public.profiles add column if not exists trial_ends_at timestamptz;
alter table public.profiles add column if not exists is_admin boolean not null default false;

-- 2. New profiles: trial ends 3 days after signup, never admin.
--    Also: nobody except the service role / SQL editor may set or change
--    plan, trial_ends_at or is_admin (covers INSERT and upsert too).
create or replace function public.profiles_guard_billing()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  jwt_role text := coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '');
  client_role boolean := current_user in ('anon', 'authenticated') or jwt_role in ('anon', 'authenticated');
begin
  if tg_op = 'INSERT' then
    if client_role then
      new.plan := 'free';
      new.trial_ends_at := now() + interval '3 days';
      new.is_admin := false;
    else
      if new.trial_ends_at is null then
        new.trial_ends_at := now() + interval '3 days';
      end if;
      if new.is_admin is null then
        new.is_admin := false;
      end if;
    end if;
  elsif tg_op = 'UPDATE' and client_role then
    new.plan := old.plan;
    new.trial_ends_at := old.trial_ends_at;
    new.is_admin := old.is_admin;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_billing on public.profiles;
create trigger profiles_guard_billing
  before insert or update on public.profiles
  for each row execute function public.profiles_guard_billing();

-- 3. Backfill: existing profiles get a 3-day trial starting now.
update public.profiles
   set trial_ends_at = now() + interval '3 days'
 where trial_ends_at is null;

-- 4. Column-level UPDATE lock.
--    authenticated keeps UPDATE on: id, email, display_name, x_handle, niche,
--    favorite_creators, voice_tone, onboarding_completed, drop_time, timezone
--    (needed by the login/workspace upserts). plan was never granted.
revoke update (plan, trial_ends_at, is_admin) on public.profiles from authenticated, anon;
revoke insert (plan, trial_ends_at, is_admin) on public.profiles from authenticated, anon;

-- New columns must be readable by the signed-in owner (SELECT is table-level today;
-- these grants are harmless if so, and needed if SELECT is column-level).
grant select (trial_ends_at, is_admin) on public.profiles to authenticated;

-- 5. Admin account
update public.profiles p
   set is_admin = true
  from auth.users u
 where u.id = p.id
   and lower(u.email) = 'tonmoy939@gmail.com';

-- 6. Admin user list
create or replace function public.admin_list_users()
returns table (
  user_id uuid,
  email text,
  provider text,
  email_confirmed boolean,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  x_handle text,
  niche text,
  plan text,
  trial_ends_at timestamptz,
  drafts_count bigint,
  onboarding_completed boolean
)
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not exists (
    select 1 from public.profiles p
     where p.id = auth.uid() and p.is_admin
  ) then
    raise exception 'not allowed';
  end if;

  return query
  select
    u.id,
    u.email::text,
    coalesce(u.raw_app_meta_data ->> 'provider', 'email')::text,
    (u.email_confirmed_at is not null),
    u.created_at,
    u.last_sign_in_at,
    p.x_handle,
    p.niche,
    coalesce(p.plan, 'free'),
    p.trial_ends_at,
    (select count(*) from public.drafts d where d.user_id = u.id),
    coalesce(p.onboarding_completed, false)
  from auth.users u
  left join public.profiles p on p.id = u.id
  order by u.created_at desc;
end;
$$;

revoke all on function public.admin_list_users() from public, anon;
grant execute on function public.admin_list_users() to authenticated;
