-- Messages: replies, photos and voice notes, taking one back, reactions, pinned and muted chats.
alter table public.app_messages add column if not exists reply_to bigint;
alter table public.app_messages add column if not exists media jsonb;
alter table public.app_messages add column if not exists gone_at timestamptz;
create table if not exists public.app_message_reactions (message_id bigint not null references public.app_messages(id) on delete cascade, account_id bigint not null references public.app_listeners(id) on delete cascade, emoji text not null, created_at timestamptz not null default now(), primary key (message_id, account_id));
create index if not exists app_message_reactions_account on public.app_message_reactions (account_id);
create table if not exists public.app_message_marks (listener_id bigint not null references public.app_listeners(id) on delete cascade, other_id bigint not null references public.app_listeners(id) on delete cascade, pinned_at timestamptz, muted boolean not null default false, primary key (listener_id, other_id));
create index if not exists app_message_marks_other on public.app_message_marks (other_id);
alter table public.app_message_reactions enable row level security;
alter table public.app_message_marks enable row level security;
