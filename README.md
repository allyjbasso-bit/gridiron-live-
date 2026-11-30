# Gridiron Live — AI Sports Network

A fully automated AI-powered sports broadcasting web application. It looks and
behaves like a professional sports television broadcast: a full-screen 16:9
stage with a live scoreboard, play-by-play, team stats, player cards, a
league-wide scores ticker, pregame analysis, halftime reports, postgame
summaries and AI-generated commentary from two announcer personalities —
with text-to-speech voices.

It starts with **NFL football and real live data from ESPN's public feed**
(free, unofficial — see "ESPN live adapter" below), with the simulated
engine as an automatic fallback when ESPN is unreachable or no games are
scheduled. The architecture is built to expand to NBA, MLB, NHL and
college sports, and to swap the ESPN feed for a licensed live-data feed
without touching the UI.

> **Anti-hallucination guarantee:** commentary is generated strictly from
> verified game-state JSON. The system prompt forbids inventing scores,
> plays, statistics or player information, every line is stored with the
> snapshot id it was generated from, and the broadcast always shows an
> **AI-GENERATED COMMENTARY** disclosure badge.

> **Simulated players are fictional.** Team names are real; every player
> name in the simulation is generated, and no real person's statistics are
> ever shown.

---

## Architecture

```
┌──────────────────────────────────────────────────────────────┐
│  Browser / OBS                                               │
│  /broadcast  (16:9 stage, no nav, no admin controls)        │
│  /admin      (control room: start/stop, game, scene, voices)│
│  /           (landing page)                                  │
└──────────────┬───────────────────────────────┬───────────────┘
               │ poll /api/game (5s)          │ Supabase Realtime
               ▼                               ▼
┌──────────────────────────────────────────────────────────────┐
│  Next.js 14 App Router (Vercel)                              │
│  /api/game        simulated engine tick + broadcast status   │
│  /api/commentary   OpenAI, grounded on game-state facts only │
│  /api/tts          ElevenLabs proxy (key stays server-side)  │
│  /api/health       liveness + integration status             │
│  /api/programming  Always On (24/7) schedule + Top Plays     │
└──────────────┬───────────────────────────────┬───────────────┘
               │                               │
     src/lib/sim/* (NFL engine)     src/lib/data-provider.ts
     deterministic, seeded RNG      (swap point for Sportradar /
     32 teams, fictional rosters    Stats Perform — same interface)
               │
               ▼
        Supabase Postgres + Realtime
        (broadcasts, games, plays, commentary_log, players, team_stats)
```

**Key modules**

| Path | Purpose |
| --- | --- |
| `src/lib/types.ts` | Shared types: `Team`, `Player`, `GameState`, `PlayEvent`, `BroadcastScene`, `Personality` |
| `src/lib/sim/nfl.ts` | Deterministic NFL engine: clock, quarters, drives, scoring, stats, phases |
| `src/lib/sim/schedule.ts` | Weekly schedule + automatic game selection by watchability |
| `src/lib/data-provider.ts` | `SportsDataProvider` interface, `EspnProvider` (default), `SimulatedProvider`, licensed-provider stub, `resolveActiveProvider()` fallback |
| `src/lib/espn.ts` | ESPN unofficial feed: scoreboard + summary + play-by-play mapping, server-side caching, league URL patterns |
| `src/lib/personalities.ts` | Max Sterling (energetic play-by-play) and Dana Reyes (calm analyst) |
| `src/lib/broadcast-state.ts` | Scene state machine, auto-rotation, reconnection backoff |
| `src/lib/music.ts` | Royalty-free background music config + ducking player |
| `src/hooks/useBroadcast.ts` | Polling + Realtime subscription + exponential-backoff reconnect |
| `src/components/*` | Scorebug, Scoreboard, PlayByPlay, TeamStats, PlayerCard, Ticker, PregamePanel, HalftimeReport, PostgameSummary, CommentaryBar, BroadcastStage |

**Broadcast flow:** the broadcast page polls `/api/game?tick=1` every 5 seconds.
With the simulator each poll advances one play; with ESPN each poll
refreshes the live game state (scoreboard cached 30s, game detail 15s).
Scenes rotate automatically by game phase (`pregame → live → halftime → postgame`) and, while live, cycle
scoreboard → play-by-play → stats → players every 4 plays. On scoring plays,
turnovers and every 6th play, the page calls `/api/commentary`, then
`/api/tts` to speak the line while the music bed ducks.

---

## Setup

### Prerequisites

- Node.js 18.17+ (20 LTS recommended)
- A Supabase project (free tier works)
- Optional: OpenAI API key, ElevenLabs API key

### 1. Install

```bash
cd sports-broadcast
npm install
```

### 2. Environment

```bash
cp .env.example .env.local
```

Fill in the values (see the table below). The app runs fully without
OpenAI / ElevenLabs / Supabase keys — commentary falls back to a grounded
template, TTS is skipped, and Realtime is skipped (polling continues).

### 3. Database

In the Supabase dashboard: **SQL Editor → New query**, paste the contents
of `supabase/schema.sql`, run it. It creates `broadcasts`, `games`,
`plays`, `commentary_log`, `players`, `team_stats`, enables RLS with
public read-only policies, adds indexes, and enables Realtime on
`plays`, `games` and `commentary_log`.

### 4. Run

```bash
npm run dev
```

- Landing page: http://localhost:3000
- Broadcast (OBS view): http://localhost:3000/broadcast
- Admin dashboard: http://localhost:3000/admin
- Health: http://localhost:3000/api/health

### 5. Typecheck / build

```bash
npm run typecheck   # tsc --noEmit
npm run build       # production build
npm start           # serve the production build
```

---

## Environment variables

| Variable | Required | Where it is used |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | For Realtime | Browser Supabase client |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | For Realtime | Browser Supabase client (safe to expose) |
| `SUPABASE_SERVICE_ROLE_KEY` | For writes | Server only — never expose |
| `OPENAI_API_KEY` | No (template fallback) | `/api/commentary`, server only |
| `ELEVENLABS_API_KEY` | No (TTS skipped) | `/api/tts`, server only |
| `ELEVENLABS_VOICE_MAX` | No | Max Sterling voice id |
| `ELEVENLABS_VOICE_DANA` | No | Dana Reyes voice id |
| `SPORTS_API_KEY` | No | Licensed provider (when implemented) |
| `SPORTS_API_PROVIDER` | No | `espn` (default) \| `sim` \| `sportradar` \| `statsperform` |
| `ESPN_POLL_SECONDS` | No | Min seconds between ESPN scoreboard refetches (default 30; do not go below 10) |
| `ESPN_USER_AGENT` | No | Browser User-Agent sent to ESPN (a bot string gets a 403) |
| `NEXT_PUBLIC_BROADCAST_URL` | No | Public broadcast URL for reference |

**API keys stay server-side.** Only the two `NEXT_PUBLIC_SUPABASE_*`
values are ever sent to the browser. OpenAI and ElevenLabs keys are read
exclusively inside API routes. The TTS route is a proxy: the browser posts
text and receives audio, never the key.

---

## Deploying to Vercel

```bash
npm i -g vercel   # if needed
vercel            # link the project, then:
vercel --prod
```

Or import the repository in the Vercel dashboard. Then set the environment
variables from `.env.example` in **Project → Settings → Environment
Variables** (Production + Preview), and redeploy.

Notes:

- The simulated engine keeps state in memory per serverless instance.
  That is fine for a demo. For production, persist `GameState` rows to
  Supabase and advance ticks from a Vercel Cron Job hitting
  `/api/game` (see `supabase/schema.sql` — the tables are ready).
- `NEXT_PUBLIC_BROADCAST_URL` should be set to your deployed
  `https://<project>.vercel.app/broadcast`.

---

## OBS Studio capture setup

1. In OBS: **Sources → + → Browser**.
2. URL: `https://<your-domain>/broadcast` (or `http://localhost:3000/broadcast`
   for local testing).
3. Width **1920**, Height **1080**. Check **Shutdown source when not
   visible** and **Refresh browser when scene becomes active**.
4. Optional URL parameters:
   - `?game=nfl-w1-g3` — lock to a specific game instead of auto-select.
   - `?scene=scoreboard` — lock a scene instead of auto-rotation.
   - `?mode=247` — Always On (24/7) stream: live games when one is on
     air, Top Plays of the Week loop otherwise. See below.
5. Audio: the broadcast page plays the announcer TTS and the music bed
   through the browser source. In OBS, set the Browser Source's audio to
   **Monitor and Output** if you want it on the stream. Browsers block
   autoplay with sound until user interaction; for unattended capture,
   launch the browser source with autoplay allowed (OBS's built-in
   Chromium allows it by default for browser sources) or click once on
   the page before going live.
6. For YouTube livestreaming, add the OBS output as usual — the 16:9
   stage fills a 1080p canvas with no menus or admin controls visible.

---

## Always On (24/7) mode

`?mode=247` on `/broadcast` turns the broadcast into a self-programming
24/7 stream — the format for running Gridiron Live on YouTube around
the clock. The page polls `GET /api/programming` every 30 seconds and
switches itself:

| Situation | What airs |
| --- | --- |
| A game is live or at halftime | The live game, same as the standard broadcast. After every touchdown or turnover, a **REPLAY** overlay shows the animated recreation of that play for ~12 seconds, then returns to live. |
| No game is live | **TOP PLAYS OF THE WEEK** — the 15 best plays of the week, one at a time, auto-advancing every 20 seconds and looping back to #1, each with its animated recreation and an announcer line. A countdown strip shows time to the next kickoff, and the stream flips to live automatically when a game starts. |

**How Top Plays are ranked** (`src/lib/programming.ts`): every play
from every game of the current week is scored — touchdown 50 + yards,
turnover 40, sack 15, field goal 20, other plays by yards (long gains
count) — and the top 15 are ranked. Only real ESPN plays are ever
shown; the list is cached server-side for 5 minutes, plays from
completed games are cached longer (they can't change), and at most 4
games are fetched at once so the ESPN request rate stays gentle.
Scoreboard reads reuse the adapter's 30s cache — the programming poll
adds no extra scoreboard fetches.

**Real highlight clips — with an animated fallback.** Each Top Play
shows its real ESPN highlight video when ESPN has one: the loop
fetches clips from ESPN's `/videos` endpoint for each game, matches a
clip to the play by the scoring player's name plus a scoring keyword
(`match: 'play'`), and falls back to that game's recap clip
(`match: 'recap'`) when no play clip matches. Clips are labelled on
screen ("REAL HIGHLIGHT • ESPN" / "GAME RECAP • ESPN"). When ESPN
has no clip for a play — not every game has clips — the loop shows
the animated recreation instead, and a failed video load falls back
to the recreation too. Clips expire about 2 days after publish
(ESPN's `timeRestrictions`), so older plays in the week always fall
back to the animation; expired clips are never served. Video credit:
ESPN.

**Stream-safe mode for YouTube.** Real NFL footage must NOT be
re-broadcast to YouTube (Content ID claims): the OBS feed uses
`?mode=247&clips=off`, which forces animated recreations even when
clips exist. The website loop (`?mode=247` alone) plays the real
clips. The API still returns clips in both cases — only the UI
ignores them when `clips=off`.

**Preview the loop on demand.** `?mode=247&show=top-plays` forces the
Top Plays loop even while a game is live — the clips version on
demand, instead of waiting for the next no-game window.

**Putting it on YouTube**

1. Open `https://<your-domain>/broadcast?mode=247&clips=off` as a
   **Browser Source in OBS** (1920×1080, same as the standard setup
   above). The `&clips=off` part is what keeps the YouTube stream
   safe — animations only, no NFL footage re-broadcast. (The plain
   `?mode=247` URL, without `clips=off`, is the website version that
   plays the real clips.)
2. In YouTube Studio: **Go Live → Stream**, copy the stream key into
   OBS (**Settings → Stream → YouTube**), and start streaming.
3. **Something has to feed YouTube continuously.** OBS must keep
   running on a computer that stays on (a spare PC at home) or a cheap
   cloud box (a small VPS running OBS headless, roughly $5–10/month).
   If that machine sleeps or reboots, the stream goes down with it.
4. Your channel needs live streaming enabled (verified account, no
   live-stream restrictions in the last 90 days). Test first as an
   unlisted stream, then go public.

**Honest notes**

- The Top Plays loop only has material once the week's games have
  plays. Early in the week (before Thursday night football) the loop
  is thin; it fills in as games are played.
- The ESPN feed is unofficial and unlicensed (see "ESPN live adapter"
  above). For a monetised YouTube channel, a licensed data feed is the
  correct basis — the provider swap is a one-file change
  (`src/lib/data-provider.ts`).
- The stream's audio is the announcer TTS + music bed, same as the
  standard broadcast. With no ElevenLabs key, TTS is skipped and the
  commentary bar is text-only.

## ESPN live adapter (default — free, unofficial)

`SPORTS_API_PROVIDER=espn` (the default) pulls **real live NFL games**
through ESPN's public, undocumented JSON endpoints — no key, no signup.
`src/lib/espn.ts` implements the `SportsDataProvider` interface against
them, so the whole broadcast (scoreboard, play-by-play, stats, player
cards, commentary) runs on real data with no UI changes.

**Endpoints used**

| Endpoint | What it returns |
| --- | --- |
| `GET https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard` | All of today's games: scores, quarter, clock, status, records |
| `GET https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event={id}` | Box score: team stats, player stats, scoring plays |
| `GET https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/{id}/competitions/{id}/plays` | Play-by-play (paginated; the adapter fetches the first + last page) |

**Polling / caching** — server-side only, one fetch serves all viewers.
The scoreboard is cached for `ESPN_POLL_SECONDS` (default 30s); the
featured game's detail (summary + plays) is cached for 15s. Every
request sends a normal browser `User-Agent` (a bot string gets a 403)
and has an 8s timeout. The broadcast page still polls `/api/game`
every 5s; for ESPN a `?tick=1` is a refresh, not a simulation step.

**Fallback rule** (`resolveActiveProvider()` in `src/lib/data-provider.ts`)

- ESPN unreachable, errors, or returns zero events (offseason / no games
  today) → the simulated engine takes over (`source: 'sim-fallback'`).
- ESPN returns games but none are live right now → the broadcast stays
  on ESPN and shows today's real finals and scheduled games
  (`source: 'espn-live'`). A live game is never fabricated.
- Every `/api/game` and `/api/health` response carries `source`
  (`espn-live` | `sim-fallback` | `licensed-live`) and a human-readable
  `sourceNote` explaining which source is active and why.

**Mapping notes** — scores, clock, quarter, down/distance/yard line,
team stats (total/passing/rushing yards, first downs, turnovers, 3rd
down, time of possession, penalties) and player stats (passing, rushing,
receiving, defensive, kicking) are copied only from fields ESPN actually
returned. Play descriptions are ESPN's own text. The `snapshotId` is a
content hash of score + clock + play count, so it only changes when the
game actually changes. Pregame down/distance defaults to the kickoff
setup (1st & 10 at the 25, away team receiving) — the same neutral
defaults the simulator uses, not live facts.

**Honest risks — read before relying on this**

- These endpoints are **unofficial and undocumented**. ESPN can change,
  rate-limit or remove them at any time, with no notice and no SLA.
- There is **no licence**. This is not a legal basis for a commercial
  broadcast; for anything sold or monetised, use a licensed feed
  (Sportradar / Stats Perform) instead.
- If ESPN changes shape, the adapter fails closed: the broadcast falls
  back to the simulator and says so in `sourceNote`, rather than
  showing invented numbers.

**League expansion** — the URL pattern is `sports/{sport}/{league}` on
the site API and `sports/{sport}/leagues/{league}` on the Core API, so
`basketball/nba`, `baseball/mlb`, `hockey/nhl` and
`football/college-football` follow the same shape. The league table in
`src/lib/espn.ts` (`ESPN_LEAGUES`) documents the pattern; only NFL is
implemented — other leagues are stubs, not fake data.

## Swapping the simulator for a licensed sports data API

1. Implement the `SportsDataProvider` interface in
   `src/lib/data-provider.ts` (see `LicensedProviderStub` for the mapping
   points — Sportradar NFL boxscore + play-by-play endpoints are noted
   there). Map **only** fields the vendor actually returned.
2. Set `SPORTS_API_PROVIDER=sportradar` (or `statsperform`) and
   `SPORTS_API_KEY` in the environment.
3. No component, hook or route changes are needed — everything consumes
   `GameState` / `GameSummary`.

Because the commentary route only receives what the provider returns,
a licensed feed keeps the anti-hallucination guarantee intact.

**Licensing note:** live sports data requires a commercial licence
(Sportradar, Stats Perform, etc.). Do not scrape or use unlicensed feeds.

---

## Adding NBA, MLB, NHL and college sports

The broadcast pipeline is sport-agnostic: two teams, a clock, a phase,
a play log. To add a sport:

1. **Types** (`src/lib/types.ts`): reuse `GameState`/`PlayEvent`; add
   sport-specific play types to the `PlayType` union if needed.
2. **Engine** (`src/lib/sim/`): add `nba.ts` / `mlb.ts` / `nhl.ts`
   following the `nfl.ts` pattern — `createGame`, `tickGame`, seeded
   rosters with fictional players, phase transitions. (Baseball: innings
   instead of quarters; hockey/basketball: periods.)
3. **Schedule** (`src/lib/sim/schedule.ts`): add a per-sport matchup
   builder; the watchability scorer is already sport-neutral.
4. **Provider** (`src/lib/data-provider.ts`): add a `sport` parameter to
   the provider methods or a per-sport provider instance.
5. **UI**: the existing scenes render from `GameState` alone. Add
   sport-specific scenes only where the presentation differs (e.g. a
   baseball diamond or hockey rink graphic).
6. **Database**: the schema already carries a `sport` column on
   `broadcasts` and `games`.

---

## Background music

See `src/lib/music.ts`. No copyrighted music is bundled. The track list
is a set of royalty-free placeholders (Pixabay Music / YouTube Audio
Library). The operator must download each track, confirm its licence on
the source site, place the file under `public/music/`, and set
`enabled: true` on that track. The player ducks the bed to 0.10 volume
while a TTS line is playing and restores it after.

---

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| Broadcast shows “Connecting…” | `/api/game` failing — check `npm run dev` output and `/api/health`. |
| No commentary lines | OpenAI key missing → template fallback should still appear. Check the browser console for `/api/commentary` errors. |
| No announcer audio | ElevenLabs key/voice id missing → TTS is skipped silently. Set `ELEVENLABS_API_KEY` + voice ids. |
| Scores never change | The sim advances one play per `/api/game?tick=1` poll (5s). If polling stops, check the error banner on the broadcast page. |
| Realtime not updating | Supabase keys missing or Realtime not enabled on `plays` — polling still works as the fallback. |
| `next build` fails on fonts | This project uses system font stacks only, so no network font fetch happens at build time. |

---

## Licence

Starter code provided as-is for evaluation and development. You are
responsible for licensing any live sports data, commentary voices and
music you use in production.
