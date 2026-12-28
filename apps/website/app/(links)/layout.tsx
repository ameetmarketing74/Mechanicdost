import type { ReactNode } from 'react';
import '@md/web/tokens.css';
import '../site.css';
import { rootMetadata } from '@/lib/root';

export const metadata = { ...rootMetadata, robots: { index: false, follow: false } };
export { rootViewport as viewport } from '@/lib/root';
export default function Layout({ children }: { children: ReactNode }) { return <html lang="hi"><body className="link-page">{children}</body></html>; }
