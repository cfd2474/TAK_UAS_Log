const MAX_DISPLAY_JOIN_GAP_SECONDS = 5.0;

/**
 * Display-only interpolation for short missing runs.
 * This does not mutate source telemetry and is used only for the charts and the map.
 */
export function bridgeShortNullGaps(
  values: (number | null)[],
  time: number[],
  maxGapSeconds = MAX_DISPLAY_JOIN_GAP_SECONDS
): (number | null)[] {
  if (values.length === 0 || values.length !== time.length) {
    return [...values];
  }

  const bridged = [...values];
  let i = 0;
  while (i < bridged.length) {
    if (typeof bridged[i] === 'number' && Number.isFinite(bridged[i])) {
      i += 1;
      continue;
    }

    const gapStart = i;
    while (i < bridged.length && (bridged[i] === null || !Number.isFinite(bridged[i] as number))) {
      i += 1;
    }
    const gapEnd = i - 1;
    const leftIdx = gapStart - 1;
    const rightIdx = i;

    if (leftIdx < 0 || rightIdx >= bridged.length) {
      continue;
    }

    const leftVal = bridged[leftIdx];
    const rightVal = bridged[rightIdx];
    const leftTime = time[leftIdx];
    const rightTime = time[rightIdx];

    if (
      typeof leftVal !== 'number' ||
      !Number.isFinite(leftVal) ||
      typeof rightVal !== 'number' ||
      !Number.isFinite(rightVal) ||
      !Number.isFinite(leftTime) ||
      !Number.isFinite(rightTime) ||
      rightTime <= leftTime ||
      (rightTime - leftTime) > maxGapSeconds
    ) {
      continue;
    }

    const span = rightTime - leftTime;
    for (let j = gapStart; j <= gapEnd; j += 1) {
      const t = time[j];
      if (!Number.isFinite(t)) continue;
      const ratio = (t - leftTime) / span;
      bridged[j] = leftVal + (rightVal - leftVal) * ratio;
    }
  }

  return bridged;
}
