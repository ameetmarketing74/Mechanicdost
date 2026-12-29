import type { NextConfig } from 'next';
import { join } from 'node:path';

const security = [{ key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'X-Frame-Options', value: 'SAMEORIGIN' }, { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }];
// Links that open an estimate or a live job carry a secret in the address, so they never leave the page.
const secret = [{ key: 'Referrer-Policy', value: 'no-referrer' }, { key: 'X-Robots-Tag', value: 'noindex, nofollow' }, { key: 'Cache-Control', value: 'private, no-store' }];
const config: NextConfig = {
  ...(!process.env.VERCEL && { output: 'standalone' as const }), transpilePackages: ['@md/web'], poweredByHeader: false,
  outputFileTracingRoot: join(import.meta.dirname, '../..'), turbopack: { root: join(import.meta.dirname, '../..') },
  headers: async () => [{ source: '/(.*)', headers: security }, { source: '/e/:token', headers: secret }, { source: '/t/:token', headers: secret },
    // The bill page opens the payment gateway, which checks which website it was opened from. It gets the site's name only, not the link.
    { source: '/b/:token', headers: secret.map((h) => (h.key === 'Referrer-Policy' ? { ...h, value: 'strict-origin' } : h)) }],
};
export default config;
