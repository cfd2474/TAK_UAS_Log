import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { DEFECT_SEVERITIES, DEFECT_STAGES } from '@/lib/defects';
import { flightLocalTime } from '@/lib/flightTime';
import type { DefectDetails, DefectSeverity, DefectStage, DefectUpdate, Flight } from '@/types';
import { pilotInputClass } from './PilotForm';

/** Flights offered to choose from; the older ones are rarely meant. */
const RECENT_FLIGHTS = 100;
const inputClass = `${pilotInputClass} mt-1`;

export function DefectField({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-xs text-gray-400">{label}{children}</label>;
}

interface DetailsFieldsProps {
  value: DefectDetails;
  onChange: (values: Partial<DefectDetails>) => void;
  /** Flights of the item, newest first. */
  flights: Flight[];
}

/** What is wrong, since when, and the flight it was noticed in. */
export function DefectDetailsFields({ value, onChange, flights }: DetailsFieldsProps) {
  const { t } = useTranslation();
  const offered = flights.filter((flight, index) => index < RECENT_FLIGHTS || flight.id === value.flightId);
  const chooseFlight = (id: string) => {
    const flight = offered.find((entry) => String(entry.id) === id);
    const day = flight && flightLocalTime(flight)?.slice(0, 10);
    onChange({ flightId: flight?.id ?? null, ...(day ? { occurredOn: day } : {}) });
  };
  return (
    <>
      <DefectField label={t('defects.what')}>
        <input type="text" value={value.title} maxLength={200} autoFocus onChange={(e) => onChange({ title: e.target.value })} className={inputClass} />
      </DefectField>
      <DefectField label={t('defects.flight')}>
        <select value={value.flightId ?? ''} onChange={(e) => chooseFlight(e.target.value)} className={inputClass}>
          <option value="">{t('defects.noFlight')}</option>
          {offered.map((flight) => (
            <option key={flight.id} value={flight.id}>
              {[flightLocalTime(flight)?.replace('T', ' '), flight.displayName || flight.fileName].filter(Boolean).join(' · ')}
            </option>
          ))}
        </select>
      </DefectField>
      <DefectField label={t('defects.occurred')}>
        <input type="date" required value={value.occurredOn} onChange={(e) => onChange({ occurredOn: e.target.value })} className={inputClass} />
      </DefectField>
    </>
  );
}

interface NoteFieldsProps {
  value: { note: string; author: string };
  onChange: (values: { note?: string; author?: string }) => void;
  /** Names to choose from while typing. */
  authors: string[];
}

/** Free text and who wrote it. */
export function NoteFields({ value, onChange, authors }: NoteFieldsProps) {
  const { t } = useTranslation();
  const listId = useId();
  return (
    <>
      <DefectField label={t('defects.note')}>
        <textarea rows={3} value={value.note} maxLength={2000} onChange={(e) => onChange({ note: e.target.value })} className={`${inputClass} resize-y`} />
      </DefectField>
      <DefectField label={t('defects.author')}>
        <input type="text" value={value.author} maxLength={200} list={listId} onChange={(e) => onChange({ author: e.target.value })} className={inputClass} />
      </DefectField>
      <datalist id={listId}>{authors.map((author) => <option key={author} value={author} />)}</datalist>
    </>
  );
}

interface UpdateFieldsProps {
  value: DefectUpdate;
  onChange: (values: Partial<DefectUpdate>) => void;
  authors: string[];
  /** A new report always starts as reported. */
  withStage: boolean;
}

/** How things stand, and who says so. */
export function DefectUpdateFields({ value, onChange, authors, withStage }: UpdateFieldsProps) {
  const { t } = useTranslation();
  return (
    <>
      <div className="flex gap-3 [&>label]:flex-1 [&>label]:min-w-0">
        {withStage && (
          <DefectField label={t('defects.stage')}>
            <select value={value.stage} onChange={(e) => onChange({ stage: e.target.value as DefectStage })} className={inputClass}>
              {DEFECT_STAGES.map((stage) => <option key={stage} value={stage}>{t(`defects.${stage}`)}</option>)}
            </select>
          </DefectField>
        )}
        <DefectField label={t('defects.severity')}>
          <select value={value.severity} onChange={(e) => onChange({ severity: e.target.value as DefectSeverity })} className={inputClass}>
            {DEFECT_SEVERITIES.map((severity) => <option key={severity} value={severity}>{t(`defects.${severity}`)}</option>)}
          </select>
        </DefectField>
      </div>
      <NoteFields value={value} onChange={onChange} authors={authors} />
    </>
  );
}

/** Runs one request at a time and keeps its error text. */
export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}
