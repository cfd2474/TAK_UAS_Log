import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import appLogo from '@/assets/icon-small.png?inline';
import { Select } from '@/components/ui/Select';
import { sortRows, SortableTable, type TableColumn } from '@/components/ui/SortableTable';
import { downloadFile, listPilots } from '@/lib/api';
import { buildReport, type ReportRow } from '@/lib/reports/buildReport';
import { hasPeriod, type PeriodPreset, type ReportColumn, type ReportPeriod, type ReportSort } from '@/lib/reports/definition';
import { printHtml, reportCsv, reportHtml, totalCell } from '@/lib/reports/exportReport';
import { isTextColumn, reportFormat } from '@/lib/reports/format';
import { toDay, type DayRange } from '@/lib/reports/period';
import { STANDARD_REPORTS } from '@/lib/reports/standardReports';
import { formatDateDisplay, type UnitPreferences } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { Flight, Pilot } from '@/types';
import { pilotInputClass } from './PilotForm';
import { useEquipmentRows } from './useEquipmentRows';

const PERIODS: Record<PeriodPreset | 'custom', string> = {
  thisMonth: 'reports.thisMonth', lastMonth: 'reports.lastMonth', last12Months: 'reports.last12Months',
  thisYear: 'reports.thisYear', lastYear: 'reports.lastYear', all: 'reports.allTime', custom: 'reports.customPeriod',
};
const TYPE_NAME = { aircraft: 'equipment.aircraft', battery: 'reports.battery', payload: 'reports.payload' } as const;
const isLast = (row: ReportRow) => row.last ?? false;

/** Registered pilots; loads again whenever the flights change. */
function usePilots(flights: Flight[]) {
  const [pilots, setPilots] = useState<Pilot[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    listPilots().then(
      (list) => { if (active) { setPilots(list); setFailed(false); } },
      (error) => { console.warn('Failed to load the pilots:', error); if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [flights]);
  return { pilots, failed };
}

/** Run a report for a period, sort it and export it. Uses all flights, whatever the sidebar filters. */
export function ReportsPage({ flights, unitPrefs }: { flights: Flight[]; unitPrefs: UnitPreferences }) {
  const { t } = useTranslation();
  const locale = useFlightStore((state) => state.locale);
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const language = useFlightStore((state) => state.appLanguage);
  const hour12 = useFlightStore((state) => state.timeFormat) !== '24h';
  const hideSerialNumbers = useFlightStore((state) => state.hideSerialNumbers);
  const getDisplaySerial = useFlightStore((state) => state.getDisplaySerial);
  const maintenance = useFlightStore((state) => state.maintenanceLogs);
  const maintenanceStatus = useFlightStore((state) => state.maintenanceLogsStatus);
  const { rows: equipment, items, failed: equipmentFailed, componentLabel } = useEquipmentRows(flights);
  const { pilots, failed: pilotsFailed } = usePilots(flights);
  const [reportId, setReportId] = useState(STANDARD_REPORTS[0].id);
  // What was changed on screen, by report, so going back to a report finds it as it was left.
  const [periods, setPeriods] = useState<Record<string, ReportPeriod>>({});
  const [sorts, setSorts] = useState<Record<string, ReportSort>>({});

  const report = STANDARD_REPORTS.find(({ id }) => id === reportId) ?? STANDARD_REPORTS[0];
  const period = periods[report.id] ?? report.period;
  const sort = sorts[report.id] ?? report.sort;
  const title = t(report.title);

  const result = useMemo(() => buildReport({ grouping: report.grouping, period }, {
    flights, pilots, equipment, maintenance, displaySerial: getDisplaySerial,
    text: {
      noPilot: t('pilots.noPilot'), noAgency: t('pilots.noAgency'), noDate: t('reports.noDate'),
      type: (type, component) => componentLabel(component) || t(TYPE_NAME[type]),
    },
  }, new Date()),
  // getDisplaySerial reads hideSerialNumbers.
  [report, period, flights, pilots, equipment, maintenance, getDisplaySerial, hideSerialNumbers, componentLabel, t]);
  const format = useMemo(
    () => reportFormat({ t, locale, dateLocale, language, hour12, units: unitPrefs }),
    [t, locale, dateLocale, language, hour12, unitPrefs],
  );
  const columns = useMemo(() => report.columns.map((column): TableColumn<ReportRow> => ({
    key: column, label: format.label(column), text: isTextColumn(column),
    value: (row) => row.cells[column] || (row.cells[column] === 0 ? 0 : null),
    render: (row) => format.display(column, row.cells[column]),
  })), [report, format]);

  const { rows, total, range } = result;
  const footer = total && rows.length > 0
    ? report.columns.map((column, index) => totalCell(column, index, total, format, t('pilots.total'))) : undefined;
  const day = (value: string) => formatDateDisplay(new Date(`${value}T00:00Z`), dateLocale, language, 'UTC');
  const table = () => ({ title, columns: report.columns, rows: sortRows(columns, rows, sort, isLast), total });
  const today = toDay(new Date());
  const download = () => {
    const name = [report.id, range.from, range.to].filter(Boolean).join('_');
    // The mark makes Excel read accented names correctly.
    downloadFile(`report_${name}${range.from || range.to ? '' : `_${today}`}.csv`, `\uFEFF${reportCsv(table(), format)}`, 'text/csv');
  };
  const print = () => printHtml(reportHtml(table(), format, {
    details: [
      ...(hasPeriod(report.grouping) ? [`${t('reports.period')}: ${rangeText(range, day, t('reports.allTime'))}`] : []),
      `${t('report.generated')} ${day(today)}`,
    ],
    total: t('pilots.total'), empty: t('reports.empty'), language,
  }, appLogo), `${title} ${range.from ?? today}`);

  const loadingFailed = equipmentFailed || pilotsFailed || maintenanceStatus === 'error';
  // An export must not leave out what is still loading.
  const ready = !loadingFailed && items !== null && maintenanceStatus === 'ready';
  const button = 'px-2 py-1 text-xs rounded border border-gray-600 text-gray-300 hover:text-white transition-colors disabled:opacity-50';
  const setPeriod = (next: ReportPeriod) => setPeriods((all) => ({ ...all, [report.id]: next }));

  return (
    <div className="w-full min-w-0 px-4 pt-4 pb-24">
      <div className="card p-4">
        <h2 className="text-base font-semibold text-white mb-2">{t('reports.title')}</h2>
        <div className="flex flex-wrap gap-2 mb-4">
          {STANDARD_REPORTS.map(({ id, title: name }) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === report.id}
              onClick={() => setReportId(id)}
              className={id === report.id ? 'px-2 py-1 text-xs rounded border border-drone-primary bg-drone-primary/20 text-white' : button}
            >
              {t(name)}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3 mb-3">
          {hasPeriod(report.grouping) && (
            <div className="w-44">
              <label htmlFor="report-period" className="block text-xs text-gray-400 mb-1">{t('reports.period')}</label>
              <Select
                id="report-period"
                value={period.preset}
                options={Object.entries(PERIODS).map(([value, label]) => ({ value, label: t(label) }))}
                listMaxHeight="max-h-64"
                onChange={(preset) => setPeriod(preset === 'custom'
                  // Start from the days shown now.
                  ? { preset, from: range.from ?? '', to: range.to ?? '' }
                  : { preset: preset as PeriodPreset })}
              />
            </div>
          )}
          {hasPeriod(report.grouping) && period.preset === 'custom' && (['from', 'to'] as const).map((side) => (
            <label key={side} className="block text-xs text-gray-400">
              <span className="block mb-1">{t(`reports.${side}`)}</span>
              <input
                type="date"
                className={pilotInputClass}
                value={period[side]}
                min={side === 'to' ? period.from || undefined : undefined}
                max={side === 'from' ? period.to || undefined : undefined}
                onChange={(event) => setPeriod({ ...period, [side]: event.target.value })}
              />
            </label>
          ))}
          <span className="flex-1" />
          <button type="button" className={button} disabled={!ready || rows.length === 0} onClick={download}>{t('pilots.download')}</button>
          <button type="button" className={button} disabled={!ready || rows.length === 0} onClick={print}>{t('reports.print')}</button>
        </div>
        <p className="text-xs text-gray-500 mb-3">
          {t(report.grouping === 'maintenanceStatus' ? 'reports.statusNote' : 'reports.scope')}
          {(report.grouping === 'battery' || report.grouping === 'payload') && ` ${t('reports.sharedFlights')}`}
        </p>
        {loadingFailed && <p role="alert" className="mb-3 text-xs text-red-400">{t('reports.loadFailed')}</p>}
        {rows.length > 0 ? (
          <SortableTable
            label={title} columns={columns} rows={rows} rowKey={(row) => row.key} isInactive={isLast} footer={footer}
            sort={sort} onSort={(next) => setSorts((all) => ({ ...all, [report.id]: { ...next, key: next.key as ReportColumn } }))}
          />
        ) : ready && <p className="text-sm text-gray-400">{t('reports.empty')}</p>}
      </div>
    </div>
  );
}

function rangeText({ from, to }: DayRange, day: (value: string) => string, allTime: string): string {
  if (!from && !to) return allTime;
  return `${from ? day(from) : '…'} – ${to ? day(to) : '…'}`;
}
