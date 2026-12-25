import { csvTextCell, escapeXml } from '@/lib/exportUtils';
import type { ReportCells, ReportRow } from './buildReport';
import type { ReportColumn } from './definition';
import { isTextColumn, type ReportFormat } from './format';

export interface ReportTable {
  title: string;
  columns: ReportColumn[];
  /** In the order shown. */
  rows: ReportRow[];
  total: ReportCells | null;
}

/** Without the total, so a spreadsheet can add up the column. */
export function reportCsv({ columns, rows }: ReportTable, format: ReportFormat): string {
  const cell = (value: string | number) => (typeof value === 'number' || value === '' ? value : csvTextCell(value));
  const lines = rows.map((row) => columns.map((column) => cell(format.csvValue(column, row.cells[column]))).join(','));
  return [columns.map((column) => csvTextCell(format.csvLabel(column))).join(','), ...lines].join('\r\n') + '\r\n';
}

/** What a total row shows: "Total" under the first column, and nothing under names and dates. */
export function totalCell(
  column: ReportColumn, index: number, total: ReportCells, format: ReportFormat, totalLabel: string,
): string {
  if (total[column] !== undefined && total[column] !== null) return format.display(column, total[column]);
  return index === 0 ? totalLabel : '';
}

export interface PrintLabels {
  /** Lines under the title, such as the period. */
  details: string[];
  total: string;
  empty: string;
  language: string;
}

/** Columns that still fit an upright page. */
const PORTRAIT_COLUMNS = 7;

/** A complete page to print or save as PDF. All text is escaped: names come from uploaded logs. */
export function reportHtml({ title, columns, rows, total }: ReportTable, format: ReportFormat, labels: PrintLabels, logo: string): string {
  const cells = (tag: 'th' | 'td', text: (column: ReportColumn, index: number) => string) => columns
    .map((column, index) => `<${tag}${isTextColumn(column) ? '' : ' class="n"'}>${escapeXml(text(column, index))}</${tag}>`)
    .join('');
  const body = rows.map((row) => `<tr>${cells('td', (column) => format.display(column, row.cells[column]))}</tr>`).join('\n');
  const footer = total && rows.length
    ? `<tr class="total">${cells('td', (column, index) => totalCell(column, index, total, format, labels.total))}</tr>` : '';
  return `<!DOCTYPE html>
<html lang="${escapeXml(labels.language)}">
<head>
<meta charset="utf-8">
<title>${escapeXml(title)}</title>
<style>
  @page { size: A4 ${columns.length > PORTRAIT_COLUMNS ? 'landscape' : 'portrait'}; margin: 12mm; }
  body { margin: 0; font: 10px/1.4 system-ui, sans-serif; color: #111; background: #fff; }
  header { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
  header img { height: 40px; }
  h1 { margin: 0; font-size: 18px; }
  p { margin: 0; color: #555; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th, td { padding: 4px 6px; border-bottom: 1px solid #ddd; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
  th { border-bottom: 2px solid #333; }
  .n { text-align: right; white-space: nowrap; }
  .total td { border-top: 2px solid #333; border-bottom: 0; font-weight: 700; }
</style>
</head>
<body>
<header><img src="${logo}" alt=""><div><h1>${escapeXml(title)}</h1>${labels.details.map((line) => `<p>${escapeXml(line)}</p>`).join('')}</div></header>
${rows.length ? `<table>
<thead><tr>${cells('th', format.label)}</tr></thead>
<tbody>
${body}
${footer}
</tbody>
</table>` : `<p>${escapeXml(labels.empty)}</p>`}
</body>
</html>`;
}

/** Open the browser's print window for a page of its own, which can also save it as PDF. */
export function printHtml(html: string, title: string): void {
  document.getElementById('print-frame')?.remove();
  const frame = document.createElement('iframe');
  frame.id = 'print-frame';
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
  frame.srcdoc = html;
  frame.onload = () => {
    const page = frame.contentWindow;
    if (!page) return;
    // Browsers suggest the main page's title as the PDF's file name.
    const appTitle = document.title;
    page.addEventListener('afterprint', () => { document.title = appTitle; });
    document.title = title;
    page.focus();
    page.print();
  };
  document.body.appendChild(frame);
}
