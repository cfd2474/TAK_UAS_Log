import { csvTemplate, plain, readCsvTable } from '@/lib/csv';
import { readTypedDate } from '@/lib/typedDate';
import type { PilotEdit, PilotType } from '@/types';

type Column = 'name' | 'pilotId' | 'agency' | 'type' | 'licenseNumber' | 'issuedOn' | 'expiresOn' | 'notes';

/** Column titles of the template. They stay English, so one file works in every language. */
const HEADERS: Record<Column, string> = {
  name: 'Name',
  pilotId: 'Pilot ID',
  agency: 'Agency',
  type: 'Pilot type (107, COA/COW or Other)',
  licenseNumber: 'License number',
  issuedOn: 'Issue date (YYYY-MM-DD)',
  expiresOn: 'Expiry date (YYYY-MM-DD)',
  notes: 'Notes',
};

const TYPES: Record<string, PilotType> = {
  '107': 'part107', part107: 'part107', far107: 'part107',
  coa: 'coa_cow', cow: 'coa_cow', coacow: 'coa_cow', cowcoa: 'coa_cow',
  other: 'other',
};

export interface PilotCsvRow {
  /** Row number as a spreadsheet shows it. */
  row: number;
  edit: PilotEdit;
  /** A pilot type that is none of the known ones. */
  unknownType?: string;
  /** A date that cannot be read for certain. */
  unknownDate?: string;
}

export const PILOT_CSV_TEMPLATE = csvTemplate(Object.values(HEADERS));

/**
 * Pilots in a CSV file, or null when it has neither a name nor a pilot ID column.
 * `dateFormat` is the one in Settings.
 */
export function readPilotCsv(text: string, dateFormat: string): PilotCsvRow[] | null {
  const table = readCsvTable(text, HEADERS);
  if (!table.has('name') && !table.has('pilotId')) return null;

  return table.rows.map(({ row, cell }) => {
    const typed = cell('type');
    const type = TYPES[plain(typed)] ?? null;
    const issuedOn = readTypedDate(cell('issuedOn'), dateFormat);
    const expiresOn = readTypedDate(cell('expiresOn'), dateFormat);
    return {
      row,
      edit: {
        name: cell('name'), pilotId: cell('pilotId'), agency: cell('agency'),
        credentials: { type, licenseNumber: cell('licenseNumber'), issuedOn, expiresOn, notes: cell('notes') },
      },
      unknownType: typed && !type ? typed : undefined,
      unknownDate: (!issuedOn && cell('issuedOn')) || (!expiresOn && cell('expiresOn')) || undefined,
    };
  });
}
