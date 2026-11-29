// WRECKWRIGHT physics: a small hand-rolled verlet engine — points, beams, cables,
// wheels and one very heavy ball. No library, so every break, bounce and collapse
// is deterministic and reproducible from a seed.
import { FIELD, GROUND_Y, PHYSICS } from './config.js';

let nextPointId = 1;
let nextBeamId = 1;
let nextCableId = 1;

/** A verlet point: current position, previous position, pinned flag, inverse mass. */
export class Point {
  constructor(x, y, pinned = false) {
    this.id = nextPointId++;
    this.x = x; this.y = y; this.px = x; this.py = y;
    this.pinned = pinned;
    this.invMass = pinned ? 0 : 1;
    this.grounded = false;
  }
  kick(vx, vy) { this.px -= vx; this.py -= vy; }
}

/** A beam between two points: holds distance, snaps when strained past its material limit. */
export class Beam {
  constructor(a, b, material) {
    this.id = nextBeamId++;
    this.a = a; this.b = b; this.material = material;
    this.rest = Math.hypot(b.x - a.x, b.y - a.y);
    this.broken = false;
    this.strain = 0;
  }
}

/** A cable: pulls only when taut, never pushes. Snaps when overstretched. */
export class Cable {
  constructor(a, b) {
    this.id = nextCableId++;
    this.a = a; this.b = b;
    this.rest = Math.hypot(b.x - a.x, b.y - a.y);
    this.broken = false;
    this.strain = 0;
  }
}

/** A wheel: a rolling circle whose centre IS a physics point, so a cart built on
 *  wheels rolls as one vehicle. Drawn with spokes that spin with travel. */
export class Wheel {
  constructor(node, radius) {
    this.node = node; this.radius = radius;
    this.spin = 0;
  }
}

/**
 * One fixed step of the world. `events` collects what broke / hit so the world can
 * spawn dust, sparks and sound-free flashes in the same frame. Returns the events.
 */
export function stepPhysics(world, dt, events) {
  const sub = PHYSICS.substeps;
  const h = dt / sub;
  for (let s = 0; s < sub; s++) {
    integratePoints(world, h);
    integrateBall(world, h);
    world._kickDone = false; // one impact impulse per substep, on the first pass
    for (let i = 0; i < PHYSICS.iterations; i++) {
      satisfyBeams(world, events);
      satisfyCables(world, events);
      satisfyBallCable(world);
      collideBallWithPoints(world, events);
      collideBallWithBeams(world, events, i === 0);
    }
    collideGround(world);
    collideWheelsGround(world);
  }
  // One dust/flash event per step, however many shoves the ball landed.
  if (world._hit > 1.2) {
    events.push({ type: 'ball-hit', x: world.ball.x, y: world.ball.y, strength: world._hit * 2.5 });
  }
  // Smashing through a tower costs the ball energy: a hard hit bleeds its speed,
  // so it plows out the far side slower instead of flying off like a ghost.
  if (world._hit > 3) {
    const ball = world.ball;
    ball.px = ball.x - (ball.x - ball.px) * 0.99;
    ball.py = ball.y - (ball.y - ball.py) * 0.99;
  }
  world._hit = 0;
}

function integratePoints(world, h) {
  const g = PHYSICS.gravity * h * h;
  const damp = PHYSICS.damping;
  const wind = world.wind * 260 * h * h; // wind pushes sideways, visible in the streaks
  for (const p of world.points) {
    if (p.pinned) continue;
    const vx = (p.x - p.px) * damp;
    const vy = (p.y - p.py) * damp;
    p.px = p.x; p.py = p.y;
    p.x += vx + wind;
    p.y += vy + g;
  }
}

function integrateBall(world, h) {
  if (world.ballParked) return; // a quake-only test holds the ball where it hangs
  const ball = world.ball;
  const g = PHYSICS.gravity * h * h;
  // After the result lands the ball is braked hard so it settles hanging
  // straight down under the jib instead of swinging on like a reset.
  const damp = world.mode === 'result' ? 0.985 : 0.9995;
  const vx = (ball.x - ball.px) * damp;
  const vy = (ball.y - ball.py) * damp;
  ball.px = ball.x; ball.py = ball.y;
  ball.x += vx;
  ball.y += vy + g;
}

function satisfyBeams(world, events) {
  const limits = { steel: PHYSICS.steelBreakStrain, wood: PHYSICS.woodBreakStrain };
  for (const beam of world.beams) {
    if (beam.broken) continue;
    const { a, b } = beam;
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 0.0001;
    beam.strain = (len - beam.rest) / beam.rest;
    // Materials fail at peak load: a beam strained past its limit snaps HERE,
    // on the transient spike, before the solver can correct it back to zero.
    // (Checking only the settled strain after the iterations meant nothing
    // ever broke — the truss just flexed and the ball wedged in a cell.)
    const limit = limits[beam.material] ?? 0.08;
    if (Math.abs(beam.strain) > limit) {
      beam.broken = true;
      events.push({ type: 'break', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, material: beam.material, strong: Math.abs(beam.strain) > limit * 1.6 });
      continue;
    }
    dx /= len; dy /= len;
    const totalInv = a.invMass + b.invMass;
    if (totalInv === 0) continue; // both ends pinned: nothing to move
    const diff = (len - beam.rest) / totalInv;
    a.x += dx * diff * a.invMass;
    a.y += dy * diff * a.invMass;
    b.x -= dx * diff * b.invMass;
    b.y -= dy * diff * b.invMass;
  }
}

function satisfyCables(world, events) {
  for (const cable of world.cables) {
    if (cable.broken) continue;
    const { a, b } = cable;
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 0.0001;
    cable.strain = (len - cable.rest) / cable.rest;
    if (cable.strain > PHYSICS.cableBreakStrain) {
      cable.broken = true;
      events.push({ type: 'break', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, material: 'cable', strong: true });
      continue;
    }
    if (len <= cable.rest) continue; // slack: a cable never pushes
    dx /= len; dy /= len;
    const totalInv = a.invMass + b.invMass;
    if (totalInv === 0) continue;
    const diff = (len - cable.rest) / totalInv;
    a.x += dx * diff * a.invMass;
    a.y += dy * diff * a.invMass;
    b.x -= dx * diff * b.invMass;
    b.y -= dy * diff * b.invMass;
  }
}

/** The crane cable: a hard link from the fixed pivot to the ball. */
function satisfyBallCable(world) {
  const ball = world.ball;
  const dx = ball.x - world.pivot.x;
  const dy = ball.y - world.pivot.y;
  const len = Math.hypot(dx, dy) || 0.0001;
  if (len <= world.cableLength) return;
  const k = world.cableLength / len;
  ball.x = world.pivot.x + dx * k;
  ball.y = world.pivot.y + dy * k;
}

/** The ball against beam segments, not just nodes: a ball that only shoves nodes
 *  threads the gaps between them and never breaks anything. Pushing a beam's
 *  middle stretches it — and a stretched beam snaps, which is the whole game. */
function collideBallWithBeams(world, events, impulse = false) {
  const ball = world.ball;
  const ballInv = 1 / 30; // 12 tonnes vs a 1-unit beam node: the ball barely deflects
  for (const beam of world.beams) {
    const { a, b } = beam;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy || 1;
    let t = ((ball.x - a.x) * dx + (ball.y - a.y) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const cx = a.x + t * dx;
    const cy = a.y + t * dy;
    const ox = ball.x - cx;
    const oy = ball.y - cy;
    const dist = Math.hypot(ox, oy);
    const min = ball.radius + 5;
    if (dist >= min) continue;
    let nx;
    let ny;
    let push;
    if (dist < 0.001) {
      // Ball centre dead on the beam line: no direction to push along, so
      // shove along the beam's perpendicular instead of ignoring the hit.
      const bl = Math.hypot(dx, dy) || 1;
      nx = -dy / bl;
      ny = dx / bl;
      push = min;
    } else {
      nx = ox / dist;
      ny = oy / dist;
      push = min - dist;
    }
    // ox/oy points from the beam's closest point TOWARD the ball, so the beam
    // must be pushed the other way (-n) and the ball bounced back (+n) — the
    // same directions collideBallWithPoints uses. (A flipped sign here used to
    // suck beams into the ball instead of shoving them away.)
    const wa = 1 - t;
    const wb = t;
    const wsum = a.invMass * wa + b.invMass * wb + ballInv;
    if (wsum === 0) continue;
    a.x -= nx * push * (a.invMass * wa / wsum);
    a.y -= ny * push * (a.invMass * wa / wsum);
    b.x -= nx * push * (b.invMass * wb / wsum);
    b.y -= ny * push * (b.invMass * wb / wsum);
    ball.x += nx * push * (ballInv / wsum);
    ball.y += ny * push * (ballInv / wsum);
    if (impulse && !world._kickDone) {
      // A hard hit is an impulse, not just a shove: the beam ends fly outward
      // and the truss has to absorb the momentum — that is what snaps beams.
      // Without it the ball wedges against a stiff truss and stops dead.
      // The ends are also yanked APART along the beam's axis: the impact
      // shock stretches the beam at its joints, and a stretched beam snaps.
      const bv = Math.hypot(ball.x - ball.px, ball.y - ball.py);
      if (bv > 1.2) {
        const bl = Math.hypot(dx, dy) || 1;
        const ux = dx / bl;
        const uy = dy / bl;
        const k = bv * 0.9; // shove away from the ball
        const s = bv * 1.55; // axial stretch speed
        a.kick(-nx * k * wa - ux * s, -ny * k * wa - uy * s);
        b.kick(-nx * k * wb + ux * s, -ny * k * wb + uy * s);
        // The ball pays for the hit with some of its speed.
        ball.px = ball.x - (ball.x - ball.px) * 0.92;
        ball.py = ball.y - (ball.y - ball.py) * 0.92;
        world._kickDone = true;
      }
    }
    world._hit = Math.max(world._hit || 0, push);
  }
}

/** The 12-tonne ball shoves points aside; the points barely move it back. */
function collideBallWithPoints(world, events) {
  const ball = world.ball;
  const ballInv = 1 / 12; // 12 tonnes vs a 1-unit beam node
  for (const p of world.points) {
    if (p.pinned) continue;
    const dx = p.x - ball.x;
    const dy = p.y - ball.y;
    const dist = Math.hypot(dx, dy);
    const min = ball.radius + 3;
    if (dist >= min || dist === 0) continue;
    const nx = dx / dist;
    const ny = dy / dist;
    const push = min - dist;
    const totalInv = p.invMass + ballInv;
    p.x += nx * push * (p.invMass / totalInv);
    p.y += ny * push * (p.invMass / totalInv);
    ball.x -= nx * push * (ballInv / totalInv);
    ball.y -= ny * push * (ballInv / totalInv);
    // A hard hit strains every beam on that node — the ball breaks towers by impact.
    const impact = Math.abs((p.x - p.px) * nx + (p.y - p.py) * ny);
    if (impact > 2.2) world._hit = Math.max(world._hit || 0, impact);
  }
  // Ball against the ground: it thuds and rolls, it never sinks.
  if (ball.y + ball.radius > GROUND_Y) {
    ball.y = GROUND_Y - ball.radius;
    const vy = ball.y - ball.py;
    ball.py = ball.y + vy * 0.35; // a dull bounce
    ball.px += (ball.x - ball.px) * 0.02;
  }
}

function collideGround(world) {
  for (const p of world.points) {
    p.grounded = false;
    if (p.isWheel) continue; // wheel nodes rest on their rim, handled below
    if (p.y > GROUND_Y) {
      p.y = GROUND_Y;
      const vy = p.y - p.py;
      p.py = p.y + vy * 0.3;
      const vx = p.x - p.px;
      p.px = p.x - vx * 0.55; // ground friction
      p.grounded = true;
    }
    if (p.x < 6) { p.x = 6; p.px = p.x; }
    if (p.x > FIELD.width - 6) { p.x = FIELD.width - 6; p.px = p.x; }
  }
}

function collideWheelsGround(world) {
  // A wheel node rests on its rim, not its centre, and rolls on with little friction.
  for (const w of world.wheels) {
    const n = w.node;
    n.grounded = false;
    if (n.y + w.radius > GROUND_Y) {
      const prevX = n.x;
      n.y = GROUND_Y - w.radius;
      n.grounded = true;
      const vy = n.y - n.py;
      n.py = n.y + vy * 0.25;
      n.px = n.x - (n.x - n.px) * 0.92;
      w.spin += (n.x - prevX) / w.radius;
    }
  }
}

/** After the constraints, snap every beam or cable strained past its material limit. */
export function breakStrained(world, events) {
  const limits = { steel: PHYSICS.steelBreakStrain, wood: PHYSICS.woodBreakStrain, cable: PHYSICS.cableBreakStrain };
  for (const beam of world.beams) {
    if (beam.broken) continue;
    const limit = limits[beam.material] ?? 0.08;
    if (Math.abs(beam.strain) > limit) {
      beam.broken = true;
      events.push({ type: 'break', x: (beam.a.x + beam.b.x) / 2, y: (beam.a.y + beam.b.y) / 2, material: beam.material, strong: Math.abs(beam.strain) > limit * 1.6 });
    }
  }
  for (const cable of world.cables) {
    if (cable.broken) continue;
    if (cable.strain > PHYSICS.cableBreakStrain) {
      cable.broken = true;
      events.push({ type: 'break', x: (cable.a.x + cable.b.x) / 2, y: (cable.a.y + cable.b.y) / 2, material: 'cable', strong: true });
    }
  }
  world.beams = world.beams.filter((b) => !b.broken);
  world.cables = world.cables.filter((c) => !c.broken);
}
