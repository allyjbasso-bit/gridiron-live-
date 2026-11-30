import Link from 'next/link';

const FEATURES = [
  { title: 'Live scoreboard', text: 'Real-time score, clock, down and distance — the full TV scorebug, always on screen.' },
  { title: 'Automatic game selection', text: 'The director picks the most watchable live game by closeness and scoring, with no operator input.' },
  { title: 'Play-by-play + stats', text: 'Every play logged, team stats compared head-to-head, player cards for the standouts.' },
  { title: 'AI commentary', text: 'Two announcer personalities call the game from verified data only — never invented. Clearly disclosed on screen.' },
  { title: 'Pregame, halftime, postgame', text: 'The show runs itself: analysis before kickoff, a halftime report, and a full postgame summary.' },
  { title: 'OBS-ready broadcast', text: 'A clean 16:9 broadcast URL with no menus or admin controls — point an OBS Browser Source at it.' },
];

export default function HomePage() {
  return (
    <main className="min-h-screen bg-navy-950">
      <header className="border-b border-white/10 bg-navy-900">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
          <div>
            <p className="font-display text-2xl font-black tracking-wide">
              GRIDIRON <span className="text-electric">LIVE</span>
            </p>
            <p className="text-xs font-bold tracking-[0.25em] text-white/50">AI SPORTS NETWORK</p>
          </div>
          <nav className="flex gap-3">
            <Link
              href="/broadcast"
              className="rounded-lg bg-electric px-5 py-2.5 text-sm font-black text-navy-950 transition hover:bg-electric-light"
            >
              Watch broadcast
            </Link>
            <Link
              href="/admin"
              className="rounded-lg bg-white/10 px-5 py-2.5 text-sm font-bold text-white ring-1 ring-white/20 transition hover:bg-white/20"
            >
              Admin dashboard
            </Link>
          </nav>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-6 py-16 text-center">
        <p className="text-sm font-bold tracking-[0.3em] text-electric-light">
          FULLY AUTOMATED · AI-POWERED SPORTS BROADCASTING
        </p>
        <h1 className="mx-auto mt-4 max-w-3xl font-display text-5xl font-black leading-tight">
          A professional sports broadcast that runs itself.
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-white/70">
          Live scores, automatic game selection, play-by-play, stats, player cards and
          AI-generated commentary from two announcer personalities — on a clean 16:9
          stage built for televisions and YouTube livestreams.
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Link
            href="/broadcast"
            className="rounded-lg bg-electric px-6 py-3 text-base font-black text-navy-950 transition hover:bg-electric-light"
          >
            Open the broadcast
          </Link>
          <Link
            href="/admin"
            className="rounded-lg bg-white/10 px-6 py-3 text-base font-bold text-white ring-1 ring-white/20 transition hover:bg-white/20"
          >
            Manage the show
          </Link>
        </div>
        <p className="mt-6 text-sm text-white/50">
          Starts with NFL football and simulated game data. Architecture expands to NBA, MLB, NHL and college sports.
        </p>
      </section>

      <section className="mx-auto max-w-6xl px-6 pb-16">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-2xl bg-navy-800/70 p-6 ring-1 ring-white/10">
              <h2 className="text-lg font-black text-white">{f.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-white/65">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-white/10 py-6 text-center text-xs text-white/40">
        Gridiron Live — AI Sports Network · Commentary is AI-generated from verified game data and disclosed on screen.
        Simulated players use fictional names; no real player statistics are shown.
      </footer>
    </main>
  );
}
