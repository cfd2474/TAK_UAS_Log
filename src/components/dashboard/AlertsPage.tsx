import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HealthBadge } from '@/components/ui/HealthBadge';
import { SortableTable, type TableColumn, type TableSort } from '@/components/ui/SortableTable';
import type { Alert, AlertKind, HealthAlertRow } from '@/lib/alerts';
import { equipmentKey } from '@/lib/defects';
import { severity } from '@/lib/equipmentHealth';
import { useFlightStore } from '@/stores/flightStore';
import type { EquipmentType, Flight } from '@/types';
import { AlertDialog } from './AlertDialog';
import { DefectDialog } from './DefectDialog';
import { flightsOfRow } from './defectFlights';
import { HandledAlerts } from './HandledAlerts';
import { MaintenanceRecordDialog } from './MaintenanceRecordDialog';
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
  const displaySerial = useFlightStore((state) => state.getDisplaySerial);
  const { alerts, decisions, rows, defects, failed, reload } = useAlerts(flights);
  const [sort, setSort] = useState(MOST_SERIOUS);
  const [selected, setSelected] = useState<HealthAlertRow | null>(null);
  const [defectId, setDefectId] = useState<string | null>(null);
  const [service, setService] = useState<{ rowKey: string; serviceId: string; name: string } | null>(null);
  const defect = defects?.find(({ id }) => id === defectId);
  const defectRow = defect && rows.find(({ key }) => key === equipmentKey(defect));
  const serviceRow = service && rows.find(({ key }) => key === service.rowKey);
  const open = ({ source, equipment, opens, ...alert }: Alert) => {
    if (source) setSelected({ ...alert, source, equipment });
    else if (opens && 'defectId' in opens) setDefectId(opens.defectId);
    else if (opens) setService({ ...opens, name: alert.name });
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
        {decisions && (
          <HandledAlerts
            decisions={decisions} rows={rows} defects={defects} flights={flights}
            onOpenFlight={onOpenFlight} onOpenDefect={setDefectId}
          />
        )}
      </div>
      {selected && (
        <AlertDialog
          alert={selected} rows={rows} flights={flights} onOpenFlight={onOpenFlight} onClose={() => setSelected(null)}
          onOpenEquipment={() => selected.equipment && onOpenEquipment(selected.equipment)}
        />
      )}
      {defect && (
        <DefectDialog
          key={defect.id} defect={defect} equipmentName={defectRow?.name ?? displaySerial(defect.serial)}
          itemFlights={flightsOfRow(defectRow, flights)} flights={flights} onOpenFlight={onOpenFlight}
          // The lists load again by themselves after any change.
          onChanged={async () => {}} onClose={() => setDefectId(null)}
        />
      )}
      {service && serviceRow && (
        <MaintenanceRecordDialog
          rows={[{ ...serviceRow, name: service.name }]} serviceId={service.serviceId}
          onSaved={async () => setService(null)} onClose={() => setService(null)}
        />
      )}
    </div>
  );
}
