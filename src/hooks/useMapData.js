import { useEffect, useRef, useState } from "react";
import {
  boundsOverlapRatio,
  createBoundsKey,
  normalizeBounds,
} from "../lib/cache";
import { supabase } from "../lib/supabase";

const QUERY_DEBOUNCE_MS = 300;
const OVERLAP_THRESHOLD = 0.8;

export default function useMapData({ bounds, year }) {
  const [state, setState] = useState({
    data: [],
    isLoading: false,
    error: null,
  });
  const cacheRef = useRef(new Map());
  const previousQueryRef = useRef(null);

  useEffect(() => {
    if (!bounds || !year) {
      return undefined;
    }

    const normalizedBounds = normalizeBounds(bounds);
    const overlap = previousQueryRef.current
      ? boundsOverlapRatio(previousQueryRef.current.bounds, normalizedBounds)
      : 0;

    if (
      previousQueryRef.current &&
      previousQueryRef.current.year === year &&
      overlap > OVERLAP_THRESHOLD
    ) {
      return undefined;
    }

    const cacheKey = createBoundsKey(normalizedBounds, year);
    const cached = cacheRef.current.get(cacheKey);

    if (cached) {
      previousQueryRef.current = { bounds: normalizedBounds, year };
      setState({
        data: cached,
        isLoading: false,
        error: null,
      });
      return undefined;
    }

    const timeoutId = window.setTimeout(async () => {
      setState((current) => ({ ...current, isLoading: true, error: null }));

      try {
        const { data, error } = await supabase.rpc("cities_in_bounds", {
          p_s: normalizedBounds.south,
          p_w: normalizedBounds.west,
          p_n: normalizedBounds.north,
          p_e: normalizedBounds.east,
          p_year: year,
        });

        if (error) {
          throw error;
        }

        cacheRef.current.set(cacheKey, data ?? []);
        previousQueryRef.current = { bounds: normalizedBounds, year };
        setState({
          data: data ?? [],
          isLoading: false,
          error: null,
        });
      } catch (fetchError) {
        setState({
          data: [],
          isLoading: false,
          error: fetchError,
        });
      }
    }, QUERY_DEBOUNCE_MS);

    return () => window.clearTimeout(timeoutId);
  }, [bounds, year]);

  return state;
}
