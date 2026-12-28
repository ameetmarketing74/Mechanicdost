import type { Metadata } from 'next';
import type { Lang, Row } from '@md/web';

export type { Lang } from '@md/web';
export const LANGS: Lang[] = ['hi', 'en'];
export const isLang = (value: string): value is Lang => value === 'hi' || value === 'en';

/** Everything that changes between the test site and the real one. */
export const SITE = {
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, ''),
  api: process.env.API_URL ?? 'http://localhost:4000',
  company: process.env.NEXT_PUBLIC_COMPANY_NAME ?? 'MechanicDost',
  email: process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? '',
  driverApp: process.env.NEXT_PUBLIC_DRIVER_APP_URL ?? '',
  mechanicApp: process.env.NEXT_PUBLIC_MECHANIC_APP_URL ?? '',
};
/** Search engines are kept out until the real address is set. */
export const isLive = !SITE.url.includes('localhost');

/** Public facts from the API. A page still renders if the API is briefly away. */
async function facts<T>(path: string, fallback: T): Promise<T> {
  try {
    const response = await fetch(`${SITE.api}/v1/${path}`, { next: { revalidate: 300 }, signal: AbortSignal.timeout(5000) });
    return response.ok ? await response.json() : fallback;
  } catch { return fallback; }
}
export const helpline = async () => (await facts<{ helpline: string }>('config', { helpline: '' })).helpline;
export const corridors = () => facts<Row[]>('public/corridors', []);
export const rates = () => facts<Row | null>('public/rates', null);

/** Title, description and the matching page in the other language. */
export function pageMeta(lang: Lang, path: string, title: string, description: string): Metadata {
  const url = (l: Lang) => `${SITE.url}/${l}${path}`;
  return {
    title, description,
    alternates: { canonical: url(lang), languages: { 'hi-IN': url('hi'), 'en-IN': url('en'), 'x-default': url('hi') } },
    openGraph: { title, description, url: url(lang), siteName: 'MechanicDost', type: 'website', locale: lang === 'hi' ? 'hi_IN' : 'en_IN', images: ['/share.png'] },
    twitter: { card: 'summary_large_image' },
  };
}
