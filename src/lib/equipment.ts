import { getBatteryGroupMembers, getFlightBatteries, type BatteryPairIndex } from '@/lib/batteryPairs';
import {
  mostUrgent, servicesOf, serviceStatus,
  type MaintenanceLimits, type MaintenanceResets, type MaintenanceService, type MaintenanceState, type ServiceStatus,
} from '@/lib/maintenance';
import { normalizeSerial } from '@/lib/utils';
import type { Equipment, EquipmentType, Flight } from '@/types';

export interface EquipmentUsage {
  flights: number;
  durationSecs: number;
  distanceM: number;
  /** Start of the latest flight, in ms; null when no flight has a date. */
  lastFlight: number | null;
}

export interface EquipmentRow extends EquipmentUsage {
  key: string;
  type: EquipmentType;
  /** Null for aircraft whose log has no serial. They are grouped by model and cannot be edited. */
  item: Equipment | null;
  /** The aircraft's name in its logs. */
  aircraftName: string | null;
  model: string;
  agency: string;
  cycles: number | null;
  /** Serials maintained together: both batteries of a pair, otherwise just this one. */
  members: string[];
  retired: boolean;
  /** One entry per service, general maintenance first. Empty for controllers and without a serial. */
  maintenance: ServiceStatus[];
  /** The most urgent of them; null when no maintenance applies: retired, no serial, or a controller. */
  state: MaintenanceState | null;
}

/** `name` is its own name, or else the best the logs offer. */
export type NamedEquipmentRow = EquipmentRow & { name: string };

function usageOf(flights: Flight[]): EquipmentUsage {
  const starts = flights
    .map((flight) => (flight.startTime ? new Date(flight.startTime).getTime() : NaN))
    .filter((start) => !Number.isNaN(start));
  return {
    flights: flights.length,
    durationSecs: flights.reduce((sum, flight) => sum + (flight.durationSecs ?? 0), 0),
    distanceM: flights.reduce((sum, flight) => sum + (flight.totalDistance ?? 0), 0),
    lastFlight: starts.length ? starts.reduce((a, b) => Math.max(a, b)) : null,
  };
}

function batteryCycles(serial: string, flights: Flight[]): number | null {
  const counts = flights
    .flatMap(getFlightBatteries)
    .filter((battery) => normalizeSerial(battery.serial) === serial && battery.cycleCount != null)
    .map((battery) => battery.cycleCount!);
  return counts.length ? Math.max(...counts) : null;
}

const itemKey = (type: EquipmentType, serial: string) => `${type}:${serial}`;

/** Everything the equipment page shows about each item, from the server's list and the flights. */
export function equipmentRows(
  items: Equipment[],
  flights: Flight[],
  resets: MaintenanceResets,
  limits: MaintenanceLimits,
  services: MaintenanceService[],
  pairs: BatteryPairIndex,
): EquipmentRow[] {
  const flightById = new Map(flights.map((flight) => [flight.id, flight]));
  const itemByKey = new Map(items.map((item) => [itemKey(item.type, item.serial), item]));
  // Newest first, like the flight list, so the latest name in a log wins.
  const flightsOf = (members: (Equipment | undefined)[]) =>
    Array.from(new Set(members.flatMap((member) => member?.flightIds ?? [])))
      .flatMap((id) => flightById.get(id) ?? [])
      .reverse();

  const rows = items.map((item): EquipmentRow => {
    const { type, serial } = item;
    const own = flightsOf([item]);
    const members = type === 'battery' ? getBatteryGroupMembers(serial, pairs) : [serial];
    const group = members.map((member) => itemByKey.get(itemKey(type, member)));
    // A pair is out of use as soon as one of its batteries is.
    const retired = item.retired || group.some((member) => member?.retired);
    const groupFlights = flightsOf(group);
    const maintenance = type === 'controller' ? []
      : servicesOf(type, limits, services).map((service) => serviceStatus(service, groupFlights, resets, members));
    return {
      key: itemKey(type, serial),
      type,
      item,
      aircraftName: type === 'aircraft' ? own.find((flight) => flight.aircraftName)?.aircraftName ?? null : null,
      model: item.model || item.detectedModel || '',
      agency: item.agency || item.detectedAgency || '',
      cycles: type === 'battery' ? batteryCycles(serial, own) : null,
      members,
      retired,
      maintenance,
      state: retired ? null : mostUrgent(maintenance)?.state ?? null,
      ...usageOf(own),
    };
  });
  return [...rows, ...aircraftWithoutSerial(flights)];
}

function aircraftWithoutSerial(flights: Flight[]): EquipmentRow[] {
  const byModel = new Map<string, Flight[]>();
  for (const flight of flights) {
    if (normalizeSerial(flight.droneSerial)) continue;
    const model = flight.droneModel ?? '';
    byModel.set(model, [...(byModel.get(model) ?? []), flight]);
  }
  return Array.from(byModel, ([model, own]) => ({
    key: `model:${model}`,
    type: 'aircraft',
    item: null,
    aircraftName: own.find((flight) => flight.aircraftName)?.aircraftName ?? null,
    model,
    agency: '',
    cycles: null,
    members: [],
    retired: false,
    maintenance: [],
    state: null,
    ...usageOf(own),
  }));
}

/** Agencies already in use, for suggestions. */
export function equipmentAgencies(items: Equipment[], flights: Flight[]): string[] {
  const agencies = [
    ...items.map((item) => item.agency),
    ...flights.map((flight) => flight.pilot?.agency ?? ''),
  ];
  return Array.from(new Set(agencies.filter(Boolean))).sort((a, b) => a.localeCompare(b));
}
