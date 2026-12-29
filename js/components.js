'use strict';
// Component library: geometry, schematic symbols, and simulation models.
// Coordinates are in grid units. Terminals must sit on integer grid points.


/* How symbols are drawn (Settings → Circuit): the resistor as a zigzag or an IEC box, and logic gates in
   the ANSI (distinctive) shapes or as IEC rectangles. Shared by the board, the dock's icons and every preview. */
const SYMBOLS = { iec: false, gates: 'ansi' };

const VT = 0.025852;
const GON = 1e3;          // closed-switch conductance (1 mΩ)
/* The logic levels, set for each circuit (side panel, Simulation): what a 1 is driven to, and the
   voltage above which an input reads 1. */
let LOGIC_HIGH = 5;
let LOGIC_TH = 2.5;
let LOGIC_X = 0.3;         // within this of the threshold a logic level is undefined (a net nobody drives sits there)
const LOGIC_DEF = { high: 5 };
/** The levels a circuit's settings ask for: { high, th } (the threshold: half the high level unless set). */
function logicLevels(s) {
  const high = Number.isFinite(+s?.vhigh) && +s.vhigh > 0 ? clamp(+s.vhigh, 0.1, 1000) : LOGIC_DEF.high;
  const th = Number.isFinite(+s?.vth) && +s.vth > 0 ? clamp(+s.vth, high * 0.02, high * 0.98) : high / 2;
  return { high, th };
}
function setLogicLevels(s) {
  const { high, th } = logicLevels(s);
  LOGIC_HIGH = high; LOGIC_TH = th;
  LOGIC_X = Math.min(0.06 * high, 0.4 * th, 0.4 * (high - th));
}
const LOGIC_G = 1 / 10;  // logic output impedance 10 Ω

/* ------------------------------------------------------------------ */
/* Geometry                                                            */
/* ------------------------------------------------------------------ */

function xf(c, x, y) {
  if (c.flip) x = -x;
  switch (c.rot & 3) {
    case 1: return [c.x - y, c.y + x];
    case 2: return [c.x - x, c.y - y];
    case 3: return [c.x + y, c.y - x];
    default: return [c.x + x, c.y + y];
  }
}
function toLocal(c, wx, wy) {
  const dx = wx - c.x, dy = wy - c.y;
  let x, y;
  switch (c.rot & 3) {
    case 1: x = dy; y = -dx; break;
    case 2: x = -dx; y = -dy; break;
    case 3: x = -dy; y = dx; break;
    default: x = dx; y = dy;
  }
  if (c.flip) x = -x;
  return [x, y];
}
/* A part's terminals in its own frame: most types have fixed ones; a hierarchical sheet's or a custom
   part's come from the part itself. */
const termsOf = (c) => { const d = TYPES[c.type]; return d.termsOf ? d.termsOf(c) : d.terms; };
const termPos = (c) => termsOf(c).map(([x, y]) => xf(c, x, y));
const termName = (c, k) => { const d = TYPES[c.type]; return d.termNameOf ? d.termNameOf(c, k) : d.termNames?.[k]; };

function worldBox(c) {
  const b = boxOf(c);
  const p = [xf(c, b[0], b[1]), xf(c, b[2], b[1]), xf(c, b[0], b[3]), xf(c, b[2], b[3])];
  const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
function boxOf(c) {
  const d = TYPES[c.type];
  return typeof d.box === 'function' ? d.box(c) : d.box;
}

/* ------------------------------------------------------------------ */
/* Device helpers                                                      */
/* ------------------------------------------------------------------ */

function pnjlim(vnew, vold, vt, vcrit) {
  if (vnew > vcrit && Math.abs(vnew - vold) > 2 * vt) {
    if (vold > 0) {
      const arg = 1 + (vnew - vold) / vt;
      vnew = arg > 0 ? vold + vt * Math.log(arg) : vcrit;
    } else {
      vnew = vt * Math.log(vnew / vt);
    }
    return [vnew, true];
  }
  return [vnew, false];
}
const exp = (x) => Math.exp(Math.min(x, 80));

/* w where w + ln w = L (the Wright omega function): two steps of Newton on the logarithm from a close start. */
function omega(L) {
  if (L < -30) return Math.exp(L);
  let w = L > 1.5 ? L - Math.log(L) : Math.exp(L) / (1 + Math.exp(L) * (L > -1 ? 0.6 : 1));
  for (let k = 0; k < 6; k++) {
    const r = L - w - Math.log(w), d = (w * r) / (1 + w) * (1 + r / (2 * (1 + w) * (1 + w)));
    w += d;
    if (Math.abs(d) <= 1e-13 * w) break;
  }
  return w;
}
/* A junction with a resistance rs in series (its leads and bulk), v across both: its current (JI) and
   di/dv (JG). The junction's own voltage u solves v = u + rs·Is·(e^(u/nVt) − 1), which the omega function
   answers at once; a Zener's breakdown is the same the other way round. With rs the current never runs
   away: put straight across a source, the part takes (v − Vf) / rs, as a real one does (until it burns
   out: see over in the types). */
let JI = 0, JG = 0;
function junctionAt(v, Is, nVt, vz, rs) {
  if (!rs || v === 0) {
    const e = Is * exp(v / nVt);
    JI = e - Is; JG = e / nVt;
    if (vz) { const r = Is * exp(-(v + vz) / nVt); JI -= r; JG += r / nVt; }
    return;
  }
  const back = vz && v < 0, K = (rs * Is) / nVt, c = back ? -(v + vz) / nVt : v / nVt + K, w = omega(c + Math.log(K));
  const e = (w * nVt) / rs, g = w / rs;                    // (the exponential's current, and its slope inside)
  JI = back ? -e - Is : e - Is;
  JG = g / (1 + w);
  if (back) { const f = Is * exp(v / nVt); JI += f; JG += f / nVt; }      // (what still goes forward, just below 0 V: without it the current would jump there by Is)
}
function junction(v, Is, nVt, vz, rs) { junctionAt(v, Is, nVt, vz, rs); return [JI, JG]; }

function diodeI(v, Is, nVt, vz, rs) {
  if (rs) { junctionAt(v, Is, nVt, vz, rs); return JI; }
  let i = Is * (exp(v / nVt) - 1);
  if (vz) i -= Is * exp(-(v + vz) / nVt);
  return i;
}

/* Where a junction was looked at last, and what came of it: where its voltage is the same to the last bit (the first pass of a step, after a
   step's answer was taken; a circuit at rest), its exponentials and logarithms need not be worked out again. Only then: "nearly the same" would
   save more, and make an error (SPICE's bypass). It is forgotten whenever the circuit is put together (Simulator.setNetlist), as each change of a value does.
   of(c): its fixed numbers { Is, nVt, vz, rs, and cj, vj, m, tt where it has charges }. Gives { v, i, g, q, c }: current, slope, charge, capacitance. */
function junctionOf(el, v, of) {
  const M = el.mem || (el.mem = { ...of(el.c), v: NaN, i: 0, g: 0, q: 0, c: 0 });
  if (M.v === v) return M;
  junctionAt(v, M.Is, M.nVt, M.vz, M.rs);
  M.i = JI; M.g = JG;
  if (M.cj !== undefined) { const q = M.tt * JI, c = M.tt * JG; depletion(v, M.cj, M.vj, M.m); M.q = QQ + q; M.c = QC + c; }
  M.v = v;
  return M;
}

/* Where a breakdown at v volts starts in the exponential above, so that it is really v at the current it is
   given for (a Zener at 5 mA, as its datasheet has it). */
const breakAt = (v, i, Is, nVt) => (v > 0 ? Math.max(v - nVt * Math.log(i / Is + 1), 0.05) : 0);
const zenerV = (c) => breakAt(+c.props.vz, 5e-3, 1e-14, VT);

function diodeStamp(el, S, of) {
  const st = el.st;
  const [a, c] = el.n;
  let v = S.V(a) - S.V(c);
  const M = el.mem || junctionOf(el, v, of), { Is, nVt, vz, rs } = M;
  if (rs) {
    junctionOf(el, v, of);
    const i = M.i, g = M.g + 1e-12;
    st.vd = v; st.ip = i; st.gp = g;
    S.G(a, c, g); S.Isrc(a, c, i - g * v);
    return;
  }
  const vold = st.vd ?? 0;
  const vcrit = nVt * Math.log(nVt / (Math.SQRT2 * Is));
  let lim = false;
  if (vz && v < 0) {
    let u = -(v + vz);
    [u, lim] = pnjlim(u, -(vold + vz), nVt, vcrit);
    if (lim) v = -u - vz;
  } else {
    [v, lim] = pnjlim(v, vold, nVt, vcrit);
  }
  st.vd = v;
  if (lim) S.limited = true;
  const e = exp(v / nVt);
  let id = Is * (e - 1), gd = (Is * e) / nVt;
  if (vz) {
    const er = exp(-(v + vz) / nVt);
    id -= Is * er;
    gd += (Is * er) / nVt;
  }
  gd += 1e-12;
  S.G(a, c, gd);
  S.Isrc(a, c, id - gd * v);
}

/* ---------- the small capacitances inside parts ----------
   What makes an amplifier fall off at high frequencies: a junction's depletion charge (which shrinks as it is
   reverse biased) and the charge that is on its way through it (its transit time × its current), and a
   transistor's gate capacitances. Each is a charge q(v) with a slope c = dq/dv, kept in st.q[k] with the
   current that filled it, st.qi[k]. They are often far faster than the time step, where the trapezoidal rule
   would ring; so their rule leans a little toward backward Euler (0.5 would be trapezoidal, 1 is Euler). */
const THETA = 0.6;
let QQ = 0, QC = 0;
/** A junction's depletion charge and capacitance at v, as SPICE has it (straight on past half its potential). */
function depletion(v, cj, vj = 0.75, m = 0.33) {
  if (!(cj > 0)) { QQ = QC = 0; return; }
  if (v < 0.5 * vj) { const a = 1 - v / vj, s = a ** -m; QC = cj * s; QQ = (cj * vj * (1 - a * s)) / (1 - m); return; }
  const f1 = (vj / (1 - m)) * (1 - 0.5 ** (1 - m)), f2 = 0.5 ** (1 + m), f3 = 1 - 0.5 * (1 + m);
  QC = (cj / f2) * (f3 + (m * v) / vj);
  QQ = cj * (f1 + (f3 * (v - 0.5 * vj) + (m / (2 * vj)) * (v * v - 0.25 * vj * vj)) / f2);
}
let CI = 0, CG = 0;
/** The current filling charge k of a part, now q with slope c: CI, and its slope CG. */
function chargeI(st, S, k, q, c) {
  const th = S.trap ? THETA : 1, a = 1 / (th * S.dt);
  CI = a * (q - (st.q[k] || 0)) - ((1 - th) / th) * (st.qi[k] || 0); CG = a * c;
}
/** The step is taken: charge k is q. Gives the current that filled it. */
function chargeTake(st, S, k, q) { chargeI(st, S, k, q, 0); st.q[k] = q; st.qi[k] = CI; return CI; }
const chargeInit = (st, n) => { st.q = new Array(n).fill(0); st.qi = new Array(n).fill(0); };
/** Fixed capacitances between a part's nodes: list of [a, b, farads], from charge k0 on. */
function capsStamp(st, S, list, k0 = 0) {
  if (S.mode !== 'tran') return;
  list.forEach(([a, b, c], k) => {
    if (!(c > 0)) return;
    const v = S.V(a) - S.V(b);
    chargeI(st, S, k0 + k, c * v, c);
    S.G(a, b, CG); S.Isrc(a, b, CI - CG * v);
  });
}
/** … and once the step is taken: their currents go to the terminals they join (ends: [from, to] of each). */
function capsTake(el, S, list, ends, k0 = 0) {
  if (S.mode !== 'tran') return;
  list.forEach(([a, b, c], k) => {
    if (!(c > 0)) return;
    const i = chargeTake(el.st, S, k0 + k, c * (S.V(a) - S.V(b)));
    el.ti[ends[k][0]] += i; el.ti[ends[k][1]] -= i;
  });
}

function wave(shape, t, f, phaseDeg = 0, duty = 0.5) {
  let ph = t * f + phaseDeg / 360;
  ph -= Math.floor(ph);
  switch (shape) {
    case 'square': return ph < duty ? 1 : -1;
    case 'triangle': return ph < 0.5 ? 4 * ph - 1 : 3 - 4 * ph;
    case 'sawtooth': return 2 * ph - 1;
    case 'pulse': return ph < duty ? 1 : 0;
    default: return Math.sin(2 * Math.PI * ph);
  }
}

/** A two-ended part's currents: i in at its first end, out at the other (into the array it has). */
const put2 = (el, i) => { const t = el.ti; if (t && t.length === 2) { t[0] = i; t[1] = -i; } else el.ti = [i, -i]; };

/* Shared measurement for 2-terminal parts */
const TWO_TERM = {
  measure(el, S) {
    return { v: S.V(el.n[0]) - S.V(el.n[1]), i: el.ti ? el.ti[0] : 0 };
  },
  readout(el, S) {
    const { v, i } = this.measure(el, S);
    return [['Voltage', fmtSI(v, 'V')], ['Current', fmtSI(i, 'A')], ['Power', fmtSI(Math.abs(v * i), 'W')]];
  },
};

const TWO = [[-2, 0], [2, 0]];
const VERT = [[0, -2], [0, 2]];

/* ------------------------------------------------------------------ */
/* Symbol drawing helpers                                              */
/* ------------------------------------------------------------------ */

function zigzag(g, col) {
  const pts = [[-1, 0]];
  for (let i = 0; i < 6; i++) pts.push([-1 + (i + 0.5) / 3, i % 2 ? 0.4 : -0.4]);
  pts.push([1, 0]);
  g.poly(pts, col);
}
function resistorBody(g, k0 = 0, k1 = 1) {
  const col = g.sel ? g.fg : g.grad(-1, 0, 1, 0, k0, k1);
  if (g.iec) g.poly([[-1, -0.38], [1, -0.38], [1, 0.38], [-1, 0.38]], col, true, g.bg);
  else zigzag(g, col);
}
function arrowHead(g, x, y, ang, col, s = 0.35) {
  g.poly([
    [x, y],
    [x - s * Math.cos(ang - 0.45), y - s * Math.sin(ang - 0.45)],
    [x - s * Math.cos(ang + 0.45), y - s * Math.sin(ang + 0.45)],
  ], col, true, col);
}
function plus(g, x, y, s, col) { g.line(x - s, y, x + s, y, col); g.line(x, y - s, x, y + s, col); }
function minus(g, x, y, s, col) { g.line(x - s, y, x + s, y, col); }

function diodeSymbol(g, fill) {
  const f = g.fg;
  g.line(-2, 0, -0.6, 0, g.tc(0));
  g.line(0.6, 0, 2, 0, g.tc(1));
  g.poly([[-0.6, -0.7], [-0.6, 0.7], [0.6, 0]], f, true, fill || g.bg);
}

function sourceCircle(g) {
  const f = g.fg;
  g.line(0, -2, 0, -1, g.tc(0));
  g.line(0, 1, 0, 2, g.tc(1));
  g.circle(0, 0, 1, f, g.bg);
}

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

const TYPES = {};
const CATEGORIES = ['Basics', 'Sources', 'Switches', 'Semiconductors', 'Logic', 'Instruments', 'Annotation'];
const def = (type, d) => { d.type = type; d.props ??= []; TYPES[type] = d; };

/* ---------- Basics ---------- */

def('ground', {
  name: 'Ground', cat: 'Basics', key: 'g', terms: [[0, 0]], box: [-0.9, -0.2, 0.9, 1.8],
  desc: 'Reference node (0 V).',
  draw(g) {
    const f = g.fg;
    g.line(0, 0, 0, 1, g.tc(0));
    g.line(-0.85, 1, 0.85, 1, f); g.line(-0.5, 1.35, 0.5, 1.35, f); g.line(-0.18, 1.7, 0.18, 1.7, f);
  },
  measure: (el, S) => ({ v: 0, i: el.ti ? el.ti[0] : 0 }),
  accept() {},
});

def('resistor', {
  name: 'Resistor', cat: 'Basics', key: 'r', prefix: 'R', terms: TWO, box: [-2, -0.6, 2, 0.6], labelOff: [0, -0.9],
  props: [{ key: 'r', label: 'Resistance', unit: 'Ω', def: 1000, min: 1e-6 }],
  label: (c) => fmtSI(c.props.r, 'Ω'),
  draw(g) { g.line(-2, 0, -1, 0, g.tc(0)); g.line(1, 0, 2, 0, g.tc(1)); resistorBody(g); },
  stamp(el, S) { S.G(el.n[0], el.n[1], 1 / el.c.props.r); },
  accept(el, S) { const i = (S.V(el.n[0]) - S.V(el.n[1])) / el.c.props.r; put2(el, i); },
  ...TWO_TERM,
});

/* How much of its resistance is before a potentiometer's wiper: as far as it is turned (linear); little at
   first and most at the end (log: 10% at the middle, as volume controls are); or the other way round (antilog). */
const TAPERS = ['linear', 'log', 'antilog'];
const potPart = (p) => { const x = Math.min(1, Math.max(0, +p.pos || 0)), lg = (u) => (81 ** u - 1) / 80; return p.taper === 'log' ? lg(x) : p.taper === 'antilog' ? 1 - lg(1 - x) : x; };
def('pot', {
  name: 'Potentiometer', cat: 'Basics', prefix: 'RV', terms: [[-2, 0], [2, 0], [0, -2]], box: [-2, -2, 2, 0.6], labelOff: [0, 0.9],
  desc: 'Scroll over it to turn the wiper.',
  props: [
    { key: 'r', label: 'Resistance', unit: 'Ω', def: 10000, min: 1e-3 },
    { key: 'pos', label: 'Wiper', type: 'range', def: 0.5, min: 0, max: 1, step: 0.01 },
    { key: 'taper', label: 'Taper', type: 'select', def: 'linear', options: TAPERS },
  ],
  label: (c) => `${fmtSI(c.props.r, 'Ω')} · ${Math.round(c.props.pos * 100)}%${c.props.taper === 'log' ? ' · log' : c.props.taper === 'antilog' ? ' · antilog' : ''}`,
  draw(g, c) {
    g.line(-2, 0, -1, 0, g.tc(0)); g.line(1, 0, 2, 0, g.tc(1));
    resistorBody(g);
    const x = -1 + 2 * c.props.pos;
    g.poly([[0, -2], [0, -1.3], [x, -1.3], [x, -0.75]], g.tc(2));
    arrowHead(g, x, -0.45, Math.PI / 2, g.fg, 0.32);
  },
  wheel(c, d) { c.props.pos = Math.min(1, Math.max(0, Math.round((c.props.pos - d * 0.02) * 100) / 100)); return true; },
  stamp(el, S) {
    const r = el.c.props.r, pos = potPart(el.c.props);
    S.G(el.n[0], el.n[2], 1 / Math.max(r * pos, 1e-3));
    S.G(el.n[2], el.n[1], 1 / Math.max(r * (1 - pos), 1e-3));
  },
  accept(el, S) {
    const r = el.c.props.r, pos = potPart(el.c.props);
    const v0 = S.V(el.n[0]), v1 = S.V(el.n[1]), v2 = S.V(el.n[2]);
    const i0 = (v0 - v2) / Math.max(r * pos, 1e-3), i1 = (v1 - v2) / Math.max(r * (1 - pos), 1e-3);
    el.ti = [i0, i1, -(i0 + i1)];
  },
  paths: () => [{ pts: [[-2, 0], [2, 0]], k: 0 }, { pts: [[0, -2], [0, -1.3]], k: 2 }],
  ...TWO_TERM,
  readout(el, S) { const r = +el.c.props.r, f = potPart(el.c.props); return [...TWO_TERM.readout.call(this, el, S), ['Left of the wiper', fmtSI(r * f, 'Ω')], ['Right of the wiper', fmtSI(r * (1 - f), 'Ω')]]; },
});

/* Two potentiometers on one shaft: what tunes a filter with two equal resistors. Each half is one of the above, all by itself but for its knob. */
def('dualpot', {
  name: 'Dual Potentiometer', cat: 'Basics', prefix: 'RV', terms: [[-5, 0], [-1, 0], [-3, -2], [1, 0], [5, 0], [3, -2]], box: [-5, -2, 5, 0.6], labelOff: [0, 0.9], termNames: ['A1', 'A2', 'AW', 'B1', 'B2', 'BW'],
  desc: 'Two equal potentiometers turned by one knob, as in stereo volume controls and tunable filters. Scroll over it to turn the wipers.',
  props: [
    { key: 'r', label: 'Resistance', unit: 'Ω', def: 10000, min: 1e-3 },
    { key: 'pos', label: 'Wiper', type: 'range', def: 0.5, min: 0, max: 1, step: 0.01 },
    { key: 'taper', label: 'Taper', type: 'select', def: 'linear', options: TAPERS },
  ],
  label: (c) => '2 × ' + TYPES.pot.label(c),
  draw(g, c) {
    const x = -1 + 2 * c.props.pos;
    [[-3, 0], [3, 3]].forEach(([m, k]) => {
      g.line(m - 2, 0, m - 1, 0, g.tc(k)); g.line(m + 1, 0, m + 2, 0, g.tc(k + 1));
      const col = g.sel ? g.fg : g.grad(m - 1, 0, m + 1, 0, k, k + 1);
      if (g.iec) g.poly([[m - 1, -0.38], [m + 1, -0.38], [m + 1, 0.38], [m - 1, 0.38]], col, true, g.bg);
      else g.poly([[m - 1, 0], ...range(6, (i) => [m - 1 + (i + 0.5) / 3, i % 2 ? 0.4 : -0.4]), [m + 1, 0]], col);
      g.poly([[m, -2], [m, -1.3], [m + x, -1.3], [m + x, -0.75]], g.tc(k + 2)); arrowHead(g, m + x, -0.45, Math.PI / 2, g.fg, 0.32);
    });
    for (let q = -1.9 + x; q < 2.8 + x; q += 0.7) g.line(q, -1, Math.min(q + 0.35, 2.9 + x), -1, g.muted);      // (the shaft)
  },
  wheel(c, d) { return TYPES.pot.wheel(c, d); },
  halves(el) { const r = +el.c.props.r, p = potPart(el.c.props); return [1 / Math.max(r * p, 1e-3), 1 / Math.max(r * (1 - p), 1e-3)]; },
  stamp(el, S) { const [a, b] = this.halves(el), n = el.n; for (const k of [0, 3]) { S.G(n[k], n[k + 2], a); S.G(n[k + 2], n[k + 1], b); } },
  accept(el, S) {
    const [a, b] = this.halves(el), n = el.n, t = el.ti = [0, 0, 0, 0, 0, 0];
    for (const k of [0, 3]) { t[k] = (S.V(n[k]) - S.V(n[k + 2])) * a; t[k + 1] = (S.V(n[k + 1]) - S.V(n[k + 2])) * b; t[k + 2] = -(t[k] + t[k + 1]); }
  },
  paths: () => [0, 3].flatMap((k) => { const m = k ? 3 : -3; return [{ pts: [[m - 2, 0], [m + 2, 0]], k }, { pts: [[m, -2], [m, -1.3]], k: k + 2 }]; }),
  measure: (el, S) => ({ v: S.V(el.n[0]) - S.V(el.n[1]), i: el.ti ? el.ti[0] : 0 }),
  readout(el) { const r = +el.c.props.r, f = potPart(el.c.props); return [['Left of the wiper', fmtSI(r * f, 'Ω')], ['Right of the wiper', fmtSI(r * (1 - f), 'Ω')]]; },
});

def('capacitor', {
  name: 'Capacitor', cat: 'Basics', key: 'c', prefix: 'C', terms: TWO, box: [-2, -1, 2, 1], labelOff: [0, -1.2],
  props: [{ key: 'c', label: 'Capacitance', unit: 'F', def: 1e-5, min: 1e-15 }],
  label: (c) => fmtSI(c.props.c, 'F'),
  draw(g) {
    g.line(-2, 0, -0.25, 0, g.tc(0)); g.line(0.25, 0, 2, 0, g.tc(1));
    g.line(-0.25, -0.9, -0.25, 0.9, g.sel ? g.fg : g.tc(0));
    g.line(0.25, -0.9, 0.25, 0.9, g.sel ? g.fg : g.tc(1));
  },
  init(el) { el.st.v = 0; el.st.i = 0; },
  /* For the frequency analysis: its admittance, jωC (c: the parts proportional to ω). */
  acStamp(el, c) { c.G(el.n[0], el.n[1], el.c.props.c); },
  stamp(el, S) {
    const C = el.c.props.c, st = el.st;
    let geq, ih;
    if (S.mode !== 'tran') { el.geq = 0; el.ih = 0; return; }       // (open at DC)
    if (S.trap) { geq = (2 * C) / S.dt; ih = -geq * st.v - st.i; }
    else { geq = C / S.dt; ih = -geq * st.v; }
    el.geq = geq; el.ih = ih;
    S.G(el.n[0], el.n[1], geq); S.Isrc(el.n[0], el.n[1], ih);
  },
  accept(el, S) {
    const v = S.V(el.n[0]) - S.V(el.n[1]);
    const i = el.geq * v + el.ih;
    el.st.v = v; el.st.i = i; put2(el, i);
  },
  ...TWO_TERM,
});

/* ---------- an insulator between two electrodes ----------
   Three currents (as a megohmmeter sees them): the plates charge, in a moment; the insulator polarizes, slower and slower, for minutes;
   and a little leaks. The second is a row of capacitors, each behind its own resistor, one for every ten times longer. So its
   resistance grows with time (polarization index: after 10 minutes over after 1), and with AC it has a loss factor and a permittivity that falls a little with
   frequency. rho: Ω·m after a minute; pi: polarization index; er, tan: at 100 kHz; sq: surface resistance, Ω per square. */
const INSULATORS = {
  glass: { name: 'Glass', rho: 2.8e11, pi: 1.24, er: 7.8, tan: 0.0097, sq: 1e10 }, pet: { name: 'Polyester', rho: 1e14, pi: 2.22, er: 3, tan: 0.0067, sq: 1e12 },
  fr4: { name: 'Circuit board (FR-4)', rho: 4.7e14, pi: 3, er: 4.8, tan: 0.0276, sq: 2.6e7 }, epoxy: { name: 'Epoxy resin', rho: 1.3e12, pi: 2, er: 6.7, tan: 0.0158, sq: 1e11 }, pi: { name: 'Polyimide', rho: 1e15, pi: 3, er: 3.4, tan: 0.004, sq: 3e7 },
  cer1: { name: 'Ceramic, type I', rho: 1e10, pi: 1.5, er: 85, tan: 0.0008, sq: 1e11 }, cer2: { name: 'Ceramic, type II', rho: 1e9, pi: 1.5, er: 2000, tan: 0.011, sq: 1e11 },
};
const INS_FAST = 9, INS_SLOW = 4;                    // branches: 1 ns … 0.1 s, and 1 … 1000 s
/** What a sample is made of: { g (leak), c, br: [[capacitance, time constant]…] }; a comb on its surface: only a leak. */
function insulatorOf(p) {
  const m = INSULATORS[p.mat] || INSULATORS.glass;
  if (p.how === 'comb') return { g: p.sq / m.sq, c: 0, br: [] };
  const A = p.area * 1e-4, d = p.d * 1e-3, g60 = A / (m.rho * d), g600 = g60 / m.pi, B = (g60 - g600) / (1 / 60 - 1 / 600), c = (8.854e-12 * m.er * A) / d;
  // (at 100 kHz the branches up to a microsecond count as capacitance too: 3.74 of them)
  return { g: Math.max(g600 - B / 600, g600 * 0.02), c: c * (1 - (3.74 * m.tan) / 0.682), br: [...Array.from({ length: INS_FAST }, (_, k) => [(m.tan * c) / 0.682, 10 ** (k - 9)]), ...Array.from({ length: INS_SLOW }, (_, k) => [B * Math.LN10, 10 ** k])] };
}
def('insulator', {
  name: 'Insulation sample', cat: 'Basics', prefix: 'IS', terms: TWO, box: [-2, -1, 2, 1], labelOff: [0, -1.3],
  desc: 'An insulator between two electrodes: its current falls for minutes, and with AC it has losses. Or a comb of tracks on its surface',
  props: [
    { key: 'mat', label: 'Material', type: 'select', options: Object.keys(INSULATORS), names: Object.fromEntries(Object.entries(INSULATORS).map(([k, m]) => [k, m.name])), def: 'glass' },
    { key: 'how', label: 'Electrodes', type: 'select', options: ['plate', 'comb'], names: { plate: 'Plates on both sides', comb: 'A comb on its surface' }, def: 'plate' },
    { key: 'd', label: 'Thickness', unit: 'mm', def: 1, min: 1e-3, max: 1000, when: (p) => p.how !== 'comb' }, { key: 'area', label: 'Electrode area', unit: 'cm²', def: 42.43, min: 1e-4, max: 1e6, when: (p) => p.how !== 'comb' },
    { key: 'sq', label: 'Squares in parallel', def: 130, min: 1e-3, max: 1e6, when: (p) => p.how === 'comb' },
  ],
  label: (c) => (INSULATORS[c.props.mat] || INSULATORS.glass).name.replace(/ \(.*/, ''), vsrc: INS_FAST + INS_SLOW,
  draw(g, c) {
    if (c.props.how === 'comb') { g.line(-2, 0, -1.1, 0, g.tc(0)); g.line(1.1, 0, 2, 0, g.tc(1)); g.line(-1.1, -0.8, -1.1, 0.8, g.tc(0)); g.line(1.1, -0.8, 1.1, 0.8, g.tc(1)); for (let i = 0; i < 5; i++) { const y = -0.8 + i * 0.4; i % 2 ? g.line(1.1, y, -0.7, y, g.tc(1)) : g.line(-1.1, y, 0.7, y, g.tc(0)); } return; }
    g.shape((x) => x.rect(-0.3, -0.75, 0.6, 1.5), g.fg, g.bg); for (const y of [-0.45, 0, 0.45]) g.line(-0.3, y + 0.2, 0.3, y - 0.2, g.muted || g.fg);
    g.line(-2, 0, -0.55, 0, g.tc(0)); g.line(0.55, 0, 2, 0, g.tc(1)); g.line(-0.55, -0.95, -0.55, 0.95, g.sel ? g.fg : g.tc(0)); g.line(0.55, -0.95, 0.55, 0.95, g.sel ? g.fg : g.tc(1));
  },
  init(el) { el.st.v = 0; el.st.w = new Array(INS_FAST + INS_SLOW).fill(0); },
  /* For the frequency analysis every branch keeps an unknown of its own (between its capacitor and its resistor); its row is divided by the
     branch's conductance, which is too small for the solver as it is. */
  acStamp(el, c) { const [a, b] = el.n, q = insulatorOf(el.c.props); c.G(a, b, q.c); q.br.forEach(([C, tau], k) => { const r = el.vrow + k; c.M(r, r, tau); c.M(r, a - 1, -tau); c.M(a - 1, r, -C); c.M(a - 1, a - 1, C); }); },
  stamp(el, S) {
    const [a, b] = el.n, q = insulatorOf(el.c.props), n = INS_FAST + INS_SLOW;
    S.G(a, b, q.g);
    for (let k = 0; k < n; k++) S.M(el.vrow + k, el.vrow + k, 1);
    if (S.mode === 'ac') q.br.forEach(([C, tau], k) => { const r = el.vrow + k, G = C / tau; S.M(r, b - 1, -1); S.M(b - 1, r, -G); S.M(b - 1, b - 1, G); });
    if (S.mode !== 'tran') return;
    let g = q.c / S.dt, ih = -g * el.st.v;
    q.br.forEach(([C, tau], k) => { const y = C / (tau + S.dt); g += y; ih -= y * el.st.w[k]; });
    S.G(a, b, g); S.Isrc(a, b, ih);
  },
  accept(el, S) {
    const v = S.V(el.n[0]) - S.V(el.n[1]), q = insulatorOf(el.c.props), st = el.st;
    let i = q.g * v;
    if (S.mode === 'tran') { i += (q.c * (v - st.v)) / S.dt; q.br.forEach(([C, tau], k) => { const y = (C * (v - st.w[k])) / (tau + S.dt); i += y; st.w[k] += (y * S.dt) / C; }); }
    st.v = v; put2(el, i);
  },
  ...TWO_TERM,
  readout(el, S) { const { v, i } = this.measure(el, S); return [['Voltage', fmtSI(v, 'V')], ['Current', fmtSI(i, 'A')], ['Resistance now', Math.abs(i) > 1e-18 ? fmtSI(Math.abs(v / i), 'Ω') : '—']]; },
});

def('inductor', {
  name: 'Inductor', cat: 'Basics', key: 'l', prefix: 'L', terms: TWO, box: [-2, -0.6, 2, 0.4], labelOff: [0, -0.9],
  props: [{ key: 'l', label: 'Inductance', unit: 'H', def: 1e-3, min: 1e-12 }],
  label: (c) => fmtSI(c.props.l, 'H'),
  draw(g) {
    g.line(-2, 0, -1.2, 0, g.tc(0)); g.line(1.2, 0, 2, 0, g.tc(1));
    const col = g.sel ? g.fg : g.grad(-1.2, 0, 1.2, 0, 0, 1);
    g.shape((x) => { for (let i = 0; i < 4; i++) { x.moveTo(-1.2 + i * 0.6, 0); x.arc(-0.9 + i * 0.6, 0, 0.3, Math.PI, 0); } }, col);
  },
  init(el) { el.st.v = 0; el.st.i = 0; },
  /* For the frequency analysis: 1/(jωL) (l: the parts proportional to 1/ω). */
  acStamp(el, c, l) { l.G(el.n[0], el.n[1], 1 / el.c.props.l); },
  stamp(el, S) {
    const L = el.c.props.l, st = el.st;
    let geq, ih;
    if (S.mode !== 'tran') { el.geq = S.mode === 'dc' ? 1e6 : 0; el.ih = 0; if (S.mode === 'dc') S.G(el.n[0], el.n[1], 1e6); return; }   // (a short at DC)
    if (S.trap) { geq = S.dt / (2 * L); ih = st.i + geq * st.v; }
    else { geq = S.dt / L; ih = st.i; }
    el.geq = geq; el.ih = ih;
    S.G(el.n[0], el.n[1], geq); S.Isrc(el.n[0], el.n[1], ih);
  },
  accept(el, S) {
    const v = S.V(el.n[0]) - S.V(el.n[1]);
    const i = el.geq * v + el.ih;
    el.st.v = v; el.st.i = i; put2(el, i);
  },
  ...TWO_TERM,
});

def('transformer', {
  name: 'Transformer', cat: 'Basics', prefix: 'T', terms: [[-2, -2], [-2, 2], [2, -2], [2, 2]], box: [-2, -2, 2, 2], labelOff: [0, -2.3],
  props: [
    { key: 'l', label: 'Primary inductance', unit: 'H', def: 1, min: 1e-9 },
    { key: 'ratio', label: 'Turns ratio (sec/pri)', def: 1, min: 1e-3 },
    { key: 'k', label: 'Coupling', type: 'range', def: 0.999, min: 0.5, max: 0.9999, step: 0.0001 },
  ],
  label: (c) => `1 : ${+c.props.ratio.toPrecision(3)}`,
  draw(g) {
    const f = g.fg;
    g.poly([[-2, -2], [-0.6, -2], [-0.6, -1.2]], g.tc(0));
    g.poly([[-2, 2], [-0.6, 2], [-0.6, 1.2]], g.tc(1));
    g.poly([[2, -2], [0.6, -2], [0.6, -1.2]], g.tc(2));
    g.poly([[2, 2], [0.6, 2], [0.6, 1.2]], g.tc(3));
    const p = g.sel ? f : g.grad(0, -1.2, 0, 1.2, 0, 1);
    const s = g.sel ? f : g.grad(0, -1.2, 0, 1.2, 2, 3);
    g.shape((x) => { for (let i = 0; i < 4; i++) { const y = -1.2 + i * 0.6; x.moveTo(-0.6, y); x.arc(-0.6, y + 0.3, 0.3, -Math.PI / 2, Math.PI / 2); } }, p);
    g.shape((x) => { for (let i = 0; i < 4; i++) { const y = -1.2 + i * 0.6; x.moveTo(0.6, y); x.arc(0.6, y + 0.3, 0.3, -Math.PI / 2, Math.PI / 2, true); } }, s);
    g.line(-0.1, -1.3, -0.1, 1.3, f); g.line(0.1, -1.3, 0.1, 1.3, f);
    g.circle(-1.05, -1.35, 0.12, f, f); g.circle(1.05, -1.35, 0.12, f, f);
  },
  init(el) { Object.assign(el.st, { i1: 0, i2: 0, v1: 0, v2: 0 }); },
  /* For the frequency analysis: the windings' admittance, Γ/(jω), Γ the inverse of the inductance matrix. */
  acStamp(el, c, lg) {
    const { l, ratio, k } = el.c.props;
    const L1 = l, L2 = l * ratio * ratio, M = k * Math.sqrt(L1 * L2), det = L1 * L2 - M * M;
    const [p1, p2, s1, s2] = el.n;
    lg.G(p1, p2, L2 / det); lg.G(s1, s2, L1 / det);
    lg.VCCS(p1, p2, s1, s2, -M / det); lg.VCCS(s1, s2, p1, p2, -M / det);
  },
  stamp(el, S) {
    if (S.mode !== 'tran') {                                        // (each winding a short at DC, nothing passed across)
      const g = S.mode === 'dc' ? 1e6 : 0;
      el.m = { g11: g, g12: 0, g22: g, ih1: 0, ih2: 0 };
      if (g) { S.G(el.n[0], el.n[1], g); S.G(el.n[2], el.n[3], g); }
      return;
    }
    const { l, ratio, k } = el.c.props;
    const L1 = l, L2 = l * ratio * ratio, M = k * Math.sqrt(L1 * L2);
    const det = L1 * L2 - M * M;
    const f = S.trap ? S.dt / 2 : S.dt;
    const g11 = (f * L2) / det, g12 = (-f * M) / det, g22 = (f * L1) / det;
    const st = el.st;
    const ih1 = st.i1 + (S.trap ? g11 * st.v1 + g12 * st.v2 : 0);
    const ih2 = st.i2 + (S.trap ? g12 * st.v1 + g22 * st.v2 : 0);
    el.m = { g11, g12, g22, ih1, ih2 };
    const [p1, p2, s1, s2] = el.n;
    S.G(p1, p2, g11); S.G(s1, s2, g22);
    S.VCCS(p1, p2, s1, s2, g12); S.VCCS(s1, s2, p1, p2, g12);
    S.Isrc(p1, p2, ih1); S.Isrc(s1, s2, ih2);
  },
  accept(el, S) {
    const [p1, p2, s1, s2] = el.n;
    const v1 = S.V(p1) - S.V(p2), v2 = S.V(s1) - S.V(s2);
    const m = el.m;
    const i1 = m.g11 * v1 + m.g12 * v2 + m.ih1, i2 = m.g12 * v1 + m.g22 * v2 + m.ih2;
    Object.assign(el.st, { i1, i2, v1, v2 });
    el.ti = [i1, -i1, i2, -i2];
  },
  paths: () => [
    { pts: [[-2, -2], [-0.6, -2], [-0.6, 2], [-2, 2]], k: 0 },
    { pts: [[2, -2], [0.6, -2], [0.6, 2], [2, 2]], k: 2 },
  ],
  measure(el, S) { return { v: S.V(el.n[2]) - S.V(el.n[3]), i: el.ti ? el.ti[2] : 0 }; },
  readout(el, S) {
    const v1 = S.V(el.n[0]) - S.V(el.n[1]), v2 = S.V(el.n[2]) - S.V(el.n[3]);
    const t = el.ti || [0, 0, 0, 0];
    return [['Primary V', fmtSI(v1, 'V')], ['Primary I', fmtSI(t[0], 'A')], ['Secondary V', fmtSI(v2, 'V')], ['Secondary I', fmtSI(t[2], 'A')]];
  },
});

def('lamp', {
  name: 'Lamp', cat: 'Basics', prefix: 'LA', terms: TWO, box: [-2, -1, 2, 1], labelOff: [0, -1.2],
  props: [
    { key: 'v', label: 'Rated voltage', unit: 'V', def: 12, min: 1e-3 },
    { key: 'p', label: 'Rated power', unit: 'W', def: 5, min: 1e-6 },
  ],
  label: (c) => `${fmtSI(c.props.v, 'V')} ${fmtSI(c.props.p, 'W')}`,
  light: (el, S) => (el.ti ? Math.min(1, Math.abs((S.V(el.n[0]) - S.V(el.n[1])) * el.ti[0]) / el.c.props.p) : 0),
  draw(g, c, el, S) {
    g.line(-2, 0, -0.9, 0, g.tc(0)); g.line(0.9, 0, 2, 0, g.tc(1));
    const b = el && S ? seen(el) : 0;
    if (b > 0.01) g.glow(0, 0, 0.9 + 1.4 * b, `255,196,64`, b);
    g.circle(0, 0, 0.9, g.fg, b > 0.01 ? `rgba(255,204,80,${0.25 + 0.75 * b})` : g.bg);
    const d = 0.62;
    g.line(-d, -d, d, d, g.fg); g.line(-d, d, d, -d, g.fg);
  },
  stamp(el, S) { const { v, p } = el.c.props; S.G(el.n[0], el.n[1], p / (v * v)); },
  accept(el, S) { const { v, p } = el.c.props; const i = ((S.V(el.n[0]) - S.V(el.n[1])) * p) / (v * v); put2(el, i); },
  ...TWO_TERM,
});

/* ---------- Sources ---------- */

def('dc', {
  name: 'DC Voltage', cat: 'Sources', key: 'v', prefix: 'V', terms: VERT, box: [-1, -2, 1, 2], labelOff: [1.3, 0], vsrc: 1, autoGround: 1,
  desc: 'Ideal voltage source. Top terminal is positive.',
  props: [{ key: 'v', label: 'Voltage', unit: 'V', def: 5 }],
  label: (c) => fmtSI(c.props.v, 'V'),
  draw(g) {
    sourceCircle(g);
    plus(g, 0, -0.45, 0.24, g.fg); minus(g, 0, 0.5, 0.24, g.fg);
  },
  stamp(el, S) { S.VS(el.vrow, el.n[0], el.n[1], el.c.props.v); },
  accept(el, S) { const i = S.I(el.vrow); put2(el, i); },
  ...TWO_TERM,
});

def('ac', {
  name: 'Function Generator', cat: 'Sources', key: 'a', prefix: 'V', terms: VERT, box: [-1, -2, 1, 2], labelOff: [1.3, 0], vsrc: 1, autoGround: 1,
  desc: 'Sine, square, triangle, sawtooth or pulse voltage source.',
  props: [
    { key: 'wave', label: 'Waveform', type: 'select', def: 'sine', options: ['sine', 'square', 'triangle', 'sawtooth', 'pulse'] },
    { key: 'amp', label: 'Amplitude', unit: 'V', def: 5 },
    { key: 'f', label: 'Frequency', unit: 'Hz', def: 50, min: 1e-6 },
    { key: 'offset', label: 'DC offset', unit: 'V', def: 0 },
    { key: 'phase', label: 'Phase', unit: '°', def: 0 },
    { key: 'duty', label: 'Duty cycle', type: 'range', def: 0.5, min: 0.01, max: 0.99, step: 0.01, when: (p) => p.wave === 'square' || p.wave === 'pulse' },
  ],
  label: (c) => `${fmtSI(c.props.amp, 'V')} ${fmtSI(c.props.f, 'Hz')}`,
  draw(g, c) {
    sourceCircle(g);
    const f = g.fg, w = c.props.wave;
    const pts = [];
    for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push([-0.6 + 1.2 * t, -0.42 * wave(w === 'pulse' ? 'square' : w, t, 1, 0, c.props.duty ?? 0.5)]); }
    g.poly(pts, f);
  },
  value(c, t) { const p = c.props; return p.offset + p.amp * wave(p.wave, t, p.f, p.phase, p.duty ?? 0.5); },
  stamp(el, S) { S.VS(el.vrow, el.n[0], el.n[1], S.mode === 'tran' ? this.value(el.c, S.t) : el.c.props.offset + S.acx); },
  accept(el, S) { const i = S.I(el.vrow); put2(el, i); },
  acSource: true,
  ...TWO_TERM,
});

def('iac', {
  name: 'AC Current Source', cat: 'Sources', prefix: 'I', terms: VERT, box: [-1, -2, 1, 2], labelOff: [1.3, 0],
  desc: 'Sine, square, triangle, sawtooth or pulse current source: while its current is positive, it comes out of the top terminal.',
  props: [
    { key: 'wave', label: 'Waveform', type: 'select', def: 'sine', options: ['sine', 'square', 'triangle', 'sawtooth', 'pulse'] },
    { key: 'amp', label: 'Amplitude', unit: 'A', def: 0.01 },
    { key: 'f', label: 'Frequency', unit: 'Hz', def: 50, min: 1e-6 },
    { key: 'offset', label: 'DC offset', unit: 'A', def: 0 },
    { key: 'phase', label: 'Phase', unit: '°', def: 0 },
    { key: 'duty', label: 'Duty cycle', type: 'range', def: 0.5, min: 0.01, max: 0.99, step: 0.01, when: (p) => p.wave === 'square' || p.wave === 'pulse' },
  ],
  label: (c) => `${fmtSI(c.props.amp, 'A')} ${fmtSI(c.props.f, 'Hz')}`,
  draw(g, c) {
    sourceCircle(g);
    const w = c.props.wave, pts = [];
    for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push([-0.68 + 0.8 * t, -0.34 * wave(w === 'pulse' ? 'square' : w, t, 1, 0, c.props.duty ?? 0.5)]); }
    g.poly(pts, g.fg);
    g.line(0.48, 0.5, 0.48, -0.2, g.fg);
    arrowHead(g, 0.48, -0.55, -Math.PI / 2, g.fg, 0.32);
  },
  /** the current out of its first terminal (as the function generator's voltage) */
  now(el, S) { return S.mode === 'tran' ? TYPES.ac.value(el.c, S.t) : +el.c.props.offset + S.acx; },
  stamp(el, S) { S.Isrc(el.n[1], el.n[0], this.now(el, S)); },
  accept(el, S) { const i = this.now(el, S); el.ti = [-i, i]; },
  acSource: true,
  ...TWO_TERM,
});

def('isrc', {
  name: 'Current Source', cat: 'Sources', key: 'i', prefix: 'I', terms: VERT, box: [-1, -2, 1, 2], labelOff: [1.3, 0],
  desc: 'Pushes current out of the top terminal.',
  props: [{ key: 'i', label: 'Current', unit: 'A', def: 0.01 }],
  label: (c) => fmtSI(c.props.i, 'A'),
  draw(g) {
    sourceCircle(g);
    g.line(0, 0.55, 0, -0.3, g.fg);
    arrowHead(g, 0, -0.6, -Math.PI / 2, g.fg, 0.38);
  },
  stamp(el, S) { S.Isrc(el.n[1], el.n[0], el.c.props.i); },
  accept(el) { const i = el.c.props.i; el.ti = [-i, i]; },
  ...TWO_TERM,
});

def('rail', {
  name: 'Voltage Rail', cat: 'Sources', prefix: 'V', terms: [[0, 0]], box: [-0.6, -1.8, 0.6, 0], labelOff: [0, -2], vsrc: 1,
  desc: 'Fixed voltage with respect to ground.',
  props: [{ key: 'v', label: 'Voltage', unit: 'V', def: 5 }],
  label: (c) => (c.props.v > 0 ? '+' : '') + fmtSI(c.props.v, 'V'),
  draw(g) {
    g.line(0, 0, 0, -1, g.tc(0));
    g.circle(0, -1.3, 0.3, g.sel ? g.fg : g.tc(0), g.bg);
  },
  stamp(el, S) { S.VS(el.vrow, el.n[0], 0, el.c.props.v); },
  accept(el, S) { el.ti = [S.I(el.vrow)]; },
  paths: () => [{ pts: [[0, 0], [0, -1]], k: 0 }],
  measure: (el, S) => ({ v: S.V(el.n[0]), i: el.ti ? -el.ti[0] : 0 }),
  readout(el, S) { const m = this.measure(el, S); return [['Voltage', fmtSI(m.v, 'V')], ['Current out', fmtSI(m.i, 'A')], ['Power', fmtSI(Math.abs(m.v * m.i), 'W')]]; },
});

/* ---------- Switches ---------- */

def('switch', {
  name: 'Switch', cat: 'Switches', key: 's', prefix: 'S', terms: TWO, box: [-2, -1, 2, 0.4], labelOff: [0, 0.8], interactive: true,
  desc: 'Click to toggle.',
  props: [{ key: 'closed', label: 'Closed', type: 'bool', def: false }],
  label: (c) => (c.props.closed ? 'on' : 'off'),
  draw(g, c) {
    const f = g.fg;
    g.line(-2, 0, -1, 0, g.tc(0)); g.line(1, 0, 2, 0, g.tc(1));
    g.circle(-1, 0, 0.14, f, f); g.circle(1, 0, 0.14, f, g.bg);
    if (c.props.closed) g.line(-1, 0, 1, 0, g.sel ? f : g.tc(0));
    else g.line(-1, 0, 0.85, -0.85, f);
  },
  interact(c, phase) { if (phase === 'click') { c.props.closed = !c.props.closed; return true; } return false; },
  stamp(el, S) { if (el.c.props.closed) S.G(el.n[0], el.n[1], GON); },
  accept(el, S) { const i = el.c.props.closed ? (S.V(el.n[0]) - S.V(el.n[1])) * GON : 0; put2(el, i); },
  ...TWO_TERM,
});

/* A push button: closed (or, normally closed, open) while held. Held for its latch time, it stays
   down when let go, until it is pressed again (0: never). */
const latchOf = (c) => (Number.isFinite(+c.props.latch) ? Math.max(0, +c.props.latch) : 2);
const latching = (c) => !c._latched && c._pressed && latchOf(c) > 0 && performance.now() - (c._t0 || 0) >= latchOf(c) * 1000;
function pushButton(nc) {
  return {
    name: nc ? 'Push Button (NC)' : 'Push Button', cat: 'Switches', prefix: 'S', terms: TWO, box: nc ? [-2, -1.05, 2, 0.75] : [-2, -1.3, 2, 0.4], labelOff: [0, nc ? 0.95 : 0.8], interactive: true,
    desc: nc ? 'Opens while held down. Held long enough, it stays down.' : 'Closed while held down. Held long enough, it stays down.',
    props: [
      { key: 'nc', label: 'Normally closed', type: 'bool', def: nc },
      { key: 'latch', label: 'Stays down after', unit: 's', def: 2, min: 0 },
    ],
    label: (c) => (c._latched ? 'held' : ''),
    draw(g, c) {
      const f = g.fg, on = !!c._pressed !== !!c.props.nc;
      g.line(-2, 0, -0.86, 0, g.tc(0)); g.line(0.86, 0, 2, 0, g.tc(1));
      if (c.props.nc) {
        // Normally closed: the bar rests against the contacts from below; pressed, it drops away from them.
        const y = c._pressed ? 0.6 : 0.17;
        g.line(-1.15, y, 1.15, y, on && !g.sel ? g.tc(0) : f);
        g.circle(-1, 0, 0.14, f, g.bg); g.circle(1, 0, 0.14, f, g.bg);
        g.line(0, y, 0, y - 0.8, f);
        g.line(-0.4, y - 0.8, 0.4, y - 0.8, f);
        if (c._latched || latching(c)) g.circle(0, y - 1.1, 0.14, f, g.on);
        return;
      }
      g.circle(-1, 0, 0.14, f, f); g.circle(1, 0, 0.14, f, f);
      const y = on ? -0.2 : -0.65;
      g.line(-1.15, y, 1.15, y, on && !g.sel ? g.tc(0) : f);
      g.line(0, y, 0, y - 0.6, f);
      g.line(-0.4, y - 0.6, 0.4, y - 0.6, f);
      if (c._latched || latching(c)) g.circle(0, y - 0.95, 0.16, f, g.on);
    },
    interact(c, phase) {
      if (phase === 'down') { c._was = !!c._latched; c._pressed = true; c._t0 = performance.now(); return true; }
      if (phase === 'up') {
        if (!c._was && latchOf(c) > 0 && performance.now() - (c._t0 || 0) >= latchOf(c) * 1000) c._latched = true;
        else { c._pressed = false; c._latched = false; }
        return true;
      }
      return false;
    },
    stamp(el, S) { if (!!el.c._pressed !== !!el.c.props.nc) S.G(el.n[0], el.n[1], GON); },
    accept(el, S) { const i = !!el.c._pressed !== !!el.c.props.nc ? (S.V(el.n[0]) - S.V(el.n[1])) * GON : 0; put2(el, i); },
    ...TWO_TERM,
  };
}
def('button', pushButton(false));
def('button_nc', pushButton(true));

def('spdt', {
  name: 'Changeover Switch', cat: 'Switches', prefix: 'S', terms: [[-2, 0], [2, -1], [2, 1]], box: [-2, -1.4, 2, 1.4], labelOff: [-0.5, 1.3], interactive: true,
  desc: 'SPDT. Click to flip between the two outputs.',
  props: [{ key: 'pos', label: 'Position', type: 'select', def: 'A', options: ['A', 'B'] }],
  label: (c) => c.props.pos,
  draw(g, c) {
    const f = g.fg;
    g.line(-2, 0, -1, 0, g.tc(0)); g.line(1, -1, 2, -1, g.tc(1)); g.line(1, 1, 2, 1, g.tc(2));
    g.circle(-1, 0, 0.14, f, f); g.circle(1, -1, 0.14, f, g.bg); g.circle(1, 1, 0.14, f, g.bg);
    const b = c.props.pos === 'B';
    g.line(-1, 0, 0.95, b ? 0.85 : -0.85, g.sel ? f : g.tc(0));
  },
  interact(c, phase) { if (phase === 'click') { c.props.pos = c.props.pos === 'A' ? 'B' : 'A'; return true; } return false; },
  stamp(el, S) { S.G(el.n[0], el.c.props.pos === 'B' ? el.n[2] : el.n[1], GON); },
  accept(el, S) {
    const b = el.c.props.pos === 'B';
    const i = (S.V(el.n[0]) - S.V(b ? el.n[2] : el.n[1])) * GON;
    el.ti = b ? [i, 0, -i] : [i, -i, 0];
  },
  paths: (c) => [{ pts: c.props.pos === 'B' ? [[-2, 0], [-1, 0], [1, 1], [2, 1]] : [[-2, 0], [-1, 0], [1, -1], [2, -1]], k: 0 }],
  measure(el, S) { return { v: S.V(el.n[0]), i: el.ti ? el.ti[0] : 0 }; },
  readout(el, S) { return [['Position', el.c.props.pos], ['Current', fmtSI(el.ti ? el.ti[0] : 0, 'A')]]; },
});

/* ---------- Semiconductors ---------- */

def('diode', {
  name: 'Diode', cat: 'Semiconductors', key: 'd', prefix: 'D', terms: TWO, box: [-2, -0.8, 2, 0.8], labelOff: [0, -1], nonlinear: true,
  desc: 'Silicon junction diode (Shockley model).',
  spice: ['D'],
  props: [
    { key: 'is', label: 'Saturation current', unit: 'A', def: 1e-14, min: 1e-20, more: true },
    { key: 'n', label: 'Ideality factor', def: 1, min: 0.5, more: true },
    { key: 'cj', label: 'Junction capacitance', unit: 'F', def: 4e-12, min: 0, more: true },
    { key: 'tt', label: 'Transit time', unit: 's', def: 0, min: 0, more: true },
    ...['rs', 'bv', 'vj', 'm', 'model'].map((key) => ({ key, hidden: true, label: key })),
  ],
  label: (c) => c.props.model || '',
  draw(g) { diodeSymbol(g); g.line(0.6, -0.7, 0.6, 0.7, g.fg); },
  init(el) { el.st.vd = 0; chargeInit(el.st, 1); },
  rs: (c) => (Number.isFinite(c.props.rs) ? c.props.rs : DIODE_RS),
  vb: (p) => breakAt(p.bv || 0, 1e-3, p.is, p.n * VT),
  of(c) { const p = c.props, d = TYPES.diode; return { Is: p.is, nVt: p.n * VT, vz: d.vb(p), rs: d.rs(c), cj: p.cj ?? 0, vj: p.vj, m: p.m, tt: p.tt }; },
  stamp(el, S) {
    const p = el.c.props, st = el.st;
    diodeStamp(el, S, this.of);
    if (S.mode !== 'tran' || !(p.cj > 0 || p.tt > 0)) return;
    const v = st.vd, M = junctionOf(el, v, this.of);
    chargeI(st, S, 0, M.q, M.c);
    S.G(el.n[0], el.n[1], CG); S.Isrc(el.n[0], el.n[1], CI - CG * v);
  },
  acStamp(el, c) { c.G(el.n[0], el.n[1], junctionOf(el, el.st.vd, this.of).c); },
  accept(el, S) {
    const v = S.V(el.n[0]) - S.V(el.n[1]), M = junctionOf(el, v, this.of);
    let i = M.rs ? M.i : diodeI(v, M.Is, M.nVt, M.vz, 0);
    if (S.mode === 'tran') i += chargeTake(el.st, S, 0, M.q);
    put2(el, i);
    const st = el.st, a = Math.abs(i); st.avg = S.mode === 'tran' && Number.isFinite(st.avg) ? st.avg + (a - st.avg) * (1 - Math.exp(-S.dt / DIODE_WARM)) : S.mode === 'tran' ? 0 : a;
  },
  over: (el) => el.st.avg > DIODE_IMAX || Math.abs(el.ti?.[0] || 0) > DIODE_SURGE,
  ...TWO_TERM,
});

def('zener', {
  name: 'Zener Diode', cat: 'Semiconductors', prefix: 'D', terms: TWO, box: [-2, -0.9, 2, 0.9], labelOff: [0, -1.1], nonlinear: true,
  props: [{ key: 'vz', label: 'Zener voltage @5 mA', unit: 'V', def: 5.6, min: 0.5 }],
  label: (c) => fmtSI(c.props.vz, 'V'),
  draw(g) { diodeSymbol(g); g.poly([[0.32, -0.88], [0.6, -0.7], [0.6, 0.7], [0.88, 0.88]], g.fg); },
  init(el) { el.st.vd = 0; },
  of: (c) => ({ Is: 1e-14, nVt: VT, vz: zenerV(c), rs: DIODE_RS }),
  stamp(el, S) { diodeStamp(el, S, this.of); },
  accept(el, S) { const i = junctionOf(el, S.V(el.n[0]) - S.V(el.n[1]), this.of).i; put2(el, i); el.st.p = Math.abs(i * (S.V(el.n[0]) - S.V(el.n[1]))); },
  over: (el) => (el.st.p || 0) > ZENER_PMAX,
  ...TWO_TERM,
});

/* What diodes and LEDs have in series inside them, and what burns them out (marked while running):
   an LED over 30 mA (each one, in an RGB LED, a display or a matrix), a diode over 1 A, a zener
   over 1 W. An LED's Vf is its whole voltage at 10 mA, rs included. */
const DIODE_RS = 0.05, LED_RS = 10, LED_IMAX = 0.03, DIODE_IMAX = 1, DIODE_SURGE = 30, DIODE_WARM = 50e-3, ZENER_PMAX = 1;          // (a diode's rating is for its average current: 1 A, and 30 A for a moment, as a 1N4007's)
const ledIs = (vf) => 0.01 / Math.exp((Math.max(vf - 0.01 * LED_RS, 0.2)) / (2 * VT));
/* How bright a light looks: the simulator averages what each part gives off (its light(), one number or
   one for each of its LEDs) over what the eye blurs together (st.lum, js/sim.js), so an LED driven with
   PWM shines steadily instead of flashing with the screen. */
const seen = (el, j) => { const l = el?.st?.lum; return (j === undefined ? l : l?.[j]) || 0; };
/* An LED's, as the eye takes it: at 10 mA it is nearly as bright as it gets, and half the light looks like more than half. */
const ledLook = (l) => { const x = 2 * (l || 0); return x <= 1 ? 0.92 * x ** 0.6 : 0.92 + 0.08 * Math.min(1, x - 1); };
const ledSeen = (el, j) => ledLook(seen(el, j));
const LED_COLORS = { red: '255,59,48', orange: '255,149,0', yellow: '255,214,10', green: '52,199,89', blue: '10,132,255', white: '255,255,255', purple: '191,90,242' };
def('led', {
  name: 'LED', cat: 'Semiconductors', key: 'e', prefix: 'D', terms: TWO, box: [-2, -1.5, 2, 0.8], labelOff: [0, 1], nonlinear: true,
  desc: 'Light-emitting diode. Glows with current (full brightness at 20 mA).',
  props: [
    { key: 'color', label: 'Color', type: 'select', def: 'red', options: Object.keys(LED_COLORS) },
    { key: 'vf', label: 'Forward voltage @10 mA', unit: 'V', def: 2, min: 0.5 },
  ],
  label: (c) => fmtSI(c.props.vf, 'V'),
  light: (el) => Math.min(1, Math.max(0, el.ti?.[0] || 0) / 0.02),
  draw(g, c, el) {
    const rgb = LED_COLORS[c.props.color] || LED_COLORS.red;
    const b = ledSeen(el);
    if (b > 0.02) g.glow(0, 0, 0.9 + 2.1 * b, rgb, b);
    diodeSymbol(g, b > 0.02 ? `rgba(${rgb},${b})` : g.bg);
    g.line(0.6, -0.7, 0.6, 0.7, g.fg);
    const ac = b > 0.25 ? `rgb(${rgb})` : g.fg;
    for (const dx of [-0.15, 0.45]) {
      g.line(dx, -0.8, dx + 0.45, -1.3, ac);
      arrowHead(g, dx + 0.55, -1.42, -Math.PI / 4, ac, 0.25);
    }
  },
  paths: () => [{ pts: [[-2, 0], [-0.6, 0]], k: 0 }, { pts: [[2, 0], [0.6, 0]], k: 1 }],          // (dots on its leads only: they would hide how bright it is)
  of: (c) => ({ Is: ledIs(+c.props.vf), nVt: 2 * VT, vz: 0, rs: LED_RS }),
  init(el) { el.st.vd = 0; },
  stamp(el, S) { diodeStamp(el, S, this.of); },
  /** After a pass: was the straight line it was taken for right where it ended up (to a microvolt)? (See newton, js/sim.js.) */
  right(el, S) { const st = el.st, v = S.V(el.n[0]) - S.V(el.n[1]); return Math.abs(junctionOf(el, v, this.of).i + 1e-12 * v - st.ip - 1e-12 * st.vd - st.gp * (v - st.vd)) <= 1e-13 + 1e-6 * st.gp; },
  accept(el, S) { put2(el, junctionOf(el, S.V(el.n[0]) - S.V(el.n[1]), this.of).i); },
  over: (el) => (el.ti?.[0] || 0) > LED_IMAX,
  ...TWO_TERM,
});

function bjt(pnp) {
  return {
    name: pnp ? 'PNP Transistor' : 'NPN Transistor', cat: 'Semiconductors', prefix: 'Q', key: pnp ? undefined : 'q',
    terms: [[-2, 0], [1, -2], [1, 2]], box: [-2, -2, 1.6, 2], labelOff: [1.8, 0], nonlinear: true,
    desc: 'Bipolar junction transistor (Gummel–Poon, as in SPICE). Terminals: base (left), collector, emitter.',
    termNames: ['B', 'C', 'E'],
    spice: ['NPN', 'PNP'],
    props: [
      { key: 'beta', label: 'β (hFE)', def: 100, min: 1, more: true },
      { key: 'is', label: 'Saturation current', unit: 'A', def: 1e-14, min: 1e-20, more: true },
      { key: 'vaf', label: 'Early voltage', unit: 'V', def: 100, min: 0, more: true },
      { key: 'cje', label: 'B–E capacitance', unit: 'F', def: 5e-12, min: 0, more: true },
      { key: 'cjc', label: 'B–C capacitance', unit: 'F', def: 4e-12, min: 0, more: true },
      { key: 'tf', label: 'Transit time', unit: 's', def: 3e-10, min: 0, more: true },
      // the rest of a SPICE model, there only when one was read in (js/spice.js)
      ...['nf', 'nr', 'br', 'ise', 'ne', 'isc', 'nc', 'var', 'ikf', 'ikr', 'rb', 'rc', 're', 'vje', 'mje', 'vjc', 'mjc', 'tr', 'model'].map((key) => ({ key, hidden: true, label: key })),
    ],
    label: (c) => c.props.model || `β ${+(+c.props.beta).toPrecision(4)}`,
    draw(g) {
      const f = g.fg;
      g.circle(0.25, 0, 1.35, f, g.bg);
      g.line(-2, 0, -0.4, 0, g.tc(0));
      g.line(-0.4, -0.8, -0.4, 0.8, f, 1.5);
      g.poly([[-0.4, -0.35], [1, -1.1], [1, -2]], g.tc(1));
      g.poly([[-0.4, 0.35], [1, 1.1], [1, 2]], g.tc(2));
      const a = Math.atan2(0.75, 1.4);
      if (pnp) arrowHead(g, -0.25, 0.43, a + Math.PI, f);
      else arrowHead(g, 0.85, 1.02, a, f);
    },
    paths: () => [
      { pts: [[-2, 0], [-0.4, 0]], k: 0 },
      { pts: [[1, -2], [1, -1.1], [-0.4, -0.35]], k: 1 },
      { pts: [[1, 2], [1, 1.1], [-0.4, 0.35]], k: 2 },
    ],
    /* The resistances of its leads, where it has any, each put a node inside it (a row of its own). */
    vsrc: (c) => (c.props.rb > 0 ? 1 : 0) + (c.props.rc > 0 ? 1 : 0) + (c.props.re > 0 ? 1 : 0),
    inner(el) {
      const p = el.c.props, n = el.n;
      let r = el.vrow + 1;                                       // (a node's number is its row + 1)
      return [p.rb > 0 ? r++ : n[0], p.rc > 0 ? r++ : n[1], p.re > 0 ? r++ : n[2]];
    },
    init(el) { el.st.vbe = 0; el.st.vbc = 0; chargeInit(el.st, 2); },
    /* The currents into the collector and the base, and their slopes by V_BE (f) and V_BC (r). */
    model(p, vbe, vbc) {
      const Is = p.is, vf = (p.nf || 1) * VT, vr = (p.nr || 1) * VT, BF = p.beta, BR = p.br || 1;
      const ef = Is * exp(vbe / vf), er = Is * exp(vbc / vr), If = ef - Is, Ir = er - Is, gf = ef / vf + 1e-12, gr = er / vr + 1e-12;
      // the Early effect (q1) and high-level injection (q2)
      const ia = p.vaf > 0 ? 1 / p.vaf : 0, ib = p.var > 0 ? 1 / p.var : 0, kf = p.ikf > 0 ? 1 / p.ikf : 0, kr = p.ikr > 0 ? 1 / p.ikr : 0;
      const d = 1 - vbc * ia - vbe * ib, soft = d > 0.05, q1 = soft ? 1 / d : 20, q1f = soft ? q1 * q1 * ib : 0, q1r = soft ? q1 * q1 * ia : 0;
      const s = Math.sqrt(1 + 4 * Math.max(0, If * kf + Ir * kr)), h = (1 + s) / 2, qb = q1 * h;
      const qf = q1f * h + (q1 * gf * kf) / s, qr = q1r * h + (q1 * gr * kr) / s, It = (If - Ir) / qb;
      let Ib = If / BF + Ir / BR, bf = gf / BF, br = gr / BR, Ic = It - Ir / BR, cf = (gf - It * qf) / qb, cr = (-gr - It * qr) / qb - gr / BR;
      if (p.ise > 0) { const v = (p.ne || 1.5) * VT, e = p.ise * exp(vbe / v); Ib += e - p.ise; bf += e / v; }        // (leakage: β falls at small currents)
      if (p.isc > 0) { const v = (p.nc || 2) * VT, e = p.isc * exp(vbc / v), g = e / v; Ib += e - p.isc; br += g; Ic -= e - p.isc; cr -= g; }
      return { Ic, Ib, cf, cr, bf, br, If, Ir, gf, gr };
    },
    /** The charges of its two junctions: [q, c] each. */
    charges(p, vbe, vbc, m) {
      depletion(vbe, p.cje, p.vje, p.mje);
      const qe = QQ + p.tf * m.If, ce = QC + p.tf * m.gf, tr = p.tr || 0;
      depletion(vbc, p.cjc, p.vjc, p.mjc);
      return [qe, ce, QQ + tr * m.Ir, QC + tr * m.gr];
    },
    stamp(el, S) {
      const p = pnp ? -1 : 1, P = el.c.props, st = el.st;
      const [nb, nc, ne] = this.inner(el);
      if (nb !== el.n[0]) S.G(el.n[0], nb, 1 / P.rb);
      if (nc !== el.n[1]) S.G(el.n[1], nc, 1 / P.rc);
      if (ne !== el.n[2]) S.G(el.n[2], ne, 1 / P.re);
      const vb = S.V(nb), vc = S.V(nc), ve = S.V(ne);
      const vt = (P.nf || 1) * VT, vcrit = vt * Math.log(vt / (Math.SQRT2 * P.is));
      const [vbe, l1] = pnjlim(p * (vb - ve), st.vbe, vt, vcrit), [vbc, l2] = pnjlim(p * (vb - vc), st.vbc, vt, vcrit);
      if (l1 || l2) S.limited = true;
      st.vbe = vbe; st.vbc = vbc;
      const m = this.model(P, vbe, vbc);
      let { Ic, Ib, cf, cr, bf, br } = m;
      if (S.mode === 'tran') {
        const [qe, ce, qc, cc] = this.charges(P, vbe, vbc, m);
        chargeI(st, S, 0, qe, ce); Ib += CI; bf += CG;
        chargeI(st, S, 1, qc, cc); Ib += CI; br += CG; Ic -= CI; cr -= CG;
      }
      const rc = [cf + cr, -cr, -cf], rb = [bf + br, -br, -bf];            // d Ic, d Ib / d(vb, vc, ve)
      const re = [-(rc[0] + rb[0]), -(rc[1] + rb[1]), -(rc[2] + rb[2])];
      S.NL([nb, nc, ne], [p * Ib, p * Ic, -p * (Ib + Ic)], [rb, rc, re], [vb, vb - p * vbc, vb - p * vbe]);
    },
    acStamp(el, c) {
      const [nb, nc, ne] = this.inner(el), { vbe, vbc } = el.st, q = this.charges(el.c.props, vbe, vbc, this.model(el.c.props, vbe, vbc));
      c.G(nb, ne, q[1]); c.G(nb, nc, q[3]);
    },
    accept(el, S) {
      const p = pnp ? -1 : 1, P = el.c.props;
      const [nb, nc, ne] = this.inner(el);
      const vb = S.V(nb), vbe = p * (vb - S.V(ne)), vbc = p * (vb - S.V(nc));
      const m = this.model(P, vbe, vbc);
      let { Ic, Ib } = m;
      if (S.mode === 'tran') {
        const [qe, , qc] = this.charges(P, vbe, vbc, m);
        Ib += chargeTake(el.st, S, 0, qe);
        const i = chargeTake(el.st, S, 1, qc); Ib += i; Ic -= i;
      }
      el.ti = [p * Ib, p * Ic, -p * (Ib + Ic)];
    },
    measure(el, S) { return { v: S.V(el.n[1]) - S.V(el.n[2]), i: el.ti ? el.ti[1] : 0 }; },
    readout(el, S) {
      const p = pnp ? -1 : 1;
      const vbe = S.V(el.n[0]) - S.V(el.n[2]), vce = S.V(el.n[1]) - S.V(el.n[2]);
      const t = el.ti || [0, 0, 0];
      const mode = p * vbe < 0.4 ? 'Cut-off' : p * vce < 0.25 ? 'Saturation' : 'Active';
      return [['Region', mode], ['V_BE', fmtSI(vbe, 'V')], ['V_CE', fmtSI(vce, 'V')], ['I_C', fmtSI(t[1], 'A')], ['I_B', fmtSI(t[0], 'A')]];
    },
  };
}
def('npn', bjt(false));
def('pnp', bjt(true));

function mosfet(pch) {
  return {
    name: pch ? 'P-MOSFET' : 'N-MOSFET', cat: 'Semiconductors', prefix: 'M', key: pch ? undefined : 'm',
    terms: [[-2, 0], [1, -2], [1, 2]], box: [-2, -2, 1.4, 2], labelOff: [1.6, 0], nonlinear: true,
    desc: 'Enhancement-mode MOSFET (square-law). Terminals: gate (left), drain, source.',
    termNames: ['G', 'D', 'S'],
    spice: ['NMOS', 'PMOS'],
    props: [
      { key: 'vt', label: 'Threshold |V_th|', unit: 'V', def: 1.5, more: true },
      { key: 'k', label: 'Transconductance K', unit: 'A/V²', def: 0.02, min: 1e-9, more: true },
      { key: 'lambda', label: 'Channel-length mod. λ', unit: '1/V', def: 0.01, min: 0, more: true },
      { key: 'cgs', label: 'G–S capacitance', unit: 'F', def: 45e-12, min: 0, more: true },
      { key: 'cgd', label: 'G–D capacitance', unit: 'F', def: 5e-12, min: 0, more: true },
      { key: 'cds', label: 'D–S capacitance', unit: 'F', def: 20e-12, min: 0, more: true },
      { key: 'model', hidden: true, label: 'model' },
    ],
    label: (c) => c.props.model || `Vth ${fmtSI(c.props.vt, 'V')}`,
    caps: (el) => { const [g, d, s] = el.n, p = el.c.props; return [[g, s, p.cgs], [g, d, p.cgd], [d, s, p.cds]]; },
    acStamp(el, c) { for (const [a, b, f] of this.caps(el)) if (f > 0) c.G(a, b, f); },
    draw(g) {
      const f = g.fg;
      g.line(-2, 0, -0.65, 0, g.tc(0));
      g.line(-0.65, -0.8, -0.65, 0.8, f);
      for (const [a, b] of [[-0.95, -0.45], [-0.2, 0.2], [0.45, 0.95]]) g.line(-0.25, a, -0.25, b, f, 1.5);
      g.poly([[-0.25, -0.7], [1, -0.7], [1, -2]], g.tc(1));
      g.poly([[-0.25, 0.7], [1, 0.7], [1, 2]], g.tc(2));
      g.poly([[-0.25, 0], [1, 0], [1, 0.7]], g.tc(2));
      if (pch) arrowHead(g, 0.65, 0, 0, f, 0.35); else arrowHead(g, -0.15, 0, Math.PI, f, 0.35);
    },
    paths: () => [
      { pts: [[1, -2], [1, -0.7], [-0.25, -0.7]], k: 1 },
      { pts: [[1, 2], [1, 0.7], [-0.25, 0.7]], k: 2 },
    ],
    model(c, vgs, vds) {
      const { vt, k, lambda } = c.props;
      const vov = vgs - vt;
      if (vov <= 0) return { id: 0, gm: 0, gds: 0 };
      const cl = 1 + lambda * vds;
      if (vds < vov) return { id: k * (vov * vds - vds * vds / 2) * cl, gm: k * vds * cl, gds: k * (vov - vds) * cl + k * (vov * vds - vds * vds / 2) * lambda };
      return { id: (k / 2) * vov * vov * cl, gm: k * vov * cl, gds: (k / 2) * vov * vov * lambda };
    },
    eval(el, S) {
      const p = pch ? -1 : 1;
      let [ng, nd, ns] = el.n;
      const vg = S.V(ng);
      let vd = S.V(nd), vs = S.V(ns);
      let swap = false;
      if (p * (vd - vs) < 0) { swap = true; [nd, ns] = [ns, nd]; [vd, vs] = [vs, vd]; }
      const m = this.model(el.c, p * (vg - vs), p * (vd - vs));
      return { p, ng, nd, ns, vg, vd, vs, swap, ...m };
    },
    init(el) { el.st.vgs = 0; chargeInit(el.st, 3); },
    stamp(el, S) {
      capsStamp(el.st, S, this.caps(el));
      const e = this.eval(el, S);
      const gds = e.gds + 1e-9;
      const rd = [e.gm, gds, -e.gm - gds];
      S.NL([e.ng, e.nd, e.ns], [0, e.p * e.id, -e.p * e.id], [[0, 0, 0], rd, rd.map((v) => -v)], [e.vg, e.vd, e.vs]);
    },
    accept(el, S) {
      const e = this.eval(el, S);
      const i = e.p * e.id;
      el.ti = e.swap ? [0, -i, i] : [0, i, -i];
      capsTake(el, S, this.caps(el), [[0, 2], [0, 1], [1, 2]]);
    },
    measure(el, S) { return { v: S.V(el.n[1]) - S.V(el.n[2]), i: el.ti ? el.ti[1] : 0 }; },
    readout(el, S) {
      const p = pch ? -1 : 1;
      const vgs = S.V(el.n[0]) - S.V(el.n[2]), vds = S.V(el.n[1]) - S.V(el.n[2]);
      const vov = p * vgs - el.c.props.vt;
      const mode = vov <= 0 ? 'Cut-off' : Math.abs(vds) < vov ? 'Triode' : 'Saturation';
      return [['Region', mode], ['V_GS', fmtSI(vgs, 'V')], ['V_DS', fmtSI(vds, 'V')], ['I_D', fmtSI(el.ti ? el.ti[1] : 0, 'A')]];
    },
  };
}
def('nmos', mosfet(false));
def('pmos', mosfet(true));

/* A JFET: its channel is open with the gate at the source (I_DSS flows) and closes as the gate is pulled
   the other way, at V_P. The gate is a junction to each end of the channel. */
const JFET_RG = 10;
function jfet(pch) {
  return {
    name: pch ? 'P-JFET' : 'N-JFET', cat: 'Semiconductors', prefix: 'J',
    terms: [[-2, 0], [1, -2], [1, 2]], box: [-2, -2, 1.6, 2], labelOff: [1.8, 0], nonlinear: true,
    desc: 'Junction FET: conducts with its gate at the source, and shuts as the gate is reverse biased to the pinch-off voltage. Terminals: gate (left), drain, source.',
    termNames: ['G', 'D', 'S'],
    spice: ['NJF', 'PJF'],
    props: [
      { key: 'idss', label: 'Current at V_GS = 0', unit: 'A', def: 0.01, min: 1e-9, more: true },
      { key: 'vp', label: 'Pinch-off |V_P|', unit: 'V', def: 3, min: 0.01, more: true },
      { key: 'lambda', label: 'Channel-length mod. λ', unit: '1/V', def: 0.005, min: 0, more: true },
      { key: 'cgs', label: 'G–S capacitance', unit: 'F', def: 4e-12, min: 0, more: true },
      { key: 'cgd', label: 'G–D capacitance', unit: 'F', def: 2e-12, min: 0, more: true },
      ...['is', 'pb', 'm', 'model'].map((key) => ({ key, hidden: true, label: key })),
    ],
    label: (c) => c.props.model || fmtSI(c.props.idss, 'A'),
    draw(g) {
      const f = g.fg;
      g.circle(0.25, 0, 1.35, f, g.bg);
      g.line(-2, 0, -0.35, 0, g.tc(0));
      g.line(-0.35, -0.85, -0.35, 0.85, f, 1.5);
      g.poly([[-0.35, -0.55], [1, -0.55], [1, -2]], g.tc(1));
      g.poly([[-0.35, 0.55], [1, 0.55], [1, 2]], g.tc(2));
      arrowHead(g, pch ? -1.02 : -0.42, 0, pch ? Math.PI : 0, f, 0.42);
    },
    paths: () => [
      { pts: [[1, -2], [1, -0.55], [-0.35, -0.55]], k: 1 },
      { pts: [[1, 2], [1, 0.55], [-0.35, 0.55]], k: 2 },
    ],
    init(el) { chargeInit(el.st, 2); el.st.vgs = 0; el.st.vgd = 0; },
    /* The channel's current, d at the higher end (for an N type). */
    channel(p, vgs, vds) {
      const b = p.idss / (p.vp * p.vp), vov = vgs + p.vp, cl = 1 + p.lambda * vds;
      if (vov <= 0) return [0, 0, 0];
      if (vds < vov) { const u = b * vds * (2 * vov - vds); return [u * cl, 2 * b * vds * cl, 2 * b * (vov - vds) * cl + u * p.lambda]; }
      const u = b * vov * vov;
      return [u * cl, 2 * b * vov * cl, u * p.lambda];
    },
    work(el, S, take) {
      const s = pch ? -1 : 1, p = el.c.props, st = el.st, [ng, nd, ns] = el.n;
      const vg = S.V(ng), vd = S.V(nd), vs = S.V(ns), vgs = s * (vg - vs), vgd = s * (vg - vd), vds = vgs - vgd, back = vds < 0;
      const [i0, gm, go] = this.channel(p, back ? vgd : vgs, Math.abs(vds));
      const id = back ? -i0 : i0, gds = go + 1e-9, Is = p.is || 1e-14;
      // by V_GS and V_GD: the drain's current, then the two gate junctions'
      let I = [0, id], ds = back ? gds : gm + gds, dd = back ? -(gm + gds) : -gds;
      const J = [[0, 0], [ds, dd]];                               // [gate, drain] by [vgs, vgd]
      junctionAt(vgs, Is, VT, 0, JFET_RG); I[0] += JI; J[0][0] += JG + 1e-12;
      junctionAt(vgd, Is, VT, 0, JFET_RG); I[0] += JI; I[1] -= JI; J[0][1] += JG + 1e-12; J[1][1] -= JG + 1e-12;
      if (S.mode === 'tran') for (const [k, v, c] of [[0, vgs, p.cgs], [1, vgd, p.cgd]]) {
        depletion(v, c, p.pb || 1, p.m || 0.5);
        if (take) CI = chargeTake(st, S, k, QQ); else chargeI(st, S, k, QQ, QC);
        I[0] += CI; if (k) I[1] -= CI;
        if (!take) { J[0][k] += CG; if (k) J[1][1] -= CG; }
      }
      st.vgs = vgs; st.vgd = vgd;
      return { s, I, J, V: [vg, vd, vs] };
    },
    stamp(el, S) {
      const { s, I, J, V } = this.work(el, S), row = ([a, b]) => [a + b, -b, -a], g = row(J[0]), d = row(J[1]);
      S.NL(el.n, [s * I[0], s * I[1], -s * (I[0] + I[1])], [g, d, g.map((x, k) => -x - d[k])], V);
    },
    acStamp(el, c) {
      const p = el.c.props, [g, d, s] = el.n;
      depletion(el.st.vgs, p.cgs, p.pb || 1, p.m || 0.5); c.G(g, s, QC);
      depletion(el.st.vgd, p.cgd, p.pb || 1, p.m || 0.5); c.G(g, d, QC);
    },
    accept(el, S) { const { s, I } = this.work(el, S, true); el.ti = [s * I[0], s * I[1], -s * (I[0] + I[1])]; },
    measure(el, S) { return { v: S.V(el.n[1]) - S.V(el.n[2]), i: el.ti ? el.ti[1] : 0 }; },
    readout(el, S) {
      const p = pch ? -1 : 1, vgs = S.V(el.n[0]) - S.V(el.n[2]), vds = S.V(el.n[1]) - S.V(el.n[2]), vov = p * vgs + +el.c.props.vp;
      const mode = vov <= 0 ? 'Cut-off' : Math.abs(vds) < vov ? 'Triode' : 'Saturation';
      return [['Region', mode], ['V_GS', fmtSI(vgs, 'V')], ['V_DS', fmtSI(vds, 'V')], ['I_D', fmtSI(el.ti ? el.ti[1] : 0, 'A')], ['I_G', fmtSI(el.ti ? el.ti[0] : 0, 'A')]];
    },
  };
}
def('njf', jfet(false));
def('pjf', jfet(true));

/* An op-amp's rails (RP, RN): its two values, or with supply pins the voltages on them. What its output gives comes out of V+, what it takes goes
   into V−, bending from one to the other within OP_AB (both halves of a class AB stage conduct a little); what it needs for itself flows from V+ to V−. */
let RP = 0, RN = 0;
let OSAT = 1, OY = 0, OD = 1;          // (of what after() gave last, for follows(): the slope and the place at the rail, the divisor)
const OP_AB = 5e-5, softplus = (x) => (x > 0 ? x : 0) + Math.log1p(Math.exp(-Math.abs(x)));
const OP_PINS = [[-3, -1], [-3, 1], [3, 0], [0, -2], [0, 2]];
def('opamp', {
  name: 'Op-Amp', cat: 'Semiconductors', key: 'o', prefix: 'U', terms: [[-3, -1], [-3, 1], [3, 0]], box: [-3, -2, 3, 2], labelOff: (c) => (c.props?.supply ? [1.8, -1.5] : [0.6, -1.5]), nonlinear: true, vsrc: 1,
  desc: 'Op-amp with a real one’s limits: its gain falls with frequency, its output moves no faster than its slew rate and stays within its rails.',
  termNames: ['−', '+', 'out'], termNameOf: (c, k) => ['−', '+', 'out', 'V+', 'V−'][k], termsOf: (c) => (c.props?.supply ? OP_PINS : TYPES.opamp.terms),
  props: [
    { key: 'gain', label: 'Open-loop gain', def: 1e5, min: 1 },
    { key: 'gbw', label: 'Gain-bandwidth (0: no limit)', unit: 'Hz', def: 1e6, min: 0 },
    { key: 'sr', label: 'Slew rate (0: no limit)', unit: 'V/s', def: 5e5, min: 0 },
    { key: 'supply', label: 'Supply pins', type: 'bool', def: false, pins: true },
    { key: 'vmax', label: 'Positive rail', unit: 'V', def: 15, when: (p) => !p.supply },
    { key: 'vmin', label: 'Negative rail', unit: 'V', def: -15, when: (p) => !p.supply },
    { key: 'iq', label: 'Supply current', unit: 'A', def: 1e-3, min: 0, when: (p) => p.supply },
  ],
  label: () => '',
  draw(g, c) {
    const f = g.fg;
    if (c?.props?.supply) {
      g.line(0, -2, 0, -1, g.tc(3)); g.line(0, 1, 0, 2, g.tc(4));
      plus(g, 0.45, -1.6, 0.2, g.muted); minus(g, 0.45, 1.6, 0.2, g.muted);
    }
    g.line(-3, -1, -2, -1, g.tc(0)); g.line(-3, 1, -2, 1, g.tc(1)); g.line(2, 0, 3, 0, g.tc(2));
    g.poly([[-2, -2], [-2, 2], [2, 0]], f, true, g.bg);
    minus(g, -1.45, -1, 0.25, f); plus(g, -1.45, 1, 0.25, f);
  },
  paths: (c) => [{ pts: [[3, 0], [2, 0]], k: 2 }, ...(c?.props?.supply ? [{ pts: [[0, -2], [0, -1]], k: 3 }, { pts: [[0, 2], [0, 1]], k: 4 }] : [])],
  rails(el, S) { const p = el.c.props; if (p.supply) { RP = S.V(el.n[3]); RN = S.V(el.n[4]); } else { RP = p.vmax; RN = p.vmin; } },
  f(c, vd) {
    const { gain } = c.props, vmax = RP, vmin = RN;
    const mid = (vmax + vmin) / 2, half = Math.max((vmax - vmin) / 2, 1e-3);
    const th = Math.tanh((gain * vd - mid) / half);
    return [mid + half * th, gain * (1 - th * th)];
  },
  /* How much of a rail's change the output follows, [by V+, by V−]: of f (moves false), or of what after() gave last. */
  follows(c, vd, moves) {
    const wide = RP - RN > 2e-3, mid = (RP + RN) / 2, half = Math.max((RP - RN) / 2, 1e-3);
    let m, h;
    if (moves) { const sat = OSAT, y = OY, d = OD, a = Math.abs(y); m = (1 - sat) / d; h = a > 0.98 ? (Math.sign(y) * (0.98 + 0.02 * Math.tanh((a - 0.98) / 0.02)) - sat * y) / d : 0; }
    else { const u = (c.props.gain * vd - mid) / half, th = Math.tanh(u); m = th * th; h = th === 1 || th === -1 ? th : th - (1 - th * th) * u; }
    if (!wide) h = 0;
    return [(m + h) / 2, (m - h) / 2];
  },
  /* Inside, the gain is that of an integrator: the output follows the input difference at a rate of
     2π·GBW volts a second for each volt of it, never faster than the slew rate, and leaks back at the rate
     that leaves the open-loop gain at DC. So the gain falls by 10 for every 10 times the frequency, from
     GBW / gain up. After a step h, by backward Euler (or nearly the trapezoidal rule: THETA), with an input
     difference vd: [the output, its slope by vd, the rate it moves at]. */
  moves: (c) => c.props.gbw > 0,
  after(c, st, S, vd) {
    const { gain, gbw, sr } = c.props, vmax = RP, vmin = RN, G = 2 * Math.PI * gbw, wp = G / gain, th = S.trap ? THETA : 1, h = S.dt;
    const mid = (vmax + vmin) / 2, half = Math.max((vmax - vmin) / 2, 1e-3), from = st.vo + h * (1 - th) * st.s;
    let lo = mid - half, hi = mid + half, vo = clamp(st.vo, lo, hi), s = 0, ds = 1, sat = 1, d = 1, y = 0;
    for (let k = 0; k < 40; k++) {
      const u = G * vd - wp * vo;
      if (sr > 0) { const t = Math.tanh(u / sr); s = sr * t; ds = 1 - t * t; } else s = u;
      // within the rails, the last 2% of the way to them ever more slowly
      const x = from + h * th * s; y = (x - mid) / half; const a = Math.abs(y);
      let v = x; sat = 1;
      if (a > 0.98) { const t = Math.tanh((a - 0.98) / 0.02); v = mid + half * Math.sign(y) * (0.98 + 0.02 * t); sat = 1 - t * t; }
      d = 1 + sat * h * th * ds * wp;
      const e = v - vo;
      if (Math.abs(e) < 1e-10 * half) break;
      if (e > 0) lo = vo; else hi = vo;
      vo += e / d;
      if (!(vo > lo && vo < hi)) vo = (lo + hi) / 2;
    }
    OSAT = sat; OY = y; OD = d;
    return [vo, (sat * h * th * G * ds) / d, sat < 1 ? 0 : s];
  },
  /* (It starts a microvolt off: a real one is never perfectly balanced, and an oscillator needs something to grow from.) */
  init(el) { if (el.c.props.supply) { el.st.vo = 1e-6; el.st.s = 0; return; } el.st.vo = clamp(1e-6, +el.c.props.vmin, Math.max(+el.c.props.vmax, +el.c.props.vmin)); el.st.s = 0; },
  /* For the frequency analysis: the same fall, as V_out·(1 + jω/ω_p) = gain·V_d. */
  acStamp(el, c) { const p = el.c.props; if (p.gbw > 0 && el.n[2] > 0) c.M(el.vrow, el.n[2] - 1, p.gain / (2 * Math.PI * p.gbw)); },
  stamp(el, S) {
    const [nm, np, no] = el.n, r = el.vrow, moves = S.mode === 'tran' && this.moves(el.c);
    /* The input difference this Newton pass works at. The op-amp is linear only within microvolts, so a
       plain Newton step leaps from one rail to the other and back for ever (an integrator leaving
       saturation). So the answer is kept in a bracket: where the circuit asked for more than was tried
       the answer lies above it, where for less, below; a step that would leave the bracket goes to its
       middle instead (on a scale that is fine near the linear region and coarse far from it). */
    const st = el.st, p = el.c.props;
    this.rails(el, S);
    let vd = S.V(np) - S.V(nm);
    if (S.iter === 0 || S.mode === 'ac') { st.lo = -Infinity; st.hi = Infinity; st.same = 0; }
    else {
      const half = Math.max((RP - RN) / 2, 1e-3), G = 2 * Math.PI * p.gbw;
      const w = moves ? Math.min(half / Math.min(p.gain, S.dt * G), p.sr > 0 ? p.sr / G : Infinity) : half / p.gain, c0 = moves ? st.vo / p.gain : (RP + RN) / 2 / p.gain, used = st.vd ?? 0, tol = 1e-3 * w;
      if (vd > used) st.lo = Math.max(st.lo, used); else if (vd < used) st.hi = Math.min(st.hi, used);
      if (st.hi - st.lo < tol) { st.lo = -Infinity; st.hi = Infinity; }      // (the rest of the circuit moved meanwhile: start over)
      const u = (x) => Math.asinh((x - c0) / w), lo = Number.isFinite(st.lo) ? u(st.lo) : null, hi = Number.isFinite(st.hi) ? u(st.hi) : null;
      if ((lo !== null && hi !== null) && (vd <= st.lo || vd >= st.hi || (++st.same % 4 === 0 && Math.abs(vd - used) > tol))) {
        const m = c0 + w * Math.sinh((lo + hi) / 2);
        if (Math.abs(m - vd) > tol) S.limited = true;
        vd = m;
      }
    }
    st.vd = vd;
    let [fv, fp] = moves ? this.after(el.c, st, S, vd) : this.f(el.c, vd);
    if (S.mode === 'ac' && Math.abs(2 * fv - RP - RN) < 0.98 * (RP - RN)) fp = p.gain;      // (within its rails, the whole of its gain)
    st.fv = fv; st.fp = fp;
    if (no > 0) { S.M(no - 1, r, 1); S.M(r, no - 1, 1); }
    if (np > 0) S.M(r, np - 1, -fp);
    if (nm > 0) S.M(r, nm - 1, fp);
    S.R(r, fv - fp * vd);
    if (p.supply) this.feed(el, S, vd, moves);
  },
  /** With supply pins: the output follows the rails it is at, and what it gives and takes comes from them. */
  feed(el, S, vd, moves) {
    const st = el.st, r = el.vrow, vp = el.n[3], vn = el.n[4], i = S.I(r), [gp, gn] = this.follows(el.c, vd, moves), iq = +el.c.props.iq || 0, th = Math.tanh(RP - RN), g = iq * (1 - th * th) + 1e-12;
    if (vp > 0) S.M(r, vp - 1, -gp);
    if (vn > 0) S.M(r, vn - 1, -gn);
    S.R(r, -gp * RP - gn * RN);
    const sg = 1 / (1 + Math.exp(-i / OP_AB)), a = OP_AB * softplus(-i / OP_AB), b = -OP_AB * softplus(i / OP_AB);      // (into V+, into V−; together −i)
    if (vp > 0) { S.M(vp - 1, r, sg - 1); S.R(vp - 1, (sg - 1) * i - a); }
    if (vn > 0) { S.M(vn - 1, r, -sg); S.R(vn - 1, -sg * i - b); }
    S.G(vp, vn, g); S.Isrc(vp, vn, iq * th - g * (RP - RN));
    st.at = [RP, RN, gp, gn, i, a, sg - 1];
  },
  /** After a pass: was the straight line it was taken for right where it ended up? */
  right(el, S) {
    if (!this.moves(el.c)) return false;
    this.rails(el, S);
    const st = el.st, v = S.V(el.n[1]) - S.V(el.n[0]), o = this.after(el.c, st, S, v), f = o[0];
    // (taken as it is, the step needs the same once more: accept. What it starts from only changes there.)
    const L = el.seen || (el.seen = { v: NaN, dt: 0, trap: false, p: 0, n: 0, s: 0 }); L.v = v; L.dt = S.dt; L.trap = S.trap; L.p = RP; L.n = RN; L.s = o[2];
    if (el.c.props.supply) {
      const [p, n, gp, gn, i0, a, da] = st.at, i = S.I(el.vrow), sup = RP - RN, iq = +el.c.props.iq || 0, t0 = Math.tanh(p - n);
      return Math.abs(f - st.fv - st.fp * (v - st.vd) - gp * (RP - p) - gn * (RN - n)) <= 1e-7 + 1e-6 * Math.abs(f) && Math.abs(OP_AB * softplus(-i / OP_AB) - a - da * (i - i0)) <= 1e-9 + 1e-6 * Math.abs(i)
        && iq * Math.abs(Math.tanh(sup) - t0 - (1 - t0 * t0) * (sup - p + n)) <= 1e-9;
    }
    return Math.abs(f - st.fv - st.fp * (v - st.vd)) <= 1e-7 + 1e-6 * Math.abs(f);
  },
  accept(el, S) {
    if (S.mode === 'tran') {
      const st = el.st;
      if (this.moves(el.c)) {
        this.rails(el, S); const v = S.V(el.n[1]) - S.V(el.n[0]), L = el.seen;
        if (L && L.v === v && L.dt === S.dt && L.trap === S.trap && L.p === RP && L.n === RN) st.s = L.s; else st.s = this.after(el.c, st, S, v)[2];
        if (L) L.v = NaN;
      }
      st.vo = S.V(el.n[2]);
    }
    const i = S.I(el.vrow);
    if (el.c.props.supply) { const q = (+el.c.props.iq || 0) * Math.tanh(S.V(el.n[3]) - S.V(el.n[4])); el.ti = [0, 0, i, OP_AB * softplus(-i / OP_AB) + q, -OP_AB * softplus(i / OP_AB) - q]; } else el.ti = [0, 0, i];
  },
  measure(el, S) { return { v: S.V(el.n[2]), i: el.ti ? -el.ti[2] : 0 }; },
  readout(el, S) {
    return [['V_out', fmtSI(S.V(el.n[2]), 'V')], [el.c.props.supply ? 'V_diff' : 'V+ − V−', fmtSI(S.V(el.n[1]) - S.V(el.n[0]), 'V')], ['I_out', fmtSI(el.ti ? -el.ti[2] : 0, 'A')],
      ...(el.c.props.supply ? [['Supply', fmtSI(S.V(el.n[3]) - S.V(el.n[4]), 'V')], ['Supply current', fmtSI(el.ti?.[3] ?? 0, 'A')]] : [])];
  },
});

/* ---------- Logic ---------- */

const hi = (v) => v > LOGIC_TH;
function logicOut(S, node, high) {
  S.G(node, 0, LOGIC_G);
  if (high) S.Isrc(0, node, LOGIC_HIGH * LOGIC_G);
}
const logicI = (S, node, high) => (S.V(node) - (high ? LOGIC_HIGH : 0)) * LOGIC_G;

/* An IEC 60617 gate: a rectangle with its function (&, ≥1, =1, 1), the output's circle where it inverts. */
const IEC_SIGN = { and: '&', or: '≥1', xor: '=1', not: '1' };
function iecGate(g, kind, inv, nIn, out) {
  const f = g.fg, x0 = nIn === 1 ? -1.4 : -2, x1 = inv ? 1.35 : 1.6, h = nIn === 1 ? 1.2 : 1.5;
  if (nIn === 1) g.line(-3, 0, x0, 0, g.tc(0));
  else { g.line(-3, -1, x0, -1, g.tc(0)); g.line(-3, 1, x0, 1, g.tc(1)); }
  g.poly([[x0, -h], [x1, -h], [x1, h], [x0, h]], f, true, g.bg);
  g.text(IEC_SIGN[kind], (x0 + x1) / 2, 0, { size: 1.05, weight: 600, color: f });
  if (inv) { g.circle(x1 + 0.25, 0, 0.25, f, g.bg); g.line(x1 + 0.5, 0, 3, 0, g.tc(out)); }
  else g.line(x1, 0, 3, 0, g.tc(out));
}

function gate(name, fn, kind, inv, nIn = 2) {
  const terms = nIn === 1 ? [[-3, 0], [3, 0]] : [[-3, -1], [-3, 1], [3, 0]];
  return {
    name, cat: 'Logic', prefix: 'U', terms, box: [-3, -1.6, 3, 1.6], labelOff: [0, -1.8],
    desc: `Logic ${name.split(' ')[0]} gate (5 V CMOS-like, 2.5 V threshold).`,
    label: () => '',
    draw(g) {
      const f = g.fg, out = terms.length - 1;
      const tip = inv ? 1.6 : 2;
      if (g.iecGates) { iecGate(g, kind, inv, nIn, out); return; }
      if (nIn === 1) {
        g.line(-3, 0, -1.4, 0, g.tc(0));
        g.poly([[-1.4, -1.2], [-1.4, 1.2], [1.1, 0]], f, true, g.bg);
        g.circle(1.35, 0, 0.25, f, g.bg);
        g.line(1.6, 0, 3, 0, g.tc(out));
        return;
      }
      const back = kind === 'and' ? -2 : -1.75;
      g.line(-3, -1, back, -1, g.tc(0)); g.line(-3, 1, back, 1, g.tc(1));
      g.shape((x) => {
        if (kind === 'and') {
          x.moveTo(-2, -1.5); x.lineTo(tip - 1.5, -1.5); x.arc(tip - 1.5, 0, 1.5, -Math.PI / 2, Math.PI / 2); x.lineTo(-2, 1.5); x.closePath();
        } else {
          x.moveTo(-2, -1.5); x.quadraticCurveTo(tip - 1.4, -1.5, tip, 0); x.quadraticCurveTo(tip - 1.4, 1.5, -2, 1.5); x.quadraticCurveTo(-1.2, 0, -2, -1.5); x.closePath();
        }
      }, f, g.bg);
      if (kind === 'xor') g.shape((x) => { x.moveTo(-2.45, 1.5); x.quadraticCurveTo(-1.65, 0, -2.45, -1.5); }, f);
      if (inv) { g.circle(tip + 0.25, 0, 0.25, f, g.bg); g.line(tip + 0.5, 0, 3, 0, g.tc(out)); }
      else g.line(tip, 0, 3, 0, g.tc(out));
    },
    paths: () => [{ pts: [[3, 0], [2, 0]], k: terms.length - 1 }],
    init(el) { el.st.out = fn(new Array(nIn).fill(false)); },
    stamp(el, S) { logicOut(S, el.n[nIn], el.st.out); },
    accept(el, S) {
      const o = el.n[nIn];
      const ti = new Array(nIn + 1).fill(0);
      ti[nIn] = logicI(S, o, el.st.out);
      el.ti = ti;
      const ins = [];
      for (let i = 0; i < nIn; i++) ins.push(hi(S.V(el.n[i])));
      el.st.out = fn(ins);
    },
    measure(el, S) { return { v: S.V(el.n[nIn]), i: el.ti ? -el.ti[nIn] : 0 }; },
    readout(el, S) {
      const r = [];
      for (let i = 0; i < nIn; i++) r.push([`In ${nIn > 1 ? 'AB'[i] : ''}`.trim(), hi(S.V(el.n[i])) ? '1' : '0']);
      r.push(['Out', el.st?.out ? '1' : '0']);
      return r;
    },
  };
}
def('not', gate('NOT Gate', (i) => !i[0], 'not', true, 1));
def('and', gate('AND Gate', (i) => i[0] && i[1], 'and', false));
def('nand', gate('NAND Gate', (i) => !(i[0] && i[1]), 'and', true));
def('or', gate('OR Gate', (i) => i[0] || i[1], 'or', false));
def('nor', gate('NOR Gate', (i) => !(i[0] || i[1]), 'or', true));
def('xor', gate('XOR Gate', (i) => i[0] !== i[1], 'xor', false));
def('xnor', gate('XNOR Gate', (i) => i[0] === i[1], 'xor', true));

def('dff', {
  name: 'D Flip-Flop', cat: 'Logic', prefix: 'U', terms: [[-3, -1], [-3, 1], [3, -1], [3, 1]], box: [-3, -2, 3, 2], labelOff: [0, -2.3],
  desc: 'Rising-edge triggered D flip-flop.',
  termNames: ['D', 'CLK', 'Q', 'Q̅'],
  label: () => '',
  draw(g) {
    const f = g.fg;
    g.line(-3, -1, -2, -1, g.tc(0)); g.line(-3, 1, -2, 1, g.tc(1));
    g.line(2, -1, 3, -1, g.tc(2)); g.line(2, 1, 3, 1, g.tc(3));
    g.poly([[-2, -2], [2, -2], [2, 2], [-2, 2]], f, true, g.bg);
    g.poly([[-2, 0.65], [-1.55, 1], [-2, 1.35]], f);
    g.text('D', -1.55, -1, { size: 0.7, align: 'left' });
    g.text('Q', 1.55, -1, { size: 0.7, align: 'right' });
    g.text('Q̅', 1.55, 1, { size: 0.7, align: 'right' });
  },
  paths: () => [{ pts: [[3, -1], [2, -1]], k: 2 }, { pts: [[3, 1], [2, 1]], k: 3 }],
  init(el) { el.st.q = false; el.st.clk = false; },
  stamp(el, S) { logicOut(S, el.n[2], el.st.q); logicOut(S, el.n[3], !el.st.q); },
  accept(el, S) {
    el.ti = [0, 0, logicI(S, el.n[2], el.st.q), logicI(S, el.n[3], !el.st.q)];
    const clk = hi(S.V(el.n[1]));
    if (clk && !el.st.clk) el.st.q = hi(S.V(el.n[0]));
    el.st.clk = clk;
  },
  measure(el, S) { return { v: S.V(el.n[2]), i: 0 }; },
  readout(el) { return [['Q', el.st?.q ? '1' : '0']]; },
});

def('logicin', {
  name: 'Logic Input', cat: 'Logic', key: 'h', prefix: 'IN', terms: [[2, 0]], box: [-1.4, -0.8, 2, 0.8], labelOff: [-1.6, 0], interactive: true,
  desc: 'Click to toggle between 0 and 5 V.',
  props: [
    { key: 'high', label: 'High', type: 'bool', def: false },
    { key: 'label', label: 'Label', type: 'text', def: '' },
  ],
  label: (c) => c.props.label || '',
  draw(g, c) {
    const on = c.props.high;
    g.line(0.8, 0, 2, 0, g.tc(0));
    g.roundRect(-1.3, -0.75, 2.1, 1.5, 0.3, g.fg, on ? g.on : g.bg);
    g.text(on ? '1' : '0', -0.25, 0, { size: 0.9, weight: 600, color: on ? '#fff' : g.fg });
  },
  interact(c, phase) { if (phase === 'click') { c.props.high = !c.props.high; return true; } return false; },
  stamp(el, S) { logicOut(S, el.n[0], el.c.props.high); },
  accept(el, S) { el.ti = [logicI(S, el.n[0], el.c.props.high)]; },
  paths: () => [{ pts: [[2, 0], [0.8, 0]], k: 0 }],
  measure: (el, S) => ({ v: S.V(el.n[0]), i: el.ti ? -el.ti[0] : 0 }),
  readout: (el, S) => [['State', el.c.props.high ? '1 (high)' : '0 (low)'], ['Voltage', fmtSI(S.V(el.n[0]), 'V')]],
});

def('clock', {
  name: 'Clock', cat: 'Logic', prefix: 'CLK', terms: [[2, 0]], box: [-1.4, -0.8, 2, 0.8], labelOff: [-1.6, 0],
  desc: 'Square-wave logic clock.',
  props: [{ key: 'f', label: 'Frequency', unit: 'Hz', def: 1, min: 1e-6 }],
  label: (c) => fmtSI(c.props.f, 'Hz'),
  draw(g, c, el) {
    const on = el ? el.st?.high : false;
    g.line(0.8, 0, 2, 0, g.tc(0));
    g.roundRect(-1.3, -0.75, 2.1, 1.5, 0.3, g.fg, on ? g.on : g.bg);
    const col = on ? '#fff' : g.fg;
    g.poly([[-0.9, 0.3], [-0.6, 0.3], [-0.6, -0.3], [-0.2, -0.3], [-0.2, 0.3], [0.2, 0.3], [0.2, -0.3], [0.45, -0.3]], col);
  },
  state(c, t) { return wave('pulse', t, c.props.f) > 0.5; },
  stamp(el, S) { el.st.high = this.state(el.c, S.t); logicOut(S, el.n[0], el.st.high); },
  accept(el, S) { el.ti = [logicI(S, el.n[0], el.st.high)]; },
  paths: () => [{ pts: [[2, 0], [0.8, 0]], k: 0 }],
  measure: (el, S) => ({ v: S.V(el.n[0]), i: el.ti ? -el.ti[0] : 0 }),
  readout: (el, S) => [['State', el.st?.high ? '1' : '0'], ['Voltage', fmtSI(S.V(el.n[0]), 'V')]],
});

def('logicout', {
  name: 'Logic Output', cat: 'Logic', key: 'k', prefix: 'OUT', terms: [[-2, 0]], box: [-2, -0.8, 0.8, 0.8], labelOff: [1, 0],
  desc: 'Lights up when its input is above 2.5 V.',
  props: [{ key: 'label', label: 'Label', type: 'text', def: '' }],
  label: (c) => c.props.label || '',
  draw(g, c, el, S) {
    const on = el && S ? hi(S.V(el.n[0])) : false;
    g.line(-2, 0, -0.75, 0, g.tc(0));
    if (on) g.glow(0, 0, 1.4, '52,199,89', 0.8);
    g.circle(0, 0, 0.75, g.fg, on ? 'rgb(52,199,89)' : g.bg);
    g.text(on ? '1' : '0', 0, 0, { size: 0.85, weight: 600, color: on ? '#fff' : g.fg });
  },
  measure: (el, S) => ({ v: S.V(el.n[0]), i: 0 }),
  readout: (el, S) => [['State', hi(S.V(el.n[0])) ? '1 (high)' : '0 (low)'], ['Voltage', fmtSI(S.V(el.n[0]), 'V')]],
});

/* ---------- Instruments ---------- */

def('voltmeter', {
  name: 'Voltmeter', cat: 'Instruments', prefix: 'VM', terms: TWO, box: [-2, -1, 2, 1], labelOff: [0, -1.2],
  desc: 'Ideal voltmeter (infinite impedance). Left terminal is +.',
  label: (c, el, S) => (el && S ? fmtSI(S.V(el.n[0]) - S.V(el.n[1]), 'V') : 'V'),
  liveLabel: true,
  draw(g) {
    g.line(-2, 0, -1, 0, g.tc(0)); g.line(1, 0, 2, 0, g.tc(1));
    g.circle(0, 0, 1, g.fg, g.bg);
    g.text('V', 0, 0.02, { size: 1, weight: 600 });
  },
  accept(el) { el.ti = [0, 0]; },
  ...TWO_TERM,
});

def('ammeter', {
  name: 'Ammeter', cat: 'Instruments', prefix: 'AM', terms: TWO, box: [-2, -1, 2, 1], labelOff: [0, -1.2], vsrc: 1,
  desc: 'Ideal ammeter (zero resistance). Positive current flows left to right.',
  label: (c, el) => (el && el.ti ? fmtSI(el.ti[0], 'A') : 'A'),
  liveLabel: true,
  draw(g) {
    g.line(-2, 0, -1, 0, g.tc(0)); g.line(1, 0, 2, 0, g.tc(1));
    g.circle(0, 0, 1, g.fg, g.bg);
    g.text('A', 0, 0.02, { size: 1, weight: 600 });
  },
  stamp(el, S) { S.VS(el.vrow, el.n[0], el.n[1], 0); },
  accept(el, S) { const i = S.I(el.vrow); put2(el, i); },
  ...TWO_TERM,
});

/* ---------- Annotation ---------- */

/* The width of a text in grid units, at size 1 (measured in the app's font). */
let measureCtx = null;
function textW(str, size = 1, weight = 500) {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  measureCtx.font = `${weight} 100px ${typeof FONT === 'string' ? FONT : 'system-ui, sans-serif'}`;
  return (measureCtx.measureText(String(str)).width / 100) * size;
}

/* A label in KiCad's shapes, its wire end at 0, 0 and its body to the right: input points at the wire,
   output away from it, bidirectional and tri-state both ways (tri-state with a bar across), passive
   is a plain box. The name sits inside the body, turning with it but always readable; a tri-state's
   bar runs through the middle, so its name stays outside (as the part's label). */
const LABEL_SIZE = 0.75;
function labelGeom(name, shape) {
  const inTip = shape === 'input' || shape === 'bidirectional' || shape === 'tri-state';
  const outTip = shape === 'output' || shape === 'bidirectional' || shape === 'tri-state';
  const inside = shape !== 'tri-state';
  const tw = inside ? Math.max(0.6, textW(name || ' ', LABEL_SIZE, 600) + 0.45) : 0.6;
  const x0 = 0.8, x1 = x0 + (inTip ? 0.5 : 0) + tw + (outTip ? 0.5 : 0);
  return { inTip, outTip, inside, x0, x1, tw };
}
const WERR = '#ff3b30';           // what doesn't fit together (widths that don't match): drawn in red
/* A label's or sheet pin's colour and lead width, from its net: thick on a bus, red where the widths of
   what it joins don't match. */
function labelLook(g) {
  const el = g.el, err = !!(el && el.werr);
  return { col: err ? WERR : g.sel ? g.fg : g.tc(0), w: el && el.pts && el.pts[0] && el.pts[0].g ? 2.6 : 1, err };
}
function drawLabelShape(g, name, shape, col, w = 1) {
  const L = labelGeom(name, shape);
  g.line(0, 0, L.x0, 0, col, w);
  const pts = [];
  if (L.inTip) pts.push([L.x0, 0], [L.x0 + 0.5, -0.5]); else pts.push([L.x0, -0.5]);
  if (L.outTip) pts.push([L.x1 - 0.5, -0.5], [L.x1, 0], [L.x1 - 0.5, 0.5]); else pts.push([L.x1, -0.5], [L.x1, 0.5]);
  if (L.inTip) pts.push([L.x0 + 0.5, 0.5]); else pts.push([L.x0, 0.5]);
  g.poly(pts, col, true, g.bg);
  if (shape === 'tri-state') g.line(L.x0 + 0.5, 0, L.x1 - 0.5, 0, col);
  if (L.inside) g.text(name, (L.x0 + (L.inTip ? 0.5 : 0) + L.x1 - (L.outTip ? 0.5 : 0)) / 2, 0, { size: LABEL_SIZE, weight: 600, color: g.fg, rotate: true });
  return L;
}
const LABEL_SHAPES = ['input', 'output', 'bidirectional', 'tri-state', 'passive'];

def('netlabel', {
  name: 'Net Label', cat: 'Annotation', key: 'n', terms: [[0, 0]], labelOff: [2.7, 0],
  box: (c) => [-0.2, -0.6, labelGeom(c.props.name, c.props.shape || 'input').x1 + 0.2, 0.6],
  desc: 'Labels with the same name are connected together (on the same sheet).',
  props: [
    { key: 'name', label: 'Net name', type: 'text', def: 'N1' },
    { key: 'shape', label: 'Shape', type: 'select', options: LABEL_SHAPES, def: 'input' },
  ],
  label: (c) => (c.props.shape === 'tri-state' ? c.props.name : ''),
  draw(g, c) { const k = labelLook(g); drawLabelShape(g, String((c && c.props.name) ?? ''), (c && c.props.shape) || 'input', k.col, k.w); },
  measure: (el, S) => ({ v: S.V(el.n[0]), i: 0 }),
  readout: (el, S) => labelReadout(el, S),
});

/* A text's lines and the box they fill, in its own frame: the anchor (the part's origin) at the
   corner or edge its justification names, as in KiCad. */
function textLayout(c) {
  const size = c.props.size || 1, lines = String(c.props.text ?? '').split('\n'), lh = 1.3 * size;
  const W = Math.max(1, ...lines.map((l) => textW(l || ' ', size))), H = lines.length * lh;
  const h = c.props.halign || 'left', v = c.props.valign || 'top';
  const x0 = h === 'left' ? 0 : h === 'center' ? -W / 2 : -W, y0 = v === 'top' ? -0.65 * size : v === 'middle' ? -H / 2 : -H + 0.65 * size;
  return { lines, size, lh, W, H, x0, y0, h };
}
def('text', {
  name: 'Text', cat: 'Annotation', key: 't', terms: [], annotation: true,
  box: (c) => { const L = textLayout(c); return [L.x0 - 0.2, L.y0 - 0.2, L.x0 + L.W + 0.2, L.y0 + L.H + 0.2]; },
  desc: 'A note on the schematic: several lines, justified as you like.',
  props: [
    { key: 'text', label: 'Text', type: 'multiline', def: 'Note' },
    { key: 'size', label: 'Size', type: 'range', def: 1, min: 0.5, max: 4, step: 0.1 },
    { key: 'halign', label: 'Justify', type: 'select', options: ['left', 'center', 'right'], def: 'left' },
    { key: 'valign', label: 'Vertical', type: 'select', options: ['top', 'middle', 'bottom'], def: 'top' },
  ],
  label: () => '',
  draw(g, c) {
    const L = textLayout(c);
    g.textBlock(L.lines, L.x0 + L.W / 2, L.y0 + L.H / 2, L.W, L.H, L.lh, { size: L.size, align: L.h, color: g.sel ? g.fg : g.muted });
  },
  measure: () => ({ v: 0, i: 0 }),
  readout: () => [],
});

/* ------------------------------------------------------------------ */

function defaultProps(type) {
  const p = {};
  for (const pr of TYPES[type].props) p[pr.key] = pr.def;
  return p;
}
/** The values of a part that was saved: what it doesn't say is as usual, or as it was before that value existed (`old`). */
function savedProps(type, props) {
  const p = defaultProps(type);
  for (const pr of TYPES[type].props) if ('old' in pr) p[pr.key] = pr.old;
  return { ...p, ...(props || {}) };
}

/** default 2-terminal or hub current paths for dot animation */
function pathsOf(c) {
  const d = TYPES[c.type];
  if (d.paths) return d.paths(c);
  const terms = termsOf(c);
  if (terms.length === 2) return [{ pts: [terms[0], terms[1]], k: 0 }];
  return terms.map((t, k) => ({ pts: [t, [0, 0]], k }));
}

/* A label's (or a sheet pin's) live values: a voltage, or on a bus its width and value; or that the
   widths it joins don't match. */
function labelReadout(el, S) {
  const p = el.pts[0], rows = [];
  if (el.werr) rows.push(['Widths', 'don’t match']);
  if (p && p.g) rows.push(['Bus', `${p.g.length} bits`], ['Value', codesText(p.g.map((q) => S.code(q)))]);
  else rows.push(['Voltage', fmtSI(S.V(el.n[0]), 'V')]);
  return rows;
}
