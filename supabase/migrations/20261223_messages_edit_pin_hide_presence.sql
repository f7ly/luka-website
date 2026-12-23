-- Messages: changed after sending, pinned in their chat, deleted for yourself only; and when someone was last here.
alter table public.app_messages add column if not exists edited_at timestamptz, add column if not exists first_body text, add column if not exists pinned_at timestamptz;
alter table public.app_group_messages add column if not exists edited_at timestamptz, add column if not exists first_body text, add column if not exists pinned_at timestamptz;
create table if not exists public.app_message_hidden (message_id bigint not null references public.app_messages(id) on delete cascade, account_id bigint not null references public.app_listeners(id) on delete cascade, primary key (account_id, message_id));
create table if not exists public.app_group_hidden (message_id bigint not null references public.app_group_messages(id) on delete cascade, account_id bigint not null references public.app_listeners(id) on delete cascade, primary key (account_id, message_id));
create table if not exists public.app_presence (account_id bigint primary key references public.app_listeners(id) on delete cascade, seen_at timestamptz not null default now());
alter table public.app_message_hidden enable row level security; alter table public.app_group_hidden enable row level security; alter table public.app_presence enable row level security;
revoke all on public.app_message_hidden, public.app_group_hidden, public.app_presence from anon, authenticated;
grant select, insert, update, delete on public.app_message_hidden, public.app_group_hidden, public.app_presence to service_role;
alter table public.app_wave_settings add column if not exists show_active boolean not null default true;
alter table public.app_message_marks add column if not exists unread boolean not null default false;
