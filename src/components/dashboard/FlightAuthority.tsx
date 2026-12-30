/** The rules the open flight was flown under. */

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { AUTHORITY_TYPES, authorityTypeLabel } from '@/lib/authority';
import { typedTexts } from '@/lib/flightChoice';
import { useFlightStore } from '@/stores/flightStore';
import type { Flight } from '@/types';
import { FlightChoice } from './FlightChoice';

export function FlightAuthority({ flight }: { flight: Flight }) {
  const { t } = useTranslation();
  const flights = useFlightStore((state) => state.flights);
  const setAuthority = useFlightStore((state) => state.setAuthority);
  const suggestions = useMemo(() => typedTexts(flights.map(({ authority }) => authority)), [flights]);
  return (
    <FlightChoice
      id="flight-authority"
      label={t('authority.title')}
      placeholder={t('authority.placeholder')}
      options={AUTHORITY_TYPES.map((type) => ({ type, label: authorityTypeLabel(type, t) }))}
      saved={flight.authority ?? null}
      suggestions={suggestions}
      onSave={(authority) => setAuthority(flight.id, authority)}
    />
  );
}
