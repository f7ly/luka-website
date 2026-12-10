-- Where the photo or video sits in a story (moved, zoomed, turned; fitted or filling) and what's
-- behind it (a blurred copy of it, a colour or a gradient), like Instagram's.
alter table public.app_stories add column if not exists layout jsonb;
