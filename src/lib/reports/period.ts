import type { ReportPeriod } from './definition';

/** First and last day, "YYYY-MM-DD". Null means open. */
export interface DayRange {
  from: string | null;
  to: string | null;
}

const two = (value: number) => String(value).padStart(2, '0');

export function toDay(date: Date): string {
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** Current periods run to their last day, so a flight east of here that is already "tomorrow" counts. */
export function periodRange(period: ReportPeriod, today: Date): DayRange {
  const year = today.getFullYear();
  const month = today.getMonth();
  const months = (first: number, last: number): DayRange =>
    ({ from: toDay(new Date(year, first, 1)), to: toDay(new Date(year, last + 1, 0)) });
  switch (period.preset) {
    case 'all': return { from: null, to: null };
    case 'thisMonth': return months(month, month);
    case 'lastMonth': return months(month - 1, month - 1);
    case 'last12Months': return months(month - 11, month);
    case 'thisYear': return months(0, 11);
    case 'lastYear': return months(-12, -1);
    case 'custom': return { from: period.from || null, to: period.to || null };
  }
}

/** Things without a date only belong to a range that is open on both sides. */
export function inRange(day: string | null, { from, to }: DayRange): boolean {
  if (!day) return !from && !to;
  return (!from || day >= from) && (!to || day <= to);
}

/** Every month ("YYYY-MM") or year ("YYYY") from the first to the last, both included. */
export function periodsBetween(first: string, last: string): string[] {
  const periods: string[] = [];
  let [year, month] = first.split('-').map(Number);
  const monthly = first.includes('-');
  for (let current = first; current <= last; current = monthly ? `${year}-${two(month)}` : String(year)) {
    periods.push(current);
    if (monthly && month < 12) month += 1;
    else { year += 1; month = 1; }
  }
  return periods;
}
