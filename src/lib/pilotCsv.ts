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

export const PILOT_CSV_TEMPLATE = `\uFEFF${Object.values(HEADERS).map((title) => `"${title}"`).join(',')}\r\n`;

/** Letters and digits only, without a remark in brackets. */
function plain(text: string): string {
  return text.replace(/\(.*$/s, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

/** Spreadsheets save CSV as UTF-8 or, in older versions of Excel, as Windows-1252. */
export function decodeCsv(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Excel writes the separator of the computer's region. */
function findSeparator(text: string): string {
  const firstLine = text.split(/[\r\n]/, 1)[0].replace(/"[^"]*"/g, '');
  const count = (separator: string) => firstLine.split(separator).length;
  return [',', ';', '\t'].reduce((best, next) => (count(next) > count(best) ? next : best));
}

function parseCsv(text: string): string[][] {
  const separator = findSeparator(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endRow = () => { rows.push([...row, cell]); row = []; cell = ''; };
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') { cell += '"'; i += 1; }
      else quoted = false;
    } else if (char === '"' && !cell) quoted = true;
    else if (char === separator) { row.push(cell); cell = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      endRow();
    } else cell += char;
  }
  if (cell || row.length) endRow();
  return rows;
}

/**
 * Pilots in a CSV file, or null when it has neither a name nor a pilot ID column.
 * `dateFormat` is the one in Settings.
 */
export function readPilotCsv(text: string, dateFormat: string): PilotCsvRow[] | null {
  const [titles = [], ...rows] = parseCsv(text.replace(/^\uFEFF/, ''));
  const positions = new Map(titles.map((title, index) => [plain(title), index]));
  const column = (key: Column) => positions.get(plain(HEADERS[key]));
  if (column('name') === undefined && column('pilotId') === undefined) return null;

  return rows.flatMap((cells, index) => {
    const cell = (key: Column) => {
      const position = column(key);
      return position === undefined ? '' : (cells[position] ?? '').trim();
    };
    if (cells.every((value) => !value.trim())) return [];
    const typed = cell('type');
    const type = TYPES[plain(typed)] ?? null;
    const issuedOn = readTypedDate(cell('issuedOn'), dateFormat);
    const expiresOn = readTypedDate(cell('expiresOn'), dateFormat);
    return [{
      row: index + 2,
      edit: {
        name: cell('name'), pilotId: cell('pilotId'), agency: cell('agency'),
        credentials: { type, licenseNumber: cell('licenseNumber'), issuedOn, expiresOn, notes: cell('notes') },
      },
      unknownType: typed && !type ? typed : undefined,
      unknownDate: (!issuedOn && cell('issuedOn')) || (!expiresOn && cell('expiresOn')) || undefined,
    }];
  });
}
