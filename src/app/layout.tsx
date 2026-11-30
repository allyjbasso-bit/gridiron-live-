import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Gridiron Live — AI Sports Network',
  description:
    'Fully automated AI-powered sports broadcasting. Live scores, play-by-play, team stats, player cards and AI-generated commentary.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-navy-950 font-sans text-white antialiased">{children}</body>
    </html>
  );
}
