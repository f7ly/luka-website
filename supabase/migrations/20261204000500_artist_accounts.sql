-- LuKa for Artists: an invite code from LuKa Studio links a listener account to an artist page.
alter table app_artists add column if not exists invite_code text,
  add column if not exists account_id bigint references app_listeners(id) on delete set null;
create unique index if not exists app_artists_invite_code_key on app_artists(invite_code) where invite_code is not null;
create index if not exists app_artists_account_id_idx on app_artists(account_id);
