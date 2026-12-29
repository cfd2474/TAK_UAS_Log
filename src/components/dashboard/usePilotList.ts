import { useCallback, useEffect, useState } from 'react';
import * as api from '@/lib/api';
import type { Flight, PilotListEntry } from '@/types';

/** The profile's pilot list; loads again whenever the flights change, because they bring new pilots. */
export function usePilotList(flights: Flight[]) {
  // Null until the first answer.
  const [pilots, setPilots] = useState<PilotListEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    try {
      setPilots(await api.listPilots());
      setFailed(false);
    } catch (error) {
      console.warn('Failed to load pilots:', error);
      setFailed(true);
    }
  }, []);
  useEffect(() => { void reload(); }, [reload, flights]);
  return { pilots, failed, reload };
}
