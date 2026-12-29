import { getSettingValue, setSettingValue } from '@/lib/api';
import type { FilterOption } from '@/lib/pilots';
import type { Flight, RiskLevel } from '@/types';

/** Saved with the profile. The server reads it to give a new score its level. */
const SETTING = 'frat_limits';

export const MAX_RISK_SCORE = 1000;

export const RISK_LEVELS: readonly RiskLevel[] = ['low', 'medium', 'high'];

export const RISK_LEVEL_LABEL: Record<RiskLevel, string> = {
  low: 'risk.low', medium: 'risk.medium', high: 'risk.high',
};

/** The lowest scores that count as medium and as high. */
export interface RiskLimits {
  medium: number;
  high: number;
}

/** A whole number from 0 to the highest score, or null. */
export function readScore(text: string): number | null {
  const value = text.trim();
  return /^\d{1,4}$/.test(value) && Number(value) <= MAX_RISK_SCORE ? Number(value) : null;
}

export async function loadRiskLimits(): Promise<RiskLimits | null> {
  try {
    const saved = JSON.parse(await getSettingValue(SETTING) || 'null');
    return Number.isInteger(saved?.medium) && Number.isInteger(saved?.high) ? { medium: saved.medium, high: saved.high } : null;
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

export async function saveRiskLimits(limits: RiskLimits | null): Promise<void> {
  await setSettingValue(SETTING, limits ? JSON.stringify(limits) : '');
}

/** The level, 'unrated' for a score without one, or 'none' without a score. */
export function riskFilterKey({ risk }: Flight): string {
  return risk ? risk.level ?? 'unrated' : 'none';
}

/** What a value of `riskFilterKey` stands for, most serious first. */
export const RISK_FILTER_LABEL: readonly [key: string, label: string][] = [
  ['high', RISK_LEVEL_LABEL.high], ['medium', RISK_LEVEL_LABEL.medium], ['low', RISK_LEVEL_LABEL.low],
  ['unrated', 'risk.unrated'], ['none', 'risk.none'],
];

/** The levels that occur in these flights. */
export function riskOptions(flights: Flight[], t: (key: string) => string): FilterOption[] {
  const present = new Set(flights.map(riskFilterKey));
  return RISK_FILTER_LABEL.filter(([value]) => present.has(value)).map(([value, label]) => ({ value, label: t(label) }));
}

/** Everyone who approved or piloted these flights, for suggestions. */
export function knownApprovers(flights: Flight[]): string[] {
  const names = flights.flatMap((flight) => [flight.risk?.approvedBy ?? '', flight.pilot?.name ?? '']).filter(Boolean);
  return Array.from(new Set(names)).sort((a, b) => a.localeCompare(b));
}
