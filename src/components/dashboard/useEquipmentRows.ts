import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as api from '@/lib/api';
import { useBatteryPairIndex } from '@/lib/batteryPairs';
import { equipmentRows, type EquipmentRow, type NamedEquipmentRow } from '@/lib/equipment';
import { latestResets } from '@/lib/maintenance';
import { useFlightStore } from '@/stores/flightStore';
import type { Equipment, EquipmentType, Flight } from '@/types';

/** The profile's equipment list; reloads whenever the flights change. */
function useEquipment(flights: Flight[]) {
  const [items, setItems] = useState<Equipment[] | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    try {
      setItems(await api.listEquipment());
      setFailed(false);
    } catch (error) {
      console.warn('Failed to load equipment:', error);
      setFailed(true);
    }
  }, []);
  useEffect(() => { void reload(); }, [reload, flights]);
  return { items, failed, reload };
}

/** The profile's equipment with its use, maintenance and the name to show for it. */
export function useEquipmentRows(flights: Flight[]) {
  const { t } = useTranslation();
  const hideSerialNumbers = useFlightStore((state) => state.hideSerialNumbers);
  const getDisplaySerial = useFlightStore((state) => state.getDisplaySerial);
  const thresholds = useFlightStore((state) => state.maintenanceThresholds);
  const services = useFlightStore((state) => state.maintenanceServices);
  const legacyResets = useFlightStore((state) => state.legacyMaintenanceResets);
  const logs = useFlightStore((state) => state.maintenanceLogs);
  const pairs = useBatteryPairIndex();
  const { items, failed, reload } = useEquipment(flights);

  const componentLabel = useCallback((component: string | null | undefined) => {
    if (!component) return '';
    if (component === 'camera' || component === 'gimbal') return t(`equipment.${component}`);
    return component.toUpperCase();
  }, [t]);
  const resets = useMemo(() => latestResets(legacyResets, logs), [legacyResets, logs]);
  const rows = useMemo<NamedEquipmentRow[]>(() => {
    const serialOf = (row: EquipmentRow) => (row.item ? getDisplaySerial(row.item.serial) : '');
    const fallback: Record<EquipmentType, (row: EquipmentRow) => string> = {
      aircraft: (row) => row.aircraftName || row.model || serialOf(row),
      battery: serialOf,
      payload: (row) => row.model || componentLabel(row.item?.component) || serialOf(row),
      controller: (row) => row.model || serialOf(row),
    };
    return equipmentRows(items ?? [], flights, resets, thresholds, services, pairs)
      .map((row) => ({ ...row, name: row.item?.name || fallback[row.type](row) || '—' }));
  // getDisplaySerial reads hideSerialNumbers.
  }, [items, flights, resets, thresholds, services, pairs, getDisplaySerial, hideSerialNumbers, componentLabel]);

  return { rows, items, failed, reload, pairs, componentLabel };
}
