"""
Load IRS county-to-county migration data into CityPulse Supabase tables.

Expected inputs:
- IRS county outflow CSV files for target years 2018-2022
- A CBSA delineation file from Census/OMB
- A county centroid file with county GEOIDs and lat/lng
- Optional metro population CSV for pct_change

Examples:
  python supabase/seed/load_irs.py \
    --db-url "$SUPABASE_DB_URL" \
    --irs-dir supabase/seed/data/irs \
    --delineation-file supabase/seed/data/census/delineation.xlsx \
    --county-centroids-file supabase/seed/data/census/county_centroids.csv \
    --population-file supabase/seed/data/census/metro_population.csv
"""

from __future__ import annotations

import argparse
import csv
import os
import re
import uuid
import zipfile
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, Iterator

import psycopg

try:
    from openpyxl import load_workbook
except ImportError:  # pragma: no cover - optional dependency
    load_workbook = None

try:
    import shapefile
except ImportError:  # pragma: no cover - optional dependency
    shapefile = None


CITY_NAMESPACE = uuid.UUID("516872db-b85a-4b7b-952f-dcb5b8b7e31a")
TARGET_YEARS = [2018, 2019, 2020, 2021, 2022]
STATE_RANGE = set(range(1, 57))
DEFAULT_BATCH_SIZE = 1000


@dataclass(frozen=True)
class Metro:
    city_id: str
    cbsa_code: str
    name: str
    lat: float
    lng: float


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--db-url", default=os.getenv("SUPABASE_DB_URL"))
    parser.add_argument("--irs-dir", type=Path, required=True)
    parser.add_argument("--delineation-file", type=Path, required=True)
    parser.add_argument("--county-centroids-file", type=Path)
    parser.add_argument("--cbsa-shapefile-zip", type=Path)
    parser.add_argument("--population-file", type=Path)
    parser.add_argument("--truncate", action="store_true")
    parser.add_argument("--batch-size", type=int, default=DEFAULT_BATCH_SIZE)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    if not args.db_url:
        raise SystemExit("Missing --db-url or SUPABASE_DB_URL")
    if not args.county_centroids_file and not args.cbsa_shapefile_zip:
        raise SystemExit(
            "Provide either --county-centroids-file or --cbsa-shapefile-zip"
        )

    county_to_cbsa, cbsa_names = load_delineation(args.delineation_file)
    population_lookup = (
        load_population_lookup(args.population_file) if args.population_file else {}
    )

    if args.cbsa_shapefile_zip:
        metros = build_metros_from_cbsa_shapes(args.cbsa_shapefile_zip, cbsa_names)
    else:
        county_centroids = load_county_centroids(args.county_centroids_file)
        metros = build_metros_from_counties(county_to_cbsa, cbsa_names, county_centroids)
    print(f"Prepared {len(metros)} metros from delineation inputs")

    flows, metrics = aggregate_irs_flows(
        irs_dir=args.irs_dir,
        county_to_cbsa=county_to_cbsa,
        population_lookup=population_lookup,
    )
    print(
        f"Prepared {len(flows)} metro-to-metro flow rows and "
        f"{len(metrics)} city-year metric rows"
    )

    with psycopg.connect(args.db_url) as conn:
        with conn.cursor() as cur:
            if args.truncate:
                cur.execute("truncate table public.migration_flows, public.migration_metrics, public.cities cascade")
                print("Truncated existing CityPulse tables")

            upsert_cities(cur, metros.values(), args.batch_size)
            upsert_metrics(cur, metrics.values(), args.batch_size)
            upsert_flows(cur, flows.values(), args.batch_size)

        conn.commit()

    print("IRS load complete")


def load_delineation(path: Path) -> tuple[dict[str, str], dict[str, str]]:
    rows = list(read_tabular_rows(path))
    if not rows:
        raise SystemExit(f"No rows found in delineation file: {path}")

    county_to_cbsa: dict[str, str] = {}
    cbsa_names: dict[str, str] = {}

    for row in rows:
        values = normalize_row(row)
        cbsa_code = first_value(values, "cbsacode", "cbsa")
        county_state = first_value(values, "fipsstatecode", "statecode", "statefips")
        county_code = first_value(values, "fipscountycode", "countycode", "countyfips")
        area_type = first_value(
            values,
            "metropolitanmicropolitanstatisticalareatype",
            "metromicro",
            "lsad",
        )
        title = first_value(
            values,
            "cbsatitle",
            "cbsa_title",
            "metropolitanmicropolitanstatisticalareatitle",
            "name",
        )

        if not cbsa_code or not county_state or not county_code or not title:
            continue

        if area_type and "metro" not in area_type.lower():
            continue

        county_fips = f"{digits_only(county_state).zfill(2)}{digits_only(county_code).zfill(3)}"
        county_to_cbsa[county_fips] = digits_only(cbsa_code).zfill(5)
        cbsa_names[digits_only(cbsa_code).zfill(5)] = clean_title(title)

    if not county_to_cbsa:
        raise SystemExit(
            "No county-to-CBSA mappings were parsed. Check delineation columns and file type."
        )

    return county_to_cbsa, cbsa_names


def load_county_centroids(path: Path) -> dict[str, tuple[float, float]]:
    centroids: dict[str, tuple[float, float]] = {}
    for row in read_tabular_rows(path):
        values = normalize_row(row)
        geoid = first_value(values, "geoid", "geoidcounty", "countyfips", "county_geoid")
        lat = first_value(values, "intptlat", "latitude", "lat")
        lng = first_value(values, "intptlong", "longitude", "lon", "lng")
        if not geoid or not lat or not lng:
            continue
        centroids[digits_only(geoid).zfill(5)] = (float(lat), float(lng))

    if not centroids:
        raise SystemExit("No county centroids were parsed. Check the county centroid file.")

    return centroids


def load_population_lookup(path: Path) -> dict[tuple[str, int], int]:
    lookup: dict[tuple[str, int], int] = {}
    for row in read_tabular_rows(path):
        values = normalize_row(row)
        cbsa_code = first_value(values, "cbsa", "cbsacode", "cbsa_code")
        year = first_value(values, "year")
        population = first_value(
            values,
            "population",
            "popestimate",
            "resident_population",
            "value",
        )
        if not cbsa_code or not year or not population:
            continue
        lookup[(digits_only(cbsa_code).zfill(5), int(year))] = int(float(population))
    return lookup


def build_metros_from_counties(
    county_to_cbsa: dict[str, str],
    cbsa_names: dict[str, str],
    county_centroids: dict[str, tuple[float, float]],
) -> dict[str, Metro]:
    lat_sums: dict[str, float] = defaultdict(float)
    lng_sums: dict[str, float] = defaultdict(float)
    counts: dict[str, int] = defaultdict(int)

    for county_fips, cbsa_code in county_to_cbsa.items():
        centroid = county_centroids.get(county_fips)
        if not centroid:
            continue
        lat_sums[cbsa_code] += centroid[0]
        lng_sums[cbsa_code] += centroid[1]
        counts[cbsa_code] += 1

    metros: dict[str, Metro] = {}
    for cbsa_code, name in cbsa_names.items():
        if not counts.get(cbsa_code):
            continue
        lat = lat_sums[cbsa_code] / counts[cbsa_code]
        lng = lng_sums[cbsa_code] / counts[cbsa_code]
        city_id = str(uuid.uuid5(CITY_NAMESPACE, cbsa_code))
        metros[cbsa_code] = Metro(
            city_id=city_id,
            cbsa_code=cbsa_code,
            name=name,
            lat=lat,
            lng=lng,
        )

    if not metros:
        raise SystemExit("No metros could be constructed from the delineation and centroid inputs.")

    return metros


def build_metros_from_cbsa_shapes(
    zip_path: Path,
    cbsa_names: dict[str, str],
) -> dict[str, Metro]:
    if shapefile is None:
        raise SystemExit(
            "pyshp is required to read CBSA shapefiles. Install the seed dependencies first."
        )

    with zipfile.ZipFile(zip_path) as archive:
        shp_name = first_archive_member(archive, ".shp")
        shx_name = first_archive_member(archive, ".shx")
        dbf_name = first_archive_member(archive, ".dbf")
        with archive.open(shp_name) as shp, archive.open(shx_name) as shx, archive.open(dbf_name) as dbf:
            reader = shapefile.Reader(shp=shp, shx=shx, dbf=dbf)
            fields = [field[0] for field in reader.fields[1:]]
            metros: dict[str, Metro] = {}
            for shape_record in reader.iterShapeRecords():
                record = dict(zip(fields, shape_record.record))
                cbsa_code = digits_only(str(record.get("CBSAFP") or "")).zfill(5)
                if not cbsa_code or cbsa_code not in cbsa_names:
                    continue
                bbox = shape_record.shape.bbox
                lng = (bbox[0] + bbox[2]) / 2
                lat = (bbox[1] + bbox[3]) / 2
                metros[cbsa_code] = Metro(
                    city_id=str(uuid.uuid5(CITY_NAMESPACE, cbsa_code)),
                    cbsa_code=cbsa_code,
                    name=cbsa_names[cbsa_code],
                    lat=lat,
                    lng=lng,
                )
    if not metros:
        raise SystemExit("No metros were parsed from the CBSA shapefile zip.")
    return metros


def aggregate_irs_flows(
    irs_dir: Path,
    county_to_cbsa: dict[str, str],
    population_lookup: dict[tuple[str, int], int],
) -> tuple[dict[tuple[str, str, int], dict], dict[tuple[str, int], dict]]:
    flows: dict[tuple[str, str, int], dict] = {}
    metrics: dict[tuple[str, int], dict] = {}

    for year in TARGET_YEARS:
        path = discover_irs_outflow_file(irs_dir, year)
        print(f"Parsing {path.name} for target year {year}")

        yearly_flows: dict[tuple[str, str], int] = defaultdict(int)
        yearly_inflow: dict[str, int] = defaultdict(int)
        yearly_outflow: dict[str, int] = defaultdict(int)

        for row in stream_irs_rows(path):
            origin_county = build_county_fips(
                row, ("y1statefips", "state1fips"), ("y1countyfips", "county1fips")
            )
            dest_county = build_county_fips(
                row, ("y2statefips", "state2fips"), ("y2countyfips", "county2fips")
            )
            if not origin_county or not dest_county:
                continue

            origin_state = int(origin_county[:2])
            dest_state = int(dest_county[:2])
            if origin_state not in STATE_RANGE or dest_state not in STATE_RANGE:
                continue

            origin_cbsa = county_to_cbsa.get(origin_county)
            dest_cbsa = county_to_cbsa.get(dest_county)
            if not origin_cbsa or not dest_cbsa or origin_cbsa == dest_cbsa:
                continue

            flow_count = parse_flow_count(row)
            if flow_count <= 0:
                continue

            yearly_flows[(origin_cbsa, dest_cbsa)] += flow_count
            yearly_outflow[origin_cbsa] += flow_count
            yearly_inflow[dest_cbsa] += flow_count

        all_cbsas = set(yearly_inflow) | set(yearly_outflow)
        for cbsa_code in all_cbsas:
            inflow = yearly_inflow.get(cbsa_code, 0)
            outflow = yearly_outflow.get(cbsa_code, 0)
            population = population_lookup.get((cbsa_code, year))
            metrics[(cbsa_code, year)] = {
                "cbsa_code": cbsa_code,
                "year": year,
                "inflow": inflow,
                "outflow": outflow,
                "net_migration": inflow - outflow,
                "pct_change": ((inflow - outflow) / population * 100) if population else None,
            }

        for (origin_cbsa, dest_cbsa), flow_count in yearly_flows.items():
            flows[(origin_cbsa, dest_cbsa, year)] = {
                "origin_cbsa": origin_cbsa,
                "dest_cbsa": dest_cbsa,
                "year": year,
                "flow_count": flow_count,
            }

    return flows, metrics


def discover_irs_outflow_file(irs_dir: Path, year: int) -> Path:
    target_pair = f"{str(year - 1)[-2:]}{str(year)[-2:]}"
    candidates = sorted(irs_dir.glob("*.csv"))
    for candidate in candidates:
        name = candidate.stem.lower()
        if "county" in name and "outflow" in name and target_pair in digits_only(name):
            return candidate

    raise SystemExit(
        f"Could not find county outflow CSV for target year {year} in {irs_dir}. "
        f"Expected a filename containing '{target_pair}'."
    )


def stream_irs_rows(path: Path) -> Iterator[dict[str, str]]:
    for encoding in ("utf-8-sig", "latin-1"):
        try:
            with path.open("r", newline="", encoding=encoding) as handle:
                reader = csv.DictReader(handle)
                if not reader.fieldnames:
                    return
                for raw_row in reader:
                    yield normalize_row(raw_row)
            return
        except UnicodeDecodeError:
            continue
    raise SystemExit(f"Could not decode IRS file with supported encodings: {path}")


def upsert_cities(cur: psycopg.Cursor, metros: Iterable[Metro], batch_size: int) -> None:
    rows = [
        (metro.city_id, metro.name, metro.lat, metro.lng, metro.cbsa_code) for metro in metros
    ]
    sql = """
        insert into public.cities (id, name, lat, lng, fips_code)
        values (%s, %s, %s, %s, %s)
        on conflict (id) do update
        set
          name = excluded.name,
          lat = excluded.lat,
          lng = excluded.lng,
          fips_code = excluded.fips_code
    """
    execute_in_batches(cur, sql, rows, batch_size)


def upsert_metrics(cur: psycopg.Cursor, rows_dict: Iterable[dict], batch_size: int) -> None:
    rows = [
        (
            str(uuid.uuid5(CITY_NAMESPACE, row["cbsa_code"])),
            row["year"],
            row["net_migration"],
            row["inflow"],
            row["outflow"],
            row["pct_change"],
        )
        for row in rows_dict
    ]
    sql = """
        insert into public.migration_metrics (
          city_id,
          year,
          net_migration,
          inflow,
          outflow,
          pct_change
        )
        values (%s, %s, %s, %s, %s, %s)
        on conflict (city_id, year) do update
        set
          net_migration = excluded.net_migration,
          inflow = excluded.inflow,
          outflow = excluded.outflow,
          pct_change = excluded.pct_change
    """
    execute_in_batches(cur, sql, rows, batch_size)


def upsert_flows(cur: psycopg.Cursor, rows_dict: Iterable[dict], batch_size: int) -> None:
    rows = [
        (
            str(uuid.uuid5(CITY_NAMESPACE, row["origin_cbsa"])),
            str(uuid.uuid5(CITY_NAMESPACE, row["dest_cbsa"])),
            row["year"],
            row["flow_count"],
        )
        for row in rows_dict
    ]
    sql = """
        insert into public.migration_flows (
          origin_city_id,
          dest_city_id,
          year,
          flow_count
        )
        values (%s, %s, %s, %s)
        on conflict (origin_city_id, dest_city_id, year) do update
        set flow_count = excluded.flow_count
    """
    execute_in_batches(cur, sql, rows, batch_size)


def execute_in_batches(
    cur: psycopg.Cursor, sql: str, rows: list[tuple], batch_size: int
) -> None:
    for index in range(0, len(rows), batch_size):
        cur.executemany(sql, rows[index : index + batch_size])


def read_tabular_rows(path: Path) -> Iterator[dict[str, str]]:
    suffix = path.suffix.lower()
    if suffix in {".csv", ".txt", ".tsv"}:
        yield from read_delimited_rows(path)
        return

    if suffix in {".xlsx", ".xlsm"}:
        if load_workbook is None:
            raise SystemExit(
                "openpyxl is required to read XLSX delineation files. "
                "Install the seed dependencies first."
            )
        yield from read_xlsx_rows(path)
        return

    raise SystemExit(f"Unsupported file type: {path}")


def read_delimited_rows(path: Path) -> Iterator[dict[str, str]]:
    with path.open("r", newline="", encoding="utf-8-sig") as handle:
        sample = handle.read(4096)
        handle.seek(0)
        try:
            dialect = csv.Sniffer().sniff(sample, delimiters=",\t|")
        except csv.Error:
            dialect = csv.get_dialect("excel")
        reader = csv.DictReader(handle, dialect=dialect)
        for row in reader:
            yield row


def read_xlsx_rows(path: Path) -> Iterator[dict[str, str]]:
    workbook = load_workbook(path, read_only=True, data_only=True)
    sheet = workbook.active
    rows = sheet.iter_rows(values_only=True)
    headers = None
    for row in rows:
        candidate = [str(cell).strip() if cell is not None else "" for cell in row]
        joined = " ".join(candidate).lower()
        if "cbsa code" in joined and "fips county code" in joined:
            headers = candidate
            break
    if headers is None:
        raise SystemExit(f"Could not detect header row in workbook: {path}")
    for row in rows:
        yield {
            header: "" if value is None else str(value).strip()
            for header, value in zip(headers, row)
        }


def normalize_row(row: dict[str, str]) -> dict[str, str]:
    return {
        normalize_key(key): (value.strip() if isinstance(value, str) else str(value).strip())
        for key, value in row.items()
        if key is not None
    }


def normalize_key(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", value.lower())


def first_value(values: dict[str, str], *keys: str) -> str | None:
    for key in keys:
        if key in values and values[key]:
            return values[key]
    return None


def build_county_fips(
    row: dict[str, str], state_keys: tuple[str, ...], county_keys: tuple[str, ...]
) -> str | None:
    state = first_value(row, *state_keys)
    county = first_value(row, *county_keys)
    if not state or not county:
        return None

    state_digits = digits_only(state).zfill(2)
    county_digits = digits_only(county).zfill(3)
    if len(state_digits) != 2 or len(county_digits) != 3:
        return None

    return f"{state_digits}{county_digits}"


def parse_flow_count(row: dict[str, str]) -> int:
    value = first_value(row, "n2", "numberofindividuals", "numberofexemptions", "n1")
    if not value:
        return 0
    try:
        return int(float(value.replace(",", "")))
    except ValueError:
        return 0


def clean_title(title: str) -> str:
    cleaned = re.sub(r"\s*\(.*?\)\s*", " ", title).strip()
    return re.sub(r"\s+", " ", cleaned)


def digits_only(value: str) -> str:
    return re.sub(r"[^0-9]", "", value)


def first_archive_member(archive: zipfile.ZipFile, suffix: str) -> str:
    for name in archive.namelist():
        if name.lower().endswith(suffix):
            return name
    raise SystemExit(f"Could not find a {suffix} member inside {archive.filename}")


if __name__ == "__main__":
    main()
