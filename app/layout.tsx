import type { Metadata } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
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

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="es" className={`${display.variable} ${body.variable}`} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
