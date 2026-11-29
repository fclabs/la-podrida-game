import type { Metadata } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import { THEME_KEY } from './_client/theme';
import './globals.css';

// Self-hosted latin subsets only (D-001): next/font/google emits every unicode-range file.
const display = localFont({
  src: './fonts/playfair-display-700-latin.woff2',
  weight: '700',
  style: 'normal',
  display: 'swap',
  variable: '--font-display',
});

const body = localFont({
  src: './fonts/inter-variable-latin.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  variable: '--font-body',
});

export const metadata: Metadata = {
  title: 'La Podrida',
  description: 'La Podrida card game',
};

// FR-1355: applies a stored light/dark choice before first paint; any failure leaves data-theme unset.
const THEME_SCRIPT = `try{var t=window.localStorage.getItem(${JSON.stringify(THEME_KEY)});if(t==='light'||t==='dark'){document.documentElement.setAttribute('data-theme',t)}}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="es" className={`${display.variable} ${body.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
