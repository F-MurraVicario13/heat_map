create extension if not exists postgis;

create table if not exists public.cities (
  id uuid primary key,
  name text not null,
  lat double precision not null,
  lng double precision not null,
  location geometry(Point, 4326) generated always as (
    st_setsrid(st_makepoint(lng, lat), 4326)
  ) stored,
  fips_code text
);

create table if not exists public.migration_metrics (
  city_id uuid not null references public.cities(id) on delete cascade,
  year int2 not null check (year between 2018 and 2022),
  net_migration int4 not null default 0,
  inflow int4 not null default 0,
  outflow int4 not null default 0,
  pct_change real,
  yoy_velocity real,
  escape_hatch_index real,
  arrival_mix_score real,
  primary key (city_id, year)
);

create table if not exists public.migration_flows (
  origin_city_id uuid not null references public.cities(id) on delete cascade,
  dest_city_id uuid not null references public.cities(id) on delete cascade,
  year int2 not null check (year between 2018 and 2022),
  flow_count int4 not null default 0,
  primary key (origin_city_id, dest_city_id, year)
);

create index if not exists idx_cities_location on public.cities using gist (location);
create index if not exists idx_metrics_year on public.migration_metrics (year);
create index if not exists idx_flows_origin_year on public.migration_flows (origin_city_id, year);
create index if not exists idx_flows_dest_year on public.migration_flows (dest_city_id, year);

create or replace function public.cities_in_bounds(
  p_s double precision,
  p_w double precision,
  p_n double precision,
  p_e double precision,
  p_year int2
)
returns table (
  id uuid,
  name text,
  lat double precision,
  lng double precision,
  fips_code text,
  year int2,
  net_migration int4,
  inflow int4,
  outflow int4,
  pct_change real,
  yoy_velocity real,
  escape_hatch_index real,
  arrival_mix_score real
)
language sql
stable
as $$
  select
    c.id,
    c.name,
    c.lat,
    c.lng,
    c.fips_code,
    m.year,
    m.net_migration,
    m.inflow,
    m.outflow,
    m.pct_change,
    m.yoy_velocity,
    m.escape_hatch_index,
    m.arrival_mix_score
  from public.cities c
  join public.migration_metrics m
    on m.city_id = c.id
   and m.year = p_year
  where st_within(
    c.location,
    st_makeenvelope(p_w, p_s, p_e, p_n, 4326)
  );
$$;
