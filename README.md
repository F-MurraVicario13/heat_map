# heat_map

CityPulse is a portfolio-grade migration trends map built with React, Vite, Leaflet, Supabase, and Recharts. It visualizes U.S. metro migration shifts from IRS county-to-county movement data, supports viewport-based querying, and opens city-level trend panels for deeper inspection.

## Stack

- React 18 + Vite
- Leaflet + OpenStreetMap tiles
- Supabase Postgres
- Recharts
- Tailwind CSS
- Python ETL for IRS migration ingestion

## Features

- Viewport-driven metro queries with debounce and cache reuse
- Editorial map UI tuned for recruiter-facing presentation
- Year filter for 2018-2022
- Metro detail panel with trend chart, top inbound origins, and top outbound destinations
- Shareable PNG export from the detail panel
- Supabase-backed ETL pipeline for IRS county outflow files

## Local development

1. Install dependencies:

```bash
npm install
```

2. Create `.env.local` with:

```bash
VITE_SUPABASE_URL=...
VITE_SUPABASE_ANON_KEY=...
SUPABASE_DB_URL=...
```

3. Start the app:

```bash
npm run dev
```

4. Build for production:

```bash
npm run build
```

## Database setup

Apply the SQL migrations in:

- `supabase/migrations/001_init.sql`
- `supabase/migrations/002_rls.sql`

These create:

- `cities`
- `migration_metrics`
- `migration_flows`
- `cities_in_bounds(...)`

## ETL

The ingestion pipeline lives in:

- `supabase/seed/load_irs.py`
- `supabase/seed/compute_metrics.py`

Install ETL dependencies in a local virtualenv:

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r supabase/seed/requirements.txt
```

Then run:

```bash
.venv/bin/python supabase/seed/load_irs.py \
  --irs-dir supabase/seed/data/irs \
  --delineation-file supabase/seed/data/census/list1_2023.xlsx \
  --cbsa-shapefile-zip supabase/seed/data/census/cb_2023_us_cbsa_500k.zip \
  --truncate

.venv/bin/python supabase/seed/compute_metrics.py
```

## Production notes

- The app is configured for a North America map frame rather than a full-world slippy map.
- Marker rendering uses Leaflet canvas for lower map lag.
- Corridor overlay code remains in the codebase but is currently disabled in the live map view.
- `pct_change` will remain `null` unless a metro population baseline file is loaded into the ETL.

## Launch checklist

- Add a real population baseline file if you want `% change` populated
- Rotate any exposed Supabase database credentials
- Add favicon / Open Graph metadata before public launch
- Deploy the frontend and set production environment variables
