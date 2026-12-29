import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from '@/lib/api';
import type { Defect, Flight } from '@/types';

/** The profile's defects; loads again whenever the flights change. */
export function useDefects(flights: Flight[]) {
  // Null until the first answer.
  const [defects, setDefects] = useState<Defect[] | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const reload = useCallback(async () => {
    const request = ++latest.current;
    try {
      const result = await api.listDefects();
      if (request !== latest.current) return;
      setDefects(result);
      setFailed(false);
    } catch (error) {
      if (request !== latest.current) return;
      console.warn('Failed to load defects:', error);
      setFailed(true);
    }
  }, []);
  useEffect(() => { void reload(); }, [reload, flights]);
  return { defects, failed, reload };
}
