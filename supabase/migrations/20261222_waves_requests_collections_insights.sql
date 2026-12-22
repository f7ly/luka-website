-- Applied through Supabase as "waves_requests_collections_insights", "waves_new_tables_cleanup" and "waves_feed_versions".
-- Follow requests (private accounts), saved collections, feed preferences, activity seen, a wave that answers a
-- comment, analytics functions (app_wave_insights, app_waves_overview) and For You versions (app_wave_algo_stats).
create table if not exists app_follow_requests (requester_id bigint not null, owner_id bigint not null, artist_id bigint, created_at timestamptz not null default now(), primary key (requester_id, owner_id));
create table if not exists app_wave_collections (id bigserial primary key, account_id bigint not null, name text not null, is_public boolean not null default false, created_at timestamptz not null default now());
create table if not exists app_wave_collection_items (collection_id bigint not null references app_wave_collections(id) on delete cascade, wave_id bigint not null references app_waves(id) on delete cascade, added_at timestamptz not null default now(), primary key (collection_id, wave_id));
alter table app_wave_settings add column if not exists feed_words text[] not null default '{}', add column if not exists feed_reset_at timestamptz, add column if not exists activity_seen_at timestamptz, add column if not exists suggest_me boolean not null default true;
alter table app_waves add column if not exists reply_comment_id bigint;
alter table app_wave_views add column if not exists algo text;
-- plus indexes, row level security (service role only) and the functions; see the applied migrations.
