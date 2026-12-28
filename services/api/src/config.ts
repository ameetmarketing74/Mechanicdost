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
  secret: required('APP_SECRET', 'dev-secret-change-me'),
  websiteUrl: required('WEBSITE_URL', 'http://localhost:3000'),
  corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:3000,http://localhost:3001').split(','),
  uploadDir: env.UPLOAD_DIR ?? './uploads',
  /** Fixed login code for development and store reviewers' test numbers. Never active in production. */
  testOtp: production ? undefined : (env.TEST_OTP ?? '123456'),
  googleMapsKey: env.GOOGLE_MAPS_KEY,
  fcmServiceAccount: env.FCM_SERVICE_ACCOUNT, // service-account JSON
};
