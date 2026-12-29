import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { daysSince, type MaintenanceState, type ServiceStatus } from '@/lib/maintenance';

const STATE_STYLE: Record<MaintenanceState, string> = {
  ok: 'bg-green-500/15 text-green-500',
  soon: 'bg-amber-500/15 text-amber-500',
  due: 'bg-red-500/15 text-red-500',
};

/** The service and its use against each limit. */
function describe({ service: { name, limits }, progress }: ServiceStatus, t: TFunction): string {
  const days = daysSince(progress.countedFrom);
  return [
    name || t('services.general'),
    ...(limits.flights === null ? [] : [`${progress.flights}/${limits.flights}`]),
    ...(limits.airtime === null ? [] : [`${progress.airtime.toFixed(1)}/${limits.airtime} h`]),
    ...(limits.days === null || days === null ? [] : [t('pilots.days', { n: `${days}/${limits.days}` })]),
  ].join(' · ');
}

/** Whether a service is due; points at the details. */
export function MaintenanceBadge({ status }: { status: ServiceStatus }) {
  const { t } = useTranslation();
  return (
    <span className={`px-1.5 py-0.5 rounded font-medium whitespace-nowrap ${STATE_STYLE[status.state]}`} title={describe(status, t)}>
      {t(`equipment.${status.state}`)}
    </span>
  );
}
