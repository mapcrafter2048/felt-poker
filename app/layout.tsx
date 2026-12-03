import type { Metadata } from 'next';
import Link from 'next/link';
import { BookOpen, Spade } from 'lucide-react';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Felt · Home poker, without the chips', template: '%s · Felt' },
  description: 'Run a live Texas Hold’em table with physical cards and digital chips.',
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>
    <header className="site-header"><div className="shell header-inner">
      <Link href="/" className="wordmark" aria-label="Felt home"><span className="mark"><Spade size={19} fill="currentColor" /></span>felt<span className="wordmark-dot">.</span></Link>
      <Link href="/rules" className="nav-link"><BookOpen size={16} /> Poker rules</Link>
    </div></header>
    {children}
  </body></html>;
}
