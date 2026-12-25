-- Message requests: what someone you don't follow and never wrote to sends you waits apart until you accept it.
alter table public.app_message_marks add column if not exists accepted boolean not null default false;
alter table public.app_wave_settings add column if not exists group_adds text not null default 'everyone';
alter table public.app_wave_settings add column if not exists hide_unwanted boolean not null default true;
-- Whoever took messages only from people they know keeps the same for groups.
update public.app_wave_settings set group_adds = 'known' where messages = 'followers';
-- Every chat there is today stays where it is.
insert into public.app_message_marks (listener_id, other_id, accepted)
select distinct m.to_id, m.from_id, true from public.app_messages m
where exists (select 1 from public.app_listeners a where a.id = m.to_id) and exists (select 1 from public.app_listeners b where b.id = m.from_id)
on conflict (listener_id, other_id) do update set accepted = true;
