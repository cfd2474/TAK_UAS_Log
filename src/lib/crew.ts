import type { FilterOption } from '@/lib/pilots';
import { pilotLabel } from '@/lib/pilots';
import type { CrewMember, CrewRole, Flight } from '@/types';

export const CREW_ROLES: readonly CrewRole[] = ['visualObserver', 'payloadOperator', 'instructor', 'other'];

export const CREW_ROLE_LABEL: Record<CrewRole, string> = {
  visualObserver: 'crew.visualObserver',
  payloadOperator: 'crew.payloadOperator',
  instructor: 'crew.instructor',
  other: 'crew.other',
};

/** Filter value for flights without crew. */
export const NO_CREW = 'none';

/** The same for the same person on different flights. The prefix keeps typed names apart from record IDs. */
export function crewKey(member: CrewMember): string {
  return member.pilot ? member.pilot.id : `name:${member.name.toLowerCase()}`;
}

export function crewLabel(member: CrewMember): string {
  return member.pilot ? pilotLabel(member.pilot) : member.name;
}

/** One value per crew member, or NO_CREW. */
export function crewFilterKeys(flight: Flight): string[] {
  return flight.crew?.length ? flight.crew.map(crewKey) : [NO_CREW];
}

export function hasCrewMember(flight: Flight, selected: string[]): boolean {
  return crewFilterKeys(flight).some((key) => selected.includes(key));
}

export function crewOptions(flights: Flight[], noCrew: string): FilterOption[] {
  const labels = new Map<string, string>();
  for (const flight of flights) {
    if (!flight.crew?.length) labels.set(NO_CREW, noCrew);
    for (const member of flight.crew ?? []) {
      if (!labels.has(crewKey(member))) labels.set(crewKey(member), crewLabel(member));
    }
  }
  return Array.from(labels, ([value, label]) => ({ value, label }));
}

export interface CrewTime {
  flights: number;
  durationSecs: number;
}

/** Flights each listed pilot helped with, by record ID. Flights they flew themselves do not count. */
export function crewTime(flights: Flight[]): Map<string, CrewTime> {
  const byPilot = new Map<string, CrewTime>();
  for (const flight of flights) {
    for (const { pilot } of flight.crew ?? []) {
      if (!pilot || pilot.id === flight.pilot?.id) continue;
      const total = byPilot.get(pilot.id) ?? { flights: 0, durationSecs: 0 };
      total.flights += 1;
      total.durationSecs += flight.durationSecs ?? 0;
      byPilot.set(pilot.id, total);
    }
  }
  return byPilot;
}
