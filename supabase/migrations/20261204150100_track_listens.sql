-- Listeners per frequency per day (one phone counts once a day), for the artist studio.
create table if not exists app_track_listens (device_hash text not null, track_id bigint not null references app_tracks(id) on delete cascade, day date not null, primary key (device_hash, track_id, day));
create index if not exists app_track_listens_track_idx on app_track_listens(track_id);
alter table app_track_listens enable row level security;
grant all on app_track_listens to service_role;
