import type { NamedEquipmentRow } from '@/lib/equipment';
import { mostUrgent, STATE_URGENCY } from '@/lib/maintenance';
import { flightLocalTime } from '@/lib/flightTime';
import { agencyFilterKey, agencyKey, pilotFilterKey, pilotName } from '@/lib/pilots';
import { summaryTotal } from '@/lib/pilotSummary';
import { normalizeSerial } from '@/lib/utils';
import type { EquipmentType, Flight, MaintenanceLog, Mission, Pilot, RiskLevel, ServiceRef } from '@/types';
import { hasPeriod, type ReportColumn, type ReportDefinition, type ReportFilters, type ReportGrouping } from './definition';
import { inRange, periodRange, periodsBetween, toDay, type DayRange } from './period';

export type ReportCells = Partial<Record<ReportColumn, string | number | null>>;

export interface ReportRow {
  key: string;
  cells: ReportCells;
  /** Belongs below the others: flights without a pilot or date, and retired equipment. */
  last?: boolean;
}

export interface ReportResult {
  rows: ReportRow[];
  /** Counts every flight once, even one listed under two batteries. Null for maintenance. */
  total: ReportCells | null;
  range: DayRange;
}

export interface ReportSource {
  flights: Flight[];
  pilots: Pilot[];
  /** Worked out from all flights. */
  equipment: NamedEquipmentRow[];
  maintenance: MaintenanceLog[];
  displaySerial: (serial: string) => string;
  text: {
    noPilot: string;
    noAgency: string;
    noDate: string;
    mission: (mission: Mission) => string;
    riskLevel: (level: RiskLevel) => string;
    service: (service: ServiceRef | null) => string;
    type: (type: EquipmentType, component?: string | null) => string;
  };
}

interface DatedFlight {
  flight: Flight;
  /** Local time at takeoff, "YYYY-MM-DDTHH:mm". */
  start: string | null;
}

interface Group {
  key: string;
  cells: ReportCells;
  flights: DatedFlight[];
  last?: boolean;
}

/** Longer gaps come from a wrong clock in a log, so they are not filled with empty months. */
const MAX_FILLED_PERIODS = 120;

const highest = (values: (number | null)[]) =>
  values.reduce<number | null>((max, value) => (value !== null && (max === null || value > max) ? value : max), null);

function figures(items: DatedFlight[]): ReportCells {
  const flights = items.map(({ flight }) => flight);
  const summary = summaryTotal(flights);
  const starts = items.flatMap(({ start }) => start ?? []);
  return {
    flights: summary.flights,
    flightTime: summary.durationSecs,
    average: summary.flights ? summary.durationSecs / summary.flights : null,
    longest: highest(flights.map((flight) => flight.durationSecs)),
    distance: summary.distanceM,
    maxAltitude: highest(flights.map((flight) => flight.maxAltitude)),
    maxSpeed: highest(flights.map((flight) => flight.maxSpeed)),
    photos: flights.reduce((sum, flight) => sum + (flight.photoCount ?? 0), 0),
    videos: flights.reduce((sum, flight) => sum + (flight.videoCount ?? 0), 0),
    pilotCount: summary.pilotCount,
    aircraftCount: summary.aircraftCount,
    lastFlight: starts.length ? starts.reduce((a, b) => (a > b ? a : b)).slice(0, 10) : null,
  };
}

function groupBy(flights: DatedFlight[], keyOf: (item: DatedFlight) => string): Map<string, DatedFlight[]> {
  const groups = new Map<string, DatedFlight[]>();
  for (const item of flights) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

function byCalendar(flights: DatedFlight[], column: 'month' | 'year', noDate: string): Group[] {
  const groups = groupBy(flights, ({ start }) => start?.slice(0, column === 'month' ? 7 : 4) ?? '');
  const undated = groups.get('');
  const dated = Array.from(groups.keys()).filter(Boolean).sort();
  const filled = dated.length ? periodsBetween(dated[0], dated[dated.length - 1]) : [];
  const periods = filled.length > MAX_FILLED_PERIODS ? dated : filled;
  return [
    ...periods.map((period) => ({ key: period, cells: { [column]: period }, flights: groups.get(period) ?? [] })),
    ...(undated ? [{ key: 'none', cells: { [column]: noDate }, flights: undated, last: true }] : []),
  ];
}

/** Registered pilots without flights are listed too, with zeros. */
function byPilot(flights: DatedFlight[], { pilots, text }: ReportSource): Group[] {
  const groups = groupBy(flights, ({ flight }) => pilotFilterKey(flight));
  for (const pilot of pilots) if (!groups.has(pilot.id)) groups.set(pilot.id, []);
  const known = new Map(pilots.map((pilot) => [pilot.id, pilot]));
  return Array.from(groups, ([key, items]) => {
    const pilot = items[0]?.flight.pilot ?? known.get(key);
    return pilot
      ? { key, cells: { pilot: pilot.name, pilotId: pilot.pilotId, agency: pilot.agency }, flights: items }
      : { key, cells: { pilot: text.noPilot }, flights: items, last: true };
  });
}

function byAgency(flights: DatedFlight[], { pilots, text }: ReportSource): Group[] {
  const groups = groupBy(flights, ({ flight }) => agencyFilterKey(flight));
  const idle = new Map(pilots.map((pilot) => [agencyKey(pilot), pilot]));
  for (const key of idle.keys()) if (!groups.has(key)) groups.set(key, []);
  return Array.from(groups, ([key, items]) => {
    const pilot = items[0]?.flight.pilot ?? idle.get(key);
    return pilot
      ? { key, cells: { agency: pilot.agency || text.noAgency }, flights: items }
      : { key, cells: { agency: text.noPilot }, flights: items, last: true };
  });
}

function equipmentCells(row: NamedEquipmentRow, { displaySerial, text }: ReportSource): ReportCells {
  return {
    name: row.name,
    type: text.type(row.type, row.item?.component),
    model: row.model,
    serial: row.item ? displaySerial(row.item.serial) : null,
    agency: row.agency,
    cycles: row.cycles,
  };
}

/** Each item with those of these flights that used it. A flight can belong to several items. */
function equipmentFlights(flights: DatedFlight[], type: EquipmentType, equipment: NamedEquipmentRow[]) {
  const byId = new Map(flights.map((item) => [item.flight.id, item]));
  return equipment.filter((row) => row.type === type).map((row) => ({
    row,
    flights: row.item
      ? Array.from(new Set(row.item.flightIds)).flatMap((id) => byId.get(id) ?? [])
      // Aircraft whose log has no serial are known by their model only.
      : flights.filter(({ flight }) => !normalizeSerial(flight.droneSerial) && (flight.droneModel ?? '') === row.model),
  }));
}

/** Equipment that did not fly is listed too, unless it is retired. */
function byEquipment(flights: DatedFlight[], type: EquipmentType, source: ReportSource): Group[] {
  return equipmentFlights(flights, type, source.equipment)
    .filter(({ row, flights: own }) => own.length > 0 || (row.item && !row.retired))
    .map(({ row, flights: own }) => ({ key: row.key, cells: equipmentCells(row, source), flights: own, last: row.retired }));
}

function eachFlight(flights: DatedFlight[], source: ReportSource): Group[] {
  const namesOf = (type: EquipmentType) => {
    const names = new Map<number, string[]>();
    for (const { row, flights: own } of equipmentFlights(flights, type, source.equipment)) {
      for (const { flight } of own) names.set(flight.id, [...(names.get(flight.id) ?? []), row.name]);
    }
    return (flight: Flight) => names.get(flight.id)?.join(', ') ?? null;
  };
  const [aircraft, batteries, payloads] = [namesOf('aircraft'), namesOf('battery'), namesOf('payload')];
  return flights.map((item) => {
    const { flight, start } = item;
    return {
      key: String(flight.id),
      cells: {
        start, flight: flight.displayName || flight.fileName,
        pilot: flight.pilot && pilotName(flight.pilot), agency: flight.pilot?.agency ?? null,
        aircraft: aircraft(flight), batteries: batteries(flight), payloads: payloads(flight),
        mission: flight.mission ? source.text.mission(flight.mission) : null,
        fratScore: flight.risk?.score ?? null,
        fratLevel: flight.risk?.level ? source.text.riskLevel(flight.risk.level) : null, notes: flight.notes ?? null,
      },
      flights: [item],
    };
  });
}

function groupFlights(flights: DatedFlight[], grouping: ReportGrouping, source: ReportSource): Group[] {
  switch (grouping) {
    case 'month':
    case 'year': return byCalendar(flights, grouping, source.text.noDate);
    case 'pilot': return byPilot(flights, source);
    case 'agency': return byAgency(flights, source);
    case 'aircraft':
    case 'battery':
    case 'payload': return byEquipment(flights, grouping, source);
    case 'flight': return eachFlight(flights, source);
    default: return [];
  }
}

/** Maintenance recorded in the period, one row per entry. */
function maintenanceRows(range: DayRange, agencies: string[], source: ReportSource): ReportRow[] {
  const items = new Map(source.equipment.flatMap((row) => (row.item ? [[row.key, row]] : [])));
  const list = (values: (string | undefined)[]) => Array.from(new Set(values.filter(Boolean))).join(', ');
  return source.maintenance
    .filter((log) => inRange(log.maintenanceDate, range))
    .flatMap((log) => {
      const rows = log.serials.map((serial) => items.get(`${log.equipmentType}:${serial}`));
      if (!rows.some((row) => allows(agencies, agencyKey({ agency: row?.agency ?? '' })))) return [];
      return [{
        key: log.id,
        cells: {
          date: log.maintenanceDate,
          type: source.text.type(log.equipmentType),
          name: list(rows.map((row, index) => row?.name ?? source.displaySerial(log.serials[index]))),
          serial: list(log.serials.map(source.displaySerial)),
          agency: list(rows.map((row) => row?.agency)),
          service: source.text.service(log.service),
          comment: log.comment,
        },
      }];
    });
}

/** One row per item and service, or per item with its most urgent one if the report does not name the service. */
function maintenanceStatusRows(agencies: string[], byService: boolean, source: ReportSource): ReportRow[] {
  return source.equipment.filter((row) => !row.retired && allows(agencies, agencyKey(row))).flatMap((row) => {
    const urgent = mostUrgent(row.maintenance);
    const statuses = byService ? row.maintenance : urgent ? [urgent] : [];
    return statuses.map(({ service, state, progress }) => ({
      key: `${row.key} ${service.id}`,
      cells: {
        ...equipmentCells(row, source),
        service: source.text.service(service),
        status: STATE_URGENCY[state],
        flightsSince: progress.flights,
        hoursSince: progress.airtime,
        lastMaintenance: progress.lastReset && toDay(progress.lastReset),
      },
    }));
  });
}

/** An empty list allows everything. */
const allows = (list: string[], value: string) => list.length === 0 || list.includes(value);

function matchingFlights(flights: DatedFlight[], filters: ReportFilters, equipment: NamedEquipmentRow[]): DatedFlight[] {
  const aircraft = filters.aircraft.length === 0 ? null : new Set(
    equipmentFlights(flights, 'aircraft', equipment)
      .filter(({ row }) => filters.aircraft.includes(row.key))
      .flatMap((group) => group.flights),
  );
  return flights.filter((item) => allows(filters.agencies, agencyFilterKey(item.flight))
    && allows(filters.pilots, pilotFilterKey(item.flight))
    && (!aircraft || aircraft.has(item)));
}

export function buildReport(
  { grouping, period, filters, columns }: Pick<ReportDefinition, 'grouping' | 'period' | 'filters' | 'columns'>,
  source: ReportSource,
  today: Date,
): ReportResult {
  const range = periodRange(hasPeriod(grouping) ? period : { preset: 'all' }, today);
  if (grouping === 'maintenance') return { rows: maintenanceRows(range, filters.agencies, source), total: null, range };
  if (grouping === 'maintenanceStatus') return { rows: maintenanceStatusRows(filters.agencies, columns.includes('service'), source), total: null, range };
  const dated = source.flights
    .map((flight): DatedFlight => ({ flight, start: flightLocalTime(flight) }))
    .filter(({ start }) => inRange(start?.slice(0, 10) ?? null, range));
  const flights = matchingFlights(dated, filters, source.equipment);
  // Pilots and equipment without flights would only distract from what was asked for. Empty months stay.
  const isFiltered = Object.values(filters).some((list) => list.length > 0);
  const groups = groupFlights(flights, grouping, source)
    .filter((group) => !isFiltered || group.flights.length > 0 || grouping === 'month' || grouping === 'year');
  return {
    rows: groups.map(({ key, cells, flights: own, last }) => ({ key, cells: { ...figures(own), ...cells }, last })),
    total: figures(Array.from(new Set(groups.flatMap((group) => group.flights)))),
    range,
  };
}
