import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog } from '@/components/ui/Dialog';
import * as api from '@/lib/api';
import { knownAuthors } from '@/lib/defects';
import type { NamedEquipmentRow } from '@/lib/equipment';
import { flightLocalTime } from '@/lib/flightTime';
import type { Defect, DefectDetails, DefectUpdate, Flight } from '@/types';
import { DefectDetailsFields, DefectField, DefectUpdateFields, useSubmit } from './DefectFields';
import { TYPE_LABEL } from './EquipmentForm';
import { flightsOfRow } from './defectFlights';
import { pilotInputClass } from './PilotForm';

interface DefectReportDialogProps {
  /** Items to choose from. */
  rows: NamedEquipmentRow[];
  flights: Flight[];
  /** The flight it was noticed in, when reported from its page. */
  flight?: Flight;
  /** Filled in when it opens. */
  initial?: Partial<DefectDetails & DefectUpdate>;
  onSaved: (defect: Defect) => Promise<void>;
  onClose: () => void;
}

const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

/** Report a new defect. */
export function DefectReportDialog({ rows, flights, flight, initial, onSaved, onClose }: DefectReportDialogProps) {
  const { t } = useTranslation();
  const [rowKey, setRowKey] = useState(rows.length === 1 ? rows[0].key : '');
  const [details, setDetails] = useState<DefectDetails>({
    title: initial?.title ?? '',
    occurredOn: initial?.occurredOn ?? ((flight && flightLocalTime(flight)?.slice(0, 10)) || today()),
    flightId: initial?.flightId ?? flight?.id ?? null,
  });
  const [report, setReport] = useState<DefectUpdate>({
    stage: 'reported', severity: initial?.severity ?? 'minor', note: initial?.note ?? '', author: initial?.author ?? '',
  });
  const { busy, error, run } = useSubmit();
  const row = rows.find(({ key }) => key === rowKey);
  const rowFlights = useMemo(() => flightsOfRow(row, flights), [row, flights]);
  const authors = useMemo(() => knownAuthors(flights), [flights]);

  const chooseRow = (key: string) => {
    setRowKey(key);
    const next = rows.find((entry) => entry.key === key);
    // The chosen flight only stays when this item was on it.
    if (details.flightId !== null && !next?.item?.flightIds.includes(details.flightId)) setDetails({ ...details, flightId: null });
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (!row?.item) return;
    const { type, serial } = row.item;
    void run(async () => {
      await onSaved(await api.createDefect({ type, serial, ...details, ...report }));
    });
  };

  return (
    <Dialog title={t('defects.report')} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3 min-h-0 overflow-y-auto p-1 -m-1">
        <DefectField label={t('equipment.title')}>
          <select required value={rowKey} onChange={(e) => chooseRow(e.target.value)} className={`${pilotInputClass} mt-1`}>
            <option value="" disabled>—</option>
            {rows.map((entry) => (
              <option key={entry.key} value={entry.key}>{t(TYPE_LABEL[entry.type])} · {entry.name}</option>
            ))}
          </select>
        </DefectField>
        <DefectDetailsFields value={details} onChange={(values) => setDetails({ ...details, ...values })} flights={rowFlights} />
        <DefectUpdateFields value={report} onChange={(values) => setReport({ ...report, ...values })} authors={authors} withStage={false} />
        {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
        <div className="flex items-center justify-end gap-3">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm text-gray-300 hover:text-white">{t('flightList.cancel')}</button>
          <button
            type="submit" disabled={busy || !row || !details.title.trim()}
            className="px-3 py-1.5 text-sm bg-drone-primary text-white rounded-lg hover:bg-drone-primary/80 disabled:opacity-50"
          >
            {t('pilots.save')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
