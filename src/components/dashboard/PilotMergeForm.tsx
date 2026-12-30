import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { pilotLabel } from '@/lib/pilots';
import { formatIsoDay } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { PilotEdit, PilotListEntry, PilotType } from '@/types';
import { PILOT_TYPE_LABEL, pilotInputClass } from './PilotForm';

const FIELDS = ['name', 'agency', 'pilotId', 'type', 'licenseNumber', 'issuedOn', 'expiresOn', 'notes'] as const;
type Field = typeof FIELDS[number];
const MAX_NOTES = 2000;

export const MERGE_FIELD_LABEL: Record<Field, string> = {
  name: 'pilots.name', agency: 'pilots.agency', pilotId: 'pilots.pilotId', type: 'pilots.type',
  licenseNumber: 'pilots.licenseNumber', issuedOn: 'pilots.issuedOn', expiresOn: 'pilots.expiresOn', notes: 'equipment.notes',
};

function valueOf({ credentials, ...details }: PilotListEntry, field: Field): string {
  switch (field) {
    case 'name': case 'agency': case 'pilotId': return details[field];
    default: return credentials[field] ?? '';
  }
}

interface Option {
  value: string;
  /** Whose value it is; null when both have it. */
  source: string | null;
}

/** The value taken for a field: that of an option, or one typed here. */
interface Choice {
  option: number | 'other' | null;
  typed: string;
}

interface PilotMergeFormProps {
  pilots: [PilotListEntry, PilotListEntry];
  /** Shows the error when it rejects. */
  onMerge: (pilot: PilotEdit) => Promise<void>;
  onBack: () => void;
}

/** Compare two records and choose, detail by detail, what the merged pilot is listed with. */
export function PilotMergeForm({ pilots, onMerge, onBack }: PilotMergeFormProps) {
  const { t } = useTranslation();
  const id = useId();
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);
  const names = [t('pilots.mergeFirst'), t('pilots.mergeSecond')];

  const options = (field: Field): Option[] => {
    const [first, second] = pilots.map((pilot) => valueOf(pilot, field));
    if (first === second) return first ? [{ value: first, source: null }] : [];
    const both = `${first}\n${second}`;
    return [
      { value: first, source: names[0] }, { value: second, source: names[1] },
      ...(field === 'notes' && first && second && both.length <= MAX_NOTES ? [{ value: both, source: t('pilots.mergeBoth') }] : []),
    ];
  };
  const fields = FIELDS.filter((field) => options(field).length > 0);
  // Two different values are left open: neither record is taken to be right.
  // Nor is a date that only one has, when it may belong to the other license.
  const [license, otherLicense] = pilots.map((pilot) => pilot.credentials.licenseNumber);
  const twoLicenses = !!license && !!otherLicense && license !== otherLicense;
  const [choices, setChoices] = useState(() => Object.fromEntries(FIELDS.map((field): [Field, Choice] => {
    const filled = options(field).flatMap(({ value }, index) => (value ? [index] : []));
    const unsure = twoLicenses && (field === 'issuedOn' || field === 'expiresOn') && options(field).length > 1;
    return [field, { option: filled.length === 1 && !unsure ? filled[0] : null, typed: '' }];
  })) as Record<Field, Choice>);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const chosen = (field: Field): string => {
    const { option, typed } = choices[field];
    if (option === 'other') return typed;
    return option === null ? '' : options(field)[option].value;
  };
  const open = fields.filter((field) => choices[field].option === null);
  const choose = (field: Field, choice: Partial<Choice>) =>
    setChoices((current) => ({ ...current, [field]: { ...current[field], ...choice } }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || open.length) return;
    if (!chosen('name').trim() && !chosen('pilotId').trim()) {
      setError(t('pilots.required'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onMerge({
        name: chosen('name'), agency: chosen('agency'), pilotId: chosen('pilotId'),
        credentials: {
          type: (chosen('type') || null) as PilotType | null, licenseNumber: chosen('licenseNumber'),
          issuedOn: chosen('issuedOn') || null, expiresOn: chosen('expiresOn') || null, notes: chosen('notes'),
        },
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setBusy(false);
    }
  };

  const shown = (field: Field, value: string): string => {
    if (!value) return '—';
    if (field === 'type') return t(PILOT_TYPE_LABEL[value as PilotType]);
    return field === 'issuedOn' || field === 'expiresOn' ? formatIsoDay(value, dateLocale, appLanguage) : value;
  };
  const otherInput = (field: Field) => {
    const shared = {
      value: choices[field].typed,
      'aria-label': `${t(MERGE_FIELD_LABEL[field])}: ${t('pilots.mergeOther')}`,
      className: `${pilotInputClass} !py-1`,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => choose(field, { option: 'other', typed: e.target.value }),
    };
    if (field === 'notes') return <textarea rows={2} maxLength={MAX_NOTES} {...shared} />;
    if (field === 'type') {
      return (
        <select {...shared}>
          <option value="">—</option>
          {(Object.keys(PILOT_TYPE_LABEL) as PilotType[]).map((type) => <option key={type} value={type}>{t(PILOT_TYPE_LABEL[type])}</option>)}
        </select>
      );
    }
    return <input type={field === 'issuedOn' || field === 'expiresOn' ? 'date' : 'text'} maxLength={200} autoComplete="off" {...shared} />;
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3 min-h-0">
      <div className="flex flex-col gap-3 min-h-0 overflow-y-auto p-1 -m-1">
        <ul className="text-sm text-gray-200">
          {pilots.map((pilot, index) => (
            <li key={pilot.id}>
              <span className="text-gray-400">{names[index]}:</span> {pilotLabel(pilot)}{' '}
              <span className="text-xs text-gray-500">{t('pilots.mergeCounts', { flights: pilot.flightCount, crew: pilot.crewCount })}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-gray-400">{t('pilots.mergeChoose')}</p>
        {fields.map((field) => (
          <fieldset key={field} className={`rounded-lg border px-3 pb-2 ${choices[field].option === null ? 'border-amber-500/60' : 'border-gray-700'}`}>
            <legend className="px-1 text-xs text-gray-400">{t(MERGE_FIELD_LABEL[field])}</legend>
            {options(field).map(({ value, source }, index) => (
              <label key={index} className="flex items-start gap-2 py-0.5 text-sm text-gray-200 cursor-pointer">
                <input type="radio" name={`${id}-${field}`} className="mt-1" checked={choices[field].option === index} onChange={() => choose(field, { option: index })} />
                <span className="min-w-0 break-words whitespace-pre-line">{shown(field, value)}</span>
                {source && <span className="ml-auto shrink-0 text-xs text-gray-500">{source}</span>}
              </label>
            ))}
            <div className="flex items-center gap-2 py-0.5 text-sm text-gray-200">
              <label className="flex items-center gap-2 shrink-0 cursor-pointer">
                <input type="radio" name={`${id}-${field}`} checked={choices[field].option === 'other'} onChange={() => choose(field, { option: 'other' })} />
                {t('pilots.mergeOther')}
              </label>
              {otherInput(field)}
            </div>
          </fieldset>
        ))}
      </div>
      <p className="text-xs text-gray-500">{t('pilots.mergeNote')}</p>
      {open.length > 0 && <p className="text-xs text-amber-500">{t('pilots.mergeOpen', { fields: open.map((field) => t(MERGE_FIELD_LABEL[field])).join(', ') })}</p>}
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      <div className="flex justify-end gap-3">
        <button type="button" disabled={busy} onClick={onBack} className="px-3 py-1.5 text-sm text-gray-300 hover:text-white">{t('pilots.mergeBack')}</button>
        <button type="submit" disabled={busy || open.length > 0} className="px-3 py-1.5 text-sm bg-drone-primary text-white rounded-lg hover:bg-drone-primary/80 disabled:opacity-50">
          {t('pilots.mergeSave')}
        </button>
      </div>
    </form>
  );
}
