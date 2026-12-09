alter table app_waves add column if not exists title text not null default '';
alter table app_waves add column if not exists location text not null default '';
alter table app_waves add column if not exists media text[] not null default '{}';
alter table app_waves add column if not exists overlays jsonb not null default '[]'::jsonb;
alter table app_waves add column if not exists ai boolean not null default false;
alter table app_waves add column if not exists allow_download boolean not null default true;
