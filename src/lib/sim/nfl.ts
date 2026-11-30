import type {
  GameState,
  PlayEvent,
  PlayType,
  Player,
  PlayerPosition,
  PlayerStats,
  Team,
  TeamGameStats,
} from '../types';

/**
 * Deterministic simulated NFL engine.
 *
 * - Real team names / cities / abbreviations (facts about the league).
 * - ALL player names are fictional and generated from name lists, so no
 *   real person's statistics are ever invented. Rosters are generated
 *   per team from a seeded RNG and are identical on every run.
 * - One tick = one play. The clock, downs, yard line, scoring and stats
 *   are all derived from the play log, never asserted.
 * - Phases: pregame (3 ticks) -> live -> halftime (4 ticks after Q2)
 *   -> live (Q3-Q4) -> postgame.
 */

export const QUARTER_SECONDS = 900; // 15:00
export const PREGAME_TICKS = 3;
export const HALFTIME_TICKS = 4;

const FIRST_NAMES = [
  'Marcus', 'Jordan', 'Tyler', 'Darius', 'Cole', 'Jalen', 'Bryce', 'Andre',
  'Caleb', 'Devon', 'Ethan', 'Malik', 'Noah', 'Owen', 'Quincy', 'Rashad',
  'Sean', 'Terrell', 'Victor', 'Wesley', 'Xavier', 'Zane', 'Aaron', 'Brandon',
  'Cameron', 'Derek', 'Elijah', 'Frank', 'Gabe', 'Hassan', 'Isaiah', 'Jared',
  'Kyle', 'Liam', 'Mason', 'Nathan', 'Oscar', 'Patrick', 'Ryan', 'Sam',
  'Trent', 'Vince', 'Will', 'Zach',
];

const LAST_NAMES = [
  'Carter', 'Bennett', 'Hayes', 'Sullivan', 'Ortiz', 'Fleming', 'Walters',
  'Greene', 'Bishop', 'Lawson', 'Parker', 'Reed', 'Foster', 'Bryant',
  'Walsh', 'Ingram', 'Coleman', 'Hawkins', 'Griffin', 'Mendez', 'Thornton',
  'Barker', 'Ellis', 'Norton', 'Pierce', 'Quinn', 'Sutton', 'Turner',
  'Underwood', 'Wheeler', 'Yates', 'Zamora', 'Anderson', 'Brooks',
  'Chambers', 'Dawson',
];

/** FNV-1a string hash, used to seed per-team / per-game RNGs. */
export function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic PRNG (mulberry32). Same seed => same sequence, every run. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const NFL_TEAMS: Team[] = [
  { id: 'ari', city: 'Arizona', name: 'Cardinals', abbreviation: 'ARI', primaryColor: '#97233F', secondaryColor: '#000000', wins: 0, losses: 0 },
  { id: 'atl', city: 'Atlanta', name: 'Falcons', abbreviation: 'ATL', primaryColor: '#A71930', secondaryColor: '#000000', wins: 0, losses: 0 },
  { id: 'bal', city: 'Baltimore', name: 'Ravens', abbreviation: 'BAL', primaryColor: '#241773', secondaryColor: '#000000', wins: 0, losses: 0 },
  { id: 'buf', city: 'Buffalo', name: 'Bills', abbreviation: 'BUF', primaryColor: '#00338D', secondaryColor: '#C60C30', wins: 0, losses: 0 },
  { id: 'car', city: 'Carolina', name: 'Panthers', abbreviation: 'CAR', primaryColor: '#0085CA', secondaryColor: '#101820', wins: 0, losses: 0 },
  { id: 'chi', city: 'Chicago', name: 'Bears', abbreviation: 'CHI', primaryColor: '#0B162A', secondaryColor: '#C83803', wins: 0, losses: 0 },
  { id: 'cin', city: 'Cincinnati', name: 'Bengals', abbreviation: 'CIN', primaryColor: '#FB4F14', secondaryColor: '#000000', wins: 0, losses: 0 },
  { id: 'cle', city: 'Cleveland', name: 'Browns', abbreviation: 'CLE', primaryColor: '#311D00', secondaryColor: '#FF3C00', wins: 0, losses: 0 },
  { id: 'dal', city: 'Dallas', name: 'Cowboys', abbreviation: 'DAL', primaryColor: '#003594', secondaryColor: '#869397', wins: 0, losses: 0 },
  { id: 'den', city: 'Denver', name: 'Broncos', abbreviation: 'DEN', primaryColor: '#FB4F14', secondaryColor: '#002244', wins: 0, losses: 0 },
  { id: 'det', city: 'Detroit', name: 'Lions', abbreviation: 'DET', primaryColor: '#0076B6', secondaryColor: '#B0B7BC', wins: 0, losses: 0 },
  { id: 'gb', city: 'Green Bay', name: 'Packers', abbreviation: 'GB', primaryColor: '#203731', secondaryColor: '#FFB612', wins: 0, losses: 0 },
  { id: 'hou', city: 'Houston', name: 'Texans', abbreviation: 'HOU', primaryColor: '#03202F', secondaryColor: '#A71930', wins: 0, losses: 0 },
  { id: 'ind', city: 'Indianapolis', name: 'Colts', abbreviation: 'IND', primaryColor: '#002C5F', secondaryColor: '#A2AAAD', wins: 0, losses: 0 },
  { id: 'jax', city: 'Jacksonville', name: 'Jaguars', abbreviation: 'JAX', primaryColor: '#006778', secondaryColor: '#D7A22A', wins: 0, losses: 0 },
  { id: 'kc', city: 'Kansas City', name: 'Chiefs', abbreviation: 'KC', primaryColor: '#E31837', secondaryColor: '#FFB81C', wins: 0, losses: 0 },
  { id: 'lv', city: 'Las Vegas', name: 'Raiders', abbreviation: 'LV', primaryColor: '#000000', secondaryColor: '#A5ACAF', wins: 0, losses: 0 },
  { id: 'lac', city: 'Los Angeles', name: 'Chargers', abbreviation: 'LAC', primaryColor: '#0080C6', secondaryColor: '#FFC20E', wins: 0, losses: 0 },
  { id: 'lar', city: 'Los Angeles', name: 'Rams', abbreviation: 'LAR', primaryColor: '#003594', secondaryColor: '#FFD100', wins: 0, losses: 0 },
  { id: 'mia', city: 'Miami', name: 'Dolphins', abbreviation: 'MIA', primaryColor: '#008E97', secondaryColor: '#FC4C02', wins: 0, losses: 0 },
  { id: 'min', city: 'Minnesota', name: 'Vikings', abbreviation: 'MIN', primaryColor: '#4F2683', secondaryColor: '#FFC62F', wins: 0, losses: 0 },
  { id: 'ne', city: 'New England', name: 'Patriots', abbreviation: 'NE', primaryColor: '#002244', secondaryColor: '#C60C30', wins: 0, losses: 0 },
  { id: 'no', city: 'New Orleans', name: 'Saints', abbreviation: 'NO', primaryColor: '#D3BC8E', secondaryColor: '#101820', wins: 0, losses: 0 },
  { id: 'nyg', city: 'New York', name: 'Giants', abbreviation: 'NYG', primaryColor: '#0B2265', secondaryColor: '#A71930', wins: 0, losses: 0 },
  { id: 'nyj', city: 'New York', name: 'Jets', abbreviation: 'NYJ', primaryColor: '#125740', secondaryColor: '#000000', wins: 0, losses: 0 },
  { id: 'phi', city: 'Philadelphia', name: 'Eagles', abbreviation: 'PHI', primaryColor: '#004C54', secondaryColor: '#A5ACAF', wins: 0, losses: 0 },
  { id: 'pit', city: 'Pittsburgh', name: 'Steelers', abbreviation: 'PIT', primaryColor: '#FFB612', secondaryColor: '#101820', wins: 0, losses: 0 },
  { id: 'sf', city: 'San Francisco', name: '49ers', abbreviation: 'SF', primaryColor: '#AA0000', secondaryColor: '#B3995D', wins: 0, losses: 0 },
  { id: 'sea', city: 'Seattle', name: 'Seahawks', abbreviation: 'SEA', primaryColor: '#002244', secondaryColor: '#69BE28', wins: 0, losses: 0 },
  { id: 'tb', city: 'Tampa Bay', name: 'Buccaneers', abbreviation: 'TB', primaryColor: '#D50A0A', secondaryColor: '#FF7900', wins: 0, losses: 0 },
  { id: 'ten', city: 'Tennessee', name: 'Titans', abbreviation: 'TEN', primaryColor: '#0C2340', secondaryColor: '#4B92DB', wins: 0, losses: 0 },
  { id: 'wsh', city: 'Washington', name: 'Commanders', abbreviation: 'WSH', primaryColor: '#5A1414', secondaryColor: '#FFB612', wins: 0, losses: 0 },
];

export function getTeam(id: string): Team | undefined {
  return NFL_TEAMS.find((t) => t.id === id);
}

function emptyPlayerStats(): PlayerStats {
  return {
    passingYards: 0, passingTDs: 0, completions: 0, attempts: 0, interceptions: 0,
    rushingYards: 0, rushingTDs: 0, carries: 0, receptions: 0, receivingYards: 0,
    receivingTDs: 0, tackles: 0, sacks: 0, defensiveINTs: 0,
    fieldGoalsMade: 0, fieldGoalsAttempted: 0, extraPointsMade: 0,
  };
}

function emptyTeamStats(): TeamGameStats {
  return {
    totalYards: 0, passingYards: 0, rushingYards: 0, firstDowns: 0, turnovers: 0,
    thirdDownMade: 0, thirdDownAttempts: 0, timeOfPossessionSeconds: 0,
    penalties: 0, penaltyYards: 0,
  };
}

/** Build a 12-man fictional roster for a team (same names on every run). */
export function buildRoster(team: Team): Player[] {
  const rng = mulberry32(hashString(team.id));
  const used = new Set<string>();
  const pickName = (): string => {
    let name = '';
    do {
      name = `${FIRST_NAMES[Math.floor(rng() * FIRST_NAMES.length)]} ${LAST_NAMES[Math.floor(rng() * LAST_NAMES.length)]}`;
    } while (used.has(name));
    used.add(name);
    return name;
  };
  const slots: Array<{ position: PlayerPosition; number: number }> = [
    { position: 'QB', number: 12 },
    { position: 'RB', number: 24 },
    { position: 'RB', number: 31 },
    { position: 'WR', number: 11 },
    { position: 'WR', number: 84 },
    { position: 'WR', number: 17 },
    { position: 'TE', number: 87 },
    { position: 'K', number: 4 },
    { position: 'LB', number: 55 },
    { position: 'CB', number: 21 },
    { position: 'S', number: 32 },
    { position: 'DE', number: 97 },
  ];
  return slots.map((slot, i) => ({
    id: `${team.id}-p${i}`,
    name: pickName(),
    position: slot.position,
    number: slot.number,
    teamId: team.id,
    stats: emptyPlayerStats(),
  }));
}

export function createGame(
  id: string,
  week: number,
  homeTeam: Team,
  awayTeam: Team,
): GameState {
  return {
    id,
    week,
    homeTeam,
    awayTeam,
    homeScore: 0,
    awayScore: 0,
    quarter: 1,
    clockSeconds: QUARTER_SECONDS,
    possessionTeamId: awayTeam.id, // away receives the opening kickoff
    down: 1,
    distance: 10,
    yardLine: 25,
    phase: 'pregame',
    plays: [],
    lastPlay: null,
    homeStats: emptyTeamStats(),
    awayStats: emptyTeamStats(),
    players: [...buildRoster(homeTeam), ...buildRoster(awayTeam)],
    pregameTicksRemaining: PREGAME_TICKS,
    halftimeTicksRemaining: HALFTIME_TICKS,
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    snapshotId: `${id}-0`,
  };
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

function cloneGame(game: GameState): GameState {
  return JSON.parse(JSON.stringify(game)) as GameState;
}

interface TickContext {
  game: GameState;
  rng: () => number;
  sequence: number;
}

function pushPlay(
  ctx: TickContext,
  fields: Omit<PlayEvent, 'id' | 'gameId' | 'sequence' | 'homeScore' | 'awayScore'>,
): PlayEvent {
  const play: PlayEvent = {
    id: `${ctx.game.id}-play-${ctx.sequence}`,
    gameId: ctx.game.id,
    sequence: ctx.sequence,
    homeScore: ctx.game.homeScore,
    awayScore: ctx.game.awayScore,
    ...fields,
  };
  ctx.game.plays.push(play);
  ctx.game.lastPlay = play;
  ctx.sequence += 1;
  return play;
}

function teamStatsFor(game: GameState, teamId: string): TeamGameStats {
  return teamId === game.homeTeam.id ? game.homeStats : game.awayStats;
}

function addScore(game: GameState, teamId: string, points: number): void {
  if (teamId === game.homeTeam.id) game.homeScore += points;
  else game.awayScore += points;
}

function startDrive(game: GameState, teamId: string, yardLine: number): void {
  game.possessionTeamId = teamId;
  game.down = 1;
  game.distance = 10;
  game.yardLine = Math.min(99, Math.max(1, yardLine));
}

function kickoff(ctx: TickContext, kickingTeamId: string): void {
  const receivingId =
    kickingTeamId === ctx.game.homeTeam.id ? ctx.game.awayTeam.id : ctx.game.homeTeam.id;
  const receiving = receivingId === ctx.game.homeTeam.id ? ctx.game.homeTeam : ctx.game.awayTeam;
  pushPlay(ctx, {
    quarter: ctx.game.quarter,
    clockSeconds: ctx.game.clockSeconds,
    down: 1,
    distance: 10,
    yardLine: 25,
    possessionTeamId: receivingId,
    type: 'kickoff',
    description: `Kickoff — ${receiving.city} ${receiving.name} take over at their own 25.`,
    yards: 0,
    playerIds: [],
  });
  startDrive(ctx.game, receivingId, 25);
}

/** Advance the simulation by exactly one play. Pure apart from the clock. */
export function tickGame(prev: GameState): GameState {
  const game = cloneGame(prev);
  // Deterministic RNG for this tick: seed = game id + number of plays so far.
  const rng = mulberry32(hashString(game.id) + game.plays.length * 7919 + 13);
  const ctx: TickContext = { game, rng, sequence: game.plays.length + 1 };

  if (game.phase === 'postgame') return game;

  if (game.phase === 'pregame') {
    game.pregameTicksRemaining -= 1;
    if (game.pregameTicksRemaining <= 0) {
      game.phase = 'live';
      game.quarter = 1;
      game.clockSeconds = QUARTER_SECONDS;
      kickoff(ctx, game.homeTeam.id);
    }
    game.updatedAt = new Date().toISOString();
    game.snapshotId = `${game.id}-${game.plays.length}`;
    return game;
  }

  if (game.phase === 'halftime') {
    game.halftimeTicksRemaining -= 1;
    if (game.halftimeTicksRemaining <= 0) {
      game.phase = 'live';
      game.quarter = 3;
      game.clockSeconds = QUARTER_SECONDS;
      kickoff(ctx, game.awayTeam.id);
    }
    game.updatedAt = new Date().toISOString();
    game.snapshotId = `${game.id}-${game.plays.length}`;
    return game;
  }

  // ---- Live play ----
  const offId = game.possessionTeamId;
  const defId = offId === game.homeTeam.id ? game.awayTeam.id : game.homeTeam.id;
  const offTeam = offId === game.homeTeam.id ? game.homeTeam : game.awayTeam;
  const offStats = teamStatsFor(game, offId);
  const qb = game.players.find((p) => p.teamId === offId && p.position === 'QB');
  const rbs = game.players.filter((p) => p.teamId === offId && p.position === 'RB');
  const receivers = game.players.filter(
    (p) => p.teamId === offId && (p.position === 'WR' || p.position === 'TE'),
  );
  const kicker = game.players.find((p) => p.teamId === offId && p.position === 'K');
  const rusher = rbs[Math.floor(rng() * rbs.length)];
  const receiver = receivers[Math.floor(rng() * receivers.length)];
  const defender = game.players.find((p) => p.teamId === defId && p.position === 'DE');
  const db = game.players.find((p) => p.teamId === defId && p.position === 'CB');

  const runoff = 25 + Math.floor(rng() * 20); // seconds burned by the play
  const downBefore = game.down;
  const distanceBefore = game.distance;
  const yardLineBefore = game.yardLine;

  let desc = '';
  let yards = 0;
  let type: PlayType = 'run';
  let turnover = false;
  let scored = 0;
  let scoringPlay = false;

  if (downBefore === 4) {
    if (yardLineBefore >= 62 && kicker) {
      // Field-goal attempt.
      kicker.stats.fieldGoalsAttempted += 1;
      const dist = 100 - yardLineBefore + 17;
      if (rng() < 0.85) {
        kicker.stats.fieldGoalsMade += 1;
        scored = 3;
        scoringPlay = true;
        type = 'field-goal';
        desc = `${kicker.name} is good from ${dist} yards out. ${offTeam.abbreviation} adds three.`;
      } else {
        type = 'field-goal';
        desc = `${kicker.name}'s ${dist}-yard attempt is no good. Turnover on downs.`;
        turnover = true;
      }
    } else if (yardLineBefore >= 45 && distanceBefore <= 2 && rng() < 0.5) {
      // Going for it on 4th-and-short — fall through to a run below.
      yards = 1 + Math.floor(rng() * 4);
      type = 'run';
      if (rusher) {
        rusher.stats.carries += 1;
        rusher.stats.rushingYards += yards;
      }
      desc = `${offTeam.abbreviation} go for it — ${rusher ? rusher.name : 'the back'} picks up ${yards}.`;
    } else {
      // Punt.
      type = 'punt';
      const returnYard = 20 + Math.floor(rng() * 15);
      desc = `${offTeam.abbreviation} punt it away. ${defId === game.homeTeam.id ? game.homeTeam.abbreviation : game.awayTeam.abbreviation} take over at their own ${returnYard}.`;
      pushPlay(ctx, {
        quarter: game.quarter,
        clockSeconds: game.clockSeconds,
        down: downBefore,
        distance: distanceBefore,
        yardLine: yardLineBefore,
        possessionTeamId: offId,
        type,
        description: desc,
        yards: 0,
        playerIds: [],
      });
      game.clockSeconds = Math.max(0, game.clockSeconds - runoff);
      offStats.timeOfPossessionSeconds += runoff;
      startDrive(game, defId, returnYard);
      return endOfPlayBookkeeping(ctx, runoff);
    }
  } else {
    const roll = rng();
    if (roll < 0.42) {
      // Run.
      type = 'run';
      yards = Math.floor(rng() * 12); // 0-11
      if (rng() < 0.015) {
        turnover = true;
        desc = `FUMBLE! ${rusher ? rusher.name : 'The runner'} loses it — ${defId === game.homeTeam.id ? game.homeTeam.abbreviation : game.awayTeam.abbreviation} recover.`;
      } else {
        if (rusher) {
          rusher.stats.carries += 1;
          rusher.stats.rushingYards += yards;
        }
        offStats.rushingYards += yards;
        desc =
          yards === 0
            ? `${rusher ? rusher.name : 'The back'} is stopped at the line. No gain.`
            : `${rusher ? rusher.name : 'The back'} runs for ${yards} yards.`;
      }
    } else if (roll < 0.94) {
      // Pass.
      if (qb) qb.stats.attempts += 1;
      if (rng() < 0.03) {
        // Interception.
        type = 'turnover';
        turnover = true;
        if (qb) qb.stats.interceptions += 1;
        if (db) db.stats.defensiveINTs += 1;
        desc = `INTERCEPTED! ${db ? db.name : 'The corner'} picks off ${qb ? qb.name : 'the quarterback'}.`;
      } else if (rng() < 0.62) {
        type = 'pass';
        const deep = rng() < 0.15;
        yards = deep ? 25 + Math.floor(rng() * 21) : 3 + Math.floor(rng() * 19);
        if (qb) {
          qb.stats.completions += 1;
          qb.stats.passingYards += yards;
        }
        if (receiver) {
          receiver.stats.receptions += 1;
          receiver.stats.receivingYards += yards;
        }
        offStats.passingYards += yards;
        desc = `${qb ? qb.name : 'The quarterback'} completes it to ${receiver ? receiver.name : 'the receiver'} for ${yards} yards.`;
      } else {
        type = 'pass';
        yards = 0;
        desc = `${qb ? qb.name : 'The quarterback'}'s pass falls incomplete.`;
      }
    } else {
      // Sack.
      type = 'sack';
      yards = -(4 + Math.floor(rng() * 6));
      if (defender) defender.stats.sacks += 1;
      desc = `SACK! ${defender ? defender.name : 'The edge rusher'} drops ${qb ? qb.name : 'the quarterback'} for a loss of ${Math.abs(yards)}.`;
    }
  }

  // Apply yardage and scoring.
  if (!turnover || type === 'field-goal') {
    game.yardLine = Math.min(100, Math.max(0, game.yardLine + yards));
  }
  if (scored > 0) {
    addScore(game, offId, scored);
    if (type === 'field-goal') {
      pushPlay(ctx, {
        quarter: game.quarter,
        clockSeconds: game.clockSeconds,
        down: downBefore,
        distance: distanceBefore,
        yardLine: yardLineBefore,
        possessionTeamId: offId,
        type,
        description: desc,
        yards: 0,
        playerIds: kicker ? [kicker.id] : [],
      });
      game.clockSeconds = Math.max(0, game.clockSeconds - runoff);
      offStats.timeOfPossessionSeconds += runoff;
      kickoff(ctx, offId);
      return endOfPlayBookkeeping(ctx, runoff);
    }
  }

  // Touchdown?
  if (!turnover && game.yardLine >= 100) {
    const tdPoints = 6;
    addScore(game, offId, tdPoints);
    scoringPlay = true;
    if (type === 'pass' && qb) qb.stats.passingTDs += 1;
    if (type === 'pass' && receiver) receiver.stats.receivingTDs += 1;
    if (type === 'run' && rusher) rusher.stats.rushingTDs += 1;
    desc = `TOUCHDOWN ${offTeam.city.toUpperCase()}! ${desc.replace(/\.$/, '')} — ${offTeam.abbreviation} find the end zone.`;
    // Extra point.
    const xpGood = rng() < 0.97;
    if (xpGood && kicker) {
      kicker.stats.extraPointsMade += 1;
      addScore(game, offId, 1);
      desc += ' Extra point is good.';
    } else {
      desc += ' Extra point is no good.';
    }
    pushPlay(ctx, {
      quarter: game.quarter,
      clockSeconds: game.clockSeconds,
      down: downBefore,
      distance: distanceBefore,
      yardLine: yardLineBefore,
      possessionTeamId: offId,
      type: 'touchdown',
      description: desc,
      yards,
      playerIds: [qb?.id, receiver?.id, rusher?.id].filter((x): x is string => Boolean(x)),
    });
    game.clockSeconds = Math.max(0, game.clockSeconds - runoff);
    offStats.timeOfPossessionSeconds += runoff;
    kickoff(ctx, offId);
    return endOfPlayBookkeeping(ctx, runoff);
  }

  // Turnover (interception / fumble / failed 4th down / missed FG).
  if (turnover) {
    offStats.turnovers += 1;
    const spot = type === 'field-goal' ? 100 - yardLineBefore : 25;
    pushPlay(ctx, {
      quarter: game.quarter,
      clockSeconds: game.clockSeconds,
      down: downBefore,
      distance: distanceBefore,
      yardLine: yardLineBefore,
      possessionTeamId: offId,
      type: type === 'field-goal' ? 'field-goal' : 'turnover',
      description: desc,
      yards: 0,
      playerIds: [],
    });
    game.clockSeconds = Math.max(0, game.clockSeconds - runoff);
    offStats.timeOfPossessionSeconds += runoff;
    startDrive(game, defId, spot);
    return endOfPlayBookkeeping(ctx, runoff);
  }

  // Normal play: downs and first downs.
  const gainedFirstDown = yards >= distanceBefore;
  if (downBefore === 3) {
    offStats.thirdDownAttempts += 1;
    if (gainedFirstDown) offStats.thirdDownMade += 1;
  }
  if (gainedFirstDown) {
    offStats.firstDowns += 1;
    game.down = 1;
    game.distance = Math.min(10, 100 - game.yardLine);
  } else {
    game.down = downBefore + 1;
    game.distance = distanceBefore - yards;
  }
  offStats.totalYards += Math.max(0, yards);

  pushPlay(ctx, {
    quarter: game.quarter,
    clockSeconds: game.clockSeconds,
    down: downBefore,
    distance: distanceBefore,
    yardLine: yardLineBefore,
    possessionTeamId: offId,
    type,
    description: desc,
    yards,
    playerIds: [qb?.id, receiver?.id, rusher?.id].filter((x): x is string => Boolean(x)),
  });
  game.clockSeconds = Math.max(0, game.clockSeconds - runoff);
  offStats.timeOfPossessionSeconds += runoff;
  void scoringPlay;
  return endOfPlayBookkeeping(ctx, runoff);
}

/** Quarter / halftime / final transitions after a play. */
function endOfPlayBookkeeping(ctx: TickContext, _runoff: number): GameState {
  const game = ctx.game;
  if (game.phase === 'live' && game.clockSeconds <= 0) {
    if (game.quarter === 2) {
      game.phase = 'halftime';
      game.halftimeTicksRemaining = HALFTIME_TICKS;
      pushPlay(ctx, {
        quarter: 2,
        clockSeconds: 0,
        down: 1,
        distance: 10,
        yardLine: 25,
        possessionTeamId: game.possessionTeamId,
        type: 'end-quarter',
        description: 'Halftime. Both teams head to the locker room.',
        yards: 0,
        playerIds: [],
      });
    } else if (game.quarter === 4) {
      game.phase = 'postgame';
      pushPlay(ctx, {
        quarter: 4,
        clockSeconds: 0,
        down: 1,
        distance: 10,
        yardLine: 25,
        possessionTeamId: game.possessionTeamId,
        type: 'end-game',
        description: `Final. ${game.homeScore > game.awayScore ? game.homeTeam.abbreviation : game.awayTeam.abbreviation} win it ${game.homeScore}-${game.awayScore}.`,
        yards: 0,
        playerIds: [],
      });
    } else {
      const finished = game.quarter;
      game.quarter += 1;
      game.clockSeconds = QUARTER_SECONDS;
      pushPlay(ctx, {
        quarter: finished,
        clockSeconds: 0,
        down: 1,
        distance: 10,
        yardLine: 25,
        possessionTeamId: game.possessionTeamId,
        type: 'end-quarter',
        description: `End of Q${finished}.`,
        yards: 0,
        playerIds: [],
      });
    }
  }
  game.updatedAt = new Date().toISOString();
  game.snapshotId = `${game.id}-${game.plays.length}`;
  return game;
}

/* ------------------------------------------------------------------ */
/* Engine singleton (in-memory). In production, persist GameState rows */
/* in Supabase and advance ticks from a cron / edge function.         */
/* ------------------------------------------------------------------ */

const engineGames = new Map<string, GameState>();

export function getEngineGames(): GameState[] {
  return [...engineGames.values()];
}

export function getEngineGame(id: string): GameState | undefined {
  return engineGames.get(id);
}

export function registerGame(game: GameState): void {
  engineGames.set(game.id, game);
}

export function tickGameById(id: string): GameState | null {
  const game = engineGames.get(id);
  if (!game) return null;
  const next = tickGame(game);
  engineGames.set(id, next);
  return next;
}

export function resetEngine(): void {
  engineGames.clear();
}
