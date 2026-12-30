import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { itemName } from '@/lib/keptAlerts';
import { formatDateTime } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { Flight, KeptAlert } from '@/types';
import { useSubmit } from './DefectFields';

const linkClass = 'text-drone-primary hover:underline disabled:opacity-50';

/** The alerts someone kept on the open flight. Render with the flight's id as key. */
export function FlightKeptAlerts({ flight }: { flight: Flight }) {
  const { t } = useTranslation();
  if (!flight.keptAlerts?.length) return null;
  return (
    <section aria-label={t('alerts.keptTitle')} className="mt-3 px-3 py-2 rounded-lg border border-amber-500/50 bg-amber-500/10 text-sm">
      <h3 className="text-xs font-semibold text-amber-500">{t('alerts.keptTitle')}</h3>
      <ul className="divide-y divide-gray-700">
        {flight.keptAlerts.map((alert) => <Entry key={alert.id} alert={alert} flight={flight} />)}
      </ul>
    </section>
  );
}

function Entry({ alert, flight }: { alert: KeptAlert; flight: Flight }) {
  const { t } = useTranslation();
  const { dateLocale, appLanguage, timeFormat, getBatteryDisplayName, getDroneDisplayName, getDisplaySerial, undoDismissal } = useFlightStore();
  const [isAsking, setIsAsking] = useState(false);
  const { busy, error, run } = useSubmit();
  const names = Array.from(new Set(alert.items.map((item) => itemName(item, flight, { getBatteryDisplayName, getDroneDisplayName, getDisplaySerial }))));
  const keptOn = formatDateTime(new Date(alert.keptAt).toISOString(), dateLocale, appLanguage, timeFormat !== '24h');
  return (
    <li className="py-1.5">
      <div className="flex items-start gap-3">
        <p className="min-w-0 flex-1 break-words text-gray-200"><span className="font-medium">{names.join(' + ')}:</span> {alert.title}</p>
        {!isAsking && <button type="button" className={`text-xs ${linkClass}`} onClick={() => setIsAsking(true)}>{t('alerts.unkeep')}</button>}
      </div>
      {alert.note && <p className="text-gray-300 whitespace-pre-wrap break-words">{alert.note}</p>}
      <p className="text-xs text-gray-500 break-words">{[alert.author, keptOn].filter(Boolean).join(' · ')}</p>
      {isAsking && (
        <div className="mt-1 text-xs text-gray-300">
          <p>{t('alerts.unkeepNote')}</p>
          <div className="mt-1 flex gap-4">
            <button type="button" disabled={busy} className="text-red-400 hover:underline disabled:opacity-50" onClick={() => void run(() => undoDismissal(alert.id))}>{t('alerts.unkeep')}</button>
            <button type="button" autoFocus disabled={busy} className={linkClass} onClick={() => setIsAsking(false)}>{t('flightList.cancel')}</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
    </li>
  );
}
