/** Turn from one heading to another in degrees, by the shorter way: positive is clockwise (right). */
export function headingDifference(from: number, to: number): number {
  const turn = (((to - from) % 360) + 360) % 360;
  return turn > 180 ? turn - 360 : turn;
}

/** Heading between two readings. Logs use 0 to 360 or -180 to 180 degrees; the result keeps their range. */
export function interpolateHeading(from: number | null, to: number | null, fraction: number): number | null {
  if (from === null || to === null) return from ?? to;
  const heading = from + headingDifference(from, to) * fraction;
  if (from > 180 || to > 180) return (heading + 360) % 360;
  return headingDifference(0, heading);
}

/** Some logs fill in zeros when the gimbal reports nothing. */
export function hasReadings(values: (number | null)[] | undefined): boolean {
  return values?.some(value => !!value) ?? false;
}
