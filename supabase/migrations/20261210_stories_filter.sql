-- A colour filter on a story (the same ones waves have), shown over the picture.
alter table public.app_stories add column if not exists filter text not null default '';
