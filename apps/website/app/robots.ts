import type { MetadataRoute } from 'next';
import { isLive, SITE } from '@/lib/site';

export default function robots(): MetadataRoute.Robots {
  return isLive ? { rules: { userAgent: '*', allow: '/', disallow: ['/e/', '/t/'] }, sitemap: `${SITE.url}/sitemap.xml` } : { rules: { userAgent: '*', disallow: '/' } };
}
