import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PilotDetails } from '@/types';

export const pilotInputClass =
  'w-full px-3 py-2 text-sm bg-drone-dark border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-drone-primary';

interface PilotFormProps {
  initial?: Partial<PilotDetails>;
  /** Known agencies, offered while typing. */
  agencies: string[];
  submitLabel: string;
  /** Shows the error when it rejects. */
  onSubmit: (details: PilotDetails) => Promise<void>;
  onCancel: () => void;
}

/** Agency, name and pilot ID, for adding or correcting a pilot. */
export function PilotForm({ initial, agencies, submitLabel, onSubmit, onCancel }: PilotFormProps) {
  const { t } = useTranslation();
  const listId = useId();
  const [draft, setDraft] = useState<PilotDetails>({
    agency: initial?.agency ?? '', name: initial?.name ?? '', pilotId: initial?.pilotId ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (busy) return;
    if (!draft.name.trim() && !draft.pilotId.trim()) {
      setError(t('pilots.required'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSubmit(draft);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };
  const field = (key: keyof PilotDetails, label: string) => (
    <label className="block text-xs text-gray-400">
      {label}
      <input
        type="text"
        value={draft[key]}
        maxLength={200}
        autoFocus={key === 'agency'}
        list={key === 'agency' ? listId : undefined}
        onChange={(e) => setDraft((value) => ({ ...value, [key]: e.target.value }))}
        className={`${pilotInputClass} mt-1`}
      />
    </label>
  );

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <datalist id={listId}>{agencies.map((agency) => <option key={agency} value={agency} />)}</datalist>
      {field('agency', t('pilots.agency'))}
      {field('name', t('pilots.name'))}
      {field('pilotId', t('pilots.pilotId'))}
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      <div className="flex justify-end gap-3">
        <button type="button" onClick={onCancel} className="px-3 py-1.5 text-sm text-gray-300 hover:text-white">
          {t('flightList.cancel')}
        </button>
        <button type="submit" disabled={busy} className="px-3 py-1.5 text-sm bg-drone-primary text-white rounded-lg hover:bg-drone-primary/80 disabled:opacity-50">
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
