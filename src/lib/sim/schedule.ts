import type { GameState } from '../types';
import { NFL_TEAMS, createGame, mulberry32 } from './nfl';

/**
 * Weekly simulated schedule + automatic game selection.
 *
 * A week is 16 games (all 32 teams, each playing once). Pairings are a
 * seeded shuffle so the schedule is identical on every server restart.
 * The featured game is picked by "watchability": live games first, then
 * high-scoring and close games — the same judgement a broadcast
 * director makes when choosing which game leads the show.
 */

export interface Matchup {
  homeTeamId: string;
  awayTeamId: string;
}

export function buildWeekMatchups(week: number): Matchup[] {
  const rng = mulberry32(1000 + week * 77);
  const ids = NFL_TEAMS.map((t) => t.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = ids[i];
    ids[i] = ids[j];
    ids[j] = tmp;
  }
  const matchups: Matchup[] = [];
  for (let i = 0; i < ids.length; i += 2) {
    matchups.push({ homeTeamId: ids[i], awayTeamId: ids[i + 1] });
  }
  return matchups;
}

export function buildWeekGames(week: number): GameState[] {
  const matchups = buildWeekMatchups(week);
  return matchups.map((m, i) => {
    const home = NFL_TEAMS.find((t) => t.id === m.homeTeamId);
    const away = NFL_TEAMS.find((t) => t.id === m.awayTeamId);
    if (!home || !away) throw new Error(`Unknown team in matchup ${i}`);
    return createGame(`nfl-w${week}-g${i + 1}`, week, home, away);
  });
}

/**
 * Watchability score: live games lead, then points, then closeness.
 * Pregame games score lowest so the director never leads with a game
 * that has not kicked off while another is in progress.
 */
export function watchabilityScore(game: GameState): number {
  const diff = Math.abs(game.homeScore - game.awayScore);
  const total = game.homeScore + game.awayScore;
  const phaseBonus =
    game.phase === 'live' ? 50 : game.phase === 'halftime' ? 20 : game.phase === 'postgame' ? 5 : 0;
  return phaseBonus + total * 2 - diff * 3 + Math.min(game.plays.length, 40);
}

export function selectFeaturedGame(games: GameState[]): GameState | null {
  if (games.length === 0) return null;
  return [...games].sort((a, b) => watchabilityScore(b) - watchabilityScore(a))[0];
}
