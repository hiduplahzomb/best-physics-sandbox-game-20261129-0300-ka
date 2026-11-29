# WRECKWRIGHT: Site 7 — 40-Unit Tower vs the 12-Tonne Ball

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/hiduplahzomb/best-physics-sandbox-game-20261129-0300-ka/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/hiduplahzomb/best-physics-sandbox-game-20261129-0300-ka/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)

A night-shift physics sandbox for make.fun's `best-physics-sandbox-game-20261129-0300`
($100, 1st $20, places 1–50 paid).

**The game:** build a tower on the Site 7 pad from a 40-unit budget — steel beams,
timber planks, cables, anchor bolts, wheels and pushers — then press B and a
12-tonne wrecking ball swings in from the tower crane, or press T and a
magnitude-6.2 quake plus a gale shake it instead. Beams snap past their
material strain limit, debris and dust fly, and the score is what is still
standing: `SCORE = 60% beams intact + 40% height left`, rated S–D. Standing
means still joined to the foundation and off the ground — a beam lying flat on
the pad is rubble, not standing — and a leaning tower loses points for its tilt.
Every staged screenshot tower is built with the player's own placement
functions inside the same 40-unit budget, so anything you see is buildable.

**Controls**

| Key / mouse | Does |
|---|---|
| Drag | Lay a beam / cable between two snap points |
| 1–6 or toolbar click | Pick a part (steel, timber, cable, anchor, wheel, pusher) |
| Right-click a part | Remove it, refund its cost |
| Space or B | Swing the ball (test) / edit blueprint after a result |
| T or toolbar button | Quake + gale test (ball stays parked) |
| Q | Trigger a magnitude-6.2 quake during a test |
| W | Toggle the gale |
| R | Reset the yard (restores the tested blueprint after a result) |
| N | Next hazard: quake test on the same blueprint, from a result |

**Physics:** hand-rolled verlet — points, distance beams with per-material break
strain (beams fail at peak load, so a hard ball hit really snaps them),
tension-only cables, rolling wheels with tracks, a pusher that fires in bursts
and shoves a cart, and a 12-tonne pendulum ball. No libraries, no network,
deterministic from a seed, so every screenshot stages the exact same collapse.

**Files**

- `game/index.html` — the page (canvas + module script, nothing else)
- `game/src/config.js` — constants, budget, camera, palette (one source of truth)
- `game/src/physics.js` — the verlet engine: points, beams, cables, wheels, ball
- `game/src/parts.js` — the build catalogue, placement rules, blueprint ops
- `game/src/particles.js` — dust, sparks, debris, wind streaks, pusher flame
- `game/src/world.js` — build / test / result modes, scoring, scripted towers
- `game/src/render.js` — the night site: floodlights, crane, HUD, toolbar
- `game/src/input.js` — mouse + keyboard
- `game/src/shots.js` — deterministic screenshot scenes (`?shot=cover|build|test|result`)
- `game/src/main.js` — boot + game loop

**Play it:** `node serve.ts`, then open http://localhost:8080.

**Screenshots** (`screenshots/`, real renders of the game's own code):

1. `1-cover.jpg` — the ball mid-swing, smashing the braced tower apart (38/40 spent)
2. `2-build.jpg` — build mode: half-finished tower, parts toolbar, 18/40 spent
3. `3-test.jpg` — quake 6.2 + gale folding the tall tower and its wheeled cart (40/40)
4. `4-result.jpg` — the settled yard, rubble on the pad, ball hanging vertical, result bar

**Hand in:** `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts` writes
`out/game`, `out/screenshots` and `out/dossier.json`.

License: MIT (see `LICENSE`).
