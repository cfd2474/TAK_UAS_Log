import { useMemo } from 'react';
import type { Flight } from '@/types';
import { DefectSection } from './DefectSection';
import { useDefects } from './useDefects';
import { useEquipmentRows } from './useEquipmentRows';

/** Defects noticed in the open flight, for the equipment it was flown with. */
export function FlightDefects({ flight, flights }: { flight: Flight; flights: Flight[] }) {
  const { rows } = useEquipmentRows(flights);
  const { defects, failed, reload } = useDefects(flights);
  const flown = useMemo(() => rows.filter((row) => row.item?.flightIds.includes(flight.id)), [rows, flight.id]);
  return (
    <div className="px-4 pb-4">
      <DefectSection defects={defects} failed={failed} onReload={reload} rows={flown} flights={flights} flight={flight} />
    </div>
  );
}
