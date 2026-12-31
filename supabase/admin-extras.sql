-- ViralTray: Admin Panel Extras (quality flags, retention/activity, email outbox, waitlist, coupons, cost/errors, audit log)
-- Safe to run more than once.

-- 1. Draft quality flags
create table if not exists public.draft_quality_flags (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid references public.drafts(id) on delete cascade,
  tab text not null,
  rating text not null check (rating in ('good', 'bad')),
  reason text not null default '',
  text_snapshot text not null default '',
  flagged_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists draft_quality_flags_created_idx on public.draft_quality_flags (created_at desc);
alter table public.draft_quality_flags enable row level security;

drop policy if exists dqf_admin_all on public.draft_quality_flags;
create policy dqf_admin_all on public.draft_quality_flags
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.draft_quality_flags to authenticated;

-- 2. User activity (for D1/D7/D30 retention)
create table if not exists public.user_activity (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  activity_date date not null default current_date,
  last_seen timestamptz not null default now(),
  unique (user_id, activity_date)
);
create index if not exists user_activity_date_idx on public.user_activity (activity_date desc);
alter table public.user_activity enable row level security;

drop policy if exists ua_select on public.user_activity;
create policy ua_select on public.user_activity
  for select to authenticated using ((select auth.uid()) = user_id or public.is_admin());

drop policy if exists ua_insert_own on public.user_activity;
create policy ua_insert_own on public.user_activity
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists ua_update_own on public.user_activity;
create policy ua_update_own on public.user_activity
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert, update on public.user_activity to authenticated;

-- 3. Email outbox
create table if not exists public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  recipient_scope text not null,
  recipient_email text,
  template text,
  subject text not null,
  body text not null,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'cancelled')),
  error text,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists email_outbox_created_idx on public.email_outbox (created_at desc);
alter table public.email_outbox enable row level security;

drop policy if exists email_outbox_admin_all on public.email_outbox;
create policy email_outbox_admin_all on public.email_outbox
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.email_outbox to authenticated;

-- 4. Waitlist extensions (keep anon insert intact)
alter table public.waitlist add column if not exists niche text;
alter table public.waitlist add column if not exists invited_at timestamptz;

drop policy if exists waitlist_admin_select on public.waitlist;
create policy waitlist_admin_select on public.waitlist
  for select to authenticated using (public.is_admin());

drop policy if exists waitlist_admin_update on public.waitlist;
create policy waitlist_admin_update on public.waitlist
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists waitlist_admin_delete on public.waitlist;
create policy waitlist_admin_delete on public.waitlist
  for delete to authenticated using (public.is_admin());

grant select, update, delete on public.waitlist to authenticated;
grant insert (email, source, niche) on public.waitlist to anon, authenticated;

-- 5. Coupons
create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  percent_off integer not null check (percent_off >= 1 and percent_off <= 100),
  max_uses integer,
  used_count integer not null default 0,
  expires_at timestamptz,
  active boolean not null default true,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.coupons enable row level security;

drop policy if exists coupons_admin_all on public.coupons;
create policy coupons_admin_all on public.coupons
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.coupons to authenticated;

-- 6. Cost tracking + Error resolution on engine_runs
alter table public.engine_runs add column if not exists input_tokens integer not null default 0;
alter table public.engine_runs add column if not exists output_tokens integer not null default 0;
alter table public.engine_runs add column if not exists model text;
alter table public.engine_runs add column if not exists resolved boolean not null default false;
alter table public.engine_runs add column if not exists resolved_at timestamptz;
alter table public.engine_runs add column if not exists resolved_by uuid references auth.users(id) on delete set null;

drop policy if exists engine_runs_admin_update on public.engine_runs;
create policy engine_runs_admin_update on public.engine_runs
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
grant update (resolved, resolved_at, resolved_by) on public.engine_runs to authenticated;

insert into public.app_settings (key, value) values
  ('gemini_input_price_per_m', '0.30'),
  ('gemini_output_price_per_m', '2.50')
on conflict (key) do nothing;

-- 7. Admin audit log (append-only for admins)
create table if not exists public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid default auth.uid() references auth.users(id) on delete set null,
  admin_email text,
  action text not null,
  target text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists admin_audit_log_created_idx on public.admin_audit_log (created_at desc);
alter table public.admin_audit_log enable row level security;

drop policy if exists audit_admin_select on public.admin_audit_log;
create policy audit_admin_select on public.admin_audit_log
  for select to authenticated using (public.is_admin());

drop policy if exists audit_admin_insert on public.admin_audit_log;
create policy audit_admin_insert on public.admin_audit_log
  for insert to authenticated with check (public.is_admin());

grant select, insert on public.admin_audit_log to authenticated;

-- Helper RPC to record an audit entry
create or replace function public.admin_log_action(p_action text, p_target text default null, p_details jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  aemail text;
begin
  if not public.is_admin() then
    raise exception 'not allowed';
  end if;
  select u.email into aemail from auth.users u where u.id = (select auth.uid());
  insert into public.admin_audit_log (admin_id, admin_email, action, target, details)
  values ((select auth.uid()), aemail, p_action, p_target, coalesce(p_details, '{}'::jsonb));
end;
$$;
revoke all on function public.admin_log_action(text, text, jsonb) from public, anon;
grant execute on function public.admin_log_action(text, text, jsonb) to authenticated;

-- Update existing admin mutation RPCs to log into admin_audit_log automatically
create or replace function public.admin_set_user_plan(target_user_id uuid, new_plan text)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if new_plan not in ('free', 'early_bird', 'creator_pro') then raise exception 'invalid plan'; end if;
  update public.profiles set plan = new_plan, plan_set_manually = (new_plan <> 'free') where id = target_user_id;
  perform public.admin_log_action('change_plan', target_user_id::text, jsonb_build_object('plan', new_plan));
end;
$$;

create or replace function public.admin_set_user_suspended(target_user_id uuid, is_suspended boolean)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if target_user_id = (select auth.uid()) and is_suspended then raise exception 'cannot suspend yourself'; end if;
  update public.profiles set suspended = is_suspended where id = target_user_id;
  perform public.admin_log_action(case when is_suspended then 'suspend_user' else 'unsuspend_user' end, target_user_id::text, '{}'::jsonb);
end;
$$;

create or replace function public.admin_delete_user_drafts_for_date(target_user_id uuid, target_date date)
returns integer
language plpgsql
security definer
set search_path = public, auth
as $$
declare deleted_count integer;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  delete from public.drafts where user_id = target_user_id and day_date = target_date;
  get diagnostics deleted_count = row_count;
  perform public.admin_log_action('delete_drafts', target_user_id::text, jsonb_build_object('date', target_date, 'deleted', deleted_count));
  return deleted_count;
end;
$$;

create or replace function public.admin_set_admin_by_email(target_email text, make_admin boolean)
returns text
language plpgsql
security definer
set search_path = public, auth
as $$
declare tid uuid;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select id into tid from auth.users where lower(email) = lower(trim(target_email)) limit 1;
  if tid is null then raise exception 'user not found'; end if;
  if tid = (select auth.uid()) and not make_admin then raise exception 'cannot remove yourself as admin'; end if;
  update public.profiles set is_admin = make_admin where id = tid;
  if not found then raise exception 'user has no profile yet'; end if;
  perform public.admin_log_action(case when make_admin then 'add_admin' else 'remove_admin' end, lower(trim(target_email)), jsonb_build_object('user_id', tid));
  return tid::text;
end;
$$;

-- Sample today's (or latest day's) engine drafts across users for Quality Check tab
create or replace function public.admin_sample_drafts(p_limit integer default 15)
returns table (
  draft_id uuid,
  user_id uuid,
  user_handle text,
  tab text,
  day_date date,
  title text,
  body text,
  category text,
  flag_rating text,
  flag_reason text
)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  latest_day date;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select max(d.day_date) into latest_day from public.drafts d where d.metadata->>'source' = 'engine';
  if latest_day is null then
    select max(d.day_date) into latest_day from public.drafts d;
  end if;
  return query
  select
    d.id,
    d.user_id,
    p.x_handle,
    d.tab,
    d.day_date,
    d.title,
    left(d.body, 500),
    d.category,
    f.rating,
    f.reason
  from public.drafts d
  left join public.profiles p on p.id = d.user_id
  left join lateral (
    select qf.rating, qf.reason
    from public.draft_quality_flags qf
    where qf.draft_id = d.id
    order by qf.created_at desc limit 1
  ) f on true
  where d.day_date = latest_day
  order by random()
  limit greatest(1, least(p_limit, 50));
end;
$$;
revoke all on function public.admin_sample_drafts(integer) from public, anon;
grant execute on function public.admin_sample_drafts(integer) to authenticated;

-- Retention, top niches/creators, cost daily, unresolved errors
create or replace function public.admin_retention_and_trends()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  res jsonb;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;

  with cohorts as (
    select
      u.id,
      u.created_at::date as signup_day,
      exists (select 1 from public.user_activity ua where ua.user_id = u.id and ua.activity_date >= u.created_at::date + 1) as ret_d1,
      exists (select 1 from public.user_activity ua where ua.user_id = u.id and ua.activity_date >= u.created_at::date + 7) as ret_d7,
      exists (select 1 from public.user_activity ua where ua.user_id = u.id and ua.activity_date >= u.created_at::date + 30) as ret_d30
    from auth.users u
  ),
  ret as (
    select
      count(*) filter (where signup_day <= current_date - 1) as d1_elig,
      count(*) filter (where signup_day <= current_date - 1 and ret_d1) as d1_ret,
      count(*) filter (where signup_day <= current_date - 7) as d7_elig,
      count(*) filter (where signup_day <= current_date - 7 and ret_d7) as d7_ret,
      count(*) filter (where signup_day <= current_date - 30) as d30_elig,
      count(*) filter (where signup_day <= current_date - 30 and ret_d30) as d30_ret
    from cohorts
  ),
  days14 as (
    select generate_series(current_date - interval '13 days', current_date, interval '1 day')::date as day
  ),
  costs as (
    select
      d.day,
      coalesce(sum(r.input_tokens), 0) as input_tokens,
      coalesce(sum(r.output_tokens), 0) as output_tokens,
      count(r.id) as runs,
      count(distinct r.user_id) as users
    from days14 d
    left join public.engine_runs r on r.started_at::date = d.day
    group by d.day order by d.day
  ),
  niches as (
    select trim(n) as name, count(*) as cnt
    from public.profiles p, lateral unnest(string_to_array(coalesce(p.niche, ''), ',')) as n
    where trim(n) <> ''
    group by 1 order by 2 desc limit 10
  ),
  creators as (
    select trim(c) as handle, count(*) as cnt
    from public.profiles p, lateral unnest(coalesce(p.favorite_creators, '{}'::text[])) as c
    where trim(c) <> ''
    group by 1 order by 2 desc limit 12
  )
  select jsonb_build_object(
    'retention', (select to_jsonb(ret) from ret),
    'cost_daily', coalesce((select jsonb_agg(to_jsonb(costs)) from costs), '[]'::jsonb),
    'top_niches', coalesce((select jsonb_agg(to_jsonb(niches)) from niches), '[]'::jsonb),
    'top_creators', coalesce((select jsonb_agg(to_jsonb(creators)) from creators), '[]'::jsonb),
    'unresolved_errors_count', (select count(*) from public.engine_runs where status in ('error', 'partial') and not resolved),
    'unresolved_errors', coalesce((
      select jsonb_agg(x) from (
        select r.id, r.started_at, r.mode, r.user_id, r.status, r.error, u.email
        from public.engine_runs r
        left join auth.users u on u.id = r.user_id
        where r.status in ('error', 'partial') and not r.resolved
        order by r.started_at desc limit 10
      ) x
    ), '[]'::jsonb)
  ) into res;
  return res;
end;
$$;
revoke all on function public.admin_retention_and_trends() from public, anon;
grant execute on function public.admin_retention_and_trends() to authenticated;
