import { NextResponse } from 'next/server';
import { resolveActiveProvider } from '@/lib/data-provider';
import { getBroadcastStatus } from '@/lib/broadcast-state';

export const dynamic = 'force-dynamic';

/**
 * GET /api/health — liveness + integration status for the admin
 * dashboard and for external monitors. Only reports WHETHER a key is
 * configured, never the key itself. Also reports the active data
 * source (`source` / `sourceNote`) so the admin can see at a glance
 * whether the broadcast is showing live ESPN data or the simulator.
 */
export async function GET() {
  const { provider, source, sourceNote } = await resolveActiveProvider();
  let gamesCount = -1;
  try {
    const games = await provider.getLiveGames();
    gamesCount = games.length;
  } catch {
    gamesCount = -1; // provider unreachable
  }

  return NextResponse.json({
    ok: gamesCount >= 0,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    provider: provider.name,
    source,
    sourceNote,
    espnReachable: source === 'espn-live',
    gamesCount,
    currentGameId: getBroadcastStatus().currentGameId,
    broadcast: getBroadcastStatus(),
    integrations: {
      supabase: Boolean(
        process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      ),
      openai: Boolean(process.env.OPENAI_API_KEY),
      elevenlabs: Boolean(process.env.ELEVENLABS_API_KEY),
      sportsApi: process.env.SPORTS_API_PROVIDER ?? 'espn',
    },
  });
}
