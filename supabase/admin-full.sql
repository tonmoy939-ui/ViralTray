-- ViralTray: Full Admin Panel tables, profiles.suspended, and admin RPCs
-- Safe to run more than once.

-- 1. Profile columns for suspension & manual plan tracking
alter table public.profiles add column if not exists suspended boolean not null default false;
alter table public.profiles add column if not exists plan_set_manually boolean not null default false;

revoke update (suspended, plan_set_manually) on public.profiles from authenticated, anon;
revoke insert (suspended, plan_set_manually) on public.profiles from authenticated, anon;
grant select (suspended, plan_set_manually) on public.profiles to authenticated;

-- Update billing guard trigger to also protect suspended & plan_set_manually from client writes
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
      new.suspended := false;
      new.plan_set_manually := false;
    else
      if new.trial_ends_at is null then new.trial_ends_at := now() + interval '3 days'; end if;
      if new.is_admin is null then new.is_admin := false; end if;
      if new.suspended is null then new.suspended := false; end if;
      if new.plan_set_manually is null then new.plan_set_manually := false; end if;
    end if;
  elsif tg_op = 'UPDATE' and client_role then
    new.plan := old.plan;
    new.trial_ends_at := old.trial_ends_at;
    new.is_admin := old.is_admin;
    new.suspended := old.suspended;
    new.plan_set_manually := old.plan_set_manually;
  end if;
  return new;
end;
$$;

-- 2. Subscriptions & Payments (admin-read only; writes by service_role webhook)
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  provider_customer_id text,
  provider_subscription_id text unique,
  plan text not null check (plan in ('free', 'early_bird', 'creator_pro')),
  status text not null,
  amount_cents integer not null default 0,
  currency text not null default 'USD',
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.subscriptions enable row level security;

drop trigger if exists subscriptions_set_updated_at on public.subscriptions;
create trigger subscriptions_set_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

drop policy if exists subscriptions_admin_select on public.subscriptions;
create policy subscriptions_admin_select on public.subscriptions
  for select to authenticated using (public.is_admin());

revoke all on public.subscriptions from public, anon, authenticated;
grant select on public.subscriptions to authenticated;

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  provider text not null,
  provider_payment_id text unique,
  amount_cents integer not null default 0,
  currency text not null default 'USD',
  status text not null,
  created_at timestamptz not null default now()
);

alter table public.payments enable row level security;

drop policy if exists payments_admin_select on public.payments;
create policy payments_admin_select on public.payments
  for select to authenticated using (public.is_admin());

revoke all on public.payments from public, anon, authenticated;
grant select on public.payments to authenticated;

-- 3. Engine run logs (admin-read only; written by generate-trays with service_role)
create table if not exists public.engine_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  mode text not null,
  user_id uuid references auth.users(id) on delete set null,
  creator_profile_id uuid references public.creator_profiles(id) on delete set null,
  status text not null,
  counts jsonb not null default '{}'::jsonb,
  error text,
  duration_ms integer
);

create index if not exists engine_runs_started_at_idx on public.engine_runs (started_at desc);

alter table public.engine_runs enable row level security;

drop policy if exists engine_runs_admin_select on public.engine_runs;
create policy engine_runs_admin_select on public.engine_runs
  for select to authenticated using (public.is_admin());

revoke all on public.engine_runs from public, anon, authenticated;
grant select on public.engine_runs to authenticated;

-- 4. App-wide settings (readable for public keys, writable by admins only)
create table if not exists public.app_settings (
  key text primary key,
  value text not null default '',
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.app_settings enable row level security;

drop trigger if exists app_settings_set_updated_at on public.app_settings;
create trigger app_settings_set_updated_at
  before update on public.app_settings
  for each row execute function public.set_updated_at();

drop policy if exists app_settings_public_select on public.app_settings;
create policy app_settings_public_select on public.app_settings
  for select to anon, authenticated
  using (key in ('announcement_banner', 'default_drop_time') or public.is_admin());

drop policy if exists app_settings_admin_insert on public.app_settings;
create policy app_settings_admin_insert on public.app_settings
  for insert to authenticated with check (public.is_admin());

drop policy if exists app_settings_admin_update on public.app_settings;
create policy app_settings_admin_update on public.app_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists app_settings_admin_delete on public.app_settings;
create policy app_settings_admin_delete on public.app_settings
  for delete to authenticated using (public.is_admin());

grant select on public.app_settings to anon, authenticated;
grant insert, update, delete on public.app_settings to authenticated;

insert into public.app_settings (key, value) values
  ('announcement_banner', ''),
  ('default_drop_time', '06:00')
on conflict (key) do nothing;

-- 5. Admin RPCs (all check public.is_admin())

create or replace function public.admin_list_users_v2()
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
  plan_set_manually boolean,
  suspended boolean,
  is_admin boolean,
  drafts_count bigint,
  onboarding_completed boolean
)
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_admin() then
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
    coalesce(p.plan_set_manually, false),
    coalesce(p.suspended, false),
    coalesce(p.is_admin, false),
    (select count(*) from public.drafts d where d.user_id = u.id),
    coalesce(p.onboarding_completed, false)
  from auth.users u
  left join public.profiles p on p.id = u.id
  order by u.created_at desc;
end;
$$;
revoke all on function public.admin_list_users_v2() from public, anon;
grant execute on function public.admin_list_users_v2() to authenticated;

create or replace function public.admin_overview_stats()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  res jsonb;
begin
  if not public.is_admin() then
    raise exception 'not allowed';
  end if;

  with days as (
    select generate_series(current_date - interval '29 days', current_date, interval '1 day')::date as day
  ),
  signups as (
    select d.day, count(u.id) as n
    from days d
    left join auth.users u on u.created_at::date = d.day
    group by d.day order by d.day
  ),
  drafts_d as (
    select d.day, count(dr.id) as n
    from days d
    left join public.drafts dr on dr.created_at::date = d.day
    group by d.day order by d.day
  ),
  fb_d as (
    select d.day, count(f.id) as n
    from days d
    left join public.draft_feedback f on f.created_at::date = d.day
    group by d.day order by d.day
  ),
  runs7 as (
    select
      count(*) as total,
      count(*) filter (where status in ('generated', 'skipped')) as ok
    from public.engine_runs
    where started_at >= now() - interval '7 days'
  )
  select jsonb_build_object(
    'total_users', (select count(*) from auth.users),
    'new_today', (select count(*) from auth.users where created_at >= current_date),
    'new_7d', (select count(*) from auth.users where created_at >= now() - interval '7 days'),
    'new_30d', (select count(*) from auth.users where created_at >= now() - interval '30 days'),
    'active_7d', (
      select count(distinct uid) from (
        select user_id as uid from public.draft_feedback where created_at >= now() - interval '7 days'
        union
        select id as uid from auth.users where last_sign_in_at >= now() - interval '7 days'
      ) a
    ),
    'drafts_today', (select count(*) from public.drafts where created_at >= current_date),
    'drafts_7d', (select count(*) from public.drafts where created_at >= now() - interval '7 days'),
    'engine_runs_7d', (select total from runs7),
    'engine_success_rate_7d', (select case when total = 0 then null else round((ok::numeric / total::numeric) * 100, 1) end from runs7),
    'mrr_cents', coalesce((select sum(amount_cents) from public.subscriptions where status = 'active'), 0),
    'paying_users', (select count(*) from public.profiles where plan in ('early_bird', 'creator_pro')),
    'signups_daily', (select jsonb_agg(jsonb_build_object('day', day, 'n', n)) from signups),
    'drafts_daily', (select jsonb_agg(jsonb_build_object('day', day, 'n', n)) from drafts_d),
    'feedback_daily', (select jsonb_agg(jsonb_build_object('day', day, 'n', n)) from fb_d)
  ) into res;
  return res;
end;
$$;
revoke all on function public.admin_overview_stats() from public, anon;
grant execute on function public.admin_overview_stats() to authenticated;

create or replace function public.admin_user_detail(target_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  res jsonb;
begin
  if not public.is_admin() then
    raise exception 'not allowed';
  end if;
  select jsonb_build_object(
    'user', (select jsonb_build_object('id', u.id, 'email', u.email, 'provider', coalesce(u.raw_app_meta_data->>'provider','email'), 'email_confirmed', (u.email_confirmed_at is not null), 'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at) from auth.users u where u.id = target_user_id),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = target_user_id),
    'creator_profiles', coalesce((select jsonb_agg(to_jsonb(cp) order by cp.created_at) from public.creator_profiles cp where cp.user_id = target_user_id), '[]'::jsonb),
    'drafts_by_tab', coalesce((select jsonb_object_agg(tab, cnt) from (select tab, count(*) cnt from public.drafts where user_id = target_user_id group by tab) t), '{}'::jsonb),
    'last_tray_date', (select max(day_date) from public.drafts where user_id = target_user_id),
    'feedback_counts', coalesce((select jsonb_object_agg(action, cnt) from (select action, count(*) cnt from public.draft_feedback where user_id = target_user_id group by action) f), '{}'::jsonb),
    'taste', (select to_jsonb(ut) from public.user_taste ut where ut.user_id = target_user_id)
  ) into res;
  return res;
end;
$$;
revoke all on function public.admin_user_detail(uuid) from public, anon;
grant execute on function public.admin_user_detail(uuid) to authenticated;

create or replace function public.admin_set_user_plan(target_user_id uuid, new_plan text)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_admin() then
    raise exception 'not allowed';
  end if;
  if new_plan not in ('free', 'early_bird', 'creator_pro') then
    raise exception 'invalid plan';
  end if;
  update public.profiles
     set plan = new_plan,
         plan_set_manually = (new_plan <> 'free')
   where id = target_user_id;
end;
$$;
revoke all on function public.admin_set_user_plan(uuid, text) from public, anon;
grant execute on function public.admin_set_user_plan(uuid, text) to authenticated;

create or replace function public.admin_set_user_suspended(target_user_id uuid, is_suspended boolean)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_admin() then
    raise exception 'not allowed';
  end if;
  if target_user_id = (select auth.uid()) and is_suspended then
    raise exception 'cannot suspend yourself';
  end if;
  update public.profiles
     set suspended = is_suspended
   where id = target_user_id;
end;
$$;
revoke all on function public.admin_set_user_suspended(uuid, boolean) from public, anon;
grant execute on function public.admin_set_user_suspended(uuid, boolean) to authenticated;

create or replace function public.admin_delete_user_drafts_for_date(target_user_id uuid, target_date date)
returns integer
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  deleted_count integer;
begin
  if not public.is_admin() then
    raise exception 'not allowed';
  end if;
  delete from public.drafts
   where user_id = target_user_id
     and day_date = target_date;
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;
revoke all on function public.admin_delete_user_drafts_for_date(uuid, date) from public, anon;
grant execute on function public.admin_delete_user_drafts_for_date(uuid, date) to authenticated;

create or replace function public.admin_feedback_overview()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  res jsonb;
begin
  if not public.is_admin() then
    raise exception 'not allowed';
  end if;
  select jsonb_build_object(
    'counts', coalesce((select jsonb_object_agg(action, cnt) from (select action, count(*) cnt from public.draft_feedback group by action) a), '{}'::jsonb),
    'top_liked_categories', coalesce((
      select jsonb_agg(jsonb_build_object('category', cat, 'n', cnt))
      from (
        select coalesce(d.category, f.tab) as cat, count(*) as cnt
        from public.draft_feedback f
        left join public.drafts d on d.id = f.draft_id
        where f.action in ('like', 'posted', 'starred')
        group by 1 order by 2 desc limit 10
      ) c
    ), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(x)
      from (
        select f.id, f.tab, f.action, f.variant, left(coalesce(f.text_snapshot,''), 220) as text_snapshot,
               f.created_at, u.email, p.x_handle
        from public.draft_feedback f
        left join auth.users u on u.id = f.user_id
        left join public.profiles p on p.id = f.user_id
        order by f.created_at desc limit 50
      ) x
    ), '[]'::jsonb)
  ) into res;
  return res;
end;
$$;
revoke all on function public.admin_feedback_overview() from public, anon;
grant execute on function public.admin_feedback_overview() to authenticated;

create or replace function public.admin_list_admins()
returns table (user_id uuid, email text, x_handle text, created_at timestamptz)
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_admin() then
    raise exception 'not allowed';
  end if;
  return query
  select p.id, u.email::text, p.x_handle, u.created_at
    from public.profiles p
    join auth.users u on u.id = p.id
   where p.is_admin
   order by u.created_at asc;
end;
$$;
revoke all on function public.admin_list_admins() from public, anon;
grant execute on function public.admin_list_admins() to authenticated;

create or replace function public.admin_set_admin_by_email(target_email text, make_admin boolean)
returns text
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  tid uuid;
begin
  if not public.is_admin() then
    raise exception 'not allowed';
  end if;
  select id into tid from auth.users where lower(email) = lower(trim(target_email)) limit 1;
  if tid is null then
    raise exception 'user not found';
  end if;
  if tid = (select auth.uid()) and not make_admin then
    raise exception 'cannot remove yourself as admin';
  end if;
  update public.profiles set is_admin = make_admin where id = tid;
  if not found then
    raise exception 'user has no profile yet';
  end if;
  return tid::text;
end;
$$;
revoke all on function public.admin_set_admin_by_email(text, boolean) from public, anon;
grant execute on function public.admin_set_admin_by_email(text, boolean) to authenticated;
