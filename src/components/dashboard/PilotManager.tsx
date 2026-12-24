import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as api from '@/lib/api';
import { Dialog } from '@/components/ui/Dialog';
import { knownAgencies, pilotLabel } from '@/lib/pilots';
import { useFlightStore } from '@/stores/flightStore';
import type { PilotDetails, PilotListEntry } from '@/types';
import { PilotForm, pilotInputClass } from './PilotForm';

/** Add, correct and delete the pilots of the open profile. */
export function PilotManager({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const locale = useFlightStore((state) => state.locale);
  const updatePilot = useFlightStore((state) => state.updatePilot);
  const [pilots, setPilots] = useState<PilotListEntry[] | null>(null);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<PilotListEntry | 'new' | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = async () => setPilots(await api.listPilots());
  useEffect(() => {
    let active = true;
    api.listPilots().then(
      (list) => { if (active) setPilots(list); },
      () => { if (active) setError(t('pilots.loadFailed')); },
    );
    return () => { active = false; };
  }, [t]);

  const shown = useMemo(() => {
    const text = query.trim().toLowerCase();
    return (pilots ?? []).filter((pilot) => pilotLabel(pilot).toLowerCase().includes(text));
  }, [pilots, query]);

  const submit = async (details: PilotDetails) => {
    if (editing === 'new') await api.createPilot(details);
    else if (editing) await updatePilot(editing.id, details);
    await load();
    setEditing(null);
  };
  const remove = async (id: string) => {
    setError('');
    setDeleting(null);
    try {
      await api.deletePilot(id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
    await load().catch(() => setError(t('pilots.loadFailed')));
  };

  if (editing) {
    return (
      <Dialog title={t(editing === 'new' ? 'pilots.add' : 'pilots.edit')} onClose={() => setEditing(null)}>
        <PilotForm
          initial={editing === 'new' ? undefined : editing}
          agencies={knownAgencies(pilots ?? [])}
          submitLabel={t(editing === 'new' ? 'pilots.add' : 'pilots.save')}
          onSubmit={submit}
          onCancel={() => setEditing(null)}
        />
      </Dialog>
    );
  }

  const action = 'text-xs hover:underline disabled:opacity-40 disabled:no-underline disabled:cursor-not-allowed';
  return (
    <Dialog title={t('pilots.manage')} onClose={onClose} width="max-w-lg">
      <input
        type="text"
        value={query}
        autoFocus
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t('pilots.search')}
        aria-label={t('pilots.search')}
        className={pilotInputClass}
      />
      <ul className="min-h-0 max-h-96 overflow-auto rounded-lg border border-gray-700 divide-y divide-gray-700/50">
        {pilots && shown.length === 0 && (
          <li className="px-3 py-2 text-sm text-gray-500">{t(pilots.length ? 'pilots.noMatches' : 'pilots.noPilots')}</li>
        )}
        {shown.map((pilot) => (
          <li key={pilot.id} className="px-3 py-2 flex items-center gap-3">
            <div className="flex-1 min-w-0">
              <p className="text-sm text-gray-200 truncate" title={pilotLabel(pilot)}>{pilotLabel(pilot)}</p>
              <p className="text-xs text-gray-500">{t('pilots.flights')}: {pilot.flightCount.toLocaleString(locale)}</p>
            </div>
            {deleting === pilot.id ? (
              <>
                <button type="button" className={`${action} text-red-400`} onClick={() => void remove(pilot.id)}>{t('pilots.confirmDelete')}</button>
                <button type="button" className={`${action} text-gray-400`} onClick={() => setDeleting(null)}>{t('flightList.cancel')}</button>
              </>
            ) : (
              <>
                <button type="button" className={`${action} text-drone-primary`} onClick={() => { setError(''); setEditing(pilot); }}>{t('pilots.editAction')}</button>
                <button
                  type="button"
                  className={`${action} text-red-400`}
                  disabled={pilot.flightCount > 0}
                  title={pilot.flightCount > 0 ? t('pilots.hasFlights') : undefined}
                  onClick={() => setDeleting(pilot.id)}
                >
                  {t('pilots.delete')}
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      <p className="text-xs text-gray-500">{t('pilots.manageNote')}</p>
      <div className="flex justify-between gap-3">
        <button type="button" onClick={() => { setError(''); setEditing('new'); }} className="text-sm text-drone-primary hover:underline">+ {t('pilots.add')}</button>
        <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm text-gray-300 hover:text-white">{t('pilots.close')}</button>
      </div>
    </Dialog>
  );
}
