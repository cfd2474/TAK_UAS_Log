import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as api from '@/lib/api';
import { healthBySerial } from '@/lib/equipmentHealth';
import type { Flight, FlightHealth } from '@/types';

/** Health of all equipment by serial; loads again whenever the flights change. */
export function useEquipmentHealth(flights: Flight[]) {
  // Null until the first answer.
  const [records, setRecords] = useState<FlightHealth[] | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  const reload = useCallback(async () => {
    const request = ++latest.current;
    try {
      const result = await api.getEquipmentHealth();
      if (request !== latest.current) return;
      setRecords(result);
      setFailed(false);
    } catch (error) {
      if (request !== latest.current) return;
      console.warn('Failed to load equipment health:', error);
      setFailed(true);
    }
  }, []);
  useEffect(() => { void reload(); }, [reload, flights]);
  const health = useMemo(() => records && healthBySerial(records), [records]);
  return { health, failed, reload };
}
