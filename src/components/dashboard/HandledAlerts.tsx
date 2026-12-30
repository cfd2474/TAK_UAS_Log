import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SortableTable, type TableColumn, type TableSort } from '@/components/ui/SortableTable';
import { chooseMessage, silentMessages, type AlertDecisions, type SilentMessage } from '@/lib/alertDecisions';
import * as api from '@/lib/api';
import type { NamedEquipmentRow } from '@/lib/equipment';
import { equipmentKey } from '@/lib/defects';
import { formatDateTime } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { Dismissal, Flight } from '@/types';
import { useSubmit } from './DefectFields';
import { FlightLinks } from './FlightLinks';

const NEWEST_FIRST: TableSort = { key: 'at', descending: true };
const BY_MESSAGE: TableSort = { key: 'message', descending: false };
const linkClass = 'text-drone-primary hover:underline disabled:opacity-50';
const wrap = (text: string) => <span className="block min-w-[10rem] max-w-[24rem] whitespace-pre-wrap break-words">{text || '—'}</span>;

interface HandledAlertsProps {
  decisions: AlertDecisions;
  rows: NamedEquipmentRow[];
  flights: Flight[];
  onOpenFlight: (flightId: number) => void;
}

/** What was dismissed and which messages give no alerts, with a way back for both. */
export function HandledAlerts({ decisions, rows, flights, onOpenFlight }: HandledAlertsProps) {
  const { t } = useTranslation();
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);
  const timeFormat = useFlightStore((state) => state.timeFormat);
  const displaySerial = useFlightStore((state) => state.getDisplaySerial);
  const [dismissedSort, setDismissedSort] = useState(NEWEST_FIRST);
  const [silentSort, setSilentSort] = useState(BY_MESSAGE);
  const { busy, error, run } = useSubmit();
  const { dismissals, choices } = decisions;
  const silent = useMemo(() => silentMessages(choices), [choices]);
  const nameByKey = useMemo(() => new Map(rows.map((row) => [row.key, row.name])), [rows]);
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
    { key: 'note', label: t('defects.note'), text: true, value: ({ note }) => note || null, render: ({ note }) => wrap(note) },
    { key: 'author', label: t('defects.author'), text: true, value: ({ author }) => author || null },
    {
      key: 'undo', label: '', value: () => null,
      render: ({ id }) => (
        <button type="button" disabled={busy} className={linkClass} onClick={() => void run(() => api.undoDismissal(id))}>{t('alerts.undo')}</button>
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
