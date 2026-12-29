import { dateOrder } from '@/lib/utils';

/** The day as "YYYY-MM-DD", or null when there is no such day. */
function isoDay(year: string, month: string, day: string): string | null {
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
}

/**
 * Read a date from a spreadsheet, which rewrites dates in the style of the
 * computer's region. Whether 1/2/2027 is in January or February follows the
 * date format in Settings. Null when it cannot be read for certain.
 */
export function readTypedDate(text: string, dateFormat: string): string | null {
  const yearFirst = text.match(/^(\d{4})[-/.]\s?(\d{1,2})[-/.]\s?(\d{1,2})\.?$/);
  if (yearFirst) return isoDay(yearFirst[1], yearFirst[2], yearFirst[3]);
  const yearLast = text.match(/^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})$/);
  if (!yearLast) return null;
  const [, first, separator, second, year] = yearLast;
  const order = separator === '.' ? 'DMY' : dateOrder(dateFormat);
  if (order === 'DMY') return isoDay(year, second, first);
  if (order === 'MDY') return isoDay(year, first, second);
  // Only certain when just one of the two can be the month.
  if (Number(first) > 12) return isoDay(year, second, first);
  return Number(second) > 12 ? isoDay(year, first, second) : null;
}
