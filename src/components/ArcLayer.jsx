import { useMemo, useState } from "react";
import { useMap, useMapEvents } from "react-leaflet";

const ARC_MIN_ZOOM = 6.5;

export default function ArcLayer({ city, inboundFlows, outboundFlows, year }) {
  const map = useMap();
  const [revision, setRevision] = useState(0);
  const [hoveredArcId, setHoveredArcId] = useState(null);
  const [flowMode, setFlowMode] = useState("all");

  useMapEvents({
    moveend: () => setRevision((value) => value + 1),
    zoomend: () => setRevision((value) => value + 1),
    resize: () => setRevision((value) => value + 1),
  });

  const arcs = useMemo(() => {
    if (!city || !hasCoordinates(city)) {
      return [];
    }

    const centerPoint = map.latLngToContainerPoint([city.lat, city.lng]);
    const flowPool = [
      ...normalizeFlows(inboundFlows, "inbound"),
      ...normalizeFlows(outboundFlows, "outbound"),
    ];
    const filteredByMode =
      flowMode === "all"
        ? flowPool
        : flowPool.filter((flow) => flow.direction === flowMode);
    const flows = filteredByMode.filter(hasCoordinates);

    const maxFlow = Math.max(...flows.map((flow) => Number(flow.flow_count) || 0), 1);

    return flows.map((flow, index) => {
      const endPoint = map.latLngToContainerPoint([flow.lat, flow.lng]);
      const direction = flow.direction === "inbound" ? 1 : -1;
      const strokeWidth = 1.5 + ((Number(flow.flow_count) || 0) / maxFlow) * 4;
      const opacity = 0.22 + ((Number(flow.flow_count) || 0) / maxFlow) * 0.68;

      return {
        id: `${flow.direction}-${flow.city_name}-${index}`,
        color: flow.direction === "inbound" ? "#6dd3b0" : "#f08b74",
        direction: flow.direction,
        endPoint,
        label: flow.city_name,
        path: buildArcPath(centerPoint, endPoint, direction),
        strokeWidth,
        opacity,
        flowCount: Number(flow.flow_count) || 0,
      };
    });
  }, [city, flowMode, inboundFlows, map, outboundFlows, revision]);

  if (!city) {
    return null;
  }

  const size = map.getSize();
  const isZoomReady = map.getZoom() >= ARC_MIN_ZOOM;

  if (!isZoomReady) {
    return (
      <div className="absolute left-4 top-20 z-[500] hidden rounded-[22px] border border-white/12 bg-white/10 px-4 py-3 text-xs text-white/78 backdrop-blur md:block">
        Zoom to {ARC_MIN_ZOOM.toFixed(1)}+ to inspect migration corridors for {city.name}.
      </div>
    );
  }

  if (!arcs.length) {
    return (
      <>
        <ArcControls flowMode={flowMode} setFlowMode={setFlowMode} />
        <div className="absolute left-4 top-36 z-[500] hidden rounded-[22px] border border-white/12 bg-white/10 px-4 py-3 text-xs text-white/78 backdrop-blur md:block">
          No {flowMode === "all" ? "" : `${flowMode} `}corridors available for {city.name} in {year}.
        </div>
      </>
    );
  }

  return (
    <>
      <ArcControls flowMode={flowMode} setFlowMode={setFlowMode} />
      <svg
        className="absolute inset-0 z-[430] h-full w-full"
        viewBox={`0 0 ${size.x} ${size.y}`}
        preserveAspectRatio="none"
      >
        <defs>
          <filter id="arcGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {arcs.map((arc) => (
          <g key={arc.id}>
            <path
              d={arc.path}
              stroke={arc.color}
              strokeOpacity={hoveredArcId && hoveredArcId !== arc.id ? 0.14 : arc.opacity}
              strokeWidth={
                hoveredArcId === arc.id ? arc.strokeWidth + 2.25 : arc.strokeWidth
              }
              fill="none"
              strokeLinecap="round"
              filter="url(#arcGlow)"
              className="city-arc-path"
              onMouseEnter={() => setHoveredArcId(arc.id)}
              onMouseLeave={() => setHoveredArcId(null)}
            />
            <circle
              cx={arc.endPoint.x}
              cy={arc.endPoint.y}
              r={hoveredArcId === arc.id ? 5.5 : 4}
              fill={arc.color}
              fillOpacity={hoveredArcId && hoveredArcId !== arc.id ? 0.2 : 0.9}
              className="city-arc-endpoint"
            />
            {hoveredArcId === arc.id ? (
              <g className="pointer-events-none">
                <rect
                  x={arc.endPoint.x + 10}
                  y={arc.endPoint.y - 22}
                  width={164}
                  height={32}
                  rx={10}
                  fill="rgba(9, 12, 22, 0.84)"
                />
                <text
                  x={arc.endPoint.x + 20}
                  y={arc.endPoint.y - 2}
                  fill="rgba(255,255,255,0.94)"
                  fontSize="12"
                  fontWeight="600"
                >
                  {truncateLabel(arc.label)} · {formatFlowCount(arc.flowCount)}
                </text>
              </g>
            ) : null}
          </g>
        ))}
      </svg>

      <div className="pointer-events-none absolute left-4 top-36 z-[500] hidden rounded-[22px] border border-white/12 bg-white/10 px-4 py-3 text-xs text-white/78 backdrop-blur md:block">
        {arcs.length} {flowMode === "all" ? "" : `${flowMode} `}migration corridors for {city.name} in {year}
      </div>
    </>
  );
}

function ArcControls({ flowMode, setFlowMode }) {
  return (
    <div className="absolute left-4 top-20 z-[500] hidden gap-2 rounded-[22px] border border-white/12 bg-white/10 p-2 text-xs text-white/82 backdrop-blur md:flex">
      {[
        ["all", "All routes"],
        ["inbound", "Origins"],
        ["outbound", "Destinations"],
      ].map(([value, label]) => {
        const isActive = flowMode === value;

        return (
          <button
            key={value}
            type="button"
            onClick={() => setFlowMode(value)}
            className={`rounded-full px-3 py-1.5 transition ${
              isActive
                ? "bg-white text-ink"
                : "bg-white/8 text-white hover:bg-white/14"
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

function normalizeFlows(flows, direction) {
  return (flows ?? []).map((flow) => ({
    ...flow,
    direction: flow.direction ?? direction,
  }));
}

function hasCoordinates(location) {
  return Number.isFinite(Number(location?.lat)) && Number.isFinite(Number(location?.lng));
}

function buildArcPath(startPoint, endPoint, direction) {
  const midpointX = (startPoint.x + endPoint.x) / 2;
  const midpointY = (startPoint.y + endPoint.y) / 2;
  const deltaX = endPoint.x - startPoint.x;
  const deltaY = endPoint.y - startPoint.y;
  const distance = Math.hypot(deltaX, deltaY) || 1;
  const curveStrength = Math.min(70, distance * 0.22);
  const normalX = (-deltaY / distance) * curveStrength * direction;
  const normalY = (deltaX / distance) * curveStrength * direction;
  const controlX = midpointX + normalX;
  const controlY = midpointY + normalY;

  return `M ${startPoint.x} ${startPoint.y} Q ${controlX} ${controlY} ${endPoint.x} ${endPoint.y}`;
}

function formatFlowCount(value) {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

function truncateLabel(label) {
  return label.length > 18 ? `${label.slice(0, 18)}…` : label;
}
