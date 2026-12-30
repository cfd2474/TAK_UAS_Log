import { useTranslation } from 'react-i18next';
import { AIRCRAFT_CSV_TEMPLATE, readAircraftCsv, type AircraftCsvRow } from '@/lib/aircraftCsv';
import { importEquipment } from '@/lib/api';
import { formatIsoDay } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import { CsvImportDialog } from './CsvImportDialog';

interface AircraftImportDialogProps {
  /** Called after aircraft were saved. */
  onImported: () => Promise<void>;
  onClose: () => void;
}

/** Add or complete many aircraft from a CSV file, after showing what will change. */
export function AircraftImportDialog({ onImported, onClose }: AircraftImportDialogProps) {
  const { t } = useTranslation();
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);

  const problem = (row: AircraftCsvRow): string | null => {
    if (!row.item.serial) return t('equipment.serialRequired');
    if (row.damagedSerial) return t('equipment.importDamagedSerial', { serial: row.damagedSerial });
    return row.unknownDate ? t('pilots.importUnknownDate', { date: row.unknownDate }) : null;
  };
  // The serial number is shown in full: it is what has to be checked here.
  const label = ({ item }: AircraftCsvRow) => [
    item.name, item.model, item.serial, item.registration,
    item.registrationExpiresOn && `${t('pilots.expiresOn')}: ${formatIsoDay(item.registrationExpiresOn, dateLocale, appLanguage)}`,
  ].filter(Boolean).join(' · ');

  return (
    <CsvImportDialog
      title={t('equipment.importTitle')}
      intro={t('equipment.importIntro')}
      template={{ fileName: 'aircraft_template.csv', content: AIRCRAFT_CSV_TEMPLATE }}
      read={(text) => readAircraftCsv(text, dateLocale)}
      noColumns={t('equipment.importNoColumns')}
      empty={t('equipment.importEmpty')}
      send={(rows, dryRun) => importEquipment(rows.map((row) => row.item), dryRun)}
      problem={problem}
      repeats={(row) => t('equipment.importRepeats', { row })}
      label={label}
      onImported={onImported}
      onClose={onClose}
    />
  );
}
