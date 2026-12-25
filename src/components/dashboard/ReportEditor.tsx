import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { FilterOption } from '@/lib/pilots';
import type { CustomReport } from '@/lib/reports/customReports';
import {
  columnsFor, filtersFor, hasPeriod, REPORT_COLUMNS, REPORT_GROUPINGS,
  type ReportColumn, type ReportFilters, type ReportGrouping,
} from '@/lib/reports/definition';
import { isTextColumn } from '@/lib/reports/format';
import { STANDARD_REPORTS } from '@/lib/reports/standardReports';
import { PeriodPicker } from './PeriodPicker';
import { pilotInputClass } from './PilotForm';

export const FILTER_LABEL: Record<keyof ReportFilters, string> = {
  agencies: 'pilots.agency', pilots: 'pilots.pilot', aircraft: 'equipment.aircraft',
};

/** The ready-made report of a type gives new reports their name and columns. There is one for each. */
const standardOf = (grouping: ReportGrouping) => STANDARD_REPORTS.find((report) => report.grouping === grouping)!;

interface ReportEditorProps {
  report: CustomReport;
  options: Record<keyof ReportFilters, FilterOption[]>;
  /** Shows the error when it rejects. */
  onSubmit: (report: CustomReport) => Promise<void>;
  onCancel: () => void;
}

/** Name, type, period, columns and filters of a saved report. */
export function ReportEditor({ report, options, onSubmit, onCancel }: ReportEditorProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(report);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const change = (values: Partial<CustomReport>) => setDraft((value) => ({ ...value, ...values }));

  const { columns, grouping } = draft;
  const unused = columnsFor(grouping).filter((column) => !columns.includes(column));
  const toggle = (column: ReportColumn) =>
    change({ columns: columns.includes(column) ? columns.filter((item) => item !== column) : [...columns, column] });
  const move = (index: number, step: -1 | 1) => {
    const next = [...columns];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    change({ columns: next });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (busy) return;
    const name = draft.name.trim();
    if (!name || columns.length === 0) {
      setError(t(name ? 'reports.columnsRequired' : 'reports.nameRequired'));
      return;
    }
    // Filters of another type of report would apply without being visible.
    const used = filtersFor(grouping);
    const filters = Object.fromEntries(Object.entries(draft.filters)
      .map(([key, values]) => [key, used.includes(key as keyof ReportFilters) ? values : []])) as unknown as ReportFilters;
    const sort = columns.includes(draft.sort.key) ? draft.sort : { key: columns[0], descending: !isTextColumn(columns[0]) };
    setBusy(true);
    setError('');
    try {
      await onSubmit({ ...draft, name, filters, sort });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setBusy(false);
    }
  };
  const arrow = 'px-1.5 text-gray-400 hover:text-white disabled:opacity-30';
  const columnRow = (column: ReportColumn, index: number | null) => {
    const label = t(REPORT_COLUMNS[column].label);
    return (
      <li key={column} className="flex items-center">
        <label className="flex-1 flex items-center gap-2 py-0.5 text-xs text-gray-300">
          <input type="checkbox" checked={index !== null} onChange={() => toggle(column)} />
          {label}
        </label>
        {index !== null && (
          <>
            <button type="button" className={arrow} aria-label={`${t('reports.moveUp')}: ${label}`} title={t('reports.moveUp')} disabled={index === 0} onClick={() => move(index, -1)}>↑</button>
            <button type="button" className={arrow} aria-label={`${t('reports.moveDown')}: ${label}`} title={t('reports.moveDown')} disabled={index === columns.length - 1} onClick={() => move(index, 1)}>↓</button>
          </>
        )}
      </li>
    );
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3 min-h-0">
      <div className="flex flex-col gap-3 min-h-0 overflow-y-auto p-1 -m-1">
        <label className="block text-xs text-gray-400">
          {t('equipment.name')}
          <input type="text" value={draft.name} autoFocus maxLength={100} onChange={(event) => change({ name: event.target.value })} className={`${pilotInputClass} mt-1`} />
        </label>
        <label className="block text-xs text-gray-400">
          {t('reports.kind')}
          <select
            value={grouping}
            onChange={(event) => {
              const next = standardOf(event.target.value as ReportGrouping);
              change({ grouping: next.grouping, columns: next.columns, sort: next.sort });
            }}
            className={`${pilotInputClass} mt-1`}
          >
            {REPORT_GROUPINGS.map((option) => <option key={option} value={option}>{t(standardOf(option).title)}</option>)}
          </select>
        </label>
        {hasPeriod(grouping) && (
          <div className="flex flex-wrap items-end gap-3">
            <PeriodPicker period={draft.period} onChange={(period) => change({ period })} />
          </div>
        )}
        <fieldset>
          <legend className="text-xs text-gray-400 mb-1">{t('reports.columns')}</legend>
          <ul className="border border-gray-700 rounded-lg px-3 py-1.5">
            {columns.map((column, index) => columnRow(column, index))}
            {unused.map((column) => columnRow(column, null))}
          </ul>
        </fieldset>
        <div>
          <p className="text-xs text-gray-400">{t('reports.filters')}</p>
          <p className="text-xs text-gray-500">{t('reports.filtersNote')}</p>
        </div>
        {filtersFor(grouping).map((key) => (
          <FilterChecklist
            key={key}
            label={t(FILTER_LABEL[key])}
            options={options[key]}
            selected={draft.filters[key]}
            onChange={(values) => change({ filters: { ...draft.filters, [key]: values } })}
          />
        ))}
      </div>
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      <div className="flex items-center justify-end gap-3">
        <button type="button" onClick={onCancel} className="px-3 py-1.5 text-sm text-gray-300 hover:text-white">{t('flightList.cancel')}</button>
        <button type="submit" disabled={busy} className="px-3 py-1.5 text-sm bg-drone-primary text-white rounded-lg hover:bg-drone-primary/80 disabled:opacity-50">
          {t('pilots.save')}
        </button>
      </div>
    </form>
  );
}

interface FilterChecklistProps {
  label: string;
  options: FilterOption[];
  selected: string[];
  onChange: (selected: string[]) => void;
}

function FilterChecklist({ label, options, selected, onChange }: FilterChecklistProps) {
  // Keep a choice visible when its pilot or aircraft is gone, so it can be removed.
  const missing = selected.filter((value) => !options.some((option) => option.value === value));
  const shown = [...options, ...missing.map((value) => ({ value, label: '?' }))];
  if (shown.length === 0) return null;
  return (
    <fieldset>
      <legend className="text-xs text-gray-400 mb-1">{label}</legend>
      <div className="border border-gray-700 rounded-lg px-3 py-1.5 max-h-32 overflow-y-auto">
        {shown.map((option) => (
          <label key={option.value} className="flex items-center gap-2 py-0.5 text-xs text-gray-300">
            <input
              type="checkbox"
              checked={selected.includes(option.value)}
              onChange={(event) => onChange(event.target.checked
                ? [...selected, option.value]
                : selected.filter((value) => value !== option.value))}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
