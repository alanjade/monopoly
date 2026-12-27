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

-- The record of each game on its own, e.g. {"ayo": {"games": 3, "wins": 2}}. Safe to run on an existing table.
alter table public.profiles add column if not exists games_by_kind jsonb not null default '{}'::jsonb
  check (jsonb_typeof(games_by_kind) = 'object' and pg_column_size(games_by_kind) <= 2000);

alter table public.profiles enable row level security;

-- Each player can read and write only their own row. The anon key alone can do nothing.
-- (select auth.uid()) rather than auth.uid(): same meaning, but Postgres evaluates it once per query, not once per row.
create policy "read own profile"   on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "insert own profile" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
create policy "update own profile" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- ---------------------------------------------------------------------------------------------------
-- Daily limit on finished online games (docs/limits.md). Counts are written only by the room server
-- (the service role) through the three functions below; players can read their own row and nothing else.
-- ---------------------------------------------------------------------------------------------------

create table if not exists public.daily_games (
  user_id  uuid    not null references auth.users (id) on delete cascade,
  day      date    not null,                                   -- the calendar day in Lagos (UTC+1)
  finished integer not null default 0 check (finished >= 0),
  bonus    integer not null default 0 check (bonus >= 0),      -- extra games earned today (a watched ad)
  primary key (user_id, day)
);

alter table public.daily_games enable row level security;

create policy "read own daily games" on public.daily_games for select to authenticated using ((select auth.uid()) = user_id);

create or replace function public.games_status(p_user uuid, p_day date)
returns table (finished integer, bonus integer)
language sql stable security definer set search_path = ''
as $$
  select coalesce(max(d.finished), 0), coalesce(max(d.bonus), 0)
  from public.daily_games d where d.user_id = p_user and d.day = p_day;
$$;

create or replace function public.bump_finished(p_user uuid, p_day date)
returns integer
language sql security definer set search_path = ''
as $$
  insert into public.daily_games (user_id, day, finished) values (p_user, p_day, 1)
  on conflict (user_id, day) do update set finished = public.daily_games.finished + 1
  returning finished;
$$;

create or replace function public.grant_bonus(p_user uuid, p_day date)
returns integer
language sql security definer set search_path = ''
as $$
  insert into public.daily_games (user_id, day, bonus) values (p_user, p_day, 1)
  on conflict (user_id, day) do update set bonus = public.daily_games.bonus + 1
  returning bonus;
$$;

-- Rewarded ads (AdMob server-side verification): one row per ad Google confirmed, so a repeat callback never counts twice.
create table if not exists public.ad_rewards (
  transaction_id text primary key,
  user_id        uuid not null references auth.users (id) on delete cascade,
  day            date not null,
  created_at     timestamptz not null default now()
);
alter table public.ad_rewards enable row level security;   -- no policies: only the service role reads or writes it

-- One bonus game for a confirmed ad. Returns 1 when granted, 0 for a repeat or when the day's cap (p_max) is reached.
create or replace function public.grant_ad_bonus(p_user uuid, p_day date, p_tx text, p_max integer)
returns integer
language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext(p_user::text || p_day::text));
  if (select count(*) from public.ad_rewards where user_id = p_user and day = p_day) >= p_max then return 0; end if;
  insert into public.ad_rewards (transaction_id, user_id, day) values (p_tx, p_user, p_day) on conflict (transaction_id) do nothing;
  if not found then return 0; end if;
  insert into public.daily_games (user_id, day, bonus) values (p_user, p_day, 1)
  on conflict (user_id, day) do update set bonus = public.daily_games.bonus + 1;
  return 1;
end;
$$;

-- Only the room server may call these. Without the revokes any signed-in player could reset or raise their own count.
revoke execute on function public.games_status(uuid, date) from public, anon, authenticated;
revoke execute on function public.bump_finished(uuid, date) from public, anon, authenticated;
revoke execute on function public.grant_bonus(uuid, date) from public, anon, authenticated;
revoke execute on function public.grant_ad_bonus(uuid, date, text, integer) from public, anon, authenticated;
grant execute on function public.games_status(uuid, date) to service_role;
grant execute on function public.bump_finished(uuid, date) to service_role;
grant execute on function public.grant_bonus(uuid, date) to service_role;
grant execute on function public.grant_ad_bonus(uuid, date, text, integer) to service_role;

-- ---------------------------------------------------------------------------------------------------
-- Delete my account (Profile > Delete account). A signed-in player deletes their own sign-in; the profile, daily counts and ad
-- rewards go with it (on delete cascade above). Only `authenticated` may call it, and it can only ever remove the caller.
-- ---------------------------------------------------------------------------------------------------

create or replace function public.delete_my_account()
returns void
language sql security definer set search_path = ''
as $$
  delete from auth.users where id = (select auth.uid());
$$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
