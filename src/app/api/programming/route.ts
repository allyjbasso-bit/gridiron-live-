import { NextResponse } from 'next/server';
import { getProgrammingState } from '@/lib/programming';

export const dynamic = 'force-dynamic';

/**
 * GET /api/programming — the Always On (24/7) schedule.
 *
 * The broadcast page polls this every 30s in ?mode=247 and switches
 * itself: live game view when mode is 'live', Top Plays of the Week
 * loop when mode is 'top-plays'. The Top Plays list is included in
 * both modes (live mode uses it for halftime and key-play replays).
 *
 * The response always says which data source is on screen, matching
 * /api/game and /api/health:
 *   source: 'espn-live' | 'sim-fallback' | 'licensed-live'
 *   sourceNote: human-readable explanation.
 */
export async function GET() {
  try {
    const state = await getProgrammingState();
    return NextResponse.json(state);
  } catch (err) {
    return NextResponse.json(
      {
        mode: 'top-plays',
        featuredGameId: null,
        nextKickoffAt: null,
        secondsToKickoff: null,
        week: 0,
        games: [],
        topPlays: [],
        source: 'sim-fallback',
        sourceNote: `Programming feed failed${err instanceof Error ? `: ${err.message}` : ''}. Showing the Top Plays loop with no data.`,
      },
      { status: 200 },
    );
  }
}
