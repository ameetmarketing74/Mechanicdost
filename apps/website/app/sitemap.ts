import type { MetadataRoute } from 'next';
import { FAULT_PAGES } from '@/lib/faults';
import { LEGAL } from '@/lib/legal';
import { corridors, LANGS, SITE } from '@/lib/site';

export const revalidate = 3600;
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const paths = ['', '/repairs', ...Object.keys(FAULT_PAGES).map((f) => `/repairs/${f}`), '/highways', ...(await corridors()).map((c) => `/highways/${c.slug}`), '/mechanics', '/fleets', '/contact', ...Object.keys(LEGAL).map((l) => `/${l}`)];
  return paths.flatMap((path) => LANGS.map((lang) => ({ url: `${SITE.url}/${lang}${path}`, alternates: { languages: { 'hi-IN': `${SITE.url}/hi${path}`, 'en-IN': `${SITE.url}/en${path}` } } })));
}
