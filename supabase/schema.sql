create table if not exists public.player_saves (
  user_id uuid primary key references auth.users (id) on delete cascade,
  save_data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.player_saves enable row level security;

revoke all on table public.player_saves from anon, authenticated;
grant select on table public.player_saves to authenticated;

drop policy if exists "Players can read their own saves" on public.player_saves;
drop policy if exists "Players can create their own saves" on public.player_saves;
drop policy if exists "Players can update their own saves" on public.player_saves;
create policy "Players can read their own saves"
  on public.player_saves
  for select
  to authenticated
  using (auth.uid() = user_id);

create table if not exists public.leaderboard (
  user_id uuid not null references auth.users (id) on delete cascade,
  level_key text not null,
  best_percent integer not null default 0,
  coins integer not null default 0,
  display_name text not null default 'Player',
  updated_at timestamptz not null default now(),
  verified boolean not null default false,
  completed boolean not null default false,
  primary key (user_id, level_key)
);

alter table public.leaderboard
  add column if not exists verified boolean not null default false;
alter table public.leaderboard
  add column if not exists completed boolean not null default false;

alter table public.leaderboard enable row level security;

revoke all on table public.leaderboard from anon, authenticated;
grant select on table public.leaderboard to anon, authenticated;

drop policy if exists "Leaderboard is publicly readable" on public.leaderboard;
drop policy if exists "Players can submit their own scores" on public.leaderboard;
drop policy if exists "Players can update their own scores" on public.leaderboard;

create policy "Leaderboard is publicly readable"
  on public.leaderboard
  for select
  to public
  using (true);

create table if not exists public.score_verification_limits (
  user_id uuid primary key references auth.users (id) on delete cascade,
  last_attempt_at timestamptz not null default now()
);

alter table public.score_verification_limits enable row level security;
revoke all on table public.score_verification_limits from public, anon, authenticated;

create or replace function public.is_valid_level_objects(p_data jsonb)
returns boolean
language plpgsql
immutable
set search_path = public
as $$
declare
  v_obj jsonb;
  v_type text;
  v_gx text;
  v_gy text;
begin
  if p_data is null or jsonb_typeof(p_data) is distinct from 'array' then return false; end if;
  if jsonb_array_length(p_data) > 10000 or octet_length(p_data::text) > 200000 then
    return false;
  end if;
  for v_obj in select value from jsonb_array_elements(p_data)
  loop
    if jsonb_typeof(v_obj) <> 'object'
       or (v_obj - 'type' - 'gx' - 'gy') <> '{}'::jsonb then
      return false;
    end if;
    if jsonb_typeof(v_obj->'type') is distinct from 'string'
       or jsonb_typeof(v_obj->'gx') is distinct from 'number'
       or jsonb_typeof(v_obj->'gy') is distinct from 'number' then
      return false;
    end if;
    v_type := v_obj->>'type';
    v_gx := v_obj->>'gx';
    v_gy := v_obj->>'gy';
    if coalesce(v_type, '') not in (
      'spike','spikeD','block','saw','pad','orb','coin','gap','fast','shipP','cubeP',
      'sizeSmallP','sizeBigP','bounceP','lowGravP','highGravP','doubleJumpP',
      'slowTimeP','momentumP','finish'
    ) or coalesce(v_gx, '') !~ '^(0|[1-9][0-9]{0,4})$'
      or coalesce(v_gy, '') !~ '^(0|[1-9][0-9]{0,2})$' then
      return false;
    end if;
    if v_gx::integer > 50000 or v_gy::integer > 100 then return false; end if;
  end loop;
  return true;
end;
$$;

create or replace function public.save_player_snapshot(p_save_data jsonb)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_key text;
  v_value jsonb;
  v_level jsonb;
  v_updated timestamptz;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_save_data is null or jsonb_typeof(p_save_data) is distinct from 'object'
     or octet_length(p_save_data::text) > 1048576
     or p_save_data->>'version' is distinct from '1'
     or jsonb_typeof(p_save_data->'game') is distinct from 'object'
     or jsonb_typeof(p_save_data->'profile') is distinct from 'object'
     or jsonb_typeof(p_save_data->'editor') is distinct from 'object' then
    raise exception 'invalid or oversized save data';
  end if;
  if jsonb_typeof(p_save_data->'game'->'bestProgress') is distinct from 'object'
     or jsonb_typeof(p_save_data->'game'->'totalAttempts') is distinct from 'object'
     or jsonb_typeof(p_save_data->'game'->'coins') is distinct from 'object' then
    raise exception 'invalid game save';
  end if;
  for v_key, v_value in
    select key, value from jsonb_each(p_save_data->'game'->'bestProgress')
  loop
    if v_key !~ '^(c)?[0-9]{1,3}$' or jsonb_typeof(v_value) <> 'number'
       or v_value::text !~ '^(0|[1-9][0-9]{0,2})$'
       or (v_value::text)::integer > 100 then
      raise exception 'invalid progress data';
    end if;
  end loop;
  for v_key, v_value in
    select key, value from jsonb_each(p_save_data->'game'->'totalAttempts')
  loop
    if v_key !~ '^(c)?[0-9]{1,3}$' or jsonb_typeof(v_value) <> 'number'
       or v_value::text !~ '^(0|[1-9][0-9]{0,8})$' then
      raise exception 'invalid attempt data';
    end if;
  end loop;
  if length(coalesce(p_save_data->'profile'->>'name', '')) > 18
     or coalesce(p_save_data->'profile'->>'skin', '') not in ('cube', 'diamond', 'circle')
     or coalesce(p_save_data->'profile'->>'color', '') !~ '^#[0-9A-Fa-f]{6}$' then
    raise exception 'invalid profile save';
  end if;
  if jsonb_typeof(p_save_data->'editor'->'levels') is distinct from 'array' then
    raise exception 'invalid editor save';
  end if;
  if jsonb_array_length(p_save_data->'editor'->'levels') > 100 then
    raise exception 'too many custom levels';
  end if;
  for v_level in select value from jsonb_array_elements(p_save_data->'editor'->'levels')
  loop
    if jsonb_typeof(v_level) is distinct from 'object'
       or length(coalesce(v_level->>'name', '')) > 40
       or not public.is_valid_level_objects(v_level->'objs') then
      raise exception 'invalid custom level in save';
    end if;
  end loop;

  select updated_at into v_updated from public.player_saves where user_id = v_uid;
  if v_updated > now() - interval '3 seconds' then return true; end if;
  insert into public.player_saves (user_id, save_data, updated_at)
    values (v_uid, p_save_data, now())
  on conflict (user_id) do update set
    save_data = excluded.save_data,
    updated_at = excluded.updated_at;
  return true;
end;
$$;


-- Legacy client-submitted scores are retained only for migration compatibility and revoked below.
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
  if p_level_key is null or not (p_level_key ~ '^[0-4]$' or p_level_key = 'all') then
    raise exception 'invalid level';
  end if;
  -- "all" is the aggregate board: up to 5 levels x 100% and 3 coins each.
  if p_best_percent is null
     or p_best_percent < 0
     or p_best_percent > (case when p_level_key = 'all' then 500 else 100 end) then
    raise exception 'invalid percent';
  end if;
  if p_coins is null
     or p_coins < 0
     or p_coins > (case when p_level_key = 'all' then 15 else 3 end) then
    raise exception 'invalid coins';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_level_key, 0));
  if p_level_key = 'all' then
    select coalesce(sum(best_percent), 0), coalesce(sum(coins), 0)
      into p_best_percent, p_coins
      from public.leaderboard
     where user_id = v_uid and level_key in ('0', '1', '2', '3', '4');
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
revoke all on function public.submit_score(text, integer, integer, text) from anon, authenticated, service_role;

drop function if exists public.submit_verified_score(uuid, text, integer, integer, text);

create or replace function public.submit_verified_score(
  p_user_id uuid,
  p_level_key text,
  p_best_percent integer,
  p_coins integer,
  p_completed boolean,
  p_display_name text
)
returns public.leaderboard
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.leaderboard;
  v_row public.leaderboard;
  v_name text;
  v_total_percent integer;
  v_total_coins integer;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'server verification required';
  end if;
  if p_user_id is null then raise exception 'invalid user'; end if;
  if p_level_key is null or p_level_key !~ '^[0-4]$' then
    raise exception 'invalid level';
  end if;
  if p_best_percent is null or p_best_percent < 0 or p_best_percent > 100 then
    raise exception 'invalid verified percent';
  end if;
  if p_coins is null or p_coins < 0 or p_coins > 3 then
    raise exception 'invalid verified coins';
  end if;
  if p_completed is null then raise exception 'invalid completion state'; end if;
  if p_completed and p_best_percent <> 100 then
    raise exception 'completed run must reach 100 percent';
  end if;
  if not p_completed then p_best_percent := least(p_best_percent, 99); end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || p_level_key, 0));
  v_name := left(regexp_replace(coalesce(p_display_name, 'Player'), '[^\w \-!.]', '', 'g'), 18);
  if v_name = '' then v_name := 'Player'; end if;

  select * into v_existing
    from public.leaderboard
   where user_id = p_user_id and level_key = p_level_key;

  if not coalesce(v_existing.verified, false)
     or (
       (p_best_percent > v_existing.best_percent
         or (p_best_percent = v_existing.best_percent and p_coins > v_existing.coins)
         or (p_completed and not v_existing.completed))
       and v_existing.updated_at <= now() - interval '10 seconds'
     ) then
    insert into public.leaderboard (
      user_id, level_key, best_percent, coins, display_name, updated_at, verified, completed
    )
    values (p_user_id, p_level_key, p_best_percent, p_coins, v_name, now(), true, p_completed)
    on conflict (user_id, level_key) do update set
      best_percent = excluded.best_percent,
      coins = excluded.coins,
      display_name = excluded.display_name,
      updated_at = excluded.updated_at,
      verified = true,
      completed = excluded.completed
    returning * into v_row;
  else
    v_row := v_existing;
  end if;

  if p_completed then
    insert into public.player_achievements (user_id, achievement_id, verified)
    values (p_user_id, 'first_clear', true)
    on conflict (user_id, achievement_id) do update set verified = true;
  end if;

  if p_coins = 3 or v_row.coins = 3 then
    insert into public.player_achievements (user_id, achievement_id, verified)
    values (p_user_id, 'coin_collector', true)
    on conflict (user_id, achievement_id) do update set verified = true;
  end if;

  select coalesce(sum(best_percent), 0), coalesce(sum(coins), 0)
    into v_total_percent, v_total_coins
    from public.leaderboard
   where user_id = p_user_id and level_key in ('0', '1', '2', '3', '4') and verified;

  if v_total_percent > 0 then
    insert into public.leaderboard (
      user_id, level_key, best_percent, coins, display_name, updated_at, verified
    )
    values (p_user_id, 'all', v_total_percent, v_total_coins, v_name, now(), true)
    on conflict (user_id, level_key) do update set
      best_percent = excluded.best_percent,
      coins = excluded.coins,
      display_name = excluded.display_name,
      updated_at = excluded.updated_at,
      verified = true;
  end if;

  if (
    select count(*)
      from public.leaderboard
     where user_id = p_user_id
       and level_key in ('0', '1', '2', '3', '4')
       and verified
       and completed
  ) = 5 then
    insert into public.player_achievements (user_id, achievement_id, verified)
    values (p_user_id, 'all_levels_clear', true)
    on conflict (user_id, achievement_id) do update set verified = true;

    insert into public.orb_transactions (user_id, amount, reason, reference)
    values (p_user_id, 200, 'neon_champ_reward', p_user_id::text)
    on conflict (reason, reference) do nothing;
    if found then
      update public.orb_wallets
         set balance = balance + 200, updated_at = now()
       where user_id = p_user_id;
      if not found then raise exception 'wallet not found'; end if;
    end if;
  end if;

  return v_row;
end;
$$;

revoke all on function public.submit_verified_score(uuid, text, integer, integer, boolean, text)
  from public, anon, authenticated;
grant execute on function public.submit_verified_score(uuid, text, integer, integer, boolean, text)
  to service_role;

create or replace function public.claim_score_verification(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_last_attempt timestamptz;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'server verification required';
  end if;
  if p_user_id is null then raise exception 'invalid user'; end if;

  perform pg_advisory_xact_lock(hashtextextended('score-verification:' || p_user_id::text, 0));
  select last_attempt_at into v_last_attempt
    from public.score_verification_limits
   where user_id = p_user_id;
  if v_last_attempt > now() - interval '3 seconds' then return false; end if;

  insert into public.score_verification_limits (user_id, last_attempt_at)
  values (p_user_id, now())
  on conflict (user_id) do update set last_attempt_at = excluded.last_attempt_at;
  return true;
end;
$$;

revoke all on function public.claim_score_verification(uuid) from public, anon, authenticated;
grant execute on function public.claim_score_verification(uuid) to service_role;

-- Economy and public community data are kept outside the client-controlled save blob.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.player_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique,
  is_public boolean not null default false,
  skin text not null default 'cube' check (skin in ('cube', 'diamond', 'circle')),
  base_color text not null default '#00E5FF' check (base_color ~ '^#[0-9A-Fa-f]{6}$'),
  gradient_item text,
  effect_item text,
  ship_item text,
  trail_item text,
  social_url text,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (username ~ '^[A-Za-z0-9_]{3,18}$'),
  check (social_url is null or (length(social_url) <= 2048 and social_url ~* '^https?://'))
);
alter table public.player_profiles
  add column if not exists ship_item text,
  add column if not exists trail_item text;
create unique index if not exists player_profiles_username_ci_idx
  on public.player_profiles (lower(username));

create table if not exists public.friend_requests (
  requester_id uuid not null references auth.users (id) on delete cascade,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (requester_id, recipient_id),
  check (requester_id <> recipient_id)
);
create unique index if not exists friend_requests_one_direction_per_pair_idx
  on public.friend_requests (least(requester_id, recipient_id), greatest(requester_id, recipient_id));

create table if not exists public.player_friends (
  user_low uuid not null references auth.users (id) on delete cascade,
  user_high uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_low, user_high),
  check (user_low < user_high)
);
create index if not exists player_friends_user_high_idx on public.player_friends (user_high);

create table if not exists public.orb_wallets (
  user_id uuid primary key references auth.users (id) on delete cascade,
  balance bigint not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.orb_transactions (
  transaction_id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  amount bigint not null check (amount <> 0),
  reason text not null,
  reference text,
  created_at timestamptz not null default now(),
  unique (reason, reference)
);

create table if not exists public.shop_items (
  item_id text primary key,
  title text not null,
  item_type text not null check (item_type in ('gradient', 'effect', 'ship', 'trail')),
  price bigint not null check (price > 0),
  item_data jsonb not null default '{}'::jsonb,
  active boolean not null default true
);
alter table public.shop_items
  drop constraint if exists shop_items_item_type_check;
alter table public.shop_items
  add constraint shop_items_item_type_check
  check (item_type in ('gradient', 'effect', 'ship', 'trail'));

create table if not exists public.orb_packages (
  package_id text primary key,
  orb_amount bigint not null check (orb_amount > 0 and orb_amount <= 1000000),
  price_minor integer not null check (price_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  active boolean not null default true
);

create table if not exists public.player_shop_items (
  user_id uuid not null references auth.users (id) on delete cascade,
  item_id text not null references public.shop_items (item_id),
  purchased_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

create table if not exists public.achievement_catalog (
  achievement_id text primary key,
  title text not null,
  description text not null,
  badge text not null
);

create table if not exists public.player_achievements (
  user_id uuid not null references auth.users (id) on delete cascade,
  achievement_id text not null references public.achievement_catalog (achievement_id),
  awarded_at timestamptz not null default now(),
  verified boolean not null default false,
  primary key (user_id, achievement_id)
);

alter table public.player_achievements
  add column if not exists verified boolean not null default false;

create table if not exists public.promo_codes (
  code_hash bytea primary key,
  orb_amount bigint not null check (orb_amount > 0 and orb_amount <= 1000000),
  max_uses integer not null default 1 check (max_uses > 0),
  use_count integer not null default 0 check (use_count >= 0 and use_count <= max_uses),
  expires_at timestamptz,
  active boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.promo_codes
  add column if not exists created_by uuid references auth.users (id) on delete set null,
  add column if not exists created_at timestamptz not null default now();
comment on table public.promo_codes is
  'Promo codes are stored as SHA-256 hashes only. Insert hashes with the service role; never store or expose plaintext codes.';
comment on column public.promo_codes.code_hash is
  'SHA-256 of the normalized, private code. Example: extensions.digest(upper(trim(''YOUR-SECRET-CODE'')), ''sha256'').';

create table if not exists public.promo_redemptions (
  code_hash bytea not null references public.promo_codes (code_hash),
  user_id uuid not null references auth.users (id) on delete cascade,
  redeemed_at timestamptz not null default now(),
  primary key (code_hash, user_id)
);

create table if not exists public.promo_attempts (
  attempt_id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  attempted_at timestamptz not null default now()
);

create table if not exists public.community_levels (
  level_id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(name) between 1 and 40),
  level_data jsonb not null,
  object_count integer not null check (object_count between 0 and 10000),
  status text not null default 'published' check (status in ('published', 'hidden')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.community_level_reports (
  level_id uuid not null references public.community_levels (level_id) on delete cascade,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reason text not null check (reason in ('spam', 'abuse', 'unsafe', 'other')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id) on delete set null,
  primary key (level_id, reporter_id)
);

alter table public.community_level_reports
  add column if not exists resolved_at timestamptz,
  add column if not exists resolved_by uuid references auth.users (id) on delete set null;

create table if not exists public.community_moderators (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
comment on table public.community_moderators is
  'Trusted moderator/admin allowlist. Add members only through privileged SQL or the Supabase dashboard.';

create table if not exists public.bug_reports (
  report_id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users (id) on delete cascade,
  category text not null check (category in ('gameplay', 'editor', 'account', 'interface', 'other')),
  title text not null check (length(title) between 4 and 100),
  details text not null check (length(details) between 20 and 4000),
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id) on delete set null
);

create index if not exists community_levels_published_idx
  on public.community_levels (created_at desc) where status = 'published';
create index if not exists community_levels_author_idx
  on public.community_levels (author_id, created_at desc);
create index if not exists promo_attempts_user_time_idx
  on public.promo_attempts (user_id, attempted_at desc);
create index if not exists bug_reports_open_idx
  on public.bug_reports (created_at desc) where status = 'open';

insert into public.shop_items (item_id, title, item_type, price, item_data) values
  ('gradient_sunset', 'Sunset Gradient', 'gradient', 250,
   '{"from":"#ff4f81","to":"#ffb347"}'::jsonb),
  ('gradient_aurora', 'Aurora Gradient', 'gradient', 400,
   '{"from":"#00e5ff","to":"#a66bff"}'::jsonb),
  ('gradient_deep_space', 'Deep Space', 'gradient', 550,
   '{"from":"#182848","to":"#7b2ff7"}'::jsonb),
  ('gradient_toxic_bloom', 'Toxic Bloom', 'gradient', 450,
   '{"from":"#39e98a","to":"#d4ff4f"}'::jsonb),
  ('gradient_candy_neon', 'Candy Neon', 'gradient', 500,
   '{"from":"#ff4fa3","to":"#8c52ff"}'::jsonb),
  ('effect_pulse', 'Pulse Aura', 'effect', 300,
   '{"color":"#44ddff","style":"pulse"}'::jsonb),
  ('effect_spark', 'Spark Trail', 'effect', 500,
   '{"color":"#ffd43b","style":"spark"}'::jsonb),
  ('effect_crimson_pulse', 'Crimson Pulse', 'effect', 400,
   '{"color":"#ff4f6d","style":"pulse"}'::jsonb),
  ('effect_violet_spark', 'Violet Comet', 'effect', 650,
   '{"color":"#b58aff","style":"spark"}'::jsonb),
  ('effect_mint_spark', 'Mint Spark', 'effect', 600,
   '{"color":"#62ffd2","style":"spark"}'::jsonb),
  ('effect_power_surge', 'Power Surge', 'effect', 750,
   '{"color":"#ff8b38","style":"power"}'::jsonb),
  ('ship_kunai', 'Kunai', 'ship', 800,
   '{"style":"kunai","color":"#ff643d"}'::jsonb),
  ('trail_shuriken', 'Shuriken Trail', 'trail', 700,
   '{"style":"shuriken","color":"#ff643d"}'::jsonb)
on conflict (item_id) do nothing;

insert into public.orb_packages (package_id, orb_amount, price_minor, currency) values
  ('orbs_500', 500, 10000, 'INR'),
  ('orbs_1000', 1000, 20000, 'INR'),
  ('orbs_2500', 2500, 40000, 'INR'),
  ('orbs_5000', 5000, 70000, 'INR')
on conflict (package_id) do nothing;

insert into public.achievement_catalog (achievement_id, title, description, badge) values
  ('first_clear', 'First Finish', 'Complete a built-in level in a verified normal run.', '★'),
  ('coin_collector', 'Coin Collector', 'Collect all three coins in a verified normal run.', '◆'),
  ('all_levels_clear', 'Neon Champion', 'Complete all five built-in levels in verified normal runs (no practice). One-time 200-orb reward.', '✦')
on conflict (achievement_id) do update
  set description = excluded.description;

alter table public.player_profiles enable row level security;
alter table public.friend_requests enable row level security;
alter table public.player_friends enable row level security;
alter table public.orb_wallets enable row level security;
alter table public.orb_transactions enable row level security;
alter table public.shop_items enable row level security;
alter table public.player_shop_items enable row level security;
alter table public.achievement_catalog enable row level security;
alter table public.player_achievements enable row level security;
alter table public.promo_codes enable row level security;
alter table public.promo_redemptions enable row level security;
alter table public.promo_attempts enable row level security;
alter table public.community_levels enable row level security;
alter table public.community_level_reports enable row level security;
alter table public.community_moderators enable row level security;
alter table public.bug_reports enable row level security;

revoke all on public.player_profiles, public.orb_wallets, public.orb_transactions,
  public.friend_requests, public.player_friends,
  public.shop_items, public.player_shop_items, public.achievement_catalog,
  public.orb_packages,
  public.player_achievements, public.promo_codes, public.promo_redemptions,
  public.promo_attempts, public.community_levels, public.community_level_reports,
  public.community_moderators, public.bug_reports
  from anon, authenticated;

drop policy if exists "Published community levels are readable" on public.community_levels;
create policy "Published community levels are readable"
  on public.community_levels for select to anon, authenticated
  using (status = 'published' or author_id = auth.uid());

create or replace function public.initialize_player_account()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.player_profiles (user_id, username)
  values (new.id, 'Runner_' || substr(replace(new.id::text, '-', ''), 1, 8))
  on conflict (user_id) do nothing;
  insert into public.orb_wallets (user_id) values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_player_data on auth.users;
create trigger on_auth_user_created_player_data
  after insert on auth.users
  for each row execute function public.initialize_player_account();

insert into public.player_profiles (user_id, username)
select id, 'Runner_' || substr(replace(id::text, '-', ''), 1, 8)
from auth.users
on conflict (user_id) do nothing;
insert into public.orb_wallets (user_id)
select id from auth.users
on conflict (user_id) do nothing;

drop trigger if exists leaderboard_awards_achievements on public.leaderboard;
drop function if exists public.award_score_achievements();

create or replace function public.get_my_player_data()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_result jsonb;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select jsonb_build_object(
    'profile', to_jsonb(p) - 'last_seen_at' - 'created_at' - 'updated_at',
    'balance', coalesce(w.balance, 0),
    'owned', coalesce((select jsonb_agg(i.item_id order by i.item_id)
      from public.player_shop_items i where i.user_id = v_uid), '[]'::jsonb),
    'badges', coalesce((select jsonb_agg(jsonb_build_object(
      'id', a.achievement_id, 'title', c.title, 'description', c.description, 'badge', c.badge
    ) order by a.awarded_at)
      from public.player_achievements a
      join public.achievement_catalog c using (achievement_id)
      where a.user_id = v_uid and a.verified), '[]'::jsonb)
  ) into v_result
  from public.player_profiles p
  left join public.orb_wallets w using (user_id)
  where p.user_id = v_uid;
  return coalesce(v_result, '{}'::jsonb);
end;
$$;

create or replace function public.get_achievements()
returns setof jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', c.achievement_id, 'title', c.title, 'description', c.description,
    'badge', c.badge, 'unlocked', (a.user_id is not null), 'awarded_at', a.awarded_at
  )
  from public.achievement_catalog c
  left join public.player_achievements a
    on a.achievement_id = c.achievement_id and a.user_id = auth.uid() and a.verified
  order by c.achievement_id;
$$;

drop function if exists public.set_player_profile(text, text, text, text, boolean, text, text);
drop function if exists public.set_player_profile(text, text, text, text, boolean, text, text, text, text);
create or replace function public.set_player_profile(
  p_username text,
  p_skin text,
  p_base_color text,
  p_social_url text,
  p_is_public boolean,
  p_gradient_item text default null,
  p_effect_item text default null,
  p_ship_item text default null,
  p_trail_item text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_username text := btrim(coalesce(p_username, ''));
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if v_username !~ '^[A-Za-z0-9_]{3,18}$' then
    raise exception 'username must be 3-18 letters, numbers, or underscores';
  end if;
  if p_skin not in ('cube', 'diamond', 'circle') then raise exception 'invalid skin'; end if;
  if p_base_color !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'invalid color'; end if;
  if p_social_url is not null and
     (length(p_social_url) > 2048 or p_social_url !~* '^https?://') then
    raise exception 'social link must be an http or https URL';
  end if;
  if p_gradient_item is not null and not exists (
    select 1 from public.player_shop_items u
    join public.shop_items i using (item_id)
    where u.user_id = v_uid and i.item_id = p_gradient_item and i.item_type = 'gradient'
  ) then raise exception 'gradient is not owned'; end if;
  if p_effect_item is not null and not exists (
    select 1 from public.player_shop_items u
    join public.shop_items i using (item_id)
    where u.user_id = v_uid and i.item_id = p_effect_item and i.item_type = 'effect'
  ) then raise exception 'profile effect is not owned'; end if;
  if p_ship_item is not null and not exists (
    select 1 from public.player_shop_items u
    join public.shop_items i using (item_id)
    where u.user_id = v_uid and i.item_id = p_ship_item and i.item_type = 'ship'
  ) then raise exception 'ship is not owned'; end if;
  if p_trail_item is not null and not exists (
    select 1 from public.player_shop_items u
    join public.shop_items i using (item_id)
    where u.user_id = v_uid and i.item_id = p_trail_item and i.item_type = 'trail'
  ) then raise exception 'trail is not owned'; end if;

  update public.player_profiles set
    username = v_username,
    skin = p_skin,
    base_color = upper(p_base_color),
    social_url = nullif(btrim(coalesce(p_social_url, '')), ''),
    is_public = coalesce(p_is_public, false),
    gradient_item = p_gradient_item,
    effect_item = p_effect_item,
    ship_item = p_ship_item,
    trail_item = p_trail_item,
    updated_at = now()
  where user_id = v_uid;
  if not found then raise exception 'player profile missing'; end if;
  return public.get_my_player_data();
end;
$$;

create or replace function public.get_public_player_profile(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when p.is_public or p.user_id = auth.uid() then jsonb_build_object(
    'user_id', p.user_id,
    'username', p.username,
    'skin', p.skin,
    'base_color', p.base_color,
    'gradient', gi.item_data,
    'effect', ei.item_data,
    'ship', si.item_data,
    'trail', ti.item_data,
    'social_url', p.social_url,
    'online', p.last_seen_at > now() - interval '90 seconds',
    'progress', coalesce((select sum(l.best_percent) from public.leaderboard l
      where l.user_id = p.user_id and l.level_key <> 'all' and l.verified), 0),
    'rank', (select count(*) + 1 from public.leaderboard r
      where r.level_key = 'all' and r.verified and r.best_percent > coalesce(
        (select own.best_percent from public.leaderboard own
         where own.user_id = p.user_id and own.level_key = 'all' and own.verified), -1)),
    'orbs', coalesce((select w.balance from public.orb_wallets w where w.user_id = p.user_id), 0),
    'badges', coalesce((select jsonb_agg(jsonb_build_object(
      'id', a.achievement_id, 'title', c.title, 'badge', c.badge
    ) order by a.awarded_at) from public.player_achievements a
      join public.achievement_catalog c using (achievement_id)
      where a.user_id = p.user_id and a.verified), '[]'::jsonb)
  ) else null end
  from public.player_profiles p
  left join public.shop_items gi on gi.item_id = p.gradient_item
  left join public.shop_items ei on ei.item_id = p.effect_item
  left join public.shop_items si on si.item_id = p.ship_item and si.item_type = 'ship'
  left join public.shop_items ti on ti.item_id = p.trail_item and ti.item_type = 'trail'
  where p.user_id = p_user_id;
$$;

create or replace function public.search_public_player_profiles(p_query text, p_limit integer default 20)
returns table (
  user_id uuid, username text, skin text, base_color text, social_url text,
  online boolean, progress bigint, rank bigint, orbs bigint, badges jsonb
)
language sql
stable
security definer
set search_path = public
as $$
  select p.user_id, p.username, p.skin, p.base_color, p.social_url,
    p.last_seen_at > now() - interval '90 seconds',
    coalesce((select sum(l.best_percent) from public.leaderboard l
      where l.user_id = p.user_id and l.level_key <> 'all' and l.verified), 0),
    (select count(*) + 1 from public.leaderboard r where r.level_key = 'all' and r.verified
      and r.best_percent > coalesce((select own.best_percent from public.leaderboard own
        where own.user_id = p.user_id and own.level_key = 'all' and own.verified), -1)),
    coalesce((select w.balance from public.orb_wallets w where w.user_id = p.user_id), 0),
    coalesce((select jsonb_agg(jsonb_build_object(
      'id', a.achievement_id, 'title', c.title, 'badge', c.badge
    ) order by a.awarded_at) from public.player_achievements a
      join public.achievement_catalog c using (achievement_id)
      where a.user_id = p.user_id and a.verified), '[]'::jsonb)
  from public.player_profiles p
  where p.is_public
    and length(btrim(coalesce(p_query, ''))) between 2 and 32
    and strpos(lower(p.username), lower(btrim(p_query))) > 0
  order by p.username
  limit least(greatest(coalesce(p_limit, 20), 1), 25);
$$;

create or replace function public.get_my_friends()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'friends', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', p.user_id, 'username', p.username,
        'online', p.last_seen_at > now() - interval '90 seconds'
      ) order by p.username)
      from public.player_friends f
      join public.player_profiles p
        on p.user_id = case when f.user_low = auth.uid() then f.user_high else f.user_low end
      where f.user_low = auth.uid() or f.user_high = auth.uid()
    ), '[]'::jsonb),
    'incoming', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', p.user_id, 'username', p.username, 'created_at', r.created_at
      ) order by r.created_at)
      from public.friend_requests r
      join public.player_profiles p on p.user_id = r.requester_id
      where r.recipient_id = auth.uid()
    ), '[]'::jsonb),
    'outgoing', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', p.user_id, 'username', p.username, 'created_at', r.created_at
      ) order by r.created_at)
      from public.friend_requests r
      join public.player_profiles p on p.user_id = r.recipient_id
      where r.requester_id = auth.uid()
    ), '[]'::jsonb)
  )
  where auth.uid() is not null;
$$;

create or replace function public.send_friend_request(p_recipient_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_recipient_id is null or p_recipient_id = v_uid then
    raise exception 'you cannot friend yourself';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(
    least(v_uid, p_recipient_id)::text || ':' || greatest(v_uid, p_recipient_id)::text, 0
  ));
  if not exists (
    select 1 from public.player_profiles
    where user_id = p_recipient_id and is_public
  ) then raise exception 'player profile is private or unavailable'; end if;
  if exists (
    select 1 from public.player_friends
    where user_low = least(v_uid, p_recipient_id)
      and user_high = greatest(v_uid, p_recipient_id)
  ) then raise exception 'already friends'; end if;
  if exists (
    select 1 from public.friend_requests
    where requester_id = p_recipient_id and recipient_id = v_uid
  ) then raise exception 'this player already sent you a request'; end if;
  if (select count(*) from public.friend_requests where requester_id = v_uid) >= 50 then
    raise exception 'too many pending friend requests';
  end if;
  insert into public.friend_requests (requester_id, recipient_id)
    values (v_uid, p_recipient_id);
end;
$$;

create or replace function public.respond_friend_request(p_requester_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_request public.friend_requests;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_accept is null then raise exception 'invalid friend request response'; end if;
  perform pg_advisory_xact_lock(hashtextextended(
    least(v_uid, p_requester_id)::text || ':' || greatest(v_uid, p_requester_id)::text, 0
  ));
  delete from public.friend_requests
  where requester_id = p_requester_id and recipient_id = v_uid
  returning * into v_request;
  if not found then raise exception 'friend request not found'; end if;
  if p_accept then
    insert into public.player_friends (user_low, user_high)
      values (least(v_uid, p_requester_id), greatest(v_uid, p_requester_id))
      on conflict do nothing;
  end if;
end;
$$;

create or replace function public.cancel_friend_request(p_recipient_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  perform pg_advisory_xact_lock(hashtextextended(
    least(auth.uid(), p_recipient_id)::text || ':' || greatest(auth.uid(), p_recipient_id)::text, 0
  ));
  delete from public.friend_requests
  where requester_id = auth.uid() and recipient_id = p_recipient_id;
  if not found then raise exception 'friend request not found'; end if;
end;
$$;

create or replace function public.remove_friend(p_friend_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  perform pg_advisory_xact_lock(hashtextextended(
    least(auth.uid(), p_friend_id)::text || ':' || greatest(auth.uid(), p_friend_id)::text, 0
  ));
  delete from public.player_friends
  where user_low = least(auth.uid(), p_friend_id)
    and user_high = greatest(auth.uid(), p_friend_id);
  if not found then raise exception 'friend not found'; end if;
end;
$$;

create or replace function public.heartbeat_player()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  update public.player_profiles set last_seen_at = now()
  where user_id = auth.uid() and last_seen_at < now() - interval '20 seconds';
end;
$$;

create or replace function public.get_shop_items()
returns setof jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'item_id', item_id, 'title', title, 'item_type', item_type, 'price', price, 'item_data', item_data
  )
  from public.shop_items where active order by price, item_id;
$$;

create or replace function public.get_orb_packages()
returns setof jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'package_id', package_id, 'orb_amount', orb_amount,
    'price_minor', price_minor, 'currency', currency
  )
  from public.orb_packages where active order by orb_amount;
$$;

create or replace function public.purchase_shop_item(p_item_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_item public.shop_items;
  v_balance bigint;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_item_id is null or length(p_item_id) > 64 then
    return jsonb_build_object('ok', false, 'message', 'Item unavailable');
  end if;
  select * into v_item from public.shop_items
    where item_id = p_item_id and active for share;
  if not found then return jsonb_build_object('ok', false, 'message', 'Item unavailable'); end if;
  if exists (select 1 from public.player_shop_items where user_id = v_uid and item_id = p_item_id) then
    return jsonb_build_object('ok', false, 'message', 'Already owned');
  end if;
  select balance into v_balance from public.orb_wallets where user_id = v_uid for update;
  if v_balance is null or v_balance < v_item.price then
    return jsonb_build_object('ok', false, 'message', 'Not enough orbs');
  end if;
  update public.orb_wallets set balance = balance - v_item.price, updated_at = now()
    where user_id = v_uid returning balance into v_balance;
  insert into public.player_shop_items (user_id, item_id) values (v_uid, v_item.item_id);
  insert into public.orb_transactions (user_id, amount, reason, reference)
    values (v_uid, -v_item.price, 'shop_purchase', v_item.item_id || ':' || gen_random_uuid());
  return jsonb_build_object('ok', true, 'balance', v_balance, 'message', 'Purchased');
end;
$$;

create or replace function public.redeem_promo_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_hash bytea;
  v_promo public.promo_codes;
  v_balance bigint;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if length(coalesce(p_code, '')) > 40 or p_code !~* '^[A-Z0-9-]{8,40}$' then
    return jsonb_build_object('ok', false, 'message', 'Invalid or already redeemed');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':promo', 0));
  if (select count(*) from public.promo_attempts
      where user_id = v_uid and attempted_at > now() - interval '15 minutes') >= 8 then
    return jsonb_build_object('ok', false, 'message', 'Too many attempts; try again later');
  end if;
  insert into public.promo_attempts (user_id) values (v_uid);
  v_hash := extensions.digest(upper(btrim(p_code)), 'sha256');
  select * into v_promo from public.promo_codes
    where code_hash = v_hash and active and use_count < max_uses
      and (expires_at is null or expires_at > now())
    for update;
  if not found or exists (
    select 1 from public.promo_redemptions where code_hash = v_hash and user_id = v_uid
  ) then
    return jsonb_build_object('ok', false, 'message', 'Invalid or already redeemed');
  end if;
  update public.promo_codes set use_count = use_count + 1 where code_hash = v_hash;
  insert into public.promo_redemptions (code_hash, user_id) values (v_hash, v_uid);
  update public.orb_wallets set balance = balance + v_promo.orb_amount, updated_at = now()
    where user_id = v_uid returning balance into v_balance;
  insert into public.orb_transactions (user_id, amount, reason, reference)
    values (v_uid, v_promo.orb_amount, 'promo_redemption', encode(v_hash, 'hex') || ':' || v_uid::text);
  return jsonb_build_object('ok', true, 'balance', v_balance, 'message', 'Promo code redeemed');
end;
$$;

create or replace function public.publish_community_level(p_name text, p_level_data jsonb, p_level_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_count integer;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if length(v_name) not between 1 and 40 then raise exception 'level name must be 1-40 characters'; end if;
  if not public.is_valid_level_objects(p_level_data) then
    raise exception 'invalid or oversized level data';
  end if;
  v_count := jsonb_array_length(p_level_data);

  if p_level_id is null then
    perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':publish', 0));
    if (select count(*) from public.community_levels
        where author_id = v_uid and created_at > now() - interval '1 hour') >= 3 then
      raise exception 'upload limit reached; try again later';
    end if;
    insert into public.community_levels (author_id, name, level_data, object_count)
      values (v_uid, v_name, p_level_data, v_count) returning level_id into v_id;
  else
    update public.community_levels set name = v_name, level_data = p_level_data,
      object_count = v_count, updated_at = now()
    where level_id = p_level_id and author_id = v_uid returning level_id into v_id;
    if v_id is null then raise exception 'level not found or not owned'; end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.search_community_levels(p_query text default '', p_limit integer default 20)
returns table(level_id uuid, name text, author text, object_count integer, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select l.level_id, l.name, case when p.is_public then p.username else 'Player' end,
    l.object_count, l.created_at
  from public.community_levels l join public.player_profiles p on p.user_id = l.author_id
  where l.status = 'published'
    and length(coalesce(p_query, '')) <= 40
    and (btrim(coalesce(p_query, '')) = '' or strpos(lower(l.name), lower(btrim(p_query))) > 0)
  order by l.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 25);
$$;

create or replace function public.get_community_level(p_level_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'level_id', l.level_id, 'name', l.name,
    'author', case when p.is_public then p.username else 'Player' end,
    'objs', l.level_data, 'object_count', l.object_count
  )
  from public.community_levels l
  join public.player_profiles p on p.user_id = l.author_id
  where l.level_id = p_level_id and l.status = 'published';
$$;

create or replace function public.report_community_level(p_level_id uuid, p_reason text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if p_reason not in ('spam', 'abuse', 'unsafe', 'other') then raise exception 'invalid report reason'; end if;
  insert into public.community_level_reports (level_id, reporter_id, reason)
    select p_level_id, auth.uid(), p_reason
    where exists (select 1 from public.community_levels
      where level_id = p_level_id and status = 'published')
  on conflict (level_id, reporter_id) do nothing;
  return found;
end;
$$;

create or replace function public.is_community_moderator()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and exists (
    select 1 from public.community_moderators where user_id = auth.uid()
  );
$$;

create or replace function public.submit_bug_report(
  p_category text, p_title text, p_details text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_title text := btrim(coalesce(p_title, ''));
  v_details text := btrim(coalesce(p_details, ''));
  v_report_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_category is null or p_category not in ('gameplay', 'editor', 'account', 'interface', 'other') then
    raise exception 'invalid bug report category';
  end if;
  if length(v_title) not between 4 and 100 then
    raise exception 'title must be 4-100 characters';
  end if;
  if length(v_details) not between 20 and 4000 then
    raise exception 'details must be 20-4000 characters';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':bug-report', 0));
  if (select count(*) from public.bug_reports
      where reporter_id = v_uid and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'report limit reached; try again later';
  end if;

  insert into public.bug_reports (reporter_id, category, title, details)
  values (v_uid, p_category, v_title, v_details)
  returning report_id into v_report_id;
  return v_report_id;
end;
$$;

create or replace function public.get_bug_report_queue()
returns setof jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.community_moderators where user_id = auth.uid()
  ) then
    raise exception 'admin access required';
  end if;

  return query
    select jsonb_build_object(
      'report_id', r.report_id,
      'category', r.category,
      'title', r.title,
      'details', r.details,
      'reporter', case when p.is_public then p.username else 'Player' end,
      'created_at', r.created_at
    )
    from public.bug_reports r
    join public.player_profiles p on p.user_id = r.reporter_id
    where r.status = 'open'
    order by r.created_at asc
    limit 100;
end;
$$;

create or replace function public.resolve_bug_report(p_report_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.community_moderators where user_id = auth.uid()
  ) then
    raise exception 'admin access required';
  end if;
  update public.bug_reports
     set status = 'resolved', resolved_at = now(), resolved_by = auth.uid()
   where report_id = p_report_id and status = 'open';
  return found;
end;
$$;

create or replace function public.create_admin_promo_code(
  p_orb_amount bigint, p_max_uses integer default 1, p_expires_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code text;
  v_hash bytea;
begin
  if auth.uid() is null or not exists (
    select 1 from public.community_moderators where user_id = auth.uid()
  ) then
    raise exception 'admin access required';
  end if;
  if p_orb_amount is null or p_orb_amount not between 1 and 1000000 then
    raise exception 'orb amount must be 1-1000000';
  end if;
  if p_max_uses is null or p_max_uses not between 1 and 1000000 then
    raise exception 'max uses must be 1-1000000';
  end if;
  if p_expires_at is not null and p_expires_at <= now() then
    raise exception 'expiry must be in the future';
  end if;

  loop
    v_code := upper(encode(extensions.gen_random_bytes(16), 'hex'));
    v_hash := extensions.digest(v_code, 'sha256');
    insert into public.promo_codes (
      code_hash, orb_amount, max_uses, expires_at, created_by
    )
    values (v_hash, p_orb_amount, p_max_uses, p_expires_at, auth.uid())
    on conflict (code_hash) do nothing;
    exit when found;
  end loop;

  return jsonb_build_object(
    'code', v_code,
    'orb_amount', p_orb_amount,
    'max_uses', p_max_uses,
    'expires_at', p_expires_at
  );
end;
$$;

create or replace function public.get_community_moderation_queue()
returns setof jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.community_moderators where user_id = auth.uid()
  ) then
    raise exception 'moderator access required';
  end if;

  return query
    select jsonb_build_object(
      'level_id', l.level_id,
      'name', l.name,
      'author', case when p.is_public then p.username else 'Player' end,
      'status', l.status,
      'object_count', l.object_count,
      'reports', coalesce(jsonb_agg(jsonb_build_object(
        'reason', r.reason, 'created_at', r.created_at
      ) order by r.created_at) filter (where r.level_id is not null), '[]'::jsonb)
    )
    from public.community_levels l
    join public.player_profiles p on p.user_id = l.author_id
    left join public.community_level_reports r
      on r.level_id = l.level_id and r.resolved_at is null
    where r.level_id is not null or l.status = 'hidden'
    group by l.level_id, p.username, p.is_public
    order by min(r.created_at) nulls last
    limit 50;
end;
$$;

create or replace function public.moderate_community_level(p_level_id uuid, p_action text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (
    select 1 from public.community_moderators where user_id = v_uid
  ) then
    raise exception 'moderator access required';
  end if;
  if p_action is null or p_action not in ('hide', 'restore') then
    raise exception 'invalid moderation action';
  end if;

  update public.community_levels
    set status = case when p_action = 'hide' then 'hidden' else 'published' end,
        updated_at = now()
    where level_id = p_level_id;
  if not found then raise exception 'level not found'; end if;

  update public.community_level_reports
    set resolved_at = now(), resolved_by = v_uid
    where level_id = p_level_id and resolved_at is null;
  return true;
end;
$$;

-- Payment fulfillment is intentionally service-role-only. Never credit orbs from the browser.
create or replace function public.grant_paid_orbs(
  p_user_id uuid, p_amount bigint, p_payment_reference text
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance bigint;
begin
  if p_user_id is null or p_amount not between 1 and 1000000
     or p_payment_reference is null or length(p_payment_reference) > 200 then
    raise exception 'invalid payment credit';
  end if;
  if exists (select 1 from public.orb_transactions
      where reason = 'paid_purchase' and reference = p_payment_reference) then
    select balance into v_balance from public.orb_wallets where user_id = p_user_id;
    return v_balance;
  end if;
  update public.orb_wallets set balance = balance + p_amount, updated_at = now()
    where user_id = p_user_id returning balance into v_balance;
  if v_balance is null then raise exception 'wallet not found'; end if;
  insert into public.orb_transactions (user_id, amount, reason, reference)
    values (p_user_id, p_amount, 'paid_purchase', p_payment_reference);
  return v_balance;
end;
$$;

revoke all on function public.initialize_player_account() from public, anon, authenticated;
revoke all on function public.get_my_player_data() from public, anon;
revoke all on function public.save_player_snapshot(jsonb) from public, anon;
revoke all on function public.is_valid_level_objects(jsonb) from public, anon, authenticated;
revoke all on function public.get_achievements() from public, anon;
revoke all on function public.set_player_profile(text, text, text, text, boolean, text, text, text, text)
  from public, anon;
revoke all on function public.get_public_player_profile(uuid) from public;
revoke all on function public.search_public_player_profiles(text, integer) from public, anon;
revoke all on function public.get_my_friends() from public, anon;
revoke all on function public.send_friend_request(uuid) from public, anon;
revoke all on function public.respond_friend_request(uuid, boolean) from public, anon;
revoke all on function public.cancel_friend_request(uuid) from public, anon;
revoke all on function public.remove_friend(uuid) from public, anon;
revoke all on function public.heartbeat_player() from public, anon;
revoke all on function public.get_shop_items() from public;
revoke all on function public.get_orb_packages() from public;
revoke all on function public.purchase_shop_item(text) from public, anon;
revoke all on function public.redeem_promo_code(text) from public, anon;
revoke all on function public.publish_community_level(text, jsonb, uuid) from public, anon;
revoke all on function public.search_community_levels(text, integer) from public;
revoke all on function public.get_community_level(uuid) from public;
revoke all on function public.report_community_level(uuid, text) from public, anon;
revoke all on function public.is_community_moderator() from public, anon;
revoke all on function public.submit_bug_report(text, text, text) from public, anon;
revoke all on function public.get_bug_report_queue() from public, anon;
revoke all on function public.resolve_bug_report(uuid) from public, anon;
revoke all on function public.create_admin_promo_code(bigint, integer, timestamptz)
  from public, anon;
revoke all on function public.get_community_moderation_queue() from public, anon;
revoke all on function public.moderate_community_level(uuid, text) from public, anon;
revoke all on function public.grant_paid_orbs(uuid, bigint, text) from public, anon, authenticated;

grant execute on function public.get_my_player_data() to authenticated;
grant execute on function public.save_player_snapshot(jsonb) to authenticated;
grant execute on function public.get_achievements() to authenticated;
grant execute on function public.set_player_profile(text, text, text, text, boolean, text, text, text, text)
  to authenticated;
grant execute on function public.get_public_player_profile(uuid) to anon, authenticated;
grant execute on function public.search_public_player_profiles(text, integer) to authenticated;
grant execute on function public.get_my_friends() to authenticated;
grant execute on function public.send_friend_request(uuid) to authenticated;
grant execute on function public.respond_friend_request(uuid, boolean) to authenticated;
grant execute on function public.cancel_friend_request(uuid) to authenticated;
grant execute on function public.remove_friend(uuid) to authenticated;
grant execute on function public.heartbeat_player() to authenticated;
grant execute on function public.get_shop_items() to anon, authenticated;
grant execute on function public.get_orb_packages() to anon, authenticated;
grant execute on function public.purchase_shop_item(text) to authenticated;
grant execute on function public.redeem_promo_code(text) to authenticated;
grant execute on function public.publish_community_level(text, jsonb, uuid) to authenticated;
grant execute on function public.search_community_levels(text, integer) to anon, authenticated;
grant execute on function public.get_community_level(uuid) to anon, authenticated;
grant execute on function public.report_community_level(uuid, text) to authenticated;
grant execute on function public.is_community_moderator() to authenticated;
grant execute on function public.submit_bug_report(text, text, text) to authenticated;
grant execute on function public.get_bug_report_queue() to authenticated;
grant execute on function public.resolve_bug_report(uuid) to authenticated;
grant execute on function public.create_admin_promo_code(bigint, integer, timestamptz)
  to authenticated;
grant execute on function public.get_community_moderation_queue() to authenticated;
grant execute on function public.moderate_community_level(uuid, text) to authenticated;
grant execute on function public.grant_paid_orbs(uuid, bigint, text) to service_role;

-- Shareable run clips: ghost recordings others can race against via ?clip=<id>
create table if not exists public.clips (
  id uuid primary key default gen_random_uuid(),
  level_key text not null,
  name text not null default 'Player',
  ghost jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.clips enable row level security;
drop policy if exists "clips are publicly readable" on public.clips;
create policy "clips are publicly readable" on public.clips for select using (true);
drop policy if exists "clips can be inserted by anyone" on public.clips;
create policy "clips can be inserted by anyone" on public.clips
  for insert with check (octet_length(ghost::text) < 800000);
grant select, insert on public.clips to anon, authenticated;

-- Push notification subscriptions (one row per browser endpoint)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  keys jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subs_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
drop policy if exists "users manage own subscriptions" on public.push_subscriptions;
create policy "users manage own subscriptions" on public.push_subscriptions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update, delete on public.push_subscriptions to authenticated;
