-- ViralTray Variant A: additive tables for For later (saved_drafts) and silent learning (draft_signals)
-- Safe to run more than once.

create table if not exists public.saved_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  draft_id uuid references public.drafts(id) on delete set null,
  local_id text,
  title text,
  draft_text text not null,
  why_text text,
  viral_score text,
  post_date date,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists saved_drafts_user_order_idx
  on public.saved_drafts (user_id, sort_order asc, created_at desc);

alter table public.saved_drafts enable row level security;

drop trigger if exists saved_drafts_set_updated_at on public.saved_drafts;
create trigger saved_drafts_set_updated_at
  before update on public.saved_drafts
  for each row execute function public.set_updated_at();

drop policy if exists saved_drafts_select_own on public.saved_drafts;
create policy saved_drafts_select_own on public.saved_drafts
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists saved_drafts_insert_own on public.saved_drafts;
create policy saved_drafts_insert_own on public.saved_drafts
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists saved_drafts_update_own on public.saved_drafts;
create policy saved_drafts_update_own on public.saved_drafts
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists saved_drafts_delete_own on public.saved_drafts;
create policy saved_drafts_delete_own on public.saved_drafts
  for delete to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.saved_drafts to authenticated;

create table if not exists public.draft_signals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  draft_id uuid references public.drafts(id) on delete set null,
  local_id text,
  tab text not null default 'post_drafts',
  signal text not null check (signal in (
    'posted', 'saved_for_later', 'copied', 'removed_from_later',
    'reordered_later', 'viewed', 'skipped', 'like', 'dislike', 'edited'
  )),
  variant text,
  text_snapshot text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists draft_signals_user_created_idx
  on public.draft_signals (user_id, created_at desc);

create index if not exists draft_signals_user_signal_idx
  on public.draft_signals (user_id, signal);

alter table public.draft_signals enable row level security;

drop policy if exists draft_signals_select_own on public.draft_signals;
create policy draft_signals_select_own on public.draft_signals
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists draft_signals_insert_own on public.draft_signals;
create policy draft_signals_insert_own on public.draft_signals
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists draft_signals_update_own on public.draft_signals;
create policy draft_signals_update_own on public.draft_signals
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists draft_signals_delete_own on public.draft_signals;
create policy draft_signals_delete_own on public.draft_signals
  for delete to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.draft_signals to authenticated;
