-- A reply, reaction or answer to a story keeps which story it was about, so the chat can show it
-- (like Instagram). The link goes when the story is cleared away; the note stays ("reply", "react",
-- "answer:<sticker>").
alter table public.app_messages add column if not exists story_id bigint references public.app_stories(id) on delete set null;
alter table public.app_messages add column if not exists story_note text;
create index if not exists app_messages_story_idx on public.app_messages (story_id) where story_id is not null;
