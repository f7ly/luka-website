-- Whose recording a song is, what its owner wants done when it's heard in someone's post, what was heard,
-- and who said that was wrong. Everything here is the server's only.

create table if not exists public.app_track_rights (
  track_id bigint primary key references public.app_tracks (id) on delete cascade,
  owner_name text not null default '' check (length(owner_name) <= 160),       -- who owns the recording
  distributor text not null default '' check (length(distributor) <= 160),
  isrc text check (isrc ~ '^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$'),
  upc text check (upc ~ '^[0-9]{12,14}$'),
  countries text[] check (countries is null or array_to_string(countries, ',') ~ '^([A-Z]{2}(,[A-Z]{2})*)?$'), -- null: not said
  status text not null default 'unconfirmed' check (status in ('unconfirmed', 'confirmed', 'disputed')),
  policy text not null default 'link' check (policy in ('link', 'mute', 'block')),
  proof text not null default '' check (length(proof) <= 2000),                 -- what shows it's theirs
  confirmed_at timestamptz, confirmed_by bigint,
  -- Kept for distributors' feeds (DDEX): where this came from, their number for it, and the parties' own numbers.
  source text not null default 'hand', source_ref text, owner_party text, distributor_party text, p_line text, release_ref text,
  updated_at timestamptz not null default now(),
  constraint app_track_rights_proof check (status <> 'confirmed' or (length(btrim(owner_name)) > 0 and length(btrim(proof)) > 0 and confirmed_at is not null)),
  constraint app_track_rights_policy check (policy = 'link' or status = 'confirmed')
);
create index if not exists app_track_rights_isrc on public.app_track_rights (isrc) where isrc is not null;
create index if not exists app_track_rights_upc on public.app_track_rights (upc) where upc is not null;

create table if not exists public.app_track_peaks (
  track_id bigint primary key references public.app_tracks (id) on delete cascade,
  peaks text not null, version smallint not null default 1, file text not null default '', seconds real not null default 0, made_at timestamptz not null default now()
);

create table if not exists public.app_sound_matches (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('wave', 'story')), item_id bigint not null, account_id bigint not null,
  track_id bigint not null references public.app_tracks (id) on delete cascade,
  score real not null, share real not null default 0, parts smallint not null default 0, of_parts smallint not null default 0,
  how text not null default '', heard_from real not null default 0, song_at real not null default 0,
  strength text not null check (strength in ('strong', 'weak', 'cover')),
  state text not null check (state in ('seen', 'review', 'linked', 'muted', 'blocked', 'dismissed')), -- seen: written down only
  before jsonb not null default '{}'::jsonb, -- how the post was, to put it back
  created_at timestamptz not null default now(), decided_at timestamptz, decided_by bigint,
  unique (kind, item_id, track_id)
);
create index if not exists app_sound_matches_state on public.app_sound_matches (state, id desc);
create index if not exists app_sound_matches_track on public.app_sound_matches (track_id);
create index if not exists app_sound_matches_account on public.app_sound_matches (account_id);

create table if not exists public.app_sound_disputes (
  match_id bigint primary key references public.app_sound_matches (id) on delete cascade,
  account_id bigint not null, words text not null default '' check (length(words) <= 500),
  state text not null default 'waiting' check (state in ('waiting', 'accepted', 'refused')),
  created_at timestamptz not null default now(), decided_at timestamptz, decided_by bigint
);
create index if not exists app_sound_disputes_waiting on public.app_sound_disputes (created_at) where state = 'waiting';

-- Every step, for good: lines are added, never changed.
create table if not exists public.app_rights_log (
  id bigint generated always as identity primary key, at timestamptz not null default now(),
  actor bigint, actor_kind text not null check (actor_kind in ('auto', 'artist', 'staff', 'maker')),
  action text not null, track_id bigint, match_id bigint, was jsonb, now jsonb
);
create index if not exists app_rights_log_track on public.app_rights_log (track_id, id desc);
create index if not exists app_rights_log_match on public.app_rights_log (match_id) where match_id is not null;
create or replace function public.app_rights_log_stays() returns trigger language plpgsql set search_path to 'public' as $$
begin raise exception 'the log stays as it is'; end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'app_rights_log_stays') then
    create trigger app_rights_log_stays before update or delete on public.app_rights_log for each row execute function public.app_rights_log_stays();
  end if;
end $$;

alter table public.app_track_rights enable row level security;
alter table public.app_track_peaks enable row level security;
alter table public.app_sound_matches enable row level security;
alter table public.app_sound_disputes enable row level security;
alter table public.app_rights_log enable row level security;
revoke all on public.app_track_rights, public.app_track_peaks, public.app_sound_matches, public.app_sound_disputes, public.app_rights_log from public, anon, authenticated;
grant select, insert, update, delete on public.app_track_rights, public.app_track_peaks, public.app_sound_matches, public.app_sound_disputes to service_role;
grant select, insert on public.app_rights_log to service_role;

-- Whose a song is to look after: the artist whose account the song's page belongs to. Staff look after all of them.
create or replace function public.app_rights_mine(p_track bigint, p_account bigint) returns boolean
 language sql stable set search_path to 'public' as $$
  select exists (select 1 from app_tracks t join app_artists a on a.id = t.artist_id where t.id = p_track and p_account is not null and a.account_id = p_account and not coalesce(a.removed, false))
$$;

-- Changing a song's rights. Only staff confirm; an artist who changes whose it is after that has to be confirmed again.
create or replace function public.app_rights_save(p_track bigint, p_actor bigint, p_staff boolean, p jsonb) returns jsonb
 language plpgsql set search_path to 'public' as $$
declare r app_track_rights; o app_track_rights; s text; c text[];
begin
  if not (p_staff is true or app_rights_mine(p_track, p_actor)) then return jsonb_build_object('error', 'not-yours'); end if;
  if not exists (select 1 from app_tracks where id = p_track) then return jsonb_build_object('error', 'gone'); end if;
  insert into app_track_rights (track_id) values (p_track) on conflict do nothing;
  select * into o from app_track_rights where track_id = p_track for update; r := o;
  if p ? 'owner' then r.owner_name := btrim(coalesce(p->>'owner', '')); end if;
  if p ? 'distributor' then r.distributor := btrim(coalesce(p->>'distributor', '')); end if;
  if p ? 'isrc' then r.isrc := nullif(upper(regexp_replace(coalesce(p->>'isrc', ''), '[^A-Za-z0-9]', '', 'g')), ''); end if;
  if p ? 'upc' then r.upc := nullif(regexp_replace(coalesce(p->>'upc', ''), '[^0-9]', '', 'g'), ''); end if;
  if p ? 'countries' then
    if jsonb_typeof(p->'countries') = 'array' then select array_agg(distinct upper(x) order by upper(x)) into c from jsonb_array_elements_text(p->'countries') x; end if;
    r.countries := c;
  end if;
  if p ? 'proof' then r.proof := btrim(coalesce(p->>'proof', '')); end if;
  if p ? 'status' then
    if p_staff is not true then return jsonb_build_object('error', 'staff-only'); end if;
    r.status := p->>'status';
    if r.status = 'confirmed' and (o.status <> 'confirmed' or o.confirmed_at is null) then r.confirmed_at := now(); r.confirmed_by := p_actor; end if;
  elsif p_staff is not true and o.status = 'confirmed' and (r.owner_name, coalesce(r.isrc, ''), coalesce(r.upc, ''), r.distributor, r.proof) is distinct from (o.owner_name, coalesce(o.isrc, ''), coalesce(o.upc, ''), o.distributor, o.proof) then
    r.status := 'unconfirmed';
  end if;
  if r.status <> 'confirmed' then r.confirmed_at := null; r.confirmed_by := null; end if;
  if r.status = 'confirmed' and (r.owner_name = '' or r.proof = '') then return jsonb_build_object('error', 'proof'); end if;
  if p ? 'policy' then
    r.policy := p->>'policy';
    if r.policy <> 'link' and r.status <> 'confirmed' then return jsonb_build_object('error', 'confirm-first'); end if;
  end if;
  if r.status <> 'confirmed' then r.policy := 'link'; end if; -- muting and blocking end with the confirmation
  begin
    update app_track_rights set owner_name = r.owner_name, distributor = r.distributor, isrc = r.isrc, upc = r.upc, countries = r.countries, proof = r.proof, status = r.status, policy = r.policy, confirmed_at = r.confirmed_at, confirmed_by = r.confirmed_by, updated_at = now() where track_id = p_track returning * into r;
  exception when check_violation or not_null_violation then
    get stacked diagnostics s = constraint_name; return jsonb_build_object('error', 'wrong', 'field', s);
  end;
  if to_jsonb(r) - 'updated_at' is distinct from to_jsonb(o) - 'updated_at' then
    insert into app_rights_log (actor, actor_kind, action, track_id, was, now) values (p_actor, case when p_staff then 'staff' else 'artist' end, 'rights', p_track, to_jsonb(o) - 'updated_at', to_jsonb(r) - 'updated_at');
  end if;
  return to_jsonb(r);
end $$;

-- What is done to a post a song was heard in: linked, muted or blocked, or put back as it was. One step, one line in the log.
create or replace function public.app_sound_act(p_match bigint, p_do text, p_actor bigint, p_kind text) returns jsonb
 language plpgsql set search_path to 'public' as $$
declare m app_sound_matches; x app_track_rights; was jsonb; what text := p_do; ago text;
begin
  select * into m from app_sound_matches where id = p_match for update;
  if m.id is null or p_do not in ('policy', 'link', 'mute', 'block', 'dismiss') then return null; end if;
  select * into x from app_track_rights where track_id = m.track_id; ago := m.state;
  if what = 'policy' then what := coalesce(x.policy, 'link'); end if;
  -- Only a confirmed owner's song mutes or blocks anything.
  if what in ('mute', 'block') and coalesce(x.status, '') <> 'confirmed' then what := 'link'; end if;
  if m.kind = 'wave' then select jsonb_build_object('status', status, 'volume', video_volume, 'track', matched_track_id, 'rules', check_rules) into was from app_waves where id = m.item_id for update;
  else select jsonb_build_object('status', status, 'muted', coalesce(video_muted, false), 'track', matched_track_id) into was from app_stories where id = m.item_id for update; end if;
  if was is null then return null; end if;
  if m.before = '{}'::jsonb then m.before := was; end if;
  -- From how it was, so changing one's mind leaves nothing behind.
  if ago in ('muted', 'blocked') then
    if m.kind = 'wave' then update app_waves set video_volume = (m.before->>'volume')::real, status = case when ago = 'blocked' and status = 'blocked' and check_rules = 'rights' then case when m.before->>'status' in ('live', 'hidden', 'scheduled') then m.before->>'status' else 'live' end else status end, check_rules = case when check_rules = 'rights' then coalesce(nullif(m.before->>'rules', 'rights'), 'ok') else check_rules end where id = m.item_id;
    else update app_stories set video_muted = (m.before->>'muted')::boolean, status = case when ago = 'blocked' and status = 'blocked' then 'live' else status end where id = m.item_id; end if;
  end if;
  if m.kind = 'wave' then
    update app_waves set matched_track_id = case when what = 'dismiss' then (case when matched_track_id = m.track_id then null else matched_track_id end) else m.track_id end,
      match_offset = case when what = 'dismiss' then match_offset else m.song_at end, match_score = case when what = 'dismiss' then match_score else m.score end,
      video_volume = case when what = 'mute' then 0 else video_volume end where id = m.item_id;
    if what = 'block' then update app_waves set status = 'blocked', check_rules = 'rights', publish_at = null where id = m.item_id and status in ('live', 'checking', 'scheduled', 'hidden', 'processing'); end if;
  else
    update app_stories set matched_track_id = case when what = 'dismiss' then (case when matched_track_id = m.track_id then null else matched_track_id end) else m.track_id end,
      match_offset = case when what = 'dismiss' then match_offset else m.song_at end, match_score = case when what = 'dismiss' then match_score else m.score end,
      video_muted = case when what = 'mute' then true else video_muted end where id = m.item_id;
    if what = 'block' then update app_stories set status = 'blocked' where id = m.item_id and status in ('live', 'review'); end if;
  end if;
  update app_sound_matches set before = m.before, state = case what when 'link' then 'linked' when 'mute' then 'muted' when 'block' then 'blocked' else 'dismissed' end, decided_at = now(), decided_by = p_actor where id = p_match returning * into m;
  insert into app_rights_log (actor, actor_kind, action, track_id, match_id, was, now) values (p_actor, p_kind, what, m.track_id, m.id, jsonb_build_object('state', ago), jsonb_build_object('state', m.state));
  return to_jsonb(m);
end $$;

revoke all on function public.app_rights_mine(bigint, bigint), public.app_rights_save(bigint, bigint, boolean, jsonb), public.app_sound_act(bigint, text, bigint, text), public.app_rights_log_stays() from public, anon, authenticated;
grant execute on function public.app_rights_mine(bigint, bigint), public.app_rights_save(bigint, bigint, boolean, jsonb), public.app_sound_act(bigint, text, bigint, text) to service_role;

-- Off until the owner turns it on: 'off', 'watch' (what's heard is only written down for the Studio), 'on'.
insert into public.settings (key, value) values ('sound_rights', 'off') on conflict (key) do nothing;

-- Songs whose points aren't made yet, or whose sound file is another one since: whoever has it on first, then the most played.
create or replace function public.app_peaks_todo(p_more int) returns json language sql stable set search_path to 'public' as $$
  with ok as (
    select t.id, t.media_url, coalesce(a.content_id, false) as own, p.track_id is not null and p.version = 1 and p.file = t.media_url as made
    from app_tracks t join app_artists a on a.id = t.artist_id left join app_track_peaks p on p.track_id = t.id
    where t.published = 1 and coalesce(t.private, 0) = 0 and not coalesce(a.removed, false) and (t.early_until is null or t.early_until < now()) and t.media_url like '/media/audio/%'),
  plays as (select track_id, count(*) n from app_track_listens group by track_id),
  todo as (select ok.id, ok.media_url from ok left join plays on plays.track_id = ok.id where not made order by own desc, coalesce(plays.n, 0) desc, ok.id desc limit greatest(0, p_more))
  select json_build_object('songs', (select coalesce(json_agg(todo), '[]'::json) from todo), 'made', (select coalesce(json_agg(id), '[]'::json) from ok where made), 'left', (select count(*) from ok where not made))
$$;
revoke all on function public.app_peaks_todo(int) from public, anon, authenticated;
grant execute on function public.app_peaks_todo(int) to service_role;
