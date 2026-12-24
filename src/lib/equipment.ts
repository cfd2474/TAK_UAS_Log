import { getFlightBatteries } from '@/lib/batteryPairs';
import { normalizeSerial } from '@/lib/utils';
import type { Flight } from '@/types';

export interface EquipmentUsage {
  flights: number;
  durationSecs: number;
  distanceM: number;
  /** Start of the latest flight, in ms; null when no flight has a date. */
  lastFlight: number | null;
}

export interface AircraftUsage extends EquipmentUsage {
  key: string;
  /** Null for flights whose log has no aircraft serial; those are grouped by model. */
  serial: string | null;
  model: string;
  aircraftName: string | null;
}

export interface BatteryUsage extends EquipmentUsage {
  serial: string;
  cycles: number | null;
}

const unused = (): EquipmentUsage => ({ flights: 0, durationSecs: 0, distanceM: 0, lastFlight: null });

function addFlight(usage: EquipmentUsage, flight: Flight) {
  usage.flights += 1;
  usage.durationSecs += flight.durationSecs ?? 0;
  usage.distanceM += flight.totalDistance ?? 0;
  const start = flight.startTime ? new Date(flight.startTime).getTime() : NaN;
  if (!Number.isNaN(start)) usage.lastFlight = Math.max(usage.lastFlight ?? start, start);
}

export function aircraftUsage(flights: Flight[]): AircraftUsage[] {
  const aircraft = new Map<string, AircraftUsage>();
  for (const flight of flights) {
    const serial = normalizeSerial(flight.droneSerial) || null;
    const key = serial ?? `model:${flight.droneModel ?? ''}`;
    let entry = aircraft.get(key);
    if (!entry) {
      entry = { key, serial, model: '', aircraftName: null, ...unused() };
      aircraft.set(key, entry);
    }
    entry.model ||= flight.droneModel ?? '';
    entry.aircraftName ??= flight.aircraftName || null;
    addFlight(entry, flight);
  }
  return Array.from(aircraft.values());
}

/** Every battery on its own, also when it is flown as part of a pair. */
export function batteryUsage(flights: Flight[]): BatteryUsage[] {
  const batteries = new Map<string, BatteryUsage>();
  for (const flight of flights) {
    const seen = new Set<string>();
    for (const battery of getFlightBatteries(flight)) {
      const serial = normalizeSerial(battery.serial);
      if (!serial) continue;
      let entry = batteries.get(serial);
      if (!entry) {
        entry = { serial, cycles: null, ...unused() };
        batteries.set(serial, entry);
      }
      if (battery.cycleCount != null) entry.cycles = Math.max(entry.cycles ?? 0, battery.cycleCount);
      if (!seen.has(serial)) addFlight(entry, flight);
      seen.add(serial);
    }
  }
  return Array.from(batteries.values());
}
