import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    fileParallelism: false,
    env: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://md:md@localhost/md_test', UPLOAD_DIR: '/tmp/md-test-uploads', TEST_OTP: '123456', SMS_LOGIN: 'on', TEST_LOGIN: 'on' },
  },
});
