import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import '@md/web/tokens.css';
import '../site.css';
import { Footer, Header } from '@/components/site';
import { isLang, LANGS } from '@/lib/site';

export { rootMetadata as metadata, rootViewport as viewport } from '@/lib/root';
export const generateStaticParams = () => LANGS.map((lang) => ({ lang }));
export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return <html lang={lang}><body><Header lang={lang} /><main>{children}</main><Footer lang={lang} /></body></html>;
}
