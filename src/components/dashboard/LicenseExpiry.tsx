import { useTranslation } from 'react-i18next';
import { licenseState, type LicenseState } from '@/lib/pilotCurrency';
import { formatIsoDay } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { PilotCredentials } from '@/types';

const STYLE: Record<LicenseState, string> = {
  valid: '',
  soon: 'px-1.5 py-0.5 rounded font-medium bg-amber-500/15 text-amber-500',
  expired: 'px-1.5 py-0.5 rounded font-medium bg-red-500/15 text-red-500',
};

/** The expiry date, marked when it is near or past. The issue date is in the tooltip. */
export function LicenseExpiry({ credentials, now }: { credentials: PilotCredentials; now: Date }) {
  const { t } = useTranslation();
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);
  const state = licenseState(credentials, now);
  const day = (iso: string) => formatIsoDay(iso, dateLocale, appLanguage);
  const issued = credentials.issuedOn ? `${t('pilots.issuedOn')}: ${day(credentials.issuedOn)}` : undefined;
  if (!state || !credentials.expiresOn) return <span title={issued}>—</span>;
  const date = day(credentials.expiresOn);
  return <span className={STYLE[state]} title={issued}>{state === 'expired' ? `${t('pilots.expired')}: ${date}` : date}</span>;
}
