-- LuKa Top 50, a day at a time: where each song stood, so the chart can show who is climbing.
create table if not exists public.app_chart_days (day date not null, track_id bigint not null references public.app_tracks(id) on delete cascade, rank smallint not null, listeners int not null default 0, primary key (day, track_id));
create index if not exists app_chart_days_track on public.app_chart_days (track_id, day desc);
alter table public.app_chart_days enable row level security;
