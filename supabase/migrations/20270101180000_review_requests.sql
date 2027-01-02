-- Expert review requests. Apply manually. Do not edit existing tables.
create table if not exists public.review_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  draft_id uuid references public.drafts(id) on delete set null,
  item_type text not null check (item_type in ('post_drafts', 'reply_drafts')),
  original_text text not null,
  reviewed_text text,
  admin_note text,
  starred boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index if not exists review_requests_user_created_idx
  on public.review_requests (user_id, created_at desc);
create index if not exists review_requests_status_idx
  on public.review_requests (status, created_at desc);

alter table public.review_requests enable row level security;

drop policy if exists review_requests_select_own on public.review_requests;
create policy review_requests_select_own on public.review_requests
  for select to authenticated
  using ((select auth.uid()) = user_id or public.is_admin());

drop policy if exists review_requests_admin_update on public.review_requests;
create policy review_requests_admin_update on public.review_requests
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists review_requests_admin_delete on public.review_requests;
create policy review_requests_admin_delete on public.review_requests
  for delete to authenticated
  using (public.is_admin());

revoke all on public.review_requests from public, anon;
grant select, update, delete on public.review_requests to authenticated;

create or replace function public.request_expert_review(
  p_draft_id uuid,
  p_item_type text,
  p_original_text text
) returns public.review_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  prof record;
  month_start timestamptz;
  used integer;
  row public.review_requests;
begin
  if uid is null then
    raise exception 'not signed in';
  end if;
  if p_item_type not in ('post_drafts', 'reply_drafts') then
    raise exception 'invalid item type';
  end if;
  if p_original_text is null or length(trim(p_original_text)) = 0 then
    raise exception 'missing text';
  end if;

  select plan, is_admin, timezone into prof
  from public.profiles
  where id = uid;

  if prof is null or not (prof.is_admin is true or prof.plan = 'creator_pro') then
    raise exception 'Creator Pro required';
  end if;

  if p_draft_id is not null and not exists (
    select 1 from public.drafts d where d.id = p_draft_id and d.user_id = uid
  ) then
    raise exception 'draft not found';
  end if;

  month_start := date_trunc('month', timezone(coalesce(nullif(prof.timezone, ''), 'Asia/Dhaka'), now()))
    at time zone coalesce(nullif(prof.timezone, ''), 'Asia/Dhaka');

  select count(*) into used
  from public.review_requests
  where user_id = uid and created_at >= month_start;

  if used >= 5 then
    raise exception 'monthly review limit reached';
  end if;

  insert into public.review_requests (user_id, draft_id, item_type, original_text)
  values (uid, p_draft_id, p_item_type, left(p_original_text, 8000))
  returning * into row;

  return row;
end;
$$;

revoke all on function public.request_expert_review(uuid, text, text) from public, anon;
grant execute on function public.request_expert_review(uuid, text, text) to authenticated;
