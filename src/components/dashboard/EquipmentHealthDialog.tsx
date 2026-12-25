import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog } from '@/components/ui/Dialog';
import { HealthBadge } from '@/components/ui/HealthBadge';
import { SortableTable, type TableColumn, type TableSort } from '@/components/ui/SortableTable';
import { alertText, batteryFindings, severity, type BatteryRecord } from '@/lib/equipmentHealth';
import { flightDetailUnit } from '@/lib/flightDetailUnits';
import { fmtNum, formatDateDisplay } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { Flight, FlightHealth, HealthLevel } from '@/types';

const NEWEST_FIRST: TableSort = { key: 'date', descending: true };

interface HealthTableProps<T> {
  name: string;
  records: T[];
  healthOf: (record: T) => FlightHealth;
  levelOf: (record: T) => HealthLevel | null;
  /** What was found in the flight, one line each. */
  findingsOf: (record: T) => string[];
  figures: TableColumn<T>[];
  flights: Flight[];
  onOpenFlight: (flightId: number) => void;
}

/** One row per flight; the flight name opens it. */
function HealthTable<T>({ name, records, healthOf, levelOf, findingsOf, figures, flights, onOpenFlight }: HealthTableProps<T>) {
  const { t } = useTranslation();
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);
  const [sort, setSort] = useState(NEWEST_FIRST);
  const flightById = useMemo(() => new Map(flights.map((flight) => [flight.id, flight])), [flights]);
  const flightOf = (record: T) => flightById.get(healthOf(record).flightId);
  const startOf = (record: T) => {
    const start = Date.parse(flightOf(record)?.startTime ?? '');
    return Number.isNaN(start) ? null : start;
  };
  const nameOf = (record: T) => flightOf(record)?.displayName || flightOf(record)?.fileName || `#${healthOf(record).flightId}`;

  const columns: TableColumn<T>[] = [
    {
      key: 'date', label: t('flightList.date'), text: true, value: startOf,
      render: (record) => {
        const start = startOf(record);
        return start === null ? '—' : formatDateDisplay(new Date(start), dateLocale, appLanguage);
      },
    },
    {
      key: 'flight', label: t('flightList.flightName'), text: true, value: nameOf,
      render: (record) => (
        <button
          type="button"
          className="max-w-[16rem] truncate align-bottom text-drone-primary hover:underline"
          title={nameOf(record)}
          onClick={() => onOpenFlight(healthOf(record).flightId)}
        >
          {nameOf(record)}
        </button>
      ),
    },
    { key: 'status', label: t('health.status'), value: (record) => severity(levelOf(record)), render: (record) => <HealthBadge level={levelOf(record)} /> },
    ...figures,
    {
      key: 'findings', label: t('health.findings'), text: true, value: (record) => findingsOf(record).join('; ') || null,
      render: (record) => {
        const findings = findingsOf(record);
        if (!findings.length) return '—';
        return <ul className="w-72 whitespace-normal">{findings.map((finding, index) => <li key={index}>{finding}</li>)}</ul>;
      },
    },
  ];
  return (
    <SortableTable
      label={`${t('health.history')} · ${name}`} columns={columns} rows={records}
      rowKey={(record) => String(healthOf(record).flightId)} sort={sort} onSort={setSort}
    />
  );
}

interface EquipmentHealthDialogProps {
  name: string;
  /** Give one of the two. */
  batteryRecords?: BatteryRecord[];
  aircraftRecords?: FlightHealth[];
  flights: Flight[];
  onOpenFlight: (flightId: number) => void;
  onClose: () => void;
}

/** Health of one battery or aircraft in each of its flights. */
export function EquipmentHealthDialog({ name, batteryRecords, aircraftRecords, flights, onOpenFlight, onClose }: EquipmentHealthDialogProps) {
  const { t } = useTranslation();
  const locale = useFlightStore((state) => state.locale);
  const temperature = flightDetailUnit('temperature', useFlightStore((state) => state.unitPrefs));
  const figure = (key: string, label: string, valueOf: (record: BatteryRecord) => number | null | undefined, decimals = 0, unit = ''): TableColumn<BatteryRecord> => ({
    key, label,
    value: (record) => valueOf(record) ?? null,
    render: (record) => {
      const value = valueOf(record);
      return value == null ? '—' : `${fmtNum(value, decimals, locale)} ${unit}`.trim();
    },
  });

  return (
    <Dialog title={`${t('health.history')} · ${name}`} onClose={onClose} width="max-w-6xl">
      {batteryRecords && (
        <HealthTable
          name={name} records={batteryRecords} flights={flights} onOpenFlight={onOpenFlight}
          healthOf={(record) => record.health}
          levelOf={(record) => record.battery.level}
          findingsOf={(record) => batteryFindings(record, t, locale)}
          figures={[
            figure('typical', t('health.typicalSpread'), ({ battery }) => battery.balance?.typicalSpreadMv, 0, 'mV'),
            figure('max', t('health.maxSpread'), ({ battery }) => battery.balance?.maxSpreadMv, 0, 'mV'),
            figure('lowest', t('health.lowestCell'), ({ battery }) => battery.balance?.lowestV, 2, 'V'),
            figure('weakest', t('health.weakestCell'), ({ battery }) => battery.balance?.weakestCell),
            figure('temperature', t('health.maxTemperature'), ({ battery }) => (
              battery.maxTemperature == null ? null : battery.maxTemperature * temperature.factor + temperature.offset), 0, temperature.unit),
            figure('cycles', t('equipment.cycles'), ({ battery }) => battery.cycleCount),
          ]}
        />
      )}
      {aircraftRecords && (
        <HealthTable
          name={name} records={aircraftRecords} flights={flights} onOpenFlight={onOpenFlight}
          healthOf={(record) => record}
          levelOf={(record) => record.aircraftLevel}
          findingsOf={(record) => record.aircraftAlerts.map(alertText)}
          figures={[{ key: 'firmware', label: t('flightDetails.firmware'), text: true, value: (record) => record.firmware.aircraft ?? null }]}
        />
      )}
      <button type="button" autoFocus onClick={onClose} className="self-end px-3 py-1.5 text-sm text-gray-300 hover:text-white">{t('manager.close')}</button>
    </Dialog>
  );
}
