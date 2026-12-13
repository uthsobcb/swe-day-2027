import { inject } from "vitest";

Object.assign(process.env, {
  NODE_ENV: "test",
  APP_URL: "http://localhost:3000",
  MONGODB_URI: inject("mongoUri"),
  MONGODB_DB_NAME: "swe_day_test",
  AUTH_SECRET: "test-auth-secret-0123456789abcdef0123456789",
  TICKET_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
  CRON_SECRET: "test-cron-secret-0123456789abcdef0123456789",
  ENABLE_CERTIFICATES: "true",
});
