-- ViralTray: Admin v2 (MFA-aware is_admin, impersonate, prompt versions, A/B experiments, feature flags, maintenance, support inbox, referrals, churn & forecast)
-- Safe to run more than once.

-- 1. Update is_admin() to require aal2 when the admin has a verified MFA factor
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
     where p.id = (select auth.uid())
       and p.is_admin
       and (
         not exists (
           select 1 from auth.mfa_factors f
            where f.user_id = p.id and f.status = 'verified'
         )
         or coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2'
       )
  );
$$;

-- 2. Referral columns on profiles
alter table public.profiles add column if not exists referral_code text;
alter table public.profiles add column if not exists referred_by text;

update public.profiles
   set referral_code = upper(substr(md5(id::text || coalesce(created_at::text, '')), 1, 8))
 where referral_code is null;

create unique index if not exists profiles_referral_code_uidx on public.profiles (referral_code) where referral_code is not null;

revoke insert (referral_code) on public.profiles from authenticated, anon;
revoke update (referral_code, referred_by) on public.profiles from authenticated, anon;
grant insert (referred_by) on public.profiles to authenticated;
grant select (referral_code, referred_by) on public.profiles to authenticated;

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
    if new.referral_code is null or trim(new.referral_code) = '' then
      new.referral_code := upper(substr(md5(coalesce(new.id::text, '') || clock_timestamp()::text || random()::text), 1, 8));
    end if;
    if client_role then
      new.plan := 'free';
      new.trial_ends_at := now() + interval '7 days';
      new.is_admin := false;
      new.suspended := false;
      new.plan_set_manually := false;
    else
      if new.trial_ends_at is null then new.trial_ends_at := now() + interval '7 days'; end if;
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
    new.referral_code := old.referral_code;
    new.referred_by := old.referred_by;
  end if;
  return new;
end;
$$;

-- 3. Prompt versions
create table if not exists public.engine_prompt_versions (
  id uuid primary key default gen_random_uuid(),
  setting_key text not null,
  version integer not null,
  value text not null,
  author uuid default auth.uid() references auth.users(id) on delete set null,
  author_email text,
  note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists engine_prompt_versions_key_ver_idx on public.engine_prompt_versions (setting_key, version desc);
alter table public.engine_prompt_versions enable row level security;

drop policy if exists epv_admin_all on public.engine_prompt_versions;
create policy epv_admin_all on public.engine_prompt_versions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert on public.engine_prompt_versions to authenticated;

-- Seed version 1 for existing engine_settings if none recorded yet
insert into public.engine_prompt_versions (setting_key, version, value, note)
select s.key, 1, s.value, 'Initial default'
  from public.engine_settings s
 where not exists (select 1 from public.engine_prompt_versions v where v.setting_key = s.key);

create or replace function public.admin_save_engine_setting(p_key text, p_value text, p_note text default '')
returns integer
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  next_ver integer;
  aemail text;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select u.email into aemail from auth.users u where u.id = (select auth.uid());
  insert into public.engine_settings (key, value, updated_by)
  values (p_key, p_value, (select auth.uid()))
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();

  select coalesce(max(version), 0) + 1 into next_ver from public.engine_prompt_versions where setting_key = p_key;
  insert into public.engine_prompt_versions (setting_key, version, value, author, author_email, note)
  values (p_key, next_ver, p_value, (select auth.uid()), aemail, coalesce(p_note, ''));

  perform public.admin_log_action('save_prompt', p_key, jsonb_build_object('version', next_ver, 'note', coalesce(p_note, '')));
  return next_ver;
end;
$$;
revoke all on function public.admin_save_engine_setting(text, text, text) from public, anon;
grant execute on function public.admin_save_engine_setting(text, text, text) to authenticated;

create or replace function public.admin_rollback_prompt_version(p_version_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  rec record;
  next_ver integer;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select setting_key, version, value into rec from public.engine_prompt_versions where id = p_version_id;
  if not found then raise exception 'version not found'; end if;
  next_ver := public.admin_save_engine_setting(rec.setting_key, rec.value, 'Rollback to v' || rec.version);
  perform public.admin_log_action('rollback_prompt', rec.setting_key, jsonb_build_object('from_version', rec.version, 'new_version', next_ver));
  return next_ver;
end;
$$;
revoke all on function public.admin_rollback_prompt_version(uuid) from public, anon;
grant execute on function public.admin_rollback_prompt_version(uuid) to authenticated;

-- 4. A/B Experiments (OFF by default)
create table if not exists public.experiments (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  setting_key text not null default 'posts_instructions',
  version_a text not null,
  version_b text not null,
  split_percent integer not null default 50 check (split_percent >= 0 and split_percent <= 100),
  active boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.experiments enable row level security;

drop policy if exists exp_admin_all on public.experiments;
create policy exp_admin_all on public.experiments
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.experiments to authenticated;

alter table public.engine_runs add column if not exists experiment_id uuid references public.experiments(id) on delete set null;
alter table public.engine_runs add column if not exists experiment_variant text;

create or replace function public.admin_experiment_results(p_experiment_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare res jsonb;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  with exp_drafts as (
    select id, metadata->>'experiment_variant' as variant
      from public.drafts
     where metadata->>'experiment_id' = p_experiment_id::text
  ),
  by_var as (
    select
      ed.variant,
      count(distinct ed.id) as drafts,
      count(f.id) filter (where f.action = 'like') as likes,
      count(f.id) filter (where f.action = 'dislike') as dislikes,
      count(f.id) filter (where f.action = 'posted') as posted,
      count(f.id) filter (where f.action = 'copied') as copied
    from exp_drafts ed
    left join public.draft_feedback f on f.draft_id = ed.id
    group by ed.variant
  )
  select coalesce(jsonb_agg(to_jsonb(by_var)), '[]'::jsonb) into res from by_var;
  return res;
end;
$$;
revoke all on function public.admin_experiment_results(uuid) from public, anon;
grant execute on function public.admin_experiment_results(uuid) to authenticated;

-- 5. Feature flags (risky features OFF by default)
create table if not exists public.feature_flags (
  key text primary key,
  enabled boolean not null default false,
  rollout_percent integer not null default 100 check (rollout_percent >= 0 and rollout_percent <= 100),
  allowed_user_ids uuid[] not null default '{}'::uuid[],
  description text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.feature_flags enable row level security;

drop trigger if exists feature_flags_set_updated_at on public.feature_flags;
create trigger feature_flags_set_updated_at
  before update on public.feature_flags
  for each row execute function public.set_updated_at();

drop policy if exists ff_public_select on public.feature_flags;
create policy ff_public_select on public.feature_flags
  for select to anon, authenticated using (true);

drop policy if exists ff_admin_insert on public.feature_flags;
create policy ff_admin_insert on public.feature_flags
  for insert to authenticated with check (public.is_admin());

drop policy if exists ff_admin_update on public.feature_flags;
create policy ff_admin_update on public.feature_flags
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists ff_admin_delete on public.feature_flags;
create policy ff_admin_delete on public.feature_flags
  for delete to authenticated using (public.is_admin());

grant select on public.feature_flags to anon, authenticated;
grant insert, update, delete on public.feature_flags to authenticated;

insert into public.feature_flags (key, enabled, rollout_percent, description) values
  ('ab_experiments', false, 100, 'Enable A/B instruction experiments inside generate-trays'),
  ('referral_banner', false, 100, 'Show referral invite code card inside user dashboard'),
  ('maintenance_mode', false, 100, 'Show maintenance screen to non-admin users on app pages'),
  ('user_taste_learning', true, 100, 'Auto-update user taste summary after 5+ feedback actions')
on conflict (key) do nothing;

-- 6. Maintenance & churn settings in app_settings
insert into public.app_settings (key, value) values
  ('maintenance_enabled', 'false'),
  ('maintenance_message', 'ViralTray is undergoing quick maintenance. We will be back shortly.'),
  ('churn_threshold_days', '5')
on conflict (key) do nothing;

drop policy if exists app_settings_public_select on public.app_settings;
create policy app_settings_public_select on public.app_settings
  for select to anon, authenticated
  using (key in ('announcement_banner', 'default_drop_time', 'maintenance_enabled', 'maintenance_message') or public.is_admin());

-- 7. Support inbox (insert-only for anon/auth with simple rate limit; admin reads/updates)
create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  email text not null check (length(trim(email)) > 3 and email ~* '^[^@[:space:]]+@[^@[:space:]]+.[^@[:space:]]+$'),
  message text not null check (length(trim(message)) between 5 and 4000),
  status text not null default 'open' check (status in ('open', 'closed')),
  admin_notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists support_messages_created_idx on public.support_messages (created_at desc);
alter table public.support_messages enable row level security;

drop trigger if exists support_messages_set_updated_at on public.support_messages;
create trigger support_messages_set_updated_at
  before update on public.support_messages
  for each row execute function public.set_updated_at();

create or replace function public.support_messages_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare recent integer;
begin
  select count(*) into recent
    from public.support_messages
   where lower(email) = lower(trim(new.email))
     and created_at >= now() - interval '1 hour';
  if recent >= 5 then
    raise exception 'rate limit exceeded: please wait before sending another message';
  end if;
  new.email := lower(trim(new.email));
  new.name := trim(new.name);
  new.message := trim(new.message);
  return new;
end;
$$;

drop trigger if exists support_messages_rate_limit on public.support_messages;
create trigger support_messages_rate_limit
  before insert on public.support_messages
  for each row execute function public.support_messages_rate_limit();

drop policy if exists sm_public_insert on public.support_messages;
create policy sm_public_insert on public.support_messages
  for insert to anon, authenticated with check (true);

drop policy if exists sm_admin_select on public.support_messages;
create policy sm_admin_select on public.support_messages
  for select to authenticated using (public.is_admin());

drop policy if exists sm_admin_update on public.support_messages;
create policy sm_admin_update on public.support_messages
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists sm_admin_delete on public.support_messages;
create policy sm_admin_delete on public.support_messages
  for delete to authenticated using (public.is_admin());

revoke all on public.support_messages from public, anon, authenticated;
grant insert (name, email, message) on public.support_messages to anon, authenticated;
grant select, update, delete on public.support_messages to authenticated;

-- 8. Read-only Impersonate RPC (logged to admin_audit_log)
create or replace function public.admin_impersonate_user(target_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare res jsonb;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  perform public.admin_log_action('impersonate_view', target_user_id::text, '{}'::jsonb);
  select jsonb_build_object(
    'user', (select jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at) from auth.users u where u.id = target_user_id),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = target_user_id),
    'taste', (select to_jsonb(ut) from public.user_taste ut where ut.user_id = target_user_id),
    'drafts', coalesce((
      select jsonb_agg(x) from (
        select id, tab, day_date, title, left(body, 280) as body, category, status, starred, created_at
        from public.drafts
        where user_id = target_user_id
        order by day_date desc, created_at desc
        limit 60
      ) x
    ), '[]'::jsonb)
  ) into res;
  return res;
end;
$$;
revoke all on function public.admin_impersonate_user(uuid) from public, anon;
grant execute on function public.admin_impersonate_user(uuid) to authenticated;

-- 9. Referral stats RPC
create or replace function public.admin_referral_stats()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare res jsonb;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select jsonb_build_object(
    'top_referrers', coalesce((
      select jsonb_agg(x) from (
        select ref.id as user_id, u.email, ref.x_handle, ref.referral_code, count(child.id) as referrals
        from public.profiles ref
        join auth.users u on u.id = ref.id
        join public.profiles child on upper(child.referred_by) = upper(ref.referral_code)
        group by ref.id, u.email, ref.x_handle, ref.referral_code
        order by referrals desc limit 20
      ) x
    ), '[]'::jsonb),
    'tree', coalesce((
      select jsonb_agg(x) from (
        select child.id as user_id, cu.email, child.x_handle, child.referred_by, ru.email as referrer_email, child.created_at
        from public.profiles child
        join auth.users cu on cu.id = child.id
        left join public.profiles ref on upper(ref.referral_code) = upper(child.referred_by)
        left join auth.users ru on ru.id = ref.id
        where child.referred_by is not null and trim(child.referred_by) <> ''
        order by child.created_at desc limit 50
      ) x
    ), '[]'::jsonb)
  ) into res;
  return res;
end;
$$;
revoke all on function public.admin_referral_stats() from public, anon;
grant execute on function public.admin_referral_stats() to authenticated;

-- 10. Churn alerts & Revenue forecast RPC
create or replace function public.admin_churn_and_forecast()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  thresh integer := 5;
  cur_mrr bigint := 0;
  new_mrr bigint := 0;
  churn_mrr bigint := 0;
  res jsonb;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select coalesce(nullif(value, '')::integer, 5) into thresh from public.app_settings where key = 'churn_threshold_days';
  if thresh is null or thresh < 1 then thresh := 5; end if;

  select coalesce(sum(amount_cents), 0) into cur_mrr from public.subscriptions where status = 'active';
  select coalesce(sum(amount_cents), 0) into new_mrr from public.subscriptions where status = 'active' and created_at >= now() - interval '30 days';
  select coalesce(sum(amount_cents), 0) into churn_mrr from public.subscriptions where status in ('cancelled', 'canceled', 'expired') and updated_at >= now() - interval '30 days';

  select jsonb_build_object(
    'threshold_days', thresh,
    'at_risk', coalesce((
      select jsonb_agg(x) from (
        select p.id as user_id, u.email, p.x_handle, p.plan,
               coalesce((select max(ua.activity_date) from public.user_activity ua where ua.user_id = p.id), u.last_sign_in_at::date, u.created_at::date) as last_active
        from public.profiles p
        join auth.users u on u.id = p.id
        where (p.plan in ('early_bird', 'creator_pro') or (p.trial_ends_at is not null and p.trial_ends_at > now()))
          and not p.suspended
          and coalesce((select max(ua.activity_date) from public.user_activity ua where ua.user_id = p.id), u.last_sign_in_at::date, u.created_at::date) <= current_date - thresh
        order by last_active asc limit 50
      ) x
    ), '[]'::jsonb),
    'forecast', jsonb_build_object(
      'active_mrr_cents', cur_mrr,
      'new_30d_cents', new_mrr,
      'churned_30d_cents', churn_mrr,
      'projected_next_month_cents', greatest(0, cur_mrr + new_mrr - churn_mrr),
      'active_subs', (select count(*) from public.subscriptions where status = 'active')
    )
  ) into res;
  return res;
end;
$$;
revoke all on function public.admin_churn_and_forecast() from public, anon;
grant execute on function public.admin_churn_and_forecast() to authenticated;
