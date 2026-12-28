-- The control panel's Waves: everyone's, newest first or by any word, and hiding, showing or deleting several at once.
-- What's kept for its maker, for close friends or for a chat isn't in it, nor what its maker deleted or hid.
create or replace function public.app_panel_waves(p_q text default '', p_state text default '', p_account bigint default null, p_from integer default 0, p_most integer default 51) returns jsonb language sql stable security definer set search_path = public as $$
  with words as (select w from unnest(string_to_array(app_fold(p_q), ' ')) w where w <> '' limit 6),
  found as (
    select w.id, w.account_id, w.kind, w.poster_path, w.video_path, coalesce(nullif(w.title, ''), w.caption, '') as text, w.views, w.likes, w.comments, w.created_at,
      case w.status when 'live' then 'on' when 'review' then 'review' else 'off' end as state
    from app_waves w
    where w.removed_at is null and coalesce(w.visibility, 'everyone') not in ('me', 'friends', 'direct') and (p_account is null or w.account_id = p_account)
      and case p_state when 'on' then w.status = 'live' when 'review' then w.status = 'review' when 'off' then w.status in ('hidden', 'removed', 'blocked') else w.status in ('live', 'review', 'hidden', 'removed', 'blocked') end
      and (w.status <> 'hidden' or exists (select 1 from app_full_holds h where h.kind = 'wave' and h.ref = w.id))
      and not exists (select 1 from words x where app_fold(coalesce(w.title, '') || ' ' || coalesce(w.caption, '') || ' ' || coalesce(w.location, '')) not like '%' || x.w || '%'
        and not exists (select 1 from app_listeners l where l.id = w.account_id and app_fold(coalesce(l.name, '') || ' ' || coalesce(l.username, '')) like '%' || x.w || '%')
        and not exists (select 1 from app_artists a where a.id = w.artist_id and app_fold(coalesce(a.wave_name, a.name, '') || ' ' || coalesce(a.wave_username, a.username, '')) like '%' || x.w || '%'))
    order by w.created_at desc, w.id desc limit least(greatest(p_most, 1), 101) offset greatest(p_from, 0))
  select coalesce(jsonb_agg(to_jsonb(f) || jsonb_build_object('reports', (select count(*) from app_wave_reports r where r.wave_id = f.id and not r.handled)) order by f.created_at desc, f.id desc), '[]'::jsonb) from found f
$$;

-- p_chief: the owner's own accounts and @LuKaWaves; a partner leaves theirs, and each other's, alone. Gives back what changed, as it was.
create or replace function public.app_panel_wave_do(p_actor bigint, p_chief boolean, p_refs bigint[], p_act text) returns jsonb language plpgsql security definer set search_path = public as $$
declare w record; held app_full_holds%rowtype; st text; done jsonb := '[]'::jsonb;
begin
  if p_act is null or p_act not in ('hide', 'show', 'delete') then return done; end if;
  for w in select id, account_id, status, poster_path, check_file, coalesce(nullif(title, ''), caption, '') as text from app_waves
    where id = any(p_refs[1:100]) and removed_at is null and coalesce(visibility, 'everyone') not in ('me', 'friends', 'direct') order by id for update loop
    if not coalesce(p_chief, false) and w.account_id is distinct from p_actor and (app_full_safe(w.account_id) or exists (select 1 from app_affiliates t where t.main_id = 19 and t.account_id = w.account_id)) then continue; end if;
    select * into held from app_full_holds where kind = 'wave' and ref = w.id;
    if w.status not in ('live', 'review', 'removed', 'blocked') and not (w.status = 'hidden' and held.ref is not null) then continue; end if;
    if p_act = 'hide' then
      if w.status <> 'live' then continue; end if;
      insert into app_full_holds (kind, ref) values ('wave', w.id) on conflict do nothing; update app_waves set status = 'hidden' where id = w.id;
    elsif p_act = 'show' then
      if w.status = 'live' or w.check_file = 'bad' then continue; end if;
      delete from app_full_holds where kind = 'wave' and ref = w.id;
      -- One its maker had hidden before it was taken down is theirs to show.
      st := coalesce(held.was ->> 'status', 'live'); if held.was ? 'hidden' then st := 'live'; end if;
      update app_waves set status = st, check_rules = case when w.status = 'hidden' then check_rules else 'ok' end where id = w.id;
    else
      delete from app_full_holds where kind = 'wave' and ref = w.id; delete from app_wave_appeals where wave_id = w.id;
      -- Past bringing back; the hourly cleaning takes the files and the row.
      update app_waves set status = 'removed', removed_at = now() - interval '32 days' where id = w.id;
    end if;
    insert into app_full_log (actor_id, kind, ref, account_id, act, detail) values (p_actor, 'wave', w.id, w.account_id, p_act, jsonb_build_object('text', left(w.text, 200)));
    done := done || jsonb_build_object('id', w.id, 'account_id', w.account_id, 'status', w.status, 'poster_path', w.poster_path);
  end loop;
  return done;
end $$;

revoke all on function public.app_panel_waves(text, text, bigint, integer, integer), public.app_panel_wave_do(bigint, boolean, bigint[], text) from public, anon, authenticated;
grant execute on function public.app_panel_waves(text, text, bigint, integer, integer), public.app_panel_wave_do(bigint, boolean, bigint[], text) to service_role;
