-- Every look at something posted against the community rules: what it was, how sure, and what came of it.
create table if not exists public.app_safety_log (
  id bigint generated always as identity primary key, kind text not null, ref_id bigint, account_id bigint references public.app_listeners(id) on delete cascade,
  result text not null, rules text, scores jsonb not null default '{}'::jsonb, model text, created_at timestamptz not null default now());
create index if not exists app_safety_log_account on public.app_safety_log (account_id, created_at desc) where result = 'down';
create index if not exists app_safety_log_ref on public.app_safety_log (kind, ref_id);
create index if not exists app_safety_log_time on public.app_safety_log (created_at desc);
alter table public.app_safety_log enable row level security;
revoke all on public.app_safety_log from anon, authenticated;
grant select, insert, update, delete on public.app_safety_log to service_role;
-- A story's sound can be another wave's original sound; how a sound was found (as it is, faster, slower…).
alter table public.app_stories add column if not exists matched_wave_id bigint references public.app_waves(id) on delete set null;
alter table public.app_stories add column if not exists match_how text;
alter table public.app_waves add column if not exists match_how text;
