-- An artist taken out for good: the row and its songs stay, but neither the dashboard nor the channel readers use them.
alter table public.app_artists add column if not exists removed boolean not null default false;
update public.app_artists set removed = true where id in (14, 18, 23, 25, 26, 27, 28, 29, 30, 31, 36, 37, 38, 39, 40) and published = 0;
notify pgrst, 'reload schema';
