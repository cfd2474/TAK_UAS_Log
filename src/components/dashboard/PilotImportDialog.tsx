import { useTranslation } from 'react-i18next';
import { importPilots } from '@/lib/api';
import { PILOT_CSV_TEMPLATE, readPilotCsv, type PilotCsvRow } from '@/lib/pilotCsv';
import { pilotLabel } from '@/lib/pilots';
import { formatIsoDay } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import { CsvImportDialog } from './CsvImportDialog';

interface PilotImportDialogProps {
  /** Called after pilots were saved. */
  onImported: () => Promise<void>;
  onClose: () => void;
}

/** Add or complete many pilots from a CSV file, after showing what will change. */
export function PilotImportDialog({ onImported, onClose }: PilotImportDialogProps) {
  const { t } = useTranslation();
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);

  const problem = (row: PilotCsvRow): string | null => {
    if (!row.edit.name && !row.edit.pilotId) return t('pilots.required');
    if (row.unknownType) return t('pilots.importUnknownType', { type: row.unknownType });
    return row.unknownDate ? t('pilots.importUnknownDate', { date: row.unknownDate }) : null;
  };
  const label = ({ edit }: PilotCsvRow) => {
    const { issuedOn, expiresOn } = edit.credentials ?? {};
    const dates = ([['issuedOn', issuedOn], ['expiresOn', expiresOn]] as const)
      .flatMap(([key, day]) => (day ? [`${t(`pilots.${key}`)}: ${formatIsoDay(day, dateLocale, appLanguage)}`] : []));
    return [pilotLabel(edit), ...dates].join(' · ');
  };

  return (
    <CsvImportDialog
      title={t('pilots.import')}
      intro={t('pilots.importIntro')}
      template={{ fileName: 'pilots_template.csv', content: PILOT_CSV_TEMPLATE }}
      read={(text) => readPilotCsv(text, dateLocale)}
      noColumns={t('pilots.importNoColumns')}
      empty={t('pilots.importEmpty')}
      send={(rows, dryRun) => importPilots(rows.map((row) => row.edit), dryRun)}
      problem={problem}
      repeats={(row) => t('pilots.importRepeats', { row })}
      label={label}
      onImported={onImported}
      onClose={onClose}
    />
  );
}
