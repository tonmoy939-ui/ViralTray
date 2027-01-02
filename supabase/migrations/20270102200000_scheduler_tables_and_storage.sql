-- Phase 3: Scheduler tables + RLS + private per-user image storage bucket (#9)
CREATE TABLE IF NOT EXISTS public.scheduler_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT 'Main rotation',
  cadence_mode text NOT NULL DEFAULT 'every_n_days' CHECK (cadence_mode IN ('every_n_days', 'weekdays')),
  every_n_days integer NOT NULL DEFAULT 2 CHECK (every_n_days >= 1 AND every_n_days <= 30),
  weekdays smallint[] NOT NULL DEFAULT '{1,3,5}',
  repeat_forever boolean NOT NULL DEFAULT true,
  paused boolean NOT NULL DEFAULT false,
  reword_hook boolean NOT NULL DEFAULT false,
  smart_timing boolean NOT NULL DEFAULT true,
  preferred_time text NOT NULL DEFAULT '14:30',
  current_index integer NOT NULL DEFAULT 0,
  last_served_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.scheduler_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  collection_id uuid NOT NULL REFERENCES public.scheduler_collections(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  image_paths text[] NOT NULL DEFAULT '{}',
  source_draft_id uuid REFERENCES public.drafts(id) ON DELETE SET NULL,
  sort_order integer NOT NULL DEFAULT 0,
  paused boolean NOT NULL DEFAULT false,
  cycle_count integer NOT NULL DEFAULT 0,
  last_posted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.scheduler_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  collection_id uuid REFERENCES public.scheduler_collections(id) ON DELETE SET NULL,
  item_id uuid REFERENCES public.scheduler_items(id) ON DELETE SET NULL,
  day_date date NOT NULL,
  action text NOT NULL CHECK (action IN ('served', 'copied', 'posted', 'skipped')),
  reworded_body text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_scheduler_collections_user ON public.scheduler_collections(user_id);
CREATE INDEX IF NOT EXISTS idx_scheduler_items_user_col_order ON public.scheduler_items(user_id, collection_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_scheduler_log_user_day ON public.scheduler_log(user_id, day_date DESC);

ALTER TABLE public.scheduler_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduler_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduler_log ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.scheduler_collections TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scheduler_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scheduler_log TO authenticated;

-- Per-user RLS policies (using (select auth.uid()) per Supabase best practices)
DROP POLICY IF EXISTS "scheduler_collections_select_own" ON public.scheduler_collections;
CREATE POLICY "scheduler_collections_select_own" ON public.scheduler_collections FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "scheduler_collections_insert_own" ON public.scheduler_collections;
CREATE POLICY "scheduler_collections_insert_own" ON public.scheduler_collections FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "scheduler_collections_update_own" ON public.scheduler_collections;
CREATE POLICY "scheduler_collections_update_own" ON public.scheduler_collections FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "scheduler_collections_delete_own" ON public.scheduler_collections;
CREATE POLICY "scheduler_collections_delete_own" ON public.scheduler_collections FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "scheduler_items_select_own" ON public.scheduler_items;
CREATE POLICY "scheduler_items_select_own" ON public.scheduler_items FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "scheduler_items_insert_own" ON public.scheduler_items;
CREATE POLICY "scheduler_items_insert_own" ON public.scheduler_items FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "scheduler_items_update_own" ON public.scheduler_items;
CREATE POLICY "scheduler_items_update_own" ON public.scheduler_items FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "scheduler_items_delete_own" ON public.scheduler_items;
CREATE POLICY "scheduler_items_delete_own" ON public.scheduler_items FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "scheduler_log_select_own" ON public.scheduler_log;
CREATE POLICY "scheduler_log_select_own" ON public.scheduler_log FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "scheduler_log_insert_own" ON public.scheduler_log;
CREATE POLICY "scheduler_log_insert_own" ON public.scheduler_log FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "scheduler_log_delete_own" ON public.scheduler_log;
CREATE POLICY "scheduler_log_delete_own" ON public.scheduler_log FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

-- Private per-user storage bucket for scheduler images
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('scheduler-media', 'scheduler-media', false, 5242880, ARRAY['image/png','image/jpeg','image/webp','image/gif'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "scheduler_media_select_own" ON storage.objects;
CREATE POLICY "scheduler_media_select_own" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'scheduler-media' AND (storage.foldername(name))[1] = (select auth.uid())::text);
DROP POLICY IF EXISTS "scheduler_media_insert_own" ON storage.objects;
CREATE POLICY "scheduler_media_insert_own" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'scheduler-media' AND (storage.foldername(name))[1] = (select auth.uid())::text);
DROP POLICY IF EXISTS "scheduler_media_update_own" ON storage.objects;
CREATE POLICY "scheduler_media_update_own" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'scheduler-media' AND (storage.foldername(name))[1] = (select auth.uid())::text)
  WITH CHECK (bucket_id = 'scheduler-media' AND (storage.foldername(name))[1] = (select auth.uid())::text);
DROP POLICY IF EXISTS "scheduler_media_delete_own" ON storage.objects;
CREATE POLICY "scheduler_media_delete_own" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'scheduler-media' AND (storage.foldername(name))[1] = (select auth.uid())::text);
