-- LuKa AI (Grok) for support tickets from the app.
alter table public.tickets add column if not exists ai_mode boolean not null default false,
  add column if not exists ai_thinking boolean not null default false,
  add column if not exists ai_handoff boolean not null default false;
insert into public.app_private (key, value) values ('support_ai', 'on') on conflict (key) do nothing;
