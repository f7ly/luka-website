-- A wave whose sound isn't one of the app's songs gets a sound of its own (its audio, kept by itself) that
-- others can use; and what the checks found about each wave (its file, the rules, its sound), for its maker.
alter table public.app_waves add column if not exists own_sound_path text, add column if not exists sound_wave_id bigint, add column if not exists matched_wave_id bigint,
  add column if not exists check_file text, add column if not exists check_rules text, add column if not exists check_sound text;
create index if not exists app_waves_sound_wave on public.app_waves (sound_wave_id) where sound_wave_id is not null;
create index if not exists app_waves_matched_wave on public.app_waves (matched_wave_id) where matched_wave_id is not null;
create index if not exists app_waves_own_sound on public.app_waves (id desc) where own_sound_path is not null;
