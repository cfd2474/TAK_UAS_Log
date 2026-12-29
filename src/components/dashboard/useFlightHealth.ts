import { useCallback, useEffect, useState } from 'react';
import { getFlightHealth } from '@/lib/api';
import type { FlightHealth } from '@/types';

export interface FlightHealthState {
  /** Undefined while loading, null when that failed. */
  health: FlightHealth | null | undefined;
  retry: () => void;
}

/** Health of the open flight, shared by the title card and the Health section. `profile` tells equal flight IDs apart. */
export function useFlightHealth(flightId: number | undefined, profile: string): FlightHealthState {
  const [loaded, setLoaded] = useState<{ flightId: number; profile: string; health: FlightHealth | null }>();
  const health = loaded && loaded.flightId === flightId && loaded.profile === profile ? loaded.health : undefined;

  useEffect(() => {
    if (flightId === undefined || health !== undefined) return;
    const controller = new AbortController();
    const save = (result: FlightHealth | null) => {
      if (!controller.signal.aborted) setLoaded({ flightId, profile, health: result });
    };
    getFlightHealth(flightId, controller.signal).then(save).catch(() => save(null));
    return () => controller.abort();
  }, [flightId, profile, health]);

  const retry = useCallback(() => setLoaded(undefined), []);
  return { health, retry };
}
