import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CREW_ROLE_LABEL, crewKey } from '@/lib/crew';
import { useFlightStore } from '@/stores/flightStore';
import type { Flight, PilotDetails } from '@/types';
import { CrewDialog } from './CrewDialog';
import { PilotPicker } from './PilotPicker';

/** Who flew the open flight and who helped, as a card. Render with the flight's id as key. */
export function FlightPeople({ flight }: { flight: Flight }) {
  const { t } = useTranslation();
  const flights = useFlightStore((state) => state.flights);
  const assignPilot = useFlightStore((state) => state.assignPilot);
  const setCrew = useFlightStore((state) => state.setCrew);
  const [editing, setEditing] = useState<'pilot' | 'crew' | null>(null);
  const close = () => setEditing(null);
  const crew = flight.crew ?? [];
  return (
    <div className="mb-3 px-3 py-2.5 rounded-lg border border-gray-700 bg-drone-surface/50 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-6">
      <Group
        title={t('pilots.pilot')}
        action={flight.pilot ? t('pilots.editAction') : t('pilots.setPilot')}
        onAction={() => setEditing('pilot')}
      >
        {flight.pilot
          ? <Person {...describe(flight.pilot)} />
          : <p className="text-sm text-gray-500">{t('pilots.noPilot')}</p>}
      </Group>
      <Group
        title={t('crew.title')}
        action={crew.length ? t('pilots.editAction') : t('crew.add')}
        onAction={() => setEditing('crew')}
      >
        {crew.length ? (
          <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2 xl:grid-cols-3">
            {crew.map((member) => {
              const { name, details } = member.pilot ? describe(member.pilot) : { name: member.name, details: [] };
              return (
                <li key={crewKey(member)} className="min-w-0">
                  <Person name={name} details={[t(CREW_ROLE_LABEL[member.role]), ...details]} />
                </li>
              );
            })}
          </ul>
        ) : <p className="text-sm text-gray-500">{t('crew.none')}</p>}
      </Group>
      {editing === 'pilot' && (
        <PilotPicker
          title={t('pilots.setPilot')}
          current={flight.pilot ?? null}
          onSave={(pilot) => assignPilot([flight.id], pilot)}
          onClose={close}
        />
      )}
      {editing === 'crew' && (
        <CrewDialog flight={flight} flights={flights} onSave={(members) => setCrew(flight.id, members)} onClose={close} />
      )}
    </div>
  );
}

/** Any of the three can be empty; the first one that is set stands in for the name. */
function describe(pilot: PilotDetails): { name: string; details: string[] } {
  const [name = '', ...details] = [pilot.name, pilot.pilotId, pilot.agency].filter(Boolean);
  return { name, details };
}

function Person({ name, details }: { name: string; details: string[] }) {
  return (
    <>
      <p className="text-sm font-medium text-white break-words">{name}</p>
      {details.length > 0 && <p className="text-xs text-gray-400 break-words">{details.join(' · ')}</p>}
    </>
  );
}

interface GroupProps {
  title: string;
  action: string;
  onAction: () => void;
  children: ReactNode;
}

function Group({ title, action, onAction, children }: GroupProps) {
  return (
    <section aria-label={title} className="min-w-0">
      <div className="flex items-baseline justify-between gap-3 mb-1">
        <h3 className="text-xs text-gray-500">{title}</h3>
        <button type="button" onClick={onAction} aria-label={`${title}: ${action}`} className="text-sm text-drone-primary hover:underline">
          {action}
        </button>
      </div>
      {children}
    </section>
  );
}
