import type { Metadata, Viewport } from 'next';
// Fonts are served from our own origin (bundled at build time), so the page never waits on a third-party host that some networks block.
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-ext-400.css';
import '@fontsource/inter/latin-ext-600.css';
import '@fontsource/space-grotesk/latin-600.css';
import '@fontsource/space-grotesk/latin-700.css';
import '@fontsource/space-grotesk/latin-ext-600.css';
import '@fontsource/space-grotesk/latin-ext-700.css';
import './globals.css';
import { NavTracker } from '@/components/NavTracker';
import { SettingsApplier } from '@/components/SettingsApplier';
import { MusicHost } from '@/components/MusicHost';
import { OfflineReady } from '@/components/OfflineReady';

export const metadata: Metadata = {
  title: 'Lagos Tycoon',
  description: 'Buy the city, one street at a time. A Lagos-themed board game for 2 to 6 players.',
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0F2A1F' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body><OfflineReady /><SettingsApplier /><MusicHost /><NavTracker /><div id="sr-live" className="sr-only" role="status" aria-live="polite" />{children}</body>
    </html>
  );
}
