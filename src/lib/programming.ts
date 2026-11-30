import type {
  GameSummary,
  PlayEvent,
  ProgrammingState,
  TopPlay,
} from './types';
import { resolveActiveProvider, type SportsDataProvider } from './data-provider';

/**
 * Always On programming engine — the self-programming schedule for the
 * 24/7 stream (?mode=247 on /broadcast).
 *
 *   - A game is on air (mode 'live') whenever any of today's games is
 *     live or at halftime. The featured game is the most watchable live
 *     game, using the same judgement as EspnProvider's featured pick:
 *     high-scoring and close beats a blowout.
 *   - Otherwise the stream runs the Top Plays of the Week loop
 *     (mode 'top-plays') until the next scheduled kickoff.
 *
 * Everything ranked here is a real ESPN play. The highlight score is
 * computed from the play's type and yards only — nothing is invented,
 * and no play is ever synthesised. When ESPN is unreachable the
 * provider resolution falls back to the simulator, and the Top Plays
 * list is built from simulated plays instead (the response says so in
 * `source` / `sourceNote`, and the UI labels it simulated).
 */

/** Play types that can make the Top Plays list. */
const HIGHLIGHT_TYPES: ReadonlySet<PlayEvent['type']> = new Set([
  'touchdown',
  'turnover',
  'sack',
  'field-goal',
  'pass',
  'run',
]);

/**
 * Highlight score — touchdown 50 + yards, turnover 40, sack 15,
 * field goal 20, any other highlight play by its yards (long gains
 * count). A pick-six maps to 'turnover' in the adapter (the turnover
 * check runs before the touchdown check), so it scores 40 flat.
 */
export function highlightScore(play: PlayEvent): number {
  switch (play.type) {
    case 'touchdown':
      return 50 + Math.max(0, play.yards);
    case 'turnover':
      return 40;
    case 'sack':
      return 15;
    case 'field-goal':
      return 20;
    default:
      return play.yards;
  }
}

/* ------------------------------------------------------------------ */
/* Caching                                                             */
/*                                                                     */
/* The ranked list is cached server-side for 5 minutes. Plays from    */
/* completed (postgame) games are immutable, so they are cached        */
/* per game for the life of the process and never re-fetched. Live     */
/* games are re-fetched on each list rebuild (at most once per 5       */
/* minutes). Scoreboard reads reuse EspnProvider's 30s cache, so      */
/* this module adds no extra scoreboard fetches per poll.              */
/* ------------------------------------------------------------------ */

const TOP_PLAYS_TTL_MS = 5 * 60 * 1000;

interface TopPlaysCacheEntry {
  at: number;
  week: number;
  plays: TopPlay[];
}

let topPlaysCache: TopPlaysCacheEntry | null = null;

/** gameId -> plays, only for games that were postgame when fetched. */
const postgamePlaysCache = new Map<string, PlayEvent[]>();

/** Fetch one game's plays, using the postgame cache when applicable. */
async function playsForGame(
  provider: SportsDataProvider,
  game: GameSummary,
): Promise<PlayEvent[]> {
  if (game.phase === 'postgame') {
    const cached = postgamePlaysCache.get(game.id);
    if (cached) return cached;
  }
  const plays = await provider.getEventPlays(game.id);
  if (game.phase === 'postgame') postgamePlaysCache.set(game.id, plays);
  return plays;
}

/** Run async work over items with at most `limit` in flight. */
async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next;
      next += 1;
      results[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Ranked Top Plays of the Week from every game in `games`.
 * One game's failure never kills the list — that game is skipped.
 * Returns at most `limit` plays, ranked best first.
 */
export async function getTopPlaysOfWeek(
  provider: SportsDataProvider,
  games: GameSummary[],
  limit = 15,
): Promise<TopPlay[]> {
  const week = games[0]?.week ?? 0;
  const now = Date.now();
  if (
    topPlaysCache &&
    topPlaysCache.week === week &&
    now - topPlaysCache.at < TOP_PLAYS_TTL_MS
  ) {
    return topPlaysCache.plays.slice(0, limit);
  }

  const perGame = await mapWithConcurrency(games, 4, async (game) => {
    try {
      return { game, plays: await playsForGame(provider, game) };
    } catch {
      return { game, plays: [] as PlayEvent[] };
    }
  });

  const scored: TopPlay[] = [];
  for (const { game, plays } of perGame) {
    for (const play of plays) {
      if (!HIGHLIGHT_TYPES.has(play.type)) continue;
      scored.push({
        rank: 0, // assigned after sorting
        highlightScore: highlightScore(play),
        play,
        gameId: game.id,
        homeTeam: game.homeTeam,
        awayTeam: game.awayTeam,
        homeScoreAtPlay: play.homeScore,
        awayScoreAtPlay: play.awayScore,
        homeScoreNow: game.homeScore,
        awayScoreNow: game.awayScore,
        phase: game.phase,
      });
    }
  }

  scored.sort(
    (a, b) =>
      b.highlightScore - a.highlightScore ||
      b.play.yards - a.play.yards ||
      b.play.sequence - a.play.sequence,
  );
  const ranked = scored.slice(0, limit);
  ranked.forEach((p, i) => {
    p.rank = i + 1;
  });

  topPlaysCache = { at: now, week, plays: ranked };
  return ranked;
}

/** Most watchable live game, same judgement as the featured picker. */
function pickLiveGame(games: GameSummary[]): GameSummary | null {
  const live = games.filter((g) => g.phase === 'live' || g.phase === 'halftime');
  if (live.length === 0) return null;
  const score = (g: GameSummary) => {
    const total = g.homeScore + g.awayScore;
    const diff = Math.abs(g.homeScore - g.awayScore);
    return total * 2 - diff * 3;
  };
  return [...live].sort((a, b) => score(b) - score(a))[0];
}

/**
 * The current programming state for the Always On stream. Always
 * includes the Top Plays list (live mode uses it for halftime and
 * key-play replays) and the full games list for the scores ticker.
 */
export async function getProgrammingState(): Promise<ProgrammingState> {
  const { provider, source, sourceNote } = await resolveActiveProvider();
  const games = await provider.getLiveGames();
  const week = games[0]?.week ?? 0;

  const featured = pickLiveGame(games);
  const mode = featured ? 'live' : 'top-plays';

  let nextKickoffAt: string | null = null;
  if (mode === 'top-plays') {
    try {
      nextKickoffAt = await provider.getNextKickoffAt();
    } catch {
      nextKickoffAt = null;
    }
  }
  const secondsToKickoff =
    nextKickoffAt === null
      ? null
      : Math.max(0, Math.floor((Date.parse(nextKickoffAt) - Date.now()) / 1000));

  const topPlays = await getTopPlaysOfWeek(provider, games, 15);

  return {
    mode,
    featuredGameId: featured?.id ?? null,
    nextKickoffAt,
    secondsToKickoff,
    week,
    games,
    topPlays,
    source,
    sourceNote,
  };
}
