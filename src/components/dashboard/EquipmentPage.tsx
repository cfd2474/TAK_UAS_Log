import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog } from '@/components/ui/Dialog';
import { SortableTable, type TableColumn, type TableSort } from '@/components/ui/SortableTable';
import * as api from '@/lib/api';
import { latestApp, latestFirmware } from '@/lib/equipmentHealth';
import { openDefects } from '@/lib/defects';
import { equipmentAgencies, type EquipmentRow, type NamedEquipmentRow } from '@/lib/equipment';
import { mostUrgent, STATE_URGENCY } from '@/lib/maintenance';
import { formatDateDisplay, formatDistance, formatDuration, resolveThemeMode, type UnitPreferences } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { EquipmentType, Flight, NewEquipment } from '@/types';
import { AircraftImportDialog } from './AircraftImportDialog';
import { OpenDefectsBadge } from './DefectBadge';
import { DefectSection } from './DefectSection';
import { EquipmentForm, TYPE_LABEL } from './EquipmentForm';
import { EquipmentHealthSection } from './EquipmentHealthSection';
import { ExpiryDate } from './ExpiryDate';
import { MaintenanceBadge } from './MaintenanceBadge';
import type { MaintainedRow } from './MaintenancePanel';
import { MaintenanceSection } from './MaintenanceSection';
import { useDefects } from './useDefects';
import { useEquipmentHealth } from './useEquipmentHealth';
import { useEquipmentRows } from './useEquipmentRows';

const EMPTY_TEXT: Record<EquipmentType, string> = {
  aircraft: 'equipment.noAircraft', battery: 'equipment.noBatteries', payload: 'equipment.noPayloads',
  controller: 'equipment.noControllers',
};
const MOST_FLOWN: TableSort = { key: 'time', descending: true };
const isRetired = (row: EquipmentRow) => row.retired;
const isMaintained = (row: NamedEquipmentRow): row is MaintainedRow & NamedEquipmentRow => row.maintenance.length > 0 && !row.retired;

interface EquipmentPageProps {
  flights: Flight[];
  unitPrefs: UnitPreferences;
  onOpenFlight: (flightId: number) => void;
  initialTab: EquipmentType;
}

/** The profile's equipment, its health and its maintenance. Uses all flights, whatever the sidebar filters. */
export function EquipmentPage({ flights, unitPrefs, onOpenFlight, initialTab }: EquipmentPageProps) {
  const { t } = useTranslation();
  const locale = useFlightStore((state) => state.locale);
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);
  const getDisplaySerial = useFlightStore((state) => state.getDisplaySerial);
  const loadEquipmentNames = useFlightStore((state) => state.loadEquipmentNames);
  const isLight = resolveThemeMode(useFlightStore((state) => state.themeMode)) === 'light';
  const { rows, items, failed, reload, pairs, componentLabel } = useEquipmentRows(flights);
  const { health, current, failed: healthFailed, reload: reloadHealth } = useEquipmentHealth(flights);
  const { defects, failed: defectsFailed, reload: reloadDefects } = useDefects(flights);
  const open = useMemo(() => openDefects(defects ?? []), [defects]);
  const [tab, setTab] = useState(initialTab);
  const [sort, setSort] = useState<TableSort>(MOST_FLOWN);
  const [editing, setEditing] = useState<NamedEquipmentRow | 'new' | null>(null);
  const [importing, setImporting] = useState(false);

  const maintained = useMemo(() => rows.filter(isMaintained), [rows]);

  const refresh = async () => {
    setEditing(null);
    setImporting(false);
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

  const nameColumn: TableColumn<NamedEquipmentRow> = {
    key: 'name', label: t('equipment.name'), text: true, value: (row) => row.name,
    render: (row) => (
      <span className="inline-flex items-center gap-2" title={row.item?.notes || undefined}>
        {row.name}
        {open.has(row.key) && <OpenDefectsBadge open={open.get(row.key)!} />}
        {row.item && (
          <button type="button" className="text-drone-primary hover:underline" onClick={() => setEditing(row)}>
            {t('pilots.editAction')}
          </button>
        )}
      </span>
    ),
  };
  const modelColumn: TableColumn<NamedEquipmentRow> = { key: 'model', label: t('equipment.model'), text: true, value: (row) => row.model || null };
  const firmwareColumn: TableColumn<NamedEquipmentRow> = {
    key: 'firmware', label: t('flightDetails.firmware'), text: true,
    value: (row) => (health && row.item ? latestFirmware(health, row.type, row.item.serial) : null),
  };
  const registrationColumns: TableColumn<NamedEquipmentRow>[] = [
    { key: 'registration', label: t('equipment.registration'), text: true, value: (row) => row.item?.registration || null },
    {
      key: 'registrationExpires', label: t('equipment.registrationExpires'), text: true,
      value: (row) => row.item?.registrationExpiresOn ?? null,
      render: (row) => <ExpiryDate expiresOn={row.item?.registrationExpiresOn ?? null} now={new Date()} />,
    },
  ];
  const sharedColumns: TableColumn<NamedEquipmentRow>[] = [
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
  const usageColumns: TableColumn<NamedEquipmentRow>[] = [
    { key: 'flights', label: t('pilots.flights'), value: (row) => row.flights, render: (row) => row.flights.toLocaleString(locale) },
    { key: 'time', label: t('pilots.flightTime'), value: (row) => row.durationSecs, render: (row) => formatDuration(row.durationSecs) },
    { key: 'distance', label: t('pilots.distance'), value: (row) => row.distanceM, render: (row) => formatDistance(row.distanceM, unitPrefs.distance, locale) },
    {
      key: 'last', label: t('pilots.lastFlight'), value: (row) => row.lastFlight,
      render: (row) => (row.lastFlight === null ? '—' : formatDateDisplay(new Date(row.lastFlight), dateLocale, appLanguage)),
    },
  ];
  const maintenanceColumn: TableColumn<NamedEquipmentRow> = {
    key: 'maintenance', label: t('overview.maintenance'), value: (row) => (row.state ? STATE_URGENCY[row.state] : null),
    render: (row) => {
      if (row.retired) return t('equipment.retired');
      const status = mostUrgent(row.maintenance);
      return status ? <MaintenanceBadge status={status} /> : '—';
    },
  };
  const ownColumns: Record<EquipmentType, TableColumn<NamedEquipmentRow>[]> = {
    aircraft: [modelColumn, firmwareColumn, ...registrationColumns],
    battery: [modelColumn, { key: 'cycles', label: t('equipment.cycles'), value: (row) => row.cycles }, firmwareColumn],
    payload: [
      { key: 'part', label: t('equipment.type'), text: true, value: (row) => componentLabel(row.item?.component) || null },
      modelColumn,
    ],
    controller: [
      modelColumn,
      firmwareColumn,
      {
        key: 'app', label: t('health.app'), text: true,
        value: (row) => (health && row.item ? latestApp(health, row.item.serial) : null),
      },
    ],
  };
  const columns = [
    nameColumn, ...ownColumns[tab], ...sharedColumns, ...usageColumns, ...(tab === 'controller' ? [] : [maintenanceColumn]),
  ];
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
                onClick={() => { setTab(type); setSort(MOST_FLOWN); }}
                className={`px-2 py-1 text-xs rounded border transition-colors ${tab === type
                  ? 'border-drone-primary bg-drone-primary/20 text-white'
                  : 'border-gray-600 text-gray-300 hover:text-white'}`}
              >
                {t(TYPE_LABEL[type])} ({ofType.length})
                {due > 0 && <span className="ml-1.5 text-red-500">{t('equipment.dueCount', { count: due })}</span>}
              </button>
            );
          })}
          <div className="ml-auto flex flex-wrap gap-4 text-sm text-drone-primary">
            {tab === 'aircraft' && (
              <button type="button" onClick={() => setImporting(true)} className="hover:underline">{t('pilots.import')}</button>
            )}
            <button type="button" onClick={() => setEditing('new')} className="hover:underline">+ {t('equipment.add')}</button>
          </div>
        </div>
        <p className="text-xs text-gray-500 mb-3">{t('equipment.scope')}</p>
        {failed && (
          <p role="alert" className="mb-3 text-xs text-red-400">
            {t('equipment.loadFailed')}{' '}
            <button type="button" className="underline" onClick={() => void reload()}>{t('flightDetails.retry')}</button>
          </p>
        )}
        {shown.length > 0 ? (
          <SortableTable label={t(TYPE_LABEL[tab])} columns={columns} rows={shown} rowKey={(row) => row.key} sort={sort} onSort={setSort} isInactive={isRetired} />
        ) : items && <p className="text-sm text-gray-400">{t(EMPTY_TEXT[tab])}</p>}
      </div>
      <DefectSection
        defects={defects} failed={defectsFailed} onReload={reloadDefects}
        rows={rows} flights={flights} onOpenFlight={onOpenFlight}
      />
      <EquipmentHealthSection
        rows={rows} health={health} current={current} failed={healthFailed} onRetry={() => void reloadHealth()}
        flights={flights} onOpenFlight={onOpenFlight}
      />
      <MaintenanceSection rows={maintained} pairs={pairs} isLight={isLight} />
      {importing && <AircraftImportDialog onImported={refresh} onClose={() => setImporting(false)} />}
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
