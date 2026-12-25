-- The app theme an account wears ({"id": "..."}), kept with the account so it's there on another phone. Nothing chosen: null.
alter table public.app_listeners add column if not exists theme jsonb;
alter table public.app_listeners drop constraint if exists app_listeners_theme_small, add constraint app_listeners_theme_small check (theme is null or (jsonb_typeof(theme) = 'object' and length(theme::text) <= 300));
