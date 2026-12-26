-- Google and Discord beside Telegram: one table of who's who, one of the tries on their way.
alter table public.app_telegram rename to app_sign_ins;
alter table public.app_sign_ins add column if not exists way text not null default 'telegram' check (way in ('google', 'telegram', 'discord'));
alter table public.app_sign_ins alter column way drop default;
alter table public.app_sign_ins drop constraint if exists app_telegram_pkey, drop constraint if exists app_telegram_listener_id_key;
alter table public.app_sign_ins add primary key (way, sub), add constraint app_sign_ins_one unique (listener_id, way);
alter table public.app_telegram_tries rename to app_sign_in_tries;
alter table public.app_sign_in_tries
  add column if not exists way text not null default 'telegram' check (way in ('google', 'telegram', 'discord')),
  -- Connecting it to an account that's already open: whose.
  add column if not exists listener_id bigint references public.app_listeners(id) on delete cascade,
  add column if not exists passed boolean not null default false,
  add column if not exists email text,
  add column if not exists email_ok boolean not null default false,
  add column if not exists picture text;
alter table public.app_sign_in_tries alter column way drop default;
create index if not exists app_sign_in_tries_listener on public.app_sign_in_tries (listener_id);
notify pgrst, 'reload schema';
