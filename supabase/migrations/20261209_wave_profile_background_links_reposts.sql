alter table app_wave_settings add column if not exists background_path text;
alter table app_wave_settings add column if not exists links text[] not null default '{}';
create table if not exists app_wave_reposts (account_id bigint not null, wave_id bigint not null, created_at timestamptz not null default now(), primary key (account_id, wave_id));
alter table app_wave_reposts enable row level security;
grant all on app_wave_reposts to service_role;
