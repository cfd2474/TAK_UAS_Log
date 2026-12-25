import type { DetailSample, TelemetryData } from '@/types';

/** Longer pauses between two readings split the trail instead of inventing a path. */
export const MAX_GAP_MS = 15_000;
/** How long an aircraft stays visible in the replay after its last reading. */
export const HOLD_MS = 5_000;

export interface AircraftPosition {
  timeMs: number;
  lng: number;
  lat: number;
  heading: number | null;
  /** Metres from the drone. */
  distance: number | null;
  /** Metres above sea level. */
  altitude: number | null;
  /** Metres above or below the drone. */
  relativeAltitude: number | null;
  /** Metres above the takeoff point, the reference of the drone's own track. */
  height: number | null;
  warningLevel: number;
}

export interface NearbyAircraft {
  icao: string;
  /** In time order, never empty. */
  positions: AircraftPosition[];
}

const finite = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/** Index of the last entry at or before the time, -1 when there is none. */
function lastIndexAt(count: number, timeAt: (index: number) => number, time: number): number {
  let first = 0;
  let end = count;
  while (first < end) {
    const mid = (first + end) >> 1;
    if (timeAt(mid) <= time) first = mid + 1;
    else end = mid;
  }
  return first - 1;
}

const mix = (a: number, b: number, fraction: number) => a + (b - a) * fraction;

const mixOptional = (a: number | null, b: number | null, fraction: number) =>
  a === null || b === null ? a : mix(a, b, fraction);

/** Turns the short way round, e.g. from 350° to 10° through north. */
function mixHeading(a: number | null, b: number | null, fraction: number): number | null {
  if (a === null || b === null) return a;
  const turn = ((((b - a) % 360) + 540) % 360) - 180;
  return (a + turn * fraction + 360) % 360;
}

/** The drone's height above takeoff at a time from the start of the log. */
export function droneHeightAt(telemetry: TelemetryData | undefined, timeMs: number): number | null {
  if (!telemetry?.time.length || !telemetry.height) return null;
  const { time, height } = telemetry;
  const seconds = (timeMs - (telemetry.timeOffsetMs ?? 0)) / 1000;
  const low = Math.max(0, lastIndexAt(time.length, index => time[index], seconds));
  const high = Math.min(low + 1, time.length - 1);
  const span = time[high] - time[low];
  const fraction = span > 0 ? Math.max(0, Math.min(1, (seconds - time[low]) / span)) : 0;
  return mixOptional(finite(height[low]), finite(height[high]), fraction) ?? finite(height[high]);
}

/** Groups ADS-B readings by aircraft. Readings without an ICAO address or a valid position are skipped. */
export function groupNearbyAircraft(samples: DetailSample[], telemetry?: TelemetryData): NearbyAircraft[] {
  const byIcao = new Map<string, AircraftPosition[]>();
  for (const { timestampMs, value } of samples) {
    const icao = String(value?.icao ?? '').trim().toUpperCase();
    const lng = finite(value?.longitude);
    const lat = finite(value?.latitude);
    if (!icao || lng === null || lat === null) continue;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) continue;
    const relativeAltitude = finite(value.relativeAltitude);
    const droneHeight = relativeAltitude === null ? null : droneHeightAt(telemetry, timestampMs);
    const position: AircraftPosition = {
      timeMs: timestampMs,
      lng,
      lat,
      heading: finite(value.heading),
      distance: finite(value.distance),
      altitude: finite(value.altitude),
      relativeAltitude,
      height: relativeAltitude === null || droneHeight === null ? null : droneHeight + relativeAltitude,
      warningLevel: finite(value.warningLevel) ?? 0,
    };
    const positions = byIcao.get(icao);
    if (positions) positions.push(position);
    else byIcao.set(icao, [position]);
  }
  return Array.from(byIcao, ([icao, positions]) => ({
    icao,
    positions: positions.sort((a, b) => a.timeMs - b.timeMs),
  }));
}

/** Where the aircraft was at a time, or null while it was not being received. */
export function aircraftPositionAt({ positions }: NearbyAircraft, timeMs: number): AircraftPosition | null {
  const index = lastIndexAt(positions.length, i => positions[i].timeMs, timeMs);
  const last = positions[index];
  if (!last) return null;
  const next = positions[index + 1];
  const gap = next ? next.timeMs - last.timeMs : Infinity;
  if (!next || gap > MAX_GAP_MS) return timeMs - last.timeMs <= HOLD_MS ? last : null;
  const fraction = gap > 0 ? (timeMs - last.timeMs) / gap : 0;
  return {
    timeMs,
    lng: mix(last.lng, next.lng, fraction),
    lat: mix(last.lat, next.lat, fraction),
    heading: mixHeading(last.heading, next.heading, fraction),
    distance: mixOptional(last.distance, next.distance, fraction),
    altitude: mixOptional(last.altitude, next.altitude, fraction),
    relativeAltitude: mixOptional(last.relativeAltitude, next.relativeAltitude, fraction),
    height: mixOptional(last.height, next.height, fraction),
    warningLevel: last.warningLevel,
  };
}

/** The flown path, split where the aircraft was not received. Ends at `untilMs` when given. */
export function aircraftTrail(aircraft: NearbyAircraft, untilMs = Infinity): AircraftPosition[][] {
  const trail: AircraftPosition[][] = [];
  let previous: AircraftPosition | undefined;
  for (const position of aircraft.positions) {
    if (position.timeMs > untilMs) break;
    if (previous && position.timeMs - previous.timeMs <= MAX_GAP_MS) trail[trail.length - 1].push(position);
    else trail.push([position]);
    previous = position;
  }
  const current = previous && Number.isFinite(untilMs) ? aircraftPositionAt(aircraft, untilMs) : null;
  if (current && current !== previous) trail[trail.length - 1].push(current);
  return trail.filter(segment => segment.length > 1);
}

/** The reading nearest to the drone, or the first one when no distance was recorded. */
export function closestPosition({ positions }: NearbyAircraft): AircraftPosition {
  return positions.reduce((best, position) =>
    (position.distance ?? Infinity) < (best.distance ?? Infinity) ? position : best);
}
