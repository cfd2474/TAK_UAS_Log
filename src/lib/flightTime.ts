import lookupTimeZone from '@photostructure/tz-lookup';
import type { Flight } from '@/types';
import { formatDateTime } from './utils';

/** Where the flight took off, or undefined when unknown. */
export function flightLocation({ homeLat, homeLon }: Pick<Flight, 'homeLat' | 'homeLon'>) {
  const hasLocation = homeLat != null && homeLon != null
    && Math.abs(homeLat) <= 90 && Math.abs(homeLon) <= 180
    && (homeLat !== 0 || homeLon !== 0);
  return hasLocation ? { latitude: homeLat, longitude: homeLon } : undefined;
}

function flightTimeZone(flight: Pick<Flight, 'homeLat' | 'homeLon'>): string | undefined {
  const place = flightLocation(flight);
  return place && lookupTimeZone(place.latitude, place.longitude);
}

export function formatFlightDateTime(
  flight: Pick<Flight, 'startTime' | 'homeLat' | 'homeLon'>,
  dateFormat: string,
  language: string,
  hour12: boolean,
): string {
  return formatDateTime(flight.startTime, dateFormat, language, hour12, flightTimeZone(flight));
}

/** Creating these is slow, and a report needs one for every flight. */
const localTimeFormats = new Map<string | undefined, Intl.DateTimeFormat>();

function localTimeFormat(timeZone: string | undefined): Intl.DateTimeFormat {
  let format = localTimeFormats.get(timeZone);
  if (!format) {
    const options: Intl.DateTimeFormatOptions = {
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    };
    try {
      format = new Intl.DateTimeFormat('en-US', { ...options, timeZone });
    } catch {
      // This browser does not know the zone: use its own, as formatDateTime does.
      format = new Intl.DateTimeFormat('en-US', options);
    }
    localTimeFormats.set(timeZone, format);
  }
  return format;
}

/** The start in local time at takeoff, "YYYY-MM-DDTHH:mm"; null without a usable date. */
export function flightLocalTime(flight: Pick<Flight, 'startTime' | 'homeLat' | 'homeLon'>): string | null {
  const start = flight.startTime ? new Date(flight.startTime) : null;
  if (!start || Number.isNaN(start.getTime())) return null;
  const parts = localTimeFormat(flightTimeZone(flight)).formatToParts(start);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year').padStart(4, '0')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
}
