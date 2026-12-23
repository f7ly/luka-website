-- Group chats: the group, who is in it (when they last read it, muted or not), and what was said.
create table if not exists public.app_groups (id bigserial primary key, name text not null default '', owner_id bigint references public.app_listeners(id) on delete set null, last_at timestamptz not null default now(), created_at timestamptz not null default now());
create table if not exists public.app_group_members (group_id bigint not null references public.app_groups(id) on delete cascade, account_id bigint not null references public.app_listeners(id) on delete cascade, joined_at timestamptz not null default now(), read_at timestamptz not null default now(), muted boolean not null default false, primary key (group_id, account_id));
create table if not exists public.app_group_messages (id bigserial primary key, group_id bigint not null references public.app_groups(id) on delete cascade, from_id bigint not null references public.app_listeners(id) on delete cascade, body text not null default '', track_id bigint, media jsonb, reply_to bigint, note text, gone_at timestamptz, created_at timestamptz not null default now());
create index if not exists app_group_members_account on public.app_group_members (account_id);
create index if not exists app_group_messages_group on public.app_group_messages (group_id, id desc);
create index if not exists app_group_messages_from on public.app_group_messages (from_id, created_at desc);
create index if not exists app_groups_owner on public.app_groups (owner_id);
alter table public.app_groups enable row level security;
alter table public.app_group_members enable row level security;
alter table public.app_group_messages enable row level security;
