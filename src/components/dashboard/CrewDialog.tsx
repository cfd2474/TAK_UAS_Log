import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog } from '@/components/ui/Dialog';
import { CREW_ROLE_LABEL, CREW_ROLES, crewKey, crewLabel } from '@/lib/crew';
import { pilotLabel, withoutCredentials } from '@/lib/pilots';
import type { CrewMember, CrewRole, Flight, Pilot } from '@/types';
import { pilotInputClass } from './PilotForm';
import { usePilotList } from './usePilotList';

interface CrewDialogProps {
  flight: Flight;
  flights: Flight[];
  /** Closes the window when it resolves; shows the error when it rejects. */
  onSave: (crew: CrewMember[]) => Promise<void>;
  onClose: () => void;
}

const MAX_NAME_CHARS = 200;

/** Who helped with a flight besides its pilot: people from the pilot list, or typed names. */
export function CrewDialog({ flight, flights, onSave, onClose }: CrewDialogProps) {
  const { t } = useTranslation();
  const { pilots, failed, reload } = usePilotList(flights);
  const [crew, setCrew] = useState<CrewMember[]>(flight.crew ?? []);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const typed = query.trim().replace(/\s+/g, ' ');
  const taken = useMemo(() => new Set(crew.map(crewKey)), [crew]);
  const matches = useMemo(() => (pilots ?? []).filter((pilot) =>
    pilot.id !== flight.pilot?.id && !taken.has(pilot.id) && pilotLabel(pilot).toLowerCase().includes(typed.toLowerCase())),
  [pilots, flight.pilot, taken, typed]);
  const newcomer: CrewMember | null = typed ? { role: 'visualObserver', pilot: null, name: typed } : null;
  const canAddTyped = newcomer !== null && !taken.has(crewKey(newcomer));
  const listed = (pilot: Pilot): CrewMember => ({ role: 'visualObserver', pilot: withoutCredentials(pilot), name: '' });
  // Who the typed text means without a doubt: the only pilot of that name, or nobody in the list.
  const sameName = matches.filter((pilot) => typed && pilot.name.toLowerCase() === typed.toLowerCase());
  const meant = sameName.length === 1 ? listed(sameName[0])
    : (pilots || failed) && matches.length === 0 && canAddTyped ? newcomer : null;

  const add = (member: CrewMember) => {
    setCrew((list) => [...list, member]);
    setQuery('');
  };
  const setRole = (key: string, role: CrewRole) =>
    setCrew((list) => list.map((member) => (crewKey(member) === key ? { ...member, role } : member)));
  const remove = (key: string) => setCrew((list) => list.filter((member) => crewKey(member) !== key));

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      // A name that was typed but not added yet is meant to be saved too.
      await onSave(meant ? [...crew, meant] : crew);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setBusy(false);
    }
  };

  const choice = 'w-full text-left px-3 py-2 text-sm text-gray-300 hover:bg-gray-700/50 break-words';
  return (
    <Dialog title={t('crew.title')} onClose={onClose} width="max-w-md">
      <p className="text-xs text-gray-500">{t('crew.note')}</p>
      {crew.length > 0 && (
        <ul className="min-h-0 max-h-56 overflow-auto flex flex-col gap-2">
          {crew.map((member) => {
            const key = crewKey(member);
            const label = crewLabel(member);
            return (
              <li key={key} className="flex items-center gap-2">
                <span className="flex-1 min-w-0 text-sm text-white break-words">{label}</span>
                <select
                  value={member.role}
                  onChange={(e) => setRole(key, e.target.value as CrewRole)}
                  aria-label={`${t('crew.role')}: ${label}`}
                  className="px-2 py-1.5 text-sm bg-drone-dark border border-gray-600 rounded-lg text-white"
                >
                  {CREW_ROLES.map((role) => <option key={role} value={role}>{t(CREW_ROLE_LABEL[role])}</option>)}
                </select>
                <button
                  type="button"
                  onClick={() => remove(key)}
                  title={t('crew.remove')}
                  aria-label={`${t('crew.remove')}: ${label}`}
                  className="px-2 py-1 text-gray-400 hover:text-red-400"
                >
                  ✕
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <input
        type="text"
        value={query}
        autoFocus
        maxLength={MAX_NAME_CHARS}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing && meant) add(meant);
        }}
        placeholder={t('crew.search')}
        aria-label={t('crew.search')}
        className={pilotInputClass}
      />
      {(matches.length > 0 || canAddTyped) && (
        <div className="min-h-0 max-h-48 overflow-auto rounded-lg border border-gray-700">
          {matches.map((pilot) => (
            <button key={pilot.id} type="button" className={choice} onClick={() => add(listed(pilot))}>
              + {pilotLabel(pilot)}
            </button>
          ))}
          {newcomer && canAddTyped && (
            <button type="button" className={`${choice} italic`} onClick={() => add(newcomer)}>
              + {t('crew.addTyped', { name: typed })}
            </button>
          )}
        </div>
      )}
      {failed && (
        <p role="alert" className="text-xs text-red-400">
          {t('pilots.loadFailed')}{' '}
          <button type="button" className="underline" onClick={() => void reload()}>{t('flightDetails.retry')}</button>
        </p>
      )}
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      <div className="flex justify-end gap-3">
        <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm text-gray-300 hover:text-white">
          {t('flightList.cancel')}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void save()}
          className="px-3 py-1.5 text-sm bg-drone-primary text-white rounded-lg hover:bg-drone-primary/80 disabled:opacity-50"
        >
          {t('pilots.save')}
        </button>
      </div>
    </Dialog>
  );
}
