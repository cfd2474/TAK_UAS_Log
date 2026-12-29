import { IconLayer } from '@deck.gl/layers';

const ATLAS_SIZE = 128;
const CENTER = ATLAS_SIZE / 2;
const HALF_ANGLE = (28 * Math.PI) / 180;
/** Length of the cone in pixels when the camera looks at the horizon. */
const FULL_LENGTH = 64;
/** Keeps the cone visible behind the aircraft arrow when the camera looks straight down. */
const SHORTEST = 0.45;

const ICON_MAPPING = {
  view: { x: 0, y: 0, width: ATLAS_SIZE, height: ATLAS_SIZE, anchorX: CENTER, anchorY: CENTER },
};

// Drawn up front, because the map gets no repaint request after an image finishes loading.
const viewAtlas: HTMLCanvasElement | null = (() => {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_SIZE;
  canvas.height = ATLAS_SIZE;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const radius = CENTER - 3;
  const up = -Math.PI / 2;
  const cone = new Path2D();
  cone.moveTo(CENTER, CENTER);
  cone.arc(CENTER, CENTER, radius, up - HALF_ANGLE, up + HALF_ANGLE);
  cone.closePath();
  const fill = context.createRadialGradient(CENTER, CENTER, 0, CENTER, CENTER, radius);
  fill.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
  fill.addColorStop(1, 'rgba(255, 255, 255, 0.35)');
  context.fillStyle = fill;
  context.fill(cone);
  // A dark edge keeps the cone readable on light maps.
  context.strokeStyle = 'rgba(17, 24, 39, 0.85)';
  context.lineWidth = 2.5;
  context.lineJoin = 'round';
  context.stroke(cone);
  return canvas;
})();

interface CameraViewOptions {
  position: [number, number, number];
  /** Where the camera looks, in degrees clockwise from north. */
  heading: number;
  /** Camera tilt in degrees: 0 is level, -90 straight down. */
  tilt: number | null;
}

/** View cone that shows where the camera looks. It gets shorter the further the camera is tilted. */
export function cameraViewLayers({ position, heading, tilt }: CameraViewOptions) {
  if (!viewAtlas) return [];
  const length = Math.max(SHORTEST, Math.cos(((tilt ?? 0) * Math.PI) / 180));
  return [
    new IconLayer({
      id: 'replay-camera-view',
      data: [{ position, heading, size: 2 * FULL_LENGTH * length }],
      getPosition: (d: { position: [number, number, number] }) => d.position,
      iconAtlas: viewAtlas as any,
      iconMapping: ICON_MAPPING,
      getIcon: () => 'view',
      getSize: (d: { size: number }) => d.size,
      sizeUnits: 'pixels',
      getAngle: (d: { heading: number }) => -d.heading, // IconLayer turns counter-clockwise
      billboard: false,
      parameters: { depthTest: false } as any,
    }),
  ];
}
