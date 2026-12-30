import type { MaintainedType, Flight, MaintenanceLog, NewMaintenanceLog, ServiceRef } from '@/types';

export interface MaintenanceReset { cutoff: Date; date: Date }
/** By service and serial, see `resetKey`. */
export type MaintenanceResets = Record<MaintainedType, Map<string, MaintenanceReset>>;
/** Use after which maintenance is due. `airtime` is in hours. */
export interface MaintenanceThresholds { flights: number; airtime: number; days: number }
export type MaintenanceLimits = Record<MaintainedType, MaintenanceThresholds>;
/** Limits of a service; null where it has none. */
export type ServiceLimits = { [K in keyof MaintenanceThresholds]: number | null };
/** Something done to equipment of one type at its own interval. */
export interface MaintenanceService extends ServiceRef {
  type: MaintainedType;
  limits: ServiceLimits;
}
export interface MaintenanceProgress {
  flights: number;
  /** Hours. */
  airtime: number;
  lastReset: Date | null;
  /** Days count from here; null while they do not count. */
  countedFrom: Date | null;
}
export type MaintenanceState = 'ok' | 'soon' | 'due';
/** How one item stands with one service. */
export interface ServiceStatus {
  service: MaintenanceService;
  progress: MaintenanceProgress;
  state: MaintenanceState;
}

/** The ID of the maintenance every item has, with the limits set per type. It has no name of its own. */
export const GENERAL_SERVICE = '';
export const MAX_SERVICE_NAME = 100;
export const STATE_URGENCY: Record<MaintenanceState, number> = { ok: 0, soon: 1, due: 2 };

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

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** Read saved services. Entries without a name, type or limit are left out. */
export function parseServices(text: string | null): MaintenanceService[] {
  let saved: unknown = null;
  try {
    saved = text ? JSON.parse(text) : null;
  } catch {
    // None.
  }
  return (Array.isArray(saved) ? saved : []).flatMap((entry: unknown): MaintenanceService[] => {
    if (!isObject(entry)) return [];
    const { id, name, limits } = entry;
    const type = MAINTAINED_TYPES.find((known) => known === entry.type);
    if (typeof id !== 'string' || !id || typeof name !== 'string' || !name || !type || !isObject(limits)) return [];
    const limit = (field: keyof MaintenanceThresholds) => {
      const value = limits[field];
      return typeof value === 'number' && value > 0 ? value : null;
    };
    const own = { flights: limit('flights'), airtime: limit('airtime'), days: limit('days') };
    return hasLimit(own) ? [{ id, name, type, limits: own }] : [];
  });
}

/** Its name now, or else the one it had then. Empty for general maintenance. */
export function serviceName(ref: ServiceRef | null, services: MaintenanceService[]): string {
  return ref ? services.find(({ id }) => id === ref.id)?.name ?? ref.name : '';
}

export const hasLimit = (limits: ServiceLimits) => Object.values(limits).some((limit) => limit !== null);

/** General maintenance first, then the services set up for this type. */
export function servicesOf(type: MaintainedType, limits: MaintenanceLimits, services: MaintenanceService[]): MaintenanceService[] {
  return [
    { id: GENERAL_SERVICE, name: '', type, limits: limits[type] },
    ...services.filter((service) => service.type === type),
  ];
}

const resetKey = (serial: string, serviceId: string) => `${serviceId}\n${serial}`;

/** Longest comment of an entry. */
export const MAINTENANCE_COMMENT_LIMIT = 200;

/** An entry for the history. The counters restart after the end of `day`, "YYYY-MM-DD". */
export function maintenanceEntry(
  equipmentType: MaintainedType, serials: string[], { id, name }: MaintenanceService, day: string, comment: string,
): NewMaintenanceLog {
  return {
    equipmentType,
    serials,
    maintenanceDate: day,
    resetAt: new Date(`${day}T23:59:59.999`).getTime(),
    comment: comment.trim() || null,
    service: id === GENERAL_SERVICE ? null : { id, name },
  };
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
      if (Number.isFinite(date.getTime())) resets[type].set(resetKey(serial, GENERAL_SERVICE), { cutoff: date, date });
    }
  }
  for (const log of logs) {
    const byType = resets[log.equipmentType];
    for (const serial of log.serials) {
      const key = resetKey(serial, log.service?.id ?? GENERAL_SERVICE);
      if (log.resetAt >= (byType.get(key)?.cutoff.getTime() ?? -Infinity)) {
        byType.set(key, { cutoff: new Date(log.resetAt), date: new Date(`${log.maintenanceDate}T00:00:00`) });
      }
    }
  }
  return resets;
}

/** When any of these serials last had this service. */
function latestReset(resets: Map<string, MaintenanceReset>, serials: string[], serviceId: string): MaintenanceReset | undefined {
  let latest: MaintenanceReset | undefined;
  for (const serial of serials) {
    const reset = resets.get(resetKey(serial, serviceId));
    if (reset && (!latest || reset.cutoff > latest.cutoff)) latest = reset;
  }
  return latest;
}

/** How much these flights add up to since the last maintenance. */
function progressSince(flights: Flight[], reset: MaintenanceReset | undefined): MaintenanceProgress {
  // Undated flights count, so they never hide that maintenance is due.
  const since = flights.filter((f) => !reset || !f.startTime || new Date(f.startTime) > reset.cutoff);
  return {
    flights: since.length,
    airtime: since.reduce((sum, f) => sum + (f.durationSecs ?? 0), 0) / 3600,
    lastReset: reset?.date ?? null,
    countedFrom: reset?.date ?? null,
  };
}

function firstFlight(flights: Flight[]): Date | null {
  const starts = flights.map((flight) => (flight.startTime ? new Date(flight.startTime).getTime() : NaN)).filter(Number.isFinite);
  return starts.length ? new Date(starts.reduce((a, b) => Math.min(a, b))) : null;
}

/** How items maintained together stand with a service. `flights` is all their flights. */
export function serviceStatus(
  service: MaintenanceService, flights: Flight[], resets: MaintenanceResets, serials: string[],
): ServiceStatus {
  const progress = progressSince(flights, latestReset(resets[service.type], serials, service.id));
  // A service that was never recorded may have no limit but days, so it would never become due.
  if (service.id !== GENERAL_SERVICE) progress.countedFrom ??= firstFlight(flights);
  return { service, progress, state: maintenanceState(progress, service.limits) };
}

/** The part of the nearest limit that is used up; 1 is all of it. */
export function usedShare({ flights, airtime, countedFrom }: MaintenanceProgress, limits: ServiceLimits): number {
  const share = (used: number, limit: number | null) => (limit === null ? 0 : used / limit);
  return Math.max(
    share(flights, limits.flights), share(airtime, limits.airtime), share(daysSince(countedFrom) ?? 0, limits.days),
  );
}

/** The status that needs attention first. */
export function mostUrgent(statuses: ServiceStatus[]): ServiceStatus | undefined {
  return statuses.reduce<ServiceStatus | undefined>((worst, status) => {
    if (!worst) return status;
    const difference = STATE_URGENCY[status.state] - STATE_URGENCY[worst.state]
      || usedShare(status.progress, status.service.limits) - usedShare(worst.progress, worst.service.limits);
    return difference > 0 ? status : worst;
  }, undefined);
}

/** Whole days since then. */
export function daysSince(date: Date | null): number | null {
  return date ? Math.floor((Date.now() - date.getTime()) / 86_400_000) : null;
}

function maintenanceState(progress: MaintenanceProgress, limits: ServiceLimits): MaintenanceState {
  // The last day itself is still within the limit.
  const isOverdue = limits.days !== null && (daysSince(progress.countedFrom) ?? 0) > limits.days;
  if (isOverdue || usedShare(progress, { ...limits, days: null }) >= 1) return 'due';
  return usedShare(progress, limits) >= SOON ? 'soon' : 'ok';
}
