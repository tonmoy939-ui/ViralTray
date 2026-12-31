-- ViralTray: Admin panel (engine_settings, engine_knowledge, storage) + User learning (draft_feedback, user_taste)
-- Safe to run more than once.

-- 1. Admin helper (SECURITY DEFINER so RLS policies on other tables can check profiles.is_admin cleanly)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
     where p.id = (select auth.uid()) and p.is_admin
  );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;

-- 2. Engine settings (global rules + per-tab instructions)
create table if not exists public.engine_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.engine_settings enable row level security;

drop trigger if exists engine_settings_set_updated_at on public.engine_settings;
create trigger engine_settings_set_updated_at
  before update on public.engine_settings
  for each row execute function public.set_updated_at();

drop policy if exists engine_settings_admin_select on public.engine_settings;
create policy engine_settings_admin_select on public.engine_settings
  for select to authenticated using (public.is_admin());

drop policy if exists engine_settings_admin_insert on public.engine_settings;
create policy engine_settings_admin_insert on public.engine_settings
  for insert to authenticated with check (public.is_admin());

drop policy if exists engine_settings_admin_update on public.engine_settings;
create policy engine_settings_admin_update on public.engine_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists engine_settings_admin_delete on public.engine_settings;
create policy engine_settings_admin_delete on public.engine_settings
  for delete to authenticated using (public.is_admin());

grant select, insert, update, delete on public.engine_settings to authenticated;

-- Default engine prompts (moved from generate-trays hardcoded strings)
insert into public.engine_settings (key, value) values
  ('global_rules', E'- Sound like a sharp human creator, not a marketing bot. No hashtags spam, no emojis overload, no "In today''s fast-paced world".
- Specific, useful, opinionated. Short lines, line breaks like real X posts. Most posts under 280 characters unless it is a list or thread opener.
- Never invent fake statistics presented as facts about real people.'),
  ('posts_instructions', 'Create exactly 10 posts. Each post needs a format and exactly 4 variants: different angles of the same idea. Each variant has text, a short angle name, and a score out of 10 (one decimal). Vary formats: original post, contrarian take, saveable list, short opinion, build in public, open question, before / after, relatable truth.'),
  ('ui_ideas_instructions', 'Create exactly 10 UI ideas. Each needs a title, a one-or-two-sentence description, a category (e.g. Dashboard, Landing page, Mobile app), a detailed design prompt (layout, colors, components), and 3 short captions.'),
  ('replies_instructions', 'Create exactly 15 reply angles for typical posts from the favourite creators, or typical creators in the niche. Live posts are not available, so use realistic typical topics and do not claim these are real posts. Each needs creator (name), handle (@handle), typical_post, a sharp valuable reply, and a curious question reply.')
on conflict (key) do nothing;

-- 3. Engine knowledge (text notes + image references)
create table if not exists public.engine_knowledge (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  kind text not null check (kind in ('text', 'image')),
  niches text[] not null default '{}'::text[],
  content text,
  image_path text,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.engine_knowledge enable row level security;

drop policy if exists engine_knowledge_admin_select on public.engine_knowledge;
create policy engine_knowledge_admin_select on public.engine_knowledge
  for select to authenticated using (public.is_admin());

drop policy if exists engine_knowledge_admin_insert on public.engine_knowledge;
create policy engine_knowledge_admin_insert on public.engine_knowledge
  for insert to authenticated with check (public.is_admin());

drop policy if exists engine_knowledge_admin_update on public.engine_knowledge;
create policy engine_knowledge_admin_update on public.engine_knowledge
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists engine_knowledge_admin_delete on public.engine_knowledge;
create policy engine_knowledge_admin_delete on public.engine_knowledge
  for delete to authenticated using (public.is_admin());

grant select, insert, update, delete on public.engine_knowledge to authenticated;

-- 4. Private Storage bucket 'engine-knowledge' (admin-only)
insert into storage.buckets (id, name, public)
values ('engine-knowledge', 'engine-knowledge', false)
on conflict (id) do nothing;

drop policy if exists engine_knowledge_storage_select on storage.objects;
create policy engine_knowledge_storage_select on storage.objects
  for select to authenticated using (bucket_id = 'engine-knowledge' and public.is_admin());

drop policy if exists engine_knowledge_storage_insert on storage.objects;
create policy engine_knowledge_storage_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'engine-knowledge' and public.is_admin());

drop policy if exists engine_knowledge_storage_update on storage.objects;
create policy engine_knowledge_storage_update on storage.objects
  for update to authenticated using (bucket_id = 'engine-knowledge' and public.is_admin()) with check (bucket_id = 'engine-knowledge' and public.is_admin());

drop policy if exists engine_knowledge_storage_delete on storage.objects;
create policy engine_knowledge_storage_delete on storage.objects
  for delete to authenticated using (bucket_id = 'engine-knowledge' and public.is_admin());

-- 5. Draft feedback (user ratings, edits, copies, posted)
create table if not exists public.draft_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  draft_id uuid references public.drafts(id) on delete set null,
  tab text not null check (tab in ('post_drafts', 'ui_ideas', 'reply_drafts')),
  action text not null check (action in ('like', 'dislike', 'posted', 'starred', 'edited', 'copied')),
  variant text,
  text_snapshot text,
  created_at timestamptz not null default now()
);

create index if not exists draft_feedback_user_created_idx on public.draft_feedback (user_id, created_at desc);
create index if not exists draft_feedback_user_draft_idx on public.draft_feedback (user_id, draft_id);

alter table public.draft_feedback enable row level security;

drop policy if exists draft_feedback_select_own on public.draft_feedback;
create policy draft_feedback_select_own on public.draft_feedback
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists draft_feedback_insert_own on public.draft_feedback;
create policy draft_feedback_insert_own on public.draft_feedback
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists draft_feedback_update_own on public.draft_feedback;
create policy draft_feedback_update_own on public.draft_feedback
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists draft_feedback_delete_own on public.draft_feedback;
create policy draft_feedback_delete_own on public.draft_feedback
  for delete to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.draft_feedback to authenticated;

-- 6. User taste (AI-learned summary + user's own notes)
create table if not exists public.user_taste (
  user_id uuid primary key references auth.users(id) on delete cascade,
  summary text not null default '',
  user_notes text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.user_taste enable row level security;

drop trigger if exists user_taste_set_updated_at on public.user_taste;
create trigger user_taste_set_updated_at
  before update on public.user_taste
  for each row execute function public.set_updated_at();

drop policy if exists user_taste_select_own on public.user_taste;
create policy user_taste_select_own on public.user_taste
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists user_taste_insert_own on public.user_taste;
create policy user_taste_insert_own on public.user_taste
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists user_taste_update_own on public.user_taste;
create policy user_taste_update_own on public.user_taste
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists user_taste_delete_own on public.user_taste;
create policy user_taste_delete_own on public.user_taste
  for delete to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.user_taste to authenticated;
