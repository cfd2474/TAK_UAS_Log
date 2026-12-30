import { csvTemplate, readCsvTable } from '@/lib/csv';
import { readTypedDate } from '@/lib/typedDate';
import type { NewEquipment } from '@/types';

type Column = 'name' | 'model' | 'registration' | 'expiresOn' | 'serial';

/** Column titles of the template. They stay English, so one file works in every language. */
const TITLES: Record<Column, string> = {
  name: 'Name',
  model: 'Model',
  registration: 'FAA registration number',
  expiresOn: 'Registration expires (YYYY-MM-DD)',
  serial: 'Serial number',
};

export interface AircraftCsvRow {
  /** Row number as a spreadsheet shows it. */
  row: number;
  item: NewEquipment;
  /** A date that cannot be read for certain. */
  unknownDate?: string;
  /** A serial number that a spreadsheet has turned into a rounded number, such as 1.58E+15. */
  damagedSerial?: string;
}

export const AIRCRAFT_CSV_TEMPLATE = csvTemplate(Object.values(TITLES));

/** Aircraft in a CSV file, or null when it has no serial number column. `dateFormat` is the one in Settings. */
export function readAircraftCsv(text: string, dateFormat: string): AircraftCsvRow[] | null {
  const table = readCsvTable(text, TITLES);
  if (!table.has('serial')) return null;
  return table.rows.map(({ row, cell }) => {
    const serial = cell('serial');
    const registrationExpiresOn = readTypedDate(cell('expiresOn'), dateFormat);
    return {
      row,
      item: {
        type: 'aircraft', serial, name: cell('name'), model: cell('model'), agency: '', notes: '', retired: false,
        registration: cell('registration'), registrationExpiresOn,
      },
      unknownDate: (!registrationExpiresOn && cell('expiresOn')) || undefined,
      damagedSerial: /^\d([.,]\d+)?E\+\d+$/i.test(serial) ? serial : undefined,
    };
  });
}
