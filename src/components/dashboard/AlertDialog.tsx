import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog } from '@/components/ui/Dialog';
import { HealthBadge } from '@/components/ui/HealthBadge';
import { chooseMessage } from '@/lib/alertDecisions';
import type { HealthAlertRow } from '@/lib/alerts';
import * as api from '@/lib/api';
import { knownAuthors } from '@/lib/defects';
import type { Flight } from '@/types';
import { FlightLinks } from './FlightLinks';
import { NoteFields, useSubmit } from './DefectFields';

interface AlertDialogProps {
  alert: HealthAlertRow;
  flights: Flight[];
  onOpenFlight: (flightId: number) => void;
  onOpenEquipment: () => void;
  onClose: () => void;
}

/** One alert about health: where it comes from, and dealing with it. */
export function AlertDialog({ alert, flights, onOpenFlight, onOpenEquipment, onClose }: AlertDialogProps) {
  const { t } = useTranslation();
  const { targets, message } = alert.source;
  const [entry, setEntry] = useState({ note: '', author: '' });
  const { busy, error, run } = useSubmit();
  const authors = useMemo(() => knownAuthors(flights), [flights]);

  const dismiss = (event: React.FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    void run(async () => {
      await api.dismissAlert({ title: alert.text, ...entry, targets });
      onClose();
    });
  };
  const silence = () => run(async () => {
    if (message) await chooseMessage(message.code, message.text, false);
    onClose();
  });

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
        <NoteFields value={entry} onChange={(values) => setEntry({ ...entry, ...values })} authors={authors} />
        <p className="text-xs text-gray-500">{t('alerts.dismissNote')}</p>
        {message && (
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
          <button type="submit" disabled={busy} className="px-3 py-1.5 text-sm bg-drone-primary text-white rounded-lg hover:bg-drone-primary/80 disabled:opacity-50">
            {t('alerts.dismiss')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
