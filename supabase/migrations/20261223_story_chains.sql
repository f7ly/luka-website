-- "Add yours" on stories: one person starts it with a few words, others add their own story to it.
create table if not exists public.app_story_chains (id bigserial primary key, account_id bigint not null references public.app_listeners(id) on delete cascade, prompt text not null, created_at timestamptz not null default now());
create table if not exists public.app_story_chain_items (story_id bigint primary key references public.app_stories(id) on delete cascade, chain_id bigint not null references public.app_story_chains(id) on delete cascade, account_id bigint not null references public.app_listeners(id) on delete cascade, created_at timestamptz not null default now());
create index if not exists app_story_chains_account on public.app_story_chains (account_id);
create index if not exists app_story_chain_items_chain on public.app_story_chain_items (chain_id, created_at desc);
create index if not exists app_story_chain_items_account on public.app_story_chain_items (account_id);
alter table public.app_story_chains enable row level security;
alter table public.app_story_chain_items enable row level security;
