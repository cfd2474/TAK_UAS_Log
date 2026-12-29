import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { Flight } from '@/types';
import { RiskBadge } from './RiskBadge';
import { RiskDialog } from './RiskDialog';

/** The open flight's risk assessment. Render with the flight's id as key. */
export function FlightRisk({ flight }: { flight: Flight }) {
  const { t } = useTranslation();
  const flights = useFlightStore((state) => state.flights);
  const setRisk = useFlightStore((state) => state.setRisk);
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);
  const timeFormat = useFlightStore((state) => state.timeFormat);
  const [isOpen, setIsOpen] = useState(false);
  const { risk } = flight;
  return (
    <section aria-label={t('risk.title')} className="mb-3">
      <h3 className="text-xs text-gray-500 mb-1">{t('risk.title')}</h3>
      {risk ? (
        <div className="px-3 py-2 rounded-lg border border-gray-700 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-white">{risk.score}</span>
            {risk.level ? <RiskBadge level={risk.level} /> : <span className="text-xs text-gray-500">{t('risk.noLimits')}</span>}
            <button type="button" onClick={() => setIsOpen(true)} className="ml-auto text-drone-primary hover:underline">{t('pilots.editAction')}</button>
          </div>
          {risk.notes && <p className="mt-1 text-gray-300 whitespace-pre-wrap break-words">{risk.notes}</p>}
          <p className="mt-1 text-xs text-gray-500 break-words">
            {risk.approvedBy && `${t('risk.approvedBy')}: ${risk.approvedBy} · `}
            {t('risk.enteredAt', { date: formatDateTime(new Date(risk.scoredAt).toISOString(), dateLocale, appLanguage, timeFormat !== '24h') })}
          </p>
        </div>
      ) : (
        <button type="button" onClick={() => setIsOpen(true)} className="text-sm text-drone-primary hover:underline">+ {t('risk.add')}</button>
      )}
      {isOpen && <RiskDialog flight={flight} flights={flights} onSave={(entry) => setRisk(flight.id, entry)} onClose={() => setIsOpen(false)} />}
    </section>
  );
}
