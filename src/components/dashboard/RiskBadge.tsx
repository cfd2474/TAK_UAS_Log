import { useTranslation } from 'react-i18next';
import { RISK_LEVEL_LABEL } from '@/lib/risk';
import type { RiskLevel } from '@/types';

const STYLE: Record<RiskLevel, string> = {
  low: 'bg-green-500/15 text-green-500',
  medium: 'bg-amber-500/15 text-amber-500',
  high: 'bg-red-500/15 text-red-500',
};

export function RiskBadge({ level }: { level: RiskLevel }) {
  const { t } = useTranslation();
  return <span className={`px-1.5 py-0.5 rounded text-xs font-medium whitespace-nowrap ${STYLE[level]}`}>{t(RISK_LEVEL_LABEL[level])}</span>;
}
