-- Videos whose index has been moved to the front (they start playing with the first bytes).
alter table public.app_stories add column if not exists fronted boolean not null default false;
alter table public.app_waves add column if not exists fronted boolean not null default false;
create index if not exists app_stories_unfronted on public.app_stories (id) where not fronted and kind = 'video';
create index if not exists app_waves_unfronted on public.app_waves (id) where not fronted;
