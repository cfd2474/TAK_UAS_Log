import type { Flight, PilotListEntry } from '@/types';

/** What two records have in common; "similarName" for names that may be the same person's. */
export type SharedDetail = 'name' | 'similarName' | 'pilotId' | 'licenseNumber' | 'agency';

export interface DuplicatePair {
  /** The one with more flights first. */
  pilots: [PilotListEntry, PilotListEntry];
  shared: SharedDetail[];
}

const WEIGHT: Record<SharedDetail, number> = { name: 4, licenseNumber: 4, pilotId: 2, similarName: 2, agency: 1 };

/** Lower-case words without accents and punctuation. */
function words(text: string): string[] {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** Whether `a` becomes `b` by changing, adding or removing up to `limit` letters. */
function withinEdits(a: string, b: string, limit: number): boolean {
  if (Math.abs(a.length - b.length) > limit) return false;
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    if (Math.min(...next) > limit) return false;
    row = next;
  }
  return row[b.length] <= limit;
}

/** A typing error, a short first name or initial, or a part of the name left out. */
function similarNames(a: string[], b: string[]): boolean {
  if (!a.length || !b.length) return false;
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
  if (shorter.every((word) => longer.includes(word))) return true;
  const [first, other] = [a[0], b[0]];
  if (a.length > 1 && b.length > 1 && a[a.length - 1] === b[b.length - 1] && (first.startsWith(other) || other.startsWith(first))) return true;
  const [left, right] = [a.join(''), b.join('')];
  const length = Math.min(left.length, right.length);
  return length >= 5 && withinEdits(left, right, length >= 8 ? 2 : 1);
}

interface Prepared {
  pilot: PilotListEntry;
  name: string[];
  /** The words in any order, so that "Doe, Jane" is "Jane Doe". */
  sortedName: string;
  pilotId: string;
  license: string;
  agency: string;
}

function sharedDetails(a: Prepared, b: Prepared): SharedDetail[] {
  const same = (key: 'sortedName' | 'pilotId' | 'license' | 'agency') => a[key] !== '' && a[key] === b[key];
  const found: SharedDetail[] = [];
  if (same('sortedName')) found.push('name');
  // In different agencies, names that are only alike say little.
  else if ((a.agency === b.agency || !a.agency || !b.agency) && similarNames(a.name, b.name)) found.push('similarName');
  if (same('pilotId')) found.push('pilotId');
  if (same('license')) found.push('licenseNumber');
  if (found.length && same('agency')) found.push('agency');
  return found;
}

const pairKey = (a: string, b: string) => (a < b ? `${a} ${b}` : `${b} ${a}`);

/** Pairs who took part in the same flight, so they are two people. */
function flewTogether(flights: Flight[]): Set<string> {
  const pairs = new Set<string>();
  for (const flight of flights) {
    const people = [flight.pilot, ...(flight.crew ?? []).map((member) => member.pilot)].flatMap((pilot) => (pilot ? [pilot.id] : []));
    people.forEach((one, index) => people.slice(index + 1).forEach((other) => pairs.add(pairKey(one, other))));
  }
  return pairs;
}

/** Records that may be the same person, the likeliest first. */
export function possibleDuplicates(pilots: PilotListEntry[], flights: Flight[]): DuplicatePair[] {
  const apart = flewTogether(flights);
  const prepared = pilots.map((pilot): Prepared => {
    const name = words(pilot.name);
    return {
      pilot, name, sortedName: [...name].sort().join(' '), pilotId: words(pilot.pilotId).join(''),
      license: words(pilot.credentials.licenseNumber).join(''), agency: words(pilot.agency).join(' '),
    };
  });
  const pairs: DuplicatePair[] = [];
  prepared.forEach((a, index) => {
    for (const b of prepared.slice(index + 1)) {
      const shared = sharedDetails(a, b);
      if (!shared.length || apart.has(pairKey(a.pilot.id, b.pilot.id))) continue;
      pairs.push({ pilots: a.pilot.flightCount >= b.pilot.flightCount ? [a.pilot, b.pilot] : [b.pilot, a.pilot], shared });
    }
  });
  const weight = ({ shared }: DuplicatePair) => shared.reduce((sum, detail) => sum + WEIGHT[detail], 0);
  return pairs.sort((a, b) => weight(b) - weight(a));
}
