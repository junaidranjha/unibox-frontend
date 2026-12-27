import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { Providers } from './providers';
import './globals.css';
import '@/styles/app.css';
import '@/styles/approved.css';
import '@/styles/new-chat.css';
import '@/styles/utilities.css';
import { APP_NAME } from '@/lib/brand';

// Not preloaded: Macs and iPhones use their own font and never need it.
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap', preload: false });

export const metadata: Metadata = {
  title: APP_NAME,
  description: 'One inbox for all your WhatsApp numbers, for you and your team.',
  applicationName: APP_NAME,
  appleWebApp: { capable: true, title: APP_NAME },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f2f2f1' },
    { media: '(prefers-color-scheme: dark)', color: '#161618' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }): JSX.Element {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <body className="min-h-screen bg-background antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
