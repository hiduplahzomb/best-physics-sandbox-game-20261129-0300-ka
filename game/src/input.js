// Mouse + keyboard: build by dragging between snap points, test with Space/B
// (ball) or T (quake + gale), quake with Q, wind with W, rebuild with R.
// Right-click removes a part. Every coordinate is converted into the game's
// 1280x800 field first — and into world coordinates through the camera zoom
// before it touches the physics, since the yard is drawn zoomed.
import { FIELD, PARTS, PART_ORDER, screenToWorld } from './config.js';
import { MODE_BUILD, MODE_RESULT, MODE_TEST } from './world.js';
import { nearestNode, placeAnchor, placePusher, placeSpan, placeWheel, removeAt, snapPoint } from './parts.js';
import { TEST_BUTTONS, TOOLBAR_CARDS_Y, TOOLBAR_CARD_H } from './render.js';

export class Input {
  constructor(canvas, world, ui) {
    this.canvas = canvas;
    this.world = world;
    this.ui = ui;
    canvas.addEventListener('mousedown', (e) => this.onDown(e));
    canvas.addEventListener('mousemove', (e) => this.onMove(e));
    canvas.addEventListener('mouseup', (e) => this.onUp(e));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  /** Screen pixels -> unzoomed field coordinates (HUD and toolbar live here). */
  toField(e) {
    const rect = this.canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / FIELD.width, rect.height / FIELD.height);
    const ox = (rect.width - FIELD.width * scale) / 2;
    const oy = (rect.height - FIELD.height * scale) / 2;
    return {
      x: (e.clientX - rect.left - ox) / scale,
      y: (e.clientY - rect.top - oy) / scale,
    };
  }

  /** Screen pixels -> world coordinates (the zoomed yard: beams, nodes, ball). */
  toWorld(e) {
    const f = this.toField(e);
    return screenToWorld(f.x, f.y);
  }

  inToolbar(y) { return y >= 700; }

  onDown(e) {
    const f = this.toField(e);
    const { world, ui } = this;
    if (world.mode === MODE_BUILD && this.inToolbar(f.y)) {
      this.clickToolbar(f.x, f.y);
      return;
    }
    const { x, y } = this.toWorld(e);
    if (e.button === 2) {
      if (world.mode === MODE_BUILD) removeAt(world, x, y);
      return;
    }
    if (world.mode !== MODE_BUILD) return;
    const sel = ui.selected;
    if (sel === 'wheel') { placeWheel(world, x, y); return; }
    if (sel === 'joint') { placeAnchor(world, x, y); return; }
    if (sel === 'pusher') { placePusher(world, x, y); return; }
    // Beams and cables start a drag from the nearest node, or a fresh snapped point.
    const node = nearestNode(world, x, y);
    const start = node ? { x: node.x, y: node.y } : snapPoint(x, y);
    ui.drag = { kind: sel, sx: start.x, sy: start.y, x, y };
  }

  onMove(e) {
    const { world, ui } = this;
    const w = this.toWorld(e);
    ui.mouse = { x: w.x, y: w.y };
    if (ui.drag) {
      ui.drag.x = w.x;
      ui.drag.y = w.y;
    }
    void world;
  }

  onUp(e) {
    const { world, ui } = this;
    const drag = ui.drag;
    ui.drag = null;
    if (!drag || world.mode !== MODE_BUILD) return;
    const { x, y } = this.toWorld(e);
    const start = nearestNode(world, drag.sx, drag.sy);
    const end = nearestNode(world, x, y);
    const a = start ? { x: start.x, y: start.y } : snapPoint(drag.sx, drag.sy);
    const b = end ? { x: end.x, y: end.y } : snapPoint(x, y);
    placeSpan(world, drag.kind, a.x, a.y, b.x, b.y);
  }

  clickToolbar(x, y) {
    // The two test-mode buttons first: they are real controls, not decoration.
    for (const btn of TEST_BUTTONS) {
      if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
        if (btn.key === 'ball') this.world.startTest();
        else this.world.startQuakeTest();
        return;
      }
    }
    if (y < TOOLBAR_CARDS_Y || y > TOOLBAR_CARDS_Y + TOOLBAR_CARD_H) return;
    const cardW = 172;
    const gap = 8;
    const totalW = PART_ORDER.length * cardW + (PART_ORDER.length - 1) * gap;
    let cx = (FIELD.width - totalW) / 2;
    for (const key of PART_ORDER) {
      if (x >= cx && x <= cx + cardW) {
        this.ui.selected = key;
        return;
      }
      cx += cardW + gap;
    }
  }

  onKey(e) {
    const { world, ui } = this;
    if (e.key >= '1' && e.key <= '6') {
      const key = PART_ORDER[Number(e.key) - 1];
      if (key) ui.selected = key;
      return;
    }
    if (e.key === ' ') {
      e.preventDefault();
      if (world.mode === MODE_BUILD) world.startTest();
      else if (world.mode === MODE_RESULT) world.backToBuild();
      return;
    }
    const k = e.key.toLowerCase();
    if (k === 'b') {
      if (world.mode === MODE_BUILD) world.startTest();
      return;
    }
    if (k === 'q') {
      if (world.mode === MODE_TEST) world.triggerQuake(6.2);
      return;
    }
    if (k === 'w') {
      world.setWind(world.wind > 0.05 ? 0 : 0.7);
      return;
    }
    if (k === 'r') {
      world.backToBuild();
      return;
    }
    // T: the quake + gale test — the ball stays parked, the ground does the damage.
    if (k === 't' && world.mode === MODE_BUILD) world.startQuakeTest();
    // N: from a result, jump straight into the next hazard on the same blueprint.
    if (k === 'n' && world.mode === MODE_RESULT) world.nextHazard();
    void PARTS;
  }
}
