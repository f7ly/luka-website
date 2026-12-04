alter table public.tickets add column if not exists listener_id bigint references public.app_listeners(id) on delete set null;
