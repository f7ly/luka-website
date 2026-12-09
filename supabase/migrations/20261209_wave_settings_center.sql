alter table app_waves add column if not exists removed_at timestamptz;
alter table app_waves add column if not exists allow_reuse boolean not null default true;
alter table app_wave_settings add column if not exists show_following boolean not null default true;
alter table app_wave_settings add column if not exists viewer_history boolean not null default false;
create table if not exists app_close_friends (owner_id bigint not null, friend_id bigint not null, created_at timestamptz not null default now(), primary key (owner_id, friend_id));
create table if not exists app_profile_views (owner_id bigint not null, viewer_id bigint not null, viewed_at timestamptz not null default now(), primary key (owner_id, viewer_id));
create index if not exists app_profile_views_owner on app_profile_views (owner_id, viewed_at desc);
alter table app_close_friends enable row level security;
alter table app_profile_views enable row level security;
