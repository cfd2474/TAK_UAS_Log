import { agencyFilterKey, agencyKey, pilotFilterKey } from '@/lib/pilots';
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

function summarize(key: string, flights: Flight[], idle: Pilot[] = []): SummaryRow {
  const pilots = new Set(idle.map((pilot) => pilot.id));
  const aircraft = new Set<string>();
  const row: SummaryRow = {
    key, pilot: flights[0]?.pilot ?? idle[0] ?? null, pilotCount: 0, flights: flights.length,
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

/**
 * One row per pilot or agency, and one for flights without a pilot, so the rows add up to the total.
 * `idle` are registered pilots without any of these flights; they get rows with zero flights.
 */
export function summarizeFlights(flights: Flight[], grouping: SummaryGrouping, idle: Pilot[] = []): SummaryRow[] {
  const byPilot = grouping === 'pilot';
  const keyOf = byPilot ? pilotFilterKey : agencyFilterKey;
  const groups = new Map<string, { flights: Flight[]; idle: Pilot[] }>();
  const groupOf = (key: string) => {
    const group = groups.get(key) ?? { flights: [], idle: [] };
    groups.set(key, group);
    return group;
  };
  for (const flight of flights) groupOf(keyOf(flight)).flights.push(flight);
  for (const pilot of idle) groupOf(byPilot ? pilot.id : agencyKey(pilot)).idle.push(pilot);
  return Array.from(groups, ([key, group]) => summarize(key, group.flights, group.idle));
}

export function summaryTotal(flights: Flight[], idle: Pilot[] = []): SummaryRow {
  return summarize('total', flights, idle);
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
