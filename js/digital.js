'use strict';
// Digital parts, as in Logisim: pins with widths (buses), three-state logic (0, 1, floating, undefined),
// splitters, gates of any width, flip-flops, plexers, arithmetic, memory and digital inputs.
//
// A bit is 0, 1, 2 (floating: nothing drives it) or 3 (undefined: drivers disagree, or an undefined
// input). A 1-bit pin sits on an ordinary node: it is driven as a logic output (LOGIC_HIGH, 5 V unless
// the circuit says otherwise; the threshold for undefined, nothing when floating) and read by its
// voltage against the threshold, so logic and analog parts mix freely; a
// net nobody drives reads as undefined (see js/sim.js). The bits of a bus are digital only.

const CODE_CH = ['0', '1', 'Z', 'X'];
const ci = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number.isFinite(+v) ? +v : lo)));
/* A bus has up to 64 bits. What is on one of 32 or fewer is a number; of more, a BigInt, as a number is exact only up to
   2^53. The two don't mix (an error, not a wrong digit), so what a part keeps and works out is of one kind, by its width. */
const BUS_MAX = 64;
const wmask = (w) => (w > 32 ? (1n << BigInt(w)) - 1n : w === 32 ? 4294967295 : 2 ** w - 1);
const bitOf = (v, i) => (typeof v === 'bigint' ? Number((v >> BigInt(i)) & 1n) : i < 32 ? (v >>> i) & 1 : Math.floor(v / 2 ** i) & 1);
/** A whole number of any size as it is kept in a file or used in a formula: a number where that is exact. */
const tidy = (b) => (b >= -9007199254740991n && b <= 9007199254740991n ? Number(b) : b);
/** A BigInt from a number or from text: decimal, 0x… or 0b… (what can't be read is 0). */
function wholeOf(x) {
  if (typeof x === 'bigint') return x;
  if (typeof x === 'number') return Number.isFinite(x) ? BigInt(Math.trunc(x)) : 0n;
  const s = String(x ?? '').trim().replace(/_/g, ''), m = s.match(/^0x[\da-f]+/i) || s.match(/^0b[01]+/i) || s.match(/^[-+]?\d+/);
  return m ? BigInt(m[0].replace(/^\+/, '')) : 0n;
}
/** A value as the part keeps it: a number, or what is too long for one as text (a file is JSON). */
const keepWhole = (v) => { const t = typeof v === 'bigint' ? tidy(v) : v; return typeof t === 'bigint' ? String(t) : t; };
/** What was typed for such a value (null: no number). */
function wholeIn(t) {
  const s = String(t).trim().replace(/_/g, '');
  if (/^(0x[\da-f]+|0b[01]+|\d+)$/i.test(s)) return keepWhole(BigInt(s));
  const v = parseSI(s); return Number.isFinite(v) ? v : null;
}
/** u (0 to 1) of the way to m. */
const partOf = (m, u) => (typeof m === 'bigint' ? (m * BigInt(Math.round(u * 2 ** 53))) >> 53n : Math.round(u * m));
const pv = (c, key, def, lo, hi) => ci(c.props[key] ?? def, lo, hi);
const BITS = (def = 1, label = 'Data bits') => ({ key: 'bits', label, def, min: 1, max: BUS_MAX, int: true });

/* What a pin carries, as text: one bit as 0/1/Z/X, more as hex (a digit with an unknown bit in it: X). */
function codesText(codes) {
  if (!codes) return '—';
  if (codes.length === 1) return CODE_CH[codes[0]];
  if (codes.every((c) => c === 2)) return 'Z';
  let s = '';
  for (let d = Math.ceil(codes.length / 4) - 1; d >= 0; d--) {
    let v = 0, bad = false;
    for (let i = 0; i < 4 && d * 4 + i < codes.length; i++) { const c = codes[d * 4 + i]; if (c > 1) bad = true; else v |= c << i; }
    s += bad ? 'X' : v.toString(16).toUpperCase();
  }
  return '0x' + s;
}

/* The reader and writer a part works with while it decides its outputs (one per step, shared). */
const DIO = {
  el: null, S: null,
  /** bit i of pin k: 0, 1, 2 or 3 */
  b(k, i = 0) { return this.S.code(this.el.g[k][i]); },
  /** pin k as a number, a BigInt beyond 32 bits (unknown bits as 0) */
  v(k) { const g = this.el.g[k]; const S = this.S; let v = 0; for (let i = 0; i < g.length && i < 32; i++) if (S.code(g[i]) === 1) v |= 1 << i; if (g.length <= 32) return v >>> 0;
    let u = 0; for (let i = 32; i < g.length; i++) if (S.code(g[i]) === 1) u |= 1 << (i - 32); return (BigInt(u >>> 0) << 32n) | BigInt(v >>> 0); },
  /** are all of pin k's bits 0 or 1? */
  ok(k) { const g = this.el.g[k]; for (let i = 0; i < g.length; i++) if (this.S.code(g[i]) > 1) return false; return true; },
  codes(k) { const g = this.el.g[k], S = this.S, o = new Array(g.length); for (let i = 0; i < g.length; i++) o[i] = S.code(g[i]); return o; },
  /** nothing is wired to pin k */
  open(k) { const p = this.el.pts[k]; return !!p && p.deg <= 1 && !this.el.internal; },
  /** a 1-bit control input: its default when nothing is wired to it, else 0, 1 or 3 */
  ctl(k, def) { if (this.open(k)) return def; const c = this.b(k); return c === 2 ? 3 : c; },
  rise(k) { return !this.S.boot && this.el.st.pv[k] === 0 && this.b(k) === 1; },      // (starting up, levels only find their places: see js/sim.js, finish)
  /** the same for any change of a clock, up or down */
  turn(k) { const was = this.el.st.pv[k], c = this.b(k); return !this.S.boot && was < 2 && c < 2 && was !== c; },
  V(k) { return this.S.V(this.el.n[k]); },
  out(k, v, x = 0, z = 0) {
    const o = this.el.st.o[k];
    if (!x && !z) {
      if (o.length <= 32 && typeof v === 'number') { for (let i = 0; i < o.length; i++) o[i] = bitOf(v, i); return; }
      const b = wholeOf(v), lo = Number(b & 0xffffffffn), hi = Number((b >> 32n) & 0xffffffffn);
      for (let i = 0; i < o.length; i++) o[i] = i < 32 ? (lo >>> i) & 1 : (hi >>> (i - 32)) & 1;
      return;
    }
    for (let i = 0; i < o.length; i++) o[i] = bitOf(z, i) ? 2 : bitOf(x, i) ? 3 : bitOf(v, i);
  },
  outCodes(k, codes) { const o = this.el.st.o[k]; for (let i = 0; i < o.length; i++) o[i] = codes[i] ?? 3; },
  fill(k, code) { this.el.st.o[k].fill(code); },
};

/* A digital part: its pins come from layout(c) ({ pins: [{ x, y, w, o, name, a }], box }), worked out
   once for each set of its values (key). eval(el, D) sets its outputs from its inputs, once a step. */
function ddef(type, d) {
  const cache = new Map();
  const L = (c) => {
    const key = d.lkey ? d.lkey(c) : '';
    let l = cache.get(key);
    if (!l) {
      l = d.layout(c);
      l.outs = l.pins.map((p, k) => (p.o ? k : -1)).filter((k) => k >= 0);
      l.an = new Set(l.pins.map((p, k) => (p.a ? k : -1)).filter((k) => k >= 0));
      cache.set(key, l);
      if (cache.size > 200) cache.delete(cache.keys().next().value);
    }
    return l;
  };
  d.digital = true;
  d.lay = L;
  d.termsOf = (c) => L(c).pins.map((p) => [p.x, p.y]);
  d.widths = (c) => L(c).pins.map((p) => p.w);
  d.termNameOf = (c, k) => { const p = L(c).pins[k]; return p ? p.name + (p.w > 1 ? ` [${p.w}]` : '') : undefined; };
  d.analogPins = (c) => L(c).an;
  d.outPins = (c) => L(c).outs;
  d.box ??= (c) => L(c).box;
  d.init = (el) => {
    const l = L(el.c);
    el.st.o = l.pins.map((p) => new Uint8Array(p.w).fill(p.o ? 0 : 2));
    el.st.pv = l.pins.map(() => 2);
    d.setup?.(el);
  };
  d.shapeOk = (el) => { const l = L(el.c), o = el.st.o; return !!o && o.length === l.pins.length && l.pins.every((p, k) => o[k].length === p.w); };
  d.stamp = (el, S) => {
    if (!el.aouts) return;
    const o = el.st.o, a = el.aouts, sc = el.sc ||= new Uint8Array(a.length / 3);      // (sc: what it drives in this step; its currents go by that)
    for (let j = 0; j < a.length; j += 3) {
      const c = sc[j / 3] = o[a[j]][a[j + 1]];
      if (c === 2) continue;
      S.G(a[j + 2], 0, LOGIC_G);
      S.Isrc(0, a[j + 2], (c === 1 ? LOGIC_HIGH : c === 3 ? LOGIC_TH : 0) * LOGIC_G);
    }
    d.astamp?.(el, S);
  };
  /* Its outputs from its inputs, once a step. One whose inputs have been the same for two steps running has
     settled and has nothing to do (but a memory, whose words can be edited, or one that reads voltages). */
  const eager = d.eager || type === 'ram' || type === 'rom' || type === 'adc';
  d.accept = (el, S) => {
    if (!S.quick) d.currents(el, S);
    if (!el.g) return;
    const l = el.lay || L(el.c);                              // (as when the circuit was put together)
    if (!eager && !S.boot && !(S.noisy)) {
      const was = el.seen ||= l.pins.map((p) => new Uint8Array(p.w).fill(9));
      let same = true;
      for (let k = 0; k < l.pins.length; k++) {
        if (l.pins[k].o) continue;
        const g = el.g[k], w = was[k];
        for (let i = 0; i < g.length; i++) { const c = S.code(g[i]); if (w[i] !== c) { w[i] = c; same = false; } }
      }
      el.still = same ? el.still + 1 : 0;
      if (el.still >= 2) return;
    } else el.still = 0;
    DIO.el = el; DIO.S = S;
    d.eval(el, DIO);
    for (let k = 0; k < l.pins.length; k++) if (!l.pins[k].o && l.pins[k].w === 1) el.st.pv[k] = S.code(el.g[k][0]);
  };
  d.currents = (el, S) => {
    const o = el.st.o, a = el.aouts || [], ti = new Array(el.n.length).fill(0);
    for (let j = 0; j < a.length; j += 3) {
      const k = a[j], c = el.sc ? el.sc[j / 3] : o[k][a[j + 1]];
      if (c !== 2 && el.n[k] === a[j + 2]) ti[k] += (S.V(a[j + 2]) - (c === 1 ? LOGIC_HIGH : c === 3 ? LOGIC_TH : 0)) * LOGIC_G;
    }
    d.aaccept?.(el, S, ti);
    el.ti = ti;
  };
  d.measure ??= (el, S) => { const k = L(el.c).outs[0] ?? 0; return { v: S.V(el.n[k]), i: el.ti ? -(el.ti[k] || 0) : 0 }; };
  d.readout ??= (el, S) => {
    const l = L(el.c), rows = [];
    l.pins.forEach((p, k) => {
      if (rows.length >= 14 || p.a) return;
      const codes = p.o ? [...(el.st?.o?.[k] || [])] : (el.g ? el.g[k].map((g) => S.code(g)) : null);
      rows.push([p.name, codesText(codes)]);
    });
    return [...rows, ...(d.more && !el.inFabric ? d.more(el, S) : [])];
  };
  // current dots: only along a pin's lead (nothing flows through a digital part's insides)
  d.paths ??= (c) => L(c).pins.map((p, k) => (p.bx === undefined ? null : { pts: [[p.x, p.y], [p.bx, p.by]], k })).filter(Boolean);
  d.label ??= () => '';
  /* Where a block's name goes: above it, or below it when pins come out of its top, or beside its top
     corner when they come out of both. */
  const blockOff = (l) => {
    const top = l.body ? l.body[1] : l.top, bot = l.body ? l.body[3] : l.bottom, b = l.box, mid = (b[0] + b[2]) / 2;
    if (top === undefined) return null;
    if (!l.pins.some((p) => p.y < top)) return [mid, top - 0.5];
    if (!l.pins.some((p) => p.y > bot)) return [mid, bot + 0.6];
    return [b[2] + 0.3, top];
  };
  const props0 = {};
  for (const p of d.props || []) props0[p.key] = p.def;
  if (blockOff(L({ type, props: props0 }))) d.labelOff = (c) => blockOff(L(c));
  def(type, d);
  const c0 = { type, props: defaultProps(type) };
  d.terms = d.termsOf(c0);
  d.termNames = L(c0).pins.map((p) => p.name);          // (with its values at their defaults: for the part format's list)
  return d;
}

/* ------------------------------------------------------------------ */
/* Drawing                                                             */
/* ------------------------------------------------------------------ */

/** A pin's lead: thicker for a bus. */
function lead(g, x1, y1, x2, y2, k, w) { g.line(x1, y1, x2, y2, g.tc(k), w > 1 ? 2.6 : 1); }

/* A box with pins on its sides (in order of the list, each side top to bottom or left to right):
   { hw: half its width, sp: pin spacing, rows: at least this many rows, pins: [{ name, side: l|r|t|b,
   w, o, clk, neg, row, a }] }. Pins sit on whole grid steps, one step out from the box. */
function blockLayout(s) {
  const sp = s.sp || 2, hw = s.hw || 2;
  const by = (side) => s.pins.filter((p) => p.side === side);
  const L = by('l'), R = by('r'), T = by('t'), B = by('b');
  const rowsL = L.reduce((m, p, i) => Math.max(m, (p.row ?? i) + 1), 0), rowsR = R.reduce((m, p, i) => Math.max(m, (p.row ?? i) + 1), 0);
  const rows = Math.max(rowsL, rowsR, s.rows || 1);
  const span = (rows - 1) * sp;
  const y0 = -Math.floor(span / 2);
  const top = y0 - 1 - (T.length ? 1 : 0), bottom = y0 + span + 1 + (B.length ? 1 : 0);      // (room for the names of pins on the top and bottom)
  const pins = [];
  const place = (list, n, side) => {
    const off = Math.floor((rows - n) / 2);
    list.forEach((p, i) => {
      const y = y0 + ((p.row ?? i + (s.center === false ? 0 : off)) * sp);
      const x = side === 'l' ? -hw - 1 : hw + 1;
      pins.push({ ...p, x, y, bx: side === 'l' ? -hw : hw, by: y, idx: s.pins.indexOf(p) });
    });
  };
  place(L, rowsL, 'l'); place(R, rowsR, 'r');
  const across = (list, side) => {
    list.forEach((p, i) => {
      const x = p.at ?? Math.round((i - (list.length - 1) / 2) * 2);
      const y = side === 't' ? top - 1 : bottom + 1;
      pins.push({ ...p, x, y, bx: x, by: side === 't' ? top : bottom, idx: s.pins.indexOf(p) });
    });
  };
  across(T, 't'); across(B, 'b');
  pins.sort((a, b) => a.idx - b.idx);
  return { pins, body: [-hw, top, hw, bottom], box: [-hw - 1, top - (T.length ? 1 : 0), hw + 1, bottom + (B.length ? 1 : 0)], hw, top, bottom };
}

/** Draw a block from its layout: the box, the leads, the pins' names, clock wedges and bubbles. */
function drawBlock(g, l, title, o = {}) {
  const f = g.fg, [x1, y1, x2, y2] = l.body;
  g.poly([[x1, y1], [x2, y1], [x2, y2], [x1, y2]], f, true, g.bg);
  l.pins.forEach((p, k) => {
    const nx = p.neg ? (p.x < p.bx ? p.bx - 0.5 : p.x > p.bx ? p.bx + 0.5 : p.bx) : p.bx, ny = p.neg ? (p.y < p.by ? p.by - 0.5 : p.y > p.by ? p.by + 0.5 : p.by) : p.by;
    lead(g, p.x, p.y, nx, ny, k, p.w);
    if (p.neg) g.circle((nx + p.bx) / 2, (ny + p.by) / 2, 0.25, f, g.bg);
    const side = p.x < x1 ? 'l' : p.x > x2 ? 'r' : p.y < y1 ? 't' : 'b';
    let tx = p.bx, ty = p.by, align = 'center';
    if (side === 'l') { tx = x1 + (p.clk ? 0.65 : 0.25); align = 'left'; }
    if (side === 'r') { tx = x2 - 0.25; align = 'right'; }
    if (side === 't') ty = y1 + 0.55;
    if (side === 'b') ty = y2 - 0.55;
    if (p.clk) g.poly([[x1, p.y - 0.35], [x1 + 0.45, p.y], [x1, p.y + 0.35]], f);
    if (p.name && !o.noNames) g.text(p.label ?? p.name, tx, ty, { size: 0.55, align, color: f, rotate: true });
  });
  if (title) g.text(title, (x1 + x2) / 2, o.titleY ?? (y1 + y2) / 2, { size: o.titleSize || 0.8, weight: 600, color: o.titleColor || g.muted, rotate: true });
}

/* ------------------------------------------------------------------ */
/* Gates (any number of inputs, any width)                             */
/* ------------------------------------------------------------------ */

const GATE_FN = {
  and: (cs) => { let r = 1; for (const c of cs) { if (c === 0) return 0; if (c !== 1) r = 3; } return r; },
  or: (cs) => { let r = 0; for (const c of cs) { if (c === 1) return 1; if (c !== 0) r = 3; } return r; },
  xor: (cs) => { let r = 0; for (const c of cs) { if (c > 1) return 3; r ^= c; } return r; },
  buf: (cs) => (cs[0] > 1 ? 3 : cs[0]),
};
const inv = (c) => (c > 1 ? 3 : 1 - c);

function gateYs(n) { return n === 1 ? [0] : Array.from({ length: n }, (_, i) => (n === 2 ? i * 2 - 1 : i * 2 - (n - 1))); }

function drawGate(g, kind, invd, n, w) {
  const f = g.fg, ys = gateYs(n), out = n;
  const h = n === 1 ? 1.2 : Math.max(1.5, ys[ys.length - 1] + 0.5);
  const tip = invd ? 1.6 : 2;
  if (g.iecGates) {
    const x0 = n === 1 ? -1.4 : -2, x1 = invd ? 1.35 : 1.6;
    ys.forEach((y, i) => lead(g, -3, y, x0, y, i, w));
    g.poly([[x0, -h], [x1, -h], [x1, h], [x0, h]], f, true, g.bg);
    g.text(IEC_SIGN[kind === 'buf' ? 'not' : kind], (x0 + x1) / 2, 0, { size: 1.05, weight: 600, color: f });
    if (invd) { g.circle(x1 + 0.25, 0, 0.25, f, g.bg); lead(g, x1 + 0.5, 0, 3, 0, out, w); } else lead(g, x1, 0, 3, 0, out, w);
    return;
  }
  if (n === 1) {
    lead(g, -3, 0, -1.4, 0, 0, w);
    g.poly([[-1.4, -1.2], [-1.4, 1.2], [1.1, 0]], f, true, g.bg);
    if (invd) { g.circle(1.35, 0, 0.25, f, g.bg); lead(g, 1.6, 0, 3, 0, out, w); } else lead(g, 1.1, 0, 3, 0, out, w);
    return;
  }
  // where an input meets the back of an OR shape (the quadratic from (-2, h) by (-1.2, 0) to (-2, -h))
  const backX = (y) => { const t = (1 - y / h) / 2; return -2 * (1 - t) * (1 - t) - 2.4 * (1 - t) * t - 2 * t * t; };
  ys.forEach((y, i) => lead(g, -3, y, kind === 'and' ? -2 : backX(y), y, i, w));
  g.shape((x) => {
    if (kind === 'and') {
      x.moveTo(-2, -h); x.lineTo(tip - 1.5, -h); x.ellipse(tip - 1.5, 0, 1.5, h, 0, -Math.PI / 2, Math.PI / 2); x.lineTo(-2, h); x.closePath();
    } else {
      x.moveTo(-2, -h); x.quadraticCurveTo(tip - 1.4, -h, tip, 0); x.quadraticCurveTo(tip - 1.4, h, -2, h); x.quadraticCurveTo(-1.2, 0, -2, -h); x.closePath();
    }
  }, f, g.bg);
  if (kind === 'xor') g.shape((x) => { x.moveTo(-2.45, h); x.quadraticCurveTo(-1.65, 0, -2.45, -h); }, f);
  if (invd) { g.circle(tip + 0.25, 0, 0.25, f, g.bg); lead(g, tip + 0.5, 0, 3, 0, out, w); }
  else lead(g, tip, 0, 3, 0, out, w);
}

function gateDef(name, kind, invd, single) {
  const props = single ? [BITS()] : [{ key: 'inputs', label: 'Inputs', def: 2, min: 2, max: 8, int: true }, BITS()];
  const nIn = (c) => (single ? 1 : pv(c, 'inputs', 2, 2, 8));
  return {
    name, cat: 'Logic', prefix: 'U', props, labelOff: [0, -1.8],
    desc: `Logic ${name.split(' ')[0]} gate, at the circuit’s logic levels.`,
    lkey: (c) => nIn(c) + '/' + pv(c, 'bits', 1, 1, BUS_MAX),
    layout(c) {
      const n = nIn(c), w = pv(c, 'bits', 1, 1, BUS_MAX), ys = gateYs(n);
      const pins = ys.map((y, i) => ({ x: -3, y, w, name: n > 1 ? String.fromCharCode(65 + i) : 'A' }));
      pins.push({ x: 3, y: 0, w, o: true, name: 'Y' });
      const h = n === 1 ? 1.2 : Math.max(1.5, ys[ys.length - 1] + 0.5);
      return { pins, box: [-3, -h - 0.1, 3, h + 0.1] };
    },
    draw(g, c) { drawGate(g, kind, invd, nIn(c), pv(c, 'bits', 1, 1, BUS_MAX)); },
    paths: (c) => [{ pts: [[3, 0], [2, 0]], k: nIn(c) }],
    eval(el, D) {
      const n = el.g.length - 1, w = el.g[n].length, o = el.st.o[n], cs = new Array(n), S = D.S, dull = kind === 'and' ? 0 : kind === 'or' ? 1 : -1;
      if (dull >= 0) {                                        // (one input at 0, of an OR at 1, decides)
        for (let i = 0; i < w; i++) {
          let r = 1 - dull;
          for (let j = 0; j < n; j++) { const c = el.g[j][i] !== undefined ? S.code(el.g[j][i]) : 3; if (c === dull) { r = dull; break; } if (c > 1) r = 3; }
          o[i] = invd ? inv(r) : r;
        }
        return;
      }
      for (let i = 0; i < w; i++) {
        for (let j = 0; j < n; j++) cs[j] = el.g[j][i] !== undefined ? D.S.code(el.g[j][i]) : 3;
        const r = GATE_FN[kind](cs);
        o[i] = invd ? inv(r) : r;
      }
    },
  };
}
ddef('not', gateDef('NOT Gate', 'buf', true, true));
ddef('buf', gateDef('Buffer', 'buf', false, true));
ddef('and', gateDef('AND Gate', 'and', false));
ddef('nand', gateDef('NAND Gate', 'and', true));
ddef('or', gateDef('OR Gate', 'or', false));
ddef('nor', gateDef('NOR Gate', 'or', true));
ddef('xor', gateDef('XOR Gate', 'xor', false));
ddef('xnor', gateDef('XNOR Gate', 'xor', true));
TYPES.buf.desc = 'Passes its input through (or makes an undefined one plain).';

/* A controlled buffer or inverter: passes its input while its control is 1; otherwise its output floats. */
function triDef(name, invd) {
  return {
    name, cat: 'Logic', prefix: 'U', props: [BITS()], labelOff: [0, -1.6],
    desc: invd ? 'Inverts while its control input is 1; otherwise its output floats.' : 'Passes its input while its control input is 1; otherwise its output floats.',
    lkey: (c) => pv(c, 'bits', 1, 1, BUS_MAX),
    layout(c) { const w = pv(c, 'bits', 1, 1, BUS_MAX); return { pins: [{ x: -3, y: 0, w, name: 'A' }, { x: 0, y: 2, w: 1, name: 'EN' }, { x: 3, y: 0, w, o: true, name: 'Y' }], box: [-3, -1.3, 3, 2] }; },
    draw(g, c) {
      const f = g.fg, w = pv(c, 'bits', 1, 1, BUS_MAX);
      lead(g, -3, 0, -1.2, 0, 0, w);
      g.poly([[-1.2, -1.2], [-1.2, 1.2], [1.2, 0]], f, true, g.bg);
      lead(g, 0, 2, 0, 0.6, 1, 1);
      if (invd) { g.circle(1.45, 0, 0.25, f, g.bg); lead(g, 1.7, 0, 3, 0, 2, w); } else lead(g, 1.2, 0, 3, 0, 2, w);
    },
    eval(el, D) {
      const e = D.ctl(1, 1);
      if (e === 0) { D.fill(2, 2); return; }
      const o = el.st.o[2];
      for (let i = 0; i < o.length; i++) { const a = D.b(0, i); o[i] = e !== 1 ? 3 : invd ? inv(a) : a > 1 ? 3 : a; }
    },
  };
}
ddef('tribuf', triDef('Controlled Buffer', false));
ddef('triinv', triDef('Controlled Inverter', true));

/* ------------------------------------------------------------------ */
/* Wiring: splitter, constant, inputs and outputs                      */
/* ------------------------------------------------------------------ */

/* How a splitter shares its bus out: “1,1,2” or, empty, as evenly as it can. */
function splitSizes(c) {
  const W = pv(c, 'bits', 4, 2, BUS_MAX);
  const txt = String(c.props.split ?? '').trim();
  if (txt) {
    const a = txt.split(/[\s,;]+/).map((x) => ci(x, 1, BUS_MAX)).filter((x) => x > 0);
    if (a.length && a.reduce((s, x) => s + x, 0) === W) return a;
  }
  const F = pv(c, 'fan', 4, 1, W), base = Math.floor(W / F), extra = W - base * F;
  return Array.from({ length: F }, (_, i) => base + (i >= F - extra ? 1 : 0));
}
ddef('splitter', {
  name: 'Splitter', cat: 'Logic', labelOff: [0, -1],
  desc: 'Splits a bus into narrower ones, or joins them (both ways at once, as a wire does).',
  props: [
    { key: 'bits', label: 'Bus width', def: 4, min: 2, max: BUS_MAX, int: true },
    { key: 'fan', label: 'Fan-out', def: 4, min: 1, max: BUS_MAX, int: true },
    { key: 'split', label: 'Bits per branch', type: 'text', def: '' },
    { key: 'gap', label: 'Spacing', def: 1, min: 1, max: 16, int: true, pins: true },      // (grid steps from branch to branch)
  ],
  lkey: (c) => splitSizes(c).join(',') + '/' + pv(c, 'gap', 1, 1, 16),
  layout(c) {
    const sz = splitSizes(c), W = sz.reduce((s, x) => s + x, 0), gap = pv(c, 'gap', 1, 1, 16);
    const pins = [{ x: 0, y: 0, w: W, name: 'bus' }];
    let at = 0;
    sz.forEach((n, i) => { pins.push({ x: 2, y: 1 + i * gap, w: n, name: n === 1 ? String(at) : `${at}–${at + n - 1}`, from: at }); at += n; });
    return { pins, box: [-0.2, -0.4, 2.2, 1 + (sz.length - 1) * gap + 1.3] };
  },
  links(c) {
    const out = [];
    let at = 0;
    splitSizes(c).forEach((n, i) => { for (let j = 0; j < n; j++) out.push([0, at + j, i + 1, j]); at += n; });
    return out;
  },
  draw(g, c) {
    const l = TYPES.splitter.lay(c), n = l.pins[l.pins.length - 1].y, f = g.fg;
    lead(g, 0, 0, 1, 1, 0, 2);
    g.line(1, 1, 1, n, f, 2.6);
    l.pins.slice(1).forEach((p, i) => {
      lead(g, 1, p.y, 2, p.y, i + 1, p.w);
      g.text(p.name, 1.55, p.y - 0.38, { size: 0.42, color: g.muted, rotate: true });
    });
  },
  paths: () => [],
  eval() {},
  readout(el, S) { return [['Bus', codesText(el.g ? el.g[0].map((g) => S.code(g)) : null)]]; },
});

const parseNum = (s) => { s = String(s ?? '').trim().replace(/_/g, ''); const v = /^0x/i.test(s) ? parseInt(s.slice(2), 16) : /^0b/i.test(s) ? parseInt(s.slice(2), 2) : parseInt(s, 10); return Number.isFinite(v) ? v : 0; };
const constVal = (c, w) => { if (w > 32) return BigInt.asUintN(w, wholeOf(c.props.value)); const m = wmask(w) + 1; return ((parseNum(c.props.value) % m) + m) % m; };
const constText = (c) => { const w = pv(c, 'bits', 1, 1, BUS_MAX), v = constVal(c, w); return w <= 4 ? String(v) : '0x' + v.toString(16).toUpperCase(); };
/* A part whose value needs more bits than it has says so (def.misfit): { value, bits }. */
const misfitOf = (v, w) => (v > wmask(w) || v < -(2 ** (w - 1)) ? { value: v, bits: w } : null);
const wideOr = (x, w) => (w > 32 ? wholeOf(x) : +x || 0);              // (a value that is a number, for a part of w bits)
ddef('const', {
  name: 'Constant', cat: 'Logic', prefix: 'K', labelOff: (c) => [TYPES.const.lay(c).box[0] - 0.4, 0],
  desc: 'A fixed value: decimal, 0x… hexadecimal or 0b… binary.',
  props: [BITS(), { key: 'value', label: 'Value', type: 'text', def: '1' }],
  lkey: (c) => pv(c, 'bits', 1, 1, BUS_MAX) + '/' + constText(c),
  misfit: (c) => { const w = pv(c, 'bits', 1, 1, BUS_MAX); return misfitOf(w > 32 ? wholeOf(c.props.value) : parseNum(c.props.value), w); },
  layout(c) {
    const w = pv(c, 'bits', 1, 1, BUS_MAX), tw = Math.max(1.2, textW(constText(c), 0.8, 600) + 0.6);
    return { pins: [{ x: 2, y: 0, w, o: true, name: 'Y' }], box: [0.8 - tw, -0.8, 2, 0.8], tw };
  },
  draw(g, c) {
    const l = TYPES.const.lay(c);
    lead(g, 0.8, 0, 2, 0, 0, l.pins[0].w);
    g.roundRect(0.8 - l.tw, -0.7, l.tw, 1.4, 0.2, g.fg, g.bg);
    g.text(constText(c), 0.8 - l.tw / 2, 0, { size: 0.8, weight: 600, color: g.fg, rotate: true });
  },
  eval(el, D) { const w = el.g[0].length; D.out(0, w > 32 ? constVal(el.c, w) : parseNum(el.c.props.value)); },
});

/* The logic input: one bit (a toggle), or several (a row of bits, each tapped on its own). */
const LI_COLS = 8, LI_CELL = 0.9;
function inGeom(w) {
  const cols = Math.min(w, LI_COLS), rows = Math.ceil(w / LI_COLS);
  const x1 = 0.8, x0 = x1 - 0.3 - cols * LI_CELL - 0.3, h = rows * 1.0 + 0.5;
  return { cols, rows, x0, x1, y0: -h / 2, h };
}
ddef('logicin', {
  name: 'Logic Input', cat: 'Logic', key: 'h', prefix: 'IN', interactive: true,
  labelOff: (c) => [pv(c, 'bits', 1, 1, BUS_MAX) === 1 ? -1.6 : inGeom(pv(c, 'bits', 1, 1, BUS_MAX)).x0 - 0.3, 0],
  desc: 'Click to toggle between 0 and 1. With more bits, click a bit to toggle it.',
  props: [
    { key: 'high', label: 'High', type: 'bool', def: false, when: (p) => (+p.bits || 1) === 1 },
    BITS(),
    { key: 'value', label: 'Value', def: 0, hidden: true },
    { key: 'label', label: 'Label', type: 'text', def: '' },
  ],
  label: (c) => c.props.label || '',
  lkey: (c) => pv(c, 'bits', 1, 1, BUS_MAX),
  misfit: (c) => { const w = pv(c, 'bits', 1, 1, BUS_MAX); return w === 1 ? null : misfitOf(wideOr(c.props.value, w), w); },
  layout(c) {
    const w = pv(c, 'bits', 1, 1, BUS_MAX);
    if (w === 1) return { pins: [{ x: 2, y: 0, w: 1, o: true, name: 'Y' }], box: [-1.4, -0.8, 2, 0.8] };
    const G = inGeom(w);
    return { pins: [{ x: 2, y: 0, w, o: true, name: 'Y' }], box: [G.x0 - 0.1, G.y0 - 0.1, 2, G.y0 + G.h + 0.1] };
  },
  valueOf(c) { const w = pv(c, 'bits', 1, 1, BUS_MAX); return w === 1 ? (c.props.high ? 1 : 0) : w > 32 ? BigInt.asUintN(w, wholeOf(c.props.value)) : (+c.props.value || 0) % (wmask(w) + 1); },
  draw(g, c) {
    const w = pv(c, 'bits', 1, 1, BUS_MAX);
    if (w === 1) {
      const on = c.props.high;
      lead(g, 0.8, 0, 2, 0, 0, 1);
      g.roundRect(-1.3, -0.75, 2.1, 1.5, 0.3, g.fg, on ? g.on : g.bg);
      g.text(on ? '1' : '0', -0.25, 0, { size: 0.9, weight: 600, color: on ? '#fff' : g.fg });
      return;
    }
    const G = inGeom(w), v = this.valueOf(c);
    lead(g, G.x1, 0, 2, 0, 0, w);
    g.roundRect(G.x0, G.y0, G.x1 - G.x0, G.h, 0.3, g.fg, g.bg);
    for (let b = 0; b < w; b++) {
      const r = G.rows - 1 - Math.floor(b / LI_COLS), col = G.cols - 1 - (b % LI_COLS);
      const x = G.x0 + 0.3 + col * LI_CELL, y = G.y0 + 0.25 + r;
      const on = bitOf(v, b);
      g.roundRect(x + 0.06, y + 0.06, LI_CELL - 0.12, 0.88, 0.15, g.fg, on ? g.on : g.bg);
      g.text(on ? '1' : '0', x + LI_CELL / 2, y + 0.5, { size: 0.6, weight: 600, color: on ? '#fff' : g.fg });
    }
  },
  interact(c, phase, pos) {
    if (phase !== 'click') return false;
    const w = pv(c, 'bits', 1, 1, BUS_MAX);
    if (w === 1) { c.props.high = !c.props.high; return true; }
    if (!pos) return false;
    const G = inGeom(w), col = Math.floor((pos[0] - G.x0 - 0.3) / LI_CELL), r = Math.floor(pos[1] - G.y0 - 0.25);
    if (col < 0 || col >= G.cols || r < 0 || r >= G.rows) return false;
    const b = (G.rows - 1 - r) * LI_COLS + (G.cols - 1 - col);
    if (b >= w) return false;
    if (w > 32) { c.props.value = keepWhole(this.valueOf(c) ^ (1n << BigInt(b))); return true; }
    c.props.value = (this.valueOf(c) ^ (2 ** b)) >>> 0;
    if (w < 32) c.props.value %= 2 ** w;
    return true;
  },
  paths: () => [{ pts: [[2, 0], [0.8, 0]], k: 0 }],
  eval(el, D) { D.out(0, TYPES.logicin.valueOf(el.c)); },
  readout(el, S) {
    const w = pv(el.c, 'bits', 1, 1, BUS_MAX), v = TYPES.logicin.valueOf(el.c);
    return w === 1 ? [['State', v ? '1 (high)' : '0 (low)'], ['Voltage', fmtSI(S.V(el.n[0]), 'V')]] : [['Value', `${v} (0x${v.toString(16).toUpperCase()})`]];
  },
});

/* The logic output (a probe): one bit lights up; more show their value. */
const RADIX = ['hex', 'decimal', 'signed', 'binary'];
function probeText(codes, radix) {
  if (!codes || !codes.length) return '?';
  if (codes.every((c) => c === 2)) return 'Z';
  if (radix === 'binary') return codes.slice().reverse().map((c) => CODE_CH[c]).join('');
  if (radix === 'hex' || codes.some((c) => c > 1)) return codesText(codes).replace(/^0x/, '');
  if (codes.length > 32) { const b = codes.reduceRight((m, c) => (m << 1n) | BigInt(c), 0n); return String(radix === 'signed' ? BigInt.asIntN(codes.length, b) : b); }
  let v = 0;
  codes.forEach((c, i) => { if (c === 1) v += 2 ** i; });
  if (radix === 'signed' && codes[codes.length - 1] === 1) v -= 2 ** codes.length;
  return String(v);
}
const probeChars = (w, radix) => (radix === 'binary' ? w : radix === 'hex' ? Math.ceil(w / 4) : Math.ceil(w * 0.30103) + (radix === 'signed' ? 1 : 0));
ddef('logicout', {
  name: 'Logic Output', cat: 'Logic', key: 'k', prefix: 'OUT',
  labelOff: (c) => [Math.max(1, TYPES.logicout.lay(c).box[2] + 0.3), 0],
  desc: 'Lights up when its input is 1; X when it is undefined. With more bits, shows the value.',
  props: [BITS(), { key: 'radix', label: 'Shown as', type: 'select', def: 'hex', options: RADIX, when: (p) => (+p.bits || 1) > 1 }, { key: 'label', label: 'Label', type: 'text', def: '' }],
  label: (c) => c.props.label || '',
  lkey: (c) => pv(c, 'bits', 1, 1, BUS_MAX) + (c.props.radix || 'hex'),
  layout(c) {
    const w = pv(c, 'bits', 1, 1, BUS_MAX);
    if (w === 1) return { pins: [{ x: -2, y: 0, w: 1, name: 'A' }], box: [-2, -0.8, 0.8, 0.8] };
    const tw = 0.6 + probeChars(w, c.props.radix || 'hex') * 0.56;
    return { pins: [{ x: -2, y: 0, w, name: 'A' }], box: [-2, -0.8, -0.75 + tw + 0.05, 0.8], tw };
  },
  draw(g, c, el, S) {
    const w = pv(c, 'bits', 1, 1, BUS_MAX), codes = el && S && el.g ? el.g[0].map((q) => S.code(q)) : null;
    if (w === 1) {
      const b = codes ? seen(el) : 0, code = !codes ? 0 : codes[0] > 1 ? codes[0] : b > 0.5 ? 1 : 0, on = code === 1, und = code > 1;
      lead(g, -2, 0, -0.75, 0, 0, 1);
      if (b > 0.02) g.glow(0, 0, 1.4, '52,199,89', 0.8 * b);
      g.circle(0, 0, 0.75, g.fg, und ? 'rgba(10,132,255,0.25)' : b > 0.02 ? `rgba(52,199,89,${b})` : g.bg);
      g.text(CODE_CH[code], 0, 0, { size: 0.85, weight: 600, color: on ? '#fff' : g.fg });
      return;
    }
    const l = TYPES.logicout.lay(c);
    lead(g, -2, 0, -0.75, 0, 0, w);
    g.roundRect(-0.75, -0.7, l.tw, 1.4, 0.25, g.fg, g.bg);
    g.text(codes ? probeText(codes, c.props.radix || 'hex') : '?', -0.75 + l.tw / 2, 0, { size: 0.8, weight: 600, color: g.fg, rotate: true });
  },
  light: (el, S) => (el.g?.[0]?.length === 1 && S.code(el.g[0][0]) === 1 ? 1 : 0),
  eval() {},
  measure: (el, S) => ({ v: S.V(el.n[0]), i: 0 }),
  readout(el, S) {
    const codes = el.g ? el.g[0].map((q) => S.code(q)) : [0];
    if (codes.length === 1) return [['State', codes[0] === 1 ? '1 (high)' : codes[0] === 0 ? '0 (low)' : 'X (undefined)'], ['Voltage', fmtSI(S.V(el.n[0]), 'V')]];
    return [['Value', probeText(codes, 'hex')], ['Decimal', probeText(codes, 'decimal')], ['Binary', probeText(codes, 'binary')]];
  },
});

/* ------------------------------------------------------------------ */
/* Flip-flops and latches                                              */
/* ------------------------------------------------------------------ */

/* Every one has a CLR pin on its bottom, the last of its pins: 1 clears it at once (not wired: 0). */
function ffDef(name, ins, desc, next, opts = {}) {
  return {
    name, cat: 'Logic', prefix: 'U', labelOff: [0, -2.3], desc: `${desc} CLR clears it at once.`, optTerms: 1,
    layout() {
      const pins = ins.map((n, i) => ({ name: n, side: 'l', w: 1, clk: n === 'CLK', neg: opts.neg, label: opts.neg ? n : undefined, row: ins.length === 2 ? i * 2 : i }));
      return blockLayout({ hw: 2, sp: ins.length === 2 ? 1 : 1, rows: 3, center: false, pins: [...pins, { name: 'Q', side: 'r', o: true, w: 1, row: 0 }, { name: 'Q̅', side: 'r', o: true, w: 1, row: 2 }, { name: 'CLR', side: 'b', w: 1 }] });
    },
    draw(g, c) { drawBlock(g, this.lay(c), opts.title || ''); },
    setup(el) { el.st.q = 0; },
    eval(el, D) {
      const o = el.st.o, n = ins.length, clr = D.ctl(n + 2, 0) === 1, q = clr ? 0 : next(el, D, el.st.q);
      if (q !== undefined) el.st.q = q;
      if (opts.both !== undefined && el.st.both && !clr) { o[n][0] = o[n + 1][0] = opts.both; return; }
      o[n][0] = el.st.q; o[n + 1][0] = inv(el.st.q);
    },
    more: (el) => [['State', CODE_CH[el.st?.q ?? 0]]],
  };
}
/* On a rising clock: the next state from the inputs (undefined inputs: undefined). */
const onClock = (ck, fn) => (el, D, q) => (D.rise(ck) ? fn(D, q) : undefined);
const und = (...cs) => cs.some((c) => c > 1);

ddef('dff', ffDef('D Flip-Flop', ['D', 'CLK'], 'Rising-edge triggered D flip-flop.', onClock(1, (D) => { const d = D.b(0); return d > 1 ? 3 : d; })));
ddef('srff', ffDef('SR Flip-Flop', ['S', 'CLK', 'R'], 'On a rising clock: S sets, R resets; both: undefined.', onClock(1, (D, q) => {
  const s = D.b(0), r = D.b(2);
  if (und(s, r)) return 3;
  return s && r ? 3 : s ? 1 : r ? 0 : q;
})));
ddef('srlatch', {
  ...ffDef('S̅R̅ Latch', ['S', 'R'], 'Set-reset latch with active-low inputs, as two NAND gates make it.', (el, D, q) => {
    const s = D.b(0), r = D.b(1);
    el.st.both = s === 0 && r === 0;
    if (und(s, r)) return 3;
    return s === 0 && r === 1 ? 1 : s === 1 && r === 0 ? 0 : s === 0 ? 1 : q;
  }, { neg: true, both: 1 }),
});
ddef('srlatchh', ffDef('SR Latch', ['S', 'R'], 'Set-reset latch without a clock, as two NOR gates make it: S sets, R resets; both: both outputs 0.', (el, D, q) => {
  const s = D.b(0), r = D.b(1);
  el.st.both = s === 1 && r === 1;
  if (und(s, r)) return 3;
  return s === 1 && r === 0 ? 1 : r === 1 ? 0 : q;
}, { both: 0 }));
ddef('tff', ffDef('T Flip-Flop', ['T', 'CLK'], 'On a rising clock: toggles while T is 1.', onClock(1, (D, q) => { const t = D.b(0); return t > 1 || q > 1 ? 3 : t ? 1 - q : q; })));
ddef('jkff', ffDef('JK Flip-Flop', ['J', 'CLK', 'K'], 'On a rising clock: J sets, K resets, both toggle.', onClock(1, (D, q) => {
  const j = D.b(0), k = D.b(2);
  if (und(j, k)) return 3;
  return j && k ? (q > 1 ? 3 : 1 - q) : j ? 1 : k ? 0 : q;
})));

/* ------------------------------------------------------------------ */
/* Plexers                                                             */
/* ------------------------------------------------------------------ */

const SELBITS = { key: 'sel', label: 'Select bits', def: 1, min: 1, max: 5, int: true };
function trapLayout(nL, nR, s, wL, wR, wS, selName = 'S', namesL, namesR) {
  const n = Math.max(nL, nR), sp = n <= 4 ? 2 : 1, span = (n - 1) * sp, y0 = -Math.floor(span / 2);
  const top = y0 - 1, bottom = y0 + span + 1;
  const pins = [];
  const col = (cnt, x, w, o, names) => {
    const ys = cnt === n ? Array.from({ length: cnt }, (_, i) => y0 + i * sp) : [0];
    ys.forEach((y, i) => pins.push({ x, y, w, o, name: names ? names[i] : '' }));
  };
  col(nL, -3, wL, false, namesL);
  col(nR, 3, wR, true, namesR);
  if (s) pins.push({ x: 0, y: bottom + 1, w: wS, name: selName });
  return { pins, box: [-3, top, 3, bottom + (s ? 1 : 0)], top, bottom, nL, nR };
}
function drawTrap(g, l, title, wide) {
  const f = g.fg, { top, bottom } = l, inset = 0.8;
  const pts = wide === 'right' ? [[-2, top + inset], [2, top], [2, bottom], [-2, bottom - inset]] : [[-2, top], [2, top + inset], [2, bottom - inset], [-2, bottom]];
  g.poly(pts, f, true, g.bg);
  l.pins.forEach((p, k) => {
    if (p.y > bottom) { lead(g, p.x, p.y, p.x, bottom - inset / 2, k, p.w); return; }
    lead(g, p.x, p.y, p.x < 0 ? -2 : 2, p.y, k, p.w);
    if (p.name) g.text(p.name, p.x < 0 ? -1.75 : 1.75, p.y, { size: 0.45, align: p.x < 0 ? 'left' : 'right', color: g.muted, rotate: true });
  });
  g.text(title, 0, (top + bottom) / 2, { size: 0.6, weight: 600, color: g.muted, rotate: true });
}
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));

ddef('mux', {
  name: 'Multiplexer', cat: 'Plexers', prefix: 'U', labelOff: [0, -1], desc: 'Passes the input its select value picks.',
  props: [SELBITS, BITS()],
  lkey: (c) => pv(c, 'sel', 1, 1, 5) + '/' + pv(c, 'bits', 1, 1, BUS_MAX),
  layout(c) { const s = pv(c, 'sel', 1, 1, 5), w = pv(c, 'bits', 1, 1, BUS_MAX), n = 2 ** s; return trapLayout(n, 1, true, w, w, s, 'S', range(n, String), ['Y']); },
  draw(g, c) { drawTrap(g, this.lay(c), 'MUX'); },
  eval(el, D) {
    const n = el.g.length - 2, s = n + 1;
    if (!D.ok(s)) { D.fill(n, 3); return; }
    const a = D.codes(D.v(s)); for (let i = 0; i < a.length; i++) if (a[i] > 1) a[i] = 3;
    D.outCodes(n, a);
  },
});
ddef('demux', {
  name: 'Demultiplexer', cat: 'Plexers', prefix: 'U', labelOff: [0, -1], desc: 'Sends its input to the output its select value picks; the others are 0.',
  props: [SELBITS, BITS()],
  lkey: (c) => pv(c, 'sel', 1, 1, 5) + '/' + pv(c, 'bits', 1, 1, BUS_MAX),
  layout(c) { const s = pv(c, 'sel', 1, 1, 5), w = pv(c, 'bits', 1, 1, BUS_MAX), n = 2 ** s; return trapLayout(1, n, true, w, w, s, 'S', ['A'], range(n, String)); },
  draw(g, c) { drawTrap(g, this.lay(c), 'DMX', 'right'); },
  eval(el, D) {
    const n = el.g.length - 2, s = n + 1, ok = D.ok(s), sel = D.v(s), a = D.codes(0).map((c) => (c > 1 ? 3 : c));
    for (let i = 0; i < n; i++) { if (!ok) D.fill(i + 1, 3); else if (i === sel) D.outCodes(i + 1, a); else D.fill(i + 1, 0); }
  },
});
ddef('decoder', {
  name: 'Decoder', cat: 'Plexers', prefix: 'U', labelOff: [0, -1], desc: 'Sets the one output its input’s value picks.',
  props: [SELBITS],
  lkey: (c) => pv(c, 'sel', 1, 1, 5),
  layout(c) { const s = pv(c, 'sel', 1, 1, 5), n = 2 ** s; return trapLayout(1, n, false, s, 1, 0, '', ['A'], range(n, String)); },
  draw(g, c) { drawTrap(g, this.lay(c), 'DEC', 'right'); },
  eval(el, D) { const n = el.g.length - 1, ok = D.ok(0), v = D.v(0); for (let i = 0; i < n; i++) D.fill(i + 1, ok ? (i === v ? 1 : 0) : 3); },
});
ddef('encoder', {
  name: 'Priority Encoder', cat: 'Plexers', prefix: 'U', labelOff: [0, -1], desc: 'The number of its highest input that is 1; V is 1 when any is.',
  props: [SELBITS],
  lkey: (c) => pv(c, 'sel', 1, 1, 5),
  layout(c) {
    const s = pv(c, 'sel', 1, 1, 5), n = 2 ** s, l = trapLayout(n, 1, false, 1, s, 0, '', range(n, String), ['Y']);
    l.pins.push({ x: 0, y: l.bottom + 1, w: 1, o: true, name: 'V' });
    l.box[3] = l.bottom + 1;
    return l;
  },
  draw(g, c) { drawTrap(g, this.lay(c), 'PRI'); },
  eval(el, D) {
    const n = el.g.length - 2;
    for (let i = n - 1; i >= 0; i--) {
      const c = D.b(i);
      if (c === 1) { D.out(n, i); D.out(n + 1, 1); return; }
      if (c === 3) { D.fill(n, 3); D.fill(n + 1, 3); return; }
    }
    D.out(n, 0); D.out(n + 1, 0);
  },
});
ddef('bitsel', {
  name: 'Bit Selector', cat: 'Plexers', prefix: 'U', labelOff: [0, -1.6], desc: 'Picks one group of bits out of its input, by its select value.',
  props: [BITS(8), { key: 'out', label: 'Output bits', def: 1, min: 1, max: BUS_MAX, int: true }],
  lkey: (c) => pv(c, 'bits', 8, 1, BUS_MAX) + '/' + pv(c, 'out', 1, 1, BUS_MAX),
  layout(c) {
    const w = pv(c, 'bits', 8, 1, BUS_MAX), o = Math.min(w, pv(c, 'out', 1, 1, BUS_MAX)), s = Math.max(1, Math.ceil(Math.log2(Math.ceil(w / o))));
    return { pins: [{ x: -2, y: 0, w, name: 'A' }, { x: 0, y: 2, w: s, name: 'S' }, { x: 2, y: 0, w: o, o: true, name: 'Y' }], box: [-2, -1.2, 2, 2] };
  },
  draw(g, c) {
    const l = this.lay(c), f = g.fg;
    l.pins.forEach((p, k) => lead(g, p.x, p.y, p.x === 0 ? 0 : p.x * 0.5, p.x === 0 ? 1 : 0, k, p.w));
    g.poly([[-1, -1], [1, -0.6], [1, 0.6], [-1, 1]], f, true, g.bg);
    g.text('sel', 0, 0, { size: 0.5, color: g.muted, rotate: true });
  },
  eval(el, D) {
    const o = el.g[2].length, a = D.codes(0);
    if (!D.ok(1)) { D.fill(2, 3); return; }
    const at = D.v(1) * o;
    D.outCodes(2, range(o, (i) => (at + i < a.length ? (a[at + i] > 1 ? 3 : a[at + i]) : 0)));
  },
});

/* Binary to BCD, and a BCD (or hex) to 7-segment decoder for the displays. */
const bcdDigits = (w) => Math.max(1, Math.ceil(w * Math.log10(2) + 1e-9));
ddef('bin2bcd', {
  name: 'Binary to BCD', cat: 'Plexers', prefix: 'U', labelOff: [0, -1], desc: 'Splits a binary number into decimal digits, 4 bits each (ones at the bottom).',
  props: [BITS(8)],
  lkey: (c) => pv(c, 'bits', 8, 1, BUS_MAX),
  layout(c) {
    const w = pv(c, 'bits', 8, 1, BUS_MAX), n = bcdDigits(w);
    return blockLayout({ hw: w > 32 ? 5 : 2, sp: 2, pins: [{ name: 'A', side: 'l', w }, ...range(n, (i) => ({ name: String(10 ** (n - 1 - i)), side: 'r', w: 4, o: true }))] });
  },
  draw(g, c) { drawBlock(g, this.lay(c), 'BCD'); },
  eval(el, D) {
    const n = el.g.length - 1;
    if (!D.ok(0)) { for (let i = 1; i <= n; i++) D.fill(i, 3); return; }
    let v = D.v(0);
    if (typeof v === 'bigint') { for (let i = n; i >= 1; i--) { D.out(i, Number(v % 10n)); v /= 10n; } return; }
    for (let i = n; i >= 1; i--) { D.out(i, v % 10); v = Math.floor(v / 10); }
  },
});
//            gfedcba for 0–F
const SEG7 = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f, 0x77, 0x7c, 0x39, 0x5e, 0x79, 0x71];
ddef('bcd7', {
  name: 'BCD to 7-Segment', cat: 'Plexers', prefix: 'U', labelOff: [0, -1], desc: 'Lights a 7-segment display’s segments for the digit on A–D (A is the lowest bit).',
  props: [
    { key: 'active', label: 'Outputs', type: 'select', def: 'high (common cathode)', options: ['high (common cathode)', 'low (common anode)'] },
    { key: 'hex', label: 'Show A–F', type: 'bool', def: false },
  ],
  layout() { return blockLayout({ hw: 2, sp: 1, center: false, pins: [...['A', 'B', 'C', 'D'].map((n, i) => ({ name: n, side: 'l', w: 1, row: i * 2 })), ...'abcdefg'.split('').map((n) => ({ name: n, side: 'r', w: 1, o: true }))] }); },
  draw(g, c) { drawBlock(g, this.lay(c), '7SEG', { titleSize: 0.6 }); },
  eval(el, D) {
    const cs = [0, 1, 2, 3].map((k) => D.b(k));
    const low = String(el.c.props.active || '').startsWith('low');
    if (und(...cs)) { for (let i = 0; i < 7; i++) D.fill(4 + i, 3); return; }
    const v = cs[0] | (cs[1] << 1) | (cs[2] << 2) | (cs[3] << 3);
    const m = v < 10 || el.c.props.hex ? SEG7[v] : 0;
    for (let i = 0; i < 7; i++) D.fill(4 + i, ((m >> i) & 1) ^ (low ? 1 : 0));
  },
});

/* ------------------------------------------------------------------ */
/* Arithmetic                                                          */
/* ------------------------------------------------------------------ */

const W8 = (c) => pv(c, 'bits', 8, 1, BUS_MAX);
const big = (v) => (typeof v === 'bigint' ? v : BigInt(Math.floor(v)));
function arith(name, desc, title, pins, fn, extraProps = []) {
  return {
    name, cat: 'Arithmetic', prefix: 'U', labelOff: [0, -2.6], desc,
    props: [BITS(8), ...extraProps],
    lkey: (c) => W8(c) + '|' + extraProps.map((p) => c.props[p.key]).join('|'),
    layout(c) { return blockLayout({ hw: 2, sp: 2, pins: pins(W8(c), c) }); },
    draw(g, c) { drawBlock(g, this.lay(c), title, { titleSize: [...title].length > 1 ? 0.75 : 1.1, titleColor: g.fg }); },
    eval(el, D) { fn(el, D, el.g[0].length); },
  };
}
const allX = (D, ...ks) => ks.forEach((k) => D.fill(k, 3));
ddef('adder', arith('Adder', 'A + B + carry in.', '+',
  (w) => [{ name: 'A', side: 'l', w }, { name: 'B', side: 'l', w }, { name: 'Cin', side: 't', w: 1 }, { name: 'S', side: 'r', w, o: true }, { name: 'Cout', side: 'b', w: 1, o: true }],
  (el, D, w) => {
    const ci0 = D.ctl(2, 0);
    if (!D.ok(0) || !D.ok(1) || ci0 > 1) return allX(D, 3, 4);
    if (w > 32) { const s = D.v(0) + D.v(1) + BigInt(ci0); D.out(3, s); D.out(4, s >> BigInt(w)); return; }
    const s = D.v(0) + D.v(1) + ci0;
    D.out(3, s % 2 ** w); D.out(4, s >= 2 ** w ? 1 : 0);
  }));
ddef('subtractor', arith('Subtractor', 'A − B − borrow in.', '−',
  (w) => [{ name: 'A', side: 'l', w }, { name: 'B', side: 'l', w }, { name: 'Bin', side: 't', w: 1 }, { name: 'D', side: 'r', w, o: true }, { name: 'Bout', side: 'b', w: 1, o: true }],
  (el, D, w) => {
    const bi = D.ctl(2, 0);
    if (!D.ok(0) || !D.ok(1) || bi > 1) return allX(D, 3, 4);
    if (w > 32) { const d = D.v(0) - D.v(1) - BigInt(bi); D.out(3, d); D.out(4, d < 0n ? 1 : 0); return; }
    const d = D.v(0) - D.v(1) - bi;
    D.out(3, (d + 2 ** w) % 2 ** w); D.out(4, d < 0 ? 1 : 0);
  }));
ddef('multiplier', arith('Multiplier', 'A × B + carry in: the low bits, and the high bits as carry out.', '×',
  (w) => [{ name: 'A', side: 'l', w }, { name: 'B', side: 'l', w }, { name: 'Cin', side: 't', w }, { name: 'P', side: 'r', w, o: true }, { name: 'Cout', side: 'b', w, o: true }],
  (el, D, w) => {
    const cin = D.open(2) ? 0 : D.v(2);
    if (!D.ok(0) || !D.ok(1) || (!D.open(2) && !D.ok(2))) return allX(D, 3, 4);
    const p = big(D.v(0)) * big(D.v(1)) + big(cin), m = 1n << BigInt(w);
    D.out(3, p % m); D.out(4, (p / m) % m);
  }));
ddef('divider', arith('Divider', '(Upper : A) ÷ B: quotient and remainder.', '÷',
  (w) => [{ name: 'A', side: 'l', w }, { name: 'B', side: 'l', w }, { name: 'Upper', side: 't', w }, { name: 'Q', side: 'r', w, o: true }, { name: 'R', side: 'r', w, o: true }],
  (el, D, w) => {
    const up = D.open(2) ? 0 : D.v(2), b = D.v(1);
    if (!D.ok(0) || !D.ok(1) || !b || (!D.open(2) && !D.ok(2))) return allX(D, 3, 4);
    const n = (big(up) << BigInt(w)) + big(D.v(0)), m = 1n << BigInt(w);
    D.out(3, (n / big(b)) % m); D.out(4, n % big(b));
  }));
ddef('negator', arith('Negator', 'The two’s complement: −A.', '−A',
  (w) => [{ name: 'A', side: 'l', w }, { name: 'Y', side: 'r', w, o: true }],
  (el, D, w) => { if (!D.ok(0)) return allX(D, 1); D.out(1, w > 32 ? -D.v(0) : (2 ** w - D.v(0)) % 2 ** w); }));
const signedOf = (v, w) => (w > 32 ? BigInt.asIntN(w, v) : w < 32 ? (v >= 2 ** (w - 1) ? v - 2 ** w : v) : v | 0);
ddef('comparator', arith('Comparator', 'Compares A and B: greater, equal, less.', 'CMP',
  (w) => [{ name: 'A', side: 'l', w }, { name: 'B', side: 'l', w }, { name: '>', side: 'r', w: 1, o: true }, { name: '=', side: 'r', w: 1, o: true }, { name: '<', side: 'r', w: 1, o: true }],
  (el, D, w) => {
    if (!D.ok(0) || !D.ok(1)) return allX(D, 2, 3, 4);
    let a = D.v(0), b = D.v(1);
    if (el.c.props.signed === 'signed') { a = signedOf(a, w); b = signedOf(b, w); }
    D.out(2, a > b ? 1 : 0); D.out(3, a === b ? 1 : 0); D.out(4, a < b ? 1 : 0);
  }, [{ key: 'signed', label: 'Numbers', type: 'select', def: 'unsigned', options: ['unsigned', 'signed'] }]));
const SHIFTS = ['logical left', 'logical right', 'arithmetic right', 'rotate left', 'rotate right'];
ddef('shifter', arith('Shifter', 'Shifts or rotates A by S places.', '⇆',
  (w) => [{ name: 'A', side: 'l', w }, { name: 'S', side: 'l', w: Math.max(1, Math.ceil(Math.log2(w))) }, { name: 'Y', side: 'r', w, o: true }],
  (el, D, w) => {
    if (!D.ok(0) || !D.ok(1)) return allX(D, 2);
    const a = D.codes(0), s = D.v(1) % Math.max(1, w), m = el.c.props.mode || 'logical left';
    const left = m === 'logical left' || m === 'rotate left', round = m === 'rotate left' || m === 'rotate right', rest = m === 'arithmetic right' ? a[w - 1] : 0, y = new Array(w);
    for (let i = 0; i < w; i++) { const k = left ? i - s : i + s; y[i] = k >= 0 && k < w ? a[k] : round ? a[(k + w) % w] : rest; }
    D.outCodes(2, y);
  }, [{ key: 'mode', label: 'Shift', type: 'select', def: 'logical left', options: SHIFTS }]));
ddef('bitadder', arith('Bit Counter', 'How many of A’s bits are 1.', 'Σ1',
  (w) => [{ name: 'A', side: 'l', w }, { name: 'N', side: 'r', w: Math.ceil(Math.log2(w + 1)), o: true }],
  (el, D) => { const a = D.codes(0); if (a.some((c) => c > 1)) return allX(D, 1); D.out(1, a.reduce((s, c) => s + c, 0)); }));

/* Floating point: IEEE 754 double (64 bits), single (32) or half (16) precision. */
const F32 = new Float32Array(1), U32 = new Uint32Array(F32.buffer), F64 = new Float64Array(1), B64 = new BigUint64Array(F64.buffer);
function toHalf(x) {
  F32[0] = x; const b = U32[0], s = (b >>> 16) & 0x8000, e = ((b >>> 23) & 0xff) - 127 + 15, m = b & 0x7fffff;
  if (Number.isNaN(x)) return 0x7e00;
  if (e >= 31) return s | 0x7c00;
  if (e <= 0) { if (e < -10) return s; const mm = (m | 0x800000) >> (1 - e); return s | ((mm + 0x1000) >> 13); }
  return (s | (e << 10) | ((m + 0x1000) >> 13)) & 0xffff || s;
}
function fromHalf(h) {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
  if (e === 0) return s * m * 2 ** -24;
  if (e === 31) return m ? NaN : s * Infinity;
  return s * (1 + m / 1024) * 2 ** (e - 15);
}
const fpW = (c) => (c.props.format === 'half' ? 16 : c.props.format === 'double' ? 64 : 32);
const fpGet = (v, w) => (w === 64 ? (B64[0] = v, F64[0]) : w === 16 ? fromHalf(v) : (U32[0] = v, F32[0]));
const fpPut = (x, w) => (w === 64 ? (F64[0] = x, B64[0]) : w === 16 ? toHalf(x) : (F32[0] = x, U32[0]));
/** A whole number of more than 32 bits for a floating-point one: cut to 53 bits with the last telling that something was lost, so that it is rounded only once. */
function fpFrom(v, w) {
  if (typeof v !== 'bigint') return v;
  if (w === 64) return Number(v);
  const a = v < 0n ? -v : v, s = Math.max(0, a.toString(2).length - 53), q = a >> BigInt(s), x = Number((a & ((1n << BigInt(s)) - 1n)) ? q | 1n : q) * 2 ** s;
  return v < 0n ? -x : x;
}
const FPFMT = { key: 'format', label: 'Format', type: 'select', def: 'single', options: ['double', 'single', 'half'], names: { double: 'Double (64 bits)' } };
const FPOPS = { add: (a, b) => a + b, subtract: (a, b) => a - b, multiply: (a, b) => a * b, divide: (a, b) => a / b, minimum: Math.min, maximum: Math.max, 'square root': (a) => Math.sqrt(a) };
const FP_SIGN = { add: '+', subtract: '−', multiply: '×', divide: '÷', minimum: 'min', maximum: 'max', 'square root': '√' };
function fpDef(name, desc, pins, fn, props, title) {
  return {
    name, cat: 'Arithmetic', prefix: 'U', labelOff: [0, -2.6], desc, props,
    lkey: (c) => props.map((p) => c.props[p.key]).join('|'),
    layout(c) { return blockLayout({ hw: 3, sp: 2, pins: pins(fpW(c), c) }); },
    draw(g, c) { drawBlock(g, this.lay(c), title(c), { titleSize: 0.8, titleColor: g.fg }); },
    eval(el, D) { fn(el, D, fpW(el.c)); },
  };
}
ddef('fpu', fpDef('FP Arithmetic', 'Floating-point (IEEE 754) arithmetic; E is 1 when the result is not a number.',
  (w) => [{ name: 'A', side: 'l', w }, { name: 'B', side: 'l', w }, { name: 'Y', side: 'r', w, o: true }, { name: 'E', side: 'b', w: 1, o: true }],
  (el, D, w) => {
    if (!D.ok(0) || !D.ok(1)) return allX(D, 2, 3);
    const r = (FPOPS[el.c.props.op] || FPOPS.add)(fpGet(D.v(0), w), fpGet(D.v(1), w));
    D.out(2, fpPut(r, w)); D.out(3, Number.isNaN(r) ? 1 : 0);
  }, [{ key: 'op', label: 'Operation', type: 'select', def: 'add', options: Object.keys(FPOPS) }, FPFMT], (c) => 'FP ' + (FP_SIGN[c.props.op] || '+')));
ddef('fpcmp', fpDef('FP Comparator', 'Compares two floating-point numbers (not-a-number: none of them).',
  (w) => [{ name: 'A', side: 'l', w }, { name: 'B', side: 'l', w }, { name: '>', side: 'r', w: 1, o: true }, { name: '=', side: 'r', w: 1, o: true }, { name: '<', side: 'r', w: 1, o: true }],
  (el, D, w) => {
    if (!D.ok(0) || !D.ok(1)) return allX(D, 2, 3, 4);
    const a = fpGet(D.v(0), w), b = fpGet(D.v(1), w);
    D.out(2, a > b ? 1 : 0); D.out(3, a === b ? 1 : 0); D.out(4, a < b ? 1 : 0);
  }, [FPFMT], () => 'FP CMP'));
ddef('int2fp', fpDef('Integer to FP', 'Turns an integer into a floating-point number.',
  (w, c) => [{ name: 'A', side: 'l', w: W8(c) }, { name: 'Y', side: 'r', w, o: true }],
  (el, D, w) => {
    if (!D.ok(0)) return allX(D, 1);
    const n = el.g[0].length, v = el.c.props.signed === 'signed' ? signedOf(D.v(0), n) : D.v(0);
    D.out(1, fpPut(fpFrom(v, w), w));
  }, [BITS(8, 'Integer bits'), { key: 'signed', label: 'Numbers', type: 'select', def: 'signed', options: ['unsigned', 'signed'] }, FPFMT], () => 'I→F'));
ddef('fp2int', fpDef('FP to Integer', 'Turns a floating-point number into an integer (rounded toward zero, clamped).',
  (w, c) => [{ name: 'A', side: 'l', w }, { name: 'Y', side: 'r', w: W8(c), o: true }],
  (el, D, w) => {
    if (!D.ok(0)) return allX(D, 1);
    const n = el.g[1].length, x = Math.trunc(fpGet(D.v(0), w)), sg = el.c.props.signed === 'signed';
    if (Number.isNaN(x)) return allX(D, 1);
    if (n > 32) { const m = 2 ** (sg ? n - 1 : n), least = sg ? -m : 0; D.out(1, x >= m ? wmask(sg ? n - 1 : n) : x <= least ? big(least) : BigInt(x)); return; }
    const lo = sg ? -(2 ** (n - 1)) : 0, hi = sg ? 2 ** (n - 1) - 1 : 2 ** n - 1, v = clamp(x, lo, hi);
    D.out(1, v < 0 ? v + 2 ** n : v);
  }, [BITS(8, 'Integer bits'), { key: 'signed', label: 'Numbers', type: 'select', def: 'signed', options: ['unsigned', 'signed'] }, FPFMT], () => 'F→I'));

/* ------------------------------------------------------------------ */
/* Memory                                                              */
/* ------------------------------------------------------------------ */

ddef('register', {
  name: 'Register', cat: 'Memory', prefix: 'U', labelOff: [0, -2.6], desc: 'Stores D on a rising clock while EN is 1 (or not wired); CLR clears it at once.',
  props: [BITS(8)],
  lkey: (c) => W8(c),
  layout(c) { const w = W8(c); return blockLayout({ hw: 3, sp: 2, pins: [{ name: 'D', side: 'l', w }, { name: 'EN', side: 'l', w: 1 }, { name: 'CLK', side: 'l', w: 1, clk: true }, { name: 'Q', side: 'r', w, o: true }, { name: 'CLR', side: 'b', w: 1 }] }); },
  draw(g, c) { drawBlock(g, this.lay(c), 'REG'); },
  setup(el) { el.st.v = 0; el.st.x = 0; },
  eval(el, D) {
    const st = el.st;
    if (D.ctl(4, 0) === 1) { st.v = 0; st.x = 0; }
    else if (D.rise(2) && D.ctl(1, 1) === 1) { const cs = D.codes(0); st.v = D.v(0); st.x = cs.length > 32 ? cs.reduce((m, c, i) => (c > 1 ? m | (1n << BigInt(i)) : m), 0n) : cs.reduce((m, c, i) => (c > 1 ? m + 2 ** i : m), 0); }
    D.out(3, st.v, st.x);
  },
  more: (el) => [['Stored', '0x' + (el.st?.v ?? 0).toString(16).toUpperCase()]],
});
/** Where a counter of w bits ends: its maximum value, or all ones. */
function counterTop(c, w) {
  const m = wmask(w);
  if (w > 32) { const x = wholeOf(c.props.max); return x > 0n && x < m ? x : m; }
  return +c.props.max > 0 ? Math.min(+c.props.max, m) : m;
}
ddef('counter', {
  name: 'Counter', cat: 'Memory', prefix: 'U', labelOff: [0, -2.6], desc: 'Counts on each rising clock while EN is 1 (or not wired), down while DN is 1. LD loads D; CLR clears; C is 1 at the end of the count.',
  optTerms: 1,
  misfit: (c) => { const w = pv(c, 'bits', 4, 1, BUS_MAX); return misfitOf(wideOr(c.props.max, w), w); },
  props: [BITS(4), { key: 'max', label: 'Maximum value', def: 0, min: 0, whole: true, hint: '0: all ones' }, { key: 'dir', label: 'Direction', type: 'select', def: 'up', options: ['up', 'down'] }, { key: 'edge', label: 'Clock edges', type: 'select', def: 'rising edges', options: ['rising edges', 'both edges'] }],
  lkey: (c) => pv(c, 'bits', 4, 1, BUS_MAX),
  layout(c) {
    const w = pv(c, 'bits', 4, 1, BUS_MAX);
    return blockLayout({ hw: 3, sp: 2, pins: [{ name: 'D', side: 'l', w }, { name: 'LD', side: 'l', w: 1 }, { name: 'EN', side: 'l', w: 1 }, { name: 'CLK', side: 'l', w: 1, clk: true }, { name: 'Q', side: 'r', w, o: true, row: 0 }, { name: 'C', side: 'r', w: 1, o: true, row: 3 }, { name: 'CLR', side: 'b', w: 1, at: 0 }, { name: 'DN', side: 'b', w: 1, at: 2 }] });
  },
  draw(g, c) { drawBlock(g, this.lay(c), 'CTR'); },
  setup(el) { el.st.v = 0; },
  eval(el, D) {
    const st = el.st, w = el.g[0].length, top = counterTop(el.c, w), one = w > 32 ? 1n : 1, zero = one - one, down = el.c.props.dir === 'down' || D.ctl(7, 0) === 1;
    if (w > 32) st.v = big(st.v);
    if (D.ctl(6, 0) === 1) st.v = zero;
    else if (el.c.props.edge === 'both edges' ? D.turn(3) : D.rise(3)) {
      if (D.ctl(1, 0) === 1) st.v = D.v(0) % (top + one);
      else if (D.ctl(2, 1) === 1) st.v = down ? (st.v <= 0 ? top : st.v - one) : (st.v >= top ? zero : st.v + one);
    }
    D.out(4, st.v); D.out(5, (down ? st.v === zero : st.v === top) ? 1 : 0);
  },
  more: (el) => [['Count', String(el.st?.v ?? 0)]],
});
ddef('shiftreg', {
  name: 'Shift Register', cat: 'Memory', prefix: 'U', labelOff: [0, -1], desc: 'On each rising clock (while SH is 1 or not wired) its stages move along by one, D coming in at Q0.',
  props: [BITS(1), { key: 'stages', label: 'Stages', def: 8, min: 1, max: 32, int: true }],
  lkey: (c) => pv(c, 'bits', 1, 1, BUS_MAX) + '/' + pv(c, 'stages', 8, 1, 32),
  layout(c) {
    const w = pv(c, 'bits', 1, 1, BUS_MAX), n = pv(c, 'stages', 8, 1, 32);
    return blockLayout({ hw: 3, sp: 1, center: false, pins: [{ name: 'D', side: 'l', w, row: 0 }, { name: 'SH', side: 'l', w: 1, row: 2 }, { name: 'CLK', side: 'l', w: 1, clk: true, row: 4 }, ...range(n, (i) => ({ name: 'Q' + i, side: 'r', w, o: true })), { name: 'CLR', side: 'b', w: 1 }] });
  },
  draw(g, c) { drawBlock(g, this.lay(c), 'SRG', { titleSize: 0.6 }); },
  setup(el) { el.st.s = []; },
  eval(el, D) {
    const st = el.st, n = el.g.length - 4, w = el.g[0].length;
    if (st.s.length !== n) st.s = range(n, () => new Array(w).fill(0));
    if (D.ctl(n + 3, 0) === 1) st.s = range(n, () => new Array(w).fill(0));
    else if (D.rise(2) && D.ctl(1, 1) === 1) { st.s.pop(); st.s.unshift(D.codes(0).map((c) => (c > 1 ? 3 : c))); }
    for (let i = 0; i < n; i++) D.outCodes(3 + i, st.s[i]);
  },
});

/* ROM contents: numbers in hexadecimal, separated by spaces, commas or new lines (“3*FF” repeats). wide: BigInts, for words of more than 32 bits. */
const romCache = new Map();
const MEM_SHOWN = 2 ** 20;                    // (as many words as contents can have, and as the window shows)
function romWords(text, wide = false) {
  const key = wide ? '\0' + text : text;
  let a = romCache.get(key);
  if (a) return a;
  a = [];
  const word = wide ? (t) => { const m = t.match(/^[0-9a-f]+/i); return m ? BigInt('0x' + m[0]) : 0n; } : (t) => { const v = parseInt(t, 16); return Number.isFinite(v) ? v : 0; };
  for (const t of String(text || '').split(/[\s,;]+/)) {
    if (!t) continue;
    const m = t.match(/^(\d+)\*([0-9a-fA-F]+)$/);
    if (m) { const v = word(m[2]); for (let i = 0; i < Math.min(+m[1], MEM_SHOWN); i++) a.push(v); }
    else a.push(word(t.replace(/^0x/i, '')));
    if (a.length > MEM_SHOWN) break;
  }
  romCache.set(key, a);
  if (romCache.size > 50) romCache.delete(romCache.keys().next().value);
  return a;
}
const ADDR = { key: 'addr', label: 'Address bits', def: 4, min: 1, max: BUS_MAX, int: true };
const addrBits = (c) => pv(c, 'addr', 4, 1, BUS_MAX);
/* A memory's contents: its words (as many as its addresses), from its text (as above), and back to
   text: hexadecimal, a run of four or more of the same word as “n*word”, the zeros at the end left out. */
const memSize = (c) => 2 ** addrBits(c);
const memShown = (c) => Math.min(memSize(c), MEM_SHOWN);
const memArray = (n, w) => (w > 32 ? new BigUint64Array(n) : new Uint32Array(n));
/* The words of a memory with more than 16 address bits: only the pages something was written to are there, the rest is 0.
   So 24 bits take what is used of them, and 64 are possible. An address is a number, or a BigInt beyond 32 bits. */
const PAGE = 256, PAGES_MAX = 2 ** 18;
class BigMem {
  constructor(w) { this.wide = w > 32; this.zero = this.wide ? 0n : 0; this.pages = new Map(); this.count = 0; this.full = false; }
  page(a) { return typeof a === 'bigint' ? a >> 8n : Math.floor(a / PAGE); }
  get(a) { const p = this.pages.get(this.page(a)); return p ? p[typeof a === 'bigint' ? Number(a & 255n) : a % PAGE] : this.zero; }
  set(a, v) {
    const k = this.page(a), i = Number(typeof a === 'bigint' ? a & 255n : a % PAGE);
    let p = this.pages.get(k);
    if (!p) {
      if (!v) return;
      if (this.pages.size >= PAGES_MAX) { this.full = true; return; }       // (64 million words: the browser's memory ends too)
      this.pages.set(k, p = memArray(PAGE, this.wide ? 64 : 32));
    }
    this.count += (v ? 1 : 0) - (p[i] ? 1 : 0);
    p[i] = v;
  }
  clear() { this.pages.clear(); this.count = 0; this.full = false; }
  /** The first n words, and these put in their place. */
  first(n) { const a = memArray(n, this.wide ? 64 : 32); for (let i = 0; i < n; i += PAGE) { const p = this.pages.get(this.key(i)); if (p) a.set(p.subarray(0, Math.min(PAGE, n - i)), i); } return a; }
  put(a) { for (let i = 0; i < a.length; i++) this.set(this.by ? BigInt(i) : i, a[i]); }
  key(i) { return this.page(this.by ? BigInt(i) : i); }
}
const memFits = (m, c) => { const w = W8(c), a = addrBits(c); return a > 16 ? m instanceof BigMem && m.wide === w > 32 && m.by === a > 32 : (w > 32 ? m instanceof BigUint64Array : m instanceof Uint32Array) && m.length === memSize(c); };
function memFromText(c) {
  const a = addrBits(c), wb = W8(c), m = wmask(wb), w = romWords(c.props.data, wb > 32), n = memShown(c);
  const big = a > 16 ? new BigMem(wb) : null, out = big ? null : memArray(n, wb);
  if (big) big.by = a > 32;                             // (by: its addresses are BigInts)
  for (let i = 0; i < n && i < w.length; i++) { const v = wb > 32 ? w[i] & m : ((w[i] >>> 0) & m) >>> 0; if (big) big.set(big.by ? BigInt(i) : i, v); else out[i] = v; }
  return big || out;
}
function memToText(a, w) {
  let end = a.length;
  while (end > 0 && !a[end - 1]) end--;
  const d = Math.max(1, Math.ceil(w / 4)), out = [];
  for (let i = 0; i < end;) {
    let j = i + 1;
    while (j < end && a[j] === a[i]) j++;
    const h = a[i].toString(16).toUpperCase().padStart(d, '0');
    if (j - i >= 4) out.push(`${j - i}*${h}`); else for (let k = i; k < j; k++) out.push(h);
    i = j;
  }
  const lines = [];
  for (let i = 0; i < out.length; i += 16) lines.push(out.slice(i, i + 16).join(' '));
  return lines.join('\n');
}
/* The words a memory shows now: a RAM's as the simulation has them, a ROM's (or a RAM's before it runs) from its contents. Of a big one, the first. */
function memWords(c, el) {
  const m = c.type === 'ram' && memFits(el?.st?.mem, c) ? el.st.mem : memFromText(c);
  return m instanceof BigMem ? m.first(memShown(c)) : m;
}
const memMisfit = (c) => { const w = W8(c), m = wmask(w), v = romWords(c.props.data, w > 32).find((x) => x > m); return v === undefined ? null : { value: '0x' + v.toString(16).toUpperCase(), bits: w }; };
const memInspect = (app, host, c) => app.actions(host, [['chip', 'Contents…', () => MemEdit.open(app, c), 'wide']]);

ddef('rom', {
  name: 'ROM', cat: 'Memory', prefix: 'U', labelOff: [0, -2.6], desc: 'Read-only memory: Q is the word at address A. Contents… shows and edits its words.',
  props: [ADDR, BITS(8), { key: 'data', label: 'Contents (hex)', type: 'multiline', tells: 'its words, in hex, from address 0', def: '00 01 02 03 04 05 06 07 08 09 0A 0B 0C 0D 0E 0F', hidden: true }],
  lkey: (c) => addrBits(c) + '/' + W8(c),
  layout(c) { return blockLayout({ hw: 3, sp: 2, pins: [{ name: 'A', side: 'l', w: addrBits(c) }, { name: 'Q', side: 'r', w: W8(c), o: true }] }); },
  draw(g, c) { drawBlock(g, this.lay(c), 'ROM'); },
  inspect: memInspect, misfit: memMisfit,
  eval(el, D) { if (!D.ok(0)) return allX(D, 1); const w = el.g[1].length, a = D.v(0); D.out(1, w > 32 ? romWords(el.c.props.data, true)[a] || 0 : (romWords(el.c.props.data)[a] || 0) & wmask(w)); },
});
ddef('ram', {
  name: 'RAM', cat: 'Memory', prefix: 'U', labelOff: [0, -2.6],
  desc: 'Q is the word at address A while OE is 1 (or not wired; at 0 it floats); on a rising clock while WE is 1 it stores D there. CLR clears it. Contents… shows and edits its words.',
  props: [ADDR, BITS(8), { key: 'data', label: 'Contents (hex)', type: 'multiline', tells: 'its words, in hex, from address 0', def: '', hidden: true }],
  lkey: (c) => addrBits(c) + '/' + W8(c),
  layout(c) {
    const a = addrBits(c), w = W8(c);
    return blockLayout({ hw: 3, sp: 2, pins: [{ name: 'A', side: 'l', w: a }, { name: 'D', side: 'l', w }, { name: 'WE', side: 'l', w: 1 }, { name: 'OE', side: 'l', w: 1 }, { name: 'CLK', side: 'l', w: 1, clk: true }, { name: 'Q', side: 'r', w, o: true }, { name: 'CLR', side: 'b', w: 1 }] });
  },
  draw(g, c) { drawBlock(g, this.lay(c), 'RAM'); },
  inspect: memInspect, misfit: memMisfit,
  setup(el) { el.st.mem = memFromText(el.c); },
  // pins: A 0, D 1, WE 2, OE 3, CLK 4, Q 5, CLR 6
  eval(el, D) {
    const st = el.st;
    if (!memFits(st.mem, el.c)) st.mem = memFromText(el.c);
    const M = st.mem, big = M instanceof BigMem, none = el.g[5].length > 32 ? 0n : 0;
    if (D.ctl(6, 0) === 1) { if (big) M.clear(); else M.fill(none); }
    else if (D.rise(4) && D.ctl(2, 0) === 1 && D.ok(0)) { const v = D.ok(1) ? D.v(1) : none; if (big) M.set(D.v(0), v); else M[D.v(0)] = v; }
    const oe = D.ctl(3, 1);
    if (oe === 0) return D.fill(5, 2);
    if (oe !== 1 || !D.ok(0)) return allX(D, 5);
    D.out(5, (big ? M.get(D.v(0)) : M[D.v(0)]) || 0);
  },
  more: (el) => [...(el.st?.mem?.full ? [['State', 'full: no more words can be stored']] : []), ['Words stored', el.st?.mem instanceof BigMem ? String(el.st.mem.count) : String(el.st?.mem ? el.st.mem.reduce((n, v) => n + (v ? 1 : 0), 0) : 0)]],
});

/* ------------------------------------------------------------------ */
/* Inputs: a slider, joysticks                                         */
/* ------------------------------------------------------------------ */

/* A joystick's knob, the same for the digital and the analog one. It moves in a circle; with circle correction, the circle is stretched onto the
   square, so at 45° and all the way out both reach their ends together. */
const Stick = {
  props: [{ key: 'spring', label: 'Springs back', type: 'bool', def: true }, { key: 'square', label: 'Circle correction', type: 'bool', def: false }, { key: 'x', label: 'X', def: 0.5, hidden: true }, { key: 'y', label: 'Y', def: 0.5, hidden: true }],
  /** Where it is: [x, y], 0 to 1 each. */
  at(c) {
    let u = clamp(+c.props.x, 0, 1) - 0.5, v = clamp(+c.props.y, 0, 1) - 0.5;
    if (c.props.square) { const r = Math.hypot(u, v), k = Math.max(Math.abs(u), Math.abs(v)); if (k > 1e-9) { u *= r / k; v *= r / k; } }
    return [clamp(u + 0.5, 0, 1), clamp(v + 0.5, 0, 1)];
  },
  draw(g, c) {
    const f = g.fg, x = (clamp(+c.props.x, 0, 1) - 0.5) * 3.2, y = -(clamp(+c.props.y, 0, 1) - 0.5) * 3.2;
    g.roundRect(-2.5, -2.5, 5, 5, 0.6, f, g.bg);
    g.circle(0, 0, 1.9, g.muted);
    g.line(0, 0, x, y, f, 2);
    g.circle(x, y, 0.55, f, g.on);
  },
  grabs: (c, p) => Math.abs(p[0]) < 2.3 && Math.abs(p[1]) < 2.3,
  interact(c, phase, pos) {
    if (phase === 'up') { if (c.props.spring !== false) { c.props.x = 0.5; c.props.y = 0.5; } return true; }
    if ((phase !== 'down' && phase !== 'drag') || !pos) return false;
    let dx = pos[0] / 3.2, dy = -pos[1] / 3.2;
    const r = Math.hypot(dx, dy);
    if (r > 0.5) { dx *= 0.5 / r; dy *= 0.5 / r; }
    c.props.x = +(0.5 + dx).toFixed(4); c.props.y = +(0.5 + dy).toFixed(4);
    return true;
  },
};

ddef('slider', {
  name: 'Slider', cat: 'Logic', prefix: 'SL', labelOff: [0, -1.4], interactive: true,
  desc: 'Drag its knob: puts out a number, from 0 to all ones.',
  props: [BITS(4), { key: 'value', label: 'Value', def: 0, min: 0, whole: true }],
  now(c, w = pv(c, 'bits', 4, 1, BUS_MAX)) { const v = wideOr(c.props.value, w), m = wmask(w); return v > m ? m : v; },
  label: (c) => String(TYPES.slider.now(c)),
  misfit: (c) => { const w = pv(c, 'bits', 4, 1, BUS_MAX); return misfitOf(wideOr(c.props.value, w), w); },
  lkey: (c) => pv(c, 'bits', 4, 1, BUS_MAX),
  layout(c) { return { pins: [{ x: 4, y: 0, w: pv(c, 'bits', 4, 1, BUS_MAX), o: true, name: 'Y' }], box: [-4, -1, 4, 1] }; },
  frac(c) { const m = wmask(pv(c, 'bits', 4, 1, BUS_MAX)); return Number(this.now(c)) / Number(m); },
  draw(g, c) {
    const f = g.fg, x = -2.7 + 5 * this.frac(c);          // (the track: -2.7 to 2.3, the same room left at both ends)
    lead(g, 3, 0, 4, 0, 0, pv(c, 'bits', 4, 1, BUS_MAX));
    g.roundRect(-3.4, -0.9, 6.4, 1.8, 0.3, f, g.bg);
    g.line(-2.7, 0, 2.3, 0, g.muted, 2);
    g.line(-2.7, 0, x, 0, g.on, 2);
    g.roundRect(x - 0.3, -0.6, 0.6, 1.2, 0.2, f, g.on);
  },
  grabs: (c, p) => p[0] > -3.4 && p[0] < 3 && Math.abs(p[1]) < 0.9,
  interact(c, phase, pos) {
    if ((phase !== 'down' && phase !== 'drag') || !pos) return false;
    const m = wmask(pv(c, 'bits', 4, 1, BUS_MAX)), v = keepWhole(partOf(m, clamp((pos[0] + 2.7) / 5, 0, 1)));
    if (v === c.props.value) return false;
    c.props.value = v;
    return true;
  },
  eval(el, D) { D.out(0, TYPES.slider.now(el.c, el.g[0].length)); },
});
ddef('joystick', {
  name: 'Joystick', cat: 'Logic', prefix: 'JS', labelOff: [0, -3], interactive: true,
  desc: 'Drag its knob: puts out X and Y, from 0 to all ones (the middle when let go).',
  props: [BITS(4), ...Stick.props],
  label: (c) => TYPES.joystick.values(c).join(', '),
  values(c) { const m = wmask(pv(c, 'bits', 4, 1, BUS_MAX)); return Stick.at(c).map((u) => partOf(m, u)); },
  lkey: (c) => pv(c, 'bits', 4, 1, BUS_MAX),
  layout(c) { const w = pv(c, 'bits', 4, 1, BUS_MAX); return { pins: [{ x: 4, y: -1, w, o: true, name: 'X' }, { x: 4, y: 1, w, o: true, name: 'Y' }], box: [-2.6, -2.6, 4, 2.6] }; },
  draw(g, c) {
    const w = pv(c, 'bits', 4, 1, BUS_MAX);
    lead(g, 2.5, -1, 4, -1, 0, w); lead(g, 2.5, 1, 4, 1, 1, w);
    Stick.draw(g, c);
    g.text('X', 2.2, -1, { size: 0.45, align: 'right', color: g.muted, rotate: true });
    g.text('Y', 2.2, 1, { size: 0.45, align: 'right', color: g.muted, rotate: true });
  },
  grabs: Stick.grabs, interact: Stick.interact,
  eval(el, D) { const [x, y] = TYPES.joystick.values(el.c); D.out(0, x); D.out(1, y); },
});
