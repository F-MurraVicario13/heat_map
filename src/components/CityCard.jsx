import { useRef, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  formatCompactNumber,
  formatMetricNumber,
  formatPercent,
  formatSignedNumber,
} from "../lib/metrics";
import { getSupabaseErrorMessage, isSupabaseSetupError } from "../lib/supabaseErrors";

export default function CityCard({
  city,
  detail,
  isLoading,
  error,
  onClose,
  year,
}) {
  const cardRef = useRef(null);
  const [isExporting, setIsExporting] = useState(false);

  const metrics = detail?.metrics ?? null;
  const trend = detail?.trend ?? [];
  const inboundFlows = detail?.inboundFlows ?? [];
  const outboundFlows = detail?.outboundFlows ?? [];
  const detailErrorMessage = getSupabaseErrorMessage(
    error,
    "City detail data could not be loaded.",
  );
  const strongestYear = trend.reduce(
    (best, row) =>
      best === null || Number(row.net_migration ?? -Infinity) > Number(best.net_migration ?? -Infinity)
        ? row
        : best,
    null,
  );
  const weakestYear = trend.reduce(
    (worst, row) =>
      worst === null || Number(row.net_migration ?? Infinity) < Number(worst.net_migration ?? Infinity)
        ? row
        : worst,
    null,
  );

  async function handleExport() {
    if (!cardRef.current || !city) {
      return;
    }

    setIsExporting(true);

    try {
      const { toPng } = await import("html-to-image");
      const dataUrl = await toPng(cardRef.current, {
        cacheBust: true,
        pixelRatio: 2,
        width: 400,
      });
      const link = document.createElement("a");
      link.href = dataUrl;
      link.download = `${city.name.replace(/[^\w-]+/g, "-").toLowerCase()}-${year}.png`;
      link.click();
    } finally {
      setIsExporting(false);
    }
  }

  if (!city) {
    return (
      <aside className="flex min-h-[640px] flex-col rounded-[30px] border border-black/10 bg-[rgba(255,252,247,0.94)] p-6 shadow-panel">
        <p className="text-[11px] uppercase tracking-[0.32em] text-[#7a5a3a]">
          City Detail
        </p>
        <h2 className="mt-3 font-display text-4xl leading-none tracking-[-0.03em] text-[#16120d]">
          Pick a metro to open the story.
        </h2>
        <p className="mt-4 max-w-sm text-sm leading-7 text-[#5d544a]">
          The right rail turns each metro into a compact field report: yearly balance, corridor mix,
          and the routes shaping its momentum.
        </p>
        <div className="mt-8 grid gap-3">
          <EditorialHint label="Read the frame">
            Larger circles signal heavier churn, not necessarily stronger net gain.
          </EditorialHint>
          <EditorialHint label="Open a city">
            Click any marker or ranked metro to inspect origins, destinations, and trendline shifts.
          </EditorialHint>
        </div>
      </aside>
    );
  }

  return (
    <aside
      ref={cardRef}
      className="flex min-h-[640px] flex-col rounded-[30px] border border-black/10 bg-[rgba(255,252,247,0.96)] p-6 shadow-panel"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.32em] text-[#7a5a3a]">
            City Detail
          </p>
          <h2 className="mt-3 font-display text-[2.5rem] leading-[0.95] tracking-[-0.04em] text-[#16120d]">
            {city.name}
          </h2>
          <p className="mt-3 max-w-sm text-sm leading-7 text-[#5d544a]">
            A compact migration brief for {year}, built from IRS county-to-county flows and aggregated
            to the metro level.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleExport}
            disabled={isExporting}
            className="rounded-full bg-[#16120d] px-3 py-1.5 text-sm text-[#f8f1e7] transition hover:opacity-90 disabled:cursor-wait disabled:opacity-70"
          >
            {isExporting ? "Exporting..." : "Share PNG"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-black/10 px-3 py-1.5 text-sm text-[#5d544a] transition hover:border-black/20 hover:text-[#16120d]"
          >
            Close
          </button>
        </div>
      </div>

      {isLoading ? (
        <p className="mt-6 text-sm text-accent">Loading city detail...</p>
      ) : null}
      {error ? (
        <div className="mt-6 rounded-[22px] border border-negative/20 bg-[#fff2f0] p-4 text-sm text-negative">
          <p className="font-semibold">
            {isSupabaseSetupError(error) ? "Backend setup required" : "Detail query failed"}
          </p>
          <p className="mt-1 leading-6">{detailErrorMessage}</p>
        </div>
      ) : null}

      <div className="mt-6 flex flex-wrap gap-2 text-[11px] uppercase tracking-[0.22em] text-[#6a5e52]">
        <span className="rounded-full border border-black/8 bg-[#f7efe3] px-3 py-1.5">
          Strongest year {strongestYear?.year ?? "N/A"}
        </span>
        <span className="rounded-full border border-black/8 bg-[#f7efe3] px-3 py-1.5">
          Weakest year {weakestYear?.year ?? "N/A"}
        </span>
        <span className="rounded-full border border-black/8 bg-[#f7efe3] px-3 py-1.5">
          {metrics?.pct_change == null ? "Population baseline unavailable" : "Population baseline loaded"}
        </span>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <Metric
          label="Net Migration"
          value={formatSignedNumber(metrics?.net_migration)}
          tone={Number(metrics?.net_migration) >= 0 ? "positive" : "negative"}
        />
        <Metric
          label="Escape Hatch Index"
          value={formatMetricNumber(metrics?.escape_hatch_index)}
        />
        <Metric
          label="Arrival Mix Score"
          value={formatMetricNumber(metrics?.arrival_mix_score)}
        />
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <Metric
          label="Inflow"
          value={formatCompactNumber(metrics?.inflow)}
        />
        <Metric
          label="Outflow"
          value={formatCompactNumber(metrics?.outflow)}
        />
        <Metric
          label="YoY Velocity"
          value={formatMetricNumber(metrics?.yoy_velocity)}
        />
      </div>

      <section className="mt-6 rounded-[26px] bg-[#f3ecdf] p-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-[0.24em] text-[#7a5a3a]">
              Net migration trend
            </p>
            <p className="mt-1 text-sm text-[#5d544a]">
              2018 to 2022 yearly direction for {city.name}
            </p>
          </div>
          <div className="text-right text-sm text-[#5d544a]">
            <p>
              {metrics?.pct_change == null
                ? "Percent change unavailable"
                : `% change: ${formatPercent(metrics?.pct_change)}`}
            </p>
          </div>
        </div>

        <div className="mt-4 h-48">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={trend}>
              <defs>
                <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1167b1" stopOpacity={0.45} />
                  <stop offset="100%" stopColor="#1167b1" stopOpacity={0.04} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#d8ccbc" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="year"
                tickLine={false}
                axisLine={false}
                tick={{ fill: "#6b5f54", fontSize: 12 }}
              />
              <YAxis
                tickFormatter={formatCompactNumber}
                tickLine={false}
                axisLine={false}
                tick={{ fill: "#6b5f54", fontSize: 12 }}
                width={48}
              />
              <Tooltip
                formatter={(value) => [formatSignedNumber(value), "Net migration"]}
                labelFormatter={(value) => `Year ${value}`}
              />
              <Area
                type="monotone"
                dataKey="net_migration"
                stroke="#1167b1"
                strokeWidth={3}
                fill="url(#trendFill)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      <div className="mt-6 grid flex-1 gap-4 md:grid-cols-2">
        <FlowList
          title="Top origins"
          subtitle={`Strongest inbound sources in ${year}`}
          flows={inboundFlows}
        />
        <FlowList
          title="Top destinations"
          subtitle={`Strongest outbound destinations in ${year}`}
          flows={outboundFlows}
        />
      </div>
    </aside>
  );
}

function Metric({ label, value, tone = "default" }) {
  const toneClass =
    tone === "positive"
      ? "text-positive"
      : tone === "negative"
        ? "text-negative"
        : "text-ink";

  return (
    <div className="rounded-[22px] bg-[#f7efe3] p-4">
      <p className="text-[11px] uppercase tracking-[0.22em] text-[#7a5a3a]">{label}</p>
      <p className={`mt-2 text-xl font-semibold ${toneClass}`}>{value}</p>
    </div>
  );
}

function FlowList({ title, subtitle, flows }) {
  return (
    <section className="rounded-[24px] border border-black/8 p-4">
      <p className="text-[11px] uppercase tracking-[0.22em] text-[#7a5a3a]">{title}</p>
      <p className="mt-1 text-sm text-[#5d544a]">{subtitle}</p>

      <div className="mt-4 space-y-3">
        {flows.length ? (
          flows.map((flow, index) => (
            <div
              key={`${title}-${flow.city_name}-${index}`}
              className="flex items-center justify-between gap-3 rounded-[18px] bg-[#f7efe3] px-3 py-2.5"
            >
              <div className="min-w-0">
                <p className="text-xs uppercase tracking-[0.18em] text-[#8a7a69]">
                  #{index + 1}
                </p>
                <p className="truncate text-sm font-medium text-[#16120d]">
                  {flow.city_name}
                </p>
              </div>
              <p className="text-sm font-semibold text-[#16120d]">
                {formatCompactNumber(flow.flow_count)}
              </p>
            </div>
          ))
        ) : (
          <p className="text-sm text-[#5d544a]">No flow rows returned for this city-year.</p>
        )}
      </div>
    </section>
  );
}

function EditorialHint({ label, children }) {
  return (
    <div className="rounded-[22px] bg-[#f7efe3] p-4">
      <p className="text-[11px] uppercase tracking-[0.22em] text-[#7a5a3a]">{label}</p>
      <p className="mt-2 text-sm leading-6 text-[#5d544a]">{children}</p>
    </div>
  );
}
