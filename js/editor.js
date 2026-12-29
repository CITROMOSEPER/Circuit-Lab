'use strict';
// Schematic canvas: rendering, hit-testing and direct manipulation.
//
// Built for touch first, and just as good with a mouse, a pen and a keyboard (gestures from Whiteboard):
//   one finger      on a part: move it · on a terminal: draw a wire · on empty board: pan (with momentum)
//   tap             select, flip a switch · tap empty board: deselect
//   double tap      on a part: edit its values · on empty board: paste there
//   press and hold  on a part: its menu · on empty board: box-select (lift without moving: the board's menu)
//   two fingers     pinch to zoom and pan · a quick two-finger tap undoes, three fingers redo
//   while dragging  tap with a second finger to rotate what you hold
//   a stylus        works like a mouse; the hand resting on the screen is ignored while it writes
// Mouse: drag empty board to box-select, right/middle drag or Space+drag to pan, wheel to zoom.

const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable", "Segoe UI", system-ui, sans-serif';
const MIN_SCALE = 2, MAX_SCALE = 160, BASE_SCALE = 24;
const LONG_PRESS = 480;
const TAP_TOGETHER = 140, TAP_APART = 36, TAP_SPAN = 300;      // ms, px, px (multi-finger taps)
const JUMP = 60, JUMP_SPEED = 3;                                 // touch glitches: px, px/ms
const PINCH_MIN = 40;

const hexToRgb = (h) => {
  h = h.trim();
  if (h.startsWith('rgb')) return h.match(/[\d.]+/g).slice(0, 3).map(Number);
  h = h.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

function distToSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const L = dx * dx + dy * dy;
  let t = L ? ((px - x1) * dx + (py - y1) * dy) / L : 0;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

const PRINT_COLORS = { bg: '#ffffff', grid: 'rgba(0,0,0,0.16)', fg: '#111111', muted: '#444444', accent: '#0071e3', wire: '#111111', dot: '#f5a300', panel: '#ffffff', on: '#0071e3', tip: '#fff', tipInk: '#111' };

/** whether (x, y) lies on a straight wire, between its ends (a T-junction there) */
function pointOnWire(w, x, y) {
  if (w.x1 === w.x2) return x === w.x1 && y > Math.min(w.y1, w.y2) && y < Math.max(w.y1, w.y2);
  if (w.y1 === w.y2) return y === w.y1 && x > Math.min(w.x1, w.x2) && x < Math.max(w.x1, w.x2);
  return false;
}

/* ---------- where the parts' names and values go ---------- */

/** What is written beside a part: its name, its value (either may be missing). */
function labelLines(c, names, el, sim) {
  const d = TYPES[c.type], v = d?.label ? d.label(c, el, sim) : '';
  return [names && c.name, v].filter(Boolean).map(String);
}
/* A place for each part's label: on the side the part asks for (labelOff), in one line, unless something is
   there; then in two lines, or on another side, whichever hides the least. o: { size (in grid units), names,
   el(c), sim }. Gives a Map of id → { x, y, align, base, stack, middles() }. */
function placeLabels(comps, wires, o) {
  const out = new Map(), placed = new Map(), size = o.size, lh = size * 1.2;
  const boxes = comps.filter((c) => TYPES[c.type]).map((c) => [c.id, ...worldBox(c)]);
  const lines = wires.map((w) => [Math.min(w.x1, w.x2) - 0.08, Math.min(w.y1, w.y2) - 0.08, Math.max(w.x1, w.x2) + 0.08, Math.max(w.y1, w.y2) + 0.08]);
  const meet = (r, x1, y1, x2, y2) => Math.max(0, Math.min(r[2], x2) - Math.max(r[0], x1)) * Math.max(0, Math.min(r[3], y2) - Math.max(r[1], y1));
  const work = [];
  for (const c of comps) {
    const d = TYPES[c.type];
    if (!d || d.annotation) continue;
    const t = labelLines(c, o.names, o.el?.(c), o.sim);
    if (!t.length) continue;
    const wide = t.map((s, i) => textW(s, size)), live = d.liveLabel ? textW('−00.0 mV', size) : 0;
    if (live) wide[wide.length - 1] = Math.max(wide[wide.length - 1], live);
    const b = worldBox(c), off = (typeof d.labelOff === 'function' ? d.labelOff(c) : d.labelOff) || [0, -1.2], [wx, wy] = xf(c, off[0], off[1]);
    const dx = wx - c.x, dy = wy - c.y, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    const first = Math.abs(dx) > Math.abs(dy) + 0.01 ? (dx > 0 ? 'r' : 'l') : Math.abs(dy) > 0.01 ? (dy < 0 ? 't' : 'b') : 'c';
    const spots = [[first, wx, wy, 0]];
    const other = { r: 'ltb', l: 'rtb', t: 'blr', b: 'tlr', c: 'tbrl' }[first];
    for (const s of other) spots.push(s === 'r' ? [s, b[2] + 0.35, cy, 0.4] : s === 'l' ? [s, b[0] - 0.35, cy, 0.4] : s === 't' ? [s, cx, b[1] - 0.25, 0.5] : [s, cx, b[3] + 0.25, 0.5]);
    if (first === 'r' || first === 'l') for (const s of [-1.1, 1.1]) spots.push([first, wx, wy + s, 0.3], [other[0], other[0] === 'r' ? b[2] + 0.35 : b[0] - 0.35, cy + s, 0.5]);
    const all = [];
    for (const stack of t.length > 1 ? [false, true] : [false]) for (const [s, x, y, cost] of spots) {
      const w = stack ? Math.max(...wide) : wide.reduce((a, q) => a + q, 0) + (t.length > 1 ? textW('  ', size) : 0), h = lh * (stack ? t.length : 1);
      const align = s === 'r' ? 'left' : s === 'l' ? 'right' : 'center', base = s === 't' ? 'bottom' : s === 'b' ? 'top' : 'middle';
      const l = align === 'left' ? x : align === 'right' ? x - w : x - w / 2, top = base === 'bottom' ? y - h : base === 'top' ? y : y - h / 2;
      const r = [l, top, l + w, top + h];
      let fixed = cost * 0.12 + (stack ? 0.02 : 0);
      for (const [id, ...q] of boxes) if (id !== c.id) fixed += meet(r, ...q) * 2;
      for (const q of lines) fixed += meet(r, ...q) * 6;
      const mx = (r[0] + r[2]) / 2, rows = stack ? [top + lh / 2, top + 1.5 * lh] : null;
      all.push({ x, y, align, base, stack, r, fixed, middles: () => (rows ? [[mx, rows[0]], [mx, rows[1]]] : [[l + wide[0] / 2, top + lh / 2], [r[2] - wide[wide.length - 1] / 2, top + lh / 2]]) });
    }
    work.push([c.id, all]);
  }
  // Each takes its best place; then once more, knowing where the others went.
  for (let round = 0; round < 3; round++) for (const [id, all] of work) {
    let best = null, least = Infinity;
    for (const p of all) {
      let cost = p.fixed;
      if (cost < least) for (const [k, q] of placed) if (k !== id) cost += meet(p.r, ...q) * 4;
      if (cost < least - 1e-9) { least = cost; best = p; }
    }
    placed.set(id, best.r); out.set(id, best);
  }
  return out;
}

class Editor {
  constructor(canvas, app) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.app = app;
    this.scale = BASE_SCALE;
    this.ox = 0; this.oy = 0;
    this.sel = new Set();
    this.tool = 'select';
    this.drag = null;
    this.hover = null;
    this.placing = null;
    this.pinSel = null;            // a sheet block's pin, selected on its own: { comp, id }
    this.laser = { el: document.getElementById('laser'), trail: [] };
    this.touches = new Map();
    this.pokes = new Map();                                    // fingers that press something while another one does: { pointer: the part }
    this.tap = null;
    this.lastTap = null;
    this.penDown = false; this.lastPen = -1e9;
    this.inertia = null;
    this.viewAnim = null;
    this.res = { x: new Spring(0, { response: 0.25, damping: 0.8 }), y: new Spring(0, { response: 0.25, damping: 0.8 }) };
    this.moving = null;
    this.mouse = { sx: 0, sy: 0, inside: false };
    this.vr = 5;
    this.colors = {};
    this.spaceDown = false;
    this.exporting = false;
    this.readColors();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.bind();
  }

  /* ---------------- view ---------------- */

  resize() {
    const r = this.cv.getBoundingClientRect();
    this.dpr = window.devicePixelRatio || 1;
    this.W = r.width; this.H = r.height;
    this.cv.width = Math.round(r.width * this.dpr);
    this.cv.height = Math.round(r.height * this.dpr);
    this.dirty = true;
  }

  readColors() {
    const cs = getComputedStyle(document.documentElement);
    const v = (n) => cs.getPropertyValue(n).trim();
    this.colors = {
      bg: v('--canvas'), paper: v('--canvas'), grid: v('--grid'), gridLine: v('--grid-line'), fg: v('--ink'), muted: v('--ink-2'), accent: v('--accent'),
      wire: v('--wire'), dot: v('--dot'), panel: v('--canvas'), on: v('--accent'), tip: v('--tip'), tipInk: v('--tip-ink'),
    };
    this.rgb = { wire: hexToRgb(this.colors.wire), pos: hexToRgb(v('--pos')), neg: hexToRgb(v('--neg')) };
    // A sheet, as in Whiteboard: what lies outside the page is tinted, the page has a fine edge.
    const c = hexToRgb(this.colors.bg), dark = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] < 128;
    this.colors.outside = dark ? 'rgba(0, 0, 0, 0.32)' : 'rgba(96, 96, 104, 0.13)';
    this.colors.edge = dark ? 'rgba(255, 255, 255, 0.28)' : 'rgba(0, 0, 0, 0.22)';
    this.dirty = true;
  }

  toWorld(sx, sy) { return [(sx - this.ox) / this.scale, (sy - this.oy) / this.scale]; }
  toScreen(wx, wy) { return [wx * this.scale + this.ox, wy * this.scale + this.oy]; }

  get zoom() { return this.scale / BASE_SCALE; }

  zoomAt(sx, sy, factor) {
    if (this.app.settings.zoomLock) return;          // zoom lock (the zoom menu): the wheel and the keys leave the zoom alone
    const ns = clamp(this.scale * factor, MIN_SCALE, MAX_SCALE);
    const [wx, wy] = this.toWorld(sx, sy);
    this.scale = ns;
    this.ox = sx - wx * ns; this.oy = sy - wy * ns;
    this.viewAnim = null;
    this.dirty = true;
    this.app.viewChanged?.();
  }

  /** Zoom to a percentage around the middle of the free area (animated). */
  zoomTo(pct, animate = true) {
    const ins = this.app.insets();
    const cx = ins.left + (this.W - ins.left - ins.right) / 2, cy = ins.top + (this.H - ins.top - ins.bottom) / 2;
    const s = clamp((pct / 100) * BASE_SCALE, MIN_SCALE, MAX_SCALE);
    const [wx, wy] = this.toWorld(cx, cy);
    this.animateTo(s, cx - wx * s, cy - wy * s, animate);
  }

  animateTo(s, ox, oy, animate = true) {
    if (!animate || reducedMotion.value) { this.viewAnim = null; this.scale = s; this.ox = ox; this.oy = oy; this.dirty = true; this.app.viewChanged?.(); return; }
    const mk = (v, t) => { const sp = new Spring(v, { response: 0.45, damping: 1 }); sp.to(t); return sp; };
    this.viewAnim = { s: mk(this.scale, s), x: mk(this.ox, ox), y: mk(this.oy, oy) };
  }

  /* The sideways lock (the button beside undo, on a sheet): the page stays centred left to right;
     moving the board only scrolls it up and down (as in Whiteboard). */
  holdSheetCentre() {
    if (!this.app.hLocked?.()) return;
    const page = pageOf(this.app.circuit.board), ins = this.app.insets();
    const ox = ins.left + (this.W - ins.left - ins.right) / 2 - (page.x + page.w / 2) * this.scale;
    if (Math.abs(ox - this.ox) > 0.01) { this.ox = ox; this.dirty = true; }
    if (this.inertia) this.inertia.vx = 0;
  }

  /** Bounds of everything on the board, in grid units, or null. */
  contentBounds() {
    const c = this.app.circuit;
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const comp of c.components) { const b = worldBox(comp); x1 = Math.min(x1, b[0]); y1 = Math.min(y1, b[1]); x2 = Math.max(x2, b[2]); y2 = Math.max(y2, b[3]); }
    for (const w of c.wires) { x1 = Math.min(x1, w.x1, w.x2); y1 = Math.min(y1, w.y1, w.y2); x2 = Math.max(x2, w.x1, w.x2); y2 = Math.max(y2, w.y1, w.y2); }
    for (const p of c.pictures || []) { x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y); x2 = Math.max(x2, p.x + p.w); y2 = Math.max(y2, p.y + p.h); }
    return Number.isFinite(x1) ? [x1, y1, x2, y2] : null;
  }

  /** Animate the view to fit the circuit, or the page on a sheet (critically damped spring). */
  fit(animate = true, what = 'auto') {
    const page = pageOf(this.app.circuit.board);
    let b = what !== 'circuit' && page ? [page.x, page.y, page.x + page.w, page.y + page.h] : this.contentBounds();
    if (!b) b = page ? [page.x, page.y, page.x + page.w, page.y + page.h] : null;
    const ins = this.app.insets();
    if (!b) {                                         // nothing on an endless board: 100 %, around the origin
      const cx = ins.left + (this.W - ins.left - ins.right) / 2, cy = ins.top + (this.H - ins.top - ins.bottom) / 2;
      this.animateTo(BASE_SCALE, cx, cy, animate);
      return;
    }
    const [x1, y1, x2, y2] = b;
    const pad = page && what !== 'circuit' ? 24 : 56;
    const aw = Math.max(80, this.W - ins.left - ins.right - pad * 2), ah = Math.max(80, this.H - ins.top - ins.bottom - pad * 2);
    const s = clamp(Math.min(aw / Math.max(x2 - x1, 4), ah / Math.max(y2 - y1, 4)), MIN_SCALE, 44);
    const cx = ins.left + pad + aw / 2, cy = ins.top + pad + ah / 2;
    this.animateTo(s, cx - ((x1 + x2) / 2) * s, cy - ((y1 + y2) / 2) * s, animate);
  }

  /* ---------------- hit testing ---------------- */

  hitTerminal(wx, wy, touch) {
    const r = Math.max(0.45, (touch ? 14 : 8) / this.scale);
    const comps = this.app.circuit.components;
    let best = null, bd = r;
    for (let i = comps.length - 1; i >= 0; i--) {
      if (Live.heldByOther(comps[i].id)) continue;      // (someone else is working on it)
      const tp = termPos(comps[i]);
      for (let k = 0; k < tp.length; k++) {
        const d = Math.hypot(tp[k][0] - wx, tp[k][1] - wy);
        if (d < bd) { bd = d; best = { comp: comps[i], k, x: tp[k][0], y: tp[k][1] }; }
      }
    }
    return best;
  }
  hitComp(wx, wy, touch) {
    const comps = this.app.circuit.components;
    const pad = touch ? Math.max(0.25, 6 / this.scale) : 0.25;
    for (let i = comps.length - 1; i >= 0; i--) {
      const c = comps[i];
      if (Live.heldByOther(c.id)) continue;
      const [lx, ly] = toLocal(c, wx, wy);
      const b = boxOf(c);
      if (lx >= b[0] - pad && lx <= b[2] + pad && ly >= b[1] - pad && ly <= b[3] + pad && (!TYPES[c.type].hit || TYPES[c.type].hit(c, [lx, ly]))) return c;
    }
    return null;
  }
  hitWire(wx, wy, touch) {
    const r = Math.max(0.35, (touch ? 12 : 6) / this.scale);
    const ws = this.app.circuit.wires;
    for (let i = ws.length - 1; i >= 0; i--) {
      const w = ws[i];
      if (!Live.heldByOther(w.id) && distToSeg(wx, wy, w.x1, w.y1, w.x2, w.y2) < r) return w;
    }
    return null;
  }
  hitWireEnd(wx, wy, touch) {
    const r = Math.max(0.4, (touch ? 14 : 7) / this.scale);
    const ws = this.app.circuit.wires;
    for (let i = ws.length - 1; i >= 0; i--) {
      const w = ws[i];
      if (Live.heldByOther(w.id)) continue;
      if (Math.hypot(w.x1 - wx, w.y1 - wy) < r) return { w, end: 1, x: w.x1, y: w.y1 };
      if (Math.hypot(w.x2 - wx, w.y2 - wy) < r) return { w, end: 2, x: w.x2, y: w.y2 };
    }
    return null;
  }
  hitPicture(wx, wy, withLocked = false) {
    const ps = this.app.circuit.pictures || [];
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      if ((withLocked || !p.locked) && !Live.heldByOther(p.id) && wx >= p.x && wx <= p.x + p.w && wy >= p.y && wy <= p.y + p.h) return p;
    }
    return null;
  }
  /** The resize handle of a single selected picture, at screen point. */
  hitHandle(sx, sy, touch) {
    if (this.sel.size !== 1) return null;
    const id = [...this.sel][0];
    const c = this.app.circuit.components.find((q) => q.id === id && q.sheet && TYPES[q.type].hasSheet);
    if (c) {                                         // a sheet block: its bottom right corner resizes it
      const [hx, hy] = this.toScreen(...xf(c, c.sheet.w, c.sheet.h));
      return Math.hypot(hx - sx, hy - sy) < (touch ? 22 : 11) ? { block: c } : null;
    }
    const own = this.app.circuit.components.find((q) => q.id === id && TYPES[q.type].handles);
    if (own) {                                       // a part with drag points of its own (a frame): the nearest one
      const near = TYPES[own.type].handles(own).map((h) => { const [hx, hy] = this.toScreen(...xf(own, h.x, h.y)); return { h, d: Math.hypot(hx - sx, hy - sy) }; }).sort((a, b) => a.d - b.d)[0];
      return near.d < (touch ? 22 : 10) ? { size: own, h: near.h } : null;
    }
    const p = (this.app.circuit.pictures || []).find((q) => q.id === id);
    if (!p) return null;
    const [hx, hy] = this.toScreen(p.x + p.w, p.y + p.h);
    return Math.hypot(hx - sx, hy - sy) < (touch ? 22 : 11) ? p : null;
  }
  /** The pointer over a part's drag point: the way it goes, as the part is turned. */
  gripCursor({ size, h }) { const [ox, oy] = xf(size, 0, 0), [x, y] = xf(size, h.dx, h.dy), dx = x - ox, dy = y - oy; return !dy ? 'ew-resize' : !dx ? 'ns-resize' : dx * dy > 0 ? 'nwse-resize' : 'nesw-resize'; }
  hitAt(wx, wy, touch, withLocked) {
    const t = this.hitTerminal(wx, wy, touch);
    if (t) return { kind: 'term', ...t };
    const c = this.hitComp(wx, wy, touch);
    if (c) return { kind: 'comp', comp: c };
    const w = this.hitWire(wx, wy, touch);
    if (w) return { kind: 'wire', wire: w };
    const p = this.hitPicture(wx, wy, withLocked);
    if (p) return { kind: 'pic', pic: p };
    return null;
  }

  /* ---------------- events ---------------- */

  bind() {
    const cv = this.cv;
    cv.addEventListener('pointerdown', (e) => this.onDown(e));
    cv.addEventListener('pointermove', (e) => this.onMove(e));
    cv.addEventListener('pointerup', (e) => this.onUp(e, false));
    cv.addEventListener('pointercancel', (e) => this.onUp(e, true));
    cv.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'touch') return;
      this.mouse.inside = false; this.hover = null; this.dirty = true;
      this.laserOff();
    });
    cv.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') this.mouse.inside = true; });
    cv.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('gesturestart', (e) => e.preventDefault());
  }

  local(e) { const r = this.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }

  onDown(e) {
    const [sx, sy] = this.local(e);
    const now = performance.now();
    this.app.closeMenus();
    this.inertia = null; this.viewAnim = null;
    if (document.activeElement && document.activeElement !== document.body && document.activeElement.blur) document.activeElement.blur();
    try { this.cv.setPointerCapture(e.pointerId); } catch { /* ignore */ }

    if (e.pointerType === 'touch') {
      if (this.penDown || now - this.lastPen < 400) return;   // the hand resting while a stylus writes
      this.touches.set(e.pointerId, { x: sx, y: sy, sx, sy, t: now });
      const n = this.touches.size;
      const down = { x: sx, y: sy, t: now, size: Math.max(e.width || 0, e.height || 0) };
      if (n === 1) {
        this.tap = { t: now, max: 1, moved: false, dirty: now - this.lastPen < 1000, downs: [down], ups: [] };
        this.begin(e, sx, sy, 'touch');
        return;
      }
      // While one finger holds a key or a knob, others may press more of them (nothing else: no pinching, no undo).
      if (this.drag?.kind === 'poke' || this.pokes.size) {
        this.tap = null;
        const [wx, wy] = this.toWorld(sx, sy), c = this.hitComp(wx, wy, true), at = c && toLocal(c, wx, wy);
        if (c && TYPES[c.type].grabs?.(c, at)) { this.pokes.set(e.pointerId, c); if (TYPES[c.type].interact(c, 'down', at, { id: e.pointerId, shift: e.shiftKey })) this.app.live(true); }
        return;
      }
      if (this.tap) { this.tap.max = Math.max(this.tap.max, n); this.tap.downs.push(down); }
      const d = this.drag;
      // A second finger tapping while the first drags parts: rotate them.
      if (n === 2 && d && d.kind === 'move' && d.moved && d.touch) { d.rotTap = { id: e.pointerId, t: now, x: sx, y: sy }; if (this.tap) this.tap.moved = true; return; }
      if (d && d.kind === 'pinch') return;                      // a third finger: the first two keep the pinch
      // A finger resting still while another taps: that tap toggles what it lands on (like Ctrl and a click).
      const first = [...this.touches].find(([id]) => id !== e.pointerId);
      this.fingerTap = n === 2 && first && now - first[1].t > TAP_TOGETHER && Math.hypot(first[1].x - first[1].sx, first[1].y - first[1].sy) < 12 && this.tool === 'select' && !this.placing && !this.route
        ? { id: e.pointerId, t: now, sx, sy, anchor: first[0], ax: first[1].x, ay: first[1].y } : null;
      this.abandon();
      this.beginPinch();
      return;
    }

    this.touches.clear(); this.tap = null;
    if (e.pointerType === 'pen') { this.penDown = true; this.lastPen = now; }
    if (this.drag) return;
    if (e.button === 2 && this.placing) { this.cancelPlacing(); return; }      // a right click stops putting parts down
    if (e.button === 2 && this.route) { this.endRoute(); return; }            // …and a wire under way
    if (e.button === 1 || e.button === 2 || this.spaceDown || this.tool === 'hand') {
      if (this.spaceDown) this.app.spaceUsed = true;
      this.drag = { kind: 'pan', id: e.pointerId, sx, sy, ox: this.ox, oy: this.oy, hist: [[sx, sy, e.timeStamp]], moved: false, button: e.button };
      this.cv.classList.add('panning');
      return;
    }
    if (e.button !== 0) return;
    this.begin(e, sx, sy, e.pointerType);
  }

  /** What a press starts (one finger, the mouse's left button or a pen). */
  begin(e, sx, sy, ptype) {
    const touch = ptype === 'touch';
    const [wx, wy] = this.toWorld(sx, sy);
    const gx = Math.round(wx), gy = Math.round(wy);
    const base = { id: e.pointerId, sx, sy, wx, wy, moved: false, shift: e.shiftKey, touch, ptype, t0: performance.now() };

    if (this.placing) {
      if (touch || ptype === 'pen') {
        this.drag = { ...base, kind: 'place' }; this.mouse.inside = true; this.ghostTo(wx, wy);
        // pressing and holding still: stop putting parts down (as a right click does)
        clearTimeout(this.holdT);
        this.holdT = setTimeout(() => {
          const d = this.drag;
          if (!d || d.id !== base.id || d.kind !== 'place' || d.moved) return;
          try { navigator.vibrate?.(12); } catch { /* ignore */ }
          this.drag = null;
          this.cancelPlacing();
        }, LONG_PRESS);
        return;
      }
      this.ghostTo(wx, wy);
      this.app.placeFromGhost(e.shiftKey);
      return;
    }
    if (this.route) { this.routeClick(base, wx, wy, touch); return; }
    if (this.pinSel) { this.pinSel = null; this.dirty = true; }      // (a press anywhere else lets go of a selected pin)
    if (this.tool === 'laser') { this.drag = { ...base, kind: 'laser' }; this.laserAt(e.clientX, e.clientY); return; }   // the laser only points
    if (this.tool === 'hand' && touch) { this.startPan(base, true); return; }

    const hp = this.hitHandle(sx, sy, touch);
    if (hp && hp.block) { this.drag = { ...base, kind: 'sheetsize', comp: hp.block }; return; }
    if (hp && hp.size) { this.drag = { ...base, kind: 'partsize', comp: hp.size, h: hp.h }; return; }
    if (hp) { this.drag = { ...base, kind: 'resize', pic: hp, x0: hp.x, y0: hp.y, w0: hp.w, h0: hp.h }; return; }

    if (this.tool === 'wire') {
      const t = this.hitTerminal(wx, wy, touch);
      const p = t ? [t.x, t.y] : clampPoint(this.app.circuit.board, gx, gy);
      this.drag = { ...base, kind: 'wire', x0: p[0], y0: p[1], x1: p[0], y1: p[1], dir: null };
      return;
    }

    const term = this.hitTerminal(wx, wy, touch);
    const comp = this.hitComp(wx, wy, touch);
    // A terminal hit wins unless the pointer is well inside the body of another part
    if (term && !(comp && comp !== term.comp)) {
      this.drag = { ...base, kind: 'wire', x0: term.x, y0: term.y, x1: term.x, y1: term.y, dir: null };
      if (touch) this.armHold(base, { kind: 'term', ...term });
      return;
    }
    // A sheet block's pin (its lead or its name): selected on its own, and dragged along the block's edges.
    const sp = hitSheetPin(this.app.circuit.components, wx, wy, touch ? 0.6 : 0.4);
    if (sp && !(comp && comp !== sp.comp && !term)) {
      this.pinSel = { comp: sp.comp, id: sp.pin.id };
      if (!this.sel.has(sp.comp.id)) this.sel = this.app.withGroups(new Set([sp.comp.id]));
      this.app.selectionChanged();
      this.drag = { ...base, kind: 'pin', comp: sp.comp, pin: sp.pin };
      return;
    }
    this.pinSel = null;
    const end = this.hitWireEnd(wx, wy, touch);
    if (end && this.sel.has(end.w.id)) {
      this.drag = { ...base, kind: 'endpoint', w: end.w, end: end.end };
      return;
    }
    if (comp) {
      const def = TYPES[comp.type];
      const wasSel = this.sel.has(comp.id), ids = this.app.withGroups(new Set([comp.id]));
      const at = toLocal(comp, wx, wy);
      // (a part may keep Shift for itself where it is pressed; and it may not want to be selected by a press there)
      const shy = !!def.shy?.(comp, at);
      if ((e.shiftKey && !(def.shifts && def.grabs?.(comp, at))) || e.ctrlKey || e.metaKey) { this.toggleAt(sx, sy); return; }      // with Ctrl (or Shift): only in or out of the selection
      if (!shy) { if (!wasSel) this.sel = new Set(ids); this.app.selectionChanged(); }
      // A knob to drag (a slider, a joystick): pressed, it moves with the pointer instead of the part.
      if (def.grabs && def.grabs(comp, at)) {
        if (def.interact(comp, 'down', at, { id: e.pointerId, shift: e.shiftKey })) this.app.live(true);
        this.drag = { ...base, kind: 'poke', comp };
        return;
      }
      if (shy) { this.drag = { ...base, kind: 'poke', comp, body: true }; return; }
      if (def.interactive && def.interact(comp, 'down', at)) this.app.live(true);
      this.drag = { ...base, kind: 'move', target: comp, wasSel };
      if (touch && !def.interactive) this.armHold(base, { kind: 'comp', comp });
      if (def.wiper) this.armAdjust(base, comp);
      return;
    }
    if (end) {
      this.drag = { ...base, kind: 'wire', x0: end.x, y0: end.y, x1: end.x, y1: end.y, dir: null };
      return;
    }
    const wire = this.hitWire(wx, wy, touch);
    const pic = !wire && this.hitPicture(wx, wy);
    const item = wire || pic;
    if (item) {
      const wasSel = this.sel.has(item.id), ids = this.app.withGroups(new Set([item.id]));
      if (e.shiftKey || e.ctrlKey || e.metaKey) { this.toggleAt(sx, sy); return; }
      if (!wasSel) this.sel = new Set(ids);
      this.app.selectionChanged();
      this.drag = { ...base, kind: 'move', target: item, wasSel };
      if (touch) this.armHold(base, wire ? { kind: 'wire', wire } : { kind: 'pic', pic });
      return;
    }
    if (!(e.shiftKey || e.ctrlKey || e.metaKey) && this.sel.size) { this.sel.clear(); this.app.selectionChanged(); }
    this.drag = { ...base, kind: 'box', x1: wx, y1: wy, x2: wx, y2: wy, base: new Set(this.sel) };
    if (touch || ptype === 'pen') this.armHold(base, null);        // a finger drags a selection box, as the mouse does; held still, the board's menu
  }

  startPan(base, tapClear) {
    this.drag = { ...base, kind: 'pan', ox: this.ox, oy: this.oy, hist: [[base.sx, base.sy, performance.now()]], tapClear };
    this.cv.classList.add('panning');
  }

  /* Press and hold (touch): on something, its menu; on empty board, box selection. */
  armHold(base, hit) {
    clearTimeout(this.holdT);
    this.holdT = setTimeout(() => {
      const d = this.drag;
      if (!d || d.id !== base.id || d.moved || this.touches.size !== 1) return;
      try { navigator.vibrate?.(12); } catch { /* ignore */ }
      if (hit) {
        if (d.kind === 'move' && hit.kind === 'comp' && TYPES[hit.comp.type].wiper) { d.held = true; return; }   // (held still: its menu when let go; dragged: the wiper moves)
        if (d.kind === 'move' && hit.kind !== 'term') {
          this.drag = null;
          const r = this.cv.getBoundingClientRect();
          this.app.contextMenu(base.sx + r.left, base.sy + r.top, hit);
          return;
        }
        if (d.kind === 'wire') { d.held = true; return; }  // hold on a terminal: still a wire, but its menu if it never moves
      } else if (d.kind === 'box') {
        this.drag = null;
        this.dirty = true;
        const r = this.cv.getBoundingClientRect();
        this.app.contextMenu(base.sx + r.left, base.sy + r.top, null, [base.wx, base.wy]);
      }
    }, LONG_PRESS);
  }

  /* Press and hold on a part with a wiper (a potentiometer, a transformer's tap) for the time set in
     Settings: dragging then moves the wiper along the part. The further the pointer is from the part
     across that direction, the finer each step. */
  armAdjust(base, comp) {
    clearTimeout(this.adjustT);
    const ms = this.app.settings.adjustHold ?? 400;
    if (!(ms >= 0)) return;
    this.adjustT = setTimeout(() => {
      const d = this.drag;
      if (!d || d.id !== base.id || d.kind !== 'move' || d.moved || d.target !== comp) return;
      try { navigator.vibrate?.(10); } catch { /* ignore */ }
      const w = TYPES[comp.type].wiper;
      d.adjust = { last: toLocal(comp, base.wx, base.wy), v: +comp.props[w.key] || 0 };
      // the cursor shows the way the wiper moves, as the part is turned on the board
      const [ax, ay] = xf(comp, w.axis[0], w.axis[1]);
      d.adjust.cursor = Math.abs(ax - comp.x) > Math.abs(ay - comp.y) ? 'ew-resize' : 'ns-resize';
      this.cv.style.cursor = d.adjust.cursor;
      this.dirty = true;
    }, Math.max(0, ms));
  }
  adjustMove(d, wx, wy) {
    const c = d.target, w = TYPES[c.type].wiper, p = toLocal(c, wx, wy), q = d.adjust.last;
    const [ax, ay] = w.axis, along = (p[0] - q[0]) * ax + (p[1] - q[1]) * ay;
    const b = boxOf(c), across = Math.abs(p[0] * -ay + p[1] * ax);
    const half = Math.abs(ax) > Math.abs(ay) ? Math.max(Math.abs(b[1]), Math.abs(b[3])) : Math.max(Math.abs(b[0]), Math.abs(b[2]));
    const fine = 1 / (1 + Math.max(0, across - half) / 2);
    d.adjust.last = p;
    d.adjust.v = clamp(d.adjust.v + (along / w.span) * fine, w.min ?? 0, w.max ?? 1);
    const v = Math.round(d.adjust.v * 1000) / 1000;
    if (v !== c.props[w.key]) { c.props[w.key] = v; d.adjusted = true; this.app.live(); this.app.refreshInspector(); }
  }

  abandon() {
    clearTimeout(this.holdT); clearTimeout(this.adjustT);
    const d = this.drag;
    if (!d) return;
    if (d.kind === 'move' && d.moved) { this.res.x.set(0); this.res.y.set(0); if (d.tied) this.app.cleanupWires(); this.app.commit(); }
    if (d.kind === 'poke' && !d.body && TYPES[d.comp.type].interact(d.comp, 'up', [0, 0], { id: d.id })) this.app.live(true);
    if (d.kind === 'endpoint') { this.app.cleanupWires(); this.app.commit(); }
    if (d.kind === 'resize' || d.kind === 'partsize') this.app.commit();
    if (d.holding) Live.release();
    this.drag = null;
    this.cv.classList.remove('panning');
    this.dirty = true;
  }

  beginPinch() {
    const [ia, ib] = [...this.touches.keys()], a = this.touches.get(ia), b = this.touches.get(ib);
    this.cv.classList.remove('panning');
    this.drag = { kind: 'pinch', a: ia, b: ib, d: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, t: performance.now() };
  }
  movePinch() {
    const p = this.drag, a = this.touches.get(p.a), b = this.touches.get(p.b);
    if (!a || !b) { if (this.touches.size >= 2) this.beginPinch(); return; }
    const now = performance.now(), d = Math.hypot(a.x - b.x, a.y - b.y) || 1, cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
    const jump = Math.hypot(cx - p.cx, cy - p.cy) > JUMP && Math.hypot(cx - p.cx, cy - p.cy) / Math.max(now - p.t, 8) > JUMP_SPEED;
    if (jump || (d > PINCH_MIN && p.d > PINCH_MIN && Math.abs(Math.log(d / p.d)) > 0.7)) { Object.assign(p, { d, cx, cy, t: now }); return; }
    const ratio = d > PINCH_MIN && p.d > PINCH_MIN && !this.app.settings.zoomLock ? clamp(d / p.d, 0.82, 1.22) : 1;
    const s = clamp(this.scale * ratio, MIN_SCALE, MAX_SCALE), k = s / this.scale;
    this.ox = cx - (p.cx - this.ox) * k; this.oy = cy - (p.cy - this.oy) * k; this.scale = s;
    Object.assign(p, { d, cx, cy, t: now });
    this.dirty = true;
    this.app.viewChanged?.();
  }

  /* A two- or three-finger tap: two or three distinct, steady fingers, set down and lifted together. */
  tapCount(t, now) {
    const n = t.downs.length;
    if (t.moved || t.dirty || now - t.t >= 340 || (n !== 2 && n !== 3) || t.max !== n || t.ups.length !== n) return 0;
    if (t.downs[n - 1].t - t.downs[0].t > TAP_TOGETHER || t.ups[n - 1] - t.ups[0] > TAP_TOGETHER) return 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const d = Math.hypot(t.downs[i].x - t.downs[j].x, t.downs[i].y - t.downs[j].y);
      if (d < TAP_APART || d > TAP_SPAN) return 0;
    }
    const sizes = t.downs.map((d) => d.size).filter((s) => s > 1);
    if (sizes.length === n && Math.max(...sizes) > 2.2 * Math.min(...sizes)) return 0;
    return n;
  }

  /** A part's control is being dragged: its value shows in the side tab as it goes (a keyboard's keys are no value). */
  turned(c) { this.app.live(); if (this.sel.has(c.id) && !TYPES[c.type].shifts) this.app.refreshInspector(); }

  onMove(e) {
    const [sx, sy] = this.local(e);
    if (e.pointerType === 'touch') {
      const t = this.touches.get(e.pointerId);
      if (!t) return;
      t.x = sx; t.y = sy;
      if (this.tap && Math.hypot(t.x - t.sx, t.y - t.sy) > 8) this.tap.moved = true;
      const poked = this.pokes.get(e.pointerId);
      if (poked) { this.dirty = true; if (TYPES[poked.type].interact(poked, 'drag', toLocal(poked, ...this.toWorld(sx, sy)), { id: e.pointerId })) this.turned(poked); return; }
      if (this.drag?.kind === 'pinch') { this.movePinch(); return; }
    } else {
      if (e.pointerType === 'pen') this.lastPen = performance.now();
      this.mouse.sx = sx; this.mouse.sy = sy; this.mouse.inside = true;
    }
    const [wx, wy] = this.toWorld(sx, sy);
    const d = this.drag;
    this.dirty = true;

    if (!d) {
      if (e.pointerType === 'touch') return;
      if (this.tool === 'laser') { this.laserAt(e.clientX, e.clientY); return; }
      if (this.route) { this.aimWire(this.route, wx, wy, false); this.armDwell(sx, sy); this.updateHover(wx, wy, e.pointerType === 'pen'); return; }
      if (this.placing) this.ghostTo(wx, wy);
      this.updateHover(wx, wy, e.pointerType === 'pen');
      return;
    }
    if (d.id !== undefined && d.id !== e.pointerId) return;
    if (d.kind === 'poke') {
      d.moved = true;
      if (!d.body && TYPES[d.comp.type].interact(d.comp, 'drag', toLocal(d.comp, wx, wy), { id: d.id })) this.turned(d.comp);
      return;
    }
    if (d.kind === 'move' && d.adjust) { d.moved = true; clearTimeout(this.holdT); this.adjustMove(d, wx, wy); return; }
    const thresh = d.touch ? 9 : 3;
    if (!d.moved && d.sx !== undefined && Math.hypot(sx - d.sx, sy - d.sy) > thresh) {
      d.moved = true;
      clearTimeout(this.holdT); clearTimeout(this.adjustT);
      if (d.kind === 'move') { d.detach = !!e.altKey; this.beginMove(d); }
      else if (!this.holdFor(d)) return;
      if (!this.drag) return;                    // (someone else is working on it)
    }

    switch (d.kind) {
      case 'pan': {
        const l = d.hist[d.hist.length - 1];
        if (d.touch && Math.hypot(sx - l[0], sy - l[1]) > JUMP && Math.hypot(sx - l[0], sy - l[1]) / Math.max(e.timeStamp - l[2], 8) > JUMP_SPEED) {
          d.ox += l[0] - sx; d.oy += l[1] - sy;          // a glitch: re-anchor, don't jump
        }
        this.ox = d.ox + sx - d.sx; this.oy = d.oy + sy - d.sy;
        this.shakeWatch(d, sx, sy);
        d.hist.push([sx, sy, e.timeStamp]);
        if (d.hist.length > 8) d.hist.shift();
        this.app.viewChanged?.();
        break;
      }
      case 'place':
        this.ghostTo(wx, wy);
        break;
      case 'laser':
        this.laserAt(e.clientX, e.clientY);
        break;
      case 'pin': {
        if (!d.moved) break;
        const at = sheetSpot(d.comp, wx, wy, d.pin);
        if (at.side !== d.pin.side || at.pos !== d.pin.pos) { d.pin.side = at.side; d.pin.pos = at.pos; this.app.live(); }
        break;
      }
      case 'wire': {
        this.aimWire(d, wx, wy, d.touch);
        if (d.moved) this.armDwell(sx, sy);
        break;
      }
      case 'endpoint': {
        const t = this.hitTerminal(wx, wy, d.touch);
        const [x, y] = t ? [t.x, t.y] : clampPoint(this.app.circuit.board, Math.round(wx), Math.round(wy));
        this.dragEnd(d, x, y);
        this.app.live();
        break;
      }
      case 'move': {
        if (!d.moved) break;
        const rx = d.axis === 'h' ? 0 : wx - d.wx, ry = d.axis === 'v' ? 0 : wy - d.wy;
        let dx = Math.round(rx / d.snap) * d.snap, dy = Math.round(ry / d.snap) * d.snap;
        [dx, dy] = clampMove(this.app.circuit.board, d.box, dx, dy);
        if (dx !== d.dx || dy !== d.dy) {
          d.dx = dx; d.dy = dy;
          this.applyMove(d, dx, dy);
          this.app.live();
        }
        // 1:1 tracking: the residual sub-grid offset follows the pointer exactly (with wires attached, it
        // goes by whole steps: the wires stay on the grid and at right angles)
        const cl = confined(this.app.circuit.board) || d.tied;
        this.res.x.set(cl ? 0 : clamp(rx - dx, -0.5, 0.5)); this.res.y.set(cl ? 0 : clamp(ry - dy, -0.5, 0.5));
        Live.moveHeld(dx + this.res.x.value, dy + this.res.y.value);     // (the others see it glide along)
        break;
      }
      case 'sheetsize': {
        // Whole steps; never smaller than its pins need.
        const s = d.comp.sheet, [lx, ly] = toLocal(d.comp, wx, wy);
        const need = (sides) => s.pins.filter((p) => sides.includes(p.side)).reduce((a, p) => Math.max(a, p.pos + 1), 2);
        const w = Math.max(need('tb'), Math.round(lx)), h = Math.max(need('lr'), Math.round(ly));
        if (w !== s.w || h !== s.h) { s.w = w; s.h = h; this.app.live(); }
        break;
      }
      case 'partsize': if (TYPES[d.comp.type].resize(d.comp, d.h, ...toLocal(d.comp, wx, wy))) this.app.live(); break;
      case 'resize': {
        const p = d.pic;
        let w = Math.max(1, wx - d.x0), h = Math.max(1, wy - d.y0);
        if (!e.shiftKey) { const k = Math.max(w / d.w0, h / d.h0); w = d.w0 * k; h = d.h0 * k; }
        p.w = Math.round(w * 4) / 4; p.h = Math.round(h * 4) / 4;
        this.app.live();
        break;
      }
      case 'box': {
        d.x2 = wx; d.y2 = wy;
        this.boxSelect(d);
        break;
      }
    }
  }

  /* The board shaken: pulled quickly to and fro (five turns in a second, each after 40 px or more). */
  shakeWatch(d, sx, sy) {
    const s = d.shake ||= { x: { far: sx, dir: 0 }, y: { far: sy, dir: 0 }, turns: [] }, now = performance.now();
    for (const [a, v] of [[s.x, sx], [s.y, sy]]) {
      const by = v - a.far;
      if (!a.dir || Math.sign(by) === a.dir) { if (a.dir || Math.abs(by) > 40) { a.dir = Math.sign(by) || a.dir; a.far = v; } continue; }
      if (Math.abs(by) > 40) { a.dir = -a.dir; a.far = v; s.turns.push(now); }
    }
    s.turns = s.turns.filter((t) => now - t < 1000);
    if (s.turns.length >= 5) { s.turns = []; this.app.shaken(); }
  }

  onUp(e, cancelled) {
    const now = performance.now();
    if (e.pointerType === 'pen') { this.penDown = false; this.lastPen = now; }
    if (e.pointerType === 'touch') {
      const tt = this.touches.get(e.pointerId);
      if (!this.touches.delete(e.pointerId)) return;
      const poked = this.pokes.get(e.pointerId);
      if (poked) {
        this.pokes.delete(e.pointerId); this.dirty = true;
        TYPES[poked.type].interact(poked, 'up', toLocal(poked, ...this.toWorld(...this.local(e))), { id: e.pointerId }); this.app.live(true); this.app.refreshInspector(true); this.app.commit(); return;
      }
      if (this.tap) this.tap.ups.push(now);
      const ft = this.fingerTap;
      if (ft && ft.id === e.pointerId) {
        this.fingerTap = null;
        const a = this.touches.get(ft.anchor);
        if (!cancelled && a && now - ft.t < 450 && Math.hypot(tt.x - ft.sx, tt.y - ft.sy) < 12 && Math.hypot(a.x - ft.ax, a.y - ft.ay) < 12) {
          if (this.tap) this.tap.dirty = true;                    // (not a two-finger tap: no undo)
          this.toggleAt(ft.sx, ft.sy, true);
          this.drag = { kind: 'anchor', id: ft.anchor, touch: true };   // the resting finger: more taps toggle more
          return;
        }
      }
      const d = this.drag;
      if (d?.rotTap && d.rotTap.id === e.pointerId) {
        if (!cancelled && now - d.rotTap.t < 400) this.rotateDuring(d);
        d.rotTap = null;
      } else if (d?.kind === 'pinch') {
        if (this.touches.size >= 2) this.beginPinch();
        else if (this.touches.size === 1) {
          const [id, t] = [...this.touches][0];
          this.drag = { kind: 'pan', id, sx: t.x, sy: t.y, ox: this.ox, oy: this.oy, hist: [[t.x, t.y, e.timeStamp]], moved: true, touch: true };
        } else this.drag = null;
      } else if (d && d.id === e.pointerId) this.endDrag(e, cancelled);
      if (this.touches.size === 0 && this.tap) {
        const n = cancelled ? 0 : this.tapCount(this.tap, now);
        this.tap = null;
        if (n === 2) this.app.undo(); else if (n === 3) this.app.redo();
      }
      return;
    }
    const d = this.drag;
    if (d && (d.id === undefined || d.id === e.pointerId)) this.endDrag(e, cancelled);
  }

  endDrag(e, cancelled) {
    const d = this.drag;
    try { this.endDragHere(e, cancelled); } finally { if (d && d.holding) Live.release(); }
  }
  endDragHere(e, cancelled) {
    clearTimeout(this.holdT); clearTimeout(this.adjustT);
    const d = this.drag;
    this.drag = null;
    this.dirty = true;
    this.cv.classList.remove('panning');
    const [ux, uy] = this.local(e);
    const tapped = !cancelled && !d.moved && Math.hypot(ux - d.sx, uy - d.sy) < (d.touch ? 10 : 4);

    switch (d.kind) {
      case 'anchor':
      case 'swallow':
        return;
      case 'poke': {
        const [wx, wy] = this.toWorld(ux, uy);
        if (!d.body) TYPES[d.comp.type].interact(d.comp, 'up', toLocal(d.comp, wx, wy), { id: d.id });
        else if (!tapped || !TYPES[d.comp.type].interact(d.comp, 'click', toLocal(d.comp, wx, wy))) return;
        this.app.live(true); this.app.refreshInspector(true); this.app.commit();
        return;
      }
      case 'laser':
        if (d.touch) this.laserOff();
        return;
      case 'pan': {
        if (tapped) {
          if (d.button === 2) {
            const [wx, wy] = this.toWorld(d.sx, d.sy);
            this.app.contextMenu(e.clientX, e.clientY, this.hitAt(wx, wy, false, true));
            return;
          }
          if (d.tapClear) {
            const [wx, wy] = this.toWorld(d.sx, d.sy);
            if (this.doubleTap(d, wx, wy, null)) return;
            if (this.sel.size) { this.sel.clear(); this.app.selectionChanged(); }
          }
          return;
        }
        // momentum: project velocity forward (Apple scroll deceleration)
        const h = d.hist;
        if (h.length >= 2 && !reducedMotion.value) {
          const a = h[0], b = h[h.length - 1];
          const dt = (b[2] - a[2]) / 1000;
          if (dt > 0 && e.timeStamp - b[2] < 80) {
            let vx = ((b[0] - a[0]) / dt) * 0.6, vy = ((b[1] - a[1]) / dt) * 0.6;   // a short, light glide
            const v = Math.hypot(vx, vy);
            if (v > 1600) { vx *= 1600 / v; vy *= 1600 / v; }
            if (v > 220) this.inertia = { vx, vy };
          }
        }
        return;
      }
      case 'place': {
        if (cancelled) return;
        const [wx, wy] = this.toWorld(ux, uy);
        this.ghostTo(wx, wy);
        this.app.placeFromGhost(false);
        return;
      }
      case 'wire': {
        clearTimeout(this.dwellT);
        if (d.dir && !cancelled) {
          const joint = this.isJoint(d.x1, d.y1);
          this.app.addWires(this.wireSegs(d));
          if (d.route && !joint) this.startRoute(d.x1, d.y1, d.touch);        // pulled on while routing: it goes on from there
          return;
        }
        if (d.route && !cancelled) { this.startRoute(d.x0, d.y0, d.touch); return; }        // let go where it was pressed (or at its last corner): it follows the pointer from there
        if (tapped && d.held) {
          const [wx, wy] = this.toWorld(d.sx, d.sy);
          this.app.contextMenu(e.clientX, e.clientY, this.hitAt(wx, wy, true));
          return;
        }
        if (tapped) {
          // a tap on a terminal: select its part (and allow a double tap to edit it)
          const [wx, wy] = this.toWorld(d.sx, d.sy);
          const t = this.hitTerminal(wx, wy, d.touch);
          // A click on a connection point (or anywhere, with the wire tool): a wire starts there. It follows
          // the pointer; each click puts a corner down and it goes on from there, until it reaches a
          // connection (or the same spot is clicked twice, or Esc, or a right click).
          if (t || this.tool === 'wire') this.startRoute(d.x0, d.y0, d.touch);
        }
        return;
      }
      case 'endpoint':
        this.app.cleanupWires();
        this.app.commit();
        return;
      case 'pin':
        if (d.moved) { syncSheetPorts(d.comp.sheet); this.app.commit(); this.app.refreshInspector(true); }
        else if (tapped && this.secondTap(d)) this.app.renameSheetPin(d.comp, d.pin.id);
        return;
      case 'resize':
        this.app.commit();
        return;
      case 'partsize':
      case 'sheetsize':
        if (d.moved) { this.app.commit(); this.app.refreshInspector(true); }
        return;
      case 'move': {
        const t = d.target;
        if (d.adjust) {
          this.updateHover(...this.toWorld(ux, uy));
          if (d.adjusted) { this.app.refreshInspector(true); this.app.commit(); return; }
          if (tapped && d.held) { const [wx, wy] = this.toWorld(d.sx, d.sy); this.app.contextMenu(e.clientX, e.clientY, this.hitAt(wx, wy, true)); }
          return;
        }
        if (tapped && d.held) { const [wx, wy] = this.toWorld(d.sx, d.sy); this.app.contextMenu(e.clientX, e.clientY, this.hitAt(wx, wy, true)); return; }
        if (d.moved) {
          this.res.x.to(0); this.res.y.to(0);
          if (d.tied || d.wires?.length) this.app.cleanupWires();          // (one wire per straight run)
          this.app.commit();
        } else {
          if (t.type && TYPES[t.type].interactive) {
            const def = TYPES[t.type], at = toLocal(t, ...this.toWorld(ux, uy));
            const up = def.interact(t, 'up', at);
            const click = !cancelled && def.interact(t, 'click', at);
            if (up || click) { this.app.live(true); this.app.refreshInspector(true); this.app.commit(); }
          }
          if (d.wasSel && !d.shift && this.app.selectedUnits() > 1) { this.sel = this.app.withGroups(new Set([t.id])); this.app.selectionChanged(); }
          if (tapped && !(t.type && TYPES[t.type].interactive)) {
            const [wx, wy] = this.toWorld(d.sx, d.sy);
            this.doubleTap(d, wx, wy, t);
          }
        }
        return;
      }
      case 'box':
        if (d.held && !d.moved && !cancelled) {
          const [wx, wy] = this.toWorld(d.sx, d.sy);
          const r = this.cv.getBoundingClientRect();
          this.app.contextMenu(d.sx + r.left, d.sy + r.top, this.hitAt(wx, wy, true, true), [wx, wy]);
          return;
        }
        if (!d.moved && !cancelled) {
          const [wx, wy] = this.toWorld(d.sx, d.sy);
          if (this.doubleTap(d, wx, wy, null)) return;
        }
        this.app.selectionChanged();
        return;
    }
  }

  /** The second of two quick taps at one spot: edit what is there, or paste on empty board. */
  /** Is this tap the second of two quick ones at one spot? */
  secondTap(d) {
    const now = performance.now(), p = this.lastTap;
    this.lastTap = { t: now, sx: d.sx, sy: d.sy, type: d.ptype };
    if (!p || now - p.t > 380 || p.type !== d.ptype || Math.hypot(d.sx - p.sx, d.sy - p.sy) > (d.touch ? 26 : 8)) return false;
    this.lastTap = null;
    return true;
  }
  doubleTap(d, wx, wy, target) {
    if (!this.secondTap(d)) return false;
    // On a sheet block's edge: a new pin there.
    const edge = target && target.sheet && TYPES[target.type].hasSheet && hitSheetEdge(target, wx, wy, d.touch ? 0.7 : 0.45);
    if (edge) { this.app.addSheetPin(target, edge.side, edge.pos); return true; }
    if (target && target.type && TYPES[target.type].open) { TYPES[target.type].open(this.app, target); return true; }   // a sheet opens
    if (target && target.type) { this.app.editComponent(target); return true; }
    if (target && target.src !== undefined) { this.app.refreshInspector(true); return true; }
    if (!target && this.app.canPaste()) { this.app.paste({ at: [wx, wy] }); return true; }
    return false;
  }

  /* Rotate what the first finger is dragging (a tap with a second finger). */
  rotateDuring(d) {
    if (!d.comps) return;
    const pts = [];
    for (const o of d.comps) pts.push([o.x, o.y]);
    for (const o of d.wires) pts.push([o.x1, o.y1], [o.x2, o.y2]);
    if (!pts.length) return;
    let px, py;
    if (d.comps.length === 1 && !d.wires.length) [px, py] = pts[0];
    else {
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      px = Math.round((Math.min(...xs) + Math.max(...xs)) / 2); py = Math.round((Math.min(...ys) + Math.max(...ys)) / 2);
    }
    const r = (x, y) => [px - (y - py), py + (x - px)];
    if (d.turns) d.turns.push([px, py]);
    d.axis = null;
    for (const o of d.comps) { [o.x, o.y] = r(o.x, o.y); o.c.rot = (o.c.rot + 1) & 3; }
    for (const o of d.wires) { [o.x1, o.y1] = r(o.x1, o.y1); [o.x2, o.y2] = r(o.x2, o.y2); }
    d.box = this.boundsOfMove(d);
    this.applyMove(d, d.dx, d.dy);
    this.app.live();
    try { navigator.vibrate?.(8); } catch { /* ignore */ }
  }

  onWheel(e) {
    e.preventDefault();
    this.inertia = null; this.viewAnim = null;
    this.app.closeMenus();
    const [sx, sy] = this.local(e);
    let dx = e.deltaX, dy = e.deltaY;
    if (e.deltaMode === 1) { dx *= 16; dy *= 16; }
    const [wx, wy] = this.toWorld(sx, sy);
    const c = this.hitComp(wx, wy);
    if (c && TYPES[c.type].wheel && !e.ctrlKey && !e.shiftKey && TYPES[c.type].wheelAt?.(c, toLocal(c, wx, wy)) !== false) {      // (wheelAt: only over its knobs)
      if (TYPES[c.type].wheel(c, Math.sign(dy), toLocal(c, wx, wy))) { this.app.live(true); this.app.refreshInspector(); this.app.commitSoon(); }
      return;
    }
    const mouseWheel = e.deltaMode !== 0 || (dx === 0 && Number.isInteger(dy) && Math.abs(dy) >= 50) || (e.shiftKey && dy === 0 && Math.abs(dx) >= 40);
    if (mouseWheel && e.shiftKey) { this.oy -= dy || dx; this.dirty = true; this.app.viewChanged?.(); return; }
    if (mouseWheel && this.app.settings.zoomLock && !e.ctrlKey && !e.metaKey) { this.oy -= dy; this.dirty = true; return; }   // zoom locked: the wheel scrolls
    if (e.ctrlKey || e.metaKey || mouseWheel) {
      this.zoomAt(sx, sy, Math.exp(-dy * (e.ctrlKey && !mouseWheel ? 0.01 : 0.0015)));
    } else {
      if (this.app.hLocked?.() && Math.abs(dx) > Math.abs(dy)) dy = dx;
      this.ox -= dx; this.oy -= dy;
      this.dirty = true;
      this.app.viewChanged?.();
    }
  }

  updateHover(wx, wy, pen) {
    const h = this.hitAt(wx, wy, pen);
    this.hover = h;
    let cur = 'default', grip = null;
    if (this.tool === 'laser') cur = 'none';                 // the laser's dot is the pointer
    else if (this.placing) cur = 'default';                  // (the part itself follows the pointer)
    else if (this.tool === 'hand') cur = 'grab';
    else if ((grip = this.hitHandle(this.mouse.sx, this.mouse.sy, pen))) cur = grip.size ? this.gripCursor(grip) : 'nwse-resize';
    else if (this.tool === 'wire' || h?.kind === 'term') cur = 'crosshair';
    else if (h?.kind === 'comp') cur = TYPES[h.comp.type].interactive ? 'pointer' : 'grab';
    else if (h?.kind === 'wire' || h?.kind === 'pic') cur = 'move';
    this.cv.style.cursor = cur;
  }

  /* ---------------- placing (parts and stickers) ---------------- */

  startPlacing(type) {
    if (this.route) this.endRoute();
    const d = TYPES[type];
    this.app.setTool('select');
    this.placing = { type, x: 0, y: 0, rot: d.defRot || 0, flip: false, props: defaultProps(type) };
    this.cv.style.cursor = 'default';
    this.dirty = true;
  }
  startPlacingSticker(st) {
    this.app.setTool('select');
    const data = st.data;
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const c of data.components || []) { if (!TYPES[c.type]) continue; const b = worldBox(c); x1 = Math.min(x1, b[0]); y1 = Math.min(y1, b[1]); x2 = Math.max(x2, b[2]); y2 = Math.max(y2, b[3]); }
    for (const w of data.wires || []) { x1 = Math.min(x1, w.x1, w.x2); y1 = Math.min(y1, w.y1, w.y2); x2 = Math.max(x2, w.x1, w.x2); y2 = Math.max(y2, w.y1, w.y2); }
    if (!Number.isFinite(x1)) return;
    this.placing = { sticker: st, data, cx: Math.round((x1 + x2) / 2), cy: Math.round((y1 + y2) / 2), box: [x1, y1, x2, y2], x: 0, y: 0 };
    this.cv.style.cursor = 'default';
    this.dirty = true;
  }
  ghostTo(wx, wy) {
    const p = this.placing;
    if (!p) return;
    let x = Math.round(wx), y = Math.round(wy);
    const board = this.app.circuit.board;
    if (p.sticker) {
      const b = p.box;
      const [ddx, ddy] = clampMove(board, [b[0] - p.cx + x, b[1] - p.cy + y, b[2] - p.cx + x, b[3] - p.cy + y], 0, 0);
      x += ddx; y += ddy;
    } else if (confined(board)) {
      const wb = worldBox({ ...p, x, y });
      const [ddx, ddy] = clampMove(board, wb, 0, 0);
      x += ddx; y += ddy;
    }
    p.x = x; p.y = y;
    this.dirty = true;
  }
  /** Dragging from the dock: follow the pointer in screen coordinates. */
  ghostAt(cx, cy) {
    const r = this.cv.getBoundingClientRect();
    const [wx, wy] = this.toWorld(cx - r.left, cy - r.top);
    this.mouse.sx = cx - r.left; this.mouse.sy = cy - r.top;
    this.mouse.inside = this.overBoard(cx, cy);
    this.ghostTo(wx, wy);
  }
  /** Is this point of the screen the board: the canvas, or something that only floats over it (a message)? */
  overBoard(cx, cy) {
    const o = document.elementFromPoint(cx, cy);
    return o === this.cv || !!o?.closest('#toast, #sel-bar, #banner, .laser');
  }
  dropAt(cx, cy) {
    this.ghostAt(cx, cy);
    if (this.placing) this.app.placeFromGhost(false);
  }
  cancelPlacing() { this.placing = null; this.cv.style.cursor = 'default'; this.dirty = true; this.app.placingChanged?.(); }

  /* ---------------- edit operations ---------------- */

  /* ---------------- drawing wires by clicks ---------------- */
  /** Where a wire being drawn goes now: to the terminal under the pointer, or the nearest grid point. */
  aimWire(w, wx, wy, touch) {
    const t = this.hitTerminal(wx, wy, touch);
    const [x1, y1] = t ? [t.x, t.y] : clampPoint(this.app.circuit.board, Math.round(wx), Math.round(wy));
    w.x1 = x1; w.y1 = y1;
    if (x1 === w.x0 && y1 === w.y0) w.dir = null;
    else if (!w.dir) w.dir = Math.abs(wx - w.x0) >= Math.abs(wy - w.y0) ? 'h' : 'v';
    this.dirty = true;
  }
  startRoute(x, y, touch) {
    this.route = { x0: x, y0: y, x1: x, y1: y, dir: null, touch: !!touch };
    this.cv.style.cursor = 'crosshair';
    this.dirty = true;
    if (!this.app.routeTold) {
      this.app.routeTold = true;
      this.app.toast(touch ? 'Tap to put a corner down · tap a connection to finish · hold still for a corner' : 'Click to put a corner down · click a connection or the same spot again to finish · Esc stops', null, null, 4500);
    }
  }
  endRoute() { this.route = null; clearTimeout(this.dwellT); this.dirty = true; this.app.setCursor?.(); }
  /** Is there something to connect to at this grid point (a terminal, a wire's end or a wire running through)? */
  isJoint(x, y) {
    const c = this.app.circuit;
    for (const comp of c.components) for (const [tx, ty] of termPos(comp)) if (tx === x && ty === y) return true;
    for (const w of c.wires) if ((w.x1 === x && w.y1 === y) || (w.x2 === x && w.y2 === y) || distToSeg(x, y, w.x1, w.y1, w.x2, w.y2) < 1e-9) return true;
    return false;
  }
  /** A press while a wire is under way: it goes to here (and on, unless here is a connection). */
  routeClick(base, wx, wy, touch) {
    const r = this.route, t = this.hitTerminal(wx, wy, touch);
    const [x, y] = t ? [t.x, t.y] : clampPoint(this.app.circuit.board, Math.round(wx), Math.round(wy));
    clearTimeout(this.dwellT);
    if (x === r.x0 && y === r.y0) { this.endRoute(); this.drag = { ...base, kind: 'swallow' }; return; }   // the same spot again: done
    this.aimWire(r, wx, wy, touch);
    r.x1 = x; r.y1 = y;
    if (!r.dir) r.dir = Math.abs(x - r.x0) >= Math.abs(y - r.y0) ? 'h' : 'v';
    const joint = this.isJoint(x, y);
    this.app.addWires(this.wireSegs(r));
    this.route = null;
    if (joint) { this.drag = { ...base, kind: 'swallow' }; this.dirty = true; this.app.setCursor?.(); return; }
    // still held: the press may pull the wire on from here; let go without moving: it follows the pointer from here
    this.drag = { ...base, kind: 'wire', x0: x, y0: y, x1: x, y1: y, dir: null, route: true };
  }
  /* Holding still for a moment while drawing a wire (Settings: Wire corner after a pause) puts a corner
     down there, and the wire goes on from it: no need to click or lift the finger. */
  armDwell(sx, sy) {
    const ms = this.app.settings.wireDwell;
    const a = this.dwellAt;
    if (a && Math.hypot(sx - a.x, sy - a.y) < 5) return;
    this.dwellAt = { x: sx, y: sy };
    clearTimeout(this.dwellT);
    if (ms > 0) this.dwellT = setTimeout(() => this.dwellCorner(), ms);
  }
  dwellCorner() {
    this.dwellAt = null;
    const d = this.drag?.kind === 'wire' ? this.drag : this.route;
    if (!d || !d.dir) return;
    const joint = this.isJoint(d.x1, d.y1);
    // Paused on the middle of a wire it is only crossing: no corner there, it would join it.
    if (joint && this.app.circuit.wires.some((w) => pointOnWire(w, d.x1, d.y1))) return;
    this.app.addWires(this.wireSegs(d));
    try { navigator.vibrate?.(10); } catch { /* ignore */ }
    this.cornerPulse = { x: d.x1, y: d.y1, t: performance.now() };
    if (d === this.route && joint) { this.endRoute(); return; }
    d.x0 = d.x1; d.y0 = d.y1; d.dir = null; d.dwelt = true;
    this.dirty = true;
  }

  /* The wire under way as pieces: an L (its first piece the way it set out). Its corner is nobody's
     choice, so when it would land on another wire or a pin (and join it), the L goes the other way
     round, or as a Z. */
  wireSegs(d) {
    const { x0, y0, x1, y1 } = d, h = d.dir === 'h';
    const a = [x1, y0], b = [x0, y1], first = h ? a : b, second = h ? b : a;
    let pts = [[x0, y0], first, [x1, y1]];
    if (x0 !== x1 && y0 !== y1 && this.isJoint(...first)) {
      if (!this.isJoint(...second)) pts = [[x0, y0], second, [x1, y1]];
      else {
        const lo = h ? Math.min(x0, x1) : Math.min(y0, y1), hi = h ? Math.max(x0, x1) : Math.max(y0, y1), mid = Math.round((lo + hi) / 2);
        for (let o = 0; o < hi - lo; o++) for (const v of [mid + o, mid - o]) {
          if (v <= lo || v >= hi || pts.length > 3) continue;
          const p = h ? [v, y0] : [x0, v], q = h ? [v, y1] : [x1, v];
          if (!this.isJoint(...p) && !this.isJoint(...q)) pts = [[x0, y0], p, q, [x1, y1]];
        }
      }
    }
    const segs = [];
    for (let i = 0; i + 1 < pts.length; i++) if (pts[i][0] !== pts[i + 1][0] || pts[i][1] !== pts[i + 1][1]) segs.push([...pts[i], ...pts[i + 1]]);
    return segs;
  }

  beginMove(d) {
    const circ = this.app.circuit;
    if (!this.sel.has(d.target.id)) { this.sel = this.app.withGroups(new Set([d.target.id])); this.app.selectionChanged(); }
    const comps = circ.components.filter((c) => this.sel.has(c.id));
    const wires = circ.wires.filter((w) => this.sel.has(w.id));
    const pics = (circ.pictures || []).filter((p) => this.sel.has(p.id));
    // The wires that touch what moves come along (js/route.js); with Alt held, they stay where they are.
    d.plan = planMove(circ, d.detach ? new Set() : this.sel);
    if (d.detach) { d.plan.comps = comps; d.plan.wires = wires; }
    d.comps = comps.map((c) => ({ c, x: c.x, y: c.y, rot: c.rot }));
    d.wires = wires.map((w) => ({ w, x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2 }));
    d.pics = pics.map((p) => ({ p, x: p.x, y: p.y }));
    d.turns = [];                                              // the quarter turns made on the way: each about its own point
    d.extra = [];                                              // the wires the route needs besides those there are
    d.tied = !!(d.plan.ends.length || d.plan.leads.length || d.plan.carry.length);
    // One wire on its own, held at an end: it moves across, not along itself.
    d.axis = !comps.length && !pics.length && wires.length === 1 && d.tied ? wireDir(wires[0]) : null;
    d.dx = 0; d.dy = 0;
    d.snap = !comps.length && !wires.length ? 0.25 : 1;
    d.box = this.boundsOfMove(d);
    // On a live circuit what moves is mine until I let go: nobody else can take it meanwhile.
    const ends = [...d.plan.touched];
    if (!Live.holdMove([...comps, ...wires, ...pics].map((o) => o.id), ends)) {
      this.drag = null;
      this.app.toast('Someone else is working on that');
      return;
    }
    d.holding = true;
    this.moving = { comps: new Set(comps.map((c) => c.id)), wires: new Set(wires.map((w) => w.id)), pics: new Set(pics.map((p) => p.id)) };
  }

  /* A wire's end pulled about: the wire stays at right angles, with a corner when it needs one. */
  dragEnd(d, x, y) {
    const w = d.w, wires = this.app.circuit.wires;
    if (!d.from) d.from = { F: d.end === 1 ? [w.x2, w.y2] : [w.x1, w.y1], dir: wireDir(w) || 'h' };
    const { F, dir } = d.from;
    for (const o of d.pieces || []) { const j = wires.indexOf(o); if (j >= 0) wires.splice(j, 1); }
    d.pieces = [];
    // (this wire is not in its own way)
    const i = wires.indexOf(w); wires.splice(i, 1);
    const segs = this.wireSegs({ x0: F[0], y0: F[1], x1: x, y1: y, dir });
    wires.splice(i, 0, w);
    const last = segs.pop() || [...F, ...F];
    if (d.end === 1) [w.x1, w.y1, w.x2, w.y2] = [last[2], last[3], last[0], last[1]]; else [w.x1, w.y1, w.x2, w.y2] = last;
    d.pieces = segs.map((s) => ({ id: uid(), x1: s[0], y1: s[1], x2: s[2], y2: s[3] }));
    wires.push(...d.pieces);
  }
  boundsOfMove(d) {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const o of d.comps) { const b = worldBox({ ...o.c, x: o.x, y: o.y }); x1 = Math.min(x1, b[0]); y1 = Math.min(y1, b[1]); x2 = Math.max(x2, b[2]); y2 = Math.max(y2, b[3]); }
    for (const o of d.wires) { x1 = Math.min(x1, o.x1, o.x2); y1 = Math.min(y1, o.y1, o.y2); x2 = Math.max(x2, o.x1, o.x2); y2 = Math.max(y2, o.y1, o.y2); }
    for (const o of d.pics || []) { x1 = Math.min(x1, o.x); y1 = Math.min(y1, o.y); x2 = Math.max(x2, o.x + o.p.w); y2 = Math.max(y2, o.y + o.p.h); }
    return Number.isFinite(x1) ? [x1, y1, x2, y2] : null;
  }

  applyMove(d, dx, dy) {
    for (const o of d.comps) { o.c.x = o.x + dx; o.c.y = o.y + dy; }
    for (const o of d.wires) { o.w.x1 = o.x1 + dx; o.w.y1 = o.y1 + dy; o.w.x2 = o.x2 + dx; o.w.y2 = o.y2 + dy; }
    for (const o of d.pics || []) { o.p.x = o.x + dx; o.p.y = o.y + dy; }
    this.setRoutes(d, dx, dy);
  }
  /** The wires that follow, as they are with the move at (dx, dy). */
  setRoutes(d, dx, dy) {
    if (!d.tied) return;
    let pos = null;
    if (d.turns.length) {
      const pt = ([x, y]) => { for (const [px, py] of d.turns) [x, y] = [px - (y - py), py + (x - px)]; return [x + dx, y + dy]; };
      pos = { pt, seg: (s) => [...pt([s[0], s[1]]), ...pt([s[2], s[3]])], comp: (c) => c };
    }
    const r = routeMove(d.plan, dx, dy, pos), wires = this.app.circuit.wires;
    for (const [w, s] of r.set) [w.x1, w.y1, w.x2, w.y2] = s;
    for (const [w, s] of d.plan.orig) if (!r.set.has(w) && d.plan.touched.has(w.id)) [w.x1, w.y1, w.x2, w.y2] = s;
    while (d.extra.length > r.add.length) { const w = d.extra.pop(), i = wires.indexOf(w); if (i >= 0) wires.splice(i, 1); }
    while (d.extra.length < r.add.length) { const w = { id: uid(), x1: 0, y1: 0, x2: 0, y2: 0 }; d.extra.push(w); wires.push(w); }
    d.extra.forEach((w, i) => { [w.x1, w.y1, w.x2, w.y2] = r.add[i]; });
  }

  /* A gesture that changes one thing (a wire's end, a picture's or a sheet's size, a sheet pin):
     that thing is mine while it lasts. False (and the gesture ends) if someone else has it. */
  holdFor(d) {
    const id = d.kind === 'endpoint' ? d.w.id : d.kind === 'resize' ? d.pic.id : d.kind === 'pin' || d.kind === 'sheetsize' || d.kind === 'partsize' ? d.comp.id : null;
    if (!id) return true;
    if (!Live.hold([id])) { this.drag = null; this.app.toast('Someone else is working on that'); return false; }
    d.holding = true;
    return true;
  }
  /* Someone else took what I was moving at the same moment: they keep it, and it goes back. */
  yieldHold() {
    const d = this.drag;
    if (!d) return;
    if (d.kind === 'move' && d.comps) { d.turns = []; for (const o of d.comps) { o.c.rot = o.rot; } this.applyMove(d, 0, 0); this.res.x.set(0); this.res.y.set(0); this.moving = null; }
    this.drag = null;
    this.app.recompile();
    this.dirty = true;
  }

  /** Toggle what lies at a screen point in or out of the selection (Ctrl or Shift and a click; a tap while another finger rests). */
  toggleAt(sx, sy, touch) {
    const [wx, wy] = this.toWorld(sx, sy);
    const c = this.hitComp(wx, wy, touch), w = !c && this.hitWire(wx, wy, touch), p = !c && !w && this.hitPicture(wx, wy);
    const o = c || w || p;
    if (!o) return;
    const ids = this.app.withGroups(new Set([o.id])), on = this.sel.has(o.id);
    for (const id of ids) on ? this.sel.delete(id) : this.sel.add(id);
    try { if (touch) navigator.vibrate?.(8); } catch { /* ignore */ }
    this.app.selectionChanged();
    this.dirty = true;
  }

  /* As in KiCad, the way the box is drawn says what it takes. From left to right (yellow): what is
     entirely inside it. From right to left (blue): everything it touches. */
  boxSelect(d) {
    const x1 = Math.min(d.x1, d.x2), x2 = Math.max(d.x1, d.x2), y1 = Math.min(d.y1, d.y2), y2 = Math.max(d.y1, d.y2);
    const whole = d.x2 >= d.x1;
    const take = (a, b, c, e) => (whole ? a >= x1 && c <= x2 && b >= y1 && e <= y2 : a <= x2 && c >= x1 && b <= y2 && e >= y1);
    // (a wire: whether it runs through the box)
    const cuts = (w) => {
      let t0 = 0, t1 = 1;
      for (const [p, q, lo, hi] of [[w.x1, w.x2, x1, x2], [w.y1, w.y2, y1, y2]]) {
        const v = q - p;
        if (!v) { if (p < lo || p > hi) return false; continue; }
        const a = (lo - p) / v, b = (hi - p) / v;
        t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
      }
      return t0 <= t1;
    };
    this.sel = new Set(d.base);
    for (const c of this.app.circuit.components) if (!Live.heldByOther(c.id) && take(...worldBox(c))) this.sel.add(c.id);
    for (const w of this.app.circuit.wires) {
      if (Live.heldByOther(w.id)) continue;
      if (whole ? take(Math.min(w.x1, w.x2), Math.min(w.y1, w.y2), Math.max(w.x1, w.x2), Math.max(w.y1, w.y2)) : cuts(w)) this.sel.add(w.id);
    }
    for (const p of this.app.circuit.pictures || []) if (!p.locked && !Live.heldByOther(p.id) && take(p.x, p.y, p.x + p.w, p.y + p.h)) this.sel.add(p.id);
    this.sel = this.app.withGroups(this.sel);
  }

  /* ---------------- rendering ---------------- */

  vcol(v) {
    if (!this.app.settings.voltColors || !(this.app.simActive || this.app.shown) || this.print) return this.colors.wire;
    let t = clamp(v / this.vr, -1, 1);
    const tgt = t >= 0 ? this.rgb.pos : this.rgb.neg;
    t = Math.pow(Math.abs(t), 0.75);
    const b = this.rgb.wire;
    return `rgb(${Math.round(b[0] + (tgt[0] - b[0]) * t)},${Math.round(b[1] + (tgt[1] - b[1]) * t)},${Math.round(b[2] + (tgt[2] - b[2]) * t)})`;
  }

  busColor(p) {
    if (p.werr) return '#ff3b30';
    const S = this.app.eyes.sim.S;
    if (!p.g || !this.app.simActive || this.print || !S) return this.colors.wire;
    let fl = 0, x = 0;
    for (const g of p.g) { const c = S.code(g); if (c === 2) fl++; else if (c === 3) x++; }
    return x ? '#ff9f0a' : fl === p.g.length ? '#0a84ff' : this.colors.wire;
  }

  makeG(ctx) {
    const ed = this;
    const g = {
      ctx, lw: 0.1, sel: false, c: null, el: null, iec: SYMBOLS.iec, iecGates: SYMBOLS.gates === 'iec',
      fg: this.colors.fg, bg: this.colors.bg, muted: this.colors.muted, on: this.colors.accent,
      tc(k) {
        if (g.sel) return g.fg;
        if (!g.el || !g.el.n || g.el.n[k] === undefined) return ed.colors.wire;
        return ed.vcol((ed.app.shown || ed.app.eyes).sim.V(g.el.n[k]));
      },
      grad(x1, y1, x2, y2, k1, k2) {
        const a = g.tc(k1), b = g.tc(k2);
        if (a === b) return a;
        const gr = ctx.createLinearGradient(x1, y1, x2, y2);
        gr.addColorStop(0, a); gr.addColorStop(1, b);
        return gr;
      },
      line(x1, y1, x2, y2, col, w = 1) {
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
        ctx.strokeStyle = col; ctx.lineWidth = g.lw * w; ctx.stroke();
      },
      poly(pts, col, close = false, fill = null) {
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        if (close) ctx.closePath();
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        ctx.strokeStyle = col; ctx.lineWidth = g.lw; ctx.stroke();
      },
      circle(x, y, r, col, fill = null) {
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        ctx.strokeStyle = col; ctx.lineWidth = g.lw; ctx.stroke();
      },
      roundRect(x, y, w, h, r, col, fill) {
        ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        ctx.strokeStyle = col; ctx.lineWidth = g.lw; ctx.stroke();
      },
      shape(build, col, fill = null) {
        ctx.beginPath(); build(ctx);
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        ctx.strokeStyle = col; ctx.lineWidth = g.lw; ctx.stroke();
      },
      glow(x, y, r, rgb, a) {
        if (ed.print) return;
        const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, `rgba(${rgb},${0.55 * a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      },
      /* Lines of text filling a box (centred at cx, cy in the part's frame), turning with the part but
         always readable: turned upside down or mirrored, the same box reads the right way up, its
         justification following the side the text is anchored to. */
      textBlock(lines, cx, cy, W, H, lh, o = {}) {
        const m = ctx.getTransform(), unit = Math.hypot(m.a, m.b);
        let ang = Math.atan2(m.b, m.a), align = o.align || 'left';
        if (Math.cos(ang) < -0.5 || Math.sin(ang) > 0.5) { ang += Math.PI; if (align !== 'center') align = align === 'left' ? 'right' : 'left'; }
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.translate(m.a * cx + m.c * cy + m.e, m.b * cx + m.d * cy + m.f); ctx.rotate(ang);
        ctx.font = `${o.weight || 500} ${(o.size || 1) * unit}px ${FONT}`;
        ctx.fillStyle = o.color || g.fg;
        ctx.textAlign = align; ctx.textBaseline = 'middle';
        const x = align === 'left' ? -W / 2 : align === 'right' ? W / 2 : 0;
        lines.forEach((l, i) => ctx.fillText(l, x * unit, (-H / 2 + lh * (i + 0.5)) * unit));
        ctx.restore();
      },
      text(str, x, y, o = {}) {
        const m = ctx.getTransform();
        const px = m.a * x + m.c * y + m.e, py = m.b * x + m.d * y + m.f;
        const unit = Math.hypot(m.a, m.b);
        if (o.rotate) {
          /* Text that turns with its part but is never mirrored and always reads from the left or
             from below (as in KiCad): the direction the part's x axis has on screen, turned upright. */
          let ang = Math.atan2(m.b, m.a), align = o.align || 'center';
          const swap = () => { ang += Math.PI; if (align !== 'center') align = align === 'left' ? 'right' : 'left'; };
          if (Math.cos(ang) < -0.5 || Math.sin(ang) > 0.5) swap();
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.translate(px, py); ctx.rotate(ang);
          ctx.font = `${o.weight || 500} ${(o.size || 0.8) * unit}px ${o.mono ? 'ui-monospace, Consolas, monospace' : FONT}`;
          ctx.fillStyle = o.color || g.fg;
          ctx.textAlign = align; ctx.textBaseline = 'middle';
          ctx.fillText(str, 0, 0);
          ctx.restore();
          return;
        }
        let align = o.align || 'center';
        if (align !== 'center') {
          if (Math.abs(m.a) < Math.abs(m.b) * 0.5) align = 'center';
          else if (m.a < 0) align = align === 'left' ? 'right' : 'left';
        }
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.font = `${o.weight || 500} ${(o.size || 0.8) * unit}px ${FONT}`;
        ctx.fillStyle = o.color || g.fg;
        ctx.textAlign = align; ctx.textBaseline = 'middle';
        ctx.fillText(str, px, py);
        ctx.restore();
      },
    };
    return g;
  }

  drawComponent(g, c, el, alpha = 1) {
    const ctx = g.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    let ox = 0, oy = 0;
    if (this.moving?.comps.has(c.id)) { ox = this.res.x.value; oy = this.res.y.value; }
    ctx.translate(c.x + ox, c.y + oy);
    ctx.rotate((c.rot & 3) * Math.PI / 2);
    if (c.flip) ctx.scale(-1, 1);
    g.c = c; g.el = el;
    g.sel = this.sel.has(c.id);
    g.fg = g.sel ? this.colors.accent : this.colors.fg;
    g.pinSel = this.pinSel && this.pinSel.comp === c ? this.pinSel.id : null;
    TYPES[c.type].draw(g, c, el, el ? (this.app.shown || this.app.eyes).sim : null);
    if (el && this.app.overIds?.has(el.id) && !this.print) this.drawOverload(g, c);
    ctx.restore();
  }
  /** A part that would burn out: a red frame round it, and a warning badge at its corner. */
  drawOverload(g, c) {
    const ctx = g.ctx, [x0, y0, x1, y1] = boxOf(c), p = 0.35, red = '#ff3b30';
    ctx.save();
    ctx.setLineDash([0.35, 0.25]);
    g.roundRect(x0 - p, y0 - p, x1 - x0 + 2 * p, y1 - y0 + 2 * p, 0.5, red, 'rgba(255,59,48,0.10)');
    ctx.restore();
    g.circle(x1 + p, y0 - p, 0.5, red, red);
    g.text('!', x1 + p, y0 - p, { size: 0.75, weight: 800, color: '#fff' });
  }

  frame(dt) {
    let anim = false;
    this.holdSheetCentre();
    if (this.viewAnim) {
      const a = this.viewAnim;
      a.s.step(dt); a.x.step(dt); a.y.step(dt);
      this.scale = a.s.value; this.ox = a.x.value; this.oy = a.y.value;
      if (a.s.done && a.x.done && a.y.done) this.viewAnim = null;
      anim = true;
      this.app.viewChanged?.();
    }
    if (this.inertia) {
      const k = Math.pow(0.988, dt * 1000);
      this.ox += this.inertia.vx * dt; this.oy += this.inertia.vy * dt;
      this.inertia.vx *= k; this.inertia.vy *= k;
      if (Math.hypot(this.inertia.vx, this.inertia.vy) < 20) this.inertia = null;
      anim = true;
      this.app.viewChanged?.();
    }
    if (!this.drag || this.drag.kind !== 'move') {
      const a = this.res.x.step(dt), b = this.res.y.step(dt);
      if (a || b) anim = true;
      else if (this.moving && !this.drag) this.moving = null;
    }
    if (this.laser.trail.length || this.pointersBusy) anim = true;
    if (anim || this.app.running || this.dirty) this.render(dt);
    this.dirty = false;
  }

  render(dt) {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    const back = this.shiftPeerMoves();
    try { this.renderScene(this.ctx, { dpr: this.dpr, W: this.W, H: this.H, dt, running: this.app.running, live: true }); }
    finally { for (const [o, was] of back.reverse()) Object.assign(o, was); this.peerAt = null; }
    const now = performance.now();
    if (this.laser.trail.length) this.drawLaser(now);
    this.drawPointers(now);
  }

  /* What others are moving on a live circuit is shown where their move has got to (it glides, see
     js/live.js), only for this frame: the circuit itself changes when they let go. Wires whose ends
     sit on what moves stretch along, as they do for the one moving it. Returns what to put back. */
  shiftPeerMoves() {
    const back = [];
    if (!Live.on()) return back;
    const c = this.app.circuit;
    this.peerAt = null;                                       // wires drawn elsewhere than they are: where they are (their colour)
    const plans = this.peerPlans ||= new Map(), seen = new Set();
    for (const h of Live.held()) {
      if (!h.dx && !h.dy) continue;
      const sel = new Set([...h.ids].filter((id) => !h.ends.has(id)));
      const comps = c.components.filter((o) => sel.has(o.id)), wires = c.wires.filter((o) => sel.has(o.id));
      const pics = (c.pictures || []).filter((o) => sel.has(o.id));
      // the same router as theirs, from the same circuit
      const key = [...h.ids].join() + '|' + c.wires.length + '|' + (c.wires.reduce((a, w) => (a * 31 + w.x1 * 7 + w.y1 * 13 + w.x2 * 17 + w.y2) | 0, 0)) + '|' + comps.map((o) => [o.x, o.y, o.rot]).join();
      seen.add(key);
      let q = plans.get(key);
      if (!q) { q = { plan: planMove(c, h.ends.size || !wires.length ? sel : new Set()), at: '', r: null }; plans.set(key, q); }
      const P = q.plan, tied = P.ends.length || P.leads.length || P.carry.length;
      const dx = tied ? Math.round(h.dx) : h.dx, dy = tied ? Math.round(h.dy) : h.dy;
      if (tied) {
        if (q.at !== dx + ',' + dy) { q.at = dx + ',' + dy; q.r = routeMove(P, dx, dy); }
        this.peerAt ||= new Map();
        for (const [w, s] of q.r.set) { back.push([w, { x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2 }]); this.peerAt.set(w, [w.x1, w.y1]); [w.x1, w.y1, w.x2, w.y2] = s; }
        if (q.r.add.length) {
          const was = c.wires, o = [...P.ends, ...P.leads][0].m;
          back.push([c, { wires: was }]);
          const extra = q.r.add.map((s, i) => ({ id: '_peer' + i, x1: s[0], y1: s[1], x2: s[2], y2: s[3] }));
          for (const w of extra) this.peerAt.set(w, o);
          c.wires = [...was, ...extra];
        }
      }
      this.peerAt ||= new Map();
      for (const o of comps) { back.push([o, { x: o.x, y: o.y }]); o.x += dx; o.y += dy; }
      for (const w of wires) { back.push([w, { x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2 }]); this.peerAt.set(w, [w.x1, w.y1]); w.x1 += dx; w.y1 += dy; w.x2 += dx; w.y2 += dy; }
      for (const o of pics) { back.push([o, { x: o.x, y: o.y }]); o.x += h.dx; o.y += h.dy; }
    }
    for (const k of plans.keys()) if (!seen.has(k)) plans.delete(k);
    return back;
  }
  /** The junctions and open ends of the circuit as it is drawn now: { x, y, deg } (as js/sim.js counts them). */
  dotsNow() {
    const c = this.app.circuit, at = new Map();
    const p = (x, y) => { const k = x + ',' + y; let q = at.get(k); if (!q) at.set(k, q = { x, y, deg: 0 }); return q; };
    for (const o of c.components) if (TYPES[o.type]) for (const [x, y] of termPos(o)) p(x, y).deg++;
    const ws = c.wires.filter((w) => w.x1 !== w.x2 || w.y1 !== w.y2);
    for (const w of ws) { p(w.x1, w.y1).deg++; p(w.x2, w.y2).deg++; }
    for (const w of ws) for (const q of at.values()) if (!(q.x === w.x1 && q.y === w.y1) && !(q.x === w.x2 && q.y === w.y2) && segHas(wireSeg(w), q.x, q.y)) q.deg += 2;
    return at.values();
  }
  /* What others are working on (moving, reshaping, resizing): a dashed frame in their colour, with their name. */
  drawHeld(ctx) {
    if (!Live.on()) return;
    const c = this.app.circuit, s = this.scale, held = Live.held();
    if (!held.length) return;
    ctx.save();
    ctx.setTransform(this.dpr * s, 0, 0, this.dpr * s, this.dpr * this.ox, this.dpr * this.oy);
    for (const h of held) {
      let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
      const grow = (b) => { x1 = Math.min(x1, b[0]); y1 = Math.min(y1, b[1]); x2 = Math.max(x2, b[2]); y2 = Math.max(y2, b[3]); };
      for (const o of c.components) if (h.ids.has(o.id)) grow(worldBox(o));
      for (const w of c.wires) if (h.ids.has(w.id) && !h.ends.has(w.id)) grow([Math.min(w.x1, w.x2), Math.min(w.y1, w.y2), Math.max(w.x1, w.x2), Math.max(w.y1, w.y2)]);
      for (const p of c.pictures || []) if (h.ids.has(p.id)) grow([p.x, p.y, p.x + p.w, p.y + p.h]);
      if (!Number.isFinite(x1)) continue;
      const pad = 0.45;
      ctx.save();
      ctx.setLineDash([7 / s, 5 / s]); ctx.strokeStyle = h.color; ctx.lineWidth = 2 / s;
      ctx.beginPath(); ctx.roundRect(x1 - pad, y1 - pad, x2 - x1 + 2 * pad, y2 - y1 + 2 * pad, 6 / s); ctx.stroke();
      if (h.name) {
        ctx.setLineDash([]);
        ctx.font = `600 ${12 / s}px ${FONT}`;
        const w = ctx.measureText(h.name).width + 14 / s, hh = 20 / s, bx = x1 - pad, by = y1 - pad - hh - 4 / s;
        ctx.fillStyle = h.color;
        ctx.beginPath(); ctx.roundRect(bx, by, w, hh, 7 / s); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(h.name, bx + 7 / s, by + hh / 2);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  /* ---------------- laser pointer (Whiteboard's) ----------------
     A red dot with a glow follows the pen, finger or mouse (the #laser element), trailing a short
     fading streak. Nothing is drawn on the board; on a live board the others see where it points. */
  laserAt(cx, cy) {
    const el = this.laser.el;
    el.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
    el.classList.add('on');
    if (Live.on()) el.style.setProperty('--lc', Live.myColor()); else el.style.removeProperty('--lc');
    const r = this.cv.getBoundingClientRect(), x = cx - r.left, y = cy - r.top, t = performance.now(), l = this.laser.trail[this.laser.trail.length - 1];
    if (!l || l.x !== x || l.y !== y) this.laser.trail.push({ x, y, t });
    this.app.livePointer?.(this.toWorld(x, y));
    this.dirty = true;
  }
  laserOff() { this.laser.el.classList.remove('on'); this.app.livePointer?.(null); }
  myLaserColor() { return Live.on() ? Live.myColor() : '#ff2a2a'; }
  /* The streak: one tapered ribbon, narrow and old at the tail, widest at the dot. */
  drawLaser(now) { this.drawTrail(this.laser.trail, this.myLaserColor(), now, null); }
  drawTrail(tr, color, now, toScreen, T = 175) {
    while (tr.length && now - tr[0].t > T) tr.shift();
    const P = [];
    for (const p0 of tr) { const p = toScreen ? toScreen(p0) : p0, l = P[P.length - 1]; if (p && (!l || Math.hypot(p.x - l.x, p.y - l.y) > 0.75)) P.push(p); }
    if (P.length < 2) return;
    const n = P.length, L = [], R = [], ctx = this.ctx;
    for (let i = 0; i < n; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
      const k = Math.max(0, 1 - (now - P[i].t) / T), hw = 0.2 + 1.8 * k * (0.35 + 0.65 * i / (n - 1));
      L.push(P[i].x + nx * hw, P[i].y + ny * hw); R.push(P[i].x - nx * hw, P[i].y - ny * hw);
    }
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const c = parseInt(color.slice(1), 16);
    ctx.globalAlpha = 0.7; ctx.shadowColor = `rgba(${c >> 16}, ${(c >> 8) & 255}, ${c & 255}, 0.75)`; ctx.shadowBlur = 6; ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(L[0], L[1]);
    for (let i = 2; i < L.length; i += 2) ctx.lineTo(L[i], L[i + 1]);
    for (let i = R.length - 2; i >= 0; i -= 2) ctx.lineTo(R[i], R[i + 1]);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  /**
   * Draw the board into ctx at the current view (this.scale / ox / oy).
   * o.live: the interactive view (selection, hover, ghosts, peers, page tint).
   * o.bg: background colour (null: transparent). o.grid, o.pictures: whether to draw them.
   */
  renderScene(ctx, o) {
    const dpr = o.dpr || 1, s = this.scale, W = o.W, H = o.H;
    const app = this.app, res = app.shown, sim = (res || app.eyes).sim, net = app.net, settings = app.settings;
    const C = this.colors;
    app.fabric?.look();
    const live = !!o.live;
    const board = app.circuit.board;
    const page = pageOf(board);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    // background: the desk around a sheet, the sheet itself
    if (live) { ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H); }
    else if (o.bg) { ctx.fillStyle = o.bg; ctx.fillRect(0, 0, W, H); }

    // voltage scale (auto, smoothed)
    if (live && app.simActive && net) {
      let m = 0;
      for (let i = 0; i < sim.nodeRows; i++) m = Math.max(m, Math.abs(sim.x[i]));
      const target = Math.max(1, m);
      this.vr += (target - this.vr) * (target > this.vr ? 0.3 : 0.03);
    }

    // the pattern (Settings → Canvas): dots or grid lines on the grid steps, as in Whiteboard
    const pattern = o.grid === undefined ? settings.gridStyle : o.grid ? 'dots' : 'none';
    if (pattern === 'dots' || pattern === 'lines') {
      let step = 1;
      while (step * s < (pattern === 'lines' ? 12 : 9)) step *= 5;
      let [x0, y0] = this.toWorld(0, 0), [x1, y1] = this.toWorld(W, H);
      if (page && !(live && board.offPage)) { x0 = Math.max(x0, page.x); y0 = Math.max(y0, page.y); x1 = Math.min(x1, page.x + page.w); y1 = Math.min(y1, page.y + page.h); }
      if (pattern === 'dots') {
        ctx.fillStyle = C.grid;
        const r = s > 30 ? 2 : 1.6;
        ctx.beginPath();
        for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) {
          const px = x * s + this.ox;
          for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) {
            const big = (x % (step * 5) === 0 && y % (step * 5) === 0);
            const rr = big ? r * 1.4 : r;
            ctx.rect(px - rr / 2, y * s + this.oy - rr / 2, rr, rr);
          }
        }
        ctx.fill();
      } else {
        ctx.beginPath();
        for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) { const px = Math.round(x * s + this.ox) + 0.5; ctx.moveTo(px, y0 * s + this.oy); ctx.lineTo(px, y1 * s + this.oy); }
        for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) { const py = Math.round(y * s + this.oy) + 0.5; ctx.moveTo(x0 * s + this.ox, py); ctx.lineTo(x1 * s + this.ox, py); }
        ctx.strokeStyle = C.gridLine || C.grid; ctx.lineWidth = 1; ctx.stroke();
      }
    }
    // a sheet: the board around the page tinted, the page's own edge
    if (live && page) {
      const [px, py] = this.toScreen(page.x, page.y);
      ctx.beginPath();
      ctx.rect(-1, -1, W + 2, H + 2);
      ctx.rect(px, py, page.w * s, page.h * s);
      ctx.fillStyle = C.outside; ctx.fill('evenodd');
      ctx.strokeStyle = C.edge; ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(px) + 0.5, Math.round(py) + 0.5, Math.round(page.w * s), Math.round(page.h * s));
    }

    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * this.ox, dpr * this.oy);
    const rx = this.res.x.value, ry = this.res.y.value;

    // pictures (beneath everything)
    if (o.pictures ?? true) {
      for (const p of app.circuit.pictures || []) {
        const img = app.imageEl(p.img);
        let x = p.x, y = p.y;
        if (this.moving?.pics?.has(p.id)) { x += rx; y += ry; }
        ctx.save();
        ctx.globalAlpha = p.opacity ?? 1;
        if (img) ctx.drawImage(img, x, y, p.w, p.h);
        else if (live) { ctx.fillStyle = C.grid; ctx.fillRect(x, y, p.w, p.h); }
        ctx.restore();
        if (live && this.sel.has(p.id)) {
          ctx.strokeStyle = C.accent; ctx.lineWidth = 2 / s; ctx.strokeRect(x, y, p.w, p.h);
          if (this.sel.size === 1) {
            ctx.beginPath(); ctx.arc(x + p.w, y + p.h, 6 / s, 0, Math.PI * 2);
            ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 1.5 / s; ctx.stroke();
          }
        }
      }
    }

    const g = this.makeG(ctx);
    const pre = app.scopePrefix || '';            // (inside a sheet: its parts and points carry the sheet's path)
    const nodeAt = (x, y) => net?.points.get(pre + x + ',' + y)?.node ?? 0;

    // what the oscilloscope shows, in its traces' colours: a wire's whole node (for its current, the wire), or the part
    if (live && settings.scope && app.scope?.traces.length) this.drawScoped(ctx, pre, net);
    const maths = live && Instruments.panels.get(MATHS_ID); if (maths?.pick) maths.light(ctx, pre);      // (what was tapped in the maths window: js/maths.js)

    // wires
    for (const w of app.circuit.wires) {
      let x1 = w.x1, y1 = w.y1, x2 = w.x2, y2 = w.y2;
      if (this.moving) {
        if (this.moving.wires.has(w.id)) { x1 += rx; y1 += ry; x2 += rx; y2 += ry; }
      }
      const selW = this.sel.has(w.id);
      if (selW) {
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
        ctx.strokeStyle = C.accent; ctx.globalAlpha = 0.25; ctx.lineWidth = 0.4; ctx.stroke(); ctx.globalAlpha = 1;
      }
      const at = this.peerAt?.get(w) || [w.x1, w.y1], pt = net?.points.get(pre + at[0] + ',' + at[1]);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
      if (pt && (pt.g || pt.werr)) {
        // a bus: thick; blue while nothing drives it, orange when some bit is undefined; red: widths that don't match
        ctx.strokeStyle = selW ? C.accent : this.busColor(pt);
        ctx.lineWidth = pt.g ? 0.26 : 0.1;
        ctx.stroke();
        continue;
      }
      ctx.strokeStyle = selW ? C.accent : pt?.sig ? SIG_COLOR[this.print || document.documentElement.dataset.theme !== 'dark' ? 'light' : 'dark'] : this.vcol(sim.V(nodeAt(at[0], at[1])));
      ctx.lineWidth = 0.1; ctx.stroke();
    }

    // components
    for (const c of app.circuit.components) {
      const el = res ? res.by.get(pre + c.id) : app.elOf(c);
      if (this.sel.has(c.id)) {
        const b = boxOf(c);
        ctx.save();
        ctx.translate(c.x + (this.moving?.comps.has(c.id) ? rx : 0), c.y + (this.moving?.comps.has(c.id) ? ry : 0));
        ctx.rotate((c.rot & 3) * Math.PI / 2);
        if (c.flip) ctx.scale(-1, 1);
        ctx.beginPath(); ctx.roundRect(b[0] - 0.3, b[1] - 0.3, b[2] - b[0] + 0.6, b[3] - b[1] + 0.6, 0.35);
        ctx.fillStyle = C.accent; ctx.globalAlpha = 0.1; ctx.fill(); ctx.globalAlpha = 1;
        ctx.restore();
      }
      this.drawComponent(g, c, el);
    }

    // a single selected part with drag points of its own (a frame)
    if (live && this.sel.size === 1) {
      const c = app.circuit.components.find((q) => TYPES[q.type].handles && this.sel.has(q.id)), mv = c && this.moving?.comps.has(c.id);
      if (c) for (const h of TYPES[c.type].handles(c)) { const [hx, hy] = xf(c, h.x, h.y); ctx.beginPath(); ctx.arc(hx + (mv ? rx : 0), hy + (mv ? ry : 0), 5 / s, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = C.accent; ctx.lineWidth = 1.5 / s; ctx.stroke(); }
    }
    // a single selected sheet block: its resize handle at the bottom right corner
    if (live && this.sel.size === 1) {
      const c = app.circuit.components.find((q) => q.sheet && TYPES[q.type].hasSheet && this.sel.has(q.id));
      if (c) {
        const mv = this.moving?.comps.has(c.id), [hx, hy] = xf(c, c.sheet.w, c.sheet.h);
        ctx.beginPath(); ctx.arc(hx + (mv ? rx : 0), hy + (mv ? ry : 0), 6 / s, 0, Math.PI * 2);
        ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = C.accent; ctx.lineWidth = 1.5 / s; ctx.stroke();
      }
    }

    // a selected group: a dashed outline around all of it
    if (live && this.sel.size > 1) {
      const boxes = new Map();
      const grow = (gid, b) => { const q = boxes.get(gid); boxes.set(gid, q ? [Math.min(q[0], b[0]), Math.min(q[1], b[1]), Math.max(q[2], b[2]), Math.max(q[3], b[3])] : b); };
      for (const c of app.circuit.components) if (c.g?.length && this.sel.has(c.id)) grow(c.g[0], worldBox(c));
      for (const w of app.circuit.wires) if (w.g?.length && this.sel.has(w.id)) grow(w.g[0], [Math.min(w.x1, w.x2), Math.min(w.y1, w.y2), Math.max(w.x1, w.x2), Math.max(w.y1, w.y2)]);
      for (const p of app.circuit.pictures || []) if (p.g?.length && this.sel.has(p.id)) grow(p.g[0], [p.x, p.y, p.x + p.w, p.y + p.h]);
      const mx = this.moving ? rx : 0, my = this.moving ? ry : 0;
      ctx.save();
      ctx.setLineDash([6 / s, 4 / s]); ctx.strokeStyle = C.accent; ctx.lineWidth = 1.25 / s; ctx.globalAlpha = 0.8;
      for (const b of boxes.values()) { ctx.beginPath(); ctx.roundRect(b[0] - 0.6 + mx, b[1] - 0.6 + my, b[2] - b[0] + 1.2, b[3] - b[1] + 1.2, 0.5); ctx.stroke(); }
      ctx.restore();
    }

    // current dots
    if (settings.showCurrents && app.simActive && !res && net && !this.moving && !this.print) this.drawCurrents(ctx, o.dt || 0, !!o.running);

    // junctions & open ends
    const dot = (x, y, deg, v) => {
      if (deg >= 3) {
        ctx.beginPath(); ctx.arc(x, y, 0.2, 0, Math.PI * 2);
        ctx.fillStyle = this.vcol(v); ctx.fill();
      } else if (deg === 1 && live) {
        ctx.beginPath(); ctx.arc(x, y, 0.16, 0, Math.PI * 2);
        ctx.fillStyle = page ? C.paper : C.bg; ctx.fill();
        ctx.strokeStyle = C.muted; ctx.lineWidth = 0.06; ctx.stroke();
      }
    };
    if (live && this.peerAt) for (const p of this.dotsNow()) dot(p.x, p.y, p.deg, 0);      // (someone else is moving things: by what is drawn)
    else if (net) {
      const own = this.moving && (rx || ry) ? new Set() : null;
      if (own) for (const c of app.circuit.components) if (this.moving.comps.has(c.id)) for (const [x, y] of termPos(c)) own.add(x + ',' + y);
      if (own) for (const w of app.circuit.wires) if (this.moving.wires.has(w.id)) { own.add(w.x1 + ',' + w.y1); own.add(w.x2 + ',' + w.y2); }
      for (const p of net.list) {
        if ((p.scope || '') !== pre || p.internal) continue;
        const m = own?.has(p.x + ',' + p.y);
        dot(p.x + (m ? rx : 0), p.y + (m ? ry : 0), p.deg, sim.V(p.node));
      }
    }

    const h = this.hover;
    const d = this.drag;
    if (live) {
      if (h && !d && h.kind === 'term') {
        ctx.beginPath(); ctx.arc(h.x, h.y, 0.38, 0, Math.PI * 2);
        ctx.strokeStyle = C.accent; ctx.lineWidth = 0.08; ctx.stroke();
      }
      // wire being drawn (dragged, or by clicks)
      const wd = d?.kind === 'wire' ? d : this.route;
      if (wd && wd.dir) {
        ctx.beginPath();
        for (const [a, b, c2, e] of this.wireSegs(wd)) { ctx.moveTo(a, b); ctx.lineTo(c2, e); }
        ctx.strokeStyle = C.accent; ctx.lineWidth = 0.12; ctx.stroke();
        ctx.beginPath(); ctx.arc(wd.x1, wd.y1, 0.2, 0, Math.PI * 2); ctx.fillStyle = C.accent; ctx.fill();
      }
      if (wd) {
        ctx.beginPath(); ctx.arc(wd.x0, wd.y0, wd.touch ? 0.3 : 0.2, 0, Math.PI * 2); ctx.fillStyle = C.accent; ctx.fill();
      }
      const ep = this.errPulse;                         // where an error is, just gone to from the error list: red rings
      if (ep) {
        const k = (performance.now() - ep.t) / 1400;
        if (k >= 1) this.errPulse = null;
        else {
          for (const j of [0, 0.33]) {
            const q = (k + j) % 1;
            ctx.beginPath(); ctx.arc(ep.x, ep.y, 0.4 + q * 2.4, 0, Math.PI * 2);
            ctx.strokeStyle = '#ff3b30'; ctx.globalAlpha = (1 - q) * (1 - k * 0.6); ctx.lineWidth = 0.12; ctx.stroke();
          }
          ctx.globalAlpha = 1; this.dirty = true;
        }
      }
      const cp = this.cornerPulse;                      // a corner just put down by holding still
      if (cp) {
        const k = (performance.now() - cp.t) / 380;
        if (k >= 1) this.cornerPulse = null;
        else { ctx.beginPath(); ctx.arc(cp.x, cp.y, 0.25 + k * 0.9, 0, Math.PI * 2); ctx.strokeStyle = C.accent; ctx.globalAlpha = 1 - k; ctx.lineWidth = 0.08; ctx.stroke(); ctx.globalAlpha = 1; this.dirty = true; }
      }
      // placement ghost
      if (this.placing && this.mouse.inside) this.drawGhost(g);
      // selection box
      if (d?.kind === 'box' && (d.moved || d.held)) {
        const x = Math.min(d.x1, d.x2), y = Math.min(d.y1, d.y2);
        ctx.beginPath(); ctx.roundRect(x, y, Math.max(Math.abs(d.x2 - d.x1), 0.01), Math.max(Math.abs(d.y2 - d.y1), 0.01), 0.2);
        const col = d.x2 >= d.x1 ? '#ffcc00' : C.accent;                    // (yellow: only what is entirely inside)
        ctx.fillStyle = col; ctx.globalAlpha = 0.1; ctx.fill(); ctx.globalAlpha = 0.9;
        ctx.strokeStyle = col; ctx.lineWidth = 1.5 / s; ctx.stroke(); ctx.globalAlpha = 1;
      }
    }

    // labels (screen space)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (settings.showValues && (s >= 9 || !live)) this.drawLabels(ctx, live); else this.labelRects = [];
    if (res) drawResults(this, ctx, res);
    if (maths?.pick) maths.tags(ctx, this);
    if (live) {
      this.drawHeld(ctx);
      if (h && !d && !this.placing && settings.tooltips) this.drawTooltip(ctx, h);
    }
  }

  drawScoped(ctx, pre, net) {
    const app = this.app, c = app.circuit, rx = this.res.x.value, ry = this.res.y.value;
    const by = new Map(c.components.map((o) => [pre + o.id, o])), wires = new Map(c.wires.map((w) => ['w:' + pre + w.id, w]));
    const keyAt = (w) => { const [x, y] = this.peerAt?.get(w) || [w.x1, w.y1], p = net?.points.get(pre + x + ',' + y); return p ? (p.g ? 'g' + p.g[0] : p.node) : null; };
    ctx.save();
    let n = 0;
    for (const t of app.scope.traces) {
      ctx.strokeStyle = ctx.fillStyle = t.color;
      const w = wires.get(t.id), o = by.get(t.id);
      if (w) {
        const k = t.kind === 'v' ? keyAt(w) : null;
        ctx.globalAlpha = 0.45; ctx.lineWidth = 0.42;
        ctx.beginPath();
        for (const q of c.wires) if (q === w || (k !== null && k !== 0 && keyAt(q) === k)) { ctx.moveTo(q.x1, q.y1); ctx.lineTo(q.x2, q.y2); }
        ctx.stroke();
      } else if (o) {
        const b = boxOf(o), mv = this.moving?.comps.has(o.id), pad = 0.25 + (n++ % 3) * 0.12;
        ctx.save();
        ctx.translate(o.x + (mv ? rx : 0), o.y + (mv ? ry : 0));
        ctx.rotate((o.rot & 3) * Math.PI / 2);
        if (o.flip) ctx.scale(-1, 1);
        ctx.beginPath(); ctx.roundRect(b[0] - pad, b[1] - pad, b[2] - b[0] + 2 * pad, b[3] - b[1] + 2 * pad, 0.35);
        ctx.globalAlpha = 0.14; ctx.fill();
        ctx.globalAlpha = 0.8; ctx.lineWidth = 0.09; ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  drawGhost(g) {
    const p = this.placing;
    if (!p.sticker) {
      this.drawComponent(g, { id: '_ghost', type: p.type, x: p.x, y: p.y, rot: p.rot, flip: p.flip, props: p.props }, null, 0.55);
      return;
    }
    const ctx = g.ctx, dx = p.x - p.cx, dy = p.y - p.cy;
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    for (const w of p.data.wires || []) { ctx.moveTo(w.x1 + dx, w.y1 + dy); ctx.lineTo(w.x2 + dx, w.y2 + dy); }
    ctx.strokeStyle = this.colors.accent; ctx.lineWidth = 0.1; ctx.stroke();
    ctx.restore();
    for (const c of p.data.components || []) if (TYPES[c.type]) this.drawComponent(g, { ...c, id: '_ghost', x: c.x + dx, y: c.y + dy }, null, 0.55);
  }

  /* ---------------- others' laser pointers (Whiteboard's) ----------------
     A dot each, in their colour with their name, and its streak: only while their laser is out,
     and only on the sheet they point at. They are kept in grid units, so they stay on the right
     spot while the board is moved or zoomed. Their moves come ~30 times a second and the network
     delivers them unevenly (some late, some bunched up), so each is put on its own timeline, by when
     it was sent, and played back a little behind, along a smooth curve through them. */
  remotePointer(id, p) {
    const ps = this.pointers || (this.pointers = new Map());
    let q = ps.get(id);
    if (!p) { if (q) { q.el.remove(); ps.delete(id); this.dirty = true; } return; }
    if (!q) {
      q = { el: document.createElement('div'), trail: [] };
      q.el.className = 'laser'; q.el.setAttribute('aria-hidden', 'true');
      this.laser.el.after(q.el);
      ps.set(id, q);
    }
    if (q.sheet !== p.sheet) { q.trail = []; q.buf = []; }      // onto another sheet: its coordinates change
    q.sheet = p.sheet; q.color = p.color;
    q.el.style.setProperty('--lc', p.color);
    if (p.name) q.el.dataset.name = p.name; else delete q.el.dataset.name;
    const now = performance.now();
    // When it was sent, on my clock: the sender's time plus the smallest difference seen lately.
    let t = now;
    if (p.t != null) {
      const off = now - p.t;
      q.off = q.off == null || off < q.off ? off : q.off + Math.min(off - q.off, (now - q.got) * 0.02);
      t = p.t + q.off;
      q.late = Math.max(off - q.off, (q.late || 0) * 0.97);
    }
    q.got = now;
    const buf = q.buf || (q.buf = []), last = buf[buf.length - 1];
    if (!last) { q.x = p.x; q.y = p.y; }
    else if (t - last.t > 250) buf.push({ x: last.x, y: last.y, t: Math.max(last.t, t - 33) });   // it was resting: it sets off now
    if (buf.length && t <= buf[buf.length - 1].t) t = buf[buf.length - 1].t + 1;
    buf.push({ x: p.x, y: p.y, t });
    if (buf.length > 60) buf.splice(0, buf.length - 60);
    this.pointersBusy = true;
  }
  playPointer(q, now) {
    const b = q.buf, ph = now - (q.late == null ? 110 : Math.min(300, 45 + q.late));
    if (!b || !b.length) return false;
    while (b.length > 3 && b[2].t <= ph) b.shift();
    let i = 0;
    while (i < b.length - 1 && b[i + 1].t <= ph) i++;
    let x, y;
    if (i >= b.length - 1 || ph <= b[0].t) { const e = ph <= b[0].t ? b[0] : b[b.length - 1]; x = e.x; y = e.y; }
    else {
      const p0 = b[Math.max(0, i - 1)], p1 = b[i], p2 = b[i + 1], p3 = b[Math.min(b.length - 1, i + 2)];
      const u = (ph - p1.t) / (p2.t - p1.t), u2 = u * u, u3 = u2 * u;
      const cr = (a, c, d, e) => 0.5 * (2 * c + (d - a) * u + (2 * a - 5 * c + 4 * d - e) * u2 + (3 * c - a - 3 * d + e) * u3);
      x = cr(p0.x, p1.x, p2.x, p3.x); y = cr(p0.y, p1.y, p2.y, p3.y);
    }
    q.x = x; q.y = y;
    const l = q.trail[q.trail.length - 1];
    if (!l || l.x !== x || l.y !== y) q.trail.push({ x, y, t: now });
    return ph < b[b.length - 1].t;
  }
  drawPointers(now) {
    let busy = false;
    if (!this.pointers?.size) { this.pointersBusy = false; return; }
    const here = this.app.sheetPath?.() || '', r = this.cv.getBoundingClientRect();
    const toScreen = (p) => { const [x, y] = this.toScreen(p.x, p.y); return { x, y, t: p.t }; };
    for (const q of this.pointers.values()) {
      if (this.playPointer(q, now)) busy = true;
      const shown = q.sheet === here;
      q.el.classList.toggle('on', shown);
      if (!shown) continue;
      const [sx, sy] = this.toScreen(q.x, q.y);
      q.el.style.transform = `translate3d(${sx + r.left}px, ${sy + r.top}px, 0)`;
      if (q.trail.length) { this.drawTrail(q.trail, q.color, now, toScreen); busy = true; }
    }
    this.pointersBusy = busy;
  }

  /* The parts' names and values: each where it is clear of the other parts, the wires and one another
     (placeLabels). That is worked out when the circuit or the zoom changes, not in every frame. */
  drawLabels(ctx, live) {
    const app = this.app, s = this.scale, names = app.settings.showNames;
    const size = live ? clamp(s * 0.5, 9, 15) : s * 0.5, u = Math.round((size / s) * 25) / 25;
    let L = this.spots;
    if (!L || L.net !== app.net || L.of !== app.circuit || L.u !== u || L.names !== names || L.n !== app.circuit.components.length) {
      L = this.spots = { net: app.net, of: app.circuit, u, names, n: app.circuit.components.length, map: placeLabels(app.circuit.components, app.circuit.wires, { size: u, names, el: (c) => app.elOf(c), sim: app.simActive ? app.sim : null }) };
    }
    ctx.font = `500 ${size}px ${FONT}`;
    this.labelRects = [];
    for (const c of app.circuit.components) {
      const p = L.map.get(c.id), def = TYPES[c.type];
      if (!p) continue;
      const lines = labelLines(c, names, app.elOf(c), app.simActive && !this.print ? app.eyes.sim : null);
      if (!lines.length) continue;
      const show = p.stack ? lines : [lines.join('  ')];
      let x = p.x, y = p.y;
      if (this.moving?.comps.has(c.id)) { x += this.res.x.value; y += this.res.y.value; }
      const [px, py] = this.toScreen(x, y), lh = size * 1.2, H = lh * show.length;
      ctx.textAlign = p.align; ctx.textBaseline = 'middle';
      ctx.fillStyle = def.liveLabel ? this.colors.fg : this.colors.muted;
      const top = p.base === 'bottom' ? py - H : p.base === 'top' ? py : py - H / 2;
      let w = 0;
      show.forEach((t, k) => { ctx.fillText(t, px, top + lh * (k + 0.5)); w = Math.max(w, ctx.measureText(t).width); });
      const l = p.align === 'left' ? px : p.align === 'right' ? px - w : px - w / 2;
      this.labelRects.push([c, l, top, l + w, top + H]);
    }
  }

  drawTooltip(ctx, h) {
    ctx.__l10n = true;                                      // (the readouts' names are the app's: translated, js/lang.js)
    try { this.drawTooltipHere(ctx, h); } finally { ctx.__l10n = false; }
  }
  drawTooltipHere(ctx, h) {
    const app = this.app;
    if (!app.net) return;
    const lines = []; let more = [];                        // (more: what a board's pin can do, js/pininfo.js)
    if (h.kind === 'term' || h.kind === 'wire') {
      const x = h.kind === 'term' ? h.x : h.wire.x1, y = h.kind === 'term' ? h.y : h.wire.y1;
      const p = app.ptAt(x, y);
      if (!p) return;
      if (h.kind === 'term') {
        const nm = termName(h.comp, h.k);
        lines.push([`${h.comp.name || TYPES[h.comp.type].name}${nm ? ' · ' + nm : ''}`, '']);
        more = TYPES[h.comp.type].pinInfo?.(h.comp, h.k, app.shown ? null : app.elOf(h.comp)) || more;
      } else lines.push(['Wire', '']);
      if (p.werr) lines.push(['Widths', 'don’t match']);
      if (p.g) lines.push(['Bus', `${p.g.length} bits`], ['Value', codesText(p.g.map((g) => app.eyes.sim.S.code(g)))]);
      else if (app.fabric) lines.push(['Value', app.fabric.live ? (app.fabric.V(p.node) > 1 ? '1' : '0') : '—']);
      else if (p.lone) { const q = app.net.elements.find((e) => e.id === p.lone[0].id); lines.push(['Voltage', q?.st ? fmtSI(q.def.loneV(q, p.lone[1]), 'V') : '—']); }
      else if (p.sig) lines.push(['Signal', fmtNum((app.shown || app).sim.V(p.node))]);
      else lines.push(['Node voltage', p.node === 0 ? '0 V (ground)' : fmtSI((app.shown || app).sim.V(p.node), 'V')]);
      if (h.kind === 'wire') {
        const e = app.net.edges.find((q) => q.w === h.wire);
        if (e && !p.g && !p.sig && !app.shown && !app.fabric) lines.push(['Current', fmtSI(Math.abs(e.I), 'A')]);
      }
    } else if (h.kind === 'comp') {
      const el = app.shown ? app.shown.by.get((app.scopePrefix || '') + h.comp.id) : app.elOf(h.comp);
      const def = TYPES[h.comp.type];
      lines.push([h.comp.name ? `${h.comp.name} · ${def.name}` : def.name, '']);
      if (el && app.overIds?.has(el.id)) lines.push(['Overloaded', 'it would burn out']);
      if (el && def.readout) for (const r of def.readout(el, (app.shown || app.eyes).sim)) lines.push(r);
    } else return;
    lines.push(...more);
    if (lines.length < 2 && h.kind !== 'comp') return;
    const pad = 8, lh = 17;
    ctx.font = `500 12px ${FONT}`;
    let w = 0;
    for (const [a, b] of lines) w = Math.max(w, ctx.measureText(a).width + (b ? ctx.measureText(b).width + 16 : 0));
    const W = w + pad * 2, H = lines.length * lh + pad * 2 - 4;
    let x = this.mouse.sx + 16, y = this.mouse.sy + 18;
    if (x + W > this.W - 8) x = this.mouse.sx - W - 12;
    if (y + H > this.H - 8) y = this.mouse.sy - H - 12;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.18)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 4;
    ctx.beginPath(); ctx.roundRect(x, y, W, H, 9);
    ctx.fillStyle = this.colors.tip; ctx.fill();
    ctx.restore();
    ctx.textBaseline = 'middle';
    lines.forEach(([a, b, tone], i) => {
      const yy = y + pad + i * lh + 6;
      ctx.textAlign = 'left';
      ctx.font = i === 0 ? `600 12px ${FONT}` : `400 12px ${FONT}`;
      ctx.fillStyle = i === 0 ? this.colors.tipInk : tone === 'warn' ? (this.colors.tipInk === '#f5f5f7' ? '#ff9f0a' : '#c45500') : this.colors.muted;
      ctx.fillText(a, x + pad, yy);
      if (b) {
        ctx.textAlign = 'right';
        ctx.font = `500 12px ${FONT}`;
        ctx.fillStyle = this.colors.tipInk;
        ctx.fillText(b, x + W - pad, yy);
      }
    });
  }

  drawCurrents(ctx, dt, running) {
    const app = this.app;
    const k = app.settings.currentSpeed;
    const SP = 0.8; // spacing in grid units
    const speed = (I) => (Math.abs(I) < 1e-7 ? 0 : clamp(I * k, -14, 14));
    ctx.fillStyle = this.colors.dot;
    const r = 0.11;
    ctx.beginPath();
    const pre = app.scopePrefix || '';
    for (const e of app.net.edges) {
      if (e.scope !== pre) continue;
      const v = speed(e.I);
      if (!v) continue;
      if (running) e.phase = (((e.phase + v * dt) % SP) + SP) % SP;
      const L = Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y);
      const ux = (e.b.x - e.a.x) / L, uy = (e.b.y - e.a.y) / L;
      for (let p = e.phase; p < L; p += SP) {
        const x = e.a.x + ux * p, y = e.a.y + uy * p;
        ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2);
      }
    }
    ctx.fill();
    for (const c of app.circuit.components) {
      const el = app.elOf(c);
      if (!el || !el.ti) continue;
      const paths = pathsOf(c);
      el.phase ||= [];
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate((c.rot & 3) * Math.PI / 2);
      if (c.flip) ctx.scale(-1, 1);
      ctx.beginPath();
      paths.forEach((pth, i) => {
        const v = speed(el.ti[pth.k] || 0);
        if (!v) return;
        let ph = el.phase[i] || 0;
        if (running) ph = (((ph + v * dt) % SP) + SP) % SP;
        el.phase[i] = ph;
        let acc = 0;
        let next = ph;
        for (let j = 0; j + 1 < pth.pts.length; j++) {
          const [x1, y1] = pth.pts[j], [x2, y2] = pth.pts[j + 1];
          const L = Math.hypot(x2 - x1, y2 - y1);
          while (next < acc + L) {
            const t = (next - acc) / L;
            const x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t;
            ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2);
            next += SP;
          }
          acc += L;
        }
      });
      ctx.fill();
      ctx.restore();
    }
  }

  /**
   * Render a rectangle of the board (grid units) into ctx for export.
   * opt: { x, y, w, h (grid), scale (px per grid unit), style: 'live'|'print', bg, grid, pictures, dpr }
   */
  renderExport(ctx, opt) {
    const save = { scale: this.scale, ox: this.ox, oy: this.oy, sel: this.sel, moving: this.moving, hover: this.hover, colors: this.colors, rgb: this.rgb, print: this.print, drag: this.drag, placing: this.placing };
    try {
      this.scale = opt.scale; this.ox = -opt.x * opt.scale; this.oy = -opt.y * opt.scale;
      this.sel = new Set(); this.moving = null; this.hover = null; this.drag = null; this.placing = null;
      this.print = opt.style === 'print';
      const ink = opt.dark ? { fg: '#f5f5f7', muted: '#a1a1a6', wire: '#8e8e93' } : { fg: '#1d1d1f', muted: '#6e6e73', wire: '#8e8e93' };
      if (this.print) this.colors = { ...this.colors, ...PRINT_COLORS, ...(opt.dark ? { fg: '#f5f5f7', muted: '#c7c7cc', wire: '#f5f5f7', grid: 'rgba(255,255,255,0.2)' } : {}) };
      else this.colors = { ...this.colors, ...ink, grid: opt.dark ? 'rgba(235,235,245,0.16)' : 'rgba(60,60,67,0.22)' };
      const paper = opt.bg || (opt.dark ? '#1c1c1e' : '#ffffff');      // what symbol bodies are filled with
      this.colors.bg = paper; this.colors.paper = paper; this.colors.panel = paper;
      this.rgb = { ...this.rgb, wire: hexToRgb(this.colors.wire) };
      this.renderScene(ctx, { dpr: opt.dpr || 1, W: opt.w * opt.scale, H: opt.h * opt.scale, bg: opt.bg, grid: opt.grid, pictures: opt.pictures, dt: 0, running: false, live: false });
    } finally { Object.assign(this, save); this.dirty = true; }
  }

  /** Render a component icon into a small canvas (palette). */
  static drawIcon(canvas, type, colors) {
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.clientWidth || 44, H = canvas.clientHeight || 32;
    canvas.width = W * dpr; canvas.height = H * dpr;
    // (drawn once: kept in ordinary memory, where it outlives a restart of the browser's graphics process)
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const def = TYPES[type];
    const c = { id: '_icon', type, x: 0, y: 0, rot: 0, props: {} };
    for (const p of def.props) c.props[p.key] = p.def;
    if (type === 'text') c.props.text = 'Aa';
    const b = boxOf(c);
    const bw = b[2] - b[0], bh = b[3] - b[1];
    const s = Math.min((W - 6) / bw, (H - 6) / bh, 9);
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (W / 2 - ((b[0] + b[2]) / 2) * s), dpr * (H / 2 - ((b[1] + b[3]) / 2) * s));
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const fake = { colors, app: { settings: { voltColors: false }, simActive: false, sim: { V: () => 0 } }, sel: new Set(), moving: null, res: { x: { value: 0 }, y: { value: 0 } } };
    const g = Editor.prototype.makeG.call(fake, ctx);
    g.lw = Math.max(0.1, 1.5 / s);
    g.fg = colors.fg; g.c = c; g.el = null;
    g.tc = () => colors.fg;
    g.grad = () => colors.fg;
    def.draw(g, c, null, null);
  }

  /** A small preview of a set of components and wires (stickers, gallery thumbnails). */
  static thumbnail(data, colors, W = 240, H = 160, images) {
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    if (colors.fill) { ctx.fillStyle = colors.fill; ctx.fillRect(0, 0, W, H); }
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    const comps = (data.components || []).filter((c) => TYPES[c.type]);
    for (const c of comps) { const b = worldBox(c); x1 = Math.min(x1, b[0]); y1 = Math.min(y1, b[1]); x2 = Math.max(x2, b[2]); y2 = Math.max(y2, b[3]); }
    for (const w of data.wires || []) { x1 = Math.min(x1, w.x1, w.x2); y1 = Math.min(y1, w.y1, w.y2); x2 = Math.max(x2, w.x1, w.x2); y2 = Math.max(y2, w.y1, w.y2); }
    for (const p of data.pictures || []) { x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y); x2 = Math.max(x2, p.x + p.w); y2 = Math.max(y2, p.y + p.h); }
    if (!Number.isFinite(x1)) return cv;
    const pad = 1.2;
    const s = Math.min(W / (x2 - x1 + pad * 2), H / (y2 - y1 + pad * 2), W / 12);
    ctx.setTransform(s, 0, 0, s, W / 2 - ((x1 + x2) / 2) * s, H / 2 - ((y1 + y2) / 2) * s);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const p of data.pictures || []) {
      const img = images && images(p.img);
      if (img) { ctx.globalAlpha = p.opacity ?? 1; ctx.drawImage(img, p.x, p.y, p.w, p.h); ctx.globalAlpha = 1; }
      else { ctx.fillStyle = 'rgba(128,128,128,0.15)'; ctx.fillRect(p.x, p.y, p.w, p.h); }
    }
    ctx.beginPath();
    for (const w of data.wires || []) { ctx.moveTo(w.x1, w.y1); ctx.lineTo(w.x2, w.y2); }
    ctx.strokeStyle = colors.fg; ctx.lineWidth = Math.max(0.1, 1.4 / s); ctx.stroke();
    const fake = { colors, app: { settings: { voltColors: false }, simActive: false, sim: { V: () => 0 } }, sel: new Set(), moving: null, res: { x: { value: 0 }, y: { value: 0 } } };
    const g = Editor.prototype.makeG.call(fake, ctx);
    g.lw = Math.max(0.1, 1.4 / s);
    g.tc = () => colors.fg; g.grad = () => colors.fg;
    for (const c of comps) {
      ctx.save();
      ctx.translate(c.x, c.y); ctx.rotate((c.rot & 3) * Math.PI / 2); if (c.flip) ctx.scale(-1, 1);
      g.c = c; g.el = null; g.fg = colors.fg; g.sel = false;
      try { TYPES[c.type].draw(g, { ...c, props: savedProps(c.type, c.props) }, null, null); } catch { /* ignore */ }
      ctx.restore();
    }
    return cv;
  }
}
