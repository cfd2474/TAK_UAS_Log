import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isClosed } from '@/lib/defects';
import type { NamedEquipmentRow } from '@/lib/equipment';
import type { Defect, Flight } from '@/types';
import { DefectList } from './DefectList';
import { DefectReportDialog } from './DefectReportDialog';

interface DefectSectionProps {
  /** Null until loaded. */
  defects: Defect[] | null;
  failed: boolean;
  onReload: () => Promise<void>;
  /** Items a defect can be reported for. */
  rows: NamedEquipmentRow[];
  flights: Flight[];
  /** Show only this flight's defects, and report new ones for it. */
  flight?: Flight;
  onOpenFlight?: (flightId: number) => void;
}

/** Defects with a button to report one, for all equipment or for one flight. */
export function DefectSection({ defects, failed, onReload, rows, flights, flight, onOpenFlight }: DefectSectionProps) {
  const { t } = useTranslation();
  const [reporting, setReporting] = useState(false);
  const [withClosed, setWithClosed] = useState(false);
  const own = (defects ?? []).filter((defect) => !flight || defect.flightId === flight.id);
  const closed = own.filter(isClosed).length;
  // A flight has few, and its closed ones still say what happened.
  const shown = flight || withClosed ? own : own.filter((defect) => !isClosed(defect));
  const reportable = rows.filter((row) => row.item);

  return (
    <section className="card p-4" aria-label={t('defects.title')}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-1">
        <h2 className="text-base font-semibold text-white">{t('defects.title')}</h2>
        {!flight && closed > 0 && (
          <label className="flex items-center gap-2 text-xs text-gray-300">
            <input type="checkbox" checked={withClosed} onChange={(e) => setWithClosed(e.target.checked)} />
            {t('defects.showClosed', { n: closed })}
          </label>
        )}
        {reportable.length > 0 && (
          <button type="button" onClick={() => setReporting(true)} className="ml-auto text-sm text-drone-primary hover:underline">
            + {t('defects.report')}
          </button>
        )}
      </div>
      {failed && (
        <p role="alert" className="mb-2 text-xs text-red-400">
          {t('defects.loadFailed')}{' '}
          <button type="button" className="underline" onClick={() => void onReload()}>{t('flightDetails.retry')}</button>
        </p>
      )}
      {shown.length > 0
        ? <DefectList defects={shown} rows={rows} flights={flights} onOpenFlight={onOpenFlight} onChanged={onReload} />
        : defects && <p className="text-sm text-gray-400">{t(flight ? 'defects.noneInFlight' : 'defects.noneOpen')}</p>}
      {reporting && (
        <DefectReportDialog
          rows={reportable} flights={flights} flight={flight}
          onSaved={async () => { setReporting(false); await onReload(); }}
          onClose={() => setReporting(false)}
        />
      )}
    </section>
  );
}
