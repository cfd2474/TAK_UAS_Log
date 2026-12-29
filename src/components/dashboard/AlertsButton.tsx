import { useTranslation } from 'react-i18next';
import { useFlightStore } from '@/stores/flightStore';
import type { Flight } from '@/types';
import { useAlerts } from './useAlerts';

interface AlertsButtonProps {
  flights: Flight[];
  active: boolean;
  onClick: () => void;
}

/** Opens the Alerts page and shows how many there are. */
export function AlertsButton({ flights, active, onClick }: AlertsButtonProps) {
  const { t } = useTranslation();
  // A locked profile refuses requests until its password was entered.
  const unlocked = useFlightStore((state) => state.isFlightsInitialized && !state.needsAuth);
  return (
    <button
      onClick={onClick}
      className={`flex-1 basis-[28%] text-xs py-1.5 rounded-lg border transition-colors ${active ? 'bg-drone-primary/20 border-drone-primary text-white' : 'border-gray-700 text-gray-400 hover:text-white'}`}
      aria-pressed={active}
    >
      {t('alerts.title')}
      {unlocked && <AlertCount flights={flights} />}
    </button>
  );
}

/** Red when at least one alert is a warning; an exclamation mark when some could not be loaded. */
function AlertCount({ flights }: { flights: Flight[] }) {
  const { t } = useTranslation();
  const { alerts, failed } = useAlerts(flights);
  const count = alerts?.length ?? 0;
  if (!failed && !count) return null;
  const urgent = alerts?.some(({ level }) => level === 'warning');
  return (
    <span
      className={`ml-1.5 inline-block min-w-[1.25rem] px-1 rounded-full font-semibold ${urgent ? 'bg-red-600' : 'bg-amber-700'}`}
      // The light theme turns the class text-white dark.
      style={{ color: '#fff' }}
      title={failed ? t('alerts.loadFailed') : undefined}
    >
      {count > 0 && count}{failed && '!'}
    </span>
  );
}
