import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Gridiron Live — AI Sports Network',
  description:
    'Fully automated AI-powered sports broadcasting. Live scores, play-by-play, team stats, player cards and AI-generated commentary.',
};

// Without this, mobile browsers render at a ~980px layout viewport
// and scale the page down — the broadcast looks tiny on a phone.
// OBS browser sources (1920x1080) are unaffected.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-navy-950 font-sans text-white antialiased">{children}</body>
    </html>
  );
}
