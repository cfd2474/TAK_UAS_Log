import { flightLocation } from '@/lib/flightTime';
import type { Flight } from '@/types';

const DEGREE = Math.PI / 180;
const DAY_MS = 86_400_000;
/** Noon UTC on 1 January 2000, in days since 1970. */
const J2000 = 10_957.5;
/** Civil twilight ends in the evening, and starts in the morning, at this height of the sun. */
const CIVIL_TWILIGHT = -6;

/** Height of the sun over the horizon in degrees, within a few hundredths. */
export function sunElevation(time: number, latitude: number, longitude: number): number {
  const days = time / DAY_MS - J2000;
  const anomaly = (357.529 + 0.98560028 * days) * DEGREE;
  const eclipticLongitude = (280.459 + 0.98564736 * days + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * DEGREE;
  const tilt = (23.439 - 0.00000036 * days) * DEGREE;
  const rightAscension = Math.atan2(Math.cos(tilt) * Math.sin(eclipticLongitude), Math.cos(eclipticLongitude));
  const declination = Math.asin(Math.sin(tilt) * Math.sin(eclipticLongitude));
  const siderealTime = ((18.697374558 + 24.06570982441908 * days) % 24) * 15 * DEGREE;
  const hourAngle = siderealTime + longitude * DEGREE - rightAscension;
  const lat = latitude * DEGREE;
  return Math.asin(Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle)) / DEGREE;
}

/** Whether it was night at takeoff or landing; null when the time or place is unknown. */
export function isNightFlight(flight: Pick<Flight, 'startTime' | 'durationSecs' | 'homeLat' | 'homeLon'>): boolean | null {
  const start = Date.parse(flight.startTime ?? '');
  const place = flightLocation(flight);
  if (Number.isNaN(start) || !place) return null;
  return [start, start + (flight.durationSecs ?? 0) * 1000]
    .some((time) => sunElevation(time, place.latitude, place.longitude) < CIVIL_TWILIGHT);
}
