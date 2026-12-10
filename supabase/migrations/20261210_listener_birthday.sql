-- Age (asked once, like TikTok): only the month and year are kept (as the first of that month).
-- Under 13: the account is locked (kept, not deleted) and signed out. 13 to 17: safer settings.
alter table public.app_listeners add column if not exists born date;
alter table public.app_listeners add column if not exists locked text;
