import type { FilterOption } from '@/lib/pilots';
import type { Flight, Mission } from '@/types';

type Translate = (key: string) => string;

/** Filter value for flights without a mission type. */
export const NO_MISSION = 'none';

export const MAX_MISSION_CHARS = 200;

/** In the app's language, or as typed. */
export function missionLabel(mission: Mission, t: Translate): string {
  return mission.type === 'other' ? mission.text : t(`mission.${mission.type}`);
}

/** Typed text that only differs in case counts as the same type. */
export function missionFilterKey({ mission }: Flight): string {
  if (!mission) return NO_MISSION;
  return mission.type === 'other' ? `other:${mission.text.toLowerCase()}` : mission.type;
}

export function missionOptions(flights: Flight[], t: Translate): FilterOption[] {
  const labels = new Map<string, string>();
  for (const flight of flights) {
    const key = missionFilterKey(flight);
    if (!labels.has(key)) labels.set(key, flight.mission ? missionLabel(flight.mission, t) : t('mission.none'));
  }
  return Array.from(labels, ([value, label]) => ({ value, label }));
}

/** Everything typed so far, once each, for suggestions. */
export function typedMissions(flights: Flight[]): string[] {
  const texts = new Map<string, string>();
  for (const { mission } of flights) {
    if (mission?.type === 'other' && !texts.has(mission.text.toLowerCase())) texts.set(mission.text.toLowerCase(), mission.text);
  }
  return Array.from(texts.values()).sort((a, b) => a.localeCompare(b));
}
