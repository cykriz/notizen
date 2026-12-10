import type { Metadata, Viewport } from 'next';
import { Providers } from './providers';
import { NOTE_FONT_SIZE_INIT_SCRIPT } from '@/lib/noteFontConstants';
import './globals.css';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  // Without it iOS reports every env(safe-area-inset-*) as 0 — the bottom nav keys its gap on it.
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'Notizen',
  description: 'Markdown-Notizen-App',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Notizen',
    statusBarStyle: 'default',
  },
  icons: {
    icon: [
      { url: '/icons/icon-light-192.png', type: 'image/png', sizes: '192x192', media: '(prefers-color-scheme: light)' },
      { url: '/icons/icon-dark-192.png', type: 'image/png', sizes: '192x192', media: '(prefers-color-scheme: dark)' },
    ],
    apple: '/icons/apple-touch-icon.png',
  },
  other: {
    'mobile-web-app-capable': 'yes',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="de-DE" suppressHydrationWarning>
      <head>
        {/* Before first paint: the stored note font size, so the text does not jump at hydration. */}
        <script dangerouslySetInnerHTML={{ __html: NOTE_FONT_SIZE_INIT_SCRIPT }} />
      </head>
      <body className="font-sans antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
