-- A request to follow goes with either account when it's deleted.
alter table public.app_follow_requests
  add constraint app_follow_requests_requester_id_fkey foreign key (requester_id) references public.app_listeners(id) on delete cascade,
  add constraint app_follow_requests_owner_id_fkey foreign key (owner_id) references public.app_listeners(id) on delete cascade;
