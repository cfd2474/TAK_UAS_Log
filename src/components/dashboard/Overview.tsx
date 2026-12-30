import { getFlightBatteries, getFlightBatterySerials } from '@/lib/batteryPairs';
/**
 * Overview panel with comprehensive flight statistics
 * Features: activity heatmap, donut charts, battery health, top flights
 * Uses sidebar filters from the flight list for all calculations
 */

import { useMemo, useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import Chart from '@/components/charts/Chart';
import { type DateRange } from 'react-day-picker';
import 'react-day-picker/dist/style.css';
import type { Flight, OverviewStats } from '@/types';
import {
  downloadFile,
  getBatteryFullCapacityHistory,
  getFlightData,
} from '@/lib/api';
import {
  buildBatterySummaryCsv,
  getBatterySummaryFilename,
  summarizeBatteryFlights,
} from '@/lib/exportUtils';
import type { BatteryFlightSummary } from '@/lib/exportUtils';
import {
  getBatteryGroupKey,
  getBatteryGroupMembers,
  getPairedBatteryDisplayName,
  useBatteryPairIndex,
} from '@/lib/batteryPairs';
import {
  formatDistance,
  formatDuration,
  formatSpeed,
  formatAltitude,
  formatDateDisplay as fmtDateDisplay,
  formatDateNumeric,
  normalizeSerial,
  isDecommissioned,
  resolveThemeMode,
  type UnitPreferences,
} from '@/lib/utils';
import { formatFlightDateTime } from '@/lib/flightTime';
import { useFlightStore } from '@/stores/flightStore';
import { chartFontFamily, chartSeriesColors, getChartTheme } from '@/lib/chartTheme';
import { FlightClusterMap } from './FlightClusterMap';
import { PilotSummaryCard } from './PilotSummaryCard';
import { DatePickerPopover } from '@/components/ui/DatePickerPopover';

interface OverviewProps {
  stats: OverviewStats;
  flights: Flight[];
  unitPrefs: UnitPreferences;
  onSelectFlight?: (flightId: number) => void;
  onManagePilots: () => void;
}

export function Overview({ stats, flights, unitPrefs, onSelectFlight, onManagePilots }: OverviewProps) {
  const { t } = useTranslation();
  const locale = useFlightStore((state) => state.locale);
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);
  const timeFormat = useFlightStore((state) => state.timeFormat);
  const themeMode = useFlightStore((state) => state.themeMode);
  const getBatteryDisplayName = useFlightStore((state) => state.getBatteryDisplayName);
  const renameBattery = useFlightStore((state) => state.renameBattery);
  const getDroneDisplayName = useFlightStore((state) => state.getDroneDisplayName);
  const renameDrone = useFlightStore((state) => state.renameDrone);
  const droneNameMap = useFlightStore((state) => state.droneNameMap);
  const batteryNameMap = useFlightStore((state) => state.batteryNameMap);
  const sidebarFilteredFlightIds = useFlightStore((state) => state.sidebarFilteredFlightIds);
  const getDisplaySerial = useFlightStore((state) => state.getDisplaySerial);
  const hideSerialNumbers = useFlightStore((state) => state.hideSerialNumbers);
  const overviewHighlightedFlightId = useFlightStore((state) => state.overviewHighlightedFlightId);
  const setHeatmapDateFilter = useFlightStore((state) => state.setHeatmapDateFilter);
  const batteryPairIndex = useBatteryPairIndex();
  const resolvedTheme = useMemo(() => resolveThemeMode(themeMode), [themeMode]);

  // Use sidebar-filtered flights (fall back to all flights if no filter set yet)
  const filteredFlights = useMemo(() => {
    if (!sidebarFilteredFlightIds) return flights;
    return flights.filter((f) => sidebarFilteredFlightIds.has(f.id));
  }, [flights, sidebarFilteredFlightIds]);

  // Compute filtered stats
  const filteredStats = useMemo(() => {
    const totalFlights = filteredFlights.length;
    const totalDistanceM = filteredFlights.reduce((sum, f) => sum + (f.totalDistance ?? 0), 0);
    const totalDurationSecs = filteredFlights.reduce((sum, f) => sum + (f.durationSecs ?? 0), 0);
    const totalPhotos = filteredFlights.reduce((sum, f) => sum + (f.photoCount ?? 0), 0);
    const totalVideos = filteredFlights.reduce((sum, f) => sum + (f.videoCount ?? 0), 0);
    let maxAltitudeM = 0;
    let maxSpeedMs = 0;
    for (const f of filteredFlights) {
      if ((f.maxAltitude ?? 0) > maxAltitudeM) maxAltitudeM = f.maxAltitude!;
      if ((f.maxSpeed ?? 0) > maxSpeedMs) maxSpeedMs = f.maxSpeed!;
    }

    // Physical participation is authoritative; pair views count each flight only once.
    const batteryMap = new Map<string, { count: number; duration: number; maxCycleCount: number | null }>();
    for (const f of filteredFlights) {
      for (const battery of getFlightBatteries(f)) {
        const serial = normalizeSerial(battery.serial);
        if (!serial) continue;
        const current = batteryMap.get(serial) ?? { count: 0, duration: 0, maxCycleCount: null };
        batteryMap.set(serial, { count: current.count + 1, duration: current.duration + (f.durationSecs ?? 0), maxCycleCount: battery.cycleCount == null ? current.maxCycleCount : Math.max(current.maxCycleCount ?? 0, battery.cycleCount) });
      }
    }
    const mergedBySerial = new Map<string, { count: number; duration: number; maxCycleCount: number | null }>();
    for (const serial of batteryMap.keys()) {
      const members = getBatteryGroupMembers(serial, batteryPairIndex);
      const relevant = members.length ? members : [serial];
      const used = filteredFlights.filter(f => getFlightBatterySerials(f).some(s => relevant.includes(s)));
      const cycles = relevant.map(s => batteryMap.get(s)?.maxCycleCount).filter((n): n is number => n != null);
      mergedBySerial.set(serial, { count: used.length, duration: used.reduce((sum, f) => sum + (f.durationSecs ?? 0), 0), maxCycleCount: cycles.length ? Math.max(...cycles) : null });
    }

    const batteriesUsed = Array.from(mergedBySerial.entries())
      .map(([serial, data]) => ({
        batterySerial: serial,
        flightCount: data.count,
        totalDurationSecs: data.duration,
        maxCycleCount: data.maxCycleCount,
      }))
      .sort((a, b) => {
        // Decommissioned batteries go to the bottom
        const aDisplay = getPairedBatteryDisplayName(a.batterySerial, batteryPairIndex, getBatteryDisplayName);
        const bDisplay = getPairedBatteryDisplayName(b.batterySerial, batteryPairIndex, getBatteryDisplayName);
        const aDecom = isDecommissioned(aDisplay);
        const bDecom = isDecommissioned(bDisplay);
        if (aDecom !== bDecom) return aDecom ? 1 : -1;
        // Sort by health percentage (lowest first = needs attention first)
        const maxCycles = 400;
        const healthA = a.maxCycleCount != null
          ? Math.max(0, 100 - (a.maxCycleCount / maxCycles) * 100)
          : Math.max(0, 100 - (a.flightCount / maxCycles) * 100);
        const healthB = b.maxCycleCount != null
          ? Math.max(0, 100 - (b.maxCycleCount / maxCycles) * 100)
          : Math.max(0, 100 - (b.flightCount / maxCycles) * 100);
        return healthA - healthB;
      });

    // Drone usage with disambiguation for same model names (normalize serials)
    const droneMap = new Map<string, { model: string; serial: string | null; name: string | null; count: number; totalDurationSecs: number }>();
    filteredFlights.forEach((f) => {
      const serial = normalizeSerial(f.droneSerial);
      // Use serial as the unique key if available, otherwise fall back to model
      const key = serial || `model:${f.droneModel ?? 'Unknown'}`;
      const existing = droneMap.get(key);
      if (existing) {
        existing.count++;
        existing.totalDurationSecs += f.durationSecs ?? 0;
        // Keep the first non-null aircraft name encountered
        if (!existing.name && f.aircraftName) {
          existing.name = f.aircraftName;
        }
        // Prefer a more specific model name if available
        if (f.droneModel && existing.model === 'Unknown') {
          existing.model = f.droneModel;
        }
      } else {
        droneMap.set(key, {
          model: f.droneModel ?? 'Unknown',
          serial: serial || null,
          name: f.aircraftName ?? null,
          count: 1,
          totalDurationSecs: f.durationSecs ?? 0,
        });
      }
    });

    // Check if any display names are duplicated (using renamed names)
    const modelCounts = new Map<string, number>();
    droneMap.forEach((d) => {
      const fallback = d.name || d.model;
      const displayName = d.serial ? getDroneDisplayName(d.serial, fallback) : fallback;
      modelCounts.set(displayName, (modelCounts.get(displayName) || 0) + 1);
    });

    const dronesUsed = Array.from(droneMap.entries())
      .map(([_, data]) => {
        const fallback = data.name || data.model;
        const displayName = data.serial ? getDroneDisplayName(data.serial, fallback) : fallback;
        const needsSerial = (modelCounts.get(displayName) || 0) > 1 && data.serial;
        return {
          droneModel: data.model,
          droneSerial: data.serial,
          aircraftName: data.name,
          flightCount: data.count,
          totalDurationSecs: data.totalDurationSecs,
          displayLabel: needsSerial ? `${displayName} (${getDisplaySerial(data.serial!)})` : displayName,
        };
      })
      .sort((a, b) => {
        const aDecom = isDecommissioned(a.displayLabel);
        const bDecom = isDecommissioned(b.displayLabel);
        if (aDecom !== bDecom) return aDecom ? 1 : -1;
        return b.totalDurationSecs - a.totalDurationSecs;
      });

    // Flights by date (from filtered)
    const dateMap = new Map<string, number>();
    const pad = (value: number) => String(value).padStart(2, '0');
    const toDateKey = (value: string) => {
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return value.split('T')[0];
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    };
    filteredFlights.forEach((f) => {
      if (f.startTime) {
        const date = toDateKey(f.startTime);
        dateMap.set(date, (dateMap.get(date) || 0) + 1);
      }
    });
    const flightsByDate = Array.from(dateMap.entries())
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const filteredIdSet = new Set(filteredFlights.map((f) => f.id));

    // Top 3 longest flights
    const topFlights = [...filteredFlights]
      .filter((f) => f.durationSecs !== null)
      .sort((a, b) => (b.durationSecs ?? 0) - (a.durationSecs ?? 0))
      .slice(0, 3)
      .map((f) => ({
        id: f.id,
        displayName: f.displayName || f.fileName,
        durationSecs: f.durationSecs ?? 0,
        startTime: f.startTime,
        homeLat: f.homeLat,
        homeLon: f.homeLon,
      }));


    // For max distance from home, compute from per-flight data (works with filters)
    const maxDistanceFromHomeM = stats.topDistanceFlights
      ? stats.topDistanceFlights
        .filter((df) => filteredIdSet.has(df.id))
        .reduce((max, df) => Math.max(max, df.maxDistanceFromHomeM), 0)
      : stats.maxDistanceFromHomeM;

    return {
      totalFlights,
      totalDistanceM,
      totalDurationSecs,
      totalPhotos,
      totalVideos,
      maxAltitudeM,
      maxSpeedMs,
      maxDistanceFromHomeM,
      batteriesUsed,
      dronesUsed,
      flightsByDate,
      topFlights,
    };
  }, [filteredFlights, stats.maxDistanceFromHomeM, stats.topDistanceFlights, getDroneDisplayName, droneNameMap, getBatteryDisplayName, batteryNameMap, getDisplaySerial, hideSerialNumbers, batteryPairIndex]);

  const droneDonutData = useMemo(() => {
    const ranked = filteredStats.dronesUsed.map(d => ({
      name: d.droneSerial ? `drone:${d.droneSerial}` : `drone-model:${d.droneModel}:${d.displayLabel}`,
      displayName: d.displayLabel,
      value: d.flightCount,
      decommissioned: isDecommissioned(d.displayLabel),
    })).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
    const topDrones = ranked.slice(0, 15);
    const remaining = ranked.slice(15);
    if (remaining.length) topDrones.push({
      name: 'drone-other',
      displayName: t('overview.otherDrones'),
      value: remaining.reduce((sum, drone) => sum + drone.value, 0),
      decommissioned: false,
    });
    return topDrones;
  }, [filteredStats.dronesUsed, t]);

  const batteryDonutData = useMemo(() => {
    const grouped = new Map<string, { value: number; displayName: string; decommissioned: boolean }>();
    for (const battery of filteredStats.batteriesUsed) {
      const groupKey = getBatteryGroupKey(battery.batterySerial, batteryPairIndex);
      if (grouped.has(groupKey)) continue;
      const label = getPairedBatteryDisplayName(battery.batterySerial, batteryPairIndex, getBatteryDisplayName);
      grouped.set(groupKey, {
        value: battery.flightCount,
        displayName: label,
        decommissioned: isDecommissioned(label),
      });
    }
    const ranked = Array.from(grouped.entries()).map(([groupKey, item]) => ({
      name: `battery-group:${groupKey}`,
      displayName: item.displayName,
      value: item.value,
      decommissioned: item.decommissioned,
    })).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
    const topBatteries = ranked.slice(0, 15);
    const remaining = ranked.slice(15);
    if (remaining.length > 0) {
      topBatteries.push({
        name: 'battery-other',
        displayName: t('overview.otherBatteries'),
        value: remaining.reduce((sum, battery) => sum + battery.value, 0),
        decommissioned: false,
      });
    }
    return topBatteries;
  }, [filteredStats.batteriesUsed, batteryPairIndex, getBatteryDisplayName, t]);

  const filteredTopDistanceFlights = useMemo(() => {
    const flightsById = new Map(filteredFlights.map((flight) => [flight.id, flight]));
    return (stats.topDistanceFlights ?? [])
      .flatMap((top) => {
        const flight = flightsById.get(top.id);
        return flight ? [{ ...top, homeLat: flight.homeLat, homeLon: flight.homeLon }] : [];
      })
      .sort((a, b) => b.maxDistanceFromHomeM - a.maxDistanceFromHomeM)
      .slice(0, 3);
  }, [filteredFlights, stats.topDistanceFlights]);

  const avgDistancePerFlight =
    filteredStats.totalFlights > 0
      ? filteredStats.totalDistanceM / filteredStats.totalFlights
      : 0;
  const avgDurationPerFlight =
    filteredStats.totalFlights > 0
      ? filteredStats.totalDurationSecs / filteredStats.totalFlights
      : 0;
  const avgSpeed =
    filteredStats.totalDurationSecs > 0
      ? filteredStats.totalDistanceM / filteredStats.totalDurationSecs
      : 0;

  return (
    <div className="w-full min-w-0 md:min-w-[700px] lg:min-w-[1100px] px-4 pt-4 pb-24 space-y-5">
      {/* Primary Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
        <StatCard label={t('overview.totalFlights')} value={filteredStats.totalFlights.toLocaleString(locale)} icon={<FlightIcon />} />
        <StatCard label={t('overview.totalDistance')} value={formatDistance(filteredStats.totalDistanceM, unitPrefs.distance, locale)} icon={<DistanceIcon />} />
        <StatCard label={t('overview.totalTime')} value={formatDuration(filteredStats.totalDurationSecs)} icon={<ClockIcon />} />
        <StatCard label={t('overview.totalPhotos')} value={filteredStats.totalPhotos.toLocaleString(locale)} icon={<CameraIcon />} />
        <StatCard className="col-span-2 sm:col-span-1 md:col-span-1" label={t('overview.totalVideos')} value={filteredStats.totalVideos.toLocaleString(locale)} icon={<VideoIcon />} />
      </div>

      {/* Secondary Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
        <StatCard label={t('overview.maxAltitude')} value={formatAltitude(filteredStats.maxAltitudeM, unitPrefs.altitude, locale)} icon={<AltitudeIcon />} small />
        <StatCard label={t('overview.maxSpeedAchieved')} value={formatSpeed(filteredStats.maxSpeedMs, unitPrefs.speed, locale)} icon={<LightningIcon />} small />
        <StatCard
          label={t('overview.maxDistFromHome')}
          value={formatDistance(filteredStats.maxDistanceFromHomeM, unitPrefs.distance, locale)}
          icon={<HomeDistanceIcon />}
          small
        />
        <StatCard label={t('overview.avgDistPerFlight')} value={formatDistance(avgDistancePerFlight, unitPrefs.distance, locale)} icon={<RouteIcon />} small />
        <StatCard label={t('overview.avgDurationPerFlight')} value={formatDuration(avgDurationPerFlight)} icon={<TimerIcon />} small />
        <StatCard label={t('overview.avgSpeed')} value={formatSpeed(avgSpeed, unitPrefs.speed, locale)} icon={<SpeedometerIcon />} small />
      </div>

      {/* Activity Heatmap + Drone Flight Time Row */}
      <div className="grid gap-4 grid-cols-1 lg:grid-cols-[60%_minmax(0,1fr)] min-h-[240px]">
        {/* Activity Heatmap */}
        <ActivityHeatmapCard
          flightsByDate={filteredStats.flightsByDate}
          isLight={resolvedTheme === 'light'}
          onDateDoubleClick={setHeatmapDateFilter}
        />

        {/* Drone Flight Time */}
        <DroneFlightTimeList
          drones={filteredStats.dronesUsed}
          isLight={resolvedTheme === 'light'}
          getDroneDisplayName={getDroneDisplayName}
          renameDrone={renameDrone}
          getDisplaySerial={getDisplaySerial}
          hideSerialNumbers={hideSerialNumbers}
        />
      </div>

      {/* Totals per pilot and agency */}
      <PilotSummaryCard
        flights={filteredFlights}
        showIdlePilots={filteredFlights.length === flights.length}
        unitPrefs={unitPrefs}
        onManagePilots={onManagePilots}
      />

      {/* Charts Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Drone Model Chart */}
        <div className="card p-4">
          <h3 className="text-sm font-semibold text-white mb-3">{t('overview.flightsByDrone')}</h3>
          <DonutChart
            data={droneDonutData}
            emptyMessage={t('overview.noDroneData')}
          />
        </div>

        {/* Battery Usage Chart */}
        <div className="card p-4">
          <h3 className="text-sm font-semibold text-white mb-3">{t('overview.flightsByBattery')}</h3>
          <DonutChart
            data={batteryDonutData}
            emptyMessage={t('overview.noBatteryData')}
          />
        </div>

        {/* Flights by Duration Chart */}
        <div className="card p-4">
          <h3 className="text-sm font-semibold text-white mb-3">{t('overview.flightsByDuration')}</h3>
          <DonutChart
            data={(() => {
              let short = 0, mid = 0, long = 0;
              filteredFlights.forEach((f) => {
                const dur = f.durationSecs ?? 0;
                if (dur < 600) short++;
                else if (dur < 1200) mid++;
                else long++;
              });
              return [
                { name: t('overview.shortDuration'), value: short },
                { name: t('overview.midDuration'), value: mid },
                { name: t('overview.longDuration'), value: long },
              ].filter((d) => d.value > 0);
            })()}
            emptyMessage={t('overview.noFlightData')}
          />
        </div>

        {/* Time of Day Radial Chart */}
        <div className="card p-4">
          <h3 className="text-sm font-semibold text-white mb-3">{t('overview.flightsByTimeOfDay')}</h3>
          <FlightTimeRadialChart
            flights={filteredFlights}
            emptyMessage={t('overview.noFlightData')}
          />
        </div>
      </div>

      {/* Flight Locations Cluster Map */}
      <div id="overview-cluster-map">
        <FlightClusterMap
          flights={filteredFlights}
          allFlights={flights}
          unitPrefs={unitPrefs}
          themeMode={themeMode}
          onSelectFlight={onSelectFlight}
          highlightedFlightId={overviewHighlightedFlightId}
        />
      </div>

      {/* Battery Health & Top Flights Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Battery Health Indicators */}
        <div className="card p-4">
          <BatteryHealthList
            batteries={filteredStats.batteriesUsed}
            filteredFlights={filteredFlights}
            isLight={resolvedTheme === 'light'}
            getBatteryDisplayName={getBatteryDisplayName}
            batteryNameMap={batteryNameMap}
            renameBattery={renameBattery}
            hideSerialNumbers={hideSerialNumbers}
          />
        </div>

        {/* Top 3 Longest Flights */}
        <div className="card p-4">
          <h3 className="text-sm font-semibold text-white mb-3">{t('overview.top3Longest')}</h3>
          {filteredStats.topFlights.length === 0 ? (
            <p className="text-sm text-gray-400">{t('overview.noFlightsAvailable')}</p>
          ) : (
            <div className="space-y-2">
              {filteredStats.topFlights.map((flight, index) => (
                <div
                  key={flight.id}
                  onClick={() => onSelectFlight?.(flight.id)}
                  className="flex items-center gap-3 p-2 rounded-lg hover:bg-gray-700/30 cursor-pointer transition-colors"
                >
                  <div
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${index === 0
                      ? 'bg-yellow-500/20 text-yellow-400'
                      : index === 1
                        ? 'bg-gray-400/20 text-gray-300'
                        : 'bg-amber-700/20 text-amber-600'
                      }`}
                  >
                    {index + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-white truncate">{flight.displayName}</p>
                    <p className="text-xs text-gray-400">{formatFlightDateTime(flight, dateLocale, appLanguage, timeFormat !== '24h')}</p>
                  </div>
                  <div className="text-sm font-medium text-drone-accent">
                    {formatDuration(flight.durationSecs)}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="mt-5">
            <h3 className="text-sm font-semibold text-white mb-3">{t('overview.top3Furthest')}</h3>
            {filteredTopDistanceFlights.length === 0 ? (
              <p className="text-sm text-gray-400">{t('overview.noFlightsAvailable')}</p>
            ) : (
              <div className="space-y-2">
                {filteredTopDistanceFlights.map((flight, index) => (
                  <div
                    key={flight.id}
                    onClick={() => onSelectFlight?.(flight.id)}
                    className="flex items-center gap-3 p-2 rounded-lg hover:bg-gray-700/30 cursor-pointer transition-colors"
                  >
                    <div
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${index === 0
                        ? 'bg-yellow-500/20 text-yellow-400'
                        : index === 1
                          ? 'bg-gray-400/20 text-gray-300'
                          : 'bg-amber-700/20 text-amber-600'
                        }`}
                    >
                      {index + 1}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-white truncate">{flight.displayName}</p>
                      <p className="text-xs text-gray-400">{formatFlightDateTime(flight, dateLocale, appLanguage, timeFormat !== '24h')}</p>
                    </div>
                    <div className="text-sm font-medium text-drone-accent">
                      {formatDistance(flight.maxDistanceFromHomeM, unitPrefs.distance, locale)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// Sub-components
// =============================================================================

function StatCard({
  label,
  value,
  icon,
  small,
  className = '',
}: {
  label: string;
  value: string;
  icon?: React.ReactNode;
  small?: boolean;
  className?: string;
}) {
  return (
    <div className={`stat-card ${small ? 'py-3' : ''} ${className}`}>
      {icon && <div className="text-drone-primary mb-1">{icon}</div>}
      <span className={small ? 'ui-data text-lg text-white' : 'stat-value'}>{value}</span>
      <span className={small ? 'text-xs text-gray-400' : 'stat-label'}>{label}</span>
    </div>
  );
}

function ActivityHeatmapCard({
  flightsByDate,
  isLight,
  onDateDoubleClick,
}: {
  flightsByDate: { date: string; count: number }[];
  isLight: boolean;
  onDateDoubleClick?: (date: Date) => void;
}) {
  const { t } = useTranslation();
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);
  const today = new Date();
  const oneYearAgo = new Date(today);
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
  oneYearAgo.setDate(oneYearAgo.getDate() + 1);

  const [dateRange, setDateRange] = useState<DateRange | undefined>({
    from: oneYearAgo,
    to: today,
  });
  // Track which date is being picked: 'from' or 'to'
  const [pickingDate, setPickingDate] = useState<'from' | 'to' | null>(null);
  const fromButtonRef = useRef<HTMLButtonElement>(null);
  const toButtonRef = useRef<HTMLButtonElement>(null);
  const [dateAnchor, setDateAnchor] = useState<{ top: number; left: number; width: number } | null>(null);

  useEffect(() => {
    const ref = pickingDate === 'from' ? fromButtonRef.current : toButtonRef.current;
    if (pickingDate && ref) {
      const rect = ref.getBoundingClientRect();
      setDateAnchor({
        top: rect.bottom + 4,
        left: Math.min(rect.left, window.innerWidth - 330), // Keep within viewport
        width: 320,
      });
    }
  }, [pickingDate]);

  const formatDate = (d: Date | undefined) => {
    if (!d) return '—';
    return fmtDateDisplay(d, dateLocale, appLanguage);
  };

  // Filter flights by date range
  const filteredByDate = useMemo(() => {
    if (!dateRange?.from || !dateRange?.to) return flightsByDate;
    const fromStr = dateRange.from.toISOString().split('T')[0];
    const toStr = dateRange.to.toISOString().split('T')[0];
    return flightsByDate.filter((f) => f.date >= fromStr && f.date <= toStr);
  }, [flightsByDate, dateRange]);

  const handleDateSelect = (date: Date | undefined) => {
    if (!date) return;

    if (pickingDate === 'from') {
      // If picking 'from' and it's after current 'to', adjust 'to'
      const newTo = dateRange?.to && date > dateRange.to ? date : dateRange?.to;
      setDateRange({ from: date, to: newTo });
    } else if (pickingDate === 'to') {
      // If picking 'to' and it's before current 'from', adjust 'from'
      const newFrom = dateRange?.from && date < dateRange.from ? date : dateRange?.from;
      setDateRange({ from: newFrom, to: date });
    }
    setPickingDate(null);
  };

  return (
    <div className="card p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-white">{t('overview.flightActivity')}</h3>
        <div className="flex items-center gap-1 text-xs">
          <CalendarIcon />
          <button
            ref={fromButtonRef}
            type="button"
            onClick={() => setPickingDate(pickingDate === 'from' ? null : 'from')}
            className={`px-1.5 py-0.5 rounded transition-colors ${pickingDate === 'from'
              ? 'bg-drone-primary/20 text-drone-primary'
              : 'text-gray-300 hover:text-white hover:bg-gray-700/50'
              }`}
            title={t('overview.selectStartDate')}
          >
            {formatDate(dateRange?.from)}
          </button>
          <span className="text-gray-500">–</span>
          <button
            ref={toButtonRef}
            type="button"
            onClick={() => setPickingDate(pickingDate === 'to' ? null : 'to')}
            className={`px-1.5 py-0.5 rounded transition-colors ${pickingDate === 'to'
              ? 'bg-drone-primary/20 text-drone-primary'
              : 'text-gray-300 hover:text-white hover:bg-gray-700/50'
              }`}
            title={t('overview.selectEndDate')}
          >
            {formatDate(dateRange?.to)}
          </button>
        </div>
      </div>

      <DatePickerPopover
        isOpen={!!(pickingDate && dateAnchor)}
        onClose={() => setPickingDate(null)}
        isLight={isLight}
        mode="single"
        selected={pickingDate === 'from' ? dateRange?.from : dateRange?.to}
        onSelect={handleDateSelect}
        disabled={{ after: today }}
        defaultMonth={pickingDate === 'from' ? dateRange?.from : dateRange?.to}
        jumpMaxDate={today}
        onJumpDate={(date) => handleDateSelect(date)}
        title={pickingDate === 'from' ? t('overview.selectStartDate') : t('overview.selectEndDate')}
        style={dateAnchor ? {
          top: dateAnchor.top,
          left: dateAnchor.left,
          width: dateAnchor.width,
        } : undefined}
        footer={(
          <div className="mt-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                setDateRange({ from: oneYearAgo, to: today });
                setPickingDate(null);
              }}
              className={`text-xs ${isLight ? 'text-gray-500 hover:text-gray-900' : 'text-gray-400 hover:text-white'}`}
            >
              {t('overview.resetTo365')}
            </button>
            <button
              type="button"
              onClick={() => setPickingDate(null)}
              className={`text-xs ${isLight ? 'text-gray-700 hover:text-gray-900' : 'text-gray-200 hover:text-white'}`}
            >
              {t('overview.done')}
            </button>
          </div>
        )}
      />

      <ActivityHeatmap
        flightsByDate={filteredByDate}
        isLight={isLight}
        dateRange={dateRange}
        onDateDoubleClick={onDateDoubleClick}
      />
    </div>
  );
}

function ActivityHeatmap({
  flightsByDate,
  isLight,
  dateRange,
  onDateDoubleClick,
}: {
  flightsByDate: { date: string; count: number }[];
  isLight: boolean;
  dateRange?: DateRange;
  onDateDoubleClick?: (date: Date) => void;
}) {
  const { t } = useTranslation();
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);
  const maxWidth = 1170;
  const labelWidth = 28;
  const gapSize = 2;
  const cellSize = 13;
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const { grid, months, maxCount, weekCount } = useMemo(() => {
    const pad = (value: number) => String(value).padStart(2, '0');
    const toDateKey = (date: Date) => {
      const year = date.getFullYear();
      const month = pad(date.getMonth() + 1);
      const day = pad(date.getDate());
      return `${year}-${month}-${day}`;
    };

    // Build map of date -> count
    const dateMap = new Map<string, number>();
    flightsByDate.forEach((f) => dateMap.set(f.date, f.count));

    // Use date range or default to last 365 days
    const endDate = dateRange?.to ?? new Date();
    const startDateRaw = dateRange?.from ?? (() => {
      const d = new Date(endDate);
      d.setFullYear(d.getFullYear() - 1);
      d.setDate(d.getDate() + 1);
      return d;
    })();

    // Find the first Sunday on or before startDate
    const startDate = new Date(startDateRaw);
    startDate.setDate(startDate.getDate() - startDate.getDay());

    const weeks: { date: Date; count: number }[][] = [];
    const currentDate = new Date(startDate);
    let maxCount = 0;

    while (currentDate <= endDate) {
      const week: { date: Date; count: number }[] = [];
      for (let day = 0; day < 7; day++) {
        if (currentDate <= endDate && currentDate >= startDateRaw) {
          const dateStr = toDateKey(currentDate);
          const count = dateMap.get(dateStr) || 0;
          maxCount = Math.max(maxCount, count);
          week.push({ date: new Date(currentDate), count });
        } else {
          week.push({ date: new Date(currentDate), count: -1 });
        }
        currentDate.setDate(currentDate.getDate() + 1);
      }
      weeks.push(week);
    }

    // Keep natural chronology: older weeks on the left, newer on the right.
    const displayedWeeks = weeks;

    // Extract month labels and skip labels that would collide visually.
    const months: { label: string; col: number }[] = [];
    let lastMonth = -1;
    let lastShownCol = -999;
    const minLabelGapCols = 3;
    displayedWeeks.forEach((week, weekIdx) => {
      const firstValidDay = week.find((d) => d.count >= 0);
      if (firstValidDay) {
        const month = firstValidDay.date.getMonth();
        if (month !== lastMonth) {
          if (weekIdx - lastShownCol >= minLabelGapCols) {
            months.push({
              label: firstValidDay.date.toLocaleDateString(appLanguage || 'en', { month: 'short' }),
              col: weekIdx,
            });
            lastShownCol = weekIdx;
          }
          lastMonth = month;
        }
      }
    });

    return { grid: displayedWeeks, months, maxCount, weekCount: displayedWeeks.length };
  }, [flightsByDate, dateRange]);

  useEffect(() => {
    if (!scrollRef.current) return;
    // Keep initial viewport at the leftmost edge.
    scrollRef.current.scrollLeft = 0;
  }, [weekCount, dateRange?.from?.getTime(), dateRange?.to?.getTime()]);

  const getColor = (count: number) => {
    if (count < 0) return 'transparent';
    if (count === 0) return isLight ? '#e3e7ec' : '#353d47';
    const intensity = Math.min(count / Math.max(maxCount, 1), 1);
    const from = isLight ? [178, 199, 222] : [57, 78, 103];
    const to = isLight ? [52, 94, 144] : [146, 182, 224];
    const channels = from.map((channel, i) => Math.round(channel + (to[i] - channel) * intensity));
    return `rgb(${channels.join(', ')})`;
  };

  const dayLabels = [t('overview.sun'), t('overview.mon'), t('overview.tue'), t('overview.wed'), t('overview.thu'), t('overview.fri'), t('overview.sat')];

  const contentWidth = weekCount * cellSize + Math.max(weekCount - 1, 0) * gapSize + labelWidth * 2;

  return (
    <div className="w-full overflow-x-auto" ref={scrollRef}>
      <div className="flex flex-col min-w-max" style={{ width: `${Math.min(maxWidth, contentWidth)}px`, minWidth: `${contentWidth}px` }}>
          {/* Month labels */}
          <div
            className="grid text-[10px] text-gray-500 mb-1"
            style={{
              gridTemplateColumns: `repeat(${weekCount}, ${cellSize}px)`,
              marginLeft: `${labelWidth}px`,
              columnGap: `${gapSize}px`,
              paddingRight: `${labelWidth}px`,
            }}
          >
            {months.map((m, i) => (
              <div key={i} style={{ gridColumnStart: m.col + 1 }}>
                {m.label}
              </div>
            ))}
          </div>

          {/* Grid */}
          <div className="flex" style={{ columnGap: `${gapSize}px` }}>
            {/* Day labels */}
            <div
              className="flex flex-col text-[10px] text-gray-500"
              style={{ rowGap: `${gapSize}px`, width: `${labelWidth}px` }}
            >
              {dayLabels.map((d, i) => (
                <div key={i} style={{ height: cellSize }} className="flex items-center">
                  {i % 2 === 1 ? d : ''}
                </div>
              ))}
            </div>

            {/* Weeks */}
            <div
              className="grid"
              style={{
                gridTemplateColumns: `repeat(${weekCount}, ${cellSize}px)`,
                gridTemplateRows: `repeat(7, ${cellSize}px)`,
                columnGap: `${gapSize}px`,
                rowGap: `${gapSize}px`,
              }}
            >
              {grid.map((week, weekIdx) =>
                week.map((day, dayIdx) => (
                  <div
                    key={`${weekIdx}-${dayIdx}`}
                    className={`rounded-[2px] transition-colors ${day.count >= 0 ? 'cursor-pointer hover:ring-1 hover:ring-drone-primary' : ''}`}
                    style={{
                      width: cellSize,
                      height: cellSize,
                      gridColumnStart: weekIdx + 1,
                      gridRowStart: dayIdx + 1,
                      backgroundColor: getColor(day.count),
                    }}
                    title={
                      day.count >= 0
                        ? t('overview.heatmapTooltip', { date: formatDateNumeric(day.date, dateLocale), count: day.count })
                        : ''
                    }
                    onDoubleClick={() => {
                      if (day.count >= 0 && onDateDoubleClick) {
                        onDateDoubleClick(day.date);
                      }
                    }}
                  />
                ))
              )}
            </div>

            <div style={{ width: `${labelWidth}px` }} />
          </div>

          {/* Legend */}
          <div className="flex items-center gap-2 mt-2 text-[10px] text-gray-500">
            <span>{t('overview.less')}</span>
            <div className="flex gap-0.5">
              {[0, 0.25, 0.5, 0.75, 1].map((intensity, i) => (
                <div
                  key={i}
                  className="w-[10px] h-[10px] rounded-[2px]"
                  style={{
                    backgroundColor: getColor(i === 0 ? 0 : intensity * Math.max(maxCount, 1)),
                  }}
                />
              ))}
            </div>
            <span>{t('overview.more')}</span>
          </div>
        </div>
      </div>
  );
}

function CalendarIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="text-gray-400"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

type SortMode = 'progress' | 'name';

function DroneFlightTimeList({
  drones,
  isLight,
  getDroneDisplayName,
  renameDrone,
  getDisplaySerial,
  hideSerialNumbers,
}: {
  drones: { droneModel: string; droneSerial: string | null; aircraftName: string | null; flightCount: number; totalDurationSecs: number; displayLabel: string }[];
  isLight: boolean;
  getDroneDisplayName: (serial: string, fallbackName: string) => string;
  renameDrone: (serial: string, displayName: string) => void;
  getDisplaySerial: (serial: string) => string;
  hideSerialNumbers: boolean;
}) {
  const { t } = useTranslation();
  const [editingSerial, setEditingSerial] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<SortMode>('progress');

  if (drones.length === 0) {
    return (
      <div className="card p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-white">{t('overview.droneFlightTime')}</h3>
        </div>
        <p className="text-sm text-gray-400">{t('overview.noDroneData')}</p>
      </div>
    );
  }

  // Find max duration for progress bar scaling
  let maxDuration = 0;
  for (const d of drones) {
    if (d.totalDurationSecs > maxDuration) maxDuration = d.totalDurationSecs;
  }

  // Sort drones: decommissioned always at bottom, then by selected criterion
  const sortedDrones = [...drones].sort((a, b) => {
    const aDecom = isDecommissioned(a.displayLabel);
    const bDecom = isDecommissioned(b.displayLabel);
    if (aDecom !== bDecom) return aDecom ? 1 : -1;
    if (sortMode === 'name') {
      const aName = a.droneSerial
        ? getDroneDisplayName(a.droneSerial, a.aircraftName || a.droneModel)
        : (a.aircraftName || a.droneModel);
      const bName = b.droneSerial
        ? getDroneDisplayName(b.droneSerial, b.aircraftName || b.droneModel)
        : (b.aircraftName || b.droneModel);
      return aName.localeCompare(bName);
    }
    // progress = by duration descending (default)
    return b.totalDurationSecs - a.totalDurationSecs;
  });

  const handleStartRename = (serial: string, fallbackName: string) => {
    setEditingSerial(serial);
    setDraftName(getDroneDisplayName(serial, fallbackName));
    setRenameError(null);
  };

  const handleSaveRename = (serial: string) => {
    const name = draftName.trim();
    if (name.length === 0) {
      setEditingSerial(null);
      setRenameError(null);
      return;
    }
    // If name equals the serial itself, just clear the mapping
    if (name === serial) {
      renameDrone(serial, '');
      setEditingSerial(null);
      setRenameError(null);
      return;
    }
    renameDrone(serial, name);
    setEditingSerial(null);
    setRenameError(null);
  };

  const handleCancelRename = () => {
    setEditingSerial(null);
    setDraftName('');
    setRenameError(null);
  };

  // Check for duplicate display names to show serial
  const displayNameCounts = new Map<string, number>();
  drones.forEach((d) => {
    const fallback = d.aircraftName || d.droneModel;
    const displayName = d.droneSerial ? getDroneDisplayName(d.droneSerial, fallback) : fallback;
    displayNameCounts.set(displayName, (displayNameCounts.get(displayName) || 0) + 1);
  });

  return (
    <div className="card p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-white">{t('overview.droneFlightTime')}</h3>
        <select
          value={sortMode}
          onChange={(e) => setSortMode(e.target.value as SortMode)}
          className="sort-select text-[10px] px-1.5 py-0.5 rounded border cursor-pointer outline-none"
        >
          <option value="progress">{t('overview.sortByProgress')}</option>
          <option value="name">{t('overview.sortByName')}</option>
        </select>
      </div>
      <div className="space-y-2 max-h-[200px] overflow-y-auto" style={{ padding: '0 8px 0 4px' }}>
        {sortedDrones.map((drone) => {
          const fallbackName = drone.aircraftName || drone.droneModel;
          const displayName = drone.droneSerial ? getDroneDisplayName(drone.droneSerial, fallbackName) : fallbackName;
          const hasDuplicate = (displayNameCounts.get(displayName) || 0) > 1;
          const isEditing = drone.droneSerial && editingSerial === drone.droneSerial;
          const progressPercent = (drone.totalDurationSecs / maxDuration) * 100;
          const decomm = isDecommissioned(drone.displayLabel);

          // Format duration as Xh Ym
          const hours = Math.floor(drone.totalDurationSecs / 3600);
          const minutes = Math.floor((drone.totalDurationSecs % 3600) / 60);
          const durationLabel = hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;

          return (
            <div key={drone.droneSerial || drone.droneModel}>
              {isEditing ? (
                <div className="mb-1">
                  <input
                    value={draftName}
                    onChange={(e) => {
                      setDraftName(e.target.value);
                      setRenameError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveRename(drone.droneSerial!);
                      if (e.key === 'Escape') handleCancelRename();
                    }}
                    className="input h-6 text-xs px-2 w-full"
                    placeholder={t('overview.droneName')}
                    autoFocus
                  />
                  <div className="flex items-center gap-2 mt-0.5">
                    <button
                      onClick={() => handleSaveRename(drone.droneSerial!)}
                      className="text-[10px] text-drone-primary hover:text-drone-primary/80"
                    >
                      {t('overview.save')}
                    </button>
                    <button
                      onClick={handleCancelRename}
                      className="text-[10px] text-gray-400 hover:text-gray-300"
                    >
                      {t('overview.cancel')}
                    </button>
                    {renameError && (
                      <span className="text-[10px] text-red-400">{renameError}</span>
                    )}
                  </div>
                </div>
              ) : (
                <div
                  className="grid items-center gap-1.5 text-xs"
                  style={{ gridTemplateColumns: '140px 1fr 120px' }}
                  title={!hideSerialNumbers && drone.droneSerial ? (displayName !== drone.droneSerial ? `${displayName} (${drone.droneSerial})` : drone.droneSerial) : undefined}
                >
                  <span
                    className={`text-gray-300 font-medium truncate flex items-center justify-end gap-1 ${drone.droneSerial ? 'group cursor-pointer' : ''}`}
                    onDoubleClick={() => drone.droneSerial && handleStartRename(drone.droneSerial, fallbackName)}
                  >
                    <span className="truncate">
                      {displayName}
                      {hasDuplicate && drone.droneSerial && (
                        <span className="text-gray-500 text-[10px] ml-1">({getDisplaySerial(drone.droneSerial)})</span>
                      )}
                    </span>
                    {drone.droneSerial && (
                      <button
                        onClick={() => handleStartRename(drone.droneSerial!, fallbackName)}
                        className="p-0.5 text-sky-400 flex-shrink-0"
                        title={t('overview.renameDrone')}
                      >
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" />
                        </svg>
                      </button>
                    )}
                  </span>
                  <div className="relative h-2 bg-gray-700/50 rounded-full overflow-hidden">
                    <div
                      className="absolute inset-y-0 left-0 rounded-full transition-all duration-500"
                      style={{
                        width: `${progressPercent}%`,
                        backgroundColor: decomm ? '#6b7280' : (isLight ? '#537bab' : '#78a1d3'),
                      }}
                    />
                  </div>
                  <span className="text-[10px] text-gray-400 text-right" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {durationLabel} · {t('overview.flightCount', { count: drone.flightCount })}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DonutChart({
  data,
  emptyMessage,
}: {
  data: { name: string; displayName?: string; value: number; decommissioned?: boolean }[];
  emptyMessage: string;
}) {
  const { t } = useTranslation();
  const themeMode = useFlightStore((state) => state.themeMode);
  const chartTheme = getChartTheme(resolveThemeMode(themeMode) === 'light');
  const chartRef = useRef<HTMLDivElement>(null);
  const [chartWidth, setChartWidth] = useState(0);

  useEffect(() => {
    if (!chartRef.current) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setChartWidth(entry.contentRect.width);
      }
    });
    observer.observe(chartRef.current);
    return () => observer.disconnect();
  }, []);

  if (data.length === 0) {
    return <p className="text-sm text-gray-400 text-center py-8">{emptyMessage}</p>;
  }

  const colors = chartSeriesColors;

  // Fixed chart height
  const chartHeight = 200;
  // Pie chart uses a square area based on height (with some padding)
  const pieSquareSize = chartHeight - 20; // 180px
  const pieCenter = pieSquareSize / 2 + 10; // Center in the square area (100px)
  // 15% larger than original (0.75 -> 0.8625, 0.5 -> 0.575)
  const pieOuterRadius = (pieSquareSize / 2) * 0.8625; // ~77.6px
  const pieInnerRadius = (pieSquareSize / 2) * 0.575; // ~51.75px
  // Gap between pie chart and legend
  const pieToLegendGap = 30;
  // Legend width is remaining space minus gap and padding
  const remainingSpace = chartWidth > 0 ? chartWidth - pieSquareSize - pieToLegendGap : 140;
  const legendWidth = Math.max(60, remainingSpace - 12); // 12px right padding
  // Position legend after pie + gap
  const legendLeft = pieSquareSize + pieToLegendGap;
  const labelByName = new Map(data.map((item) => [item.name, item.displayName ?? item.name]));
  const decommissionedByName = new Map(data.map((item) => [item.name, !!item.decommissioned]));

  const option = {
    textStyle: { fontFamily: chartFontFamily },
    tooltip: {
      trigger: 'item' as const,
      backgroundColor: chartTheme.background,
      borderColor: chartTheme.border,
      textStyle: { color: chartTheme.text },
      formatter: (params: { name: string; value: number; percent: number }) => {
        const label = labelByName.get(params.name) || params.name;
        return `<strong>${label}</strong><br/>${t('overview.donutTooltip', { value: params.value, percent: params.percent.toFixed(1) })}`;
      },
    },
    legend: {
      type: 'scroll' as const,
      orient: 'vertical' as const,
      left: legendLeft,
      top: 'center',
      width: legendWidth,
      pageTextStyle: { color: chartTheme.label },
      tooltip: { show: true },
      formatter: (name: string) => {
        const label = labelByName.get(name) || name;
        if (decommissionedByName.get(name)) {
          return `{decom|${label}}`;
        }
        return label;
      },
      textStyle: {
        color: chartTheme.label,
        fontSize: 11,
        overflow: 'truncate' as const,
        width: legendWidth - 24,
        rich: {
          decom: {
            color: chartTheme.label,
            fontSize: 11,
          },
        },
      },
    },
    series: [
      {
        type: 'pie' as const,
        radius: [pieInnerRadius, pieOuterRadius],
        center: [pieCenter, '50%'],
        avoidLabelOverlap: true,
        padAngle: 2,
        itemStyle: {
          borderRadius: 4,
          borderColor: 'transparent',
          borderWidth: 0,
        },
        label: { show: false },
        emphasis: {
          label: {
            show: false,
          },
          itemStyle: {
            shadowBlur: 10,
            shadowOffsetX: 0,
            shadowColor: 'rgba(0, 0, 0, 0.5)',
          },
        },
        labelLine: { show: false },
        data: (() => {
          let colorIdx = 0;
          return data.map((item) => {
            const color = item.decommissioned ? '#6b7280' : colors[colorIdx++ % colors.length];
            return {
              name: item.name,
              value: item.value,
              itemStyle: { color },
            };
          });
        })(),
      },
    ],
  };

  return (
    <div ref={chartRef}>
      <Chart option={option} style={{ height: chartHeight }} />
    </div>
  );
}

/**
 * Estimate the local hour of a flight from its UTC start time and takeoff coordinates.
 * Uses longitude / 15 approximation for timezone offset (same as Rust parser).
 */
function estimateLocalHour(startTime: string, homeLon: number | null | undefined): number {
  const dt = new Date(startTime);
  const utcHour = dt.getUTCHours();
  const tzOffsetHours = homeLon != null ? Math.round(homeLon / 15) : 0;
  return ((utcHour + tzOffsetHours) % 24 + 24) % 24;
}

/**
 * Polar area chart showing flight distribution across 24 hours of the day.
 * Each segment represents one hour; the radius encodes number of flights.
 */
function FlightTimeRadialChart({
  flights,
  emptyMessage,
}: {
  flights: Flight[];
  emptyMessage: string;
}) {
  const { t } = useTranslation();
  const themeMode = useFlightStore((state) => state.themeMode);
  const chartTheme = getChartTheme(resolveThemeMode(themeMode) === 'light');

  // Bucket flights into 24 hours
  const hourCounts = useMemo(() => {
    const counts = new Array(24).fill(0);
    flights.forEach((f) => {
      if (!f.startTime) return;
      const hour = estimateLocalHour(f.startTime, f.homeLon);
      counts[hour]++;
    });
    return counts;
  }, [flights]);

  const maxCount = Math.max(...hourCounts, 1);
  const hasData = hourCounts.some((c) => c > 0);

  if (!hasData) {
    return <p className="text-sm text-gray-400 text-center py-8">{emptyMessage}</p>;
  }

  // Hour labels for the angle axis (24h clock)
  const hourLabels = Array.from({ length: 24 }, (_, i) => {
    if (i === 0) return '12a';
    if (i === 6) return '6a';
    if (i === 12) return '12p';
    if (i === 18) return '6p';
    return '';
  });

  // Color gradient: cooler (night) -> warmer (day)
  const getBarColor = (hour: number) => {
    if (hour >= 6 && hour < 10) return '#b18c50';   // Morning - amber
    if (hour >= 10 && hour < 14) return '#739b91';   // Midday - teal
    if (hour >= 14 && hour < 18) return '#537bab';   // Afternoon - blue
    if (hour >= 18 && hour < 21) return '#8c84a6';   // Evening - purple
    return '#7b91ac';                                  // Night - indigo
  };

  const option = {
    textStyle: { fontFamily: chartFontFamily },
    tooltip: {
      trigger: 'item' as const,
      backgroundColor: chartTheme.background,
      borderColor: chartTheme.border,
      textStyle: { color: chartTheme.text },
      formatter: (params: { dataIndex: number; value: number }) => {
        const hour = params.dataIndex;
        const from = hour.toString().padStart(2, '0') + ':00';
        const to = ((hour + 1) % 24).toString().padStart(2, '0') + ':00';
        return `<strong>${from} - ${to}</strong><br/>${t('overview.radialTooltip', { count: params.value })}`;
      },
    },
    polar: {
      radius: ['15%', '85%'],
    },
    angleAxis: {
      type: 'category' as const,
      data: hourLabels,
      boundaryGap: true,
      axisTick: { show: false },
      axisLabel: {
        color: chartTheme.label,
        fontSize: 10,
        formatter: (value: string) => value,
      },
      axisLine: { lineStyle: { color: chartTheme.grid } },
      splitLine: { show: false },
      startAngle: 90,
    },
    radiusAxis: {
      type: 'value' as const,
      max: maxCount,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { show: false },
      splitLine: {
        lineStyle: { color: chartTheme.grid, type: 'dashed' as const },
      },
    },
    series: [
      {
        type: 'bar' as const,
        coordinateSystem: 'polar' as const,
        data: hourCounts.map((count, i) => ({
          value: count,
          itemStyle: {
            color: getBarColor(i),
            borderRadius: 2,
          },
        })),
        barWidth: '65%',
        emphasis: {
          itemStyle: {
            shadowBlur: 8,
            shadowColor: 'rgba(0, 0, 0, 0.4)',
          },
        },
      },
    ],
  };

  return (
    <Chart option={option} style={{ height: 200 }} />
  );
}

function BatteryHealthList({
  batteries,
  filteredFlights,
  isLight,
  getBatteryDisplayName,
  batteryNameMap,
  renameBattery,
  hideSerialNumbers,
}: {
  batteries: { batterySerial: string; flightCount: number; totalDurationSecs: number; maxCycleCount: number | null }[];
  filteredFlights: Flight[];
  isLight: boolean;
  getBatteryDisplayName: (serial: string) => string;
  batteryNameMap: Record<string, string>;
  renameBattery: (serial: string, displayName: string) => void;
  hideSerialNumbers: boolean;
}) {
  const { t } = useTranslation();
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const [editingSerial, setEditingSerial] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<SortMode>('progress');
  const [isExportingSummary, setIsExportingSummary] = useState(false);
  const [exportProgress, setExportProgress] = useState({ done: 0, total: 0, currentFile: '' });

  // Battery selection for capacity chart
  const [selectedCapBatteries, setSelectedCapBatteries] = useState<string[]>([]);
  const [capBatteryDropdownOpen, setCapBatteryDropdownOpen] = useState(false);
  const [capBatterySearch, setCapBatterySearch] = useState('');
  const capBatteryDropdownRef = useRef<HTMLDivElement>(null);
  const [defaultCapBatteryInitialized, setDefaultCapBatteryInitialized] = useState(false);

  // Determine the most recently used battery serial
  const mostRecentBatterySerial = useMemo(() => {
    let latest: string | null = null;
    let latestTime = -Infinity;
    for (const f of filteredFlights) {
      const serial = normalizeSerial(f.batterySerial);
      if (serial && f.startTime) {
        const t = Date.parse(f.startTime);
        if (Number.isFinite(t) && t > latestTime) {
          latestTime = t;
          latest = serial;
        }
      }
    }
    return latest;
  }, [filteredFlights]);

  // Fetch battery full capacity history for all batteries
  const [capacityHistory, setCapacityHistory] = useState<Map<string, [number, string, number][]>>(new Map());

  useEffect(() => {
    let cancelled = false;
    const fetchAll = async () => {
      const result = new Map<string, [number, string, number][]>();
      for (const bat of batteries) {
        try {
          const history = await getBatteryFullCapacityHistory(bat.batterySerial);
          if (!cancelled && history.length > 0) {
            result.set(bat.batterySerial, history);
          }
        } catch {
          // ignore failures for individual batteries
        }
      }
      if (!cancelled) {
        setCapacityHistory(result);
        // Initialize default selection to most recently used battery once data is available
        if (!defaultCapBatteryInitialized && mostRecentBatterySerial && result.has(mostRecentBatterySerial)) {
          setSelectedCapBatteries([mostRecentBatterySerial]);
          setDefaultCapBatteryInitialized(true);
        } else if (!defaultCapBatteryInitialized && result.size > 0) {
          // Fallback: pick the first battery with data
          const firstSerial = Array.from(result.keys())[0];
          setSelectedCapBatteries([firstSerial]);
          setDefaultCapBatteryInitialized(true);
        }
      }
    };
    if (batteries.length > 0) {
      fetchAll();
    } else {
      setCapacityHistory(new Map());
    }
    return () => { cancelled = true; };
  }, [batteries, mostRecentBatterySerial, defaultCapBatteryInitialized]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (capBatteryDropdownRef.current && !capBatteryDropdownRef.current.contains(e.target as Node)) {
        setCapBatteryDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Batteries that have capacity data (for the dropdown)
  const batteriesWithCapData = useMemo(() => {
    return batteries.filter((b) => capacityHistory.has(b.batterySerial));
  }, [batteries, capacityHistory]);

  const filteredCapBatteryOptions = useMemo(() => {
    let list = batteriesWithCapData;
    if (capBatterySearch.trim()) {
      const q = capBatterySearch.toLowerCase();
      list = list.filter((b) => {
        const name = getBatteryDisplayName(b.batterySerial).toLowerCase();
        return name.includes(q) || b.batterySerial.toLowerCase().includes(q);
      });
    }
    // Sort selected batteries to the top
    return [...list].sort((a, b) => {
      const aSelected = selectedCapBatteries.includes(a.batterySerial);
      const bSelected = selectedCapBatteries.includes(b.batterySerial);
      if (aSelected && !bSelected) return -1;
      if (!aSelected && bSelected) return 1;
      return 0;
    });
  }, [batteriesWithCapData, capBatterySearch, getBatteryDisplayName, selectedCapBatteries]);

  const toggleCapBattery = (serial: string) => {
    setSelectedCapBatteries((prev) =>
      prev.includes(serial) ? prev.filter((s) => s !== serial) : [...prev, serial],
    );
  };

  const capacitySeries = useMemo(() => {
    if (selectedCapBatteries.length === 0) return [];
    return selectedCapBatteries
      .filter((serial) => capacityHistory.has(serial))
      .flatMap((serial) => {
        const items = capacityHistory.get(serial)!;
        const data = items
          .map(([, startTime, maxCap]) => {
            const time = Date.parse(startTime);
            if (!Number.isFinite(time)) return null;
            return [time, Math.round(maxCap)] as [number, number];
          })
          .filter((p): p is [number, number] => p !== null);

        const displayName = getBatteryDisplayName(serial);
        const series: Array<{
          name: string;
          type: 'line' | 'scatter';
          smooth?: boolean;
          showSymbol?: boolean;
          symbolSize?: number;
          connectNulls?: boolean;
          data: [number, number][];
        }> = [];

        // Add line series only when there are at least 2 points
        if (data.length > 1) {
          series.push({
            name: displayName,
            type: 'line',
            smooth: true,
            showSymbol: false,
            connectNulls: true,
            data,
          });
        }

        // Always add scatter series
        series.push({
          name: displayName,
          type: 'scatter',
          symbolSize: 7,
          data,
        });

        return series;
      });
  }, [capacityHistory, getBatteryDisplayName, selectedCapBatteries]);

  if (batteries.length === 0) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">{t('overview.batteryHealth')}</h3>
        </div>
        <p className="text-sm text-gray-400">{t('overview.noBatteryDataAvailable')}</p>
      </div>
    );
  }

  // Estimate health based on flight count (assuming 400 cycles = end of life)
  const maxCycles = 400;

  // Sort batteries: decommissioned always at bottom, then by selected criterion
  const sortedBatteries = [...batteries].sort((a, b) => {
    const aDecom = isDecommissioned(getBatteryDisplayName(a.batterySerial));
    const bDecom = isDecommissioned(getBatteryDisplayName(b.batterySerial));
    if (aDecom !== bDecom) return aDecom ? 1 : -1;
    if (sortMode === 'name') {
      const aName = getBatteryDisplayName(a.batterySerial);
      const bName = getBatteryDisplayName(b.batterySerial);
      return aName.localeCompare(bName);
    }
    // progress = by health percentage ascending (lowest first = needs attention first)
    const healthA = a.maxCycleCount != null
      ? Math.max(0, 100 - (a.maxCycleCount / maxCycles) * 100)
      : Math.max(0, 100 - (a.flightCount / maxCycles) * 100);
    const healthB = b.maxCycleCount != null
      ? Math.max(0, 100 - (b.maxCycleCount / maxCycles) * 100)
      : Math.max(0, 100 - (b.flightCount / maxCycles) * 100);
    return healthA - healthB;
  });

  const handleStartRename = (serial: string) => {
    setEditingSerial(serial);
    setDraftName(getBatteryDisplayName(serial));
    setRenameError(null);
  };

  const handleSaveRename = (serial: string) => {
    const name = draftName.trim();
    if (name.length === 0) {
      setEditingSerial(null);
      setRenameError(null);
      return;
    }
    // If name equals the serial itself, just clear the mapping
    if (name === serial) {
      renameBattery(serial, '');
      setEditingSerial(null);
      setRenameError(null);
      return;
    }
    // Check uniqueness: name must not match any other battery's custom name or serial
    const otherSerials = batteries
      .map((b) => b.batterySerial)
      .filter((s) => s !== serial);
    const otherNames = otherSerials.map((s) => getBatteryDisplayName(s));
    if (otherNames.includes(name) || otherSerials.includes(name)) {
      setRenameError('Name must be unique across all batteries');
      return;
    }
    renameBattery(serial, name);
    setEditingSerial(null);
    setRenameError(null);
  };

  const handleCancelRename = () => {
    setEditingSerial(null);
    setDraftName('');
    setRenameError(null);
  };

  const handleDownloadSummary = async () => {
    if (isExportingSummary || filteredFlights.length === 0) return;

    const batteryFlights = filteredFlights.filter((flight) => getFlightBatterySerials(flight).length > 0);
    setIsExportingSummary(true);
    setExportProgress({ done: 0, total: batteryFlights.length, currentFile: '' });
    try {
      const flightSummaries: BatteryFlightSummary[] = [];
      for (let index = 0; index < batteryFlights.length; index += 1) {
        const flight = batteryFlights[index];
        setExportProgress({
          done: index,
          total: batteryFlights.length,
          currentFile: flight.displayName || flight.fileName || `#${flight.id}`,
        });
        try {
          const data = await getFlightData(flight.id, 999999999);
          flightSummaries.push(...summarizeBatteryFlights(data));
        } catch (error) {
          console.error(`Failed to process flight ${flight.id} for battery summary:`, error);
        }
      }

      setExportProgress({ done: batteryFlights.length, total: batteryFlights.length, currentFile: '' });
      const csv = buildBatterySummaryCsv(flightSummaries, batteryNameMap);
      const filename = getBatterySummaryFilename();
      downloadFile(filename, csv, 'text/csv;charset=utf-8');
    } catch (error) {
      console.error('Battery summary export failed:', error);
    } finally {
      setIsExportingSummary(false);
    }
  };

  const allCapY = capacitySeries.flatMap((s) => s.data.map((p: [number, number]) => p[1]));
  let capYMax = 5000;
  for (let i = 0; i < allCapY.length; i++) {
    if (allCapY[i] > capYMax) capYMax = allCapY[i];
  }

  const titleColor = getChartTheme(isLight).text;
  const axisLineColor = isLight ? '#d6dce3' : '#374151';
  const splitLineColor = isLight ? '#e3e7ec' : '#1f2937';
  const axisLabelColor = getChartTheme(isLight).label;
  const tooltipStyle = getChartTheme(isLight);

  const chartOption = {
    textStyle: { fontFamily: chartFontFamily },
    title: {
      text: t('overview.batteryCapacityHistory'),
      left: 'center',
      textStyle: { color: titleColor, fontSize: 12, fontWeight: 'normal' as const },
    },
    toolbox: {
      feature: {
        dataZoom: {
          yAxisIndex: 'none',
          title: { zoom: t('overview.dragToZoom'), back: t('overview.resetZoom') },
        },
      },
      right: 16,
      top: -4,
      itemSize: 13,
      iconStyle: {
        borderColor: isLight ? '#94a3b8' : '#6b7280',
      },
      emphasis: {
        iconStyle: {
          borderColor: isLight ? '#345e90' : '#537bab',
        },
      },
    },
    tooltip: {
      trigger: 'axis' as const,
      backgroundColor: tooltipStyle.background,
      borderColor: tooltipStyle.border,
      textStyle: { color: tooltipStyle.text },
      formatter: (params: Array<{ seriesName: string; value: [string, number] }>) => {
        if (!params?.length) return '';
        const dateLabel = params[0].value?.[0]
          ? formatDateNumeric(new Date(params[0].value[0]), dateLocale)
          : t('overview.unknownDate');
        // Deduplicate entries (line + scatter share the same name)
        const seen = new Set<string>();
        const lines = params
          .filter((item) => {
            if (seen.has(item.seriesName)) return false;
            seen.add(item.seriesName);
            return true;
          })
          .map((item) => `${item.seriesName}: ${item.value[1]} mAh`)
          .join('<br/>');
        return `<strong>${dateLabel}</strong><br/>${lines}`;
      },
    },
    legend: {
      type: 'scroll' as const,
      bottom: 0,
      data: [...new Set(capacitySeries.map((s) => s.name))],
      textStyle: { color: axisLabelColor, fontSize: 11 },
    },
    grid: { left: 16, right: 16, top: 46, bottom: 72, containLabel: true },
    xAxis: {
      type: 'time' as const,
      axisLine: { lineStyle: { color: axisLineColor } },
      axisLabel: { color: axisLabelColor, fontSize: 10 },
      splitLine: { lineStyle: { color: splitLineColor } },
    },
    yAxis: {
      type: 'value' as const,
      min: 250,
      max: capYMax,
      name: 'mAh',
      nameTextStyle: { color: axisLabelColor, fontSize: 10 },
      axisLine: { lineStyle: { color: axisLineColor } },
      axisLabel: { color: axisLabelColor, fontSize: 10 },
      splitLine: { lineStyle: { color: splitLineColor } },
    },
    dataZoom: [
      {
        type: 'inside' as const,
        xAxisIndex: 0,
        filterMode: 'filter' as const,
        zoomOnMouseWheel: 'ctrl',
        moveOnMouseWheel: false,
        moveOnMouseMove: true,
        preventDefaultMouseMove: false,
      },
      {
        type: 'slider' as const,
        xAxisIndex: 0,
        height: 18,
        bottom: 28,
        brushSelect: false,
        borderColor: isLight ? '#d6dce3' : '#374151',
        backgroundColor: isLight ? '#f1f3f5' : '#28313b',
        fillerColor: isLight ? 'rgba(52, 94, 144, 0.15)' : 'rgba(120, 161, 211, 0.2)',
        handleStyle: {
          color: isLight ? '#345e90' : '#537bab',
        },
        textStyle: {
          color: axisLabelColor,
        },
        dataBackground: {
          lineStyle: { color: isLight ? '#94a3b8' : '#4f5b6a' },
          areaStyle: { color: isLight ? '#d6dce3' : '#353d47' },
        },
        selectedDataBackground: {
          lineStyle: { color: isLight ? '#345e90' : '#537bab' },
          areaStyle: { color: isLight ? 'rgba(52, 94, 144, 0.1)' : 'rgba(120, 161, 211, 0.15)' },
        },
      },
    ],
    series: capacitySeries,
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-0">
        <h3 className="text-sm font-semibold text-white">{t('overview.batteryHealth')}</h3>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadSummary}
            disabled={isExportingSummary}
            className="text-[10px] px-2 py-1 rounded border border-drone-primary/60 text-drone-primary hover:bg-drone-primary/10 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {t('overview.downloadSummary')}
          </button>
          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="sort-select text-[10px] px-1.5 py-0.5 rounded border cursor-pointer outline-none"
          >
            <option value="progress">{t('overview.sortByProgress')}</option>
            <option value="name">{t('overview.sortByName')}</option>
          </select>
        </div>
      </div>
      <div className="space-y-2 max-h-[200px] overflow-y-auto" style={{ padding: '0 16px 0 10px' }}>
        {sortedBatteries.map((battery) => {
          const cycleCount = battery.maxCycleCount;
          const healthPercent = cycleCount != null
            ? Math.max(0, 100 - (cycleCount / maxCycles) * 100)
            : Math.max(0, 100 - (battery.flightCount / maxCycles) * 100);
          const displayName = getBatteryDisplayName(battery.batterySerial);
          const decomm = isDecommissioned(displayName);
          const healthColor = decomm
            ? '#6b7280'
            : healthPercent > 70 ? '#10b981' : healthPercent > 40 ? '#b18c50' : '#ef4444';
          const isEditing = editingSerial === battery.batterySerial;

          return (
            <div key={battery.batterySerial}>
              {isEditing ? (
                <div className="mb-1">
                  <input
                    value={draftName}
                    onChange={(e) => {
                      setDraftName(e.target.value);
                      setRenameError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveRename(battery.batterySerial);
                      if (e.key === 'Escape') handleCancelRename();
                    }}
                    className="input h-6 text-xs px-2 w-full"
                    placeholder={t('overview.batteryName')}
                    autoFocus
                  />
                  <div className="flex items-center gap-2 mt-0.5">
                    <button
                      onClick={() => handleSaveRename(battery.batterySerial)}
                      className="text-[10px] text-drone-primary hover:text-drone-primary/80"
                    >
                      {t('overview.save')}
                    </button>
                    <button
                      onClick={handleCancelRename}
                      className="text-[10px] text-gray-400 hover:text-gray-300"
                    >
                      {t('overview.cancel')}
                    </button>
                    {renameError && (
                      <span className="text-[10px] text-red-400">{renameError}</span>
                    )}
                  </div>
                </div>
              ) : (
                <div
                  className="flex items-center gap-1 md:gap-1.5 text-[10px] md:text-xs w-full overflow-hidden"
                  title={!hideSerialNumbers ? (displayName !== battery.batterySerial ? `${displayName} (${battery.batterySerial})` : battery.batterySerial) : undefined}
                >
                  <span
                    className="w-[85px] md:w-[160px] flex-shrink-0 text-gray-300 font-medium truncate flex items-center justify-start md:justify-end gap-1 group cursor-pointer"
                    onDoubleClick={() => handleStartRename(battery.batterySerial)}
                  >
                    <span className="truncate">{displayName}</span>
                    <button
                      onClick={() => handleStartRename(battery.batterySerial)}
                      className="p-0.5 text-sky-400 flex-shrink-0"
                      title={t('overview.renameBattery')}
                    >
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" />
                      </svg>
                    </button>
                  </span>
                  <div className="flex-1 min-w-[25px] relative h-2 bg-gray-700/50 rounded-full overflow-hidden mx-1">
                    <div
                      className="absolute inset-y-0 left-0 rounded-full transition-all duration-500"
                      style={{
                        width: `${healthPercent}%`,
                        backgroundColor: healthColor,
                      }}
                    />
                  </div>
                  <span className="w-[28px] md:w-[32px] flex-shrink-0 text-[10px] text-gray-500 text-right" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {healthPercent.toFixed(0)}%
                  </span>
                  <span className="hidden md:inline-block w-[110px] md:w-[200px] flex-shrink-0 text-gray-400 text-[9px] md:text-[10px] text-right md:text-left truncate">
                    {cycleCount != null
                      ? t('overview.cycleCountAndFlightsAndDuration', { cycles: cycleCount, flights: battery.flightCount, duration: formatDuration(battery.totalDurationSecs) })
                      : t('overview.flightsAndDuration', { n: battery.flightCount, duration: formatDuration(battery.totalDurationSecs) })}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Battery selector for capacity chart */}
      {batteriesWithCapData.length > 0 && (
        <div className="relative" ref={capBatteryDropdownRef}>
          <button
            onClick={() => setCapBatteryDropdownOpen((v) => !v)}
            className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border transition-colors"
            style={{
              borderColor: isLight ? '#d6dce3' : '#374151',
              background: isLight ? '#f8f9fa' : '#28313b',
              color: selectedCapBatteries.length > 0 ? (isLight ? '#0f172a' : '#e5e7eb') : (isLight ? '#94a3b8' : '#6b7280'),
            }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="7" width="16" height="10" rx="2" />
              <line x1="22" y1="11" x2="22" y2="13" />
            </svg>
            <span className="truncate max-w-[200px]">
              {selectedCapBatteries.length > 0
                ? selectedCapBatteries.map((s) => getBatteryDisplayName(s)).join(', ')
                : t('overview.selectBatteries')}
            </span>
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="flex-shrink-0">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
          {capBatteryDropdownOpen && (
            <div
              className="absolute z-50 mt-1 w-56 rounded-lg shadow-lg border overflow-hidden"
              style={{
                borderColor: isLight ? '#e3e7ec' : '#374151',
                background: isLight ? '#ffffff' : '#28313b',
              }}
            >
              <div className="p-1.5">
                <input
                  type="text"
                  value={capBatterySearch}
                  onChange={(e) => setCapBatterySearch(e.target.value)}
                  placeholder={t('overview.searchBatteries')}
                  className="w-full px-2 py-1 text-xs rounded border outline-none"
                  style={{
                    borderColor: isLight ? '#e3e7ec' : '#374151',
                    background: isLight ? '#f8f9fa' : '#0f172a',
                    color: isLight ? '#0f172a' : '#e5e7eb',
                  }}
                  autoFocus
                />
              </div>
              <div className="max-h-[160px] overflow-y-auto">
                {filteredCapBatteryOptions.length === 0 ? (
                  <p className="text-xs text-gray-500 px-3 py-2">{t('flightList.noMatchingBatteries')}</p>
                ) : (
                  filteredCapBatteryOptions.map((b) => {
                    const checked = selectedCapBatteries.includes(b.batterySerial);
                    return (
                      <button
                        key={b.batterySerial}
                        onClick={() => toggleCapBattery(b.batterySerial)}
                        className="flex items-center gap-2 w-full text-left px-3 py-1.5 text-xs transition-colors"
                        style={{
                          color: isLight ? '#0f172a' : '#e5e7eb',
                          background: checked
                            ? (isLight ? '#eff6ff' : 'rgba(120, 161, 211, 0.1)')
                            : 'transparent',
                        }}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded border flex items-center justify-center flex-shrink-0"
                          style={{
                            borderColor: checked ? '#537bab' : (isLight ? '#d6dce3' : '#4b5563'),
                            background: checked ? '#537bab' : 'transparent',
                          }}
                        >
                          {checked && (
                            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3">
                              <polyline points="20 6 9 17 4 12" />
                            </svg>
                          )}
                        </span>
                        <span className="truncate">{getBatteryDisplayName(b.batterySerial)}</span>
                      </button>
                    );
                  })
                )}
              </div>
              {selectedCapBatteries.length > 0 && (
                <div className="border-t px-2 py-1.5" style={{ borderColor: isLight ? '#e3e7ec' : '#374151' }}>
                  <button
                    onClick={() => setSelectedCapBatteries([])}
                    className="text-[10px] text-sky-500 hover:text-sky-400"
                  >
                    {t('overview.clearBatterySelection')}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {capacitySeries.length > 0 ? (
        <div className="h-[260px]">
          <Chart option={chartOption} notMerge={true} style={{ height: '100%' }} onChartReady={(chart) => {
            chart.dispatchAction({ type: 'takeGlobalCursor', key: 'dataZoomSelect', dataZoomSelectActive: true });
          }} />
        </div>
      ) : (
        <p className="text-xs text-gray-500">{t('overview.noCapacityData')}</p>
      )}

      {isExportingSummary && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-drone-surface border border-gray-700 rounded-xl p-6 min-w-[320px] shadow-2xl">
            <h3 className="text-lg font-semibold mb-4">{t('flightList.exportingFlights')}</h3>
            <div className="space-y-3">
              <div className="flex justify-between text-sm text-gray-400">
                <span>{t('flightList.progress')}</span>
                <span>{exportProgress.done} / {exportProgress.total}</span>
              </div>
              <div className="w-full bg-gray-700 rounded-full h-2 overflow-hidden">
                <div
                  className="h-full bg-drone-primary transition-all duration-300"
                  style={{
                    width: `${exportProgress.total > 0
                      ? (exportProgress.done / exportProgress.total) * 100
                      : 0}%`,
                  }}
                />
              </div>
              {exportProgress.currentFile && (
                <div className="text-xs text-gray-500 truncate">
                  {t('flightList.current')} {exportProgress.currentFile}
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

// =============================================================================
// Icons
// =============================================================================

function FlightIcon() {
  return (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.5}
        d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"
      />
    </svg>
  );
}

function DistanceIcon() {
  return (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.5}
        d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );
}

// function DataIcon() {
//   return (
//     <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
//       <path
//         strokeLinecap="round"
//         strokeLinejoin="round"
//         strokeWidth={1.5}
//         d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4m0 5c0 2.21-3.582 4-8 4s-8-1.79-8-4"
//       />
//     </svg>
//   );
// }

function CameraIcon() {
  return (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"
      />
      <circle cx="12" cy="13" r="3" strokeWidth={2} />
    </svg>
  );
}

function VideoIcon() {
  return (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"
      />
    </svg>
  );
}

function LightningIcon() {
  return (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M13 10V3L4 14h7v7l9-11h-7z"
      />
    </svg>
  );
}

function AltitudeIcon() {
  return (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M5 10l7-7 7 7M12 3v18"
      />
    </svg>
  );
}

function HomeDistanceIcon() {
  return (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"
      />
    </svg>
  );
}

function RouteIcon() {
  return (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l5.447 2.724A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"
      />
    </svg>
  );
}

function TimerIcon() {
  return (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );
}

function SpeedometerIcon() {
  return (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M12 12l4-4"
      />
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M3.34 17a10 10 0 1117.32 0"
      />
    </svg>
  );
}
