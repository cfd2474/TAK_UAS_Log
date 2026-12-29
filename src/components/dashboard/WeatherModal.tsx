/**
 * Weather modal - shows the airport report kept with the flight, or else
 * an estimate for the takeoff location & time.
 */

import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { createPortal } from 'react-dom';
import { degToCardinal, metarTexts, type MetarUnits } from '@/lib/metarText';
import { fetchFlightConditions, fetchReverseGeocodeLocation } from '@/lib/weather';
import type { FlightConditions, WeatherData } from '@/lib/weather';
import { formatFlightDateTime } from '@/lib/flightTime';
import type { SpeedUnit, UnitSystem } from '@/lib/utils';
import { fmtNum, isImperialSpeedUnit, speedMultiplierFromMs, speedUnitLabel } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { Metar } from '@/types';
import weatherIcon from '@/assets/weather-icon.svg';

interface WeatherModalProps {
  isOpen: boolean;
  onClose: () => void;
  flightId: number;
  lat: number;
  lon: number;
  /** ISO-8601 date-time string of flight start */
  startTime: string;
  /** Unit system for temperature display */
  temperatureUnit: UnitSystem;
  /** Unit system for wind speed / precipitation / pressure display */
  speedUnit: SpeedUnit;
}

export function WeatherModal({ isOpen, onClose, flightId, lat, lon, startTime, temperatureUnit, speedUnit }: WeatherModalProps) {
  const { t } = useTranslation();
  const [conditions, setConditions] = useState<FlightConditions | null>(null);
  const [locationLabel, setLocationLabel] = useState<string | null>(null);
  const [locationLoading, setLocationLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    setError(null);
    setConditions(null);
    setLocationLabel(null);
    setLocationLoading(true);

    fetchFlightConditions(flightId, lat, lon, startTime)
      .then(setConditions)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setLoading(false));

    fetchReverseGeocodeLocation(lat, lon, useFlightStore.getState().locale, 'detailed')
      .then(setLocationLabel)
      .catch(() => setLocationLabel(null))
      .finally(() => setLocationLoading(false));
  }, [isOpen, flightId, lat, lon, startTime]);

  // Lock body scroll and hide all nested scrollbars while open
  useEffect(() => {
    if (!isOpen) return;
    const prevBody = document.body.style.overflow;
    const prevHtml = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    document.body.classList.add('modal-open');
    return () => {
      document.body.style.overflow = prevBody;
      document.documentElement.style.overflow = prevHtml;
      document.body.classList.remove('modal-open');
    };
  }, [isOpen]);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex flex-col items-center p-4 overflow-y-auto mobile-safe-container">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      {/* Modal */}
      <div className="relative bg-drone-secondary rounded-xl border border-gray-700 shadow-2xl w-full max-w-sm mx-4 overflow-hidden modal-mobile-max flex flex-col my-auto">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between p-4 border-b border-gray-700">
          <div className="flex items-center gap-2">
            <img src={weatherIcon} alt="Weather" className="w-5 h-5" />
            <h2 className="text-lg font-semibold text-white">{t('weather.title')}</h2>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 p-5 min-h-0 overflow-y-auto">
          {loading && (
            <div className="flex flex-col items-center justify-center py-10">
              <svg className="w-8 h-8 text-drone-primary animate-spin" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" className="opacity-25" />
                <path d="M4 12a8 8 0 018-8" stroke="currentColor" strokeWidth="3" strokeLinecap="round" className="opacity-75" />
              </svg>
              <p className="mt-3 text-sm text-gray-400">{t('weather.fetching')}</p>
            </div>
          )}

          {error && (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <ErrorIcon className="w-8 h-8 text-red-400 mb-3" />
              <p className="text-sm text-red-400">{error}</p>
            </div>
          )}

          {conditions && !loading && !error && (() => {
            const { locale, dateLocale, appLanguage, timeFormat } = useFlightStore.getState();
            const localTime = (time: string) =>
              formatFlightDateTime({ startTime: time, homeLat: lat, homeLon: lon }, dateLocale, appLanguage, timeFormat !== '24h');
            const place = (
              <PlaceBox label={t('weather.location')}>
                {locationLoading
                  ? t('weather.locationFetching')
                  : (locationLabel ?? `${fmtNum(lat, 4, locale)}, ${fmtNum(lon, 4, locale)}`)}
              </PlaceBox>
            );
            const { metar, estimate } = conditions;
            return (
              <>
                {metar
                  ? <StationReport metar={metar} takeoff={startTime} units={{ temperature: temperatureUnit, speed: speedUnit }} locale={locale} localTime={localTime} place={place} />
                  : <Estimate weather={estimate} pending={conditions.pending} temperatureUnit={temperatureUnit} speedUnit={speedUnit} locale={locale} localTime={localTime} place={place} />}
                <p className="text-[10px] text-gray-600 text-center mt-4">
                  {t(metar ? 'weather.metarAttribution' : 'weather.attribution')}
                </p>
                <p className="text-[10px] text-gray-600 text-center mt-1">
                  {t('weather.locationAttribution')}
                </p>
              </>
            );
          })()}
        </div>
      </div>
    </div>,
    document.body
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

interface DetailsProps {
  locale: string;
  /** A UTC time as the clock at the takeoff point showed it. */
  localTime: (time: string) => string;
  place: React.ReactNode;
}

/** The airport report kept with the flight. */
function StationReport({ metar, takeoff, units, locale, localTime, place }: DetailsProps & { metar: Metar; takeoff: string; units: MetarUnits }) {
  const { t } = useTranslation();
  const texts = metarTexts(metar, takeoff, units, t, locale);
  return (
    <>
      <TimeBox label={t('weather.metar')} time={metar.observedAt} localTime={localTime}>
        <p className="text-xs text-gray-400">{texts.origin}</p>
      </TimeBox>
      <Summary temperature={texts.temperature} condition={texts.condition || t('weather.noData')} />
      {place}
      <div className="grid grid-cols-2 gap-3">
        <WeatherStat icon={<WindIcon className="w-5 h-5 text-drone-primary" />} label={t('weather.windSpeed')} value={texts.wind} />
        <WeatherStat icon={<WindSockIcon className="w-5 h-5 text-teal-400" />} label={t('weather.windGusts')} value={texts.gusts} />
        <WeatherStat icon={<CompassIcon className="w-5 h-5 text-emerald-400" />} label={t('weather.windDirection')} value={texts.direction} />
        <WeatherStat icon={<EyeIcon className="w-5 h-5 text-indigo-400" />} label={t('weather.visibility')} value={texts.visibility} />
        <div className="col-span-2">
          <WeatherStat icon={<CloudIcon className="w-5 h-5 text-gray-400" />} label={t('weather.clouds')} value={texts.clouds} wrap />
        </div>
        <WeatherStat icon={<ThermometerIcon className="w-5 h-5 text-orange-400" />} label={t('weather.dewPoint')} value={texts.dewPoint} />
        <WeatherStat icon={<DropletIcon className="w-5 h-5 text-blue-400" />} label={t('weather.humidity')} value={texts.humidity} />
        <div className="col-span-2">
          <WeatherStat icon={<GaugeIcon className="w-5 h-5 text-purple-400" />} label={t('weather.qnh')} value={texts.pressure} />
        </div>
      </div>
      <p className="mt-3 rounded-lg bg-drone-surface/40 border border-gray-700/50 px-3 py-2 font-mono text-xs text-gray-300 break-words">{metar.raw}</p>
    </>
  );
}

/** Calculated for the area by a weather model. */
function Estimate({ weather, pending, temperatureUnit, speedUnit, locale, localTime, place }: DetailsProps & {
  weather: WeatherData; pending: boolean; temperatureUnit: UnitSystem; speedUnit: SpeedUnit;
}) {
  const { t } = useTranslation();
  const isSpeedImperial = isImperialSpeedUnit(speedUnit);
  const show = (value: number | null, format: (value: number) => string) =>
    value === null ? t('weather.noData') : format(value);
  const fmtTemp = (c: number) =>
    temperatureUnit === 'imperial' ? `${fmtNum((c * 9) / 5 + 32, 1, locale)}\u00B0F` : `${fmtNum(c, 1, locale)}\u00B0C`;
  const fmtSpeed = (kmh: number) =>
    `${fmtNum((kmh / 3.6) * speedMultiplierFromMs(speedUnit), 1, locale)} ${speedUnitLabel(speedUnit)}`;
  const fmtPercent = (value: number) => `${value}%`;
  const fmtPrecip = (mm: number) =>
    isSpeedImperial ? `${fmtNum(mm * 0.03937, 2, locale)} in` : `${fmtNum(mm, 1, locale)} mm`;
  const fmtPressure = (hPa: number) =>
    isSpeedImperial ? `${fmtNum(hPa * 0.02953, 2, locale)} inHg` : `${fmtNum(hPa, 0, locale)} hPa`;
  return (
    <>
      <TimeBox label={t('weather.historic')} time={weather.time} localTime={localTime}>
        <p className="text-xs font-medium text-amber-500">{t('weather.estimated')}</p>
        {pending && <p className="text-xs text-gray-400">{t('weather.pending')}</p>}
      </TimeBox>
      <Summary temperature={show(weather.temperature, fmtTemp)} condition={weather.conditionLabel ?? t('weather.noData')} />
      {place}
      <div className="grid grid-cols-2 gap-3">
        <WeatherStat icon={<ThermometerIcon className="w-5 h-5 text-orange-400" />} label={t('weather.feelsLike')} value={show(weather.apparentTemperature, fmtTemp)} />
        <WeatherStat icon={<WindIcon className="w-5 h-5 text-drone-primary" />} label={t('weather.windSpeed')} value={show(weather.windSpeed, fmtSpeed)} />
        <WeatherStat icon={<WindSockIcon className="w-5 h-5 text-teal-400" />} label={t('weather.windGusts')} value={show(weather.windGusts, fmtSpeed)} />
        <WeatherStat icon={<DropletIcon className="w-5 h-5 text-blue-400" />} label={t('weather.humidity')} value={show(weather.humidity, fmtPercent)} />
        <WeatherStat icon={<CloudIcon className="w-5 h-5 text-gray-400" />} label={t('weather.cloudCover')} value={show(weather.cloudCover, fmtPercent)} />
        <WeatherStat icon={<RainIcon className="w-5 h-5 text-indigo-400" />} label={t('weather.precipitation')} value={show(weather.precipitation, fmtPrecip)} />
        <WeatherStat icon={<CompassIcon className="w-5 h-5 text-emerald-400" />} label={t('weather.windDirection')} value={show(weather.windDirection, (deg) => `${deg}\u00B0 ${degToCardinal(deg)}`)} />
        <WeatherStat icon={<GaugeIcon className="w-5 h-5 text-purple-400" />} label={t('weather.pressure')} value={show(weather.pressure, fmtPressure)} />
      </div>
    </>
  );
}

/** Which past time the values are for. */
function TimeBox({ label, time, localTime, children }: { label: string; time: string; localTime: (time: string) => string; children: React.ReactNode }) {
  return (
    <div className="mb-5 rounded-lg bg-drone-primary/10 border border-drone-primary/40 px-3 py-2.5">
      <div className="flex items-start gap-2.5">
        <HistoryIcon className="w-5 h-5 text-drone-primary mt-0.5 shrink-0" />
        <div className="min-w-0">
          <p className="text-xs text-gray-400">{label}</p>
          <p className="text-base font-semibold text-white"><time dateTime={time}>{localTime(time)}</time></p>
          {children}
        </div>
      </div>
    </div>
  );
}

function Summary({ temperature, condition }: { temperature: string; condition: string }) {
  return (
    <div className="text-center mb-5">
      <p className="text-3xl font-bold text-white">{temperature}</p>
      <p className="text-sm text-gray-400 mt-1">{condition}</p>
    </div>
  );
}

/** The reverse-geocoded home point. */
function PlaceBox({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-4 rounded-lg bg-drone-surface/40 border border-gray-700/50 px-3 py-2.5">
      <div className="flex items-start gap-2.5">
        <LocationPinIcon className="w-4 h-4 text-drone-primary mt-0.5 shrink-0" />
        <div className="min-w-0">
          <p className="text-xs text-gray-500">{label}</p>
          <p className="text-sm text-gray-200 leading-snug break-words">{children}</p>
        </div>
      </div>
    </div>
  );
}

function WeatherStat({ icon, label, value, wrap = false }: { icon: React.ReactNode; label: string; value: string; wrap?: boolean }) {
  return (
    <div className="flex items-center gap-3 rounded-lg bg-drone-surface/50 border border-gray-700/50 px-3 py-2.5">
      {icon}
      <div className="min-w-0">
        <p className="text-xs text-gray-500 truncate">{label}</p>
        <p className={`text-sm font-semibold text-white ${wrap ? 'break-words' : 'truncate'}`}>{value}</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Icons (inline SVGs, theme-responsive via className)
// ---------------------------------------------------------------------------

function ErrorIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
    </svg>
  );
}

function HistoryIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 12a9 9 0 109-9 9 9 0 00-7.5 4M4 3v4.5h4.5M12 7.5V12l3 2" />
    </svg>
  );
}

function EyeIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function ThermometerIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 9V3m0 6a3 3 0 100 6 3 3 0 000-6zm0 6v6" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0" />
    </svg>
  );
}

function WindIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 12h8.5a3.5 3.5 0 10-3.5-3.5M6 8h4.5a2.5 2.5 0 10-2.5-2.5M6 16h6.5a2.5 2.5 0 110 5H6" />
    </svg>
  );
}

function WindSockIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 3v18M3 6h13l-2 3 2 3H3" />
    </svg>
  );
}

function DropletIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 21.5c-3.5 0-6.5-2.8-6.5-6.5 0-4.5 6.5-12 6.5-12s6.5 7.5 6.5 12c0 3.7-3 6.5-6.5 6.5z" />
    </svg>
  );
}

function CloudIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15a4.5 4.5 0 004.5 4.5H18a3.75 3.75 0 001.332-7.257 3 3 0 00-3.758-3.848 5.25 5.25 0 00-10.233 2.33A4.502 4.502 0 002.25 15z" />
    </svg>
  );
}

function RainIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15a4.5 4.5 0 004.5 4.5H18a3.75 3.75 0 001.332-7.257 3 3 0 00-3.758-3.848 5.25 5.25 0 00-10.233 2.33A4.502 4.502 0 002.25 15z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 19v2m4-2v2m4-2v2" />
    </svg>
  );
}

function CompassIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="9" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M16.24 7.76l-2.12 6.36-6.36 2.12 2.12-6.36 6.36-2.12z" />
    </svg>
  );
}

function GaugeIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9 9 0 110-18 9 9 0 010 18z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 12l3.5-3.5" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
    </svg>
  );
}

function LocationPinIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 21s6-5.062 6-11a6 6 0 10-12 0c0 5.938 6 11 6 11z" />
      <circle cx="12" cy="10" r="2" />
    </svg>
  );
}
