alter table app_wave_settings add column if not exists read_status boolean not null default true;
alter table app_wave_settings add column if not exists safe_mode boolean not null default true;
alter table app_wave_settings add column if not exists two_step boolean not null default false;
create table if not exists app_login_tickets (ticket_hash text primary key, listener_id bigint not null, expires_at timestamptz not null);
alter table app_login_tickets enable row level security;
