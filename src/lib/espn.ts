import type {
  BroadcastPhase,
  GameState,
  GameSummary,
  PlayEvent,
  PlayType,
  Player,
  PlayerPosition,
  PlayerStats,
  Team,
  TeamGameStats,
  VideoClip,
} from './types';
import type { SportsDataProvider } from './data-provider';
import { NFL_TEAMS } from './sim/nfl';

/**
 * ESPN (unofficial) live data provider.
 *
 * Endpoints used — all `site.api.espn.com` / `sports.core.api.espn.com`,
 * no API key, JSON. These are ESPN's undocumented public endpoints: the
 * same ones that power espn.com. They are UNLICENSED and can change or
 * disappear without notice, there is no SLA, and they are not a legal
 * basis for a commercial broadcast. See README.md ("ESPN live adapter").
 *
 *   Scoreboard (all games, scores, quarter, clock, status):
 *     GET https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard
 *   Game summary (box score, team/player stats, scoring plays):
 *     GET https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event={event_id}
 *   Play-by-play (Core API, paginated):
 *     GET https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/{event_id}/competitions/{event_id}/plays
 *
 * Anti-hallucination: every field in the returned GameState is copied
 * from the ESPN payload (or left at a documented neutral default when
 * ESPN does not provide it, e.g. pregame down/distance). Nothing is
 * guessed. Player names here are REAL athletes with REAL stats from
 * ESPN's box score — unlike the simulator, whose players are fictional.
 *
 * League expansion: the URL pattern is `sports/{sport}/{league}` on the
 * site API and `sports/{sport}/leagues/{league}` on the Core API, so
 * basketball/nba, baseball/mlb, hockey/nhl and football/college-football
 * follow the same shape. Only NFL is implemented here; other leagues are
 * documented stubs in ESPN_LEAGUES below — no fake data.
 */

export interface EspnLeagueConfig {
  /** URL segment on the site API, e.g. "football/nfl". */
  segment: string;
  /** Sport slug on the Core API, e.g. "football". */
  sport: string;
  /** League slug on the Core API, e.g. "nfl". */
  league: string;
  /** Display label, e.g. "NFL". */
  label: string;
  /** Whether this league has a working provider implementation. */
  implemented: boolean;
}

export const ESPN_LEAGUES: Record<string, EspnLeagueConfig> = {
  // Implemented: full scoreboard + summary + play-by-play mapping.
  nfl: { segment: 'football/nfl', sport: 'football', league: 'nfl', label: 'NFL', implemented: true },
  // Documented stubs — same URL pattern, no adapter yet, no fake data:
  // nba: { segment: 'basketball/nba', sport: 'basketball', league: 'nba', label: 'NBA', implemented: false },
  // mlb: { segment: 'baseball/mlb', sport: 'baseball', league: 'mlb', label: 'MLB', implemented: false },
  // nhl: { segment: 'hockey/nhl', sport: 'hockey', league: 'nhl', label: 'NHL', implemented: false },
  // ncaaf: { segment: 'football/college-football', sport: 'football', league: 'college-football', label: 'College Football', implemented: false },
};

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function espnUserAgent(): string {
  return process.env.ESPN_USER_AGENT ?? DEFAULT_USER_AGENT;
}

/** Scoreboard cache TTL (seconds). Default 30 — ESPN guidance is ~1 req/10s per endpoint. */
function scoreboardTtlMs(): number {
  const s = Number(process.env.ESPN_POLL_SECONDS ?? 30);
  return (Number.isFinite(s) && s > 0 ? s : 30) * 1000;
}

/** Featured-game detail cache TTL: 15s, as specified in the README. */
const GAME_DETAIL_TTL_MS = 15_000;

/** Per-request timeout for ESPN fetches. */
const ESPN_TIMEOUT_MS = 8_000;

const SITE_BASE = 'https://site.api.espn.com/apis/site/v2/sports';
const CORE_BASE = 'https://sports.core.api.espn.com/v2/sports';

/* ------------------------------------------------------------------ */
/* Minimal ESPN payload shapes (defensive: undocumented API).          */
/* ------------------------------------------------------------------ */

interface EspnTeamRef {
  id?: string;
  location?: string;
  name?: string;
  abbreviation?: string;
  color?: string;
  alternateColor?: string;
}

interface EspnRecord {
  name?: string;
  type?: string;
  summary?: string;
}

interface EspnCompetitor {
  homeAway?: string;
  winner?: boolean;
  score?: string;
  team?: EspnTeamRef;
  records?: EspnRecord[];
  linescores?: Array<{ value?: number; period?: number }>;
}

interface EspnStatus {
  period?: number;
  displayClock?: string;
  clock?: number;
  type?: {
    id?: string;
    name?: string;
    state?: string;
    completed?: boolean;
    description?: string;
    detail?: string;
    shortDetail?: string;
  };
}

interface EspnCompetition {
  id?: string;
  date?: string;
  status?: EspnStatus;
  competitors?: EspnCompetitor[];
  venue?: { fullName?: string };
  situation?: {
    down?: number;
    distance?: number;
    yardLine?: number;
    possession?: string;
  };
}

interface EspnEvent {
  id?: string;
  uid?: string;
  date?: string;
  name?: string;
  shortName?: string;
  season?: { year?: number; type?: number };
  week?: number | { number?: number };
  competitions?: EspnCompetition[];
}

interface EspnScoreboard {
  season?: { year?: number; type?: number };
  week?: number | { number?: number };
  events?: EspnEvent[];
}

interface EspnStatEntry {
  name?: string;
  displayValue?: string;
  value?: number | string;
}

interface EspnBoxscoreTeam {
  team?: EspnTeamRef;
  statistics?: EspnStatEntry[];
}

interface EspnAthlete {
  id?: string;
  displayName?: string;
  jersey?: string;
}

interface EspnPlayerStatGroup {
  name?: string;
  keys?: string[];
  athletes?: Array<{ athlete?: EspnAthlete; stats?: string[] }>;
}

interface EspnBoxscorePlayers {
  team?: EspnTeamRef;
  statistics?: EspnPlayerStatGroup[];
}

interface EspnSummary {
  header?: {
    competitions?: EspnCompetition[];
    /** Week number — a plain number in the summary payload. */
    week?: number | { number?: number };
    season?: { year?: number };
  };
  boxscore?: {
    teams?: EspnBoxscoreTeam[];
    players?: EspnBoxscorePlayers[];
  };
  scoringPlays?: Array<{
    id?: string;
    text?: string;
    awayScore?: number;
    homeScore?: number;
    period?: { number?: number };
    clock?: { value?: number; displayValue?: string };
    team?: { abbreviation?: string };
    type?: { text?: string };
  }>;
}

interface EspnPlayRef {
  $ref?: string;
}

interface EspnPlay {
  id?: string;
  sequenceNumber?: string;
  type?: { id?: string; text?: string; abbreviation?: string };
  text?: string;
  awayScore?: number;
  homeScore?: number;
  period?: { number?: number };
  clock?: { value?: number; displayValue?: string };
  scoringPlay?: boolean;
  scoreValue?: number;
  isTurnover?: boolean;
  isPenalty?: boolean;
  statYardage?: number;
  start?: {
    down?: number;
    distance?: number;
    yardLine?: number;
    yardsToEndzone?: number;
    team?: EspnPlayRef;
  };
  end?: {
    down?: number;
    distance?: number;
    yardLine?: number;
    yardsToEndzone?: number;
    team?: EspnPlayRef;
  };
  teamParticipants?: Array<{ id?: string; type?: string }>;
}

interface EspnPlaysResponse {
  count?: number;
  pageIndex?: number;
  pageSize?: number;
  pageCount?: number;
  items?: EspnPlay[];
}

/**
 * Raw ESPN video clip, from the /videos?event={id} endpoint (or the
 * `videos` array on a game summary). `links.source.href` is a direct
 * MP4 on ESPN's CDN — verified HTTP 200 — and `links.source.HLS.href`
 * is the HLS stream. Clips carry timeRestrictions with an
 * expirationDate ~2 days after publish; expired clips must not be
 * served. Not every game has clips (the array is often empty).
 */
interface EspnVideo {
  id?: number | string;
  headline?: string;
  description?: string;
  duration?: number;
  thumbnail?: string;
  timeRestrictions?: {
    embargoDate?: string;
    expirationDate?: string;
  };
  links?: {
    source?: {
      href?: string;
      HD?: { href?: string };
      HLS?: { href?: string };
    };
    mobile?: {
      source?: { href?: string };
    };
  };
}

interface EspnVideosResponse {
  videos?: EspnVideo[];
}

/* ------------------------------------------------------------------ */
/* Fetch helper: server-side only, browser User-Agent, short timeout.  */
/* ------------------------------------------------------------------ */

async function espnFetch<T>(url: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ESPN_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': espnUserAgent(),
        Accept: 'application/json',
      },
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error(`ESPN request failed: ${url} -> HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`ESPN request timed out after ${ESPN_TIMEOUT_MS}ms: ${url}`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ */
/* Small parsing helpers — never throw on malformed ESPN values.       */
/* ------------------------------------------------------------------ */

function toInt(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === 'string') {
    const n = parseInt(value.replace(/[^0-9-]/g, ''), 10);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}

function parseClockSeconds(status: EspnStatus | undefined): number {
  if (!status) return 0;
  if (typeof status.clock === 'number' && Number.isFinite(status.clock)) {
    return Math.max(0, Math.floor(status.clock));
  }
  const display = status.displayClock ?? '';
  const m = display.match(/^(\d+):(\d{2})$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  return 0;
}

function parseRecord(summary: string | undefined): { wins: number; losses: number } {
  if (!summary) return { wins: 0, losses: 0 };
  const m = summary.match(/^(\d+)-(\d+)/);
  if (!m) return { wins: 0, losses: 0 };
  return { wins: Number(m[1]), losses: Number(m[2]) };
}

function hexColor(raw: string | undefined, fallback: string): string {
  if (raw && /^[0-9a-fA-F]{6}$/.test(raw)) return `#${raw}`;
  return fallback;
}

function statValue(stats: EspnStatEntry[] | undefined, name: string): string {
  return stats?.find((s) => s.name === name)?.displayValue ?? '';
}

function statNumber(stats: EspnStatEntry[] | undefined, name: string): number {
  const entry = stats?.find((s) => s.name === name);
  if (entry && typeof entry.value === 'number') return entry.value;
  return toInt(entry?.displayValue ?? '');
}

function splitPair(display: string): [number, number] {
  // Both separators occur across ESPN's stat groups: "5-14" (3rd down,
  // penalties) and "21/31" (completions/attempts), "2/2" (field goals).
  const m = display.match(/(\d+)\s*[-/]\s*(\d+)/);
  if (!m) return [0, 0];
  return [Number(m[1]), Number(m[2])];
}

/**
 * The `week` field is a plain number in the summary payload and an
 * object `{ number }` in scoreboard events; accept both shapes.
 */
function weekNumber(week: number | { number?: number } | undefined): number {
  if (typeof week === 'number') return week;
  return week?.number ?? 0;
}

function parsePossessionSeconds(stats: EspnStatEntry[] | undefined): number {
  const entry = stats?.find((s) => s.name === 'possessionTime');
  if (entry && typeof entry.value === 'number') return Math.floor(entry.value);
  const display = entry?.displayValue ?? '';
  const m = display.match(/^(\d+):(\d{2})$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  return 0;
}

function teamIdFromRef(ref: EspnPlayRef | undefined): string | null {
  if (!ref?.$ref) return null;
  const m = ref.$ref.match(/\/teams\/(\d+)/);
  return m ? m[1] : null;
}

/* ------------------------------------------------------------------ */
/* Mapping: ESPN -> app types.                                         */
/* ------------------------------------------------------------------ */

function mapTeam(espnTeam: EspnTeamRef | undefined, records: EspnRecord[] | undefined): Team {
  const abbreviation = (espnTeam?.abbreviation ?? 'UNK').toUpperCase();
  const fallback = NFL_TEAMS.find((t) => t.abbreviation === abbreviation);
  const overall = records?.find((r) => r.name === 'overall' || r.type === 'total');
  const { wins, losses } = parseRecord(overall?.summary);
  return {
    id: abbreviation.toLowerCase(),
    city: espnTeam?.location ?? '',
    name: espnTeam?.name ?? abbreviation,
    abbreviation,
    primaryColor: hexColor(espnTeam?.color, fallback?.primaryColor ?? '#0B1F3A'),
    secondaryColor: hexColor(espnTeam?.alternateColor, fallback?.secondaryColor ?? '#00A3FF'),
    wins,
    losses,
  };
}

function mapPhase(status: EspnStatus | undefined): BroadcastPhase {
  const state = status?.type?.state;
  if (state === 'pre') return 'pregame';
  if (state === 'post') return 'postgame';
  const detail = `${status?.type?.detail ?? ''} ${status?.type?.shortDetail ?? ''}`.toLowerCase();
  if (detail.includes('halftime')) return 'halftime';
  return 'live';
}

function emptyTeamStats(): TeamGameStats {
  return {
    totalYards: 0,
    passingYards: 0,
    rushingYards: 0,
    firstDowns: 0,
    turnovers: 0,
    thirdDownMade: 0,
    thirdDownAttempts: 0,
    timeOfPossessionSeconds: 0,
    penalties: 0,
    penaltyYards: 0,
  };
}

function mapTeamStats(stats: EspnStatEntry[] | undefined): TeamGameStats {
  const [thirdMade, thirdAtt] = splitPair(statValue(stats, 'thirdDownEff'));
  const [pens, penYards] = splitPair(statValue(stats, 'totalPenaltiesYards'));
  return {
    totalYards: statNumber(stats, 'totalYards'),
    passingYards: statNumber(stats, 'netPassingYards'),
    rushingYards: statNumber(stats, 'rushingYards'),
    firstDowns: statNumber(stats, 'firstDowns'),
    turnovers: statNumber(stats, 'turnovers'),
    thirdDownMade: thirdMade,
    thirdDownAttempts: thirdAtt,
    timeOfPossessionSeconds: parsePossessionSeconds(stats),
    penalties: pens,
    penaltyYards: penYards,
  };
}

function emptyPlayerStats(): PlayerStats {
  return {
    passingYards: 0,
    passingTDs: 0,
    completions: 0,
    attempts: 0,
    interceptions: 0,
    rushingYards: 0,
    rushingTDs: 0,
    carries: 0,
    receptions: 0,
    receivingYards: 0,
    receivingTDs: 0,
    tackles: 0,
    sacks: 0,
    defensiveINTs: 0,
    fieldGoalsMade: 0,
    fieldGoalsAttempted: 0,
    extraPointsMade: 0,
  };
}

interface PlayerGroupRule {
  group: string;
  position: PlayerPosition;
  priority: number;
  apply: (stats: PlayerStats, keys: string[], values: string[]) => void;
}

const PLAYER_GROUP_RULES: PlayerGroupRule[] = [
  {
    group: 'passing',
    position: 'QB',
    priority: 1,
    apply: (s, keys, v) => {
      const at = (k: string) => v[keys.indexOf(k)] ?? '';
      const [comp, att] = splitPair(at('completions/passingAttempts'));
      s.completions = comp;
      s.attempts = att;
      s.passingYards = toInt(at('passingYards'));
      s.passingTDs = toInt(at('passingTouchdowns'));
      s.interceptions = toInt(at('interceptions'));
    },
  },
  {
    group: 'rushing',
    position: 'RB',
    priority: 2,
    apply: (s, keys, v) => {
      const at = (k: string) => v[keys.indexOf(k)] ?? '';
      s.carries = toInt(at('rushingAttempts'));
      s.rushingYards = toInt(at('rushingYards'));
      s.rushingTDs = toInt(at('rushingTouchdowns'));
    },
  },
  {
    group: 'receiving',
    position: 'WR',
    priority: 3,
    apply: (s, keys, v) => {
      const at = (k: string) => v[keys.indexOf(k)] ?? '';
      s.receptions = toInt(at('receptions'));
      s.receivingYards = toInt(at('receivingYards'));
      s.receivingTDs = toInt(at('receivingTouchdowns'));
    },
  },
  {
    group: 'kicking',
    position: 'K',
    priority: 4,
    apply: (s, keys, v) => {
      const at = (k: string) => v[keys.indexOf(k)] ?? '';
      const [fgm, fga] = splitPair(at('fieldGoalsMade/fieldGoalAttempts'));
      const [xpm] = splitPair(at('extraPointsMade/extraPointAttempts'));
      s.fieldGoalsMade = fgm;
      s.fieldGoalsAttempted = fga;
      s.extraPointsMade = xpm;
    },
  },
  {
    group: 'defensive',
    position: 'LB',
    priority: 5,
    apply: (s, keys, v) => {
      const at = (k: string) => v[keys.indexOf(k)] ?? '';
      s.tackles = toInt(at('totalTackles'));
      s.sacks = Math.trunc(Number(at('sacks')) || 0);
    },
  },
  {
    group: 'interceptions',
    position: 'CB',
    priority: 6,
    apply: (s, keys, v) => {
      const at = (k: string) => v[keys.indexOf(k)] ?? '';
      s.defensiveINTs = toInt(at('interceptions'));
    },
  },
];

function mapPlayers(
  boxscorePlayers: EspnBoxscorePlayers[] | undefined,
  teamByEspnId: Map<string, Team>,
): Player[] {
  const byKey = new Map<string, { player: Player; priority: number }>();
  for (const teamBlock of boxscorePlayers ?? []) {
    const espnTeamId = teamBlock.team?.id;
    const team = espnTeamId ? teamByEspnId.get(espnTeamId) : undefined;
    if (!team) continue;
    for (const group of teamBlock.statistics ?? []) {
      const rule = PLAYER_GROUP_RULES.find((r) => r.group === group.name);
      if (!rule) continue;
      const keys = group.keys ?? [];
      for (const entry of group.athletes ?? []) {
        const athlete = entry.athlete;
        if (!athlete?.displayName) continue;
        const key = `${team.id}:${athlete.id ?? athlete.displayName}`;
        let slot = byKey.get(key);
        if (!slot) {
          slot = {
            player: {
              id: `espn-${athlete.id ?? `${team.id}-${athlete.displayName.replace(/\W+/g, '-').toLowerCase()}`}`,
              name: athlete.displayName,
              position: rule.position,
              number: toInt(athlete.jersey),
              teamId: team.id,
              stats: emptyPlayerStats(),
            },
            priority: rule.priority,
          };
          byKey.set(key, slot);
        }
        if (rule.priority < slot.priority) {
          slot.player.position = rule.position;
          slot.priority = rule.priority;
        }
        rule.apply(slot.player.stats, keys, entry.stats ?? []);
      }
    }
  }
  return [...byKey.values()].map((s) => s.player);
}

function mapPlayType(play: EspnPlay): PlayType | null {
  const text = (play.type?.text ?? '').toLowerCase();
  if (text.includes('coin toss') || text.includes('timeout') || text.includes('two-minute warning')) {
    return null; // Not a football play — keep it out of the log.
  }
  if (text.includes('end of game') || text.includes('end of 4th')) return 'end-game';
  if (text.includes('end of')) return 'end-quarter';
  if (text.includes('kickoff')) return 'kickoff';
  if (text.includes('punt')) return 'punt';
  if (text.includes('extra point')) return 'extra-point';
  if (text.includes('field goal')) return 'field-goal';
  if (text.includes('sack')) return 'sack';
  if (text.includes('interception') || text.includes('fumble') || play.isTurnover) return 'turnover';
  if (text.includes('penalty') || play.isPenalty) return 'penalty';
  if (play.scoringPlay && (play.scoreValue ?? 0) >= 6) return 'touchdown';
  if (text.includes('touchdown')) return 'touchdown';
  if (text.includes('pass')) return 'pass';
  if (text.includes('rush') || text.includes('run')) return 'run';
  return 'run';
}

function mapPlays(
  plays: EspnPlay[],
  eventId: string,
  teamByEspnId: Map<string, Team>,
  homeTeam: Team,
): PlayEvent[] {
  const sorted = [...plays].sort(
    (a, b) => toInt(a.sequenceNumber, 0) - toInt(b.sequenceNumber, 0),
  );
  const out: PlayEvent[] = [];
  let sequence = 0;
  for (const play of sorted) {
    const type = mapPlayType(play);
    if (!type) continue;
    const offense = play.teamParticipants?.find((p) => p.type === 'offense');
    const possEspnId =
      offense?.id ?? teamIdFromRef(play.end?.team) ?? teamIdFromRef(play.start?.team);
    const possessionTeam = (possEspnId ? teamByEspnId.get(possEspnId) : undefined) ?? homeTeam;
    const startYard = play.start?.yardLine ?? 0;
    const yardLine = Math.min(
      100,
      Math.max(
        0,
        startYard > 0
          ? startYard
          : (play.start?.yardsToEndzone ?? 0) > 0
            ? 100 - (play.start?.yardsToEndzone ?? 0)
            : 25,
      ),
    );
    sequence += 1;
    out.push({
      id: `espn-${eventId}-play-${play.id ?? sequence}`,
      gameId: `espn-${eventId}`,
      sequence,
      quarter: play.period?.number ?? 1,
      clockSeconds: Math.max(0, Math.floor(play.clock?.value ?? 0)),
      down: Math.max(0, play.start?.down ?? 0),
      distance: Math.max(0, play.start?.distance ?? 0),
      yardLine,
      possessionTeamId: possessionTeam.id,
      type,
      description: play.text ?? '',
      yards: play.statYardage ?? 0,
      homeScore: play.homeScore ?? 0,
      awayScore: play.awayScore ?? 0,
      playerIds: [],
    });
  }
  return out;
}

function eventToSummary(event: EspnEvent): GameSummary | null {
  const comp = event.competitions?.[0];
  if (!comp) return null;
  const home = comp.competitors?.find((c) => c.homeAway === 'home');
  const away = comp.competitors?.find((c) => c.homeAway === 'away');
  if (!home?.team || !away?.team || !event.id) return null;
  const phase = mapPhase(comp.status);
  return {
    id: `espn-${event.id}`,
    week: weekNumber(event.week),
    homeTeam: mapTeam(home.team, home.records),
    awayTeam: mapTeam(away.team, away.records),
    homeScore: toInt(home.score),
    awayScore: toInt(away.score),
    quarter: Math.max(1, comp.status?.period ?? 1),
    // A final's scoreboard status can still carry the clock value from
    // when the game ended (e.g. an OT final) — report 0 for postgame.
    clockSeconds: phase === 'postgame' ? 0 : parseClockSeconds(comp.status),
    phase,
  };
}

/* ------------------------------------------------------------------ */
/* Caching (server-side, one fetch serves all viewers).                */
/* ------------------------------------------------------------------ */

interface ScoreboardCache {
  at: number;
  data: EspnScoreboard;
  fetchedAt: string;
}

interface GameCacheEntry {
  at: number;
  state: GameState;
}

let scoreboardCache: ScoreboardCache | null = null;
const gameCache = new Map<string, GameCacheEntry>();

/** Per-game video clips, cached 5 minutes like the Top Plays list. */
const VIDEOS_TTL_MS = 5 * 60 * 1000;

interface VideosCacheEntry {
  at: number;
  clips: VideoClip[];
}

const videosCache = new Map<string, VideosCacheEntry>();

function scoreboardUrl(league: EspnLeagueConfig): string {
  return `${SITE_BASE}/${league.segment}/scoreboard`;
}

function summaryUrl(league: EspnLeagueConfig, eventId: string): string {
  return `${SITE_BASE}/${league.segment}/summary?event=${encodeURIComponent(eventId)}`;
}

function playsUrl(league: EspnLeagueConfig, eventId: string, page: number): string {
  // The Core API pages with `limit` (max 100) + `page` (1-based).
  // `pageIndex` is ignored by the API and `pageSize` caps at 25 without
  // `limit`, so limit/page is the only paging that works.
  return (
    `${CORE_BASE}/${league.sport}/leagues/${league.league}/events/${encodeURIComponent(eventId)}` +
    `/competitions/${encodeURIComponent(eventId)}/plays?limit=100&page=${page}`
  );
}

function videosUrl(league: EspnLeagueConfig, eventId: string): string {
  // The videos endpoint needs the event id — without it the API 400s
  // ("Bad event id: 'null'"). Returns { videos: [...] }.
  return `${SITE_BASE}/${league.segment}/videos?event=${encodeURIComponent(eventId)}`;
}

/* ------------------------------------------------------------------ */
/* EspnProvider                                                         */
/* ------------------------------------------------------------------ */

export class EspnProvider implements SportsDataProvider {
  name = 'espn';
  private league: EspnLeagueConfig;

  constructor(leagueKey = 'nfl') {
    const league = ESPN_LEAGUES[leagueKey];
    if (!league || !league.implemented) {
      throw new Error(
        `ESPN league "${leagueKey}" is not implemented yet. ` +
          `Implemented leagues: ${Object.values(ESPN_LEAGUES)
            .filter((l) => l.implemented)
            .map((l) => l.league)
            .join(', ')}.`,
      );
    }
    this.league = league;
  }

  private async fetchScoreboard(): Promise<EspnScoreboard> {
    const now = Date.now();
    if (scoreboardCache && now - scoreboardCache.at < scoreboardTtlMs()) {
      return scoreboardCache.data;
    }
    const data = await espnFetch<EspnScoreboard>(scoreboardUrl(this.league));
    scoreboardCache = { at: now, data, fetchedAt: new Date().toISOString() };
    return data;
  }

  /** Raw scoreboard events, for featured-game selection and health checks. */
  async getScoreboardEvents(): Promise<EspnEvent[]> {
    const board = await this.fetchScoreboard();
    return board.events ?? [];
  }

  async getLiveGames(): Promise<GameSummary[]> {
    const board = await this.fetchScoreboard();
    const summaries: GameSummary[] = [];
    for (const event of board.events ?? []) {
      const summary = eventToSummary(event);
      if (summary) summaries.push(summary);
    }
    return summaries;
  }

  async getGameState(gameId: string): Promise<GameState | null> {
    const eventId = gameId.replace(/^espn-/, '');
    if (!/^\d+$/.test(eventId)) return null; // not an ESPN event id
    const now = Date.now();
    const cached = gameCache.get(eventId);
    if (cached && now - cached.at < GAME_DETAIL_TTL_MS) return cached.state;

    const [summary, board] = await Promise.all([
      espnFetch<EspnSummary>(summaryUrl(this.league, eventId)).catch(
        (err: unknown) => {
          if (err instanceof Error && /HTTP 404/.test(err.message)) return null;
          throw err;
        },
      ),
      // Scoreboard (cached 30s) supplies quarter/clock, which the
      // summary's status block does not carry. Non-fatal: the game
      // state still builds from the summary alone.
      this.fetchScoreboard().catch(() => null),
    ]);
    if (!summary) return null;
    const boardEvent = board?.events?.find((e) => String(e.id) === eventId);
    const state = await this.buildGameState(eventId, summary, boardEvent);
    if (!state) return null;
    gameCache.set(eventId, { at: now, state });
    return state;
  }

  async getFeaturedGame(): Promise<GameState | null> {
    const events = await this.getScoreboardEvents();
    if (events.length === 0) return null;
    const picked = pickFeaturedEvent(events);
    if (!picked?.id) return null;
    return this.getGameState(`espn-${picked.id}`);
  }

  /**
   * Mapped play-by-play for one scoreboard event, for the Always On
   * Top Plays engine. Teams come from the (cached) scoreboard event —
   * no summary fetch — and plays come from fetchAllPlays, so no ESPN
   * endpoint code is duplicated here. Pregame events have no plays.
   */
  async getEventPlays(eventId: string): Promise<PlayEvent[]> {
    const cleanId = eventId.replace(/^espn-/, '');
    if (!/^\d+$/.test(cleanId)) return [];
    const events = await this.getScoreboardEvents();
    const event = events.find((e) => String(e.id) === cleanId);
    const comp = event?.competitions?.[0];
    if (!comp) return [];
    if (mapPhase(comp.status) === 'pregame') return [];
    const home = comp.competitors?.find((c) => c.homeAway === 'home');
    const away = comp.competitors?.find((c) => c.homeAway === 'away');
    if (!home?.team || !away?.team) return [];
    const homeTeam = mapTeam(home.team, home.records);
    const awayTeam = mapTeam(away.team, away.records);
    const teamByEspnId = new Map<string, Team>();
    if (home.team.id) teamByEspnId.set(home.team.id, homeTeam);
    if (away.team.id) teamByEspnId.set(away.team.id, awayTeam);
    const raw = await this.fetchAllPlays(cleanId);
    return mapPlays(raw, cleanId, teamByEspnId, homeTeam);
  }

  /**
   * Real ESPN highlight clips for one game, from the /videos endpoint.
   * Normalised to VideoClip; clips with no playable MP4 are dropped.
   * Cached 5 minutes per game. An empty array is a real answer — not
   * every game has clips — so it is cached too.
   */
  async getEventVideos(eventId: string): Promise<VideoClip[]> {
    const cleanId = eventId.replace(/^espn-/, '');
    if (!/^\d+$/.test(cleanId)) return [];
    const now = Date.now();
    const cached = videosCache.get(cleanId);
    if (cached && now - cached.at < VIDEOS_TTL_MS) return cached.clips;

    const res = await espnFetch<EspnVideosResponse>(videosUrl(this.league, cleanId));
    const clips: VideoClip[] = [];
    for (const v of res.videos ?? []) {
      const mp4Url =
        v.links?.source?.href ?? v.links?.mobile?.source?.href ?? null;
      if (!mp4Url) continue; // no playable file — not usable in the loop
      clips.push({
        id: String(v.id ?? ''),
        headline: v.headline ?? '',
        description: v.description ?? '',
        durationSeconds: typeof v.duration === 'number' ? v.duration : 0,
        thumbnailUrl: v.thumbnail ?? null,
        mp4Url,
        hlsUrl: v.links?.source?.HLS?.href ?? null,
        expiresAt: v.timeRestrictions?.expirationDate ?? null,
      });
    }
    videosCache.set(cleanId, { at: now, clips });
    return clips;
  }

  /**
   * ISO kickoff of the next scheduled (pregame) game on the scoreboard,
   * or null when nothing is scheduled. Used by the Always On countdown.
   */
  async getNextKickoffAt(): Promise<string | null> {
    const events = await this.getScoreboardEvents();
    let soonest: number | null = null;
    for (const event of events) {
      const comp = event.competitions?.[0];
      if (!comp?.date) continue;
      if (mapPhase(comp.status) !== 'pregame') continue;
      const t = Date.parse(comp.date);
      if (!Number.isFinite(t)) continue;
      if (soonest === null || t < soonest) soonest = t;
    }
    return soonest === null ? null : new Date(soonest).toISOString();
  }

  /** A "tick" for live data is a refresh — ESPN advances the game, not us. */
  async tick(gameId: string): Promise<GameState | null> {
    gameCache.delete(gameId.replace(/^espn-/, ''));
    return this.getGameState(gameId);
  }

  private async fetchAllPlays(eventId: string): Promise<EspnPlay[]> {
    const first = await espnFetch<EspnPlaysResponse>(playsUrl(this.league, eventId, 1));
    const items = first.items ?? [];
    const pageCount = first.pageCount ?? 1;
    if (pageCount <= 1) return items;
    const last = await espnFetch<EspnPlaysResponse>(playsUrl(this.league, eventId, pageCount));
    // Merge: first page (early plays) + last page (recent plays).
    // For a full log we would page through everything; the broadcast only
    // needs the recent tail plus the opening plays for context, so two
    // pages are enough and keep us well inside ESPN's rate guidance.
    const seen = new Set(items.map((p) => p.id));
    for (const p of last.items ?? []) {
      if (!seen.has(p.id)) items.push(p);
    }
    return items.sort((a, b) => toInt(a.sequenceNumber, 0) - toInt(b.sequenceNumber, 0));
  }

  private async buildGameState(
    eventId: string,
    summary: EspnSummary,
    boardEvent?: EspnEvent,
  ): Promise<GameState | null> {
    const comp = summary.header?.competitions?.[0];
    if (!comp) return null;
    const home = comp.competitors?.find((c) => c.homeAway === 'home');
    const away = comp.competitors?.find((c) => c.homeAway === 'away');
    if (!home?.team || !away?.team) return null;

    // The summary's competitors carry no `records` — the scoreboard
    // event does (e.g. overall "9-3"). Prefer the board event's records
    // and fall back to the summary's, so team records never read 0-0.
    const boardComp = boardEvent?.competitions?.[0];
    const boardHome = boardComp?.competitors?.find((c) => c.homeAway === 'home');
    const boardAway = boardComp?.competitors?.find((c) => c.homeAway === 'away');
    const homeTeam = mapTeam(home.team, boardHome?.records ?? home.records);
    const awayTeam = mapTeam(away.team, boardAway?.records ?? away.records);
    const teamByEspnId = new Map<string, Team>();
    if (home.team.id) teamByEspnId.set(home.team.id, homeTeam);
    if (away.team.id) teamByEspnId.set(away.team.id, awayTeam);

    // The summary's status block carries no period/clock fields — the
    // scoreboard event does. Use it when available; without it a live
    // game would show Q1 / 0:00 and a final would lose its quarter.
    const boardStatus = boardEvent?.competitions?.[0]?.status;
    const status = boardStatus ?? comp.status;
    const phase = mapPhase(status);
    let quarter =
      phase === 'pregame'
        ? 1
        : Math.max(1, boardStatus?.period ?? comp.status?.period ?? 1);
    let clockSeconds =
      phase === 'pregame'
        ? 900
        : phase === 'postgame'
          ? 0
          : parseClockSeconds(boardStatus ?? comp.status);

    const boxscoreTeams = summary.boxscore?.teams ?? [];
    const homeStatsRaw = boxscoreTeams.find((t) => t.team?.abbreviation === homeTeam.abbreviation)
      ?.statistics;
    const awayStatsRaw = boxscoreTeams.find((t) => t.team?.abbreviation === awayTeam.abbreviation)
      ?.statistics;
    const players = mapPlayers(summary.boxscore?.players, teamByEspnId);

    let plays: PlayEvent[] = [];
    if (phase !== 'pregame') {
      try {
        const rawPlays = await this.fetchAllPlays(eventId);
        plays = mapPlays(rawPlays, eventId, teamByEspnId, homeTeam);
      } catch {
        // Play-by-play is a nice-to-have; a failure must not kill the
        // scoreboard. The scoring plays from the summary still give the
        // broadcast something truthful to show.
        plays = [];
      }
    }
    const lastPlay = plays.length > 0 ? plays[plays.length - 1] : null;

    // If the scoreboard had no period to read (summary-only fallback),
    // take the quarter from the last real play — never leave a live or
    // final game sitting at Q1.
    if (phase !== 'pregame' && lastPlay && (!boardStatus || boardStatus.period == null)) {
      quarter = Math.max(quarter, lastPlay.quarter);
    }

    // Current down/distance/possession: prefer the last play's end state,
    // then the live `situation` block if ESPN provides one, then the
    // pregame kickoff defaults. Never invent a down that ESPN did not give.
    let down = 1;
    let distance = 10;
    let yardLine = 25;
    let possessionTeamId = awayTeam.id; // away receives the opening kickoff
    if (phase === 'live' || phase === 'halftime') {
      if (lastPlay) {
        down = lastPlay.down;
        distance = lastPlay.distance;
        yardLine = lastPlay.yardLine;
        possessionTeamId = lastPlay.possessionTeamId;
      }
      const sit = comp.situation;
      if (sit) {
        if (typeof sit.down === 'number' && sit.down > 0) down = sit.down;
        if (typeof sit.distance === 'number' && sit.distance > 0) distance = sit.distance;
        if (typeof sit.yardLine === 'number' && sit.yardLine > 0) yardLine = sit.yardLine;
      }
    }

    const snapshotId =
      `espn-${eventId}-${toInt(home.score)}-${toInt(away.score)}-` +
      `${quarter}-${clockSeconds}-${plays.length}-${lastPlay?.id ?? 'none'}`;

    return {
      id: `espn-${eventId}`,
      week: weekNumber(summary.header?.week),
      homeTeam,
      awayTeam,
      homeScore: toInt(home.score),
      awayScore: toInt(away.score),
      quarter,
      clockSeconds,
      possessionTeamId,
      down,
      distance,
      yardLine,
      phase,
      plays,
      lastPlay,
      homeStats: mapTeamStats(homeStatsRaw),
      awayStats: mapTeamStats(awayStatsRaw),
      players,
      pregameTicksRemaining: 0,
      halftimeTicksRemaining: 0,
      startedAt: comp.date ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      snapshotId,
    };
  }
}

/**
 * Featured-game selection, same judgement as the sim's watchability
 * scorer: live games lead, then close/high-scoring games. Pregame games
 * are ranked by kickoff time (soonest first) so the broadcast leads
 * with the game about to start.
 */
export function pickFeaturedEvent(events: EspnEvent[]): EspnEvent | null {
  if (events.length === 0) return null;
  const score = (event: EspnEvent): number => {
    const comp = event.competitions?.[0];
    if (!comp) return -1;
    const home = comp.competitors?.find((c) => c.homeAway === 'home');
    const away = comp.competitors?.find((c) => c.homeAway === 'away');
    const total = toInt(home?.score) + toInt(away?.score);
    const diff = Math.abs(toInt(home?.score) - toInt(away?.score));
    const phase = mapPhase(comp.status);
    if (phase === 'live') return 50 + total * 2 - diff * 3;
    if (phase === 'halftime') return 20 + total * 2 - diff * 3;
    if (phase === 'pregame') {
      const kickoff = event.date ? Date.parse(event.date) : Number.POSITIVE_INFINITY;
      const hoursAway = Number.isFinite(kickoff) ? (kickoff - Date.now()) / 3_600_000 : 999;
      return 10 - Math.min(9, Math.max(0, hoursAway));
    }
    return 5 + total * 2 - diff * 3; // postgame
  };
  return [...events].sort((a, b) => score(b) - score(a))[0];
}
