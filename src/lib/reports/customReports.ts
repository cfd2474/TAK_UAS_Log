import { getSettingValue, setSettingValue } from '@/lib/api';
import {
  columnsFor, NO_FILTERS, PERIOD_PRESETS, REPORT_GROUPINGS,
  type ReportColumn, type ReportDefinition, type ReportFilters, type ReportGrouping, type ReportPeriod,
} from './definition';

export interface CustomReport extends ReportDefinition {
  name: string;
}

/** Saved with the profile, so everyone using it has the same reports and backups include them. */
const SETTING = 'custom_reports';

type Unknown = Record<string, unknown>;
const asObject = (value: unknown): Unknown => (typeof value === 'object' && value !== null ? value as Unknown : {});
const strings = (value: unknown): string[] =>
  (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);

function readPeriod(value: unknown): ReportPeriod {
  const { preset, from, to } = asObject(value);
  if (preset === 'custom') {
    const day = (text: unknown) => (typeof text === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '');
    return { preset, from: day(from), to: day(to) };
  }
  return { preset: PERIOD_PRESETS.find((known) => known === preset) ?? 'all' };
}

function readFilters(value: unknown): ReportFilters {
  const saved = asObject(value);
  const filters = { ...NO_FILTERS };
  for (const key of Object.keys(filters) as (keyof ReportFilters)[]) filters[key] = strings(saved[key]);
  return filters;
}

/** Null when it cannot be shown, for example because a newer version saved it. */
function readReport(value: unknown): CustomReport | null {
  const { id, name, grouping: savedGrouping, columns: savedColumns, sort: savedSort, period, filters } = asObject(value);
  const grouping: ReportGrouping | undefined = REPORT_GROUPINGS.find((known) => known === savedGrouping);
  if (typeof id !== 'string' || !id || typeof name !== 'string' || !grouping) return null;
  const allowed = columnsFor(grouping);
  const columns = Array.from(new Set(strings(savedColumns))).filter((column): column is ReportColumn => allowed.includes(column as ReportColumn));
  if (columns.length === 0) return null;
  const sort = asObject(savedSort);
  return {
    id, name, grouping, columns, period: readPeriod(period), filters: readFilters(filters),
    sort: { key: columns.find((column) => column === sort.key) ?? columns[0], descending: sort.descending === true },
  };
}

export function parseCustomReports(text: string | null): CustomReport[] {
  try {
    const saved: unknown = text ? JSON.parse(text) : [];
    return Array.isArray(saved) ? saved.flatMap((item) => readReport(item) ?? []) : [];
  } catch {
    return [];
  }
}

export async function loadCustomReports(): Promise<CustomReport[]> {
  return parseCustomReports(await getSettingValue(SETTING));
}

/** Starts from what is saved now, so a report someone else added meanwhile is kept. */
async function change(edit: (reports: CustomReport[]) => CustomReport[]): Promise<CustomReport[]> {
  const reports = edit(await loadCustomReports());
  await setSettingValue(SETTING, JSON.stringify(reports));
  return reports;
}

/** Add a report, or replace the one with the same id. Returns all saved reports. */
export function saveCustomReport(report: CustomReport): Promise<CustomReport[]> {
  return change((reports) => (reports.some(({ id }) => id === report.id)
    ? reports.map((saved) => (saved.id === report.id ? report : saved))
    : [...reports, report]));
}

export function deleteCustomReport(id: string): Promise<CustomReport[]> {
  return change((reports) => reports.filter((report) => report.id !== id));
}

/** Not crypto.randomUUID: browsers only offer that over HTTPS. */
export function newReportId(): string {
  return `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
