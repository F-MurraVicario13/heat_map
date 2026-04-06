import { Suspense, lazy, useMemo, useState } from "react";
import Map from "./components/Map";
import YearFilter from "./components/YearFilter";
import useCityDetail from "./hooks/useCityDetail";
import useMapData from "./hooks/useMapData";

const YEARS = [2018, 2019, 2020, 2021, 2022];
const CityCard = lazy(() => import("./components/CityCard"));

export default function App() {
  const [year, setYear] = useState(2022);
  const [selectedCity, setSelectedCity] = useState(null);
  const [viewport, setViewport] = useState({
    center: [38.5, -96],
    zoom: 4,
  });
  const [bounds, setBounds] = useState({
    south: 24,
    west: -125,
    north: 50,
    east: -66,
  });

  const handleCitySelect = (city) => {
    setSelectedCity(city);

    if (city?.lat && city?.lng) {
      setViewport({
        center: [city.lat, city.lng],
        zoom: 7,
      });
    }
  };

  const handleCloseCity = () => {
    setSelectedCity(null);
  };

  const mapState = useMapData({ bounds, year });
  const cityDetailState = useCityDetail({
    cityId: selectedCity?.id ?? null,
    year,
    enabled: Boolean(selectedCity),
  });

  const visibleCount = mapState.data.length;
  const selectedLabel = selectedCity?.name ?? "No metro selected";
  const leadCities = useMemo(
    () =>
      [...mapState.data]
        .sort(
          (a, b) =>
            Math.abs(Number(b.net_migration ?? 0)) - Math.abs(Number(a.net_migration ?? 0)),
        )
        .slice(0, 3),
    [mapState.data],
  );

  return (
    <div className="min-h-screen bg-[#f4f0e8] text-ink">
      <div className="mx-auto flex min-h-screen max-w-[1580px] flex-col px-4 py-4 sm:px-6 lg:px-8">
        <header className="mb-4 overflow-hidden rounded-[30px] border border-black/10 bg-[linear-gradient(135deg,rgba(255,250,242,0.96),rgba(244,236,224,0.94))] shadow-panel">
          <div className="grid gap-8 px-5 py-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(340px,0.8fr)] lg:px-8 lg:py-8">
            <div className="max-w-3xl">
              <p className="text-[11px] font-semibold uppercase tracking-[0.36em] text-[#7a5a3a]">
                CityPulse / U.S. Migration Desk
              </p>
              <h1 className="mt-3 max-w-3xl font-display text-4xl leading-[0.95] tracking-[-0.03em] text-[#16120d] sm:text-5xl lg:text-[4.4rem]">
                Where American metros are gaining momentum, and where they are leaking it.
              </h1>
              <p className="mt-4 max-w-2xl text-sm leading-7 text-[#4f463d] sm:text-base">
                An editorial map for reading migration pressure across the country. Pan the frame,
                switch the year, then open any metro to trace who is arriving, who is leaving, and
                how the balance shifts over time.
              </p>
              <div className="mt-6 flex flex-wrap gap-2 text-[11px] uppercase tracking-[0.2em] text-[#625548]">
                <span className="rounded-full border border-black/10 bg-white/60 px-3 py-1.5">
                  Visible metros {visibleCount}
                </span>
                <span className="rounded-full border border-black/10 bg-white/60 px-3 py-1.5">
                  Selected {selectedLabel}
                </span>
                <span className="rounded-full border border-black/10 bg-white/60 px-3 py-1.5">
                  IRS migration / 2018-2022
                </span>
              </div>
            </div>

            <div className="flex flex-col justify-between gap-6 rounded-[26px] border border-black/8 bg-[rgba(255,255,255,0.52)] p-5 backdrop-blur">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.32em] text-[#7a5a3a]">
                  Year Filter
                </p>
                <div className="mt-4">
                  <YearFilter years={YEARS} value={year} onChange={setYear} />
                </div>
              </div>

              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.32em] text-[#7a5a3a]">
                  In Frame Now
                </p>
                <div className="mt-4 grid gap-3">
                  {leadCities.length ? (
                    leadCities.map((city, index) => {
                      const value = Number(city.net_migration ?? 0);
                      const positive = value >= 0;

                      return (
                        <button
                          key={city.id}
                          type="button"
                          onClick={() => handleCitySelect(city)}
                          className="flex items-center justify-between gap-4 border-b border-black/8 pb-3 text-left last:border-b-0 last:pb-0"
                        >
                          <div>
                            <p className="text-[10px] uppercase tracking-[0.24em] text-[#8a7a69]">
                              {String(index + 1).padStart(2, "0")}
                            </p>
                            <p className="mt-1 text-sm font-medium text-[#16120d]">{city.name}</p>
                          </div>
                          <p className={`text-sm font-semibold ${positive ? "text-positive" : "text-negative"}`}>
                            {positive ? "+" : ""}
                            {Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value)}
                          </p>
                        </button>
                      );
                    })
                  ) : (
                    <p className="text-sm leading-6 text-[#5d544a]">
                      Move the map to populate the current frame with ranked metros.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </header>

        <main className="grid flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
          <Map
            data={mapState.data}
            detail={cityDetailState.data}
            error={mapState.error}
            isLoading={mapState.isLoading}
            onBoundsChange={setBounds}
            onCitySelect={handleCitySelect}
            selectedCity={selectedCity}
            viewport={viewport}
            onViewportChange={setViewport}
            year={year}
          />
          <Suspense fallback={<CityCardFallback city={selectedCity} />}>
            <CityCard
              city={selectedCity}
              detail={cityDetailState.data}
              isLoading={cityDetailState.isLoading}
              error={cityDetailState.error}
              onClose={handleCloseCity}
              year={year}
            />
          </Suspense>
        </main>
      </div>
    </div>
  );
}

function CityCardFallback({ city }) {
  return (
    <aside className="flex min-h-[640px] flex-col rounded-[30px] border border-black/10 bg-[rgba(255,252,247,0.92)] p-6 shadow-panel">
      <p className="text-[11px] uppercase tracking-[0.32em] text-[#7a5a3a]">
        City Detail
      </p>
      <h2 className="mt-3 font-display text-3xl tracking-[-0.03em] text-[#16120d]">
        {city?.name ?? "Loading detail"}
      </h2>
      <p className="mt-3 text-sm leading-6 text-[#5d544a]">
        Loading the detail panel bundle...
      </p>
    </aside>
  );
}
