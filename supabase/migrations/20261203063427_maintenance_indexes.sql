-- Maintenance: indexes for the lookups that run often (tickets every second, follows, likes).
create index if not exists tickets_listener_idx on public.tickets (listener_id, updated_at desc) where listener_id is not null;
create index if not exists tickets_created_idx on public.tickets (created_at desc);
create index if not exists app_devices_listener_idx on public.app_devices (listener_id);
create index if not exists app_follows_artist_idx on public.app_follows (artist_id);
create index if not exists app_likes_item_idx on public.app_likes (item_id);
create index if not exists app_playlist_items_item_idx on public.app_playlist_items (item_id);
create index if not exists app_push_tokens_listener_idx on public.app_push_tokens (listener_id);
create index if not exists artist_campaigns_release_idx on public.artist_campaigns (release_id);
drop index if exists public.tickets_device_hash_idx;
