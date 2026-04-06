import { getSupabaseErrorMessage, isSupabaseSetupError } from "../lib/supabaseErrors";

export default function MarkerLayer({
  data,
  isLoading,
  error,
  onSelect,
  selectedCity,
}) {
  const markers = [...data]
    .sort(
      (a, b) =>
        Math.abs(Number(b.net_migration ?? 0)) - Math.abs(Number(a.net_migration ?? 0)),
    )
    .slice(0, 6);
  const errorMessage = getSupabaseErrorMessage(
    error,
    "Map data could not be loaded for the current viewport.",
  );
  const showSetupState = isSupabaseSetupError(error);

  return (
    <div className="absolute right-5 top-36 z-[500] hidden max-w-[320px] lg:block">
      {markers.length ? (
        <div className="rounded-[24px] border border-white/12 bg-black/30 p-3 backdrop-blur">
          <p className="px-2 text-[11px] uppercase tracking-[0.32em] text-[#d6c7b3]">
            Strongest Visible Moves
          </p>
          <div className="mt-3 space-y-2">
          {markers.map((city) => {
            const isSelected = selectedCity?.id === city.id;
            const isPositive = Number(city.net_migration ?? city.netMigration ?? 0) >= 0;

            return (
              <button
                key={city.id}
                type="button"
                onClick={() => onSelect(city)}
                className={`flex w-full items-center justify-between gap-3 rounded-[18px] border px-3 py-3 text-left text-sm transition ${
                  isSelected
                    ? "border-white bg-white text-ink"
                    : "border-white/10 bg-white/5 text-white backdrop-blur hover:bg-white/10"
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{city.name}</p>
                  <p className="mt-1 text-[11px] uppercase tracking-[0.2em] text-current/60">
                    Click for corridor detail
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-block h-2.5 w-2.5 rounded-full ${
                      isPositive ? "bg-positive" : "bg-negative"
                    }`}
                  />
                  <span className="font-semibold">
                    {isPositive ? "+" : ""}
                    {Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(
                      Number(city.net_migration ?? 0),
                    )}
                  </span>
                </div>
              </button>
            );
          })}
          </div>
        </div>
      ) : null}

      {!markers.length && !isLoading && !error ? (
        <p className="rounded-[20px] border border-white/12 bg-black/25 px-4 py-3 text-xs text-white/72 backdrop-blur">
          No metros returned for the current viewport and year.
        </p>
      ) : null}
      {isLoading ? (
        <p className="mt-3 text-xs text-white/70">Loading map data...</p>
      ) : null}
      {error ? (
        <div className="mt-3 max-w-xl rounded-[20px] border border-white/12 bg-black/25 px-4 py-3 text-xs text-white/82 backdrop-blur">
          <p className="font-semibold text-[#ffb0a8]">
            {showSetupState ? "Backend setup required" : "Map query failed"}
          </p>
          <p className="mt-1 leading-5">{errorMessage}</p>
        </div>
      ) : null}
    </div>
  );
}
