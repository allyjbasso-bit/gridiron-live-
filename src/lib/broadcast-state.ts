import type {
  BroadcastPhase,
  BroadcastScene,
  BroadcastStatus,
  PersonalityId,
} from './types';

/**
 * Broadcast state machine + reconnection helpers.
 *
 * Scenes are chosen deterministically from the game phase and the number
 * of plays that have happened, so every viewer (and the OBS capture)
 * sees the same show. An admin override always wins over the rotation.
 */

export const SCENE_ROTATION: BroadcastScene[] = [
  'scoreboard',
  'playbyplay',
  'stats',
  'players',
];

/** Rotate scenes every N plays while the game is live. */
export const SCENE_ROTATION_EVERY_PLAYS = 4;

export function sceneForPhase(
  phase: BroadcastPhase,
  playCount: number,
  override: BroadcastScene | null,
): BroadcastScene {
  if (override) return override;
  switch (phase) {
    case 'pregame':
      return 'pregame';
    case 'halftime':
      return 'halftime';
    case 'postgame':
      return 'postgame';
    case 'live':
    default: {
      const step = Math.floor(playCount / SCENE_ROTATION_EVERY_PLAYS);
      return SCENE_ROTATION[step % SCENE_ROTATION.length];
    }
  }
}

/**
 * Exponential backoff with jitter for reconnection attempts.
 * attempt is 0-based. Caps at 30s.
 */
export function backoffMs(attempt: number): number {
  const base = Math.min(30000, 1000 * Math.pow(2, attempt));
  return base + Math.floor(Math.random() * 500);
}

/**
 * In-memory broadcast status. This is the control-plane state the admin
 * dashboard writes and the broadcast page reads (via /api/game).
 * In production, persist this row in the `broadcasts` table instead of
 * memory so restarts and multi-instance Vercel deployments stay in sync.
 */
const status: BroadcastStatus = {
  isLive: false,
  currentGameId: null,
  sceneOverride: null,
  personality: 'max',
  ttsMuted: false,
  startedAt: null,
};

export function getBroadcastStatus(): BroadcastStatus {
  return { ...status };
}

export function updateBroadcastStatus(
  patch: Partial<BroadcastStatus>,
): BroadcastStatus {
  Object.assign(status, patch);
  return getBroadcastStatus();
}

export function setPersonality(id: PersonalityId): BroadcastStatus {
  status.personality = id;
  return getBroadcastStatus();
}
