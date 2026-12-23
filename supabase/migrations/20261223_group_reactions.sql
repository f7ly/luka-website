create table if not exists public.app_group_reactions (message_id bigint not null references public.app_group_messages(id) on delete cascade, account_id bigint not null references public.app_listeners(id) on delete cascade, emoji text not null, created_at timestamptz not null default now(), primary key (message_id, account_id));
create index if not exists app_group_reactions_account on public.app_group_reactions (account_id);
alter table public.app_group_reactions enable row level security;
