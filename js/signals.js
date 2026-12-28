'use strict';
// Signals and control: blocks that work with numbers instead of volts and amps. A signal wire carries one number one way, from a
// block's output to any number of inputs; it takes no current and has no unit. Converters lead from the circuit into signals and back.
//
// A signal is solved in the same matrix as the voltages: its wire is a node, whose "voltage" is the number, and each output sets it
// through a row of its own (as an ideal source does). So a loop closed through many blocks is solved at once and exactly, not one
// block after another with a step's delay each; and everything that works on nodes (the scope, the sweeps, the phasors) works on signals.
//
//   def.sig(c)        which of a part's terminals are signals: a Set of their numbers
//   def.sigOut(c)     which of those are outputs
//   def.model(c)      a linear block's transfer function { num, den } (highest power first), or null
//   def.fn(c, u, t)   a block without memory: [its output, its slope by each input]
//   def.acAt(el, w, add)   what it adds to the matrix at the frequency w: add(row, column, real, imaginary)
// Sampled blocks (a sampler, a discrete transfer function) act at their own moments, exactly (next, fire: see js/sim.js, timed parts).

const SIG_COLOR = { light: '#8944ab', dark: '#bf8cff' };
const sigColor = (g) => (g.sel ? g.fg : SIG_COLOR[document.documentElement.dataset.theme === 'dark' && !g.print ? 'dark' : 'light']);
/** A number as the blocks show it: 4 digits, no prefix letters. */
function fmtNum(v, d = 4) {
  if (!Number.isFinite(v)) return '—';
  if (v === 0 || Math.abs(v) < 1e-14) return '0';
  const a = Math.abs(v), s = a >= 1e5 || a < 1e-3 ? v.toExponential(Math.max(0, d - 2)).replace(/\.?0+e/, 'e').replace('e+', 'e') : String(+v.toPrecision(d));
  return s.replace('-', '−').replace('e-', 'e−');
}

/* ---------- polynomials and state space ---------- */
/** "1, 0.5, 2" (or with spaces) → its numbers, or null. */
function readPoly(s) {
  const t = String(s ?? '').replace(/−/g, '-').trim().replace(/^\[|\]$/g, '').split(/[\s;,]+/).filter(Boolean);
  const p = t.map(Number);
  return t.length && t.length <= 11 && p.every(Number.isFinite) ? p : null;
}
const trimPoly = (p) => { let i = 0; while (i < p.length - 1 && p[i] === 0) i++; return p.slice(i); };
const polyMul = (a, b) => { const o = new Array(a.length + b.length - 1).fill(0); a.forEach((x, i) => b.forEach((y, j) => { o[i + j] += x * y; })); return o; };
/** A polynomial at a complex number. */
function polyAt(p, re, im) { let a = 0, b = 0; for (const c of p) { const x = a * re - b * im + c; b = a * im + b * re; a = x; } return [a, b]; }
const cdiv = (a, b) => { const q = b[0] * b[0] + b[1] * b[1] || 1e-300; return [(a[0] * b[0] + a[1] * b[1]) / q, (a[1] * b[0] - a[0] * b[1]) / q]; };
const cmul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const SUPER = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/** "s² + 2s + 1", for the blocks' faces. */
function polyText(p, v = 's') {
  const n = p.length - 1, out = [];
  p.forEach((c, i) => {
    const k = n - i;
    if (!c && !(n === 0)) return;
    const a = fmtNum(Math.abs(c), 3), pw = k === 0 ? '' : k === 1 ? v : v + String(k).replace(/\d/g, (d) => SUPER[d]);
    out.push((out.length ? (c < 0 ? ' − ' : ' + ') : c < 0 ? '−' : '') + (a === '1' && k ? '' : a) + pw);
  });
  return out.join('') || '0';
}
/* A transfer function as states: x' = A·x + B·u, y = C·x + D·u, in the form with the denominator in the first row, its time measured in units
   of its own (T: near its fastest pole), which keeps the numbers of a slow or a fast system all near one. Kept by its coefficients. */
const ssCache = new Map();
function ssOf(num, den) {
  const key = num.join() + '/' + den.join();
  let s = ssCache.get(key);
  if (s) return s;
  const a0 = trimPoly(den), n = a0.length - 1, b0 = trimPoly(num);
  if (!(a0[0] !== 0) || b0.length > a0.length) return null;
  let r = 0; for (let k = 1; k <= n; k++) if (a0[k]) r = Math.max(r, Math.abs(a0[k] / a0[0]) ** (1 / k));
  const T = r > 0 ? 1 / r : 1, a = a0.map((v, k) => (v / a0[0]) * T ** k), b = [...new Array(n + 1 - b0.length).fill(0), ...b0].map((v, k) => (v / a0[0]) * T ** k);
  const A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === 0 ? -a[j + 1] / T : i === j + 1 ? 1 / T : 0)));
  const D = b[0], C = Array.from({ length: n }, (_, j) => b[j + 1] - a[j + 1] * D), B = Array.from({ length: n }, (_, i) => (i === 0 ? 1 / T : 0));
  s = { n, A, B, C, D, num: b0, den: a0, dc: a0[n] ? b[n] / a[n] : null };
  if (ssCache.size > 400) ssCache.delete(ssCache.keys().next().value);
  ssCache.set(key, s);
  return s;
}
/** Solve M·x = r for small matrices (arrays of rows; both are used up). r: a list of right-hand sides. */
function smallSolve(M, R) {
  const n = M.length;
  for (let c = 0; c < n; c++) {
    let p = c; for (let i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
    if (!(Math.abs(M[p][c]) > 1e-300)) return null;
    if (p !== c) { [M[p], M[c]] = [M[c], M[p]]; for (const r of R) [r[p], r[c]] = [r[c], r[p]]; }
    for (let i = c + 1; i < n; i++) { const f = M[i][c] / M[c][c]; if (!f) continue; for (let j = c; j < n; j++) M[i][j] -= f * M[c][j]; for (const r of R) r[i] -= f * r[c]; }
  }
  for (const r of R) for (let i = n - 1; i >= 0; i--) { let s = r[i]; for (let j = i + 1; j < n; j++) s -= M[i][j] * r[j]; r[i] = s / M[i][i]; }
  return R;
}
/** A step of h of x' = A·x + B·u: x1 = P·x0 + q0·u0 + q1·u1 (the trapezoidal rule, or backward Euler). Kept for the last few steps' lengths. */
function stepOf(ss, h, trap) {
  const m = (ss.steps ||= new Map()), key = trap ? h : -h;
  let s = m.get(key);
  if (s) return s;
  const n = ss.n, th = trap ? 0.5 : 1, I = (i, j) => (i === j ? 1 : 0);
  const M = ss.A.map((r, i) => r.map((v, j) => I(i, j) - th * h * v)), cols = Array.from({ length: n }, (_, j) => Array.from({ length: n }, (_, i) => I(i, j) + (1 - th) * h * ss.A[i][j]));
  const B = ss.B.map((v) => v * h), R = smallSolve(M, [...cols, B.slice()]);
  if (!R) return null;
  s = { P: R.slice(0, n), q1: R[n].map((v) => v * th), q0: R[n].map((v) => v * (1 - th)) };        // (P by columns)
  if (m.size > 24) m.delete(m.keys().next().value);
  m.set(key, s);
  return s;
}

/* ---------- how blocks are made ---------- */
const sigSet = (a) => new Set(a);
/** V(out) is what this row says: the parts of every output. */
function setOut(el, S, row, no) { if (no > 0) { S.M(no - 1, row, 1); S.M(row, no - 1, 1); } else S.M(row, row, 1); }
/* The usual face: a box with its text, a lead with an arrowhead for each input at the left, the output at the right. */
const SIG_BOX = [-2, -1.25, 2, 1.25];
const sigArrow = (g, x, y, col, dx = 1, dy = 0) => { const s = 0.34, w = 0.2; g.shape((k) => { k.moveTo(x, y); k.lineTo(x - dx * s - dy * w, y - dy * s - dx * w); k.lineTo(x - dx * s + dy * w, y - dy * s + dx * w); k.closePath(); }, col, col); };
function sigLeads(g, ins, outs, x0 = -2, x1 = 2) {
  const c = sigColor(g);
  for (const [x, y] of ins) { g.line(x, y, x0 - 0.1, y, c); sigArrow(g, x0, y, c); }
  for (const [x, y] of outs) g.line(x1, y, x, y, c);
}
/** Text as large as fits into a width (size: at most). */
const fitText = (g, t, x, y, w, size, o = {}) => { const k = textW(t, 1, o.weight || 600); g.text(t, x, y, { size: Math.min(size, w / Math.max(k, 0.1)), weight: 600, color: g.fg, rotate: true, ...o }); };
function fracText(g, a, b, W = 3.6) { const s = 0.72; fitText(g, a, 0, -0.55, W, s); fitText(g, b, 0, 0.58, W, s); g.line(-W / 2, 0, W / 2, 0, g.fg, 0.7); }

/** Draws a face the right way up however its block is turned or mirrored: a fraction upside down would be another one. On its side it has less width: smaller. */
function upright(g, fn) {
  const c = g.ctx, m = c.getTransform(), u = Math.hypot(m.a, m.b), side = Math.abs(m.b) > Math.abs(m.a), k = side ? 0.64 : 1; if (!side && m.a > 0 && m.d > 0) { fn(); return; }
  c.save(); c.setTransform(u * k, 0, 0, u * k, m.e, m.f); fn(); c.restore();
}
/** Make a block. d: name, ins (number of inputs, or their places), props, face(g, c, el), and one of model, fn, or its own stamp. */
function sdef(type, d) {
  const n = d.ins ?? 1, at = d.at || (n === 0 ? [] : n === 1 ? [[-3, 0]] : n === 2 ? [[-3, -1], [-3, 1]] : [[-3, -1], [-3, 0], [-3, 1]]), out = d.out || [3, 0];
  const terms = [...at, out], no = at.length, box = d.box || SIG_BOX;
  const base = {
    cat: 'Signals', signal: true, terms, box: [Math.min(box[0], ...terms.map((p) => p[0])), box[1], Math.max(box[2], ...terms.map((p) => p[0])), box[3]], labelOff: [0, box[1] - 0.45], vsrc: 1,
    termNames: [...(d.inNames || at.map((_, k) => (at.length > 1 ? `In ${k + 1}` : 'In'))), 'Out'], label: () => '',
    sig: () => sigSet(terms.map((_, k) => k)), sigOut: () => sigSet([no]), scopes: ['v'], no,
    draw(g, c, el, S) {
      sigLeads(g, at, [out], box[0], box[2]);
      if (!d.bare) g.roundRect(box[0], box[1], box[2] - box[0], box[3] - box[1], 0.18, g.fg, g.bg);
      if (d.bare || d.flows) d.face?.call(this, g, c, el, S); else upright(g, () => d.face?.call(this, g, c, el, S));
    },
    paths: () => [],
    init(el) { Object.assign(el.st, d.start ? d.start(el.c) : {}); },
    accept(el) { el.ti ||= terms.map(() => 0); },
    measure: (el, S) => ({ v: S.V(el.n[no]), i: 0 }),
    readout(el, S) { return [...at.map((_, k) => [this.termNames[k], fmtNum(S.V(el.n[k]))]), ['Output', fmtNum(S.V(el.n[no]))], ...(d.more?.call(this, el, S) || [])]; },
  };
  if (d.fn) Object.assign(base, {
    nonlinear: d.linear !== true, stepless: true,
    stamp(el, S) {
      const r = el.vrow; setOut(el, S, r, el.n[no]);
      const u = at.map((_, k) => S.V(el.n[k])), still = S.mode !== 'tran' && this.steady, [y, ...sl] = still ? [this.steady(el.c)] : d.fn(el.c, u, S.t), J = sl.flat();
      let e = y + (S.mode === 'ac' && this.acSource ? S.acx : 0); J.forEach((g, k) => { e -= g * u[k]; if (el.n[k] > 0) S.M(r, el.n[k] - 1, -g); });
      S.R(r, e);
    },
    now(el, u, t) { return d.fn(el.c, u, t)[0]; },
  });
  if (d.model) Object.assign(base, {
    reactive: true,
    tf: d.model,
    ssOf(c) { const m = d.model(c); return m ? ssOf(m.num, m.den) : null; },
    init(el) { el.st.x = []; el.st.u = 0; el.st.fresh = true; },
    stamp(el, S) {
      const r = el.vrow, ss = this.ssOf(el.c), ni = el.n[0], st = el.st;
      if (!ss) { setOut(el, S, r, el.n[no]); return; }
      if (S.mode === 'ac') { setOut(el, S, r, el.n[no]); return; }                       // (the rest: acAt)
      if (S.mode !== 'tran') {
        // At rest: den(0)·y = num(0)·u. An integrator's input is then 0, whatever its output has to be for it.
        const a = ss.den, b = ss.num, big = Math.max(...a.map(Math.abs)), d0 = a[a.length - 1] || 1e-9 * big, n0 = b[b.length - 1], q = Math.max(Math.abs(d0), Math.abs(n0)) || 1;
        if (el.n[no] > 0) { S.M(el.n[no] - 1, r, 1); S.M(r, el.n[no] - 1, d0 / q); } else S.M(r, r, 1);
        if (ni > 0) S.M(r, ni - 1, -n0 / q);
        return;
      }
      if (st.x.length !== ss.n) { st.x = this.rest(el.c, ss); }
      let g = ss.D, h = 0;
      if (ss.n) {
        const s = stepOf(ss, S.dt, S.trap); if (!s) return;
        const u0 = st.fresh ? 0 : st.u;
        for (let i = 0; i < ss.n; i++) { let x = s.q0[i] * u0; for (let j = 0; j < ss.n; j++) x += s.P[j][i] * st.x[j]; h += ss.C[i] * x; g += ss.C[i] * s.q1[i]; }
      }
      setOut(el, S, r, el.n[no]);
      if (ni > 0) S.M(r, ni - 1, -g);
      S.R(r, h);
    },
    /** The states it starts with. */
    rest: (c, ss) => (d.rest ? d.rest(c, ss) : new Array(ss.n).fill(0)),
    accept(el, S) {
      el.ti ||= [0, 0]; if (S.mode !== 'tran') return;
      const ss = this.ssOf(el.c), st = el.st, u = S.V(el.n[0]);
      if (!ss) return;
      if (ss.n && st.x.length === ss.n) { const s = stepOf(ss, S.dt, S.trap), u0 = st.fresh ? 0 : st.u, x = new Array(ss.n); for (let i = 0; i < ss.n; i++) { x[i] = s.q0[i] * u0 + s.q1[i] * u; for (let j = 0; j < ss.n; j++) x[i] += s.P[j][i] * st.x[j]; } st.x = x; }
      st.u = u; st.fresh = false;
    },
    acAt(el, w, add) { const m = d.model(el.c); if (!m || el.n[0] <= 0 || el.n[no] <= 0) return; const [a, b] = cdiv(polyAt(m.num, 0, w), polyAt(m.den, 0, w)); add(el.vrow, el.n[0] - 1, -a, -b); },
    now(el, u) { const ss = this.ssOf(el.c); if (!ss) return 0; let y = ss.D * u[0]; for (let i = 0; i < ss.n; i++) y += ss.C[i] * (el.st.x[i] || 0); return y; },
    watch: (el) => (el.def.ssOf(el.c)?.D ? [] : [(e, S) => S.V(e.n[no])]),
    wrong: (c) => (d.model(c) ? '' : d.bad || ''),
  });
  const { name, desc, props, prefix } = d;
  const own = { ...d }; for (const k of ['ins', 'at', 'out', 'face', 'fn', 'model', 'start', 'more', 'bare', 'box', 'inNames', 'linear', 'rest', 'bad', 'flows']) delete own[k];
  def(type, { ...base, ...own, name, desc, props: props || [], prefix });
}

/* ---------- sources ---------- */
const axes = (g, y0 = 0.6) => { g.line(-1.5, y0, 1.5, y0, g.muted || g.fg, 0.6); g.line(-1.2, 0.85, -1.2, -0.85, g.muted || g.fg, 0.6); };
sdef('sigconst', {
  name: 'Constant', prefix: 'K', ins: 0, desc: 'A number that stays the same: a setpoint, a bias. Its slider changes it while it runs.', linear: true,
  props: [{ key: 'v', label: 'Value', def: 1 }],
  face(g, c) { fitText(g, fmtNum(+c.props.v), 0, 0, 3.4, 0.95); },
  fn: (c) => [+c.props.v || 0],
});
sdef('sigstep', {
  name: 'Step', prefix: 'S', ins: 0, desc: 'Jumps from one value to another at a moment you choose: the usual test of a control loop.', linear: true,
  props: [{ key: 't', label: 'Time of the step', unit: 's', def: 0.1, min: 0 }, { key: 'a', label: 'Before', def: 0 }, { key: 'b', label: 'After', def: 1 }],
  face(g, c) { const up = +c.props.b >= +c.props.a; axes(g); g.poly(up ? [[-1.2, 0.6], [-0.3, 0.6], [-0.3, -0.55], [1.4, -0.55]] : [[-1.2, -0.55], [-0.3, -0.55], [-0.3, 0.6], [1.4, 0.6]], g.fg); },
  fn: (c, u, t) => [t === undefined ? +c.props.b : t >= +c.props.t - 1e-12 ? +c.props.b : +c.props.a],
  edge: (el, t) => (+el.c.props.t > t ? +el.c.props.t : Infinity), acSource: true, steady: (c) => +c.props.b,
});
sdef('sigramp', {
  name: 'Ramp', prefix: 'S', ins: 0, desc: 'Rises steadily from a moment on, up to a limit if you set one.', linear: true,
  props: [{ key: 't', label: 'From', unit: 's', def: 0.1, min: 0 }, { key: 'k', label: 'Slope', unit: '1/s', def: 1 }, { key: 'max', label: 'Stops at (0: never)', def: 0 }],
  face(g) { axes(g); g.poly([[-1.2, 0.6], [-0.5, 0.6], [1.3, -0.75]], g.fg); },
  fn(c, u, t) { const k = +c.props.k || 0, m = +c.props.max || 0, y = t > +c.props.t ? k * (t - +c.props.t) : 0; return [m && Math.abs(y) > Math.abs(m) ? Math.sign(k) * Math.abs(m) : y]; },
  edge(el, t) { const p = el.c.props, a = +p.t, b = +p.max && +p.k ? a + Math.abs(p.max / p.k) : Infinity; return a > t ? a : b > t ? b : Infinity; },
});
sdef('siggen', {
  name: 'Signal Generator', prefix: 'S', ins: 0, desc: 'A sine, square, triangle, sawtooth or pulse, or a sweep of frequencies (a chirp).', linear: true,
  props: [
    { key: 'wave', label: 'Waveform', type: 'select', def: 'sine', options: ['sine', 'square', 'triangle', 'sawtooth', 'pulse', 'chirp'] },
    { key: 'amp', label: 'Amplitude', def: 1 }, { key: 'f', label: 'Frequency', unit: 'Hz', def: 1, min: 1e-6 }, { key: 'offset', label: 'Offset', def: 0 }, { key: 'phase', label: 'Phase', unit: '°', def: 0 },
    { key: 'duty', label: 'Duty cycle', type: 'range', def: 0.5, min: 0.01, max: 0.99, step: 0.01, when: (p) => p.wave === 'square' || p.wave === 'pulse' },
    { key: 'f2', label: 'Sweep up to', unit: 'Hz', def: 20, min: 1e-6, when: (p) => p.wave === 'chirp' }, { key: 'T', label: 'Sweep time', unit: 's', def: 10, min: 1e-6, when: (p) => p.wave === 'chirp' },
  ],
  face(g, c) {
    const w = c.props.wave, P = [];
    for (let i = 0; i <= 48; i++) { const t = i / 48; P.push([-1.5 + 3 * t, -0.62 * (w === 'chirp' ? Math.sin(2 * Math.PI * (0.8 * t + 2.2 * t * t)) : wave(w === 'pulse' ? 'square' : w, t * 1.5, 1, 0, c.props.duty ?? 0.5))]); }
    g.poly(P, g.fg);
  },
  fn(c, u, t) {
    const p = c.props;
    if (p.wave === 'chirp') { const T = Math.max(+p.T, 1e-9), s = Math.max(0, t) % T, k = Math.log(Math.max(+p.f2, 1e-9) / Math.max(+p.f, 1e-9)) / T; return [+p.offset + +p.amp * Math.sin(2 * Math.PI * (Math.abs(k) < 1e-12 ? p.f * s : (p.f * (Math.exp(k * s) - 1)) / k) + (p.phase * Math.PI) / 180)]; }
    return [+p.offset + +p.amp * wave(p.wave, t, +p.f, +p.phase, p.duty ?? 0.5)];
  },
  edge(el, t) {
    const p = el.c.props, at = EDGES[p.wave]?.(p.duty ?? 0.5); if (!at || !+p.amp) return Infinity;
    const ph = t * p.f + (p.phase || 0) / 360, base = Math.floor(ph); let next = Infinity;
    for (const a of at) next = Math.min(next, t + (base + a + (base + a > ph + 1e-9 ? 0 : 1) - ph) / p.f);
    return next;
  },
  fastest: (el) => (el.c.props.wave === 'chirp' ? Math.max(+el.c.props.f, +el.c.props.f2) : +el.c.props.f), acSource: true, steady: (c) => +c.props.offset,
});
/* (Its numbers come from its seed and the time alone, so a circuit runs the same every time.) */
const noiseAt = (seed, k) => { let h = Math.imul(k ^ (seed * 374761393), 668265263) >>> 0; const r = () => { h = (Math.imul(h ^ (h >>> 15), 2246822519) + 3266489917) >>> 0; return ((h ^ (h >>> 13)) >>> 0) / 4294967296; }; r(); return Math.sqrt(-2 * Math.log(1 - r() * 0.999999)) * Math.cos(2 * Math.PI * r()); };
sdef('signoise', {
  name: 'Noise', prefix: 'S', ins: 0, desc: 'Random numbers around 0, a new one every so often: what a real sensor adds.', linear: true,
  props: [{ key: 'rms', label: 'RMS', def: 0.05, min: 0 }, { key: 'Ts', label: 'New one every', unit: 's', def: 0.01, min: 1e-9 }, { key: 'seed', label: 'Seed', def: 1, min: 0, max: 9999, int: true }],
  face(g) { const P = []; for (let i = 0; i <= 26; i++) P.push([-1.5 + (3 * i) / 26, clamp(noiseAt(3, i) * 0.32, -0.9, 0.9)]); g.poly(P, g.fg); },
  fn: (c, u, t) => [+c.props.rms * noiseAt(+c.props.seed || 0, Math.floor(Math.max(0, t) / Math.max(+c.props.Ts, 1e-9) + 1e-6))],
  edge: (el, t) => { const T = Math.max(+el.c.props.Ts, 1e-9); return (Math.floor(t / T + 1e-6) + 1) * T; },
});

/* ---------- mathematics ---------- */
/* (Its third input is there only when it has a sign: so it comes after the output.) */
def('sigsum', {
  name: 'Sum', cat: 'Signals', signal: true, prefix: 'A', desc: 'Adds its inputs, or takes them away: choose each one’s sign. For an error, setpoint minus measurement.', terms: [[-2, 0], [0, 2], [2, 0], [0, -2]], termNames: ['In 1', 'In 2', 'Out', 'In 3'], no: 2, vsrc: 1, scopes: ['v'], label: () => '',
  termsOf: (c) => TYPES.sigsum.terms.slice(0, c.props.s3 === 'none' ? 3 : 4), box: [-1.1, -1.1, 1.1, 1.1], labelOff: [-1.3, -1.35],
  props: [{ key: 's1', label: 'Left', type: 'select', options: ['+', '−'], def: '+' }, { key: 's2', label: 'Below', type: 'select', options: ['+', '−'], def: '−' }, { key: 's3', label: 'Above', type: 'select', options: ['+', '−', 'none'], def: 'none' }],
  signs: (c) => [c.props.s1, c.props.s2, c.props.s3].map((q) => (q === '−' || q === '-' ? -1 : q === 'none' ? 0 : 1)), sig: () => sigSet([0, 1, 2, 3]), sigOut: () => sigSet([2]),
  draw(g, c) {
    const col = sigColor(g), q = this.signs(c), m = (k, x, y) => g.text(q[k] < 0 ? '−' : '+', x, y, { size: 0.85, weight: 700, color: g.fg });
    g.line(-2, 0, -1.1, 0, col); g.line(1, 0, 2, 0, col); g.line(0, 2, 0, 1.1, col); if (q[2]) g.line(0, -2, 0, -1.1, col); g.circle(0, 0, 1, g.fg, g.bg); sigArrow(g, -1, 0, col); sigArrow(g, 0, 1, col, 0, -1); if (q[2]) sigArrow(g, 0, -1, col, 0, 1);
    m(0, -0.55, 0.02); m(1, 0, 0.55); if (q[2]) m(2, 0, -0.5);
  },
  paths: () => [], stamp(el, S) { const r = el.vrow, q = this.signs(el.c); setOut(el, S, r, el.n[2]); [0, 1, 3].forEach((k, i) => { if (q[i] && el.n[k] > 0) S.M(r, el.n[k] - 1, -q[i]); }); }, now(el, u) { const q = this.signs(el.c); return q[0] * u[0] + q[1] * u[1] + q[2] * (u[2] || 0); },
  ins: [0, 1, 3], accept(el) { el.ti ||= [0, 0, 0, 0]; }, measure: (el, S) => ({ v: S.V(el.n[2]), i: 0 }), readout: (el, S) => [['In 1', fmtNum(S.V(el.n[0]))], ['In 2', fmtNum(S.V(el.n[1]))], ...(el.n.length > 3 ? [['In 3', fmtNum(S.V(el.n[3]))]] : []), ['Output', fmtNum(S.V(el.n[2]))]],
});
sdef('siggain', {
  flows: true,                                                  // (its face shows which way it goes: it turns along)
  name: 'Gain', prefix: 'G', desc: 'Multiplies by a number.', bare: true, box: [-2, -1.4, 2, 1.4], linear: true, props: [{ key: 'k', label: 'Gain', def: 2 }],
  face(g, c) { g.poly([[-2, -1.4], [2, 0], [-2, 1.4]], g.fg, true, g.bg); fitText(g, fmtNum(+c.props.k), -0.75, 0, 2, 0.85); },
  fn: (c, u) => [+c.props.k * u[0], [+c.props.k]],
});
sdef('sigmul', {
  name: 'Product', prefix: 'A', ins: 2, desc: 'Multiplies two signals, or divides the first by the second.', props: [{ key: 'op', label: 'Operation', type: 'select', options: ['multiply', 'divide'], def: 'multiply' }],
  face(g, c) { g.text(c.props.op === 'divide' ? '÷' : '×', 0, 0, { size: 1.6, weight: 500, color: g.fg }); },
  fn(c, u) { if (c.props.op !== 'divide') return [u[0] * u[1], [u[1], u[0]]]; const d = Math.abs(u[1]) < 1e-9 ? (u[1] < 0 ? -1e-9 : 1e-9) : u[1]; return [u[0] / d, [1 / d, -u[0] / (d * d)]]; },
});
const SIG_FN = {
  abs: ['|u|', (x) => [Math.abs(x), x < 0 ? -1 : 1]], square: ['u²', (x) => [x * x, 2 * x]], sqrt: ['√u', (x) => (x > 1e-9 ? [Math.sqrt(x), 0.5 / Math.sqrt(x)] : [0, 0])],
  sin: ['sin u', (x) => [Math.sin(x), Math.cos(x)]], cos: ['cos u', (x) => [Math.cos(x), -Math.sin(x)]], exp: ['eᵘ', (x) => { const y = Math.exp(Math.min(x, 60)); return [y, y]; }],
  ln: ['ln u', (x) => { const y = Math.max(x, 1e-12); return [Math.log(y), 1 / y]; }], reciprocal: ['1/u', (x) => { const y = Math.abs(x) < 1e-9 ? 1e-9 : x; return [1 / y, -1 / (y * y)]; }], sign: ['sgn u', (x) => [Math.sign(x), 0]],
};
sdef('sigfn', {
  name: 'Function', prefix: 'A', desc: 'A function of its input: absolute value, square, root, sine (in radians) and others.', props: [{ key: 'fn', label: 'Function', type: 'select', options: Object.keys(SIG_FN), def: 'abs' }],
  face(g, c) { fitText(g, (SIG_FN[c.props.fn] || SIG_FN.abs)[0], 0, 0, 3.2, 1.05); }, fn(c, u) { const [y, s] = (SIG_FN[c.props.fn] || SIG_FN.abs)[1](u[0]); return [y, [s]]; },
});

/* ---------- with a memory ---------- */
sdef('sigint', {
  name: 'Integrator', prefix: 'I', desc: 'Adds up its input over time, from where it starts, within limits if you set them.',
  props: [{ key: 'k', label: 'Gain', unit: '1/s', def: 1 }, { key: 'y0', label: 'Starts at', def: 0 }, { key: 'lim', label: 'Limited', type: 'bool', def: false }, { key: 'lo', label: 'Lower limit', def: -1, when: (p) => p.lim }, { key: 'hi', label: 'Upper limit', def: 1, when: (p) => p.lim }],
  face(g, c) { const k = +c.props.k; fracText(g, fmtNum(k, 3), 's', 1.9); if (c.props.lim) g.text('⌶', 1.55, 0.75, { size: 0.5, color: g.muted }); },
  model: (c) => ({ num: [+c.props.k || 0], den: [1, 0] }),
  nonlinear: true, init(el) { el.st.y = +el.c.props.y0 || 0; el.st.u = 0; el.st.fresh = true; },
  stamp(el, S) {
    const p = el.c.props, r = el.vrow, ni = el.n[0], no = el.n[1], st = el.st, k = +p.k || 0;
    setOut(el, S, r, no);
    if (S.mode === 'ac') return;
    if (S.mode !== 'tran') { if (no > 0) S.M(r, no - 1, -1 + 1e-9); if (ni > 0) S.M(r, ni - 1, -1); return; }
    const g = (S.trap ? 0.5 : 1) * k * S.dt, h = st.y + (S.trap && !st.fresh ? 0.5 * k * S.dt * st.u : 0), u = S.V(ni), y = g * u + h;
    if (p.lim && (y > +p.hi || y < +p.lo)) { S.R(r, y > +p.hi ? +p.hi : +p.lo); return; }
    if (ni > 0) S.M(r, ni - 1, -g); S.R(r, h);
  },
  accept(el, S) { el.ti ||= [0, 0]; if (S.mode !== 'tran') return; el.st.y = S.V(el.n[1]); el.st.u = S.V(el.n[0]); el.st.fresh = false; },
  now: (el) => el.st.y,
});
sdef('sigder', {
  name: 'Derivative', prefix: 'D', desc: 'How fast its input changes, smoothed over a short time (a pure derivative would only show noise).',
  props: [{ key: 'k', label: 'Gain', unit: 's', def: 1 }, { key: 'T', label: 'Smoothed over', unit: 's', def: 0.01, min: 1e-9 }],
  face(g, c) { fracText(g, +c.props.k === 1 ? 's' : fmtNum(+c.props.k, 3) + 's', polyText([+c.props.T, 1])); }, model: (c) => (+c.props.T > 0 ? { num: [+c.props.k || 0, 0], den: [+c.props.T, 1] } : null),
});
sdef('siglag', {
  name: 'First-Order Lag', prefix: 'P', desc: 'Follows its input with a delay: after one time constant it is 63 % of the way there. A heater, a tank, an RC filter.',
  props: [{ key: 'k', label: 'Gain', def: 1 }, { key: 'T', label: 'Time constant', unit: 's', def: 0.5, min: 1e-9 }],
  face(g, c) { fracText(g, fmtNum(+c.props.k, 3), polyText([+c.props.T, 1])); }, model: (c) => (+c.props.T > 0 ? { num: [+c.props.k || 0], den: [+c.props.T, 1] } : null),
});
sdef('sigosc', {
  name: 'Second-Order System', prefix: 'P', desc: 'A mass on a spring, an RLC circuit: how fast it swings, and how damped it is (below 1 it overshoots).',
  props: [{ key: 'k', label: 'Gain', def: 1 }, { key: 'wn', label: 'Natural frequency', unit: 'rad/s', def: 5, min: 1e-9 }, { key: 'z', label: 'Damping ratio', def: 0.3, min: 0 }],
  face(g, c) { const p = c.props, w = +p.wn; fracText(g, 'k·ω²', 's²+2ζωs+ω²'); void w; }, model: (c) => { const { k, wn, z } = c.props; return +wn > 0 ? { num: [k * wn * wn], den: [1, 2 * z * wn, wn * wn] } : null; },
  label: (c) => `ω ${fmtNum(+c.props.wn, 3)}  ζ ${fmtNum(+c.props.z, 3)}`,
});
sdef('sigtf', {
  name: 'Transfer Function', prefix: 'P', desc: 'Any transfer function: write the coefficients from the highest power of s down, like 1, 3, 2 for s² + 3s + 2.',
  props: [{ key: 'num', label: 'Numerator', type: 'text', def: '1' }, { key: 'den', label: 'Denominator', type: 'text', def: '1, 1, 1' }], bad: 'the numerator and denominator must be numbers with commas between, the denominator’s power at least as high',
  model(c) { const a = readPoly(c.props.num), b = readPoly(c.props.den); return a && b && trimPoly(b)[0] !== 0 && trimPoly(a).length <= trimPoly(b).length ? { num: trimPoly(a), den: trimPoly(b) } : null; },
  face(g, c) { const a = readPoly(c.props.num), b = readPoly(c.props.den); if (a && b) fracText(g, polyText(trimPoly(a)), polyText(trimPoly(b))); else g.text('?', 0, 0, { size: 1.2, weight: 700, color: '#ff3b30' }); },
});
const FILTERS_S = {
  'low-pass': (w, q) => ({ num: [w * w], den: [1, w / q, w * w] }), 'high-pass': (w, q) => ({ num: [1, 0, 0], den: [1, w / q, w * w] }),
  'band-pass': (w, q) => ({ num: [w / q, 0], den: [1, w / q, w * w] }), notch: (w, q) => ({ num: [1, 0, w * w], den: [1, w / q, w * w] }),
};
sdef('sigfilter', {
  name: 'Filter', prefix: 'P', desc: 'A second-order filter: low-pass, high-pass, band-pass or notch. A Q of 0.707 is the flattest (Butterworth).',
  props: [{ key: 'kind', label: 'Kind', type: 'select', options: Object.keys(FILTERS_S), def: 'low-pass' }, { key: 'f', label: 'Frequency', unit: 'Hz', def: 10, min: 1e-9 }, { key: 'q', label: 'Q', def: 0.707, min: 0.01 }],
  model: (c) => (+c.props.f > 0 && +c.props.q > 0 ? (FILTERS_S[c.props.kind] || FILTERS_S['low-pass'])(2 * Math.PI * c.props.f, +c.props.q) : null), label: (c) => fmtSI(+c.props.f, 'Hz'),
  face(g, c) { const k = c.props.kind; g.poly({ 'high-pass': [[-1.4, 0.7], [-0.4, -0.45], [1.4, -0.45]], 'band-pass': [[-1.4, 0.7], [-0.25, -0.5], [0.25, -0.5], [1.4, 0.7]], notch: [[-1.4, -0.45], [-0.35, -0.45], [0, 0.7], [0.35, -0.45], [1.4, -0.45]] }[k] || [[-1.4, -0.45], [0.4, -0.45], [1.4, 0.7]], g.fg); },
});
/* A PID controller: P + I + D in parallel, the derivative smoothed (N), the output limited; while it is at a limit the integral
   stops growing in that direction (otherwise it would take as long again to come back: wind-up). */
sdef('sigpid', {
  name: 'PID Controller', prefix: 'C', desc: 'Drives an error to zero: in proportion to it, to its sum over time and to how fast it changes. Set a gain to 0 to leave that part out.',
  props: [{ key: 'kp', label: 'Kp', def: 2 }, { key: 'ki', label: 'Ki', unit: '1/s', def: 1 }, { key: 'kd', label: 'Kd', unit: 's', def: 0 }, { key: 'N', label: 'Derivative filter', unit: 'rad/s', def: 100, min: 1e-6, when: (p) => +p.kd }, { key: 'lim', label: 'Output limited', type: 'bool', def: false }, { key: 'lo', label: 'Lower limit', def: 0, when: (p) => p.lim }, { key: 'hi', label: 'Upper limit', def: 10, when: (p) => p.lim }],
  face(g, c) { const p = c.props, t = [+p.kp && 'P', +p.ki && 'I', +p.kd && 'D'].filter(Boolean).join('') || '0'; g.text(t, 0, 0.02, { size: 1.15, weight: 700, color: g.fg }); },
  label: (c) => [['Kp', 'kp'], ['Ki', 'ki'], ['Kd', 'kd']].filter(([, k]) => +c.props[k]).map(([a, k]) => `${a} ${fmtNum(+c.props[k], 3)}`).join('  '),
  model(c) { const p = c.props, N = Math.max(+p.N, 1e-6), kp = +p.kp || 0, ki = +p.ki || 0, kd = +p.kd || 0; if (!kd) return ki ? { num: [kp, ki], den: [1, 0] } : { num: [kp], den: [1] }; return ki ? { num: [kp + kd * N, kp * N + ki, ki * N], den: [1, N, 0] } : { num: [kp + kd * N, kp * N], den: [1, N] }; },
  nonlinear: true, init(el) { Object.assign(el.st, { i: 0, d: 0, e: 0, y: 0, fresh: true, sat: 0 }); },
  /** The output for an error e at the end of a step of h: [y, its slope, the integral, the smoothed error, at a limit?]. */
  after(c, st, h, trap, e) {
    const p = c.props, th = trap ? 0.5 : 1, N = Math.max(+p.N, 1e-6), e0 = st.fresh ? e : st.e, ki = +p.ki || 0, kd = +p.kd || 0;
    const gi = th * h * ki, i = st.i + (1 - th) * h * ki * e0 + gi * e;
    // d: the error, smoothed: d' = N·(e − d); the derivative is N·(e − d)
    const q = 1 + th * h * N, dd = st.fresh ? e : (st.d + (1 - th) * h * N * (e0 - st.d) + th * h * N * e) / q, gd = kd ? kd * N * (1 - (st.fresh ? 1 : (th * h * N) / q)) : 0;
    const y = (+p.kp || 0) * e + i + (kd ? kd * N * (e - dd) : 0), g = (+p.kp || 0) + gi + gd;
    if (p.lim) { const lo = Math.min(+p.lo, +p.hi), hi = Math.max(+p.lo, +p.hi); if (y > hi) return [hi, 0, e * ki > 0 ? st.i : i, dd, 1]; if (y < lo) return [lo, 0, e * ki < 0 ? st.i : i, dd, -1]; }
    return [y, g, i, dd, 0];
  },
  stamp(el, S) {
    const p = el.c.props, r = el.vrow, ni = el.n[0], no = el.n[1];
    if (S.mode === 'ac') { setOut(el, S, r, no); return; }
    if (S.mode !== 'tran') { const kp = +p.kp || 0; if (+p.ki) { if (no > 0) { S.M(no - 1, r, 1); S.M(r, no - 1, 1e-9); } else S.M(r, r, 1); if (ni > 0) S.M(r, ni - 1, -1); } else { setOut(el, S, r, no); if (ni > 0) S.M(r, ni - 1, -kp); } return; }
    const e = S.V(ni), [y, g] = this.after(el.c, el.st, S.dt, S.trap, e);
    setOut(el, S, r, no); if (ni > 0) S.M(r, ni - 1, -g); S.R(r, y - g * e);
  },
  accept(el, S) { el.ti ||= [0, 0]; if (S.mode !== 'tran') return; const st = el.st, e = S.V(el.n[0]), [y, , i, d, sat] = this.after(el.c, st, S.dt, S.trap, e); Object.assign(st, { y, i, d, e, sat, fresh: false }); },
  now(el, u) { const p = el.c.props, st = el.st, N = Math.max(+p.N, 1e-6), y = (+p.kp || 0) * u[0] + st.i + (+p.kd ? p.kd * N * (u[0] - st.d) : 0); return p.lim ? clamp(y, +p.lo, +p.hi) : y; },
  more: (el) => [['Integral part', fmtNum(el.st.i)], ...(el.st.sat ? [['Limit', el.st.sat > 0 ? 'at its upper limit' : 'at its lower limit']] : [])], watch: () => [],
});
/* A delay keeps what came in, with the time it came. */
sdef('sigdelay', {
  name: 'Delay', prefix: 'P', desc: 'What comes in goes out unchanged, a set time later: a conveyor, a long pipe, a slow network.', props: [{ key: 'T', label: 'Delay', unit: 's', def: 0.2, min: 0 }],
  label: (c) => fmtSI(+c.props.T, 's'), face(g) { g.text('e', -0.45, 0.2, { size: 1.1, weight: 600, color: g.fg }); g.text('−sT', 0.45, -0.25, { size: 0.65, weight: 600, color: g.fg }); },
  reactive: true, init(el) { el.st.t = []; el.st.v = []; el.st.at = 0; },
  /** What came in at the time s (within what is kept), or null: after it. */
  past(st, s) {
    const n = st.t.length; if (!n) return 0; if (s < st.t[0] - 1e-15) return 0; if (s > st.t[n - 1]) return null;
    let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (st.t[m] <= s) a = m; else b = m; }
    return a === b || st.t[b] === st.t[a] ? st.v[b] : st.v[a] + ((st.v[b] - st.v[a]) * (s - st.t[a])) / (st.t[b] - st.t[a]);
  },
  stamp(el, S) {
    const r = el.vrow, ni = el.n[0], T = Math.max(0, +el.c.props.T || 0), st = el.st; setOut(el, S, r, el.n[1]);
    if (S.mode === 'ac') return; if (S.mode !== 'tran' || !T) { if (ni > 0) S.M(r, ni - 1, -1); return; }
    const s = S.t - T, y = s < 0 ? 0 : this.past(st, s); if (y !== null) { S.R(r, y); return; }
    const n = st.t.length - 1, k = (s - st.t[n]) / (S.t - st.t[n]); if (ni > 0) S.M(r, ni - 1, -k); S.R(r, (1 - k) * st.v[n]);          // (a delay shorter than the step)
  },
  accept(el, S) {
    el.ti ||= [0, 0]; if (S.mode !== 'tran') return; const st = el.st, T = Math.max(0, +el.c.props.T || 0), v = S.V(el.n[0]), n = st.t.length;
    if (n > 2 && st.t[n - 1] - st.t[n - 2] < T / 4000 && S.t - st.t[n - 1] < T / 4000) { st.t[n - 1] = S.t; st.v[n - 1] = v; } else { st.t.push(S.t); st.v.push(v); }
    if (st.t.length > 64 && st.t[32] < S.t - T) { let k = 32; while (k + 1 < st.t.length && st.t[k + 1] < S.t - T) k++; st.t.splice(0, k); st.v.splice(0, k); }
  },
  acAt(el, w, add) { if (el.n[0] > 0 && el.n[1] > 0) { const a = w * Math.max(0, +el.c.props.T || 0); add(el.vrow, el.n[0] - 1, -Math.cos(a), Math.sin(a)); } }, now(el) { const n = el.st.t.length; return n ? this.past(el.st, el.st.t[n - 1] - +el.c.props.T) ?? el.st.v[n - 1] : 0; },
  pade: true,
});

/* ---------- limits and other bends ---------- */
sdef('sigsat', {
  name: 'Saturation', prefix: 'N', desc: 'Passes its input on, but never above or below its limits: what every real actuator does.', props: [{ key: 'lo', label: 'Lower limit', def: -1 }, { key: 'hi', label: 'Upper limit', def: 1 }],
  face(g) { g.line(-1.5, 0, 1.5, 0, g.muted, 0.6); g.line(0, -0.95, 0, 0.95, g.muted, 0.6); g.poly([[-1.4, 0.65], [-0.65, 0.65], [0.65, -0.65], [1.4, -0.65]], g.fg); },
  fn(c, u) { const lo = Math.min(+c.props.lo, +c.props.hi), hi = Math.max(+c.props.lo, +c.props.hi); return u[0] > hi ? [hi, [0]] : u[0] < lo ? [lo, [0]] : [u[0], [1]]; },
});
sdef('sigdead', {
  name: 'Dead Zone', prefix: 'N', desc: 'Nothing comes out until the input is large enough: friction, play in a gear.', props: [{ key: 'w', label: 'Half its width', def: 0.2, min: 0 }],
  face(g) { g.line(-1.5, 0, 1.5, 0, g.muted, 0.6); g.line(0, -0.95, 0, 0.95, g.muted, 0.6); g.poly([[-1.4, 0.8], [-0.5, 0], [0.5, 0], [1.4, -0.8]], g.fg); }, fn(c, u) { const w = Math.abs(+c.props.w); return Math.abs(u[0]) <= w ? [0, [0]] : [u[0] - Math.sign(u[0]) * w, [1]]; },
});
/* (A relay remembers which side it is on; it changes over at the end of a step, so within one it is a constant.) */
sdef('sigrelay', {
  name: 'On-Off Relay', prefix: 'N', desc: 'On above one value, off below another, and in between it stays as it is: a thermostat.', props: [{ key: 'on', label: 'On above', def: 0.1 }, { key: 'off', label: 'Off below', def: -0.1 }, { key: 'y1', label: 'Output when on', def: 1 }, { key: 'y0', label: 'Output when off', def: 0 }],
  face(g) { g.poly([[-1.4, 0.65], [0.45, 0.65], [0.45, -0.65], [1.4, -0.65]], g.fg); g.poly([[-0.45, 0.65], [-0.45, -0.65], [0.45, -0.65]], g.fg); }, start: () => ({ on: false }),
  stamp(el, S) { setOut(el, S, el.vrow, el.n[1]); S.R(el.vrow, S.mode === 'ac' ? 0 : +(el.st.on ? el.c.props.y1 : el.c.props.y0)); }, stepwise: true,
  accept(el, S) { el.ti ||= [0, 0]; const u = S.V(el.n[0]), p = el.c.props; if (u > +p.on) el.st.on = true; else if (u < +p.off) el.st.on = false; }, now: (el) => +(el.st.on ? el.c.props.y1 : el.c.props.y0), more: (el) => [['State', el.st.on ? 'on' : 'off']],
});
sdef('sigquant', {
  name: 'Quantizer', prefix: 'N', desc: 'Rounds to whole steps: what a converter with few bits does.', props: [{ key: 'q', label: 'Step', def: 0.1, min: 1e-12 }],
  face(g) { g.poly([[-1.4, 0.8], [-0.85, 0.8], [-0.85, 0.27], [-0.28, 0.27], [-0.28, -0.27], [0.28, -0.27], [0.28, -0.8], [1.4, -0.8]], g.fg); }, stepwise: true, start: () => ({ y: 0 }),
  stamp(el, S) { const r = el.vrow; setOut(el, S, r, el.n[1]); if (S.mode === 'ac') { if (el.n[0] > 0) S.M(r, el.n[0] - 1, -1); return; } S.R(r, el.st.y); },
  accept(el, S) { el.ti ||= [0, 0]; const q = Math.max(+el.c.props.q, 1e-12); el.st.y = Math.round(S.V(el.n[0]) / q) * q; }, now(el, u) { const q = Math.max(+el.c.props.q, 1e-12); return Math.round(u[0] / q) * q; },
});
sdef('sigrate', {
  name: 'Rate Limiter', prefix: 'N', desc: 'Follows its input, but no faster than a set rate: a valve that takes its time.', props: [{ key: 'up', label: 'Rises at most', unit: '1/s', def: 1, min: 0 }, { key: 'down', label: 'Falls at most', unit: '1/s', def: 1, min: 0 }],
  face(g) { axes(g); g.poly([[-1.2, 0.6], [-0.7, 0.6], [0.5, -0.55], [1.4, -0.55]], g.fg); }, nonlinear: true, reactive: true, start: () => ({ y: 0 }),
  stamp(el, S) { const r = el.vrow, u = S.V(el.n[0]), p = el.c.props, ni = el.n[0]; setOut(el, S, r, el.n[1]); if (S.mode !== 'tran') { if (ni > 0) S.M(r, ni - 1, -1); return; } const hi = el.st.y + Math.abs(p.up) * S.dt, lo = el.st.y - Math.abs(p.down) * S.dt; if (u > hi) S.R(r, hi); else if (u < lo) S.R(r, lo); else if (ni > 0) S.M(r, ni - 1, -1); },
  accept(el, S) { el.ti ||= [0, 0]; if (S.mode === 'tran') el.st.y = S.V(el.n[1]); }, now: (el) => el.st.y,
});
sdef('sigswitch', {
  flows: true,
  name: 'Signal Switch', prefix: 'N', ins: 3, inNames: ['A', 'Select', 'B'], desc: 'Passes A on while Select is at or above the threshold, otherwise B.', props: [{ key: 'th', label: 'Threshold', def: 0.5 }],
  face(g, c, el) { const a = el?.st?.a ?? true; g.circle(-1.1, -0.75, 0.12, g.fg, g.fg); g.circle(-1.1, 0.75, 0.12, g.fg, g.fg); g.circle(1, 0, 0.12, g.fg, g.fg); g.line(1, 0, -1, a ? -0.7 : 0.7, g.fg); }, stepwise: true, start: () => ({ a: false }),
  stamp(el, S) { const r = el.vrow, k = el.n[el.st.a ? 0 : 2]; setOut(el, S, r, el.n[3]); if (k > 0) S.M(r, k - 1, -1); }, accept(el, S) { el.ti ||= [0, 0, 0, 0]; el.st.a = S.V(el.n[1]) >= +el.c.props.th; }, now: (el, u) => (u[1] >= +el.c.props.th ? u[0] : u[2]), more: (el) => [['Passes', el.st.a ? 'A' : 'B']],
});

/* ---------- sampled ---------- */
/** What a signal node is worth at this moment, before the sampled blocks of the moment have been solved: each block asked for its output with
    what its inputs are worth. So blocks that sample together see each other's new values, as programs that run one after another do. */
function freshSignal(net, node, t, seen = new Set()) {
  if (!(node > 0)) return 0;
  const d = net.sigDrive?.get(node);
  if (!d || seen.has(node)) return net.sigV(node);
  seen.add(node);
  const el = d.el, D = el.def;
  if (D.sampled) { D.fire(el, t, seen); return el.st.y; }
  if (!D.now) return net.sigV(node);
  const u = (D.ins || D.terms.slice(0, D.no).map((_, k) => k)).map((k) => freshSignal(net, el.n[k] ?? 0, t, seen));
  seen.delete(node);
  return D.now(el, u, t);
}
const SAMPLED = {
  reactive: true, sampled: true, connect(el, net) { el.net = net; }, init(el) { Object.assign(el.st, { tick: 0, y: 0, u: [], z: [], k: 0 }); },
  next: (el) => el.st.tick,
  stamp(el, S) { setOut(el, S, el.vrow, el.n[1]); if (S.mode === 'ac') return; if (S.mode !== 'tran') { this.atRest(el, S); return; } S.R(el.vrow, el.st.y); },
  atRest(el, S) { if (el.n[0] > 0) S.M(el.vrow, el.n[0] - 1, -1); },
  accept(el) { el.ti ||= [0, 0]; },
};
const periodOf = (c) => Math.max(+c.props.Ts || 0, 1e-9);
sdef('sigzoh', {
  name: 'Sampler (Hold)', prefix: 'Z', desc: 'Looks at its input at regular moments and holds what it saw until the next: how a computer sees the world.', props: [{ key: 'Ts', label: 'Sample time', unit: 's', def: 0.1, min: 1e-9 }], label: (c) => fmtSI(periodOf(c), 's'),
  face(g) { g.poly([[-1.4, 0.7], [-0.9, 0.7], [-0.9, 0.2], [-0.3, 0.2], [-0.3, -0.4], [0.3, -0.4], [0.3, -0.75], [0.85, -0.75], [0.85, -0.3], [1.4, -0.3]], g.fg); }, ...SAMPLED,
  fire(el, t, seen) { const st = el.st, T = periodOf(el.c); if (st.tick > t + 1e-12) return; st.k = Math.round(t / T); st.tick = (st.k + 1) * T; st.y = freshSignal(el.net, el.n[0], t, seen); },
  /** Its hold: (1 − e^(−jωT)) / (jωT). */
  acAt(el, w, add) { if (el.n[0] <= 0 || el.n[1] <= 0) return; const [a, b] = holdAt(w, periodOf(el.c)); add(el.vrow, el.n[0] - 1, -a, -b); },
});
const holdAt = (w, T) => { const x = w * T; return x < 1e-6 ? [1, -x / 2] : [Math.sin(x) / x, (Math.cos(x) - 1) / x]; };
sdef('sigdtf', {
  name: 'Discrete Transfer Function', prefix: 'Z', desc: 'A digital filter or controller: coefficients from the highest power of z down, worked out once every sample time.',
  props: [{ key: 'num', label: 'Numerator', type: 'text', def: '0.2, 0' }, { key: 'den', label: 'Denominator', type: 'text', def: '1, -0.8' }, { key: 'Ts', label: 'Sample time', unit: 's', def: 0.1, min: 1e-9 }], label: (c) => fmtSI(periodOf(c), 's'),
  poly(c) { const a = readPoly(c.props.num), b = readPoly(c.props.den); return a && b && trimPoly(b)[0] !== 0 && trimPoly(a).length <= trimPoly(b).length ? { num: trimPoly(a), den: trimPoly(b) } : null; },
  wrong: (c) => (TYPES.sigdtf.poly(c) ? '' : 'the numerator and denominator must be numbers with commas between, the denominator’s power at least as high'),
  face(g, c) { const m = this.poly(c); if (m) fracText(g, polyText(m.num, 'z'), polyText(m.den, 'z')); else g.text('?', 0, 0, { size: 1.2, weight: 700, color: '#ff3b30' }); }, ...SAMPLED,
  fire(el, t, seen) {
    const st = el.st, T = periodOf(el.c), m = this.poly(el.c); if (st.tick > t + 1e-12) return; st.k = Math.round(t / T); st.tick = (st.k + 1) * T;
    const u = freshSignal(el.net, el.n[0], t, seen); if (!m) return;
    const n = m.den.length - 1, b = [...new Array(n + 1 - m.num.length).fill(0), ...m.num]; st.u.unshift(u); st.u.length = Math.min(st.u.length, n + 1); st.z.length = Math.min(st.z.length, n);
    let y = 0; for (let i = 0; i <= n; i++) y += b[i] * (st.u[i] || 0); for (let i = 1; i <= n; i++) y -= m.den[i] * (st.z[i - 1] || 0); y /= m.den[0]; st.z.unshift(y); st.y = Number.isFinite(y) ? clamp(y, -1e12, 1e12) : 0;
  },
  atRest(el, S) { const m = this.poly(el.c), sum = (p) => p.reduce((a, v) => a + v, 0); if (!m || el.n[1] <= 0) return; const d = sum(m.den), n = sum(m.num), q = Math.max(Math.abs(d), Math.abs(n)) || 1; S.M(el.vrow, el.n[1] - 1, (d || 1e-9) / q - 1); if (el.n[0] > 0) S.M(el.vrow, el.n[0] - 1, -n / q); },
  acAt(el, w, add) { const m = this.poly(el.c); if (!m || el.n[0] <= 0 || el.n[1] <= 0) return; const T = periodOf(el.c), z = [Math.cos(w * T), Math.sin(w * T)], [a, b] = cmul(cdiv(polyAt(m.num, ...z), polyAt(m.den, ...z)), holdAt(w, T)); add(el.vrow, el.n[0] - 1, -a, -b); },
});

/* ---------- to the circuit and back ---------- */
const mixed = { cat: 'Signals', signal: true, mixed: true, label: () => '' };
def('v2s', {
  ...mixed, name: 'Voltage to Signal', prefix: 'X', desc: 'Measures the voltage between its two terminals and gives it as a number. It takes no current.', terms: [[-3, -1], [-3, 1], [3, 0]], termNames: ['+', '−', 'Out'], box: [-3, -1.25, 3, 1.25], labelOff: [0, -1.7], vsrc: 1, no: 2,
  props: [{ key: 'k', label: 'Gain', unit: '1/V', def: 1 }, { key: 'b', label: 'Offset', def: 0 }], sig: () => sigSet([2]), sigOut: () => sigSet([2]), scopes: ['v'],
  draw(g) { g.line(-3, -1, -2, -1, g.tc(0)); g.line(-3, 1, -2, 1, g.tc(1)); g.line(2, 0, 3, 0, sigColor(g)); g.roundRect(-2, -1.25, 4, 2.5, 0.18, g.fg, g.bg); g.text('+', -1.6, -0.95, { size: 0.6 }); g.text('−', -1.6, 0.95, { size: 0.6 }); g.text('V', -0.55, 0, { size: 0.95, weight: 700, color: g.fg }); g.text('→', 0.3, 0, { size: 0.8 }); g.text('x', 1.15, 0, { size: 0.95, weight: 700, color: sigColor(g) }); },
  paths: () => [], stamp(el, S) { const r = el.vrow, k = +el.c.props.k || 0; setOut(el, S, r, el.n[2]); if (el.n[0] > 0) S.M(r, el.n[0] - 1, -k); if (el.n[1] > 0) S.M(r, el.n[1] - 1, k); S.R(r, S.mode === 'ac' ? 0 : +el.c.props.b || 0); },
  accept(el) { el.ti ||= [0, 0, 0]; }, measure: (el, S) => ({ v: S.V(el.n[2]), i: 0 }), readout(el, S) { return [['Voltage', fmtSI(S.V(el.n[0]) - S.V(el.n[1]), 'V')], ['Output', fmtNum(S.V(el.n[2]))]]; },
});
def('i2s', {
  ...mixed, name: 'Current to Signal', prefix: 'X', desc: 'Measures the current through it, from + to −, and gives it as a number. It is a wire to the circuit.', terms: [[-3, -1], [-3, 1], [3, 0]], termNames: ['+', '−', 'Out'], box: [-3, -1.25, 3, 1.25], labelOff: [0, -1.7], vsrc: 2, no: 2,
  props: [{ key: 'k', label: 'Gain', unit: '1/A', def: 1 }, { key: 'b', label: 'Offset', def: 0 }], sig: () => sigSet([2]), sigOut: () => sigSet([2]), scopes: ['v'],
  draw(g) { g.line(-3, -1, -2, -1, g.tc(0)); g.line(-3, 1, -2, 1, g.tc(1)); g.line(2, 0, 3, 0, sigColor(g)); g.roundRect(-2, -1.25, 4, 2.5, 0.18, g.fg, g.bg); g.text('+', -1.6, -0.95, { size: 0.6 }); g.text('−', -1.6, 0.95, { size: 0.6 }); g.text('I', -0.55, 0, { size: 0.95, weight: 700, color: g.fg }); g.text('→', 0.3, 0, { size: 0.8 }); g.text('x', 1.15, 0, { size: 0.95, weight: 700, color: sigColor(g) }); },
  paths: () => [{ pts: [[-3, -1], [-2, -1], [-2, 1], [-3, 1]], k: 0 }], stamp(el, S) { const r = el.vrow; S.VS(r, el.n[0], el.n[1], 0); setOut(el, S, r + 1, el.n[2]); S.M(r + 1, r, -(+el.c.props.k || 0)); S.R(r + 1, S.mode === 'ac' ? 0 : +el.c.props.b || 0); },
  accept(el, S) { const i = S.I(el.vrow); el.ti = [i, -i, 0]; }, measure: (el, S) => ({ v: S.V(el.n[2]), i: el.ti?.[0] || 0 }), readout(el, S) { return [['Current', fmtSI(el.ti?.[0] || 0, 'A')], ['Output', fmtNum(S.V(el.n[2]))]]; },
});
def('s2v', {
  ...mixed, name: 'Signal to Voltage', prefix: 'X', desc: 'A voltage source set by a signal: the way from a controller out into the circuit.', terms: [[-3, 0], [3, -1], [3, 1]], termNames: ['In', '+', '−'], box: [-3, -1.25, 3, 1.25], labelOff: [0, -1.7], vsrc: 1, autoGround: 2,
  props: [{ key: 'k', label: 'Gain', unit: 'V', def: 1 }, { key: 'r', label: 'Output resistance', unit: 'Ω', def: 0, min: 0 }], sig: () => sigSet([0]), sigOut: () => sigSet([]),
  draw(g) { g.line(-3, 0, -2.1, 0, sigColor(g)); g.line(2, -1, 3, -1, g.tc(1)); g.line(2, 1, 3, 1, g.tc(2)); g.roundRect(-2, -1.25, 4, 2.5, 0.18, g.fg, g.bg); sigArrow(g, -2, 0, sigColor(g)); g.text('x', -1.15, 0, { size: 0.95, weight: 700, color: sigColor(g) }); g.text('→', -0.3, 0, { size: 0.8 }); g.text('V', 0.55, 0, { size: 0.95, weight: 700, color: g.fg }); g.text('+', 1.6, -0.95, { size: 0.6 }); g.text('−', 1.6, 0.95, { size: 0.6 }); },
  /* (A conductance on a signal takes nothing from it: its output holds it. It is there for one that nothing drives.) */
  paths: () => [{ pts: [[3, 1], [2, 1], [2, -1], [3, -1]], k: 2 }], stamp(el, S) { const r = el.vrow; S.VS(r, el.n[1], el.n[2], 0); if (el.n[0] > 0) S.M(r, el.n[0] - 1, -(+el.c.props.k || 0)); S.M(r, r, -(+el.c.props.r || 0)); },
  accept(el, S) { const i = S.I(el.vrow); el.ti = [0, i, -i]; }, measure: (el, S) => ({ v: S.V(el.n[1]) - S.V(el.n[2]), i: el.ti ? -el.ti[1] : 0 }), readout(el, S) { const m = this.measure(el, S); return [['Input', fmtNum(S.V(el.n[0]))], ['Voltage', fmtSI(m.v, 'V')], ['Current out', fmtSI(m.i, 'A')]]; },
});
def('s2i', {
  ...mixed, name: 'Signal to Current', prefix: 'X', desc: 'A current source set by a signal: it flows out of + and back into −.', terms: [[-3, 0], [3, -1], [3, 1]], termNames: ['In', '+', '−'], box: [-3, -1.25, 3, 1.25], labelOff: [0, -1.7],
  props: [{ key: 'k', label: 'Gain', unit: 'A', def: 1 }], sig: () => sigSet([0]), sigOut: () => sigSet([]),
  draw(g) { g.line(-3, 0, -2.1, 0, sigColor(g)); g.line(2, -1, 3, -1, g.tc(1)); g.line(2, 1, 3, 1, g.tc(2)); g.roundRect(-2, -1.25, 4, 2.5, 0.18, g.fg, g.bg); sigArrow(g, -2, 0, sigColor(g)); g.text('x', -1.15, 0, { size: 0.95, weight: 700, color: sigColor(g) }); g.text('→', -0.3, 0, { size: 0.8 }); g.text('I', 0.55, 0, { size: 0.95, weight: 700, color: g.fg }); g.text('+', 1.6, -0.95, { size: 0.6 }); g.text('−', 1.6, 0.95, { size: 0.6 }); },
  paths: () => [{ pts: [[3, 1], [2, 1], [2, -1], [3, -1]], k: 2 }], stamp(el, S) { S.G(el.n[0], 0, Math.max(1, Math.abs(+el.c.props.k || 0))); S.VCCS(el.n[2], el.n[1], el.n[0], 0, +el.c.props.k || 0); }, accept(el, S) { const i = (+el.c.props.k || 0) * S.V(el.n[0]); el.ti = [0, -i, i]; },
  measure: (el, S) => ({ v: S.V(el.n[1]) - S.V(el.n[2]), i: el.ti?.[2] || 0 }), readout(el, S) { const m = this.measure(el, S); return [['Input', fmtNum(S.V(el.n[0]))], ['Voltage', fmtSI(m.v, 'V')], ['Current out', fmtSI(m.i, 'A')]]; },
});
/* A DC motor whose speed, angle and load torque are signals. Its three equations are solved with the circuit (rows: the current, and what sets
   the speed's and the angle's nodes), so a loop round it has no delay in it:  v = R·i + L·i' + k·ω,  J·ω' = k·i − b·ω − T,  θ' = ω. */
def('encmotor', {
  ...mixed, name: 'Motor with Encoder', prefix: 'M', desc: 'A DC motor that gives its speed (rad/s) and its angle (rad) as signals, and takes a load torque (N·m) as one.', terms: [[-4, -1], [-4, 1], [0, 3], [4, -1], [4, 1]], termNames: ['+', '−', 'Load torque', 'Speed', 'Angle'], box: [-4, -2, 4, 3], labelOff: [0, -2.45], vsrc: 3, no: 3, reactive: true,
  props: [{ key: 'r', label: 'Winding resistance', unit: 'Ω', def: 1, min: 1e-6 }, { key: 'l', label: 'Winding inductance', unit: 'H', def: 5e-4, min: 1e-12 }, { key: 'k', label: 'Motor constant', unit: 'V·s/rad', def: 0.05, min: 0 }, { key: 'j', label: 'Rotor inertia', unit: 'kg·m²', def: 1e-4, min: 1e-15 }, { key: 'b', label: 'Friction', unit: 'N·m·s', def: 1e-4, min: 0 }],
  sig: () => sigSet([2, 3, 4]), sigOut: () => sigSet([3, 4]), scopes: ['v', 'i'], label: (c, el) => (el?.st ? `${Math.round(((el.st.w || 0) * 30) / Math.PI)} rpm` : ''), liveLabel: true,
  draw(g, c, el) {
    const s = sigColor(g); g.line(-4, -1, -2.6, -1, g.tc(0)); g.line(-4, 1, -2.6, 1, g.tc(1)); g.line(0, 3, 0, 2.1, s); sigArrow(g, 0, 2, s, 0, -1); g.line(2.6, -1, 4, -1, s); g.line(2.6, 1, 4, 1, s);
    g.roundRect(-2.6, -2, 5.2, 4, 0.3, g.fg, g.bg); g.circle(-0.7, 0, 1.25, g.fg, g.bg); g.text('M', -0.7, 0, { size: 0.95, weight: 700, color: g.fg }); const a = -(el?.st?.th || 0); g.circle(-0.7 + 0.98 * Math.cos(a), 0.98 * Math.sin(a), 0.12, g.fg, g.fg);
    g.text('+', -2.2, -1, { size: 0.6 }); g.text('−', -2.2, 1, { size: 0.6 }); g.text('ω', 1.9, -1, { size: 0.8, weight: 600, color: s }); g.text('θ', 1.9, 1, { size: 0.8, weight: 600, color: s }); g.text('T', 0.45, 1.6, { size: 0.6, color: s });
  },
  paths: () => [{ pts: [[-4, -1], [-2.6, -1]], k: 0 }, { pts: [[-4, 1], [-2.6, 1]], k: 1 }], init(el) { Object.assign(el.st, { i: 0, w: 0, th: 0, di: 0, dw: 0, fresh: true }); },
  stamp(el, S) {
    const p = el.c.props, [a, b, nT, nw, nt] = el.n, r = el.vrow, st = el.st, R = +p.r, L = +p.l, k = +p.k, J = +p.j, B = +p.b, M = (i, j, v) => { if (j > 0) S.M(i, j - 1, v); };
    if (a > 0) S.M(a - 1, r, 1); if (b > 0) S.M(b - 1, r, -1);                    // (row r: the current, out of node a into b)
    M(r, a, 1); M(r, b, -1);
    // The speed and the angle are unknowns of their own when nothing is wired to them.
    const wi = nw > 0 ? nw - 1 : r + 1, ti = nt > 0 ? nt - 1 : r + 2; if (nw > 0) S.M(nw - 1, r + 1, 1); if (nt > 0) S.M(nt - 1, r + 2, 1);
    if (S.mode === 'tran') {
      const h = S.dt, tr = S.trap && !st.fresh, q = tr ? 2 / h : 1 / h;            // x' = q·(x1 − x0) − (tr ? x0' : 0)
      S.M(r, r, -(R + L * q)); S.M(r, wi, -k); S.R(r, -L * (q * st.i + (tr ? st.di : 0)));
      S.M(r + 1, wi, J * q + B); S.M(r + 1, r, -k); M(r + 1, nT, 1); S.R(r + 1, J * (q * st.w + (tr ? st.dw : 0)));
      S.M(r + 2, ti, q); S.M(r + 2, wi, -1); S.R(r + 2, q * st.th + (tr ? st.w : 0));
      return;
    }
    S.M(r, r, -R); S.M(r, wi, -k); S.M(r + 1, wi, B || 1e-12); S.M(r + 1, r, -k); M(r + 1, nT, 1); S.M(r + 2, ti, 1e-9); S.M(r + 2, wi, -1);        // (at rest; the angle of a turning motor has none)
  },
  acStamp(el, c) { const p = el.c.props, r = el.vrow, wi = el.n[3] > 0 ? el.n[3] - 1 : r + 1, ti = el.n[4] > 0 ? el.n[4] - 1 : r + 2; c.M(r, r, -p.l); c.M(r + 1, wi, +p.j); c.M(r + 2, ti, 1); },
  accept(el, S) {
    const st = el.st, r = el.vrow, i = S.I(r), w = el.n[3] > 0 ? S.V(el.n[3]) : S.I(r + 1), th = el.n[4] > 0 ? S.V(el.n[4]) : S.I(r + 2); el.ti = [i, -i, 0, 0, 0]; if (S.mode !== 'tran') { st.w = w; return; }
    const h = S.dt, tr = S.trap && !st.fresh, d = (a, b, da) => (tr ? (2 * (a - b)) / h - da : (a - b) / h); Object.assign(st, { di: d(i, st.i, st.di), dw: d(w, st.w, st.dw), i, w, th, fresh: false });
  },
  watch: () => [(el, S) => S.I(el.vrow), (el, S) => (el.n[3] > 0 ? S.V(el.n[3]) : S.I(el.vrow + 1))],
  measure: (el, S) => ({ v: (S.I ? (el.n[3] > 0 ? S.V(el.n[3]) : S.I(el.vrow + 1)) : el.st?.w) || 0, i: el.ti?.[0] || 0 }), readout(el, S) { const m = this.measure(el, S), w = m.v; return [['Voltage', fmtSI(S.V(el.n[0]) - S.V(el.n[1]), 'V')], ['Current', fmtSI(m.i, 'A')], ['Speed', `${fmtNum(w)} rad/s`], ['Speed', `${Math.round((w * 30) / Math.PI)} rpm`], ['Angle', `${fmtNum(el.st?.th || 0)} rad`], ['Torque', fmtSI(+el.c.props.k * m.i, 'N·m')]]; },
});
def('sigmeter', {
  ...mixed, name: 'Signal Display', prefix: 'Y', desc: 'Shows a signal’s number.', terms: [[-3, 0]], termNames: ['In'], box: [-3, -1, 2.6, 1], labelOff: [0, -1.45], props: [{ key: 'unit', label: 'Unit', type: 'text', def: '' }], sig: () => sigSet([0]), sigOut: () => sigSet([]), scopes: ['v'],
  draw(g, c, el, S) { g.line(-3, 0, -2.3, 0, sigColor(g)); g.roundRect(-2.2, -1, 4.8, 2, 0.25, g.fg, g.bg); sigArrow(g, -2.2, 0, sigColor(g)); fitText(g, el && S ? `${fmtNum(S.V(el.n[0]))}${c.props.unit ? ' ' + c.props.unit : ''}` : '0.00', 0.2, 0, 4, 0.95, { color: sigColor(g) }); },
  paths: () => [], accept(el) { el.ti ||= [0]; }, measure: (el, S) => ({ v: S.V(el.n[0]), i: 0 }), readout: (el, S) => [['Value', fmtNum(S.V(el.n[0])) + (el.c.props.unit ? ' ' + el.c.props.unit : '')]],
});

/* ---------- what the netlist and the board need to know ---------- */
/** Which of a part's terminals are signals (null: none). */
const signalPins = (c) => TYPES[c.type]?.sig?.(c) || null;
/** After the netlist is made (js/sim.js): marks the signal nets, notes who drives each, and finds the mistakes: signals and electricity joined, or two
    outputs on one wire. Labels and sheet pins take no side. */
function checkSignals(net) {
  net.sigDrive = new Map(); net.sigV = (n) => (net.sim ? net.sim.V(n) : 0);
  if (!net.elements.some((e) => e.def.sig)) return;
  const roots = new Map(), of = (p) => { const k = p.root; let r = roots.get(k); if (!r) roots.set(k, r = { s: [], e: [], d: [] }); return r; };
  for (const el of net.elements) {
    if (el.type === 'netlabel' || el.type === 'sheetpin' || el.def.hasSheet || el.def.anyWidth || el.def.annotation || (el.def.expand && !el.internal)) continue;
    const S = el.def.sig?.(el.c), O = el.def.sigOut?.(el.c);
    el.pts.forEach((p, k) => { const r = of(p); if (S?.has(k)) { r.s.push([el, k]); if (O.has(k)) { r.d.push([el, k]); if (p.node > 0) net.sigDrive.set(p.node, { el, k }); } } else r.e.push([el, k]); });
  }
  const place = ([el, k]) => ({ scope: el.scope, id: el.c.id, x: el.pts[k].x, y: el.pts[k].y });
  for (const p of net.list) if (roots.get(p.root)?.s.length) p.sig = true;
  for (const r of roots.values()) {
    if (!r.s.length) continue;
    if (r.e.length) net.widthErrors.push({ kind: 'signal', places: [r.e[0], r.s[0]].map(place) });
    if (r.d.length > 1) net.widthErrors.push({ kind: 'driven', name: r.d.map(([el]) => el.c.name || el.def.name).join(', '), places: r.d.map(place) });
  }
}
