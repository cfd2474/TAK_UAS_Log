/**
 * Notes of the open flight, typed directly on its page.
 * Render with the flight's id as key, so each flight gets its own editor.
 */

import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_FLIGHT_NOTES_CHARS } from '@/lib/flightNotes';
import { useFlightStore } from '@/stores/flightStore';
import { pilotInputClass } from './PilotForm';

/** Text not saved yet, by flight: opening another flight or page must not lose it. */
const unsavedDrafts = new Map<number, string>();

interface FlightNotesProps {
  flightId: number;
  notes: string;
}

export function FlightNotes({ flightId, notes }: FlightNotesProps) {
  const { t } = useTranslation();
  const updateFlightNotes = useFlightStore((state) => state.updateFlightNotes);
  const [draft, setDraft] = useState(() => unsavedDrafts.get(flightId) ?? null);
  const [isSaving, setIsSaving] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const text = draft ?? notes;
  const isChanged = text.trim() !== notes.trim();

  // Grow with the text; the class limits the height, then it scrolls
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${input.scrollHeight + input.offsetHeight - input.clientHeight}px`;
  }, [text]);

  const change = (value: string | null) => {
    if (value === null) unsavedDrafts.delete(flightId);
    else unsavedDrafts.set(flightId, value);
    setDraft(value);
  };

  const save = async () => {
    if (isSaving || !isChanged) return;
    setIsSaving(true);
    const saved = await updateFlightNotes(flightId, text.trim() || null);
    if (saved) change(null);
    setIsSaving(false);
  };

  return (
    <div className="mb-3">
      <label htmlFor="flight-notes" className="block text-xs text-gray-500 mb-1">{t('manual.notes')}</label>
      <textarea
        id="flight-notes"
        ref={inputRef}
        rows={1}
        value={text}
        maxLength={MAX_FLIGHT_NOTES_CHARS}
        readOnly={isSaving}
        placeholder={t('flightList.addNotePlaceholder')}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void save();
        }}
        className={`${pilotInputClass} block resize-none max-h-48 overflow-y-auto`}
      />
      {isChanged && (
        <div className="flex flex-wrap items-center justify-end gap-2 mt-2">
          <span className="mr-auto text-xs text-gray-500">
            {t('flightStats.notesNotSaved')} · {t('manual.charCount', { n: text.length, max: MAX_FLIGHT_NOTES_CHARS })}
          </span>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => change(null)}
            className="px-3 py-1.5 text-sm text-gray-400 hover:text-white transition-colors disabled:opacity-50"
          >
            {t('flightList.cancel')}
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void save()}
            className="px-4 py-1.5 text-sm bg-drone-primary text-white rounded-lg hover:bg-drone-primary/80 transition-colors disabled:opacity-50"
          >
            {t('flightList.save')}
          </button>
        </div>
      )}
    </div>
  );
}
