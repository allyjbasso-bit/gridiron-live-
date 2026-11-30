import type { GameState, Player } from '@/lib/types';

/**
 * Automatic halftime report: score, first-half stat leaders and the
 * biggest plays so far. Every number is read from the play log.
 */

function topBy<T extends Player>(players: Player[], pick: (p: Player) => number): Player | undefined {
  return [...players].sort((a, b) => pick(b) - pick(a)).find((p) => pick(p) > 0);
}

export default function HalftimeReport({ game }: { game: GameState }) {
  const topPasser = topBy(game.players, (p) => p.stats.passingYards);
  const topRusher = topBy(game.players, (p) => p.stats.rushingYards);
  const topReceiver = topBy(game.players, (p) => p.stats.receivingYards);
  const scoringPlays = game.plays.filter((p) => p.type === 'touchdown' || p.type === 'field-goal');

  return (
    <div className="animate-fade-in flex flex-col justify-center px-4 md:h-full md:px-10">
      <p className="text-center text-sm font-bold tracking-[0.3em] text-electric-light">HALFTIME REPORT</p>
      <h2 className="mt-2 text-center text-3xl font-black tabular-nums text-white md:text-5xl">
        {game.awayTeam.abbreviation} {game.awayScore} — {game.homeScore} {game.homeTeam.abbreviation}
      </h2>

      <div className="mx-auto mt-5 grid w-full max-w-4xl grid-cols-1 gap-3 sm:grid-cols-3 md:mt-8 md:gap-4">
        <div className="rounded-2xl bg-navy-800/80 p-4 text-center ring-1 ring-white/10 md:p-5">
          <p className="text-xs font-bold tracking-widest text-white/60">TOP PASSER</p>
          <p className="mt-2 text-base font-bold text-white md:text-lg">{topPasser ? topPasser.name : '—'}</p>
          <p className="text-sm text-white/70">
            {topPasser ? `${topPasser.stats.passingYards} YDS · ${topPasser.stats.passingTDs} TD` : 'No completions yet'}
          </p>
        </div>
        <div className="rounded-2xl bg-navy-800/80 p-4 text-center ring-1 ring-white/10 md:p-5">
          <p className="text-xs font-bold tracking-widest text-white/60">TOP RUSHER</p>
          <p className="mt-2 text-base font-bold text-white md:text-lg">{topRusher ? topRusher.name : '—'}</p>
          <p className="text-sm text-white/70">
            {topRusher ? `${topRusher.stats.rushingYards} YDS · ${topRusher.stats.rushingTDs} TD` : 'No rushing yards yet'}
          </p>
        </div>
        <div className="rounded-2xl bg-navy-800/80 p-4 text-center ring-1 ring-white/10 md:p-5">
          <p className="text-xs font-bold tracking-widest text-white/60">TOP RECEIVER</p>
          <p className="mt-2 text-base font-bold text-white md:text-lg">{topReceiver ? topReceiver.name : '—'}</p>
          <p className="text-sm text-white/70">
            {topReceiver ? `${topReceiver.stats.receivingYards} YDS · ${topReceiver.stats.receivingTDs} TD` : 'No receptions yet'}
          </p>
        </div>
      </div>

      <div className="mx-auto mt-4 w-full max-w-4xl rounded-2xl bg-navy-800/80 p-4 ring-1 ring-white/10 md:mt-6 md:p-5">
        <p className="text-xs font-bold tracking-widest text-white/60">SCORING PLAYS — FIRST HALF</p>
        {scoringPlays.length === 0 && <p className="mt-2 text-white/70">No scores yet.</p>}
        <ul className="mt-2 flex flex-col gap-1">
          {scoringPlays.map((p) => (
            <li key={p.id} className="text-sm text-white md:text-base">
              Q{p.quarter} — {p.description}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
