/**
 * What the open flight was for, chosen or typed directly on its page.
 * Render with the flight's id as key, so each flight gets its own editor.
 */

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_MISSION_CHARS, typedMissions } from '@/lib/mission';
import { useFlightStore } from '@/stores/flightStore';
import type { Flight, Mission } from '@/types';
import { pilotInputClass } from './PilotForm';

export function FlightMission({ flight }: { flight: Flight }) {
  const { t } = useTranslation();
  const flights = useFlightStore((state) => state.flights);
  const setMission = useFlightStore((state) => state.setMission);
  const saved = flight.mission ?? null;
  const savedText = saved?.type === 'other' ? saved.text : '';
  // Text that is not saved yet; null while there is none.
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const suggestions = useMemo(() => typedMissions(flights), [flights]);

  const choice = draft !== null ? 'other' : saved?.type ?? '';
  const text = draft ?? savedText;
  const canSave = !busy && text.trim() !== '' && text.trim() !== savedText;

  const save = async (mission: Mission | null) => {
    setBusy(true);
    setError('');
    try {
      await setMission(flight.id, mission);
      setDraft(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
    setBusy(false);
  };
  const choose = (value: string) => {
    if (value === 'other') setDraft(savedText);
    else void save(value === 'incident' || value === 'training' ? { type: value } : null);
  };

  return (
    <div className="mb-3">
      <label htmlFor="flight-mission" className="block text-xs text-gray-500 mb-1">{t('mission.title')}</label>
      <div className="flex flex-wrap items-center gap-2">
        <select
          id="flight-mission"
          value={choice}
          disabled={busy}
          onChange={(e) => choose(e.target.value)}
          className="px-3 py-2 text-sm bg-drone-dark border border-gray-600 rounded-lg text-white disabled:opacity-50"
        >
          <option value="">{t('mission.notSet')}</option>
          <option value="incident">{t('mission.incident')}</option>
          <option value="training">{t('mission.training')}</option>
          <option value="other">{t('mission.other')}</option>
        </select>
        {choice === 'other' && (
          <input
            type="text"
            value={text}
            maxLength={MAX_MISSION_CHARS}
            readOnly={busy}
            autoFocus={draft !== null}
            list="flight-mission-suggestions"
            placeholder={t('mission.placeholder')}
            aria-label={t('mission.placeholder')}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing && canSave) void save({ type: 'other', text });
            }}
            className={`${pilotInputClass} flex-1 min-w-[10rem]`}
          />
        )}
        <datalist id="flight-mission-suggestions">
          {suggestions.map((value) => <option key={value} value={value} />)}
        </datalist>
        {draft !== null && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => { setDraft(null); setError(''); }}
              className="px-3 py-1.5 text-sm text-gray-400 hover:text-white transition-colors disabled:opacity-50"
            >
              {t('flightList.cancel')}
            </button>
            <button
              type="button"
              disabled={!canSave}
              onClick={() => void save({ type: 'other', text })}
              className="px-4 py-1.5 text-sm bg-drone-primary text-white rounded-lg hover:bg-drone-primary/80 transition-colors disabled:opacity-50"
            >
              {t('flightList.save')}
            </button>
          </>
        )}
      </div>
      {error && <p role="alert" className="mt-1 text-xs text-red-400">{error}</p>}
    </div>
  );
}
