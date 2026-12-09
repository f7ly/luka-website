alter table app_waves add column if not exists kind text not null default 'video';
alter table app_wave_comments add column if not exists dislikes int not null default 0;
create table if not exists app_wave_comment_dislikes (account_id bigint not null, comment_id bigint not null, created_at timestamptz not null default now(), primary key (account_id, comment_id));
alter table app_wave_comment_dislikes enable row level security;
grant all on app_wave_comment_dislikes to service_role;
-- plus app_wave_comment_dislike_bump(); see the applied migration.
