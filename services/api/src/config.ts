const env = process.env;
// Anything on Vercel is on the internet, so it is never treated as a development computer.
const production = env.NODE_ENV === 'production' || Boolean(env.VERCEL);

/** The service-account JSON is used for notifications and for deleting sign-ins. */
const serviceAccount = env.FCM_SERVICE_ACCOUNT ? JSON.parse(env.FCM_SERVICE_ACCOUNT) as { project_id: string; client_email: string; private_key: string } : undefined;
const firebaseProjectId = env.FIREBASE_PROJECT_ID || serviceAccount?.project_id;
if (production && env.TEST_LOGIN === 'on') throw new Error('TEST_LOGIN must not be set in production');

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
  /** "supabase": the connection is encrypted and the server's certificate is checked, without a file on the server. */
  databaseSsl: env.DATABASE_SSL === 'supabase',
  uploadDir: env.UPLOAD_DIR ?? './uploads',
  /** Private file storage in Supabase, for hosting without a disk of its own. */
  supabaseStorage: env.SUPABASE_URL && env.SUPABASE_SECRET_KEY
    ? { url: env.SUPABASE_URL.replace(/\/$/, ''), key: env.SUPABASE_SECRET_KEY, bucket: env.SUPABASE_BUCKET || 'uploads' } : undefined,
  /** Vercel runs short functions and keeps no files. */
  serverless: Boolean(env.VERCEL),
  /** Set when people sign in to the apps with Google. */
  firebaseProjectId,
  /** Sign in as anyone by typing an email address, for a computer with test data. Impossible in production. */
  testLogin: !production && (env.TEST_LOGIN === 'on' || (!firebaseProjectId && env.TEST_LOGIN !== 'off')),
  /** Mobile number and code. Switched off until an SMS provider is connected. */
  smsLogin: env.SMS_LOGIN === 'on',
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
  serviceAccount,
};
