create table if not exists app_downloads (listener_id bigint not null, track_id bigint not null, created_at timestamptz not null default now(), primary key (listener_id, track_id));
alter table app_downloads enable row level security;
grant all on app_downloads to service_role;
