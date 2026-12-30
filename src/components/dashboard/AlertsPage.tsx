import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HealthBadge } from '@/components/ui/HealthBadge';
import { SortableTable, type TableColumn, type TableSort } from '@/components/ui/SortableTable';
import type { Alert, AlertKind, HealthAlertRow } from '@/lib/alerts';
import { severity } from '@/lib/equipmentHealth';
import type { EquipmentType, Flight } from '@/types';
import { AlertDialog } from './AlertDialog';
import { HandledAlerts } from './HandledAlerts';
import { useAlerts } from './useAlerts';

const KIND_LABEL: Record<AlertKind, string> = {
  defect: 'alerts.defect', maintenance: 'overview.maintenance', health: 'health.title', license: 'alerts.license',
  registration: 'alerts.registration',
};
const TYPE_LABEL: Record<EquipmentType, string> = {
  aircraft: 'equipment.aircraft', battery: 'reports.battery', payload: 'reports.payload', controller: 'flightList.controller',
};
const MOST_SERIOUS: TableSort = { key: 'level', descending: true };

interface AlertsPageProps {
  flights: Flight[];
  onOpenEquipment: (type: EquipmentType) => void;
  onOpenPilots: () => void;
  onOpenFlight: (flightId: number) => void;
}

/** What needs attention in the whole profile, whatever the sidebar filters. */
export function AlertsPage({ flights, onOpenEquipment, onOpenPilots, onOpenFlight }: AlertsPageProps) {
  const { t } = useTranslation();
  const { alerts, decisions, rows, failed, reload } = useAlerts(flights);
  const [sort, setSort] = useState(MOST_SERIOUS);
  const [selected, setSelected] = useState<HealthAlertRow | null>(null);
  const open = ({ source, equipment, ...alert }: Alert) => {
    if (source) setSelected({ ...alert, source, equipment });
    else if (equipment) onOpenEquipment(equipment);
    else onOpenPilots();
  };

  const columns: TableColumn<Alert>[] = [
    { key: 'level', label: t('defects.severity'), value: ({ level }) => severity(level), render: ({ level }) => <HealthBadge level={level} /> },
    {
      key: 'name', label: t('alerts.about'), text: true, value: ({ name }) => name,
      render: (alert) => (
        <button type="button" className="text-left text-drone-primary hover:underline" onClick={() => open(alert)}>{alert.name}</button>
      ),
    },
    {
      key: 'text', label: t('defects.note'), text: true, value: ({ text }) => text || null,
      render: (alert) => (
        <button type="button" className="block min-w-[12rem] max-w-[36rem] whitespace-normal text-left hover:underline" onClick={() => open(alert)}>
          {alert.text || '—'}
        </button>
      ),
    },
    { key: 'kind', label: t('alerts.reason'), text: true, value: ({ kind }) => t(KIND_LABEL[kind]) },
    {
      key: 'type', label: t('equipment.type'), text: true,
      value: ({ equipment }) => t(equipment ? TYPE_LABEL[equipment] : 'pilots.pilot'),
    },
  ];

  return (
    <div className="w-full min-w-0 px-4 pt-4 pb-24">
      <div className="card p-4">
        <h2 className="text-base font-semibold text-white mb-1">{t('alerts.title')}</h2>
        <p className="text-xs text-gray-500">{t('equipment.scope')}</p>
        <p className="text-xs text-gray-500 mb-3">{t('alerts.note')}</p>
        {failed && (
          <p role="alert" className="mb-3 text-xs text-red-400">
            {t('alerts.loadFailed')}{' '}
            <button type="button" className="underline" onClick={() => void reload()}>{t('flightDetails.retry')}</button>
          </p>
        )}
        {alerts && alerts.length > 0 && (
          <SortableTable label={t('alerts.title')} columns={columns} rows={alerts} rowKey={({ key }) => key} sort={sort} onSort={setSort} />
        )}
        {alerts?.length === 0 && !failed && <p className="text-sm text-gray-400">{t('alerts.none')}</p>}
        {decisions && <HandledAlerts decisions={decisions} rows={rows} flights={flights} onOpenFlight={onOpenFlight} />}
      </div>
      {selected && (
        <AlertDialog
          alert={selected} flights={flights} onOpenFlight={onOpenFlight} onClose={() => setSelected(null)}
          onOpenEquipment={() => selected.equipment && onOpenEquipment(selected.equipment)}
        />
      )}
    </div>
  );
}
