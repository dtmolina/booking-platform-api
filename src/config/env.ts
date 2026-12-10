import { z } from 'zod';

/**
 * Every environment variable the API reads, validated once at startup.
 * The process refuses to start when a value is missing or malformed.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  WEB_ORIGIN: z.url(),
  VENUE_TIMEZONE: z
    .string()
    .default('America/New_York')
    .refine((tz) => {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    }, 'must be an IANA time zone such as America/New_York'),
  CURRENCY: z
    .string()
    .regex(/^[A-Z]{3}$/, 'must be an ISO 4217 code such as USD')
    .default('USD'),
  /** Basis points: 1000 = 10%. */
  TAX_RATE_BPS: z.coerce.number().int().min(0).max(10_000).default(1000),
  DEPOSIT_RATE_BPS: z.coerce.number().int().min(0).max(10_000).default(2500),
  BOOKING_HORIZON_MONTHS: z.coerce.number().int().min(1).max(60).default(24),
  VENUE_NAME: z.string().min(1).max(120).default('Business Name'),
  /** smtp sends real mail (Mailpit locally); memory keeps it in process, for tests. */
  MAIL_TRANSPORT: z.enum(['smtp', 'memory']).default('smtp'),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
  SMTP_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM: z.string().min(3).default('Business Name <events@example.com>'),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'must be a postgresql:// URL'),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    // Names only, never values: values may be secrets.
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  return parsed.data;
}
