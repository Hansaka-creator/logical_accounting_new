import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Logical Accounting', template: '%s · Logical Accounting' },
  description: 'A/L Accounting daily quizzes and past papers',
  icons: { icon: '/icons/icon-192.png', apple: '/icons/icon-192.png' },
  robots: { index: false, follow: false }, // test site: keep it out of Google
};

export const viewport: Viewport = { themeColor: '#1e5a9e', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="bubbles" aria-hidden><span /><span /><span /></div>
        {children}
      </body>
    </html>
  );
}
