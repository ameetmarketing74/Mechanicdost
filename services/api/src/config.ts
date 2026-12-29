const env = process.env;
const production = env.NODE_ENV === 'production';

function required(name: string, devDefault: string): string {
  const value = env[name];
  if (value) return value;
  if (production) throw new Error(`${name} must be set in production`);
  return devDefault;
}

export const config = {
  production,
  port: Number(env.PORT ?? 4000),
  databaseUrl: required('DATABASE_URL', 'postgres://md:md@localhost/md'),
  /** Connections per process. The API and the worker each keep their own pool. */
  databasePoolMax: Number(env.DATABASE_POOL_MAX || 20),
  secret: required('APP_SECRET', 'dev-secret-change-me'),
  websiteUrl: required('WEBSITE_URL', 'http://localhost:3000'),
  crmUrl: required('CRM_URL', 'http://localhost:3001'),
  corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:3000,http://localhost:3001').split(','),
  uploadDir: env.UPLOAD_DIR ?? './uploads',
  /** Fixed login code for development. Never active in production. */
  testOtp: production ? undefined : (env.TEST_OTP ?? '123456'),
  /** One test number for the Play Store reviewer, as `+91XXXXXXXXXX:123456`. Remove it after the review. */
  reviewLogin: env.REVIEW_LOGIN?.split(':') as [phone: string, code: string] | undefined,
  googleMapsKey: env.GOOGLE_MAPS_KEY,
  /** Public address of this API, for payment notices from the gateway. */
  publicApiUrl: env.PUBLIC_API_URL?.replace(/\/$/, ''),
  /** Cashfree. Keep both keys on the server only. */
  cashfree: env.CASHFREE_APP_ID && env.CASHFREE_SECRET_KEY
    ? { appId: env.CASHFREE_APP_ID, secret: env.CASHFREE_SECRET_KEY, mode: env.CASHFREE_MODE === 'production' ? 'production' as const : 'sandbox' as const } : undefined,
  fcmServiceAccount: env.FCM_SERVICE_ACCOUNT, // service-account JSON
};
