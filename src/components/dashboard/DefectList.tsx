import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SortableTable, type TableColumn, type TableSort } from '@/components/ui/SortableTable';
import { currentState, DEFECT_SEVERITIES, DEFECT_STAGES, equipmentKey, isClosed } from '@/lib/defects';
import type { NamedEquipmentRow } from '@/lib/equipment';
import { formatDateDisplay } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { Defect, Flight } from '@/types';
import { SeverityBadge } from './DefectBadge';
import { DefectDialog } from './DefectDialog';
import { flightsOfRow } from './defectFlights';

const MOST_SERIOUS: TableSort = { key: 'severity', descending: true };

interface DefectListProps {
  defects: Defect[];
  rows: NamedEquipmentRow[];
  flights: Flight[];
  onOpenFlight?: (flightId: number) => void;
  onChanged: () => Promise<void>;
}

/** Defects as a table, closed ones last; the title opens one. */
export function DefectList({ defects, rows, flights, onOpenFlight, onChanged }: DefectListProps) {
  const { t } = useTranslation();
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);
  const getDisplaySerial = useFlightStore((state) => state.getDisplaySerial);
  const [sort, setSort] = useState(MOST_SERIOUS);
  const [openId, setOpenId] = useState<string | null>(null);
  const rowByKey = useMemo(() => new Map(rows.map((row) => [row.key, row])), [rows]);
  const rowOf = (defect: Defect) => rowByKey.get(equipmentKey(defect));
  // Equipment that was deleted since is not listed any more.
  const nameOf = (defect: Defect) => rowOf(defect)?.name ?? getDisplaySerial(defect.serial);
  const day = (time: number) => formatDateDisplay(new Date(time), dateLocale, appLanguage);
  const selected = defects.find(({ id }) => id === openId);

  const columns: TableColumn<Defect>[] = [
    { key: 'item', label: t('equipment.title'), text: true, value: nameOf },
    {
      key: 'title', label: t('defects.what'), text: true, value: (defect) => defect.title,
      render: (defect) => (
        <button
          type="button" title={defect.title} onClick={() => setOpenId(defect.id)}
          className="max-w-[20rem] truncate align-bottom text-drone-primary hover:underline"
        >
          {defect.title}
        </button>
      ),
    },
    {
      key: 'severity', label: t('defects.severity'), value: (defect) => DEFECT_SEVERITIES.indexOf(currentState(defect).severity),
      render: (defect) => <SeverityBadge severity={currentState(defect).severity} closed={isClosed(defect)} />,
    },
    {
      key: 'stage', label: t('defects.stage'), value: (defect) => DEFECT_STAGES.indexOf(currentState(defect).stage),
      render: (defect) => t(`defects.${currentState(defect).stage}`),
    },
    {
      key: 'occurred', label: t('defects.occurred'), value: (defect) => Date.parse(`${defect.occurredOn}T12:00:00`),
      render: (defect) => day(Date.parse(`${defect.occurredOn}T12:00:00`)),
    },
    {
      key: 'updated', label: t('defects.lastUpdate'), value: (defect) => currentState(defect).recordedAt,
      render: (defect) => day(currentState(defect).recordedAt),
    },
  ];
  return (
    <>
      <SortableTable
        label={t('defects.title')} columns={columns} rows={defects} rowKey={(defect) => defect.id}
        sort={sort} onSort={setSort} isInactive={isClosed}
      />
      {selected && (
        <DefectDialog
          key={selected.id} defect={selected} equipmentName={nameOf(selected)}
          itemFlights={flightsOfRow(rowOf(selected), flights)} flights={flights}
          onOpenFlight={onOpenFlight} onChanged={onChanged} onClose={() => setOpenId(null)}
        />
      )}
    </>
  );
}
