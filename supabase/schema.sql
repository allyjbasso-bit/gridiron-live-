-- Gridiron Live — Supabase schema
-- Run this in the Supabase SQL editor (Dashboard > SQL Editor > New query).
-- RLS is enabled on every table. Broadcast data is publicly readable
-- (the broadcast page is anonymous), while writes go through the
-- service-role key on the server only. Never expose the service key.

-- -------------------------------------------------------------------
-- broadcasts: one row per broadcast session / show
-- -------------------------------------------------------------------
create table if not exists public.broadcasts (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'Gridiron Live',
  sport text not null default 'nfl',
  status text not null default 'off_air'
    check (status in ('off_air', 'live', 'paused')),
  current_game_id text,
  scene_override text,
  personality text not null default 'max'
    check (personality in ('max', 'dana')),
  tts_muted boolean not null default false,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- -------------------------------------------------------------------
-- games: one row per game being tracked (simulated or licensed feed)
-- -------------------------------------------------------------------
create table if not exists public.games (
  id text primary key,
  sport text not null default 'nfl',
  week integer not null default 1,
  home_team_id text not null,
  home_team_name text not null,
  home_team_abbr text not null,
  away_team_id text not null,
  away_team_name text not null,
  away_team_abbr text not null,
  home_score integer not null default 0,
  away_score integer not null default 0,
  quarter integer not null default 1,
  clock_seconds integer not null default 900,
  phase text not null default 'pregame'
    check (phase in ('pregame', 'live', 'halftime', 'postgame')),
  possession_team_id text,
  down integer not null default 1,
  distance integer not null default 10,
  yard_line integer not null default 25,
  snapshot_id text not null default '',
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- -------------------------------------------------------------------
-- plays: the play-by-play log. One row per play, append-only.
-- -------------------------------------------------------------------
create table if not exists public.plays (
  id text primary key,
  game_id text not null references public.games (id) on delete cascade,
  sequence integer not null,
  quarter integer not null,
  clock_seconds integer not null,
  down integer not null,
  distance integer not null,
  yard_line integer not null,
  possession_team_id text not null,
  type text not null,
  description text not null,
  yards integer not null default 0,
  home_score integer not null,
  away_score integer not null,
  player_ids text[] not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists plays_game_sequence_idx
  on public.plays (game_id, sequence);

-- -------------------------------------------------------------------
-- commentary_log: every AI line, tied to the snapshot it came from.
-- This is the audit trail for the anti-hallucination guarantee.
-- -------------------------------------------------------------------
create table if not exists public.commentary_log (
  id uuid primary key default gen_random_uuid(),
  game_id text not null references public.games (id) on delete cascade,
  snapshot_id text not null,
  personality text not null check (personality in ('max', 'dana')),
  scene text,
  text text not null,
  facts_used jsonb not null default '[]'::jsonb,
  generated_by text not null default 'openai'
    check (generated_by in ('openai', 'template')),
  created_at timestamptz not null default now()
);

create index if not exists commentary_game_snapshot_idx
  on public.commentary_log (game_id, snapshot_id);

-- -------------------------------------------------------------------
-- players: rosters. Simulated players use fictional names only.
-- Never store real player statistics that were not supplied by a
-- licensed data provider.
-- -------------------------------------------------------------------
create table if not exists public.players (
  id text primary key,
  game_id text not null references public.games (id) on delete cascade,
  team_id text not null,
  name text not null,
  position text not null,
  number integer not null,
  stats jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists players_game_team_idx
  on public.players (game_id, team_id);

-- -------------------------------------------------------------------
-- team_stats: per-game team totals, updated as plays land.
-- -------------------------------------------------------------------
create table if not exists public.team_stats (
  id uuid primary key default gen_random_uuid(),
  game_id text not null references public.games (id) on delete cascade,
  team_id text not null,
  total_yards integer not null default 0,
  passing_yards integer not null default 0,
  rushing_yards integer not null default 0,
  first_downs integer not null default 0,
  turnovers integer not null default 0,
  third_down_made integer not null default 0,
  third_down_attempts integer not null default 0,
  time_of_possession_seconds integer not null default 0,
  penalties integer not null default 0,
  penalty_yards integer not null default 0,
  updated_at timestamptz not null default now(),
  unique (game_id, team_id)
);

-- -------------------------------------------------------------------
-- Row Level Security
-- -------------------------------------------------------------------
alter table public.broadcasts enable row level security;
alter table public.games enable row level security;
alter table public.plays enable row level security;
alter table public.commentary_log enable row level security;
alter table public.players enable row level security;
alter table public.team_stats enable row level security;

-- Public (anonymous) read access — the broadcast page has no login.
create policy "Public read broadcasts" on public.broadcasts
  for select using (true);
create policy "Public read games" on public.games
  for select using (true);
create policy "Public read plays" on public.plays
  for select using (true);
create policy "Public read commentary" on public.commentary_log
  for select using (true);
create policy "Public read players" on public.players
  for select using (true);
create policy "Public read team stats" on public.team_stats
  for select using (true);

-- Writes are done server-side with the service-role key, which bypasses
-- RLS. No insert/update/delete policies are granted to anon or
-- authenticated users, so the public API surface is read-only.

-- -------------------------------------------------------------------
-- Realtime: let the broadcast page subscribe to new plays instantly.
-- (Dashboard > Database > Replication also needs `plays` enabled.)
-- -------------------------------------------------------------------
alter publication supabase_realtime add table public.plays;
alter publication supabase_realtime add table public.games;
alter publication supabase_realtime add table public.commentary_log;
