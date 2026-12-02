-- A blue badge for a listener, set from LuKa Studio.
alter table public.app_listeners add column if not exists verified smallint not null default 0;
