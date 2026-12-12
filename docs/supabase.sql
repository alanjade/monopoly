-- Lagos Tycoon: the one table sign-in needs. Run in the Supabase SQL editor (or as a migration).
-- Auth: Authentication > Providers > Email on, "Confirm email" on, and in Email Templates use {{ .Token }}
-- in the "Magic Link" template so the email carries the 6 digit code the app asks for.

create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  name       text        not null default '' check (char_length(name) <= 14),
  color      text        not null default '#0B6B3A'
             check (color in ('#0B6B3A', '#D4468B', '#F28C28', '#7EC8E3', '#2D4F9E', '#D9342B')),
  games      integer     not null default 0 check (games >= 0),
  wins       integer     not null default 0 check (wins >= 0 and wins <= games),
  since      timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Each player can read and write only their own row. The anon key alone can do nothing.
-- (select auth.uid()) rather than auth.uid(): same meaning, but Postgres evaluates it once per query, not once per row.
create policy "read own profile"   on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "insert own profile" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
create policy "update own profile" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
