import type { GameState, Player } from '@/lib/types';

/**
 * Postgame summary: final score, player of the game (most total yards
 * from scrimmage in the sim) and the final team numbers.
 */

function totalYards(p: Player): number {
  return p.stats.passingYards + p.stats.rushingYards + p.stats.receivingYards;
}

export default function PostgameSummary({ game }: { game: GameState }) {
  const winner =
    game.homeScore > game.awayScore
      ? game.homeTeam
      : game.awayScore > game.homeScore
        ? game.awayTeam
        : null;
  const potg = [...game.players]
    .sort((a, b) => totalYards(b) - totalYards(a))
    .find((p) => totalYards(p) > 0);

  return (
    <div className="animate-fade-in flex flex-col justify-center px-4 md:h-full md:px-10">
      <p className="text-center text-sm font-bold tracking-[0.3em] text-electric-light">POSTGAME SUMMARY</p>
      <h2 className="mt-2 text-center text-2xl font-black tabular-nums text-white md:text-5xl">
        FINAL — {game.awayTeam.abbreviation} {game.awayScore} · {game.homeTeam.abbreviation} {game.homeScore}
      </h2>
      <p className="mt-2 text-center text-base text-white/80 md:text-xl">
        {winner ? `${winner.city} ${winner.name} win it.` : 'It ends in a tie.'}
      </p>

      <div className="mx-auto mt-5 grid w-full max-w-4xl grid-cols-1 gap-3 sm:grid-cols-2 md:mt-8 md:gap-4">
        <div className="rounded-2xl bg-navy-800/80 p-4 text-center ring-1 ring-electric/40 md:p-5">
          <p className="text-xs font-bold tracking-widest text-electric-light">PLAYER OF THE GAME</p>
          <p className="mt-2 text-xl font-black text-white md:text-2xl">{potg ? potg.name : '—'}</p>
          <p className="text-sm text-white/70 md:text-base">
            {potg ? `${potg.position} · ${totalYards(potg)} total yards` : 'No standout performance recorded'}
          </p>
        </div>
        <div className="rounded-2xl bg-navy-800/80 p-4 text-center ring-1 ring-white/10 md:p-5">
          <p className="text-xs font-bold tracking-widest text-white/60">TOTAL YARDS</p>
          <p className="mt-2 text-xl font-black tabular-nums text-white md:text-2xl">
            {game.awayTeam.abbreviation} {game.awayStats.totalYards} · {game.homeTeam.abbreviation} {game.homeStats.totalYards}
          </p>
          <p className="text-sm text-white/70 md:text-base">
            Turnovers — {game.awayTeam.abbreviation} {game.awayStats.turnovers} · {game.homeTeam.abbreviation} {game.homeStats.turnovers}
          </p>
        </div>
      </div>
      <p className="mt-5 text-center text-sm text-white/50 md:mt-8">
        Gridiron Live — AI Sports Network · Simulated game · Commentary is AI-generated from verified game data.
      </p>
    </div>
  );
}
