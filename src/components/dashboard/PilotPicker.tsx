import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as api from '@/lib/api';
import { Dialog } from '@/components/ui/Dialog';
import { knownAgencies, pilotLabel, withoutCredentials } from '@/lib/pilots';
import type { Pilot, PilotDetails } from '@/types';
import { PilotForm, pilotInputClass } from './PilotForm';

interface PilotPickerProps {
  title: string;
  /** The pilot set now. Leave out when the flights differ, so nothing is preselected. */
  current?: Pilot | null;
  /** Closes the picker when it resolves; shows the error when it rejects. */
  onSave: (pilot: Pilot | null) => Promise<void> | void;
  onClose: () => void;
}

/** Choose a pilot from the profile's list, add a new one, or choose nobody. */
export function PilotPicker({ title, current, onSave, onClose }: PilotPickerProps) {
  const { t } = useTranslation();
  const [pilots, setPilots] = useState<Pilot[] | null>(null);
  const [choice, setChoice] = useState<Pilot | null | undefined>(current);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api.listPilots().then(
      (list) => {
        if (!active) return;
        setPilots(list.map(withoutCredentials));
        setAdding(list.length === 0);
      },
      () => { if (active) setError(t('pilots.loadFailed')); },
    );
    return () => { active = false; };
  }, [t]);

  const shown = useMemo(() => {
    const text = query.trim().toLowerCase();
    return (pilots ?? []).filter((pilot) => pilotLabel(pilot).toLowerCase().includes(text));
  }, [pilots, query]);

  const save = async () => {
    if (choice === undefined) return;
    setBusy(true);
    setError('');
    try {
      await onSave(choice);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setBusy(false);
    }
  };
  const add = async (details: PilotDetails) => {
    const pilot = await api.createPilot(details);
    setPilots((list) => [...(list ?? []), pilot]);
    setChoice(pilot);
    setQuery('');
    setAdding(false);
  };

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

  return (
    <Dialog title={title} onClose={onClose}>
      {adding ? (
        <PilotForm
          initial={{ name: query.trim() }}
          agencies={knownAgencies(pilots ?? [])}
          submitLabel={t('pilots.add')}
          onSubmit={add}
          onCancel={() => (pilots?.length ? setAdding(false) : onClose())}
        />
      ) : (
        <>
          <input
            type="text"
            value={query}
            autoFocus
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('pilots.search')}
            aria-label={t('pilots.search')}
            className={pilotInputClass}
          />
          <div role="radiogroup" aria-label={title} className="min-h-0 max-h-64 overflow-auto rounded-lg border border-gray-700">
            {row('none', t('pilots.noPilot'), null)}
            {shown.map((pilot) => row(pilot.id, pilotLabel(pilot), pilot))}
            {pilots && shown.length === 0 && <p className="px-3 py-2 text-sm text-gray-500">{t('pilots.noMatches')}</p>}
          </div>
          <button type="button" onClick={() => { setError(''); setAdding(true); }} className="self-start text-sm text-drone-primary hover:underline">
            + {t('pilots.add')}
          </button>
          {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm text-gray-300 hover:text-white">
              {t('flightList.cancel')}
            </button>
            <button
              type="button"
              disabled={busy || choice === undefined}
              onClick={() => void save()}
              className="px-3 py-1.5 text-sm bg-drone-primary text-white rounded-lg hover:bg-drone-primary/80 disabled:opacity-50"
            >
              {t('pilots.save')}
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}
