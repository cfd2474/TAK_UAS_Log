/** Alerts that someone chose to keep on their flights. */

import type { Dismissal, Flight, KeptAlert } from '@/types';

export type KeptItem = KeptAlert['items'][number];

export const isMarked = (flight: Flight) => (flight.keptAlerts?.length ?? 0) > 0;

/** The flight with a new dismissal, if it is to keep it. */
export function withKeptAlert(flight: Flight, { id, title, note, author, dismissedAt, targets, keepOnFlight }: Dismissal): Flight {
  const items = new Map(targets.filter(({ flightId }) => flightId === flight.id).map(({ type, serial }) => [`${type}:${serial}`, { type, serial }]));
  if (!keepOnFlight || items.size === 0) return flight;
  const alert = { id, title, note, author, keptAt: dismissedAt, items: Array.from(items.values()) };
  return { ...flight, keptAlerts: [alert, ...(flight.keptAlerts ?? [])] };
}

interface Names {
  getDroneDisplayName?: (serial: string, fallback: string) => string;
  getBatteryDisplayName?: (serial: string) => string;
  getDisplaySerial?: (serial: string) => string;
}

/** What the items of a kept alert are called on the page of their flight. */
export function itemName({ type, serial }: KeptItem, flight: Flight, names: Names): string {
  const own = type === 'aircraft' ? names.getDroneDisplayName?.(serial, flight.aircraftName || flight.droneModel || '')
    : type === 'battery' ? names.getBatteryDisplayName?.(serial) : '';
  return own || (names.getDisplaySerial?.(serial) ?? serial);
}

/** "Falcon 1: Compass interference – Took off next to a truck" */
export function keptAlertText({ items, title, note }: KeptAlert, nameOf: (item: KeptItem) => string): string {
  const names = Array.from(new Set(items.map(nameOf))).join(' + ');
  return [`${names}: ${title}`, note].filter(Boolean).join(' – ');
}
