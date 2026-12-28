/**
 * Places the map camera so that every given point is visible, also when the view is tilted.
 * Works with north at the top. Distances are flat metres, which is exact enough for a flight.
 */

/** Longitude, latitude and height in metres on the same scale as `groundElevation`. */
export type FitPoint = [lng: number, lat: number, elevation: number];

export interface FitOptions {
  /** Map size in pixels. */
  width: number;
  height: number;
  /** Space in pixels to keep free at each edge. */
  padding: { top: number; bottom: number; left: number; right: number };
  /** Tilt in degrees, 0 = seen from above. */
  pitch: number;
  /** Vertical field of view of the map in degrees. */
  fov: number;
  minZoom: number;
  maxZoom: number;
  /** Ground height at a place; the map turns around the ground in the middle of the view. */
  groundElevation: (lng: number, lat: number) => number;
}

export interface FittedCamera {
  longitude: number;
  latitude: number;
  zoom: number;
}

const METERS_PER_DEGREE = 111_319.49;
/** Metres per pixel at the equator at zoom 0 (512 pixel tiles). */
const METERS_PER_PIXEL = (METERS_PER_DEGREE * 360) / 512;
/** Lowest and highest ground on Earth in metres, with some room. */
const GROUND_RANGE: [number, number] = [-500, 9000];
/** At least this many pixels stay usable, however small the map is. */
const MIN_HALF_SPACE = 20;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

export function fitCamera(points: FitPoint[], options: FitOptions): FittedCamera | null {
  const { width, height, padding, minZoom, maxZoom, groundElevation } = options;
  if (points.length === 0 || width <= 0 || height <= 0) return null;

  const [originLng, originLat] = points[0];
  const cosLat = Math.max(0.01, Math.cos(toRadians(originLat)));
  const local = points.map(([lng, lat, z]) => ({
    x: (lng - originLng) * METERS_PER_DEGREE * cosLat,
    y: (lat - originLat) * METERS_PER_DEGREE,
    z,
  }));

  const sin = Math.sin(toRadians(options.pitch));
  const cos = Math.cos(toRadians(options.pitch));
  const distance = height / 2 / Math.tan(toRadians(options.fov) / 2);
  // Free space from the middle of the map to each edge, as a slope seen from the camera.
  const slope = (pixels: number) => Math.max(MIN_HALF_SPACE, pixels) / distance;
  const top = slope(height / 2 - padding.top);
  const bottom = slope(height / 2 - padding.bottom);
  const right = slope(width / 2 - padding.right);
  const left = slope(width / 2 - padding.left);

  const toLngLat = (x: number, y: number): [number, number] => [
    originLng + x / (METERS_PER_DEGREE * cosLat),
    originLat + y / METERS_PER_DEGREE,
  ];

  /** Leaves the same free space above and below the points; the tilt makes this differ from the middle in metres. */
  const balancedY = (range: number, ground: number, yMin: number, yMax: number): number => {
    let low = yMin;
    let high = yMax;
    for (let step = 0; step < 12; step++) {
      const y = (low + high) / 2;
      let highest = -Infinity;
      let lowest = Infinity;
      for (const point of local) {
        const up = point.z - ground;
        const rise = ((point.y - y) * cos + up * sin) / (range + (point.y - y) * sin - up * cos);
        highest = Math.max(highest, rise);
        lowest = Math.min(lowest, rise);
      }
      if (top - highest < lowest + bottom) low = y;
      else high = y;
    }
    return (low + high) / 2;
  };

  /** Middle of the view that shows all points from `range` metres away, or null if none does. */
  const centerAt = (range: number, ground: number): { x: number; y: number } | null => {
    let yMin = -Infinity;
    let yMax = Infinity;
    for (const { y, z } of local) {
      const up = z - ground;
      // Between the lower and the upper edge: -bottom * depth <= rise <= top * depth
      yMin = Math.max(yMin, y - (top * (range - up * cos) - up * sin) / Math.max(1e-6, cos - top * sin));
      yMax = Math.min(yMax, y + (bottom * (range - up * cos) + up * sin) / (cos + bottom * sin));
    }
    if (yMin > yMax) return null;
    const y = balancedY(range, ground, yMin, yMax);

    let xMin = -Infinity;
    let xMax = Infinity;
    for (const point of local) {
      const depth = range + (point.y - y) * sin - (point.z - ground) * cos;
      if (depth <= 0) return null;
      xMin = Math.max(xMin, point.x - right * depth);
      xMax = Math.min(xMax, point.x + left * depth);
    }
    return xMin > xMax ? null : { x: (xMin + xMax) / 2, y };
  };

  const rangeAt = (zoom: number) => (distance * METERS_PER_PIXEL * cosLat) / 2 ** zoom;

  const fitAbove = (ground: number) => {
    let low = minZoom;
    let high = maxZoom;
    if (centerAt(rangeAt(high), ground)) low = high;
    while (high - low > 0.002) {
      const middle = (low + high) / 2;
      if (centerAt(rangeAt(middle), ground)) low = middle;
      else high = middle;
    }
    // Too far apart even for the smallest zoom: show the middle.
    const { x, y } = centerAt(rangeAt(low), ground) ?? { x: middleOf(local, 'x'), y: middleOf(local, 'y') };
    const [longitude, latitude] = toLngLat(x, y);
    return { longitude, latitude, zoom: low };
  };

  // The middle of the view depends on the ground height there, and the other way round.
  // Halving the range settles on steep slopes too, where following the ground would jump back and forth.
  let [lowest, highest] = GROUND_RANGE;
  while (highest - lowest > 1) {
    const ground = (lowest + highest) / 2;
    const { longitude, latitude } = fitAbove(ground);
    if (groundElevation(longitude, latitude) > ground) lowest = ground;
    else highest = ground;
  }
  return fitAbove((lowest + highest) / 2);
}

/** A loop, because long flights exceed the argument limit of Math.min. */
function middleOf(points: { x: number; y: number }[], axis: 'x' | 'y'): number {
  let min = Infinity;
  let max = -Infinity;
  for (const point of points) {
    min = Math.min(min, point[axis]);
    max = Math.max(max, point[axis]);
  }
  return (min + max) / 2;
}
