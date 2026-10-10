import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'Traffic Better',
  description: 'Proponha mudancas de sentido nas ruas da sua cidade e compare com simulacao de trafego.',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#1d4ed8' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="flex h-dvh flex-col antialiased">
        <a
          href="#conteudo"
          className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:p-2"
        >
          Pular para o conteudo
        </a>
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4">
          <Link href="/" className="flex items-center gap-2 font-semibold text-slate-900">
            <span aria-hidden="true" className="inline-block h-3 w-3 rounded-full bg-blue-700" />
            Traffic Better
          </Link>
          <span className="hidden text-xs text-slate-600 sm:block">Simulacao de sentido de vias · dados © OpenStreetMap</span>
        </header>
        <Providers>
          <main id="conteudo" className="min-h-0 flex-1">
            {children}
          </main>
        </Providers>
      </body>
    </html>
  );
}
