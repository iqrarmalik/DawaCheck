# DawaCheck — clearer medicine choices for Pakistan

DawaCheck is a free, bilingual (English / Urdu) website that helps patients in Pakistan:

- see the **regulated maximum retail price (MRP)** of a medicine, with its source and date;
- find **cheaper equivalents** with the same active ingredient, strength and dosage form, compared by price per unit;
- check **community stock reports** from nearby pharmacies on a map;
- **report overcharging** (with an optional receipt photo) and see moderated city statistics.

CS344 Web Engineering — semester project (Assignment 2 prototype → full working application).
Team: **Ali Ahmad (504418)** and **Iqrar ur Rehman (510188)**. Instructor: Naeema Asif.

> DawaCheck gives information, not medical advice. Brands and prices marked **SAMPLE** come from an
> illustrative dataset (real active ingredients, fictional brand names) until official DRAP price lists
> are uploaded through the admin CSV import.

---

## Running in VS Code (with MongoDB Community Server)

**You need:** Node.js 22 or newer and MongoDB Community Server, both installed and running on your computer.

1. **Check Node.js:** run `node -v` in a terminal; it should print v22 or higher (install the LTS version from nodejs.org if not).
2. **Check MongoDB is running.** The Windows installer sets it up as a service that starts by itself. If the server
   later says it cannot connect:
   - **Windows:** open *Services*, find **MongoDB Server (MongoDB)** and click *Start* (or run `net start MongoDB` in an administrator terminal).
   - **macOS (Homebrew):** `brew services start mongodb-community`
   - **Linux:** `sudo systemctl start mongod`

   You can open *MongoDB Compass* and connect to `mongodb://127.0.0.1:27017` to check.
3. Unzip the project and open the `DawaCheck` folder in VS Code (**File → Open Folder…**).
4. Open a terminal (**Terminal → New Terminal**) and run `npm install`.
5. Run `npm start`, or press **F5** and pick **Start DawaCheck server** (`.vscode/launch.json`).
6. Open <http://localhost:5173>.

On first start DawaCheck connects to `mongodb://127.0.0.1:27017`, creates a database called **`dawacheck`**
with its collections, validation rules and indexes, and fills it with the sample dataset. Open that database in
MongoDB Compass to see and edit the data: every page reads from it, so a change made there or in the admin
console shows on the website straight away.

Copying `.env.example` to `.env` is optional; the defaults work with a local MongoDB. Use `.env` to change the
connection (`MONGODB_URI`, for example a MongoDB Atlas `mongodb+srv://...` string) or the database name
(`MONGODB_DB`). On Windows use `copy .env.example .env` instead of `cp`.

## Quick start

```bash
npm install
```

```bash
cp .env.example .env
```

```bash
npm start
```

Open <http://localhost:5173>. The terminal prints `[db] Connected to MongoDB, database "dawacheck".` and, on the
first start, `[seed] ... loaded 550 medicines, 36 pharmacies and 4 guides into MongoDB.`

### Where the data comes from

All content on the website (medicines and prices, equivalents, pharmacies, stock and overcharge reports,
statistics, guides, users, saved lists and alerts) is read from MongoDB through the API. Nothing is built into
the pages. The sample dataset in `scripts/seed-data.mjs` (550 medicines with real active ingredients and
fictional brand names, 36 pharmacies, 4 bilingual guides and sample community reports) is only used to fill
an empty database once. To start with an empty database instead, set `SEED_SAMPLE_DATA=false` in `.env` and
add data through the admin console (CSV price upload, Pharmacies, Guides).

Create an admin account (needed for the admin console):

```bash
npm run create-admin -- --email you@example.com --name "Your Name" --password "ChooseAStrongPassword1"
```

If you leave out `--password`, a random one is generated and printed once.

### Signing up without an email server

When `SMTP_HOST` is empty and `NODE_ENV` is not `production`, emails are not delivered. Instead they are
printed in the server terminal and listed under **Admin → Email outbox**, and the 6-digit verification code
is shown on screen so the sign-up flow can be demonstrated. In production, configure SMTP (any provider,
e.g. Brevo, Mailgun, or a Gmail app password) and codes are only sent by email.

## Scripts

| Command | What it does |
|---|---|
| `npm start` | Connect to MongoDB and start the server (`PORT`, default 5173). Seeds an empty database automatically. |
| `npm run dev` | Start with automatic restart when server files change. |
| `npm test` | Run the automated test suite (29 tests). Needs MongoDB running; each test file uses its own temporary database, which is deleted afterwards. |
| `npm run create-admin` | Create or promote an admin account. |
| `npm run seed` | Load the sample dataset if the database is empty. |
| `npm run seed:reset` | **Drop the `dawacheck` database** and re-seed it from scratch. |
| `npm run demo:refresh` | Replace sample community reports with fresh ones (stock reports expire after 72 h). |
| `npm run backup` | Export every collection to `backups/dawacheck-<time>/` now (also runs every night at 02:00, keeping 7). |
| `npm run restore` | Load the newest backup back into MongoDB (or pass a folder: `npm run restore -- backups/dawacheck-...`). |

## Configuration (`.env`)

All settings are documented in [`.env.example`](.env.example). The real `.env` file is git-ignored and
must never be committed. The important ones:

| Variable | Purpose |
|---|---|
| `NODE_ENV` | `production` turns on the HTTPS redirect, HSTS, secure cookies and hides dev codes. |
| `PORT`, `APP_URL` | Port to listen on and the public URL used in email links. |
| `MONGODB_URI`, `MONGODB_DB` | MongoDB connection string (default `mongodb://127.0.0.1:27017`) and database name (default `dawacheck`). |
| `UPLOAD_DIR`, `BACKUP_DIR` | Private receipt uploads and nightly backups. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Outgoing email (OTP codes, price and restock alerts). |
| `SEED_SAMPLE_DATA` | `false` starts with an empty database instead of loading the sample dataset. |
| `SEED_SAMPLE_ACTIVITY` | `false` loads the sample catalogue without the sample community reports. |

## Live site and repository

- **Repository:** https://github.com/iqrarmalik/DawaCheck
- **Live site:** https://spin-ran-luis-testimonials.trycloudflare.com

> **Note for the instructor:** the live link is a temporary Cloudflare Tunnel address. If it does not open,
> please email us and we will send you a new link right away.

The live site runs on a team member's computer (Node.js + MongoDB Community Server) and is published at a public
HTTPS address with a free **Cloudflare Tunnel**. It works while that computer is on. The address changes each time
the tunnel restarts; to publish your own copy:

1. Start DawaCheck as above (`npm start`, it listens on <http://localhost:5173>).
2. Download `cloudflared` from <https://github.com/cloudflare/cloudflared/releases> (no account needed).
3. Run `cloudflared tunnel --url http://localhost:5173` and open the `https://....trycloudflare.com` address it prints.

## Deploying (Render)

1. Push the repository to GitHub (the `.gitignore` keeps `node_modules`, `.env`, `uploads/` and `backups/` out).
2. On Render create a **Web Service** from the repository, or use the included [`render.yaml`](render.yaml) blueprint.
   - Build command: `npm install` · Start command: `npm start` · Health check: `/api/health`
   - Environment: `NODE_ENV=production`, `APP_URL=https://<your-service>.onrender.com`, the `SMTP_*` values,
     `MONGODB_URI` (a hosted database such as a free **MongoDB Atlas** cluster; allow Render's outbound
     addresses in Atlas *Network Access*), and `UPLOAD_DIR`, `BACKUP_DIR` on a **persistent disk** (e.g. `/var/data/...`).
3. After the first deploy, open the Render shell and run `npm run create-admin -- --email ... --password ...`.

Render terminates HTTPS; the app trusts the proxy and redirects plain HTTP to HTTPS. The data lives in
MongoDB, so redeploys keep it; only receipt photos and backups need the persistent disk. Any host that runs
Node 22 and can reach a MongoDB server (Railway, a VPS with MongoDB installed) works the same way.

## Project structure

```
DawaCheck/
├── server.mjs               entry point: connect to MongoDB, seed if empty, nightly backups, listen
├── server/
│   ├── app.js               Express app: security headers, CSRF guard, routes, static files, errors
│   ├── config.js            .env loader and settings
│   ├── db/index.js          MongoDB connection and query helpers  ·  db/indexes.js  collections,
│   │                        $jsonSchema validation rules and indexes (applied on start)
│   ├── lib/                 auth sessions, validation, bcrypt/OTP, mailer, fuzzy search, CSV,
│   │                        image metadata stripping, rate limiting, backups, notifications
│   └── routes/              auth, medicines, pharmacies, reports, me (dashboard), content, admin
├── scripts/                 sample dataset, seeding, create-admin, backup, restore
├── public/                  the website (no build step)
│   ├── index.html, styles.css, app.js (router)   — design system kept from Assignment 2
│   ├── assets/              favicon
│   └── js/                  api client, state, layout, i18n (English + Urdu), pages/*
├── tests/                   node:test unit, API integration and translation tests
├── docs/                    architecture, API, security, testing, requirements, implementation report
└── design/                  Assignment 2 wireframes, design report, prototype screenshots
```

## Technology

| Layer | Choice |
|---|---|
| Front end | HTML5, CSS3 (one external stylesheet, mobile-first), vanilla JavaScript ES modules, hash-based single-page routing |
| Back end | Node.js 22, Express 4 |
| Database | MongoDB (Community Server locally, Atlas or any MongoDB 6+ in production) through the official `mongodb` Node.js driver |
| Map | Leaflet 1.9 with OpenStreetMap tiles |

Libraries used (all from npm, see `package.json`): [mongodb](https://www.mongodb.com/docs/drivers/node/current/) (database driver), [express](https://expressjs.com/),
[helmet](https://helmetjs.github.io/) (security headers), [compression](https://github.com/expressjs/compression),
[bcryptjs](https://github.com/dcodeIO/bcrypt.js) (password hashing), [multer](https://github.com/expressjs/multer)
(file uploads), [nodemailer](https://nodemailer.com/) (email), [leaflet](https://leafletjs.com/) (map).
Fonts: Plus Jakarta Sans, DM Sans and Noto Naskh Arabic from Google Fonts. Map data © OpenStreetMap contributors.

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — system diagram, request lifecycle, data model
- [docs/API.md](docs/API.md) — every endpoint, with real HTTP request/response examples
- [docs/SECURITY.md](docs/SECURITY.md) — security measures and the threats they address
- [docs/TESTING.md](docs/TESTING.md) — test table mapped to the SRS, with results
- [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) — every SRS requirement and where it is implemented
- [docs/Implementation_Report.pdf](docs/Implementation_Report.pdf) — the implementation report
