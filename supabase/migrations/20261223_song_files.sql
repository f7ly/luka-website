-- A song's sound file on its way: sent straight to storage (in pieces when it's heavy), then made ready to play by our workflow.
alter table public.app_tracks add column if not exists file_state text, add column if not exists file_note text, add column if not exists raw_path text, add column if not exists file_parts int, add column if not exists file_at timestamptz, add column if not exists publish_when_ready boolean not null default false;
create index if not exists app_tracks_file_state on public.app_tracks (file_state, id) where file_state in ('uploading', 'processing');
