import type { TFunction } from 'i18next';
import type { BatteryFinding } from '@/types';
import { fmtNum, formatDuration } from './utils';

/** What was found about a battery, in words. */
export function findingText(finding: BatteryFinding, t: TFunction, locale?: string): string {
  switch (finding.kind) {
    case 'cellSpread':
      return t('health.cellSpread', { value: fmtNum(finding.spreadMv, 0, locale) });
    case 'lowCell':
      return t('health.lowCell', { value: fmtNum(finding.lowestV, 2, locale) });
    case 'fault':
      return [
        // Logs may name faults this version does not know.
        t(`health.${finding.fault}`, { defaultValue: finding.fault }),
        finding.cell ? t('telemetry.cell', { n: finding.cell }) : '',
        formatDuration(finding.timestampMs / 1000),
      ].filter(Boolean).join(' · ');
  }
}
