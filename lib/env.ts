/**
 * Runtime configuration, resolved from environment variables.
 *
 * Twelve-factor style: every deployment knob comes from the environment.
 * Nothing here throws at import time — `envIssues()` is used by the health
 * endpoint so a misconfigured deployment is reported as `degraded` rather
 * than crashing the process.
 */

const int = (raw: string | undefined, fallback: number) => {
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: int(process.env.PORT, 3000),
  appVersion: process.env.APP_VERSION || 'dev',
  sessionSecret: (process.env.SESSION_SECRET || '').trim(),
  dataDir: process.env.DATA_DIR || 'data',
  databaseUrl: (process.env.DATABASE_URL || '').trim(),
  appUrl: (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, ''),
  smtpHost: (process.env.SMTP_HOST || '').trim(),
  smtpPort: int(process.env.SMTP_PORT, 587),
  smtpSecure: process.env.SMTP_SECURE === 'true',
  smtpUser: (process.env.SMTP_USER || '').trim(),
  smtpPass: (process.env.SMTP_PASS || '').trim(),
  smtpFrom: (process.env.SMTP_FROM || '').trim(),
  quoteInbox: (process.env.QUOTE_INBOX || 'portsahara@proton.me').trim(),
  sentryDsn: (process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN || '').trim(),
}

/** Configuration problems worth surfacing to operators. */
export function envIssues(): string[] {
  const issues: string[] = []
  if (env.isProd && env.sessionSecret.length < 16) {
    issues.push('SESSION_SECRET is not set (min 16 chars) — a random secret is generated and persisted to the data directory instead')
  }
  if (env.isProd && !env.databaseUrl) {
    issues.push('DATABASE_URL is not set — falling back to local file store (not safe for multi-instance or managed hosting)')
  }
  if (env.isProd && !env.appUrl) {
    issues.push('APP_URL is not set — password reset links cannot be generated')
  }
  return issues
}
