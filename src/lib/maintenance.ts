import type { MaintainedType, Flight, MaintenanceLog } from '@/types';

export interface MaintenanceReset { cutoff: Date; date: Date }
export type MaintenanceResets = Record<MaintainedType, Map<string, MaintenanceReset>>;
/** Use after which maintenance is due. `airtime` is in hours. */
export interface MaintenanceThresholds { flights: number; airtime: number; days: number }
export type MaintenanceLimits = Record<MaintainedType, MaintenanceThresholds>;
export interface MaintenanceProgress {
  flights: number;
  /** Hours. */
  airtime: number;
  lastReset: Date | null;
}
export type MaintenanceState = 'ok' | 'soon' | 'due';

const MAINTAINED_TYPES: MaintainedType[] = ['aircraft', 'battery', 'payload'];

/** Share of a threshold from which maintenance counts as due soon. */
const SOON = 0.75;

const DEFAULT_THRESHOLDS: MaintenanceThresholds = { flights: 100, airtime: 50, days: 120 };

/** Read saved limits. Missing or unusable values become the defaults. */
export function parseLimits(text: string | null): MaintenanceLimits {
  let saved: Partial<Record<MaintainedType, Partial<MaintenanceThresholds>>> | null = null;
  try {
    saved = text ? JSON.parse(text) : null;
  } catch {
    // Use the defaults.
  }
  const read = (type: MaintainedType): MaintenanceThresholds => {
    const value = (field: keyof MaintenanceThresholds) => {
      const number = Number(saved?.[type]?.[field]);
      return Number.isFinite(number) && number > 0 ? number : DEFAULT_THRESHOLDS[field];
    };
    return { flights: value('flights'), airtime: value('airtime'), days: value('days') };
  };
  return { aircraft: read('aircraft'), battery: read('battery'), payload: read('payload') };
}

/** The latest maintenance of each serial. `legacy` holds what old versions kept in the browser. */
export function latestResets(
  legacy: Partial<Record<MaintainedType, Record<string, string | number>>>,
  logs: MaintenanceLog[],
): MaintenanceResets {
  const resets: MaintenanceResets = { aircraft: new Map(), battery: new Map(), payload: new Map() };
  for (const type of MAINTAINED_TYPES) {
    for (const [serial, timestamp] of Object.entries(legacy[type] ?? {})) {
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

/** The latest maintenance of any of these serials. */
export function latestReset(resets: Map<string, MaintenanceReset>, serials: string[]): MaintenanceReset | undefined {
  let latest: MaintenanceReset | undefined;
  for (const serial of serials) {
    const reset = resets.get(serial);
    if (reset && (!latest || reset.cutoff > latest.cutoff)) latest = reset;
  }
  return latest;
}

/** How much these flights add up to since the last maintenance. */
export function progressSince(flights: Flight[], reset: MaintenanceReset | undefined): MaintenanceProgress {
  // Undated flights count, so they never hide that maintenance is due.
  const since = flights.filter((f) => !reset || !f.startTime || new Date(f.startTime) > reset.cutoff);
  return {
    flights: since.length,
    airtime: since.reduce((sum, f) => sum + (f.durationSecs ?? 0), 0) / 3600,
    lastReset: reset?.date ?? null,
  };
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
