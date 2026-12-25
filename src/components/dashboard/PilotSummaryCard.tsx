import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { downloadFile, listPilots } from '@/lib/api';
import { NO_PILOT, pilotName } from '@/lib/pilots';
import { buildSummaryCsv, summarizeFlights, summaryTotal, type SummaryGrouping, type SummaryRow } from '@/lib/pilotSummary';
import { formatDateDisplay, formatDistance, formatDuration, type UnitPreferences } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { Flight, Pilot } from '@/types';
import { PilotManager } from './PilotManager';

type SortKey = 'name' | 'agency' | 'pilotCount' | 'flights' | 'durationSecs' | 'average' | 'distanceM' | 'aircraftCount' | 'lastFlight';

interface PilotSummaryCardProps {
  flights: Flight[];
  /** Also list registered pilots without flights. Off while a filter hides flights. */
  showIdlePilots: boolean;
  unitPrefs: UnitPreferences;
}

/** Flights, hours and distance per pilot or per agency, for the flights given. */
export function PilotSummaryCard({ flights, showIdlePilots, unitPrefs }: PilotSummaryCardProps) {
  const { t } = useTranslation();
  const locale = useFlightStore((state) => state.locale);
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);
  const [grouping, setGrouping] = useState<SummaryGrouping>('pilot');
  const [sort, setSort] = useState<{ key: SortKey; descending: boolean }>({ key: 'durationSecs', descending: true });
  const [isManaging, setIsManaging] = useState(false);
  const [error, setError] = useState('');
  const [registered, setRegistered] = useState<Pilot[]>([]);

  // Load again when flights change and after the pilot list was edited.
  useEffect(() => {
    if (isManaging) return;
    let active = true;
    listPilots().then(
      (list) => { if (active) setRegistered(list); },
      (reason) => console.warn('Failed to load the pilots:', reason),
    );
    return () => { active = false; };
  }, [flights, isManaging]);
  const idle = useMemo(() => {
    if (!showIdlePilots) return [];
    const flying = new Set(flights.map((flight) => flight.pilot?.id));
    return registered.filter((pilot) => !flying.has(pilot.id));
  }, [flights, registered, showIdlePilots]);

  const rows = useMemo(() => {
    const value = (row: SummaryRow): string | number => {
      switch (sort.key) {
        case 'name': return row.pilot ? pilotName(row.pilot) : '';
        case 'agency': return row.pilot?.agency ?? '';
        case 'average': return row.flights ? row.durationSecs / row.flights : 0;
        case 'lastFlight': return row.lastFlight ?? -Infinity;
        default: return row[sort.key];
      }
    };
    const compare = (a: SummaryRow, b: SummaryRow) => {
      // Flights without a pilot always come last.
      if (!a.pilot || !b.pilot) return Number(!a.pilot) - Number(!b.pilot);
      const [x, y] = [value(a), value(b)];
      const order = typeof x === 'string' ? x.localeCompare(String(y)) : x === y ? 0 : x < Number(y) ? -1 : 1;
      return sort.descending ? -order : order;
    };
    return summarizeFlights(flights, grouping, idle).sort(compare);
  }, [flights, grouping, idle, sort]);
  const total = useMemo(() => summaryTotal(flights, idle), [flights, idle]);
  const hasPilots = rows.some((row) => row.key !== NO_PILOT);

  const changeGrouping = (next: SummaryGrouping) => {
    setGrouping(next);
    if (sort.key === 'name' || sort.key === 'agency' || sort.key === 'pilotCount') setSort({ key: 'durationSecs', descending: true });
  };
  const download = async () => {
    setError('');
    const csv = buildSummaryCsv(rows, grouping, {
      name: t('pilots.name'), pilotId: t('pilots.pilotId'), agency: t('pilots.agency'), pilots: t('pilots.pilots'),
      flights: t('pilots.flights'), flightTime: t('pilots.flightTime'), distance: t('pilots.distance'),
      aircraft: t('pilots.aircraft'), lastFlight: t('pilots.lastFlight'),
      noPilot: t('pilots.noPilot'), noAgency: t('pilots.noAgency'),
    }, unitPrefs.distance);
    const filename = `${grouping}_summary_${new Date().toISOString().slice(0, 10)}.csv`;
    try {
      // The mark makes Excel read accented names correctly.
      downloadFile(filename, `\uFEFF${csv}`, 'text/csv');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const header = (key: SortKey, label: string, numeric = true) => (
    <th scope="col" aria-sort={sort.key === key ? (sort.descending ? 'descending' : 'ascending') : 'none'} className={`py-1.5 px-2 font-medium whitespace-nowrap ${numeric ? 'text-right' : 'text-left'}`}>
      <button
        type="button"
        className="hover:text-white"
        onClick={() => setSort({ key, descending: sort.key === key ? !sort.descending : numeric })}
      >
        {label}{sort.key === key ? (sort.descending ? ' ↓' : ' ↑') : ''}
      </button>
    </th>
  );
  const number = (value: number) => value.toLocaleString(locale);
  const cells = (row: SummaryRow) => (
    <>
      <td className="py-1.5 px-2 text-right">{number(row.flights)}</td>
      <td className="py-1.5 px-2 text-right whitespace-nowrap">{formatDuration(row.durationSecs)}</td>
      <td className="py-1.5 px-2 text-right whitespace-nowrap">{row.flights ? formatDuration(row.durationSecs / row.flights) : '—'}</td>
      <td className="py-1.5 px-2 text-right whitespace-nowrap">{formatDistance(row.distanceM, unitPrefs.distance, locale)}</td>
      <td className="py-1.5 px-2 text-right">{number(row.aircraftCount)}</td>
      <td className="py-1.5 px-2 text-right whitespace-nowrap">
        {row.lastFlight === null ? '—' : formatDateDisplay(new Date(row.lastFlight), dateLocale, appLanguage)}
      </td>
    </>
  );
  const button = 'px-2 py-1 text-xs rounded border border-gray-600 text-gray-300 hover:text-white transition-colors disabled:opacity-50';

  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <h3 className="text-sm font-semibold text-white mr-2">{t('pilots.summary')}</h3>
        {hasPilots && (['pilot', 'agency'] as const).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={grouping === option}
            onClick={() => changeGrouping(option)}
            className={grouping === option ? 'px-2 py-1 text-xs rounded border border-drone-primary bg-drone-primary/20 text-white' : button}
          >
            {t(option === 'pilot' ? 'pilots.pilots' : 'pilots.agencies')}
          </button>
        ))}
        <span className="flex-1" />
        {hasPilots && <button type="button" className={button} onClick={() => void download()}>{t('pilots.download')}</button>}
        <button type="button" className={button} onClick={() => setIsManaging(true)}>{t('pilots.manage')}</button>
      </div>
      {error && <p role="alert" className="text-xs text-red-400 mb-2">{error}</p>}
      {hasPilots ? (
        <div className="overflow-auto max-h-96">
          <table className="w-full text-xs text-gray-300">
            <thead>
              <tr className="text-gray-400 border-b border-gray-700">
                {grouping === 'pilot' && header('name', t('pilots.pilot'), false)}
                {header('agency', t('pilots.agency'), false)}
                {grouping === 'agency' && header('pilotCount', t('pilots.pilots'))}
                {header('flights', t('pilots.flights'))}
                {header('durationSecs', t('pilots.flightTime'))}
                {header('average', t('pilots.average'))}
                {header('distanceM', t('pilots.distance'))}
                {header('aircraftCount', t('pilots.aircraft'))}
                {header('lastFlight', t('pilots.lastFlight'))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} className={`border-b border-gray-700/50 ${row.pilot ? '' : 'italic text-gray-400'}`}>
                  {grouping === 'pilot' && <td className="py-1.5 px-2">{row.pilot ? pilotName(row.pilot) || '—' : t('pilots.noPilot')}</td>}
                  <td className="py-1.5 px-2">{row.pilot ? row.pilot.agency || t('pilots.noAgency') : grouping === 'agency' ? t('pilots.noPilot') : ''}</td>
                  {grouping === 'agency' && <td className="py-1.5 px-2 text-right">{number(row.pilotCount)}</td>}
                  {cells(row)}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold text-white">
                <td className="py-1.5 px-2">{t('pilots.total')}</td>
                {grouping === 'pilot' ? <td /> : <td className="py-1.5 px-2 text-right">{number(total.pilotCount)}</td>}
                {cells(total)}
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <p className="text-sm text-gray-400">{t('pilots.noneInFlights')}</p>
      )}
      {isManaging && <PilotManager onClose={() => setIsManaging(false)} />}
    </div>
  );
}
