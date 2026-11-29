// The build catalogue: what a part costs, how it is placed, and what it does in a test.
// Build rules are deliberately simple so the mouse can place precisely:
// drag between two snap points to lay a beam or cable, click a node for a wheel,
// click a beam for a pusher, click the pad for an anchor bolt.
//
// Every placement goes through these functions — the player's mouse AND the
// scripted screenshot towers — so the ledger is always the real spend: no
// hardcoded totals, and a staged tower is one the player could actually build.
// Each placement also records a blueprint op on the world, so R / Space after
// a test can rebuild the same design for editing instead of wiping it.
import { BUDGET, GROUND_Y, PAD, PARTS } from './config.js';
import { Beam, Cable, Point, Wheel } from './physics.js';

export const SNAP = 22; // snap radius, px
export const GRID = 20; // free placement snaps to this grid
const MAX_SPAN = 320; // beams
const MAX_CABLE = 460; // cable stays run long, from a top corner to the pad

export function snapPoint(x, y) {
  return { x: Math.round(x / GRID) * GRID, y: Math.round(y / GRID) * GRID };
}

/** The nearest existing node within snap range, or null. */
export function nearestNode(world, x, y) {
  let best = null;
  let bestD = SNAP;
  for (const p of world.points) {
    if (p.pinned && p.isPad) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

/** Find a node at a spot or make one (free — only the part between nodes costs). */
export function nodeAt(world, x, y) {
  const near = nearestNode(world, x, y);
  if (near) return near;
  const p = new Point(x, y);
  world.points.push(p);
  return p;
}

export function spentUnits(world) {
  return world.ledger.reduce((sum, entry) => sum + entry.cost, 0);
}
export function unitsLeft(world) {
  return BUDGET - spentUnits(world);
}
export function canAfford(world, partKey) {
  return unitsLeft(world) >= PARTS[partKey].cost;
}

/** Record a placement op so the blueprint can be replayed after a test. */
function recordOp(world, op) {
  if (!world.blueprint) world.blueprint = [];
  world.blueprint.push(op);
}
function forgetOp(world, kind, id) {
  if (!world.blueprint) return;
  const i = world.blueprint.findIndex((o) => o.kind === kind && o.id === id);
  if (i >= 0) world.blueprint.splice(i, 1);
}
function refund(world, kind, id) {
  const i = world.ledger.findIndex((e) => e.kind === kind && e.id === id);
  if (i >= 0) world.ledger.splice(i, 1);
  forgetOp(world, kind, id);
  world.totalBuilt = Math.max(0, world.totalBuilt - 1);
}

/** Lay a beam or cable between two nodes. Returns the part or null when it cannot be built. */
export function placeSpan(world, kind, ax, ay, bx, by) {
  const spec = PARTS[kind];
  if (!spec || (kind !== 'cable' && kind !== 'steel' && kind !== 'wood')) return null;
  if (!canAfford(world, kind)) return null;
  const len = Math.hypot(bx - ax, by - ay);
  if (len < 24 || len > (kind === 'cable' ? MAX_CABLE : MAX_SPAN)) return null;
  const a = nodeAt(world, ax, ay);
  const b = nodeAt(world, bx, by);
  if (a === b) return null;
  if (world.beams.some((m) => (m.a === a && m.b === b) || (m.a === b && m.b === a))) return null;
  if (world.cables.some((c) => (c.a === a && c.b === b) || (c.a === b && c.b === a))) return null;
  let part;
  if (kind === 'cable') { part = new Cable(a, b); world.cables.push(part); }
  else { part = new Beam(a, b, kind); world.beams.push(part); }
  world.ledger.push({ kind, cost: spec.cost, id: part.id });
  world.totalBuilt += 1;
  recordOp(world, { kind, id: part.id, ax, ay, bx, by });
  return part;
}

/** Pin a node to the concrete pad: the cheapest way to stop a tower walking away. */
export function placeAnchor(world, x, y) {
  if (!canAfford(world, 'joint')) return null;
  if (y < PAD.y0 - 26 || y > GROUND_Y + 4) return null;
  const node = nodeAt(world, x, Math.min(y, GROUND_Y));
  if (node.pinned) return null;
  node.pinned = true;
  node.px = node.x; node.py = node.y;
  world.anchors.push(node);
  world.ledger.push({ kind: 'joint', cost: PARTS.joint.cost, id: node.id });
  world.totalBuilt += 1;
  recordOp(world, { kind: 'joint', id: node.id, x, y: Math.min(y, GROUND_Y) });
  return node;
}

/** Bolt a wheel under a node; the wheel's centre becomes a rolling physics point. */
export function placeWheel(world, x, y) {
  if (!canAfford(world, 'wheel')) return null;
  let node = nearestNode(world, x, y);
  // During a blueprint replay the wheel's node may not exist yet (scripted carts
  // create it directly); recreate it at the recorded spot instead of failing.
  if (!node && world._restoring) node = nodeAt(world, x, y);
  if (!node || world.wheels.some((w) => w.node === node)) return null;
  node.isWheel = true;
  const wheel = new Wheel(node, 17);
  world.wheels.push(wheel);
  world.ledger.push({ kind: 'wheel', cost: PARTS.wheel.cost, id: node.id });
  world.totalBuilt += 1;
  recordOp(world, { kind: 'wheel', id: node.id, x: node.x, y: node.y });
  return wheel;
}

/** Strap a pusher to the nearest beam; it fires in short bursts during a test. */
export function placePusher(world, x, y) {
  if (!canAfford(world, 'pusher')) return null;
  let best = null;
  let bestD = 30;
  for (const beam of world.beams) {
    const mx = (beam.a.x + beam.b.x) / 2;
    const my = (beam.a.y + beam.b.y) / 2;
    const d = Math.hypot(mx - x, my - y);
    if (d < bestD) { bestD = d; best = beam; }
  }
  if (!best || world.pushers.some((p) => p.beam === best)) return null;
  // Push direction: along the beam, away from the tower's centre — a real shove.
  const dx = best.b.x - best.a.x;
  const dy = best.b.y - best.a.y;
  const len = Math.hypot(dx, dy) || 1;
  const pusher = { beam: best, dx: dx / len, dy: dy / len, timer: 0, firing: false };
  world.pushers.push(pusher);
  world.ledger.push({ kind: 'pusher', cost: PARTS.pusher.cost, id: best.id });
  world.totalBuilt += 1;
  recordOp(world, { kind: 'pusher', id: best.id, x, y });
  return pusher;
}

/** Right-click a part to take it down and refund its cost. Works for beams,
// cables, anchor bolts, wheels and pushers — every part has a ledger id. */
export function removeAt(world, x, y) {
  let best = null;
  let bestD = 16;
  for (const beam of world.beams) {
    const d = distanceToSegment(x, y, beam.a, beam.b);
    if (d < bestD) { bestD = d; best = { type: 'span', list: world.beams, item: beam }; }
  }
  for (const cable of world.cables) {
    const d = distanceToSegment(x, y, cable.a, cable.b);
    if (d < bestD) { bestD = d; best = { type: 'span', list: world.cables, item: cable }; }
  }
  for (const node of world.anchors) {
    const d = Math.hypot(node.x - x, node.y - y);
    if (d < bestD) { bestD = d; best = { type: 'anchor', item: node }; }
  }
  for (const wheel of world.wheels) {
    const d = Math.hypot(wheel.node.x - x, wheel.node.y - y);
    if (d < bestD + 8) { bestD = d; best = { type: 'wheel', item: wheel }; }
  }
  for (const pusher of world.pushers) {
    const b = pusher.beam;
    const mx = (b.a.x + b.b.x) / 2;
    const my = (b.a.y + b.b.y) / 2;
    const d = Math.hypot(mx - x, my - y);
    if (d < bestD) { bestD = d; best = { type: 'pusher', item: pusher }; }
  }
  if (!best) return false;
  if (best.type === 'span') {
    const index = best.list.indexOf(best.item);
    if (index >= 0) best.list.splice(index, 1);
    refund(world, best.item.material ?? 'cable', best.item.id);
  } else if (best.type === 'anchor') {
    const node = best.item;
    node.pinned = false;
    node.invMass = 1;
    const i = world.anchors.indexOf(node);
    if (i >= 0) world.anchors.splice(i, 1);
    refund(world, 'joint', node.id);
  } else if (best.type === 'wheel') {
    const wheel = best.item;
    wheel.node.isWheel = false;
    const i = world.wheels.indexOf(wheel);
    if (i >= 0) world.wheels.splice(i, 1);
    refund(world, 'wheel', wheel.node.id);
  } else if (best.type === 'pusher') {
    const i = world.pushers.indexOf(best.item);
    if (i >= 0) world.pushers.splice(i, 1);
    refund(world, 'pusher', best.item.beam.id);
  }
  return true;
}

function distanceToSegment(x, y, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((x - a.x) * dx + (y - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = a.x + t * dx;
  const cy = a.y + t * dy;
  return Math.hypot(x - cx, y - cy);
}
