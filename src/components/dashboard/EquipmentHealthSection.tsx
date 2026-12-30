import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HealthBadge } from '@/components/ui/HealthBadge';
import { SortableTable, type TableColumn, type TableSort } from '@/components/ui/SortableTable';
import type { NamedEquipmentRow } from '@/lib/equipment';
import {
  aircraftSummary, alertText, batterySummary, RECENT_FLIGHTS, severity,
  type AircraftSummary, type BatterySummary, type HealthBySerial,
} from '@/lib/equipmentHealth';
import { fmtNum } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { Flight } from '@/types';
import { EquipmentHealthDialog } from './EquipmentHealthDialog';

type BatteryRow = NamedEquipmentRow & BatterySummary;
type AircraftRow = NamedEquipmentRow & AircraftSummary;

const WORST_FIRST: TableSort = { key: 'status', descending: true };
const isRetired = (row: NamedEquipmentRow) => row.retired;

interface EquipmentHealthSectionProps {
  rows: NamedEquipmentRow[];
  /** As recorded, for the history. Null until loaded. */
  health: HealthBySerial | null;
  /** Without what was dismissed, for the condition. */
  current: HealthBySerial | null;
  failed: boolean;
  onRetry: () => void;
  flights: Flight[];
  onOpenFlight: (flightId: number) => void;
}

/** Condition of each battery and aircraft in its latest flights. */
export function EquipmentHealthSection({ rows, health, current, failed, onRetry, flights, onOpenFlight }: EquipmentHealthSectionProps) {
  const { t } = useTranslation();
  const locale = useFlightStore((state) => state.locale);
  const [batterySort, setBatterySort] = useState(WORST_FIRST);
  const [aircraftSort, setAircraftSort] = useState(WORST_FIRST);
  const [selected, setSelected] = useState<NamedEquipmentRow | null>(null);

  // Aircraft without a serial cannot be told apart, so they have no condition of their own.
  const batteries = useMemo<BatteryRow[]>(() => (current ? rows : []).flatMap((row) => (
    row.type === 'battery' && row.item ? [{ ...row, ...batterySummary(current?.battery.get(row.item.serial)) }] : [])), [rows, current]);
  const aircraft = useMemo<AircraftRow[]>(() => (current ? rows : []).flatMap((row) => (
    row.type === 'aircraft' && row.item ? [{ ...row, ...aircraftSummary(current?.aircraft.get(row.item.serial)) }] : [])), [rows, current]);

  const number = (value: number | null, decimals: number, unit = '') =>
    (value === null ? '—' : `${fmtNum(value, decimals, locale)} ${unit}`.trim());
  const nameColumn: TableColumn<NamedEquipmentRow> = {
    key: 'name', label: t('equipment.name'), text: true, value: (row) => row.name,
    render: (row) => (
      <span className="inline-flex items-center gap-2">
        {row.name}
        {row.flights > 0 && (
          <button type="button" className="text-drone-primary hover:underline" onClick={() => setSelected(row)}>{t('health.history')}</button>
        )}
      </span>
    ),
  };
  const statusColumn: TableColumn<NamedEquipmentRow & Pick<BatterySummary, 'level'>> = {
    key: 'status', label: t('health.status'), value: (row) => severity(row.level), render: (row) => <HealthBadge level={row.level} />,
  };
  const batteryColumns: TableColumn<BatteryRow>[] = [
    nameColumn,
    statusColumn,
    { key: 'spread', label: t('health.typicalSpread'), value: (row) => row.typicalSpreadMv, render: (row) => number(row.typicalSpreadMv, 0, 'mV') },
    {
      key: 'trend', label: t('health.trend'), value: (row) => row.trendMv,
      render: ({ trendMv }) => (
        <span title={t('health.trendNote', { flights: RECENT_FLIGHTS })}>
          {trendMv === 0 ? t('health.steady') : `${trendMv === null ? '' : trendMv > 0 ? '+' : '−'}${number(trendMv && Math.abs(trendMv), 0, 'mV')}`}
        </span>
      ),
    },
    { key: 'lowest', label: t('health.lowestCell'), value: (row) => row.lowestV, render: (row) => number(row.lowestV, 2, 'V') },
    { key: 'weakest', label: t('health.weakestCell'), value: (row) => row.weakestCell },
    { key: 'capacity', label: t('flightDetails.fullCapacity'), value: (row) => row.fullCapacity, render: (row) => number(row.fullCapacity, 0) },
    { key: 'cycles', label: t('equipment.cycles'), value: (row) => row.cycleCount },
  ];
  const aircraftColumns: TableColumn<AircraftRow>[] = [
    nameColumn,
    statusColumn,
    { key: 'warnings', label: t('health.warnings'), value: (row) => row.level && row.warnings },
    { key: 'latest', label: t('health.latestWarning'), text: true, value: (row) => row.latest && alertText(row.latest) },
  ];
  const records = selected?.item && health;

  if (!failed && batteries.length + aircraft.length === 0) return null;
  return (
    <section className="card p-4" aria-label={t('health.title')}>
      <h2 className="text-base font-semibold text-white mb-1">{t('health.title')}</h2>
      <p className="text-xs text-gray-500">{t('health.scope', { flights: RECENT_FLIGHTS })}</p>
      {failed && (
        <p role="alert" className="mt-3 text-xs text-red-400">
          {t('health.loadFailed')}{' '}
          <button type="button" className="underline" onClick={onRetry}>{t('flightDetails.retry')}</button>
        </p>
      )}
      {batteries.length > 0 && (
        <>
          <h3 className="mt-4 mb-1 text-sm font-semibold text-white">{t('equipment.batteries')}</h3>
          <SortableTable
            label={`${t('health.title')} · ${t('equipment.batteries')}`} columns={batteryColumns} rows={batteries}
            rowKey={(row) => row.key} sort={batterySort} onSort={setBatterySort} isInactive={isRetired}
          />
        </>
      )}
      {aircraft.length > 0 && (
        <>
          <h3 className="mt-4 mb-1 text-sm font-semibold text-white">{t('equipment.aircraft')}</h3>
          <SortableTable
            label={`${t('health.title')} · ${t('equipment.aircraft')}`} columns={aircraftColumns} rows={aircraft}
            rowKey={(row) => row.key} sort={aircraftSort} onSort={setAircraftSort} isInactive={isRetired}
          />
        </>
      )}
      {records && selected?.item && (
        <EquipmentHealthDialog
          name={selected.name}
          batteryRecords={selected.type === 'battery' ? records.battery.get(selected.item.serial) ?? [] : undefined}
          aircraftRecords={selected.type === 'aircraft' ? records.aircraft.get(selected.item.serial) ?? [] : undefined}
          flights={flights}
          onOpenFlight={onOpenFlight}
          onClose={() => setSelected(null)}
        />
      )}
    </section>
  );
}
