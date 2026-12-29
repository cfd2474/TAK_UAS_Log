import type { NamedEquipmentRow } from '@/lib/equipment';
import type { Flight } from '@/types';

/** The item's flights, newest first. */
export function flightsOfRow(row: NamedEquipmentRow | undefined, flights: Flight[]): Flight[] {
  const byId = new Map(flights.map((flight) => [flight.id, flight]));
  return (row?.item?.flightIds ?? []).flatMap((id) => byId.get(id) ?? []).reverse();
}
