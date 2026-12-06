import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: './tests/global-setup.ts',
    environment: "node",
    globals: true,
    testTimeout: 30000,
    hookTimeout: 120000,
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: process.env.DATABASE_URL || 'postgresql://shivengupta@localhost:5432/voxa_test?schema=public',
      JWT_SECRET: 'test_secret_key_for_vitest_only',
      RAZORPAY_KEY_ID: 'rzp_test_VOXADemoKey123',
      RAZORPAY_KEY_SECRET: 'rzp_secret_VOXADemoSecret456',
      RAZORPAY_WEBHOOK_SECRET: 'test_webhook_secret',
      PORT: '5002',
    },
  },
});
