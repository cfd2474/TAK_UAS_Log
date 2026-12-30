import { NO_FILTERS, type ReportColumn, type ReportDefinition } from './definition';

export interface StandardReport extends ReportDefinition {
  /** Translation key of the name. */
  title: string;
}

const USAGE: ReportColumn[] = ['flights', 'flightTime', 'average', 'distance'];
const TOTALS: ReportColumn[] = [...USAGE, 'longest', 'maxAltitude', 'pilotCount', 'aircraftCount'];
const LAST_12_MONTHS = { preset: 'last12Months' } as const;
const MOST_FLOWN = { key: 'flightTime', descending: true } as const;

const REPORTS: Omit<StandardReport, 'filters'>[] = [
  {
    id: 'monthly', title: 'reports.monthly', grouping: 'month', period: LAST_12_MONTHS,
    columns: ['month', ...TOTALS], sort: { key: 'month', descending: false },
  },
  {
    id: 'annual', title: 'reports.annual', grouping: 'year', period: { preset: 'all' },
    columns: ['year', ...TOTALS], sort: { key: 'year', descending: false },
  },
  {
    id: 'aircraft', title: 'reports.byAircraft', grouping: 'aircraft', period: LAST_12_MONTHS,
    columns: ['name', 'model', 'serial', 'agency', ...USAGE, 'pilotCount', 'lastFlight'], sort: MOST_FLOWN,
  },
  {
    id: 'pilot', title: 'reports.byPilot', grouping: 'pilot', period: LAST_12_MONTHS,
    columns: ['pilot', 'pilotId', 'agency', ...USAGE, 'aircraftCount', 'crewFlights', 'crewTime', 'lastFlight'], sort: MOST_FLOWN,
  },
  {
    id: 'crew', title: 'reports.byCrew', grouping: 'crew', period: LAST_12_MONTHS,
    columns: ['name', 'pilotId', 'agency', 'roles', 'flights', 'flightTime', 'lastFlight'], sort: MOST_FLOWN,
  },
  {
    id: 'agency', title: 'reports.byAgency', grouping: 'agency', period: LAST_12_MONTHS,
    columns: ['agency', 'pilotCount', ...USAGE, 'aircraftCount', 'lastFlight'], sort: MOST_FLOWN,
  },
  {
    id: 'battery', title: 'reports.byBattery', grouping: 'battery', period: LAST_12_MONTHS,
    columns: ['name', 'serial', 'agency', 'cycles', ...USAGE, 'lastFlight'], sort: MOST_FLOWN,
  },
  {
    id: 'payload', title: 'reports.byPayload', grouping: 'payload', period: LAST_12_MONTHS,
    columns: ['name', 'type', 'serial', 'agency', ...USAGE, 'lastFlight'], sort: MOST_FLOWN,
  },
  {
    id: 'mission', title: 'reports.byMission', grouping: 'mission', period: LAST_12_MONTHS,
    columns: ['mission', ...USAGE, 'pilotCount', 'aircraftCount', 'lastFlight'], sort: MOST_FLOWN,
  },
  {
    id: 'authority', title: 'reports.byAuthority', grouping: 'authority', period: LAST_12_MONTHS,
    columns: ['authority', ...USAGE, 'pilotCount', 'aircraftCount', 'lastFlight'], sort: MOST_FLOWN,
  },
  {
    id: 'risk', title: 'reports.byRisk', grouping: 'risk', period: LAST_12_MONTHS,
    columns: ['fratLevel', ...USAGE, 'pilotCount', 'aircraftCount', 'lastFlight'], sort: MOST_FLOWN,
  },
  {
    id: 'flights', title: 'reports.flightLog', grouping: 'flight', period: { preset: 'thisMonth' },
    columns: ['start', 'flight', 'mission', 'authority', 'fratScore', 'fratLevel', 'pilot', 'agency', 'aircraft', 'batteries', 'payloads', 'flightTime', 'distance', 'maxAltitude', 'keptAlerts'],
    sort: { key: 'start', descending: true },
  },
  {
    id: 'maintenance', title: 'reports.maintenanceDone', grouping: 'maintenance', period: LAST_12_MONTHS,
    columns: ['date', 'type', 'name', 'serial', 'agency', 'service', 'comment'], sort: { key: 'date', descending: true },
  },
  {
    id: 'maintenanceStatus', title: 'reports.maintenanceStatus', grouping: 'maintenanceStatus', period: { preset: 'all' },
    columns: ['type', 'name', 'serial', 'agency', 'service', 'status', 'flightsSince', 'hoursSince', 'lastMaintenance'],
    sort: { key: 'status', descending: true },
  },
  {
    id: 'defects', title: 'defects.title', grouping: 'defect', period: LAST_12_MONTHS,
    columns: ['occurredOn', 'type', 'name', 'serial', 'agency', 'defect', 'severity', 'stage', 'closedOn', 'daysOpen'],
    sort: { key: 'occurredOn', descending: true },
  },
];

/** The reports everyone has. They cannot be changed or deleted. */
export const STANDARD_REPORTS: StandardReport[] = REPORTS.map((report) => ({ ...report, filters: NO_FILTERS }));
