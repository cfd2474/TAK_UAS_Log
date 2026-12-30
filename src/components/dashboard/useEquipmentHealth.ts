import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { healthAfterDecisions, loadMessageChoices, type AlertDecisions } from '@/lib/alertDecisions';
import * as api from '@/lib/api';
import { healthBySerial } from '@/lib/equipmentHealth';
import type { Flight } from '@/types';

/** Loads something now and whenever `flights` change; the latest request wins. */
function useLatest<T>(load: () => Promise<T>, flights: Flight[]) {
  // Null until the first answer.
  const [value, setValue] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const reload = useCallback(async () => {
    const request = ++latest.current;
    try {
      const result = await load();
      if (request !== latest.current) return;
      setValue(result);
      setFailed(false);
    } catch (error) {
      if (request !== latest.current) return;
      console.warn('Failed to load equipment health:', error);
      setFailed(true);
    }
  }, [load]);
  useEffect(() => { void reload(); }, [reload, flights]);
  return { value, failed, reload };
}

async function loadDecisions(): Promise<AlertDecisions> {
  const [dismissals, choices] = await Promise.all([api.listDismissals(), loadMessageChoices()]);
  return { dismissals, choices };
}

/** Health of all equipment by serial, and which findings no longer count. */
export function useEquipmentHealth(flights: Flight[]) {
  const { value: records, failed: recordsFailed, reload: reloadRecords } = useLatest(api.getEquipmentHealth, flights);
  const { value: decisions, failed: decisionsFailed, reload: reloadDecisions } = useLatest(loadDecisions, flights);
  useEffect(() => api.onFleetChanged(() => void reloadDecisions()), [reloadDecisions]);
  const reload = useCallback(async () => {
    await Promise.all([reloadRecords(), reloadDecisions()]);
  }, [reloadRecords, reloadDecisions]);
  const health = useMemo(() => records && healthBySerial(records), [records]);
  const current = useMemo(() => health && decisions && healthAfterDecisions(health, decisions), [health, decisions]);
  return {
    /** Everything the flights recorded. */
    health,
    /** Without what was dismissed or gives no alerts. */
    current,
    decisions,
    failed: recordsFailed || decisionsFailed,
    reload,
  };
}
