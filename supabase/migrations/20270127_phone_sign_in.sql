-- Signing in with a phone number: the codes sent on WhatsApp, and the number beside the other ways in.
alter table public.app_sign_ins drop constraint if exists app_sign_ins_way_check;
alter table public.app_sign_ins add constraint app_sign_ins_way_check check (way in ('google', 'telegram', 'discord', 'phone'));
alter table public.app_sign_in_tries drop constraint if exists app_sign_in_tries_way_check;
alter table public.app_sign_in_tries add constraint app_sign_in_tries_way_check check (way in ('google', 'telegram', 'discord', 'phone'));

-- Kept for two days (the limits count them). The code itself is never here, only its hash with the ticket the phone keeps.
create table if not exists public.app_phone_codes (
  ticket_hash text primary key,
  code_hash text not null,
  -- A keyed hash of the number, never the number.
  phone text not null,
  -- Hashes too.
  device text,
  ip text,
  -- Adding it to an account that's already open: whose.
  listener_id bigint references public.app_listeners(id) on delete cascade,
  tries int not null default 0,
  used boolean not null default false,
  -- One that never left isn't paid for.
  counted boolean not null default true,
  state text not null default 'sent' check (state in ('sent', 'delivered', 'failed')),
  message_hash text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null);
create index if not exists app_phone_codes_phone on public.app_phone_codes (phone, created_at desc);
create index if not exists app_phone_codes_made on public.app_phone_codes (created_at);
create index if not exists app_phone_codes_message on public.app_phone_codes (message_hash);
create index if not exists app_phone_codes_listener on public.app_phone_codes (listener_id);
alter table public.app_phone_codes enable row level security;
revoke all on public.app_phone_codes from public, anon, authenticated;
grant select, insert, update, delete on public.app_phone_codes to service_role;

-- Room for one more code? One at a time, so many asked for in the same moment can't go over: 'ok', or what stops it.
create or replace function public.app_phone_code_take(p_ticket text, p_code text, p_phone text, p_device text, p_ip text, p_listener bigint, p_was text, p_most int)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare day_start timestamptz := date_trunc('day', now() at time zone 'Asia/Riyadh') at time zone 'Asia/Riyadh';
begin
  perform pg_advisory_xact_lock(hashtext('app_phone_codes'));
  delete from app_phone_codes where created_at < now() - interval '2 days';
  if (select count(*) from app_phone_codes where counted and created_at >= day_start) >= p_most then return 'full'; end if;
  if exists (select 1 from app_phone_codes where phone = p_phone and counted and created_at > now() - interval '58 seconds') then return 'wait'; end if;
  if (select count(*) from app_phone_codes where phone = p_phone and created_at > now() - interval '1 hour') >= 3
    or (select count(*) from app_phone_codes where phone = p_phone and created_at > now() - interval '1 day') >= 6
    or (p_device is not null and (select count(*) from app_phone_codes where device = p_device and created_at > now() - interval '1 hour') >= 5)
    or (p_device is not null and (select count(*) from app_phone_codes where device = p_device and created_at > now() - interval '1 day') >= 10)
    or (p_ip is not null and (select count(*) from app_phone_codes where ip = p_ip and created_at > now() - interval '1 hour') >= 8)
    or (p_ip is not null and (select count(*) from app_phone_codes where ip = p_ip and created_at > now() - interval '1 day') >= 15)
    then return 'many'; end if;
  -- Asked for again: the one before stops working.
  if p_was is not null then update app_phone_codes set used = true where ticket_hash = p_was and phone = p_phone; end if;
  insert into app_phone_codes (ticket_hash, code_hash, phone, device, ip, listener_id, expires_at) values (p_ticket, p_code, p_phone, p_device, p_ip, p_listener, now() + interval '5 minutes');
  return 'ok';
end $$;

-- One try at a code. Counted before it's compared, and right only once.
create or replace function public.app_phone_code_try(p_ticket text, p_code text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare r app_phone_codes;
begin
  select * into r from app_phone_codes where ticket_hash = p_ticket for update;
  if not found or r.used or r.expires_at <= now() then return jsonb_build_object('said', 'late'); end if;
  if r.tries >= 5 then return jsonb_build_object('said', 'spent'); end if;
  update app_phone_codes set tries = tries + 1, used = (r.code_hash = p_code) where ticket_hash = p_ticket;
  if r.code_hash = p_code then return jsonb_build_object('said', 'ok', 'phone', r.phone, 'listener', r.listener_id); end if;
  return jsonb_build_object('said', case when r.tries >= 4 then 'spent' else 'wrong' end);
end $$;
revoke all on function public.app_phone_code_take(text, text, text, text, text, bigint, text, int), public.app_phone_code_try(text, text) from public, anon, authenticated;
grant execute on function public.app_phone_code_take(text, text, text, text, text, bigint, text, int), public.app_phone_code_try(text, text) to service_role;
notify pgrst, 'reload schema';
