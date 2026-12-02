-- 'Typing…' in support conversations: when each side last typed.
alter table public.tickets add column if not exists admin_typing_at timestamptz, add column if not exists user_typing_at timestamptz;
