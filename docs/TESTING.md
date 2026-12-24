# Testing

DawaCheck is tested at three levels:

1. **Automated tests** (`npm test`, Node's built-in test runner): unit tests, API integration tests and translation checks.
2. **Browser end-to-end checks** with Playwright (Chromium), on desktop (1366 px) and phone (390 px) widths.
3. **Lighthouse audits** for performance, accessibility, best practices and SEO.

## 1. Automated tests

```bash
npm test
```

The API tests need MongoDB running (the same server the app uses, `MONGODB_URI`). Each test file creates its
own **temporary MongoDB database** (`dawacheck_test_<random>`), seeds it with the sample catalog, starts the
real Express app on a random port and talks to it over HTTP exactly like the browser does (session cookie
and CSRF header included). The temporary database is dropped at the end, so the `dawacheck` database you
work with is never touched.

Result of the latest run, against MongoDB 8.0: **30 tests, 30 passed, 0 failed** (about 2 s).

| ID | Requirement | What is checked | Result |
|---|---|---|---|
| T01 | FR-01 | Autocomplete returns paracetamol medicines for the typo "paracetmol" | Pass |
| T02 | FR-02, NFR-09 | Ingredient search, paging, fuzzy "did you mean", no results for nonsense, injection-style text treated as plain text | Pass |
| T03 | FR-03, FR-04 | MRP with source/date; equivalents share ingredient, strength and form, are sorted by unit price and show Rs and % savings; unknown medicine is 404 | Pass |
| T04 | FR-05 | Narrow-therapeutic-index medicines are flagged | Pass |
| T05 | NFR-13 | Prices older than 60 days are marked as possibly outdated | Pass |
| T06 | FR-08, NFR-07 | Register (field validation, hashed password, email sent), login blocked until verified, sign-in with the phone number in another format, duplicate phone refused, wrong code rejected, verify, session, logout, wrong password 401, forgot/reset, no account enumeration | Pass |
| T07 | NFR-09 | A state-changing request without the CSRF header is refused (403) | Pass |
| T08 | FR-07, FR-14 | Guests cannot report (401); report created; own report cannot be confirmed; confirmation counted; report hidden after 72 hours | Pass |
| T09 | FR-06 | Map data for a city with coordinates; nearest city and distance ordering from a location | Pass |
| T10 | FR-09, FR-16, NFR-10 | Price below MRP rejected; receipt saved with location/EXIF data removed; receipt hidden from users (403) and not public; admin approval updates public statistics | Pass |
| T11 | NFR-08 | The 11th report within an hour is refused (429) | Pass |
| T12 | FR-11, FR-12 | Saving a medicine and a restock alert; an admin price change and an "in stock" report send the right emails | Pass |
| T13 | FR-13 | Pharmacist applies, admin approves, role changes and later reports carry the verified badge | Pass |
| T14 | NFR-11 | Admin API refuses guests (401) and normal users (403); dashboard requires sign-in | Pass |
| T15 | FR-10 | CSV preview counts new/changed/error rows and saves nothing; a file with errors cannot be applied; a valid file updates prices, creates medicines, records price history; export is CSV | Pass |
| T16 | FR-10 | Admin removes a false stock report and it disappears from the medicine page | Pass |
| T17 | FR-17 | Guides are bilingual; an admin-created guide is published with paragraphs | Pass |
| T18 | FR-16, NFR-07 | Statistics for 3 cities and 6 months; CSP and `nosniff` headers present; unknown API path is 404 | Pass |
| T19 | NFR-12 | MongoDB: `/api/health` reports the database up; `$jsonSchema` rules reject malformed documents; sessions have a TTL index; backup → change data → restore brings back the backed-up data | Pass |
| T20 | FR-10 | Admin creates a medicine (form normalised); a duplicate in other letter case is refused (409); deleting a medicine or pharmacy also deletes its saved entries, alerts, price history, reports and confirmations | Pass |
| T21 | NFR-09 | MongoDB operator injection (`{"$ne": null}` as login fields, `q[$ne]=` in the query string, `.*` as a search, operator JSON as a slug or report field) is treated as plain text or rejected | Pass |
| I01 | FR-15 | Every `t('…')` key used in the front end exists in English and Urdu | Pass |
| I02 | FR-15 | Both dictionaries have identical keys and identical `{placeholders}` | Pass |
| I03 | FR-15 | Dynamic keys (roles, states, units, cities, admin sections) are complete | Pass |
| U01 | FR-01 | Edit distance handles typos and transpositions; normalisation; match scoring | Pass |
| U02 | FR-10 | CSV parser handles quotes, commas and line breaks inside fields | Pass |
| U03 | Security | CSV export neutralises formula injection (`=HYPERLINK(...)`) | Pass |
| U04 | NFR-10 | Image metadata stripping removes GPS/EXIF chunks and rejects non-images | Pass |
| U05 | Validation | Invalid email, out-of-range number and weak password give per-field errors; valid input is normalised | Pass |
| U06 | NFR-07 | bcrypt hashes verify correctly; OTPs are always 6 digits | Pass |

## 2. Browser end-to-end checks

Run with Playwright against the running app (scripts were used during development; results recorded here).

| ID | Flow | Steps | Result |
|---|---|---|---|
| M01 | Page load | All 15 routes at 1366 px and 390 px: no JavaScript errors, no horizontal scrolling on the phone width | Pass |
| M02 | Sign-up | Sign in → Create account → code shown (development mode) → wrong code shows an error → correct code → "Email verified" | Pass |
| M03 | Medicine actions | Save medicine, restock alert on, toasts announced | Pass |
| M04 | Reports | Stock report submitted; overcharge below MRP shows field errors; overcharge with receipt image accepted | Pass |
| M05 | XSS | A user named `<img src=x onerror=...>` is shown as text in the admin console; the script never runs | Pass |
| M06 | Pharmacist | Application submitted; admin approves from the console | Pass |
| M07 | Urdu | Language switch turns the page right-to-left with Urdu text in dashboard, home and forms; choice is saved to the profile | Pass |
| M08 | Admin | All 9 admin sections render; overcharge report approved; CSV preview shows counts and errors and disables "Apply" | Pass |
| M09 | Map | Leaflet map with coloured markers, list and selected-pharmacy panel; list scrolls beside a fixed-height map on desktop | Pass |
| M10 | Keyboard | Autocomplete works with arrow keys / Enter / Escape; dialogs trap focus and close with Escape; skip link reaches main content | Pass |

## 3. Lighthouse audit

Lighthouse 12, mobile emulation, local server. The full HTML reports are in [`docs/lighthouse/`](lighthouse/).

| Page | Performance | Accessibility | Best practices | SEO | Largest contentful paint |
|---|---|---|---|---|---|
| Home | 95 | 100 | 96 | 100 | 2.8 s |
| Search | 95 | 100 | 96 | 100 | 2.8 s |
| Medicine details | 92 | 100 | 96 | 100 | 2.8 s |
| Pharmacy map | 97 | 96 | 93 | 100 | 2.4 s |
| Statistics | 95 | 100 | 100 | 100 | 2.8 s |
| Guides | 95 | 100 | 100 | 100 | 2.8 s |
| About | 92 | 100 | 100 | 100 | 2.8 s |

Changes made because of the audit:

- Light grey text colours from the prototype were darkened (same hues) to meet the WCAG AA contrast ratio of 4.5:1.
- Stale stock reports are marked with an outlined status and a "fading" label instead of reduced opacity.
- Heading levels were made sequential, and the sort menu label is kept for screen readers on phones.

Remaining findings:

- **Font size (best practices):** the prototype uses 9–11 px labels in some chips. These were kept to preserve the approved design.
- **Map (best practices, accessibility):** the audit environment could not load OpenStreetMap tiles. Leaflet's marker targets are below the 48 px touch-target guideline; the list beside the map gives the same information with large targets.

## Performance

Measured with the app connected to MongoDB 8.0 on the same machine, with the 550-medicine sample dataset.

Search requests take **about 4.5 ms on average (median 3.9 ms, 95th percentile 9.2 ms, slowest 14.7 ms)**
over 300 searches, measured by the server (`Server-Timing` header; also shown in **Admin → Overview**).
The SRS target is under 1 second (NFR-01).

**Load test (NFR-03):** `npx autocannon -c 500 -d 10 "http://localhost:5173/api/medicines?q=paracetamol"`
kept 500 connections sending requests back to back for 10 seconds: about **700 requests per second**,
median latency 684 ms, 99th percentile **949 ms**, no errors. Every search also writes a log entry to
MongoDB, so this tests writes as well as reads. That is a much heavier load than 500 people using the site
at once, since real visitors pause between actions.
