import type { Defect, DefectSeverity, DefectStage, DefectUpdate, EquipmentType, Flight } from '@/types';

export const DEFECT_STAGES: DefectStage[] = ['reported', 'inRepair', 'testFlight', 'closed'];
/** From least to most serious. */
export const DEFECT_SEVERITIES: DefectSeverity[] = ['minor', 'major', 'grounded'];

/** How things stand now. */
export const currentState = (defect: Defect) => defect.events[defect.events.length - 1];
export const isClosed = (defect: Defect) => currentState(defect).stage === 'closed';

export const equipmentKey = ({ type, serial }: { type: EquipmentType; serial: string }) => `${type}:${serial}`;

export interface OpenDefects {
  count: number;
  /** At least one of them says the item must not fly. */
  grounded: boolean;
}

/** Open defects of each item that has any. */
export function openDefects(defects: Defect[]): Map<string, OpenDefects> {
  const open = new Map<string, OpenDefects>();
  for (const defect of defects) {
    if (isClosed(defect)) continue;
    const before = open.get(equipmentKey(defect));
    open.set(equipmentKey(defect), {
      count: (before?.count ?? 0) + 1,
      grounded: (before?.grounded ?? false) || currentState(defect).severity === 'grounded',
    });
  }
  return open;
}

/** Whether saving `update` would add anything to the history. */
export function saysSomethingNew(defect: Defect, update: DefectUpdate): boolean {
  const { stage, severity } = currentState(defect);
  return update.note.trim() !== '' || update.stage !== stage || update.severity !== severity;
}

/** Pilots of these flights, to choose from while typing who wrote an entry. */
export function knownAuthors(flights: Flight[]): string[] {
  const names = flights.map((flight) => flight.pilot?.name ?? '').filter(Boolean);
  return Array.from(new Set(names)).sort((a, b) => a.localeCompare(b));
}
