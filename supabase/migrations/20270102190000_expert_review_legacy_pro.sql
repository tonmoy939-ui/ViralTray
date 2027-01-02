-- Allow legacy 'pro' plan users to use Creator Pro expert review allowance (#12)
CREATE OR REPLACE FUNCTION public.request_expert_review(p_draft_id uuid, p_item_type text, p_original_text text)
 RETURNS public.review_requests
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  if prof is null or not (prof.is_admin is true or prof.plan in ('creator_pro', 'pro')) then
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
$function$;
