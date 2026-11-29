// The world: build mode, test mode, result. Holds every point, beam, cable, wheel
// and pusher, the 12-tonne ball on its crane cable, the score, and the quake/wind
// triggers. Scoring is one honest formula, shown live in the HUD while the test runs.
import { BUDGET, CRANE, GROUND_Y, PAD, QUAKE_SECONDS, TEST_SECONDS } from './config.js';
import { Beam, Cable, Point, Wheel, breakStrained, stepPhysics } from './physics.js';
import { Particles } from './particles.js';
import { makeRng } from './random.js';
import { placeAnchor, placePusher, placeSpan, placeWheel, spentUnits, unitsLeft } from './parts.js';

export const MODE_BUILD = 'build';
export const MODE_TEST = 'test';
export const MODE_RESULT = 'result';

/** Release angle of the wrecking ball, from vertical: ~74 deg, so the ball
 *  arrives at the tower at ~8-9 m/s — a 12-tonne strike, not a walking pace. */
export const RELEASE_ANGLE = 1.30;

/** A fresh ball, parked high to the right, cable taut, ready to be released. */
export function parkedBall(angle = RELEASE_ANGLE) {
  // ~74 deg from vertical, raised right, clear of the mast
  return {
    x: CRANE.pivotX + Math.sin(angle) * CRANE.cableLength,
    y: CRANE.pivotY + Math.cos(angle) * CRANE.cableLength,
    px: CRANE.pivotX + Math.sin(angle) * CRANE.cableLength,
    py: CRANE.pivotY + Math.cos(angle) * CRANE.cableLength,
    radius: CRANE.ballRadius,
  };
}

/** Replay one recorded blueprint op through the placement functions. */
function replayOp(world, op) {
  if (op.kind === 'steel' || op.kind === 'wood' || op.kind === 'cable') {
    placeSpan(world, op.kind, op.ax, op.ay, op.bx, op.by);
  } else if (op.kind === 'joint') {
    placeAnchor(world, op.x, op.y);
  } else if (op.kind === 'wheel') {
    placeWheel(world, op.x, op.y);
  } else if (op.kind === 'pusher') {
    placePusher(world, op.x, op.y);
  }
}

export class World {
  constructor(seed = 20261129) {
    this.rng = makeRng(seed);
    this.particles = new Particles();
    this.reset();
  }

  reset() {
    this.points = [];
    this.beams = [];
    this.cables = [];
    this.wheels = [];
    this.pushers = [];
    this.anchors = [];
    this.ledger = []; // what the player spent: the budget's paper trail
    this.blueprint = []; // placement ops, so a test can hand the design back
    this.savedBlueprint = null; // the design as it was when the test started
    this._restoring = false;
    this.rubble = []; // broken beams that fell and stayed on the pad
    this.totalBuilt = 0;
    this.mode = MODE_BUILD;
    this.time = 0;
    this.testTime = 0;
    this.wind = 0; // 0 calm .. 1 gale
    this.quakeTime = 0;
    this.quakeEnvelope = 0;
    this.quakeMagnitude = 0;
    this.groundShift = 0; // how far the ground has slid sideways in the quake
    this.ball = parkedBall();
    this.ballParked = false; // a test can hold the ball and shake the tower instead
    this.parkAngle = RELEASE_ANGLE; // how high the ball hangs while parked
    this.pivot = { x: CRANE.pivotX, y: CRANE.pivotY };
    this.cableLength = CRANE.cableLength;
    this.shake = 0; // camera shake, decays
    this.motes = 0;
    // Scoring baseline, fixed at the moment a test starts.
    this.baselineBeams = 0;
    this.baselineTop = GROUND_Y;
    this.baselineHeight = 1;
    this.result = null;
    this.resultShownAt = 0;
    this.flash = 0; // white impact flash, decays
    // Live telemetry: ball speed, worst strain, and how far the tower leans.
    this.peakStrain = 0; // worst strain / break limit seen, 0..1+
    this.snapped = 0; // beams broken so far in this test
    this.ballSpeedMs = 0; // ball speed, metres per second
    this.tiltDeg = 0; // how far the surviving tower leans from vertical
    this.lastImpactAt = -10; // when the ball last landed a hard hit
  }

  // ---- scoring: only what is still joined to the ground counts ----
  /** Points joined to the foundation: pinned bolts, plus anything resting on the pad. */
  connectedSet() {
    const seen = new Set();
    const queue = [];
    for (const p of this.points) {
      if (p.pinned || p.y >= GROUND_Y - 2) { seen.add(p); queue.push(p); }
    }
    const links = [...this.beams, ...this.cables];
    while (queue.length > 0) {
      const p = queue.pop();
      for (const link of links) {
        const other = link.a === p ? link.b : link.b === p ? link.a : null;
        if (other && !seen.has(other)) { seen.add(other); queue.push(other); }
      }
    }
    return seen;
  }
  /** Beams still standing: joined to the foundation AND up off the ground. */
  standingBeams() {
    const connected = this.connectedSet();
    let n = 0;
    for (const beam of this.beams) {
      if (!connected.has(beam.a) || !connected.has(beam.b)) continue;
      const my = (beam.a.y + beam.b.y) / 2;
      if (my > GROUND_Y - 24) continue; // flat on the pad is rubble, not standing
      n++;
    }
    return n;
  }
  /** How far the surviving tower leans: top displaced from the pad's centre. */
  computeTilt() {
    const connected = this.connectedSet();
    if (connected.size === 0) return 0;
    let minY = GROUND_Y;
    for (const p of connected) minY = Math.min(minY, p.y);
    if (GROUND_Y - minY < 40) return 0;
    // The top's centre: average the top row's points, not one corner — a
    // corner would read 14 deg on a perfectly straight tower.
    let sx = 0;
    let n = 0;
    for (const p of connected) {
      if (p.y <= minY + 40) { sx += p.x; n++; }
    }
    if (n === 0) return 0;
    const topX = sx / n;
    let bx = 0;
    let bn = 0;
    for (const p of this.points) {
      if (p.pinned) { bx += p.x; bn++; }
    }
    const baseX = bn > 0 ? bx / bn : (PAD.x0 + PAD.x1) / 2;
    return Math.atan2(Math.abs(topX - baseX), GROUND_Y - minY) * 180 / Math.PI;
  }
  get intactBeams() { return this.standingBeams(); }
  get standingPct() {
    if (this.baselineBeams === 0) return 100;
    const raw = this.standingBeams() / this.baselineBeams;
    // A tower leaning 30 deg is not 96% standing: the lean eats the score.
    const tiltFactor = 1 - Math.min(0.45, this.tiltDeg / 100);
    return Math.max(0, Math.round(raw * tiltFactor * 100));
  }
  get heightPct() {
    if (this.baselineBeams === 0) return 100;
    const left = Math.max(0, GROUND_Y - this.connectedTop());
    return Math.max(0, Math.round((left / this.baselineHeight) * 100));
  }
  get heightMetres() {
    // 100 px of tower = 3.0 m on the yard's scale, printed once in the result strip.
    return Math.max(0, ((GROUND_Y - this.connectedTop()) / 100) * 3);
  }
  /**
   * The highest point still joined to the ground by unbroken beams or cables.
   * A beam flung into the air is debris, not height — only the part of the tower
   * still standing on the pad counts.
   */
  connectedTop() {
    const seen = this.connectedSet();
    let top = GROUND_Y;
    for (const p of seen) top = Math.min(top, p.y);
    return top;
  }
  get score() {
    return Math.round(this.standingPct * 0.6 + this.heightPct * 0.4);
  }
  static rating(score) {
    if (score >= 85) return 'S — FOREMAN';
    if (score >= 70) return 'A — STEADY';
    if (score >= 50) return 'B — SHAKY';
    if (score >= 30) return 'C — LUCKY';
    return 'D — RUBBLE';
  }

  // ---- build helpers used by the scripted scenes and the player's mouse ----
  addPoint(x, y, pinned = false) {
    const p = new Point(x, y, pinned);
    this.points.push(p);
    return p;
  }
  addBeam(a, b, material) {
    const beam = new Beam(a, b, material);
    this.beams.push(beam);
    return beam;
  }
  addCable(a, b) {
    const cable = new Cable(a, b);
    this.cables.push(cable);
    return cable;
  }
  addWheel(node, radius = 17) {
    node.isWheel = true;
    const wheel = new Wheel(node, radius);
    this.wheels.push(wheel);
    return wheel;
  }

  // ---- the test ----
  startTest({ swing = true } = {}) {
    if (this.mode !== MODE_BUILD || this.beams.length === 0) return false;
    // The design as it stands is the blueprint: R hands it back for editing.
    this.savedBlueprint = this.blueprint.slice();
    this.mode = MODE_TEST;
    this.testTime = 0;
    // Baseline: only the beams joined to the foundation count. A wheeled cart
    // is not tower, so it can neither raise nor sink the score.
    const connected = this.connectedSet();
    this.baselineBeams = this.beams.filter((b) => connected.has(b.a) && connected.has(b.b)).length;
    this.baselineTop = this.connectedTop();
    this.baselineHeight = Math.max(1, GROUND_Y - this.baselineTop);
    this.result = null;
    this.peakStrain = 0;
    this.snapped = 0;
    this.ballSpeedMs = 0;
    this.tiltDeg = 0;
    // Release the ball: it keeps its parked position and falls on the pendulum.
    // A quake-only test holds the ball parked low and lets it sway gently.
    this.parkAngle = swing ? RELEASE_ANGLE : 0.61;
    this.ball = parkedBall(this.parkAngle);
    this.ballParked = !swing;
    return true;
  }

  /** Quake + gale test: the ball stays parked, the ground does the damage. */
  startQuakeTest() {
    if (!this.startTest({ swing: false })) return false;
    this.setWind(0.7);
    this.triggerQuake(6.2);
    return true;
  }

  triggerQuake(magnitude = 6.2) {
    if (this.mode !== MODE_TEST) return false;
    this.quakeTime = QUAKE_SECONDS;
    this.quakeMagnitude = magnitude;
    this.quakeEnvelope = 1;
    this.shake = 10;
    return true;
  }
  setWind(strength) {
    this.wind = Math.max(0, Math.min(1, strength));
  }

  finishTest() {
    this.mode = MODE_RESULT;
    this.resultShownAt = this.time;
    this.result = {
      standing: this.standingPct,
      height: this.heightPct,
      heightM: this.heightMetres,
      score: this.score,
      rating: World.rating(this.score),
      beamsLeft: this.standingBeams(),
      beamsBuilt: this.baselineBeams,
      tilt: Math.round(this.tiltDeg),
      snapped: this.snapped,
      peakStrain: Math.round(Math.min(1.5, this.peakStrain) * 100),
    };
  }

  backToBuild() {
    // Hand the blueprint back: the player edits the design they just tested,
    // with the rubble cleared and the budget refunded in full.
    const saved = this.savedBlueprint;
    this.reset();
    if (saved && saved.length > 0) {
      this._restoring = true;
      try {
        for (const op of saved) replayOp(this, op);
      } finally {
        this._restoring = false;
      }
    }
    this.mode = MODE_BUILD;
  }

  /** From a result, jump straight into the next hazard on the same blueprint. */
  nextHazard() {
    if (this.mode !== MODE_RESULT) return false;
    this.backToBuild();
    return this.startQuakeTest();
  }

  // ---- the tick ----
  step(dt) {
    this.time += dt;
    if (this.mode === MODE_TEST) {
      this.testTime += dt;
      if (this.quakeTime > 0) {
        this.quakeTime -= dt;
        this.quakeEnvelope = Math.max(0, this.quakeTime / QUAKE_SECONDS);
        this.shake = Math.max(this.shake, 4 * this.quakeEnvelope);
        // The ground itself slides sideways under the tower: the feet move, the
        // top lags behind on its inertia, and the truss strains and sways. A
        // uniform shove on every point does nothing to a rigid truss — this does.
        const target = 40 * Math.sin(this.time * 9) * this.quakeEnvelope;
        const delta = target - this.groundShift;
        this.groundShift = target;
        if (delta !== 0) {
          for (const p of this.points) {
            if (!p.pinned && !p.isWheel) continue;
            p.x += delta; p.px += delta;
          }
          this.pivot.x += delta;
          this.ball.x += delta; this.ball.px += delta;
        }
        // Dust kicks up where the feet grind on the pad.
        if (this.rng() < 0.6) {
          const pinned = this.points.filter((p) => p.pinned);
          if (pinned.length > 0) {
            const foot = pinned[Math.floor(this.rng() * pinned.length)];
            this.particles.dust(foot.x, GROUND_Y - 4, 2, 16, this.rng);
          }
        }
      }
      // Pushers fire in short bursts: a visible flame and a real shove.
      for (const pusher of this.pushers) {
        pusher.timer -= dt;
        pusher.firing = false;
        if (pusher.timer <= 0) {
          pusher.timer = 0.9 + this.rng() * 0.7;
          pusher.firing = true;
          const b = pusher.beam;
          const mx = (b.a.x + b.b.x) / 2;
          const my = (b.a.y + b.b.y) / 2;
          b.a.kick(pusher.dx * 2.4, pusher.dy * 2.4 - 1.2);
          b.b.kick(pusher.dx * 2.4, pusher.dy * 2.4 - 1.2);
          this.particles.flame(mx, my, pusher.dx, pusher.dy, this.rng);
        }
      }
      const events = [];
      stepPhysics(this, dt, events);
      breakStrained(this, events);
      this.handleEvents(events);
      // A parked ball is not frozen: it sways a few degrees on its cable.
      if (this.ballParked) {
        const ang = this.parkAngle + 0.05 * Math.sin(this.time * 1.1);
        this.ball.x = this.pivot.x + Math.sin(ang) * this.cableLength;
        this.ball.y = this.pivot.y + Math.cos(ang) * this.cableLength;
        this.ball.px = this.ball.x;
        this.ball.py = this.ball.y;
      }
      // Live telemetry: ball speed, worst strain, and how far the tower leans.
      // The ball's displacement is per substep, so divide by the substep time.
      const ball = this.ball;
      const h = dt / 2;
      this.ballSpeedMs = (Math.hypot(ball.x - ball.px, ball.y - ball.py) / Math.max(h, 1e-4)) * 0.03;
      const limits = { steel: 0.10, wood: 0.055, cable: 0.14 };
      for (const beam of this.beams) {
        const ratio = Math.abs(beam.strain) / (limits[beam.material] ?? 0.08);
        if (ratio > this.peakStrain) this.peakStrain = ratio;
      }
      this.tiltDeg = this.computeTilt();
      // Wheel tracks: a rolling wheel leaves a faint trail on the pad.
      for (const wheel of this.wheels) {
        const n = wheel.node;
        if (n.grounded && Math.abs(n.x - (wheel._lx ?? n.x)) > 4) {
          if (!wheel.trail) wheel.trail = [];
          wheel.trail.push(n.x);
          if (wheel.trail.length > 60) wheel.trail.shift();
          wheel._lx = n.x;
        }
      }
      // The test ends when the yard goes quiet or the clock runs out.
      const settled = this.testTime > 4 && this.allStill();
      if (this.testTime >= TEST_SECONDS || settled) this.finishTest();
    } else {
      // Build mode: the yard breathes — dust motes drift through the floodlights.
      this.motes += dt;
      if (this.motes > 0.12) {
        this.motes = 0;
        this.particles.mote(120 + this.rng() * 1040, 120 + this.rng() * 420, this.rng);
      }
    }
    if (this.wind > 0.05 && this.rng() < this.wind * 0.9) {
      this.particles.streak(-40, 140 + this.rng() * 480, 520 + this.wind * 420);
    }
    this.updateRubble(dt);
    this.particles.update(dt, this.wind);
    this.shake *= Math.pow(0.02, dt);
    this.flash *= Math.pow(0.02, dt);
    if (this.shake < 0.05) this.shake = 0;
  }

  /** Rubble falls, lands on the pad, and stays there for the payoff shot. */
  updateRubble(dt) {
    for (const r of this.rubble) {
      if (r.rest) continue;
      r.vy += 900 * dt;
      r.y += r.vy * dt;
      if (r.y >= GROUND_Y - r.h / 2) {
        r.y = GROUND_Y - r.h / 2;
        r.rest = true;
      }
    }
  }

  /** Everything moving slower than a crawl counts as settled. */
  allStill() {
    for (const p of this.points) {
      if (p.pinned) continue;
      if (Math.abs(p.x - p.px) + Math.abs(p.y - p.py) > 0.35) return false;
    }
    const ball = this.ball;
    if (Math.abs(ball.x - ball.px) + Math.abs(ball.y - ball.py) > 0.6) return false;
    return true;
  }

  handleEvents(events) {
    for (const e of events) {
      if (e.type === 'break') {
        this.snapped += 1;
        const color = e.material === 'steel' ? '#8fa3b8' : e.material === 'wood' ? '#b0824e' : '#c9d4de';
        this.particles.debris(e.x, e.y, e.strong ? 9 : 5, color, this.rng);
        this.particles.dust(e.x, e.y, e.strong ? 8 : 4, 30, this.rng);
        if (e.material === 'steel') this.particles.sparks(e.x, e.y, e.strong ? 10 : 5, this.rng);
        // A chunk of the broken beam stays behind as rubble on the pad.
        if (this.rubble.length < 48) {
          this.rubble.push({
            x: e.x + (this.rng() - 0.5) * 20, y: e.y,
            w: 14 + this.rng() * 18, h: 5 + this.rng() * 5,
            rot: (this.rng() - 0.5) * 1.2, vy: -40 - this.rng() * 60,
            color, rest: false,
          });
        }
        this.shake = Math.max(this.shake, e.strong ? 5 : 2.5);
      } else if (e.type === 'ball-hit') {
        if (e.strength > 3.5) {
          this.lastImpactAt = this.time;
          this.particles.dust(e.x, e.y, 5, 34, this.rng);
          this.flash = Math.max(this.flash, 0.25);
          this.shake = Math.max(this.shake, 3);
        }
      }
    }
  }

  // ---- scripted towers: what the screenshots stage, built from the same parts ----
  // Every span, bolt, wheel and pusher below goes through the player's own
  // placement functions and pays the real cost. The ledger is never hardcoded:
  // spentUnits() after each build is the number the HUD prints.
  /** A braced 4-storey tower: steel columns, timber cross-bracing, cable stays. 38 units. */
  buildScriptedTower() {
    const x0 = 560; const x1 = 740; const base = GROUND_Y;
    const rows = [base, base - 90, base - 180, base - 270, base - 350];
    // Feet and stay anchors first: every bolt on the pad is paid for.
    placeAnchor(this, x0, base);
    placeAnchor(this, x1, base);
    placeAnchor(this, x0 - 70, base);
    placeAnchor(this, x1 + 70, base);
    for (let i = 0; i < rows.length - 1; i++) {
      placeSpan(this, 'steel', x0, rows[i], x0, rows[i + 1]);
      placeSpan(this, 'steel', x1, rows[i], x1, rows[i + 1]);
      // Steel horizontals throughout: the base must survive as a stub after the hit.
      placeSpan(this, 'steel', x0, rows[i], x1, rows[i]);
      // Steel cross-bracing low, timber high: the top sheds, the base stands.
      if (i < 2) placeSpan(this, 'steel', x0, rows[i], x1, rows[i + 1]);
      else if (i % 2 === 0) placeSpan(this, 'wood', x0, rows[i], x1, rows[i + 1]);
      else placeSpan(this, 'wood', x1, rows[i], x0, rows[i + 1]);
    }
    placeSpan(this, 'steel', x0, rows[4], x1, rows[4]);
    // Cable stays from the top corners down to anchor bolts on the pad.
    placeSpan(this, 'cable', x0, rows[4], x0 - 70, base);
    placeSpan(this, 'cable', x1, rows[4], x1 + 70, base);
    return this.beams.length;
  }

  /** The same tower, half built: what the build screenshot stages. 18 units. */
  buildHalfTower() {
    const x0 = 560; const x1 = 740; const base = GROUND_Y;
    const rows = [base, base - 90, base - 180];
    placeAnchor(this, x0, base);
    placeAnchor(this, x1, base);
    placeAnchor(this, x0 - 70, base);
    for (let i = 0; i < rows.length - 1; i++) {
      placeSpan(this, 'steel', x0, rows[i], x0, rows[i + 1]);
      placeSpan(this, 'steel', x1, rows[i], x1, rows[i + 1]);
      placeSpan(this, 'wood', x0, rows[i], x1, rows[i]);
      placeSpan(this, 'wood', x0, rows[i], x1, rows[i + 1]);
    }
    placeSpan(this, 'steel', x0, rows[2], x1, rows[2]);
    placeSpan(this, 'cable', x0, rows[2], x0 - 70, base);
    return this.beams.length;
  }

  /** A tall tower with a wheeled cart at its foot: the quake screenshot's subject. 40 units. */
  buildQuakeTower() {
    const x0 = 580; const x1 = 740; const base = GROUND_Y;
    const rows = [base, base - 90, base - 180, base - 270, base - 360];
    placeAnchor(this, x0, base);
    placeAnchor(this, x1, base);
    for (let i = 0; i < rows.length - 1; i++) {
      placeSpan(this, 'steel', x0, rows[i], x0, rows[i + 1]);
      placeSpan(this, 'steel', x1, rows[i], x1, rows[i + 1]);
      placeSpan(this, i % 2 ? 'wood' : 'steel', x0, rows[i], x1, rows[i]);
      if (i === 0) placeSpan(this, 'wood', x0, rows[i], x1, rows[i + 1]);
    }
    placeSpan(this, 'steel', x0, rows[4], x1, rows[4]);
    // A little cart with two wheels and a pusher, parked by the tower. The top
    // beam runs right-to-left so the pusher shoves the cart INTO the tower.
    const c0 = this.addPoint(880, base - 40);
    const c1 = this.addPoint(960, base - 40);
    const w0 = this.addPoint(900, base - 17);
    const w1 = this.addPoint(940, base - 17);
    void c0; void c1; void w0; void w1;
    placeWheel(this, 900, base - 17);
    placeWheel(this, 940, base - 17);
    placeSpan(this, 'wood', 960, base - 40, 880, base - 40); // cart top, right-to-left
    placeSpan(this, 'wood', 880, base - 40, 900, base - 17);
    placeSpan(this, 'steel', 960, base - 40, 940, base - 17);
    placeSpan(this, 'wood', 880, base - 40, 940, base - 17);
    placePusher(this, 920, base - 40);
    return this.beams.length;
  }
}

export { BUDGET, spentUnits, unitsLeft };
