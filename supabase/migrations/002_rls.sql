alter table public.cities enable row level security;
alter table public.migration_metrics enable row level security;
alter table public.migration_flows enable row level security;

create policy "public read cities"
on public.cities
for select
to anon, authenticated
using (true);

create policy "public read migration_metrics"
on public.migration_metrics
for select
to anon, authenticated
using (true);

create policy "public read migration_flows"
on public.migration_flows
for select
to anon, authenticated
using (true);
