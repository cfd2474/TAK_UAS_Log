/** Spreadsheets save CSV as UTF-8 or, in older versions of Excel, as Windows-1252. */
export function decodeCsv(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Letters and digits only, without a remark in brackets. */
export function plain(text: string): string {
  return text.replace(/\(.*$/s, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

/** An empty file with these column titles. */
export function csvTemplate(titles: string[]): string {
  return `\uFEFF${titles.map((title) => `"${title}"`).join(',')}\r\n`;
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

export interface CsvTable<Column extends string> {
  has: (column: Column) => boolean;
  /** The rows that are not empty. */
  rows: {
    /** Row number as a spreadsheet shows it. */
    row: number;
    /** The trimmed text, blank for a column the file does not have. */
    cell: (column: Column) => string;
  }[];
}

/** Read a file whose first row has these column titles, in any order. */
export function readCsvTable<Column extends string>(text: string, titles: Record<Column, string>): CsvTable<Column> {
  const [found = [], ...rows] = parseCsv(text.replace(/^\uFEFF/, ''));
  const positions = new Map(found.map((title, index) => [plain(title), index]));
  const position = (column: Column) => positions.get(plain(titles[column]));
  return {
    has: (column) => position(column) !== undefined,
    rows: rows.flatMap((cells, index) => (cells.every((value) => !value.trim()) ? [] : [{
      row: index + 2,
      cell: (column) => {
        const at = position(column);
        return at === undefined ? '' : (cells[at] ?? '').trim();
      },
    }])),
  };
}
