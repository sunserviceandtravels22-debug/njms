// Implements: Doc 14 §4 (Environment variable validation schema)
import { z } from 'zod';

const isBuildOrTest =
  process.env.NODE_ENV === 'test' ||
  process.env.NEXT_PHASE === 'phase-production-build';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('production'),
  PORT: z.coerce.number().default(3000),
  TZ: z.string().default('Asia/Kolkata'),
  APP_URL: z.string().url().optional().or(z.literal('')),
  APP_BASE_URL: z.string().url().optional().or(z.literal('')),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  AUTH_SECRET: z.string().min(16, 'AUTH_SECRET must be set (min 16 chars)'),
  PIN_PEPPER: z.string().min(8, 'PIN_PEPPER must be set (min 8 chars)'),
  HEALTH_TOKEN: z.string().min(16, 'HEALTH_TOKEN must be set (min 16 chars)'),
  CRON_SECRET: z.string().min(16, 'CRON_SECRET must be set (min 16 chars)'),
  UPLOAD_DIR: z.string().default('uploads'),
  MAX_UPLOAD_MB: z.coerce.number().default(8),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const result = envSchema.safeParse(process.env);
  if (result.success) {
    return result.data;
  }

  const missing = result.error.errors
    .map((e) => `${e.path.join('.')}: ${e.message}`)
    .join(', ');

  if (!isBuildOrTest) {
    throw new Error(`[FATAL] Invalid environment configuration: ${missing}`);
  }

  // Only allow non-secret build/test placeholder when explicitly in vitest or next build phase
  return envSchema.parse({
    NODE_ENV: process.env.NODE_ENV || 'test',
    PORT: process.env.PORT || 3000,
    TZ: process.env.TZ || 'Asia/Kolkata',
    DATABASE_URL: process.env.DATABASE_URL || 'mysql://test_user:test_pass@localhost:3306/njms_test',
    AUTH_SECRET: process.env.AUTH_SECRET || 'test-only-auth-secret-placeholder',
    PIN_PEPPER: process.env.PIN_PEPPER || 'test-only-pepper',
    HEALTH_TOKEN: process.env.HEALTH_TOKEN || 'test-only-health-token',
    CRON_SECRET: process.env.CRON_SECRET || 'test-only-cron-secret',
    UPLOAD_DIR: process.env.UPLOAD_DIR || 'uploads',
    MAX_UPLOAD_MB: process.env.MAX_UPLOAD_MB || 8,
    LOG_LEVEL: process.env.LOG_LEVEL || 'info',
  });
}

export const env: Env = loadEnv();
