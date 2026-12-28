import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@md/web/tokens.css';
import './admin.css';
import { Providers } from '@/components/ui';

export const metadata: Metadata = { title: 'MechanicDost desk', robots: { index: false, follow: false } };
export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body><Providers>{children}</Providers></body></html>;
}
