import { useEffect, useMemo, useState } from 'react';
import { getDetailSamples } from '@/lib/flightDetailSamples';
import { groupNearbyAircraft, type NearbyAircraft } from '@/lib/nearbyAircraft';
import type { DetailSample, TelemetryData } from '@/types';

const NONE: NearbyAircraft[] = [];

/** Loads the ADS-B readings of a flight once, when they are first needed. */
export function useNearbyAircraft(flightId: number, enabled: boolean, telemetry?: TelemetryData) {
  const [loaded, setLoaded] = useState<{ flightId: number; samples: DetailSample[] | null }>();
  const current = loaded?.flightId === flightId ? loaded : undefined;
  const needed = enabled && !current;

  useEffect(() => {
    if (!needed) return;
    const controller = new AbortController();
    const finish = (samples: DetailSample[] | null) => {
      if (!controller.signal.aborted) setLoaded({ flightId, samples });
    };
    getDetailSamples(flightId, 'adsb', controller.signal).then(finish).catch(() => finish(null));
    return () => controller.abort();
  }, [flightId, needed]);

  // Switching off and on again retries a failed load.
  useEffect(() => {
    if (!enabled) setLoaded(state => (state?.samples === null ? undefined : state));
  }, [enabled]);

  const samples = current?.samples;
  const aircraft = useMemo(
    () => (enabled && samples ? groupNearbyAircraft(samples, telemetry) : NONE),
    [enabled, samples, telemetry],
  );
  return { aircraft, failed: enabled && samples === null };
}
