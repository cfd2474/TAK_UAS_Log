/**
 * A value of the open flight, chosen from a list or typed directly on its page.
 * Render with the flight's id as key, so each flight gets its own editor.
 */

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_CHOICE_CHARS, type Choice } from '@/lib/flightChoice';
import { pilotInputClass } from './PilotForm';

interface FlightChoiceProps<T extends string> {
  /** Unique on the page. */
  id: string;
  label: string;
  placeholder: string;
  options: { type: T; label: string }[];
  /** Null while not set. */
  saved: Choice | null;
  /** Texts typed on other flights. */
  suggestions: string[];
  onSave: (choice: { type: T } | { type: 'other'; text: string } | null) => Promise<void>;
}

export function FlightChoice<T extends string>({ id, label, placeholder, options, saved, suggestions, onSave }: FlightChoiceProps<T>) {
  const { t } = useTranslation();
  const savedText = saved && 'text' in saved ? saved.text : '';
  // Text that is not saved yet; null while there is none.
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const choice = draft !== null ? 'other' : saved?.type ?? '';
  const text = draft ?? savedText;
  const canSave = !busy && text.trim() !== '' && text.trim() !== savedText;

  const save = async (value: Parameters<typeof onSave>[0]) => {
    setBusy(true);
    setError('');
    try {
      await onSave(value);
      setDraft(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
    setBusy(false);
  };
  const choose = (value: string) => {
    if (value === 'other') {
      setDraft(savedText);
      return;
    }
    const option = options.find(({ type }) => type === value);
    void save(option ? { type: option.type } : null);
  };

  return (
    <div className="max-w-full">
      <label htmlFor={id} className="block text-xs text-gray-500 mb-1">{label}</label>
      <div className="flex flex-wrap items-center gap-2">
        <select
          id={id}
          value={choice}
          disabled={busy}
          onChange={(e) => choose(e.target.value)}
          className="px-3 py-2 text-sm bg-drone-dark border border-gray-600 rounded-lg text-white disabled:opacity-50"
        >
          <option value="">{t('mission.notSet')}</option>
          {options.map((option) => <option key={option.type} value={option.type}>{option.label}</option>)}
          <option value="other">{t('mission.other')}</option>
        </select>
        {choice === 'other' && (
          <input
            type="text"
            value={text}
            maxLength={MAX_CHOICE_CHARS}
            readOnly={busy}
            autoFocus={draft !== null}
            list={`${id}-suggestions`}
            placeholder={placeholder}
            aria-label={placeholder}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing && canSave) void save({ type: 'other', text });
            }}
            className={`${pilotInputClass} flex-1 min-w-[14rem]`}
          />
        )}
        <datalist id={`${id}-suggestions`}>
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
