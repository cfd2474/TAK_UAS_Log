import type { TFunction } from 'i18next';
import { fmtNum, formatDistance, isImperialSpeedUnit, speedMultiplierFromMs, speedUnitLabel, type SpeedUnit, type UnitSystem } from '@/lib/utils';
import type { Metar } from '@/types';

const MS_PER_KNOT = 0.514444;
const KM_PER_MILE = 1.609344;
const SKY = ['FEW', 'SCT', 'BKN', 'OVC', 'VV'];

export interface MetarUnits {
  temperature: UnitSystem;
  /** Also decides the units of pressure, visibility and distance, as for estimates. */
  speed: SpeedUnit;
}

export interface MetarTexts {
  temperature: string;
  dewPoint: string;
  humidity: string;
  wind: string;
  gusts: string;
  direction: string;
  visibility: string;
  clouds: string;
  pressure: string;
  /** Flight category and weather codes; empty when neither is reported. */
  condition: string;
  /** Station, distance and time from takeoff. */
  origin: string;
}

/** Relative humidity in percent, by the Magnus formula. */
function humidity(temperatureC: number, dewPointC: number): number {
  const saturation = (celsius: number) => Math.exp((17.625 * celsius) / (243.04 + celsius));
  return Math.min(100, Math.round((100 * saturation(dewPointC)) / saturation(temperatureC)));
}

export function degToCardinal(deg: number): string {
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return dirs[Math.round(deg / 22.5) % 16];
}

/** A report in words and in the user's units. */
export function metarTexts(metar: Metar, takeoff: string, units: MetarUnits, t: TFunction, locale?: string): MetarTexts {
  const imperial = isImperialSpeedUnit(units.speed);
  const show = (value: number | null, format: (value: number) => string) => (value === null ? t('weather.noData') : format(value));
  const temperature = (celsius: number) => (units.temperature === 'imperial'
    ? `${fmtNum((celsius * 9) / 5 + 32, 1, locale)}\u00B0F`
    : `${fmtNum(celsius, 1, locale)}\u00B0C`);
  const speed = (knots: number) =>
    `${fmtNum(knots * MS_PER_KNOT * speedMultiplierFromMs(units.speed), 1, locale)} ${speedUnitLabel(units.speed)}`;
  const visibility = (miles: number) => {
    const distance = imperial ? miles : miles * KM_PER_MILE;
    return `${fmtNum(distance, distance < 5 ? 1 : 0, locale)}${metar.visibilityOrMore ? '+' : ''} ${imperial ? 'mi' : 'km'}`;
  };
  const direction = () => {
    if (metar.windSpeedKt === 0) return t('weather.calm');
    if (metar.windVariable) return t('weather.variable');
    return show(metar.windDirectionDeg, (deg) => `${deg}\u00B0 ${degToCardinal(deg)}`);
  };
  const clouds = () => {
    if (metar.clouds.length) {
      // Heights above the station are always reported in feet.
      return metar.clouds.map(({ cover, baseFt }) => [
        SKY.includes(cover) ? t(`weather.${cover}`) : cover, baseFt === null ? '' : `${fmtNum(baseFt, 0, locale)} ft`,
      ].filter(Boolean).join(' ')).join(', ');
    }
    // The category is only known when the sky was reported.
    return t(metar.flightCategory ? 'weather.CLR' : 'weather.noData');
  };
  const minutes = Math.round((Date.parse(metar.observedAt) - Date.parse(takeoff)) / 60_000);
  const { temperatureC, dewPointC } = metar;

  return {
    temperature: show(temperatureC, temperature),
    dewPoint: show(dewPointC, temperature),
    humidity: temperatureC === null || dewPointC === null ? t('weather.noData') : `${humidity(temperatureC, dewPointC)}%`,
    wind: show(metar.windSpeedKt, speed),
    gusts: metar.windGustKt === null ? t('weather.noGusts') : speed(metar.windGustKt),
    direction: direction(),
    visibility: show(metar.visibilityMiles, visibility),
    clouds: clouds(),
    pressure: show(metar.pressureHpa, (hPa) => (imperial ? `${fmtNum(hPa * 0.02953, 2, locale)} inHg` : `${fmtNum(hPa, 0, locale)} hPa`)),
    condition: [metar.flightCategory, metar.weather].filter(Boolean).join(' · '),
    origin: [
      [metar.station, metar.name].filter(Boolean).join(' '),
      t('weather.away', { distance: formatDistance(metar.distanceM, imperial ? 'imperial' : 'metric', locale) }),
      minutes === 0 ? t('weather.atTakeoff') : t(minutes < 0 ? 'weather.before' : 'weather.after', { n: Math.abs(minutes) }),
    ].join(' · '),
  };
}
