import type { NextConfig } from 'next';
import { join } from 'node:path';

const security = [
  { key: 'X-Frame-Options', value: 'DENY' }, { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'same-origin' }, { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
];
const config: NextConfig = {
  ...(!process.env.VERCEL && { output: 'standalone' as const }), transpilePackages: ['@md/web'], poweredByHeader: false,
  outputFileTracingRoot: join(import.meta.dirname, '../..'), turbopack: { root: join(import.meta.dirname, '../..') },
  headers: async () => [{ source: '/(.*)', headers: security }],
};
export default config;
