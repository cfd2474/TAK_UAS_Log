import { useTranslation } from 'react-i18next';
import { getFlightBatterySerials, getPairedBatteryDisplayName, useBatteryPairIndex } from '@/lib/batteryPairs';
import { flownParts, type FlownPart } from '@/lib/flownWith';
import { formatFlightDateTime } from '@/lib/flightTime';
import { isDecommissioned } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { FlightDataResponse, FlightHealth, Place } from '@/types';
import { FlightKeptAlerts } from './FlightKeptAlerts';
import { FlightName } from './FlightName';
import { FlightTags } from './FlightTags';

interface FlightTitleCardProps {
  data: FlightDataResponse;
  /** Loads after the flight; adds firmware, the controller's model and the app. */
  health: FlightHealth | null | undefined;
}

/** Heading of the flight page: name, place, start, and what the flight was flown with. */
export function FlightTitleCard({ data, health }: FlightTitleCardProps) {
  const { t } = useTranslation();
  const { locale, dateLocale, appLanguage, timeFormat, getBatteryDisplayName, getDroneDisplayName, getDisplaySerial } = useFlightStore();
  const batteryPairIndex = useBatteryPairIndex();
  const { flight, place } = data;
  const placeName = place && placeText(place);
  const software = health?.software;
  const app = [software?.app, software?.appVersion, software?.appBuild && `(${software.appBuild})`].filter(Boolean).join(' ');
  const hasOneBattery = getFlightBatterySerials(flight).length === 1;

  /** The name someone gave the part, if any. */
  const givenName = ({ part, serial }: FlownPart) => {
    if (part === 'aircraft') return getDroneDisplayName(serial ?? '', flight.aircraftName ?? '');
    if (!serial || !part.startsWith('battery')) return '';
    const name = hasOneBattery
      ? getPairedBatteryDisplayName(serial, batteryPairIndex, getBatteryDisplayName)
      : getBatteryDisplayName(serial);
    return name === getDisplaySerial(serial) ? '' : name;
  };
  const describe = (part: FlownPart) => {
    const serial = part.serial ? `${t('flightStats.sn')} ${getDisplaySerial(part.serial)}` : '';
    const [name, model] = Array.from(new Set([givenName(part), part.model].filter(Boolean)));
    return {
      title: name || serial || t('health.notRecorded'),
      details: [
        model,
        name && serial,
        part.firmware && `${t('flightDetails.firmware')}: ${part.firmware}`,
      ],
    };
  };

  return (
    <header className="mb-3 px-4 py-3 rounded-lg border border-gray-700 bg-drone-surface/50">
      <FlightName key={flight.id} flight={flight} />
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-300">
        {placeName && (
          <span className="inline-flex items-center gap-1.5" title={t('flightStats.placeNote')}>
            <svg className="w-4 h-4 shrink-0 text-drone-primary" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 21s7-6.2 7-11.5A7 7 0 005 9.5C5 14.8 12 21 12 21z" />
              <circle cx="12" cy="9.5" r="2.5" />
            </svg>
            {placeName}
          </span>
        )}
        <span>{formatFlightDateTime(flight, dateLocale, appLanguage, timeFormat !== '24h')}</span>
        <span className="text-xs text-gray-500">{flight.pointCount?.toLocaleString(locale) || 0} {t('flightStats.dataPoints')}</span>
      </div>
      <FlightKeptAlerts key={`kept-${flight.id}`} flight={flight} />
      <dl aria-label={t('health.flownWith')} className="mt-3 pt-3 border-t border-gray-700 grid gap-x-6 gap-y-3 grid-cols-2 lg:grid-cols-4">
        {flownParts(data, health).map((part) => (
          <Item key={part.part} label={t(`flightDetails.component_${part.part}`, { defaultValue: part.part })} {...describe(part)} />
        ))}
        {(app || software?.controllerSystem) && (
          <Item label={t('health.app')} title={app || t('health.notRecorded')} details={[software?.controllerSystem && `${t('health.system')}: ${software.controllerSystem}`]} />
        )}
      </dl>
      <div className="mt-3">
        <FlightTags key={flight.id} flight={flight} />
      </div>
    </header>
  );
}

function placeText({ city, region, country }: Place): string {
  // "Denver, Colorado" needs no country; elsewhere a region alone says little to most people.
  const parts = country === 'United States' && region ? [city, region] : [city, region, country];
  return Array.from(new Set(parts.filter(Boolean))).join(', ');
}

interface ItemProps {
  label: string;
  title: string;
  details: (string | null | undefined)[];
}

function Item({ label, title, details }: ItemProps) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd>
        <p className={`text-sm font-medium break-words ${isDecommissioned(title) ? 'text-gray-400' : 'text-white'}`}>{title}</p>
        {details.filter(Boolean).map((line, index) => (
          <p key={index} className="text-xs text-gray-400 break-words">{line}</p>
        ))}
      </dd>
    </div>
  );
}
