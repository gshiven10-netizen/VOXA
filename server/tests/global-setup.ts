/**
 * Global test setup: runs against an isolated voxa_test database.
 * Applies migrations and seeds fictional demo data before the suite starts.
 */
import { execSync } from 'child_process';
import path from 'path';
import fs from 'fs';

const ROOT = path.resolve(__dirname, '..');

export default function setup() {
  process.env.DATABASE_URL =
    process.env.DATABASE_URL || 'postgresql://shivengupta@localhost:5432/voxa_test?schema=public';
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'test_secret_key_for_vitest_only';
  process.env.RAZORPAY_KEY_ID = 'rzp_test_VOXADemoKey123'; // deliberately demo-shaped -> DEMO_PAY provider
  process.env.RAZORPAY_KEY_SECRET = 'rzp_secret_VOXADemoSecret456';
  process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret';

  const envPath = path.join(ROOT, '.env.test');
  fs.writeFileSync(
    envPath,
    [
      `DATABASE_URL=${process.env.DATABASE_URL}`,
      `NODE_ENV=test`,
      `JWT_SECRET=${process.env.JWT_SECRET}`,
      `RAZORPAY_KEY_ID=${process.env.RAZORPAY_KEY_ID}`,
      `RAZORPAY_KEY_SECRET=${process.env.RAZORPAY_KEY_SECRET}`,
      `RAZORPAY_WEBHOOK_SECRET=${process.env.RAZORPAY_WEBHOOK_SECRET}`,
      `CLIENT_URL=http://localhost:5173`,
      `PORT=5002`,
    ].join('\n')
  );

  execSync('npx prisma migrate deploy', {
    cwd: ROOT,
    env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL },
    stdio: 'inherit',
  });
  execSync('npx tsx prisma/seed.ts', {
    cwd: ROOT,
    env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL },
    stdio: 'inherit',
  });
}
