# DawaCheck architecture

## Overview

DawaCheck is a classic three-tier web application: one **Node.js** process (Express) serves both the static
front end and the JSON API, and stores all data in a **MongoDB** database (MongoDB Community Server on the
developer's computer; MongoDB Atlas or any MongoDB server in production).

```
 ┌──────────────────────────── Browser (desktop or phone) ────────────────────────────┐
 │  index.html + styles.css + ES modules (no build step)                               │
 │  app.js: hash router (#/search, #/medicine/:slug, #/map, #/admin/...)               │
 │  js/pages/*  render HTML strings · js/api.js fetch() wrapper · js/i18n.js EN / UR   │
 │  Leaflet map ── tiles ──► tile.openstreetmap.org                                    │
 └──────────────┬──────────────────────────────────────────────────────────────────────┘
                │ HTTPS (TLS ends at the hosting proxy) · JSON · session cookie
 ┌──────────────▼──────────────────────── Node.js 22 / Express 4 ──────────────────────┐
 │ middleware: HTTPS redirect → helmet (CSP, HSTS) → compression → JSON parser          │
 │             → loadUser (session cookie) → CSRF header guard → no-store              │
 │ routes:  /api/auth  /api/medicines  /api/pharmacies  /api/me  /api/admin  /api/...   │
 │ lib:     validate · auth/sessions · bcrypt/OTP · fuzzy search · CSV · image strip    │
 │          rate limits · notifications · mailer · nightly backup                       │
 │ static:  public/  · /vendor/leaflet  · (uploads/ is never served statically)        │
 └──────┬─────────────────────────────┬───────────────────────────────┬───────────────┘
        │ MongoDB driver (TCP 27017)  │ write receipts (metadata       │ SMTP
 ┌──────▼──────────┐          ┌───────▼─────────┐  stripped)   ┌──────▼──────────┐
 │ MongoDB         │          │ uploads/receipts│              │ Email provider  │
 │ db "dawacheck"  │──backup─►│ backups/ (7)    │              │ OTP and alerts  │
 │ 17 collections  │  (EJSON) └─────────────────┘              └─────────────────┘
 └─────────────────┘
```

**Why these choices.** The proposal asked for something a two-person team can run cheaply and reliably.
MongoDB stores each record as a JSON-like document, which matches the JSON the API sends and receives, so
there is no mapping layer. It runs locally as MongoDB Community Server and in the cloud as a free MongoDB
Atlas cluster with the same code (only `MONGODB_URI` changes). Aggregation pipelines compute the statistics,
equivalents and success metrics inside the database. The official `mongodb` driver is used directly, without
an ORM, so every query is visible in the route that runs it.
The front end keeps the Assignment 2 prototype's design system and vanilla-JS architecture, so there is
no build step: the files in `public/` are what the browser runs.

## Request lifecycle (example: submitting a stock report)

1. The user fills the form on `#/report-stock`. `js/pages/reports.js` handles the `submit` event (event
   delegation in `app.js`), disables the button and calls `api('/stock-reports', { method: 'POST', body })`.
2. `js/api.js` sends `fetch()` with `credentials: 'same-origin'`, JSON body and the `X-Requested-With:
   DawaCheck` header.
3. Express: `helmet` adds security headers → `express.json` parses up to 100 KB → `loadUser` hashes the
   `dc_session` cookie with SHA-256 and looks the session up → the CSRF guard checks the header.
4. `requireAuth` rejects guests (`401`) and unverified users (`403`); a suspended account is treated as signed out.
5. `validate()` cleans and checks every field (`400` with per-field messages on failure); the medicine
   and pharmacy must exist; duplicates within 30 minutes (`409`) and more than 10 reports per hour (`429`)
   are refused.
6. The report is inserted into the `stock_reports` collection (`q.insert`, which gives it the next numeric
   `id` from the `counters` collection); MongoDB's `$jsonSchema` rule for the collection re-checks the
   document. `notifyRestock()` emails users who asked for a restock alert in that city (throttled to once
   per 12 hours per alert).
7. The JSON response (`201`) is shown as a toast; the page reloads its data and the report appears on the
   map with its time stamp. It fades after 24 hours and is excluded from all queries after 72 hours.

## Front end structure

| Module | Responsibility |
|---|---|
| `app.js` | Route table, page loading with a loading/error state, global click/submit/change/keyboard handlers, modal focus trap |
| `js/state.js` | Shared state, `t()` translation, toasts, modal dialog, form-error display |
| `js/layout.js` | Header, footer, banner, search form with autocomplete combobox |
| `js/ui.js` | Escaping (`esc`), icons, number/money/date formatting, shared fragments |
| `js/i18n.js` | All interface text in English and Urdu (Urdu switches the page to right-to-left) |
| `js/pages/*.js` | One module per page: `load()` fetches data, `view()` returns HTML, `mount()` wires extras (map) |

Every value inserted into HTML passes through `esc()`, and the Content-Security-Policy blocks inline
scripts, so user text (report notes, names) cannot run as code.

## Data model

17 collections plus `counters` (ids). `server/db/indexes.js` creates them on start, with `$jsonSchema`
validation rules (required fields, types, allowed values such as roles and report statuses) and indexes
(unique email, slug and product name; lookups by medicine, pharmacy, user and time).

Documents reference each other by numeric `id` fields (for example a stock report has `medicine_id`,
`pharmacy_id` and `user_id`), the way the API exposes them. Related documents are combined with `$lookup`
in aggregation pipelines (statistics) or by fetching the referenced ids in one `$in` query (lists). MongoDB
has no foreign keys, so the admin delete routes remove dependent documents themselves (for example deleting
a medicine also deletes its price history, saved entries, alerts and reports). The main entities:

```mermaid
erDiagram
  users ||--o{ sessions : has
  users ||--o{ otp_codes : receives
  users ||--o{ stock_reports : submits
  users ||--o{ overcharge_reports : submits
  users ||--o{ saved_medicines : saves
  users ||--o{ restock_alerts : sets
  users ||--o{ pharmacist_applications : applies
  users }o--o| pharmacies : "works at (pharmacist)"
  medicines ||--o{ price_history : "price changes"
  medicines ||--o{ stock_reports : about
  medicines ||--o{ overcharge_reports : about
  medicines ||--o{ saved_medicines : in
  medicines ||--o{ restock_alerts : for
  pharmacies ||--o{ stock_reports : at
  pharmacies ||--o{ overcharge_reports : at
  pharmacies ||--o{ pharmacist_applications : for
  stock_reports ||--o{ report_confirmations : "confirmed by"
```

| Collection | Purpose |
|---|---|
| `users` | Accounts: bcrypt password hash, role (`user`, `pharmacist`, `admin`), city, language, verified/suspended flags |
| `sessions` | SHA-256 hash of each session token with its expiry (7 days); a TTL index deletes expired sessions |
| `otp_codes` | Hashed 6-digit email codes for verification and password reset (15 min, 5 attempts) |
| `medicines` | Brand, ingredient, strength, form, pack size, unit, MRP, manufacturer, category, NTI flag, price source and date, plus `match_key` and `name_key` (lower-case keys for equivalents and duplicates) |
| `price_history` | Every MRP change (from the admin form or CSV import) |
| `pharmacies` | Name, city, area, address, coordinates, verified flag |
| `stock_reports` / `report_confirmations` | Community in/out-of-stock reports and confirmations (confidence) |
| `overcharge_reports` | Price paid vs MRP at the time, purchase date, private receipt file, moderation status |
| `saved_medicines` / `restock_alerts` | Per-user watch lists that drive price and restock emails |
| `pharmacist_applications` | License number and pharmacy, reviewed by an admin |
| `guides` | Bilingual articles (English and Urdu title, summary and body) |
| `search_logs`, `feedback` | Anonymous search hit rate, response time and ratings for the success metrics |
| `email_outbox` | Every email sent (or printed in development), for auditing |
| `csv_imports` | History of monthly price uploads |
| `counters` | The last numeric id used in each collection |

Equivalents are found by query, not stored as a list: medicines with the same `match_key` (ingredient,
strength and dosage form, lower-case), sorted by `mrp / pack_size` in an aggregation pipeline. The key is
recomputed whenever an admin edits or imports a medicine.

Example document (`medicines`):

```json
{
  "id": 1, "slug": "reliva-500", "brand": "Reliva 500", "ingredient": "Paracetamol", "strength": "500 mg",
  "form": "Tablet", "pack_size": 20, "unit": "tablet", "mrp": 180, "manufacturer": "Cedar Health",
  "category": "Pain & fever", "nti": false, "price_source": "DawaCheck sample dataset (illustrative, not DRAP)",
  "price_updated": "2026-12-08", "tone": "mint", "is_sample": true,
  "match_key": "paracetamol|500 mg|tablet", "name_key": "reliva 500|500 mg|tablet",
  "created_at": "2026-12-17T02:21:59.271Z", "updated_at": "2026-12-17T02:21:59.263Z"
}
```

## Scheduled and background work

- **Nightly backup** at 02:00 server time: every collection is exported to `backups/dawacheck-<timestamp>/<collection>.json`
  in MongoDB Extended JSON (newest 7 kept), plus `npm run backup` on demand and `npm run restore` to load one back.
  MongoDB's own `mongodump` / `mongorestore` tools also work on the same database.
- **Notifications** are sent after the response, so a slow email server never delays the user.
- Expired sessions are deleted by MongoDB's TTL monitor; stale stock reports need no cleanup job because
  every query filters on time.
- The database connection opens once at start-up (`connectDb()`), and the server refuses to start with a
  clear message if MongoDB is not running. `/api/health` pings the database so a host can detect a lost connection.
