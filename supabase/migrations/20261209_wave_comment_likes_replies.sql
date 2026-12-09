alter table app_wave_comments add column if not exists parent_id bigint;
alter table app_wave_comments add column if not exists likes int not null default 0;
create table if not exists app_wave_comment_likes (account_id bigint not null, comment_id bigint not null, created_at timestamptz not null default now(), primary key (account_id, comment_id));
alter table app_wave_comment_likes enable row level security;
grant all on app_wave_comment_likes to service_role;
create or replace function app_wave_comment_bump(p_comment bigint, p_delta int) returns void language sql security definer set search_path = public as $$
  update app_wave_comments set likes = greatest(0, likes + p_delta) where id = p_comment;
$$;
