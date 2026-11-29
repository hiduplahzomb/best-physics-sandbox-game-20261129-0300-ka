// Screenshot scenes: each one plays the real rules forward from a fresh world
// for a fixed number of steps, so the frame is what a short game really looks
// like — and the same seed always gives the same frame. Every staged tower is
// built with the player's own placement functions inside the 40-unit budget.
//   ?shot=cover  — the ball mid-swing, smashing the tower apart
//   ?shot=build  — build mode, a half-finished tower and the parts toolbar
//   ?shot=test   — a quake + gale hitting a tall thin tower and its cart
//   ?shot=result — the settled yard, rubble on the pad, and the result bar
import { MODE_BUILD, MODE_RESULT, MODE_TEST } from './world.js';

const STEP = 1 / 60;

/** Step the world N fixed steps. */
function run(world, seconds) {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i++) world.step(STEP);
}

/**
 * Stage the named scene on `world` and return the mode the renderer should draw.
 * Any other name stages the cover.
 */
export function stageShot(name, world) {
  world.reset();
  if (name === 'build') {
    world.buildHalfTower();
    world.mode = MODE_BUILD;
    run(world, 0.5); // let the dust motes drift in
    return MODE_BUILD;
  }
  if (name === 'test') {
    world.buildQuakeTower();
    // The quake + gale test, exactly as the [T] button starts it: the ball
    // stays parked and sways gently while the ground does the damage. The
    // gale starts with the quake — a calm half-second first, so the tower
    // is still standing tall when the ground jerks.
    world.startTest({ swing: false }); // the ball stays parked; quake + gale do the damage
    run(world, 0.5);
    world.setWind(0.7);
    world.triggerQuake(6.2);
    // Freeze while the tower is mid-fold — leaning, shedding beams — not rubble yet.
    run(world, 1.2);
    return MODE_TEST;
  }
  if (name === 'result') {
    world.buildScriptedTower();
    world.startTest();
    run(world, 9.0);
    if (world.mode !== MODE_RESULT) world.finishTest();
    run(world, 1.2); // the ball settles hanging vertical, rubble stays on the pad
    return MODE_RESULT;
  }
  // Cover: the ball smashes the braced tower. Freeze it just as the ball bursts
  // out the far side, while beams are still snapping and debris is still in the air.
  world.buildScriptedTower();
  world.startTest();
  run(world, 1.05);
  return MODE_TEST;
}
