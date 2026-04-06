import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

export default function useCityDetail({ cityId, year, enabled }) {
  const [state, setState] = useState({
    data: null,
    isLoading: false,
    error: null,
  });

  useEffect(() => {
    if (!enabled || !cityId || !year) {
      return undefined;
    }

    let isCancelled = false;

    async function loadDetail() {
      setState({
        data: null,
        isLoading: true,
        error: null,
      });

      try {
        const [
          { data: metrics, error: metricsError },
          { data: trend, error: trendError },
          { data: inboundFlows, error: inboundError },
          { data: outboundFlows, error: outboundError },
        ] = await Promise.all([
          supabase
            .from("migration_metrics")
            .select("*")
            .eq("city_id", cityId)
            .eq("year", year)
            .maybeSingle(),
          supabase
            .from("migration_metrics")
            .select("year, net_migration, inflow, outflow, pct_change, yoy_velocity")
            .eq("city_id", cityId)
            .order("year", { ascending: true }),
          supabase
            .from("migration_flows")
            .select("origin_city_id, dest_city_id, flow_count, year")
            .eq("dest_city_id", cityId)
            .eq("year", year)
            .order("flow_count", { ascending: false })
            .limit(5),
          supabase
            .from("migration_flows")
            .select("origin_city_id, dest_city_id, flow_count, year")
            .eq("origin_city_id", cityId)
            .eq("year", year)
            .order("flow_count", { ascending: false })
            .limit(5),
        ]);

        if (metricsError) {
          throw metricsError;
        }

        if (trendError) {
          throw trendError;
        }

        if (inboundError) {
          throw inboundError;
        }

        if (outboundError) {
          throw outboundError;
        }

        const cityIds = new Set();

        for (const flow of inboundFlows ?? []) {
          cityIds.add(flow.origin_city_id);
        }

        for (const flow of outboundFlows ?? []) {
          cityIds.add(flow.dest_city_id);
        }

        const relatedCityIds = Array.from(cityIds);
        let cityLookup = new Map();

        if (relatedCityIds.length) {
          const { data: cities, error: citiesError } = await supabase
            .from("cities")
            .select("id, name, lat, lng")
            .in("id", relatedCityIds);

          if (citiesError) {
            throw citiesError;
          }

          cityLookup = new Map((cities ?? []).map((city) => [city.id, city]));
        }

        if (!isCancelled) {
          setState({
            data: {
              metrics: metrics,
              trend: trend ?? [],
              inboundFlows: (inboundFlows ?? []).map((flow) => ({
                ...flow,
                city_name:
                  cityLookup.get(flow.origin_city_id)?.name ?? "Unknown origin metro",
                lat: cityLookup.get(flow.origin_city_id)?.lat ?? null,
                lng: cityLookup.get(flow.origin_city_id)?.lng ?? null,
                direction: "inbound",
              })),
              outboundFlows: (outboundFlows ?? []).map((flow) => ({
                ...flow,
                city_name:
                  cityLookup.get(flow.dest_city_id)?.name ?? "Unknown destination metro",
                lat: cityLookup.get(flow.dest_city_id)?.lat ?? null,
                lng: cityLookup.get(flow.dest_city_id)?.lng ?? null,
                direction: "outbound",
              })),
            },
            isLoading: false,
            error: null,
          });
        }
      } catch (fetchError) {
        if (!isCancelled) {
          setState({
            data: null,
            isLoading: false,
            error: fetchError,
          });
        }
      }
    }

    loadDetail();

    return () => {
      isCancelled = true;
    };
  }, [cityId, enabled, year]);

  return state;
}
