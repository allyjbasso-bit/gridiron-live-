import type { CommentaryItem, PersonalityId } from '@/lib/types';
import { getPersonality } from '@/lib/personalities';

/**
 * Commentary bar — the lower-third that carries the AI announcer line.
 * The "AI-GENERATED COMMENTARY" disclosure is ALWAYS visible while the
 * bar is on screen; it is never conditional on the commentary source.
 */
export default function CommentaryBar({
  commentary,
  personality,
  loading,
}: {
  commentary: CommentaryItem | null;
  personality: PersonalityId;
  loading: boolean;
}) {
  const person = getPersonality(personality);
  return (
    // Mobile (<md): stacked — announcer strip on top, commentary text,
    // then the disclosure pill. Desktop (md+): the single-row
    // lower-third as before.
    <div className="flex flex-col gap-2 rounded-xl bg-navy-900/90 px-3 py-3 ring-1 ring-white/15 md:flex-row md:items-stretch md:gap-3 md:px-4">
      <div
        className="flex w-full shrink-0 flex-row items-baseline gap-2 rounded-lg px-3 py-2 md:w-36 md:flex-col md:items-start md:justify-center md:gap-0 md:py-1"
        style={{ backgroundColor: person.accentColor }}
      >
        <span className="text-sm font-black leading-tight text-navy-950">{person.name}</span>
        <span className="text-[11px] font-bold leading-tight text-navy-950/80">{person.role}</span>
      </div>
      <div className="flex min-h-12 min-w-0 flex-1 items-center">
        {loading ? (
          <span className="animate-pulse text-base text-white/60">Announcer is calling the play…</span>
        ) : commentary ? (
          <span className="break-words text-base leading-snug text-white md:text-lg">{commentary.text}</span>
        ) : (
          <span className="text-base text-white/60">Broadcast commentary will appear here.</span>
        )}
      </div>
      <div className="flex shrink-0 items-center">
        <span className="rounded-full bg-white px-3 py-1 text-[11px] font-black tracking-wider text-navy-900">
          AI-GENERATED COMMENTARY
        </span>
      </div>
    </div>
  );
}
