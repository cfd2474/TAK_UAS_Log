import { getBatteryGroupMembers, getFlightBatterySerials, type BatteryPairIndex } from '@/lib/batteryPairs';
import { normalizeSerial } from '@/lib/utils';
import type { Flight, MaintenanceLog } from '@/types';

export type MaintenanceType = MaintenanceLog['equipmentType'];
export interface MaintenanceReset { cutoff: Date; date: Date }
export type MaintenanceResets = Record<MaintenanceType, Map<string, MaintenanceReset>>;
export interface MaintenanceThresholds { flights: number; airtime: number; days: number }
export interface MaintenanceProgress {
  flights: number;
  /** Hours. */
  airtime: number;
  lastReset: Date | null;
}
export type MaintenanceState = 'ok' | 'soon' | 'due';

/** Share of a threshold from which maintenance counts as due soon. */
const SOON = 0.75;

/** The latest maintenance of each serial. */
export function latestResets(
  legacy: Record<MaintenanceType, Record<string, string | number>>,
  logs: MaintenanceLog[],
): MaintenanceResets {
  const resets: MaintenanceResets = { battery: new Map(), aircraft: new Map() };
  for (const type of ['battery', 'aircraft'] as const) {
    for (const [serial, timestamp] of Object.entries(legacy[type])) {
      const date = new Date(timestamp);
      if (Number.isFinite(date.getTime())) resets[type].set(serial, { cutoff: date, date });
    }
  }
  for (const log of logs) {
    const byType = resets[log.equipmentType];
    for (const serial of log.serials) {
      if (log.resetAt >= (byType.get(serial)?.cutoff.getTime() ?? -Infinity)) {
        byType.set(serial, { cutoff: new Date(log.resetAt), date: new Date(`${log.maintenanceDate}T00:00:00`) });
      }
    }
  }
  return resets;
}

function progressSince(flights: Flight[], reset: MaintenanceReset | undefined): MaintenanceProgress {
  // Undated flights count, so they never hide that maintenance is due.
  const since = flights.filter((f) => !reset || !f.startTime || new Date(f.startTime) > reset.cutoff);
  return {
    flights: since.length,
    airtime: since.reduce((sum, f) => sum + (f.durationSecs ?? 0), 0) / 3600,
    lastReset: reset?.date ?? null,
  };
}

/** Use since the last maintenance. Paired batteries count together. */
export function batteryProgress(
  serial: string, flights: Flight[], resets: MaintenanceResets, pairs: BatteryPairIndex,
): MaintenanceProgress {
  const normalized = normalizeSerial(serial);
  const members = getBatteryGroupMembers(normalized, pairs);
  const relevant = members.length > 0 ? members : [normalized];
  let latest: MaintenanceReset | undefined;
  for (const member of relevant) {
    const reset = resets.battery.get(member);
    if (reset && (!latest || reset.cutoff > latest.cutoff)) latest = reset;
  }
  return progressSince(flights.filter((f) => getFlightBatterySerials(f).some((s) => relevant.includes(s))), latest);
}

export function aircraftProgress(serial: string, flights: Flight[], resets: MaintenanceResets): MaintenanceProgress {
  const normalized = normalizeSerial(serial);
  return progressSince(
    flights.filter((f) => normalizeSerial(f.droneSerial) === normalized),
    resets.aircraft.get(normalized),
  );
}

/** Whole days since the last maintenance; null when there was none. */
export function daysSince(lastReset: Date | null): number | null {
  return lastReset ? Math.floor((Date.now() - lastReset.getTime()) / 86_400_000) : null;
}

export function maintenanceState(progress: MaintenanceProgress, thresholds: MaintenanceThresholds): MaintenanceState {
  const days = daysSince(progress.lastReset) ?? 0;
  const used = Math.max(progress.flights / thresholds.flights, progress.airtime / thresholds.airtime);
  if (used >= 1 || days > thresholds.days) return 'due';
  return used >= SOON || days >= thresholds.days * SOON ? 'soon' : 'ok';
}
