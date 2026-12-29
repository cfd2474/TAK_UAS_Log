import { useEffect, useMemo, useState } from 'react';
import { heightAboveGround } from '@/lib/terrain';
import type { FlightDataResponse, TelemetryData } from '@/types';

/** The flight's telemetry, with the height above ground once the ground heights have loaded. */
export function useHeightAboveGround(data: FlightDataResponse | null): TelemetryData | undefined {
  const [result, setResult] = useState<{ source: TelemetryData; values: (number | null)[] | null }>();
  const telemetry = data?.telemetry;
  const { homeLat, homeLon } = data?.flight ?? {};

  useEffect(() => {
    if (!telemetry) return;
    let active = true;
    heightAboveGround(telemetry, { lat: homeLat, lng: homeLon })
      .then((values) => { if (active) setResult({ source: telemetry, values }); })
      .catch((error) => console.warn('Failed to work out the height above ground:', error));
    return () => { active = false; };
  }, [telemetry, homeLat, homeLon]);

  const values = result?.source === telemetry ? result?.values : null;
  return useMemo(() => (telemetry && values ? { ...telemetry, heightAboveGround: values } : telemetry), [telemetry, values]);
}
