import { getSettingValue, notifyFleetChanged, setSettingValue } from '@/lib/api';
import { worst, type BatteryRecord, type HealthBySerial } from '@/lib/equipmentHealth';
import type { AlertTarget, BatteryFinding, Dismissal, EquipmentType, FlightHealth, HealthAlert, HealthLevel } from '@/types';

/** Profile setting with the messages switched on or off by hand, by code. */
const SETTING = 'alert_messages';

/** A kind of message that gives no alerts. */
export interface SilentMessage {
  code: string;
  message: string;
  /** Never gives alerts, so it cannot be switched on. */
  fixed: boolean;
}

/** These describe the situation, not the condition of the aircraft. */
const SITUATIONAL: SilentMessage[] = [
  { code: '0x1D050002', message: 'Gimbal pitch axis endpoint reached', fixed: false },
  { code: '0x1F200000', message: 'Area under aircraft unsuitable for landing', fixed: false },
  { code: '0x16100015', message: 'Aircraft pitch angle too large', fixed: true },
  { code: '0x161000A4', message: 'Aircraft on moving platform', fixed: false },
];

/** Logs write the same code as 0x1F200000 or as 522190848. */
export function codeKey(code: string): string {
  const text = code.trim();
  const number = /^(0x[0-9a-f]+|\d+)$/i.test(text) ? Number(text) : NaN;
  return Number.isSafeInteger(number) ? String(number) : text.toUpperCase();
}

/** Names a finding the same way in every flight. */
export function findingKey(finding: BatteryFinding | HealthAlert): string {
  if ('code' in finding) return `code:${codeKey(finding.code)}`;
  return finding.kind === 'fault' ? `fault:${finding.fault}:${finding.cell ?? ''}` : finding.kind;
}

/** Messages switched by hand; `message` says which one it is in the list. */
export type MessageChoices = Record<string, { alerts: boolean; code: string; message: string }>;

export interface AlertDecisions {
  dismissals: Dismissal[];
  choices: MessageChoices;
}

export async function loadMessageChoices(): Promise<MessageChoices> {
  const saved = await getSettingValue(SETTING);
  if (!saved) return {};
  const choices: MessageChoices = {};
  for (const [key, entry] of Object.entries(JSON.parse(saved) as Record<string, Partial<MessageChoices[string]> | null>)) {
    if (typeof entry?.alerts !== 'boolean') continue;
    choices[key] = { alerts: entry.alerts, code: String(entry.code ?? key), message: String(entry.message ?? '') };
  }
  return choices;
}

/** Decide whether messages with this code give alerts, for the whole profile. */
export async function chooseMessage(code: string, message: string, alerts: boolean): Promise<void> {
  // Read again: another window may have changed another message.
  const choices = await loadMessageChoices();
  await setSettingValue(SETTING, JSON.stringify({ ...choices, [codeKey(code)]: { alerts, code, message } }));
  notifyFleetChanged();
}

export function silentMessages(choices: MessageChoices): SilentMessage[] {
  const builtIn = SITUATIONAL.filter(({ code, fixed }) => fixed || !choices[codeKey(code)]?.alerts);
  const known = new Set(builtIn.map(({ code }) => codeKey(code)));
  const chosen = Object.entries(choices).filter(([key, { alerts }]) => !alerts && !known.has(key));
  return [...builtIn, ...chosen.map(([, { code, message }]) => ({ code, message, fixed: false }))];
}

const targetKey = ({ flightId, type, serial, finding }: AlertTarget) => [flightId, type, serial, finding].join('|');

/** The health data without what was dismissed or gives no alerts. A flight with nothing left is OK. */
export function healthAfterDecisions(health: HealthBySerial, { dismissals, choices }: AlertDecisions): HealthBySerial {
  const silent = new Set(silentMessages(choices).map(({ code }) => `code:${codeKey(code)}`));
  const dismissed = new Set(dismissals.flatMap(({ targets }) => targets.map(targetKey)));
  const counts = (flightId: number, type: EquipmentType, serial: string) => (entry: BatteryFinding | HealthAlert) => {
    const finding = findingKey(entry);
    return !silent.has(finding) && !dismissed.has(targetKey({ flightId, type, serial, finding }));
  };
  const levelOf = (before: HealthLevel | null, left: { level: HealthLevel }[]) => before && (worst(left.map(({ level }) => level)) ?? 'ok');
  const aircraft = (serial: string, record: FlightHealth): FlightHealth => {
    const aircraftAlerts = record.aircraftAlerts.filter(counts(record.flightId, 'aircraft', serial));
    return { ...record, aircraftAlerts, aircraftLevel: levelOf(record.aircraftLevel, aircraftAlerts) };
  };
  const battery = (serial: string, record: BatteryRecord): BatteryRecord => {
    const stays = counts(record.health.flightId, 'battery', serial);
    const batteryAlerts = record.health.batteryAlerts.filter(stays);
    const findings = record.battery.findings.filter(stays);
    return {
      health: { ...record.health, batteryAlerts },
      battery: { ...record.battery, findings, level: levelOf(record.battery.level, [...findings, ...batteryAlerts]) },
    };
  };
  const each = <T>(map: Map<string, T[]>, change: (serial: string, record: T) => T) =>
    new Map(Array.from(map, ([serial, records]) => [serial, records.map((record) => change(serial, record))]));
  return { ...health, aircraft: each(health.aircraft, aircraft), battery: each(health.battery, battery) };
}
