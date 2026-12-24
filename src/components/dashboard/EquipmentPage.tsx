import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SortableTable, type TableColumn } from '@/components/ui/SortableTable';
import { getPairedBatteryDisplayName, useBatteryPairIndex } from '@/lib/batteryPairs';
import { aircraftUsage, batteryUsage, type AircraftUsage, type BatteryUsage, type EquipmentUsage } from '@/lib/equipment';
import {
  aircraftProgress, batteryProgress, latestResets, maintenanceState,
  type MaintenanceProgress, type MaintenanceState, type MaintenanceThresholds,
} from '@/lib/maintenance';
import { formatDateDisplay, formatDistance, formatDuration, isDecommissioned, resolveThemeMode, type UnitPreferences } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { Flight } from '@/types';
import { MaintenanceSection } from './MaintenanceSection';
import { RenameDialog } from './RenameDialog';

type Tab = 'aircraft' | 'batteries';
/** `progress` is null for equipment without a serial, which cannot have maintenance recorded. */
interface Tracked { name: string; progress: MaintenanceProgress | null; state: MaintenanceState | null }
type AircraftRow = AircraftUsage & Tracked;
type BatteryRow = BatteryUsage & Tracked & { label: string };

const URGENCY: Record<MaintenanceState, number> = { ok: 0, soon: 1, due: 2 };
const STATE_STYLE: Record<MaintenanceState, string> = {
  ok: 'bg-green-500/15 text-green-500',
  soon: 'bg-amber-500/15 text-amber-500',
  due: 'bg-red-500/15 text-red-500',
};
const isRetired = (row: Tracked) => isDecommissioned(row.name);

/** The profile's aircraft and batteries, and their maintenance. Uses all flights, whatever the sidebar filters. */
export function EquipmentPage({ flights, unitPrefs }: { flights: Flight[]; unitPrefs: UnitPreferences }) {
  const { t } = useTranslation();
  const locale = useFlightStore((state) => state.locale);
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);
  const droneNameMap = useFlightStore((state) => state.droneNameMap);
  const batteryNameMap = useFlightStore((state) => state.batteryNameMap);
  const hideSerialNumbers = useFlightStore((state) => state.hideSerialNumbers);
  const getDroneDisplayName = useFlightStore((state) => state.getDroneDisplayName);
  const getBatteryDisplayName = useFlightStore((state) => state.getBatteryDisplayName);
  const getDisplaySerial = useFlightStore((state) => state.getDisplaySerial);
  const renameDrone = useFlightStore((state) => state.renameDrone);
  const renameBattery = useFlightStore((state) => state.renameBattery);
  const thresholds = useFlightStore((state) => state.maintenanceThresholds);
  const legacyResets = useFlightStore((state) => state.legacyMaintenanceResets);
  const logs = useFlightStore((state) => state.maintenanceLogs);
  const isLight = resolveThemeMode(useFlightStore((state) => state.themeMode)) === 'light';
  const pairs = useBatteryPairIndex();
  const [tab, setTab] = useState<Tab>('aircraft');
  const [renaming, setRenaming] = useState<{ type: Tab; serial: string; current: string } | null>(null);

  const aircraft = useMemo(() => aircraftUsage(flights), [flights]);
  const batteries = useMemo(() => batteryUsage(flights), [flights]);
  const resets = useMemo(() => latestResets(legacyResets, logs), [legacyResets, logs]);

  const aircraftRows = useMemo<AircraftRow[]>(() => aircraft.map((entry) => {
    const fallback = entry.aircraftName || entry.model || '—';
    const progress = entry.serial ? aircraftProgress(entry.serial, flights, resets) : null;
    return {
      ...entry,
      name: entry.serial ? getDroneDisplayName(entry.serial, fallback) : fallback,
      progress,
      state: progress && maintenanceState(progress, thresholds.aircraft),
    };
  // The name map is what getDroneDisplayName reads.
  }), [aircraft, flights, resets, thresholds, getDroneDisplayName, droneNameMap]);
  const batteryRows = useMemo<BatteryRow[]>(() => batteries.map((entry) => {
    const progress = batteryProgress(entry.serial, flights, resets, pairs);
    return {
      ...entry,
      label: getBatteryDisplayName(entry.serial),
      // The pair's name decides whether maintenance treats it as retired.
      name: getPairedBatteryDisplayName(entry.serial, pairs, getBatteryDisplayName),
      progress,
      state: maintenanceState(progress, thresholds.battery),
    };
  }), [batteries, flights, resets, pairs, thresholds, getBatteryDisplayName, batteryNameMap, hideSerialNumbers]);

  const dueCount = (rows: Tracked[]) => rows.filter((row) => row.state === 'due' && !isRetired(row)).length;

  const usageColumns = <T extends EquipmentUsage>(): TableColumn<T>[] => [
    { key: 'flights', label: t('pilots.flights'), value: (row) => row.flights, render: (row) => row.flights.toLocaleString(locale) },
    { key: 'time', label: t('pilots.flightTime'), value: (row) => row.durationSecs, render: (row) => formatDuration(row.durationSecs) },
    { key: 'distance', label: t('pilots.distance'), value: (row) => row.distanceM, render: (row) => formatDistance(row.distanceM, unitPrefs.distance, locale) },
    {
      key: 'last', label: t('pilots.lastFlight'), value: (row) => row.lastFlight,
      render: (row) => (row.lastFlight === null ? '—' : formatDateDisplay(new Date(row.lastFlight), dateLocale, appLanguage)),
    },
  ];
  const stateColumn = <T extends Tracked>(limits: MaintenanceThresholds): TableColumn<T> => ({
    key: 'maintenance', label: t('overview.maintenance'),
    value: (row) => (row.state && !isRetired(row) ? URGENCY[row.state] : null),
    render: (row) => {
      if (isRetired(row)) return t('equipment.retired');
      if (!row.state || !row.progress) return '—';
      return (
        <span
          className={`px-1.5 py-0.5 rounded font-medium ${STATE_STYLE[row.state]}`}
          title={`${row.progress.flights}/${limits.flights} · ${row.progress.airtime.toFixed(1)}/${limits.airtime} h`}
        >
          {t(`equipment.${row.state}`)}
        </span>
      );
    },
  });
  const nameCell = (type: Tab, serial: string | null, name: string) => (
    <span className="inline-flex items-center gap-2">
      {name}
      {serial && (
        <button
          type="button"
          className="text-drone-primary hover:underline"
          onClick={() => setRenaming({
            type, serial, current: (type === 'aircraft' ? droneNameMap : batteryNameMap)[serial] ?? '',
          })}
        >
          {t('equipment.rename')}
        </button>
      )}
    </span>
  );

  const aircraftColumns: TableColumn<AircraftRow>[] = [
    { key: 'name', label: t('equipment.name'), text: true, value: (row) => row.name, render: (row) => nameCell('aircraft', row.serial, row.name) },
    { key: 'model', label: t('equipment.model'), text: true, value: (row) => row.model || null },
    { key: 'serial', label: t('equipment.serial'), text: true, value: (row) => row.serial, render: (row) => (row.serial ? getDisplaySerial(row.serial) : '—') },
    ...usageColumns<AircraftRow>(),
    stateColumn<AircraftRow>(thresholds.aircraft),
  ];
  const batteryColumns: TableColumn<BatteryRow>[] = [
    { key: 'name', label: t('equipment.name'), text: true, value: (row) => row.label, render: (row) => nameCell('batteries', row.serial, row.label) },
    { key: 'serial', label: t('equipment.serial'), text: true, value: (row) => row.serial, render: (row) => getDisplaySerial(row.serial) },
    { key: 'cycles', label: t('equipment.cycles'), value: (row) => row.cycles },
    ...usageColumns<BatteryRow>(),
    stateColumn<BatteryRow>(thresholds.battery),
  ];
  const tabs: { id: Tab; count: number; due: number }[] = [
    { id: 'aircraft', count: aircraftRows.length, due: dueCount(aircraftRows) },
    { id: 'batteries', count: batteryRows.length, due: dueCount(batteryRows) },
  ];
  const empty = <p className="text-sm text-gray-400">{t(tab === 'aircraft' ? 'equipment.noAircraft' : 'equipment.noBatteries')}</p>;

  return (
    <div className="w-full min-w-0 px-4 pt-4 pb-24 space-y-5">
      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <h2 className="text-base font-semibold text-white mr-2">{t('equipment.title')}</h2>
          {tabs.map(({ id, count, due }) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => setTab(id)}
              className={`px-2 py-1 text-xs rounded border transition-colors ${tab === id
                ? 'border-drone-primary bg-drone-primary/20 text-white'
                : 'border-gray-600 text-gray-300 hover:text-white'}`}
            >
              {t(`equipment.${id}`)} ({count})
              {due > 0 && <span className="ml-1.5 text-red-500">{t('equipment.dueCount', { count: due })}</span>}
            </button>
          ))}
        </div>
        <p className="text-xs text-gray-500 mb-3">{t('equipment.scope')}</p>
        {tab === 'aircraft' ? (aircraftRows.length === 0 ? empty : (
          <SortableTable key="aircraft" label={t('equipment.aircraft')} columns={aircraftColumns} rows={aircraftRows} rowKey={(row) => row.key} initialSort="time" isInactive={isRetired} />
        )) : (batteryRows.length === 0 ? empty : (
          <SortableTable key="batteries" label={t('equipment.batteries')} columns={batteryColumns} rows={batteryRows} rowKey={(row) => row.serial} initialSort="time" isInactive={isRetired} />
        ))}
      </div>
      <MaintenanceSection aircraft={aircraft} batteries={batteries} flights={flights} resets={resets} isLight={isLight} />
      {renaming && (
        <RenameDialog
          serial={getDisplaySerial(renaming.serial)}
          current={renaming.current}
          onSave={(name) => (renaming.type === 'aircraft' ? renameDrone : renameBattery)(renaming.serial, name)}
          onClose={() => setRenaming(null)}
        />
      )}
    </div>
  );
}
