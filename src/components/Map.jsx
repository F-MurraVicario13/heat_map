import { useEffect, useMemo } from "react";
import L from "leaflet";
import { MapContainer, TileLayer, useMap, useMapEvents } from "react-leaflet";
import MarkerLayer from "./MarkerLayer";
import { formatPercent, formatSignedNumber } from "../lib/metrics";

const DEFAULT_CENTER = [38.5, -96];
const DEFAULT_ZOOM = 4;
const NORTH_AMERICA_BOUNDS = [
  [7, -168],
  [75, -52],
];
const TILE_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export default function Map({
  data,
  detail,
  error,
  isLoading,
  onBoundsChange,
  onCitySelect,
  selectedCity,
  viewport,
  onViewportChange,
  year,
}) {
  const mapMarkers = useMemo(() => data.filter(hasCoordinates), [data]);
  const strongestCity = useMemo(
    () =>
      [...mapMarkers].sort(
        (a, b) =>
          Math.abs(Number(b.net_migration ?? 0)) - Math.abs(Number(a.net_migration ?? 0)),
      )[0],
    [mapMarkers],
  );

  return (
    <section className="relative min-h-[640px] overflow-hidden rounded-[30px] border border-black/12 bg-[#11100d] shadow-panel">
      <div className="absolute inset-x-0 top-0 z-[500] flex flex-wrap items-start justify-between gap-4 p-5 text-white lg:p-6">
        <div>
          <p className="text-[11px] uppercase tracking-[0.32em] text-[#d6c7b3]">
            Explore Mode
          </p>
          <h2 className="mt-2 font-display text-3xl tracking-[-0.03em] text-[#f7f2ea]">
            Migration field report
          </h2>
          <p className="mt-2 max-w-md text-sm leading-6 text-white/72">
            Circle size tracks migration volume. Green metros are gaining residents. Red metros are
            running net outflow.
          </p>
        </div>
        <div className="grid gap-2 rounded-[22px] border border-white/12 bg-black/28 p-4 text-right backdrop-blur">
          <p className="text-[11px] uppercase tracking-[0.26em] text-[#d6c7b3]">Edition</p>
          <p className="font-display text-3xl leading-none text-[#f7f2ea]">{year}</p>
          {strongestCity ? (
            <p className="max-w-[220px] text-xs leading-5 text-white/68">
              Strongest visible swing: <span className="text-white">{strongestCity.name}</span>
            </p>
          ) : null}
        </div>
      </div>

      <div className="absolute inset-0 z-0">
        <MapContainer
          center={viewport.center ?? DEFAULT_CENTER}
          zoom={viewport.zoom ?? DEFAULT_ZOOM}
          className="h-full w-full"
          maxBounds={NORTH_AMERICA_BOUNDS}
          maxBoundsViscosity={1}
          minZoom={3}
          zoomControl={false}
          preferCanvas
        >
          <TileLayer attribution={TILE_ATTRIBUTION} noWrap url={TILE_URL} />
          <MetroMarkersLayer
            cities={mapMarkers}
            onCitySelect={onCitySelect}
            selectedCityId={selectedCity?.id ?? null}
            year={year}
          />
          <MapViewportSync
            onBoundsChange={onBoundsChange}
            onViewportChange={onViewportChange}
            selectedCity={selectedCity}
            viewport={viewport}
          />
        </MapContainer>
      </div>

      <div className="pointer-events-none absolute inset-0 z-[400] bg-[linear-gradient(180deg,_rgba(16,13,10,0.10),_rgba(16,13,10,0.08)_28%,_rgba(11,9,7,0.68)_100%)]" />

      <div className="absolute inset-x-0 bottom-0 z-[500] flex flex-wrap gap-3 p-4 lg:p-5">
        <LegendSwatch color="bg-positive" label="Net positive migration" />
        <LegendSwatch color="bg-negative" label="Net negative migration" />
        <div className="rounded-full border border-white/15 bg-white/10 px-3 py-2 text-xs text-white/72 backdrop-blur">
          North America frame locked. Debounced Supabase viewport query updates the visible metros.
        </div>
      </div>

      {isLoading ? (
        <div className="absolute right-5 top-36 z-[500] rounded-full border border-white/15 bg-white/10 px-3 py-2 text-xs text-white/80 backdrop-blur">
          Loading visible metros...
        </div>
      ) : null}

      <MarkerLayer
        data={mapMarkers}
        isLoading={isLoading}
        error={error}
        onSelect={onCitySelect}
        selectedCity={selectedCity}
      />
    </section>
  );
}

function MetroMarkersLayer({ cities, onCitySelect, selectedCityId, year }) {
  const map = useMap();

  useEffect(() => {
    const renderer = L.canvas({ padding: 0.5 });
    renderer.addTo(map);
    const layerGroup = L.layerGroup().addTo(map);

    for (const city of cities) {
      const netMigration = Number(city.net_migration ?? city.netMigration ?? 0);
      const pctChange = city.pct_change ?? city.pctChange;
      const isSelected = selectedCityId === city.id;
      const marker = L.circleMarker([city.lat, city.lng], {
        bubblingMouseEvents: false,
        color: getMarkerStroke(isSelected),
        fillColor: netMigration >= 0 ? "#0c8f5d" : "#d14f45",
        fillOpacity: isSelected ? 0.95 : 0.74,
        pane: "overlayPane",
        radius: getMarkerRadius(netMigration, isSelected),
        renderer,
        weight: isSelected ? 2.5 : 1.5,
      });

      marker.bindPopup(`
        <div class="space-y-1 text-sm text-ink">
          <p><strong>${escapeHtml(city.name)}</strong></p>
          <p>Net migration: ${formatSignedNumber(netMigration)}</p>
          <p>% change: ${formatPercent(pctChange)}</p>
          <p>Year: ${year}</p>
        </div>
      `);
      marker.on("click", () => onCitySelect(city));
      layerGroup.addLayer(marker);
    }

    return () => {
      layerGroup.remove();
      renderer.remove();
    };
  }, [cities, map, onCitySelect, selectedCityId, year]);

  return null;
}

function MapViewportSync({
  onBoundsChange,
  onViewportChange,
  selectedCity,
  viewport,
}) {
  const map = useMap();

  useMapEvents({
    moveend: () => {
      publishMapState(map, onBoundsChange, onViewportChange);
    },
    zoomend: () => {
      publishMapState(map, onBoundsChange, onViewportChange);
    },
  });

  useEffect(() => {
    publishMapState(map, onBoundsChange, onViewportChange);
  }, [map, onBoundsChange, onViewportChange]);

  useEffect(() => {
    if (!viewport?.center || typeof viewport.zoom !== "number") {
      return;
    }

    const center = map.getCenter();
    const zoom = map.getZoom();
    const [nextLat, nextLng] = viewport.center;
    const centerMatches =
      Math.abs(center.lat - nextLat) < 0.001 && Math.abs(center.lng - nextLng) < 0.001;

    if (!centerMatches || Math.abs(zoom - viewport.zoom) > 0.01) {
      map.setView(viewport.center, viewport.zoom, {
        animate: Boolean(selectedCity),
      });
    }
  }, [map, selectedCity, viewport]);

  return null;
}

function LegendSwatch({ color, label }) {
  return (
    <div className="rounded-full border border-white/12 bg-white/10 px-3 py-2 text-xs text-white/78 backdrop-blur">
      <span className={`mr-2 inline-block h-2.5 w-2.5 rounded-full ${color}`} />
      <span>{label}</span>
    </div>
  );
}

function publishMapState(map, onBoundsChange, onViewportChange) {
  const center = map.getCenter();
  const bounds = map.getBounds();

  onViewportChange({
    center: [center.lat, center.lng],
    zoom: map.getZoom(),
  });
  onBoundsChange({
    south: bounds.getSouth(),
    west: bounds.getWest(),
    north: bounds.getNorth(),
    east: bounds.getEast(),
  });
}

function hasCoordinates(city) {
  return Number.isFinite(Number(city.lat)) && Number.isFinite(Number(city.lng));
}

function getMarkerRadius(netMigration, isSelected) {
  const baseRadius = 5 + Math.min(Math.sqrt(Math.abs(netMigration)) / 12, 20);
  return isSelected ? baseRadius + 3 : baseRadius;
}

function getMarkerStroke(isSelected) {
  return isSelected ? "#fff5dc" : "rgba(255,255,255,0.72)";
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
