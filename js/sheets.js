'use strict';
// Hierarchical sheets: a block on the board that holds a circuit of its own (like a macro in
// Zelio Soft, or a sheet in KiCad). The block's pins (set on the block: their names, kinds, sides
// and places along its edges) come inside as sheet pins, which can be moved but never deleted.
// Opening the block shows its circuit, on its own paper; the simulation runs through all of it.
//
//   c.sheet = { w, h, pins: [{ id, name, kind, side: 'l'|'r'|'t'|'b', pos }], board,
//               components: [...], wires: [...], pictures: [...] }
//
// The sheet object is the circuit shown while it is open (js/app.js swaps app.circuit to it), so
// editing inside changes the block, and saving the circuit saves every sheet in it.

const PIN_KINDS = ['input', 'output', 'bidirectional', 'passive'];
const PIN_TEXT = 0.6;
const SIDES = { l: 'Left', r: 'Right', t: 'Top', b: 'Bottom' };

function newSheet() {
  return {
    w: 8, h: 6,
    pins: [{ id: 'p' + uid(), name: 'IN', kind: 'input', side: 'l', pos: 3 }, { id: 'p' + uid(), name: 'OUT', kind: 'output', side: 'r', pos: 3 }],
    board: { kind: 'infinite' }, components: [], wires: [], pictures: [],
  };
}
const sheetOf = (c) => c.sheet || newSheet.DEFAULT || (newSheet.DEFAULT = newSheet());

/* The terminal of a pin, and the point where it meets the block's edge. */
function pinTerm(s, p) {
  return p.side === 'l' ? [-1, p.pos] : p.side === 'r' ? [s.w + 1, p.pos] : p.side === 't' ? [p.pos, -1] : [p.pos, s.h + 1];
}
function pinEdge(s, p) {
  return p.side === 'l' ? [0, p.pos] : p.side === 'r' ? [s.w, p.pos] : p.side === 't' ? [p.pos, 0] : [p.pos, s.h];
}
const pinRoom = (s, p) => (p.side === 'l' || p.side === 'r' ? s.h : s.w);

function plainSheet(s, plain) {
  return {
    w: s.w, h: s.h, pins: s.pins.map((p) => ({ id: p.id, name: p.name, kind: p.kind, side: p.side, pos: p.pos })),
    board: s.board, components: s.components.map((o) => plain('c', o)), wires: s.wires.map((o) => plain('w', o)), pictures: s.pictures.map((o) => plain('p', o)),
  };
}
function acceptSheet(r, accept) {
  if (!r || typeof r !== 'object') { const s = newSheet(); syncSheetPorts(s); return s; }
  const int = (v, lo, hi, d) => (Number.isFinite(+v) ? clamp(Math.round(+v), lo, hi) : d);
  const s = { w: int(r.w, 2, 200, 8), h: int(r.h, 2, 200, 6), pins: [], board: normalizeBoard(r.board), components: [], wires: [], pictures: [] };
  const ids = new Set();
  for (const p of Array.isArray(r.pins) ? r.pins.slice(0, 200) : []) {
    if (!p || typeof p !== 'object') continue;
    const side = SIDES[p.side] ? p.side : 'l';
    let id = typeof p.id === 'string' && p.id.length <= 64 ? p.id : 'p' + uid();
    if (ids.has(id)) id = 'p' + uid();
    ids.add(id);
    const pin = { id, name: String(p.name ?? '').slice(0, 40) || 'P', kind: PIN_KINDS.includes(p.kind) ? p.kind : 'passive', side, pos: 1 };
    pin.pos = int(p.pos, 1, Math.max(1, pinRoom(s, pin) - 1), 1);
    s.pins.push(pin);
  }
  const seen = new Set();
  const take = (k, list, out) => { for (const x of Array.isArray(list) ? list : []) { const o = accept(k, x); if (!o) continue; if (seen.has(o.id)) o.id = uid(); seen.add(o.id); out.push(o); } };
  take('c', r.components, s.components); take('w', r.wires, s.wires); take('p', r.pictures, s.pictures);
  syncSheetPorts(s);
  return s;
}

/* The sheet pins inside match the block's pins: renamed with them, added for new ones (at the
   sheet's edge, facing in), gone with removed ones. */
function syncSheetPorts(s) {
  const want = new Map(s.pins.map((p) => [p.id, p]));
  s.components = s.components.filter((c) => c.type !== 'sheetpin' || want.has(c.props.pin));
  const have = new Set(s.components.filter((c) => c.type === 'sheetpin').map((c) => c.props.pin));
  const page = typeof pageOf === 'function' ? pageOf(s.board) : null;
  for (const c of s.components) if (c.type === 'sheetpin') { const p = want.get(c.props.pin); c.props.name = p.name; c.props.kind = p.kind; }
  // New pins: along the sheet's edge, in the order they have on the block, around the middle.
  const bySide = { l: [], r: [], t: [], b: [] };
  for (const p of s.pins) bySide[p.side].push(p);
  const [L, R, T, B] = page ? [page.x + 7, page.x + page.w - 7, page.y + 7, page.y + page.h - 7] : [-12, 12, -12, 12];
  const midY = Math.round((T + B) / 2), midX = Math.round((L + R) / 2);
  for (const p of s.pins) {
    if (have.has(p.id)) continue;
    const list = bySide[p.side], i = list.indexOf(p), off = Math.round((i - (list.length - 1) / 2) * 3);
    let x, y, rot;
    // A pin's port: its wire end towards the middle of the sheet, its body towards the edge.
    if (p.side === 'l') { x = L; y = midY + off; rot = 2; }
    else if (p.side === 'r') { x = R; y = midY + off; rot = 0; }
    else if (p.side === 't') { x = midX + off * 2; y = T; rot = 3; }
    else { x = midX + off * 2; y = B; rot = 1; }
    s.components.push({ id: uid(), type: 'sheetpin', x, y, rot, flip: false, props: { pin: p.id, name: p.name, kind: p.kind } });
  }
}

/* A circuit and every sheet inside it, at any depth. */
function* allCircuits(circ) {
  yield circ;
  for (const c of circ.components) if (c.sheet) yield* allCircuits(c.sheet);
}

/* ---------- the block ---------- */
def('subsheet', {
  name: 'Hierarchical Sheet', cat: 'Annotation', prefix: 'SH', hasSheet: true, single: true, dockTool: true,
  desc: 'A circuit of its own inside this one. Open it to build it (double-click, or Open); its pins join it to this circuit.',
  props: [{ key: 'title', label: 'Title', type: 'text', def: 'Sheet' }],
  terms: [],
  termsOf(c) { const s = sheetOf(c); return s.pins.map((p) => pinTerm(s, p)); },
  termNameOf(c, k) { return sheetOf(c).pins[k]?.name; },
  box(c) {
    // Room for the pins' names, which sit outside the block, along their leads.
    const s = sheetOf(c), w = (side) => s.pins.filter((p) => p.side === side).reduce((a, p) => Math.max(a, textW(p.name, PIN_TEXT) + 0.3), 0);
    const tb = s.pins.some((p) => p.side === 't') ? 1.3 : 0, bb = s.pins.some((p) => p.side === 'b') ? 1.3 : 0;
    return [-Math.max(1, w('l')), -1.7 - tb, s.w + Math.max(1, w('r')), s.h + 1 + bb];
  },
  label: () => '',
  draw(g, c) {
    const s = sheetOf(c), f = g.fg;
    g.poly([[0, 0], [s.w, 0], [s.w, s.h], [0, s.h]], f, true, g.bg);
    // a folded corner: a sheet of paper
    const k = Math.min(1, s.w / 4, s.h / 4);
    g.poly([[s.w - k, 0], [s.w - k, k], [s.w, k]], f, false);
    g.text(String(c.props.title || 'Sheet'), 0, s.pins.some((p) => p.side === 't') ? -2.15 : -0.85, { size: 0.8, weight: 600, align: 'left', color: f, rotate: true });
    s.pins.forEach((p, i) => {
      const [tx, ty] = pinTerm(s, p), [ex, ey] = pinEdge(s, p), el = g.el, bad = !!el?.werrPins?.has(i);
      g.line(tx, ty, ex, ey, bad ? WERR : g.tc(i), el?.pts?.[i]?.g ? 2.6 : 1);     // (thick on a bus; red: its width differs inside and out)
      // a small arrow on the pin: into the sheet (input), out of it (output), both ways (bidirectional)
      const ux = Math.sign(ex - tx), uy = Math.sign(ey - ty), mx = (tx + ex) / 2, my = (ty + ey) / 2, a = 0.22;
      const tri = (dir) => g.poly([[mx + dir * ux * a, my + dir * uy * a], [mx - dir * ux * a - uy * a, my - dir * uy * a + ux * a], [mx - dir * ux * a + uy * a, my - dir * uy * a - ux * a]], f, true, f);
      if (p.kind === 'input') tri(1); else if (p.kind === 'output') tri(-1);
      else if (p.kind === 'bidirectional') g.poly([[mx + ux * a, my + uy * a], [mx - uy * a, my + ux * a], [mx - ux * a, my - uy * a], [mx + uy * a, my - ux * a]], f, true, f);
      // The name: outside the block, just above its lead (beside it, for a pin on the top or bottom).
      const pc = g.pinSel === p.id ? g.on : f, pw = g.pinSel === p.id ? 700 : 500;   // the pin selected on its own: in the accent colour
      if (p.side === 'l') g.text(p.name, -0.15, p.pos - 0.62, { size: PIN_TEXT, align: 'right', color: pc, weight: pw, rotate: true });
      else if (p.side === 'r') g.text(p.name, s.w + 0.15, p.pos - 0.62, { size: PIN_TEXT, align: 'left', color: pc, weight: pw, rotate: true });
      else if (p.side === 't') g.text(p.name, p.pos + 0.3, -0.55, { size: PIN_TEXT, align: 'left', color: pc, weight: pw, rotate: true });
      else g.text(p.name, p.pos + 0.3, s.h + 0.55, { size: PIN_TEXT, align: 'left', color: pc, weight: pw, rotate: true });
      if (g.pinSel === p.id) { g.circle(tx, ty, 0.45, g.on, null); g.line(tx, ty, ex, ey, g.on, 2); }
    });
  },
  paths: (c) => { const s = sheetOf(c); return s.pins.map((p, k) => ({ pts: [pinTerm(s, p), pinEdge(s, p)], k })); },
  readout: (el, S) => sheetOf(el.c).pins.map((p, k) => [p.name, el.werrPins?.has(k) ? 'widths don’t match' : el.pts[k]?.g ? codesText(el.pts[k].g.map((q) => S.code(q))) : fmtSI(S.V(el.n[k] ?? 0), 'V')]),
  placed(app, c) { c.sheet = newSheet(); syncSheetPorts(c.sheet); },
  afterPlace(app, c) { app.openSheets('subsheet', c); },
  inspect(app, host, c) { app.inspectSheet(host, c); },
  open(app, c) { app.enterSheet(c); },
});

/* ---------- a pin, inside the sheet ---------- */
def('sheetpin', {
  name: 'Sheet Pin', cat: 'Annotation', fixed: true, hidden: true, terms: [[0, 0]], labelOff: [2.7, 0],
  scopes: (c, el) => (el?.pts?.[0]?.g ? [] : ['v', 'i']),          // (on a bus: nothing for the scope)
  desc: 'Where a pin of this sheet comes in. It is set on the sheet’s block outside: rename it, change its kind or remove it there.',
  props: [
    { key: 'pin', type: 'text', def: '', hidden: true },
    { key: 'name', label: 'Name', type: 'text', def: 'P', hidden: true },
    { key: 'kind', label: 'Kind', type: 'select', options: PIN_KINDS, def: 'passive', hidden: true },
  ],
  box: (c) => [-0.2, -0.6, labelGeom(c.props.name, c.props.kind).x1 + 0.2, 0.6],
  label: () => '',
  draw(g, c) { const k = labelLook(g); drawLabelShape(g, String(c.props.name ?? ''), c.props.kind || 'passive', k.col, k.w); },
  measure: (el, S) => ({ v: S.V(el.n[0]), i: 0 }),
  // the current coming in through the pin, into the sheet's circuit (worked out by the app after each step)
  readout: (el, S) => (el.pts[0].g || el.werr ? labelReadout(el, S) : [['Voltage', fmtSI(S.V(el.n[0]), 'V')], ['Current in', fmtSI(el.ti ? -el.ti[0] : 0, 'A')]]),
  measure: (el, S) => ({ v: S.V(el.n[0]), i: el.ti ? -el.ti[0] : 0 }),
});

/* The currents through a sheet's pins: by Kirchhoff, what flows into everything inside the sheet
   (at any depth) at the pin's node. The block gets them as its terminal currents and the sheet pin
   inside the opposite, so the wires on both sides show their current and the readouts have it. */
function sheetLinks(net) {
  const out = [];
  for (const el of net.elements) {
    if (!el.def.hasSheet || !el.c.sheet) continue;
    const inner = el.id + '/', pins = el.c.sheet.pins;
    const ports = pins.map((p) => net.elements.find((e) => e.scope === inner && e.type === 'sheetpin' && e.c.props.pin === p.id) || null);
    const inside = net.elements.filter((e) => e.scope.startsWith(inner) && !e.def.hasSheet && e.type !== 'sheetpin');
    out.push({ el, ports, inside });
  }
  return out;
}
function sheetCurrents(links) {
  for (const L of links) {
    const n = L.el.n, ti = new Array(n.length).fill(0);
    for (const e of L.inside) {
      if (!e.ti) continue;
      for (let j = 0; j < e.n.length; j++) { const k = n.indexOf(e.n[j]); if (k >= 0) ti[k] += e.ti[j] || 0; }
    }
    L.el.ti = ti;
    L.ports.forEach((q, k) => { if (q) q.ti = [-ti[k]]; });
  }
}

/* ---------- picking a block's pins and edges (the editor) ---------- */
/* The pin of a sheet block under a point (on its lead or its name), or null. */
function hitSheetPin(comps, wx, wy, r) {
  for (let i = comps.length - 1; i >= 0; i--) {
    const c = comps[i];
    if (!c.sheet || !TYPES[c.type].hasSheet) continue;
    const s = c.sheet, [lx, ly] = toLocal(c, wx, wy);
    for (const p of s.pins) {
      const [tx, ty] = pinTerm(s, p), [ex, ey] = pinEdge(s, p);
      if (distToSeg(lx, ly, tx, ty, ex, ey) < r) return { comp: c, pin: p };
      // its name, outside the block beside the lead
      const w = textW(p.name, PIN_TEXT) + 0.2;
      let b;
      if (p.side === 'l') b = [-w - 0.1, p.pos - 1.05, 0, p.pos - 0.2];
      else if (p.side === 'r') b = [s.w, p.pos - 1.05, s.w + w + 0.1, p.pos - 0.2];
      else if (p.side === 't') b = [p.pos + 0.1, -1.05, p.pos + w + 0.3, -0.05];
      else b = [p.pos + 0.1, s.h + 0.05, p.pos + w + 0.3, s.h + 1.05];
      if (lx >= b[0] && lx <= b[2] && ly >= b[1] && ly <= b[3]) return { comp: c, pin: p };
    }
  }
  return null;
}
/* The edge of a sheet block under a point: { comp, side, pos }, or null. */
function hitSheetEdge(c, wx, wy, r) {
  if (!c || !c.sheet) return null;
  const s = c.sheet, [lx, ly] = toLocal(c, wx, wy);
  const near = (v, a) => Math.abs(v - a) < r;
  const inX = lx > 0.5 && lx < s.w - 0.5, inY = ly > 0.5 && ly < s.h - 0.5;
  if (near(lx, 0) && inY) return { comp: c, side: 'l', pos: Math.round(ly) };
  if (near(lx, s.w) && inY) return { comp: c, side: 'r', pos: Math.round(ly) };
  if (near(ly, 0) && inX) return { comp: c, side: 't', pos: Math.round(lx) };
  if (near(ly, s.h) && inX) return { comp: c, side: 'b', pos: Math.round(lx) };
  return null;
}
/* The free place nearest `want` on a side: pins stay at least 2 steps apart (so neither they nor their
   names run into each other). null when the side is full. `self`: a pin that is moving (not in the way). */
function freePinPos(s, side, want, self) {
  const room = side === 'l' || side === 'r' ? s.h : s.w, taken = s.pins.filter((p) => p !== self && p.side === side).map((p) => p.pos);
  const ok = (q) => q >= 1 && q <= room - 1 && taken.every((t) => Math.abs(t - q) >= 2);
  want = clamp(Math.round(want), 1, Math.max(1, room - 1));
  for (let d = 0; d <= room; d++) { if (ok(want - d)) return want - d; if (ok(want + d)) return want + d; }
  return null;
}
/* Where a pin dragged to a point goes: the nearest edge, the nearest free step along it. */
function sheetSpot(c, wx, wy, pin) {
  const s = c.sheet, [lx, ly] = toLocal(c, wx, wy);
  const d = { l: Math.abs(lx), r: Math.abs(lx - s.w), t: Math.abs(ly), b: Math.abs(ly - s.h) };
  const sides = Object.keys(d).sort((a, b) => d[a] - d[b]);
  for (const side of sides) {
    const pos = freePinPos(s, side, side === 'l' || side === 'r' ? ly : lx, pin);
    if (pos != null) return { side, pos };
  }
  return { side: pin.side, pos: pin.pos };
}

const NAV_ICON = {
  root: '<svg viewBox="0 0 24 24"><path d="M4 11.5 12 5l8 6.5"/><path d="M6.5 10v9h11v-9"/></svg>',
  sheet: '<svg viewBox="0 0 24 24"><path d="M6.5 3.5h7l4 4v13h-11z"/><path d="M13.5 3.5v4h4M9 12h6M9 15.5h6"/></svg>',
};

/* ---------- the app's side: opening sheets, the path, the block's parameters ---------- */
const SheetMixin = {
  /** A new pin on a block's edge, where it was double-tapped (at the nearest free place, pins 2
      steps apart): its name is typed at once, in place. */
  addSheetPin(c, side, pos) {
    const s = c.sheet;
    pos = freePinPos(s, side, pos, null);
    if (pos == null) { this.toast('There is no room for another pin on that side: make the block bigger'); return; }
    let n = s.pins.length + 1;
    while (s.pins.some((q) => q.name === 'P' + n)) n++;
    const pin = { id: 'p' + uid(), name: 'P' + n, kind: side === 'r' ? 'output' : 'input', side, pos };
    s.pins.push(pin);
    syncSheetPorts(s);
    this.editor.pinSel = { comp: c, id: pin.id };
    this.editor.sel = new Set([c.id]);
    this.commit();
    this.selectionChanged();
    this.refreshInspector(true);
    this.renameSheetPin(c, pin.id);
  },
  /** Rename a pin in place: a field over its name, Enter to keep, Esc to leave it as it was. */
  renameSheetPin(c, id) {
    const pin = c.sheet.pins.find((p) => p.id === id);
    if (!pin) return;
    document.querySelector('.pin-edit')?.remove();
    // Over the pin's name, where it is drawn (outside the block, above its lead).
    const s = c.sheet, ed = this.editor, half = textW(pin.name, PIN_TEXT) / 2 + 0.1;
    const at = pin.side === 'l' ? [-0.15 - half, pin.pos - 0.62] : pin.side === 'r' ? [s.w + 0.15 + half, pin.pos - 0.62]
      : pin.side === 't' ? [pin.pos + 0.3 + half, -0.55] : [pin.pos + 0.3 + half, s.h + 0.55];
    const [wx, wy] = xf(c, at[0], at[1]);
    const [sx, sy] = ed.toScreen(wx, wy), r = ed.cv.getBoundingClientRect();
    const inp = document.createElement('input');
    inp.className = 'pin-edit glass'; inp.value = pin.name; inp.maxLength = 40; inp.spellcheck = false;
    inp.setAttribute('aria-label', 'Pin name');
    inp.style.left = Math.round(r.left + sx) + 'px'; inp.style.top = Math.round(r.top + sy) + 'px';
    document.body.appendChild(inp);
    inp.focus(); inp.select();
    let done = false;
    const finish = (keep) => {
      if (done) return;
      done = true;
      const v = inp.value.trim().slice(0, 40);
      inp.remove();
      if (keep && v && v !== pin.name) { pin.name = v; syncSheetPorts(s); this.commit(); this.refreshInspector(true); this.updateSelBar(); }
      ed.dirty = true;
    };
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
    inp.addEventListener('blur', () => finish(true));
  },
  deleteSheetPin(c, id) {
    const s = c.sheet, pin = s.pins.find((p) => p.id === id);
    if (!pin) return;
    s.pins = s.pins.filter((p) => p !== pin);
    syncSheetPorts(s);
    this.editor.pinSel = null;
    this.commit();
    this.refreshInspector(true);
    this.toast(`Pin ${pin.name} removed`, 'Undo', () => this.undo(), 5000);
  },

  /** The path of the sheet on screen, as it begins the ids of its parts and points in the netlist. */
  get scopePrefix() { return (this.stack || []).map((e) => e.comp.id + '/').join(''); },
  pid(id) { return this.scopePrefix + id; },
  elOf(c) { return this.elById.get(this.scopePrefix + c.id); },
  ptAt(x, y) { return this.net?.points.get(this.scopePrefix + x + ',' + y); },
  inSheet() { return !!(this.stack && this.stack.length); },

  /** Open a block's sheet: its circuit is the one on screen, with its own undo, until you leave it. */
  enterSheet(c, { quiet = false } = {}) {
    if (!c || !c.sheet) return;
    this.commit();
    this.editor.cancelPlacing?.();
    this.editor.abandon?.();
    this.stack = this.stack || [];
    this.stack.push({ circuit: this.circuit, comp: c, history: this.history, hIndex: this.hIndex, snap: this.snap, view: { s: this.editor.scale, x: this.editor.ox, y: this.editor.oy } });
    const root = this;
    Object.defineProperty(c.sheet, 'settings', { configurable: true, enumerable: false, get: () => root.root.settings, set: (v) => { root.root.settings = v; } });
    this.circuit = c.sheet;
    this.history = []; this.hIndex = -1; this.snap = this.snapMap();
    this.editor.sel = new Set();
    this.recompile();
    this.updateUndo();
    this.refreshInspector(true);
    this.updateSelBar();
    this.renderCrumbs(); this.fabricBar();
    this.editor.fit(!quiet, isSheet(c.sheet.board) ? 'page' : 'auto');
    if (!quiet) this.toast(`${c.props.title || c.name || 'Sheet'} · Esc or the path at the top goes back`);
  },
  /** Back to the sheet (or circuit) holding this one: what changed here is one undo step there. */
  leaveSheet({ quiet = false } = {}) {
    if (!this.inSheet()) return;
    this.commit();
    this.editor.cancelPlacing?.();
    this.editor.abandon?.();
    const e = this.stack.pop();
    this.circuit = e.circuit;
    this.history = e.history; this.hIndex = e.hIndex; this.snap = e.snap;
    this.editor.sel = new Set([e.comp.id]);
    this.commit();                                   // the block holds the new sheet: an undo step here
    this.updateUndo();
    this.refreshInspector(true);
    this.updateSelBar();
    this.renderCrumbs(); this.fabricBar();
    if (quiet) { this.editor.scale = e.view.s; this.editor.ox = e.view.x; this.editor.oy = e.view.y; this.editor.dirty = true; this.viewChanged?.(); }
    else this.editor.animateTo(e.view.s, e.view.x, e.view.y);
  },
  /** The parts at hand are those that can be put here: other ones inside an FPGA. */
  fabricBar() { const on = !!this.fabricBoard(); if (on === !!this.barFabric) return; this.barFabric = on; this.fillParts(); this.layoutPanels(); },
  leaveTo(depth, opt) { while (this.inSheet() && this.stack.length > depth) this.leaveSheet(opt); },

  /* Up a level, and the sheet shown (opening the tree of every sheet): under the undo bar, as in
     Whiteboard. Shown when the circuit has sheets. */
  renderCrumbs() {
    const bar = $('#bar-nav'), inside = this.inSheet();
    const show = inside || this.root.components.some((c) => c.sheet);
    if (bar.hidden === show) { bar.hidden = !show; this.layoutPanels?.(); }
    if (!show) return;
    const names = [this.shownTitle(), ...this.stack.map((e) => e.comp.props.title || e.comp.name || 'Sheet')];
    $('#nav-up').disabled = !inside;
    const was = $('#nav-name').textContent;
    $('#nav-name').textContent = names[names.length - 1];
    $('#nav-icon').innerHTML = inside ? NAV_ICON.sheet : NAV_ICON.root;
    $('#nav-path').title = names.join(' / ');
    if (was !== names[names.length - 1]) this.layoutPanels?.();
  },
  buildNav() {
    $('#nav-up').onclick = () => { this.closeMenus(); this.leaveSheet(); };
    $('#nav-path').onclick = () => {
      const m = $('#nav-menu');
      if (m.classList.contains('open')) { this.closeMenus(); return; }
      this.closeMenus();
      const r = $('#bar-nav').getBoundingClientRect(), cur = this.stack.map((e) => e.comp);
      m.textContent = '';
      const head = document.createElement('p'); head.className = 'nav-head'; head.textContent = 'Every sheet'; m.appendChild(head);
      const row = (label, depth, kind, chain) => {
        const b = document.createElement('button');
        b.className = 'mi nav-mi'; b.setAttribute('role', 'menuitemradio');
        b.style.paddingInlineStart = 10 + depth * 18 + 'px';
        b.innerHTML = NAV_ICON[kind];
        const t = document.createElement('span'); t.textContent = label; b.appendChild(t);
        b.setAttribute('aria-checked', String(chain.length === cur.length && chain.every((c, i) => c === cur[i])));
        b.onclick = () => { this.closeMenus(); this.goToSheets(chain); };
        m.appendChild(b);
      };
      row(this.shownTitle(), 0, 'root', []);
      // As a file tree: each sheet followed by the sheets inside it.
      (function walk(circ, chain, depth) {
        for (const c of circ.components) if (c.sheet) { const ch = chain.concat(c); row(c.props.title || c.name || 'Sheet', depth, 'sheet', ch); walk(c.sheet, ch, depth + 1); }
      })(this.root, [], 1);
      m.classList.add('open');
      m.style.top = Math.round(r.bottom + 8) + 'px';
      m.style.left = Math.round(Math.max(8, r.right - m.offsetWidth)) + 'px';
      $('#nav-path').setAttribute('aria-expanded', 'true');
    };
  },
  /** Open the sheets of a chain of blocks (outermost first), leaving what is open as far as needed. */
  goToSheets(chain) {
    let same = 0;
    while (same < chain.length && same < this.stack.length && this.stack[same].comp === chain[same]) same++;
    this.leaveTo(same, { quiet: true });
    for (let i = same; i < chain.length; i++) this.enterSheet(chain[i], { quiet: i < chain.length - 1 });
    if (same === chain.length) this.editor.fit(true);
  },

  /* The block's parameters: its size, and its pins (name, kind, side, place along it). */
  inspectSheet(host, c) {
    const s = c.sheet;
    if (!s) return;
    const changed = (full) => { syncSheetPorts(s); this.commit(); if (full) this.refreshInspector(true); };
    const open = document.createElement('div');
    open.className = 'actions';
    const ob = document.createElement('button');
    ob.className = 'sel-btn wide';
    ob.innerHTML = `${ICONS.enter}<span>Open sheet</span>`;
    ob.onclick = () => this.enterSheet(c);
    const bb = document.createElement('button');
    bb.className = 'sel-btn wide';
    bb.textContent = 'Paper: ' + boardLabel(s.board);
    bb.title = 'What the sheet is drawn on inside';
    bb.onclick = () => this.openSheets('subsheet', c);
    open.append(ob, bb);
    this.section(host).appendChild(open);
    const sz = this.section(host, 'Size');
    const int = (v, lo) => Math.max(lo, Math.round(v));
    this.row(sz, 'Width', this.numberInput(s.w, '', (v) => { s.w = int(v, 2); for (const p of s.pins) p.pos = clamp(p.pos, 1, Math.max(1, pinRoom(s, p) - 1)); changed(true); }, { min: 2 }));
    this.row(sz, 'Height', this.numberInput(s.h, '', (v) => { s.h = int(v, 2); for (const p of s.pins) p.pos = clamp(p.pos, 1, Math.max(1, pinRoom(s, p) - 1)); changed(true); }, { min: 2 }));
    const ps = this.section(host, 'Pins');
    for (const p of s.pins) {
      const row = document.createElement('div');
      row.className = 'pin-row';
      const name = document.createElement('input');
      name.type = 'text'; name.value = p.name; name.spellcheck = false; name.setAttribute('aria-label', 'Pin name');
      name.onchange = () => { p.name = name.value.trim().slice(0, 40) || p.name; changed(); };
      name.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') name.blur(); };
      const kind = this.dropdown(PIN_KINDS.map((k) => ({ value: k, label: k[0].toUpperCase() + k.slice(1) })), p.kind, (v) => { p.kind = v; changed(); });
      kind.title = 'Kind';
      const side = this.dropdown(Object.entries(SIDES).map(([k, l]) => ({ value: k, label: l })), p.side, (v) => { const q = freePinPos(s, v, p.pos, p); if (q == null) { this.toast('That side is full'); return; } p.side = v; p.pos = q; changed(true); });
      side.title = 'Side';
      const pos = this.numberInput(p.pos, '', (v) => { const q = freePinPos(s, p.side, v, p); if (q == null) this.toast('No room there'); else p.pos = q; changed(true); }, { min: 1 });
      pos.title = 'Place along the side';
      const del = document.createElement('button');
      del.className = 'iclose'; del.title = 'Remove this pin'; del.innerHTML = ICONS.close;
      del.onclick = () => { s.pins = s.pins.filter((q) => q !== p); changed(true); };
      name.className = 'pin-name'; kind.classList.add('pin-kind'); side.classList.add('pin-side'); pos.classList.add('pin-pos'); del.classList.add('pin-del');
      row.append(name, kind, del, side, pos);
      ps.appendChild(row);
    }
    const add = document.createElement('div');
    add.className = 'actions';
    const ab = document.createElement('button');
    ab.className = 'sel-btn wide'; ab.textContent = 'Add a pin';
    ab.onclick = () => {
      let pos = freePinPos(s, 'l', 1, null);
      if (pos == null) { s.h += 2; pos = freePinPos(s, 'l', s.h - 1, null); }
      let n = s.pins.length + 1;
      while (s.pins.some((q) => q.name === 'P' + n)) n++;
      s.pins.push({ id: 'p' + uid(), name: 'P' + n, kind: 'input', side: 'l', pos });
      changed(true);
    };
    add.appendChild(ab);
    ps.appendChild(add);
  },
};
