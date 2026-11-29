// WRECKWRIGHT renderer: one cohesive night-site look — amber floodlight on deep
// teal dark, dust in the light cones, hazard stripes on the pad. Canvas 2D only.
//
// Two layers: the yard goes through the camera zoom (the tower and the ball fill
// the frame), while the HUD, toolbar and result bar are drawn unzoomed in plain
// field coordinates so no zoomed crane can ever collide with a UI strip.
// Every number appears exactly once, in the strip that owns it.
import { BUDGET, CAMERA, CRANE, FIELD, GROUND_Y, PAD, PALETTE, PARTS, PART_ORDER, TEST_SECONDS } from './config.js';
import { MODE_BUILD, MODE_RESULT, MODE_TEST } from './world.js';
import { spentUnits, unitsLeft } from './parts.js';

const FONT = 'system-ui, "Segoe UI", sans-serif';

// Toolbar geometry, shared with input.js so clicks land on what is drawn.
export const TOOLBAR_CARDS_Y = 706;
export const TOOLBAR_CARD_H = 58;
export const TEST_BUTTONS = [
  { key: 'ball', label: '[B] BALL TEST', x: 1000, y: 770, w: 120, h: 24 },
  { key: 'quake', label: '[T] QUAKE + GALE', x: 1130, y: 770, w: 134, h: 24 },
];

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.stars = [];
    for (let i = 0; i < 90; i++) {
      this.stars.push({ x: (i * 137.5) % FIELD.width, y: (i * 89.3) % 300, r: 0.5 + ((i * 7) % 10) / 12, tw: (i % 5) / 5 });
    }
    // Skyline buildings first, windows second — every window is generated
    // INSIDE its own building's rectangle, so none float in the sky.
    this.buildings = [];
    {
      let x = 0;
      let i = 0;
      while (x < FIELD.width) {
        const w = 60 + ((i * 37) % 70);
        const h = 60 + ((i * 53) % 110);
        this.buildings.push({ x, w, top: GROUND_Y - h, h });
        x += w + 14;
        i++;
      }
    }
    this.windows = [];
    for (const b of this.buildings) {
      const cols = Math.floor((b.w - 8) / 14);
      const rows = Math.floor((b.h - 12) / 20);
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          const lit = ((b.x + c * 7 + r * 13) % 3) !== 0;
          if (!lit) continue;
          this.windows.push({ x: b.x + 7 + c * 14, y: b.top + 9 + r * 20 });
        }
      }
    }
    // Soft dust sprite: a radial gradient, not a solid disc — dust is a haze.
    this.dustSprite = document.createElement('canvas');
    this.dustSprite.width = 64;
    this.dustSprite.height = 64;
    const dc = this.dustSprite.getContext('2d');
    const dg = dc.createRadialGradient(32, 32, 2, 32, 32, 30);
    dg.addColorStop(0, 'rgba(214,178,120,0.85)');
    dg.addColorStop(0.5, 'rgba(214,178,120,0.32)');
    dg.addColorStop(1, 'rgba(214,178,120,0)');
    dc.fillStyle = dg;
    dc.fillRect(0, 0, 64, 64);
  }

  resize(cssW, cssH, dpr) {
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.cssW = cssW; this.cssH = cssH;
  }

  render(world, ui) {
    const ctx = this.ctx;
    const scale = Math.min(this.cssW / FIELD.width, this.cssH / FIELD.height);
    const ox = (this.cssW - FIELD.width * scale) / 2;
    const oy = (this.cssH - FIELD.height * scale) / 2;
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);
    // ---- the yard, through the camera zoom ----
    ctx.save();
    ctx.translate(FIELD.width / 2, FIELD.height / 2);
    ctx.scale(CAMERA.zoom, CAMERA.zoom);
    ctx.translate(-CAMERA.fx, -CAMERA.fy);
    // Camera shake: the yard shudders with the quake and the big hits.
    if (world.shake > 0.1) {
      ctx.translate((Math.random() - 0.5) * world.shake, (Math.random() - 0.5) * world.shake);
    }
    this.drawSky(ctx, world);
    this.drawGround(ctx);
    this.drawCrane(ctx, world);
    this.drawStructure(ctx, world);
    this.drawBall(ctx, world);
    this.drawParticles(ctx, world);
    if (ui.drag) this.drawGhost(ctx, world, ui);
    if (world.mode === MODE_BUILD) this.drawSnapPoints(ctx, world, ui);
    ctx.restore();
    // ---- HUD layer, unzoomed ----
    this.drawHud(ctx, world, ui);
    if (world.mode === MODE_BUILD) this.drawToolbar(ctx, world, ui);
    else if (world.mode === MODE_TEST) this.drawTestStrip(ctx, world, ui);
    else if (world.mode === MODE_RESULT && world.result) this.drawResult(ctx, world);
    // Impact flash + vignette, last so they sit over everything.
    if (world.flash > 0.01) {
      ctx.fillStyle = `rgba(255,240,200,${world.flash * 0.5})`;
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    }
    const vg = ctx.createRadialGradient(640, 400, 320, 640, 400, 780);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.restore();
  }

  // ---- the yard ----
  drawSky(ctx, world) {
    const g = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    g.addColorStop(0, PALETTE.skyTop);
    g.addColorStop(0.55, PALETTE.skyMid);
    g.addColorStop(1, PALETTE.skyLow);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, FIELD.width, GROUND_Y);
    // Stars, twinkling slowly.
    ctx.fillStyle = '#cfe4ee';
    for (const s of this.stars) {
      ctx.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(world.time * 0.7 + s.tw * 6));
      ctx.fillRect(s.x, s.y, s.r, s.r);
    }
    ctx.globalAlpha = 1;
    // Moon glow, low enough to stay inside the zoomed frame, clear of the floodlight.
    const moon = ctx.createRadialGradient(400, 270, 8, 400, 270, 90);
    moon.addColorStop(0, 'rgba(235,240,220,0.9)');
    moon.addColorStop(0.25, 'rgba(220,228,205,0.35)');
    moon.addColorStop(1, 'rgba(220,228,205,0)');
    ctx.fillStyle = moon;
    ctx.fillRect(300, 170, 200, 200);
    ctx.fillStyle = '#e8ecdc';
    ctx.beginPath(); ctx.arc(400, 270, 26, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c9cfba';
    ctx.beginPath(); ctx.arc(392, 264, 5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(410, 278, 7, 0, Math.PI * 2); ctx.fill();
    // Distant skyline with windows locked inside each building.
    for (const b of this.buildings) {
      ctx.fillStyle = PALETTE.skyline;
      ctx.fillRect(b.x, b.top, b.w, b.h);
    }
    ctx.fillStyle = 'rgba(232,168,58,0.75)';
    for (const win of this.windows) {
      ctx.fillRect(win.x, win.y, 4, 6);
    }
    // Scaffolding silhouettes: the upper half is a work site, not empty sky.
    this.drawScaffold(ctx, 30, 460, 80, 240);
    this.drawScaffold(ctx, 150, 320, 110, 380);
    // Floodlight towers washing the pad in amber. Heads sit at y=300 so they
    // stay inside the zoomed frame; cones widen down to the pad.
    for (const fx of [300, 980]) {
      const cone = ctx.createLinearGradient(fx, 300, fx, GROUND_Y);
      cone.addColorStop(0, 'rgba(255,180,58,0.20)');
      cone.addColorStop(1, 'rgba(255,180,58,0.02)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(fx - 8, 300);
      ctx.lineTo(fx + 8, 300);
      ctx.lineTo(fx + 190, GROUND_Y);
      ctx.lineTo(fx - 190, GROUND_Y);
      ctx.closePath();
      ctx.fill();
      // The pole and the floodlight head itself.
      ctx.fillStyle = '#1d2730';
      ctx.fillRect(fx - 3, 300, 6, GROUND_Y - 300);
      ctx.fillRect(fx - 14, 288, 28, 16);
      ctx.fillStyle = PALETTE.flood;
      ctx.beginPath(); ctx.arc(fx, 304, 7, 0, Math.PI * 2); ctx.fill();
    }
  }

  /** A dark scaffold frame with cross-bracing and one amber work light. */
  drawScaffold(ctx, x, top, w, h) {
    ctx.strokeStyle = '#0e1a22';
    ctx.lineWidth = 7;
    ctx.strokeRect(x, top, w, h);
    ctx.lineWidth = 3;
    for (let y = top + 34; y < top + h - 10; y += 44) {
      ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(x + w, y + 44);
      ctx.moveTo(x + w, y); ctx.lineTo(x, y + 44);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(x + w, y);
      ctx.stroke();
    }
    // Hanging work light, warm against the dark frame.
    ctx.fillStyle = '#ffb43a';
    ctx.beginPath(); ctx.arc(x + w / 2, top + 18, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,180,58,0.18)';
    ctx.beginPath(); ctx.arc(x + w / 2, top + 18, 16, 0, Math.PI * 2); ctx.fill();
  }

  drawGround(ctx) {
    ctx.fillStyle = PALETTE.ground;
    ctx.fillRect(0, GROUND_Y, FIELD.width, FIELD.height - GROUND_Y);
    ctx.fillStyle = PALETTE.groundEdge;
    ctx.fillRect(0, GROUND_Y, FIELD.width, 4);
    // Cracks and amber puddle reflections.
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(120, 730); ctx.lineTo(190, 748); ctx.lineTo(260, 738);
    ctx.moveTo(980, 760); ctx.lineTo(1050, 744); ctx.lineTo(1130, 762);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,180,58,0.10)';
    ctx.beginPath(); ctx.ellipse(420, 762, 90, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(1010, 730, 60, 5, 0, 0, Math.PI * 2); ctx.fill();
    // The concrete foundation pad, with hazard striping on its edges.
    ctx.fillStyle = PALETTE.pad;
    ctx.fillRect(PAD.x0, PAD.y0, PAD.x1 - PAD.x0, GROUND_Y - PAD.y0 + 4);
    ctx.fillStyle = PALETTE.padEdge;
    ctx.fillRect(PAD.x0, PAD.y0, PAD.x1 - PAD.x0, 3);
    ctx.save();
    ctx.beginPath(); ctx.rect(PAD.x0, PAD.y0, 14, GROUND_Y - PAD.y0); ctx.clip();
    ctx.fillStyle = '#c9932b';
    for (let y = PAD.y0 - 10; y < GROUND_Y; y += 16) {
      ctx.beginPath();
      ctx.moveTo(PAD.x0, y); ctx.lineTo(PAD.x0 + 14, y + 10); ctx.lineTo(PAD.x0 + 14, y + 18); ctx.lineTo(PAD.x0, y + 8);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    ctx.save();
    ctx.beginPath(); ctx.rect(PAD.x1 - 14, PAD.y0, 14, GROUND_Y - PAD.y0); ctx.clip();
    ctx.fillStyle = '#c9932b';
    for (let y = PAD.y0 - 10; y < GROUND_Y; y += 16) {
      ctx.beginPath();
      ctx.moveTo(PAD.x1, y); ctx.lineTo(PAD.x1 - 14, y + 10); ctx.lineTo(PAD.x1 - 14, y + 18); ctx.lineTo(PAD.x1, y + 8);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    // "SITE 7 — PAD A" on a sign board beside the pad, clear of beams and dust.
    // It sits well left of the pad, where a tower collapsing left still won't bury it.
    ctx.fillStyle = '#1d2730';
    ctx.fillRect(283, 654, 6, 46);
    ctx.fillStyle = '#2c3947';
    ctx.fillRect(250, 620, 72, 34);
    ctx.strokeStyle = PALETTE.amber;
    ctx.lineWidth = 2;
    ctx.strokeRect(250, 620, 72, 34);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `800 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SITE 7', 286, 632);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 10px ${FONT}`;
    ctx.fillText('PAD A', 286, 647);
  }

  drawCrane(ctx, world) {
    const { mastX, jibY, pivotY } = CRANE;
    // The pivot rides the quake with the ground; the jib is drawn to it.
    const pivotX = world.pivot.x;
    ctx.strokeStyle = PALETTE.crane;
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.moveTo(mastX, GROUND_Y); ctx.lineTo(mastX, jibY); ctx.stroke();
    // Lattice cross-bracing on the mast.
    ctx.strokeStyle = PALETTE.craneEdge;
    ctx.lineWidth = 3;
    for (let y = jibY + 30; y < GROUND_Y - 20; y += 44) {
      ctx.beginPath();
      ctx.moveTo(mastX - 16, y); ctx.lineTo(mastX + 16, y + 44);
      ctx.moveTo(mastX + 16, y); ctx.lineTo(mastX - 16, y + 44);
      ctx.stroke();
    }
    ctx.strokeStyle = PALETTE.crane;
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(mastX - 20, jibY); ctx.lineTo(pivotX - 10, jibY); ctx.stroke();
    // Counter-jib and counterweight, right of the mast.
    ctx.beginPath(); ctx.moveTo(mastX, jibY); ctx.lineTo(mastX + 130, jibY); ctx.stroke();
    ctx.fillStyle = PALETTE.crane;
    ctx.fillRect(mastX + 96, jibY, 34, 52);
    // Operator cab + warning light.
    ctx.fillStyle = '#2c3947';
    ctx.fillRect(mastX - 30, jibY + 4, 26, 22);
    ctx.fillStyle = '#ff5d47';
    ctx.beginPath(); ctx.arc(mastX, jibY - 12, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,93,71,0.25)';
    ctx.beginPath(); ctx.arc(mastX, jibY - 12, 11 + Math.sin(world.time * 4) * 3, 0, Math.PI * 2); ctx.fill();
    // Trolley at the pivot + the cable down to the ball.
    ctx.fillStyle = '#39434c';
    ctx.fillRect(pivotX - 12, jibY - 4, 24, 12);
    ctx.strokeStyle = '#c9d4de';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(pivotX, pivotY + 8); ctx.lineTo(world.ball.x, world.ball.y - world.ball.radius); ctx.stroke();
  }

  drawStructure(ctx, world) {
    // Rubble first (it lies on the pad), then cables, beams, wheels, pushers.
    for (const r of world.rubble) {
      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.rotate(r.rot);
      ctx.fillStyle = r.color;
      ctx.fillRect(-r.w / 2, -r.h / 2, r.w, r.h);
      ctx.restore();
    }
    for (const cable of world.cables) {
      ctx.strokeStyle = PARTS.cable.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cable.a.x, cable.a.y);
      const mx = (cable.a.x + cable.b.x) / 2;
      const my = (cable.a.y + cable.b.y) / 2 + 7; // a hint of sag
      ctx.quadraticCurveTo(mx, my, cable.b.x, cable.b.y);
      ctx.stroke();
    }
    for (const beam of world.beams) {
      this.drawBeam(ctx, beam);
    }
    for (const node of world.anchors) {
      ctx.fillStyle = PARTS.joint.color;
      ctx.beginPath(); ctx.arc(node.x, node.y, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = PARTS.joint.dark;
      ctx.beginPath(); ctx.arc(node.x, node.y, 3, 0, Math.PI * 2); ctx.fill();
    }
    for (const p of world.points) {
      if (p.pinned && !world.anchors.includes(p)) {
        ctx.fillStyle = '#c9d4de';
        ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Wheel tracks: faint dashes where a cart has rolled on the pad.
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    for (const wheel of world.wheels) {
      if (!wheel.trail) continue;
      for (const tx of wheel.trail) {
        ctx.fillRect(tx - 6, GROUND_Y - 3, 12, 2);
      }
    }
    for (const wheel of world.wheels) this.drawWheel(ctx, wheel);
    for (const pusher of world.pushers) this.drawPusher(ctx, pusher);
  }

  drawBeam(ctx, beam) {
    const spec = PARTS[beam.material];
    const dx = beam.b.x - beam.a.x;
    const dy = beam.b.y - beam.a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const w = spec.width / 2;
    // Strain shows: a beam near its limit glows hot red-orange at the middle.
    const strain = Math.min(1, Math.abs(beam.strain) / (spec.breakStrain * 0.8));
    if (strain > 0.55) {
      ctx.strokeStyle = `rgba(255,93,71,${((strain - 0.55) * 1.6).toFixed(3)})`;
      ctx.lineWidth = spec.width + 7;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(beam.a.x, beam.a.y); ctx.lineTo(beam.b.x, beam.b.y); ctx.stroke();
    }
    ctx.strokeStyle = spec.dark;
    ctx.lineWidth = spec.width + 2;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(beam.a.x, beam.a.y); ctx.lineTo(beam.b.x, beam.b.y); ctx.stroke();
    ctx.strokeStyle = strain > 0.55 ? '#ff9a3d' : spec.color;
    ctx.lineWidth = spec.width;
    ctx.beginPath(); ctx.moveTo(beam.a.x, beam.a.y); ctx.lineTo(beam.b.x, beam.b.y); ctx.stroke();
    if (beam.material === 'wood') {
      // Grain line down the middle of the plank.
      ctx.strokeStyle = 'rgba(90,60,25,0.6)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(beam.a.x + nx * 1, beam.a.y + ny * 1);
      ctx.lineTo(beam.b.x + nx * 1, beam.b.y + ny * 1);
      ctx.stroke();
    } else {
      // Rivets along a steel beam.
      ctx.fillStyle = 'rgba(40,52,64,0.8)';
      const steps = Math.max(1, Math.floor(len / 34));
      for (let i = 1; i <= steps; i++) {
        const t = i / (steps + 1);
        ctx.beginPath();
        ctx.arc(beam.a.x + dx * t, beam.a.y + dy * t, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Bolt heads at both ends.
    for (const p of [beam.a, beam.b]) {
      ctx.fillStyle = '#d7dee5';
      ctx.beginPath(); ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#5d7086';
      ctx.beginPath(); ctx.arc(p.x, p.y, 1.5, 0, Math.PI * 2); ctx.fill();
    }
    void w;
  }

  drawWheel(ctx, wheel) {
    const n = wheel.node;
    ctx.fillStyle = '#171b1f';
    ctx.beginPath(); ctx.arc(n.x, n.y, wheel.radius, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3a454f';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(n.x, n.y, wheel.radius - 2, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#8b98a5';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const a = wheel.spin + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(n.x, n.y);
      ctx.lineTo(n.x + Math.cos(a) * (wheel.radius - 4), n.y + Math.sin(a) * (wheel.radius - 4));
      ctx.stroke();
    }
    ctx.fillStyle = '#e8b23a';
    ctx.beginPath(); ctx.arc(n.x, n.y, 4, 0, Math.PI * 2); ctx.fill();
  }

  drawPusher(ctx, pusher) {
    const b = pusher.beam;
    const mx = (b.a.x + b.b.x) / 2;
    const my = (b.a.y + b.b.y) / 2;
    const ang = Math.atan2(pusher.dy, pusher.dx);
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(ang);
    ctx.fillStyle = '#e4572e';
    ctx.fillRect(-8, -7, 16, 14);
    ctx.fillStyle = '#2b3138';
    ctx.fillRect(8, -5, 6, 10);
    if (pusher.firing) {
      // A live nozzle: layered flame, bright core, orange edge.
      ctx.fillStyle = 'rgba(255,110,40,0.85)';
      ctx.beginPath();
      ctx.moveTo(14, -6); ctx.lineTo(36 + Math.random() * 10, 0); ctx.lineTo(14, 6);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd97a';
      ctx.beginPath();
      ctx.moveTo(14, -4); ctx.lineTo(30 + Math.random() * 8, 0); ctx.lineTo(14, 4);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  drawBall(ctx, world) {
    const ball = world.ball;
    const g = ctx.createRadialGradient(ball.x - 12, ball.y - 14, 4, ball.x, ball.y, ball.radius + 2);
    g.addColorStop(0, '#5a6b7c');
    g.addColorStop(0.55, '#2c3947');
    g.addColorStop(1, '#141b21');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2); ctx.fill();
    // Hazard chevron band around the ball.
    ctx.save();
    ctx.beginPath(); ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#c9932b';
    for (let i = -2; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(ball.x - ball.radius + i * 26, ball.y - 8);
      ctx.lineTo(ball.x - ball.radius + i * 26 + 13, ball.y - 8);
      ctx.lineTo(ball.x - ball.radius + i * 26 + 5, ball.y + 8);
      ctx.lineTo(ball.x - ball.radius + i * 26 - 8, ball.y + 8);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ball.x, ball.y, ball.radius - 1, Math.PI * 1.05, Math.PI * 1.6); ctx.stroke();
    // Stencilled weight ON the ball, below the band — the crane cable can
    // never slice through it, and it is printed exactly once in the whole game.
    ctx.fillStyle = '#e8eef2';
    ctx.font = `800 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('12 T', ball.x, ball.y + 22);
  }

  drawParticles(ctx, world) {
    for (const p of world.particles.list) {
      const t = 1 - p.age / p.life;
      if (p.kind === 'dust') {
        // Soft haze: a radial-gradient sprite, never a solid disc.
        const s = p.size * 2 * (1 + (1 - t) * 0.8);
        ctx.globalAlpha = Math.min(1, p.shade * t * 1.6);
        ctx.drawImage(this.dustSprite, p.x - s / 2, p.y - s / 2, s, s);
        ctx.globalAlpha = 1;
      } else if (p.kind === 'spark') {
        ctx.strokeStyle = `rgba(255,217,122,${t.toFixed(3)})`;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
        ctx.stroke();
      } else if (p.kind === 'debris') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = Math.min(1, t * 1.5);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
        ctx.globalAlpha = 1;
      } else if (p.kind === 'streak') {
        ctx.strokeStyle = `rgba(190,215,225,${(p.shade * t).toFixed(3)})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.size, p.y);
        ctx.stroke();
      } else if (p.kind === 'flame') {
        ctx.fillStyle = `rgba(255,120,40,${(t * 0.8).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * t * 1.7, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `rgba(255,220,120,${t.toFixed(3)})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * t, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  drawGhost(ctx, world, ui) {
    const drag = ui.drag;
    if (!drag || drag.kind === 'wheel' || drag.kind === 'joint' || drag.kind === 'pusher') return;
    const ok = unitsLeft(world) >= PARTS[drag.kind].cost;
    const len = Math.hypot(drag.x - drag.sx, drag.y - drag.sy);
    const valid = ok && len >= 24 && len <= 320;
    ctx.save();
    ctx.globalAlpha = valid ? 0.85 : 0.4;
    ctx.strokeStyle = valid ? PARTS[drag.kind].color : PALETTE.danger;
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = PARTS[drag.kind].width || 4;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(drag.sx, drag.sy); ctx.lineTo(drag.x, drag.y); ctx.stroke();
    ctx.setLineDash([]);
    // Snap ring at the drag start so the anchor point is visible.
    ctx.beginPath(); ctx.arc(drag.sx, drag.sy, 8, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = valid ? '#e8eef2' : PALETTE.danger;
    ctx.font = `700 13px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.round(len)} px — ${PARTS[drag.kind].cost} unit${PARTS[drag.kind].cost > 1 ? 's' : ''}`, drag.x + 12, drag.y - 10);
    ctx.restore();
  }

  /** Snap points in build mode: every node is a dot, the one under the mouse gets a ring. */
  drawSnapPoints(ctx, world, ui) {
    const mouse = ui.mouse || { x: -999, y: -999 };
    let near = null;
    let nearD = 24;
    for (const p of world.points) {
      const d = Math.hypot(p.x - mouse.x, p.y - mouse.y);
      if (d < nearD) { nearD = d; near = p; }
      ctx.fillStyle = 'rgba(255,180,58,0.5)';
      ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fill();
    }
    if (near) {
      ctx.strokeStyle = PALETTE.amber;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(near.x, near.y, 9 + Math.sin(world.time * 5) * 1.5, 0, Math.PI * 2); ctx.stroke();
    }
  }

  // ---- HUD: one thin strip, every number exactly once ----
  drawHud(ctx, world, ui) {
    ctx.fillStyle = PALETTE.hudBar;
    ctx.fillRect(0, 0, FIELD.width, 38);
    ctx.fillStyle = PALETTE.hudLine;
    ctx.fillRect(0, 38, FIELD.width, 2);
    ctx.textBaseline = 'middle';
    // Left: the name + the contract, once.
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.amber;
    ctx.font = `800 17px ${FONT}`;
    ctx.fillText('WRECKWRIGHT', 16, 20);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 12px ${FONT}`;
    ctx.fillText('SITE 7 · SHIFT 01', 152, 20);
    // Centre: the phase, in words a foreman would use.
    ctx.textAlign = 'center';
    if (world.mode === MODE_TEST) {
      ctx.fillStyle = world.quakeTime > 0 ? PALETTE.danger : PALETTE.text;
      ctx.font = `800 15px ${FONT}`;
      ctx.fillText(this.phaseText(world), 640, 20);
    } else if (world.mode === MODE_BUILD) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `600 13px ${FONT}`;
      ctx.fillText(`DRAG TO PLACE — ${BUDGET}-UNIT BUDGET, THEN TEST IT`, 640, 20);
    } else {
      ctx.fillStyle = PALETTE.teal;
      ctx.font = `700 14px ${FONT}`;
      ctx.fillText('TEST COMPLETE — BREAKDOWN BELOW', 640, 20);
    }
    // Right: budget once, hazards live to its left.
    ctx.textAlign = 'right';
    ctx.fillStyle = world.mode === MODE_BUILD ? PALETTE.text : PALETTE.muted;
    ctx.font = `700 15px ${FONT}`;
    const partsText = `PARTS ${spentUnits(world)}/${BUDGET}`;
    ctx.fillText(partsText, 1264, 20);
    const partsW = ctx.measureText(partsText).width;
    ctx.font = `700 13px ${FONT}`;
    let rx = 1264 - partsW - 18;
    if (world.wind > 0.05) {
      ctx.fillStyle = PALETTE.teal;
      const windText = `WIND ${Math.round(world.wind * 100)}%`;
      ctx.fillText(windText, rx, 20);
      rx -= ctx.measureText(windText).width + 14;
    }
    if (world.quakeTime > 0 || (world.mode === MODE_TEST && world.quakeMagnitude > 0)) {
      ctx.fillStyle = PALETTE.danger;
      ctx.fillText(`QUAKE ${world.quakeMagnitude.toFixed(1)}`, rx, 20);
    }
    void ui;
  }

  /** What the yard is doing right now, in one honest phrase. */
  phaseText(world) {
    if (world.ballParked) return 'BALL PARKED · QUAKE + GALE';
    if (world.quakeTime > 0) return `QUAKE ${world.quakeMagnitude.toFixed(1)} · GALE ${Math.round(world.wind * 100)}%`;
    // A hard hit lands as IMPACT while the dust is still in the air.
    if (world.testTime > 0.3 && world.time - world.lastImpactAt < 0.8) return 'IMPACT · 12 T STRIKE';
    if (world.ballSpeedMs > 8) return 'IMPACT · 12 T STRIKE';
    if (world.ballSpeedMs > 1.5) return 'SWING LIVE · 12 T';
    if (world.testTime < 0.5) return 'BALL RELEASED';
    return 'SETTLING…';
  }

  /** One mini icon per part, drawn on its toolbar card. */
  drawPartIcon(ctx, key, x, y) {
    ctx.save();
    ctx.translate(x, y);
    if (key === 'steel') {
      ctx.fillStyle = PARTS.steel.color;
      ctx.fillRect(0, 8, 26, 8);
      ctx.fillStyle = 'rgba(40,52,64,0.8)';
      ctx.beginPath(); ctx.arc(6, 12, 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(20, 12, 1.8, 0, Math.PI * 2); ctx.fill();
    } else if (key === 'wood') {
      ctx.fillStyle = PARTS.wood.color;
      ctx.fillRect(0, 9, 26, 7);
      ctx.strokeStyle = 'rgba(90,60,25,0.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(2, 12.5); ctx.lineTo(24, 12.5); ctx.stroke();
    } else if (key === 'cable') {
      ctx.strokeStyle = PARTS.cable.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 6);
      ctx.quadraticCurveTo(13, 22, 26, 6);
      ctx.stroke();
    } else if (key === 'joint') {
      ctx.fillStyle = PARTS.joint.color;
      ctx.beginPath(); ctx.arc(13, 12, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = PARTS.joint.dark;
      ctx.beginPath(); ctx.arc(13, 12, 3.5, 0, Math.PI * 2); ctx.fill();
    } else if (key === 'wheel') {
      ctx.fillStyle = '#171b1f';
      ctx.beginPath(); ctx.arc(13, 12, 10, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#8b98a5';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.moveTo(13, 12);
        ctx.lineTo(13 + Math.cos(a) * 8, 12 + Math.sin(a) * 8);
        ctx.stroke();
      }
      ctx.fillStyle = '#e8b23a';
      ctx.beginPath(); ctx.arc(13, 12, 2.5, 0, Math.PI * 2); ctx.fill();
    } else if (key === 'pusher') {
      ctx.fillStyle = '#e4572e';
      ctx.fillRect(2, 6, 14, 12);
      ctx.fillStyle = '#ffd97a';
      ctx.beginPath();
      ctx.moveTo(16, 9); ctx.lineTo(26, 12); ctx.lineTo(16, 15);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  drawToolbar(ctx, world, ui) {
    const y = TOOLBAR_CARDS_Y;
    const cardW = 172;
    const gap = 8;
    const totalW = PART_ORDER.length * cardW + (PART_ORDER.length - 1) * gap;
    let x = (FIELD.width - totalW) / 2;
    ctx.fillStyle = 'rgba(8,15,20,0.78)';
    ctx.fillRect(0, y - 6, FIELD.width, 100);
    ctx.fillStyle = PALETTE.hudLine;
    ctx.fillRect(0, y - 6, FIELD.width, 2);
    for (const key of PART_ORDER) {
      const spec = PARTS[key];
      const afford = unitsLeft(world) >= spec.cost;
      const selected = ui.selected === key;
      ctx.fillStyle = selected ? 'rgba(255,180,58,0.22)' : 'rgba(255,255,255,0.05)';
      ctx.strokeStyle = selected ? PALETTE.amber : 'rgba(255,255,255,0.18)';
      ctx.lineWidth = selected ? 2 : 1;
      ctx.beginPath();
      ctx.roundRect(x, y, cardW, TOOLBAR_CARD_H, 8);
      ctx.fill(); ctx.stroke();
      this.drawPartIcon(ctx, key, x + 8, y + 8);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = afford ? PALETTE.text : 'rgba(147,165,177,0.6)';
      ctx.font = `800 13px ${FONT}`;
      ctx.fillText(`[${spec.key}] ${spec.name}`, x + 40, y + 16);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `600 11px ${FONT}`;
      const hint = key === 'steel' ? 'strong · snaps late'
        : key === 'wood' ? 'cheap · snaps early'
        : key === 'cable' ? 'pulls only · drag it'
        : key === 'joint' ? 'pins a node'
        : key === 'wheel' ? 'click a node to roll'
        : 'fires in bursts';
      ctx.fillText(hint, x + 10, y + 40);
      ctx.fillStyle = afford ? PALETTE.amber : PALETTE.danger;
      ctx.font = `800 12px ${FONT}`;
      ctx.textAlign = 'right';
      ctx.fillText(`${spec.cost} UNIT${spec.cost > 1 ? 'S' : ''}`, x + cardW - 10, y + 40);
      ctx.textAlign = 'left';
      x += cardW + gap;
    }
    // Hint line, clear of the cards — and the two real test-mode buttons.
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 12px ${FONT}`;
    ctx.fillText('RIGHT-CLICK A PART TO REMOVE IT · DRAG BETWEEN SNAP POINTS', 16, 782);
    for (const btn of TEST_BUTTONS) {
      const isQuake = btn.key === 'quake';
      ctx.fillStyle = isQuake ? 'rgba(95,211,192,0.14)' : 'rgba(255,180,58,0.16)';
      ctx.strokeStyle = isQuake ? PALETTE.teal : PALETTE.amber;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(btn.x, btn.y, btn.w, btn.h, 6);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = isQuake ? PALETTE.teal : PALETTE.amber;
      ctx.font = `800 12px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(btn.label, btn.x + btn.w / 2, btn.y + btn.h / 2 + 0.5);
    }
    ctx.textAlign = 'left';
  }

  drawTestStrip(ctx, world, ui) {
    const y = 758;
    ctx.fillStyle = 'rgba(8,15,20,0.78)';
    ctx.fillRect(0, y, FIELD.width, 42);
    ctx.fillStyle = PALETTE.hudLine;
    ctx.fillRect(0, y, FIELD.width, 2);
    ctx.textBaseline = 'middle';
    // Left: the clock — how long the test has run, how long is left.
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 13px ${FONT}`;
    const left = Math.max(0, TEST_SECONDS - world.testTime);
    ctx.fillText(`T+${world.testTime.toFixed(1)}s · ${left.toFixed(1)}s LEFT`, 16, y + 21);
    // Centre-left: the honest score line — standing, lean, height, score.
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 13px ${FONT}`;
    ctx.fillText(
      `STANDING ${world.standingPct}% · TILT ${Math.round(world.tiltDeg)}° · ${world.heightMetres.toFixed(1)} M · SCORE ${world.score}`,
      190, y + 21,
    );
    // Centre-right: impact telemetry — ball speed, peak strain, beams snapped.
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 13px ${FONT}`;
    ctx.fillText(
      `BALL ${world.ballSpeedMs.toFixed(1)} m/s · STRAIN ${Math.round(Math.min(1.5, world.peakStrain) * 100)}% · SNAPPED ${world.snapped}`,
      520, y + 21,
    );
    // Live keys, so the strip never advertises a dead button.
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 11px ${FONT}`;
    ctx.fillText(`[Q] QUAKE · [W] WIND ${world.wind > 0.05 ? 'ON' : 'OFF'} · [R] RESET`, 790, y + 21);
    // Grade bar: the score against the A-grade target, with the target ticked.
    const gx = 1010;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 11px ${FONT}`;
    ctx.fillText('TARGET 70', gx, y + 21);
    const barX = gx + 62;
    const barW = 90;
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(barX, y + 16, barW, 8);
    ctx.fillStyle = PALETTE.amber;
    ctx.fillRect(barX, y + 16, barW * Math.min(1, world.score / 100), 8);
    ctx.fillStyle = PALETTE.text;
    ctx.fillRect(barX + barW * 0.7 - 1, y + 14, 2, 12);
    ctx.fillStyle = PALETTE.amber;
    ctx.font = `800 12px ${FONT}`;
    ctx.fillText(`GRADE ${WorldRatingLetter(world.score)}`, barX + barW + 8, y + 21);
    void ui;
  }

  drawResult(ctx, world) {
    const r = world.result;
    // A full-width bottom bar, like the toolbar — the yard stays visible above it.
    ctx.fillStyle = 'rgba(8,15,20,0.88)';
    ctx.fillRect(0, 700, FIELD.width, 100);
    ctx.fillStyle = PALETTE.amber;
    ctx.fillRect(0, 700, FIELD.width, 2);
    ctx.textBaseline = 'middle';
    // Left: the score and the rating, big.
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.amber;
    ctx.font = `800 26px ${FONT}`;
    ctx.fillText(`SCORE ${r.score}`, 16, 736);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 13px ${FONT}`;
    ctx.fillText(`RATING ${r.rating}`, 16, 768);
    // Centre: the breakdown — every number behind the score.
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 15px ${FONT}`;
    ctx.fillText(`STANDING ${r.standing}% · TILT ${r.tilt}° · HEIGHT ${r.heightM.toFixed(1)} M`, 640, 736);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 12px ${FONT}`;
    ctx.fillText(`${r.beamsLeft} OF ${r.beamsBuilt} TOWER BEAMS INTACT · SNAPPED ${r.snapped} · PEAK STRAIN ${r.peakStrain}%`, 640, 768);
    // Microtext: why intact beams and standing differ — the lean discounts
    // the intact count, and the score blends standing with height.
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 10px ${FONT}`;
    ctx.fillText('STANDING = INTACT BEAMS, DISCOUNTED BY LEAN · SCORE = 60% STANDING + 40% HEIGHT', 640, 790);
    // Right: what to do next.
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.amber;
    ctx.font = `800 13px ${FONT}`;
    ctx.fillText('[SPACE] EDIT BLUEPRINT', 1264, 736);
    ctx.fillStyle = PALETTE.teal;
    ctx.fillText('[N] NEXT HAZARD', 1264, 768);
    ctx.textAlign = 'left';
  }
}

/** The grade letter for a score, without the rating's long name. */
function WorldRatingLetter(score) {
  if (score >= 85) return 'S';
  if (score >= 70) return 'A';
  if (score >= 50) return 'B';
  if (score >= 30) return 'C';
  return 'D';
}
