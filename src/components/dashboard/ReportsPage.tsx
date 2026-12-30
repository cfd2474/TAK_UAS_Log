import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import appLogo from '@/assets/icon-small.png?inline';
import { Dialog } from '@/components/ui/Dialog';
import { sortRows, SortableTable, type TableColumn } from '@/components/ui/SortableTable';
import { downloadFile, listPilots } from '@/lib/api';
import { CREW_ROLE_LABEL } from '@/lib/crew';
import { authorityLabel } from '@/lib/authority';
import { missionLabel } from '@/lib/mission';
import { serviceName } from '@/lib/maintenance';
import { RISK_FILTER_LABEL, RISK_LEVEL_LABEL } from '@/lib/risk';
import { agencyKey, NO_PILOT, pilotLabel, type FilterOption } from '@/lib/pilots';
import type { NamedEquipmentRow } from '@/lib/equipment';
import { buildReport, type ReportRow } from '@/lib/reports/buildReport';
import {
  deleteCustomReport, loadCustomReports, newReportId, saveCustomReport, type CustomReport,
} from '@/lib/reports/customReports';
import {
  filtersFor, hasPeriod, type ReportColumn, type ReportFilters, type ReportPeriod, type ReportSort,
} from '@/lib/reports/definition';
import { printHtml, reportCsv, reportHtml, totalCell } from '@/lib/reports/exportReport';
import { isTextColumn, reportFormat } from '@/lib/reports/format';
import { toDay, type DayRange } from '@/lib/reports/period';
import { STANDARD_REPORTS, type StandardReport } from '@/lib/reports/standardReports';
import { formatDateDisplay, type UnitPreferences } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { Flight, Pilot } from '@/types';
import { PeriodPicker } from './PeriodPicker';
import { FILTER_LABEL, ReportEditor } from './ReportEditor';
import { useDefects } from './useDefects';
import { useEquipmentRows } from './useEquipmentRows';

const TYPE_NAME = { aircraft: 'equipment.aircraft', battery: 'reports.battery', payload: 'reports.payload', controller: 'flightList.controller' } as const;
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

/** The profile's saved reports; loads again when the profile changes. */
function useCustomReports() {
  const profile = useFlightStore((state) => state.activeProfile);
  const [reports, setReports] = useState<CustomReport[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setReports([]);
    loadCustomReports().then(
      (list) => { if (active) { setReports(list); setFailed(false); } },
      (error) => { console.warn('Failed to load the saved reports:', error); if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [profile]);
  return { reports, setReports, failed };
}

/** What can be chosen in the filters of a report. */
function useFilterOptions(pilots: Pilot[], equipment: NamedEquipmentRow[]): Record<keyof ReportFilters, FilterOption[]> {
  const { t } = useTranslation();
  const getDisplaySerial = useFlightStore((state) => state.getDisplaySerial);
  return useMemo(() => {
    const sorted = (options: FilterOption[]) => options.sort((a, b) => a.label.localeCompare(b.label));
    const agencies = new Map([...equipment, ...pilots].map((item) => [agencyKey(item), item.agency || t('pilots.noAgency')]));
    const noPilot = { value: NO_PILOT, label: t('pilots.noPilot') };
    return {
      agencies: [...sorted(Array.from(agencies, ([value, label]) => ({ value, label }))), noPilot],
      pilots: [...sorted(pilots.map((pilot) => ({ value: pilot.id, label: pilotLabel(pilot) }))), noPilot],
      aircraft: sorted(equipment.filter((row) => row.type === 'aircraft').map((row) => ({
        value: row.key, label: row.item ? `${row.name} · ${getDisplaySerial(row.item.serial)}` : row.name,
      }))),
    };
  }, [pilots, equipment, getDisplaySerial, t]);
}

/** Run a report for a period, sort it, export it, and save reports of one's own. Uses all flights, whatever the sidebar filters. */
export function ReportsPage({ flights, unitPrefs }: { flights: Flight[]; unitPrefs: UnitPreferences }) {
  const { t } = useTranslation();
  const locale = useFlightStore((state) => state.locale);
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const language = useFlightStore((state) => state.appLanguage);
  const hour12 = useFlightStore((state) => state.timeFormat) !== '24h';
  const hideSerialNumbers = useFlightStore((state) => state.hideSerialNumbers);
  const getDisplaySerial = useFlightStore((state) => state.getDisplaySerial);
  const maintenance = useFlightStore((state) => state.maintenanceLogs);
  const services = useFlightStore((state) => state.maintenanceServices);
  const maintenanceStatus = useFlightStore((state) => state.maintenanceLogsStatus);
  const { rows: equipment, items, failed: equipmentFailed, componentLabel } = useEquipmentRows(flights);
  const { defects, failed: defectsFailed } = useDefects(flights);
  const { pilots, failed: pilotsFailed } = usePilots(flights);
  const [reportId, setReportId] = useState(STANDARD_REPORTS[0].id);
  // What was changed on screen, by report, so going back to a report finds it as it was left.
  const [periods, setPeriods] = useState<Record<string, ReportPeriod>>({});
  const [sorts, setSorts] = useState<Record<string, ReportSort>>({});

  const { reports: customReports, setReports: setCustomReports, failed: customFailed } = useCustomReports();
  const options = useFilterOptions(pilots, equipment);
  const [editing, setEditing] = useState<{ report: CustomReport; title: string } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const report: StandardReport | CustomReport = [...customReports, ...STANDARD_REPORTS].find(({ id }) => id === reportId) ?? STANDARD_REPORTS[0];
  const custom = 'name' in report ? report : null;
  const period = periods[report.id] ?? report.period;
  const sort = sorts[report.id] ?? report.sort;
  const titleOf = useCallback((item: StandardReport | CustomReport) => ('name' in item ? item.name : t(item.title)), [t]);
  const title = titleOf(report);

  const result = useMemo(() => buildReport({ grouping: report.grouping, filters: report.filters, columns: report.columns, period }, {
    flights, pilots, equipment, maintenance, defects: defects ?? [], displaySerial: getDisplaySerial,
    text: {
      noPilot: t('pilots.noPilot'), noAgency: t('pilots.noAgency'), noDate: t('reports.noDate'),
      noMission: t('mission.none'), crewRole: (role) => t(CREW_ROLE_LABEL[role]),
      riskGroup: (key) => t(RISK_FILTER_LABEL.find(([value]) => value === key)![1]),
      noAuthority: t('mission.notSet'), authority: (authority) => authorityLabel(authority, t),
      mission: (mission) => missionLabel(mission, t), riskLevel: (level) => t(RISK_LEVEL_LABEL[level]),
      service: (service) => serviceName(service, services) || t('services.general'),
      type: (type, component) => componentLabel(component) || t(TYPE_NAME[type]),
    },
  }, new Date()),
  // getDisplaySerial reads hideSerialNumbers.
  [report, period, flights, pilots, equipment, maintenance, defects, services, getDisplaySerial, hideSerialNumbers, componentLabel, t]);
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
  const filterLines = filtersFor(report.grouping).filter((key) => report.filters[key].length > 0).map((key) =>
    `${t(FILTER_LABEL[key])}: ${report.filters[key].map((value) => options[key].find((option) => option.value === value)?.label ?? '?').join(', ')}`);
  const download = () => {
    const name = [custom ? custom.name.replace(/[^\p{L}\p{N}]+/gu, '_') : report.id, range.from, range.to].filter(Boolean).join('_');
    // The mark makes Excel read accented names correctly.
    downloadFile(`report_${name}${range.from || range.to ? '' : `_${today}`}.csv`, `\uFEFF${reportCsv(table(), format)}`, 'text/csv');
  };
  const print = () => printHtml(reportHtml(table(), format, {
    details: [
      ...(hasPeriod(report.grouping) ? [`${t('reports.period')}: ${rangeText(range, day, t('reports.allTime'))}`] : []),
      ...filterLines,
      `${t('report.generated')} ${day(today)}`,
    ],
    total: t('pilots.total'), empty: t('reports.empty'), language,
  }, appLogo), `${title} ${range.from ?? today}`);

  const loadingFailed = equipmentFailed || pilotsFailed || maintenanceStatus === 'error'
    || (report.grouping === 'defect' && defectsFailed);
  // An export must not leave out what is still loading.
  const ready = !loadingFailed && items !== null && maintenanceStatus === 'ready' && (report.grouping !== 'defect' || defects !== null);
  const button = 'px-2 py-1 text-xs rounded border border-gray-600 text-gray-300 hover:text-white transition-colors disabled:opacity-50';
  const select = (id: string) => { setReportId(id); setDeletingId(null); setError(''); };
  // Copies and edits start from what is on screen, including the period and order.
  const edit = (id: string, name: string, dialogTitle: string) => setEditing({
    report: { id, name, grouping: report.grouping, columns: report.columns, filters: report.filters, period, sort }, title: dialogTitle,
  });
  const without = <T,>(all: Record<string, T>, id: string) => Object.fromEntries(Object.entries(all).filter(([key]) => key !== id));
  const save = async (next: CustomReport) => {
    setCustomReports(await saveCustomReport(next));
    // What was changed on screen is part of the report now.
    setPeriods((all) => without(all, next.id));
    setSorts((all) => without(all, next.id));
    setEditing(null);
    select(next.id);
  };
  const remove = async (id: string) => {
    if (deletingId !== id) return setDeletingId(id);
    setDeletingId(null);
    try {
      setCustomReports(await deleteCustomReport(id));
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };
  const chips = (reports: (StandardReport | CustomReport)[]) => reports.map((item) => (
    <button
      key={item.id}
      type="button"
      aria-pressed={item.id === report.id}
      onClick={() => select(item.id)}
      className={`max-w-full truncate ${item.id === report.id ? 'px-2 py-1 text-xs rounded border border-drone-primary bg-drone-primary/20 text-white' : button}`}
    >
      {titleOf(item)}
    </button>
  ));
  const link = 'text-xs text-drone-primary hover:underline';
  const setPeriod = (next: ReportPeriod) => setPeriods((all) => ({ ...all, [report.id]: next }));

  return (
    <div className="w-full min-w-0 px-4 pt-4 pb-24">
      <div className="card p-4">
        <h2 className="text-base font-semibold text-white mb-2">{t('reports.title')}</h2>
        <h3 className="text-xs text-gray-400 mb-1">{t('reports.standard')}</h3>
        <div className="flex flex-wrap gap-2 mb-3">{chips(STANDARD_REPORTS)}</div>
        <h3 className="text-xs text-gray-400 mb-1" title={t('reports.savedNote')}>{t('reports.saved')}</h3>
        <div className="flex flex-wrap items-center gap-2 mb-4">
          {chips(customReports)}
          {customFailed
            ? <p role="alert" className="text-xs text-red-400">{t('reports.savedLoadFailed')}</p>
            : (
              <button
                type="button"
                className={link}
                onClick={() => setEditing({ report: { ...STANDARD_REPORTS[0], id: newReportId(), name: '' }, title: t('reports.new') })}
              >
                + {t('reports.new')}
              </button>
            )}
        </div>
        <div className="flex flex-wrap items-center gap-3 mb-3 border-t border-gray-700 pt-3">
          <h3 className="text-sm font-semibold text-white break-words min-w-0">{title}</h3>
          {custom ? (
            <>
              <button type="button" className={link} onClick={() => edit(custom.id, custom.name, t('reports.edit'))}>{t('pilots.editAction')}</button>
              <button type="button" className={link} onClick={() => edit(newReportId(), t('reports.copyName', { name: title }), t('reports.new'))}>{t('reports.copy')}</button>
              <button type="button" className="text-xs text-red-400 hover:underline" onClick={() => void remove(custom.id)}>
                {t(deletingId === custom.id ? 'pilots.confirmDelete' : 'pilots.delete')}
              </button>
            </>
          ) : !customFailed && (
            <button type="button" className={link} title={t('reports.modifyNote')} onClick={() => edit(newReportId(), t('reports.copyName', { name: title }), t('reports.modify'))}>
              {t('reports.modify')}
            </button>
          )}
        </div>
        {error && <p role="alert" className="mb-3 text-xs text-red-400">{error}</p>}
        <div className="flex flex-wrap items-end gap-3 mb-3">
          {hasPeriod(report.grouping) && <PeriodPicker period={period} onChange={setPeriod} />}
          <span className="flex-1" />
          <button type="button" className={button} disabled={!ready || rows.length === 0} onClick={download}>{t('pilots.download')}</button>
          <button type="button" className={button} disabled={!ready || rows.length === 0} onClick={print}>{t('reports.print')}</button>
        </div>
        <p className="text-xs text-gray-500 mb-3">
          {t(report.grouping === 'maintenanceStatus' ? 'reports.statusNote' : 'reports.scope')}
          {(report.grouping === 'battery' || report.grouping === 'payload') && ` ${t('reports.sharedFlights')}`}
          {report.grouping === 'crew' && ` ${t('reports.crewNote')}`}
        </p>
        {filterLines.length > 0 && <p className="text-xs text-gray-300 mb-3">{filterLines.join(' · ')}</p>}
        {loadingFailed && <p role="alert" className="mb-3 text-xs text-red-400">{t('reports.loadFailed')}</p>}
        {rows.length > 0 ? (
          <SortableTable
            label={title} columns={columns} rows={rows} rowKey={(row) => row.key} isInactive={isLast} footer={footer}
            sort={sort} onSort={(next) => setSorts((all) => ({ ...all, [report.id]: { ...next, key: next.key as ReportColumn } }))}
          />
        ) : ready && <p className="text-sm text-gray-400">{t('reports.empty')}</p>}
      </div>
      {editing && (
        <Dialog title={editing.title} width="max-w-lg" onClose={() => setEditing(null)}>
          <ReportEditor report={editing.report} options={options} onSubmit={save} onCancel={() => setEditing(null)} />
        </Dialog>
      )}
    </div>
  );
}

function rangeText({ from, to }: DayRange, day: (value: string) => string, allTime: string): string {
  if (!from && !to) return allTime;
  return `${from ? day(from) : '…'} – ${to ? day(to) : '…'}`;
}
