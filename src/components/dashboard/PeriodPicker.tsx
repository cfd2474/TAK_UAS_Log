import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { PERIOD_PRESETS, type PeriodPreset, type ReportPeriod } from '@/lib/reports/definition';
import { periodRange } from '@/lib/reports/period';
import { pilotInputClass } from './PilotForm';

const LABELS: Record<PeriodPreset | 'custom', string> = {
  thisMonth: 'reports.thisMonth', lastMonth: 'reports.lastMonth', last12Months: 'reports.last12Months',
  thisYear: 'reports.thisYear', lastYear: 'reports.lastYear', all: 'reports.allTime', custom: 'reports.customPeriod',
};

/** A ready-made period, or a first and last day. */
export function PeriodPicker({ period, onChange }: { period: ReportPeriod; onChange: (period: ReportPeriod) => void }) {
  const { t } = useTranslation();
  const id = useId();
  const choose = (preset: PeriodPreset | 'custom') => {
    if (preset !== 'custom') return onChange({ preset });
    // Start from the days shown now.
    const { from, to } = periodRange(period, new Date());
    onChange({ preset, from: from ?? '', to: to ?? '' });
  };
  return (
    <>
      <div className="w-44">
        <label htmlFor={id} className="block text-xs text-gray-400 mb-1">{t('reports.period')}</label>
        <select id={id} value={period.preset} onChange={(event) => choose(event.target.value as PeriodPreset | 'custom')} className={pilotInputClass}>
          {([...PERIOD_PRESETS, 'custom'] as const).map((preset) => <option key={preset} value={preset}>{t(LABELS[preset])}</option>)}
        </select>
      </div>
      {period.preset === 'custom' && (['from', 'to'] as const).map((side) => (
        <label key={side} className="block text-xs text-gray-400">
          <span className="block mb-1">{t(`reports.${side}`)}</span>
          <input
            type="date"
            className={pilotInputClass}
            value={period[side]}
            min={side === 'to' ? period.from || undefined : undefined}
            max={side === 'from' ? period.to || undefined : undefined}
            onChange={(event) => onChange({ ...period, [side]: event.target.value })}
          />
        </label>
      ))}
    </>
  );
}
