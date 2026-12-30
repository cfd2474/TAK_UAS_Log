import type { TFunction } from 'i18next';
import { findingKey } from '@/lib/alertDecisions';
import { currentState, equipmentKey, isClosed } from '@/lib/defects';
import type { NamedEquipmentRow } from '@/lib/equipment';
import { alertText, recentAircraftRecords, recentBatteryRecords, type HealthBySerial } from '@/lib/equipmentHealth';
import { findingText } from '@/lib/health';
import { daysSince } from '@/lib/maintenance';
import { expiryState, type ExpiryState } from '@/lib/pilotCurrency';
import { pilotLabel } from '@/lib/pilots';
import type { AlertTarget, BatteryFinding, Defect, EquipmentType, HealthAlert, PilotListEntry } from '@/types';

export type AlertKind = 'defect' | 'maintenance' | 'health' | 'license' | 'registration';
export type AlertLevel = 'caution' | 'warning';

/** Something about an item or a pilot that needs attention. */
export interface Alert {
  key: string;
  kind: AlertKind;
  level: AlertLevel;
  /** The item or pilot. */
  name: string;
  /** Null for a pilot. */
  equipment: EquipmentType | null;
  /** What is the matter, in words. */
  text: string;
  /** Where an alert about health comes from. Only these can be dismissed. */
  source?: AlertSource;
  /** What to open to resolve it. */
  opens?: { defectId: string } | { rowKey: string; serviceId: string };
}

export interface AlertSource {
  /** The finding in each flight, the newest flight of each item first. */
  targets: AlertTarget[];
  /** The aircraft's own message; null for something the app worked out. */
  message: { code: string; text: string } | null;
}

export type HealthAlertRow = Alert & { source: AlertSource };

/** Turns data into words the way the user has set them up. */
export interface AlertWording {
  t: TFunction;
  locale: string;
  formatDay: (isoDay: string) => string;
  displaySerial: (serial: string) => string;
}

/** `rows` is all equipment, so that defects of retired items can be left out. */
export function defectAlerts(defects: Defect[], rows: NamedEquipmentRow[], { t, displaySerial }: AlertWording): Alert[] {
  const rowByKey = new Map(rows.map((row) => [row.key, row]));
  return defects.flatMap((defect) => {
    const row = rowByKey.get(equipmentKey(defect));
    if (isClosed(defect) || row?.retired) return [];
    const { severity, stage } = currentState(defect);
    return [{
      key: `defect:${defect.id}`,
      kind: 'defect',
      level: severity === 'grounded' ? 'warning' : 'caution',
      // Equipment that was deleted since is not listed any more.
      name: row?.name ?? displaySerial(defect.serial),
      equipment: defect.type,
      opens: { defectId: defect.id },
      text: [defect.title, t(`defects.${severity}`), t(`defects.${stage}`)].join(' · '),
    } satisfies Alert];
  });
}

/** One alert per service. Batteries maintained as a pair share theirs. */
export function maintenanceAlerts(rows: NamedEquipmentRow[], { t, locale }: AlertWording): Alert[] {
  const alerts = new Map<string, Alert>();
  const due = rows.filter((row) => !row.retired)
    .flatMap(({ key: rowKey, type, members, name, maintenance }) => maintenance.map((status) => ({ rowKey, type, members, name, ...status })));
  for (const { rowKey, type, members, name, service: { id, name: service, limits }, progress, state } of due) {
    if (state === 'ok') continue;
    const key = `maintenance:${type}:${members.join('|')}:${id}`;
    const partner = alerts.get(key);
    if (partner) {
      if (partner.name !== name) partner.name += ` + ${name}`;
      continue;
    }
    const days = daysSince(progress.countedFrom);
    const number = (value: number) => value.toLocaleString(locale, { maximumFractionDigits: 1 });
    alerts.set(key, {
      key, name,
      kind: 'maintenance',
      level: state === 'due' ? 'warning' : 'caution',
      equipment: type,
      opens: { rowKey, serviceId: id },
      text: [
        ...(service ? [service] : []),
        t(`equipment.${state}`),
        ...(limits.flights === null ? [] : [`${t('pilots.flights')}: ${number(progress.flights)}/${number(limits.flights)}`]),
        ...(limits.airtime === null ? [] : [`${t('pilots.flightTime')}: ${number(progress.airtime)}/${number(limits.airtime)}\u00a0h`]),
        ...(limits.days === null || days === null ? [] : [t('pilots.days', { n: `${number(days)}/${number(limits.days)}` })]),
      ].join(' · '),
    });
  }
  return Array.from(alerts.values());
}

/** One alert per finding in the flights that the condition on the Equipment page is based on. */
export function healthAlerts(rows: NamedEquipmentRow[], health: HealthBySerial, { t, locale }: AlertWording): Alert[] {
  const wording = (entry: BatteryFinding | HealthAlert) => ('code' in entry ? alertText(entry) : findingText(entry, t, locale));
  const found = ({ type, item }: NamedEquipmentRow): { flightId: number; entries: (BatteryFinding | HealthAlert)[] }[] => {
    if (item && type === 'aircraft') {
      return recentAircraftRecords(health.aircraft.get(item.serial))
        .map(({ flightId, aircraftAlerts }) => ({ flightId, entries: aircraftAlerts }));
    }
    if (item && type === 'battery') {
      return recentBatteryRecords(health.battery.get(item.serial))
        .map(({ health: { flightId, batteryAlerts }, battery }) => ({ flightId, entries: [...battery.findings, ...batteryAlerts] }));
    }
    return [];
  };
  const alerts = new Map<string, HealthAlertRow>();
  for (const row of rows) {
    if (row.retired || !row.item) continue;
    const { serial } = row.item;
    const own = new Map<string, HealthAlertRow>();
    for (const { flightId, entries } of found(row)) {
      for (const entry of entries) {
        if (entry.level === 'ok') continue;
        const finding = findingKey(entry);
        const target: AlertTarget = { flightId, type: row.type, serial, finding };
        const known = own.get(finding);
        if (!known) {
          own.set(finding, {
            key: `health:${row.key}:${finding}`, kind: 'health', level: entry.level, name: row.name, equipment: row.type,
            // Flights come newest first, so this is the latest wording.
            text: wording(entry),
            source: { targets: [target], message: 'code' in entry ? { code: entry.code, text: entry.message } : null },
          });
          continue;
        }
        if (entry.level === 'warning') known.level = 'warning';
        if (!known.source.targets.some((other) => other.flightId === flightId)) known.source.targets.push(target);
      }
    }
    for (const [finding, alert] of own) {
      // Messages do not say which battery they mean, so batteries flown together share them.
      const shared = row.type === 'battery' && alert.source.message;
      const key = shared ? [finding, ...alert.source.targets.map(({ flightId }) => flightId)].join('|') : alert.key;
      const partner = alerts.get(key);
      if (partner) {
        partner.name += ` + ${alert.name}`;
        partner.source.targets.push(...alert.source.targets);
      } else alerts.set(key, alert);
    }
  }
  return Array.from(alerts.values());
}

function expiryText(state: ExpiryState, expiresOn: string, { t, formatDay }: AlertWording): string {
  return `${t(state === 'expired' ? 'pilots.expired' : 'pilots.expiresOn')}: ${formatDay(expiresOn)}`;
}

export function registrationAlerts(rows: NamedEquipmentRow[], now: Date, wording: AlertWording): Alert[] {
  return rows.flatMap((row) => {
    const expiresOn = row.item?.registrationExpiresOn ?? null;
    const state = expiryState(expiresOn, now);
    if (row.retired || !expiresOn || !state || state === 'valid') return [];
    return [{
      key: `registration:${row.key}`,
      kind: 'registration',
      level: state === 'expired' ? 'warning' : 'caution',
      name: row.name,
      equipment: row.type,
      text: [row.item?.registration, expiryText(state, expiresOn, wording)].filter(Boolean).join(' · '),
    } satisfies Alert];
  });
}

export function licenseAlerts(pilots: PilotListEntry[], now: Date, wording: AlertWording): Alert[] {
  return pilots.flatMap((pilot) => {
    const { expiresOn } = pilot.credentials;
    const state = expiryState(expiresOn, now);
    if (!expiresOn || !state || state === 'valid') return [];
    return [{
      key: `license:${pilot.id}`,
      kind: 'license',
      level: state === 'expired' ? 'warning' : 'caution',
      name: pilotLabel(pilot),
      equipment: null,
      text: expiryText(state, expiresOn, wording),
    } satisfies Alert];
  });
}
