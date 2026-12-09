create table if not exists app_errors (
  id bigserial primary key, fingerprint text not null unique, source text not null, message text not null, stack text, place text,
  account_id bigint, device text, app_version text, platform text, count integer not null default 1,
  first_at timestamptz not null default now(), last_at timestamptz not null default now()
);
create index if not exists app_errors_last on app_errors (last_at desc);
alter table app_errors enable row level security;
create or replace function app_error_log(p_fingerprint text, p_source text, p_message text, p_stack text, p_place text, p_account bigint, p_device text, p_version text, p_platform text)
returns void language sql security invoker set search_path = public as $$
  insert into app_errors (fingerprint, source, message, stack, place, account_id, device, app_version, platform)
  values (p_fingerprint, p_source, left(p_message, 500), left(p_stack, 4000), left(p_place, 200), p_account, left(p_device, 80), left(p_version, 40), left(p_platform, 20))
  on conflict (fingerprint) do update set count = app_errors.count + 1, last_at = now(),
    stack = coalesce(excluded.stack, app_errors.stack), place = coalesce(excluded.place, app_errors.place),
    account_id = coalesce(excluded.account_id, app_errors.account_id), app_version = coalesce(excluded.app_version, app_errors.app_version);
$$;
revoke all on function app_error_log(text, text, text, text, text, bigint, text, text, text) from public, anon, authenticated;
grant execute on function app_error_log(text, text, text, text, text, bigint, text, text, text) to service_role;

create table if not exists app_action_marks (id bigserial primary key, who text not null, kind text not null, target bigint, created_at timestamptz not null default now());
create index if not exists app_action_marks_who on app_action_marks (who, kind, created_at desc);
alter table app_action_marks enable row level security;
create index if not exists app_wave_views_wave on app_wave_views (wave_id, created_at desc);
create index if not exists app_wave_likes_wave on app_wave_likes (wave_id);
create index if not exists app_comment_reports_comment on app_comment_reports (comment_id);
create index if not exists app_message_blocks_blocked on app_message_blocks (blocked_id);

-- Alerts to all of an artist's followers in one statement (no per-row loop in the Worker).
create or replace function app_alert_followers(p_artist bigint, p_title text, p_body text, p_link text default null)
returns integer language sql security invoker set search_path = public as $$
  with sent as (
    insert into app_alerts (title, body, listener_id, link)
    select left(p_title, 60), left(p_body, 180), f.listener_id, p_link from app_follows f where f.artist_id = p_artist
    returning 1
  ) select count(*)::int from sent;
$$;
revoke all on function app_alert_followers(bigint, text, text, text) from public, anon, authenticated;
grant execute on function app_alert_followers(bigint, text, text, text) to service_role;

-- Speed from phones: per day, kind (launch, api, session), name (route) and app version.
create table if not exists app_metrics (
  day date not null, kind text not null, name text not null, version text not null default '',
  count bigint not null default 0, total_ms bigint not null default 0, slow bigint not null default 0, errors bigint not null default 0,
  primary key (day, kind, name, version)
);
alter table app_metrics enable row level security;
create or replace function app_metric_add(p_kind text, p_name text, p_version text, p_count bigint, p_total bigint, p_slow bigint, p_errors bigint)
returns void language sql security invoker set search_path = public as $$
  insert into app_metrics (day, kind, name, version, count, total_ms, slow, errors)
  values (current_date, left(p_kind, 20), left(p_name, 120), left(coalesce(p_version, ''), 40), greatest(p_count, 0), greatest(p_total, 0), greatest(p_slow, 0), greatest(p_errors, 0))
  on conflict (day, kind, name, version) do update set count = app_metrics.count + excluded.count, total_ms = app_metrics.total_ms + excluded.total_ms,
    slow = app_metrics.slow + excluded.slow, errors = app_metrics.errors + excluded.errors;
$$;
revoke all on function app_metric_add(text, text, text, bigint, bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function app_metric_add(text, text, text, bigint, bigint, bigint, bigint) to service_role;

-- Deleting an account removes everything that belongs to it, Waves included (see app_delete_account in the database).
