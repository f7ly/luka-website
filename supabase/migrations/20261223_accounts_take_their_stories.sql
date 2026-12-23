-- Deleting an account already removed its waves, comments and messages; its stories, story views,
-- votes, highlights and collections stayed behind. They now belong to the account and go with it.
alter table public.app_stories add constraint app_stories_account_fk foreign key (account_id) references public.app_listeners(id) on delete cascade;
alter table public.app_story_views add constraint app_story_views_account_fk foreign key (account_id) references public.app_listeners(id) on delete cascade;
alter table public.app_story_votes add constraint app_story_votes_account_fk foreign key (account_id) references public.app_listeners(id) on delete cascade;
alter table public.app_story_mutes add constraint app_story_mutes_account_fk foreign key (account_id) references public.app_listeners(id) on delete cascade;
alter table public.app_story_hidden add constraint app_story_hidden_owner_fk foreign key (owner_id) references public.app_listeners(id) on delete cascade;
alter table public.app_story_hidden add constraint app_story_hidden_viewer_fk foreign key (viewer_id) references public.app_listeners(id) on delete cascade;
alter table public.app_story_highlights add constraint app_story_highlights_account_fk foreign key (account_id) references public.app_listeners(id) on delete cascade;
alter table public.app_story_recipients add constraint app_story_recipients_account_fk foreign key (account_id) references public.app_listeners(id) on delete cascade;
alter table public.app_wave_collections add constraint app_wave_collections_account_fk foreign key (account_id) references public.app_listeners(id) on delete cascade;
alter table public.app_active_days add constraint app_active_days_listener_fk foreign key (listener_id) references public.app_listeners(id) on delete set null;
create index if not exists app_story_votes_account on public.app_story_votes (account_id);
create index if not exists app_story_hidden_viewer on public.app_story_hidden (viewer_id);
