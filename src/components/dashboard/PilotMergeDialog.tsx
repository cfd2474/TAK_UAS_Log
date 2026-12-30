import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog } from '@/components/ui/Dialog';
import type { DuplicatePair, SharedDetail } from '@/lib/pilotDuplicates';
import { pilotLabel } from '@/lib/pilots';
import { useFlightStore } from '@/stores/flightStore';
import type { PilotEdit, PilotListEntry } from '@/types';
import { pilotInputClass } from './PilotForm';
import { MERGE_FIELD_LABEL, PilotMergeForm } from './PilotMergeForm';

interface PilotMergeDialogProps {
  pilots: PilotListEntry[];
  duplicates: DuplicatePair[];
  /** Called after two records were merged; loads the list again. */
  onMerged: () => Promise<void>;
  onClose: () => void;
}

/** Find records of the same person, compare two of them and make them one. */
export function PilotMergeDialog({ pilots, duplicates, onMerged, onClose }: PilotMergeDialogProps) {
  const { t } = useTranslation();
  const mergePilots = useFlightStore((state) => state.mergePilots);
  const [pair, setPair] = useState<[PilotListEntry, PilotListEntry] | null>(null);
  const [own, setOwn] = useState<[string, string]>(['', '']);

  const reasons = (shared: SharedDetail[]) => {
    const same = shared.flatMap((detail) => (detail === 'similarName' ? [] : [t(MERGE_FIELD_LABEL[detail])]));
    return [
      ...(shared.includes('similarName') ? [t('pilots.mergeSimilar')] : []),
      ...(same.length ? [t('pilots.mergeSame', { fields: same.join(', ') })] : []),
    ].join(' · ');
  };
  const merge = async (pilot: PilotEdit) => {
    if (!pair) return;
    await mergePilots(pair[0].id, pair[1].id, pilot);
    await onMerged();
    setOwn(['', '']);
    setPair(null);
  };
  const ownPair = own.map((id) => pilots.find((pilot) => pilot.id === id));
  const compareOwn = () => {
    const [first, second] = ownPair;
    if (first && second) setPair([first, second]);
  };

  return (
    <Dialog title={t('pilots.mergeTitle')} onClose={onClose} width="max-w-lg">
      {pair ? <PilotMergeForm key={`${pair[0].id} ${pair[1].id}`} pilots={pair} onMerge={merge} onBack={() => setPair(null)} /> : (
        <>
          <div className="flex flex-col gap-3 min-h-0 overflow-y-auto p-1 -m-1">
            <p className="text-xs text-gray-400">{t(duplicates.length ? 'pilots.mergeIntro' : 'pilots.mergeNone')}</p>
            {duplicates.length > 0 && (
              <ul className="flex flex-col border-b border-gray-700">
                {duplicates.map(({ pilots: found, shared }) => (
                  <li key={`${found[0].id} ${found[1].id}`} className="flex items-center gap-3 py-2 border-t border-gray-700">
                    <div className="min-w-0 flex-1 text-sm text-gray-200 break-words">
                      {found.map((pilot) => (
                        <p key={pilot.id}>
                          {pilotLabel(pilot)}{' '}
                          <span className="text-xs text-gray-500">{t('pilots.mergeCounts', { flights: pilot.flightCount, crew: pilot.crewCount })}</span>
                        </p>
                      ))}
                      <p className="text-xs text-gray-400">{reasons(shared)}</p>
                    </div>
                    <button
                      type="button"
                      aria-label={`${t('pilots.mergeCompare')}: ${found.map(pilotLabel).join(', ')}`}
                      onClick={() => setPair(found)}
                      className="shrink-0 text-sm text-drone-primary hover:underline"
                    >
                      {t('pilots.mergeCompare')}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {pilots.length > 1 && (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1 text-xs text-gray-400">{t('pilots.mergeOwn')}</legend>
                {([0, 1] as const).map((index) => (
                  <select
                    key={index}
                    aria-label={t(index ? 'pilots.mergeSecond' : 'pilots.mergeFirst')}
                    value={own[index]}
                    onChange={(e) => setOwn((current) => (index ? [current[0], e.target.value] : [e.target.value, current[1]]))}
                    className={pilotInputClass}
                  >
                    <option value="">—</option>
                    {pilots.filter((pilot) => pilot.id !== own[index ? 0 : 1]).map((pilot) => <option key={pilot.id} value={pilot.id}>{pilotLabel(pilot)}</option>)}
                  </select>
                ))}
                <button type="button" disabled={!ownPair[0] || !ownPair[1]} onClick={compareOwn} className="self-start text-sm text-drone-primary hover:underline disabled:opacity-50 disabled:no-underline">
                  {t('pilots.mergeCompare')}
                </button>
              </fieldset>
            )}
          </div>
          <div className="flex justify-end">
            <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm text-gray-300 hover:text-white">{t('flightList.cancel')}</button>
          </div>
        </>
      )}
    </Dialog>
  );
}
