# Seed Pipeline

This ETL expects local source files before it can populate Supabase.

## Inputs

Place these under `supabase/seed/data/` or pass explicit paths:

1. IRS county outflow CSVs for target years `2018` to `2022`
   Expected filenames contain `county`, `outflow`, and the two-year pair:
   `countyoutflow1718.csv`, `countyoutflow1819.csv`, `countyoutflow1920.csv`, `countyoutflow2021.csv`, `countyoutflow2122.csv`

2. Census/OMB CBSA delineation file
   CSV or XLSX with county-to-CBSA mappings and CBSA titles

3. One of:
   - County centroid file: CSV/TSV/TXT with county GEOID plus latitude/longitude columns
   - National CBSA shapefile zip: for example `cb_2023_us_cbsa_500k.zip`

4. Optional metro population file
   CSV/TSV/XLSX with `cbsa`, `year`, and `population`

## Run

```bash
python -m pip install -r supabase/seed/requirements.txt

python supabase/seed/load_irs.py \
  --db-url "$SUPABASE_DB_URL" \
  --irs-dir supabase/seed/data/irs \
  --delineation-file supabase/seed/data/census/delineation.xlsx \
  --cbsa-shapefile-zip supabase/seed/data/census/cb_2023_us_cbsa_500k.zip \
  --population-file supabase/seed/data/census/metro_population.csv \
  --truncate

python supabase/seed/compute_metrics.py --db-url "$SUPABASE_DB_URL"
```

## Notes

- The loader aggregates county-level IRS flows to metro-level flows via CBSA mappings.
- It can use county centroids or a national CBSA shapefile to approximate metro marker positions.
- `pct_change` is only populated if a population file is supplied.
- Same-metro moves are excluded from `migration_flows`.
