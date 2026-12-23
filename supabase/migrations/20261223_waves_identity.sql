-- An artist's profile in Waves is its own: its name, @username, picture and bio start as the artist page's and part from there.
-- LuKa Studio changes only the artist page; Waves changes only these.
alter table public.app_artists add column if not exists wave_name text, add column if not exists wave_username text, add column if not exists wave_avatar text, add column if not exists wave_bio text;
create unique index if not exists app_artists_wave_username on public.app_artists (lower(wave_username)) where wave_username is not null;
update public.app_artists set wave_name = name, wave_username = nullif(username, ''), wave_avatar = avatar_url, wave_bio = bio where account_id is not null and listener_page = 0 and wave_name is null;
