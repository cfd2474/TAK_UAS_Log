import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog } from '@/components/ui/Dialog';
import { HealthBadge } from '@/components/ui/HealthBadge';
import { chooseMessage } from '@/lib/alertDecisions';
import type { HealthAlertRow } from '@/lib/alerts';
import { equipmentKey, knownAuthors } from '@/lib/defects';
import type { NamedEquipmentRow } from '@/lib/equipment';
import { flightLocalTime } from '@/lib/flightTime';
import { useFlightStore } from '@/stores/flightStore';
import type { AlertRecord, Flight } from '@/types';
import { DefectReportDialog } from './DefectReportDialog';
import { FlightLinks } from './FlightLinks';
import { NoteFields, useSubmit } from './DefectFields';
import { MaintenanceRecordDialog } from './MaintenanceRecordDialog';

const actionClass = 'px-3 py-1.5 text-sm rounded-lg border border-gray-600 text-gray-200 hover:text-white hover:border-drone-primary disabled:opacity-50';

interface AlertDialogProps {
  alert: HealthAlertRow;
  /** All equipment. */
  rows: NamedEquipmentRow[];
  flights: Flight[];
  onOpenFlight: (flightId: number) => void;
  onOpenEquipment: () => void;
  onClose: () => void;
}

/** One alert about health: where it comes from, and dealing with it. */
export function AlertDialog({ alert, rows, flights, onOpenFlight, onOpenEquipment, onClose }: AlertDialogProps) {
  const { t } = useTranslation();
  const { targets, message } = alert.source;
  const [entry, setEntry] = useState({ note: '', author: '' });
  const { busy, error, run } = useSubmit();
  const dismissAlert = useFlightStore((state) => state.dismissAlert);
  const authors = useMemo(() => knownAuthors(flights), [flights]);

  const [action, setAction] = useState<AlertRecord['kind'] | null>(null);
  // Kept when only the last step failed, so that trying again does not add a second entry.
  const [record, setRecord] = useState<AlertRecord | null>(null);
  const items = useMemo(() => {
    const keys = new Set(targets.map(equipmentKey));
    return rows.filter(({ key }) => keys.has(key));
  }, [targets, rows]);
  const newest = flights.find(({ id }) => id === targets[0].flightId);

  const finish = (made: AlertRecord | null, note = entry, keepOnFlight = false) => run(async () => {
    await dismissAlert({ title: alert.text, ...note, targets, record: made, keepOnFlight });
    onClose();
  });
  const dismiss = (event: React.FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    void finish(record);
  };
  const recorded = async (made: AlertRecord, author = '') => {
    setRecord(made);
    setAction(null);
    await finish(made, { note: '', author });
  };
  const silence = () => run(async () => {
    if (message) await chooseMessage(message.code, message.text, false);
    onClose();
  });

  if (action === 'defect') {
    return (
      <DefectReportDialog
        rows={items} flights={flights} onClose={() => setAction(null)}
        initial={{
          title: (message?.text || alert.text).slice(0, 200), severity: alert.level === 'warning' ? 'major' : 'minor',
          ...entry, flightId: newest?.id ?? null, occurredOn: (newest && flightLocalTime(newest)?.slice(0, 10)) || undefined,
        }}
        onSaved={({ id, events }) => recorded({ kind: 'defect', id }, events[0].author)}
      />
    );
  }
  if (action === 'maintenance') {
    return (
      <MaintenanceRecordDialog
        rows={items} comment={[entry.note, alert.text].filter(Boolean).join(' · ')} onClose={() => setAction(null)}
        onSaved={({ id }) => recorded({ kind: 'maintenance', id }, entry.author)}
      />
    );
  }
  return (
    <Dialog title={alert.name} onClose={onClose} width="max-w-lg">
      <form onSubmit={dismiss} className="flex flex-col gap-3 min-h-0 overflow-y-auto p-1 -m-1">
        <p className="flex flex-wrap items-center gap-2 text-sm text-gray-200">
          <HealthBadge level={alert.level} />
          <span className="min-w-0 break-words">{alert.text}</span>
        </p>
        <div className="text-xs text-gray-400">
          <h3 className="mb-1 font-semibold text-gray-300">{t('alerts.flights')}</h3>
          <FlightLinks ids={targets.map(({ flightId }) => flightId)} flights={flights} onOpenFlight={onOpenFlight} />
        </div>
        {record ? <p className="text-xs text-amber-500">{t('alerts.entrySaved')}</p> : (
          <div>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} className={actionClass} onClick={() => setAction('defect')}>{t('defects.report')}</button>
              <button type="button" disabled={busy} className={actionClass} onClick={() => setAction('maintenance')}>{t('alerts.recordMaintenance')}</button>
            </div>
            <p className="mt-1 text-xs text-gray-500">{t('alerts.actNote')}</p>
          </div>
        )}
        <NoteFields value={entry} onChange={(values) => setEntry({ ...entry, ...values })} authors={authors} />
        <div className="space-y-1 text-xs text-gray-500">
          <p>{t('alerts.dismissNote')}</p>
          {!record && <p>{t('alerts.keepNote')}</p>}
        </div>
        {message && !record && (
          <div className="border-t border-gray-700 pt-3">
            <button type="button" disabled={busy} onClick={() => void silence()} className="text-xs text-drone-primary hover:underline disabled:opacity-50">
              {t('alerts.silence')}
            </button>
            <p className="mt-1 text-xs text-gray-500">{t('alerts.silenceNote')}</p>
          </div>
        )}
        {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-3">
          <button type="button" onClick={onOpenEquipment} className="mr-auto text-xs text-drone-primary hover:underline">{t('alerts.openEquipment')}</button>
          <button type="button" autoFocus onClick={onClose} className="px-3 py-1.5 text-sm text-gray-300 hover:text-white">{t('manager.close')}</button>
          {!record && (
            <button type="button" disabled={busy} className={actionClass} onClick={() => void finish(null, entry, true)}>{t('alerts.keep')}</button>
          )}
          <button type="submit" disabled={busy} className="px-3 py-1.5 text-sm bg-drone-primary text-white rounded-lg hover:bg-drone-primary/80 disabled:opacity-50">
            {t('alerts.dismiss')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
