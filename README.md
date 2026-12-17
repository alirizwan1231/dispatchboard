# DispatchBoard — Dispatch Whiteboard

Advanced truck dispatch whiteboard for multi-company dispatch desks:
every company, truck, driver and load on one weekly whiteboard.
Design follows Ali's chosen reference (SUBLY dark SaaS dashboard,
`design-reference-dark.jpg`): near-black charcoal surfaces, hairline
borders, compact dense layout, one orange-red accent (#FF4D2E) used
sparingly, dark-tinted semantic status pills. No purple, no decorative
gradients. **Dark + light themes** (dark default) with a sun/moon toggle
in the topbar and an Appearance switch in Settings; the choice persists
in `localStorage` (`dispatchboard-theme`) and is applied before first
paint. Both themes share one design language via CSS variables in
`globals.css` (`:root` = dark, `:root[data-theme="light"]` = light).

## Run locally

Copy `.env.example` to `.env.local` first and fill in the Supabase
project URL and publishable (anon) key (see **Backend (Supabase)** below).

```bash
npm install
npm run dev        # http://localhost:3000
# or production:
npm run build && npm run start
```

## What's built

- **Whiteboard** — KPI cards (label, icon chip, big number, delta) (active loads, weekly revenue, available
  trucks, on-time, pending) with AI insight line; weekly Mon–Sun grid
  x drivers with color-coded load cards; week prev/next/today; company,
  status and search filters that actually filter; pending loads with
  Assign; alerts (insurance/medical expiry, load issues); dashed
  "+ Add load" slots per driver/day.
- **Load detail** — floating right panel: route timeline, rate, $/mile,
  your dispatch fee, driver/truck/company, broker contact, rate con /
  BOL / POD checklist, status changer, notes, activity log.
- **Add / Edit / Assign load** — full form with live $/mile and
  dispatch-fee preview; changes reflect across every view and KPI.
- **Loads** — searchable, filterable, sortable table (date / rate /
  $/mile), CSV export that really downloads.
- **Drivers** — weekly revenue, loads, rating, truck, document expiry
  warnings, one-click book-a-load.
- **Trucks** — fleet table: equipment, status, location, driver,
  weekly revenue, insurance expiry.
- **Companies** — MC/DOT, trucks/drivers, weekly revenue, dispatch
  fee % and your earnings; "Open board" filters the whole app.
- **Reports** — dot-matrix daily revenue chart (peak day in accent
  with tooltip chip), fleet-utilization semicircular gauge, top lanes, driver
  leaderboard, company breakdown, dispatch-fee earnings, CSV export.
- **Documents** — rate cons, BOLs, PODs, insurance, W9, CDL, medical
  cards with verified/pending/expiring/missing states + upload UI.
- **Settings** — workspace name, team & roles, per-company dispatch
  fee defaults (editable, live), notification toggles, sample-data loader.
- **Dispatch AI bar** — answers from live board data (pending loads,
  available drivers, best $/mile lane) with suggestion chips.
- Board data lives in Supabase (Postgres + Realtime): sign up,
  create a dispatch desk (workspace), and changes sync live to
  everyone on that desk. Row Level Security keeps each desk's
  companies, trucks, drivers and loads private to its members.

A new desk starts empty; "Add sample data" on the empty board loads
realistic sample companies, drivers, trucks and loads for the current
week so the board can be tried before real data goes in.

## Structure

```
src/lib/data.ts     Typed models + sample data
src/lib/supabase.ts Supabase browser client (env-driven)
src/lib/db.ts       Workspace/board queries + realtime subscription
supabase/schema.sql Tables, RLS policies, signup trigger, create_workspace()
src/app/page.tsx    App shell + all views + detail panel + modal
src/app/layout.tsx  Font (Inter) + metadata + theme init script
src/app/globals.css Theme tokens (dark + light CSS variables)
screenshots/        Verified screenshots (dark/light, 1440/1280/375, detail, reports, modal)
```

Stack: Next.js (App Router) + TypeScript + Tailwind CSS 4 + lucide-react
+ Supabase (Postgres, Auth, Realtime).
No chart library — charts are hand-rolled.

## Next

1. Real document storage (rate con / BOL / POD uploads).
2. Driver SMS/email updates, weekly owner/driver PDF reports.
3. Landing page for the done-for-you service offer.

## Backend (Supabase)

Complete backend on Supabase (Postgres + Auth + Realtime):

1. Create a Supabase project, then run `supabase/schema.sql` once in the
   SQL editor. It creates workspaces (dispatch desks), profiles,
   workspace_members, companies, trucks, drivers, loads and documents,
   with Row Level Security so each desk only sees its own data, a signup
   trigger that creates profiles, a `create_workspace()` RPC, and realtime
   on the board tables. The script is idempotent.
2. Copy `.env.example` to `.env.local` and fill in the project URL and
   publishable (anon) key. Never put the service_role key in the frontend.
3. `npm run dev`, sign up, create your dispatch desk, and use
   "Add sample data" on the empty board to test with realistic data.
