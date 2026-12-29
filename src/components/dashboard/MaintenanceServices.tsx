import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog } from '@/components/ui/Dialog';
import {
  hasLimit, MAX_SERVICE_NAME, type MaintenanceService, type MaintenanceThresholds, type ServiceLimits,
} from '@/lib/maintenance';
import { useFlightStore } from '@/stores/flightStore';
import type { MaintainedType } from '@/types';
import { pilotInputClass } from './PilotForm';

const MAX_LIMIT = 100_000;
const LIMIT_FIELDS: { key: keyof MaintenanceThresholds; label: string; pattern: RegExp }[] = [
  { key: 'flights', label: 'services.everyFlights', pattern: /^\d+$/ },
  { key: 'airtime', label: 'services.everyHours', pattern: /^\d+([.,]\d+)?$/ },
  { key: 'days', label: 'services.everyDays', pattern: /^\d+$/ },
];

/** Blank is no limit; undefined cannot be used. */
function readLimit(text: string, pattern: RegExp): number | null | undefined {
  const value = text.trim();
  if (!value) return null;
  const number = pattern.test(value) ? Number(value.replace(',', '.')) : 0;
  return number > 0 && number <= MAX_LIMIT ? number : undefined;
}

interface MaintenanceServicesProps {
  type: MaintainedType;
  /** The type's equipment, for the window's title. */
  title: string;
  services: MaintenanceService[];
  isLight: boolean;
}

/** The services with their own limits for one type of equipment. */
export function MaintenanceServices({ type, title, services, isLight }: MaintenanceServicesProps) {
  const { t } = useTranslation();
  // Services that could not be loaded must not look as if there were none.
  const isReady = useFlightStore((state) => state.maintenanceLogsStatus === 'ready');
  const [editing, setEditing] = useState<MaintenanceService | 'new' | null>(null);
  const limitsText = ({ flights, airtime, days }: ServiceLimits) => [
    ...(flights === null ? [] : [t('services.flights', { n: flights })]),
    ...(airtime === null ? [] : [t('services.hours', { n: airtime })]),
    ...(days === null ? [] : [t('pilots.days', { n: days })]),
  ].join(' · ');
  const link = 'text-drone-primary hover:underline disabled:opacity-50';

  return (
    <section aria-label={`${title}: ${t('services.title')}`} className="mb-4 text-xs">
      <div className="flex items-center justify-between gap-2">
        <h5 className={`font-semibold ${isLight ? 'text-gray-900' : 'text-white'}`}>{t('services.title')}</h5>
        <button type="button" disabled={!isReady} className={link} onClick={() => setEditing('new')}>+ {t('services.add')}</button>
      </div>
      {services.length === 0 ? <p className="mt-1 text-gray-500">{t('services.note')}</p> : (
        <ul>
          {services.map((service) => (
            <li key={service.id} className="mt-1.5 flex items-baseline gap-2">
              <span className="min-w-0 flex-1 wrap-anywhere">
                <span className={isLight ? 'text-gray-900' : 'text-white'}>{service.name}</span>
                <span className="text-gray-500"> · {limitsText(service.limits)}</span>
              </span>
              <button type="button" className={link} aria-label={`${t('pilots.editAction')}: ${service.name}`} onClick={() => setEditing(service)}>
                {t('pilots.editAction')}
              </button>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <ServiceDialog type={type} title={title} service={editing === 'new' ? null : editing} services={services} onClose={() => setEditing(null)} />
      )}
    </section>
  );
}

interface ServiceDialogProps extends Omit<MaintenanceServicesProps, 'isLight'> {
  /** Null for a new one. */
  service: MaintenanceService | null;
  onClose: () => void;
}

function ServiceDialog({ type, title, service, services, onClose }: ServiceDialogProps) {
  const { t } = useTranslation();
  const update = useFlightStore((state) => state.updateMaintenanceServices);
  const [name, setName] = useState(service?.name ?? '');
  const [draft, setDraft] = useState({
    flights: String(service?.limits.flights ?? ''),
    airtime: String(service?.limits.airtime ?? ''),
    days: String(service?.limits.days ?? ''),
  });
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const apply = async (change: (saved: MaintenanceService[]) => MaintenanceService[]) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await update(change);
      onClose();
    } catch (reason) {
      console.warn('Failed to save maintenance services:', reason);
      setError(t('equipment.limitsError'));
      setBusy(false);
    }
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const newName = name.trim();
    const read = Object.fromEntries(LIMIT_FIELDS.map(({ key, pattern }) => [key, readLimit(draft[key], pattern)]));
    const isNameUsed = services.some((other) => other.id !== service?.id && other.name.toLowerCase() === newName.toLowerCase());
    if (!newName) setError(t('services.nameRequired'));
    else if (isNameUsed) setError(t('services.nameUsed'));
    else if (Object.values(read).includes(undefined) || !hasLimit(read as ServiceLimits)) setError(t('services.limitsInvalid'));
    else {
      const next: MaintenanceService = { id: service?.id ?? newId(), type, name: newName, limits: read as ServiceLimits };
      void apply((saved) => (saved.some(({ id }) => id === next.id)
        ? saved.map((other) => (other.id === next.id ? next : other))
        : [...saved, next]));
    }
  };

  const label = 'block text-xs text-gray-400';
  return (
    <Dialog title={`${title}: ${t(service ? 'services.edit' : 'services.add')}`} onClose={onClose}>
      <form onSubmit={submit} className="min-h-0 overflow-auto flex flex-col gap-3 -mx-1 px-1 pb-1">
        <label className={label}>
          {t('services.name')}
          <input type="text" autoFocus value={name} maxLength={MAX_SERVICE_NAME} onChange={(e) => setName(e.target.value)} className={`${pilotInputClass} mt-1`} />
        </label>
        <div className="grid grid-cols-3 gap-3 items-end">
          {LIMIT_FIELDS.map(({ key, label: text }) => (
            <label key={key} className={label}>
              {t(text)}
              <input
                type="text" inputMode={key === 'airtime' ? 'decimal' : 'numeric'} autoComplete="off" maxLength={8} value={draft[key]}
                onChange={(e) => { const { value } = e.target; setDraft((current) => ({ ...current, [key]: value })); }}
                className={`${pilotInputClass} mt-1`}
              />
            </label>
          ))}
        </div>
        <p className="text-xs text-gray-500">{t('services.limitsNote')}</p>
        {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
        {confirming && <p className="text-xs text-red-400">{t('services.deleteNote')}</p>}
        <div className="flex flex-wrap items-center justify-end gap-3">
          {service && (
            <button
              type="button" disabled={busy} className="mr-auto text-xs text-red-400 hover:underline disabled:opacity-50"
              onClick={() => (confirming ? void apply((saved) => saved.filter(({ id }) => id !== service.id)) : setConfirming(true))}
            >
              {t(confirming ? 'pilots.confirmDelete' : 'pilots.delete')}
            </button>
          )}
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm text-gray-300 hover:text-white">{t('flightList.cancel')}</button>
          <button type="submit" disabled={busy} className="px-3 py-1.5 text-sm bg-drone-primary text-white rounded-lg hover:bg-drone-primary/80 disabled:opacity-50">
            {t('flightList.save')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** `crypto.randomUUID` is missing when the app is opened over plain HTTP. */
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
