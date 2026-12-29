import type { TelemetryData } from '@/types';

/** Public terrain tiles. They also shape the 3D map. */
export const TERRAIN_TILE_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
export const TERRAIN_TILE_SIZE = 256;
export const TERRAIN_MAX_ZOOM = 15;

/** Long flights use coarser tiles, so that a flight never needs more than this. */
const MAX_TILES_PER_FLIGHT = 30;
const MAX_CACHED_TILES = 60;
/** The tiles end here; the poles are not covered. */
const MAX_LATITUDE = 85.05;

type LngLat = [lng: number, lat: number];
interface Pixel {
  tile: string;
  /** Position in the tile, in pixels. */
  x: number;
  y: number;
}

const tiles = new Map<string, Promise<Float32Array>>();

async function fetchTile(path: string): Promise<Float32Array> {
  const [z, x, y] = path.split('/');
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = TERRAIN_TILE_URL.replace('{z}', z).replace('{x}', x).replace('{y}', y);
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TERRAIN_TILE_SIZE;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Could not read the terrain tile');
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, TERRAIN_TILE_SIZE, TERRAIN_TILE_SIZE);
  return Float32Array.from({ length: data.length / 4 }, (_, i) => data[4 * i] * 256 + data[4 * i + 1] + data[4 * i + 2] / 256 - 32768);
}

/** Tiles stay in memory, because the map and the charts need the same ones. */
function loadTile(path: string): Promise<Float32Array> {
  const cached = tiles.get(path);
  if (cached) return cached;
  const loading = fetchTile(path);
  tiles.set(path, loading);
  // A failed tile is tried again next time.
  loading.catch(() => tiles.delete(path));
  const [oldest] = tiles.keys();
  if (tiles.size > MAX_CACHED_TILES) tiles.delete(oldest);
  return loading;
}

function pixelAt([lng, lat]: LngLat, zoom: number): Pixel {
  const count = 2 ** zoom;
  const sin = Math.sin((Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, lat)) * Math.PI) / 180);
  const x = ((((lng + 180) / 360) % 1) + 1) % 1 * count;
  const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * count;
  return {
    tile: `${zoom}/${Math.floor(x)}/${Math.floor(y)}`,
    x: (x % 1) * TERRAIN_TILE_SIZE, y: (y % 1) * TERRAIN_TILE_SIZE,
  };
}

/** Between the centers of the four nearest pixels; at the edge of a tile, of those in the same tile. */
function interpolate(heights: Float32Array, { x, y }: Pixel): number {
  const last = TERRAIN_TILE_SIZE - 1;
  const [px, py] = [Math.max(0, Math.min(last, x - 0.5)), Math.max(0, Math.min(last, y - 0.5))];
  const [left, top] = [Math.floor(px), Math.floor(py)];
  const [right, bottom] = [Math.min(last, left + 1), Math.min(last, top + 1)];
  const at = (column: number, row: number) => heights[row * TERRAIN_TILE_SIZE + column];
  const between = (row: number) => at(left, row) + (at(right, row) - at(left, row)) * (px - left);
  return between(top) + (between(bottom) - between(top)) * (py - top);
}

/** Meters above sea level at each point; null where the ground could not be loaded. */
export async function groundHeights(points: LngLat[]): Promise<(number | null)[]> {
  let zoom = TERRAIN_MAX_ZOOM;
  let pixels = points.map((point) => pixelAt(point, zoom));
  while (zoom > 0 && new Set(pixels.map(({ tile }) => tile)).size > MAX_TILES_PER_FLIGHT) {
    zoom -= 1;
    pixels = points.map((point) => pixelAt(point, zoom));
  }
  const loaded = new Map<string, Float32Array | null>();
  await Promise.all(Array.from(new Set(pixels.map(({ tile }) => tile)), async (tile) => {
    loaded.set(tile, await loadTile(tile).catch(() => null));
  }));
  return pixels.map((pixel) => {
    const heights = loaded.get(pixel.tile);
    return heights ? interpolate(heights, pixel) : null;
  });
}

export async function groundHeight(point: LngLat): Promise<number> {
  const [height] = await groundHeights([point]);
  if (height === null) throw new Error('Could not load the terrain tile');
  return height;
}

const isPosition = (lat: number | null | undefined, lng: number | null | undefined): boolean =>
  lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
  && (Math.abs(lat) > 0.000001 || Math.abs(lng) > 0.000001);

/**
 * How far the aircraft was above the ground right below it, for each telemetry point: its height above
 * takeoff, corrected by how much higher or lower the ground is there. Null if the ground is unknown.
 */
export async function heightAboveGround(
  { latitude, longitude, height }: TelemetryData, home: { lat?: number | null; lng?: number | null },
): Promise<(number | null)[] | null> {
  const indexes = height.flatMap((value, i) => (value !== null && isPosition(latitude?.[i], longitude?.[i]) ? [i] : []));
  if (indexes.length === 0) return null;
  const points = indexes.map((i): LngLat => [longitude![i]!, latitude![i]!]);
  const takeoff: LngLat = isPosition(home.lat, home.lng) ? [home.lng!, home.lat!] : points[0];
  const [groundAtTakeoff, ...ground] = await groundHeights([takeoff, ...points]);
  if (groundAtTakeoff === null) return null;
  // The tiles also have the sea floor. Only land around the takeoff point can really be below sea level.
  const surface = (value: number) => (groundAtTakeoff >= 0 ? Math.max(0, value) : value);
  const result: (number | null)[] = height.map(() => null);
  indexes.forEach((i, k) => {
    const value = ground[k];
    if (value !== null) result[i] = height[i]! + groundAtTakeoff - surface(value);
  });
  return result.some((value) => value !== null) ? result : null;
}
