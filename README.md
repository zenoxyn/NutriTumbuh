# NutriTumbuh

**A child nutrition monitoring web app that supports stunting prevention at community health posts (posyandu).**

<p align="center">
  <a href="https://nutri-tumbuh.vercel.app/" target="_blank">
    <img src="https://img.shields.io/badge/Live%20Demo-nutri--tumbuh.vercel.app-000000?logo=vercel&logoColor=white" alt="Live Demo" />
  </a>
  <img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Express-000000?logo=express&logoColor=white" alt="Express" />
  <img src="https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/Tailwind%20CSS-06B6D4?logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
</p>

**🔗 Live demo: [nutri-tumbuh.vercel.app](https://nutri-tumbuh.vercel.app/)**

## Overview

NutriTumbuh helps health volunteers (*kader*) and parents track toddler growth, log daily food intake, analyze nutritional adequacy against Indonesia's recommended dietary allowances (AKG), and get menu recommendations. Nutritional status is calculated using anthropometric **Z-scores** following WHO standards and Indonesian Ministry of Health Regulation (Permenkes) No. 2 of 2020.

Developed as part of **Unesatech 11**.

## Features

| Role | Capabilities |
| ---- | ------------ |
| **Parent** | Register children, log daily condition and intake, view growth history and Z-score charts, get menu recommendations, review checkup history |
| **Kader** | Record anthropometric measurements (weight, height, measurement position), monitor category distribution on a dashboard, keep a logbook, track children needing special attention |
| **Admin** | Manage food ingredients and recipes (CRUD), bulk import children and measurements via CSV, manage WHO and TKPI reference data |

**Cross-role capabilities**

- Z-score calculation for weight-for-age, height-for-age, and weight-for-height, with measurement position correction
- AKG analysis and monthly intake aggregation
- Rule-based menu recommendations using filtering and ranking
- Token-based authentication with a 24-hour expiry

## Tech Stack

| Layer | Technology |
| ----- | ---------- |
| Language | TypeScript 5.9 |
| Backend | Express 5 |
| Frontend | Vite 8, Tailwind CSS 4, JavaScript, Chart.js 4 |
| Storage | In-memory store, seeded from CSV and Markdown datasets |
| Runtime | Node.js 24, tsx |
| Deployment | Vercel (serverless function) |

## Architecture

```text
Browser ──► /api/v1/*      Express router (Bearer token auth)
                            └─► src/store.ts (in-memory data)

Browser ──► /<page>        Express renders views/*.html
                            └─► injects assets from public/build/manifest.json
```

Reference data (WHO standards, TKPI food composition, and recipes) is loaded from files in the repository at server startup, so no external database is needed for demo and evaluation.

## Getting Started

### Prerequisites

- Node.js 24 or later
- npm (or Bun, since the repo includes `bun.lock`)

### Installation

```bash
git clone https://github.com/zenoxyn/NutriTumbuh.git
cd NutriTumbuh
npm install
cp .env.example .env
```

### Run

```bash
# Development (Vite HMR + Express)
npm run dev

# Local production build
npm run build
npm start
```

Open `http://localhost:3000`.

### Environment Variables

| Variable | Default | Description |
| -------- | ------- | ----------- |
| `PORT` | `3000` | Local server port |
| `NODE_ENV` | `development` | Use `production` to run without the Vite dev server |
| `APP_TIMEZONE` | `Asia/Jakarta` | Time zone for local dates |
| `DESA_NAMA` | `Desa Melati` | Village name used by the region seeder |
| `ADMIN_PASSWORD` | _(empty)_ | If empty, the demo password is used |
| `DISABLE_DEMO_ACCOUNTS` | `false` | Set `true` to disable demo accounts |
| `NUTRITION_DEMO_ALLOW_DATA_LENGKAP` | `true` | Allows recipes labeled `DATA_LENGKAP` in demo mode |
| `ML_ENABLED` | `false` | Optional, currently unused |

## Demo Accounts

Try the [live demo](https://nutri-tumbuh.vercel.app/) with these accounts, which are created automatically on startup:

| Role | Email | Password |
| ---- | ----- | -------- |
| Admin | `admin@gizi.local` | `AdminGizi123` |
| Kader | `kader@gizi.local` | `KaderGizi123` |
| Parent | `ortu@gizi.local` | `OrtuGizi123` |

The kader and parent accounts come with sample child data, so dashboards are populated immediately.

> **Security note:** for production use, set `ADMIN_PASSWORD` and `DISABLE_DEMO_ACCOUNTS=true`.

## Project Structure

```text
api/index.ts              Vercel entry point
server.ts                 Local server entry point (dev and production)
src/
  app.ts                  Express setup and page routes
  store.ts                In-memory storage and data seeder
  config.ts               AKG config, nutritional status categories, Z-score thresholds
  routes/api.ts           /api/v1 endpoints
  services/
    zscore.ts             Z-score calculation and position correction
    nutrition.ts          AKG analysis and monthly aggregation
    recommendation.ts     Menu recommendation filtering and ranking
  data/                   Source datasets (WHO standards, TKPI, recipes)
views/                    HTML page templates
resources/                Client-side CSS and JavaScript
public/                   Static assets and build output
tests/js/                 JavaScript tests
docs/                     API contract, SRS deviations, operational docs
```

## Deployment

Configured for Vercel via `vercel.json`.

```bash
vercel login
vercel --prod
```

Or connect the GitHub repository in the Vercel dashboard:

- **Framework Preset:** Other
- **Build Command:** `npm run build`
- **Output Directory:** `public`

Set `NODE_ENV=production` and `APP_TIMEZONE=Asia/Jakarta` in the dashboard.

## Testing

```bash
npm run test:js    # JavaScript tests (node --test)
npm run lint       # Type check with tsc --noEmit
npm run build      # Build assets with Vite
```

Current coverage includes Indonesian number and date formatting, nutritional status labels, recommendation filter logic, and an Express app smoke test.

## Limitations

This version is built for demos, presentations, and feature evaluation.

- **Volatile storage.** Transactional data (children, measurements, intake, login tokens) lives in memory and is lost when the server restarts or a serverless instance is recycled.
- **Non-persistent sessions.** Tokens are held in process memory, so multi-instance deployments need shared storage.
- **No ML integration yet.** Menu recommendations use a local rule engine.

**Next step:** replace `src/store.ts` with a PostgreSQL adapter (e.g. `pg` or Vercel Postgres) or Redis/KV. The HTTP and API layers stay unchanged.

## References

- Permenkes No. 2 of 2020 on Child Anthropometric Standards
- TKPI 2020 (Indonesian Food Composition Table)
- Standardized nutrition recipe dataset labeled by age and TKPI
- SKPL (SRS) for Child Stunting Nutrition Monitoring System v2.0
- Docs: [`docs/kontrak-api.md`](docs/kontrak-api.md), [`docs/deviasi-skpl.md`](docs/deviasi-skpl.md)

## License

No license specified yet. Add a `LICENSE` file before making the repository public.

## Author

**Novanda Ega Arenta**
Informatics Engineering student, Universitas Negeri Surabaya (UNESA)
