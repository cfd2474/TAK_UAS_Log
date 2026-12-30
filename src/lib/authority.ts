import { choiceKey, choiceLabel, choiceOptions } from '@/lib/flightChoice';
import type { FilterOption } from '@/lib/pilots';
import type { Authority, Flight } from '@/types';

type Translate = (key: string) => string;

export const AUTHORITY_TYPES = ['part107', 'part91', 'coa', 'cow', 'sgi', 'none'] as const;

/** FAA terms, the same in every language. */
const FAA_TERMS: Record<string, string> = { part107: '107', part91: '91', coa: 'COA', cow: 'COW', sgi: 'SGI' };

/** Filter value for flights nobody has set it for; "none" is an answer of its own. */
export const NO_AUTHORITY = 'notSet';

export const authorityTypeLabel = (type: string, t: Translate) => FAA_TERMS[type] ?? t(`authority.${type}`);

export const authorityLabel = (authority: Authority, t: Translate) => choiceLabel(authority, (type) => authorityTypeLabel(type, t));

export const authorityFilterKey = ({ authority }: Flight) => (authority ? choiceKey(authority) : NO_AUTHORITY);

export function authorityOptions(flights: Flight[], t: Translate): FilterOption[] {
  return choiceOptions(flights, authorityFilterKey, ({ authority }) => (authority ? authorityLabel(authority, t) : t('mission.notSet')));
}
