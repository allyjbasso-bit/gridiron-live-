import { NextRequest, NextResponse } from 'next/server';
import { resolveActiveProvider } from '@/lib/data-provider';
import {
  getBroadcastStatus,
  updateBroadcastStatus,
} from '@/lib/broadcast-state';
import type { BroadcastScene, PersonalityId } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * GET /api/game — current game state for the broadcast + admin.
 *   ?game=<id>  select a game (default: auto-selected featured game)
 *   ?tick=1     advance the simulation one play before responding
 *               (for ESPN, a tick is a refresh — ESPN advances the game)
 *
 * The response always says which data source is on screen:
 *   source: 'espn-live' | 'sim-fallback' | 'licensed-live'
 *   sourceNote: human-readable explanation (e.g. why the simulator is
 *   showing instead of live data).
 *
 * POST /api/game — admin control actions:
 *   { action: 'start' | 'stop' }
 *   { action: 'select', gameId: string | null }
 *   { action: 'scene', scene: BroadcastScene | null }
 *   { action: 'personality', personality: PersonalityId }
 *   { action: 'tts', muted: boolean }
 *   { action: 'tick', gameId?: string }
 */
export async function GET(req: NextRequest) {
  const { provider, source, sourceNote } = await resolveActiveProvider();
  const { searchParams } = new URL(req.url);
  const requestedId = searchParams.get('game');
  const shouldTick = searchParams.get('tick') === '1';

  const games = await provider.getLiveGames();
  const status = getBroadcastStatus();
  const preferredId = requestedId ?? status.currentGameId;

  let game = preferredId ? await provider.getGameState(preferredId) : null;
  if (!game) game = await provider.getFeaturedGame();
  if (shouldTick && game) {
    game = (await provider.tick(game.id)) ?? game;
  }

  return NextResponse.json({ game, games, status, source, sourceNote });
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as Record<string, unknown>;
  const action = body.action as string | undefined;
  const { provider, source, sourceNote } = await resolveActiveProvider();

  switch (action) {
    case 'start': {
      updateBroadcastStatus({ isLive: true, startedAt: new Date().toISOString() });
      break;
    }
    case 'stop': {
      updateBroadcastStatus({ isLive: false, startedAt: null });
      break;
    }
    case 'select': {
      const gameId = typeof body.gameId === 'string' ? body.gameId : null;
      updateBroadcastStatus({ currentGameId: gameId });
      break;
    }
    case 'scene': {
      const scene = (typeof body.scene === 'string' ? body.scene : null) as BroadcastScene | null;
      updateBroadcastStatus({ sceneOverride: scene });
      break;
    }
    case 'personality': {
      const personality = body.personality as PersonalityId;
      if (personality !== 'max' && personality !== 'dana') {
        return NextResponse.json({ error: 'Unknown personality' }, { status: 400 });
      }
      updateBroadcastStatus({ personality });
      break;
    }
    case 'tts': {
      updateBroadcastStatus({ ttsMuted: body.muted === true });
      break;
    }
    case 'tick': {
      const gameId =
        typeof body.gameId === 'string'
          ? body.gameId
          : getBroadcastStatus().currentGameId ?? (await provider.getFeaturedGame())?.id;
      if (gameId) await provider.tick(gameId);
      break;
    }
    default:
      return NextResponse.json({ error: `Unknown action: ${action ?? 'none'}` }, { status: 400 });
  }

  const status = getBroadcastStatus();
  const game = status.currentGameId
    ? await provider.getGameState(status.currentGameId)
    : await provider.getFeaturedGame();
  return NextResponse.json({ status, game, source, sourceNote });
}
