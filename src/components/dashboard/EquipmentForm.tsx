import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Equipment, EquipmentDetails, EquipmentType, NewEquipment } from '@/types';
import { pilotInputClass } from './PilotForm';

export const TYPE_LABEL: Record<EquipmentType, string> = {
  aircraft: 'equipment.aircraft', battery: 'equipment.batteries', payload: 'equipment.payloads', controller: 'equipment.controllers',
};

interface EquipmentFormProps {
  /** The item to edit; a new one when left out. */
  item?: Equipment;
  initialType: EquipmentType;
  /** Shown for an item without a name of its own. */
  fallbackName?: string;
  displaySerial?: string;
  /** Known agencies, offered while typing. */
  agencies: string[];
  /** Both show the error when they reject. */
  onSubmit: (item: NewEquipment) => Promise<void>;
  onDelete?: () => Promise<void>;
  onCancel: () => void;
}

/** Everything recorded about an item, for adding or editing it. */
export function EquipmentForm({
  item, initialType, fallbackName, displaySerial, agencies, onSubmit, onDelete, onCancel,
}: EquipmentFormProps) {
  const { t } = useTranslation();
  const listId = useId();
  const [draft, setDraft] = useState<NewEquipment>({
    type: item?.type ?? initialType,
    serial: item?.serial ?? '',
    name: item?.name ?? '',
    model: item?.model ?? '',
    agency: item?.agency ?? '',
    notes: item?.notes ?? '',
    retired: item?.retired ?? false,
    registration: item?.registration ?? '',
    registrationExpiresOn: item?.registrationExpiresOn ?? null,
  });
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');

  const change = (values: Partial<NewEquipment>) => setDraft((value) => ({ ...value, ...values }));
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setBusy(false);
    }
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (!draft.serial.trim()) {
      setError(t('equipment.serialRequired'));
      return;
    }
    // The fields are hidden, but keep what was typed, after choosing another type.
    void run(() => onSubmit(draft.type === 'aircraft' ? draft : { ...draft, registration: '', registrationExpiresOn: null }));
  };

  const field = (key: keyof EquipmentDetails & ('name' | 'model' | 'agency' | 'registration'), label: string, placeholder?: string | null) => (
    <label className="block text-xs text-gray-400">
      {label}
      <input
        type="text"
        value={draft[key]}
        maxLength={200}
        autoFocus={!!item && key === 'name'}
        placeholder={placeholder ?? undefined}
        list={key === 'agency' ? listId : undefined}
        onChange={(e) => change({ [key]: e.target.value })}
        className={`${pilotInputClass} mt-1`}
      />
    </label>
  );

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 min-h-0 overflow-y-auto p-1 -m-1">
      <datalist id={listId}>{agencies.map((agency) => <option key={agency} value={agency} />)}</datalist>
      {item ? (
        <p className="text-xs text-gray-400">{t(TYPE_LABEL[item.type])} · {displaySerial}</p>
      ) : (
        <>
          <label className="block text-xs text-gray-400">
            {t('equipment.type')}
            <select value={draft.type} onChange={(e) => change({ type: e.target.value as EquipmentType })} className={`${pilotInputClass} mt-1`}>
              {(Object.keys(TYPE_LABEL) as EquipmentType[]).map((type) => <option key={type} value={type}>{t(TYPE_LABEL[type])}</option>)}
            </select>
          </label>
          <label className="block text-xs text-gray-400">
            {t('equipment.serial')}
            <input type="text" value={draft.serial} autoFocus maxLength={200} onChange={(e) => change({ serial: e.target.value })} className={`${pilotInputClass} mt-1`} />
          </label>
        </>
      )}
      {field('name', t('equipment.name'), fallbackName)}
      {field('model', t('equipment.model'), item?.detectedModel)}
      <div>
        {field('agency', t('pilots.agency'), item?.detectedAgency)}
        <p className="mt-1 text-xs text-gray-500">{t('equipment.agencyNote')}</p>
      </div>
      {draft.type === 'aircraft' && (
        <>
          {field('registration', t('equipment.registration'))}
          <label className="block text-xs text-gray-400">
            {t('equipment.registrationExpires')}
            <input
              type="date"
              value={draft.registrationExpiresOn ?? ''}
              onChange={(e) => change({ registrationExpiresOn: e.target.value || null })}
              className={`${pilotInputClass} mt-1`}
            />
          </label>
        </>
      )}
      <label className="block text-xs text-gray-400">
        {t('equipment.notes')}
        <textarea rows={2} value={draft.notes} maxLength={2000} onChange={(e) => change({ notes: e.target.value })} className={`${pilotInputClass} mt-1 resize-y`} />
      </label>
      <label className="flex items-center gap-2 text-xs text-gray-300">
        <input type="checkbox" checked={draft.retired} onChange={(e) => change({ retired: e.target.checked })} />
        {t('equipment.retire')}
      </label>
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      <div className="flex items-center justify-end gap-3">
        {onDelete && (
          <button
            type="button"
            disabled={busy}
            onClick={() => (confirming ? void run(onDelete) : setConfirming(true))}
            className="mr-auto text-xs text-red-400 hover:underline disabled:opacity-50"
          >
            {t(confirming ? 'pilots.confirmDelete' : 'pilots.delete')}
          </button>
        )}
        <button type="button" onClick={onCancel} className="px-3 py-1.5 text-sm text-gray-300 hover:text-white">{t('flightList.cancel')}</button>
        <button type="submit" disabled={busy} className="px-3 py-1.5 text-sm bg-drone-primary text-white rounded-lg hover:bg-drone-primary/80 disabled:opacity-50">
          {t('pilots.save')}
        </button>
      </div>
    </form>
  );
}
