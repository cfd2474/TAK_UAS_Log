/** What a report shows. Ready-made and saved reports are both described this way. */

export type ReportGrouping =
  | 'month' | 'year' | 'aircraft' | 'pilot' | 'agency' | 'battery' | 'payload'
  | 'flight' | 'maintenance' | 'maintenanceStatus';

export type PeriodPreset = 'all' | 'thisMonth' | 'lastMonth' | 'last12Months' | 'thisYear' | 'lastYear';

/** Days are "YYYY-MM-DD"; both are included, and an empty one leaves that side open. */
export type ReportPeriod = { preset: PeriodPreset } | { preset: 'custom'; from: string; to: string };

/** How a value is written on screen, in print and in CSV. */
export type ColumnKind =
  | 'text' | 'count' | 'duration' | 'hours' | 'distance' | 'altitude' | 'speed'
  | 'month' | 'date' | 'dateTime' | 'maintenanceState';

export const REPORT_COLUMNS = {
  // Who, what and when
  month: { label: 'reports.month', kind: 'month' },
  year: { label: 'reports.year', kind: 'text' },
  start: { label: 'flightList.date', kind: 'dateTime' },
  flight: { label: 'flightList.flightName', kind: 'text' },
  name: { label: 'equipment.name', kind: 'text' },
  type: { label: 'equipment.type', kind: 'text' },
  model: { label: 'equipment.model', kind: 'text' },
  serial: { label: 'equipment.serial', kind: 'text' },
  cycles: { label: 'equipment.cycles', kind: 'count' },
  pilot: { label: 'pilots.pilot', kind: 'text' },
  pilotId: { label: 'pilots.pilotId', kind: 'text' },
  agency: { label: 'pilots.agency', kind: 'text' },
  aircraft: { label: 'equipment.aircraft', kind: 'text' },
  batteries: { label: 'equipment.batteries', kind: 'text' },
  payloads: { label: 'equipment.payloads', kind: 'text' },
  notes: { label: 'equipment.notes', kind: 'text' },
  // Figures worked out from the flights
  flights: { label: 'pilots.flights', kind: 'count' },
  flightTime: { label: 'pilots.flightTime', kind: 'duration' },
  average: { label: 'pilots.average', kind: 'duration' },
  longest: { label: 'reports.longest', kind: 'duration' },
  distance: { label: 'pilots.distance', kind: 'distance' },
  maxAltitude: { label: 'overview.maxAltitude', kind: 'altitude' },
  maxSpeed: { label: 'flightStats.maxSpeed', kind: 'speed' },
  photos: { label: 'flightStats.photos', kind: 'count' },
  videos: { label: 'flightStats.videos', kind: 'count' },
  pilotCount: { label: 'pilots.pilots', kind: 'count' },
  aircraftCount: { label: 'reports.aircraftUsed', kind: 'count' },
  lastFlight: { label: 'pilots.lastFlight', kind: 'date' },
  // Maintenance
  date: { label: 'flightList.date', kind: 'date' },
  comment: { label: 'overview.maintenanceComment', kind: 'text' },
  status: { label: 'overview.maintenance', kind: 'maintenanceState' },
  flightsSince: { label: 'reports.flightsSince', kind: 'count' },
  hoursSince: { label: 'reports.timeSince', kind: 'hours' },
  lastMaintenance: { label: 'reports.lastMaintenance', kind: 'date' },
} as const satisfies Record<string, { label: string; kind: ColumnKind }>;

export type ReportColumn = keyof typeof REPORT_COLUMNS;

export interface ReportSort {
  key: ReportColumn;
  descending: boolean;
}

export interface ReportDefinition {
  id: string;
  grouping: ReportGrouping;
  period: ReportPeriod;
  columns: ReportColumn[];
  sort: ReportSort;
}

/** The maintenance status is always as of now, so a period does not apply. */
export const hasPeriod = (grouping: ReportGrouping) => grouping !== 'maintenanceStatus';
