create table if not exists public.player_saves (
  user_id uuid primary key references auth.users (id) on delete cascade,
  save_data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.player_saves enable row level security;

revoke all on table public.player_saves from anon, authenticated;
grant select, insert, update on table public.player_saves to authenticated;

drop policy if exists "Players can read their own saves" on public.player_saves;
drop policy if exists "Players can create their own saves" on public.player_saves;
drop policy if exists "Players can update their own saves" on public.player_saves;

create policy "Players can read their own saves"
  on public.player_saves
  for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Players can create their own saves"
  on public.player_saves
  for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Players can update their own saves"
  on public.player_saves
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.leaderboard (
  user_id uuid not null references auth.users (id) on delete cascade,
  level_key text not null,
  best_percent integer not null default 0,
  coins integer not null default 0,
  display_name text not null default 'Player',
  updated_at timestamptz not null default now(),
  primary key (user_id, level_key)
);

alter table public.leaderboard enable row level security;

revoke all on table public.leaderboard from anon, authenticated;
grant select on table public.leaderboard to anon, authenticated;
grant insert, update on table public.leaderboard to authenticated;

drop policy if exists "Leaderboard is publicly readable" on public.leaderboard;
drop policy if exists "Players can submit their own scores" on public.leaderboard;
drop policy if exists "Players can update their own scores" on public.leaderboard;

create policy "Leaderboard is publicly readable"
  on public.leaderboard
  for select
  to public
  using (true);

create policy "Players can submit their own scores"
  on public.leaderboard
  for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Players can update their own scores"
  on public.leaderboard
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Server-side score validation. Clients call this via supabaseClient.rpc("submit_score", ...).
-- It enforces sane values, monotonic improvement, a per-user rate limit, and name sanitization.
create or replace function public.submit_score(
  p_level_key text,
  p_best_percent integer,
  p_coins integer,
  p_display_name text
)
returns public.leaderboard
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_existing public.leaderboard;
  v_row public.leaderboard;
  v_name text;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if p_level_key is null or not (p_level_key ~ '^[0-9]+$' or p_level_key = 'all') then
    raise exception 'invalid level';
  end if;
  -- "all" is the aggregate board: up to 4 levels x 100% and 3 coins each.
  if p_best_percent is null
     or p_best_percent < 0
     or p_best_percent > (case when p_level_key = 'all' then 400 else 100 end) then
    raise exception 'invalid percent';
  end if;
  if p_coins is null
     or p_coins < 0
     or p_coins > (case when p_level_key = 'all' then 12 else 3 end) then
    raise exception 'invalid coins';
  end if;

  v_name := left(regexp_replace(coalesce(p_display_name, 'Player'), '[^\w \-!.]', '', 'g'), 18);
  if v_name = '' then
    v_name := 'Player';
  end if;

  select * into v_existing
    from public.leaderboard
   where user_id = v_uid and level_key = p_level_key;

  if v_existing.user_id is not null then
    -- Reject anything that isn't a genuine improvement (ties need more coins).
    if p_best_percent < v_existing.best_percent
       or (p_best_percent = v_existing.best_percent and p_coins <= v_existing.coins) then
      return v_existing;
    end if;
    -- At most one accepted update per user+level per 10 seconds.
    if v_existing.updated_at > now() - interval '10 seconds' then
      return v_existing;
    end if;
  end if;

  insert into public.leaderboard (user_id, level_key, best_percent, coins, display_name, updated_at)
  values (v_uid, p_level_key, p_best_percent, p_coins, v_name, now())
  on conflict (user_id, level_key) do update set
    best_percent = excluded.best_percent,
    coins = excluded.coins,
    display_name = excluded.display_name,
    updated_at = excluded.updated_at
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.submit_score(text, integer, integer, text) from public;
grant execute on function public.submit_score(text, integer, integer, text) to authenticated;
