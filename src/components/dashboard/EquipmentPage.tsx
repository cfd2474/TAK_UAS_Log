import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog } from '@/components/ui/Dialog';
import { SortableTable, type TableColumn } from '@/components/ui/SortableTable';
import * as api from '@/lib/api';
import { useBatteryPairIndex } from '@/lib/batteryPairs';
import { equipmentAgencies, equipmentRows, type EquipmentRow } from '@/lib/equipment';
import { latestResets, type MaintenanceState } from '@/lib/maintenance';
import { formatDateDisplay, formatDistance, formatDuration, resolveThemeMode, type UnitPreferences } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { Equipment, EquipmentType, Flight, NewEquipment } from '@/types';
import { EquipmentForm, TYPE_LABEL } from './EquipmentForm';
import type { MaintainedRow } from './MaintenancePanel';
import { MaintenanceSection } from './MaintenanceSection';

type NamedRow = EquipmentRow & { name: string };

const URGENCY: Record<MaintenanceState, number> = { ok: 0, soon: 1, due: 2 };
const STATE_STYLE: Record<MaintenanceState, string> = {
  ok: 'bg-green-500/15 text-green-500',
  soon: 'bg-amber-500/15 text-amber-500',
  due: 'bg-red-500/15 text-red-500',
};
const EMPTY_TEXT: Record<EquipmentType, string> = {
  aircraft: 'equipment.noAircraft', battery: 'equipment.noBatteries', payload: 'equipment.noPayloads',
};
const isRetired = (row: EquipmentRow) => row.retired;
const isMaintained = (row: NamedRow): row is MaintainedRow & NamedRow => row.progress !== null && !row.retired;

/** The profile's equipment list; reloads whenever the flights change. */
function useEquipment(flights: Flight[]) {
  const [items, setItems] = useState<Equipment[] | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    try {
      setItems(await api.listEquipment());
      setFailed(false);
    } catch (error) {
      console.warn('Failed to load equipment:', error);
      setFailed(true);
    }
  }, []);
  useEffect(() => { void reload(); }, [reload, flights]);
  return { items, failed, reload };
}

/** The profile's aircraft, batteries and payloads, and their maintenance. Uses all flights, whatever the sidebar filters. */
export function EquipmentPage({ flights, unitPrefs }: { flights: Flight[]; unitPrefs: UnitPreferences }) {
  const { t } = useTranslation();
  const locale = useFlightStore((state) => state.locale);
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);
  const hideSerialNumbers = useFlightStore((state) => state.hideSerialNumbers);
  const getDisplaySerial = useFlightStore((state) => state.getDisplaySerial);
  const loadEquipmentNames = useFlightStore((state) => state.loadEquipmentNames);
  const thresholds = useFlightStore((state) => state.maintenanceThresholds);
  const legacyResets = useFlightStore((state) => state.legacyMaintenanceResets);
  const logs = useFlightStore((state) => state.maintenanceLogs);
  const isLight = resolveThemeMode(useFlightStore((state) => state.themeMode)) === 'light';
  const pairs = useBatteryPairIndex();
  const { items, failed, reload } = useEquipment(flights);
  const [tab, setTab] = useState<EquipmentType>('aircraft');
  const [editing, setEditing] = useState<NamedRow | 'new' | null>(null);

  const componentLabel = useCallback((component: string | null | undefined) => {
    if (!component) return '';
    if (component === 'camera' || component === 'gimbal') return t(`equipment.${component}`);
    return component.toUpperCase();
  }, [t]);
  const resets = useMemo(() => latestResets(legacyResets, logs), [legacyResets, logs]);
  const rows = useMemo<NamedRow[]>(() => {
    const serialOf = (row: EquipmentRow) => (row.item ? getDisplaySerial(row.item.serial) : '');
    const fallback: Record<EquipmentType, (row: EquipmentRow) => string> = {
      aircraft: (row) => row.aircraftName || row.model || serialOf(row),
      battery: serialOf,
      payload: (row) => row.model || componentLabel(row.item?.component) || serialOf(row),
    };
    return equipmentRows(items ?? [], flights, resets, thresholds, pairs)
      .map((row) => ({ ...row, name: row.item?.name || fallback[row.type](row) || '—' }));
  // getDisplaySerial reads hideSerialNumbers.
  }, [items, flights, resets, thresholds, pairs, getDisplaySerial, hideSerialNumbers, componentLabel]);
  const maintained = useMemo(() => rows.filter(isMaintained), [rows]);

  const refresh = async () => {
    setEditing(null);
    // The rest of the app shows equipment names too.
    await Promise.all([reload(), loadEquipmentNames()]);
  };
  const submit = async ({ type, serial, ...details }: NewEquipment) => {
    if (editing === 'new') {
      await api.createEquipment({ type, serial, ...details });
      setTab(type);
    } else if (editing) {
      // The retired mark is part of the name, so without one the aircraft would show as its serial.
      const name = details.name.trim() || (details.retired && type === 'aircraft' ? editing.name : '');
      await api.updateEquipment(type, serial, { ...details, name });
    }
    await refresh();
  };

  const nameColumn: TableColumn<NamedRow> = {
    key: 'name', label: t('equipment.name'), text: true, value: (row) => row.name,
    render: (row) => (
      <span className="inline-flex items-center gap-2" title={row.item?.notes || undefined}>
        {row.name}
        {row.item && (
          <button type="button" className="text-drone-primary hover:underline" onClick={() => setEditing(row)}>
            {t('pilots.editAction')}
          </button>
        )}
      </span>
    ),
  };
  const modelColumn: TableColumn<NamedRow> = { key: 'model', label: t('equipment.model'), text: true, value: (row) => row.model || null };
  const sharedColumns: TableColumn<NamedRow>[] = [
    {
      key: 'serial', label: t('equipment.serial'), text: true, value: (row) => row.item?.serial ?? null,
      render: (row) => (row.item ? getDisplaySerial(row.item.serial) : '—'),
    },
    {
      key: 'agency', label: t('pilots.agency'), text: true, value: (row) => row.agency || null,
      render: (row) => (row.agency && !row.item?.agency
        ? <span className="italic" title={t('equipment.agencyDetected')}>{row.agency}</span>
        : row.agency || '—'),
    },
  ];
  const usageColumns: TableColumn<NamedRow>[] = [
    { key: 'flights', label: t('pilots.flights'), value: (row) => row.flights, render: (row) => row.flights.toLocaleString(locale) },
    { key: 'time', label: t('pilots.flightTime'), value: (row) => row.durationSecs, render: (row) => formatDuration(row.durationSecs) },
    { key: 'distance', label: t('pilots.distance'), value: (row) => row.distanceM, render: (row) => formatDistance(row.distanceM, unitPrefs.distance, locale) },
    {
      key: 'last', label: t('pilots.lastFlight'), value: (row) => row.lastFlight,
      render: (row) => (row.lastFlight === null ? '—' : formatDateDisplay(new Date(row.lastFlight), dateLocale, appLanguage)),
    },
    {
      key: 'maintenance', label: t('overview.maintenance'), value: (row) => (row.state ? URGENCY[row.state] : null),
      render: (row) => {
        if (row.retired) return t('equipment.retired');
        if (!row.state || !row.progress) return '—';
        const limits = thresholds[row.type];
        return (
          <span
            className={`px-1.5 py-0.5 rounded font-medium ${STATE_STYLE[row.state]}`}
            title={`${row.progress.flights}/${limits.flights} · ${row.progress.airtime.toFixed(1)}/${limits.airtime} h`}
          >
            {t(`equipment.${row.state}`)}
          </span>
        );
      },
    },
  ];
  const ownColumns: Record<EquipmentType, TableColumn<NamedRow>[]> = {
    aircraft: [modelColumn],
    battery: [modelColumn, { key: 'cycles', label: t('equipment.cycles'), value: (row) => row.cycles }],
    payload: [
      { key: 'part', label: t('equipment.type'), text: true, value: (row) => componentLabel(row.item?.component) || null },
      modelColumn,
    ],
  };
  const columns = [nameColumn, ...ownColumns[tab], ...sharedColumns, ...usageColumns];
  const shown = rows.filter((row) => row.type === tab);

  return (
    <div className="w-full min-w-0 px-4 pt-4 pb-24 space-y-5">
      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <h2 className="text-base font-semibold text-white mr-2">{t('equipment.title')}</h2>
          {(Object.keys(TYPE_LABEL) as EquipmentType[]).map((type) => {
            const ofType = rows.filter((row) => row.type === type);
            const due = ofType.filter((row) => row.state === 'due').length;
            return (
              <button
                key={type}
                type="button"
                aria-pressed={tab === type}
                onClick={() => setTab(type)}
                className={`px-2 py-1 text-xs rounded border transition-colors ${tab === type
                  ? 'border-drone-primary bg-drone-primary/20 text-white'
                  : 'border-gray-600 text-gray-300 hover:text-white'}`}
              >
                {t(TYPE_LABEL[type])} ({ofType.length})
                {due > 0 && <span className="ml-1.5 text-red-500">{t('equipment.dueCount', { count: due })}</span>}
              </button>
            );
          })}
          <button type="button" onClick={() => setEditing('new')} className="ml-auto text-sm text-drone-primary hover:underline">
            + {t('equipment.add')}
          </button>
        </div>
        <p className="text-xs text-gray-500 mb-3">{t('equipment.scope')}</p>
        {failed && (
          <p role="alert" className="mb-3 text-xs text-red-400">
            {t('equipment.loadFailed')}{' '}
            <button type="button" className="underline" onClick={() => void reload()}>{t('flightDetails.retry')}</button>
          </p>
        )}
        {shown.length > 0 ? (
          <SortableTable key={tab} label={t(TYPE_LABEL[tab])} columns={columns} rows={shown} rowKey={(row) => row.key} initialSort="time" isInactive={isRetired} />
        ) : items && <p className="text-sm text-gray-400">{t(EMPTY_TEXT[tab])}</p>}
      </div>
      <MaintenanceSection rows={maintained} pairs={pairs} isLight={isLight} />
      {editing && (
        <Dialog title={t(editing === 'new' ? 'equipment.add' : 'equipment.edit')} onClose={() => setEditing(null)}>
          <EquipmentForm
            item={(editing !== 'new' && editing.item) || undefined}
            initialType={tab}
            fallbackName={editing === 'new' ? undefined : editing.name}
            displaySerial={editing !== 'new' && editing.item ? getDisplaySerial(editing.item.serial) : undefined}
            agencies={equipmentAgencies(items ?? [], flights)}
            onSubmit={submit}
            onDelete={editing !== 'new' && editing.item?.flightIds.length === 0
              ? async () => { await api.deleteEquipment(editing.type, editing.item!.serial); await refresh(); }
              : undefined}
            onCancel={() => setEditing(null)}
          />
        </Dialog>
      )}
    </div>
  );
}
