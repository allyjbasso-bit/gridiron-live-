import type { GameState } from '@/lib/types';
import { formatClock } from '@/lib/sim/nfl';

/**
 * Scorebug — the persistent top-left overlay shown on every live scene.
 * Away score, home score, quarter + clock, possession indicator and
 * down & distance. Flashes briefly on a score change via key remount.
 */
export default function Scorebug({ game }: { game: GameState }) {
  const possessionIsAway = game.possessionTeamId === game.awayTeam.id;
  return (
    <div className="flex min-w-0 items-stretch overflow-hidden rounded-md bg-navy-900/90 text-white shadow-lg ring-1 ring-white/20">
      <div className="hidden items-center gap-2 bg-navy-800 px-3 py-2 sm:flex">
        <span className="text-[10px] font-bold tracking-widest text-electric-light">
          GRIDIRON LIVE
        </span>
      </div>
      <div className="flex items-center gap-2 px-2 py-2 md:px-3">
        <span className="text-xs font-bold">
          {game.awayTeam.abbreviation}
          {possessionIsAway && <span className="ml-1 inline-block h-2 w-2 rounded-full bg-electric" />}
        </span>
        <span key={`a-${game.awayScore}`} className="animate-score-flash rounded px-1 text-lg font-black tabular-nums">
          {game.awayScore}
        </span>
      </div>
      <div className="flex items-center gap-2 border-l border-white/15 px-2 py-2 md:px-3">
        <span className="text-xs font-bold">
          {game.homeTeam.abbreviation}
          {!possessionIsAway && <span className="ml-1 inline-block h-2 w-2 rounded-full bg-electric" />}
        </span>
        <span key={`h-${game.homeScore}`} className="animate-score-flash rounded px-1 text-lg font-black tabular-nums">
          {game.homeScore}
        </span>
      </div>
      <div className="flex flex-col items-center justify-center border-l border-white/15 bg-electric px-2 py-1 text-navy-950 md:px-3">
        <span className="text-[11px] font-black leading-none">
          {game.phase === 'pregame' ? 'PREGAME' : game.phase === 'halftime' ? 'HALF' : game.phase === 'postgame' ? 'FINAL' : `Q${game.quarter}`}
        </span>
        <span className="text-[11px] font-bold leading-none tabular-nums">
          {game.phase === 'live' ? formatClock(game.clockSeconds) : ''}
        </span>
      </div>
      {game.phase === 'live' && (
        <div className="hidden items-center border-l border-white/15 px-3 py-2 text-[11px] font-semibold text-white/80 sm:flex">
          {game.down}
          {game.down === 1 ? 'st' : game.down === 2 ? 'nd' : game.down === 3 ? 'rd' : 'th'} &amp; {game.distance}
        </div>
      )}
    </div>
  );
}
