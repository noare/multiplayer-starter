import { cfg } from '@/lib/config';
import type { Metadata, Viewport } from 'next';
import './globals.css';
import { SessionProvider } from '@/components/session-provider';
import { LOCAL_MODE, localSession } from '@/lib/local-mode';

export const metadata: Metadata = {
  title: cfg.brand.name,
  description: cfg.brand.tagline,
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        {/* Faces are served from public/fonts (scripts/vendor-fonts.mjs), so type never needs the network. */}
        <link rel="stylesheet" href="/fonts/fonts.css" />
      </head>
      <body>
        <SessionProvider session={LOCAL_MODE ? localSession() : undefined}>{children}</SessionProvider>
      </body>
    </html>
  );
}
