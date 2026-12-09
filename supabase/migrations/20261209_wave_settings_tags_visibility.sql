create table if not exists app_wave_settings (account_id bigint primary key, private boolean not null default false, comments text not null default 'everyone', mentions text not null default 'everyone', messages text not null default 'everyone', duets text not null default 'everyone', downloads boolean not null default true, show_liked boolean not null default false, filter_words text[] not null default '{}', filter_spam boolean not null default true, updated_at timestamptz not null default now());
alter table app_wave_settings enable row level security;
grant all on app_wave_settings to service_role;
alter table app_waves add column if not exists visibility text not null default 'everyone';
alter table app_waves add column if not exists tags text[] not null default '{}';
create index if not exists app_waves_tags on app_waves using gin (tags);
