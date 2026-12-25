import { useTranslation } from 'react-i18next';
import { getPairedBatteryDisplayName, type BatteryPairIndex } from '@/lib/batteryPairs';
import { useFlightStore } from '@/stores/flightStore';
import type { MaintainedType } from '@/types';
import { MaintenancePanel, type MaintainedRow } from './MaintenancePanel';

interface MaintenanceSectionProps {
  /** All equipment with a serial that is in use. */
  rows: MaintainedRow[];
  pairs: BatteryPairIndex;
  isLight: boolean;
}

/** Record maintenance, see its history and set when it is due. */
export function MaintenanceSection({ rows, pairs, isLight }: MaintenanceSectionProps) {
  const { t } = useTranslation();
  const getBatteryDisplayName = useFlightStore((state) => state.getBatteryDisplayName);

  const ofType = (type: MaintainedType) => rows.filter((row) => row.type === type);
  // One row per pair, named after both batteries.
  const batteries = Array.from(new Map(ofType('battery').map((row) => [row.members.join('|'), row])).values())
    .map((row) => (row.members.length > 1
      ? { ...row, name: getPairedBatteryDisplayName(row.members[0], pairs, getBatteryDisplayName) }
      : row));

  return (
    <div className={`card p-5 border ${isLight ? 'bg-white border-gray-200' : 'bg-drone-surface border-gray-700/50'}`}>
      <div className="flex items-center gap-2 mb-5">
        <MaintenanceIcon />
        <h3 className={`text-base font-semibold ${isLight ? 'text-gray-900' : 'text-white'}`}>{t('overview.maintenance')}</h3>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-6">
        <MaintenancePanel
          type="battery" title={t('overview.batteryMaintenance')} icon={<BatteryIcon />} rows={batteries} isLight={isLight}
          searchLabel={t('overview.searchBatteries')} emptyText={t('overview.noBatteryData')}
        />
        <MaintenancePanel
          type="aircraft" title={t('overview.aircraftMaintenance')} icon={<AircraftIcon />} rows={ofType('aircraft')} isLight={isLight}
          searchLabel={t('overview.searchAircraft')} emptyText={t('overview.noDroneData')}
        />
        <MaintenancePanel
          type="payload" title={t('equipment.payloadMaintenance')} icon={<PayloadIcon />} rows={ofType('payload')} isLight={isLight}
          searchLabel={t('equipment.searchPayloads')} emptyText={t('equipment.noPayloadData')}
        />
      </div>
    </div>
  );
}

function MaintenanceIcon() {
  return (
    <svg className="w-5 h-5 text-drone-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  );
}

function BatteryIcon() {
  return (
    <svg className="w-4 h-4 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <rect x="2" y="7" width="18" height="10" rx="2" strokeWidth={1.5} />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M22 10v4" />
      <rect x="5" y="10" width="5" height="4" fill="currentColor" stroke="none" rx="0.5" />
    </svg>
  );
}

function AircraftIcon() {
  return (
    <svg className="w-4 h-4 text-sky-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
    </svg>
  );
}

function PayloadIcon() {
  return (
    <svg className="w-4 h-4 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <rect x="3" y="7" width="18" height="12" rx="2" strokeWidth={1.5} />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 7l1.5-2.5h5L16 7" />
      <circle cx="12" cy="13" r="3" strokeWidth={1.5} />
    </svg>
  );
}
