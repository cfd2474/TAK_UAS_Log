import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import * as api from '@/lib/api';
import { pilotLabel } from '@/lib/pilots';
import type { Pilot, PilotDetails } from '@/types';

interface PilotPickerProps {
  title: string;
  /** The pilot set now. Leave out when the flights differ, so nothing is preselected. */
  current?: Pilot | null;
  /** Closes the picker when it resolves; shows the error when it rejects. */
  onSave: (pilot: Pilot | null) => Promise<void> | void;
  onClose: () => void;
}

const EMPTY: PilotDetails = { agency: '', name: '', pilotId: '' };
const inputClass =
  'w-full px-3 py-2 text-sm bg-drone-dark border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-drone-primary';

/** Choose a pilot from the profile's list, add a new one, or choose nobody. */
export function PilotPicker({ title, current, onSave, onClose }: PilotPickerProps) {
  const { t } = useTranslation();
  const [pilots, setPilots] = useState<Pilot[] | null>(null);
  const [choice, setChoice] = useState<Pilot | null | undefined>(current);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<PilotDetails | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api.listPilots().then(
      (list) => {
        if (!active) return;
        setPilots(list);
        if (list.length === 0) setDraft(EMPTY);
      },
      () => { if (active) setError(t('pilots.loadFailed')); },
    );
    return () => { active = false; };
  }, [t]);

  const shown = useMemo(() => {
    const text = query.trim().toLowerCase();
    return (pilots ?? []).filter((pilot) => pilotLabel(pilot).toLowerCase().includes(text));
  }, [pilots, query]);
  const agencies = useMemo(
    () => Array.from(new Set((pilots ?? []).map((pilot) => pilot.agency).filter(Boolean))),
    [pilots],
  );

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };
  const save = () => run(async () => {
    if (choice === undefined) return;
    await onSave(choice);
    onClose();
  });
  const add = () => run(async () => {
    if (!draft) return;
    if (!draft.name.trim() && !draft.pilotId.trim()) throw new Error(t('pilots.required'));
    const pilot = await api.createPilot(draft);
    setPilots((list) => [...(list ?? []), pilot]);
    setChoice(pilot);
    setQuery('');
    setDraft(null);
  });

  const row = (key: string, label: string, value: Pilot | null) => {
    const active = choice !== undefined && choice?.id === value?.id;
    return (
      <button
        key={key}
        type="button"
        role="radio"
        aria-checked={active}
        onClick={() => setChoice(value)}
        className={`w-full text-left px-3 py-2 text-sm transition-colors ${active ? 'bg-drone-primary/20 text-drone-primary' : 'text-gray-300 hover:bg-gray-700/50'} ${value ? '' : 'italic'}`}
      >
        {label}
      </button>
    );
  };
  const field = (key: keyof PilotDetails, label: string, autoFocus = false) => (
    <label className="block text-xs text-gray-400">
      {label}
      <input
        type="text"
        value={draft?.[key] ?? ''}
        maxLength={200}
        autoFocus={autoFocus}
        list={key === 'agency' ? 'pilot-picker-agencies' : undefined}
        onChange={(e) => setDraft((value) => ({ ...(value ?? EMPTY), [key]: e.target.value }))}
        onKeyDown={(e) => { if (e.key === 'Enter' && !busy) void add(); }}
        className={`${inputClass} mt-1`}
      />
    </label>
  );

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm mobile-safe-container"
      onClick={(e) => { e.stopPropagation(); onClose(); }}
      onKeyDown={(e) => {
        // Keep keys away from the flight list and any window underneath.
        e.stopPropagation();
        if (e.key === 'Escape') onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm max-h-full flex flex-col bg-drone-secondary border border-gray-700 rounded-xl shadow-2xl p-4 gap-3"
      >
        <h2 className="text-base font-semibold text-white">{title}</h2>
        {draft ? (
          <>
            <datalist id="pilot-picker-agencies">{agencies.map((agency) => <option key={agency} value={agency} />)}</datalist>
            {field('agency', t('pilots.agency'), true)}
            {field('name', t('pilots.name'))}
            {field('pilotId', t('pilots.pilotId'))}
          </>
        ) : (
          <>
            <input
              type="text"
              value={query}
              autoFocus
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('pilots.search')}
              aria-label={t('pilots.search')}
              className={inputClass}
            />
            <div role="radiogroup" aria-label={title} className="min-h-0 max-h-64 overflow-auto rounded-lg border border-gray-700">
              {row('none', t('pilots.noPilot'), null)}
              {shown.map((pilot) => row(pilot.id, pilotLabel(pilot), pilot))}
              {pilots && shown.length === 0 && <p className="px-3 py-2 text-sm text-gray-500">{t('pilots.noMatches')}</p>}
            </div>
            <button type="button" onClick={() => { setError(''); setDraft({ ...EMPTY, name: query.trim() }); }} className="self-start text-sm text-drone-primary hover:underline">
              + {t('pilots.add')}
            </button>
          </>
        )}
        {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
        <div className="flex justify-end gap-3">
          <button type="button" onClick={() => (draft && pilots?.length ? setDraft(null) : onClose())} className="px-3 py-1.5 text-sm text-gray-300 hover:text-white">
            {t('flightList.cancel')}
          </button>
          <button
            type="button"
            disabled={busy || (!draft && choice === undefined)}
            onClick={() => void (draft ? add() : save())}
            className="px-3 py-1.5 text-sm bg-drone-primary text-white rounded-lg hover:bg-drone-primary/80 disabled:opacity-50"
          >
            {draft ? t('pilots.add') : t('pilots.save')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
