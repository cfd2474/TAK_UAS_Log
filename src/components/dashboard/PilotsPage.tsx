import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog } from '@/components/ui/Dialog';
import { SortableTable, type TableColumn, type TableSort } from '@/components/ui/SortableTable';
import * as api from '@/lib/api';
import { crewTime, type CrewTime } from '@/lib/crew';
import { possibleDuplicates } from '@/lib/pilotDuplicates';
import { knownAgencies, pilotLabel } from '@/lib/pilots';
import { EXPIRES_SOON_DAYS, expiryState, RECENT_PERIODS, recentFlying, type RecentFlying, type RecentPeriod } from '@/lib/pilotCurrency';
import { summarizeFlights, type SummaryRow } from '@/lib/pilotSummary';
import { formatDateDisplay, formatDistance, formatDuration, type UnitPreferences } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { Flight, PilotCredentials, PilotDetails, PilotListEntry } from '@/types';
import { ExpiryDate } from './ExpiryDate';
import { NO_CREDENTIALS, PILOT_TYPE_LABEL, PilotForm, pilotInputClass } from './PilotForm';
import { PilotImportDialog } from './PilotImportDialog';
import { PilotMergeDialog } from './PilotMergeDialog';
import { usePilotList } from './usePilotList';

interface PilotRow {
  entry: PilotListEntry;
  usage: SummaryRow;
  recent: RecentFlying;
  crew: CrewTime;
}

const NOT_FLOWN: RecentFlying = { flights: 0, durationSecs: 0, nightFlights: 0, unknownLight: 0 };
const NO_CREW_TIME: CrewTime = { flights: 0, durationSecs: 0 };

interface PilotsPageProps {
  flights: Flight[];
  unitPrefs: UnitPreferences;
}

/** Everyone in the open profile's pilot list: add, correct, import, merge and delete. */
export function PilotsPage({ flights, unitPrefs }: PilotsPageProps) {
  const { t } = useTranslation();
  const locale = useFlightStore((state) => state.locale);
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);
  const updatePilot = useFlightStore((state) => state.updatePilot);
  const refreshPilots = useFlightStore((state) => state.refreshPilots);
  const { pilots, failed, reload: load } = usePilotList(flights);
  const [period, setPeriod] = useState<RecentPeriod>(90);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<TableSort>({ key: 'name', descending: false });
  const [open, setOpen] = useState<PilotListEntry | 'new' | 'import' | 'merge' | null>(null);

  // Taken anew with every load, so a page left open does not stay in the past.
  const now = useMemo(() => new Date(), [flights, pilots]);
  const rows = useMemo<PilotRow[]>(() => {
    const recent = recentFlying(flights, period, now);
    const crew = crewTime(flights);
    const usage = new Map(summarizeFlights(flights, 'pilot', pilots ?? []).map((row) => [row.key, row]));
    return (pilots ?? []).flatMap((entry) => {
      const row = usage.get(entry.id);
      return row ? [{ entry, usage: row, recent: recent.get(entry.id) ?? NOT_FLOWN, crew: crew.get(entry.id) ?? NO_CREW_TIME }] : [];
    });
  }, [flights, pilots, period, now]);
  const licenses = useMemo(() => {
    const states = rows.map(({ entry }) => expiryState(entry.credentials.expiresOn, now));
    return { expired: states.filter((state) => state === 'expired').length, soon: states.filter((state) => state === 'soon').length };
  }, [rows, now]);
  const duplicates = useMemo(() => possibleDuplicates(pilots ?? [], flights), [pilots, flights]);
  const shown = useMemo(() => {
    const text = query.trim().toLowerCase();
    return rows.filter(({ entry }) =>
      [pilotLabel(entry), entry.credentials.licenseNumber, entry.credentials.notes].some((value) => value.toLowerCase().includes(text)));
  }, [rows, query]);

  const editing = typeof open === 'object' ? open : null;
  const submit = async (details: PilotDetails, credentials?: PilotCredentials) => {
    if (open === 'new') await api.createPilot({ ...details, credentials });
    else if (editing) await updatePilot(editing.id, { ...details, credentials });
    setOpen(null);
    await load();
  };
  const remove = async (id: string) => {
    await api.deletePilot(id);
    setOpen(null);
    await load();
  };

  const columns: TableColumn<PilotRow>[] = [
    {
      key: 'name', label: t('pilots.name'), text: true, value: ({ entry }) => entry.name || null,
      render: ({ entry }) => (
        <span className="inline-flex items-center gap-2">
          {entry.name || '—'}
          <button type="button" className="text-drone-primary hover:underline" aria-label={`${t('pilots.edit')}: ${pilotLabel(entry)}`} onClick={() => setOpen(entry)}>
            {t('pilots.editAction')}
          </button>
        </span>
      ),
    },
    { key: 'pilotId', label: t('pilots.pilotId'), text: true, value: ({ entry }) => entry.pilotId || null },
    { key: 'agency', label: t('pilots.agency'), text: true, value: ({ entry }) => entry.agency || null },
    { key: 'type', label: t('pilots.type'), text: true, value: ({ entry: { credentials } }) => credentials.type && t(PILOT_TYPE_LABEL[credentials.type]) },
    { key: 'license', label: t('pilots.licenseNumber'), text: true, value: ({ entry }) => entry.credentials.licenseNumber || null },
    {
      key: 'expires', label: t('pilots.expiresOn'), text: true, value: ({ entry }) => entry.credentials.expiresOn,
      render: ({ entry }) => <ExpiryDate expiresOn={entry.credentials.expiresOn} issuedOn={entry.credentials.issuedOn} now={now} />,
    },
    {
      key: 'recentFlights', label: t('pilots.recentFlights', { n: period }), value: ({ recent }) => recent.flights,
      render: ({ recent }) => recent.flights.toLocaleString(locale),
    },
    {
      key: 'recentTime', label: t('pilots.recentTime', { n: period }), value: ({ recent }) => recent.durationSecs,
      render: ({ recent }) => formatDuration(recent.durationSecs),
    },
    {
      key: 'recentNight', label: t('pilots.recentNight', { n: period }), value: ({ recent }) => recent.nightFlights,
      render: ({ recent }) => (
        <span title={recent.unknownLight ? t('pilots.unknownLight', { n: recent.unknownLight }) : undefined}>
          {recent.nightFlights.toLocaleString(locale)}{recent.unknownLight > 0 && ' (?)'}
        </span>
      ),
    },
    { key: 'flights', label: t('pilots.flights'), value: ({ usage }) => usage.flights, render: ({ usage }) => usage.flights.toLocaleString(locale) },
    { key: 'time', label: t('pilots.flightTime'), value: ({ usage }) => usage.durationSecs, render: ({ usage }) => formatDuration(usage.durationSecs) },
    { key: 'distance', label: t('pilots.distance'), value: ({ usage }) => usage.distanceM, render: ({ usage }) => formatDistance(usage.distanceM, unitPrefs.distance, locale) },
    {
      key: 'last', label: t('pilots.lastFlight'), value: ({ usage }) => usage.lastFlight,
      render: ({ usage }) => (usage.lastFlight === null ? '—' : formatDateDisplay(new Date(usage.lastFlight), dateLocale, appLanguage)),
    },
    { key: 'crewFlights', label: t('crew.flights'), value: ({ crew }) => crew.flights, render: ({ crew }) => crew.flights.toLocaleString(locale) },
    { key: 'crewTime', label: t('crew.time'), value: ({ crew }) => crew.durationSecs, render: ({ crew }) => formatDuration(crew.durationSecs) },
    {
      key: 'notes', label: t('equipment.notes'), text: true, value: ({ entry }) => entry.credentials.notes || null,
      render: ({ entry: { credentials } }) => (credentials.notes
        ? <span className="block max-w-[16rem] truncate" title={credentials.notes}>{credentials.notes}</span>
        : '—'),
    },
  ];

  return (
    <div className="w-full min-w-0 px-4 pt-4 pb-24">
      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-1">
          <h2 className="text-base font-semibold text-white">{t('pilots.pilots')}</h2>
          {(pilots?.length ?? 0) > 1 && (
            <button type="button" onClick={() => setOpen('merge')} className="ml-auto text-sm text-drone-primary hover:underline">
              {t('pilots.findDuplicates')}{duplicates.length > 0 && ` (${duplicates.length.toLocaleString(locale)})`}
            </button>
          )}
          <button type="button" onClick={() => setOpen('import')} className="[&:first-of-type]:ml-auto text-sm text-drone-primary hover:underline">{t('pilots.import')}</button>
          <button type="button" onClick={() => setOpen('new')} className="text-sm text-drone-primary hover:underline">+ {t('pilots.add')}</button>
        </div>
        <p className="text-xs text-gray-500">{t('equipment.scope')}</p>
        <p className="text-xs text-gray-500 mb-3">{t('pilots.privacyNote')}</p>
        {failed && (
          <p role="alert" className="mb-3 text-xs text-red-400">
            {t('pilots.loadFailed')}{' '}
            <button type="button" className="underline" onClick={() => void load()}>{t('flightDetails.retry')}</button>
          </p>
        )}
        {rows.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-3">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('pilots.search')}
              aria-label={t('pilots.search')}
              className={`${pilotInputClass} max-w-xs`}
            />
            <label className="flex items-center gap-2 text-xs text-gray-400" title={t('pilots.nightNote')}>
              {t('pilots.recentPeriod')}
              <select value={period} onChange={(e) => setPeriod(Number(e.target.value) as RecentPeriod)} className="px-2 py-1.5 text-sm bg-drone-dark border border-gray-600 rounded-lg text-white">
                {RECENT_PERIODS.map((days) => <option key={days} value={days}>{t('pilots.days', { n: days })}</option>)}
              </select>
            </label>
            {licenses.expired > 0 && <span className="text-xs text-red-500">{t('pilots.expiredCount', { n: licenses.expired })}</span>}
            {licenses.soon > 0 && <span className="text-xs text-amber-500">{t('pilots.soonCount', { n: licenses.soon, days: EXPIRES_SOON_DAYS })}</span>}
          </div>
        )}
        {shown.length > 0
          ? <SortableTable label={t('pilots.pilots')} columns={columns} rows={shown} rowKey={({ entry }) => entry.id} sort={sort} onSort={setSort} />
          : pilots && <p className="text-sm text-gray-400">{t(rows.length ? 'pilots.noMatches' : 'pilots.noPilots')}</p>}
      </div>
      {open === 'merge' && <PilotMergeDialog pilots={pilots ?? []} duplicates={duplicates} onMerged={load} onClose={() => setOpen(null)} />}
      {open === 'import' && (
        <PilotImportDialog
          onClose={() => setOpen(null)}
          onImported={async () => {
            setOpen(null);
            // Names may have changed, and flights show them.
            await Promise.all([refreshPilots(), load()]);
          }}
        />
      )}
      {(open === 'new' || editing) && (
        <Dialog title={t(editing ? 'pilots.edit' : 'pilots.add')} onClose={() => setOpen(null)}>
          {editing && <p className="text-xs text-gray-500">{t('pilots.manageNote')}</p>}
          <PilotForm
            initial={editing ?? undefined}
            credentials={editing?.credentials ?? NO_CREDENTIALS}
            agencies={knownAgencies(pilots ?? [])}
            submitLabel={t(editing ? 'pilots.save' : 'pilots.add')}
            onSubmit={submit}
            onDelete={editing?.flightCount === 0 && editing.crewCount === 0 ? () => remove(editing.id) : undefined}
            onCancel={() => setOpen(null)}
          />
        </Dialog>
      )}
    </div>
  );
}
