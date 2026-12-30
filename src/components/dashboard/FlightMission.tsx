/** What the open flight was for. */

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { typedTexts } from '@/lib/flightChoice';
import { MISSION_TYPES } from '@/lib/mission';
import { useFlightStore } from '@/stores/flightStore';
import type { Flight } from '@/types';
import { FlightChoice } from './FlightChoice';

export function FlightMission({ flight }: { flight: Flight }) {
  const { t } = useTranslation();
  const flights = useFlightStore((state) => state.flights);
  const setMission = useFlightStore((state) => state.setMission);
  const suggestions = useMemo(() => typedTexts(flights.map(({ mission }) => mission)), [flights]);
  return (
    <FlightChoice
      id="flight-mission"
      label={t('mission.title')}
      placeholder={t('mission.placeholder')}
      options={MISSION_TYPES.map((type) => ({ type, label: t(`mission.${type}`) }))}
      saved={flight.mission ?? null}
      suggestions={suggestions}
      onSave={(mission) => setMission(flight.id, mission)}
    />
  );
}
