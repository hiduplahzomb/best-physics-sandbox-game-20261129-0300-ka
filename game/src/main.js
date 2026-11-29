// WRECKWRIGHT: Site 7 — 40-Unit Tower vs the 12-Tonne Ball.
// A night-shift physics sandbox: build a tower from a 40-unit budget, then swing
// a 12-tonne wrecking ball at it — or shake it with a quake and a gale — and see
// how much is still standing. Verlet physics, hand-rolled, no libraries.
import { FIELD } from './config.js';
import { Input } from './input.js';
import { Renderer } from './render.js';
import { stageShot } from './shots.js';
import { World } from './world.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = new World(20261129);
const renderer = new Renderer(canvas);
const ui = { selected: 'steel', drag: null, mouse: { x: 0, y: 0 } };
new Input(canvas, world, ui);

function resize() {
  renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
}
window.addEventListener('resize', resize);
resize();

// A ?shot=cover|build|test|result URL stages a deterministic scene for screenshots.
// A plain open starts in build mode with an empty yard.
const shot = new URLSearchParams(window.location.search).get('shot');
let staged = false;
if (shot) {
  stageShot(shot, world);
  staged = true;
  document.title = `WRECKWRIGHT — ${shot} shot`;
}

let last = performance.now();
let announced = '';
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!staged) world.step(dt); // staged scenes stay frozen at the chosen moment
  renderer.render(world, ui);
  // Screen-reader status, updated only when the mode or score actually changes.
  const line = world.mode === 'test'
    ? `Test running. Standing ${world.standingPct} percent, score ${world.score}.`
    : world.mode === 'result' && world.result
      ? `Test complete. Standing ${world.result.standing} percent, score ${world.result.score}, rating ${world.result.rating}. Press Space to edit the blueprint.`
      : 'Build mode. Drag to place beams, then press B for the ball test or T for quake and gale.';
  if (line !== announced) {
    announced = line;
    status.textContent = line;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

void FIELD;
