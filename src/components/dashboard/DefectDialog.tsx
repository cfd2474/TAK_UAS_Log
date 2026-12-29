import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog } from '@/components/ui/Dialog';
import * as api from '@/lib/api';
import { currentState, knownAuthors, saysSomethingNew } from '@/lib/defects';
import { formatDateDisplay, formatDateTime } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { Defect, DefectDetails, DefectUpdate, Flight } from '@/types';
import { SeverityBadge } from './DefectBadge';
import { DefectDetailsFields, DefectUpdateFields, useSubmit } from './DefectFields';

const linkClass = 'text-xs text-drone-primary hover:underline disabled:opacity-50';
const saveClass = 'px-3 py-1.5 text-sm bg-drone-primary text-white rounded-lg hover:bg-drone-primary/80 disabled:opacity-50';

function History({ defect }: { defect: Defect }) {
  const { t } = useTranslation();
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);
  const timeFormat = useFlightStore((state) => state.timeFormat);
  return (
    <ol aria-label={t('health.history')} className="space-y-3 text-xs text-gray-300">
      {[...defect.events].reverse().map((event) => {
        const at = new Date(event.recordedAt).toISOString();
        return (
          <li key={event.recordedAt} className="border-l-2 border-gray-600 pl-3">
            <p className="flex flex-wrap items-center gap-2">
              <strong className="text-white">{t(`defects.${event.stage}`)}</strong>
              <SeverityBadge severity={event.severity} />
              <time dateTime={at} className="text-gray-500">{formatDateTime(at, dateLocale, appLanguage, timeFormat !== '24h')}</time>
              {event.author && <span className="text-gray-500">{event.author}</span>}
            </p>
            {event.note && <p className="mt-1 whitespace-pre-wrap break-words">{event.note}</p>}
          </li>
        );
      })}
    </ol>
  );
}

interface DefectDialogProps {
  defect: Defect;
  equipmentName: string;
  /** Flights of the item, newest first. */
  itemFlights: Flight[];
  flights: Flight[];
  /** Left out on the page of the flight itself. */
  onOpenFlight?: (flightId: number) => void;
  /** After any change; the dialog stays open unless the defect was closed or deleted. */
  onChanged: () => Promise<void>;
  onClose: () => void;
}

/** One defect: its history, adding to it, correcting and deleting. */
export function DefectDialog({ defect, equipmentName, itemFlights, flights, onOpenFlight, onChanged, onClose }: DefectDialogProps) {
  const { t } = useTranslation();
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);
  const { stage, severity } = currentState(defect);
  const [update, setUpdate] = useState<DefectUpdate>({ stage, severity, note: '', author: '' });
  const [correction, setCorrection] = useState<DefectDetails | null>(null);
  const [confirming, setConfirming] = useState(false);
  const { busy, error, run } = useSubmit();
  const authors = useMemo(() => knownAuthors(flights), [flights]);
  const flight = flights.find(({ id }) => id === defect.flightId);

  const saveUpdate = () => run(async () => {
    await api.updateDefect(defect.id, update);
    // Closed defects leave the list, so there is nothing more to do here.
    if (update.stage === 'closed') onClose();
    await onChanged();
    setUpdate({ ...update, note: '' });
  });
  const saveCorrection = (details: DefectDetails) => run(async () => {
    await api.correctDefect(defect.id, details);
    await onChanged();
    setCorrection(null);
  });
  const remove = () => run(async () => {
    await api.deleteDefect(defect.id);
    onClose();
    await onChanged();
  });
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    void (correction ? saveCorrection(correction) : saveUpdate());
  };

  return (
    <Dialog title={correction ? t('defects.correct') : defect.title} onClose={onClose} width="max-w-lg">
      <form onSubmit={submit} className="flex flex-col gap-3 min-h-0 overflow-y-auto p-1 -m-1">
        {correction ? (
          <DefectDetailsFields value={correction} onChange={(values) => setCorrection({ ...correction, ...values })} flights={itemFlights} />
        ) : (
          <>
            <p className="text-xs text-gray-400">
              {equipmentName} · {formatDateDisplay(new Date(`${defect.occurredOn}T12:00:00`), dateLocale, appLanguage)}
              {flight && (
                <>
                  {' · '}
                  {onOpenFlight
                    ? <button type="button" className={linkClass} onClick={() => onOpenFlight(flight.id)}>{flight.displayName || flight.fileName}</button>
                    : flight.displayName || flight.fileName}
                </>
              )}
            </p>
            <History defect={defect} />
            <h3 className="mt-2 text-sm font-semibold text-white">{t('defects.addUpdate')}</h3>
            <DefectUpdateFields value={update} onChange={(values) => setUpdate({ ...update, ...values })} authors={authors} withStage />
          </>
        )}
        {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
        {confirming && <p className="text-xs text-red-400">{t('defects.deleteNote')}</p>}
        <div className="flex flex-wrap items-center justify-end gap-3">
          {!correction && (
            <span className="mr-auto flex gap-3">
              <button
                type="button" disabled={busy} className={linkClass}
                onClick={() => setCorrection({ title: defect.title, occurredOn: defect.occurredOn, flightId: defect.flightId })}
              >
                {t('defects.correct')}
              </button>
              <button
                type="button" disabled={busy} className="text-xs text-red-400 hover:underline disabled:opacity-50"
                onClick={() => (confirming ? void remove() : setConfirming(true))}
              >
                {t(confirming ? 'pilots.confirmDelete' : 'pilots.delete')}
              </button>
            </span>
          )}
          <button
            type="button" className="px-3 py-1.5 text-sm text-gray-300 hover:text-white"
            onClick={correction ? () => setCorrection(null) : onClose}
          >
            {t(correction ? 'flightList.cancel' : 'manager.close')}
          </button>
          <button
            type="submit" className={saveClass}
            disabled={busy || (correction ? !correction.title.trim() : !saysSomethingNew(defect, update))}
          >
            {t('pilots.save')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
