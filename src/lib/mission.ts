import { choiceKey, choiceLabel, choiceOptions } from '@/lib/flightChoice';
import type { FilterOption } from '@/lib/pilots';
import type { Flight, Mission } from '@/types';

type Translate = (key: string) => string;

export const MISSION_TYPES = ['incident', 'training'] as const;

/** Filter value for flights without a mission type. */
export const NO_MISSION = 'none';

/** In the app's language, or as typed. */
export const missionLabel = (mission: Mission, t: Translate) => choiceLabel(mission, (type) => t(`mission.${type}`));

export const missionFilterKey = ({ mission }: Flight) => (mission ? choiceKey(mission) : NO_MISSION);

export function missionOptions(flights: Flight[], t: Translate): FilterOption[] {
  return choiceOptions(flights, missionFilterKey, ({ mission }) => (mission ? missionLabel(mission, t) : t('mission.none')));
}
