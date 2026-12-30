import { useTranslation } from 'react-i18next';
import { flightLocalTime } from '@/lib/flightTime';
import { formatIsoDay } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { Flight } from '@/types';

interface FlightLinksProps {
  /** Repeats are shown once; null is a flight that was deleted. */
  ids: (number | null)[];
  flights: Flight[];
  onOpenFlight: (flightId: number) => void;
}

/** Flights with their day; each opens its page. */
export function FlightLinks({ ids, flights, onOpenFlight }: FlightLinksProps) {
  const { t } = useTranslation();
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);
  const found = Array.from(new Set(ids)).map((id) => flights.find((flight) => flight.id === id));
  const listed = found.filter((flight): flight is Flight => flight !== undefined);
  return (
    <ul className="space-y-1">
      {listed.map((flight) => {
        const day = flightLocalTime(flight)?.slice(0, 10);
        return (
          <li key={flight.id}>
            <button type="button" className="text-left text-drone-primary hover:underline break-words" onClick={() => onOpenFlight(flight.id)}>
              {flight.displayName || flight.fileName}
            </button>
            {day && ` · ${formatIsoDay(day, dateLocale, appLanguage)}`}
          </li>
        );
      })}
      {listed.length < found.length && <li>{t('alerts.flightDeleted')}</li>}
    </ul>
  );
}
