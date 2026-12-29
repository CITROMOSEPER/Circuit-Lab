'use strict';
// Bench instruments: a digital multimeter, a four-channel oscilloscope and a two-channel arbitrary
// waveform generator. Each is a part like any other (put down, wired up, simulated, saved, shared
// live) and has a front panel: a window of its own, in the app's look, opened by double-tapping
// the part or from its parameters.
//
// What an instrument is set to lives in its props (so it is saved, undone and shared). What it is
// doing right now (readings, captured traces, hold, run/stop) lives in its simulation state (el.st):
// each browser's own, like the simulation itself.
//
// They are models of no particular make: each has what an advanced user expects of one.
//   Multimeter  DC/AC/AC+DC volts (true RMS), DC/AC amps, ohms, continuity, diode test, frequency
//               and duty cycle; auto or manual range, 4½–6½ digits, hold, relative, min/max/avg,
//               dBV/dBm, three integration times, 10 MΩ or >10 GΩ input, two current shunts. Battery
//               powered: it floats.
//   Oscilloscope four channels and an external trigger input; per channel V/div, position, DC/AC/GND
//               coupling, 1×/10× probe, invert; timebase with delay; Y-T, X-Y and roll; edge trigger
//               on any input (rising, falling, either) with level, holdoff and auto/normal/single;
//               run/stop, autoset; averaging and persistence; automatic measurements; time and
//               voltage cursors; maths (A+B, A−B, A×B, FFT). Its ground is earthed (switchable).
//   Generator    two channels: sine, square, triangle, ramp (symmetry), pulse (width, edges), noise,
//               PRBS-7, DC and arbitrary (a formula); amplitude, offset, phase; AM/FM/PM/PWM;
//               linear/log sweep; burst; 50 Ω or 0 Ω output, High-Z or 50 Ω load; output relay;
//               channel 2 locked to channel 1; a TTL sync output. Its ground is earthed (switchable).

const INSTR_COLORS = ['#ff9f0a', '#0a84ff', '#ff375f', '#30d158', '#8e8e93'];   // CH1–CH4, EXT
const MATH_COLOR = '#bf5af2';
const SCREEN_FILL = 'rgba(120, 120, 128, 0.14)';
const MONO = 'ui-monospace, "SF Mono", "Cascadia Mono", Consolas, Menlo, monospace';
const num = (v, d) => (Number.isFinite(+v) ? +v : d);
const nice125 = (v) => { const e = Math.pow(10, Math.floor(Math.log10(v))), m = v / e; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e; };
const ladder = (lo, hi) => { const out = []; for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) for (const m of [1, 2, 5]) { const v = +(m * Math.pow(10, e)).toPrecision(3); if (v >= lo * 0.999 && v <= hi * 1.001) out.push(v); } return out; };
const VDIVS = ladder(1e-3, 50);
const TDIVS = ladder(1e-6, 10);

/* ------------------------------------------------------------------ */
/* Arbitrary waveforms: a small, safe formula language                 */
/* ------------------------------------------------------------------ */

/* A formula of t (the phase, 0 to 1 over one period) or x (the same in radians, 0 to 2π): numbers,
   + − × / ^, brackets, pi, e and the usual functions. Parsed once into a function; never eval'd. */
const ARB_FN = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
  abs: Math.abs, sqrt: Math.sqrt, exp: Math.exp, ln: Math.log, log: Math.log10, floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign,
  min: Math.min, max: Math.max, pow: Math.pow, mod: (a, b) => a - b * Math.floor(a / b),
  sinc: (v) => (Math.abs(v) < 1e-9 ? 1 : Math.sin(v) / v),
  square: (v) => (((v / (2 * Math.PI)) % 1 + 1) % 1 < 0.5 ? 1 : -1),
  tri: (v) => { const p = ((v / (2 * Math.PI)) % 1 + 1) % 1; return p < 0.5 ? 4 * p - 1 : 3 - 4 * p; },
  saw: (v) => 2 * (((v / (2 * Math.PI)) % 1 + 1) % 1) - 1,
  step: (v) => (v >= 0 ? 1 : 0),
};
function parseArb(src) {
  const s = String(src || ''), toks = [];
  const re = /\s*(?:(\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?)|([A-Za-z_][A-Za-z_0-9]*)|(\*\*|[-+*/^(),]))/y;
  let m, at = 0;
  while (at < s.length) {
    re.lastIndex = at;
    m = re.exec(s);
    if (!m) { if (/^\s*$/.test(s.slice(at))) break; throw new Error(`Can’t read “${s.slice(at, at + 8)}”`); }
    at = re.lastIndex;
    toks.push(m[1] !== undefined ? { n: +m[1] } : m[2] !== undefined ? { id: m[2] } : { op: m[3] === '**' ? '^' : m[3] });
  }
  let i = 0;
  const peek = () => toks[i], take = (op) => { if (toks[i] && toks[i].op === op) { i++; return true; } return false; };
  function expr() { let a = term(); for (;;) { if (take('+')) { const l = a, r = term(); a = (t, x) => l(t, x) + r(t, x); } else if (take('-')) { const l = a, r = term(); a = (t, x) => l(t, x) - r(t, x); } else return a; } }
  function term() { let a = unary(); for (;;) { if (take('*')) { const l = a, r = unary(); a = (t, x) => l(t, x) * r(t, x); } else if (take('/')) { const l = a, r = unary(); a = (t, x) => l(t, x) / r(t, x); } else if (peek() && (peek().n !== undefined || peek().id || peek().op === '(')) { const l = a, r = unary(); a = (t, x) => l(t, x) * r(t, x); } else return a; } }
  function unary() { if (take('-')) { const a = unary(); return (t, x) => -a(t, x); } if (take('+')) return unary(); return power(); }
  function power() { const b = atom(); if (take('^')) { const e = unary(); return (t, x) => Math.pow(b(t, x), e(t, x)); } return b; }
  function atom() {
    const k = toks[i++];
    if (!k) throw new Error('The formula ends too soon');
    if (k.n !== undefined) return () => k.n;
    if (k.op === '(') { const a = expr(); if (!take(')')) throw new Error('A “)” is missing'); return a; }
    if (k.id) {
      const id = k.id.toLowerCase();
      if (id === 't') return (t) => t;
      if (id === 'x') return (t, x) => x;
      if (id === 'pi') return () => Math.PI;
      if (id === 'e') return () => Math.E;
      const f = ARB_FN[id];
      if (!f) throw new Error(`“${k.id}” isn’t known`);
      if (!take('(')) throw new Error(`“${k.id}” needs brackets`);
      const args = [expr()];
      while (take(',')) args.push(expr());
      if (!take(')')) throw new Error('A “)” is missing');
      return (t, x) => f(...args.map((a) => a(t, x)));
    }
    throw new Error(`Unexpected “${k.op}”`);
  }
  const f = expr();
  if (i < toks.length) throw new Error(`Unexpected “${toks[i].op || toks[i].id || toks[i].n}”`);
  return f;
}
/* A formula as a waveform: 1024 points over one period, scaled to −1 … 1. Cached by its text. */
const arbCache = new Map();
function arbTable(src) {
  const key = String(src || '');
  if (arbCache.has(key)) return arbCache.get(key);
  let out;
  try {
    const f = parseArb(key), N = 1024, tab = new Float32Array(N);
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < N; k++) { let v = f(k / N, (2 * Math.PI * k) / N); if (!Number.isFinite(v)) v = 0; tab[k] = v; lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const mid = (hi + lo) / 2, half = (hi - lo) / 2 || 1;
    for (let k = 0; k < N; k++) tab[k] = (tab[k] - mid) / half;
    out = { tab };
  } catch (e) { out = { tab: null, error: e.message }; }
  if (arbCache.size > 64) arbCache.clear();
  arbCache.set(key, out);
  return out;
}

/* ------------------------------------------------------------------ */
/* Multimeter                                                          */
/* ------------------------------------------------------------------ */

const DMM_MODES = [
  { v: 'vdc', label: 'V', sub: 'DC', q: 'v' }, { v: 'vac', label: 'V', sub: 'AC', q: 'v' }, { v: 'vacdc', label: 'V', sub: 'AC+DC', q: 'v' },
  { v: 'adc', label: 'A', sub: 'DC', q: 'a' }, { v: 'aac', label: 'A', sub: 'AC', q: 'a' },
  { v: 'ohm', label: 'Ω', sub: '2-wire', q: 'r' }, { v: 'cont', label: '•)))', sub: 'Continuity', q: 'r' }, { v: 'diode', label: '▷|', sub: 'Diode', q: 'v' },
  { v: 'freq', label: 'Hz', sub: 'Frequency', q: 'f' }, { v: 'duty', label: '%', sub: 'Duty cycle', q: 'd' },
];
const DMM_RANGES = {
  v: [[0.2, 1e-3, 'mV'], [2, 1, 'V'], [20, 1, 'V'], [200, 1, 'V'], [1000, 1, 'V']],
  a: [[2e-4, 1e-6, 'µA'], [2e-3, 1e-3, 'mA'], [2e-2, 1e-3, 'mA'], [0.2, 1e-3, 'mA'], [2, 1, 'A'], [10, 1, 'A']],
  r: [[200, 1, 'Ω'], [2e3, 1e3, 'kΩ'], [2e4, 1e3, 'kΩ'], [2e5, 1e3, 'kΩ'], [2e6, 1e6, 'MΩ'], [2e7, 1e6, 'MΩ'], [2e8, 1e6, 'MΩ']],
};
const DMM_TAU = { fast: 2e-3, medium: 20e-3, slow: 0.2 };
const DMM_SOURCE = 3;              // the ohmmeter's open-circuit voltage
const dmmMode = (p) => DMM_MODES.find((m) => m.v === p.mode) || DMM_MODES[0];
const dmmShunt = (p) => (p.shunt === 'ma' ? 1 : 0.01);
const dmmRin = (p) => (p.rin === 'hi' ? 1e10 : 1e7);
/* The ohmmeter's source resistance on a range (fs: the range's full scale): fs/2, so full scale reads 2 V. */
const dmmRs = (fs) => fs / 2;
const dmmOhmRs = (el, m) => (m === 'cont' ? dmmRs(DMM_RANGES.r[0][0]) : dmmRs(dmmRangeFs(el, 'r')));

def('dmm', {
  name: 'Multimeter', cat: 'Instruments', prefix: 'DMM', terms: [[2, 4], [0, 4], [-2, 4]], box: [-2.7, -3.6, 2.7, 4], labelOff: [0, -4.2],
  desc: 'Bench digital multimeter: volts, amps, ohms, continuity, diode, frequency. Double-tap it for its front panel.',
  termNames: ['VΩ', 'COM', 'A'],
  props: [
    { key: 'mode', def: 'vdc', hidden: true },
    { key: 'range', def: 'auto', hidden: true },
    { key: 'digits', def: 4.5, hidden: true },
    { key: 'rate', def: 'medium', hidden: true },
    { key: 'rin', def: '10m', hidden: true },
    { key: 'shunt', def: 'a', hidden: true },
    { key: 'db', def: 'off', hidden: true },
    { key: 'beepTh', def: 30, hidden: true },
  ],
  label: () => '',
  draw(g, c, el) {
    const f = g.fg;
    g.line(2, 2, 2, 4, g.tc(0)); g.line(0, 2, 0, 4, g.tc(1)); g.line(-2, 2, -2, 4, g.tc(2));
    g.roundRect(-2.6, -3.5, 5.2, 5.6, 0.55, f, g.bg);
    g.roundRect(-2.1, -3, 4.2, 1.9, 0.3, g.sel ? f : g.muted, SCREEN_FILL);
    const r = el ? dmmRead(el) : null;
    g.text(r ? r.text : '8.888', 1.85, -2.05, { size: 0.95, weight: 600, align: 'right', color: f });
    g.text(r ? r.unit : 'V', 1.9, -1.45, { size: 0.42, weight: 600, align: 'right', color: g.muted });
    g.text(dmmMode(c.props).label + ' ' + dmmMode(c.props).sub, -1.9, -1.45, { size: 0.42, weight: 600, align: 'left', color: g.muted });
    // the dial, and the three jacks (A, COM, VΩ)
    g.circle(0, -0.1, 0.55, g.muted, null);
    const a = (DMM_MODES.indexOf(dmmMode(c.props)) / DMM_MODES.length) * 2 * Math.PI - Math.PI / 2;
    g.line(0, -0.1, 0.5 * Math.cos(a), -0.1 + 0.5 * Math.sin(a), f);
    const jack = (x, col) => { g.circle(x, 1.35, 0.3, f, g.bg); g.circle(x, 1.35, 0.12, col, col); };
    jack(-2 + 0.15, '#ff3b30'); jack(0, f); jack(2 - 0.15, '#ff3b30');
    g.text('A', -1.85, 0.75, { size: 0.36, weight: 600, color: g.muted });
    g.text('COM', 0, 0.75, { size: 0.36, weight: 600, color: g.muted });
    g.text('VΩ', 1.85, 0.75, { size: 0.36, weight: 600, color: g.muted });
  },
  paths: () => [{ pts: [[2, 4], [2, 2]], k: 0 }, { pts: [[0, 4], [0, 2]], k: 1 }, { pts: [[-2, 4], [-2, 2]], k: 2 }],
  stamp(el, S) {
    const p = el.c.props, [nv, nc, na] = el.n, m = dmmMode(p).v;
    if (m === 'ohm' || m === 'cont' || m === 'diode') {
      // The ohmmeter: a source behind a resistance (Norton), from VΩ out through the part to COM.
      const Rs = m === 'diode' ? 3000 : dmmOhmRs(el, m);
      const Vs = m === 'diode' ? 3.3 : DMM_SOURCE;
      S.G(nv, nc, 1 / Rs); S.Isrc(nc, nv, Vs / Rs);
    } else S.G(nv, nc, 1 / dmmRin(p));
    if (m === 'adc' || m === 'aac') S.G(na, nc, 1 / dmmShunt(p));
  },
  accept(el, S) {
    const p = el.c.props, st = el.st, [nv, nc, na] = el.n, m = dmmMode(p).v;
    const vin = S.V(nv) - S.V(nc), vA = S.V(na) - S.V(nc);
    let x, iV = vin / dmmRin(p);
    if (m === 'ohm' || m === 'cont') {
      const Rs = dmmOhmRs(el, m);
      iV = (vin - DMM_SOURCE) / Rs;
      x = vin >= DMM_SOURCE * 0.9995 ? Infinity : (vin * Rs) / (DMM_SOURCE - vin);
    } else if (m === 'diode') { iV = (vin - 3.3) / 3000; x = vin; }
    else if (m === 'adc' || m === 'aac') x = vA / dmmShunt(p);
    else x = vin;
    const iA = m === 'adc' || m === 'aac' ? vA / dmmShunt(p) : 0;
    el.ti = [iV, -iV - iA, iA];
    if (st.mode !== m) { st.mode = m; st.m = undefined; st.cross = []; st.hiT = 0; st.loT = 0; st.ar = undefined; st.rel = null; st.stats = null; }
    if (!Number.isFinite(x)) { st.inf = true; st.m = undefined; return; }
    st.inf = false;
    // Averaging over the integration time (longer for AC: at least a few periods of what is measured).
    let tau = DMM_TAU[p.rate] || DMM_TAU.medium;
    if ((m === 'vac' || m === 'aac' || m === 'vacdc') && st.f > 0) tau = Math.max(tau, 6 / st.f);
    else if (m === 'vac' || m === 'aac' || m === 'vacdc') tau = Math.max(tau, 0.1);
    const k = Math.min(1, S.dt / tau);
    if (st.m === undefined) { st.m = x; st.q = x * x; }
    st.m += k * (x - st.m); st.q += k * (x * x - st.q);
    // The counter: crossings of the signal's own middle, with a little hysteresis.
    const sig = m === 'adc' || m === 'aac' ? x : vin;
    if (st.cm === undefined) { st.cm = sig; st.cq = 0; }
    const kc = Math.min(1, S.dt / Math.max(0.02, st.f > 0 ? 4 / st.f : 0.05));
    st.cm += kc * (sig - st.cm); st.cq += kc * ((sig - st.cm) ** 2 - st.cq);
    const h = Math.max(1e-6, 0.2 * Math.sqrt(Math.max(0, st.cq)));
    const hiNow = st.hi ? sig > st.cm - h : sig > st.cm + h;
    if (hiNow) st.hiT = (st.hiT || 0) + S.dt; else st.loT = (st.loT || 0) + S.dt;
    if (hiNow && !st.hi) {
      (st.cross || (st.cross = [])).push(S.t);
      if (st.cross.length > 40) st.cross.shift();
      const c = st.cross;
      if (c.length >= 3) {
        const span = c[c.length - 1] - c[0];
        st.f = (c.length - 1) / span;
        st.duty = st.hiT + st.loT > 0 ? st.hiT / (st.hiT + st.loT) : 0;
        if (st.hiT + st.loT > 20 / st.f) { st.hiT *= 0.5; st.loT *= 0.5; }
      }
    }
    st.hi = hiNow;
    st.lastCross = st.cross && st.cross.length ? st.cross[st.cross.length - 1] : -Infinity;
    if (S.t - st.lastCross > 2 && st.f) { st.f = 0; st.cross = []; }
  },
  measure(el, S) { return { v: S.V(el.n[0]) - S.V(el.n[1]), i: el.ti ? el.ti[2] : 0 }; },
  readout(el) { const r = dmmRead(el); return [['Reading', r.ol ? 'OL' : `${r.text} ${r.unit}`], ['Function', `${dmmMode(el.c.props).label} ${dmmMode(el.c.props).sub}`]]; },
  open(app, c) { Instruments.open(app, c); },
  openLabel: 'Open front panel',
  inspect(app, host, c) { Instruments.inspectButton(app, host, c); },
});

/* The range in use (manual, or picked automatically from what is measured), as its full scale. */
function dmmRangeFs(el, q) {
  const p = el.c.props, list = DMM_RANGES[q] || DMM_RANGES.v;
  if (p.range !== 'auto') { const i = clamp(Math.round(num(p.range, 1)), 0, list.length - 1); return list[i][0]; }
  const st = el.st;
  if (st.ar === undefined || st.arq !== q) { st.ar = q === 'r' ? 3 : list.length - 1; st.arq = q; }
  return list[clamp(st.ar, 0, list.length - 1)][0];
}
/* What the display shows: the reading in the range's units, as many digits as it has. Refreshed a few times a second. */
function dmmRead(el, force) {
  const st = el.st, p = el.c.props, now = performance.now();
  if (st.read && !force && now - st.readAt < 180) return st.read;
  if (st.hold && st.read) return st.read;
  const mode = dmmMode(p), m = mode.v;
  let val, q = mode.q, ol = false;
  const rms = Math.sqrt(Math.max(0, (st.q ?? 0) - (st.m ?? 0) ** 2));
  if (st.m === undefined && !st.inf) val = 0;
  else if (m === 'vac' || m === 'aac') val = rms;
  else if (m === 'vacdc') val = Math.sqrt(Math.max(0, st.q ?? 0));
  else if (m === 'freq') val = st.f || 0;
  else if (m === 'duty') val = (st.duty || 0) * 100;
  else if (st.inf) { val = Infinity; ol = true; }
  else val = st.m;
  if (m === 'cont' || m === 'diode') q = m === 'cont' ? 'r' : 'v';
  let text, unit;
  const counts = { 4.5: 5, 5.5: 6, 6.5: 7 }[p.digits] || 5;
  if (q === 'f' || q === 'd') {
    unit = q === 'd' ? '%' : 'Hz';
    if (q === 'f') { const s = fmtSI(val, 'Hz', counts, true).split(' '); text = s[0]; unit = s[1] || 'Hz'; }
    else text = val.toFixed(2);
    if (!val) text = q === 'f' ? '0.000' : '0.00';
  } else {
    const list = DMM_RANGES[q];
    let ri;
    if (m === 'cont') ri = 0;
    else if (m === 'diode') ri = 1;
    else if (p.range !== 'auto') ri = clamp(Math.round(num(p.range, 1)), 0, list.length - 1);
    else {
      // auto range: up when it overflows, down when it would fit the next range comfortably
      if (st.ar === undefined || st.arq !== q) { st.ar = list.length - 1; st.arq = q; }
      const a = Math.abs(val);
      while (st.ar < list.length - 1 && !(a < list[st.ar][0] * 0.95)) st.ar++;
      while (st.ar > 0 && a < list[st.ar - 1][0] * 0.9) st.ar--;
      ri = st.ar;
    }
    const [fs, mul, u] = list[ri];
    unit = m === 'diode' ? 'V' : u;
    let v = val;
    if (st.rel != null && Number.isFinite(v)) v -= st.rel;
    if (!Number.isFinite(v) || Math.abs(v) > fs * (fs === 1000 || fs === 10 ? 1.05 : 1) || (m === 'diode' && val > 3)) ol = true;
    const dec = Math.max(0, counts - String(Math.round(fs / mul)).length);     // 4½ digits: 1.9999 V, 19.999 V, 199.99 mV
    text = ol ? 'OL' : (v / mul).toFixed(Math.min(6, dec));
    if (!ol && p.db !== 'off' && q === 'v') {
      const ref = p.db === 'dbm' ? Math.sqrt(1e-3 * 600) : 1;
      text = Math.abs(v) > 1e-12 ? (20 * Math.log10(Math.abs(v) / ref)).toFixed(2) : '-∞';
      unit = p.db === 'dbm' ? 'dBm' : 'dBV';
    }
    st.fs = fs;
  }
  const beep = m === 'cont' && !ol && Number.isFinite(val) && val < num(p.beepTh, 30);
  const read = { text, unit, ol, value: val, beep, rangeFs: st.fs };
  st.read = read; st.readAt = now;
  // min / max / average of what is shown
  if (!ol && Number.isFinite(val)) {
    const s = st.stats || (st.stats = { min: Infinity, max: -Infinity, sum: 0, n: 0 });
    s.min = Math.min(s.min, val); s.max = Math.max(s.max, val); s.sum += val; s.n++;
  }
  return read;
}

/* ------------------------------------------------------------------ */
/* Oscilloscope                                                        */
/* ------------------------------------------------------------------ */

const SC_CAP = 16384, SC_N = 1000;
const scopeProps = () => {
  const out = [];
  for (let n = 1; n <= 4; n++) {
    out.push({ key: `on${n}`, def: n <= 2, hidden: true }, { key: `vd${n}`, def: 1, hidden: true }, { key: `pos${n}`, def: n === 1 ? 1 : n === 2 ? -1 : 0, hidden: true },
      { key: `cpl${n}`, def: 'dc', hidden: true }, { key: `pr${n}`, def: 1, hidden: true }, { key: `inv${n}`, def: false, hidden: true });
  }
  out.push(
    { key: 'td', def: 1e-3, hidden: true }, { key: 'delay', def: 0, hidden: true }, { key: 'disp', def: 'yt', hidden: true }, { key: 'xs', def: 1, hidden: true }, { key: 'ys', def: 2, hidden: true },
    { key: 'tsrc', def: 1, hidden: true }, { key: 'tslope', def: 'rise', hidden: true }, { key: 'tlev', def: 0, hidden: true },
    { key: 'tmode', def: 'auto', hidden: true }, { key: 'hold', def: 0, hidden: true },
    { key: 'acq', def: 'normal', hidden: true }, { key: 'avgN', def: 16, hidden: true }, { key: 'persist', def: false, hidden: true },
    { key: 'math', def: 'off', hidden: true }, { key: 'ma', def: 1, hidden: true }, { key: 'mb', def: 2, hidden: true }, { key: 'mvd', def: 1, hidden: true },
    { key: 'meas', def: '1:freq,1:vpp,1:vrms', hidden: true },
    { key: 'cur', def: 'off', hidden: true }, { key: 'csrc', def: 1, hidden: true },
    { key: 'cx1', def: 0.3, hidden: true }, { key: 'cx2', def: 0.7, hidden: true }, { key: 'cy1', def: 0.35, hidden: true }, { key: 'cy2', def: 0.65, hidden: true },
    { key: 'earth', def: true, hidden: true },
  );
  return out;
};
/* X–Y: one input across, another up, on a square screen of 8 × 8 divisions, so that a circle is round. put(x, y, pen) gets each point in divisions
   from the middle; pen: is it joined to the one before. */
const scopeXY = (p) => [clamp(Math.round(num(p.xs, 1)), 1, 4), clamp(Math.round(num(p.ys, 2)), 1, 4)];
function xyPoints(fr, p, put, step = 1) {
  const [a, b] = scopeXY(p), X = fr.v[a - 1], Y = fr.v[b - 1], vx = num(p[`vd${a}`], 1), vy = num(p[`vd${b}`], 1), px = num(p[`pos${a}`], 0), py = num(p[`pos${b}`], 0); let pen = false;
  for (let j = 0; j < SC_N; j += step) { if (!Number.isFinite(X[j]) || !Number.isFinite(Y[j])) { pen = false; continue; } put(X[j] / vx + px, Y[j] / vy + py, pen); pen = true; }
}
const scopeRin = (p, n) => (num(p[`pr${n}`], 1) === 10 ? 1e7 : 1e6);

def('oscilloscope', {
  name: 'Oscilloscope', cat: 'Instruments', prefix: 'OSC', terms: [[-5, 4], [-3, 4], [-1, 4], [1, 4], [3, 4], [5, 4]], box: [-5.7, -4.6, 5.7, 4], labelOff: [0, -5.2],
  desc: 'Four-channel oscilloscope with external trigger, measurements, cursors and maths. Double-tap it for its front panel.',
  termNames: ['CH1', 'CH2', 'CH3', 'CH4', 'EXT', 'GND'],
  autoGround: 5,
  props: scopeProps(),
  label: () => '',
  draw(g, c, el, S) {
    const f = g.fg, p = c.props;
    for (let k = 0; k < 6; k++) g.line(-5 + 2 * k, 2.4, -5 + 2 * k, 4, g.tc(k));
    g.roundRect(-5.6, -4.5, 11.2, 6.9, 0.6, f, g.bg);
    const sx = -5.1, sy = -4, sw = 7.4, sh = 4.6;
    g.roundRect(sx, sy, sw, sh, 0.3, g.sel ? f : g.muted, SCREEN_FILL);
    // the graticule, faintly, and what it shows
    const ctx = g.ctx;
    ctx.save();
    ctx.globalAlpha = 0.22; ctx.strokeStyle = g.muted; ctx.lineWidth = g.lw * 0.6;
    ctx.beginPath();
    for (let i = 1; i < 10; i++) { ctx.moveTo(sx + (sw * i) / 10, sy); ctx.lineTo(sx + (sw * i) / 10, sy + sh); }
    for (let i = 1; i < 8; i++) { ctx.moveTo(sx, sy + (sh * i) / 8); ctx.lineTo(sx + sw, sy + (sh * i) / 8); }
    ctx.stroke();
    ctx.restore();
    if (el && S) {
      const fr = scopeAcquire(el);
      ctx.save();
      ctx.beginPath(); ctx.rect(sx, sy, sw, sh); ctx.clip();
      ctx.lineWidth = g.lw * 1.2;
      if (fr && p.disp === 'xy') {
        const u = sh / 8; ctx.strokeStyle = INSTR_COLORS[scopeXY(p)[1] - 1]; ctx.beginPath();
        xyPoints(fr, p, (x, y, pen) => { const X = sx + sw / 2 + x * u, Y = sy + sh / 2 - y * u; if (pen) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }, 2); ctx.stroke();
      } else if (fr) {
        for (let n = 1; n <= 4; n++) {
          if (!p[`on${n}`]) continue;
          const v = fr.v[n - 1], vd = num(p[`vd${n}`], 1), pos = num(p[`pos${n}`], 0);
          ctx.strokeStyle = INSTR_COLORS[n - 1];
          ctx.beginPath();
          let pen = false;
          for (let j = 0; j < SC_N; j += 4) {
            const y = v[j];
            if (!Number.isFinite(y)) { pen = false; continue; }
            const X = sx + (sw * j) / (SC_N - 1), Y = sy + sh / 2 - ((y / vd + pos) * sh) / 8;
            if (pen) ctx.lineTo(X, Y); else { ctx.moveTo(X, Y); pen = true; }
          }
          ctx.stroke();
        }
      }
      ctx.restore();
    } else {
      const pts = [];
      for (let i = 0; i <= 40; i++) pts.push([sx + (sw * i) / 40, sy + sh / 2 - Math.sin((i / 40) * 4 * Math.PI) * sh * 0.28]);
      g.poly(pts, INSTR_COLORS[0]);
    }
    // the knobs at the right
    for (const [x, y, r] of [[3.55, -3.1, 0.5], [3.55, -1.3, 0.5], [3.55, 0.5, 0.42], [4.85, -3.1, 0.32], [4.85, -1.3, 0.32], [4.85, 0.5, 0.32]]) g.circle(x, y, r, g.muted, null);
    // the inputs: BNCs, coloured by channel
    for (let k = 0; k < 6; k++) {
      const x = -5 + 2 * k;
      g.circle(x, 1.75, 0.36, f, g.bg);
      g.circle(x, 1.75, 0.14, k < 5 ? INSTR_COLORS[k] : f, k < 5 ? INSTR_COLORS[k] : f);
    }
  },
  paths: () => [0, 1, 2, 3, 4, 5].map((k) => ({ pts: [[-5 + 2 * k, 4], [-5 + 2 * k, 2.4]], k })),
  stamp(el, S) {
    const p = el.c.props, gnd = el.n[5];
    for (let n = 1; n <= 4; n++) S.G(el.n[n - 1], gnd, 1 / scopeRin(p, n));
    S.G(el.n[4], gnd, 1e-6);
    if (p.earth) S.G(gnd, 0, GON);
  },
  accept(el, S) {
    const p = el.c.props, st = el.st, g = S.V(el.n[5]);
    const b = st.buf || (st.buf = { t: new Float64Array(SC_CAP), v: [0, 1, 2, 3, 4].map(() => new Float32Array(SC_CAP)), head: 0, n: 0, last: -Infinity });
    const hp = st.hp || (st.hp = [[0, 0], [0, 0], [0, 0], [0, 0]]);
    const a = 1 / (1 + 2 * Math.PI * 10 * S.dt);       // AC coupling: a 10 Hz high-pass
    const cur = st.cur || (st.cur = new Float64Array(5));
    const ti = el.ti || (el.ti = [0, 0, 0, 0, 0, 0]);
    let itot = 0;
    for (let n = 1; n <= 4; n++) {
      const raw = S.V(el.n[n - 1]) - g;
      ti[n - 1] = raw / scopeRin(p, n); itot += ti[n - 1];
      const h = hp[n - 1], y = a * (h[0] + raw - h[1]);
      h[0] = y; h[1] = raw;
      const cpl = p[`cpl${n}`];
      let v = cpl === 'gnd' ? 0 : cpl === 'ac' ? y : raw;
      if (p[`inv${n}`]) v = -v;
      cur[n - 1] = v;
    }
    cur[4] = S.V(el.n[4]) - g;
    ti[4] = cur[4] * 1e-6; ti[5] = -itot - ti[4];
    const W = 10 * clamp(num(p.td, 1e-3), 1e-7, 100), si = W / SC_N;
    if (S.t - b.last < si * 0.999 && S.t >= b.last) return;
    if (S.t < b.last) { b.n = 0; b.head = 0; }      // (the simulation started again)
    b.last = S.t;
    const i = b.head;
    b.t[i] = S.t;
    for (let k = 0; k < 5; k++) b.v[k][i] = cur[k];
    b.head = (i + 1) % SC_CAP;
    if (b.n < SC_CAP) b.n++;
  },
  measure(el, S) { return { v: S.V(el.n[0]) - S.V(el.n[5]), i: el.ti ? el.ti[0] : 0 }; },
  readout(el, S) {
    const out = [];
    for (let n = 1; n <= 4; n++) if (el.c.props[`on${n}`]) out.push([`CH${n}`, fmtSI(S.V(el.n[n - 1]) - S.V(el.n[5]), 'V')]);
    return out;
  },
  open(app, c) { Instruments.open(app, c); },
  openLabel: 'Open front panel',
  inspect(app, host, c) { Instruments.inspectButton(app, host, c); },
});

/* The ring buffer, as samples: index of the oldest, and a sample's time and value. */
const scIdx = (b, k) => (b.head - b.n + k + SC_CAP) % SC_CAP;
/* The value of input k at time t (linear between samples), NaN outside what is recorded. */
function scAt(b, k, t) {
  if (b.n < 2) return NaN;
  let lo = 0, hi = b.n - 1;
  if (t < b.t[scIdx(b, 0)] || t > b.t[scIdx(b, hi)]) return NaN;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (b.t[scIdx(b, mid)] <= t) lo = mid; else hi = mid; }
  const i0 = scIdx(b, lo), i1 = scIdx(b, hi), t0 = b.t[i0], t1 = b.t[i1];
  const u = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
  return b.v[k][i0] + (b.v[k][i1] - b.v[k][i0]) * u;
}
function scFrame(b, start, W) {
  const v = [0, 1, 2, 3, 4].map(() => new Float32Array(SC_N));
  // walk the samples once, in step with the frame's points
  let lo = 0;
  const tAt = (k) => b.t[scIdx(b, k)];
  for (let j = 0; j < SC_N; j++) {
    const t = start + (W * j) / (SC_N - 1);
    if (b.n < 2 || t < tAt(0) || t > tAt(b.n - 1)) { for (let k = 0; k < 5; k++) v[k][j] = NaN; continue; }
    while (lo < b.n - 2 && tAt(lo + 1) <= t) lo++;
    const i0 = scIdx(b, lo), i1 = scIdx(b, lo + 1), t0 = b.t[i0], t1 = b.t[i1], u = t1 > t0 ? clamp((t - t0) / (t1 - t0), 0, 1) : 0;
    for (let k = 0; k < 5; k++) v[k][j] = b.v[k][i0] + (b.v[k][i1] - b.v[k][i0]) * u;
  }
  return { start, W, v };
}
/* Take a new picture when there is one to take: triggered (the newest trigger whose whole screen has
   been recorded), or, in auto, the newest screen when nothing has triggered for a while; roll mode
   always shows the newest screen. Kept in el.st.frame (and averaged, and remembered for persistence). */
function scopeAcquire(el) {
  const st = el.st, p = el.c.props, b = st.buf;
  if (!b || b.n < 2) return st.frame || null;
  const tNew = b.t[scIdx(b, b.n - 1)];
  if (st.stopped || (st.seen === tNew && st.frame)) return st.frame || null;
  st.seen = tNew;
  const W = 10 * clamp(num(p.td, 1e-3), 1e-7, 100), delay = num(p.delay, 0);
  const sig = [p.td, p.delay, p.tsrc, p.tslope, p.tlev, p.disp, p.acq, p.avgN].join();
  if (st.sig !== sig) { st.sig = sig; st.avg = null; st.hist = []; st.lastTrig = -Infinity; st.frame = null; st.lastFrameT = undefined; }
  let fr = null, status;
  if (p.disp === 'roll') { fr = scFrame(b, tNew - W, W); status = 'Roll'; }
  else {
    // Trigger: the newest crossing of the level (on the chosen input) whose screen is complete.
    const k = clamp(Math.round(num(p.tsrc, 1)), 1, 5) - 1, lev = num(p.tlev, 0), slope = p.tslope;
    const vd = k < 4 ? num(p[`vd${k + 1}`], 1) : 1, hys = vd * 0.04;
    const hold = Math.max(0, num(p.hold, 0));
    let T = null;
    // (hysteresis: before crossing upwards the signal must have been clearly below, and the other way round)
    let below = false, above = false, found = [];
    for (let q = 1; q < b.n; q++) {
      const i0 = scIdx(b, q - 1), i1 = scIdx(b, q), v0 = b.v[k][i0], v1 = b.v[k][i1];
      if (v0 < lev - hys) below = true;
      if (v0 > lev + hys) above = true;
      const up = below && v0 < lev && v1 >= lev, dn = above && v0 > lev && v1 <= lev;
      if ((slope === 'rise' && up) || (slope === 'fall' && dn) || (slope === 'either' && (up || dn))) {
        const t0 = b.t[i0], t1 = b.t[i1];
        found.push(t0 + ((t1 - t0) * (lev - v0)) / (v1 - v0 || 1));
      }
      if (up) below = false;
      if (dn) above = false;
    }
    // holdoff: triggers closer than that to the one before don't count
    if (hold > 0 && found.length) { const kept = []; let last = -Infinity; for (const t of found) if (t - last >= hold) { kept.push(t); last = t; } found = kept; }
    for (let q = found.length - 1; q >= 0; q--) {
      const t = found[q];
      if (t + delay + W / 2 <= tNew && t > (st.lastTrig ?? -Infinity)) { T = t; break; }
    }
    if (T !== null) {
      fr = scFrame(b, T + delay - W / 2, W); fr.T = T;
      st.lastTrig = T; st.autoAt = tNew; status = 'Trig’d';
      st.lastKind = status; st.lastFrameT = tNew;
      if (p.tmode === 'single') { st.stopped = true; status = 'Stop'; }
    } else if (p.tmode === 'auto' && tNew - (found.length ? found[found.length - 1] : -Infinity) > 2 * W + hold && tNew - (st.autoAt ?? -Infinity) >= W / 2) {
      fr = scFrame(b, tNew - W, W); status = 'Auto';
      st.autoAt = tNew; st.lastKind = status; st.lastFrameT = tNew;
    } else if (p.tmode === 'single') status = 'Ready';
    else status = st.lastFrameT !== undefined && tNew - st.lastFrameT <= 2 * W + hold ? st.lastKind : p.tmode === 'auto' ? 'Auto' : 'Wait';   // (between pictures: as the last one was taken)
  }
  st.status = status;
  if (fr) {
    if (p.acq === 'avg') {
      const N = clamp(Math.round(num(p.avgN, 16)), 2, 1024);
      if (!st.avg) { st.avg = { v: fr.v.map((a) => Float32Array.from(a)), n: 1 }; }
      else {
        st.avg.n = Math.min(N, st.avg.n + 1);
        for (let k = 0; k < 5; k++) { const A = st.avg.v[k], B = fr.v[k]; for (let j = 0; j < SC_N; j++) { if (!Number.isFinite(A[j])) A[j] = B[j]; else if (Number.isFinite(B[j])) A[j] += (B[j] - A[j]) / st.avg.n; } }
      }
      fr = { ...fr, v: st.avg.v.map((a) => Float32Array.from(a)) };
    }
    if (p.persist) { (st.hist || (st.hist = [])).push(fr); if (st.hist.length > 14) st.hist.shift(); }
    st.frame = fr;
    st.frames = (st.frames || 0) + 1;
  }
  return st.frame || null;
}

/* Automatic measurements on a trace of the frame shown. */
const MEAS = {
  freq: ['Frequency', 'Hz'], period: ['Period', 's'], vpp: ['Peak-peak', 'V'], vmax: ['Maximum', 'V'], vmin: ['Minimum', 'V'], vavg: ['Mean', 'V'], vrms: ['RMS', 'V'],
  vacrms: ['AC RMS', 'V'], vamp: ['Amplitude', 'V'], rise: ['Rise time', 's'], fall: ['Fall time', 's'], duty: ['Duty cycle', '%'], pwidth: ['+ Width', 's'], nwidth: ['− Width', 's'],
};
function measureTrace(v, start, W, what) {
  const dt = W / (SC_N - 1);
  let lo = Infinity, hi = -Infinity, sum = 0, sq = 0, n = 0;
  for (let j = 0; j < SC_N; j++) { const y = v[j]; if (!Number.isFinite(y)) continue; lo = Math.min(lo, y); hi = Math.max(hi, y); sum += y; sq += y * y; n++; }
  if (!n) return NaN;
  const mean = sum / n;
  switch (what) {
    case 'vpp': return hi - lo;
    case 'vmax': return hi;
    case 'vmin': return lo;
    case 'vavg': return mean;
    case 'vrms': return Math.sqrt(sq / n);
    case 'vacrms': return Math.sqrt(Math.max(0, sq / n - mean * mean));
    case 'vamp': return hi - lo;
  }
  // timing: crossings of the middle (with hysteresis), and of 10 % and 90 % for the edges
  const mid = (hi + lo) / 2, hy = (hi - lo) * 0.1;
  if (hi - lo < 1e-9) return NaN;
  const ups = [], dns = [];
  let state = null;
  for (let j = 1; j < SC_N; j++) {
    const y0 = v[j - 1], y1 = v[j];
    if (!Number.isFinite(y0) || !Number.isFinite(y1)) continue;
    if (y1 > mid + hy && state !== 'hi') { if (state === 'lo') ups.push(start + dt * (j - 1 + (mid - y0) / (y1 - y0 || 1))); state = 'hi'; }
    else if (y1 < mid - hy && state !== 'lo') { if (state === 'hi') dns.push(start + dt * (j - 1 + (mid - y0) / (y1 - y0 || 1))); state = 'lo'; }
  }
  const period = ups.length >= 2 ? (ups[ups.length - 1] - ups[0]) / (ups.length - 1) : dns.length >= 2 ? (dns[dns.length - 1] - dns[0]) / (dns.length - 1) : NaN;
  if (what === 'freq') return 1 / period;
  if (what === 'period') return period;
  const pw = (() => { for (const u of ups) { const d = dns.find((x) => x > u); if (d !== undefined) return d - u; } return NaN; })();
  if (what === 'pwidth') return pw;
  if (what === 'nwidth') return period - pw;
  if (what === 'duty') return (pw / period) * 100;
  if (what === 'rise' || what === 'fall') {
    const l10 = lo + (hi - lo) * 0.1, l90 = lo + (hi - lo) * 0.9;
    const up = what === 'rise';
    let a = null;
    for (let j = 1; j < SC_N; j++) {
      const y0 = v[j - 1], y1 = v[j];
      if (!Number.isFinite(y0) || !Number.isFinite(y1)) continue;
      const at = (L) => start + dt * (j - 1 + (L - y0) / (y1 - y0 || 1));
      if (up) { if (a === null && y0 < l10 && y1 >= l10) a = at(l10); else if (a !== null && y0 < l90 && y1 >= l90) return at(l90) - a; }
      else { if (a === null && y0 > l90 && y1 <= l90) a = at(l90); else if (a !== null && y0 > l10 && y1 <= l10) return at(l10) - a; }
    }
    return NaN;
  }
  return NaN;
}
function fmtMeas(what, x) {
  if (!Number.isFinite(x)) return '—';
  if (what === 'duty') return `${x.toFixed(1)} %`;
  return fmtSI(x, MEAS[what][1], 4);
}

/* The maths trace of a frame (A+B, A−B, A×B), in volts (or V² for a product). */
function mathTrace(fr, p) {
  const A = fr.v[clamp(num(p.ma, 1), 1, 4) - 1], B = fr.v[clamp(num(p.mb, 2), 1, 4) - 1], out = new Float32Array(SC_N);
  for (let j = 0; j < SC_N; j++) out[j] = p.math === 'add' ? A[j] + B[j] : p.math === 'sub' ? A[j] - B[j] : A[j] * B[j];
  return out;
}
/* The spectrum of a trace: 1024 points, Hann window, magnitude in dBV (RMS) per bin. */
function spectrum(v) {
  const N = 1024, re = new Float64Array(N), im = new Float64Array(N);
  let n = 0, mean = 0;
  for (let j = 0; j < SC_N; j++) if (Number.isFinite(v[j])) { mean += v[j]; n++; }
  if (!n) return null;
  for (let j = 0; j < N; j++) {
    const y = j < SC_N && Number.isFinite(v[j]) ? v[j] : 0;
    const w = j < SC_N ? 0.5 - 0.5 * Math.cos((2 * Math.PI * j) / (SC_N - 1)) : 0;
    re[j] = y * w;
  }
  for (let i = 1, j = 0; i < N; i++) { let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= N; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < N; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k + len / 2] = re[i + k] - ar; im[i + k + len / 2] = im[i + k] - ai;
        re[i + k] += ar; im[i + k] += ai;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  const out = new Float32Array(N / 2), cg = SC_N * 0.5;      // (the window's coherent gain)
  // a sine of peak A shows as its RMS, A/√2 (in dBV); the DC bin as the mean
  for (let k = 0; k < N / 2; k++) { const a = (Math.hypot(re[k], im[k]) / cg) * (k ? Math.SQRT1_2 : 0.5); out[k] = 20 * Math.log10(Math.max(a, 1e-9)); }
  return out;
}

/* ------------------------------------------------------------------ */
/* Arbitrary waveform generator                                        */
/* ------------------------------------------------------------------ */

const AWG_WAVES = [
  { v: 'sine', label: 'Sine' }, { v: 'square', label: 'Square' }, { v: 'triangle', label: 'Triangle' }, { v: 'ramp', label: 'Ramp' }, { v: 'pulse', label: 'Pulse' },
  { v: 'noise', label: 'Noise' }, { v: 'prbs', label: 'PRBS' }, { v: 'dc', label: 'DC' }, { v: 'arb', label: 'Arb' },
];
const awgProps = () => {
  const out = [];
  for (let n = 1; n <= 2; n++) {
    out.push(
      { key: `out${n}`, def: n === 1, hidden: true }, { key: `w${n}`, def: n === 1 ? 'sine' : 'square', hidden: true },
      { key: `f${n}`, def: 1000, hidden: true }, { key: `a${n}`, def: 2, hidden: true }, { key: `o${n}`, def: 0, hidden: true }, { key: `ph${n}`, def: 0, hidden: true },
      { key: `d${n}`, def: 50, hidden: true }, { key: `sym${n}`, def: 100, hidden: true }, { key: `edge${n}`, def: 1e-6, hidden: true },
      { key: `arb${n}`, def: 'sin(x) + 0.3*sin(3*x)', hidden: true },
      { key: `z${n}`, def: 50, hidden: true }, { key: `ld${n}`, def: 'hiz', hidden: true },
      { key: `mod${n}`, def: 'off', hidden: true }, { key: `mf${n}`, def: 100, hidden: true }, { key: `md${n}`, def: 50, hidden: true }, { key: `ms${n}`, def: 'sine', hidden: true },
      { key: `sw${n}`, def: 'off', hidden: true }, { key: `ss${n}`, def: 100, hidden: true }, { key: `se${n}`, def: 10000, hidden: true }, { key: `st${n}`, def: 0.1, hidden: true },
      { key: `bu${n}`, def: false, hidden: true }, { key: `bn${n}`, def: 3, hidden: true }, { key: `bp${n}`, def: 0.01, hidden: true },
    );
  }
  out.push({ key: 'lock', def: false, hidden: true }, { key: 'earth', def: true, hidden: true });
  return out;
};
const PRBS7 = (() => { const out = new Uint8Array(127); let s = 0x7f; for (let i = 0; i < 127; i++) { const b = ((s >> 6) ^ (s >> 5)) & 1; s = ((s << 1) | b) & 0x7f; out[i] = s & 1; } return out; })();
function gauss() { let u = 0, v = 0; while (u === 0) u = Math.random(); while (v === 0) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function modShape(shape, ph) { return shape === 'square' ? (ph % 1 < 0.5 ? 1 : -1) : shape === 'triangle' ? wave('triangle', ph, 1) : shape === 'ramp' ? 2 * (ph % 1) - 1 : Math.sin(2 * Math.PI * ph); }
/* One channel's waveform at phase ph (cycles, any size), from −1 to 1 (DC: 0). cyc: whole cycles so far (PRBS). */
function awgShape(p, n, ph, duty, cyc) {
  const w = p[`w${n}`], f = ph - Math.floor(ph);
  switch (w) {
    case 'square': return f < duty ? 1 : -1;
    case 'triangle': return f < 0.5 ? 4 * f - 1 : 3 - 4 * f;
    case 'ramp': {
      const s = clamp(num(p[`sym${n}`], 100), 0, 100) / 100;
      if (s >= 1) return 2 * f - 1;
      if (s <= 0) return 1 - 2 * f;
      return f < s ? -1 + (2 * f) / s : 1 - (2 * (f - s)) / (1 - s);
    }
    case 'pulse': {
      const e = clamp(num(p[`edge${n}`], 1e-6) * Math.max(1e-9, num(p[`f${n}`], 1000)), 0, 0.25);
      if (e <= 0) return f < duty ? 1 : -1;
      if (f < e) return -1 + (2 * f) / e;
      if (f < duty) return 1;
      if (f < duty + e) return 1 - (2 * (f - duty)) / e;
      return -1;
    }
    case 'prbs': return PRBS7[((cyc % 127) + 127) % 127] ? 1 : -1;
    case 'dc': return 0;
    case 'arb': { const t = arbTable(p[`arb${n}`]).tab; return t ? t[Math.floor(f * t.length) % t.length] : 0; }
    default: return Math.sin(2 * Math.PI * f);
  }
}
/* What a channel puts out at time t (its EMF), and the phase it has reached (st.ph[n]: before this step). */
function awgEmf(el, n, t, dt) {
  const p = el.c.props, st = el.st;
  const ph = st.ph || (st.ph = [0, 0, 0]), cy = st.cyc || (st.cyc = [0, 0, 0]);
  const src = n === 2 && p.lock ? 1 : n;            // channel 2 locked to channel 1: its clock, its own phase and shape
  let fr = Math.max(0, num(p[`f${src}`], 1000));
  // sweep
  const sw = p[`sw${src}`];
  if (sw === 'lin' || sw === 'log') {
    const T = Math.max(1e-6, num(p[`st${src}`], 0.1)), u = (t % T) / T, f0 = Math.max(1e-6, num(p[`ss${src}`], 100)), f1 = Math.max(1e-6, num(p[`se${src}`], 10000));
    fr = sw === 'lin' ? f0 + (f1 - f0) * u : f0 * Math.pow(f1 / f0, u);
  }
  const mode = p[`mod${n}`], mf = Math.max(0, num(p[`mf${n}`], 100)), md = num(p[`md${n}`], 50), m = modShape(p[`ms${n}`], mf * t);
  if (mode === 'fm') fr = Math.max(0, fr + md * m);
  // the phase: integrated, so changing the frequency (FM, sweep) never jumps
  let phase = ph[src] + fr * dt, cyc = cy[src];
  if (Math.floor(phase) > Math.floor(ph[src])) cyc += Math.floor(phase) - Math.floor(ph[src]);
  // burst: n cycles, then quiet until the next burst
  let quiet = false;
  if (p[`bu${src}`]) {
    const P = Math.max(1e-6, num(p[`bp${src}`], 0.01)), k = Math.floor(t / P);
    if ((st.bk || (st.bk = [0, -1, -1]))[src] !== k) { phase = fr * (t - k * P); cyc = 0; }
    if (phase >= Math.max(1, Math.round(num(p[`bn${src}`], 3)))) quiet = true;
  }
  const next = { src, phase, cyc, bk: p[`bu${src}`] ? Math.floor(t / Math.max(1e-6, num(p[`bp${src}`], 0.01))) : null };
  let duty = clamp(num(p[`d${n}`], 50), 0.1, 99.9) / 100;
  if (mode === 'pwm') duty = clamp(duty + (md / 100) * m * 0.5, 0.001, 0.999);
  let phx = phase + num(p[`ph${n}`], 0) / 360;
  if (mode === 'pm') phx += (md / 360) * m;
  const amp = num(p[`a${n}`], 2) / 2, off = num(p[`o${n}`], 0);
  let y;
  if (p[`w${n}`] === 'noise') {
    if (st.nzT?.[n] !== t) { (st.nzT || (st.nzT = []))[n] = t; (st.nz || (st.nz = []))[n] = clamp(gauss() / 3, -1, 1); }
    y = st.nz[n];
  } else y = quiet ? 0 : awgShape(p, n, phx, duty, cyc);
  if (mode === 'am') y *= (1 + (clamp(md, 0, 120) / 100) * m) / (1 + clamp(md, 0, 120) / 100);
  let v = off + amp * y;
  if (p[`ld${n}`] === '50' && num(p[`z${n}`], 50) === 50) v *= 2;     // set for a 50 Ω load: twice that, unloaded
  return { v, sync: quiet ? 0 : (phase - Math.floor(phase)) < 0.5 ? 5 : 0, fr, next };
}
/* After a step: each channel's clock moves on to where this step took it (a locked channel 2 has none of its own). */
function awgCommit(st, e) {
  const q = e.next;
  st.ph[q.src] = q.phase; st.cyc[q.src] = q.cyc;
  if (q.bk !== null) st.bk[q.src] = q.bk;
}

def('awg', {
  name: 'Waveform Generator', cat: 'Instruments', prefix: 'AWG', terms: [[-3, 3], [-1, 3], [1, 3], [3, 3]], box: [-3.8, -3.4, 3.8, 3], labelOff: [0, -4],
  desc: 'Two-channel arbitrary waveform generator with modulation, sweep, burst and sync. Double-tap it for its front panel.',
  termNames: ['CH1', 'CH2', 'SYNC', 'GND'],
  autoGround: 3,
  props: awgProps(),
  label: () => '',
  draw(g, c) {
    const f = g.fg, p = c.props;
    for (let k = 0; k < 4; k++) g.line(-3 + 2 * k, 1.5, -3 + 2 * k, 3, g.tc(k));
    g.roundRect(-3.7, -3.3, 7.4, 4.8, 0.55, f, g.bg);
    g.roundRect(-3.2, -2.8, 4.4, 2.5, 0.3, g.sel ? f : g.muted, SCREEN_FILL);
    // channel 1's shape (or 2's, when only it is on), and its frequency
    const n = !p.out1 && p.out2 ? 2 : 1;
    const pts = [];
    for (let i = 0; i <= 48; i++) {
      const ph = (i / 48) * 2;
      const y = p[`w${n}`] === 'noise' ? Math.sin(i * 12.9898) * 0.8 : awgShape(p, n, ph, clamp(num(p[`d${n}`], 50), 0.1, 99.9) / 100, Math.floor(ph * 3));
      pts.push([-3 + (4 * i) / 48, -1.75 - y * 0.55]);
    }
    g.poly(pts, INSTR_COLORS[n - 1]);
    g.text(p[`w${n}`] === 'dc' ? fmtSI(num(p[`o${n}`], 0), 'V') : fmtSI(num(p[`f${n}`], 1000), 'Hz'), -1, -0.65, { size: 0.42, weight: 600, color: g.muted });
    for (const [x, y] of [[2, -2.2], [3, -2.2], [2, -1.1], [3, -1.1]]) g.roundRect(x - 0.35, y - 0.3, 0.7, 0.6, 0.12, g.muted, null);
    for (let k = 0; k < 4; k++) {
      const x = -3 + 2 * k, on = k === 0 ? p.out1 : k === 1 ? p.out2 : true;
      g.circle(x, 0.6, 0.36, f, g.bg);
      g.circle(x, 0.6, 0.14, k < 2 ? INSTR_COLORS[k] : f, k < 2 && on ? INSTR_COLORS[k] : g.bg);
    }
  },
  paths: () => [0, 1, 2, 3].map((k) => ({ pts: [[-3 + 2 * k, 3], [-3 + 2 * k, 1.5]], k })),
  stamp(el, S) {
    const p = el.c.props, gnd = el.n[3];
    for (let n = 1; n <= 2; n++) {
      if (!p[`out${n}`]) continue;                        // (the output relay is open)
      const e = S.mode === 'tran' ? awgEmf(el, n, S.t, S.dt) : { v: num(p[`o${n}`], 0) * (p[`ld${n}`] === '50' && num(p[`z${n}`], 50) === 50 ? 2 : 1) + (S.ach && S.ach !== n ? 0 : S.acx) }, Z = num(p[`z${n}`], 50) > 0 ? 50 : 1e-3;
      S.G(el.n[n - 1], gnd, 1 / Z); S.Isrc(gnd, el.n[n - 1], e.v / Z);
    }
    const s = S.mode === 'tran' ? awgEmf(el, 1, S.t, S.dt) : { sync: 0 };
    S.G(el.n[2], gnd, 1 / 50); S.Isrc(gnd, el.n[2], s.sync / 50);
    if (p.earth) S.G(gnd, 0, GON);
  },
  acSource: true,
  accept(el, S) {
    const p = el.c.props, gnd = el.n[3], st = el.st;
    if (S.mode !== 'tran') return;
    if (st.tPrev === undefined || S.t < st.tPrev) { st.ph = [0, 0, 0]; st.cyc = [0, 0, 0]; st.bk = [0, -1, -1]; }
    const ti = [0, 0, 0, 0], vout = [0, 0];
    const es = [awgEmf(el, 1, S.t, S.dt), awgEmf(el, 2, S.t, S.dt)];
    for (let n = 1; n <= 2; n++) {
      const e = es[n - 1];
      vout[n - 1] = S.V(el.n[n - 1]) - S.V(gnd);
      if (p[`out${n}`]) { const Z = num(p[`z${n}`], 50) > 0 ? 50 : 1e-3; ti[n - 1] = -(e.v - vout[n - 1]) / Z; }
    }
    ti[2] = -(es[0].sync - (S.V(el.n[2]) - S.V(gnd))) / 50;
    awgCommit(st, es[0]);
    if (es[1].next.src === 2) awgCommit(st, es[1]);
    ti[3] = -(ti[0] + ti[1] + ti[2]);
    el.ti = ti; st.vout = vout; st.tPrev = S.t;
  },
  measure(el, S) { return { v: S.V(el.n[0]) - S.V(el.n[3]), i: el.ti ? -el.ti[0] : 0 }; },
  readout(el, S) {
    const p = el.c.props, out = [];
    for (let n = 1; n <= 2; n++) {
      if (!p[`out${n}`]) { out.push([`CH${n}`, 'off']); continue; }
      out.push([`CH${n} out`, fmtSI(S.V(el.n[n - 1]) - S.V(el.n[3]), 'V')], [`CH${n} current`, fmtSI(el.ti ? -el.ti[n - 1] : 0, 'A')]);
    }
    return out;
  },
  open(app, c) { Instruments.open(app, c); },
  openLabel: 'Open front panel',
  inspect(app, host, c) { Instruments.inspectButton(app, host, c); },
});

/* ------------------------------------------------------------------ */
/* Front panels                                                        */
/* ------------------------------------------------------------------ */

/* Each open front panel is a window of its own (several may be open), in the app's materials and
   controls: Whiteboard's segmented controls, switches, pill buttons and the app's dropdowns. Drag
   it by its title; it stays where it was put. It follows its part: through undo, through changes
   from others on a live circuit, into a sheet (a part inside a sheet keeps its panel). */
const Instruments = {
  panels: new Map(),          // element id -> panel
  open(app, c) {
    const id = app.pid(c.id);
    let pn = this.panels.get(id);
    if (!pn) {
      const K = { dmm: DmmPanel, oscilloscope: ScopePanel, awg: AwgPanel }[c.type] || TYPES[c.type].panel?.();
      if (!K) return;
      pn = new K(app, id, c.type);
      this.panels.set(id, pn);
    }
    pn.front();
    pn.flash();
  },
  /** Every frame: the panels show what their instruments are doing. */
  update() { for (const pn of [...this.panels.values()]) pn.update(); },
  /** A button in the part's parameters that opens its front panel. */
  inspectButton(app, host, c) {
    app.actions(host, [['inspector', 'Front panel', () => this.open(app, c)]]).classList.add('one');
  },
};

const ICON_CLOSE = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>';

class InstrPanel {
  constructor(app, elId, type, width, fixed) {
    this.app = app; this.elId = elId; this.type = type;
    if (fixed) {                                            // in a window of the page's own (a sheet that doesn't move)
      this.root = fixed; this.fixed = true;
      this.head = fixed.querySelector('.sheet-head'); this.tools = fixed.querySelector('.instr-tools'); this.body = fixed.querySelector('.instr-body');
      this.sig = '';
      this.build();
      return;
    }
    const root = this.root = document.createElement('section');
    root.className = 'glass instr';
    root.style.setProperty('--iw', width + 'px');
    root.setAttribute('aria-label', TYPES[type] ? TYPES[type].name : 'Analysis');
    root.innerHTML = `<header class="instr-head"><canvas class="instr-icon"></canvas><div class="instr-title"><b></b><span></span></div><div class="instr-tools"></div><button class="ibtn sm instr-x" title="Close" aria-label="Close">${ICON_CLOSE}</button></header><div class="instr-body"></div>`;
    this.head = root.querySelector('.instr-head');
    this.tools = root.querySelector('.instr-tools');
    this.body = root.querySelector('.instr-body');
    root.querySelector('.instr-x').onclick = () => this.close();
    root.addEventListener('pointerdown', () => this.front(), true);
    root.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); this.close(); } else if (e.key !== 'Tab') e.stopPropagation(); });
    document.body.appendChild(root);
    if (TYPES[type]) requestAnimationFrame(() => { const c = root.querySelector('canvas.instr-icon'); if (c) Editor.drawIcon(c, type, app.editor.colors); });
    this.place();
    this.dragHead();
    this.sig = '';
    this.build();
  }
  /* Somewhere free: cascading from the left, under the top bars. */
  place() {
    const n = Instruments.panels.size, w = Math.min(this.root.offsetWidth || 420, innerWidth - 16);
    const x = clamp(300 + n * 28, 8, Math.max(8, innerWidth - w - 8)), y = clamp(70 + n * 28, 8, Math.max(8, innerHeight - 200));
    this.root.style.left = x + 'px'; this.root.style.top = y + 'px';
  }
  dragHead() {
    let st = null;
    this.head.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, input, .seg, .dd')) return;
      e.preventDefault();
      const r = this.root.getBoundingClientRect();
      st = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top };
      this.head.setPointerCapture(e.pointerId);
      this.root.classList.add('moving');
    });
    this.head.addEventListener('pointermove', (e) => {
      if (!st || e.pointerId !== st.id) return;
      const w = this.root.offsetWidth;
      this.root.style.left = clamp(e.clientX - st.dx, 8 - w + 80, innerWidth - 80) + 'px';
      this.root.style.top = clamp(e.clientY - st.dy, 4, innerHeight - 44) + 'px';
    });
    const up = (e) => { if (st && e.pointerId === st.id) { st = null; this.root.classList.remove('moving'); } };
    this.head.addEventListener('pointerup', up);
    this.head.addEventListener('pointercancel', up);
  }
  /* In front of the other panels (all stay under the menus and popovers). */
  front() { if (this.fixed) return; for (const pn of Instruments.panels.values()) if (!pn.fixed) pn.root.style.zIndex = '20'; this.root.style.zIndex = '21'; }
  flash() { if (this.fixed) return; this.root.classList.remove('flash'); void this.root.offsetWidth; this.root.classList.add('flash'); }
  close() {
    this.closing?.();
    if (this.fixed) { Instruments.panels.delete(this.elId); if (this.root.classList.contains('open')) this.app.closeSheet('#' + this.root.id); return; }
    this.root.remove();
    Instruments.panels.delete(this.elId);
  }
  el() { return this.app.elById?.get(this.elId) || null; }
  get p() { return this.el()?.c.props || {}; }
  /** Set one of the instrument's settings: saved, undoable, shared. rebuild: its controls change too. */
  set(key, v, rebuild = true) {
    const el = this.el();
    if (!el || el.c.props[key] === v) return;
    el.c.props[key] = v;
    this.changed(rebuild);
  }
  changed(rebuild = true) {
    this.app.editor.dirty = true;
    Live.changed(true);
    this.app.autosave();
    this.app.commitSoon();
    if (rebuild) this.build();
  }
  update() {
    const el = this.el();
    if (!el) { if (this.app.net) this.close(); return; }      // (gone from the circuit)
    const c = el.c, title = c.name || TYPES[c.type].name;
    const t = this.root.querySelector('.instr-title b');
    if (t.textContent !== title) { t.textContent = title; this.root.querySelector('.instr-title span').textContent = TYPES[c.type].name; }
    const sig = JSON.stringify(c.props), a = document.activeElement;
    if (sig !== this.sig && !(a && this.root.contains(a) && a.matches('input, textarea'))) this.build();
    this.tick(el);
  }
  build() {
    const el = this.el();
    this.sig = el ? JSON.stringify(el.c.props) : '';
    const keep = this.body.scrollTop;
    this.body.textContent = '';
    this.tools.textContent = '';
    if (el) this.render(el);
    this.body.scrollTop = keep;
  }

  /* ---- controls ---- */
  seg(options, value, onSet, cls = '') {
    const s = document.createElement('div');
    s.className = `seg ${cls}`; s.setAttribute('role', 'radiogroup');
    for (const o of options) {
      const b = document.createElement('button');
      b.type = 'button'; b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(String(o.v) === String(value)));
      b.innerHTML = o.html || escapeHtml(o.label);
      if (o.title) b.title = o.title;
      if (o.color) b.style.setProperty('--cc', o.color);
      b.onclick = () => onSet(o.v);
      s.appendChild(b);
    }
    return s;
  }
  dd(options, value, onSet) { return this.app.dropdown(options.map((o) => ({ value: o.v, label: o.label })), value, (v) => { const o = options.find((x) => String(x.v) === String(v)); onSet(o ? o.v : v); }); }
  number(value, unit, onSet, opt) { return this.app.numberInput(value, unit, onSet, opt || {}); }
  sw(value, onSet) { return this.app.toggle(value, onSet); }
  pill(label, onClick, on = false, cls = '') {
    const b = document.createElement('button');
    b.type = 'button'; b.className = `pill-btn ${on ? 'on' : ''} ${cls}`; b.textContent = label;
    b.onclick = onClick;
    return b;
  }
  note(host, text) { const n = document.createElement('p'); n.className = 'note'; n.textContent = text; host.appendChild(n); return n; }
  /* A labelled row, laid out like the parameters. */
  row(host, label, ...controls) {
    const r = document.createElement('div');
    r.className = 'ir';
    const l = document.createElement('span'); l.className = 'ir-l'; l.textContent = label;
    const c = document.createElement('div'); c.className = 'ir-c';
    c.append(...controls.filter(Boolean));
    r.append(l, c);
    host.appendChild(r);
    return r;
  }
  group(host, title) {
    if (title) { const h = document.createElement('h4'); h.className = 'ih'; h.textContent = title; host.appendChild(h); }
    const g = document.createElement('div');
    g.className = 'group ig';
    host.appendChild(g);
    return g;
  }
  tabs(host, list, cur, onSet) {
    const s = this.seg(list.map((t) => ({ v: t, label: t })), cur, onSet, 'itabs');
    host.appendChild(s);
    return s;
  }
  /* A canvas that keeps its backing store at the screen's resolution. */
  screen(host, h) {
    const cv = document.createElement('canvas');
    cv.className = 'instr-screen';
    cv.__l10n = true;                                       // (its texts are the app's: translated, js/lang.js)
    cv.style.height = h + 'px';
    host.appendChild(cv);
    return cv;
  }
  fit(cv) {
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return null;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    return { ctx, W, H };
  }
  css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
}

/* ---------- Multimeter ---------- */

class DmmPanel extends InstrPanel {
  constructor(app, elId, type) { super(app, elId, type, 380); }
  render(el) {
    const p = el.c.props, st = el.st, mode = dmmMode(p);
    // the display
    const d = document.createElement('div');
    d.className = 'instr-screen dmm';
    d.innerHTML = `<div class="dmm-ann"><span data-a="auto">AUTO</span><span data-a="hold">HOLD</span><span data-a="rel">REL Δ</span><span data-a="beep">•)))</span><span class="dmm-fn"></span></div>
      <div class="dmm-main"><output class="dmm-read">0.0000</output><span class="dmm-unit">V</span></div>
      <div class="dmm-bar"><i></i></div>
      <div class="dmm-stats"><span>min <b data-s="min">—</b></span><span>max <b data-s="max">—</b></span><span>avg <b data-s="avg">—</b></span></div>`;
    this.body.appendChild(d);
    this.disp = d;
    // the functions: a dial of buttons
    const grid = document.createElement('div');
    grid.className = 'igrid'; grid.style.setProperty('--cols', 5);
    for (const m of DMM_MODES) {
      const b = document.createElement('button');
      b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(m.v === mode.v));
      b.innerHTML = `<b>${escapeHtml(m.label)}</b><small>${escapeHtml(m.sub)}</small>`;
      b.onclick = () => { const e = this.el(); if (!e) return; e.c.props.mode = m.v; e.c.props.range = 'auto'; this.changed(); };
      grid.appendChild(b);
    }
    this.body.appendChild(grid);
    // hold, relative, statistics
    const fx = document.createElement('div');
    fx.className = 'ipills';
    fx.append(
      this.pill('Hold', () => { st.hold = !st.hold; if (!st.hold) st.read = null; this.build(); }, !!st.hold),
      this.pill('Rel Δ', () => { st.hold = false; const r = dmmRead(el, true); st.rel = st.rel != null ? null : (Number.isFinite(r.value) ? r.value : null); st.read = null; this.build(); }, st.rel != null),
      this.pill('Reset min/max', () => { st.stats = null; }),
    );
    this.body.appendChild(fx);
    const g = this.group(this.body, 'Settings');
    const q = mode.q === 'f' || mode.q === 'd' || mode.v === 'cont' || mode.v === 'diode' ? null : DMM_RANGES[mode.q];
    if (q) this.row(g, 'Range', this.dd([{ v: 'auto', label: 'Auto' }, ...q.map(([fs, mul, u], i) => ({ v: i, label: `${+(fs / mul).toPrecision(3)} ${u}` }))], p.range, (v) => this.set('range', v)));
    this.row(g, 'Digits', this.seg([{ v: 4.5, label: '4½' }, { v: 5.5, label: '5½' }, { v: 6.5, label: '6½' }], p.digits, (v) => this.set('digits', v)));
    this.row(g, 'Integration', this.seg([{ v: 'fast', label: 'Fast' }, { v: 'medium', label: 'Medium' }, { v: 'slow', label: 'Slow' }], p.rate, (v) => this.set('rate', v)));
    if (mode.q === 'v' && mode.v !== 'diode') {
      this.row(g, 'Input', this.seg([{ v: '10m', label: '10 MΩ' }, { v: 'hi', label: '>10 GΩ' }], p.rin, (v) => this.set('rin', v)));
      this.row(g, 'Decibels', this.seg([{ v: 'off', label: 'Off' }, { v: 'dbv', label: 'dBV' }, { v: 'dbm', label: 'dBm' }], p.db, (v) => this.set('db', v)));
    }
    if (mode.q === 'a') this.row(g, 'Shunt', this.seg([{ v: 'a', label: '10 A · 10 mΩ' }, { v: 'ma', label: 'mA · 1 Ω' }], p.shunt, (v) => this.set('shunt', v)));
    if (mode.v === 'cont') this.row(g, 'Beeps below', this.number(num(p.beepTh, 30), 'Ω', (v) => this.set('beepTh', v), { min: 0 }));
    this.note(this.body, mode.q === 'a' ? 'Current flows in at A and out at COM: put the meter in series.'
      : mode.q === 'r' || mode.v === 'diode' ? 'The meter drives a small test current out of VΩ: measure parts with the circuit unpowered.'
        : p.db === 'dbm' && mode.q === 'v' ? 'dBm: the power the voltage would put into 600 Ω, against 1 mW.' : 'Measures between VΩ and COM. The meter runs on batteries: it floats.');
  }
  tick(el) {
    if (!this.disp) return;
    const r = dmmRead(el), st = el.st, p = el.c.props, mode = dmmMode(p);
    const read = this.disp.querySelector('.dmm-read');
    const text = r.ol ? 'OL' : r.text;
    if (read.textContent !== text) read.textContent = text;
    const u = this.disp.querySelector('.dmm-unit');
    const unit = (r.unit || '') + (mode.v === 'vdc' || mode.v === 'adc' ? ' ⎓' : mode.v === 'vac' || mode.v === 'aac' ? ' ~' : mode.v === 'vacdc' ? ' ≃' : '');
    if (u.textContent !== unit) u.textContent = unit;
    const on = { auto: p.range === 'auto' && !['freq', 'duty', 'cont', 'diode'].includes(mode.v), hold: !!st.hold, rel: st.rel != null, beep: !!r.beep };
    for (const s of this.disp.querySelectorAll('[data-a]')) s.classList.toggle('on', !!on[s.dataset.a]);
    const fn = `${mode.label} ${mode.sub}`, fe = this.disp.querySelector('.dmm-fn');
    if (fe.textContent !== fn) fe.textContent = fn;
    const k = r.ol ? 1 : r.rangeFs && Number.isFinite(r.value) ? clamp(Math.abs(r.value - (st.rel || 0)) / r.rangeFs, 0, 1) : 0;
    this.disp.querySelector('.dmm-bar i').style.setProperty('--k', k.toFixed(3));
    const s = st.stats, unitOf = { f: 'Hz', d: '%', a: 'A', r: 'Ω', v: 'V' }[mode.q];
    for (const b of this.disp.querySelectorAll('[data-s]')) {
      const v = s && s.n ? (b.dataset.s === 'avg' ? s.sum / s.n : s[b.dataset.s]) : NaN;
      const t = Number.isFinite(v) ? fmtSI(v, unitOf, 5) : '—';
      if (b.textContent !== t) b.textContent = t;
    }
    this.disp.classList.toggle('ol', !!r.ol);
    this.beep(!!r.beep);
  }
  /* Continuity: a tone while the panel is open and the probes touch. */
  beep(on) {
    if (on === !!this.tone) return;
    if (on) {
      try {
        const ac = Sound.ctx();
        const o = ac.createOscillator(), g = ac.createGain();
        o.frequency.value = 2730; g.gain.value = 0.04;
        o.connect(g).connect(ac.destination); o.start();
        this.tone = o;
      } catch { this.tone = null; }
    } else { try { this.tone.stop(); } catch { /* ignore */ } this.tone = null; }
  }
  closing() { this.beep(false); }
}

/* ---------- Oscilloscope ---------- */

class ScopePanel extends InstrPanel {
  constructor(app, elId, type) { super(app, elId, type, 640); }
  render(el) {
    const p = el.c.props, st = el.st;
    this.tab = this.tab || 'Channels';
    // head: run/stop, single, autoset
    const run = this.pill(st.stopped ? 'Stopped' : 'Running', () => { st.stopped = !st.stopped; if (!st.stopped) st.seen = null; this.build(); }, false, st.stopped ? 'stop' : 'run');
    run.title = 'Run / stop';
    const single = this.pill('Single', () => { const e = this.el(); if (!e) return; e.c.props.tmode = 'single'; st.stopped = false; st.seen = null; st.lastTrig = this.lastT(e); this.changed(); });
    single.title = 'Take one picture at the next trigger';
    const auto = this.pill('Autoset', () => this.autoset());
    auto.title = 'Set the scales and the trigger to show what comes in';
    const xy = this.pill('X–Y', () => this.set('disp', this.p.disp === 'xy' ? 'yt' : 'xy'), p.disp === 'xy');
    xy.title = 'X–Y — one input against another instead of against time';
    this.tools.append(run, single, auto, xy);
    // the screen, and the measurements under it
    this.cv = this.screen(this.body, 300);
    this.cursorDrag(this.cv);
    this.meas = document.createElement('div');
    this.meas.className = 'imeas';
    this.body.appendChild(this.meas);
    this.tabs(this.body, ['Channels', 'Horizontal', 'Trigger', 'Measure', 'Maths', 'Display'], this.tab, (t) => { this.tab = t; this.build(); });
    const host = document.createElement('div');
    host.className = 'itab';
    this.body.appendChild(host);
    const chOpts = [1, 2, 3, 4].map((n) => ({ v: n, label: `CH${n}`, color: INSTR_COLORS[n - 1] }));
    if (this.tab === 'Channels') {
      for (let n = 1; n <= 4; n++) {
        const g = this.group(host);
        g.classList.add('ch-group');
        g.style.setProperty('--cc', INSTR_COLORS[n - 1]);
        const name = document.createElement('b'); name.className = 'ch-name'; name.textContent = `CH${n}`;
        const top = this.row(g, '', name, this.sw(!!p[`on${n}`], (v) => this.set(`on${n}`, v)));
        top.classList.add('ch-top');
        if (!p[`on${n}`]) continue;
        const pr = num(p[`pr${n}`], 1);
        this.row(g, 'Volts / div', this.dd(VDIVS.map((v) => ({ v, label: fmtSI(v * pr, 'V') })), num(p[`vd${n}`], 1), (v) => this.set(`vd${n}`, v)));
        this.row(g, 'Position', this.number(num(p[`pos${n}`], 0), 'div', (v) => this.set(`pos${n}`, clamp(v, -8, 8))));
        this.row(g, 'Coupling', this.seg([{ v: 'dc', label: 'DC' }, { v: 'ac', label: 'AC' }, { v: 'gnd', label: 'GND' }], p[`cpl${n}`], (v) => this.set(`cpl${n}`, v)));
        this.row(g, 'Probe', this.seg([{ v: 1, label: '1× · 1 MΩ' }, { v: 10, label: '10× · 10 MΩ' }], pr, (v) => this.set(`pr${n}`, v)));
        this.row(g, 'Invert', this.sw(!!p[`inv${n}`], (v) => this.set(`inv${n}`, v)));
      }
      const g = this.group(host);
      this.row(g, 'Ground earthed', this.sw(!!p.earth, (v) => this.set('earth', v)));
      this.note(g, 'Earthed, the GND input is tied to the circuit’s ground, as on a bench scope: clip it only to ground. Off: the scope floats, and measures each channel against its GND input.');
    } else if (this.tab === 'Horizontal') {
      const g = this.group(host);
      this.row(g, 'Time / div', this.dd(TDIVS.map((v) => ({ v, label: fmtSI(v, 's') })), num(p.td, 1e-3), (v) => this.set('td', v)));
      this.row(g, 'Delay', this.number(num(p.delay, 0), 's', (v) => this.set('delay', v)), this.pill('Zero', () => this.set('delay', 0)));
      this.row(g, 'Mode', this.seg([{ v: 'yt', label: 'Y–T' }, { v: 'xy', label: 'X–Y' }, { v: 'roll', label: 'Roll' }], p.disp, (v) => this.set('disp', v)));
      if (p.disp === 'xy') {
        const [a, b] = scopeXY(p);
        this.row(g, 'Across (X)', this.seg(chOpts, a, (v) => this.set('xs', v), 'colored'));
        this.row(g, 'Up (Y)', this.seg(chOpts, b, (v) => this.set('ys', v), 'colored'));
      }
      this.note(g, 'X–Y: one input across, another up. Roll: the newest moments at the right, scrolling, without a trigger.');
      const g2 = this.group(host, 'Acquisition');
      this.row(g2, 'Mode', this.seg([{ v: 'normal', label: 'Normal' }, { v: 'avg', label: 'Average' }], p.acq, (v) => this.set('acq', v)));
      if (p.acq === 'avg') this.row(g2, 'Averages', this.dd([2, 4, 8, 16, 32, 64, 128, 256].map((v) => ({ v, label: String(v) })), num(p.avgN, 16), (v) => this.set('avgN', v)));
    } else if (this.tab === 'Trigger') {
      const g = this.group(host);
      this.row(g, 'Source', this.seg([...chOpts, { v: 5, label: 'EXT', color: INSTR_COLORS[4] }], p.tsrc, (v) => this.set('tsrc', v), 'colored'));
      this.row(g, 'Slope', this.seg([{ v: 'rise', label: 'Rising ↗' }, { v: 'fall', label: 'Falling ↘' }, { v: 'either', label: 'Either ↕' }], p.tslope, (v) => this.set('tslope', v)));
      this.row(g, 'Level', this.number(num(p.tlev, 0), 'V', (v) => this.set('tlev', v)), this.pill('50 %', () => this.levelMid()));
      this.row(g, 'Sweep', this.seg([{ v: 'auto', label: 'Auto' }, { v: 'normal', label: 'Normal' }, { v: 'single', label: 'Single' }], p.tmode, (v) => { st.stopped = false; st.seen = null; this.set('tmode', v); }));
      this.row(g, 'Holdoff', this.number(num(p.hold, 0), 's', (v) => this.set('hold', Math.max(0, v)), { min: 0 }));
    } else if (this.tab === 'Measure') {
      const list = String(p.meas || '').split(',').filter(Boolean);
      const g = this.group(host, 'Measurements');
      const chips = document.createElement('div'); chips.className = 'chips wrap';
      list.forEach((m, i) => {
        const [n, what] = m.split(':');
        const c = document.createElement('span'); c.className = 'chip';
        c.innerHTML = `<i style="background:${n === 'M' ? MATH_COLOR : INSTR_COLORS[(+n || 1) - 1]}"></i>${escapeHtml(`${n === 'M' ? 'Maths' : 'CH' + n} ${MEAS[what] ? MEAS[what][0] : what}`)}<button title="Remove">${ICON_CLOSE}</button>`;
        c.querySelector('button').onclick = () => this.set('meas', list.filter((_, j) => j !== i).join(','));
        chips.appendChild(c);
      });
      g.appendChild(chips);
      if (!list.length) this.note(g, 'None yet: add one below.');
      this.addCh = this.addCh || 1; this.addWhat = this.addWhat || 'freq';
      const src = this.dd([...chOpts, { v: 'M', label: 'Maths' }], this.addCh, (v) => { this.addCh = v; });
      const what = this.dd(Object.entries(MEAS).map(([k, [l]]) => ({ v: k, label: l })), this.addWhat, (v) => { this.addWhat = v; });
      const add = this.pill('Add', () => { if (list.length < 8) this.set('meas', [...list, `${this.addCh}:${this.addWhat}`].join(',')); });
      this.row(g, 'Add', src, what, add).classList.add('wide');
      const g2 = this.group(host, 'Cursors');
      this.row(g2, 'Cursors', this.seg([{ v: 'off', label: 'Off' }, { v: 'time', label: 'Time' }, { v: 'volt', label: 'Voltage' }], p.cur, (v) => this.set('cur', v)));
      if (p.cur !== 'off') { this.row(g2, 'On', this.seg(chOpts, p.csrc, (v) => this.set('csrc', v), 'colored')); this.note(g2, 'Drag the dashed lines on the screen.'); }
    } else if (this.tab === 'Maths') {
      const g = this.group(host);
      this.row(g, 'Function', this.seg([{ v: 'off', label: 'Off' }, { v: 'add', label: 'A + B' }, { v: 'sub', label: 'A − B' }, { v: 'mul', label: 'A × B' }, { v: 'fft', label: 'FFT' }], p.math, (v) => this.set('math', v)));
      if (p.math !== 'off') {
        this.row(g, p.math === 'fft' ? 'Of' : 'A', this.seg(chOpts, p.ma, (v) => this.set('ma', v), 'colored'));
        if (p.math !== 'fft') {
          this.row(g, 'B', this.seg(chOpts, p.mb, (v) => this.set('mb', v), 'colored'));
          this.row(g, p.math === 'mul' ? 'V² / div' : 'Volts / div', this.dd(VDIVS.map((v) => ({ v, label: fmtSI(v, p.math === 'mul' ? 'V²' : 'V') })), num(p.mvd, 1), (v) => this.set('mvd', v)));
        } else this.note(g, 'The spectrum of what is on the screen (Hann window), in dBV RMS: 10 dB a division, +20 dBV at the top; 0 Hz at the left, half the sample rate at the right.');
      }
    } else if (this.tab === 'Display') {
      const g = this.group(host);
      this.row(g, 'Persistence', this.sw(!!p.persist, (v) => this.set('persist', v)));
      this.row(g, 'Clear the screen', this.pill('Clear', () => { st.frame = null; st.hist = []; st.avg = null; }));
    }
  }
  lastT(el) { const b = el.st.buf; return b && b.n ? b.t[scIdx(b, b.n - 1)] : -Infinity; }
  /* The trigger level halfway between the lowest and highest of the trigger input lately. */
  levelMid() {
    const el = this.el(), b = el?.st.buf;
    if (!b || b.n < 2) return;
    const k = clamp(num(el.c.props.tsrc, 1), 1, 5) - 1;
    let lo = Infinity, hi = -Infinity;
    for (let q = Math.max(0, b.n - 4000); q < b.n; q++) { const v = b.v[k][scIdx(b, q)]; lo = Math.min(lo, v); hi = Math.max(hi, v); }
    if (Number.isFinite(lo)) this.set('tlev', +((lo + hi) / 2).toPrecision(3));
  }
  /* Autoset: every input with a signal on, scaled to fill most of the screen, two or three periods
     across it, triggered on the first of them halfway up. */
  autoset() {
    const el = this.el(), b = el?.st.buf;
    if (!b || b.n < 16) { this.app.toast('Run the simulation for a moment first'); return; }
    const p = el.c.props;
    let first = 0;
    for (let n = 1; n <= 4; n++) {
      let lo = Infinity, hi = -Infinity;
      for (let q = 0; q < b.n; q++) { const v = b.v[n - 1][scIdx(b, q)]; lo = Math.min(lo, v); hi = Math.max(hi, v); }
      const live = hi - lo > 1e-3 || Math.abs(hi) > 1e-3;
      p[`on${n}`] = live;
      if (!live) continue;
      if (!first) first = n;
      const pp = hi - lo > 1e-3 ? hi - lo : 2 * Math.max(Math.abs(hi), Math.abs(lo));
      const vd = VDIVS.find((v) => v * 6 >= pp) || VDIVS[VDIVS.length - 1];
      p[`vd${n}`] = vd;
      p[`pos${n}`] = clamp(+(-((hi + lo) / 2) / vd).toFixed(1), -4, 4);
      if (n !== first) continue;
      p.tsrc = n; p.tlev = +((hi + lo) / 2).toPrecision(3); p.tmode = 'auto'; p.delay = 0;
      if (p.disp === 'roll') p.disp = 'yt';
      // its period, from the crossings of its middle over what is recorded
      const mid = (hi + lo) / 2, hy = (hi - lo) * 0.1, ups = [];
      let state = null;
      for (let q = 0; q < b.n; q++) {
        const i = scIdx(b, q), v = b.v[n - 1][i];
        if (v > mid + hy && state !== 'hi') { if (state === 'lo') ups.push(b.t[i]); state = 'hi'; } else if (v < mid - hy && state !== 'lo') state = 'lo';
      }
      if (ups.length >= 2) { const T = (ups[ups.length - 1] - ups[0]) / (ups.length - 1); p.td = TDIVS.find((v) => v * 10 >= 2.5 * T) || TDIVS[TDIVS.length - 1]; }
    }
    if (!first) { p.on1 = true; this.app.toast('Nothing seems to be coming in'); }
    el.st.stopped = false; el.st.seen = null;
    this.changed();
  }
  /* Dragging the cursors on the screen. */
  cursorDrag(cv) {
    let which = null;
    const at = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / (r.height - 22)]; };
    cv.addEventListener('pointerdown', (e) => {
      const p = this.p;
      if (p.cur !== 'time' && p.cur !== 'volt') return;
      const [x, y] = at(e);
      const keys = p.cur === 'time' ? ['cx1', 'cx2'] : ['cy1', 'cy2'], v = p.cur === 'time' ? x : y;
      which = Math.abs(num(p[keys[0]], 0.3) - v) <= Math.abs(num(p[keys[1]], 0.7) - v) ? keys[0] : keys[1];
      cv.setPointerCapture(e.pointerId);
      this.set(which, +clamp(v, 0, 1).toFixed(4), false);
    });
    cv.addEventListener('pointermove', (e) => { if (!which) return; const [x, y] = at(e); this.set(which, +clamp(which[1] === 'x' ? x : y, 0, 1).toFixed(4), false); });
    const up = () => { which = null; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  }
  tick(el) {
    if (!this.cv) return;
    const fr = scopeAcquire(el), p = el.c.props, st = el.st;
    const run = this.tools.querySelector('.pill-btn');
    if (run) { const t = st.stopped ? 'Stopped' : 'Running'; if (run.textContent !== t) { run.textContent = t; run.classList.toggle('stop', !!st.stopped); run.classList.toggle('run', !st.stopped); } }
    this.draw(fr, p, st);
    // measurements under the screen
    const list = String(p.meas || '').split(',').filter(Boolean);
    if (this.meas.children.length !== list.length) this.meas.innerHTML = list.map(() => '<span><i></i><em></em><b></b></span>').join('');
    list.forEach((m, i) => {
      const [n, what] = m.split(':'), sp = this.meas.children[i];
      const v = fr ? (n === 'M' ? (p.math === 'add' || p.math === 'sub' || p.math === 'mul' ? mathTrace(fr, p) : null) : fr.v[clamp(+n || 1, 1, 4) - 1]) : null;
      const x = v && MEAS[what] ? measureTrace(v, fr.start, fr.W, what) : NaN;
      sp.querySelector('i').style.background = n === 'M' ? MATH_COLOR : INSTR_COLORS[(+n || 1) - 1];
      const l = `${n === 'M' ? 'M' : 'CH' + n} ${MEAS[what] ? MEAS[what][0] : what}`, t = fmtMeas(what, x);
      if (sp.querySelector('em').textContent !== l) sp.querySelector('em').textContent = l;
      if (sp.querySelector('b').textContent !== t) sp.querySelector('b').textContent = t;
    });
  }
  draw(fr, p, st) {
    const f = this.fit(this.cv);
    if (!f) return;
    const { ctx, W, H } = f;
    const ink = this.css('--ink'), ink2 = this.css('--ink-2'), grid = this.css('--scope-grid');
    const pw = W, ph = H - 22;
    // graticule: 10 × 8, with fine ticks along the middle lines (X–Y: 8 × 8, square)
    const xy = p.disp === 'xy', cols = xy ? 8 : 10, gw = xy ? Math.min(pw, ph) : pw, gh = xy ? gw : ph, x0 = (pw - gw) / 2, y0 = (ph - gh) / 2;
    ctx.strokeStyle = grid; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= cols; i++) { const x = Math.round(x0 + (gw * i) / cols) + 0.5; ctx.moveTo(x, y0); ctx.lineTo(x, y0 + gh); }
    for (let i = 0; i <= 8; i++) { const y = Math.round(y0 + (gh * i) / 8) + 0.5; ctx.moveTo(x0, y); ctx.lineTo(x0 + gw, y); }
    for (let i = 0; i <= cols * 5; i++) { const x = Math.round(x0 + (gw * i) / (cols * 5)) + 0.5; ctx.moveTo(x, ph / 2 - 3); ctx.lineTo(x, ph / 2 + 3); }
    for (let i = 0; i <= 40; i++) { const y = Math.round(y0 + (gh * i) / 40) + 0.5; ctx.moveTo(pw / 2 - 3, y); ctx.lineTo(pw / 2 + 3, y); }
    ctx.stroke();
    const yOf = (v, vd, pos) => ph / 2 - ((v / vd + pos) * ph) / 8;
    const trace = (v, vd, pos, color, alpha = 1, step = 1) => {
      ctx.strokeStyle = color; ctx.globalAlpha = alpha; ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
      ctx.beginPath();
      let pen = false;
      for (let j = 0; j < SC_N; j += step) {
        const y = v[j];
        if (!Number.isFinite(y)) { pen = false; continue; }
        const X = (pw * j) / (SC_N - 1), Y = clamp(yOf(y, vd, pos), -10, H + 10);
        if (pen) ctx.lineTo(X, Y); else { ctx.moveTo(X, Y); pen = true; }
      }
      ctx.stroke(); ctx.globalAlpha = 1;
    };
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, pw, ph); ctx.clip();
    if (fr && xy) {
      const u = gh / 8, line = (f, alpha, step) => { ctx.globalAlpha = alpha; ctx.beginPath(); xyPoints(f, p, (x, y, pen) => { const X = pw / 2 + x * u, Y = ph / 2 - y * u; if (pen) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }, step); ctx.stroke(); ctx.globalAlpha = 1; };
      ctx.strokeStyle = INSTR_COLORS[scopeXY(p)[1] - 1]; ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
      if (p.persist && st.hist) st.hist.forEach((h, i) => line(h, 0.06 + (0.22 * i) / st.hist.length, 2));
      line(fr, 1, 1);
    } else if (fr) {
      if (p.persist && st.hist) st.hist.forEach((h, i) => { for (let n = 1; n <= 4; n++) if (p[`on${n}`]) trace(h.v[n - 1], num(p[`vd${n}`], 1), num(p[`pos${n}`], 0), INSTR_COLORS[n - 1], 0.06 + (0.22 * i) / st.hist.length, 2); });
      for (let n = 4; n >= 1; n--) if (p[`on${n}`]) trace(fr.v[n - 1], num(p[`vd${n}`], 1), num(p[`pos${n}`], 0), INSTR_COLORS[n - 1]);
      if (p.math === 'add' || p.math === 'sub' || p.math === 'mul') trace(mathTrace(fr, p), num(p.mvd, 1), 0, MATH_COLOR);
      if (p.math === 'fft') {
        const sp = spectrum(fr.v[clamp(num(p.ma, 1), 1, 4) - 1]);
        if (sp) {
          ctx.strokeStyle = MATH_COLOR; ctx.lineWidth = 1.3; ctx.beginPath();
          for (let k = 0; k < sp.length; k++) { const x = (pw * k) / (sp.length - 1), y = ((20 - sp[k]) / 80) * ph; if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
          ctx.stroke();
        }
      }
      // where it triggered
      if (p.disp === 'yt' && fr.T !== undefined) {
        const x = ((fr.T - fr.start) / fr.W) * pw;
        ctx.fillStyle = ink2;
        ctx.beginPath(); ctx.moveTo(x - 5, 0); ctx.lineTo(x + 5, 0); ctx.lineTo(x, 7); ctx.closePath(); ctx.fill();
      }
    }
    // each channel's zero at the left, the trigger level at the right
    for (let n = 1; n <= 4; n++) {
      if (!p[`on${n}`] || p.disp === 'xy') continue;
      const y = clamp(yOf(0, 1, num(p[`pos${n}`], 0)), 6, ph - 6);
      ctx.fillStyle = INSTR_COLORS[n - 1];
      ctx.beginPath(); ctx.moveTo(0, y - 6); ctx.lineTo(9, y); ctx.lineTo(0, y + 6); ctx.closePath(); ctx.fill();
    }
    const tk = clamp(num(p.tsrc, 1), 1, 5);
    if (p.disp === 'yt' && tk <= 4 && p[`on${tk}`]) {
      const y = clamp(yOf(num(p.tlev, 0), num(p[`vd${tk}`], 1), num(p[`pos${tk}`], 0)), 6, ph - 6);
      ctx.fillStyle = INSTR_COLORS[tk - 1];
      ctx.beginPath(); ctx.moveTo(pw, y - 6); ctx.lineTo(pw - 9, y); ctx.lineTo(pw, y + 6); ctx.closePath(); ctx.fill();
    }
    // cursors
    const lines = [];
    if ((p.cur === 'time' && !xy) || p.cur === 'volt') {
      ctx.setLineDash([5, 4]); ctx.strokeStyle = ink; ctx.globalAlpha = 0.7; ctx.lineWidth = 1;
      const cs = xy ? scopeXY(p)[1] : clamp(num(p.csrc, 1), 1, 4), vd = num(p[`vd${cs}`], 1), pos = num(p[`pos${cs}`], 0);
      if (p.cur === 'time') {
        const x1 = num(p.cx1, 0.3), x2 = num(p.cx2, 0.7);
        for (const x of [x1, x2]) { ctx.beginPath(); ctx.moveTo(Math.round(x * pw) + 0.5, 0); ctx.lineTo(Math.round(x * pw) + 0.5, ph); ctx.stroke(); }
        if (fr) {
          const v = fr.v[cs - 1], j1 = Math.round(x1 * (SC_N - 1)), j2 = Math.round(x2 * (SC_N - 1)), dt = (x2 - x1) * fr.W;
          lines.push(`Δt ${fmtSI(dt, 's', 4)}   1/Δt ${fmtSI(1 / Math.abs(dt || 1e-30), 'Hz', 4)}`, `CH${cs} ${fmtSI(v[j1], 'V', 4)} → ${fmtSI(v[j2], 'V', 4)}   ΔV ${fmtSI(v[j2] - v[j1], 'V', 4)}`);
        }
      } else {
        const y1 = num(p.cy1, 0.35), y2 = num(p.cy2, 0.65);
        for (const y of [y1, y2]) { ctx.beginPath(); ctx.moveTo(0, Math.round(y * ph) + 0.5); ctx.lineTo(pw, Math.round(y * ph) + 0.5); ctx.stroke(); }
        const vOf = (y) => ((((0.5 - y) * ph) / gh) * 8 - pos) * vd;
        lines.push(`CH${cs} ${fmtSI(vOf(y1), 'V', 4)} · ${fmtSI(vOf(y2), 'V', 4)}`, `ΔV ${fmtSI(vOf(y2) - vOf(y1), 'V', 4)}`);
      }
      ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    ctx.restore();
    // the line under the screen: each channel's scale, the timebase and the trigger
    ctx.font = `600 11px ${FONT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    let x = 6;
    for (let n = 1; n <= 4; n++) {
      if (xy ? !scopeXY(p).includes(n) : !p[`on${n}`]) continue;
      const s = `${n}${xy ? ` ${scopeXY(p)[0] === n ? 'X' : ''}${scopeXY(p)[1] === n ? 'Y' : ''}` : ''}  ${fmtSI(num(p[`vd${n}`], 1) * num(p[`pr${n}`], 1), 'V')}${p[`cpl${n}`] === 'ac' ? ' ~' : p[`cpl${n}`] === 'gnd' ? ' ⏚' : ''}`;
      ctx.fillStyle = INSTR_COLORS[n - 1]; ctx.fillText(s, x, H - 10);
      x += ctx.measureText(s).width + 14;
    }
    if (p.math && p.math !== 'off') { ctx.fillStyle = MATH_COLOR; ctx.fillText(p.math === 'fft' ? `FFT 10 dB · 0–${fmtSI((SC_N - 1) / (10 * num(p.td, 1e-3)) / 2, 'Hz')}` : `M ${fmtSI(num(p.mvd, 1), p.math === 'mul' ? 'V²' : 'V')}`, x, H - 10); }
    ctx.textAlign = 'right'; ctx.fillStyle = ink2;
    const trig = p.disp === 'roll' ? '' : `   ${tk <= 4 ? 'CH' + tk : 'EXT'} ${p.tslope === 'fall' ? '↘' : p.tslope === 'either' ? '↕' : '↗'} ${fmtSI(num(p.tlev, 0), 'V')}`;
    ctx.fillText(`${fmtSI(num(p.td, 1e-3), 's')}/div${num(p.delay, 0) ? `  ⟷ ${fmtSI(num(p.delay, 0), 's')}` : ''}${trig}`, W - 6, H - 10);
    // its state, at the top right
    const stt = st.stopped ? 'Stop' : st.status || 'Wait';
    ctx.font = `700 10.5px ${FONT}`; ctx.textAlign = 'center';
    const bw = ctx.measureText(stt).width + 14;
    ctx.fillStyle = stt === 'Stop' ? '#ff3b30' : stt === 'Trig’d' ? '#34c759' : stt === 'Auto' || stt === 'Roll' ? '#ff9f0a' : ink2;
    ctx.beginPath(); ctx.roundRect(W - bw - 6, 6, bw, 18, 9); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(stt, W - 6 - bw / 2, 15.5);
    if (lines.length) {
      ctx.font = `500 11px ${FONT}`; ctx.textAlign = 'left';
      const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 14;
      ctx.fillStyle = this.css('--tip');
      ctx.beginPath(); ctx.roundRect(6, 6, w, lines.length * 15 + 8, 7); ctx.fill();
      ctx.fillStyle = this.css('--tip-ink');
      lines.forEach((l, i) => ctx.fillText(l, 13, 14 + i * 15));
    }
    if (!fr) {
      ctx.fillStyle = ink2; ctx.font = `500 13px ${FONT}`; ctx.textAlign = 'center';
      ctx.fillText(!this.app.running && !this.app.simActive ? 'Run the simulation to see the signals' : p.tmode === 'normal' ? 'Waiting for a trigger…' : p.tmode === 'single' ? 'Ready: waiting for a trigger…' : 'Collecting…', W / 2, ph / 2);
    }
  }
}

/* ---------- Waveform generator ---------- */

class AwgPanel extends InstrPanel {
  constructor(app, elId, type) { super(app, elId, type, 480); }
  render(el) {
    const p = el.c.props;
    this.ch = this.ch || 1; this.tab = this.tab || 'Wave';
    const n = this.ch;
    // the output switches in the head, as on the instrument
    for (const k of [1, 2]) {
      const b = this.pill(`CH${k} ${p[`out${k}`] ? 'on' : 'off'}`, () => this.set(`out${k}`, !p[`out${k}`]), !!p[`out${k}`], 'out');
      b.style.setProperty('--cc', INSTR_COLORS[k - 1]);
      b.title = `Channel ${k}’s output`;
      this.tools.appendChild(b);
    }
    this.body.appendChild(this.seg([1, 2].map((k) => ({ v: k, label: `Channel ${k}`, color: INSTR_COLORS[k - 1] })), n, (v) => { this.ch = v; this.build(); }, 'colored'));
    this.cv = this.screen(this.body, 132);
    this.sum = document.createElement('p');
    this.sum.className = 'awg-sum';
    this.body.appendChild(this.sum);
    this.tabs(this.body, ['Wave', 'Modulate', 'Sweep', 'Burst', 'Output'], this.tab, (t) => { this.tab = t; this.build(); });
    const host = document.createElement('div');
    host.className = 'itab';
    this.body.appendChild(host);
    const k = (s) => `${s}${n}`;
    const locked = n === 2 && p.lock;
    if (this.tab === 'Wave') {
      const grid = document.createElement('div');
      grid.className = 'igrid'; grid.style.setProperty('--cols', 5);
      for (const w of AWG_WAVES) {
        const b = document.createElement('button');
        b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(p[k('w')] === w.v));
        b.innerHTML = `${waveGlyph(w.v)}<small>${w.label}</small>`;
        b.onclick = () => this.set(k('w'), w.v);
        grid.appendChild(b);
      }
      host.appendChild(grid);
      const g = this.group(host);
      const w = p[k('w')];
      if (w !== 'dc' && w !== 'noise') {
        if (locked) { const s = document.createElement('span'); s.className = 'ir-v'; s.textContent = `${fmtSI(num(p.f1, 1000), 'Hz')}, from channel 1`; this.row(g, 'Frequency', s); }
        else this.row(g, w === 'prbs' ? 'Bit rate' : 'Frequency', this.number(num(p[k('f')], 1000), w === 'prbs' ? 'bit/s' : 'Hz', (v) => this.set(k('f'), v), { min: 0 }));
      }
      if (w !== 'dc') this.row(g, 'Amplitude', this.number(num(p[k('a')], 2), 'Vpp', (v) => this.set(k('a'), v), { min: 0 }));
      this.row(g, 'Offset', this.number(num(p[k('o')], 0), 'V', (v) => this.set(k('o'), v)));
      if (w !== 'dc' && w !== 'noise') this.row(g, 'Phase', this.number(num(p[k('ph')], 0), '°', (v) => this.set(k('ph'), v)));
      if (w === 'square' || w === 'pulse') this.row(g, w === 'pulse' ? 'Width' : 'Duty cycle', this.number(num(p[k('d')], 50), '%', (v) => this.set(k('d'), clamp(v, 0.1, 99.9)), { min: 0 }));
      if (w === 'ramp') this.row(g, 'Symmetry', this.number(num(p[k('sym')], 100), '%', (v) => this.set(k('sym'), clamp(v, 0, 100)), { min: 0 }));
      if (w === 'pulse') this.row(g, 'Edge time', this.number(num(p[k('edge')], 1e-6), 's', (v) => this.set(k('edge'), Math.max(0, v)), { min: 0 }));
      if (w === 'arb') {
        const i = document.createElement('input');
        i.type = 'text'; i.className = 'field'; i.spellcheck = false; i.value = p[k('arb')] || '';
        const r = this.row(g, 'Formula', i);
        r.classList.add('col');
        const err = this.note(g, '');
        const check = () => { const a = arbTable(i.value); err.textContent = a.error ? `⚠ ${a.error}` : 'One period, of t (0 to 1) or x (0 to 2π): + − × / ^, sin cos tan abs sqrt exp ln log min max pow mod sinc square tri saw step, pi, e. Scaled to the amplitude.'; err.classList.toggle('bad', !!a.error); };
        i.oninput = check;
        i.onchange = () => { if (!arbTable(i.value).error) this.set(k('arb'), i.value); };
        i.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') i.blur(); };
        check();
      }
      if (n === 2) this.row(g, 'Locked to channel 1', this.sw(!!p.lock, (v) => this.set('lock', v)));
    } else if (this.tab === 'Modulate') {
      const g = this.group(host);
      const mods = [{ v: 'off', label: 'Off' }, { v: 'am', label: 'AM' }, { v: 'fm', label: 'FM' }, { v: 'pm', label: 'PM' }];
      if (p[k('w')] === 'square' || p[k('w')] === 'pulse') mods.push({ v: 'pwm', label: 'PWM' });
      this.row(g, 'Modulation', this.seg(mods, p[k('mod')], (v) => this.set(k('mod'), v)));
      const m = p[k('mod')];
      if (m !== 'off') {
        this.row(g, 'Shape', this.seg([{ v: 'sine', label: 'Sine' }, { v: 'square', label: 'Square' }, { v: 'triangle', label: 'Triangle' }, { v: 'ramp', label: 'Ramp' }], p[k('ms')], (v) => this.set(k('ms'), v)));
        this.row(g, 'Rate', this.number(num(p[k('mf')], 100), 'Hz', (v) => this.set(k('mf'), v), { min: 0 }));
        const [label, unit] = m === 'am' ? ['Depth', '%'] : m === 'fm' ? ['Deviation', 'Hz'] : m === 'pm' ? ['Deviation', '°'] : ['Deviation', '%'];
        this.row(g, label, this.number(num(p[k('md')], 50), unit, (v) => this.set(k('md'), v)));
      }
    } else if (this.tab === 'Sweep') {
      const g = this.group(host);
      if (locked) this.note(g, 'Channel 2 is locked to channel 1: it sweeps with it.');
      else {
        this.row(g, 'Sweep', this.seg([{ v: 'off', label: 'Off' }, { v: 'lin', label: 'Linear' }, { v: 'log', label: 'Logarithmic' }], p[k('sw')], (v) => this.set(k('sw'), v)));
        if (p[k('sw')] !== 'off') {
          this.row(g, 'Start', this.number(num(p[k('ss')], 100), 'Hz', (v) => this.set(k('ss'), v), { min: 0 }));
          this.row(g, 'Stop', this.number(num(p[k('se')], 10000), 'Hz', (v) => this.set(k('se'), v), { min: 0 }));
          this.row(g, 'Sweep time', this.number(num(p[k('st')], 0.1), 's', (v) => this.set(k('st'), Math.max(1e-6, v)), { min: 0 }));
        }
      }
    } else if (this.tab === 'Burst') {
      const g = this.group(host);
      if (locked) this.note(g, 'Channel 2 is locked to channel 1: it bursts with it.');
      else {
        this.row(g, 'Burst', this.sw(!!p[k('bu')], (v) => this.set(k('bu'), v)));
        if (p[k('bu')]) {
          this.row(g, 'Cycles', this.number(num(p[k('bn')], 3), '', (v) => this.set(k('bn'), Math.max(1, Math.round(v))), { min: 1 }));
          this.row(g, 'Every', this.number(num(p[k('bp')], 0.01), 's', (v) => this.set(k('bp'), Math.max(1e-6, v)), { min: 0 }));
        }
      }
    } else if (this.tab === 'Output') {
      const g = this.group(host);
      this.row(g, 'Output', this.sw(!!p[k('out')], (v) => this.set(k('out'), v)));
      this.row(g, 'Impedance', this.seg([{ v: 50, label: '50 Ω' }, { v: 0, label: '0 Ω (ideal)' }], num(p[k('z')], 50) > 0 ? 50 : 0, (v) => this.set(k('z'), v)));
      if (num(p[k('z')], 50) > 0) this.row(g, 'Set for a load of', this.seg([{ v: 'hiz', label: 'High-Z' }, { v: '50', label: '50 Ω' }], p[k('ld')], (v) => this.set(k('ld'), v)));
      const g2 = this.group(host);
      this.row(g2, 'Ground earthed', this.sw(!!p.earth, (v) => this.set('earth', v)));
      this.note(g2, 'SYNC puts out 5 V while channel 1 is in the first half of its period (TTL, through 50 Ω). Set for a 50 Ω load, the generator puts out twice the voltage set, so a 50 Ω load gets just that.');
    }
  }
  tick(el) {
    if (!this.cv) return;
    const p = el.c.props, n = this.ch;
    const f = this.fit(this.cv);
    if (!f) return;
    const { ctx, W, H } = f;
    ctx.strokeStyle = this.css('--scope-grid'); ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= 8; i++) { const x = Math.round((W * i) / 8) + 0.5; ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    for (let i = 0; i <= 4; i++) { const y = Math.round((H * i) / 4) + 0.5; ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();
    // two periods of each channel that is on (the chosen one in front), at the scale of the larger
    const chans = [n === 1 ? 2 : 1, n].filter((k) => k === n || p[`out${k}`]);
    let span = 0.1;
    for (const k of chans) span = Math.max(span, Math.abs(num(p[`o${k}`], 0)) + (p[`w${k}`] === 'dc' ? 0 : num(p[`a${k}`], 2) / 2));
    const fOf = (k) => Math.max(1e-6, num(p[`f${k === 2 && p.lock ? 1 : k}`], 1000)), f1 = fOf(n);
    for (const k of chans) {
      const fk = fOf(k), w = p[`w${k}`];
      ctx.strokeStyle = INSTR_COLORS[k - 1]; ctx.globalAlpha = k === n ? 1 : 0.35; ctx.lineWidth = k === n ? 2 : 1.5;
      ctx.beginPath();
      for (let i = 0; i <= 400; i++) {
        const t = (2 / f1) * (i / 400), ph = fk * t + num(p[`ph${k}`], 0) / 360;
        const y = w === 'noise' ? ((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1) : awgShape(p, k, ph, clamp(num(p[`d${k}`], 50), 0.1, 99.9) / 100, Math.floor(fk * t));
        const v = num(p[`o${k}`], 0) + (num(p[`a${k}`], 2) / 2) * y;
        const X = (W * i) / 400, Y = H / 2 - (v / span) * (H / 2 - 8);
        if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = this.css('--ink-2'); ctx.font = `600 10.5px ${FONT}`; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
    ctx.fillText(`±${fmtSI(span, 'V')}`, 6, 5);
    ctx.textAlign = 'right'; ctx.fillText(fmtSI(2 / f1, 's'), W - 6, 5);
    // what it is set to, in words
    const w = AWG_WAVES.find((x) => x.v === p[`w${n}`]) || AWG_WAVES[0];
    const parts = [w.label];
    if (w.v !== 'dc' && w.v !== 'noise') parts.push(fmtSI(f1, w.v === 'prbs' ? 'bit/s' : 'Hz'));
    if (w.v !== 'dc') parts.push(fmtSI(num(p[`a${n}`], 2), 'Vpp'));
    parts.push(`${fmtSI(num(p[`o${n}`], 0), 'V')} offset`);
    if (p[`mod${n}`] && p[`mod${n}`] !== 'off') parts.push(p[`mod${n}`].toUpperCase());
    if (p[`sw${n}`] && p[`sw${n}`] !== 'off' && !(n === 2 && p.lock)) parts.push('sweep');
    if (p[`bu${n}`] && !(n === 2 && p.lock)) parts.push('burst');
    parts.push(p[`out${n}`] ? (num(p[`z${n}`], 50) > 0 ? '50 Ω out' : '0 Ω out') : 'output off');
    const text = parts.join(' · ') + (el.st.vout && p[`out${n}`] ? ` · now ${fmtSI(el.st.vout[n - 1], 'V')}` : '');
    if (this.sum.textContent !== text) this.sum.textContent = text;
  }
}
/* A waveform's little picture, for its button. */
function waveGlyph(w) {
  const d = {
    sine: 'M2 12c2.5-7 5.5-7 8 0s5.5 7 8 0 2.5-3.5 4-3.5', square: 'M2 16h4V7h6v10h6V7h4', triangle: 'M2 16l5-9 5 9 5-9 5 9', ramp: 'M2 17 10 7v10l8-10v10h4',
    pulse: 'M2 16h5l1-9h3l1 9h10', noise: 'M2 12l2-4 1 7 2-9 2 10 1-6 2 3 2-7 2 9 1-5 2 4 2-3', prbs: 'M2 16h3V8h3v8h6V8h2v8h2V8h3', dc: 'M2 9h20M2 17h20', arb: 'M2 14c2-8 4 4 6-3s3-4 5 2 3 5 5-5 2 1 4 0',
  }[w] || '';
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
}
