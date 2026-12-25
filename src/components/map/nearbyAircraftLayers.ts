import { IconLayer, PathLayer, TextLayer } from '@deck.gl/layers';
import type { AircraftPosition } from '@/lib/nearbyAircraft';

type Color = [number, number, number];

export interface AircraftMarker {
  icao: string;
  position: AircraftPosition;
  label: string;
}

const ICON_SIZE = 64;
// Violet is not used by the flight path, the drone or the media markers.
const COLORS: { icon: string; color: Color }[] = [
  { icon: 'normal', color: [167, 139, 250] },
  { icon: 'caution', color: [251, 146, 60] },
  { icon: 'danger', color: [248, 113, 113] },
];

/** DJI warning levels: 0 and 1 mean no particular risk, 4 is the highest. */
const styleOf = (warningLevel: number) => COLORS[warningLevel >= 3 ? 2 : warningLevel === 2 ? 1 : 0];

const ICON_MAPPING = Object.fromEntries(COLORS.map(({ icon }, index) => [
  icon,
  { x: index * ICON_SIZE, y: 0, width: ICON_SIZE, height: ICON_SIZE, anchorX: ICON_SIZE / 2, anchorY: ICON_SIZE / 2 },
]));

// Drawn up front, because the map gets no repaint request after an image finishes loading.
const iconAtlas: HTMLCanvasElement | null = (() => {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = ICON_SIZE * COLORS.length;
  canvas.height = ICON_SIZE;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const plane = new Path2D(
    'M16 2 C17.5 2 18 4 18 6 L18 12 L30 19 L30 22 L18 18.5 L18 25 L22 28 L22 30 L16 28.5 L10 30 L10 28 L14 25 L14 18.5 L2 22 L2 19 L14 12 L14 6 C14 4 14.5 2 16 2 Z',
  );
  COLORS.forEach(({ color }, index) => {
    context.save();
    context.translate(index * ICON_SIZE, 0);
    context.scale(ICON_SIZE / 32, ICON_SIZE / 32);
    context.fillStyle = `rgb(${color.join(',')})`;
    context.fill(plane);
    context.strokeStyle = 'white';
    context.lineWidth = 1.2;
    context.lineJoin = 'round';
    context.stroke(plane);
    context.restore();
  });
  return canvas;
})();

interface NearbyAircraftLayersOptions {
  trails: AircraftPosition[][];
  markers: AircraftMarker[];
  /** Map altitude of a position in metres. */
  altitudeOf: (position: AircraftPosition) => number;
}

/** Trails, labels and plane icons of the other aircraft. They do not take part in the path's hover lookup. */
export function nearbyAircraftLayers({ trails, markers, altitudeOf }: NearbyAircraftLayersOptions) {
  const point = (position: AircraftPosition): [number, number, number] => [position.lng, position.lat, altitudeOf(position)];
  const parameters = { depthTest: false } as any;
  return [
    // A dark edge keeps the trail readable on satellite images.
    ...([
      { id: 'nearby-aircraft-trail-edges', color: [17, 24, 39, 170], width: 5 },
      { id: 'nearby-aircraft-trails', color: [...COLORS[0].color, 255], width: 3 },
    ] as const).map(({ id, color, width }) => new PathLayer<AircraftPosition[]>({
      id,
      data: trails,
      getPath: segment => segment.map(point),
      getColor: color as [number, number, number, number],
      getWidth: width,
      widthUnits: 'pixels',
      jointRounded: true,
      capRounded: true,
      billboard: true, // same width in a tilted view
      parameters,
    })),
    new TextLayer<AircraftMarker>({
      id: 'nearby-aircraft-labels',
      data: markers,
      getPosition: marker => point(marker.position),
      getText: marker => marker.label,
      characterSet: 'auto', // number formats of some languages use special spaces
      getSize: 12,
      sizeUnits: 'pixels',
      getColor: [255, 255, 255, 255],
      background: true,
      getBackgroundColor: [17, 24, 39, 215],
      backgroundPadding: [5, 3],
      getTextAnchor: 'middle',
      getAlignmentBaseline: 'top',
      getPixelOffset: [0, 20],
      fontFamily: 'system-ui, -apple-system, sans-serif',
      billboard: true,
      parameters,
    }),
    // Above the labels, so that a label never hides another aircraft.
    ...(iconAtlas ? [new IconLayer<AircraftMarker>({
      id: 'nearby-aircraft-icons',
      data: markers,
      getPosition: marker => point(marker.position),
      iconAtlas: iconAtlas as any,
      iconMapping: ICON_MAPPING,
      getIcon: marker => styleOf(marker.position.warningLevel).icon,
      getSize: 30,
      sizeUnits: 'pixels',
      getAngle: marker => -(marker.position.heading ?? 0), // IconLayer turns counter-clockwise
      billboard: false,
      parameters,
    })] : []),
  ];
}
