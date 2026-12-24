import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DatePickerPopover } from '@/components/ui/DatePickerPopover';
import {
  getBatteryGroupKey, getBatteryGroupMembers, getPairedBatteryDisplayName, useBatteryPairIndex,
} from '@/lib/batteryPairs';
import type { AircraftUsage, BatteryUsage } from '@/lib/equipment';
import { aircraftProgress, batteryProgress, daysSince, type MaintenanceResets } from '@/lib/maintenance';
import {
  formatDateDisplay as fmtDateDisplay, formatDateNumeric, formatDateTime, isDecommissioned, normalizeSerial,
} from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { Flight, MaintenanceLog } from '@/types';

interface MaintenanceSectionProps {
  aircraft: AircraftUsage[];
  batteries: BatteryUsage[];
  flights: Flight[];
  resets: MaintenanceResets;
  isLight: boolean;
}

const MAINTENANCE_COMMENT_LIMIT = 200;

/** Record maintenance, see its history and set when it is due. */
export function MaintenanceSection({ aircraft, batteries, flights, resets, isLight }: MaintenanceSectionProps) {
  const { t } = useTranslation();
  const batteryPairIndex = useBatteryPairIndex();
  const getBatteryDisplayName = useFlightStore((state) => state.getBatteryDisplayName);
  const getDroneDisplayName = useFlightStore((state) => state.getDroneDisplayName);
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);
  const timeFormat = useFlightStore((state) => state.timeFormat);
  const maintenanceThresholds = useFlightStore((state) => state.maintenanceThresholds);
  const setMaintenanceThreshold = useFlightStore((state) => state.setMaintenanceThreshold);
  const maintenanceLogs = useFlightStore((state) => state.maintenanceLogs);
  const maintenanceLogsStatus = useFlightStore((state) => state.maintenanceLogsStatus);
  const addMaintenanceLog = useFlightStore((state) => state.addMaintenanceLog);
  const loadMaintenanceLogs = useFlightStore((state) => state.loadMaintenanceLogs);
  const sectionId = useId();

  // Expanded items (click to toggle)
  const [expandedBatteries, setExpandedBatteries] = useState<Set<string>>(new Set());
  const [expandedAircrafts, setExpandedAircrafts] = useState<Set<string>>(new Set());
  const [expandedHistories, setExpandedHistories] = useState<Set<string>>(new Set());
  const [maintenanceComments, setMaintenanceComments] = useState<Record<string, string>>({});
  const [saveStates, setSaveStates] = useState<Partial<Record<string, 'saving' | 'error'>>>({});

  // Search filters
  const [batterySearch, setBatterySearch] = useState('');
  const [aircraftSearch, setAircraftSearch] = useState('');

  // Threshold inputs
  const [batteryFlightThreshold, setBatteryFlightThreshold] = useState(String(maintenanceThresholds.battery.flights));
  const [batteryAirtimeThreshold, setBatteryAirtimeThreshold] = useState(String(maintenanceThresholds.battery.airtime));
  const [aircraftFlightThreshold, setAircraftFlightThreshold] = useState(String(maintenanceThresholds.aircraft.flights));
  const [aircraftAirtimeThreshold, setAircraftAirtimeThreshold] = useState(String(maintenanceThresholds.aircraft.airtime));
  const [batteryDaysThreshold, setBatteryDaysThreshold] = useState(String(maintenanceThresholds.battery.days));
  const [aircraftDaysThreshold, setAircraftDaysThreshold] = useState(String(maintenanceThresholds.aircraft.days));

  // Maintenance date state for each battery/aircraft (keyed by serial)
  const [batteryMaintenanceDates, setBatteryMaintenanceDates] = useState<Record<string, Date>>({});
  const [aircraftMaintenanceDates, setAircraftMaintenanceDates] = useState<Record<string, Date>>({});

  // Date picker open state (keyed by serial)
  const [openBatteryDatePicker, setOpenBatteryDatePicker] = useState<string | null>(null);
  const [openAircraftDatePicker, setOpenAircraftDatePicker] = useState<string | null>(null);

  // Anchor position for date picker (fixed positioning to escape scroll container)
  const [datePickerAnchor, setDatePickerAnchor] = useState<{ top: number; left: number } | null>(null);

  // Today's date for blocking future dates
  const today = new Date();
  today.setHours(23, 59, 59, 999);

  // Get or initialize maintenance date for a battery (defaults to today)
  const getBatteryMaintenanceDate = (serial: string): Date => {
    return batteryMaintenanceDates[serial] || new Date();
  };

  // Get or initialize maintenance date for an aircraft (defaults to today)
  const getAircraftMaintenanceDate = (serial: string): Date => {
    return aircraftMaintenanceDates[serial] || new Date();
  };

  // Set maintenance date for a battery
  const setBatteryMaintenanceDate = (serial: string, date: Date | undefined) => {
    if (date) {
      setBatteryMaintenanceDates(prev => ({ ...prev, [serial]: date }));
    }
  };

  // Set maintenance date for an aircraft
  const setAircraftMaintenanceDate = (serial: string, date: Date | undefined) => {
    if (date) {
      setAircraftMaintenanceDates(prev => ({ ...prev, [serial]: date }));
    }
  };

  // Format date for display
  const formatDateDisplay = (date: Date): string => {
    return fmtDateDisplay(date, dateLocale, appLanguage);
  };

  const handleMaintenance = async (
    key: string,
    type: MaintenanceLog['equipmentType'],
    serial: string,
    serials: string[],
  ) => {
    const date = type === 'battery' ? getBatteryMaintenanceDate(serial) : getAircraftMaintenanceDate(serial);
    const cutoff = new Date(date);
    cutoff.setHours(23, 59, 59, 999);
    setSaveStates(prev => ({ ...prev, [key]: 'saving' }));
    try {
      await addMaintenanceLog({
        equipmentType: type,
        serials,
        maintenanceDate: formatDateNumeric(date, 'YYYY-MM-DD'),
        resetAt: cutoff.getTime(),
        comment: maintenanceComments[key]?.trim() || null,
      });
      const setDates = type === 'battery' ? setBatteryMaintenanceDates : setAircraftMaintenanceDates;
      setDates(prev => {
        const updated = { ...prev };
        for (const member of serials) delete updated[member];
        delete updated[serial];
        return updated;
      });
      setMaintenanceComments(prev => ({ ...prev, [key]: '' }));
      setSaveStates(prev => ({ ...prev, [key]: undefined }));
    } catch (error) {
      console.warn('Failed to save maintenance entry:', error);
      setSaveStates(prev => ({ ...prev, [key]: 'error' }));
    }
  };

  // Toggle expand/collapse
  const toggleBatteryExpand = (serial: string) => {
    setExpandedBatteries(prev => {
      const next = new Set(prev);
      if (next.has(serial)) next.delete(serial);
      else next.add(serial);
      return next;
    });
  };

  const toggleAircraftExpand = (serial: string) => {
    setExpandedAircrafts(prev => {
      const next = new Set(prev);
      if (next.has(serial)) next.delete(serial);
      else next.add(serial);
      return next;
    });
  };

  // Sync local state with store when thresholds change externally
  useEffect(() => {
    setBatteryFlightThreshold(String(maintenanceThresholds.battery.flights));
    setBatteryAirtimeThreshold(String(maintenanceThresholds.battery.airtime));
    setBatteryDaysThreshold(String(maintenanceThresholds.battery.days));
    setAircraftFlightThreshold(String(maintenanceThresholds.aircraft.flights));
    setAircraftAirtimeThreshold(String(maintenanceThresholds.aircraft.airtime));
    setAircraftDaysThreshold(String(maintenanceThresholds.aircraft.days));
  }, [maintenanceThresholds]);

  const handleApplyBatteryThresholds = () => {
    const flights = parseInt(batteryFlightThreshold, 10);
    const airtime = parseFloat(batteryAirtimeThreshold);
    const days = parseInt(batteryDaysThreshold, 10);
    if (!isNaN(flights) && flights > 0) {
      setMaintenanceThreshold('battery', 'flights', flights);
    }
    if (!isNaN(airtime) && airtime > 0) {
      setMaintenanceThreshold('battery', 'airtime', airtime);
    }
    if (!isNaN(days) && days > 0) {
      setMaintenanceThreshold('battery', 'days', days);
    }
  };

  const handleApplyAircraftThresholds = () => {
    const flights = parseInt(aircraftFlightThreshold, 10);
    const airtime = parseFloat(aircraftAirtimeThreshold);
    const days = parseInt(aircraftDaysThreshold, 10);
    if (!isNaN(flights) && flights > 0) {
      setMaintenanceThreshold('aircraft', 'flights', flights);
    }
    if (!isNaN(airtime) && airtime > 0) {
      setMaintenanceThreshold('aircraft', 'airtime', airtime);
    }
    if (!isNaN(days) && days > 0) {
      setMaintenanceThreshold('aircraft', 'days', days);
    }
  };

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

  const formatLastReset = (date: Date | null) => {
    if (!date) return t('overview.never');
    return fmtDateDisplay(date, dateLocale, appLanguage);
  };

  // Battery list: filtered by search, sorted by combined progress
  const batteryProgressList = Array.from(
    batteries.reduce((grouped, battery) => {
      const groupKey = getBatteryGroupKey(battery.serial, batteryPairIndex);
      if (!grouped.has(groupKey)) grouped.set(groupKey, battery);
      return grouped;
    }, new Map<string, BatteryUsage>()).values(),
  )
    .filter(b => !isDecommissioned(getPairedBatteryDisplayName(b.serial, batteryPairIndex, getBatteryDisplayName)))
    .map(b => {
      const progress = batteryProgress(b.serial, flights, resets, batteryPairIndex);
      const flightPercent = Math.min((progress.flights / maintenanceThresholds.battery.flights) * 100, 100);
      const airtimePercent = Math.min((progress.airtime / maintenanceThresholds.battery.airtime) * 100, 100);
      const displayName = getPairedBatteryDisplayName(b.serial, batteryPairIndex, getBatteryDisplayName);
      return {
        serial: b.serial,
        displayName,
        ...progress,
        combinedProgress: flightPercent + airtimePercent,
      };
    })
    .filter(b => !batterySearch || b.displayName.toLowerCase().includes(batterySearch.toLowerCase()))
    .sort((a, b) => b.combinedProgress - a.combinedProgress);

  // Aircraft list: filtered by search, sorted by combined progress
  const aircraftProgressList = aircraft
    .filter(d => d.serial && !isDecommissioned(getDroneDisplayName(d.serial, d.aircraftName || d.model)))
    .map(d => {
      const progress = aircraftProgress(d.serial!, flights, resets);
      const flightPercent = Math.min((progress.flights / maintenanceThresholds.aircraft.flights) * 100, 100);
      const airtimePercent = Math.min((progress.airtime / maintenanceThresholds.aircraft.airtime) * 100, 100);
      return {
        serial: d.serial!,
        displayName: getDroneDisplayName(d.serial!, d.aircraftName || d.model),
        ...progress,
        combinedProgress: flightPercent + airtimePercent,
      };
    })
    .filter(a => !aircraftSearch || a.displayName.toLowerCase().includes(aircraftSearch.toLowerCase()))
    .sort((a, b) => b.combinedProgress - a.combinedProgress);

  const cardBg = isLight ? 'bg-white border-gray-200' : 'bg-drone-surface border-gray-700/50';
  const textPrimary = isLight ? 'text-gray-900' : 'text-white';
  const textMuted = isLight ? 'text-gray-500' : 'text-gray-500';
  const textError = isLight ? 'text-red-700' : 'text-red-300';
  const inputBg = isLight ? 'bg-gray-100 border-gray-300' : 'bg-gray-800 border-gray-600';
  const progressBg = isLight ? 'bg-gray-200' : 'bg-gray-700/50';

  /** Render maintenance status badge: green if within threshold, amber if overdue, hidden if never maintained */
  const renderOverdueBadge = (lastReset: Date | null, type: 'battery' | 'aircraft') => {
    const days = daysSince(lastReset);
    if (days === null) return null;
    const daysThreshold = type === 'battery' ? maintenanceThresholds.battery.days : maintenanceThresholds.aircraft.days;
    if (days > daysThreshold) {
      return (
        <span className={`ml-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium ${isLight ? 'bg-amber-100 text-amber-700' : 'bg-amber-500/20 text-amber-400'}`}>
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="flex-shrink-0"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>
          {t('overview.maintenanceOverdue', { days })}
        </span>
      );
    }
    return (
      <span className={`ml-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium ${isLight ? 'bg-green-100 text-green-700' : 'bg-green-500/20 text-green-400'}`}>
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="flex-shrink-0"><polyline points="20 6 9 17 4 12" /></svg>
        {t('overview.maintenanceOk')}
      </span>
    );
  };

  /** Render a single maintenance list item (battery or aircraft) */
  const renderMaintenanceItem = (
    item: { serial: string; displayName: string; flights: number; airtime: number; lastReset: Date | null; combinedProgress: number },
    type: MaintenanceLog['equipmentType'],
  ) => {
    const isExpanded = type === 'battery' ? expandedBatteries.has(item.serial) : expandedAircrafts.has(item.serial);
    const toggle = type === 'battery' ? toggleBatteryExpand : toggleAircraftExpand;
    const thresholds = type === 'battery' ? maintenanceThresholds.battery : maintenanceThresholds.aircraft;
    const flightPercent = Math.min((item.flights / thresholds.flights) * 100, 100);
    const airtimePercent = Math.min((item.airtime / thresholds.airtime) * 100, 100);
    const getMaintenanceDate = type === 'battery' ? getBatteryMaintenanceDate : getAircraftMaintenanceDate;
    const setMaintenanceDate = type === 'battery' ? setBatteryMaintenanceDate : setAircraftMaintenanceDate;
    const openDatePicker = type === 'battery' ? openBatteryDatePicker : openAircraftDatePicker;
    const setOpenDatePicker = type === 'battery' ? setOpenBatteryDatePicker : setOpenAircraftDatePicker;
    const serials = type === 'battery' ? getBatteryGroupMembers(item.serial, batteryPairIndex) : [normalizeSerial(item.serial)];
    const key = `${type}:${serials.join('|')}`;
    const itemId = `${sectionId}-${encodeURIComponent(key)}`;
    const comment = maintenanceComments[key] ?? '';
    const isSaving = saveStates[key] === 'saving';
    const isHistoryOpen = expandedHistories.has(key);
    const history = isExpanded && isHistoryOpen
      ? maintenanceLogs.filter(log => log.equipmentType === type && log.serials.some(serial => serials.includes(serial)))
        .sort((a, b) => b.maintenanceDate.localeCompare(a.maintenanceDate) || b.recordedAt - a.recordedAt)
      : [];

    return (
      <div
        key={item.serial}
        className={`rounded-lg transition-colors border ${isExpanded
          ? (isLight ? 'bg-gray-100 border-drone-primary/30' : 'bg-gray-700/30 border-drone-primary/30')
          : (isLight ? 'bg-gray-100/70 hover:bg-gray-100 border-transparent' : 'bg-gray-700/20 hover:bg-gray-700/30 border-transparent')
          }`}
      >
        {/* Clickable header row */}
        <button
          type="button"
          onClick={() => toggle(item.serial)}
          aria-expanded={isExpanded}
          aria-controls={isExpanded ? `${itemId}-actions` : undefined}
          className="w-full text-left p-3 focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-drone-primary group"
        >
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2 min-w-0">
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
              <span className={`text-xs font-medium ${textPrimary} truncate`}>{item.displayName}</span>
              {renderOverdueBadge(item.lastReset, type)}
            </div>
          </div>
          {/* Progress bars (always visible) */}
          <div className="grid grid-cols-2 gap-3 pl-[18px]">
            <div>
              <div className="flex justify-between items-center mb-1">
                <span className={`text-[10px] ${textMuted}`}>{t('overview.flights')}</span>
                <span className={`text-[10px] ${getProgressTextColor(flightPercent)}`}>
                  {item.flights}/{thresholds.flights}
                </span>
              </div>
              <div className={`relative h-1.5 ${progressBg} rounded-full overflow-hidden`}>
                <div
                  className="absolute inset-y-0 left-0 rounded-full transition-all duration-300"
                  style={{ width: `${flightPercent}%`, backgroundColor: getProgressBarColor(flightPercent) }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between items-center mb-1">
                <span className={`text-[10px] ${textMuted}`}>{t('overview.airtime')}</span>
                <span className={`text-[10px] ${getProgressTextColor(airtimePercent)}`}>
                  {item.airtime.toFixed(1)}/{thresholds.airtime}h
                </span>
              </div>
              <div className={`relative h-1.5 ${progressBg} rounded-full overflow-hidden`}>
                <div
                  className="absolute inset-y-0 left-0 rounded-full transition-all duration-300"
                  style={{ width: `${airtimePercent}%`, backgroundColor: getProgressBarColor(airtimePercent) }}
                />
              </div>
            </div>
          </div>
        </button>

        {/* Expandable maintenance actions */}
        {isExpanded && (
          <div id={`${itemId}-actions`} className={`px-3 pb-3 pt-1 border-t ${isLight ? 'border-gray-200' : 'border-gray-600/30'}`}>
            <div className="flex flex-wrap items-center justify-between gap-x-3 mb-2">
              <span className={`text-[10px] ${textMuted}`}>
                {t('overview.lastMaintenance', { date: formatLastReset(item.lastReset) })}
              </span>
              <button
                type="button"
                aria-expanded={isHistoryOpen}
                aria-controls={isHistoryOpen ? `${itemId}-history` : undefined}
                onClick={() => setExpandedHistories(prev => {
                  const next = new Set(prev);
                  if (next.has(key)) next.delete(key);
                  else next.add(key);
                  return next;
                })}
                className="min-h-8 px-1 text-xs font-medium text-drone-primary rounded hover:underline focus-visible:outline-2 focus-visible:outline-drone-primary"
              >
                {t('overview.maintenanceHistory')}
              </button>
            </div>
            <div className="mb-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 mb-1 text-xs">
                <label htmlFor={`${itemId}-comment`} className={textPrimary}>
                  {t('overview.maintenanceCommentOptional')}
                </label>
                <span id={`${itemId}-limit`} className="tabular-nums text-[var(--ui-muted)]">
                  {t('overview.maintenanceCommentLength', { used: comment.length, limit: MAINTENANCE_COMMENT_LIMIT })}
                </span>
              </div>
              <textarea
                id={`${itemId}-comment`}
                aria-describedby={`${itemId}-limit`}
                rows={2}
                maxLength={MAINTENANCE_COMMENT_LIMIT}
                value={comment}
                disabled={isSaving}
                onChange={(e) => setMaintenanceComments(prev => ({ ...prev, [key]: e.target.value }))}
                className={`block w-full resize-y px-2 py-1.5 text-xs rounded-lg border focus:outline-none focus:ring-1 focus:ring-drone-primary disabled:opacity-60 ${inputBg} ${textPrimary}`}
              />
            </div>
            <div className="flex items-stretch gap-2">
              <div className="relative w-[40%]">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={(e) => {
                    if (openDatePicker === item.serial) {
                      setOpenDatePicker(null);
                      setDatePickerAnchor(null);
                    } else {
                      const rect = e.currentTarget.getBoundingClientRect();
                      setDatePickerAnchor({ top: rect.top, left: rect.left });
                      setOpenDatePicker(item.serial);
                    }
                  }}
                  className={`w-full h-full min-h-9 px-3 text-xs rounded-lg border flex items-center justify-between gap-2 focus:outline-none focus:ring-1 focus:ring-drone-primary disabled:opacity-60 ${isLight
                    ? 'bg-white border-gray-300 text-gray-900 hover:bg-gray-50'
                    : 'bg-drone-surface border-gray-600 text-gray-100 hover:bg-gray-700/30'
                    }`}
                >
                  <span className="truncate text-[11px]">{formatDateDisplay(getMaintenanceDate(item.serial))}</span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-shrink-0 opacity-60"><rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
                </button>
                <DatePickerPopover
                  isOpen={!!(openDatePicker === item.serial && datePickerAnchor)}
                  onClose={() => {
                    setOpenDatePicker(null);
                    setDatePickerAnchor(null);
                  }}
                  isLight={isLight}
                  mode="single"
                  selected={getMaintenanceDate(item.serial)}
                  onSelect={(date) => {
                    setMaintenanceDate(item.serial, date);
                    setOpenDatePicker(null);
                    setDatePickerAnchor(null);
                  }}
                  disabled={{ after: today }}
                  defaultMonth={getMaintenanceDate(item.serial)}
                  jumpMaxDate={today}
                  onJumpDate={(date) => {
                    setMaintenanceDate(item.serial, date);
                    setOpenDatePicker(null);
                    setDatePickerAnchor(null);
                  }}
                  style={datePickerAnchor ? {
                    top: Math.max(8, datePickerAnchor.top - 310),
                    left: datePickerAnchor.left,
                  } : undefined}
                />
              </div>
              <button
                type="button"
                onClick={() => void handleMaintenance(key, type, item.serial, serials)}
                disabled={isSaving}
                className={`flex-1 min-w-0 min-h-9 px-2 py-1 text-xs leading-tight font-medium rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-drone-primary disabled:opacity-60 ${isLight
                  ? 'border-green-500 text-green-600 hover:bg-green-50'
                  : 'border-green-500/50 text-green-400 hover:bg-green-500/10'
                  }`}
              >
                {isSaving ? t('overview.maintenanceSaving') : t('overview.maintenanceDone')}
              </button>
            </div>
            {saveStates[key] === 'error' && (
              <p role="alert" className={`mt-2 text-xs ${textError}`}>{t('overview.maintenanceSaveError')}</p>
            )}
            {isHistoryOpen && (
              <div id={`${itemId}-history`} className="mt-3 pt-2 border-t border-[var(--ui-border)]">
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
                        <th scope="col" className="pb-1 font-medium wrap-anywhere">{t('overview.maintenanceComment')}</th>
                      </tr>
                    </thead>
                    <tbody className={`align-top ${textPrimary}`}>
                      {history.map(log => {
                        const recordedAt = new Date(log.recordedAt).toISOString();
                        return (
                          <tr key={log.id} className="border-t border-[var(--ui-border)]">
                            <td className="py-2 pr-2 tabular-nums">
                              <time dateTime={log.maintenanceDate}>{formatDateDisplay(new Date(`${log.maintenanceDate}T00:00:00`))}</time>
                            </td>
                            <td className="py-2 pr-2 tabular-nums">
                              <time dateTime={recordedAt}>{formatDateTime(recordedAt, dateLocale, appLanguage, timeFormat !== '24h')}</time>
                            </td>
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
  };

  return (
    <div className={`card p-5 border ${cardBg}`}>
      <div className="flex items-center gap-2 mb-5">
        <MaintenanceIcon />
        <h3 className={`text-base font-semibold ${textPrimary}`}>{t('overview.maintenance')}</h3>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Battery Maintenance */}
        <div className={`p-4 rounded-lg border ${isLight ? 'bg-gray-50 border-gray-200' : 'bg-gray-800/30 border-gray-700/50'}`}>
          <div className="flex items-center gap-2 mb-4">
            <BatteryIcon />
            <h4 className={`text-sm font-semibold ${textPrimary}`}>{t('overview.batteryMaintenance')}</h4>
          </div>

          {/* Threshold Inputs */}
          <div className="grid grid-cols-3 gap-3 mb-3">
            <div>
              <label className={`block text-xs ${textMuted} mb-1.5`}>{t('overview.flightThreshold')}</label>
              <input
                type="number"
                value={batteryFlightThreshold}
                onChange={(e) => setBatteryFlightThreshold(e.target.value)}
                className={`w-full h-8 px-2 text-xs rounded border ${inputBg} ${textPrimary} focus:outline-none focus:ring-1 focus:ring-drone-primary`}
                min="1"
              />
            </div>
            <div>
              <label className={`block text-xs ${textMuted} mb-1.5`}>{t('overview.airtimeThreshold')}</label>
              <input
                type="number"
                value={batteryAirtimeThreshold}
                onChange={(e) => setBatteryAirtimeThreshold(e.target.value)}
                className={`w-full h-8 px-2 text-xs rounded border ${inputBg} ${textPrimary} focus:outline-none focus:ring-1 focus:ring-drone-primary`}
                min="0.1"
                step="0.5"
              />
            </div>
            <div>
              <label className={`block text-xs ${textMuted} mb-1.5`}>{t('overview.daysThreshold')}</label>
              <input
                type="number"
                value={batteryDaysThreshold}
                onChange={(e) => setBatteryDaysThreshold(e.target.value)}
                className={`w-full h-8 px-2 text-xs rounded border ${inputBg} ${textPrimary} focus:outline-none focus:ring-1 focus:ring-drone-primary`}
                min="1"
              />
            </div>
          </div>

          <button
            onClick={handleApplyBatteryThresholds}
            className="w-full h-7 text-xs font-medium rounded bg-drone-primary/20 text-drone-primary hover:bg-drone-primary/30 transition-colors mb-4"
          >
            {t('overview.applyThresholds')}
          </button>

          {/* Search box */}
          <div className="relative mb-3">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`absolute left-2.5 top-1/2 -translate-y-1/2 ${textMuted}`}><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
            <input
              type="text"
              value={batterySearch}
              onChange={(e) => setBatterySearch(e.target.value)}
              placeholder={t('overview.searchBatteries')}
              className={`w-full h-8 pl-8 pr-2 text-xs rounded-lg border focus:outline-none focus:ring-1 focus:ring-drone-primary ${inputBg} ${textPrimary}`}
            />
          </div>

          {/* Single battery list */}
          {batteryProgressList.length > 0 ? (
            <div className="space-y-2 max-h-[400px] overflow-y-auto pr-1">
              {batteryProgressList.map(b => renderMaintenanceItem(b, 'battery'))}
            </div>
          ) : (
            <p className={`text-xs ${textMuted} text-center py-4`}>
              {batterySearch ? t('overview.noSearchResults') : t('overview.noBatteryData')}
            </p>
          )}
        </div>

        {/* Aircraft Maintenance */}
        <div className={`p-4 rounded-lg border ${isLight ? 'bg-gray-50 border-gray-200' : 'bg-gray-800/30 border-gray-700/50'}`}>
          <div className="flex items-center gap-2 mb-4">
            <AircraftIcon />
            <h4 className={`text-sm font-semibold ${textPrimary}`}>{t('overview.aircraftMaintenance')}</h4>
          </div>

          {/* Threshold Inputs */}
          <div className="grid grid-cols-3 gap-3 mb-3">
            <div>
              <label className={`block text-xs ${textMuted} mb-1.5`}>{t('overview.flightThreshold')}</label>
              <input
                type="number"
                value={aircraftFlightThreshold}
                onChange={(e) => setAircraftFlightThreshold(e.target.value)}
                className={`w-full h-8 px-2 text-xs rounded border ${inputBg} ${textPrimary} focus:outline-none focus:ring-1 focus:ring-drone-primary`}
                min="1"
              />
            </div>
            <div>
              <label className={`block text-xs ${textMuted} mb-1.5`}>{t('overview.airtimeThreshold')}</label>
              <input
                type="number"
                value={aircraftAirtimeThreshold}
                onChange={(e) => setAircraftAirtimeThreshold(e.target.value)}
                className={`w-full h-8 px-2 text-xs rounded border ${inputBg} ${textPrimary} focus:outline-none focus:ring-1 focus:ring-drone-primary`}
                min="0.1"
                step="0.5"
              />
            </div>
            <div>
              <label className={`block text-xs ${textMuted} mb-1.5`}>{t('overview.daysThreshold')}</label>
              <input
                type="number"
                value={aircraftDaysThreshold}
                onChange={(e) => setAircraftDaysThreshold(e.target.value)}
                className={`w-full h-8 px-2 text-xs rounded border ${inputBg} ${textPrimary} focus:outline-none focus:ring-1 focus:ring-drone-primary`}
                min="1"
              />
            </div>
          </div>

          <button
            onClick={handleApplyAircraftThresholds}
            className="w-full h-7 text-xs font-medium rounded bg-drone-primary/20 text-drone-primary hover:bg-drone-primary/30 transition-colors mb-4"
          >
            {t('overview.applyThresholds')}
          </button>

          {/* Search box */}
          <div className="relative mb-3">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`absolute left-2.5 top-1/2 -translate-y-1/2 ${textMuted}`}><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
            <input
              type="text"
              value={aircraftSearch}
              onChange={(e) => setAircraftSearch(e.target.value)}
              placeholder={t('overview.searchAircraft')}
              className={`w-full h-8 pl-8 pr-2 text-xs rounded-lg border focus:outline-none focus:ring-1 focus:ring-drone-primary ${inputBg} ${textPrimary}`}
            />
          </div>

          {/* Single aircraft list */}
          {aircraftProgressList.length > 0 ? (
            <div className="space-y-2 max-h-[400px] overflow-y-auto pr-1">
              {aircraftProgressList.map(a => renderMaintenanceItem(a, 'aircraft'))}
            </div>
          ) : (
            <p className={`text-xs ${textMuted} text-center py-4`}>
              {aircraftSearch ? t('overview.noSearchResults') : t('overview.noDroneData')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function MaintenanceIcon() {
  return (
    <svg className="w-5 h-5 text-drone-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  );
}

function BatteryIcon() {
  return (
    <svg className="w-4 h-4 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <rect x="2" y="7" width="18" height="10" rx="2" strokeWidth={1.5} />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M22 10v4" />
      <rect x="5" y="10" width="5" height="4" fill="currentColor" stroke="none" rx="0.5" />
    </svg>
  );
}

function AircraftIcon() {
  return (
    <svg className="w-4 h-4 text-sky-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
    </svg>
  );
}
