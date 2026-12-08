-- Listener uploads (like SoundCloud): a hidden page that only holds a listener's own songs; the
-- account stays a listener (its profile shows the songs), it is not an artist account.
alter table app_artists add column if not exists listener_page smallint not null default 0;
