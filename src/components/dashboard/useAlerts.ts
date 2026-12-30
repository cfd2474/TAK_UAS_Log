import { useCallback, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { defectAlerts, healthAlerts, licenseAlerts, maintenanceAlerts, registrationAlerts, type Alert, type AlertWording } from '@/lib/alerts';
import { onFleetChanged } from '@/lib/api';
import { formatIsoDay } from '@/lib/utils';
import { useFlightStore } from '@/stores/flightStore';
import type { Flight } from '@/types';
import { useDefects } from './useDefects';
import { useEquipmentHealth } from './useEquipmentHealth';
import { useEquipmentRows } from './useEquipmentRows';
import { usePilotList } from './usePilotList';

/** Everything in the profile that needs attention. Follows changes made anywhere in the app. */
export function useAlerts(flights: Flight[]) {
  const { t } = useTranslation();
  const locale = useFlightStore((state) => state.locale);
  const dateLocale = useFlightStore((state) => state.dateLocale);
  const appLanguage = useFlightStore((state) => state.appLanguage);
  const hideSerialNumbers = useFlightStore((state) => state.hideSerialNumbers);
  const displaySerial = useFlightStore((state) => state.getDisplaySerial);
  const logsStatus = useFlightStore((state) => state.maintenanceLogsStatus);
  const reloadLogs = useFlightStore((state) => state.loadMaintenanceLogs);

  // Health covers every flight and is slow to load, so editing a flight's notes or tags must not repeat it.
  const flightIds = flights.map(({ id }) => id).join();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const importedFlights = useMemo(() => flights, [flightIds]);
  const { rows, items, failed: equipmentFailed, reload: reloadEquipment } = useEquipmentRows(flights);
  const { current: health, decisions, failed: healthFailed, reload: reloadHealth } = useEquipmentHealth(importedFlights);
  const { defects, failed: defectsFailed, reload: reloadDefects } = useDefects(flights);
  const { pilots, failed: pilotsFailed, reload: reloadPilots } = usePilotList(flights);

  const reloadLists = useCallback(async () => {
    await Promise.all([reloadEquipment(), reloadDefects(), reloadPilots()]);
  }, [reloadEquipment, reloadDefects, reloadPilots]);
  useEffect(() => onFleetChanged(() => void reloadLists()), [reloadLists]);
  const reload = useCallback(async () => {
    await Promise.all([reloadLists(), reloadHealth(), reloadLogs()]);
  }, [reloadLists, reloadHealth, reloadLogs]);

  const loaded = (items || equipmentFailed) && (health || healthFailed) && (defects || defectsFailed)
    && (pilots || pilotsFailed) && logsStatus !== 'loading';
  const alerts = useMemo<Alert[] | null>(() => {
    if (!loaded) return null;
    const wording: AlertWording = {
      t, locale, displaySerial, formatDay: (day) => formatIsoDay(day, dateLocale, appLanguage),
    };
    return [
      ...defectAlerts(defects ?? [], rows, wording),
      // Without its history, all maintenance would look due.
      ...(logsStatus === 'ready' ? maintenanceAlerts(rows, wording) : []),
      ...(health ? healthAlerts(rows, health, wording) : []),
      ...registrationAlerts(rows, new Date(), wording),
      ...licenseAlerts(pilots ?? [], new Date(), wording),
    ];
  // displaySerial reads hideSerialNumbers.
  }, [loaded, defects, rows, logsStatus, health, pilots, t, locale, displaySerial, hideSerialNumbers, dateLocale, appLanguage]);

  return {
    /** Null until everything has loaded. */
    alerts,
    /** What was dismissed or gives no alerts; null until loaded. */
    decisions,
    rows,
    defects,
    /** Some alerts may be missing. */
    failed: equipmentFailed || healthFailed || defectsFailed || pilotsFailed || logsStatus === 'error',
    reload,
  };
}
