/** Values of a flight that are picked from a list or, as type "other", typed. */

import type { FilterOption } from '@/lib/pilots';

export type Choice = { type: string } | { type: 'other'; text: string };

export const MAX_CHOICE_CHARS = 200;

/** `label` names a listed type; typed text is shown as typed. */
export const choiceLabel = (choice: Choice, label: (type: string) => string) => ('text' in choice ? choice.text : label(choice.type));

/** Typed text that only differs in case counts as the same value. */
export const choiceKey = (choice: Choice) => ('text' in choice ? `other:${choice.text.toLowerCase()}` : choice.type);

/** One filter option per key that occurs. */
export function choiceOptions<T>(items: T[], keyOf: (item: T) => string, labelOf: (item: T) => string): FilterOption[] {
  const labels = new Map<string, string>();
  for (const item of items) {
    const key = keyOf(item);
    if (!labels.has(key)) labels.set(key, labelOf(item));
  }
  return Array.from(labels, ([value, label]) => ({ value, label }));
}

/** Everything typed so far, once each, for suggestions. */
export function typedTexts(choices: (Choice | null | undefined)[]): string[] {
  const texts = new Map<string, string>();
  for (const choice of choices) {
    if (choice && 'text' in choice && !texts.has(choiceKey(choice))) texts.set(choiceKey(choice), choice.text);
  }
  return Array.from(texts.values()).sort((a, b) => a.localeCompare(b));
}
