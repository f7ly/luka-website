-- What's said in a wave, written with its times ([{f, t, w}] in seconds). Shown to everyone when its maker turns it on; anyone else can turn it on for themselves.
alter table public.app_waves add column if not exists words jsonb, add column if not exists words_lang text, add column if not exists words_show boolean not null default false;
