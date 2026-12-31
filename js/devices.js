'use strict';
// More analog and mixed-signal parts: a DC motor, a center-tapped transformer, a relay, controlled
// sources, an RGB LED, 7-segment displays, an LED matrix, the 555 timer, an ADC and a DAC, an
// ohmmeter and two buzzers (which sound through the speakers while the circuit runs).

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

/* A resistance and inductance in series with an EMF e against the current (a coil, a motor's
   winding), as a conductance and a history current, from a to b: i = g·v + ih. */
function rlCompanion(st, S, R, L, e = 0) {
  R = Math.max(R, 1e-6);
  if (S.mode !== 'tran' || L <= 0) return { g: 1 / R, ih: S.mode === 'ac' ? 0 : -e / R };
  if (S.trap) { const K = (2 * L) / S.dt, g = 1 / (K + R); return { g, ih: g * (-e + (st.v || 0) + (K - R) * (st.i || 0)) }; }
  const K = L / S.dt, g = 1 / (K + R);
  return { g, ih: g * (-e + K * (st.i || 0)) };
}

/* n coupled windings (inductance matrix Lm), each between a pair of nodes: trapezoidal companion. */
function invMatrix(M) {
  const n = M.length, A = M.map((r, i) => [...r, ...M.map((_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    const d = A[c][c] || 1e-30;
    for (let j = 0; j < 2 * n; j++) A[c][j] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; if (f) for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[c][j]; }
  }
  return A.map((r) => r.slice(n));
}
function coupledStamp(el, S, pairs, Lm) {
  const n = pairs.length, st = el.st;
  st.i ??= new Array(n).fill(0); st.v ??= new Array(n).fill(0);
  if (S.mode !== 'tran') {
    const g = S.mode === 'dc' ? 1e6 : 0;
    el.m = { G: pairs.map((_, p) => pairs.map((__, q) => (p === q ? g : 0))), ih: new Array(n).fill(0) };
    if (g) for (const [a, b] of pairs) S.G(a, b, g);
    return;
  }
  const Gm = invMatrix(Lm), f = S.trap ? S.dt / 2 : S.dt;
  const G = Gm.map((r) => r.map((x) => x * f));
  const ih = pairs.map((_, p) => st.i[p] + (S.trap ? G[p].reduce((s, x, q) => s + x * st.v[q], 0) : 0));
  el.m = { G, ih };
  pairs.forEach(([a, b], p) => {
    S.G(a, b, G[p][p]);
    pairs.forEach(([c, d], q) => { if (q !== p) S.VCCS(a, b, c, d, G[p][q]); });
    S.Isrc(a, b, ih[p]);
  });
}
function coupledAccept(el, S, pairs) {
  const v = pairs.map(([a, b]) => S.V(a) - S.V(b)), m = el.m;
  const i = pairs.map((_, p) => m.G[p].reduce((s, x, q) => s + x * v[q], 0) + m.ih[p]);
  el.st.i = i; el.st.v = v;
  return i;
}
function coupledAc(el, lg, pairs, Lm) {
  const Gm = invMatrix(Lm);
  pairs.forEach(([a, b], p) => { lg.G(a, b, Gm[p][p]); pairs.forEach(([c, d], q) => { if (q !== p) lg.VCCS(a, b, c, d, Gm[p][q]); }); });
}

/* An LED between two of a part's nodes (displays, matrices, the RGB LED), its last voltage in st.vd[j]. */
function dStamp(S, st, j, a, c, Is, nVt) {
  const v = S.V(a) - S.V(c);
  junctionAt(v, Is, nVt, 0, LED_RS);
  const i = JI, g = JG + 1e-12;
  st.vd[j] = v;
  S.G(a, c, g); S.Isrc(a, c, i - g * v);
}
const ledCur = (S, a, c, vf) => diodeI(S.V(a) - S.V(c), ledIs(vf), 2 * VT, 0, LED_RS);
const ledsOver = (el) => (el.st?.I || []).some((i) => i > LED_IMAX);
const lit = (i) => Math.min(1, Math.max(0, i) / 0.02);

/* ------------------------------------------------------------------ */
/* Basics: the potentiometer's wiper, a center-tapped transformer       */
/* ------------------------------------------------------------------ */

/* Parts with a wiper: press and hold, then drag along the part to move it (js/editor.js). */
TYPES.pot.wiper = TYPES.dualpot.wiper = { key: 'pos', axis: [1, 0], span: 2 };
TYPES.pot.desc = 'Scroll over it, or press and hold then drag along it, to turn the wiper.';

const ctTurns = (p) => { const t = clamp(+p.tap, 0.02, 0.98), r = Math.max(+p.ratio || 1, 1e-3); return [1, r * t, r * (1 - t)]; };
const ctL = (p) => { const t = ctTurns(p), l = Math.max(+p.l || 1, 1e-9), k = clamp(+p.k || 0.999, 0, 0.99999); return t.map((a, i) => t.map((b, j) => l * a * b * (i === j ? 1 : k))); };
const ctPairs = (el) => [[el.n[0], el.n[1]], [el.n[2], el.n[3]], [el.n[3], el.n[4]]];
def('cttransformer', {
  name: 'Center-Tapped Transformer', cat: 'Basics', prefix: 'T', terms: [[-2, -2], [-2, 2], [2, -2], [2, 0], [2, 2]], box: [-2, -2, 2, 2], labelOff: [0, -2.3],
  desc: 'A transformer whose secondary has a tap; scroll over it, or press and hold then drag, to move the tap.',
  termNames: ['P1', 'P2', 'S1', 'CT', 'S2'],
  props: [
    { key: 'l', label: 'Primary inductance', unit: 'H', def: 1, min: 1e-9 },
    { key: 'ratio', label: 'Turns ratio (sec/pri)', def: 1, min: 1e-3 },
    { key: 'tap', label: 'Tap position', type: 'range', def: 0.5, min: 0.02, max: 0.98, step: 0.01 },
    { key: 'k', label: 'Coupling', type: 'range', def: 0.999, min: 0.5, max: 0.9999, step: 0.0001 },
  ],
  label: (c) => `1 : ${+(+c.props.ratio).toPrecision(3)} · ${Math.round(c.props.tap * 100)}%`,
  wiper: { key: 'tap', axis: [0, 1], span: 3, min: 0.02, max: 0.98 },
  wheel(c, d) { c.props.tap = clamp(Math.round((c.props.tap + d * 0.02) * 100) / 100, 0.02, 0.98); return true; },
  draw(g, c) {
    const f = g.fg;
    g.poly([[-2, -2], [-0.6, -2], [-0.6, -1.2]], g.tc(0));
    g.poly([[-2, 2], [-0.6, 2], [-0.6, 1.2]], g.tc(1));
    g.poly([[2, -2], [0.6, -2], [0.6, -1.5]], g.tc(2));
    g.poly([[2, 2], [0.6, 2], [0.6, 1.5]], g.tc(4));
    const p = g.sel ? f : g.grad(0, -1.2, 0, 1.2, 0, 1);
    const s = g.sel ? f : g.grad(0, -1.5, 0, 1.5, 2, 4);
    g.shape((x) => { for (let i = 0; i < 4; i++) { const y = -1.2 + i * 0.6; x.moveTo(-0.6, y); x.arc(-0.6, y + 0.3, 0.3, -Math.PI / 2, Math.PI / 2); } }, p);
    g.shape((x) => { for (let i = 0; i < 5; i++) { const y = -1.5 + i * 0.6; x.moveTo(0.6, y); x.arc(0.6, y + 0.3, 0.3, -Math.PI / 2, Math.PI / 2, true); } }, s);
    g.line(-0.1, -1.5, -0.1, 1.5, f); g.line(0.1, -1.5, 0.1, 1.5, f);
    const yt = -1.5 + 3 * clamp(+c.props.tap, 0, 1);
    g.poly([[2, 0], [1.45, 0], [1.05, yt]], g.tc(3));
    arrowHead(g, 0.95, yt, Math.atan2(yt, -0.5), f, 0.28);
    g.circle(-1.05, -1.35, 0.12, f, f); g.circle(1.15, -1.65, 0.12, f, f);
  },
  init(el) { el.st.i = [0, 0, 0]; el.st.v = [0, 0, 0]; },
  acStamp(el, c, lg) { coupledAc(el, lg, ctPairs(el), ctL(el.c.props)); },
  stamp(el, S) { coupledStamp(el, S, ctPairs(el), ctL(el.c.props)); },
  accept(el, S) { const [i1, ia, ib] = coupledAccept(el, S, ctPairs(el)); el.ti = [i1, -i1, ia, ib - ia, -ib]; },
  paths: () => [{ pts: [[-2, -2], [-0.6, -2], [-0.6, 2], [-2, 2]], k: 0 }, { pts: [[2, -2], [0.6, -2], [0.6, 2], [2, 2]], k: 2 }],
  measure(el, S) { return { v: S.V(el.n[2]) - S.V(el.n[4]), i: el.ti ? el.ti[2] : 0 }; },
  readout(el, S) {
    const t = el.ti || [0, 0, 0, 0, 0];
    return [['Primary V', fmtSI(S.V(el.n[0]) - S.V(el.n[1]), 'V')], ['Primary I', fmtSI(t[0], 'A')], ['Upper half V', fmtSI(S.V(el.n[2]) - S.V(el.n[3]), 'V')], ['Lower half V', fmtSI(S.V(el.n[3]) - S.V(el.n[4]), 'V')], ['Tap', `${Math.round(el.c.props.tap * 100)}%`]];
  },
});

/* ------------------------------------------------------------------ */
/* Sources: controlled sources                                          */
/* ------------------------------------------------------------------ */

function ctrlSource(kind) {
  const vc = kind[0] === 'v', vout = kind[2] === 'v';
  const NAMES = { vcvs: 'Voltage-Controlled Voltage Source', vccs: 'Voltage-Controlled Current Source', ccvs: 'Current-Controlled Voltage Source', cccs: 'Current-Controlled Current Source' };
  const GAIN = { vcvs: ['Gain', 'V/V'], vccs: ['Transconductance', 'S'], ccvs: ['Transresistance', 'Ω'], cccs: ['Current gain', 'A/A'] };
  return {
    name: NAMES[kind], cat: 'Sources', prefix: kind[2] === 'v' ? 'E' : 'G', terms: [[2, -2], [2, 2], [-2, -2], [-2, 2]], box: [-2.5, -2, 3.2, 2], labelOff: [3.4, 0],
    desc: vc ? 'Its output follows the voltage between its control terminals (left, + at the top), times its gain.' : 'Its output follows the current through its control terminals (left, in at the top), times its gain.',
    termNames: ['+', '−', 'C+', 'C−'],
    vsrc: (vc ? 0 : 1) + (vout ? 1 : 0),
    props: [{ key: 'gain', label: GAIN[kind][0], unit: GAIN[kind][1], def: kind === 'vccs' ? 0.01 : kind === 'ccvs' ? 1000 : vc ? 10 : 10 }],
    label: (c) => `×${fmtSI(c.props.gain, GAIN[kind][1], 3)}`,
    draw(g) {
      const f = g.fg;
      g.line(2, -2, 2, -1, g.tc(0)); g.line(2, 1, 2, 2, g.tc(1));
      g.poly([[2, -1], [3, 0], [2, 1], [1, 0]], f, true, g.bg);
      if (vout) { plus(g, 2, -0.42, 0.18, f); minus(g, 2, 0.45, 0.18, f); }
      else { g.line(2, 0.55, 2, -0.2, f); arrowHead(g, 2, -0.5, -Math.PI / 2, f, 0.3); }
      if (vc) {
        g.line(-2, -2, -2, -1.1, g.tc(2)); g.line(-2, 1.1, -2, 2, g.tc(3));
        g.circle(-2, -1.1, 0.12, f, g.bg); g.circle(-2, 1.1, 0.12, f, g.bg);
        plus(g, -1.45, -1.1, 0.18, g.muted); minus(g, -1.45, 1.1, 0.18, g.muted);
      } else {
        g.line(-2, -2, -2, 2, g.sel ? f : g.grad(-2, -2, -2, 2, 2, 3));
        arrowHead(g, -2, 0.35, Math.PI / 2, f, 0.3);
      }
    },
    paths: () => (vc ? [{ pts: [[2, -2], [2, 2]], k: 0 }] : [{ pts: [[2, -2], [2, 2]], k: 0 }, { pts: [[-2, -2], [-2, 2]], k: 2 }]),
    stamp(el, S) {
      const [op, om, cp, cm] = el.n, k = +el.c.props.gain || 0, r = el.vrow;
      if (kind === 'vcvs') { S.VS(r, op, om, 0); if (cp > 0) S.M(r, cp - 1, -k); if (cm > 0) S.M(r, cm - 1, k); }
      else if (kind === 'vccs') S.VCCS(om, op, cp, cm, k);
      else if (kind === 'ccvs') { S.VS(r, cp, cm, 0); S.VS(r + 1, op, om, 0); S.M(r + 1, r, -k); }
      else { S.VS(r, cp, cm, 0); if (om > 0) S.M(om - 1, r, k); if (op > 0) S.M(op - 1, r, -k); }
    },
    accept(el, S) {
      const [, , cp, cm] = el.n, k = +el.c.props.gain || 0, r = el.vrow;
      if (kind === 'vcvs') { const i = S.I(r); el.ti = [i, -i, 0, 0]; }
      else if (kind === 'vccs') { const i = k * (S.V(cp) - S.V(cm)); el.ti = [-i, i, 0, 0]; }
      else if (kind === 'ccvs') { const ic = S.I(r), i = S.I(r + 1); el.ti = [i, -i, ic, -ic]; }
      else { const ic = S.I(r); el.ti = [-k * ic, k * ic, ic, -ic]; }
    },
    measure(el, S) { return { v: S.V(el.n[0]) - S.V(el.n[1]), i: el.ti ? -el.ti[0] : 0 }; },
    readout(el, S) {
      const t = el.ti || [0, 0, 0, 0];
      return [[vc ? 'Control V' : 'Control I', vc ? fmtSI(S.V(el.n[2]) - S.V(el.n[3]), 'V') : fmtSI(t[2], 'A')], ['Output V', fmtSI(S.V(el.n[0]) - S.V(el.n[1]), 'V')], ['Output I', fmtSI(-t[0], 'A')]];
    },
  };
}
for (const k of ['vcvs', 'vccs', 'ccvs', 'cccs']) def(k, ctrlSource(k));

/* ------------------------------------------------------------------ */
/* Switches: a relay                                                   */
/* ------------------------------------------------------------------ */

/* Its coil, then its poles side by side, 4 grid steps apart: each a changeover contact of its own. */
const relayPoles = (c) => ci(c.props.poles ?? 1, 1, 8);
def('relay', {
  name: 'Relay', cat: 'Switches', prefix: 'K', terms: [[-2, -3], [-2, 3], [2, 3], [1, -3], [3, -3]], labelOff: [-3, 0],
  desc: 'A coil (left) that flips its changeover contacts together: each COM to its NC at rest, to its NO while energised.',
  termNames: ['A1', 'A2', 'COM', 'NC', 'NO'],
  termsOf: (c) => [[-2, -3], [-2, 3], ...range(relayPoles(c), (p) => [[2 + 4 * p, 3], [1 + 4 * p, -3], [3 + 4 * p, -3]]).flat()],
  termNameOf: (c, k) => (k < 2 ? ['A1', 'A2'][k] : ['COM', 'NC', 'NO'][(k - 2) % 3] + (relayPoles(c) > 1 ? 1 + Math.floor((k - 2) / 3) : '')),
  box: (c) => [-2.8, -3, 4 * relayPoles(c) - 0.7, 3],
  reactive: true,
  props: [
    { key: 'poles', label: 'Poles', def: 1, min: 1, max: 8, int: true },
    { key: 'r', label: 'Coil resistance', unit: 'Ω', def: 100, min: 1e-3 },
    { key: 'l', label: 'Coil inductance', unit: 'H', def: 0.02, min: 0 },
    { key: 'von', label: 'Pull-in voltage', unit: 'V', def: 3.75, min: 1e-3 },
    { key: 'voff', label: 'Release voltage', unit: 'V', def: 1.5, min: 0 },
  ],
  label: (c) => fmtSI(c.props.von, 'V'),
  draw(g, c, el) {
    const f = g.fg, on = !!el?.st?.on, n = relayPoles(c);
    g.line(-2, -3, -2, -1.2, g.tc(0)); g.line(-2, 1.2, -2, 3, g.tc(1));
    // the coil: four turns, bulging toward the contacts
    g.shape((x) => { for (let i = 0; i < 4; i++) { const y = -1.2 + i * 0.6; x.moveTo(-2, y); x.arc(-2, y + 0.3, 0.3, -Math.PI / 2, Math.PI / 2); } }, g.sel ? f : g.grad(0, -1.2, 0, 1.2, 0, 1));
    g.line(-2.25, -1.3, -2.25, 1.3, f);
    let mx = 0;
    for (let p = 0; p < n; p++) {
      const o = 4 * p, k = 2 + 3 * p, tx = o + (on ? 2.95 : 1.05);
      g.line(o + 2, 3, o + 2, 1, g.tc(k)); g.line(o + 1, -3, o + 1, -1, g.tc(k + 1)); g.line(o + 3, -3, o + 3, -1, g.tc(k + 2));
      g.circle(o + 2, 1, 0.13, f, f); g.circle(o + 1, -1, 0.13, f, g.bg); g.circle(o + 3, -1, 0.13, f, g.bg);
      g.line(o + 2, 1, tx, -0.85, g.sel ? f : g.tc(k), 1.3);
      mx = (o + 2 + tx) / 2;
    }
    for (let x = -1.45; x < mx - 0.1; x += 0.5) g.line(x, -0.05, Math.min(x + 0.25, mx), -0.05, g.muted);
  },
  paths: (c, el) => [{ pts: [[-2, -3], [-2, 3]], k: 0 }, ...range(relayPoles(c), (p) => { const o = 4 * p, x = o + (el?.st?.on ? 3 : 1); return { pts: [[o + 2, 3], [o + 2, 1], [x, -1], [x, -3]], k: 2 + 3 * p }; })],
  init(el) { el.st.on = false; el.st.i = 0; el.st.v = 0; },
  stamp(el, S) {
    const { r, l } = el.c.props, n = el.n;
    el.rl = rlCompanion(el.st, S, +r, +l);
    S.G(n[0], n[1], el.rl.g); S.Isrc(n[0], n[1], el.rl.ih);
    for (let k = 2; k + 2 < n.length; k += 3) S.G(n[k], el.st.on ? n[k + 2] : n[k + 1], GON);
  },
  accept(el, S) {
    const p = el.c.props, n = el.n, st = el.st;
    const v = S.V(n[0]) - S.V(n[1]), i = el.rl.g * v + el.rl.ih;
    st.v = v; st.i = i;
    el.ti = [i, -i];
    for (let k = 2; k + 2 < n.length; k += 3) { const ic = (S.V(n[k]) - S.V(st.on ? n[k + 2] : n[k + 1])) * GON; el.ti.push(ic, st.on ? 0 : -ic, st.on ? -ic : 0); }
    const ve = Math.abs(i) * Math.max(+p.r, 1e-3);
    if (!st.on && ve >= +p.von) st.on = true;
    else if (st.on && ve <= +p.voff) st.on = false;
  },
  measure(el, S) { return { v: S.V(el.n[0]) - S.V(el.n[1]), i: el.ti ? el.ti[0] : 0 }; },
  readout(el, S) {
    const t = el.ti || [0, 0, 0], n = relayPoles(el.c);
    return [['Contact', el.st?.on ? 'NO (energised)' : 'NC (at rest)'], ['Coil V', fmtSI(S.V(el.n[0]) - S.V(el.n[1]), 'V')], ['Coil I', fmtSI(t[0], 'A')], ...range(n, (p) => [n > 1 ? `Contact ${p + 1} I` : 'Contact I', fmtSI(t[2 + 3 * p] || 0, 'A')])];
  },
});

/* ------------------------------------------------------------------ */
/* Outputs                                                             */
/* ------------------------------------------------------------------ */

def('motor', {
  name: 'DC Motor', cat: 'Outputs', prefix: 'M', terms: TWO, box: [-2, -1.2, 2, 1.2], labelOff: [0, -1.4],
  desc: 'Permanent-magnet DC motor: winding resistance and inductance, a back-EMF that grows with its speed, its rotor’s inertia and friction.',
  props: [
    { key: 'r', label: 'Winding resistance', unit: 'Ω', def: 2, min: 1e-3 },
    { key: 'l', label: 'Winding inductance', unit: 'H', def: 1e-3, min: 0 },
    { key: 'k', label: 'Motor constant', unit: 'V·s/rad', def: 0.01, min: 1e-9 },
    { key: 'j', label: 'Rotor inertia', unit: 'kg·m²', def: 1e-6, min: 1e-12 },
    { key: 'b', label: 'Friction', unit: 'N·m·s', def: 1e-6, min: 0 },
    { key: 'load', label: 'Load torque', unit: 'N·m', def: 0, min: 0 },
  ],
  label: (c, el) => (el?.st ? `${Math.round((el.st.w || 0) * 60 / (2 * Math.PI))} rpm` : ''),
  liveLabel: true,
  draw(g, c, el) {
    const f = g.fg;
    g.line(-2, 0, -1.1, 0, g.tc(0)); g.line(1.1, 0, 2, 0, g.tc(1));
    g.circle(0, 0, 1.1, f, g.bg);
    g.text('M', 0, 0.02, { size: 0.95, weight: 600, color: f });
    const th = el?.st?.th || 0;
    g.circle(0.82 * Math.cos(th), 0.82 * Math.sin(th), 0.11, f, f);
  },
  reactive: true,
  init(el) { Object.assign(el.st, { i: 0, v: 0, w: 0, th: 0 }); },
  stamp(el, S) {
    const p = el.c.props;
    el.rl = rlCompanion(el.st, S, +p.r, +p.l, +p.k * el.st.w);
    S.G(el.n[0], el.n[1], el.rl.g); S.Isrc(el.n[0], el.n[1], el.rl.ih);
  },
  accept(el, S) {
    const p = el.c.props, st = el.st, v = S.V(el.n[0]) - S.V(el.n[1]), i = el.rl.g * v + el.rl.ih;
    const e = +p.k * st.w;
    st.v = v - e; st.i = i;
    el.ti = [i, -i];
    if (S.mode !== 'tran') return;
    const J = Math.max(+p.j, 1e-12), T = +p.k * i, tl = (+p.load || 0) * Math.tanh(st.w / 0.5);
    st.w = (st.w + (S.dt * (T - tl)) / J) / (1 + (S.dt * (+p.b || 0)) / J);
    st.th = (st.th + st.w * S.dt) % (2 * Math.PI);
  },
  ...TWO_TERM,
  readout(el, S) {
    const v = S.V(el.n[0]) - S.V(el.n[1]), i = el.ti ? el.ti[0] : 0, w = el.st?.w || 0;
    return [['Voltage', fmtSI(v, 'V')], ['Current', fmtSI(i, 'A')], ['Speed', `${Math.round(w * 60 / (2 * Math.PI))} rpm`], ['Torque', fmtSI(+el.c.props.k * i, 'N·m')], ['Back-EMF', fmtSI(+el.c.props.k * w, 'V')]];
  },
});

def('rgbled', {
  name: 'RGB LED', cat: 'Outputs', prefix: 'D', terms: [[-3, 0], [3, -2], [3, 0], [3, 2]], box: [-3, -2.2, 3, 2.2], labelOff: [-1.2, -1.6], nonlinear: true,
  desc: 'Red, green and blue LEDs in one, with a common cathode or anode: their light mixes.',
  termNames: ['COM', 'R', 'G', 'B'],
  props: [
    { key: 'common', label: 'Common', type: 'select', def: 'cathode', options: ['cathode', 'anode'] },
    { key: 'vfr', label: 'Red forward voltage', unit: 'V', def: 2, min: 0.5 },
    { key: 'vfg', label: 'Green forward voltage', unit: 'V', def: 3, min: 0.5 },
    { key: 'vfb', label: 'Blue forward voltage', unit: 'V', def: 3, min: 0.5 },
  ],
  label: (c) => (c.props.common === 'anode' ? 'CA' : 'CC'),
  vfs: (c) => [+c.props.vfr, +c.props.vfg, +c.props.vfb],
  ends(el, j) { const com = el.n[0], x = el.n[1 + j]; return el.c.props.common === 'anode' ? [com, x] : [x, com]; },
  draw(g, c, el) {
    const f = g.fg, b = [0, 1, 2].map((j) => ledSeen(el, j)), m = Math.max(...b);
    g.line(-3, 0, -1.3, 0, g.tc(0));
    g.poly([[3, -2], [1.6, -2], [0.9, -1.0]], g.tc(1)); g.line(3, 0, 1.35, 0, g.tc(2)); g.poly([[3, 2], [1.6, 2], [0.9, 1.0]], g.tc(3));
    if (m > 0.02) g.glow(0, 0, 1.4 + 1.8 * m, `${Math.round(255 * b[0])},${Math.round(255 * b[1])},${Math.round(255 * b[2])}`, m);
    g.circle(0, 0, 1.35, f, m > 0.02 ? `rgb(${Math.round(60 + 195 * b[0])},${Math.round(60 + 195 * b[1])},${Math.round(60 + 195 * b[2])})` : g.bg);
    ['R', 'G', 'B'].forEach((t, j) => g.text(t, 0.55, -0.75 + j * 0.75, { size: 0.5, weight: 600, color: m > 0.4 ? '#000' : g.muted }));
    g.text(c.props.common === 'anode' ? '+' : '−', -0.6, 0, { size: 0.8, weight: 600, color: m > 0.4 ? '#000' : g.muted });
  },
  paths: () => [
    { pts: [[-3, 0], [-1.35, 0]], k: 0 },
    { pts: [[3, -2], [1.6, -2], [0.9, -1.0]], k: 1 },
    { pts: [[3, 0], [1.35, 0]], k: 2 },
    { pts: [[3, 2], [1.6, 2], [0.9, 1.0]], k: 3 },
  ],
  light: (el) => (el.st.I || []).map(lit),
  init(el) { el.st.vd = [0, 0, 0]; el.st.I = [0, 0, 0]; },
  stamp(el, S) { this.vfs(el.c).forEach((vf, j) => { const [a, k] = this.ends(el, j); dStamp(S, el.st, j, a, k, ledIs(vf), 2 * VT); }); },
  accept(el, S) {
    const I = this.vfs(el.c).map((vf, j) => { const [a, k] = this.ends(el, j); return ledCur(S, a, k, vf); });
    el.st.I = I;
    const sgn = el.c.props.common === 'anode' ? 1 : -1, tot = I[0] + I[1] + I[2];
    el.ti = [sgn * tot, -sgn * I[0], -sgn * I[1], -sgn * I[2]];
  },
  measure(el, S) { return { v: S.V(el.n[1]) - S.V(el.n[0]), i: el.st?.I?.[0] || 0 }; },
  over: ledsOver,
  readout(el) { const I = el.st?.I || [0, 0, 0]; return [['Red', fmtSI(I[0], 'A')], ['Green', fmtSI(I[1], 'A')], ['Blue', fmtSI(I[2], 'A')]]; },
});

/* Optocoupler and vactrol: an LED shining, inside a closed box, on a phototransistor or on a
   light-dependent resistor. The two sides share no wire. */
const OPTO_TERMS = [[-3, -1], [-3, 1], [3, -1], [3, 1]];
function optoCase(g, el, glowOn) {
  const f = g.fg, b = ledSeen(el);
  g.roundRect(-2.2, -2.2, 4.4, 4.4, 0.35, f, g.bg);
  if (b > 0.02 && glowOn) g.glow(-1.1, 0, 1.6, '255,59,48', b * 0.8);
  g.poly([[-3, -1], [-1.1, -1], [-1.1, -0.35]], g.tc(0));
  g.poly([[-3, 1], [-1.1, 1], [-1.1, 0.35]], g.tc(1));
  g.poly([[-1.65, -0.35], [-0.55, -0.35], [-1.1, 0.35]], f, true, b > 0.02 ? `rgba(255,59,48,${b})` : g.bg);
  g.line(-1.65, 0.35, -0.55, 0.35, f);
  const ac = b > 0.02 ? 'rgb(255,59,48)' : f;
  for (const dy of [-0.35, 0.3]) { g.line(-0.35, dy, 0.25, dy, ac); arrowHead(g, 0.4, dy, 0, ac, 0.25); }
}
const optoLed = (el, S) => junction(S.V(el.n[0]) - S.V(el.n[1]), ledIs(+el.c.props.vf), 2 * VT, 0, LED_RS);
const optoLight = (el) => lit(el.st.If || 0);
const optoLedProps = [{ key: 'vf', label: 'Forward voltage @10 mA', unit: 'V', def: 1.2, min: 0.5 }];

const OPTO_VS = 0.15;                                  // (how soon the output transistor saturates)
def('optocoupler', {
  name: 'Optocoupler', cat: 'Semiconductors', prefix: 'U', terms: OPTO_TERMS, box: [-3, -2.2, 3, 2.2], labelOff: [0, -2.5], nonlinear: true,
  desc: 'An LED and a phototransistor in one closed box: current through the LED (left) lets the transistor (right, collector at the top) conduct, its current transfer ratio times as much. The two sides share no wire.',
  termNames: ['A', 'K', 'C', 'E'],
  props: [...optoLedProps, { key: 'ctr', label: 'Current transfer ratio', def: 1, min: 0 }],
  label: (c) => `CTR ${Math.round(+c.props.ctr * 100)}%`,
  draw(g, c, el) {
    const f = g.fg;
    optoCase(g, el, true);
    g.line(0.9, -0.75, 0.9, 0.75, f, 1.5);
    g.poly([[3, -1], [1.6, -1], [1.6, -0.75], [0.9, -0.3]], g.tc(2));
    g.poly([[3, 1], [1.6, 1], [1.6, 0.75], [0.9, 0.3]], g.tc(3));
    arrowHead(g, 1.5, 0.68, Math.atan2(0.38, 0.6), f, 0.3);
  },
  paths: () => [
    { pts: [[-3, -1], [-1.1, -1], [-1.1, 0.35]], k: 0 },
    { pts: [[3, -1], [1.6, -1], [1.6, -0.75], [0.9, -0.3], [0.9, 0.3], [1.6, 0.75], [1.6, 1], [3, 1]], k: 2 },
  ],
  out(el, vce, If) {
    const k = Math.max(+el.c.props.ctr, 0), Ip = Math.max(If, 0);
    const th = Math.tanh(vce / OPTO_VS);
    return { ic: k * Ip * th, dIf: If > 0 ? k * th : 0, dV: (k * Ip * (1 - th * th)) / OPTO_VS, vce };
  },
  light: optoLight,
  init(el) { el.st.vce = 0; el.st.If = 0; el.st.Ic = 0; },
  stamp(el, S) {
    const [a, kk, c, e] = el.n, [If, gl] = optoLed(el, S), gL = gl + 1e-12;
    /* Saturated, the output is a flat current: Newton would leap far past where it bends. So V_CE moves
       at most half its way (or 4 × its bend) at a time, from where it was. */
    let vce = S.V(c) - S.V(e);
    const old = el.st.vce ?? 0, lim = Math.max(4 * OPTO_VS, 0.5 * Math.abs(old));
    if (Math.abs(vce - old) > lim) { vce = old + Math.sign(vce - old) * lim; S.limited = true; }
    el.st.vce = vce;
    const o = this.out(el, vce, If), ga = o.dIf * gl;
    S.NL([a, kk, c, e], [If, -If, o.ic, -o.ic],
      [[gL, -gL, 0, 0], [-gL, gL, 0, 0], [ga, -ga, o.dV, -o.dV], [-ga, ga, -o.dV, o.dV]],
      [S.V(a), S.V(kk), S.V(e) + vce, S.V(e)]);
    S.G(c, e, 1e-10);                                  // (its dark current)
  },
  accept(el, S) {
    const [If] = optoLed(el, S), o = this.out(el, S.V(el.n[2]) - S.V(el.n[3]), If), ic = o.ic + 1e-10 * o.vce;
    el.st.If = If; el.st.Ic = ic;
    el.ti = [If, -If, ic, -ic];
  },
  over: (el) => (el.st.If || 0) > 0.06,
  measure(el, S) { return { v: S.V(el.n[2]) - S.V(el.n[3]), i: el.st?.Ic || 0 }; },
  readout(el, S) { return [['LED current', fmtSI(el.st?.If || 0, 'A')], ['Output current', fmtSI(el.st?.Ic || 0, 'A')], ['V_CE', fmtSI(S.V(el.n[2]) - S.V(el.n[3]), 'V')]]; },
});

/* ---------- fixed voltage regulators ----------
   The 78xx (positive) and the 79xx (negative), after Fairchild's datasheets: 2 V of dropout at 1 A, a few milliamps for themselves out of GND, at most 2.2 A,
   and less when much voltage lies across them (they protect themselves): isc is what is left at 35 V. A little of the input's ripple comes through (rr).
   Worked out as the voltage at OUT for the current drawn, so that Newton never meets a flat current: y = f(I, x), y the output and x the input as seen
   from GND, both positive for the 79xx too (p turns them round). Past the limit it falls by 100 Ω; backwards, it hardly takes anything. */
const REG_V = ['5', '6', '8', '9', '12', '15', '18', '24'], REG_DROP = 1.6, REG_DR = 0.4;
const softMin = (a, b, w) => { const d = a - b, s = Math.hypot(d, w); return [(a + b - s) / 2, (1 - d / s) / 2]; };     // (and how much of a's change comes through)
const softPos = (a, w) => { const s = Math.hypot(a, w); return [(a + s) / 2, (1 + a / s) / 2]; };
function regulator(neg) {
  const p = neg ? -1 : 1, k = neg ? { iq: 3e-3, isc: 0.3, ro: 7e-3, rr: 1e-3 } : { iq: 5e-3, isc: 0.23, ro: 6e-3, rr: 2.2e-4 }, gy = neg ? -3 : 3;
  const vMax = (c) => (+c.props.v >= 24 ? 40 : 35), at = (S, el) => { const [i, g, o] = el.n, v0 = S.V(g); return [p * (S.V(i) - v0), p * (S.V(o) - v0), -p * S.I(el.vrow)]; };
  return {
    name: neg ? 'Negative Regulator (7905)' : 'Positive Regulator (7805)', cat: 'Semiconductors', prefix: 'U', terms: [[-3, 0], [0, gy], [3, 0]], termNames: ['IN', 'GND', 'OUT'], nonlinear: true, vsrc: 1,
    box: neg ? [-3, -3, 3, 1.5] : [-3, -1.5, 3, 3], labelOff: [0, neg ? 2.4 : -1.9],
    desc: neg ? 'Makes a steady −5 V (or another voltage) out of a more negative one. Its input has to be about 2 V further from zero than its output.' : 'Makes a steady 5 V (or another voltage) out of a higher one. Its input has to be about 2 V above its output.',
    props: [{ key: 'v', label: 'Output voltage', unit: 'V', type: 'select', def: '5', options: REG_V }],
    label: () => '',
    draw(g, c) {
      const f = g.fg, y = neg ? -1.5 : 1.5;
      g.line(-3, 0, -2, 0, g.tc(0)); g.line(2, 0, 3, 0, g.tc(2)); g.line(0, y, 0, gy, g.tc(1));
      g.poly([[-2, -1.5], [2, -1.5], [2, 1.5], [-2, 1.5]], f, true, g.bg);
      g.text((neg ? '79' : '78') + String(c.props.v).padStart(2, '0'), 0, neg ? 0.75 : -0.75, { size: 0.85, weight: 600, color: f });
      g.text('IN', -1.75, 0, { size: 0.5, color: g.muted, align: 'left' }); g.text('OUT', 1.75, 0, { size: 0.5, color: g.muted, align: 'right' }); g.text('GND', 0, neg ? -1.05 : 1.05, { size: 0.5, color: g.muted });
    },
    paths: () => [{ pts: [[-3, 0], [3, 0]], k: 0 }, { pts: [[0, neg ? -1.5 : 1.5], [0, gy]], k: 1 }],
    init(el) { el.st.lim = 2.2; },
    /** Its output for a current I and an input x, and its slopes: [y, dy/dI, dy/dx]. */
    curve(c, I, x, lim) {
      const v = +c.props.v || 5, [up, u] = softPos(x - REG_DROP, 0.05), a = v + k.rr * (x - v - 5) - k.ro * I, b = up - REG_DR * I, [y, wa] = softMin(a, b, 0.05);
      const [m, dm] = softPos(I - lim, 0.01), [r, dr] = softPos(-I, 1e-7);
      return [y - 100 * m + 1e4 * r, -wa * k.ro - (1 - wa) * REG_DR - 100 * dm - 1e4 * dr, wa * k.rr + (1 - wa) * u];
    },
    limit: (d) => 2.2 - (2.2 - k.isc) * clamp((d - 10) / 25, 0, 1),
    stamp(el, S) {
      const [i, g, o] = el.n, r = el.vrow, [x, , I] = at(S, el), [y, dI, dx] = this.curve(el.c, I, x, el.st.lim), t = Math.tanh(x / 2), q = k.iq * t, gq = (k.iq * (1 - t * t)) / 2 + 1e-9;
      S.M(o - 1, r, 1); S.M(i - 1, r, -1); S.M(r, o - 1, 1); S.M(r, g - 1, -1);
      S.M(r, r, dI); S.M(r, i - 1, -dx); S.M(r, g - 1, dx); S.R(r, p * (y - dI * I - dx * x));
      S.NL([i, g], [p * q, -p * q], [[gq, -gq], [-gq, gq]], [S.V(i), S.V(g)]);
    },
    accept(el, S) {
      const [x, y, I] = at(S, el), q = k.iq * Math.tanh(x / 2), st = el.st;
      st.lim = this.limit(x - y); st.x = x; st.I = I; st.p = (x - y) * I + x * q; st.low = x - REG_DROP - REG_DR * I < (+el.c.props.v || 5) - 0.02;
      el.ti = [p * (I + q), -p * q, -p * I];
    },
    over: (el) => (el.st.x || 0) > vMax(el.c),
    measure: (el, S) => ({ v: S.V(el.n[2]) - S.V(el.n[1]), i: el.ti ? -el.ti[2] : 0 }),
    readout(el, S) { const v0 = S.V(el.n[1]); return [['Input', fmtSI(S.V(el.n[0]) - v0, 'V')], ['Output', fmtSI(S.V(el.n[2]) - v0, 'V')], ['Output current', fmtSI(el.ti ? -el.ti[2] : 0, 'A')], ['Power loss', fmtSI(el.st.p || 0, 'W')], ...(el.st.low ? [['Input voltage', 'too low']] : [])]; },
  };
}
def('reg78', regulator(false));
def('reg79', regulator(true));

/* The vactrol's resistance falls with the light, nearly as 1 / current: its resistance at 10 mA
   times (10 mA / I)^0.85, never above its dark resistance. It follows the light in about 3 ms and
   lets go in about 30 ms, as a real one does (in time; worked out at once in the other analyses). */
const VAC_ON = 3e-3, VAC_OFF = 30e-3;
function vacG(c, If) {
  const ron = Math.max(+c.props.ron, 1e-3), roff = Math.max(+c.props.roff, ron);
  return 1 / roff + (If > 0 ? Math.pow(If / 0.01, 0.85) / ron : 0);
}
def('vactrol', {
  name: 'Vactrol', cat: 'Semiconductors', prefix: 'U', terms: OPTO_TERMS, box: [-3, -2.2, 3, 2.2], labelOff: [0, -2.5], nonlinear: true,
  desc: 'An LED and a light-dependent resistor in one closed box: the more current through the LED (left), the lower the resistance (right). It follows the light in a few milliseconds and lets go more slowly. The two sides share no wire.',
  termNames: ['A', 'K', 'R1', 'R2'],
  props: [...optoLedProps, { key: 'ron', label: 'Resistance at 10 mA', unit: 'Ω', def: 500, min: 1e-3 }, { key: 'roff', label: 'Dark resistance', unit: 'Ω', def: 10e6, min: 1 }],
  label: (c) => fmtSI(+c.props.ron, 'Ω'),
  liveLabel: false,
  draw(g, c, el) {
    const f = g.fg, ctx = g.ctx;
    optoCase(g, el, true);
    g.poly([[3, -1], [1.3, -1], [1.3, -0.8]], g.tc(2));
    g.poly([[3, 1], [1.3, 1], [1.3, 0.8]], g.tc(3));
    ctx.save(); ctx.translate(1.3, 0); ctx.rotate(Math.PI / 2); ctx.scale(0.8, 0.8);
    const lw = g.lw; g.lw = lw / 0.8; resistorBody(g, 2, 3); g.lw = lw;
    ctx.restore();
  },
  paths: () => [
    { pts: [[-3, -1], [-1.1, -1], [-1.1, 0.35]], k: 0 },
    { pts: [[3, -1], [1.3, -1], [1.3, 1], [3, 1]], k: 2 },
  ],
  light: optoLight,
  init(el) { el.st.g = 1 / Math.max(+el.c.props.roff, 1); el.st.If = 0; },
  gNow(el, S) { return S.mode === 'tran' ? el.st.g ?? vacG(el.c, 0) : vacG(el.c, optoLed(el, S)[0]); },
  stamp(el, S) {
    const [a, k, r1, r2] = el.n, [If, gl] = optoLed(el, S), v = S.V(a) - S.V(k), gL = gl + 1e-12;
    S.G(a, k, gL); S.Isrc(a, k, If - gL * v);
    S.G(r1, r2, this.gNow(el, S));
  },
  accept(el, S) {
    const [If] = optoLed(el, S), st = el.st, tg = vacG(el.c, If);
    if (S.mode === 'tran') st.g += (tg - st.g) * (1 - Math.exp(-S.dt / (tg > st.g ? VAC_ON : VAC_OFF)));
    else st.g = tg;
    st.If = If;
    const i = st.g * (S.V(el.n[2]) - S.V(el.n[3]));
    el.ti = [If, -If, i, -i];
  },
  over: (el) => (el.st.If || 0) > 0.04,
  measure(el, S) { return { v: S.V(el.n[2]) - S.V(el.n[3]), i: el.ti ? el.ti[2] : 0 }; },
  readout(el) { return [['LED current', fmtSI(el.st?.If || 0, 'A')], ['Resistance', fmtSI(1 / (el.st?.g || 1e-12), 'Ω')]]; },
});

/* 7-segment displays: segments a–g and the point, each an LED to (or from) the common pin. */
const SEG_LINES = [[-0.7, -2.05, 0.7, -2.05], [1.05, -1.72, 1.05, -0.33], [1.05, 0.33, 1.05, 1.72], [0.7, 2.05, -0.7, 2.05], [-1.05, 1.72, -1.05, 0.33], [-1.05, -0.33, -1.05, -1.72], [-0.7, 0, 0.7, 0]];
const SEG_TAGS = [[0, -2.55], [1.52, -1.02], [1.52, 1.02], [0, 2.55], [-1.52, 1.02], [-1.52, -1.02], [0, -0.42]];   // where each segment's letter goes
function seg7() {
  const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'];
  const isCA = (c) => c.props?.common === 'anode';
  return {
    name: '7-Segment Display', cat: 'Outputs', prefix: 'DS', nonlinear: true,
    terms: [...names.map((_, i) => [-4, i - 4]), [0, 6]], box: [-4, -5, 3, 6], labelOff: [0, -5.3],
    desc: 'Seven segments and a point, each an LED between its pin and the common pin (bottom): a common cathode or a common anode.',
    termNames: [...names, 'COM'],
    termNameOf: (c, k) => (k === 8 ? (isCA(c) ? 'CA' : 'CC') : names[k]),
    props: [
      { key: 'common', label: 'Common', type: 'select', def: 'cathode', options: ['cathode', 'anode'] },
      { key: 'color', label: 'Color', type: 'select', def: 'red', options: Object.keys(LED_COLORS) },
      { key: 'vf', label: 'Forward voltage @10 mA', unit: 'V', def: 2, min: 0.5 },
    ],
    label: (c) => (isCA(c) ? 'CA' : 'CC'),
    ends(el, j) { return isCA(el.c) ? [el.n[8], el.n[j]] : [el.n[j], el.n[8]]; },
    draw(g, c, el) {
      const f = g.fg, rgb = LED_COLORS[c.props.color] || LED_COLORS.red;
      g.line(0, 5, 0, 6, g.tc(8));
      g.roundRect(-3, -5, 6, 10, 0.4, f, g.bg);
      names.forEach((n, i) => { g.line(-4, i - 4, -3, i - 4, g.tc(i)); g.text(n, -2.75, i - 4, { size: 0.42, align: 'left', color: g.muted, rotate: true }); });
      const sk = (x, y) => [x + 0.35 - y * 0.12, y];
      SEG_LINES.forEach((s, i) => {
        const b = ledSeen(el, i), [x1, y1] = sk(s[0], s[1]), [x2, y2] = sk(s[2], s[3]);
        if (b > 0.02) g.glow((x1 + x2) / 2, (y1 + y2) / 2, 1.3, rgb, b * 0.7);
        g.line(x1, y1, x2, y2, b > 0.02 ? `rgba(${rgb},${0.15 + 0.85 * b})` : 'rgba(128,128,128,0.22)', 3.2);
        const [lx, ly] = sk(...SEG_TAGS[i]);
        g.text(names[i], lx, ly, { size: 0.4, color: g.muted, rotate: true });
      });
      const bp = ledSeen(el, 7), [px, py] = sk(1.55, 2.1);
      g.text('dp', ...sk(1.55, 2.62), { size: 0.36, color: g.muted, rotate: true });
      g.circle(px, py, 0.18, bp > 0.02 ? `rgb(${rgb})` : g.muted, bp > 0.02 ? `rgba(${rgb},${0.15 + 0.85 * bp})` : 'rgba(128,128,128,0.22)');
    },
    paths: () => [...names.map((_, i) => ({ pts: [[-4, i - 4], [-3, i - 4]], k: i })), { pts: [[0, 6], [0, 5]], k: 8 }],     // (dots on its leads only: inside, they would run across the digit)
    light: (el) => (el.st.I || []).map(lit),
    init(el) { el.st.vd = new Array(8).fill(0); el.st.I = new Array(8).fill(0); },
    stamp(el, S) { const Is = ledIs(+el.c.props.vf); for (let j = 0; j < 8; j++) { const [a, k] = this.ends(el, j); dStamp(S, el.st, j, a, k, Is, 2 * VT); } },
    accept(el, S) {
      const I = names.map((_, j) => { const [a, k] = this.ends(el, j); return ledCur(S, a, k, +el.c.props.vf); });
      el.st.I = I;
      const s = isCA(el.c) ? 1 : -1;
      el.ti = [...I.map((i) => -s * i), s * I.reduce((a, b) => a + b, 0)];
    },
    measure(el) { return { v: 0, i: el.st?.I?.reduce((a, b) => a + b, 0) || 0 }; },
    over: ledsOver,
    readout(el) { const I = el.st?.I || []; return [['Lit', names.filter((_, i) => lit(I[i] || 0) > 0.05).join(' ') || '—'], ['Total current', fmtSI(I.reduce((a, b) => a + b, 0), 'A')]]; },
  };
}
def('seg7', seg7());

/* Parts that became others (files and part netlists that name them still open): the old type, the
   new one and what it is set to. */
const TYPE_ALIASES = { seg7cc: ['seg7', { common: 'cathode' }], seg7ca: ['seg7', { common: 'anode' }] };
/** A part of an old type, made the part it became (in place); its sheet's parts too. */
function upgradeComp(c) {
  const a = TYPE_ALIASES[c?.type];
  if (a) { c.type = a[0]; c.props = { ...defaultProps(a[0]), ...(c.props || {}), ...a[1] }; }
  // (a value that came later: a part from before has it as it was then)
  for (const p of TYPES[c?.type]?.props || []) if ('old' in p && (c.props ||= {})[p.key] === undefined) c.props[p.key] = p.old;
  for (const k of c?.sheet?.components || []) upgradeComp(k);
  return c;
}

/* An LED matrix: an LED at every crossing of a row and a column (anodes on the rows, or cathodes). */
const mxRC = (c) => [ci(c.props.rows, 1, 16), ci(c.props.cols, 1, 16)];
function mxGeom(c) {
  const [R, C] = mxRC(c), x0 = -Math.floor((C - 1) / 2), y0 = -Math.floor((R - 1) / 2);
  return { R, C, x0, y0 };
}
def('ledmatrix', {
  name: 'LED Matrix', cat: 'Outputs', prefix: 'DS', nonlinear: true,
  labelOff(c) { const { R, C, x0, y0 } = mxGeom(c); return [x0 + (C - 1) / 2, y0 + R - 1 + 1.3]; },
  desc: 'Rows (left) and columns (top) with an LED at every crossing: drive a row and a column to light it.',
  props: [
    { key: 'rows', label: 'Rows', def: 5, min: 1, max: 16, int: true },
    { key: 'cols', label: 'Columns', def: 5, min: 1, max: 16, int: true },
    { key: 'dir', label: 'On the rows', type: 'select', def: 'anodes', options: ['anodes', 'cathodes'] },
    { key: 'color', label: 'Color', type: 'select', def: 'red', options: Object.keys(LED_COLORS) },
    { key: 'vf', label: 'Forward voltage @10 mA', unit: 'V', def: 2, min: 0.5 },
  ],
  label: () => '',
  termsOf(c) { const { R, C, x0, y0 } = mxGeom(c); return [...range(R, (r) => [x0 - 2, y0 + r]), ...range(C, (k) => [x0 + k, y0 - 2])]; },
  termNameOf(c, k) { const R = mxRC(c)[0]; return k < R ? 'R' + (k + 1) : 'C' + (k - R + 1); },
  box(c) { const { R, C, x0, y0 } = mxGeom(c); return [x0 - 2, y0 - 2, x0 + C - 1 + 0.7, y0 + R - 1 + 0.7]; },
  ends(el, r, k) { const R = mxRC(el.c)[0], row = el.n[r], col = el.n[R + k]; return el.c.props.dir === 'cathodes' ? [col, row] : [row, col]; },
  draw(g, c, el) {
    const { R, C, x0, y0 } = mxGeom(c), f = g.fg, rgb = LED_COLORS[c.props.color] || LED_COLORS.red;
    for (let r = 0; r < R; r++) g.line(x0 - 2, y0 + r, x0 - 0.7, y0 + r, g.tc(r));
    for (let k = 0; k < C; k++) g.line(x0 + k, y0 - 2, x0 + k, y0 - 0.7, g.tc(R + k));
    g.roundRect(x0 - 0.7, y0 - 0.7, C - 1 + 1.4, R - 1 + 1.4, 0.3, f, g.bg);
    for (let r = 0; r < R; r++) for (let k = 0; k < C; k++) {
      const b = ledSeen(el, r * C + k), x = x0 + k, y = y0 + r;
      if (b > 0.02) g.glow(x, y, 0.9, rgb, b * 0.8);
      g.circle(x, y, 0.34, b > 0.25 ? `rgb(${rgb})` : g.muted, b > 0.02 ? `rgba(${rgb},${0.1 + 0.9 * b})` : 'rgba(128,128,128,0.16)');
    }
  },
  paths: () => [],
  light: (el) => (el.st.I || []).map(lit),
  init(el) { const [R, C] = mxRC(el.c); el.st.vd = new Array(R * C).fill(0); el.st.I = new Array(R * C).fill(0); },
  stamp(el, S) {
    const [R, C] = mxRC(el.c), Is = ledIs(+el.c.props.vf);
    if (el.st.vd.length !== R * C) this.init(el);
    for (let r = 0; r < R; r++) for (let k = 0; k < C; k++) { const [a, b] = this.ends(el, r, k); dStamp(S, el.st, r * C + k, a, b, Is, 2 * VT); }
  },
  accept(el, S) {
    const [R, C] = mxRC(el.c), vf = +el.c.props.vf, ti = new Array(R + C).fill(0), cath = el.c.props.dir === 'cathodes';
    const I = new Array(R * C);
    for (let r = 0; r < R; r++) for (let k = 0; k < C; k++) {
      const [a, b] = this.ends(el, r, k), i = ledCur(S, a, b, vf);
      I[r * C + k] = i;
      ti[r] += cath ? -i : i; ti[R + k] += cath ? i : -i;
    }
    el.st.I = I; el.ti = ti;
  },
  measure(el) { return { v: 0, i: (el.st?.I || []).reduce((a, b) => a + b, 0) }; },
  over: ledsOver,
  readout(el) { const I = el.st?.I || []; return [['LEDs lit', String(I.filter((i) => lit(i) > 0.05).length)], ['Total current', fmtSI(I.reduce((a, b) => a + b, 0), 'A')]]; },
});

TYPES.ledmatrix.terms = TYPES.ledmatrix.termsOf({ props: defaultProps('ledmatrix') });     // (its pins with the default size: for the part format's list)

/* Buzzers. The active one (type buzzer) has its own oscillator: it plays its note while the voltage
   on it reaches its turn-on voltage. The passive one (type buzzer_a, the name it had first) sounds
   whatever it is driven with, its pitch from the signal's own frequency. */
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NOTES = []; for (let o = 3; o <= 7; o++) for (const n of NOTE_NAMES) NOTES.push(n + o);
const noteHz = (n) => { const i = NOTES.indexOf(n); return i < 0 ? 440 : 440 * 2 ** ((i + 36 - 57) / 12); };
function buzzerDraw(g, el, on) {
  const f = g.fg;
  g.line(-2, 0, -1, 0, g.tc(0)); g.line(1, 0, 2, 0, g.tc(1));
  if (on) g.glow(0, -0.2, 1.8, '10,132,255', 0.5);
  g.shape((x) => { x.moveTo(-1, 0.4); x.arc(0, 0.4, 1, Math.PI, 0); x.closePath(); }, f, g.bg);
  g.line(-1, 0.4, 1, 0.4, f);
  g.text('♪', 0, -0.05, { size: 0.8, color: on ? g.on : g.muted });
  if (on) for (const r of [1.4, 1.85]) g.shape((x) => x.arc(0, 0.4, r, -Math.PI * 0.75, -Math.PI * 0.25), g.on);
}
const buzzerProps = (extra) => [{ key: 'r', label: 'Resistance', unit: 'Ω', def: 200, min: 1e-3 }, ...extra, { key: 'vol', label: 'Volume', type: 'range', def: 0.5, min: 0, max: 1, step: 0.05 }];
def('buzzer', {
  name: 'Active Buzzer', cat: 'Outputs', prefix: 'BZ', terms: TWO, box: [-2, -2, 2, 0.6], labelOff: [0, 1],
  desc: 'Plays its note while the voltage on it reaches its turn-on voltage.',
  props: buzzerProps([{ key: 'note', label: 'Note', type: 'select', def: 'A4', options: NOTES }, { key: 'von', label: 'Turn-on voltage', unit: 'V', def: 1.5, min: 0 }]),
  label: (c) => `${c.props.note} · ${Math.round(noteHz(c.props.note))} Hz`,
  on: (el, S) => Math.abs(S.V(el.n[0]) - S.V(el.n[1])) >= +el.c.props.von,
  draw(g, c, el, S) { buzzerDraw(g, el, !!(el && S && this.on(el, S))); },
  stamp(el, S) { S.G(el.n[0], el.n[1], 1 / Math.max(+el.c.props.r, 1e-3)); },
  accept(el, S) { const i = (S.V(el.n[0]) - S.V(el.n[1])) / Math.max(+el.c.props.r, 1e-3); el.ti = [i, -i]; },
  sound(el, S) { return this.on(el, S) ? { f: noteHz(el.c.props.note), vol: +el.c.props.vol, type: 'square' } : null; },
  ...TWO_TERM,
});
def('buzzer_a', {
  name: 'Passive Buzzer', cat: 'Outputs', prefix: 'BZ', terms: TWO, box: [-2, -2, 2, 0.6], labelOff: [0, 1],
  desc: 'Sounds whatever it is driven with: its pitch follows the frequency of the signal on it.',
  props: buzzerProps([]),
  label: (c, el) => (el?.st?.f && el.st.live ? `${Math.round(el.st.f)} Hz` : ''),
  liveLabel: true,
  draw(g, c, el) { buzzerDraw(g, el, !!el?.st?.live); },
  init(el) { Object.assign(el.st, { hi: 0, lo: 0, prev: 0, tc: -1, f: 0, live: false }); },
  stamp(el, S) { S.G(el.n[0], el.n[1], 1 / Math.max(+el.c.props.r, 1e-3)); },
  accept(el, S) {
    const v = S.V(el.n[0]) - S.V(el.n[1]), st = el.st, r = Math.max(+el.c.props.r, 1e-3);
    el.ti = [v / r, -v / r];
    if (S.mode !== 'tran') return;
    const k = Math.min(1, S.dt * 10);                   // (the envelope forgets in about 0.1 s)
    st.hi = Math.max(v, st.hi - (st.hi - v) * k); st.lo = Math.min(v, st.lo + (v - st.lo) * k);
    const mid = (st.hi + st.lo) / 2, swing = st.hi - st.lo;
    if (st.prev < mid && v >= mid && swing > 0.5) {
      if (st.tc >= 0) { const f = 1 / Math.max(S.t - st.tc, 1e-6); st.f = st.f ? st.f + (f - st.f) * 0.5 : f; }
      st.tc = S.t;
    }
    st.prev = v;
    st.live = swing > 0.5 && st.tc >= 0 && S.t - st.tc < Math.max(0.05, 3 / Math.max(st.f, 1)) && st.f >= 20;
  },
  sound(el) { return el.st?.live ? { f: clamp(el.st.f, 20, 12000), vol: +el.c.props.vol, type: 'square' } : null; },
  ...TWO_TERM,
});

/* A speaker: it plays the very signal on it, whatever its shape. Each step of circuit time the
   voltage on it is sampled at the sound card's rate (through a 20 Hz high-pass, as a speaker's cone
   passes no DC) into a ring; each frame what is new goes to the sound card's own thread (SPK_PLAYER),
   which plays it, at the speed the circuit runs. */
const SPK_RING = 1 << 15;
/** Voltage v on a speaker at the end of a step: into its ring, at the sound card's rate (vfs: full scale). */
function hearSpeaker(st, S, v, vfs) {
  const sr = Sound.rate || 48000;
  if (st.sr !== sr || st.nt < 0 || S.t <= st.pt) { st.sr = sr; st.nt = S.t; st.pt = S.t - S.dt; st.pv = v; }   // (a new start, or time went back)
  const ts = 1 / sr, k = 1 / (1 + 2 * Math.PI * 20 * ts), R = st.ring;
  while (st.nt <= S.t) {
    const x = (st.pv + (v - st.pv) * ((st.nt - st.pt) / (S.t - st.pt))) / vfs;
    st.hy = k * (st.hy + x - st.hx); st.hx = x;
    R[st.w & (SPK_RING - 1)] = st.hy; st.w++;
    if (st.cap) { if (st.capN === st.cap.length) { const b = new Float32Array(st.cap.length * 2); b.set(st.cap); st.cap = b; } st.cap[st.capN++] = st.hy; }   // (rendering: js/app.js)
    st.amp = Math.max(Math.abs(st.hy), st.amp * 0.9995);
    st.nt += ts;
  }
  st.pt = S.t; st.pv = v;
  st.live = st.amp > 0.01;
}
def('speaker', {
  name: 'Speaker', cat: 'Outputs', prefix: 'LS', terms: TWO, box: [-2, -2.2, 2, 0.6], labelOff: [0, 1],
  desc: 'Plays the signal on it through your speakers, whatever its shape, while the circuit runs.',
  props: [
    { key: 'r', label: 'Resistance', unit: 'Ω', def: 8, min: 1e-3 },
    { key: 'vfs', label: 'Full-scale voltage', unit: 'V', def: 5, min: 1e-3 },
    { key: 'vol', label: 'Volume', type: 'range', def: 0.5, min: 0, max: 1, step: 0.05 },
    { key: 'rlen', label: 'Render length', unit: 's', def: 10, min: 0.01 },
  ],
  label: (c) => fmtSI(+c.props.r, 'Ω'),
  inspect(app, host, c) { app.inspectSpeaker(host, c); },
  draw(g, c, el) {
    const f = g.fg, on = !!el?.st?.live;
    g.line(-2, 0, -0.6, 0, g.tc(0)); g.line(0.6, 0, 2, 0, g.tc(1));
    g.roundRect(-0.6, -0.45, 1.2, 0.9, 0.1, f, g.bg);
    g.poly([[-0.6, -0.45], [-1.3, -1.5], [1.3, -1.5], [0.6, -0.45]], f, true, on ? 'rgba(10,132,255,0.25)' : g.bg);
    if (on) for (const r of [0.5, 0.95]) g.shape((x) => x.arc(0, -1.5, r, -Math.PI * 0.8, -Math.PI * 0.2), g.on);
  },
  init(el) { Object.assign(el.st, { ring: new Float32Array(SPK_RING), w: 0, sent: 0, nt: -1, pt: 0, pv: 0, hx: 0, hy: 0, sr: 0, live: false, amp: 0 }); },
  stamp(el, S) { S.G(el.n[0], el.n[1], 1 / Math.max(+el.c.props.r, 1e-3)); },
  accept(el, S) {
    const v = S.V(el.n[0]) - S.V(el.n[1]), st = el.st, r = Math.max(+el.c.props.r, 1e-3);
    el.ti = [v / r, -v / r];
    if (S.mode !== 'tran' || !st.ring) return;
    hearSpeaker(st, S, v, Math.max(+el.c.props.vfs, 1e-3));
  },
  stream: true,
  sound(el) { return el.st?.ring ? { stream: el.st, vol: +el.c.props.vol } : null; },
  ...TWO_TERM,
});
/* The speaker's player, run on the sound card's thread (an AudioWorklet; where there is none, a
   ScriptProcessor with a long buffer runs the same code). It keeps its own ring of the samples it is
   sent and plays them a moment behind the newest, at the speed the circuit is asked to run at. When the
   computer can't keep that up, it plays slower, as slowly as the samples come; when it can again, it
   goes back to the asked speed and never above it: what was lost stays lost, nothing is hurried. */
const SPK_PLAYER = `
class SpkCore {
  constructor(sr) {
    this.sr = sr; this.N = 1 << 18; this.R = new Float32Array(this.N); this.w = 0; this.r = 0; this.ro = 0; this.xf = 0; this.per = 0; this.on = false;
    this.lag = 0.08; this.g = 0; this.wait = true;
    this.hint = 1; this.v = 1; this.est = 1; this.got = 0; this.played = 0; this.music = false; this.rep = 0; this.k = 1 - Math.exp(-1 / (0.1 * sr));
  }
  /* Samples (circuit time, at the sound card's rate), or { hint: how fast the circuit is asked to run
     (circuit seconds a second), music: it carries a sound file }. */
  push(d) {
    if (!d.length && d.hint !== undefined) {
      if (Math.abs(d.hint / this.hint - 1) > 0.005) { this.v = this.est = d.hint; this.got = this.played = 0; }
      this.hint = d.hint; this.music = d.music; this.lag = Math.max(this.lag, d.music ? 0.2 : 0.08);
      return;
    }
    const M = this.N - 1;
    for (let i = 0; i < d.length; i++) this.R[(this.w + i) & M] = d[i];
    this.w += d.length; this.got += d.length; this.per = -1;
    this.rep = !this.music && this.est < 0.95 && this.per_() ? 12 : Math.max(0, this.rep - 1);
  }
  /* A whole number of cycles at the end (in samples), from the wave's rising crossings of its middle:
     only when the sound really repeats (its last stretch matches the one before it), else 0. */
  period() {
    const R = this.R, M = this.N - 1, w = this.w, m = Math.min(w, 8192);
    if (m < 64) return 0;
    let lo = Infinity, hi = -Infinity;
    for (let j = w - m; j < w; j++) { const x = R[j & M]; if (x < lo) lo = x; if (x > hi) hi = x; }
    if (hi - lo < 1e-5) return 0;
    const mid = (lo + hi) / 2, hy = (hi - lo) * 0.1, ups = [];
    let below = R[(w - m) & M] < mid - hy;
    for (let j = w - m + 1; j < w; j++) { const x = R[j & M]; if (below && x >= mid) { ups.push(j); below = false; } else if (x < mid - hy) below = true; }
    if (ups.length < 2) return 0;
    const last = ups[ups.length - 1];
    let first = ups[ups.length - 2];
    for (let q = ups.length - 2; q >= 0 && last - ups[q] <= Math.min(4096, m / 2); q--) first = ups[q];
    const p = last - first;
    if (2 * p > m) return 0;
    let err = 0;
    for (let j = w - p; j < w; j++) err += Math.abs(R[j & M] - R[(j - p) & M]);
    return err / p < 0.06 * (hi - lo) ? p : 0;
  }
  per_() { if (this.per < 0) this.per = this.period(); return this.per; }
  at(p) { const M = this.N - 1, i = Math.floor(p), f = p - i, a = this.R[i & M]; return f ? a + (this.R[(i + 1) & M] - a) * f : a; }
  /* A jump (back to play cycles again, or ahead to catch up) is crossfaded over XF samples, from where
     it was to where it goes. */
  jump(to) { this.ro = this.r; this.r = to; this.xf = 64; }
  /* How fast the samples really come (circuit seconds a second), followed smoothly. */
  pace(n) {
    this.played += n;
    if (this.played < this.sr * 0.25) return;
    this.est += (this.got / this.played - this.est) * 0.35;
    this.got = this.played = 0;
  }
  /* How fast to play, sample by sample, from how much is waiting (L: how much should be): the asked
     speed while there is enough, and slower the less there is, so it can't run out: it settles where it
     plays as fast as the samples come, and glides to a stop if none do. */
  speed(L) {
    const left = this.w - this.r - 2, x = left / L;
    const to = this.hint * (x >= 0.7 ? Math.min(1, 0.997 + 0.003 * (x - 0.7) / 0.3) : Math.max(0, x / 0.7) * 0.997);
    this.v += (to - this.v) * this.k;
    return (this.v = Math.max(0, Math.min(this.v, this.hint, left / Math.max(1, 0.02 * this.sr))));
  }
  /* Slowed down, the sound slows with the circuit, as a tape does. But a steady tone (a buzzer circuit,
     an oscillator: anything that repeats and has no sound file in it) keeps its own pitch: when the
     samples run out it steps back whole cycles and plays them again. */
  fill(out) {
    const XF = 64, ramp = 1 / 256;
    this.pace(out.length);
    const rep = this.rep > 0, L = Math.max(4, this.lag * this.sr * (rep ? 1 : this.hint));
    for (let i = 0; i < out.length; i++) {
      const v = rep ? 1 : this.wait ? this.hint : this.speed(L);
      if (this.wait) {                                        // (waiting for enough to play)
        if (this.w - this.r >= L || (rep && this.w > 256)) { this.wait = false; if (!this.on) { this.r = Math.max(0, this.w - L); this.on = true; } }
        else if (this.g <= 0) { out[i] = 0; continue; }
      }
      if (this.xf > 0) {
        const a = 1 - this.xf / XF;
        out[i] = this.g * ((1 - a) * this.at(this.ro) + a * this.at(this.r));
        this.ro += v; this.r += v; this.xf--;
        continue;
      }
      if (!this.wait) {
        if (this.w - this.r > Math.min(this.N * 0.8, L + this.sr * 2 * Math.max(rep ? 0.3 : this.hint, 0.05))) {   // (seconds behind, after the sound card slept: ahead, by whole cycles where it repeats)
          const d = this.w - this.r - L, p = this.per_();
          this.jump(p && d >= p ? this.r + Math.floor(d / p) * p : this.w - L);
          i--; continue;
        }
        if (rep && this.r + 2 * XF >= this.w) {     // (nearly out)
          const p = this.per_(), k = p ? Math.max(1, Math.ceil((this.r + 3 * XF - this.w) / p)) : 0;
          if (p && this.r - k * p >= Math.max(0, this.w - this.N + 1)) { this.jump(this.r - k * p); i--; continue; }
          this.wait = true;
        }
      }
      this.g = this.wait ? Math.max(0, this.g - ramp) : Math.min(1, this.g + ramp);
      if (this.r + 1 < this.w) { out[i] = this.g * this.at(this.r); this.r += v; } else out[i] = 0;
    }
  }
}`;
const SPK_WORKLET = SPK_PLAYER + `
registerProcessor('circuitlab-speaker', class extends AudioWorkletProcessor {
  constructor() { super(); this.core = new SpkCore(sampleRate); this.port.onmessage = (e) => this.core.push(e.data); }
  process(inp, outs) { this.core.fill(outs[0][0]); return true; }
});`;

/* A sound file as a voltage source, with a player's controls. The file the user chose is kept with
   the circuit's pictures (js/app.js, its media by key: saved, synced and shared with the circuit); the
   part holds its key and the file's name, and decodes it once, when first wanted. Its voltage is the
   sound at the playhead (the channels mixed, or one of them) times the amplitude, plus the offset.
   The playhead (el.st.pos, in seconds of the file) moves with circuit time, at the playback speed,
   backwards when reversed; it runs between the start and stop times, around again when looping. It
   is the player's own state, as a real player's is: the side panel moves it (the progress slider,
   ±5 s, to the start or the end) and pauses it; resetting the simulation rewinds it. */
const SoundFiles = {
  cache: new Map(),                                    // key -> { ch: [mix, left, right], sr, dur } | 'loading' | 'failed'
  srcOf: () => null,                                   // (set by js/app.js: a key's data: URL)
  changed: () => {},                                   // (set by js/app.js: a file was decoded)
  get(key) {
    if (!key) return null;
    const c = this.cache.get(key);
    if (c && typeof c === 'object') return c;
    if (!c) this.load(key);
    return null;
  },
  state(key) { const c = this.cache.get(key); return !key ? 'none' : typeof c === 'object' ? 'ready' : c || 'loading'; },
  load(key) {
    const src = this.srcOf(key);
    if (!src) return;
    this.cache.set(key, 'loading');
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    fetch(src).then((r) => r.arrayBuffer())
      .then((buf) => new OAC(1, 1, 48000).decodeAudioData(buf))
      .then((ab) => {
        const n = ab.length, nc = ab.numberOfChannels, mix = new Float32Array(n);
        const L = ab.getChannelData(0), R = nc > 1 ? ab.getChannelData(1) : L;
        for (let c = 0; c < nc; c++) { const d = ab.getChannelData(c); for (let i = 0; i < n; i++) mix[i] += d[i] / nc; }
        this.cache.set(key, { ch: [mix, L, R], sr: ab.sampleRate, dur: ab.duration });
        this.changed(key);
      })
      .catch((e) => { console.warn(e); this.cache.set(key, 'failed'); this.changed(key); });
  },
  /** the sound at the playhead (s): linear between samples, 0 outside the file */
  at(snd, pos, channel = 0) {
    if (!snd) return 0;
    const d = snd.ch[channel] || snd.ch[0], x = pos * snd.sr, n = d.length;
    if (!(x >= 0) || x > n - 1) return 0;
    const i = Math.floor(x), f = x - i;
    return f ? d[i] * (1 - f) + d[Math.min(i + 1, n - 1)] * f : d[i];
  },
};
const SND_CHANNELS = ['mix', 'left', 'right'];
/** m:ss.s */
const fmtClock = (t) => { t = Math.max(0, t || 0); const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`; };
def('soundfile', {
  name: 'Sound File', cat: 'Sources', prefix: 'V', terms: [[0, -2], [0, 2]], box: [-1, -2, 1, 2], labelOff: [1.3, 0], vsrc: 1, autoGround: 1,
  desc: 'Plays a sound file you choose as a voltage: the sound times the amplitude, plus the offset.',
  props: [
    { key: 'amp', label: 'Amplitude', unit: 'V', def: 1 },
    { key: 'offset', label: 'DC offset', unit: 'V', def: 0 },
    { key: 'speed', label: 'Playback speed', type: 'range', def: 1, min: 0.1, max: 4, step: 0.05, fmt: (x) => `${+(+x).toFixed(2)}×` },
    { key: 'reverse', label: 'Reverse', type: 'bool', def: false },
    { key: 'loop', label: 'Loop', type: 'bool', def: true },
    { key: 'channel', label: 'Channel', type: 'select', def: 'mix', options: SND_CHANNELS },
    { key: 'start', label: 'Start at', unit: 's', def: 0, min: 0 },
    { key: 'stop', label: 'Stop at (0: the end)', unit: 's', def: 0, min: 0 },
    { key: 'sound', label: 'Sound', type: 'text', def: '', hidden: true },
    { key: 'file', label: 'File', type: 'text', def: '', hidden: true },
  ],
  label: (c) => {
    const f = String(c.props.file || '');
    return f ? (f.length > 22 ? f.slice(0, 20) + '…' : f) : 'no file';
  },
  draw(g, c, el) {
    const f = g.fg, on = el?.st && !el.st.paused && !el.st.ended && SoundFiles.state(c.props.sound) === 'ready';
    g.line(0, -2, 0, -1, g.tc(0)); g.line(0, 1, 0, 2, g.tc(1));
    g.circle(0, 0, 1, f, g.bg);
    const amps = [0.1, 0.35, 0.2, 0.5, 0.15, 0.42, 0.28, 0.1];   // (a bit of a waveform)
    amps.forEach((a, i) => { const x = -0.56 + (1.12 * i) / (amps.length - 1); g.line(x, -a, x, a, on ? g.on : f); });
    g.text('+', 0.55, -1.45, { size: 0.6, color: g.muted });
  },
  /** where it plays: [start, stop] in the file (s) */
  span(c, snd) {
    const dur = snd ? snd.dur : 0, a = clamp(+c.props.start || 0, 0, dur);
    const b = +c.props.stop > 0 ? clamp(+c.props.stop, a, dur) : dur;
    return [a, b > a ? b : dur];
  },
  init(el) { Object.assign(el.st, { pos: null, paused: false, ended: false }); },
  /** the playhead after dt more (seconds of circuit time) from where it is, and whether it ran out */
  advance(el, snd, dt) {
    const st = el.st, p = el.c.props, [a, b] = this.span(el.c, snd), len = b - a;
    let pos = st.pos ?? (p.reverse ? b : a), ended = st.ended;
    if (st.paused || ended || len <= 0) return { pos, ended };
    pos += (p.reverse ? -1 : 1) * clamp(+p.speed || 1, 0.01, 100) * dt;
    if (pos > b || pos < a) {
      if (p.loop) pos = a + ((((pos - a) % len) + len) % len);
      else { pos = p.reverse ? a : b; ended = true; }
    }
    return { pos, ended };
  },
  out(el, snd, pos, ended) {
    const p = el.c.props;
    return +p.offset + (ended || el.st.paused ? 0 : +p.amp * SoundFiles.at(snd, pos, Math.max(0, SND_CHANNELS.indexOf(p.channel))));
  },
  stamp(el, S) {
    const snd = SoundFiles.get(el.c.props.sound);
    let v = +el.c.props.offset;
    if (S.mode === 'tran') { const n = this.advance(el, snd, S.dt); v = this.out(el, snd, n.pos, n.ended); }
    else if (S.mode === 'dc') v = this.out(el, snd, el.st.pos ?? this.span(el.c, snd)[0], el.st.ended);
    else v += S.acx;
    S.VS(el.vrow, el.n[0], el.n[1], v);
  },
  accept(el, S) {
    const i = S.I(el.vrow); el.ti = [i, -i];
    if (S.mode !== 'tran') return;
    const snd = SoundFiles.get(el.c.props.sound);
    if (!snd) return;
    const n = this.advance(el, snd, S.dt);
    el.st.pos = n.pos; el.st.ended = n.ended;
  },
  acSource: true,
  ...TWO_TERM,
  readout(el, S) {
    const p = el.c.props, snd = SoundFiles.get(p.sound), st = SoundFiles.state(p.sound);
    const rows = [['File', p.file || 'none chosen']];
    if (st === 'ready') {
      const pos = el.st.pos ?? this.span(el.c, snd)[0];
      rows.push(['Position', `${fmtClock(pos)} / ${fmtClock(snd.dur)}`], ['State', el.st.ended ? 'Ended' : el.st.paused ? 'Paused' : 'Playing'], ['Voltage', fmtSI(S.V(el.n[0]) - S.V(el.n[1]), 'V')]);
    } else if (st === 'failed') rows.push(['Sound', 'can’t be read']);
    return rows;
  },
  inspect(app, host, c) { app.inspectSoundFile(host, c); },
});

/** A speaker's volume (0 to 1) as a gain: half way is clearly heard, not a whisper. */
const spkGain = (vol) => 0.9 * Math.pow(clamp(+vol || 0, 0, 1), 1.5);
for (const ev of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'focus', 'pageshow']) window.addEventListener(ev, () => Sound.wake(), { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden) Sound.wake(); });

/* The speakers: a voice for each part that sounds, while the circuit runs (js/app.js calls update). */
const Sound = {
  voices: new Map(),
  rate: 0,
  wl: null,                                            // the speaker worklet: 'loading', true, or false (none: the fallback)
  loadWorklet(ac) {
    if (this.wl !== null) return;
    if (!ac.audioWorklet || typeof AudioWorkletNode === 'undefined') { this.wl = false; return; }
    this.wl = 'loading';
    const url = URL.createObjectURL(new Blob([SPK_WORKLET], { type: 'text/javascript' }));
    ac.audioWorklet.addModule(url).then(() => { this.wl = true; }, () => { this.wl = false; }).finally(() => URL.revokeObjectURL(url));
  },
  /** a speaker's player: an AudioWorkletNode, or a ScriptProcessor running the same code */
  player(ac) {
    if (this.wl === true) return new AudioWorkletNode(ac, 'circuitlab-speaker', { numberOfInputs: 0, outputChannelCount: [1] });
    const Core = (this.Core ||= new Function(SPK_PLAYER + '; return SpkCore;')()), core = new Core(ac.sampleRate);
    const node = ac.createScriptProcessor(4096, 1, 1);
    node.onaudioprocess = (e) => core.fill(e.outputBuffer.getChannelData(0));
    node.port = { postMessage: (d) => core.push(d) };
    return node;
  },
  /* The sound card. A browser may stop it at any time (another app takes the sound, the screen locks,
     the output device goes away) and start it again only from a tap or a key: so every one of those,
     and coming back to the page, wakes it (wake), and one that says it runs while its clock stands
     still, or that was closed, is made anew. */
  ctx() {
    try {
      let ac = Instruments.audio;
      if (ac && ac.state === 'closed') ac = this.drop();
      if (!ac) {
        ac = Instruments.audio = new (window.AudioContext || window.webkitAudioContext)();
        this.clockAt = 0; this.bus = null;
        ac.onstatechange = () => { if (Instruments.audio === ac && ac.state !== 'running' && ac.state !== 'closed' && !document.hidden) ac.resume().catch(() => {}); };
      }
      if (ac.state !== 'running') ac.resume().catch(() => {});
      this.rate = ac.sampleRate;
      return ac;
    } catch { return null; }
  },
  /** where everything goes: a limiter, so loud signals together don't crackle */
  out(ac) {
    if (!this.bus) { const l = this.bus = ac.createDynamicsCompressor(); l.threshold.value = -6; l.knee.value = 6; l.ratio.value = 12; l.attack.value = 0.002; l.release.value = 0.12; l.connect(ac.destination); }
    return this.bus;
  },
  drop() {
    const ac = Instruments.audio;
    for (const v of this.voices.values()) { try { if (v.node) { v.node.onaudioprocess = null; v.node.disconnect(); } else v.o.stop(); v.g.disconnect(); } catch { /* ignore */ } }
    this.voices.clear(); this.wl = null; this.bus = null;
    Instruments.audio = null;
    if (ac) { ac.onstatechange = null; if (ac.state !== 'closed') ac.close?.().catch(() => {}); }
    return null;
  },
  /** a tap, a key, or the page is back in front */
  wake() {
    const ac = Instruments.audio;
    if (ac && ac.state !== 'running' && ac.state !== 'closed') ac.resume().catch(() => {});
  },
  /* Its clock must move while it says it runs, and a gesture must get it going: otherwise a new one. */
  watch(ac) {
    const now = performance.now(), t = ac.currentTime;
    if (t !== this.clockT || document.hidden) { this.clockT = t; this.clockAt = now; return true; }
    if (!this.clockAt) this.clockAt = now;
    const active = !navigator.userActivation || navigator.userActivation.isActive;
    if (now - this.clockAt < 1500 || (ac.state !== 'running' && !active)) return true;
    this.drop();
    return false;
  },
  update(app) {
    this.streaming = false;
    const want = new Map();
    if (app.running && app.net && !app.sim.error) {
      for (const el of app.net.elements) {
        if (!el.def.sound || !el.st) continue;
        const s = el.def.sound(el, app.sim);
        if (s && (s.f > 0 || s.stream) && s.vol > 0) want.set(el.id, { ...s, def: el.def });
      }
    }
    if (!want.size && !this.voices.size) return;
    let ac = this.ctx();
    if (ac && want.size && !this.watch(ac)) ac = this.ctx();
    if (!ac) return;
    const now = ac.currentTime, hint = simRate(app.circuit.settings);
    const music = app.net ? app.net.elements.some((e) => e.type === 'soundfile' && e.c.props.sound) : false;
    for (const [id, s] of want) {
      let v = this.voices.get(id);
      if (s.stream) {                                   // (a speaker: its samples go to its player)
        this.loadWorklet(ac);
        if (this.wl === 'loading') continue;
        const st = s.stream;
        if (!v) {
          const node = this.player(ac), g = ac.createGain();
          g.gain.value = 0;
          node.connect(g).connect(this.out(ac));
          v = { node, g };
          st.sent = st.w;                                 // (from now on)
          this.voices.set(id, v);
        }
        if (v.hint !== hint || v.music !== music) { v.hint = hint; v.music = music; v.node.port.postMessage({ hint, music }); }
        if (st !== v.st) { v.st = st; if (st.sent > st.w || !(st.sent >= 0)) st.sent = 0; }
        if (st.w - st.sent > SPK_RING) st.sent = st.w - SPK_RING;
        if (st.w > st.sent) {
          const M = SPK_RING - 1, d = new Float32Array(st.w - st.sent);
          for (let i = 0; i < d.length; i++) d[i] = st.ring[(st.sent + i) & M];
          v.node.port.postMessage(d, d.buffer ? [d.buffer] : undefined);
          st.sent = st.w;
        }
        v.g.gain.setTargetAtTime(spkGain(s.vol), now, 0.01);
        this.streaming = true;
        continue;
      }
      if (!v) {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = s.type || 'square'; o.frequency.value = s.f; g.gain.value = 0;
        o.connect(g).connect(this.out(ac)); o.start();
        v = { o, g }; this.voices.set(id, v);
      }
      v.o.frequency.setTargetAtTime(s.f, now, 0.01);
      v.g.gain.setTargetAtTime(0.12 * s.vol * s.vol, now, 0.01);
    }
    for (const [id, v] of this.voices) {
      if (want.has(id)) continue;
      v.g.gain.setTargetAtTime(0, now, 0.01);
      if (v.node) { const nd = v.node, g = v.g; setTimeout(() => { nd.onaudioprocess = null; try { nd.disconnect(); g.disconnect(); } catch { /* ignore */ } }, 120); }
      else try { v.o.stop(now + 0.08); } catch { /* ignore */ }
      this.voices.delete(id);
    }
  },
};

/* ------------------------------------------------------------------ */
/* Mixed-signal: the 555, an ADC and a DAC                              */
/* ------------------------------------------------------------------ */

const T555 = blockLayout({ hw: 3, sp: 2, pins: [
  { name: 'TRIG', side: 'l' }, { name: 'THR', side: 'l' }, { name: 'DIS', side: 'l' },
  { name: 'OUT', side: 'r' }, { name: 'CTRL', side: 'r', row: 2 },
  { name: 'VCC', side: 't', at: -1 }, { name: 'RESET', side: 't', at: 1 }, { name: 'GND', side: 'b' },
] });
def('timer555', {
  name: '555 Timer', cat: 'Mixed-signal', prefix: 'U', terms: T555.pins.map((p) => [p.x, p.y]), box: T555.box, labelOff: [T555.box[2] + 0.3, T555.top],
  desc: 'The classic timer: two comparators (at ⅓ and ⅔ of the supply, or of CTRL), a latch, an output stage and a discharge switch.',
  termNames: T555.pins.map((p) => p.name),
  label: () => '',
  draw(g) { drawBlock(g, T555, '555', { titleSize: 1 }); },
  paths: () => T555.pins.map((p, k) => ({ pts: [[p.x, p.y], [p.bx, p.by]], k })),
  init(el) { el.st.out = false; },
  stamp(el, S) {
    const [, , dis, out, ctrl, vcc, , gnd] = el.n;
    S.G(vcc, ctrl, 1 / 5000); S.G(ctrl, gnd, 1 / 10000);
    S.G(out, el.st.out ? vcc : gnd, 0.1);
    if (!el.st.out) S.G(dis, gnd, 0.1);
  },
  accept(el, S) {
    const [trg, thr, dis, out, ctrl, vcc, rst, gnd] = el.n, V = (n) => S.V(n), st = el.st;
    const ti = new Array(8).fill(0);
    const ivc = (V(vcc) - V(ctrl)) / 5000, icg = (V(ctrl) - V(gnd)) / 10000;
    ti[5] += ivc; ti[4] += icg - ivc; ti[7] -= icg;
    const io = (V(out) - V(st.out ? vcc : gnd)) * 0.1;
    ti[3] += io; ti[st.out ? 5 : 7] -= io;
    if (!st.out) { const id = (V(dis) - V(gnd)) * 0.1; ti[2] += id; ti[7] -= id; }
    el.ti = ti;
    const g0 = V(gnd), vc = V(ctrl) - g0;
    const reset = el.pts[6].deg > 1 && V(rst) - g0 < 0.7;
    if (reset) st.out = false;
    else if (V(trg) - g0 < vc / 2) st.out = true;
    else if (V(thr) - g0 > vc) st.out = false;
  },
  measure(el, S) { return { v: S.V(el.n[3]) - S.V(el.n[7]), i: el.ti ? -el.ti[3] : 0 }; },
  readout(el, S) { const g0 = S.V(el.n[7]); return [['Output', el.st?.out ? 'high' : 'low'], ['V_out', fmtSI(S.V(el.n[3]) - g0, 'V')], ['Upper threshold', fmtSI(S.V(el.n[4]) - g0, 'V')], ['Lower threshold', fmtSI((S.V(el.n[4]) - g0) / 2, 'V')]]; },
});

ddef('adc', {
  name: 'ADC', cat: 'Mixed-signal', prefix: 'U', labelOff: [0, -2.6],
  desc: 'Analog to digital: on each rising clock (or all the time, with CLK not wired) VIN as a number, from REF− (0) to REF+ (all ones).',
  props: [BITS(4)],
  lkey: (c) => pv(c, 'bits', 4, 1, BUS_MAX),
  layout(c) { return blockLayout({ hw: 3, sp: 2, pins: [{ name: 'VIN', side: 'l', w: 1, a: true }, { name: 'REF+', side: 'l', w: 1, a: true }, { name: 'REF−', side: 'l', w: 1, a: true }, { name: 'CLK', side: 'l', w: 1, clk: true }, { name: 'D', side: 'r', w: pv(c, 'bits', 4, 1, BUS_MAX), o: true }] }); },
  draw(g, c) { drawBlock(g, this.lay(c), 'ADC'); },
  setup(el) { el.st.code = 0; },
  eval(el, D) {
    const n = el.g[4].length;
    if (D.open(3) || D.rise(3)) {
      const vm = D.open(2) ? 0 : D.V(2), vp = D.open(1) ? LOGIC_HIGH : D.V(1);
      const x = (D.V(0) - vm) / (Math.abs(vp - vm) > 1e-9 ? vp - vm : 1e-9);
      const y = Math.floor(x * 2 ** n);
      el.st.code = n > 32 ? (y >= 2 ** n ? wmask(n) : y > 0 ? BigInt(y) : 0n) : clamp(y, 0, 2 ** n - 1);
    }
    D.out(4, el.st.code);
  },
  more: (el) => [['Code', String(el.st?.code ?? 0)]],
});
ddef('dac', {
  name: 'DAC', cat: 'Mixed-signal', prefix: 'U', labelOff: [0, -2.6], vsrc: 1,
  desc: 'Digital to analog: VOUT from REF− (0) to REF+ (all ones would reach it), an ideal voltage source.',
  props: [BITS(4)],
  lkey: (c) => pv(c, 'bits', 4, 1, BUS_MAX),
  layout(c) { return blockLayout({ hw: 3, sp: 2, pins: [{ name: 'D', side: 'l', w: pv(c, 'bits', 4, 1, BUS_MAX) }, { name: 'REF+', side: 'l', w: 1, a: true }, { name: 'REF−', side: 'l', w: 1, a: true }, { name: 'VOUT', side: 'r', w: 1, a: true }] }); },
  draw(g, c) { drawBlock(g, this.lay(c), 'DAC'); },
  setup(el) { el.st.k = 0; },
  astamp(el, S) {
    const [, rp, rm, out] = el.n, k = el.st.k || 0, r = el.vrow;
    S.VS(r, out, 0, 0);
    if (el.pts[1].deg > 1) { if (rp > 0) S.M(r, rp - 1, -k); } else S.R(r, k * LOGIC_HIGH);
    if (el.pts[2].deg > 1 && rm > 0) S.M(r, rm - 1, -(1 - k));
  },
  aaccept(el, S, ti) { ti[3] = S.I(el.vrow); },
  eval(el, D) { const n = el.g[0].length; if (D.ok(0)) el.st.k = Number(D.v(0)) / 2 ** n; },
  measure(el, S) { return { v: S.V(el.n[3]), i: el.ti ? -el.ti[3] : 0 }; },
  more: (el, S) => [['VOUT', fmtSI(S.V(el.n[3]), 'V')]],
});

/* A delay timer, as time relays and PLCs have them: its output follows its input late — when that goes on
   (on delay), when it goes off (off delay), or both. An input that doesn't stay long enough passes nothing. */
const TIMER_MODES = ['on delay', 'off delay', 'on-off delay'];
const timerMode = (p) => TIMER_MODES.find((m) => m === p.mode || m === p.mode + ' delay') || TIMER_MODES[0];
const timerOn = (p) => (timerMode(p) === 'off delay' ? 0 : Math.max(0, +p.ton || 0)), timerOff = (p) => (timerMode(p) === 'on delay' ? 0 : Math.max(0, +p.toff || 0));
ddef('delaytimer', {
  name: 'Delay Timer', cat: 'Mixed-signal', prefix: 'KT', labelOff: [0, -2.4], optTerms: 1,
  desc: 'Its output follows its input after a set time: when it goes on (on delay), when it goes off (off delay), or both. A 1 at R clears it at once.',
  props: [
    { key: 'mode', label: 'Delay', type: 'select', def: 'on delay', options: TIMER_MODES },
    { key: 'ton', label: 'On delay', unit: 's', def: 1, min: 0, when: (p) => timerMode(p) !== 'off delay' },
    { key: 'toff', label: 'Off delay', unit: 's', def: 1, min: 0, when: (p) => timerMode(p) !== 'on delay' },
  ],
  label: ({ props: p }) => { const m = timerMode(p); return m === 'on-off delay' ? `${fmtSI(+p.ton, 's')} / ${fmtSI(+p.toff, 's')}` : fmtSI(m === 'off delay' ? +p.toff : +p.ton, 's'); },
  eager: true,                                         // (time passes though its inputs rest)
  layout: () => blockLayout({ hw: 2, sp: 2, rows: 1, pins: [{ name: 'IN', side: 'l', w: 1 }, { name: 'OUT', side: 'r', w: 1, o: true }, { name: 'R', side: 'b', w: 1 }] }),
  draw(g, c, el) {
    const l = this.lay(c), f = g.fg, [x1, y1, x2, y2] = l.body, m = timerMode(c.props), k = clamp(el?.st?.k || 0, 0, 1);
    drawBlock(g, l, '', { noNames: true });
    // what it does, as a pair of waves: the input over the output, with the wait between their edges marked
    const on = m === 'off delay' ? 0 : 0.8, off = m === 'on delay' ? 0 : 0.8, a = -1.4, b = 0.25;
    const step = (y, u, d) => g.poly([[-1.75, y], [u, y], [u, y - 0.45], [d, y - 0.45], [d, y], [1.75, y]], f);
    step(y1 + 0.75, a, b); step(y1 + 1.5, a + on, b + off);
    if (on) g.line(a, y1 + 1.5, a + on, y1 + 1.5, g.on, 1.8);
    if (off) g.line(b, y1 + 1.05, b + off, y1 + 1.05, g.on, 1.8);
    g.text('R', 0, y2 - 0.55, { size: 0.55, color: f, rotate: true });
    if (k > 0 && k < 1) g.line(x1 + 0.15, y2 - 0.2, x1 + 0.15 + (x2 - x1 - 0.3) * k, y2 - 0.2, g.on, 2.4);      // (how much of the wait is over)
  },
  setup(el) { Object.assign(el.st, { in: 0, at: 0, out: 0, k: 0 }); },
  eval(el, D) {
    const st = el.st, p = el.c.props, t = D.S.t, c = D.b(0), v = c > 1 ? st.in : c;
    if (v !== st.in) { st.in = v; st.at = t; }
    if (t < st.at) st.at = t;                          // (time went back: the circuit was started again)
    const wait = v ? timerOn(p) : timerOff(p), done = t - st.at >= wait - 1e-9 * wait - 1e-15;
    if (D.S.boot && !(v && wait > 0)) st.out = v;      // (starting up, only the wait for an input that is on from the start counts)
    else if (done) st.out = v;
    if (D.ctl(2, 0) === 1) { st.out = 0; st.at = t; }
    st.k = st.out !== v && wait > 0 ? (t - st.at) / wait : 0;
    D.out(1, st.out);
  },
  more(el) {
    const p = el.c.props, st = el.st || {}, wait = st.in ? timerOn(p) : timerOff(p);
    return [['Time left', fmtSI(st.k > 0 ? Math.max(0, wait * (1 - st.k)) : 0, 's')]];
  },
});

/* ------------------------------------------------------------------ */
/* Instruments: an ohmmeter                                            */
/* ------------------------------------------------------------------ */

/* It measures as a real one does: 1 V behind 1 kΩ, the resistance from the voltage and the current
   that flows (in a powered circuit it reads wrong, as a real one would). */
const ohmsOf = (el, S) => {
  const v = S.V(el.n[0]) - S.V(el.n[1]), i = 1e-3 - v * 1e-3;
  return i <= 1e-11 || v / i > 1e9 ? Infinity : Math.max(0, v / i);
};
def('ohmmeter', {
  name: 'Ohmmeter', cat: 'Instruments', prefix: 'OM', terms: TWO, box: [-2, -1, 2, 1], labelOff: [0, -1.2],
  desc: 'Measures the resistance between its terminals (1 V behind 1 kΩ): use it on an unpowered circuit.',
  label: (c, el, S) => { if (!el || !S) return 'Ω'; const r = ohmsOf(el, S); return Number.isFinite(r) ? fmtSI(r, 'Ω') : 'OL'; },
  liveLabel: true,
  draw(g) {
    g.line(-2, 0, -1, 0, g.tc(0)); g.line(1, 0, 2, 0, g.tc(1));
    g.circle(0, 0, 1, g.fg, g.bg);
    g.text('Ω', 0, 0.02, { size: 1, weight: 600 });
  },
  stamp(el, S) { S.G(el.n[0], el.n[1], 1e-3); S.Isrc(el.n[1], el.n[0], 1e-3); },
  accept(el, S) { const i = (S.V(el.n[0]) - S.V(el.n[1])) * 1e-3 - 1e-3; el.ti = [i, -i]; },
  ...TWO_TERM,
  readout(el, S) { const r = ohmsOf(el, S); return [['Resistance', Number.isFinite(r) ? fmtSI(r, 'Ω') : 'OL (open)'], ['Test current', fmtSI(el.ti ? -el.ti[0] : 0, 'A')]]; },
});

/* An analog joystick, as the modules for microcontrollers: a potentiometer for each way between VCC and GND, their wipers on X and Y, and a switch
   to ground under the knob (here a button of its own, so that it can be pressed while the knob is held: with another finger). */
const STICK_BTN = [-1.95, 1.95];
def('analogstick', {
  name: 'Analog Joystick', cat: 'Basics', prefix: 'JS', terms: [[0, -4], [4, -2], [4, 0], [4, 2], [0, 4]], termNames: ['VCC', 'X', 'Y', 'SW', 'GND'], box: [-2.6, -4, 4, 4], labelOff: [-2.7, -3], interactive: true,
  desc: 'Drag its knob: X and Y go from the voltage on GND to the one on VCC (halfway when let go). Hold its small button and SW is joined to GND, as when the knob of a real one is pressed: it needs a pull-up resistor.',
  props: [{ key: 'r', label: 'Resistance', unit: 'Ω', def: 10000, min: 1 }, ...Stick.props],
  label: () => '',
  same: () => true,
  onButton: (p) => Math.hypot(p[0] - STICK_BTN[0], p[1] - STICK_BTN[1]) < 0.55,
  draw(g, c) {
    const f = g.fg, T = this.terms;
    g.line(0, -2.5, 0, -4, g.tc(0)); g.line(0, 2.5, 0, 4, g.tc(4));
    for (const k of [1, 2, 3]) g.line(2.5, T[k][1], 4, T[k][1], g.tc(k));
    Stick.draw(g, c);
    g.circle(...STICK_BTN, 0.34, f, c._press ? g.on : g.bg);
    for (const k of [1, 2, 3]) g.text(this.termNames[k], 2.3, T[k][1], { size: 0.45, align: 'right', color: g.muted, rotate: true });
  },
  paths: () => [{ pts: [[0, -4], [0, -2.5]], k: 0 }, ...[1, 2, 3].map((k) => ({ pts: [[4, 2 * k - 4], [2.5, 2 * k - 4]], k })), { pts: [[0, 4], [0, 2.5]], k: 4 }],
  grabs: Stick.grabs,
  interact(c, phase, pos, o = {}) {
    const id = o.id ?? 0;
    if (phase === 'down' && pos && this.onButton(pos)) { c._press = { id }; return true; }
    if (c._press && c._press.id === id) { if (phase !== 'up') return false; c._press = null; return true; }
    return Stick.interact(c, phase, pos);
  },
  /** What is between the pins: [from, to, conductance]. */
  parts(el) { const r = +el.c.props.r, on = (a, b, u) => [a, b, 1 / Math.max(r * u, 1e-3)]; return [...Stick.at(el.c).flatMap((u, k) => [on(0, k + 1, 1 - u), on(k + 1, 4, u)]), ...(el.c._press ? [[3, 4, GON]] : [])]; },
  stamp(el, S) { for (const [a, b, g] of this.parts(el)) S.G(el.n[a], el.n[b], g); },
  accept(el, S) { const t = el.ti = [0, 0, 0, 0, 0]; for (const [a, b, g] of this.parts(el)) { const i = (S.V(el.n[a]) - S.V(el.n[b])) * g; t[a] += i; t[b] -= i; } },
  scopes: ['v'], measure: (el, S) => ({ v: S.V(el.n[1]) - S.V(el.n[4]), i: el.ti ? el.ti[0] : 0 }),
  readout: (el, S) => [['X', fmtSI(S.V(el.n[1]) - S.V(el.n[4]), 'V')], ['Y', fmtSI(S.V(el.n[2]) - S.V(el.n[4]), 'V')], ['Button', el.c._press ? 'pressed' : 'released']],
});

/* The order parts are listed in (the dock, the part search, the parts browser): by category, and
   within one from the simplest and commonest on. TYPES itself is put in this order. */
const PART_ORDER = {
  // what a circuit is made of
  Basics: ['ground', 'resistor', 'pot', 'dualpot', 'analogstick', 'capacitor', 'inductor', 'transformer', 'cttransformer', 'lamp', 'insulator'],
  Sources: ['dc', 'rail', 'ac', 'isrc', 'iac', 'vcvs', 'vccs', 'ccvs', 'cccs', 'solar', 'soundfile'],
  Switches: ['switch', 'button', 'button_nc', 'spdt', 'rotary', 'relay'],
  Semiconductors: ['diode', 'zener', 'led', 'npn', 'pnp', 'nmos', 'pmos', 'njf', 'pjf', 'opamp', 'reg78', 'reg79', 'optocoupler', 'vactrol'],
  'Mixed-signal': ['timer555', 'delaytimer', 'adc', 'dac'],
  Synthesizer: ['keyboard', 'knob', 'vco', 'vcf', 'envgen', 'vca'],
  'Eurorack modules': ['eu_vco', 'eu_lfo', 'eu_noise', 'eu_mix', 'eu_vcf', 'eu_eg', 'eu_vca', 'eu_fold', 'eu_bbd', 'eu_verb', 'eu_kick', 'eu_snare', 'eu_hat', 'eu_clap', 'eu_seq', 'eu_trig', 'eu_notes', 'eu_beats', 'eu_out'],
  Outputs: ['rgbled', 'seg7', 'ledmatrix', 'buzzer', 'buzzer_a', 'speaker', 'motor'],
  Instruments: ['voltmeter', 'ammeter', 'ohmmeter', 'dmm', 'oscilloscope', 'awg'],
  // boards, and what is wired to them
  Microcontrollers: ['uno', 'nano', 'mega', 'pico', 'esp32', 'fpga'],
  'Board pins': ['fpgain', 'fpgaout', 'clkdiv'],
  Modules: ['servo', 'lcd', 'oled', 'neopixel', 'btmodule', 'wifimodule'],
  Sensors: ['ultrasonic', 'dht', 'pir', 'ldr', 'ntc', 'tmp36', 'soil', 'imu'],
  // digital
  'Digital I/O': ['logicin', 'clock', 'const', 'slider', 'joystick', 'logicout', 'splitter'],
  Logic: ['buf', 'not', 'and', 'nand', 'or', 'nor', 'xor', 'xnor', 'tribuf', 'triinv'],
  'Flip-flops': ['srlatchh', 'srlatch', 'srff', 'dff', 'jkff', 'tff'],
  Plexers: ['mux', 'demux', 'decoder', 'encoder', 'bitsel', 'bin2bcd', 'bcd7'],
  Arithmetic: ['adder', 'subtractor', 'multiplier', 'divider', 'negator', 'comparator', 'shifter', 'bitadder', 'fpu', 'fpcmp', 'int2fp', 'fp2int'],
  Memory: ['register', 'counter', 'shiftreg', 'ram', 'rom'],
  // systems
  Signals: ['sigconst', 'sigstep', 'sigramp', 'siggen', 'signoise', 'sigmeter', 'v2s', 'i2s', 's2v', 's2i'],
  'Signal processing': ['sigsum', 'siggain', 'sigmul', 'sigfn', 'sigint', 'sigder', 'sigfilter', 'sigdelay', 'sigswitch', 'sigsat', 'sigdead', 'sigquant', 'sigrate'],
  Control: ['sigpid', 'sigrelay', 'siglag', 'sigosc', 'sigtf', 'sigzoh', 'sigdtf', 'encmotor'],
  Automation: ['plc', 'm_tank', 'm_belt', 'm_lift', 'm_cross'],
  'MPS stations': ['mps1', 'mps2', 'mps3', 'mps4', 'mps5'],
  'Three-phase': ['src3', 'sm3', 'line3', 'xfmr3', 'load3', 'im3', 'break3', 'fault3', 'meter3'],
};
CATEGORIES.splice(0, CATEGORIES.length, ...Object.keys(PART_ORDER), 'Annotation');
(function orderTypes() {
  const all = Object.values(TYPES), listed = new Set();
  for (const [cat, types] of Object.entries(PART_ORDER)) for (const t of types) if (TYPES[t]) { TYPES[t].cat = cat; listed.add(t); }
  const order = [...Object.values(PART_ORDER).flat().filter((t) => TYPES[t]), ...all.map((d) => d.type).filter((t) => !listed.has(t))];
  const defs = order.map((t) => TYPES[t]);
  for (const t of order) delete TYPES[t];
  for (const d of defs) TYPES[d.type] = d;
})();

/* A module's current is shown on its leads, not across its face. */
for (const d of Object.values(TYPES)) if ((d.cat === 'Modules' || d.cat === 'Sensors') && d.terms.length > 2 && !d.paths) d.paths = (c) => {
  const b = boxOf(c);
  return termsOf(c).map(([x, y], k) => { const [, dx, dy] = [[x - b[0], 1, 0], [b[2] - x, -1, 0], [y - b[1], 0, 1], [b[3] - y, 0, -1]].sort((p, q) => p[0] - q[0])[0]; return { pts: [[x, y], [x + dx, y + dy]], k }; });
};

/* What the scope can show of the parts where it is not both their voltage and their current (js/app.js, scopeKinds). */
const SCOPES = {
  ground: [], voltmeter: ['v'], ammeter: ['i'], ohmmeter: [], dmm: [], oscilloscope: [],
  netlabel: ['v'], clock: ['v'], seg7: ['i'], ledmatrix: ['i'], dac: ['v', 'i'],
};
for (const [t, k] of Object.entries(SCOPES)) if (TYPES[t]) TYPES[t].scopes = k;
