/** What a report shows. Ready-made and saved reports are both described this way. */

export const REPORT_GROUPINGS = [
  'month', 'year', 'aircraft', 'pilot', 'agency', 'battery', 'payload', 'flight', 'maintenance', 'maintenanceStatus',
] as const;
export type ReportGrouping = typeof REPORT_GROUPINGS[number];

export const PERIOD_PRESETS = ['thisMonth', 'lastMonth', 'last12Months', 'thisYear', 'lastYear', 'all'] as const;
export type PeriodPreset = typeof PERIOD_PRESETS[number];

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
  mission: { label: 'mission.title', kind: 'text' },
  fratScore: { label: 'risk.title', kind: 'count' },
  fratLevel: { label: 'risk.level', kind: 'text' },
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
  service: { label: 'services.service', kind: 'text' },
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

/** Only flights that match every list; an empty list allows all. The values are those of the flight filters. */
export interface ReportFilters {
  agencies: string[];
  pilots: string[];
  /** Keys of equipment rows. */
  aircraft: string[];
}

export const NO_FILTERS: ReportFilters = { agencies: [], pilots: [], aircraft: [] };

export interface ReportDefinition {
  id: string;
  grouping: ReportGrouping;
  period: ReportPeriod;
  filters: ReportFilters;
  columns: ReportColumn[];
  sort: ReportSort;
}

/** The maintenance status is always as of now, so a period does not apply. */
export const hasPeriod = (grouping: ReportGrouping) => grouping !== 'maintenanceStatus';

/** Maintenance belongs to equipment, which has an agency but no pilot. */
export function filtersFor(grouping: ReportGrouping): (keyof ReportFilters)[] {
  return grouping === 'maintenance' || grouping === 'maintenanceStatus' ? ['agencies'] : ['agencies', 'pilots', 'aircraft'];
}

const FLIGHT_FIGURES: ReportColumn[] = ['flightTime', 'distance', 'maxAltitude', 'maxSpeed', 'photos', 'videos'];
const FIGURES: ReportColumn[] = [
  'flights', 'flightTime', 'average', 'longest', 'distance', 'maxAltitude', 'maxSpeed', 'photos', 'videos',
  'pilotCount', 'aircraftCount', 'lastFlight',
];

const COLUMNS_BY_GROUPING: Record<ReportGrouping, ReportColumn[]> = {
  month: ['month', ...FIGURES],
  year: ['year', ...FIGURES],
  aircraft: ['name', 'model', 'serial', 'agency', ...FIGURES],
  pilot: ['pilot', 'pilotId', 'agency', ...FIGURES],
  agency: ['agency', ...FIGURES],
  battery: ['name', 'model', 'serial', 'agency', 'cycles', ...FIGURES],
  payload: ['name', 'type', 'model', 'serial', 'agency', ...FIGURES],
  flight: ['start', 'flight', 'pilot', 'agency', 'aircraft', 'batteries', 'payloads', 'mission', 'fratScore', 'fratLevel', ...FLIGHT_FIGURES, 'notes'],
  maintenance: ['date', 'service', 'type', 'name', 'serial', 'agency', 'comment'],
  maintenanceStatus: ['type', 'name', 'model', 'serial', 'agency', 'cycles', 'service', 'status', 'flightsSince', 'hoursSince', 'lastMaintenance'],
};

/** The columns a report of this type can show. */
export const columnsFor = (grouping: ReportGrouping) => COLUMNS_BY_GROUPING[grouping];
