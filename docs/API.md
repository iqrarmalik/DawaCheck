# DawaCheck HTTP API

All endpoints are under `/api` and exchange JSON (`Content-Type: application/json`), except the receipt
upload and CSV import (`multipart/form-data`) and the CSV downloads (`text/csv`).

**Conventions**

- **Sessions:** after login the server sets an `HttpOnly`, `SameSite=Lax` cookie `dc_session` (and `Secure` in production).
- **CSRF guard:** every `POST`, `PUT`, `PATCH` and `DELETE` must send the header `X-Requested-With: DawaCheck`.
  Browsers cannot add this header to cross-site form posts, so forged requests are refused with `403`.
- **Errors** have the shape `{ "error": "message", "fields": { "fieldName": "message" } }` (`fields` only for validation errors).
- **Responses** to `/api` are sent with `Cache-Control: no-store`.

## Status codes used

| Code | Meaning in DawaCheck |
|---|---|
| 200 OK | Successful read or update |
| 201 Created | Account, report, confirmation, alert, application or record created |
| 400 Bad Request | Validation failed (`fields` lists each problem), wrong OTP, CSV with errors |
| 401 Unauthorized | Not signed in, or wrong email/password |
| 403 Forbidden | Signed in without the required role, email not verified, suspended account at sign-in, missing CSRF header |
| 404 Not Found | Unknown medicine, guide, record or API path |
| 409 Conflict | Email already registered, duplicate report within 30 minutes, report already confirmed |
| 413 Payload Too Large | Receipt over 4 MB or CSV over 2 MB |
| 429 Too Many Requests | More than 10 reports per hour, too many sign-in attempts, OTP resend within 60 s |
| 500 Internal Server Error | Unexpected error (details are logged on the server, never sent to the client) |
| 503 Service Unavailable | `/api/health` only: the server is running but MongoDB does not answer |

## Endpoints

### Public

| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | Health check for the hosting platform; pings MongoDB (`{"ok":true,"database":"up"}`, or 503 when the database is down) |
| GET | `/api/meta` | Cities, map centres, catalog counts, freshness rules, sample-data flag |
| GET | `/api/medicines/suggest?q=` | Autocomplete: up to 8 medicines and matching ingredients (typo-tolerant) |
| GET | `/api/medicines?q=&by=all\|brand\|ingredient&category=&form=&sort=relevance\|price\|name&page=&limit=` | Search with filters and paging; falls back to fuzzy matches with `didYouMean` |
| GET | `/api/medicines/facets` | Categories and forms for the filter menus |
| GET | `/api/medicines/featured` | Home page: popular medicines and the hero comparison |
| GET | `/api/medicines/:slug?city=` | Medicine, equivalents sorted by unit price, price history, stock reports for the city |
| GET | `/api/pharmacies?city=&medicine=&status=all\|in\|out\|reported&lat=&lng=` | Map data: pharmacies with the latest report for a medicine; with `lat/lng`, the nearest city and distances |
| GET | `/api/pharmacies/options?city=` | Pharmacy list for report forms |
| GET | `/api/guides` · `/api/guides/:slug` | Bilingual guides |
| GET | `/api/stats` | City statistics: approved overcharge reports, 72-hour stock picture, top shortages, monthly counts, top searches |
| POST | `/api/feedback` | Anonymous 1–5 rating of a search |

### Accounts (`/api/auth`)

| Method | Path | Description |
|---|---|---|
| GET | `/me` | The signed-in user, or `null` |
| POST | `/register` | Create an account and email a 6-digit code |
| POST | `/verify` | Confirm the email code and sign in |
| POST | `/resend` | Send a new code (`purpose`: `verify` or `reset`) |
| POST | `/login` · `/logout` | Sign in / out |
| POST | `/forgot` · `/reset` | Request a reset code / set a new password with it |

### Signed-in users

| Method | Path | Description |
|---|---|---|
| POST | `/api/stock-reports` | Report a medicine in or out of stock at a pharmacy |
| POST | `/api/stock-reports/:id/confirm` | Confirm someone else's report (raises its confidence) |
| POST | `/api/overcharge-reports` | Report a price above MRP, with an optional receipt image (multipart) |
| GET | `/api/me/dashboard` | Saved medicines, alerts, own reports, pharmacist application |
| PATCH | `/api/me` | Update name, phone, city, language |
| PUT · PATCH · DELETE | `/api/me/saved/:slug` | Save a medicine · switch its price alerts · remove it |
| POST · DELETE | `/api/me/restock-alerts` · `/api/me/restock-alerts/:id` | Restock alert for a medicine in a city |
| POST | `/api/me/pharmacist-application` | Apply for a verified pharmacist account |

### Admin only (`/api/admin`)

| Method | Path | Description |
|---|---|---|
| GET | `/overview` | Totals and the proposal's success metrics |
| GET · POST · PUT · DELETE | `/medicines`, `/medicines/:id` | Manage medicines and prices |
| GET | `/prices/template.csv` · `/prices/export.csv` | CSV template and full price export |
| POST | `/prices/import?mode=preview\|apply` | Monthly DRAP price CSV: validate and preview, then apply |
| GET · POST | `/pharmacist-applications`, `/pharmacist-applications/:id/decision` | Review pharmacist applications |
| GET · POST | `/stock-reports`, `/stock-reports/:id/moderate` | Remove or restore stock reports |
| GET · POST | `/overcharge-reports`, `/overcharge-reports/:id/decision` | Approve or reject overcharge reports |
| GET | `/overcharge-reports/:id/receipt` | The (metadata-free) receipt image |
| GET · POST · PUT · DELETE | `/pharmacies`, `/pharmacies/:id` | Manage pharmacies |
| GET · POST · PUT · DELETE | `/guides`, `/guides/:id` | Manage bilingual guides |
| GET · PATCH | `/users`, `/users/:id` | Change roles, suspend accounts |
| GET | `/emails` | Email outbox (every OTP and alert sent) |

## Real request/response examples

These were captured from the running application (security headers shortened).

### 1. Autocomplete with a spelling mistake — `GET` → `200 OK`

```http
GET /api/medicines/suggest?q=paracetmol HTTP/1.1
Host: localhost:5173
```

```http
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
Cache-Control: no-store
Content-Security-Policy: default-src 'self';script-src 'self';...
X-Content-Type-Options: nosniff

{"medicines":[{"slug":"folioryn-120-mg-5-ml-syrup","brand":"Folioryn","ingredient":"Paracetamol",
 "strength":"120 mg/5 ml","form":"Syrup","mrp":128},
 {"slug":"gaviotor-500-500-mg-tablet","brand":"Gaviotor 500","ingredient":"Paracetamol",
 "strength":"500 mg","form":"Tablet","mrp":142}, ...],
 "ingredients":["Paracetamol"]}
```

### 2. Search by ingredient with paging — `GET` → `200 OK`

```http
GET /api/medicines?q=omeprazole&by=ingredient&limit=2 HTTP/1.1
```

```json
{"results":[{"id":94,"slug":"brivator-40-40-mg-capsule","brand":"Brivator 40","ingredient":"Omeprazole",
  "strength":"40 mg","form":"Capsule","packSize":14,"unit":"capsule","mrp":715,"perUnit":51.07,
  "priceSource":"DawaCheck sample dataset (illustrative, not DRAP)","priceUpdated":"2026-11-08",
  "priceAgeDays":36,"priceOutdated":false,"isSample":true,"equivalents":4}, ...],
 "total":23,"page":1,"pages":12,"fuzzy":false,"didYouMean":null}
```

### 3. Server-side validation — `POST` → `400 Bad Request`

```http
POST /api/auth/login HTTP/1.1
Content-Type: application/json
X-Requested-With: DawaCheck

{"email":"not-an-email","password":""}
```

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json; charset=utf-8

{"error":"Please correct the highlighted fields.",
 "fields":{"email":"Enter a valid email address.","password":"Password is required."}}
```

### 4. Protected action without a session — `POST` → `401 Unauthorized`

```http
POST /api/stock-reports HTTP/1.1
Content-Type: application/json
X-Requested-With: DawaCheck

{"medicine":"reliva-500","pharmacyId":1,"status":"in"}
```

```http
HTTP/1.1 401 Unauthorized

{"error":"Please sign in to continue."}
```

### 5. Forged cross-site request (no CSRF header) — `POST` → `403 Forbidden`

```http
POST /api/auth/login HTTP/1.1
Content-Type: application/json

{}
```

```http
HTTP/1.1 403 Forbidden

{"error":"Request blocked: missing security header."}
```

### 6. Successful stock report — `POST` → `201 Created`

```http
POST /api/stock-reports HTTP/1.1
Cookie: dc_session=…
Content-Type: application/json
X-Requested-With: DawaCheck

{"medicine":"reliva-500","pharmacyId":13,"status":"in","note":"Plenty of packs"}
```

```http
HTTP/1.1 201 Created

{"message":"Thank you! Your stock report is now on the map.","id":338,"byPharmacist":false}
```
