import type { TFunction } from 'i18next';
import { currentState, equipmentKey, isClosed } from '@/lib/defects';
import type { NamedEquipmentRow } from '@/lib/equipment';
import { aircraftSummary, alertText, batteryFindings, batterySummary, type HealthBySerial } from '@/lib/equipmentHealth';
import { daysSince } from '@/lib/maintenance';
import { expiryState, type ExpiryState } from '@/lib/pilotCurrency';
import { pilotLabel } from '@/lib/pilots';
import type { Defect, EquipmentType, PilotListEntry } from '@/types';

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
}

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
      text: [defect.title, t(`defects.${severity}`), t(`defects.${stage}`)].join(' · '),
    } satisfies Alert];
  });
}

/** One alert per service. Batteries maintained as a pair share theirs. */
export function maintenanceAlerts(rows: NamedEquipmentRow[], { t, locale }: AlertWording): Alert[] {
  const alerts = new Map<string, Alert>();
  const due = rows.filter((row) => !row.retired)
    .flatMap(({ type, members, name, maintenance }) => maintenance.map((status) => ({ type, members, name, ...status })));
  for (const { type, members, name, service: { id, name: service, limits }, progress, state } of due) {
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

/** The condition shown on the Equipment page, with what was found in the newest flight that led to it. */
export function healthAlerts(rows: NamedEquipmentRow[], health: HealthBySerial, { t, locale }: AlertWording): Alert[] {
  const found = ({ type, item }: NamedEquipmentRow) => {
    if (!item) return null;
    if (type === 'battery') {
      const records = health.battery.get(item.serial) ?? [];
      const { level } = batterySummary(records);
      const record = records.find(({ battery }) => battery.level === level);
      return { level, findings: record ? batteryFindings(record, t, locale) : [] };
    }
    if (type === 'aircraft') {
      const records = health.aircraft.get(item.serial) ?? [];
      const { level } = aircraftSummary(records);
      const record = records.find(({ aircraftLevel }) => aircraftLevel === level);
      return { level, findings: record?.aircraftAlerts.map(alertText) ?? [] };
    }
    return null;
  };
  return rows.flatMap((row) => {
    const result = row.retired ? null : found(row);
    if (result?.level !== 'caution' && result?.level !== 'warning') return [];
    return [{
      key: `health:${row.key}`, kind: 'health', level: result.level, name: row.name, equipment: row.type,
      text: result.findings.join(' · '),
    } satisfies Alert];
  });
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
