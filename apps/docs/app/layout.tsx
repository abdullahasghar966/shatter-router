import type { Metadata, Viewport } from 'next';
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import { Bricolage_Grotesque, Martian_Mono } from 'next/font/google';
import type { ReactNode } from 'react';
import { ShatterLink } from 'shatter-router/next';
import { GlassScrollbar } from './glass-scrollbar';
import { Header } from './header';
import { Lab } from './lab';
import { Providers } from './providers';
import './globals.css';
import { siteUrl } from '../lib/site';

// "Material lab" type (ADR-050): a grotesk for display and text, a technical
// mono for labels and readouts, self-hosted by next/font with the weight axis
// only (every capture inlines the fonts, ADR-043). Only the display face is
// preloaded: it sets every page's headline (the largest paint). A capture
// taken while the mono is still swapping in leaves it out too, so the copy
// shows the same fallback as the page (ADR-051).
const display = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-display',
  // `optional`: a late swap moved the hero's text column on phones (layout
  // shift 0.10 under Lighthouse's throttling). On a slow first visit the
  // fallback face stays for that visit; the next one has the font cached.
  display: 'optional',
});
const mono = Martian_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  // Kept at `swap`: `optional` left the live page in the fallback while the
  // capture copied the late font, a 1.4 % landing seam (PROGRESS M20).
  display: 'swap',
  preload: false,
});

/**
 * Applies the remembered theme and material before the first paint, so the
 * page never flashes the default (ADR-050). Kept tiny and dependency-free.
 */
const THEME_SCRIPT = `(function(){try{var r=document.documentElement,t=localStorage.getItem('lab-theme'),m=localStorage.getItem('lab-material'),f=localStorage.getItem('docs-framework');if(t==='light'||t==='dark')r.setAttribute('data-theme',t);if(m==='glass'||m==='ice'||m==='obsidian'||m==='paper')r.setAttribute('data-material',m);if(f==='next'||f==='react-router'||f==='react'||f==='vanilla')r.setAttribute('data-framework',f);}catch(e){}})();`;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: 'Shatter Router — break the page', template: '%s — Shatter Router' },
  description:
    'WebGL2 glass-shatter page transitions for single-page apps: vanilla, React, React Router and Next.js.',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f2eee5' },
    { media: '(prefers-color-scheme: dark)', color: '#11110f' },
  ],
  colorScheme: 'light dark',
};

export default function RootLayout({ children }: { children: ReactNode }): ReactNode {
  return (
    <html
      lang="en"
      data-material="glass"
      className={`${display.variable} ${mono.variable}`}
      // The theme script sets attributes before React hydrates.
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <Providers>
          <a className="skip-link" href="#content">
            Skip to content
          </a>
          <Header />
          <main id="content" tabIndex={-1}>
            {children}
          </main>
          <footer className="site-footer">
            <p>MIT licensed · WebGL2, Voronoi cells and a little gravity</p>
            <p>
              <ShatterLink href="/docs/performance">Measured, not promised →</ShatterLink>
            </p>
          </footer>
          <GlassScrollbar />
          <Lab />
          {/* Privacy-friendly, no cookies (Milestone 21). Only on Vercel: elsewhere the scripts do not exist. */}
          {process.env.VERCEL ? (
            <>
              <Analytics />
              <SpeedInsights />
            </>
          ) : null}
        </Providers>
      </body>
    </html>
  );
}
