// WRECKWRIGHT — shared constants for the night-shift demolition yard.
// One place for every number the physics, the build budget and the renderer agree on,
// so the HUD, the scoring and the visuals can never contradict each other.
export const FIELD = { width: 1280, height: 800 };
export const GROUND_Y = 700;
export const PAD = { x0: 470, x1: 830, y0: 688 }; // concrete foundation pad
export const CRANE = {
  // The jib hangs low enough to stay in the zoomed frame: the mast, the trolley
  // and the cable are all visible, and the ball swings through the tower, not over it.
  mastX: 1090, jibY: 260, pivotX: 700, pivotY: 260, cableLength: 330,
  ballRadius: 36, ballTonnes: 12,
};
// Camera: a fixed zoom on the arena so the tower and the ball fill the frame
// instead of rattling around in empty sky. HUD and toolbar are drawn unzoomed,
// in plain field coordinates; only the yard itself goes through this transform.
export const CAMERA = { zoom: 1.35, fx: 640, fy: 500 };
/** Field (1280x800) coordinates -> camera (screen-field) coordinates. */
export function worldToScreen(x, y) {
  return {
    x: (x - CAMERA.fx) * CAMERA.zoom + FIELD.width / 2,
    y: (y - CAMERA.fy) * CAMERA.zoom + FIELD.height / 2,
  };
}
/** Camera (screen-field) coordinates -> field coordinates, for mouse input. */
export function screenToWorld(x, y) {
  return {
    x: (x - FIELD.width / 2) / CAMERA.zoom + CAMERA.fx,
    y: (y - FIELD.height / 2) / CAMERA.zoom + CAMERA.fy,
  };
}
export const PHYSICS = {
  gravity: 1500,        // px / s^2
  damping: 0.999,
  substeps: 2,
  iterations: 5,
  steelBreakStrain: 0.10,
  woodBreakStrain: 0.055,
  cableBreakStrain: 0.14,
};
export const BUDGET = 40; // parts budget, in units — every staged tower is built inside it
export const TEST_SECONDS = 14; // a test run settles or ends by this time
export const QUAKE_SECONDS = 3.2;

// Part catalogue: cost is in budget units. Every cost is printed once, on the toolbar card.
export const PARTS = {
  steel:   { key: '1', name: 'STEEL BEAM',  cost: 2, color: '#8fa3b8', dark: '#5d7086', breakStrain: PHYSICS.steelBreakStrain, width: 9 },
  wood:    { key: '2', name: 'TIMBER PLANK', cost: 1, color: '#b0824e', dark: '#7d5a30', breakStrain: PHYSICS.woodBreakStrain, width: 8 },
  cable:   { key: '3', name: 'CABLE',       cost: 1, color: '#c9d4de', dark: '#8b98a5', breakStrain: PHYSICS.cableBreakStrain, width: 2 },
  joint:   { key: '4', name: 'ANCHOR BOLT', cost: 1, color: '#e8b23a', dark: '#9a7414', breakStrain: 1, width: 0 },
  wheel:   { key: '5', name: 'WHEEL',       cost: 3, color: '#2b3138', dark: '#171b1f', breakStrain: 1, width: 0 },
  pusher:  { key: '6', name: 'PUSHER',      cost: 2, color: '#e4572e', dark: '#9c3213', breakStrain: 1, width: 0 },
};
export const PART_ORDER = ['steel', 'wood', 'cable', 'joint', 'wheel', 'pusher'];

// Night-site palette: amber floodlight against deep teal dark. One palette, everywhere.
export const PALETTE = {
  skyTop: '#0a141d', skyMid: '#10222b', skyLow: '#16303a',
  skyline: '#0c1a23', skylineLit: '#e8a83a',
  ground: '#1b232a', groundEdge: '#2e3a44', pad: '#39434c', padEdge: '#4d5a66',
  flood: '#ffb43a', floodDim: 'rgba(255,180,58,0.10)',
  crane: '#222c35', craneEdge: '#3a4956',
  dust: 'rgba(214,178,120,0.55)', spark: '#ffd97a',
  hudBar: 'rgba(8,15,20,0.82)', hudLine: 'rgba(255,180,58,0.35)',
  text: '#e8eef2', muted: '#93a5b1', amber: '#ffb43a', teal: '#5fd3c0', danger: '#ff5d47',
};
