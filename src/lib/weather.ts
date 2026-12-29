/**
 * Weather of a flight: the airport report kept with it, or else an estimate.
 *
 * Estimates come from the free archive-api.open-meteo.com endpoint (no API key
 * required). One request fetches all needed variables for the flight hour.
 */

import { getFlightWeather } from '@/lib/api';
import type { Metar } from '@/types';

/** Weather for one past hour. A value the archive does not have is null, never 0. */
export interface WeatherData {
  /** Start of the hour the values are for, ISO 8601 in UTC */
  time: string;
  temperature: number | null;
  apparentTemperature: number | null;
  humidity: number | null;
  windSpeed: number | null;
  windGusts: number | null;
  windDirection: number | null;
  cloudCover: number | null;
  precipitation: number | null;
  pressure: number | null;
  conditionLabel: string | null;
}

/** With a report, `estimate` is null. `pending` means that a report may still come. */
export type FlightConditions =
  | { metar: Metar; estimate: null }
  | { metar: null; estimate: WeatherData; pending: boolean };

/** The airport report if the flight has one, otherwise an estimate for the area. */
export async function fetchFlightConditions(
  flightId: number,
  lat: number,
  lon: number,
  startTime: string,
): Promise<FlightConditions> {
  const kept = await getFlightWeather(flightId);
  if (kept.status === 'found') return { metar: kept.metar, estimate: null };
  return { metar: null, estimate: await fetchFlightWeather(lat, lon, startTime), pending: kept.status === 'pending' };
}

interface ReverseGeocodeResponse {
  display_name?: string;
  address?: {
    house_number?: string;
    road?: string;
    neighbourhood?: string;
    quarter?: string;
    city_district?: string;
    city?: string;
    town?: string;
    village?: string;
    hamlet?: string;
    suburb?: string;
    county?: string;
    state_district?: string;
    state?: string;
    postcode?: string;
    country?: string;
  };
}

export type ReverseGeocodeDetailLevel = 'coarse' | 'postcode' | 'detailed';

/**
 * WMO weather interpretation codes -> human-readable label
 */
function wmoCodeToLabel(code: number): string {
  const map: Record<number, string> = {
    0: 'Clear sky',
    1: 'Mainly clear',
    2: 'Partly cloudy',
    3: 'Overcast',
    45: 'Foggy',
    48: 'Depositing rime fog',
    51: 'Light drizzle',
    53: 'Moderate drizzle',
    55: 'Dense drizzle',
    56: 'Light freezing drizzle',
    57: 'Dense freezing drizzle',
    61: 'Slight rain',
    63: 'Moderate rain',
    65: 'Heavy rain',
    66: 'Light freezing rain',
    67: 'Heavy freezing rain',
    71: 'Slight snowfall',
    73: 'Moderate snowfall',
    75: 'Heavy snowfall',
    77: 'Snow grains',
    80: 'Slight rain showers',
    81: 'Moderate rain showers',
    82: 'Violent rain showers',
    85: 'Slight snow showers',
    86: 'Heavy snow showers',
    95: 'Thunderstorm',
    96: 'Thunderstorm with slight hail',
    99: 'Thunderstorm with heavy hail',
  };
  return map[code] ?? `WMO ${code}`;
}

/**
 * Fetch historical weather for the given location and time.
 *
 * Requests hourly data for the flight date and picks the hour matching
 * the flight start time.
 */
async function fetchFlightWeather(
  lat: number,
  lon: number,
  startTime: string,
): Promise<WeatherData> {
  const dt = new Date(startTime);
  if (isNaN(dt.getTime())) {
    throw new Error('Invalid flight start time');
  }

  const date = dt.toISOString().slice(0, 10); // yyyy-mm-dd
  const hour = `${dt.toISOString().slice(0, 13)}:00`; // yyyy-mm-ddThh:00, as in the response

  const params = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    start_date: date,
    end_date: date,
    hourly: [
      'temperature_2m',
      'apparent_temperature',
      'relative_humidity_2m',
      'wind_speed_10m',
      'wind_gusts_10m',
      'wind_direction_10m',
      'cloud_cover',
      'precipitation',
      'surface_pressure',
      'weather_code',
    ].join(','),
    timezone: 'GMT',
  });

  const url = `https://archive-api.open-meteo.com/v1/archive?${params}`;

  let res: Response;
  try {
    res = await fetch(url);
  } catch (err) {
    throw new Error(
      `Could not reach the weather service. Please check your internet connection.`,
    );
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    let detail = '';
    try {
      const j = JSON.parse(body);
      if (j.reason) detail = j.reason;
    } catch { /* ignore */ }
    throw new Error(detail || `Weather API returned status ${res.status}`);
  }

  const json = await res.json();
  const h = json.hourly;

  const index: number = Array.isArray(h?.time) ? h.time.indexOf(hour) : -1;
  const value = (name: string, decimals = 0): number | null => {
    const raw: unknown = h?.[name]?.[index];
    return typeof raw === 'number' ? Number(raw.toFixed(decimals)) : null;
  };
  const code = value('weather_code');

  const values = {
    temperature: value('temperature_2m', 1),
    apparentTemperature: value('apparent_temperature', 1),
    humidity: value('relative_humidity_2m'),
    windSpeed: value('wind_speed_10m', 1),
    windGusts: value('wind_gusts_10m', 1),
    windDirection: value('wind_direction_10m'),
    cloudCover: value('cloud_cover'),
    precipitation: value('precipitation', 1),
    pressure: value('surface_pressure'),
    conditionLabel: code === null ? null : wmoCodeToLabel(code),
  };
  if (Object.values(values).every((item) => item === null)) {
    throw new Error('No weather data available for this flight date');
  }
  return { time: `${hour}Z`, ...values };
}

/**
 * Reverse geocode coordinates via Nominatim (OpenStreetMap).
 * No API key required.
 */
export async function fetchReverseGeocodeLocation(
  lat: number,
  lon: number,
  language?: string,
  detailLevel: ReverseGeocodeDetailLevel = 'detailed',
): Promise<string> {
  const params = new URLSearchParams({
    lat: lat.toFixed(6),
    lon: lon.toFixed(6),
    format: 'jsonv2',
    addressdetails: '1',
    zoom: '18',
  });

  const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, {
    headers: language ? { 'Accept-Language': language } : undefined,
  });

  if (!res.ok) {
    throw new Error(`Reverse geocoding API returned status ${res.status}`);
  }

  const json = (await res.json()) as ReverseGeocodeResponse;
  const a = json.address;
  const locality = a?.city || a?.town || a?.village || a?.hamlet || a?.suburb || a?.county;
  const street = [a?.house_number, a?.road].filter(Boolean).join(' ');
  const neighborhood = a?.neighbourhood || a?.quarter || a?.city_district || a?.suburb;
  const postcode = a?.postcode;
  const district = a?.state_district;
  const region = a?.state;
  const country = a?.country;

  const coarseParts = [locality, region, country].filter(
    (v, i, arr): v is string => Boolean(v) && arr.indexOf(v) === i,
  );
  if (detailLevel === 'coarse' && coarseParts.length > 0) {
    return coarseParts.join(', ');
  }

  const postcodeParts = [postcode, locality, region, country].filter(
    (v, i, arr): v is string => Boolean(v) && arr.indexOf(v) === i,
  );
  if (detailLevel === 'postcode' && postcodeParts.length > 0) {
    return postcodeParts.join(', ');
  }

  const detailedParts = [street, neighborhood, postcode, locality, district, region, country].filter(
    (v, i, arr): v is string => Boolean(v) && arr.indexOf(v) === i,
  );
  if (detailLevel === 'detailed' && detailedParts.length > 0) {
    return detailedParts.join(', ');
  }

  if (postcodeParts.length > 0) {
    return postcodeParts.join(', ');
  }

  if (coarseParts.length > 0) {
    return coarseParts.join(', ');
  }

  if (json.display_name) {
    return json.display_name;
  }

  throw new Error('No reverse geocoding result available');
}
