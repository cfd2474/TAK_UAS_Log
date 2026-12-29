import { bridgeShortNullGaps } from '@/lib/telemetryGaps';
import type { TelemetryData } from '@/types';

export type SignalKind = 'rcSignal' | 'rcUplink' | 'rcDownlink';

/** Signal strength in percent. A log writes 0 when it has no reading; only gaps of a few seconds are filled. */
export function signalSeries(telemetry: TelemetryData, kind: SignalKind): (number | null)[] {
  return bridgeShortNullGaps((telemetry[kind] ?? []).map((value) => value || null), telemetry.time);
}

/** Both directions where the log tells them apart, otherwise the one value it has. */
export function signalKinds(telemetry: TelemetryData | undefined): SignalKind[] {
  if (!telemetry) return [];
  const has = (kind: SignalKind) => telemetry[kind]?.some((value) => value) ?? false;
  const directions = (['rcUplink', 'rcDownlink'] as const).filter(has);
  if (directions.length > 0) return directions;
  return has('rcSignal') ? ['rcSignal'] : [];
}
