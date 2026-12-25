import { useTranslation } from 'react-i18next';
import type { HealthLevel } from '@/types';
import './healthBadge.css';

/** Null means there is nothing to judge by. */
export function HealthBadge({ level }: { level: HealthLevel | null }) {
  const { t } = useTranslation();
  return <span className="health-badge" data-level={level ?? undefined}>{t(level ? `health.${level}` : 'health.noData')}</span>;
}
