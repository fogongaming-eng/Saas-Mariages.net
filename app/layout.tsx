import './globals.css';
import './tokens.css';
import './refonte-v3.css';
import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { SWRConfig } from 'swr';
import { getTeamForUser, getUser } from '@/lib/db/queries';
import { siteConfig } from '@/lib/config';
import { FilmGrain } from '@/components/ui/film-grain';
import { AmbientSpotlight } from '@/components/ui/ambient-spotlight';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.BASE_URL || 'http://localhost:3000'),
  title: { default: `${siteConfig.name} — ${siteConfig.tagline}`, template: `%s · ${siteConfig.name}` },
  description: siteConfig.description,
  openGraph: { type: 'website', locale: 'fr_FR', siteName: siteConfig.name, description: siteConfig.description },
};

export const viewport: Viewport = {
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#ffffff' }, { media: '(prefers-color-scheme: dark)', color: '#0a0a0a' }],
};

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

// Thème : suit le réglage de l'appareil, ou le choix enregistré (« theme » = light | dark).
const themeScript = `(()=>{try{const t=localStorage.getItem('theme');const d=t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.classList.toggle('dark',d)}catch{})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh bg-background bg-fixed">
        <FilmGrain />
        <AmbientSpotlight />
        <SWRConfig value={{ fallback: { '/api/user': getUser(), '/api/team': getTeamForUser() } }}>{children}</SWRConfig>
      </body>
    </html>
  );
}
