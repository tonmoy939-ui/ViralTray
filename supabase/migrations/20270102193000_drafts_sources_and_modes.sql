-- Phase 2: Additive source attribution, rating, captions, and inspiration mode columns on public.drafts
ALTER TABLE public.drafts
  ADD COLUMN IF NOT EXISTS source_handle text,
  ADD COLUMN IF NOT EXISTS source_platform text,
  ADD COLUMN IF NOT EXISTS source_type text,
  ADD COLUMN IF NOT EXISTS source_thumbnail text,
  ADD COLUMN IF NOT EXISTS source_rating text,
  ADD COLUMN IF NOT EXISTS before_after_caption text,
  ADD COLUMN IF NOT EXISTS inspiration_mode text;

COMMENT ON COLUMN public.drafts.source_type IS 'social_post | blog | book_excerpt | code_snippet | news | design_showcase | none';
COMMENT ON COLUMN public.drafts.inspiration_mode IS 'inspired | redesign (for Inspirations slot 1 daily alternation)';
