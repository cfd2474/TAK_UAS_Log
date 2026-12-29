import { useTranslation } from 'react-i18next';
import type { OpenDefects } from '@/lib/defects';
import type { DefectSeverity } from '@/types';

const STYLE: Record<DefectSeverity, string> = {
  minor: 'bg-gray-500/15 text-gray-400',
  major: 'bg-amber-500/15 text-amber-500',
  grounded: 'bg-red-500/15 text-red-500',
};
const badgeClass = 'px-1.5 py-0.5 rounded font-medium whitespace-nowrap';

export function SeverityBadge({ severity, closed = false }: { severity: DefectSeverity; closed?: boolean }) {
  const { t } = useTranslation();
  return <span className={`${badgeClass} ${closed ? STYLE.minor : STYLE[severity]}`}>{t(`defects.${severity}`)}</span>;
}

/** Next to an item's name: it has open defects, or must not fly. */
export function OpenDefectsBadge({ open }: { open: OpenDefects }) {
  const { t } = useTranslation();
  const count = t('defects.openCount', { n: open.count });
  return open.grounded
    ? <span className={`${badgeClass} ${STYLE.grounded}`} title={count}>{t('defects.grounded')}</span>
    : <span className={`${badgeClass} ${STYLE.major}`}>{count}</span>;
}
