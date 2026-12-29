import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FiShield } from 'react-icons/fi';
import { loadRiskLimits, MAX_RISK_SCORE, readScore, saveRiskLimits } from '@/lib/risk';
import './mcp-settings.css';

/** From which FRAT scores on a flight counts as medium and high risk. Render with the profile as key. */
export function RiskLimitSettings() {
  const { t } = useTranslation();
  // Null until loaded, so nothing is overwritten by accident.
  const [draft, setDraft] = useState<{ medium: string; high: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    loadRiskLimits().then(
      (limits) => { if (active) setDraft({ medium: String(limits?.medium ?? ''), high: String(limits?.high ?? '') }); },
      () => { if (active) setError(t('risk.limitsLoadFailed')); },
    );
    return () => { active = false; };
  }, [t]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft || busy) return;
    const [medium, high] = [readScore(draft.medium), readScore(draft.high)];
    const isBlank = !draft.medium.trim() && !draft.high.trim();
    if (!isBlank && (!medium || !high || medium >= high)) {
      setError(t('risk.limitsInvalid', { max: MAX_RISK_SCORE }));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await saveRiskLimits(medium && high ? { medium, high } : null);
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
    setBusy(false);
  };
  const field = (key: 'medium' | 'high') => (
    <div style={{ flex: 1, minWidth: 0 }}>
      <label htmlFor={`risk-${key}`}>{t(`risk.${key}From`)}</label>
      <input
        id={`risk-${key}`}
        inputMode="numeric"
        maxLength={4}
        autoComplete="off"
        disabled={!draft || busy}
        value={draft?.[key] ?? ''}
        onChange={(e) => {
          const { value } = e.target;
          setSaved(false);
          setError('');
          setDraft((current) => current && { ...current, [key]: value });
        }}
      />
    </div>
  );
  return (
    <section className="mcp-settings" aria-labelledby="risk-limits-heading" aria-busy={busy}>
      <div className="mcp-heading">
        <h3 id="risk-limits-heading"><FiShield aria-hidden="true" />{t('risk.limitsTitle')}</h3>
      </div>
      <p>{t('risk.limitsNote')}</p>
      <form onSubmit={(event) => void save(event)} style={{ display: 'flex', alignItems: 'flex-end', gap: 8, marginTop: 10 }}>
        {field('medium')}
        {field('high')}
        <button type="submit" className="mcp-primary" disabled={!draft || busy}>{t('flightList.save')}</button>
      </form>
      {saved && <p role="status" className="mcp-help">{t('risk.limitsSaved')}</p>}
      {error && <p className="mcp-error" role="alert">{error}</p>}
    </section>
  );
}
