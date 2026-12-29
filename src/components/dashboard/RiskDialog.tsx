import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog } from '@/components/ui/Dialog';
import { knownApprovers, MAX_RISK_SCORE, readScore } from '@/lib/risk';
import type { Flight, RiskEntry } from '@/types';
import { pilotInputClass } from './PilotForm';

interface RiskDialogProps {
  flight: Flight;
  flights: Flight[];
  /** Closes the window when it resolves; shows the error when it rejects. */
  onSave: (risk: RiskEntry | null) => Promise<void>;
  onClose: () => void;
}

/** Enter the result of a risk assessment that was done on the user's own form. */
export function RiskDialog({ flight, flights, onSave, onClose }: RiskDialogProps) {
  const { t } = useTranslation();
  const listId = useId();
  const [score, setScore] = useState(flight.risk ? String(flight.risk.score) : '');
  const [notes, setNotes] = useState(flight.risk?.notes ?? '');
  const [approvedBy, setApprovedBy] = useState(flight.risk?.approvedBy ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async (risk: RiskEntry | null) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onSave(risk);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setBusy(false);
    }
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const value = readScore(score);
    if (value === null) setError(t('risk.scoreRange', { max: MAX_RISK_SCORE }));
    else void save({ score: value, notes, approvedBy });
  };

  const label = 'block text-xs text-gray-400';
  return (
    <Dialog title={t('risk.title')} onClose={onClose}>
      <form onSubmit={submit} className="min-h-0 overflow-auto flex flex-col gap-3 -mx-1 px-1">
        <p className="text-xs text-gray-500">{t('risk.note')}</p>
        <label className={label}>
          {t('risk.score')}
          <input type="text" inputMode="numeric" autoFocus value={score} maxLength={4} onChange={(e) => setScore(e.target.value)} className={`${pilotInputClass} mt-1`} />
        </label>
        <label className={label}>
          {t('risk.mitigation')}
          <textarea rows={3} value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} className={`${pilotInputClass} mt-1`} />
        </label>
        <label className={label}>
          {t('risk.approvedBy')}
          <input type="text" list={listId} value={approvedBy} maxLength={200} onChange={(e) => setApprovedBy(e.target.value)} className={`${pilotInputClass} mt-1`} />
        </label>
        <datalist id={listId}>{knownApprovers(flights).map((name) => <option key={name} value={name} />)}</datalist>
        {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
        <div className="flex items-center justify-end gap-3">
          {flight.risk && (
            <button type="button" disabled={busy} onClick={() => void save(null)} className="mr-auto text-sm text-red-400 hover:underline disabled:opacity-50">
              {t('risk.remove')}
            </button>
          )}
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm text-gray-300 hover:text-white">{t('flightList.cancel')}</button>
          <button type="submit" disabled={busy} className="px-3 py-1.5 text-sm bg-drone-primary text-white rounded-lg hover:bg-drone-primary/80 disabled:opacity-50">
            {t('flightList.save')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
