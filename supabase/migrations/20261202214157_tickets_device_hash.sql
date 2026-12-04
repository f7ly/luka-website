alter table public.tickets add column if not exists device_hash text not null default '';
create index if not exists tickets_device_hash_idx on public.tickets (device_hash, created_at) where device_hash <> '';
