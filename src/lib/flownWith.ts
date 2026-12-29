import { getFlightBatteries } from '@/lib/batteryPairs';
import { normalizeSerial } from '@/lib/utils';
import type { FlightDataResponse, FlightHealth } from '@/types';

export interface FlownPart {
  /** `aircraft`, `remoteController`, `battery1`, `camera1`, … */
  part: string;
  serial: string | null;
  model: string | null;
  firmware: string | null;
}

/** The parts a flight was flown with. Without `health`, firmware and the controller's model are missing. */
export function flownParts({ flight, details }: FlightDataResponse, health: FlightHealth | null | undefined): FlownPart[] {
  const batteries = health?.batteries.length ? health.batteries : getFlightBatteries(flight);
  const serials: Record<string, string | null | undefined> = {
    ...details?.serials,
    aircraft: details?.serials.aircraft || flight.droneSerial,
    remoteController: health ? health.controllerSerial : flight.rcSerial,
    ...Object.fromEntries(batteries.map(({ slot, serial }) => [`battery${slot}`, serial])),
  };
  const firmware = health?.firmware ?? {};
  const modelOf = (part: string) => {
    // Saved in place of a model when there is none, sometimes with more after it.
    if (part === 'aircraft') return /^(Unknown|Manual Entry)/.test(flight.droneModel ?? '') ? null : flight.droneModel;
    if (part === 'remoteController') return health?.software.controllerModel;
    return details?.equipmentNames?.[normalizeSerial(serials[part])];
  };
  return Array.from(new Set(['aircraft', 'remoteController', ...Object.keys(serials), ...Object.keys(firmware)]))
    .map((part) => ({
      part,
      serial: serials[part] || null,
      model: modelOf(part) || null,
      firmware: firmware[part] || null,
    }))
    .filter(({ part, serial, firmware: version }) => part === 'aircraft' || part === 'remoteController' || serial || version);
}
