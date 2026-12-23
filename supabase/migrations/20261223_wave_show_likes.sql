-- Your face with a heart on waves you liked, for the people who follow you: on unless you turn it off.
alter table public.app_wave_settings add column if not exists show_likes boolean not null default true;
