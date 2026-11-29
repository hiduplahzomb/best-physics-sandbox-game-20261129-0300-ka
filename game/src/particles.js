// Dust, sparks and debris: the visible evidence that force happened.
// Particles are pure cosmetics — they never touch the physics.
export class Particles {
  constructor() {
    this.list = [];
  }
  get count() { return this.list.length; }

  dust(x, y, n, spread = 26, rng = Math.random) {
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2;
      const s = (0.3 + rng() * 0.7) * spread;
      this.list.push({
        kind: 'dust', x, y,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s - 12,
        life: 0.9 + rng() * 0.9, age: 0,
        size: 5 + rng() * 13, shade: 0.25 + rng() * 0.35,
      });
    }
  }
  sparks(x, y, n, rng = Math.random) {
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2;
      const s = 120 + rng() * 320;
      this.list.push({
        kind: 'spark', x, y,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: 0.25 + rng() * 0.35, age: 0,
        size: 1 + rng() * 1.6, shade: 1,
      });
    }
  }
  debris(x, y, n, color, rng = Math.random) {
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2;
      const s = 40 + rng() * 190;
      this.list.push({
        kind: 'debris', x, y,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s - 90,
        life: 0.7 + rng() * 0.9, age: 0,
        size: 2 + rng() * 5, shade: 1, color,
        rot: rng() * Math.PI * 2, vr: (rng() - 0.5) * 14,
      });
    }
  }
  /** A slow ambient mote, drifting through a floodlight cone. */
  mote(x, y, rng = Math.random) {
    this.list.push({
      kind: 'dust', x, y,
      vx: (rng() - 0.5) * 6, vy: 4 + rng() * 8,
      life: 3 + rng() * 3, age: 0,
      size: 2 + rng() * 3, shade: 0.10 + rng() * 0.12,
    });
  }
  /** Wind streaks: fast horizontal lines that prove the wind is real. */
  streak(x, y, speed) {
    this.list.push({
      kind: 'streak', x, y, vx: speed, vy: 0,
      life: 0.8, age: 0, size: 40 + Math.random() * 50, shade: 0.55,
    });
  }
  /** Flame puff from a pusher nozzle. */
  flame(x, y, dx, dy, rng = Math.random) {
    this.list.push({
      kind: 'flame', x, y,
      vx: dx * 160 + (rng() - 0.5) * 40, vy: dy * 160 + (rng() - 0.5) * 40,
      life: 0.22 + rng() * 0.15, age: 0,
      size: 4 + rng() * 5, shade: 1,
    });
  }

  update(dt, wind) {
    for (const p of this.list) {
      p.age += dt;
      if (p.kind === 'dust') { p.x += (p.vx + wind * 60) * dt; p.y += p.vy * dt; p.vy *= 0.985; p.vx *= 0.985; }
      else if (p.kind === 'spark') { p.x += p.vx * dt; p.y += (p.vy + 500 * dt) * dt; p.vy += 500 * dt; }
      else if (p.kind === 'debris') { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 900 * dt; p.rot += p.vr * dt; if (p.y > 698) { p.y = 698; p.vy *= -0.3; p.vx *= 0.6; } }
      else if (p.kind === 'streak') { p.x += p.vx * dt; }
      else if (p.kind === 'flame') { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; }
    }
    this.list = this.list.filter((p) => p.age < p.life);
    if (this.list.length > 420) this.list.splice(0, this.list.length - 420);
  }
}
