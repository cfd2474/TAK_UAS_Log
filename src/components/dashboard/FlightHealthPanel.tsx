import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { HealthBadge } from '@/components/ui/HealthBadge';
import { flightDetailUnit } from '@/lib/flightDetailUnits';
import { findingText } from '@/lib/health';
import { fmtNum, formatDuration } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { BatteryHealth, CellBalance, HealthAlert } from '@/types';
import type { FlightHealthState } from './useFlightHealth';
import './flightDetails.css';

function CellTable({ balance, label }: { balance: CellBalance; label: string }) {
  const { t } = useTranslation();
  const locale = useFlightStore((state) => state.locale);
  const signed = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${fmtNum(Math.abs(value), 0, locale)}`;
  return (
    <div className="detail-table-scroll health-cells" tabIndex={0} role="region" aria-label={label}>
      <table>
        <thead>
          <tr>
            <th scope="col">{t('flightDetails.cell')}</th>
            <th scope="col">{t('health.cellLowest')} (V)</th>
            <th scope="col">{t('health.cellDeviation')} (mV)</th>
          </tr>
        </thead>
        <tbody>
          {(balance.cells ?? []).map((cell, index) => {
            const weakest = index + 1 === balance.weakestCell;
            return (
              <tr key={index} data-weakest={weakest || undefined}>
                <th scope="row">{index + 1}{weakest && <span className="health-weakest"> {t('health.weakest')}</span>}</th>
                <td>{fmtNum(cell.lowestV, 3, locale)}</td>
                <td>{signed(Math.round(cell.deviationMv))}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function BatteryCard({ battery }: { battery: BatteryHealth }) {
  const { t } = useTranslation();
  const locale = useFlightStore((state) => state.locale);
  const prefs = useFlightStore((state) => state.unitPrefs);
  const getDisplaySerial = useFlightStore((state) => state.getDisplaySerial);
  const temperature = flightDetailUnit('temperature', prefs);
  const { balance } = battery;
  const title = t('flightDetails.pack', { slot: battery.slot });
  const figure = (value: number | null | undefined, decimals: number, unit: string) =>
    (value == null ? null : `${fmtNum(value, decimals, locale)} ${unit}`.trim());
  const figures: [label: string, value: string | null][] = [
    [t('health.typicalSpread'), figure(balance?.typicalSpreadMv, 0, 'mV')],
    [t('health.maxSpread'), figure(balance?.maxSpreadMv, 0, 'mV')],
    [t('health.lowestCell'), figure(balance?.lowestV, 2, 'V')],
    [t('health.maxTemperature'), battery.maxTemperature == null ? null
      : figure(battery.maxTemperature * temperature.factor + temperature.offset, 0, temperature.unit)],
    [t('flightDetails.fullCapacity'), figure(battery.fullCapacity, 0, '')],
    [t('flightDetails.cycles'), figure(battery.cycleCount, 0, '')],
    [t('flightDetails.reportedLife'), figure(battery.batteryLife, 0, '%')],
  ];

  return (
    <article className="health-card" aria-label={title}>
      <h3>
        {title}
        {battery.serial && <span className="health-serial">{getDisplaySerial(battery.serial)}</span>}
        <HealthBadge level={battery.level} />
      </h3>
      {battery.findings.length > 0 && (
        <ul className="health-list">
          {battery.findings.map((finding, index) => (
            <li key={index}><HealthBadge level={finding.level} /> {findingText(finding, t, locale)}</li>
          ))}
        </ul>
      )}
      <dl className="detail-capsules">
        {figures.filter(([, value]) => value !== null).map(([label, value]) => (
          <div className="detail-capsule" key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      {balance ? <CellTable balance={balance} label={`${title} · ${t('flightDetails.cells')}`} /> : <p className="detail-empty">{t('health.noCells')}</p>}
    </article>
  );
}

function AlertList({ alerts }: { alerts: HealthAlert[] }) {
  return (
    <ul className="health-list health-alerts">
      {alerts.map((alert) => (
        <li key={`${alert.code} ${alert.message} ${alert.level}`}>
          <HealthBadge level={alert.level} /> {alert.message}{' '}
          <span className="health-serial">
            {[alert.code, formatDuration(alert.firstMs / 1000), alert.count > 1 ? `×${alert.count}` : ''].filter(Boolean).join(' · ')}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Condition of the batteries and aircraft in a flight. */
export function FlightHealthPanel({ health, retry }: FlightHealthState) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <section className="flight-detail-panel" aria-labelledby={id}>
      <header className="flight-detail-toolbar"><h2 id={id}>{t('health.title')}</h2></header>
      {health === undefined && <p className="detail-status" role="status">{t('flightDetails.loading')}</p>}
      {health === null && (
        <div role="alert" className="detail-error">
          {t('flightDetails.loadError')}{' '}
          <button type="button" onClick={retry}>{t('flightDetails.retry')}</button>
        </div>
      )}
      {health && (
        <div className="health-cards">
          {health.batteries.length > 0 && (
            <div className="health-batteries">
              {health.batteries.map((battery) => <BatteryCard key={battery.slot} battery={battery} />)}
            </div>
          )}
          {health.batteryAlerts.length > 0 && (
            <article className="health-card" aria-label={t('health.batteryAlerts')}>
              <h3>{t('health.batteryAlerts')}</h3>
              <AlertList alerts={health.batteryAlerts} />
            </article>
          )}
          <article className="health-card" aria-label={t('flightDetails.component_aircraft')}>
            <h3>{t('flightDetails.component_aircraft')}<HealthBadge level={health.aircraftLevel} /></h3>
            {health.aircraftAlerts.length > 0
              ? <AlertList alerts={health.aircraftAlerts} />
              : health.aircraftLevel && <p className="detail-status">{t('health.noAlerts')}</p>}
          </article>
        </div>
      )}
    </section>
  );
}
