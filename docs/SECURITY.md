# DawaCheck security measures

DawaCheck stores accounts, community reports and receipt photos, so it is built against the OWASP Top 10
risks that apply to it. Each measure below names the threat it addresses and where it lives in the code.
Automated tests that prove a measure works are listed in [TESTING.md](TESTING.md).

| # | Measure | Threat addressed | Where |
|---|---|---|---|
| 1 | **Passwords hashed with bcrypt** (cost 12), never stored or logged in plain text; a dummy hash check runs for unknown emails so response time does not reveal which emails exist | Database leak, credential stuffing, account enumeration | `server/lib/security.js`, `routes/auth.js` |
| 2 | **No query-operator injection** — every value from a request is validated and converted to a plain string, number or boolean before it reaches a MongoDB query, so input such as `{"$ne": null}` is text, never an operator; queries are built as objects (never from strings); search terms are regex-escaped before `$regex` | NoSQL / MongoDB injection (SRS NFR-09) | `server/lib/validate.js`, `server/db/index.js` (`escapeRegex`), all routes; test T21 |
| 3 | **Output escaping + Content-Security-Policy** — every value inserted into HTML goes through `esc()`; CSP allows scripts only from this site (`script-src 'self'`), so injected `<script>` cannot run | Cross-site scripting (NFR-09) | `public/js/ui.js`, `server/app.js` (helmet) |
| 4 | **Server-side validation** of every input (type, length, allowed values, dates not in the future, price above MRP); the same rules are checked in the browser only for convenience | Malformed or malicious input, data corruption | `server/lib/validate.js` |
| 5 | **Secure sessions** — 256-bit random token in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` in production); only its SHA-256 hash is stored; sessions expire after 7 days and are deleted on logout | Session theft via XSS, session fixation, leaked DB | `server/lib/auth.js` |
| 6 | **CSRF protection** — all state-changing API calls must carry `X-Requested-With: DawaCheck`, which a cross-site form cannot send; plus `SameSite=Lax` cookies | Cross-site request forgery | `server/app.js` |
| 7 | **Email verification with one-time codes** — 6-digit codes stored hashed, valid 15 minutes, 5 attempts, 60-second resend limit; reset requests give the same answer whether or not the email exists | Fake accounts, OTP brute force, enumeration (FR-08) | `routes/auth.js` |
| 8 | **Role-based access control** — `requireAuth` and `requireRole('admin')` on the server for every protected endpoint (hiding buttons is not relied on); admins cannot change their own role | Privilege escalation (NFR-11) | `server/lib/auth.js`, `routes/admin.js` |
| 9 | **Rate limiting** — 10 reports per user per hour (stock + overcharge); 20 sign-in/OTP attempts per IP per 15 minutes; duplicate report within 30 minutes refused | Spam, false reports, brute force (NFR-08) | `routes/reports.js`, `server/lib/rateLimit.js` |
| 10 | **Safe receipt uploads** — max 4 MB, JPEG/PNG/WebP only, checked by file signature (not the file name); EXIF/GPS and text metadata removed before saving; random UUID file names; stored outside `public/` and served only to admins with `no-store` | Malicious files, location privacy leak (NFR-10) | `server/lib/images.js`, `routes/reports.js`, `routes/admin.js` |
| 11 | **HTTPS + security headers** — production redirects HTTP to HTTPS and sends HSTS; helmet adds `X-Content-Type-Options`, `X-Frame-Options`/`frame-ancestors 'none'`, `Referrer-Policy` | Eavesdropping, clickjacking, MIME sniffing (NFR-07) | `server/app.js` |
| 12 | **CSV injection defence** — exported cells starting with `=`, `+`, `-` or `@` are prefixed so spreadsheets do not run them as formulas | Formula injection in admin exports | `server/lib/csv.js` |
| 13 | **No secrets in the repository** — configuration comes from `.env` (git-ignored); `.env.example` documents the variables without values; errors return generic messages and details are only logged on the server | Credential leaks, information disclosure | `.gitignore`, `server/config.js`, `server/app.js` |
| 14 | **Nightly backups** of every collection (Extended JSON, 7 kept) and `npm run restore` | Data loss (NFR-12) | `server/lib/backup.js` |
| 15 | **Database-level validation** — `$jsonSchema` rules on the main collections reject documents with missing fields, wrong types or unknown values (for example a role other than user/pharmacist/admin); unique indexes stop duplicate emails, slugs and products even under concurrent requests | Corrupt or inconsistent data | `server/db/indexes.js`; test T19 |
| 16 | **Database connection settings outside the code** — `MONGODB_URI` comes from `.env`; for MongoDB Atlas use a database user with only read/write rights on the `dawacheck` database and restrict *Network Access* to the server | Credential leaks, unauthorised database access | `server/config.js`, `.env.example` |

## Privacy

- No prescriptions, diagnoses or medical history are collected. Report notes warn users not to include personal health information.
- Public statistics are aggregated; names, emails, receipts and individual overcharge reports are never published.
- Receipt photos are only visible in the admin console.

## Known limitations

- A local MongoDB Community Server installation listens only on 127.0.0.1 and has no password by default, which is fine on a developer's computer. A server reachable from a network must have authentication enabled (or use MongoDB Atlas).
- The in-memory IP rate limiter resets when the server restarts and is per process. That is enough for a single instance, but several instances would need a shared store.
- One-time codes are sent by email only. Phone numbers can be used to sign in, but SMS delivery would need a paid SMS gateway.
- Pharmacist license numbers are checked manually by an admin; there is no automatic link to the Pharmacy Council register.
