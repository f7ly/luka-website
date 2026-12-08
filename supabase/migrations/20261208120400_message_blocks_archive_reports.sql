create table if not exists app_message_blocks (blocker_id bigint not null, blocked_id bigint not null, created_at timestamptz not null default now(), primary key (blocker_id, blocked_id));
create table if not exists app_message_archive (listener_id bigint not null, other_id bigint not null, archived_at timestamptz not null default now(), primary key (listener_id, other_id));
create table if not exists app_message_reports (id bigserial primary key, reporter_id bigint not null, reported_id bigint not null, reasons text[] not null default '{}', note text, created_at timestamptz not null default now());
alter table app_message_blocks enable row level security;
alter table app_message_archive enable row level security;
alter table app_message_reports enable row level security;
grant all on app_message_blocks, app_message_archive, app_message_reports to service_role;
grant usage, select on sequence app_message_reports_id_seq to service_role;
