import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DatePickerPopover } from '@/components/ui/DatePickerPopover';
import type { EquipmentRow } from '@/lib/equipment';
import {
  daysSince, GENERAL_SERVICE, serviceName, usedShare, type MaintenanceThresholds, type ServiceStatus,
} from '@/lib/maintenance';
import { formatDateDisplay, formatDateNumeric, formatDateTime } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { MaintainedType } from '@/types';
import { MaintenanceBadge } from './MaintenanceBadge';
import { MaintenanceServices } from './MaintenanceServices';

const MAINTENANCE_COMMENT_LIMIT = 200;
const FIELDS = [
  { key: 'flights', label: 'overview.flightThreshold', min: '1', step: '1' },
  { key: 'airtime', label: 'overview.airtimeThreshold', min: '0.1', step: '0.1' },
  { key: 'days', label: 'overview.daysThreshold', min: '1', step: '1' },
] as const;

const surface = (isLight: boolean) => ({
  textPrimary: isLight ? 'text-gray-900' : 'text-white',
  textMuted: 'text-gray-500',
  textError: isLight ? 'text-red-700' : 'text-red-300',
  inputBg: isLight ? 'bg-gray-100 border-gray-300' : 'bg-gray-800 border-gray-600',
  progressBg: isLight ? 'bg-gray-200' : 'bg-gray-700/50',
});

export type MaintainedRow = EquipmentRow & { type: MaintainedType; name: string };

interface MaintenancePanelProps {
  type: MaintainedType;
  title: string;
  icon: React.ReactNode;
  searchLabel: string;
  emptyText: string;
  /** Items in use; both batteries of a pair are one row. */
  rows: MaintainedRow[];
  isLight: boolean;
}

/** Limits, search and items for one type of equipment. */
export function MaintenancePanel({ type, title, icon, searchLabel, emptyText, rows, isLight }: MaintenancePanelProps) {
  const { t } = useTranslation();
  const thresholds = useFlightStore((state) => state.maintenanceThresholds[type]);
  const allServices = useFlightStore((state) => state.maintenanceServices);
  const services = allServices.filter((service) => service.type === type);
  const [search, setSearch] = useState('');
  const { textPrimary, textMuted, inputBg } = surface(isLight);

  const used = ({ maintenance }: MaintainedRow) =>
    Math.max(...maintenance.map(({ progress, service }) => usedShare(progress, service.limits)));
  const shown = rows
    .filter((row) => row.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => used(b) - used(a));

  return (
    <div className={`p-4 rounded-lg border ${isLight ? 'bg-gray-50 border-gray-200' : 'bg-gray-800/30 border-gray-700/50'}`}>
      <div className="flex items-center gap-2 mb-4">
        {icon}
        <h4 className={`text-sm font-semibold ${textPrimary}`}>{title}</h4>
      </div>
      {services.length > 0 && <h5 className={`mb-2 text-xs font-semibold ${textPrimary}`}>{t('services.general')}</h5>}
      <ThresholdForm type={type} thresholds={thresholds} isLight={isLight} />
      <MaintenanceServices type={type} title={title} services={services} isLight={isLight} />
      <div className="relative mb-3">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`absolute left-2.5 top-1/2 -translate-y-1/2 ${textMuted}`}><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={searchLabel}
          aria-label={searchLabel}
          className={`w-full h-8 pl-8 pr-2 text-xs rounded-lg border focus:outline-none focus:ring-1 focus:ring-drone-primary ${inputBg} ${textPrimary}`}
        />
      </div>
      {shown.length > 0 ? (
        <div className="space-y-2 max-h-[400px] overflow-y-auto pr-1">
          {shown.map((row) => (
            <MaintenanceItem key={row.key} type={type} name={row.name} serials={row.members} statuses={row.maintenance} isLight={isLight} />
          ))}
        </div>
      ) : (
        <p className={`text-xs ${textMuted} text-center py-4`}>{search ? t('overview.noSearchResults') : emptyText}</p>
      )}
    </div>
  );
}

const asText = (thresholds: MaintenanceThresholds) => ({
  flights: String(thresholds.flights), airtime: String(thresholds.airtime), days: String(thresholds.days),
});

function ThresholdForm({ type, thresholds, isLight }: { type: MaintainedType; thresholds: MaintenanceThresholds; isLight: boolean }) {
  const { t } = useTranslation();
  const saveThresholds = useFlightStore((state) => state.saveMaintenanceThresholds);
  const [draft, setDraft] = useState(asText(thresholds));
  const [status, setStatus] = useState<'idle' | 'saving' | 'error'>('idle');
  const { textPrimary, textMuted, textError, inputBg } = surface(isLight);
  useEffect(() => setDraft(asText(thresholds)), [thresholds]);

  const apply = async (event: React.FormEvent) => {
    event.preventDefault();
    const typed = {
      flights: parseInt(draft.flights, 10), airtime: parseFloat(draft.airtime), days: parseInt(draft.days, 10),
    };
    const valid = (value: number, current: number) => (value > 0 ? value : current);
    setStatus('saving');
    try {
      await saveThresholds(type, {
        flights: valid(typed.flights, thresholds.flights),
        airtime: valid(typed.airtime, thresholds.airtime),
        days: valid(typed.days, thresholds.days),
      });
      setStatus('idle');
    } catch (error) {
      console.warn('Failed to save maintenance limits:', error);
      setStatus('error');
    }
  };

  return (
    <form onSubmit={apply} noValidate className="mb-4">
      <div className="grid grid-cols-3 gap-3 mb-3 items-end">
        {FIELDS.map(({ key, label, min, step }) => (
          <label key={key} className={`block text-xs ${textMuted}`}>
            {t(label)}
            <input
              type="number"
              value={draft[key]}
              min={min}
              step={step}
              onChange={(e) => setDraft((value) => ({ ...value, [key]: e.target.value }))}
              className={`mt-1.5 w-full h-8 px-2 text-xs rounded border ${inputBg} ${textPrimary} focus:outline-none focus:ring-1 focus:ring-drone-primary`}
            />
          </label>
        ))}
      </div>
      <button
        type="submit"
        disabled={status === 'saving'}
        className="w-full h-7 text-xs font-medium rounded bg-drone-primary/20 text-drone-primary hover:bg-drone-primary/30 transition-colors disabled:opacity-60"
      >
        {t('overview.applyThresholds')}
      </button>
      {status === 'error' && <p role="alert" className={`mt-2 text-xs ${textError}`}>{t('equipment.limitsError')}</p>}
    </form>
  );
}

const getProgressBarColor = (percent: number) => {
  if (percent >= 90) return '#ef4444'; // red
  if (percent >= 75) return '#b17c57'; // orange
  if (percent >= 60) return '#eab308'; // yellow
  return '#10b981'; // green
};

const getProgressTextColor = (percent: number) => {
  if (percent >= 90) return 'text-red-400';
  if (percent >= 75) return 'text-orange-400';
  if (percent >= 60) return 'text-yellow-400';
  return 'text-green-400';
};

interface MaintenanceItemProps {
  type: MaintainedType;
  name: string;
  /** Maintained together. */
  serials: string[];
  /** General maintenance first. */
  statuses: ServiceStatus[];
  isLight: boolean;
}

/** Use since the last maintenance; opens to record maintenance and see its history. */
function MaintenanceItem({ type, name, serials, statuses, isLight }: MaintenanceItemProps) {
  const { t } = useTranslation();
  const id = useId();
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);
  const timeFormat = useFlightStore((state) => state.timeFormat);
  const services = useFlightStore((state) => state.maintenanceServices);
  const maintenanceLogs = useFlightStore((state) => state.maintenanceLogs);
  const maintenanceLogsStatus = useFlightStore((state) => state.maintenanceLogsStatus);
  const addMaintenanceLog = useFlightStore((state) => state.addMaintenanceLog);
  const loadMaintenanceLogs = useFlightStore((state) => state.loadMaintenanceLogs);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [serviceId, setServiceId] = useState(GENERAL_SERVICE);
  const [comment, setComment] = useState('');
  /** Null means today. */
  const [pickedDate, setPickedDate] = useState<Date | null>(null);
  /** Where the open date picker goes; fixed, to escape the scrolling list. */
  const [datePickerAnchor, setDatePickerAnchor] = useState<{ top: number; left: number } | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'error'>('idle');

  const { textPrimary, textMuted, textError, inputBg } = surface(isLight);
  const date = pickedDate ?? new Date();
  const today = new Date();
  today.setHours(23, 59, 59, 999);
  const isSaving = saveState === 'saving';
  // The chosen service may have been deleted since.
  const { service, progress } = statuses.find((status) => status.service.id === serviceId) ?? statuses[0];
  const fmtDate = (value: Date) => formatDateDisplay(value, dateLocale, appLanguage);
  const history = isExpanded && isHistoryOpen
    ? maintenanceLogs.filter((log) => log.equipmentType === type && log.serials.some((serial) => serials.includes(serial)))
      .sort((a, b) => b.maintenanceDate.localeCompare(a.maintenanceDate) || b.recordedAt - a.recordedAt)
    : [];
  const showsService = statuses.length > 1 || history.some((log) => log.service);

  const pickDate = (value: Date | undefined) => {
    if (value) setPickedDate(value);
    setDatePickerAnchor(null);
  };
  const save = async () => {
    const cutoff = new Date(date);
    cutoff.setHours(23, 59, 59, 999);
    setSaveState('saving');
    try {
      await addMaintenanceLog({
        equipmentType: type,
        serials,
        maintenanceDate: formatDateNumeric(date, 'YYYY-MM-DD'),
        resetAt: cutoff.getTime(),
        comment: comment.trim() || null,
        service: service.id === GENERAL_SERVICE ? null : { id: service.id, name: service.name },
      });
      setPickedDate(null);
      setComment('');
      setSaveState('idle');
    } catch (error) {
      console.warn('Failed to save maintenance entry:', error);
      setSaveState('error');
    }
  };

  return (
    <div
      className={`rounded-lg transition-colors border ${isExpanded
        ? (isLight ? 'bg-gray-100 border-drone-primary/30' : 'bg-gray-700/30 border-drone-primary/30')
        : (isLight ? 'bg-gray-100/70 hover:bg-gray-100 border-transparent' : 'bg-gray-700/20 hover:bg-gray-700/30 border-transparent')
        }`}
    >
      <button
        type="button"
        onClick={() => setIsExpanded((open) => !open)}
        aria-expanded={isExpanded}
        aria-controls={isExpanded ? `${id}-actions` : undefined}
        className="w-full text-left p-3 focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-drone-primary group"
      >
        <div className="flex items-center gap-2 min-w-0 mb-2">
          <div className={`flex items-center justify-center w-5 h-5 rounded transition-colors ${isExpanded
            ? (isLight ? 'bg-drone-primary/15' : 'bg-drone-primary/20')
            : (isLight ? 'bg-gray-200 group-hover:bg-gray-300' : 'bg-gray-600/40 group-hover:bg-gray-600/60')
            }`}>
            <svg
              width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
              strokeLinecap="round" strokeLinejoin="round"
              className={`flex-shrink-0 transition-transform duration-200 ${isExpanded ? 'rotate-90' : ''} ${isExpanded ? 'text-drone-primary' : textMuted}`}
            >
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </div>
          <span className={`text-xs font-medium ${textPrimary} truncate`}>{name}</span>
          {statuses.length === 1 && <span className="text-[10px]"><MaintenanceBadge status={statuses[0]} /></span>}
        </div>
        {/* Progress bars (always visible) */}
        <div className="pl-[18px] space-y-2.5">
          {statuses.map((status) => (
            <div key={status.service.id}>
              {statuses.length > 1 && (
                <div className={`mb-1 flex items-center justify-between gap-2 text-[11px] ${textPrimary}`}>
                  <span className="truncate">{status.service.name || t('services.general')}</span>
                  <span className="text-[10px]"><MaintenanceBadge status={status} /></span>
                </div>
              )}
              <ServiceProgress status={status} isLight={isLight} />
            </div>
          ))}
        </div>
      </button>

      {isExpanded && (
        <div id={`${id}-actions`} className={`px-3 pb-3 pt-1 border-t ${isLight ? 'border-gray-200' : 'border-gray-600/30'}`}>
          {statuses.length > 1 && (
            <label className={`block mt-1 mb-1 text-xs ${textPrimary}`}>
              {t('services.service')}
              <select
                value={service.id}
                disabled={isSaving}
                onChange={(e) => setServiceId(e.target.value)}
                className={`mt-1 block w-full h-9 px-2 text-xs rounded-lg border focus:outline-none focus:ring-1 focus:ring-drone-primary disabled:opacity-60 ${inputBg} ${textPrimary}`}
              >
                {statuses.map(({ service: { id: value, name: label } }) => (
                  <option key={value} value={value}>{label || t('services.general')}</option>
                ))}
              </select>
            </label>
          )}
          <div className="flex flex-wrap items-center justify-between gap-x-3 mb-2">
            <span className={`text-[10px] ${textMuted}`}>
              {t('overview.lastMaintenance', { date: progress.lastReset ? fmtDate(progress.lastReset) : t('overview.never') })}
            </span>
            <button
              type="button"
              aria-expanded={isHistoryOpen}
              aria-controls={isHistoryOpen ? `${id}-history` : undefined}
              onClick={() => setIsHistoryOpen((open) => !open)}
              className="min-h-8 px-1 text-xs font-medium text-drone-primary rounded hover:underline focus-visible:outline-2 focus-visible:outline-drone-primary"
            >
              {t('overview.maintenanceHistory')}
            </button>
          </div>
          <div className="mb-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 mb-1 text-xs">
              <label htmlFor={`${id}-comment`} className={textPrimary}>
                {t('overview.maintenanceCommentOptional')}
              </label>
              <span id={`${id}-limit`} className="tabular-nums text-[var(--ui-muted)]">
                {t('overview.maintenanceCommentLength', { used: comment.length, limit: MAINTENANCE_COMMENT_LIMIT })}
              </span>
            </div>
            <textarea
              id={`${id}-comment`}
              aria-describedby={`${id}-limit`}
              rows={2}
              maxLength={MAINTENANCE_COMMENT_LIMIT}
              value={comment}
              disabled={isSaving}
              onChange={(e) => setComment(e.target.value)}
              className={`block w-full resize-y px-2 py-1.5 text-xs rounded-lg border focus:outline-none focus:ring-1 focus:ring-drone-primary disabled:opacity-60 ${inputBg} ${textPrimary}`}
            />
          </div>
          <div className="flex items-stretch gap-2">
            <div className="relative w-[40%]">
              <button
                type="button"
                disabled={isSaving}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setDatePickerAnchor((anchor) => (anchor ? null : { top: rect.top, left: rect.left }));
                }}
                className={`w-full h-full min-h-9 px-3 text-xs rounded-lg border flex items-center justify-between gap-2 focus:outline-none focus:ring-1 focus:ring-drone-primary disabled:opacity-60 ${isLight
                  ? 'bg-white border-gray-300 text-gray-900 hover:bg-gray-50'
                  : 'bg-drone-surface border-gray-600 text-gray-100 hover:bg-gray-700/30'
                  }`}
              >
                <span className="truncate text-[11px]">{fmtDate(date)}</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-shrink-0 opacity-60"><rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
              </button>
              <DatePickerPopover
                isOpen={!!datePickerAnchor}
                onClose={() => setDatePickerAnchor(null)}
                isLight={isLight}
                mode="single"
                selected={date}
                onSelect={pickDate}
                disabled={{ after: today }}
                defaultMonth={date}
                jumpMaxDate={today}
                onJumpDate={pickDate}
                style={datePickerAnchor ? {
                  top: Math.max(8, datePickerAnchor.top - 310),
                  left: datePickerAnchor.left,
                } : undefined}
              />
            </div>
            <button
              type="button"
              onClick={() => void save()}
              disabled={isSaving}
              className={`flex-1 min-w-0 min-h-9 px-2 py-1 text-xs leading-tight font-medium rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-drone-primary disabled:opacity-60 ${isLight
                ? 'border-green-500 text-green-600 hover:bg-green-50'
                : 'border-green-500/50 text-green-400 hover:bg-green-500/10'
                }`}
            >
              {isSaving ? t('overview.maintenanceSaving') : t('overview.maintenanceDone')}
            </button>
          </div>
          {saveState === 'error' && (
            <p role="alert" className={`mt-2 text-xs ${textError}`}>{t('overview.maintenanceSaveError')}</p>
          )}
          {isHistoryOpen && (
            <div id={`${id}-history`} className="mt-3 pt-2 border-t border-[var(--ui-border)]">
              {maintenanceLogsStatus === 'loading' && history.length === 0 && (
                <p role="status" className="py-1 text-xs text-[var(--ui-muted)]">{t('overview.maintenanceHistoryLoading')}</p>
              )}
              {maintenanceLogsStatus === 'error' && (
                <div className="flex flex-wrap items-center gap-x-2 text-xs">
                  <p role="alert" className={textError}>{t('overview.maintenanceHistoryError')}</p>
                  <button type="button" className="min-h-8 text-drone-primary underline" onClick={() => void loadMaintenanceLogs()}>
                    {t('flightDetails.retry')}
                  </button>
                </div>
              )}
              {maintenanceLogsStatus === 'ready' && history.length === 0 && (
                <p className="py-1 text-xs text-[var(--ui-muted)]">{t('overview.maintenanceHistoryEmpty')}</p>
              )}
              {history.length > 0 && (
                <table aria-label={t('overview.maintenanceHistory')} className="w-full table-fixed text-left text-xs">
                  <thead className="text-[var(--ui-muted)]">
                    <tr>
                      <th scope="col" className="w-[26%] pr-2 pb-1 font-medium wrap-anywhere">{t('overview.maintenanceDate')}</th>
                      <th scope="col" className="w-[30%] pr-2 pb-1 font-medium wrap-anywhere">{t('overview.maintenanceRecordedAt')}</th>
                      {showsService && <th scope="col" className="pr-2 pb-1 font-medium wrap-anywhere">{t('services.service')}</th>}
                      <th scope="col" className="pb-1 font-medium wrap-anywhere">{t('overview.maintenanceComment')}</th>
                    </tr>
                  </thead>
                  <tbody className={`align-top ${textPrimary}`}>
                    {history.map(log => {
                      const recordedAt = new Date(log.recordedAt).toISOString();
                      return (
                        <tr key={log.id} className="border-t border-[var(--ui-border)]">
                          <td className="py-2 pr-2 tabular-nums">
                            <time dateTime={log.maintenanceDate}>{fmtDate(new Date(`${log.maintenanceDate}T00:00:00`))}</time>
                          </td>
                          <td className="py-2 pr-2 tabular-nums">
                            <time dateTime={recordedAt}>{formatDateTime(recordedAt, dateLocale, appLanguage, timeFormat !== '24h')}</time>
                          </td>
                          {showsService && <td className="py-2 pr-2 wrap-anywhere">{serviceName(log.service, services) || t('services.general')}</td>}
                          <td className="py-2 whitespace-pre-wrap wrap-anywhere">{log.comment ?? '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** One bar for each limit of the service. */
function ServiceProgress({ status: { service: { limits }, progress }, isLight }: { status: ServiceStatus; isLight: boolean }) {
  const { t } = useTranslation();
  const { textMuted, progressBg } = surface(isLight);
  const days = daysSince(progress.countedFrom);
  const bars = [
    { label: t('overview.flights'), used: progress.flights, limit: limits.flights, text: String(progress.flights), unit: '' },
    { label: t('overview.airtime'), used: progress.airtime, limit: limits.airtime, text: progress.airtime.toFixed(1), unit: 'h' },
    { label: t('services.days'), used: days ?? 0, limit: limits.days, text: days === null ? '–' : String(days), unit: '' },
  ];
  return (
    <div className="grid grid-cols-3 items-end gap-3">
      {bars.map(({ label, used, limit, text, unit }) => {
        if (limit === null) return null;
        const percent = Math.min((used / limit) * 100, 100);
        return (
          <div key={label} className="min-w-0">
            <div className="flex flex-wrap justify-between gap-x-1 mb-1 text-[10px]">
              <span className={textMuted}>{label}</span>
              <span className={getProgressTextColor(percent)}>{text}/{limit}{unit}</span>
            </div>
            <div className={`relative h-1.5 ${progressBg} rounded-full overflow-hidden`}>
              <div
                className="absolute inset-y-0 left-0 rounded-full transition-all duration-300"
                style={{ width: `${percent}%`, backgroundColor: getProgressBarColor(percent) }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
