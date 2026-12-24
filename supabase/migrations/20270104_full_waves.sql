-- The app's own account over anyone's waves, stories and comments: hide, ban, bring back, delete. What it hid or banned stays
-- so whatever its maker does; LuKa Studio brings a wave or a story back by letting go of the hold first.
alter table public.app_wave_comments add column if not exists hidden boolean not null default false;

-- The number of comments is of the ones people can see.
create or replace function public.app_comment_hidden() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update app_waves set comments = greatest(0, coalesce(comments, 0) + case when new.hidden then -1 else 1 end) where id = new.wave_id;
  return null;
end $$;
drop trigger if exists count_comments_gone on public.app_wave_comments;
create trigger count_comments_gone after delete on public.app_wave_comments for each row when (not old.hidden) execute function app_row_count('app_waves', 'comments', 'wave_id');
drop trigger if exists count_comments_hidden on public.app_wave_comments;
create trigger count_comments_hidden after update of hidden on public.app_wave_comments for each row when (old.hidden is distinct from new.hidden) execute function public.app_comment_hidden();
do $do$ declare d text; old_ text := '(select count(*)::int from app_wave_comments x where x.wave_id = w.id) rc'; begin
  d := pg_get_functiondef('public.app_counts_check(int)'::regprocedure);
  if position('x.wave_id = w.id and not x.hidden' in d) = 0 then
    if position(old_ in d) = 0 then raise exception 'app_counts_check reads differently'; end if;
    execute replace(d, old_, '(select count(*)::int from app_wave_comments x where x.wave_id = w.id and not x.hidden) rc');
  end if;
end $do$;

-- Put back from the trash, let through a check: still hidden, or still down.
create or replace function public.app_full_keep_down() returns trigger language plpgsql set search_path = public as $$
declare banned boolean;
begin
  select was ? 'ban' into banned from app_full_holds where kind = case tg_table_name when 'app_waves' then 'wave' else 'story' end and ref = new.id;
  if found then new.status := case when banned then 'removed' else 'hidden' end; end if;
  return new;
end $$;
drop trigger if exists app_full_keep_down on public.app_waves;
create trigger app_full_keep_down before update of status on public.app_waves for each row when (new.status = 'live' and old.status is distinct from 'live') execute function public.app_full_keep_down();
drop trigger if exists app_full_keep_down on public.app_stories;
create trigger app_full_keep_down before update of status on public.app_stories for each row when (new.status = 'live' and old.status is distinct from 'live') execute function public.app_full_keep_down();
-- Gone for good: its hold goes with it.
create or replace function public.app_full_forget() returns trigger language plpgsql security definer set search_path = public as $$
begin delete from app_full_holds where kind = tg_argv[0] and ref = old.id; return null; end $$;
drop trigger if exists app_full_forget on public.app_waves; create trigger app_full_forget after delete on public.app_waves for each row execute function public.app_full_forget('wave');
drop trigger if exists app_full_forget on public.app_stories; create trigger app_full_forget after delete on public.app_stories for each row execute function public.app_full_forget('story');
drop trigger if exists app_full_forget on public.app_wave_comments; create trigger app_full_forget after delete on public.app_wave_comments for each row execute function public.app_full_forget('comment');

create or replace function public.app_full_post(p_actor bigint, p_kind text, p_ref bigint, p_act text, p_reason text default '') returns text
language plpgsql set search_path = public as $$
declare owner_id bigint; st text; gone_at timestamptz; seen text; held app_full_holds%rowtype; word text; down boolean;
begin
  if p_actor is distinct from 19 or exists (select 1 from app_listeners where id = p_actor and locked is not null) then return 'no'; end if;
  if p_act is null or p_act not in ('hide', 'show', 'ban', 'unban', 'delete') then return 'no'; end if;
  if p_kind = 'wave' then select account_id, status, removed_at, visibility, coalesce(nullif(title, ''), caption, '') into owner_id, st, gone_at, seen, word from app_waves where id = p_ref for update;
  elsif p_kind = 'story' then select account_id, status, null, audience, coalesce(caption, '') into owner_id, st, gone_at, seen, word from app_stories where id = p_ref for update;
  elsif p_kind = 'comment' then select c.account_id, case when c.hidden then 'hidden' else 'live' end, null, w.visibility, c.body into owner_id, st, gone_at, seen, word from app_wave_comments c join app_waves w on w.id = c.wave_id where c.id = p_ref for update of c;
  else return 'no'; end if;
  if not found then return 'gone'; end if;
  select * into held from app_full_holds where kind = p_kind and ref = p_ref; down := coalesce(held.was ? 'ban', false);
  if owner_id = 19 then return 'no'; end if;
  -- Only what it can see itself: nothing kept for its maker, for close friends or for a chat.
  if held.ref is null and seen in ('me', 'friends', 'direct') then return 'gone'; end if;
  if gone_at is not null or (p_kind = 'story' and st = 'removed' and not down) then return 'gone'; end if;

  if p_act = 'hide' then
    if held.ref is not null then return 'same'; end if;
    if st <> 'live' then return 'no'; end if;
    insert into app_full_holds (kind, ref) values (p_kind, p_ref);
  elsif p_act = 'show' then
    if held.ref is null then return 'same'; end if;
    if down then return 'no'; end if;
  elsif p_act = 'ban' then
    if app_full_safe(owner_id) then return 'no'; end if;
    if coalesce(p_reason, '') = '' then return 'reason'; end if;
    if down then return 'same'; end if;
    if st not in ('live', 'hidden') then return 'no'; end if;
    insert into app_full_holds (kind, ref, was) values (p_kind, p_ref, jsonb_build_object('ban', true, 'status', st))
      on conflict (kind, ref) do update set was = app_full_holds.was || '{"ban": true, "hidden": true}';
  elsif p_act = 'unban' then
    -- (A wave a person took down in LuKa Studio has no hold.)
    if not down and not (p_kind = 'wave' and st = 'removed') then return 'same'; end if;
  end if;

  if p_act in ('show', 'unban') then
    if p_act = 'unban' and held.was ? 'hidden' then update app_full_holds set was = was - 'ban' - 'hidden' where kind = p_kind and ref = p_ref; st := 'hidden';
    else
      delete from app_full_holds where kind = p_kind and ref = p_ref;
      -- One its maker had hidden before it was banned is theirs to show.
      st := case when p_act = 'unban' then coalesce(held.was->>'status', 'live') when st = 'hidden' then 'live' else st end;
    end if;
  elsif p_act in ('hide', 'ban') then st := case when p_act = 'hide' then 'hidden' else 'removed' end;
  end if;

  if p_act = 'delete' then
    delete from app_full_holds where kind = p_kind and ref = p_ref;
    -- Gone from everywhere now, past bringing back; the hourly cleaning takes the files and the row (a sound someone else uses waits).
    if p_kind = 'wave' then
      delete from app_wave_appeals where wave_id = p_ref;
      update app_waves set status = 'removed', removed_at = now() - interval '32 days' where id = p_ref;
    elsif p_kind = 'story' then
      delete from app_story_highlight_items where story_id = p_ref;
      update app_stories set status = 'removed', expires_at = least(expires_at, now() - interval '2 days') where id = p_ref;
    else delete from app_wave_comments where id = p_ref or parent_id = p_ref; end if;
  elsif p_kind = 'wave' then update app_waves set status = st, removed_at = null, check_rules = case when p_act = 'unban' then 'ok' else check_rules end where id = p_ref;
  elsif p_kind = 'story' then update app_stories set status = st where id = p_ref;
  else
    -- The answers under it go and come with it.
    update app_wave_comments c set hidden = x.off from (select y.id, exists (select 1 from app_full_holds h where h.kind = 'comment' and h.ref in (y.id, y.parent_id)) off from app_wave_comments y where y.id = p_ref or y.parent_id = p_ref) x
      where c.id = x.id and c.hidden is distinct from x.off;
  end if;
  perform app_full_note(p_actor, p_kind, p_ref, owner_id, p_act, jsonb_build_object('text', left(word, 200)) || case when coalesce(p_reason, '') = '' then '{}'::jsonb else jsonb_build_object('reason', left(p_reason, 60)) end);
  return 'ok';
end $$;

-- An answer written meanwhile under a hidden comment is hidden with it.
create or replace function public.app_comment_under() returns trigger language plpgsql set search_path = public as $$
begin new.hidden := exists (select 1 from app_wave_comments where id = new.parent_id and hidden); return new; end $$;
drop trigger if exists app_comment_under on public.app_wave_comments;
create trigger app_comment_under before insert on public.app_wave_comments for each row when (new.parent_id is not null) execute function public.app_comment_under();
drop trigger if exists count_comments on public.app_wave_comments;
create trigger count_comments after insert on public.app_wave_comments for each row when (not new.hidden) execute function app_row_count('app_waves', 'comments', 'wave_id');

do $do$ declare f text; begin
  foreach f in array array['app_comment_hidden()', 'app_comment_under()', 'app_full_keep_down()', 'app_full_forget()', 'app_full_post(bigint,text,bigint,text,text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated'; execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
end $do$;
