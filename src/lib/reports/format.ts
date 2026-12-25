import type { TFunction } from 'i18next';
import {
  fmtNum, formatAltitude, formatDateDisplay, formatDateTime, formatDistance, formatDuration, formatSpeed,
  speedMultiplierFromMs, speedUnitLabel, type UnitPreferences,
} from '@/lib/utils';
import { REPORT_COLUMNS, type ReportColumn } from './definition';

type Value = string | number | null | undefined;

export interface FormatOptions {
  t: TFunction;
  locale: string;
  dateLocale: string;
  language: string;
  hour12: boolean;
  units: UnitPreferences;
}

export interface ReportFormat {
  label: (column: ReportColumn) => string;
  /** For people: the screen and print. */
  display: (column: ReportColumn, value: Value) => string;
  /** For spreadsheets: the unit is in the header, so numbers stay numbers. */
  csvLabel: (column: ReportColumn) => string;
  csvValue: (column: ReportColumn, value: Value) => string | number;
}

export const isTextColumn = (column: ReportColumn) =>
  ['text', 'month', 'date', 'dateTime', 'maintenanceState'].includes(REPORT_COLUMNS[column].kind);

const STATES = ['ok', 'soon', 'due'];

/** Report dates are already local to the flight; reading them as UTC keeps them as they are. */
const asUtc = (local: string) => new Date(`${local}Z`);

export function reportFormat({ t, locale, dateLocale, language, hour12, units }: FormatOptions): ReportFormat {
  const label = (column: ReportColumn) => t(REPORT_COLUMNS[column].label);
  const state = (value: number) => t(`equipment.${STATES[value]}`);

  const displayNumber = (column: ReportColumn, value: number): string => {
    switch (REPORT_COLUMNS[column].kind) {
      case 'duration': return formatDuration(value);
      case 'hours': return formatDuration(value * 3600);
      case 'distance': return formatDistance(value, units.distance, locale);
      case 'altitude': return formatAltitude(value, units.altitude, locale);
      case 'speed': return formatSpeed(value, units.speed, locale);
      case 'maintenanceState': return state(value);
      default: return fmtNum(value, 0, locale);
    }
  };
  const displayText = (column: ReportColumn, value: string): string => {
    const { kind } = REPORT_COLUMNS[column];
    if (kind === 'month' && /^\d{4}-\d{2}$/.test(value)) {
      return asUtc(`${value}-01T00:00`).toLocaleDateString(language, { year: 'numeric', month: 'long', timeZone: 'UTC' });
    }
    if (kind === 'date') return formatDateDisplay(asUtc(`${value}T00:00`), dateLocale, language, 'UTC');
    if (kind === 'dateTime') return formatDateTime(`${value}Z`, dateLocale, language, hour12, 'UTC');
    return value;
  };

  const unit = (column: ReportColumn): string => {
    switch (REPORT_COLUMNS[column].kind) {
      case 'duration':
      case 'hours': return 'h';
      case 'distance': return units.distance === 'imperial' ? 'mi' : 'km';
      case 'altitude': return units.altitude === 'imperial' ? 'ft' : 'm';
      case 'speed': return speedUnitLabel(units.speed);
      default: return '';
    }
  };
  const csvNumber = (column: ReportColumn, value: number): string | number => {
    const rounded = (amount: number, digits: number) => Number(amount.toFixed(digits));
    switch (REPORT_COLUMNS[column].kind) {
      case 'duration': return rounded(value / 3600, 3);
      case 'hours': return rounded(value, 3);
      case 'distance': return rounded(value / (units.distance === 'imperial' ? 1609.344 : 1000), 3);
      case 'altitude': return rounded(value * (units.altitude === 'imperial' ? 3.28084 : 1), 1);
      case 'speed': return rounded(value * speedMultiplierFromMs(units.speed), 1);
      case 'maintenanceState': return state(value);
      default: return value;
    }
  };

  return {
    label,
    display: (column, value) => {
      if (value === null || value === undefined || value === '') return '—';
      return typeof value === 'number' ? displayNumber(column, value) : displayText(column, value);
    },
    csvLabel: (column) => (unit(column) ? `${label(column)} (${unit(column)})` : label(column)),
    csvValue: (column, value) => {
      if (value === null || value === undefined) return '';
      if (typeof value === 'number') return csvNumber(column, value);
      return REPORT_COLUMNS[column].kind === 'dateTime' ? value.replace('T', ' ') : value;
    },
  };
}
