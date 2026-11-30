/**
 * Shared types for Gridiron Live.
 * These types are sport-agnostic where possible so the same broadcast
 * pipeline can expand from NFL to NBA, MLB, NHL and college sports:
 * a GameState is always two teams, a clock, a phase and a play log.
 */

export type BroadcastPhase = 'pregame' | 'live' | 'halftime' | 'postgame';

export type BroadcastScene =
  | 'pregame'
  | 'scoreboard'
  | 'playbyplay'
  | 'stats'
  | 'players'
  | 'halftime'
  | 'postgame';

export type PersonalityId = 'max' | 'dana';

export type PlayType =
  | 'kickoff'
  | 'run'
  | 'pass'
  | 'sack'
  | 'punt'
  | 'field-goal'
  | 'touchdown'
  | 'extra-point'
  | 'turnover'
  | 'penalty'
  | 'end-quarter'
  | 'end-game';

export interface Team {
  id: string;
  city: string;
  name: string;
  abbreviation: string;
  /** Hex primary brand colour, e.g. "#97233F". */
  primaryColor: string;
  /** Hex secondary brand colour. */
  secondaryColor: string;
  wins: number;
  losses: number;
}

export type PlayerPosition =
  | 'QB'
  | 'RB'
  | 'WR'
  | 'TE'
  | 'K'
  | 'LB'
  | 'CB'
  | 'S'
  | 'DE';

export interface PlayerStats {
  passingYards: number;
  passingTDs: number;
  completions: number;
  attempts: number;
  interceptions: number;
  rushingYards: number;
  rushingTDs: number;
  carries: number;
  receptions: number;
  receivingYards: number;
  receivingTDs: number;
  tackles: number;
  sacks: number;
  defensiveINTs: number;
  fieldGoalsMade: number;
  fieldGoalsAttempted: number;
  extraPointsMade: number;
}

export interface Player {
  id: string;
  /**
   * Simulated players use clearly fictional names. Never attach real
   * player statistics to a real person's name in the simulation.
   */
  name: string;
  position: PlayerPosition;
  number: number;
  teamId: string;
  stats: PlayerStats;
}

export interface TeamGameStats {
  totalYards: number;
  passingYards: number;
  rushingYards: number;
  firstDowns: number;
  turnovers: number;
  thirdDownMade: number;
  thirdDownAttempts: number;
  timeOfPossessionSeconds: number;
  penalties: number;
  penaltyYards: number;
}

export interface PlayEvent {
  id: string;
  gameId: string;
  sequence: number;
  quarter: number;
  /** Seconds remaining in the quarter when the play happened. */
  clockSeconds: number;
  down: number;
  distance: number;
  /** Yard line measured from the possessing team's own goal line (0-100). */
  yardLine: number;
  possessionTeamId: string;
  type: PlayType;
  description: string;
  yards: number;
  homeScore: number;
  awayScore: number;
  playerIds: string[];
}

export interface GameState {
  id: string;
  week: number;
  homeTeam: Team;
  awayTeam: Team;
  homeScore: number;
  awayScore: number;
  quarter: number;
  /** Seconds remaining in the current quarter. */
  clockSeconds: number;
  possessionTeamId: string;
  down: number;
  distance: number;
  yardLine: number;
  phase: BroadcastPhase;
  plays: PlayEvent[];
  lastPlay: PlayEvent | null;
  homeStats: TeamGameStats;
  awayStats: TeamGameStats;
  /** Players for both teams (rosters are generated, names fictional). */
  players: Player[];
  pregameTicksRemaining: number;
  halftimeTicksRemaining: number;
  startedAt: string;
  updatedAt: string;
  /**
   * Monotonic snapshot id for this exact game state, e.g. "nfl-w1-g3-42".
   * Every commentary item stores the snapshotId it was generated from so
   * any line can be traced back to the verified facts behind it.
   */
  snapshotId: string;
}

export interface GameSummary {
  id: string;
  week: number;
  homeTeam: Team;
  awayTeam: Team;
  homeScore: number;
  awayScore: number;
  quarter: number;
  clockSeconds: number;
  phase: BroadcastPhase;
}

export interface CommentaryItem {
  id: string;
  snapshotId: string;
  gameId: string;
  personality: PersonalityId;
  text: string;
  /** The verified facts the model was allowed to use. */
  factsUsed: string[];
  createdAt: string;
  scene: BroadcastScene;
  generatedBy: 'openai' | 'template';
}

export interface BroadcastStatus {
  isLive: boolean;
  currentGameId: string | null;
  sceneOverride: BroadcastScene | null;
  personality: PersonalityId;
  ttsMuted: boolean;
  startedAt: string | null;
}
