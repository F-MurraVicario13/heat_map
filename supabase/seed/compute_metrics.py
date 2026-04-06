"""
Compute CityPulse derived metrics in Postgres after the base IRS load completes.

Examples:
  python supabase/seed/compute_metrics.py --db-url "$SUPABASE_DB_URL"
"""

from __future__ import annotations

import argparse
import os

import psycopg


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--db-url", default=os.getenv("SUPABASE_DB_URL"))
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    if not args.db_url:
        raise SystemExit("Missing --db-url or SUPABASE_DB_URL")

    with psycopg.connect(args.db_url) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                with yearly as (
                  select
                    city_id,
                    year,
                    net_migration,
                    outflow,
                    lag(net_migration) over (
                      partition by city_id
                      order by year
                    ) as prior_net_migration
                  from public.migration_metrics
                ),
                inbound_share as (
                  select
                    dest_city_id as city_id,
                    year,
                    flow_count::numeric
                      / nullif(sum(flow_count) over (partition by dest_city_id, year), 0)
                      as flow_share
                  from public.migration_flows
                ),
                inbound_mix as (
                  select
                    city_id,
                    year,
                    (1 - sum(power(flow_share, 2))) * 100 as arrival_mix_score
                  from inbound_share
                  group by city_id, year
                ),
                escape_rank as (
                  select
                    city_id,
                    year,
                    percent_rank() over (
                      partition by year
                      order by outflow desc
                    ) * 100 as escape_hatch_index
                  from public.migration_metrics
                )
                update public.migration_metrics as mm
                set
                  yoy_velocity = yearly.net_migration - yearly.prior_net_migration,
                  arrival_mix_score = inbound_mix.arrival_mix_score,
                  escape_hatch_index = escape_rank.escape_hatch_index
                from yearly
                left join inbound_mix
                  on inbound_mix.city_id = yearly.city_id
                 and inbound_mix.year = yearly.year
                left join escape_rank
                  on escape_rank.city_id = yearly.city_id
                 and escape_rank.year = yearly.year
                where mm.city_id = yearly.city_id
                  and mm.year = yearly.year
                """
            )
        conn.commit()

    print("Computed derived migration metrics")


if __name__ == "__main__":
    main()
