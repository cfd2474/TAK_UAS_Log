import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog } from '@/components/ui/Dialog';
import { downloadFile } from '@/lib/api';
import { decodeCsv } from '@/lib/csv';
import type { ImportRow } from '@/types';

interface CheckedFile<Row> {
  name: string;
  rows: Row[];
  results: ImportRow[];
}

interface CsvImportDialogProps<Row> {
  title: string;
  intro: string;
  template: { fileName: string; content: string };
  /** The rows of a file, or null when it lacks the columns that are needed. */
  read: (text: string) => Row[] | null;
  /** Shown when `read` returns null. */
  noColumns: string;
  /** Shown for a file without rows. */
  empty: string;
  /** Saves the rows, all or none. With `dryRun`, only tells what would happen. */
  send: (rows: Row[], dryRun: boolean) => Promise<ImportRow[]>;
  /** What is wrong with a row before the server has seen it. */
  problem: (row: Row) => string | null;
  /** Says that a row names the same thing as this earlier one. */
  repeats: (row: number) => string;
  /** What to show for a row. Write months out, so a day and month read the wrong way round stand out. */
  label: (row: Row) => string;
  /** Called after the rows were saved. */
  onImported: () => Promise<void>;
  onClose: () => void;
}

/** Add or complete many entries from a CSV file, after showing what will change. */
export function CsvImportDialog<Row extends { row: number }>({
  title, intro, template, read, noColumns, empty, send, problem, repeats, label, onImported, onClose,
}: CsvImportDialogProps<Row>) {
  const { t } = useTranslation();
  const [file, setFile] = useState<CheckedFile<Row> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };
  const check = (chosen: File) => run(async () => {
    setFile(null);
    const rows = read(decodeCsv(await chosen.arrayBuffer()));
    if (!rows) throw new Error(noColumns);
    if (!rows.length) throw new Error(empty);
    const results = await send(rows, true);
    setFile({ name: chosen.name, rows, results });
  });
  const save = (rows: Row[]) => run(async () => {
    // The list may have changed since the check, so look at the answer again.
    const results = await send(rows, false);
    if (results.some((row) => row.result === 'repeats' || row.result === 'invalid')) {
      setFile((current) => current && { ...current, results });
      return;
    }
    await onImported();
  });

  const refusal = ({ rows }: CheckedFile<Row>, result: ImportRow): string | null => {
    if (result.result === 'repeats') return repeats(rows[result.reason].row);
    return result.result === 'invalid' ? result.reason : null;
  };
  const problems = file?.rows.flatMap((row, index) => {
    const text = problem(row) ?? refusal(file, file.results[index]);
    return text ? [{ row: row.row, text }] : [];
  }) ?? [];
  const labels = (result: 'added' | 'updated' | 'unchanged') =>
    file?.rows.filter((_, index) => file.results[index].result === result).map(label) ?? [];
  const groups = [
    { label: t('pilots.importNew'), names: labels('added') },
    { label: t('pilots.importUpdated'), names: labels('updated') },
    { label: t('pilots.importUnchanged'), names: labels('unchanged') },
  ];
  const canSave = !!file && !problems.length && file.results.some((row) => row.result !== 'unchanged');

  return (
    <Dialog title={title} onClose={onClose} width="max-w-lg">
      <div className="flex flex-col gap-3 min-h-0 overflow-y-auto">
        <p className="text-xs text-gray-400">{intro}</p>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="px-3 py-1.5 text-sm rounded-lg border border-gray-600 text-gray-300 hover:text-white"
            onClick={() => downloadFile(template.fileName, template.content, 'text/csv')}
          >
            {t('pilots.importTemplate')}
          </button>
          <label className="px-3 py-1.5 text-sm rounded-lg border border-drone-primary text-white bg-drone-primary/20 cursor-pointer focus-within:ring-2 focus-within:ring-drone-primary">
            {t('pilots.importChoose')}
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                const chosen = e.target.files?.[0];
                e.target.value = ''; // so that a corrected file with the same name can be chosen again
                if (chosen) void check(chosen);
              }}
            />
          </label>
        </div>
        {file && <p className="text-sm text-gray-200 break-all">{file.name}</p>}
        {problems.length > 0 && (
          <div role="alert" className="text-xs text-red-400">
            <p>{t('pilots.importProblems')}</p>
            <ul className="mt-1 max-h-48 overflow-auto list-disc pl-5">
              {problems.map(({ row, text }) => <li key={row}>{t('pilots.importRow', { row })}: {text}</li>)}
            </ul>
          </div>
        )}
        {file && !problems.length && groups.filter(({ names }) => names.length).map(({ label, names }) => (
          <div key={label} className="text-xs text-gray-400">
            <p className="font-medium text-gray-200">{label}: {names.length}</p>
            <ul className="max-h-32 overflow-auto">{names.map((name) => <li key={name}>{name}</li>)}</ul>
          </div>
        ))}
        {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      </div>
      <div className="flex justify-end gap-3">
        <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm text-gray-300 hover:text-white">{t('flightList.cancel')}</button>
        <button
          type="button"
          disabled={busy || !canSave}
          onClick={() => { if (file) void save(file.rows); }}
          className="px-3 py-1.5 text-sm bg-drone-primary text-white rounded-lg hover:bg-drone-primary/80 disabled:opacity-50"
        >
          {t('pilots.importSave')}
        </button>
      </div>
    </Dialog>
  );
}
