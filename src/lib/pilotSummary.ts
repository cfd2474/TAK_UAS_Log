import { agencyFilterKey, pilotFilterKey } from '@/lib/pilots';
import { normalizeSerial, type UnitPreferences } from '@/lib/utils';
import type { Flight, Pilot } from '@/types';

export type SummaryGrouping = 'pilot' | 'agency';

export interface SummaryRow {
  key: string;
  /** Any pilot of the group; null for flights without a pilot. */
  pilot: Pilot | null;
  pilotCount: number;
  flights: number;
  durationSecs: number;
  distanceM: number;
  aircraftCount: number;
  /** Start of the latest flight, in ms; null when no flight has a date. */
  lastFlight: number | null;
}

function summarize(key: string, flights: Flight[]): SummaryRow {
  const pilots = new Set<string>();
  const aircraft = new Set<string>();
  const row: SummaryRow = {
    key, pilot: flights[0]?.pilot ?? null, pilotCount: 0, flights: flights.length,
    durationSecs: 0, distanceM: 0, aircraftCount: 0, lastFlight: null,
  };
  for (const flight of flights) {
    if (flight.pilot) pilots.add(flight.pilot.id);
    const drone = normalizeSerial(flight.droneSerial) || flight.droneModel;
    if (drone) aircraft.add(drone);
    row.durationSecs += flight.durationSecs ?? 0;
    row.distanceM += flight.totalDistance ?? 0;
    const start = flight.startTime ? new Date(flight.startTime).getTime() : NaN;
    if (!Number.isNaN(start)) row.lastFlight = Math.max(row.lastFlight ?? start, start);
  }
  row.pilotCount = pilots.size;
  row.aircraftCount = aircraft.size;
  return row;
}

/** One row per pilot or agency, and one for flights without a pilot, so the rows add up to the total. */
export function summarizeFlights(flights: Flight[], grouping: SummaryGrouping): SummaryRow[] {
  const keyOf = grouping === 'pilot' ? pilotFilterKey : agencyFilterKey;
  const groups = new Map<string, Flight[]>();
  for (const flight of flights) {
    const key = keyOf(flight);
    const group = groups.get(key);
    if (group) group.push(flight);
    else groups.set(key, [flight]);
  }
  return Array.from(groups, ([key, group]) => summarize(key, group));
}

export function summaryTotal(flights: Flight[]): SummaryRow {
  return summarize('total', flights);
}

export interface SummaryLabels {
  name: string; pilotId: string; agency: string; pilots: string; flights: string;
  flightTime: string; distance: string; aircraft: string; lastFlight: string;
  noPilot: string; noAgency: string;
}

/** Quote for CSV. Names can come from uploads, so do not let a spreadsheet run them as formulas. */
function textCell(value: string): string {
  const safe = /^[=+\-@\t]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildSummaryCsv(
  rows: SummaryRow[],
  grouping: SummaryGrouping,
  labels: SummaryLabels,
  distanceUnit: UnitPreferences['distance'],
): string {
  const imperial = distanceUnit === 'imperial';
  const byPilot = grouping === 'pilot';
  const headers = [
    ...(byPilot ? [labels.name, labels.pilotId, labels.agency] : [labels.agency, labels.pilots]),
    labels.flights, `${labels.flightTime} (h)`, `${labels.distance} (${imperial ? 'mi' : 'km'})`,
    labels.aircraft, labels.lastFlight,
  ];
  const lines = rows.map((row) => {
    const { pilot } = row;
    const agency = pilot ? pilot.agency || labels.noAgency : labels.noPilot;
    const who = byPilot
      ? [textCell(pilot ? pilot.name : labels.noPilot), textCell(pilot?.pilotId ?? ''), textCell(pilot?.agency ?? '')]
      : [textCell(agency), row.pilotCount];
    return [
      ...who, row.flights, (row.durationSecs / 3600).toFixed(2),
      (row.distanceM / (imperial ? 1609.344 : 1000)).toFixed(2), row.aircraftCount,
      row.lastFlight === null ? '' : new Date(row.lastFlight).toISOString(),
    ].join(',');
  });
  return [headers.map(textCell).join(','), ...lines].join('\r\n') + '\r\n';
}
