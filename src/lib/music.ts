/**
 * Background music configuration for Gridiron Live.
 *
 * IMPORTANT — licensing: this app never bundles copyrighted music.
 * The tracks below are royalty-free placeholders from libraries that
 * offer free-for-commercial-use music. The operator MUST download the
 * track, confirm its licence terms on the source site, and place the
 * file under /public/music/ before enabling it. Nothing here streams
 * audio from a third party at runtime.
 *
 * Suggested sources (verify the licence on each track before use):
 *  - Pixabay Music — https://pixabay.com/music/ (Pixabay licence, free for commercial use)
 *  - YouTube Audio Library — https://studio.youtube.com/channel/UC.../music
 *    (filter: "Attribution not required", free for commercial use)
 *  - Free Music Archive — https://freemusicarchive.org/ (check per-track licence)
 */

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  /** Where the operator can obtain the file. */
  source: string;
  licence: string;
  /** Local path once downloaded, e.g. "/music/epic-drive.mp3". */
  localPath: string;
  /** Set true only after the operator has downloaded + verified the file. */
  enabled: boolean;
}

export const MUSIC_TRACKS: MusicTrack[] = [
  {
    id: 'epic-drive',
    title: 'Epic Drive',
    artist: 'Pixabay Music',
    source: 'https://pixabay.com/music/search/epic%20sport/',
    licence: 'Pixabay licence — free for commercial use, no attribution required',
    localPath: '/music/epic-drive.mp3',
    enabled: false,
  },
  {
    id: 'stadium-pulse',
    title: 'Stadium Pulse',
    artist: 'YouTube Audio Library',
    source: 'https://studio.youtube.com/channel/UC/music',
    licence: 'YouTube Audio Library — free for commercial use, attribution not required',
    localPath: '/music/stadium-pulse.mp3',
    enabled: false,
  },
  {
    id: 'pregame-build',
    title: 'Pregame Build',
    artist: 'Free Music Archive',
    source: 'https://freemusicarchive.org/',
    licence: 'Check the per-track licence before use (CC-BY tracks need attribution)',
    localPath: '/music/pregame-build.mp3',
    enabled: false,
  },
];

export const MUSIC_CONFIG = {
  /** Bed volume under normal broadcast audio (0-1). */
  bedVolume: 0.3,
  /** Volume while an announcer line is playing (ducking). */
  duckedVolume: 0.1,
  /** Crossfade time when ducking in/out, in milliseconds. */
  fadeMs: 1200,
  /** Loop the enabled playlist. */
  loop: true,
};

/**
 * Minimal client-side background-music player with volume ducking.
 * Create once per broadcast page mount; call `setDucked(true)` while a
 * TTS commentary line is playing and `setDucked(false)` when it ends.
 * All Audio usage is guarded so server rendering never touches it.
 */
export function createMusicPlayer() {
  const enabled = MUSIC_TRACKS.filter((t) => t.enabled);
  let audio: HTMLAudioElement | null = null;
  let index = 0;
  let ducked = false;

  function currentSrc(): string | null {
    if (enabled.length === 0) return null;
    return enabled[index % enabled.length].localPath;
  }

  function applyVolume() {
    if (!audio) return;
    audio.volume = ducked ? MUSIC_CONFIG.duckedVolume : MUSIC_CONFIG.bedVolume;
  }

  return {
    get isPlaying() {
      return !!audio && !audio.paused;
    },
    play() {
      if (typeof window === 'undefined') return;
      const src = currentSrc();
      if (!src) return; // No verified tracks enabled yet.
      if (!audio) {
        audio = new Audio(src);
        audio.loop = false;
        audio.addEventListener('ended', () => {
          index += 1;
          const next = currentSrc();
          if (next && audio) {
            audio.src = next;
            void audio.play().catch(() => undefined);
          }
        });
      }
      applyVolume();
      void audio.play().catch(() => undefined);
    },
    pause() {
      audio?.pause();
    },
    setDucked(value: boolean) {
      ducked = value;
      applyVolume();
    },
    next() {
      index += 1;
      if (audio) {
        const src = currentSrc();
        if (src) {
          audio.src = src;
          void audio.play().catch(() => undefined);
        }
      }
    },
  };
}
