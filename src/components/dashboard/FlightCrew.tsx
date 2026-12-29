import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CREW_ROLE_LABEL, crewKey, crewLabel } from '@/lib/crew';
import { useFlightStore } from '@/stores/flightStore';
import type { Flight } from '@/types';
import { CrewDialog } from './CrewDialog';

const CHIP = 'px-2 py-0.5 rounded-full text-xs border transition-colors';

/** The open flight's crew, as labels that open the window to change it. */
export function FlightCrew({ flight }: { flight: Flight }) {
  const { t } = useTranslation();
  const flights = useFlightStore((state) => state.flights);
  const setCrew = useFlightStore((state) => state.setCrew);
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      {(flight.crew ?? []).map((member) => (
        <button
          key={crewKey(member)}
          type="button"
          onClick={() => setIsOpen(true)}
          title={t('crew.title')}
          className={`${CHIP} border-indigo-500/40 text-indigo-400 bg-indigo-500/10 hover:bg-indigo-500/20`}
        >
          {t(CREW_ROLE_LABEL[member.role])}: {crewLabel(member)}
        </button>
      ))}
      {!flight.crew?.length && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className={`${CHIP} border-dashed border-gray-500 text-gray-400 hover:border-indigo-400 hover:text-indigo-400`}
        >
          {t('crew.add')}
        </button>
      )}
      {isOpen && (
        <CrewDialog
          key={flight.id}
          flight={flight}
          flights={flights}
          onSave={(crew) => setCrew(flight.id, crew)}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  );
}
