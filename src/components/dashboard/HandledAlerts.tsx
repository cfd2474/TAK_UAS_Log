import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SortableTable, type TableColumn, type TableSort } from '@/components/ui/SortableTable';
import { chooseMessage, silentMessages, type AlertDecisions, type SilentMessage } from '@/lib/alertDecisions';
import type { NamedEquipmentRow } from '@/lib/equipment';
import { currentState, equipmentKey } from '@/lib/defects';
import { serviceName } from '@/lib/maintenance';
import { formatDateTime } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { Defect, Dismissal, Flight } from '@/types';
import { useSubmit } from './DefectFields';
import { FlightLinks } from './FlightLinks';

const NEWEST_FIRST: TableSort = { key: 'at', descending: true };
const BY_MESSAGE: TableSort = { key: 'message', descending: false };
const linkClass = 'text-drone-primary hover:underline disabled:opacity-50';
const wrap = (text: string) => <span className="block min-w-[7rem] max-w-[24rem] whitespace-pre-wrap break-words">{text || '—'}</span>;

interface HandledAlertsProps {
  decisions: AlertDecisions;
  rows: NamedEquipmentRow[];
  /** Null until loaded. */
  defects: Defect[] | null;
  flights: Flight[];
  onOpenFlight: (flightId: number) => void;
  onOpenDefect: (id: string) => void;
}

/** What was dismissed and which messages give no alerts, with a way back for both. */
export function HandledAlerts({ decisions, rows, defects, flights, onOpenFlight, onOpenDefect }: HandledAlertsProps) {
  const { t } = useTranslation();
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);
  const timeFormat = useFlightStore((state) => state.timeFormat);
  const undoDismissal = useFlightStore((state) => state.undoDismissal);
  const displaySerial = useFlightStore((state) => state.getDisplaySerial);
  const logs = useFlightStore((state) => state.maintenanceLogs);
  const services = useFlightStore((state) => state.maintenanceServices);
  const [dismissedSort, setDismissedSort] = useState(NEWEST_FIRST);
  const [silentSort, setSilentSort] = useState(BY_MESSAGE);
  const { busy, error, run } = useSubmit();
  const { dismissals, choices } = decisions;
  const silent = useMemo(() => silentMessages(choices), [choices]);
  const nameByKey = useMemo(() => new Map(rows.map((row) => [row.key, row.name])), [rows]);
  const outcomeOf = ({ record, keepOnFlight }: Dismissal) => t(
    !record ? (keepOnFlight ? 'alerts.kept' : 'alerts.onlyDismissed') : record.kind === 'defect' ? 'alerts.defect' : 'overview.maintenance');
  const outcome = (dismissal: Dismissal) => {
    const { record } = dismissal;
    if (!record) return outcomeOf(dismissal);
    if (record.kind === 'defect') {
      const defect = defects?.find(({ id }) => id === record.id);
      if (!defect) return `${outcomeOf(dismissal)}${defects ? ` · ${t('alerts.entryDeleted')}` : ''}`;
      return (
        <button type="button" className={`text-left ${linkClass}`} onClick={() => onOpenDefect(defect.id)}>
          {outcomeOf(dismissal)} · {t(`defects.${currentState(defect).stage}`)}
        </button>
      );
    }
    const log = logs.find(({ id }) => id === record.id);
    return wrap([outcomeOf(dismissal), log && (serviceName(log.service, services) || t('services.general'))].filter(Boolean).join(' · '));
  };
  const namesOf = ({ targets }: Dismissal) => Array.from(new Set(
    targets.map((target) => nameByKey.get(equipmentKey(target)) ?? displaySerial(target.serial)),
  )).join(' + ');

  const dismissedColumns: TableColumn<Dismissal>[] = [
    {
      key: 'at', label: t('alerts.dismissedOn'), text: true, value: ({ dismissedAt }) => dismissedAt,
      render: ({ dismissedAt }) => formatDateTime(new Date(dismissedAt).toISOString(), dateLocale, appLanguage, timeFormat !== '24h'),
    },
    { key: 'about', label: t('alerts.about'), text: true, value: namesOf },
    { key: 'title', label: t('alerts.alert'), text: true, value: ({ title }) => title, render: ({ title }) => wrap(title) },
    {
      key: 'flights', label: t('alerts.flights'), text: true, value: ({ targets }) => targets.length,
      render: ({ targets }) => <FlightLinks ids={targets.map(({ flightId }) => flightId)} flights={flights} onOpenFlight={onOpenFlight} />,
    },
    { key: 'outcome', label: t('alerts.outcome'), text: true, value: outcomeOf, render: outcome },
    {
      key: 'note', label: t('defects.note'), text: true, value: ({ note, author }) => note || author || null,
      render: ({ note, author }) => wrap([note, author && `– ${author}`].filter(Boolean).join('\n')),
    },
    {
      key: 'undo', label: '', value: () => null,
      render: ({ id }) => (
        <button type="button" disabled={busy} className={linkClass} onClick={() => void run(() => undoDismissal(id))}>{t('alerts.undo')}</button>
      ),
    },
  ];
  const silentColumns: TableColumn<SilentMessage>[] = [
    { key: 'message', label: t('alerts.message'), text: true, value: ({ message }) => message || null, render: ({ message }) => wrap(message) },
    { key: 'code', label: t('alerts.code'), text: true, value: ({ code }) => code },
    {
      key: 'on', label: '', value: () => null,
      render: ({ code, message, fixed }) => (fixed ? t('alerts.alwaysOff') : (
        <button type="button" disabled={busy} className={linkClass} onClick={() => void run(() => chooseMessage(code, message, true))}>
          {t('alerts.alertAgain')}
        </button>
      )),
    },
  ];

  const summaryClass = 'cursor-pointer text-sm font-semibold text-gray-300 hover:text-white';
  return (
    <div className="mt-5 space-y-3">
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      {dismissals.length > 0 && (
        <details>
          <summary className={summaryClass}>{t('alerts.dismissed', { n: dismissals.length })}</summary>
          <SortableTable
            label={t('alerts.dismissed', { n: dismissals.length })} columns={dismissedColumns} rows={dismissals}
            rowKey={({ id }) => id} sort={dismissedSort} onSort={setDismissedSort}
          />
        </details>
      )}
      <details>
        <summary className={summaryClass}>{t('alerts.silent', { n: silent.length })}</summary>
        <p className="my-1 text-xs text-gray-500">{t('alerts.silentNote')}</p>
        <SortableTable
          label={t('alerts.silent', { n: silent.length })} columns={silentColumns} rows={silent}
          rowKey={({ code }) => code} sort={silentSort} onSort={setSilentSort}
        />
      </details>
    </div>
  );
}
