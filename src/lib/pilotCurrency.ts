import { isNightFlight } from '@/lib/daylight';
import type { Flight, PilotCredentials } from '@/types';

const DAY_MS = 86_400_000;
/** A license counts as expiring soon this many days ahead. */
export const EXPIRES_SOON_DAYS = 60;
export const RECENT_PERIODS = [30, 60, 90, 365] as const;
export type RecentPeriod = typeof RECENT_PERIODS[number];

export type LicenseState = 'valid' | 'soon' | 'expired';

/** "YYYY-MM-DD" in the browser's time zone. */
function localDay(time: Date): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return `${time.getFullYear()}-${two(time.getMonth() + 1)}-${two(time.getDate())}`;
}

/** Null without an expiry date. The license is still valid on that day. */
export function licenseState({ expiresOn }: Pick<PilotCredentials, 'expiresOn'>, now: Date): LicenseState | null {
  if (!expiresOn) return null;
  if (expiresOn < localDay(now)) return 'expired';
  const soon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + EXPIRES_SOON_DAYS);
  return expiresOn <= localDay(soon) ? 'soon' : 'valid';
}

export interface RecentFlying {
  flights: number;
  durationSecs: number;
  nightFlights: number;
  /** Flights without a time or place to tell day from night. */
  unknownLight: number;
}

/** What each pilot flew in the last `days` days, by the pilot's record ID. */
export function recentFlying(flights: Flight[], days: number, now: Date): Map<string, RecentFlying> {
  const since = now.getTime() - days * DAY_MS;
  const byPilot = new Map<string, RecentFlying>();
  for (const flight of flights) {
    const start = Date.parse(flight.startTime ?? '');
    if (!flight.pilot || !(start >= since)) continue;
    const total = byPilot.get(flight.pilot.id) ?? { flights: 0, durationSecs: 0, nightFlights: 0, unknownLight: 0 };
    const night = isNightFlight(flight);
    total.flights += 1;
    total.durationSecs += flight.durationSecs ?? 0;
    if (night === null) total.unknownLight += 1;
    else if (night) total.nightFlights += 1;
    byPilot.set(flight.pilot.id, total);
  }
  return byPilot;
}
