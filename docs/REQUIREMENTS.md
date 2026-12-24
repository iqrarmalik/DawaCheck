# Requirements traceability

Every functional (FR) and non-functional (NFR) requirement from the *DawaCheck Website Proposal & SRS*,
and every item of the CS344 project manual, with where it is implemented and how it is verified.
Test IDs refer to [TESTING.md](TESTING.md).

## Functional requirements

| ID | Requirement | Status | Implementation | Verified by |
|---|---|---|---|---|
| FR-01 | Search by brand with autocomplete that tolerates spelling mistakes | Done | `GET /api/medicines/suggest` (Damerau-Levenshtein, `server/lib/fuzzy.js`); combobox in `public/js/suggest.js` with keyboard support | T01, T02, U01 |
| FR-02 | Search by active ingredient | Done | `by=ingredient` filter, ingredient suggestions, category/form filters, sort, paging, "did you mean" | T02 |
| FR-03 | Medicine page with regulated MRP, source and date | Done | `#/medicine/:slug`; price source line, age in days, price history | T03 |
| FR-04 | Equivalents (same ingredient, strength, form) sorted by unit price with savings in Rs and % | Done | `findEquivalents()` in `server/lib/medicines.js`; comparison table, monthly saving for tablets/capsules | T03 |
| FR-05 | "Consult your doctor" warning; stronger warning for narrow therapeutic index medicines | Done | `clinical-warning` on every medicine page; `nti` flag in data and CSV import | T04 |
| FR-06 | Pharmacy map with stock status | Done | Leaflet + OpenStreetMap, list and markers, filters by city/medicine/status, "near me" geolocation | T09 |
| FR-07 | Stock reports with time stamp; fade after 24 h, hidden after 72 h | Done | `POST /api/stock-reports`; freshness computed in `server/lib/stock.js` | T08 |
| FR-08 | Register and log in with email or phone, OTP verification, password reset | Done (OTP by email) | `routes/auth.js`: sign in with the email address or the mobile number (any format, e.g. `+92 300…` or `0300-…`); 6-digit codes are delivered by email | T06, U06 |
| FR-09 | Overcharge report with optional receipt | Done | `#/report-overcharge`, multipart upload, price must exceed MRP | T10 |
| FR-10 | Admin: monthly CSV price upload, approve pharmacists, moderate reports | Done | Admin console `#/admin/*`: CSV preview/apply, medicines, pharmacies, guides, users, reports, email outbox | T15, T16, T10 |
| FR-11 | Save medicines and get price-change emails | Done | Dashboard list with per-item alert toggle; `notifyPriceChange()` from admin edits and CSV imports | T12 |
| FR-12 | Restock alerts in the user's city | Done | Toggle on medicine page; `notifyRestock()` on an "in stock" report (12 h throttle) | T12 |
| FR-13 | Verified pharmacist badge | Done | Application form, admin approval, badge on reports from the pharmacist's own pharmacy | T13 |
| FR-14 | Confidence through confirmations | Done | "Confirm" on reports; confidence = confirmations (+2 for a pharmacist report) | T08 |
| FR-15 | English and Urdu | Done | `public/js/i18n.js` (640+ strings), right-to-left layout, Noto Naskh Arabic font; language saved to the profile | I01–I03 |
| FR-16 | Public statistics page | Done | `#/statistics`: approved overcharge reports per city, monthly chart with table view, shortages, top searches | T10, T18 |
| FR-17 | Bilingual guides managed by admins | Done | `#/guides`, `#/guide/:slug`, admin guide editor | T17 |

## Non-functional requirements

| ID | Requirement (SRS 9.4) | Status | How it is met / evidence |
|---|---|---|---|
| NFR-01 | Search results in under 1 s for 95% of queries | Met | Average ≈ 4.5 ms, 95th percentile ≈ 9 ms on 550 medicines in MongoDB (server `Server-Timing`; Admin → Overview) |
| NFR-02 | Pages load in under 3 s on 4G | Met | Lighthouse mobile (simulated slow 4G): largest contentful paint 2.4–2.8 s on every page audited; gzip compression, no build step, Leaflet loaded only on the map page |
| NFR-03 | At least 500 users at the same time | Met | Load test: 500 concurrent connections firing continuously for 10 s against search (each search also writes a log to MongoDB), about 700 requests/s, 99th percentile 949 ms, no errors (autocannon). That is far heavier than 500 real visitors |
| NFR-04 | Equivalents within 3 taps/clicks from the home page | Met | Type in the home search box → pick a suggestion (1 click) → the medicine page opens with the equivalents table |
| NFR-05 | Mobile-first, works from 360 px wide | Met | Breakpoints at 1120/920/680/405 px; every page checked at 390 px with no horizontal scrolling (M01) |
| NFR-06 | WCAG 2.1 AA: contrast, text size, keyboard use | Met | Lighthouse accessibility 100 on 6 of 7 pages (96 on the map); contrast fixed to ≥ 4.5:1; skip link, labels, focus trap, keyboard combobox (M10); chart has a table view; I01–I03 for Urdu |
| NFR-07 | HTTPS everywhere; passwords hashed with bcrypt | Met | Production HTTP→HTTPS redirect, HSTS, `Secure` cookies; bcrypt cost 12 (T06, U06) |
| NFR-08 | Report forms limited to 10 submissions per user per hour | Met | `enforceReportLimit()` (T11) |
| NFR-09 | All inputs validated against injection and XSS | Met | Server-side validation on every endpoint turns input into plain values, so MongoDB query operators cannot be injected; regex-escaped search; output escaping; CSP (T02, T07, T21, U05, M05) |
| NFR-10 | Receipt photos: location metadata removed, admin-only | Met | `stripImageMetadata()`, private `uploads/`, admin-only endpoint (U04, T10) |
| NFR-11 | Role-based access for admin functions | Met | `requireRole('admin')` on every admin endpoint (T14) |
| NFR-12 | 99% availability, nightly backups | Met (backups) / hosting-dependent (uptime) | Nightly export of every MongoDB collection at 02:00, 7 kept, with `npm run restore` (T19); `/api/health` pings the database for the host's health checks and restarts. Uptime depends on the hosting plan (a paid Render instance does not sleep) |
| NFR-13 | Every price shows source and date; prices older than 60 days flagged | Met | Price source line on every medicine page; "Possibly outdated" badge (T03, T05) |

## CS344 project manual

| Manual item | Where |
|---|---|
| At least 4 pages, consistent navigation | 15 routes: home, search, medicine, map, guides, guide, statistics, about, login, dashboard, two report forms, pharmacist, admin (9 sections) |
| Semantic HTML5, external CSS, responsive, accessible | `public/index.html`, `public/styles.css`, page modules |
| Client-side interactivity | Autocomplete, filters, map, modal dialogs, language switch, CSV preview |
| ≥ 2 dynamic database features | Search, medicine details, reports, saved lists, alerts, statistics, admin CRUD: every page reads and writes MongoDB through the API |
| Server-side validation | `server/lib/validate.js` on every endpoint |
| Version control, README, no secrets | `.gitignore`, `.env.example`, `README.md` |
| Architecture, HTTP examples, ≥ 3 security measures, testing | `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/SECURITY.md`, `docs/TESTING.md` |
| Implementation report | `docs/Implementation_Report.pdf` |

## Deliberately out of scope (as in the proposal)

These were listed as future work or "nice to have" in the proposal and are not part of this release:

- Sending the one-time code by SMS. Users can sign in with their phone number, but codes are delivered by email; SMS needs a paid gateway account, and adding one only touches `server/lib/mailer.js`.
- Automatic download of DRAP price lists. Prices are uploaded by an admin as a CSV each month.
- Cities beyond Islamabad, Lahore and Karachi. Cities are data, so adding one needs no code change beyond its map centre.
- Native mobile apps and online ordering. DawaCheck sells nothing.

## Data honesty

Until an admin uploads the official DRAP price list, the catalog is an **illustrative sample**: real
active ingredients and strengths, fictional brand and manufacturer names, plausible prices. Pharmacy names
are fictional and placed in real neighbourhoods. Every sample record is marked `SAMPLE` in the interface,
and the banner says so. Uploading a real CSV replaces sample prices with official ones.
