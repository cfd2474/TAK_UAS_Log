import { useMemo, type ReactNode } from 'react';

export interface TableColumn<T> {
  key: string;
  label: string;
  /** Value to sort by; null goes last in either direction. */
  value: (row: T) => string | number | null;
  /** What the cell shows; the value itself when left out. */
  render?: (row: T) => ReactNode;
  /** Text is left-aligned and first sorted A to Z; numbers right-aligned, highest first. */
  text?: boolean;
}

export interface TableSort {
  key: string;
  descending: boolean;
}

interface SortableTableProps<T> {
  label: string;
  columns: TableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  sort: TableSort;
  onSort: (sort: TableSort) => void;
  /** Cells of a last row that sorting does not move, one per column. */
  footer?: ReactNode[];
  /** Rows shown greyed and below all others. */
  isInactive?: (row: T) => boolean;
}

/** The rows in the order the table shows them, for exports of the same table. */
export function sortRows<T>(columns: TableColumn<T>[], rows: T[], sort: TableSort, isInactive?: (row: T) => boolean): T[] {
  const column = columns.find(({ key }) => key === sort.key) ?? columns[0];
  return [...rows].sort((a, b) => {
    const inactive = Number(isInactive?.(a) ?? false) - Number(isInactive?.(b) ?? false);
    if (inactive) return inactive;
    const [x, y] = [column.value(a), column.value(b)];
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    const order = typeof x === 'string' ? x.localeCompare(String(y)) : x - Number(y);
    return sort.descending ? -order : order;
  });
}

export function SortableTable<T>({ label, columns, rows, rowKey, sort, onSort, isInactive, footer }: SortableTableProps<T>) {
  const sorted = useMemo(() => sortRows(columns, rows, sort, isInactive), [columns, rows, sort, isInactive]);

  return (
    <div className="overflow-auto max-h-[60vh]">
      <table aria-label={label} className="w-full text-xs text-gray-300">
        <thead>
          <tr className="text-gray-400 border-b border-gray-700">
            {columns.map((column) => {
              const active = sort.key === column.key;
              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={active ? (sort.descending ? 'descending' : 'ascending') : 'none'}
                  className={`py-1.5 px-2 font-medium whitespace-nowrap ${column.text ? 'text-left' : 'text-right'}`}
                >
                  <button
                    type="button"
                    className="hover:text-white"
                    onClick={() => onSort({ key: column.key, descending: active ? !sort.descending : !column.text })}
                  >
                    {column.label}{active ? (sort.descending ? ' ↓' : ' ↑') : ''}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr key={rowKey(row)} className={`border-b border-gray-700/50 ${isInactive?.(row) ? 'text-gray-500' : ''}`}>
              {columns.map((column) => (
                <td key={column.key} className={`py-1.5 px-2 whitespace-nowrap ${column.text ? 'text-left' : 'text-right'}`}>
                  {column.render ? column.render(row) : column.value(row) ?? '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {footer && (
          <tfoot>
            <tr className="font-semibold text-white">
              {columns.map((column, index) => (
                <td key={column.key} className={`py-1.5 px-2 whitespace-nowrap ${column.text ? 'text-left' : 'text-right'}`}>{footer[index]}</td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
