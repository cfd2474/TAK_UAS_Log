import type { Flight, Pilot, PilotDetails } from '@/types';

/** Filter value for flights without a pilot. */
export const NO_PILOT = 'none';

export interface FilterOption {
  value: string;
  label: string;
}

/** A listed pilot as it may be attached to a flight: license and notes stay in the list. */
export function withoutCredentials({ id, name, pilotId, agency }: Pilot): Pilot {
  return { id, name, pilotId, agency };
}

/** "Name · ID", or whichever is set. */
export function pilotName(pilot: PilotDetails): string {
  return [pilot.name, pilot.pilotId].filter(Boolean).join(' · ');
}

/** "Name · ID (Agency)". */
export function pilotLabel(pilot: PilotDetails): string {
  const name = pilotName(pilot);
  if (!pilot.agency) return name;
  return name ? `${name} (${pilot.agency})` : pilot.agency;
}

/** The prefix keeps an agency called "none" apart from NO_PILOT. */
export function agencyKey(pilot: Pick<PilotDetails, 'agency'>): string {
  return `agency:${pilot.agency.toLowerCase()}`;
}

export function agencyFilterKey(flight: Flight): string {
  return flight.pilot ? agencyKey(flight.pilot) : NO_PILOT;
}

export function pilotFilterKey(flight: Flight): string {
  return flight.pilot?.id ?? NO_PILOT;
}

function uniqueOptions(
  flights: Flight[],
  key: (flight: Flight) => string,
  label: (pilot: Pilot) => string,
  noPilot: string,
): FilterOption[] {
  const labels = new Map<string, string>();
  for (const flight of flights) {
    const value = key(flight);
    if (!labels.has(value)) labels.set(value, flight.pilot ? label(flight.pilot) : noPilot);
  }
  return Array.from(labels, ([value, text]) => ({ value, label: text }));
}

export function agencyOptions(flights: Flight[], noPilot: string, noAgency: string): FilterOption[] {
  return uniqueOptions(flights, agencyFilterKey, (pilot) => pilot.agency || noAgency, noPilot);
}

export function pilotOptions(flights: Flight[], noPilot: string): FilterOption[] {
  return uniqueOptions(flights, pilotFilterKey, pilotLabel, noPilot);
}

/** Agencies already in use, for suggestions. */
export function knownAgencies(pilots: Pilot[]): string[] {
  return Array.from(new Set(pilots.map((pilot) => pilot.agency).filter(Boolean)));
}

/** The pilot of every one of these flights, or null when they differ. */
export function commonPilot(flights: Flight[]): Pilot | null {
  const first = flights[0]?.pilot ?? null;
  return first && flights.every((flight) => flight.pilot?.id === first.id) ? first : null;
}
