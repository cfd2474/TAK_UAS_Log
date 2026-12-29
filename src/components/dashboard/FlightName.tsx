import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useFlightStore } from '@/stores/flightStore';
import type { Flight } from '@/types';
import { pilotInputClass } from './PilotForm';

const MAX_NAME_CHARS = 200;

/** The open flight's name as the page heading, changed in place. Render with the flight's id as key. */
export function FlightName({ flight }: { flight: Flight }) {
  const { t } = useTranslation();
  const updateFlightName = useFlightStore((state) => state.updateFlightName);
  const name = flight.displayName || flight.fileName;
  // Null while the name is not being changed.
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const typed = draft?.trim();
    if (busy || !typed) return;
    if (typed === name) return setDraft(null);
    setBusy(true);
    const saved = await updateFlightName(flight.id, typed);
    setBusy(false);
    // Otherwise the store shows the error, and the text stays for another try.
    if (saved) setDraft(null);
  };

  if (draft === null) {
    return (
      <div className="flex items-start gap-2 min-w-0">
        <h2 className="text-2xl font-semibold text-white min-w-0 break-words">{name}</h2>
        <button
          type="button"
          onClick={() => setDraft(name)}
          title={t('flightList.renameFlight')}
          aria-label={t('flightList.renameFlight')}
          className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-gray-700/60 transition-colors"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z" />
          </svg>
        </button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        type="text"
        value={draft}
        autoFocus
        maxLength={MAX_NAME_CHARS}
        readOnly={busy}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Enter') void save();
          if (e.key === 'Escape' && !busy) setDraft(null);
        }}
        aria-label={t('flightList.flightName')}
        className={`${pilotInputClass} flex-1 min-w-[12rem] max-w-xl`}
      />
      <button type="button" disabled={busy} onClick={() => setDraft(null)} className="px-3 py-1.5 text-sm text-gray-400 hover:text-white transition-colors disabled:opacity-50">
        {t('flightList.cancel')}
      </button>
      <button
        type="button"
        disabled={busy || !draft.trim()}
        onClick={() => void save()}
        className="px-4 py-1.5 text-sm bg-drone-primary text-white rounded-lg hover:bg-drone-primary/80 transition-colors disabled:opacity-50"
      >
        {t('flightList.save')}
      </button>
    </div>
  );
}
