import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PilotCredentials, PilotDetails, PilotType } from '@/types';

export const pilotInputClass =
  'w-full px-3 py-2 text-sm bg-drone-dark border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-drone-primary';

export const PILOT_TYPE_LABEL: Record<PilotType, string> = {
  part107: 'pilots.typePart107', coa_cow: 'pilots.typeCoaCow', other: 'pilots.typeOther',
};

export const NO_CREDENTIALS: PilotCredentials = { type: null, licenseNumber: '', issuedOn: null, expiresOn: null, notes: '' };

interface PilotFormProps {
  initial?: Partial<PilotDetails>;
  /** Also ask for type, license and notes, starting with these. */
  credentials?: PilotCredentials;
  /** Known agencies, offered while typing. */
  agencies: string[];
  submitLabel: string;
  /** Shows the error when it rejects. */
  onSubmit: (details: PilotDetails, credentials?: PilotCredentials) => Promise<void>;
  /** Offers to delete the pilot, after asking once more. */
  onDelete?: () => Promise<void>;
  onCancel: () => void;
}

/** What identifies a pilot and, on the Pilots page, what is recorded about them. */
export function PilotForm({
  initial, credentials: initialCredentials, agencies, submitLabel, onSubmit, onDelete, onCancel,
}: PilotFormProps) {
  const { t } = useTranslation();
  const listId = useId();
  const [draft, setDraft] = useState<PilotDetails>({
    agency: initial?.agency ?? '', name: initial?.name ?? '', pilotId: initial?.pilotId ?? '',
  });
  const [credentials, setCredentials] = useState(initialCredentials);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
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
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (!draft.name.trim() && !draft.pilotId.trim()) {
      setError(t('pilots.required'));
      return;
    }
    void run(() => onSubmit(draft, credentials));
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
    <form onSubmit={submit} className="flex flex-col gap-3 min-h-0 overflow-y-auto p-1 -m-1">
      <datalist id={listId}>{agencies.map((agency) => <option key={agency} value={agency} />)}</datalist>
      {field('agency', t('pilots.agency'))}
      {field('name', t('pilots.name'))}
      {field('pilotId', t('pilots.pilotId'))}
      {credentials && (
        <>
          <label className="block text-xs text-gray-400">
            {t('pilots.type')}
            <select
              value={credentials.type ?? ''}
              onChange={(e) => setCredentials({ ...credentials, type: (e.target.value || null) as PilotType | null })}
              className={`${pilotInputClass} mt-1`}
            >
              <option value="">—</option>
              {(Object.keys(PILOT_TYPE_LABEL) as PilotType[]).map((type) => (
                <option key={type} value={type}>{t(PILOT_TYPE_LABEL[type])}</option>
              ))}
            </select>
          </label>
          <label className="block text-xs text-gray-400">
            {t('pilots.licenseNumber')}
            <input
              type="text"
              value={credentials.licenseNumber}
              maxLength={200}
              autoComplete="off"
              onChange={(e) => setCredentials({ ...credentials, licenseNumber: e.target.value })}
              className={`${pilotInputClass} mt-1`}
            />
          </label>
          <div>
            <div className="flex gap-3">
              {(['issuedOn', 'expiresOn'] as const).map((key) => (
                <label key={key} className="block flex-1 min-w-0 text-xs text-gray-400">
                  {t(`pilots.${key}`)}
                  <input
                    type="date"
                    value={credentials[key] ?? ''}
                    onChange={(e) => setCredentials({ ...credentials, [key]: e.target.value || null })}
                    className={`${pilotInputClass} mt-1`}
                  />
                </label>
              ))}
            </div>
            <p className="mt-1 text-xs text-gray-500">{t('pilots.expiryNote')}</p>
          </div>
          <label className="block text-xs text-gray-400">
            {t('equipment.notes')}
            <textarea
              rows={3}
              value={credentials.notes}
              maxLength={2000}
              onChange={(e) => setCredentials({ ...credentials, notes: e.target.value })}
              className={`${pilotInputClass} mt-1 resize-y`}
            />
          </label>
        </>
      )}
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      <div className="flex items-center justify-end gap-3">
        {onDelete && (
          <button
            type="button"
            disabled={busy}
            onClick={() => (confirming ? void run(onDelete) : setConfirming(true))}
            className="mr-auto text-xs text-red-400 hover:underline disabled:opacity-50"
          >
            {t(confirming ? 'pilots.confirmDelete' : 'pilots.delete')}
          </button>
        )}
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
