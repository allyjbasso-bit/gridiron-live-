import type { GameState, GameSummary, PlayEvent, VideoClip } from './types';
import {
  getEngineGame,
  getEngineGames,
  registerGame,
  tickGameById,
} from './sim/nfl';
import { buildWeekGames, selectFeaturedGame } from './sim/schedule';
import { EspnProvider } from './espn';

/**
 * Data-provider interface.
 *
 * Everything the broadcast reads goes through this interface, so swapping
 * the simulated engine for a licensed feed is a one-file change:
 *
 *   1. Implement `SportsDataProvider` against the licensed API
 *      (Sportradar, Stats Perform, etc.) — see LicensedProviderStub below.
 *   2. Set SPORTS_API_PROVIDER=sportradar (or statsperform) and
 *      SPORTS_API_KEY in the environment.
 *   3. No component, hook or API route changes: they only ever see
 *      GameState / GameSummary objects.
 *
 * Licensed providers must return the same verified facts. The commentary
 * route only ever receives what the provider returns, so a licensed feed
 * keeps the anti-hallucination guarantee intact.
 *
 * ESPN (unofficial, free) is the default live provider: EspnProvider in
 * ./espn.ts. It is wrapped by resolveActiveProvider() below, which falls
 * back to the simulated engine when ESPN is unreachable or has no games
 * at all today — the broadcast never goes dark, and the API response
 * always says which source is on screen (`source` / `sourceNote`).
 */

export interface SportsDataProvider {
  name: string;
  getLiveGames(): Promise<GameSummary[]>;
  getGameState(gameId: string): Promise<GameState | null>;
  getFeaturedGame(): Promise<GameState | null>;
  tick(gameId: string): Promise<GameState | null>;
  /** Mapped play-by-play for one game — the Always On Top Plays engine. */
  getEventPlays(gameId: string): Promise<PlayEvent[]>;
  /** Real ESPN highlight clips for one game (may be empty). */
  getEventVideos(gameId: string): Promise<VideoClip[]>;
  /** ISO kickoff of the next scheduled game, or null when none is scheduled. */
  getNextKickoffAt(): Promise<string | null>;
}

/** Which data source is actually feeding the broadcast right now. */
export type DataSource = 'espn-live' | 'sim-fallback' | 'licensed-live';

export interface ActiveProvider {
  provider: SportsDataProvider;
  source: DataSource;
  /** Human-readable explanation of why this source is active. */
  sourceNote: string;
}

function toSummary(game: GameState): GameSummary {
  return {
    id: game.id,
    week: game.week,
    homeTeam: game.homeTeam,
    awayTeam: game.awayTeam,
    homeScore: game.homeScore,
    awayScore: game.awayScore,
    quarter: game.quarter,
    clockSeconds: game.clockSeconds,
    phase: game.phase,
  };
}

const SIM_WEEK = 1;

export class SimulatedProvider implements SportsDataProvider {
  name = 'simulated';

  private ensureWeek(): GameState[] {
    let games = getEngineGames();
    if (games.length === 0) {
      games = buildWeekGames(SIM_WEEK);
      games.forEach((g) => registerGame(g));
    }
    return games;
  }

  async getLiveGames(): Promise<GameSummary[]> {
    return this.ensureWeek().map(toSummary);
  }

  async getGameState(gameId: string): Promise<GameState | null> {
    this.ensureWeek();
    return getEngineGame(gameId) ?? null;
  }

  async getFeaturedGame(): Promise<GameState | null> {
    return selectFeaturedGame(this.ensureWeek());
  }

  async tick(gameId: string): Promise<GameState | null> {
    this.ensureWeek();
    return tickGameById(gameId);
  }

  async getEventPlays(gameId: string): Promise<PlayEvent[]> {
    this.ensureWeek();
    return getEngineGame(gameId)?.plays ?? [];
  }

  async getEventVideos(_gameId: string): Promise<VideoClip[]> {
    // The simulated engine has no video footage.
    return [];
  }

  async getNextKickoffAt(): Promise<string | null> {
    // The simulated week is always "now" — there is no future kickoff.
    return null;
  }
}

/**
 * Placeholder for a licensed provider. Implement `fetchGameState` against
 * the vendor's REST API and map the response onto GameState. Keep the
 * mapping strict: only copy fields the vendor actually returned — never
 * fill gaps with guesses, because the commentary model treats every
 * field as verified fact.
 *
 * Example mapping points for Sportradar NFL v7:
 *   GET /nfl/official/trial/v7/en/games/{game_id}/boxscore.json
 *     -> scoring, statistics, players
 *   GET /nfl/official/trial/v7/en/games/{game_id}/pbp.json
 *     -> play-by-play log
 */
export class LicensedProviderStub implements SportsDataProvider {
  name: string;

  constructor(provider: 'sportradar' | 'statsperform') {
    this.name = provider;
  }

  private notConfigured(): Error {
    return new Error(
      `Licensed provider "${this.name}" is not implemented yet. ` +
        'Implement LicensedProviderStub.fetchGameState() against the vendor API ' +
        'and set SPORTS_API_KEY. Falling back to the simulated provider is ' +
        'the safe default — never fabricate live data.',
    );
  }

  async getLiveGames(): Promise<GameSummary[]> {
    throw this.notConfigured();
  }

  async getGameState(_gameId: string): Promise<GameState | null> {
    throw this.notConfigured();
  }

  async getFeaturedGame(): Promise<GameState | null> {
    throw this.notConfigured();
  }

  async tick(_gameId: string): Promise<GameState | null> {
    throw this.notConfigured();
  }

  async getEventPlays(_gameId: string): Promise<PlayEvent[]> {
    throw this.notConfigured();
  }

  async getEventVideos(_gameId: string): Promise<VideoClip[]> {
    throw this.notConfigured();
  }

  async getNextKickoffAt(): Promise<string | null> {
    throw this.notConfigured();
  }
}

export function getProvider(): SportsDataProvider {
  const provider = (process.env.SPORTS_API_PROVIDER ?? 'espn').toLowerCase();
  if (provider === 'espn') {
    return new EspnProvider();
  }
  if (provider === 'sportradar' || provider === 'statsperform') {
    return new LicensedProviderStub(provider);
  }
  return new SimulatedProvider();
}

function simFallback(note: string): ActiveProvider {
  return { provider: new SimulatedProvider(), source: 'sim-fallback', sourceNote: note };
}

/**
 * Resolve the provider that should serve this request, with fallback.
 *
 * Decision order:
 *   1. SPORTS_API_PROVIDER=sim -> simulated engine, always.
 *   2. Licensed provider configured -> probe it; it is a stub today, so
 *      a probe failure falls back to the simulator with a note.
 *   3. ESPN (default):
 *      - ESPN unreachable / errors -> sim-fallback ("ESPN feed
 *        unreachable …").
 *      - ESPN returns zero events at all (offseason, no games today) ->
 *        sim-fallback ("ESPN returned no games today …").
 *      - ESPN returns events but none live -> STAY on ESPN with real
 *        data (today's finals and scheduled games). We never fabricate
 *        a live game; the note says no games are live right now.
 *
 * The scoreboard probe is cached inside EspnProvider (30s), so this
 * costs at most one ESPN request per cache window.
 */
export async function resolveActiveProvider(): Promise<ActiveProvider> {
  const configured = (process.env.SPORTS_API_PROVIDER ?? 'espn').toLowerCase();

  if (configured === 'sim' || configured === 'simulated') {
    return simFallback(
      'Simulated engine selected (SPORTS_API_PROVIDER=sim). No live data is shown.',
    );
  }

  if (configured === 'sportradar' || configured === 'statsperform') {
    try {
      const stub = new LicensedProviderStub(configured);
      await stub.getLiveGames();
      return {
        provider: stub,
        source: 'licensed-live',
        sourceNote: `Live data from the licensed ${configured} feed.`,
      };
    } catch (err) {
      return simFallback(
        `Licensed provider "${configured}" is not implemented yet` +
          `${err instanceof Error ? `: ${err.message}` : ''}. Showing the simulated broadcast.`,
      );
    }
  }

  const espn = new EspnProvider();
  try {
    const games = await espn.getLiveGames();
    if (games.length === 0) {
      return simFallback(
        'ESPN returned no games today (offseason or no games scheduled). Showing the simulated broadcast.',
      );
    }
    const anyLive = games.some((g) => g.phase === 'live' || g.phase === 'halftime');
    return {
      provider: espn,
      source: 'espn-live',
      sourceNote: anyLive
        ? 'Live data from ESPN (unofficial feed — see README).'
        : 'No NFL games live right now — showing today\u2019s real results and schedule from ESPN.',
    };
  } catch (err) {
    return simFallback(
      `ESPN feed unreachable${err instanceof Error ? ` (${err.message})` : ''}. Showing the simulated broadcast.`,
    );
  }
}
