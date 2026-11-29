# Dashboard

How the whole app works and how to test it, step by step: [`docs/GUIDE.md`](../docs/GUIDE.md).

Next.js (App Router) + HeroUI v3 + Tailwind v4. Renders the checklist state from the backend
(CONTRACTS.md §3–§5). No business logic here: statuses, flags and values come from the backend.

```bash
npm install
npm run dev            # http://localhost:3000
```

The dev server sometimes keeps serving old CSS after `app/globals.css` changes or after an `npm run build`
(they share `.next/`). If styles look stale: stop dev, `rm -rf .next`, start again.

## Pages

| Route | What |
|---|---|
| `/visit/[id]` | Main screen (built for a 1920×1080 recording). Live from `ws://…/ws/dashboard/{id}`. |
| `/visit/demo` | Same screen, rendered from `fixtures/state.json`. No backend needed. |
| `/new` | Create a visit: batch upload (photos + transcript) or start live (QR code for the phone). |
| `/capture?visit=v1` | Phone fallback for the glasses: rear camera frame every 1 s, mic as 16 kHz PCM16, plays `say`. |
| `/eval` | Table from `../eval/report.json` (empty state until it exists). |

Query params: `?backend=https://…` overrides the backend for that page, `?fixture=1` forces the fixture,
`#item-<item_id>` jumps to an item.

## Env

| Var | Default | |
|---|---|---|
| `NEXT_PUBLIC_BACKEND_URL` | `http://localhost:8000` | REST + sockets |
| `NEXT_PUBLIC_PUBLIC_DASHBOARD_URL` | page origin | Base URL put in the phone QR code (LAN IP or tunnel) |
| `EVAL_REPORT_PATH` | `../eval/report.json` | Where `/eval` reads the report (after Supabase) |
| `NEXT_PUBLIC_SUPABASE_URL` | none | Supabase project; turns on the cloud path |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | none | Publishable key (read-only through RLS) |

Put them in `dashboard/.env.local` (gitignored).

## Cloud (Supabase)

With the two Supabase vars set, `/visit/[id]` also reads `visits.state` from Supabase and re-reads it on every
Realtime change, so the screen works without reaching the laptop backend (e.g. deployed). The newer
`state.updated_at` wins between the socket and the cloud. Frames and "say" still come from the backend socket,
edits still go to the backend REST API. `/new` lists recent visits from Supabase; `/eval` shows the newest
`eval_reports` row first. Schema, migrations and rules for the backend: `supabase/README.md`.

## Mock backend

`npm run mock` starts a fake backend on :8000 (`PORT=8010 npm run mock` to keep :8000 free). It implements the
REST routes and both sockets, and replays the fixture item by item on `POST /visits/{id}/batch` or when a device
says `hello`, so the live highlight, counters and feed can be rehearsed. It extracts nothing from uploads.

```bash
PORT=8010 npm run mock
# open http://localhost:3000/new?backend=http://localhost:8010
```

## Phone capture needs https

Phones only allow the camera on https (or localhost), and an https page can only open `wss://` sockets.
Use one tunnel for the dashboard and one for the backend (e.g. `cloudflared tunnel --url http://localhost:3000`
and `… :8000`), then open `https://<dash-tunnel>/capture?visit=v1&backend=https://<backend-tunnel>`.
`/new` → Live builds that link and a QR code for you.

## Things the contract doesn't cover yet

- **Visit name**: the state has none. `/new` stores the name you type in `localStorage`; other browsers show `Visit <id>`.
- **Conflict "Use this" on the quote side** needs the quote's answer. The dashboard reads an optional
  `evidence[].value` (the value that piece of evidence supports). Without it, that side points to Edit.
- **Photo urls** are resolved against the backend (`/media/v1/p.jpg` → `http://localhost:8000/media/v1/p.jpg`).
- The backend must allow CORS from the dashboard origin for the REST calls (sockets don't need it).

## Fixture

`fixtures/state.json` is hand-written from CONTRACTS.md: one item of each status, a conflict, 5 flags, 4 photos.
Item ids are made up until `data/checklist/schema.json` lands.

## Look and assets

- Font: Satoshi (Indian Type Foundry), loaded at runtime from Fontshare's CDN under its free licence; Inter is the
  offline fallback.
- Icons: Phosphor Icons (MIT), all mapped in `components/visit/icons.tsx`.
- The fixture photos and the consultant portrait (`public/fixtures/people`) were generated with
  Higgsfield (GPT Image 2.6 and Soul 2). The consultant "Jonas Weber" is fictional (`lib/consultant.ts`).
