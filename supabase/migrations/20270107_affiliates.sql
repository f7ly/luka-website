-- Accounts that belong with another: the app's own account (19) ties one to its main account and unties it, from the three
-- dots. Who asks is checked here too, and the change and its line in the log are one step.
create table if not exists public.app_affiliates (
  account_id bigint primary key references public.app_listeners(id) on delete cascade,
  main_id bigint not null references public.app_listeners(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (account_id <> main_id)
);
create index if not exists app_affiliates_main on public.app_affiliates (main_id);
alter table public.app_affiliates enable row level security;
revoke all on public.app_affiliates from public, anon, authenticated;
grant select, insert, update, delete on public.app_affiliates to service_role;

create or replace function public.app_full_affiliate(p_actor bigint, p_account bigint, p_main bigint default null) returns text
language plpgsql set search_path = public as $$
declare was bigint;
begin
  if p_actor is distinct from 19 or p_account = 19 then return 'no'; end if;
  perform 1 from app_listeners where id = p_account for update; if not found then return 'gone'; end if;
  select main_id into was from app_affiliates where account_id = p_account;
  if p_main is null then
    if was is null then return 'same'; end if;
    delete from app_affiliates where account_id = p_account;
  else
    if not exists (select 1 from app_listeners where id = p_main) then return 'gone'; end if;
    -- Never to itself, nor to one that's tied to another itself, nor one that has its own.
    if p_main = p_account or exists (select 1 from app_affiliates where account_id = p_main) or exists (select 1 from app_affiliates where main_id = p_account) then return 'tied'; end if;
    if was = p_main then return 'same'; end if;
    insert into app_affiliates (account_id, main_id) values (p_account, p_main) on conflict (account_id) do update set main_id = excluded.main_id, created_at = now();
  end if;
  perform app_full_note(p_actor, 'person', p_account, p_account, case when p_main is null then 'untie' else 'tie' end, jsonb_build_object('main', p_main, 'was', was));
  return 'ok';
end $$;
revoke all on function public.app_full_affiliate(bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function public.app_full_affiliate(bigint, bigint, bigint) to service_role;
