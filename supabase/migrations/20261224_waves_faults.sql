-- One report from each person on the same thing, and a story sent twice (its answer was lost) is one story.
create unique index if not exists app_wave_reports_once on public.app_wave_reports (wave_id, reporter_id) where reporter_id is not null;
create unique index if not exists app_story_reports_once on public.app_story_reports (story_id, reporter_id);
create unique index if not exists app_comment_reports_once on public.app_comment_reports (comment_id, reporter_id);
alter table public.app_stories add column if not exists post_key text;
create unique index if not exists app_stories_post_key on public.app_stories (account_id, post_key) where post_key is not null;
-- A scheduled wave whose time came: its maker is told once it's past the gate and really out.
alter table public.app_waves add column if not exists tell_out boolean not null default false;
-- Who an error happened to lately ({"a6": when}), so one person's network dropping is told from everybody's.
alter table public.app_errors add column if not exists people jsonb not null default '{}'::jsonb;
create or replace function public.app_error_log(p_fingerprint text, p_source text, p_message text, p_stack text, p_place text, p_account bigint, p_device text, p_version text, p_platform text)
returns void language sql set search_path to 'public' as $$
  insert into app_errors as e (fingerprint, source, message, stack, place, account_id, device, app_version, platform, people)
  values (p_fingerprint, p_source, left(p_message, 500), left(p_stack, 4000), left(p_place, 200), p_account, left(p_device, 80), left(p_version, 40), left(p_platform, 20),
    case when p_account is null and p_device is null then '{}'::jsonb else jsonb_build_object(coalesce('a' || p_account, 'd' || left(p_device, 80)), to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) end)
  on conflict (fingerprint) do update set count = e.count + 1, last_at = now(),
    stack = coalesce(excluded.stack, e.stack), place = coalesce(excluded.place, e.place),
    account_id = coalesce(excluded.account_id, e.account_id), app_version = coalesce(excluded.app_version, e.app_version),
    people = (select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) from jsonb_each(e.people || excluded.people) where (value #>> '{}')::timestamptz > now() - interval '1 day');
$$;
revoke all on function public.app_error_log(text, text, text, text, text, bigint, text, text, text) from public, anon, authenticated;
grant execute on function public.app_error_log(text, text, text, text, text, bigint, text, text, text) to service_role;
-- The keys inside upload links kept before now go.
update public.app_errors set message = regexp_replace(message, '([?&]token=)[^[:space:]&"'',;)}]+', '\1…', 'g'), stack = regexp_replace(stack, '([?&]token=)[^[:space:]&"'',;)}]+', '\1…', 'g')
  where message like '%token=%' or stack like '%token=%';
