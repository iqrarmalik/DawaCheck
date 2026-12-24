// Central configuration. Every value can be overridden with an environment variable
// (see .env.example). Secrets are never hard-coded here.
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Minimal .env loader (KEY=VALUE per line) so no extra dependency is needed.
const envFile = resolve(ROOT, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match || line.trim().startsWith('#')) continue;
    const [, key, raw] = match;
    if (process.env[key] === undefined) process.env[key] = raw.replace(/^["']|["']$/g, '');
  }
}

const env = process.env;
export const config = {
  env: env.NODE_ENV || 'development',
  isProduction: env.NODE_ENV === 'production',
  port: Number(env.PORT || 5173),
  appUrl: (env.APP_URL || `http://localhost:${env.PORT || 5173}`).replace(/\/$/, ''),
  // MongoDB Community Server on this computer by default. 127.0.0.1 (not "localhost") avoids
  // Node trying IPv6 first, which a default local MongoDB install does not listen on.
  mongoUri: env.MONGODB_URI || 'mongodb://127.0.0.1:27017',
  mongoDb: env.MONGODB_DB || 'dawacheck',
  uploadDir: env.UPLOAD_DIR ? resolve(ROOT, env.UPLOAD_DIR) : resolve(ROOT, 'uploads'),
  backupDir: env.BACKUP_DIR ? resolve(ROOT, env.BACKUP_DIR) : resolve(ROOT, 'backups'),
  backupKeep: Number(env.BACKUP_KEEP || 7),
  sessionDays: Number(env.SESSION_DAYS || 7),
  bcryptRounds: Number(env.BCRYPT_ROUNDS || 12),
  reportLimitPerHour: Number(env.REPORT_LIMIT_PER_HOUR || 10),
  smtp: {
    host: env.SMTP_HOST || '',
    port: Number(env.SMTP_PORT || 587),
    secure: env.SMTP_SECURE === 'true',
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    from: env.MAIL_FROM || 'DawaCheck <no-reply@dawacheck.local>'
  },
  // When no SMTP server is configured outside production, the API returns the
  // one-time code to the browser so the flow can be demonstrated locally.
  get exposeDevCodes() { return !this.isProduction && !this.smtp.host; },
  // Stock report freshness rules from the proposal (FR-07, content strategy).
  stockFadeHours: 24,
  stockHideHours: 72,
  priceStaleDays: 60
};
