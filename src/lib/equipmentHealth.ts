import type { TFunction } from 'i18next';
import { findingText } from '@/lib/health';
import { normalizeSerial } from '@/lib/utils';
import type { BatteryHealth, FlightHealth, HealthAlert, HealthLevel } from '@/types';

/** Flights with health data that the current condition of an item is based on. */
export const RECENT_FLIGHTS = 5;
/** Fewer flights than this on either side say nothing about a trend. */
const MIN_TREND_FLIGHTS = 3;
/** Smaller changes of the cell difference are noise. */
const STEADY_MV = 5;

export interface BatteryRecord { health: FlightHealth; battery: BatteryHealth }

/** What is known about each item by serial, newest flight first. */
export interface HealthBySerial {
  aircraft: Map<string, FlightHealth[]>;
  battery: Map<string, BatteryRecord[]>;
  controller: Map<string, FlightHealth[]>;
}

export interface BatterySummary {
  level: HealthLevel | null;
  /** Average of the recent flights. */
  typicalSpreadMv: number | null;
  /** Change of the typical spread against the flights before; null without enough flights, 0 when steady. */
  trendMv: number | null;
  lowestV: number | null;
  /** The cell that was weakest most often in the recent flights. */
  weakestCell: number | null;
  fullCapacity: number | null;
  cycleCount: number | null;
}

export interface AircraftSummary {
  level: HealthLevel | null;
  /** Warnings with a DJI code in the recent flights. */
  warnings: number;
  latest: HealthAlert | null;
}

function add<T>(map: Map<string, T[]>, serial: string | null, record: T) {
  const key = normalizeSerial(serial);
  if (key) map.set(key, [...(map.get(key) ?? []), record]);
}

/** Without a battery to list them under, battery warnings count for the aircraft, so that none is lost. */
function asAircraftRecord(health: FlightHealth): FlightHealth {
  const { batteries, batteryAlerts, aircraftAlerts, aircraftLevel } = health;
  if (!batteryAlerts.length || batteries.some(({ serial }) => normalizeSerial(serial))) return health;
  return {
    ...health,
    aircraftAlerts: [...aircraftAlerts, ...batteryAlerts],
    aircraftLevel: worst([aircraftLevel, ...batteryAlerts.map(({ level }) => level)]),
  };
}

/** `flights` come newest first and stay in that order. */
export function healthBySerial(flights: FlightHealth[]): HealthBySerial {
  const result: HealthBySerial = { aircraft: new Map(), battery: new Map(), controller: new Map() };
  for (const health of flights) {
    add(result.aircraft, health.aircraftSerial, asAircraftRecord(health));
    add(result.controller, health.controllerSerial, health);
    for (const battery of health.batteries) add(result.battery, battery.serial, { health, battery });
  }
  return result;
}

const SEVERITY: Record<HealthLevel, number> = { ok: 1, caution: 2, warning: 3 };

/** For sorting; null when there is nothing to judge by. */
export const severity = (level: HealthLevel | null): number | null => level && SEVERITY[level];

export function worst(levels: (HealthLevel | null)[]): HealthLevel | null {
  return levels.reduce((a, b) => ((severity(b) ?? 0) > (severity(a) ?? 0) ? b : a), null);
}

const present = <T>(value: T | null | undefined): value is T => value != null;
const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

function mostFrequent(values: number[]): number | null {
  const counts = new Map<number, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  // The first one wins a tie, so the newest flight decides.
  return Array.from(counts).reduce<[number, number] | null>((a, b) => (a && a[1] >= b[1] ? a : b), null)?.[0] ?? null;
}

function trend(spreads: number[]): number | null {
  const recent = spreads.slice(0, RECENT_FLIGHTS);
  const before = spreads.slice(RECENT_FLIGHTS, 2 * RECENT_FLIGHTS);
  if (Math.min(recent.length, before.length) < MIN_TREND_FLIGHTS) return null;
  const change = average(recent) - average(before);
  return Math.abs(change) < STEADY_MV ? 0 : change;
}

/** The flights an item's current condition is based on, newest first. */
export const recentBatteryRecords = (records: BatteryRecord[] = []) => records.filter(({ battery }) => battery.level).slice(0, RECENT_FLIGHTS);
export const recentAircraftRecords = (records: FlightHealth[] = []) => records.filter((record) => record.aircraftLevel).slice(0, RECENT_FLIGHTS);

export function batterySummary(records: BatteryRecord[] = []): BatterySummary {
  const recent = recentBatteryRecords(records).map(({ battery }) => battery);
  const balances = recent.map((battery) => battery.balance).filter(present);
  const batteries = records.map(({ battery }) => battery);
  return {
    level: worst(recent.map((battery) => battery.level)),
    typicalSpreadMv: balances.length ? average(balances.map((balance) => balance.typicalSpreadMv)) : null,
    trendMv: trend(batteries.map((battery) => battery.balance?.typicalSpreadMv).filter(present)),
    lowestV: balances.length ? Math.min(...balances.map((balance) => balance.lowestV)) : null,
    weakestCell: mostFrequent(balances.map((balance) => balance.weakestCell)),
    fullCapacity: batteries.map((battery) => battery.fullCapacity).find(present) ?? null,
    cycleCount: batteries.map((battery) => battery.cycleCount).find(present) ?? null,
  };
}

export function aircraftSummary(records: FlightHealth[] = []): AircraftSummary {
  const recent = recentAircraftRecords(records);
  const alerts = recent.flatMap((record) => record.aircraftAlerts);
  return {
    level: worst(recent.map((record) => record.aircraftLevel)),
    warnings: alerts.reduce((sum, alert) => sum + alert.count, 0),
    latest: alerts[0] ?? null,
  };
}

/** Firmware in the latest flight that names it. */
export function latestFirmware(health: HealthBySerial, type: string, serial: string): string | null {
  switch (type) {
    case 'aircraft':
      return health.aircraft.get(serial)?.map(({ firmware }) => firmware.aircraft).find(Boolean) ?? null;
    case 'battery':
      return health.battery.get(serial)?.map((record) => record.health.firmware[`battery${record.battery.slot}`]).find(Boolean) ?? null;
    case 'controller':
      return health.controller.get(serial)?.map(({ firmware }) => firmware.remoteController).find(Boolean) ?? null;
    default:
      return null;
  }
}

/** The app a controller last flew with, such as "ATAKPilot2 1.41.57". */
export function latestApp(health: HealthBySerial, controllerSerial: string): string | null {
  return health.controller.get(controllerSerial)
    ?.map(({ software }) => [software.app, software.appVersion].filter(Boolean).join(' ')).find(Boolean) ?? null;
}

export const alertText = ({ message, code, count }: HealthAlert) => `${message} (${code})${count > 1 ? ` ×${count}` : ''}`;

/** Everything found about a battery in one flight, including warnings that do not name the battery. */
export function batteryFindings({ health, battery }: BatteryRecord, t: TFunction, locale?: string): string[] {
  return [...battery.findings.map((finding) => findingText(finding, t, locale)), ...health.batteryAlerts.map(alertText)];
}
