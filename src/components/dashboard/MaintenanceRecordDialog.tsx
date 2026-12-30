import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog } from '@/components/ui/Dialog';
import type { NamedEquipmentRow } from '@/lib/equipment';
import { GENERAL_SERVICE, MAINTENANCE_COMMENT_LIMIT, maintenanceEntry } from '@/lib/maintenance';
import { formatDateNumeric } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { MaintenanceLog } from '@/types';
import { DefectField, useSubmit } from './DefectFields';
import { pilotInputClass } from './PilotForm';

const inputClass = `${pilotInputClass} mt-1`;

/** One row for each item or pair that is maintained; batteries of a pair are maintained together. */
function maintainedOnce(rows: NamedEquipmentRow[]): NamedEquipmentRow[] {
  const byMembers = new Map<string, NamedEquipmentRow>();
  for (const row of rows) {
    if (row.type === 'controller' || !row.maintenance.length) continue;
    const key = row.members.join('|');
    const partner = byMembers.get(key);
    byMembers.set(key, partner ? { ...partner, name: `${partner.name} + ${row.name}` } : row);
  }
  return Array.from(byMembers.values());
}

interface MaintenanceRecordDialogProps {
  /** Items to choose from. */
  rows: NamedEquipmentRow[];
  /** Chosen when it opens. */
  serviceId?: string;
  comment?: string;
  onSaved: (log: MaintenanceLog) => Promise<void>;
  onClose: () => void;
}

/** Record maintenance that was done. */
export function MaintenanceRecordDialog({ rows, serviceId = GENERAL_SERVICE, comment: initialComment = '', onSaved, onClose }: MaintenanceRecordDialogProps) {
  const { t } = useTranslation();
  const addMaintenanceLog = useFlightStore((state) => state.addMaintenanceLog);
  const items = useMemo(() => maintainedOnce(rows), [rows]);
  const today = formatDateNumeric(new Date(), 'YYYY-MM-DD');
  const [rowKey, setRowKey] = useState(items.length === 1 ? items[0].key : '');
  const [chosen, setChosen] = useState(serviceId);
  const [day, setDay] = useState(today);
  const [comment, setComment] = useState(initialComment.slice(0, MAINTENANCE_COMMENT_LIMIT));
  const { busy, error, run } = useSubmit();
  const row = items.find(({ key }) => key === rowKey);
  // Every item of a type has the same services.
  const statuses = (row ?? items[0])?.maintenance ?? [];

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const service = statuses.find((status) => status.service.id === chosen)?.service;
    if (!row || row.type === 'controller' || !service) return;
    const entry = maintenanceEntry(row.type, row.members, service, day, comment);
    void run(async () => onSaved(await addMaintenanceLog(entry)));
  };

  return (
    <Dialog title={t('alerts.recordMaintenance')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3 min-h-0 overflow-y-auto p-1 -m-1">
        <DefectField label={t('equipment.title')}>
          <select required value={rowKey} onChange={(e) => setRowKey(e.target.value)} className={inputClass}>
            <option value="" disabled>—</option>
            {items.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
          </select>
        </DefectField>
        <DefectField label={t('services.service')}>
          <select value={chosen} onChange={(e) => setChosen(e.target.value)} className={inputClass}>
            {statuses.map(({ service: { id, name } }) => <option key={id} value={id}>{name || t('services.general')}</option>)}
          </select>
        </DefectField>
        <DefectField label={t('overview.maintenanceDate')}>
          <input type="date" required max={today} value={day} onChange={(e) => setDay(e.target.value)} className={inputClass} />
        </DefectField>
        <p className="text-xs text-gray-500">{t('alerts.restartNote')}</p>
        <DefectField label={t('overview.maintenanceCommentOptional')}>
          <textarea
            rows={3} value={comment} maxLength={MAINTENANCE_COMMENT_LIMIT} onChange={(e) => setComment(e.target.value)}
            className={`${inputClass} resize-y`}
          />
        </DefectField>
        {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
        <div className="flex items-center justify-end gap-3">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm text-gray-300 hover:text-white">{t('flightList.cancel')}</button>
          <button
            type="submit" disabled={busy || !row || !day}
            className="px-3 py-1.5 text-sm bg-drone-primary text-white rounded-lg hover:bg-drone-primary/80 disabled:opacity-50"
          >
            {t('pilots.save')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
