import { useTranslation } from 'react-i18next';
import { expiryState, type ExpiryState } from '@/lib/pilotCurrency';
import { formatIsoDay } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';

const STYLE: Record<ExpiryState, string> = {
  valid: '',
  soon: 'px-1.5 py-0.5 rounded font-medium bg-amber-500/15 text-amber-500',
  expired: 'px-1.5 py-0.5 rounded font-medium bg-red-500/15 text-red-500',
};

interface ExpiryDateProps {
  /** Both "YYYY-MM-DD". */
  expiresOn: string | null;
  issuedOn?: string | null;
  now: Date;
}

/** The expiry date, marked when it is near or past. The issue date is in the tooltip. */
export function ExpiryDate({ expiresOn, issuedOn, now }: ExpiryDateProps) {
  const { t } = useTranslation();
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);
  const state = expiryState(expiresOn, now);
  const day = (iso: string) => formatIsoDay(iso, dateLocale, appLanguage);
  const issued = issuedOn ? `${t('pilots.issuedOn')}: ${day(issuedOn)}` : undefined;
  if (!state || !expiresOn) return <span title={issued}>—</span>;
  const date = day(expiresOn);
  return <span className={STYLE[state]} title={issued}>{state === 'expired' ? `${t('pilots.expired')}: ${date}` : date}</span>;
}
