'use strict';
// Analyses besides running the circuit in time, as circuit simulators such as TINA offer them. The
// play button's menu picks one; it is remembered, and the play button becomes that analysis's own.
//   Time domain       the circuit running (the simulation as it always was).
//   DC operating point every voltage and current at rest: capacitors open, inductors shorted, sources
//                     at their DC value (a function generator at its offset).
//   DC sweep          the probes while one source's value goes from a start to a stop (a transfer
//                     characteristic: an amplifier's, a diode's curve…).
//   AC sweep          the probes' gain and phase over frequency (a Bode plot), small-signal, around
//                     the operating point: every function generator and waveform-generator output is
//                     a 1 V source (an AC current source, 1 A), so the gain is the transfer from it.
//   Parameter sweep, Monte Carlo: these again and again, with other values (js/sweep.js).
//   AC phasors        amplitude and phase of every voltage and current at one frequency, each generator
//                     at its own amplitude and phase; and each two-ended part's complex impedance.
// The operating point and the phasors are shown on the circuit itself (drawResults), with their figures
// in a table; the sweeps are plots, of the probes: the oscilloscope's traces (a part's or a wire's
// voltage, or current).
//
// Each analysis builds its own netlist and simulator from the circuit as it is, so the running
// simulation is never disturbed. The AC sweep linearises the circuit once at its operating point
// (Newton's Jacobian: every part as it stamps itself, reactive parts left out), then adds the
// capacitors' jωC and the inductors' and transformers' 1/(jω)·L⁻¹ (their acStamp) at each frequency,
// and solves the complex system as a real one of twice the size. The points a decade are the least there are: more are
// put in wherever the curves bend (refine), so that a sharp resonance shows its whole height, and its −3 dB points are right.

const ANALYSES = [
  { v: 'tran', label: 'Time domain', sub: 'Transient: the circuit running in time' },
  { v: 'op', label: 'DC operating point', sub: 'Every voltage and current at rest' },
  { v: 'dc', label: 'DC sweep', sub: 'The probes while a source’s value is swept' },
  { v: 'phasor', label: 'AC phasors', sub: 'Amplitude and phase at one frequency' },
  { v: 'ac', label: 'AC sweep', sub: 'Gain and phase over frequency (Bode plot)' },
];
const ANALYSIS_ICONS = {
  tran: '<svg viewBox="0 0 24 24"><path d="M7 5v14l11-7z" fill="currentColor" stroke="none"/></svg>',
  op: '<svg viewBox="0 0 24 24"><path d="M4 9h16M4 15h16"/><path d="M8 5v4M16 15v4"/></svg>',
  dc: '<svg viewBox="0 0 24 24"><path d="M4 20h16M4 20V4"/><path d="M6 18c4 0 5-1 7-5s3-6 7-6"/></svg>',
  ac: '<svg viewBox="0 0 24 24"><path d="M4 4v16h16"/><path d="M6 7h6c3 0 4 3 7 9"/></svg>',
};
ANALYSIS_ICONS.phasor = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 12l5-5M13.6 6.8H17v3.4M12 12H7.5"/></svg>';
const ANALOG = new Set(['Basics', 'Sources', 'Switches', 'Semiconductors', 'Outputs', 'Mixed-signal', 'Three-phase']);      // (parts whose currents are shown)
const ON_BOARD = (mode) => mode === 'op' || mode === 'phasor';      // (its results are shown on the circuit)
const ROUGH = 'In places the curves change faster than the sweep could follow: sweep a narrower range for exact values there.';
const SWEEP_KEYS = { dc: 'v', rail: 'v', isrc: 'i', ac: 'offset', iac: 'offset' };
const IS_CURRENT = (e) => e.type === 'isrc' || e.type === 'iac';

const Analysis = {
  /** A simulator of its own over the circuit as it is now. */
  make(app) {
    const net = buildNetlist(app.root), sim = new Simulator();
    sim.dt = 1; sim.trap = false;
    sim.setNetlist(net);
    sim.S.mode = 'dc'; sim.S.acx = 0;
    return sim;
  },
  /** The operating point: Newton, repeated until it settles. */
  settle(sim) {
    let k = 0;
    for (; k < 60; k++) {
      if (!sim.step()) return { ok: false, error: sim.error };
      if (sim.converged && k >= 2) return { ok: true };
    }
    return { ok: false, error: 'The operating point didn’t settle: the circuit may have no stable resting state (an oscillator, a latch on its edge).' };
  },
  /** The probes (the oscilloscope's traces) and how to read each from a solution. */
  probes(app) {
    return app.scope.traces.map((t) => ({ id: t.id, kind: t.kind, color: t.color, label: app.scope.labelOf(t) }));
  },
  read(sim, pr) {
    if (pr.id.startsWith('w:')) {
      const e = sim.net.edges.find((q) => 'w:' + q.scope + q.w.id === pr.id);
      if (!e) return NaN;
      if (pr.kind === 'v') return sim.V(e.a.node);
      sim.wireCurrents();
      return e.a.x === e.w.x1 && e.a.y === e.w.y1 ? e.I : -e.I;
    }
    const el = sim.net.elements.find((q) => q.id === pr.id);
    if (!el || !el.def.measure) return NaN;
    const m = el.def.measure(el, sim);
    return pr.kind === 'v' ? m.v : m.i;
  },

  op(app) {
    const sim = this.make(app), r = this.settle(sim);
    if (!r.ok) return { error: r.error };
    const parts = [];
    for (const el of sim.net.elements) {
      if (el.internal || !el.def.readout || el.def.annotation || el.type === 'ground' || el.type === 'netlabel') continue;
      let rows = [];
      try { rows = el.def.readout(el, sim); } catch { rows = []; }
      if (!rows.length) continue;
      const path = el.scope ? sheetPathName(app, el.scope) : '';
      parts.push({ name: (el.c.name || el.def.name) + (path ? `  ·  ${path}` : ''), type: el.type, rows });
    }
    const probes = this.probes(app).map((p) => ({ ...p, value: this.read(sim, p) }));
    return { parts, probes };
  },

  /** Sources that can be swept (by element id). */
  sources(app) {
    return (app.net?.elements || []).filter((e) => !e.internal && SWEEP_KEYS[e.type]).map((e) => ({ id: e.id, label: `${e.c.name || e.def.name} (${e.def.name})`, key: SWEEP_KEYS[e.type], unit: IS_CURRENT(e) ? 'A' : 'V', type: e.type, value: e.c.props[SWEEP_KEYS[e.type]] }));
  },
  dc(app, cfg) {
    const srcs = this.sources(app);
    const src = srcs.find((s) => s.id === cfg.src) || srcs[0];
    if (!src) return { error: 'There is no source to sweep: put down a DC voltage, a current source, a voltage rail or a function generator.' };
    const probes = this.probes(app);
    if (!probes.length) return { error: 'No probes yet. Select a part or a wire and choose Scope voltage (or Scope current): those are what the sweep plots.', src };
    const sim = this.make(app), el = sim.net.elements.find((e) => e.id === src.id), c = el.c;
    const before = c.props[src.key], N = clamp(Math.round(num(cfg.n, 101)), 2, 2001);
    const a = num(cfg.start, 0), b = num(cfg.stop, 10), xs = [], ys = probes.map(() => []);
    let bad = 0;
    try {
      for (let i = 0; i < N; i++) {
        const x = a + ((b - a) * i) / (N - 1);
        c.props[src.key] = x;
        const r = this.settle(sim);
        if (!r.ok) { bad++; if (r.error && !sim.converged && sim.error) return { error: r.error }; }
        xs.push(x);
        probes.forEach((p, k) => ys[k].push(this.read(sim, p)));
      }
    } finally { c.props[src.key] = before; }
    return { src, xs, series: probes.map((p, k) => ({ ...p, y: ys[k] })), bad };
  },

  /** The circuit made linear at its operating point: A0, and what is proportional to ω (Cm: capacitors)
      and to 1/ω (Lm: inductors, transformers). stampAll(acx, only) → the right-hand side with the AC
      sources at acx, of all parts or of one alone (its own matrix is then in sim.A). */
  linear(sim) {
    const S = sim.S, n = sim.size, A = sim.A, b = sim.b, net = sim.net;
    const stampAll = (acx, only = null) => {
      A.fill(0); b.fill(0);
      if (!only) for (let i = 0; i < sim.nodeRows; i++) A[i * n + i] = sim.leak[i];
      S.mode = 'ac'; S.acx = acx; S.iter = 1; S.x = sim.x; S.limited = false;
      for (const el of only ? [only] : net.elements) el.def.stamp?.(el, S);
      return Float64Array.from(b);
    };
    stampAll(0);
    const A0 = Float64Array.from(A);
    const stamper = (M) => ({
      M(i, j, g) { if (i >= 0 && j >= 0) M[i * n + j] += g; },
      G(a, c, g) { if (a > 0) M[(a - 1) * n + a - 1] += g; if (c > 0) M[(c - 1) * n + c - 1] += g; if (a > 0 && c > 0) { M[(a - 1) * n + c - 1] -= g; M[(c - 1) * n + a - 1] -= g; } },
      VCCS(a, bb, c, d, g) { const m = (i, j, v) => { if (i > 0 && j > 0) M[(i - 1) * n + j - 1] += v; }; m(a, c, g); m(a, d, -g); m(bb, c, -g); m(bb, d, g); },
    });
    const reactive = (only = null) => {
      const Cm = new Float64Array(n * n), Lm = new Float64Array(n * n), sc = stamper(Cm), sl = stamper(Lm);
      for (const el of only ? [only] : net.elements) el.def.acStamp?.(el, sc, sl);
      return { Cm, Lm };
    };
    /* What is neither: the parts that say themselves what they add at a frequency (acAt: js/signals.js), as [row, column, real, imaginary]. */
    const own = net.elements.filter((el) => el.def.acAt), at = (w) => { const X = []; for (const el of own) el.def.acAt(el, w, (i, j, re, im) => X.push([i, j, re, im])); return X; };
    return { n, A0, stampAll, reactive, at, ...reactive() };
  },
  /** Solve (A0 + jωC − j/ω·L)·x = er + j·ei, as a real system of twice the size: [real parts…, imaginary…], or null. */
  solveAt(n, A0, Cm, Lm, w, er, ei, X = []) {
    const N2 = 2 * n, M2 = new Float64Array(N2 * N2), rhs = new Float64Array(N2);
    const fill = () => {
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const ar = A0[i * n + j], ai = w * Cm[i * n + j] - Lm[i * n + j] / w;
        M2[i * N2 + j] = ar; M2[i * N2 + j + n] = -ai; M2[(i + n) * N2 + j] = ai; M2[(i + n) * N2 + j + n] = ar;
      }
      for (const [i, j, re, im] of X) { M2[i * N2 + j] += re; M2[i * N2 + j + n] -= im; M2[(i + n) * N2 + j] += im; M2[(i + n) * N2 + j + n] += re; }
      for (let i = 0; i < n; i++) { rhs[i] = er[i]; rhs[i + n] = ei[i]; }
    };
    fill();
    if (solve(M2, rhs, N2)) return rhs;
    // (where only its numbers are too small, as in a crystal at its resonance: with each unknown in a unit of its own)
    M2.fill(0); fill();
    const s = new Float64Array(N2);
    for (let i = 0; i < n; i++) { let m = 0; for (let j = 0; j < N2; j++) m = Math.max(m, Math.abs(M2[i * N2 + j])); s[i] = s[i + n] = m > 0 ? 1 / Math.sqrt(m) : 1; }
    for (let i = 0; i < N2; i++) { rhs[i] *= s[i]; for (let j = 0; j < N2; j++) M2[i * N2 + j] *= s[i] * s[j]; }
    if (!solve(M2, rhs, N2)) return null;
    for (let i = 0; i < N2; i++) rhs[i] *= s[i];
    return rhs;
  },

  /* ---------- results shown on the circuit ----------
     { mode, sim, net, volts(node) → value, amps(el, k) → value or null }, a value being [real, imaginary]
     (at DC, the second is 0). amps: the current into the part at its k-th terminal. */
  board(app, mode, freq) {
    const sim = this.make(app), r = this.settle(sim), res = { mode, sim, net: sim.net, by: new Map(sim.net.elements.map((e) => [e.id, e])) };
    if (!r.ok) return { mode, error: r.error };
    if (mode === 'op') {
      res.volts = (k) => [sim.V(k), 0];
      res.amps = (el, k) => (Number.isFinite(el.ti?.[k]) ? [el.ti[k], 0] : null);
      return res;
    }
    const gens = sim.net.elements.filter((e) => e.def.acSource || e.def.phasors);
    if (!gens.length) return { mode, error: 'There is no AC source: put down a function generator or a waveform generator.' };
    const own = gens.map((e) => (e.type === 'ac' || e.type === 'iac' ? +e.c.props.f : e.type === 'awg' ? num(e.c.props.f1, 1000) : e.def.freq?.(e) || 0)).find((f) => f > 0) || 1000;
    const f = res.f = freq > 0 ? freq : own, w = 2 * Math.PI * f, S = sim.S;
    const L = this.linear(sim), { n } = L, er = new Float64Array(n), ei = new Float64Array(n), exOf = new Map();
    for (const el of gens) {                                        // each generator, at its own amplitude and phase
      const p = el.c.props, r1 = new Float64Array(n), i1 = new Float64Array(n);
      if (el.def.phasors) { el.def.inject(el, w, (i, re, im) => { r1[i] += re; i1[i] += im; }); exOf.set(el, [r1, i1]); for (let i = 0; i < n; i++) { er[i] += r1[i]; ei[i] += i1[i]; } continue; }      // (one that knows its own phasors: js/power.js)
      const outs = el.type === 'awg' ? [1, 2].map((k) => ({ ch: k, amp: p[`out${k}`] && p[`w${k}`] !== 'dc' ? (num(p[`a${k}`], 2) / 2) * (p[`ld${k}`] === '50' && num(p[`z${k}`], 50) === 50 ? 2 : 1) : 0, ph: num(p[`ph${k}`], 0) })) : [{ amp: +p.amp || 0, ph: +p.phase || 0 }];
      const b0 = L.stampAll(0, el);
      for (const o of outs) {
        S.ach = o.ch;
        const b1 = L.stampAll(1, el), a = (o.ph * Math.PI) / 180;
        for (let i = 0; i < n; i++) { const d = (b1[i] - b0[i]) * o.amp; r1[i] += d * Math.cos(a); i1[i] += d * Math.sin(a); }
      }
      S.ach = undefined;
      exOf.set(el, [r1, i1]);
      for (let i = 0; i < n; i++) { er[i] += r1[i]; ei[i] += i1[i]; }
    }
    const x = this.solveAt(n, L.A0, L.Cm, L.Lm, w, er, ei, L.at(w));
    if (!x) { S.mode = 'dc'; S.acx = 0; return { mode, error: 'The circuit can’t be solved at this frequency.' }; }
    res.volts = (k) => (k > 0 ? [x[k - 1], x[n + k - 1]] : [0, 0]);
    res.maths = { n, w, A0: L.A0, Cm: L.Cm, Lm: L.Lm, X: L.at(w), er, ei, x };      // (what was solved, to be looked at: js/maths.js)
    // What flows into a part: what it alone adds to its nodes' equations.
    for (const el of sim.net.elements) {
      if (el.internal || !el.n || !el.def.stamp || !ANALOG.has(el.def.cat)) continue;
      const ks = el.n.map((q, k) => k).filter((k) => el.n[k] > 0 && el.n.filter((q) => q === el.n[k]).length === 1);
      if (!ks.length) continue;
      L.stampAll(0, el);
      const own = []; el.def.acAt?.(el, w, (i, j, re, im) => own.push([i, j, re, im]));
      const { Cm, Lm } = L.reactive(el), ex = exOf.get(el), out = el.n.map(() => null);
      for (const k of ks) {
        const i = el.n[k] - 1;
        let a = 0, c = 0;
        for (let j = 0; j < n; j++) {
          const gr = sim.A[i * n + j], gi = w * Cm[i * n + j] - Lm[i * n + j] / w;
          if (gr || gi) { a += gr * x[j] - gi * x[n + j]; c += gr * x[n + j] + gi * x[j]; }
        }
        for (const [q, j, re, im] of own) if (q === i) { a += re * x[j] - im * x[n + j]; c += re * x[n + j] + im * x[j]; }
        out[k] = [a - (ex ? ex[0][i] : 0), c - (ex ? ex[1][i] : 0)];
      }
      if (out.length === 2 && el.n[0] !== el.n[1]) { if (!out[0]) out[0] = out[1].map((v) => -v); if (!out[1]) out[1] = out[0].map((v) => -v); }
      else if (el.def.cat === 'Semiconductors') {                  // (a grounded end: what the others bring)
        const nil = out.map((z, k) => k).filter((k) => !out[k]);
        if (nil.length === 1 && el.type !== 'opamp') out[nil[0]] = out.reduce((s, z) => (z ? [s[0] - z[0], s[1] - z[1]] : s), [0, 0]);
      }
      el.ph = out;
    }
    S.mode = 'dc'; S.acx = 0;
    res.amps = (el, k) => el.ph?.[k] || null;
    res.gens = gens.length;
    return res;
  },

  ac(app, cfg) {
    const probes = this.probes(app).filter((p) => p.kind === 'v');
    const sim = this.make(app), r = this.settle(sim);
    if (!r.ok) return { error: r.error };
    const net = sim.net;
    if (!net.elements.some((e) => e.def.acSource)) return { error: 'There is no AC source: put down a function generator or a waveform generator. Each one is a 1 V source for this sweep.' };
    if (!probes.length) return { error: 'No voltage probes yet. Select a part or a wire and choose Scope voltage: those are what the sweep plots.' };
    const { n, A0, Cm, Lm, stampAll, at } = this.linear(sim), b0 = stampAll(0);
    const ex = stampAll(1).map((v, i) => v - b0[i]);
    sim.S.mode = 'dc'; sim.S.acx = 0;
    const f0 = Math.max(1e-3, num(cfg.f0, 10)), f1 = Math.max(f0 * 1.001, num(cfg.f1, 1e6)), ppd = clamp(Math.round(num(cfg.ppd, 20)), 2, 200);
    const N = Math.min(4000, Math.max(2, Math.round(Math.log10(f1 / f0) * ppd) + 1));
    const none = new Float64Array(n);
    const els = new Map(net.elements.map((e) => [e.id, e]));
    /* A probe's voltage in a solution. */
    const reading = (p, S) => {
      if (p.id.startsWith('w:')) { const e = net.edges.find((x) => 'w:' + x.scope + x.w.id === p.id); return e ? S.V(e.a.node) : NaN; }
      const el = els.get(p.id);
      try { return el?.def.measure ? el.def.measure(el, S).v : NaN; } catch { return NaN; }
    };
    /* One frequency (u: its natural logarithm): the gain and the phase of each probe there. */
    const point = (u, f = Math.exp(u)) => {
      const w = 2 * Math.PI * f, mag = [], ph = [], rhs = this.solveAt(n, A0, Cm, Lm, w, ex, none, at(w));
      if (!rhs) { probes.forEach(() => { mag.push(NaN); ph.push(NaN); }); return { u, f, mag, ph }; }
      const Sr = { V: (k) => (k > 0 ? rhs[k - 1] : 0), I: (r) => rhs[r] }, Si = { V: (k) => (k > 0 ? rhs[n + k - 1] : 0), I: (r) => rhs[n + r] };
      probes.forEach((p, k) => {
        const re = reading(p, Sr), im = reading(p, Si);
        const a = Math.hypot(re, im), nil = !(a > 1e-10);          // (below −200 dB: nothing of the source gets there)
        mag.push(nil ? NaN : 20 * Math.log10(a));
        ph.push(nil ? NaN : (Math.atan2(im, re) * 180) / Math.PI);
      });
      return { u, f, mag, ph };
    };
    const grid = [];
    for (let q = 0; q < N; q++) { const f = f0 * Math.pow(f1 / f0, q / (N - 1)); grid.push(point(Math.log(f), f)); }
    const most = clamp(Math.round(3e9 / ((2 * n) ** 3 / 3 + 1e4)), 200, cfg.most || 2000);       // (of a big circuit, each point takes long)
    const { pts, rough } = this.refine(grid, point, this.resonances(sim, f1), most);
    const freqs = pts.map((p) => p.f), mags = probes.map((_, k) => pts.map((p) => p.mag[k])), phs = probes.map((_, k) => pts.map((p) => p.ph[k]));
    // phase: unwrapped along the frequencies
    for (const ph of phs) for (let i = 1; i < ph.length; i++) { if (!Number.isFinite(ph[i]) || !Number.isFinite(ph[i - 1])) continue; while (ph[i] - ph[i - 1] > 180) ph[i] -= 360; while (ph[i] - ph[i - 1] < -180) ph[i] += 360; }
    const skipped = this.probes(app).length - probes.length;
    const lines = cfg.lines ? this.straight(sim, ex, probes.map((p) => (S) => reading(p, S)), freqs, mags, phs) : null;
    const silent = probes.filter((p, k) => mags[k].every((v) => !Number.isFinite(v))).map((p) => p.label);
    return { freqs, series: probes.map((p, k) => ({ ...p, mag: mags[k], ph: phs[k], ...(lines && { lines: lines[k] }) })), skipped, silent, rough };
  },
  /** The straight lines of the Bode plot (BodeLines, js/control.js) of each probe, or null for one that has none. read: what each reads from a solution. */
  straight(sim, ex, read, freqs, mags, phs) {
    let E = null, full = null;
    try { E = Control.equations(sim); full = E; if (E.rough) E = Control.equations(sim, true); } catch { return read.map(() => null); }
    const n = E.n, b = new Array(E.size).fill(0); ex.forEach((v, i) => { b[i] = v; });
    return read.map((get, k) => {
      try {
        // (what it reads is a sum of the unknowns: how much of each)
        const see = (j) => get({ V: (q) => (q > 0 && q - 1 === j ? 1 : 0), I: (r) => (r === j ? 1 : 0) }), none = see(-1), c = new Array(E.size).fill(0); for (let j = 0; j < n; j++) c[j] = see(j) - none;
        return BodeLines.make({ M: E.M, N: E.N, b, c, d: 0 }, freqs.map((f) => 2 * Math.PI * f), mags[k], phs[k], full.rough);
      } catch (e) { console.error(e); return null; }
    });
  },
  /** Where the circuit rings by itself, from its poles (js/control.js): [{ u: the logarithm of the frequency, d: half the width of the resonance, in it }]. */
  resonances(sim, f1) {
    try {
      const E = Control.equations(sim);
      return this.ringing(Control.modes(E.M, E.N, 2 * Math.PI * f1) || []).map((q) => ({ ...q, u: q.u - Math.log(2 * Math.PI) }));
    } catch { return []; }                                         // (they only help to find what falls between two points)
  },
  /** The same of any poles or zeros, the logarithm being of the angular frequency. */
  ringing: (z) => z.filter(([re, im]) => im > 0 && Math.abs(re) < im).map(([re, im]) => ({ u: Math.log(Math.hypot(re, im)), d: Math.max(Math.abs(re) / im, 1e-7) })),
  /** Points put in between those of a sweep, until straight lines between them are within 0.01 dB and 0.2° of the curves; and at each peak
      and dip, its very top. pts: [{ u, f, mag, ph }], by frequency; point(u) works one out. rough: `most` points more were not enough.
      floor(top): below this many dB, of a curve that reaches `top`, nothing is looked at closer. */
  refine(pts, point, res, most, floor = (top) => top - 120) {
    const DB = 0.01, DEG = 0.2, FINE = 1e-7, turn = (d) => d - 360 * Math.round(d / 360), K = pts[0].mag.map((_, k) => k);
    let left = most, rough = false;
    const merge = (more) => { left -= more.length; pts = [...pts, ...more].sort((a, b) => a.u - b.u).filter((p, i, all) => !i || p.u > all[i - 1].u); };
    // A resonance narrower than the sweep's steps can hide between two of them: those that are heard at a probe get points of their own.
    const seeds = [], last = pts.length - 1;
    for (const { u, d } of res) {
      if (seeds.length > most / 2) { rough = true; break; }
      const own = [u - d, u, u + d].filter((v) => v > pts[0].u && v < pts[last].u).map((v) => point(v));
      const heard = own.some((p) => {
        let j = 1; while (j < last && pts[j].u < p.u) j++;
        const a = pts[j - 1], b = pts[j], t = (p.u - a.u) / (b.u - a.u);
        return K.some((k) => Math.abs(a.mag[k] + (b.mag[k] - a.mag[k]) * t - p.mag[k]) > DB || Math.abs(turn(a.ph[k] + turn(b.ph[k] - a.ph[k]) * t - p.ph[k])) > DEG);
      });
      if (heard) seeds.push(...own);
    }
    if (seeds.length) merge(seeds);
    // Halving the steps where the curves bend: a line over a step h is off by h²/8 times how fast the slope changes.
    for (let pass = 0; pass < 60; pass++) {
      const top = K.map((k) => pts.reduce((m, p) => (p.mag[k] > m ? p.mag[k] : m), -Infinity)), bend = pts.map(() => 0);
      for (let i = 1; i < pts.length - 1; i++) {
        const a = pts[i - 1], p = pts[i], b = pts[i + 1], h1 = p.u - a.u, h2 = b.u - p.u;
        for (const k of K) {
          if (!(Math.max(a.mag[k], p.mag[k], b.mag[k]) > floor(top[k]))) continue;                 // (the bottom of a perfect notch has no end)
          const m = Math.abs((b.mag[k] - p.mag[k]) / h2 - (p.mag[k] - a.mag[k]) / h1) / DB, q = Math.abs(turn(b.ph[k] - p.ph[k]) / h2 - turn(p.ph[k] - a.ph[k]) / h1) / DEG, c = (2 * Math.max(m, q)) / (h1 + h2);
          if (c > bend[i]) bend[i] = c;
        }
      }
      let cut = [];
      for (let i = 0; i < pts.length - 1; i++) { const h = pts[i + 1].u - pts[i].u, e = (h * h * Math.max(bend[i], bend[i + 1])) / 8; if (e > 1 && h > FINE) cut.push([e, (pts[i].u + pts[i + 1].u) / 2]); }
      if (!cut.length) break;
      if (cut.length > left) { rough = true; cut = cut.sort((a, b) => b[0] - a[0]).slice(0, Math.max(0, left)); }
      if (cut.length) merge(cut.map(([, u]) => point(u)));
      if (rough) break;
    }
    // The top of each peak, and the bottom of each dip: where a parabola through the three points there has it.
    for (let go = 0; go < 2; go++) {
      const more = new Set();
      for (const k of K) for (let i = 1; i < pts.length - 1; i++) {
        const [a, p, b] = [pts[i - 1], pts[i], pts[i + 1]], s1 = (p.mag[k] - a.mag[k]) / (p.u - a.u), s2 = (b.mag[k] - p.mag[k]) / (b.u - p.u);
        if (!(s1 * s2 < 0) || Math.max(Math.abs(p.mag[k] - a.mag[k]), Math.abs(b.mag[k] - p.mag[k])) < 1e-5) continue;
        const u = (a.u + p.u) / 2 + (((p.u + b.u) / 2 - (a.u + p.u) / 2) * s1) / (s1 - s2);
        if (u > a.u && u < b.u && Math.abs(u - p.u) > 1e-9) more.add(u);
      }
      if (!more.size || more.size > 200) break;
      merge([...more].map((u) => point(u)));
    }
    return { pts, rough };
  },
};

/* A phasor's text: its amplitude and its angle. */
const angleOf = (z) => { const a = Math.round((Math.atan2(z[1], z[0]) * 1800) / Math.PI) / 10; return a === -180 ? 180 : a || 0; };
const phasorText = (z, unit) => { const m = Math.hypot(...z); return m > 1e-12 ? `${fmtSI(m, unit)} ∠ ${String(angleOf(z)).replace('-', '−')}°` : fmtSI(0, unit); };

/* The same in complex form: 1.2 + 0.35j mV (both parts in one unit). */
const complexText = (z, unit) => {
  const m = Math.max(Math.abs(z[0]), Math.abs(z[1]));
  if (!(m > 1e-12)) return fmtSI(0, unit);
  const p = PREFIX.find(([k]) => m >= k * 0.99995) || PREFIX[PREFIX.length - 1], top = Math.floor(Math.log10((m / p[0]) * 1.00005)), d = Math.max(0, 2 - top);
  const n = (v) => String(+(Math.abs(v) / p[0]).toFixed(d)), re = n(z[0]), im = n(z[1]), neg = (v, t) => v < 0 && +t !== 0;
  return `${neg(z[0], re) ? '−' : ''}${re} ${neg(z[1], im) ? '−' : '+'} ${im}j ${p[1]}${unit}`;
};

/* A two-ended part's complex impedance, V / I, or null. A generator's is that of the circuit it drives,
   which only makes sense while it is the only one; a DC source has none to show. Without a signal
   across the part (or with nothing but rounding left of it) there is nothing to divide. */
function impedanceOf(res, el) {
  if (el.n?.length !== 2) return null;
  const source = el.def.cat === 'Sources';
  if (source && !(el.def.acSource && res.gens === 1)) return null;
  const a = res.volts(el.n[0]), b = res.volts(el.n[1]), v = [a[0] - b[0], a[1] - b[1]], i = res.amps(el, 0);
  if (!i) return null;
  const q = i[0] * i[0] + i[1] * i[1], floor = Math.max(1e-12, 1e-9 * Math.max(Math.hypot(...a), Math.hypot(...b)));
  if (!(Math.sqrt(q) > 1e-12) || !(Math.hypot(...v) > floor)) return null;
  const k = source ? -1 : 1;                       // (a source's current: what it gives)
  return [(k * (v[0] * i[0] + v[1] * i[1])) / q, (k * (v[1] * i[0] - v[0] * i[1])) / q];
}

/* The results on the circuit, over it: each node's voltage on its longest wire; beside each two-ended
   part an arrow for its voltage (from + to −; for phasors, a small dial with both) and the figures (for phasors, its impedance too, in a colour of its own); an
   arrowhead on a lead for the way the current flows (for phasors, the way that counts as positive). */
function drawResults(ed, ctx, res) {
  const app = ed.app, s = ed.scale, live = !ed.print, pre = app.scopePrefix || '', ac = res.mode === 'phasor';
  if (live && s < 7) return;
  const size = live ? clamp(s * 0.5, 9.5, 14) : s * 0.5, lh = size * 1.25;
  const light = ed.print || document.documentElement.dataset.theme !== 'dark';
  const VC = light ? '#b45309' : '#ffb340', IC = light ? '#0060d0' : '#5cb3ff', ZC = light ? '#b0219b' : '#ff7ad9';
  const phasor = app.settings.phasorForm === 'complex' ? complexText : phasorText;
  const text = (z, unit) => (ac ? phasor(z, unit) : fmtSI(Math.abs(z[0]) < 1e-12 ? 0 : Math.abs(z[0]), unit));
  const scr = (c, x, y) => ed.toScreen(...xf(c, x, y));
  const write = (t, x, y, col, bold) => {
    ctx.font = `${bold ? 600 : 500} ${size}px ${FONT}`;
    ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.3; ctx.strokeStyle = ed.colors.bg; ctx.strokeText(t, x, y);     // (readable over a wire)
    ctx.fillStyle = col; ctx.fillText(t, x, y);
  };
  const head = (x, y, a, r, col) => {
    ctx.beginPath(); ctx.moveTo(x + r * Math.cos(a), y + r * Math.sin(a));
    for (const d of [2.5, -2.5]) ctx.lineTo(x + r * Math.cos(a + d), y + r * Math.sin(a + d));
    ctx.closePath(); ctx.fillStyle = col; ctx.fill();
  };
  const arrow = (p, q, col, w, r) => {
    const a = Math.atan2(q[1] - p[1], q[0] - p[0]);
    ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0] - r * Math.cos(a), q[1] - r * Math.sin(a));
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.stroke();
    head(q[0] - r * 0.6 * Math.cos(a), q[1] - r * 0.6 * Math.sin(a), a, r, col);
  };
  ctx.save();
  const parts = [];
  for (const c of app.circuit.components) {
    const el = res.by.get(pre + c.id), d = TYPES[c.type];
    if (!el || !el.n || d.annotation || !ANALOG.has(d.cat) || c.type === 'ground') continue;
    const t = termsOf(c);
    parts.push({ c, el, d, t, two: t.length === 2 && el.n.length === 2 });
  }
  // the longest phasors of the lot fill their dials
  let vm = 0, im = 0;
  if (ac) for (const p of parts) if (p.two) {
    const a = res.volts(p.el.n[0]), b = res.volts(p.el.n[1]), i = res.amps(p.el, 0);
    vm = Math.max(vm, Math.hypot(a[0] - b[0], a[1] - b[1])); if (i) im = Math.max(im, Math.hypot(...i));
  }
  // nodes
  const best = new Map(), taken = [];              // (taken: what is there already, on screen: [who, x1, y1, x2, y2])
  for (const w of app.circuit.wires) {
    const p = res.net.points.get(pre + w.x1 + ',' + w.y1);
    if (!p || p.g || !(p.node > 0)) continue;
    const l = Math.abs(w.x2 - w.x1) + Math.abs(w.y2 - w.y1) + (w.y1 === w.y2 ? 0.5 : 0);
    if (!(best.get(p.node)?.l >= l)) best.set(p.node, { l, w });
  }
  for (const [node, { w }] of best) {
    const [x, y] = ed.toScreen((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2), v = res.volts(node);
    const t = ac ? phasor(v, 'V') : fmtSI(Math.abs(v[0]) < 1e-12 ? 0 : v[0], 'V');
    ctx.font = `600 ${size}px ${FONT}`;
    const W = ctx.measureText(t).width + size * 0.9, H = size * 1.45;
    taken.push([null, x - W / 2, y - H / 2, x + W / 2, y + H / 2]);
    ctx.beginPath(); ctx.roundRect(x - W / 2, y - H / 2, W, H, H / 2);
    ctx.fillStyle = ed.colors.bg; ctx.fill(); ctx.strokeStyle = VC; ctx.lineWidth = Math.max(1, s * 0.05); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = VC; ctx.fillText(t, x, y + size * 0.05);
  }
  for (const c of app.circuit.components) { const b = worldBox(c), p = ed.toScreen(b[0], b[1]), q = ed.toScreen(b[2], b[3]); taken.push([c, ...p, ...q]); }
  for (const [c, ...r] of ed.labelRects || []) taken.push([null, ...r]);
  const crowd = (c, r) => taken.reduce((sum, [who, x1, y1, x2, y2]) => sum + (who === c ? 0 : Math.max(0, Math.min(r[2], x2) - Math.max(r[0], x1)) * Math.max(0, Math.min(r[3], y2) - Math.max(r[1], y1))), 0);
  const lw = Math.max(1.2, s * 0.08), hr = clamp(s * 0.3, 4, live ? 9 : 1e9);
  for (const { c, el, d, t, two } of parts) {
    const b = boxOf(c);
    if (!two) {                                   // each terminal's current, on its lead
      if (res.mode === 'op' ? !el.ti : !el.ph) continue;
      t.forEach(([x, y], k) => {
        const i = res.amps(el, k);
        if (!i || !(Math.hypot(...i) > 1e-12)) return;
        const sides = [[x - b[0], 1, 0], [b[2] - x, -1, 0], [y - b[1], 0, 1], [b[3] - y, 0, -1]].sort((p, q) => p[0] - q[0])[0];
        const at = scr(c, x + sides[1] * 0.45, y + sides[2] * 0.45), o = scr(c, x, y);
        let a = Math.atan2(at[1] - o[1], at[0] - o[0]);
        const flat = Math.abs(Math.cos(a)) > 0.5;
        if (!ac && i[0] < 0) a += Math.PI;
        head(at[0], at[1], a, hr, IC);
        if (flat) { ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; write(text(i, 'A'), o[0], o[1] - s * 0.35, IC); }
        else { ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; write(text(i, 'A'), o[0] + s * 0.4, at[1], IC); }
      });
      continue;
    }
    // Along the part, on the side away from its name (or on the other, when that is much the emptier).
    const [p0, p1] = t, across = Math.abs(p1[0] - p0[0]) >= Math.abs(p1[1] - p0[1]);
    const off = (typeof d.labelOff === 'function' ? d.labelOff(c) : d.labelOff) || [0, -1.2];
    let side = across ? (off[1] <= 0 ? 1 : -1) : (off[0] >= 0 ? -1 : 1), edge = 0;
    const face = (k) => { side = k; edge = across ? (side > 0 ? b[3] : b[1]) : (side > 0 ? b[2] : b[0]); };
    face(side);
    const at = (u, v) => (across ? scr(c, p0[0] + (p1[0] - p0[0]) * u, edge + side * v) : scr(c, edge + side * v, p0[1] + (p1[1] - p0[1]) * u));
    const va = res.volts(el.n[0]), vb = res.volts(el.n[1]), i0 = res.amps(el, 0);
    const v = [va[0] - vb[0], va[1] - vb[1]];
    // (a source delivers its current: counted out of its first end)
    const gives = ac && d.cat === 'Sources', i = i0 && (gives ? i0.map((x) => -x) : i0);
    const z0 = ac && impedanceOf(res, el), lines = [[text(v, 'V'), VC]];
    if (i) lines.push([text(i, 'A'), IC]);
    if (z0) lines.push([`Z = ${text(z0, 'Ω')}`, ZC]);
    let base = 0.35;
    ctx.font = `600 ${size}px ${FONT}`;
    const wide = Math.max(...lines.map(([tx]) => ctx.measureText(tx).width)), tall = lh * (lines.length + 0.2);
    const room = () => {
      const a = at(0.5, 0), z = at(0.5, ac ? 2.05 : 0.7), ux = Math.sign(Math.round(z[0] - a[0])), uy = Math.sign(Math.round(z[1] - a[1]));
      const e = [z[0] + ux * wide, z[1] + uy * tall], hw = Math.max(ac ? s * 0.8 : 0, ux ? tall / 2 : wide / 2);
      return ux ? [Math.min(a[0], e[0]), a[1] - hw, Math.max(a[0], e[0]), a[1] + hw] : [a[0] - hw, Math.min(a[1], e[1]), a[0] + hw, Math.max(a[1], e[1])];
    };
    const r0 = room(), c0 = crowd(c, r0), first = side;
    let mine = r0;
    if (c0 > 0) { face(-first); const r1 = room(); if (crowd(c, r1) + (r0[2] - r0[0]) * (r0[3] - r0[1]) * 0.25 < c0) mine = r1; else face(first); }
    taken.push([null, ...mine]);
    const o = at(0.5, 0), out = at(0.5, 1), dx = Math.sign(Math.round(out[0] - o[0])), dy = Math.sign(Math.round(out[1] - o[1]));
    if (ac) {
      const R = s * 0.8, m = at(0.5, 1.05);
      ctx.beginPath(); ctx.arc(m[0], m[1], R, 0, Math.PI * 2); ctx.fillStyle = ed.colors.bg; ctx.globalAlpha = 0.75; ctx.fill(); ctx.globalAlpha = 1;
      ctx.strokeStyle = ed.colors.muted; ctx.lineWidth = Math.max(0.75, s * 0.03); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(m[0], m[1]); ctx.lineTo(m[0] + R, m[1]); ctx.globalAlpha = 0.5; ctx.stroke(); ctx.globalAlpha = 1;     // (0°)
      for (const [z, max, col] of [[v, vm, VC], [i, im, IC]]) {
        const q = z ? Math.hypot(...z) : 0;
        if (!(q > 1e-12)) continue;
        const L = R * (0.35 + 0.65 * Math.min(1, q / max)), a = -Math.atan2(z[1], z[0]);
        arrow(m, [m[0] + L * Math.cos(a), m[1] + L * Math.sin(a)], col, lw, hr * 0.8);
      }
      base = 2.05;
    } else if (Math.abs(v[0]) > 1e-9) {
      arrow(at(v[0] > 0 ? 0.15 : 0.85, base), at(v[0] > 0 ? 0.85 : 0.15, base), VC, lw, hr);
      base += 0.35;
    }
    const q = at(0.5, base);
    ctx.textAlign = dx ? (dx > 0 ? 'left' : 'right') : 'center'; ctx.textBaseline = 'middle';
    lines.forEach(([tx, col], k) => write(tx, q[0], dx ? q[1] + (k - (lines.length - 1) / 2) * lh : dy > 0 ? q[1] + (k + 0.6) * lh : q[1] - (lines.length - 1 - k + 0.6) * lh, col, true));
    if (i && Math.hypot(...i) > 1e-12) {
      const a0 = scr(c, ...p0), a1 = scr(c, ...p1), k = across ? 0.12 : 0.14;
      let a = Math.atan2(a1[1] - a0[1], a1[0] - a0[0]);
      if (ac ? gives : i[0] < 0) a += Math.PI;
      head(a0[0] + (a1[0] - a0[0]) * k, a0[1] + (a1[1] - a0[1]) * k, a, hr, IC);
    }
  }
  ctx.restore();
}

/* A sheet's path, by its blocks' names (for parts inside hierarchical sheets). */
function sheetPathName(app, scope) {
  const ids = scope.split('/').filter(Boolean), out = [];
  let circ = app.root;
  for (const id of ids) {
    const c = circ.components.find((q) => q.id === id);
    if (!c) break;
    out.push(c.props.title || c.name || 'Sheet');
    circ = c.sheet || { components: [] };
  }
  return out.join(' › ');
}

/* ---------- the analysis window ---------- */

class AnalysisPanel extends InstrPanel {
  /* In a window like the gallery's (it doesn't move): the circuit waits behind it. */
  constructor(app) { super(app, '__analysis', 'analysis', 0, document.getElementById('analysis')); }
  closing() { this.job = null; }                              // (circuits still being worked out are given up)
  get cfg() { return this.app.analysisCfg(); }
  get mode() { return this.cfg.mode; }
  /** A switch. */
  toggle(on, label, fn) { const t = document.createElement('button'); t.type = 'button'; t.className = 'switch'; t.setAttribute('role', 'switch'); t.setAttribute('aria-label', label); t.setAttribute('aria-checked', String(on)); t.onclick = () => fn(!on); return t; }
  setCfg(k, v, rerun = true) { this.cfg[k] = v; this.app.saveSettings(); this.build(); if (rerun) this.run(); }
  update() {
    const m = ANALYSES.find((a) => a.v === this.mode) || ANALYSES[0];
    const t = this.root.querySelector('#an-title');
    if (t.dataset.mode !== m.v) { t.dataset.mode = m.v; t.textContent = m.label; this.result = null; this.build(); this.run(); }
    if (this.app.net !== this.net) { this.net = this.app.net; clearTimeout(this.rt); this.rt = setTimeout(() => this.run(), this.result ? 300 : 0); }
    if (this.plotDirty) { this.plotDirty = false; this.draw(); }
  }
  build() {
    const keep = this.body.scrollTop;
    this.body.textContent = ''; this.tools.textContent = '';
    const ic = this.root.querySelector('.an-icon');
    if (ic) ic.innerHTML = ANALYSIS_ICONS[this.mode] || '';
    this.renderControls();
    this.body.scrollTop = keep;
  }
  renderControls() {
    const cfg = this.cfg, app = this.app;
    const again = this.pill('Run again', () => this.run(true));
    again.title = 'Work it out again';
    const csv = this.pill('Copy CSV', () => this.copyCsv());
    csv.title = 'Copy the results as comma-separated values';
    this.tools.append(again, csv);
    const g = this.group(this.body);
    if (MANY(this.mode)) panelOf(this.mode).controls(this, g);
    else if (this.mode === 'op') {
      this.note(g, 'Capacitors open, inductors shorted, every source at its DC value (a function generator at its offset).');
    } else if (this.mode === 'phasor') {
      this.row(g, 'Frequency', this.number(app.results?.f || app.phasorF || 0, 'Hz', (v) => { app.phasorF = v; app.showResults(); this.build(); this.run(); }, { min: 1e-3 }));
      this.note(g, 'Every generator is a sine at this frequency, of its own amplitude and phase; parts such as transistors are linear around the operating point. Amplitudes are peak values.');
    } else if (this.mode === 'dc') {
      const srcs = Analysis.sources(app);
      if (srcs.length) {
        const cur = srcs.find((s) => s.id === cfg.dcSrc) || srcs[0];
        this.row(g, 'Source', this.dd(srcs.map((s) => ({ v: s.id, label: s.label })), cur.id, (v) => this.setCfg('dcSrc', v)));
        this.row(g, 'From', this.number(num(cfg.dcStart, 0), cur.unit, (v) => this.setCfg('dcStart', v)));
        this.row(g, 'To', this.number(num(cfg.dcStop, 10), cur.unit, (v) => this.setCfg('dcStop', v)));
        this.row(g, 'Points', this.dd([11, 21, 51, 101, 201, 501].map((v) => ({ v, label: String(v) })), num(cfg.dcN, 101), (v) => this.setCfg('dcN', v)));
      }
    } else if (this.mode === 'ac') {
      this.row(g, 'From', this.number(num(cfg.acF0, 10), 'Hz', (v) => this.setCfg('acF0', v), { min: 1e-3 }));
      this.row(g, 'To', this.number(num(cfg.acF1, 1e6), 'Hz', (v) => this.setCfg('acF1', v), { min: 1e-3 }));
      this.row(g, 'Points a decade', this.dd([5, 10, 20, 50, 100].map((v) => ({ v, label: String(v) })), num(cfg.acPpd, 20), (v) => this.setCfg('acPpd', v)));
      this.row(g, 'Straight-line approximation', this.toggle(!!cfg.bodeLines, 'Straight-line approximation', (on) => this.setCfg('bodeLines', on)));
      this.note(g, 'Small-signal, around the operating point. Every function generator and waveform-generator output is a 1 V source, so each curve is the gain from it.');
    }
    this.out = document.createElement('div');
    this.out.className = 'an-out';
    this.body.appendChild(this.out);
    if (this.mode === 'mc') SweepPanel.tolerances(this);
    this.showResult();
  }
  run(again) {
    if (MANY(this.mode)) { this.net = this.app.net; panelOf(this.mode).run(this, again); return; }
    this.job = null;
    const t0 = performance.now();
    let res;
    try { res = this.mode === 'op' ? Analysis.op(this.app) : this.mode === 'phasor' ? this.phasors() : this.mode === 'dc' ? Analysis.dc(this.app, { src: this.cfg.dcSrc, start: this.cfg.dcStart, stop: this.cfg.dcStop, n: this.cfg.dcN }) : this.mode === 'ac' ? Analysis.ac(this.app, { f0: this.cfg.acF0, f1: this.cfg.acF1, ppd: this.cfg.acPpd, lines: this.cfg.bodeLines }) : null; }
    catch (e) { console.error(e); res = { error: `The analysis failed: ${e.message || e}` }; }
    if (res) { res.ms = performance.now() - t0; res.mode = this.mode; }
    this.result = res;
    this.net = this.app.net;
    if (this.out) this.showResult();
  }
  phasors() {
    const app = this.app, r = Analysis.board(app, 'phasor', app.phasorF);
    if (r.error) return r;
    const row = (k, z, unit) => [k, phasorText(z, unit), complexText(z, unit)], parts = [];
    for (const el of r.net.elements) {
      if (el.internal || !el.ph || el.type === 'ground') continue;
      const rows = [];
      if (el.n.length === 2) { const a = r.volts(el.n[0]), b = r.volts(el.n[1]); rows.push(row('Voltage', [a[0] - b[0], a[1] - b[1]], 'V')); if (el.ph[0]) rows.push(row('Current', el.def.cat === 'Sources' ? el.ph[0].map((x) => -x) : el.ph[0], 'A')); const z = impedanceOf(r, el); if (z) rows.push(row('Impedance', z, 'Ω')); }      // (a source's: what it gives, as on the circuit)
      else el.ph.forEach((z, k) => { if (z) rows.push(row(termName(el.c, k) || String(k + 1), z, 'A')); });
      const pw = PhasorDiagram.power(r, el); if (pw && Math.hypot(...pw) > 1e-12) { rows.push(['Real power', fmtSI(Math.abs(pw[0]) < 1e-9 * Math.hypot(...pw) ? 0 : pw[0], 'W')], ['Reactive power', fmtSI(Math.abs(pw[1]) < 1e-9 * Math.hypot(...pw) ? 0 : pw[1], 'var')]); if (!el.def.through) rows.push(['Power factor', (Math.abs(pw[0]) / Math.hypot(...pw)).toFixed(3)]); }
      const path = el.scope ? sheetPathName(app, el.scope) : '';
      if (rows.length) parts.push({ name: (el.c.name || el.def.name) + (path ? `  ·  ${path}` : ''), type: el.type, rows });
    }
    return { parts, probes: [], f: r.f, vec: PhasorDiagram.list(app, r) };
  }
  showResult() {
    const r = this.result, out = this.out;
    if (!out) return;
    out.textContent = '';
    this.cv = null;
    if (!r || r.mode !== this.mode) return;
    if (r.error) { const p = document.createElement('p'); p.className = 'an-msg'; p.textContent = r.error; out.appendChild(p); return; }
    if (MANY(this.mode)) { panelOf(this.mode).show(this, out); return; }
    if (ON_BOARD(this.mode)) {
      if (this.mode === 'phasor') PhasorDiagram.show(this, out);
      if (r.probes.length) {
        const g = this.group(out, 'Probes');
        for (const p of r.probes) {
          const row = this.row(g, p.label, Object.assign(document.createElement('b'), { className: 'an-val', textContent: fmtSI(p.value, p.kind === 'v' ? 'V' : 'A', 4) }));
          row.querySelector('.ir-l').style.color = p.color;
        }
      }
      const g = this.group(out, 'Parts');
      for (const part of r.parts) {
        const h = document.createElement('div'); h.className = 'an-part'; h.textContent = part.name;
        g.appendChild(h);
        for (const [k, v, cx] of part.rows) {
          const b = Object.assign(document.createElement('b'), { className: 'an-val', textContent: v });
          if (cx === undefined) { this.row(g, k, b); continue; }
          const two = document.createElement('span'); two.className = 'an-two';          // (a phasor: both ways of writing it)
          two.append(b, Object.assign(document.createElement('b'), { className: 'an-val', textContent: cx })); this.row(g, k, two);
        }
      }
      return;
    }
    // a plot, with the series named under it
    this.cv = this.screen(out, this.mode === 'ac' ? 440 : 380);
    this.hoverAt = null;
    this.cv.addEventListener('pointermove', (e) => { const b = this.cv.getBoundingClientRect(); this.hoverAt = (e.clientX - b.left) / b.width; this.plotDirty = true; });
    this.cv.addEventListener('pointerleave', () => { this.hoverAt = null; this.plotDirty = true; });
    const keys = document.createElement('div'); keys.className = 'imeas';
    for (const s of r.series) keys.insertAdjacentHTML('beforeend', `<span><i style="background:${s.color}"></i><em>${escapeHtml(s.label)}</em></span>`);
    out.appendChild(keys);
    if (r.skipped) this.note(out, `${r.skipped} current probe${r.skipped > 1 ? 's are' : ' is'} left out: the AC sweep plots voltages.`);
    if (r.silent && r.silent.length) this.note(out, `No AC signal reaches ${r.silent.join(', ')}.`);
    if (r.series.some((s) => s.lines !== undefined)) BodeLines.table(this, out, r.series, (w) => fmtSI(w / (2 * Math.PI), 'Hz', 4));
    if (r.rough) this.note(out, ROUGH);
    if (r.bad) this.note(out, `${r.bad} point${r.bad > 1 ? 's' : ''} didn’t settle fully.`);
    this.plotDirty = true;
  }
  draw() {
    const r = this.result;
    if (!this.cv || !r || r.error || r.mode !== this.mode) return;
    if (MANY(this.mode)) { panelOf(this.mode).draw(this); return; }
    if (this.mode === 'phasor') { PhasorDiagram.draw(this); return; }
    const f = this.fit(this.cv);
    if (!f) return;
    const { ctx, W, H } = f, ink2 = this.css('--ink-2'), grid = this.css('--scope-grid');
    ctx.font = `500 10.5px ${FONT}`;
    if (this.mode === 'dc') {
      const vs = r.series.filter((s) => s.kind === 'v'), is = r.series.filter((s) => s.kind === 'i');
      plotXY(ctx, { x: 52, y: 8, w: W - 104, h: H - 30 }, { xs: r.xs, xUnit: r.src.unit, left: vs, leftUnit: vs.every((s) => this.app.scope.isSignal(s)) ? '' : 'V', right: is, rightUnit: 'A', grid, ink: ink2, hover: this.hoverAt, tip: this.css('--tip'), tipInk: this.css('--tip-ink'), xLabel: r.src.label });
    } else {
      const top = { x: 52, y: 8, w: W - 70, h: (H - 46) * 0.55 }, bot = { x: 52, y: top.y + top.h + 18, w: W - 70, h: (H - 46) * 0.45 };
      const per = 2 * Math.PI, over = (k) => r.series.some((s) => s.lines) && BodeLines.marks(r.series, k, per, ink2);
      plotXY(ctx, top, { xs: r.freqs, log: true, xUnit: 'Hz', left: BodeLines.series(r.series, 'mag', per), over: over('mag'), leftUnit: 'dB', grid, ink: ink2, hover: this.hoverAt, tip: this.css('--tip'), tipInk: this.css('--tip-ink'), noXLabels: true, dbAxis: true });
      plotXY(ctx, bot, { xs: r.freqs, log: true, xUnit: 'Hz', left: BodeLines.series(r.series, 'ph', per), over: over('ph'), leftUnit: '°', grid, ink: ink2, hover: this.hoverAt, tip: this.css('--tip'), tipInk: this.css('--tip-ink'), phaseAxis: true, quietTip: true });
    }
  }
  async copyCsv() {
    const r = this.result;
    if (!r || r.error) return;
    let rows;
    if (MANY(this.mode)) { rows = panelOf(this.mode).csv(r); if (!rows) return; }
    else if (ON_BOARD(this.mode)) rows = [['Part', 'Quantity', 'Value', ...(this.mode === 'phasor' ? ['Complex form'] : [])], ...r.probes.map((p) => ['Probe', p.label, p.value]), ...r.parts.flatMap((p) => p.rows.map((q) => [p.name, ...q]))];
    else if (this.mode === 'dc') rows = [[r.src.label, ...r.series.map((s) => s.label)], ...r.xs.map((x, i) => [x, ...r.series.map((s) => s.y[i])])];
    else rows = [['Frequency (Hz)', ...r.series.flatMap((s) => [`${s.label} (dB)`, `${s.label} (°)`])], ...r.freqs.map((x, i) => [x, ...r.series.flatMap((s) => [s.mag[i], s.ph[i]])])];
    const text = rows.map((row) => row.map((v) => (typeof v === 'string' && /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(',')).join('\n');
    try { await navigator.clipboard.writeText(text); this.app.toast('Results copied as CSV'); } catch { this.app.toast('This browser doesn’t allow copying here'); }
  }
}

/* A plot of series against x (linear or logarithmic), with a left and an optional right axis, and
   a readout where the pointer is. */
function plotXY(ctx, R, o) {
  const fmtSI = (v, unit, d) => (unit === '' ? fmtNum(v, d) : unit === 'rad/s' ? `${fmtNum(v, d)} rad/s` : window.fmtSI(v, unit, d));      // (a signal's number has no unit)
  const xs = o.xs, n = xs.length;
  if (!n) return;
  const lx = o.log ? (v) => Math.log10(v) : (v) => v;
  const x0 = lx(xs[0]), x1 = lx(xs[n - 1]) === x0 ? x0 + 1 : lx(xs[n - 1]);
  const X = (v) => R.x + ((lx(v) - x0) / (x1 - x0)) * R.w;
  const range = (list, phase, db) => {
    let lo = Infinity, hi = -Infinity;
    for (const s of list) for (const v of s.y) if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    if (!Number.isFinite(lo)) return null;
    if (phase) { let step = 45; while (hi - lo > 16 * step) step *= 2; lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step; if (hi - lo < 90) { lo -= 45; hi += 45; } return [lo, hi, step]; }
    if (db) { const step = hi - lo > 120 ? 40 : hi - lo > 60 ? 20 : 10; lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step; if (hi === lo) { lo -= step; hi += step; } return [lo, hi, step]; }
    if (hi - lo < 1e-12) { const m = Math.abs(hi) || 1; lo -= m * 0.5; hi += m * 0.5; }
    const step = niceStep((hi - lo) / 5); lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    return [lo, hi, step];
  };
  const L = range(o.left || [], o.phaseAxis, o.dbAxis), Rr = o.right && o.right.length ? range(o.right) : null;
  // grid: decades (or nice steps) across, the left axis's steps up
  ctx.save();
  ctx.strokeStyle = o.grid; ctx.lineWidth = 1; ctx.fillStyle = o.ink; ctx.textBaseline = 'top'; ctx.textAlign = 'center';
  ctx.beginPath();
  if (o.log) {
    for (let e = Math.floor(x0); e <= Math.ceil(x1); e++) for (let m = 1; m < 10; m++) {
      const v = Math.log10(m) + e;
      if (v < x0 - 1e-9 || v > x1 + 1e-9) continue;
      const px = Math.round(R.x + ((v - x0) / (x1 - x0)) * R.w) + 0.5;
      ctx.globalAlpha = m === 1 ? 1 : 0.45; ctx.moveTo(px, R.y); ctx.lineTo(px, R.y + R.h); ctx.stroke(); ctx.beginPath();
      if (m === 1 && !o.noXLabels) { ctx.globalAlpha = 1; ctx.fillText(fmtSI(Math.pow(10, e), o.xUnit), px, R.y + R.h + 4); }
    }
    ctx.globalAlpha = 1;
  } else {
    const step = niceStep((x1 - x0) / 8);
    for (let v = Math.ceil(x0 / step) * step; v <= x1 + step * 1e-6; v += step) {
      const px = Math.round(X(v)) + 0.5;
      ctx.moveTo(px, R.y); ctx.lineTo(px, R.y + R.h);
      if (!o.noXLabels) ctx.fillText(fmtSI(Math.abs(v) < step * 1e-6 ? 0 : v, o.xUnit, 3), px, R.y + R.h + 4);
    }
  }
  const Y = (r, v) => R.y + R.h - ((v - r[0]) / (r[1] - r[0])) * R.h;
  if (L) {
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let v = L[0]; v <= L[1] + L[2] * 1e-6; v += L[2]) {
      const py = Math.round(Y(L, v)) + 0.5;
      ctx.moveTo(R.x, py); ctx.lineTo(R.x + R.w, py);
      ctx.fillText(o.leftUnit === 'dB' || o.leftUnit === '°' ? `${Math.round(v)}${o.leftUnit === '°' ? '°' : ' dB'}` : fmtSI(Math.abs(v) < L[2] * 1e-6 ? 0 : v, o.leftUnit, 3), R.x - 6, py);
    }
  }
  if (Rr) {
    ctx.textAlign = 'left';
    for (let v = Rr[0]; v <= Rr[1] + Rr[2] * 1e-6; v += Rr[2]) ctx.fillText(fmtSI(Math.abs(v) < Rr[2] * 1e-6 ? 0 : v, o.rightUnit, 3), R.x + R.w + 6, Y(Rr, v));
  }
  ctx.stroke();
  // the series
  ctx.beginPath(); ctx.rect(R.x, R.y, R.w, R.h); ctx.clip();
  const draw = (list, r, dashed) => {
    for (const s of list) {
      ctx.strokeStyle = s.color; ctx.lineWidth = 1.8; ctx.globalAlpha = s.faint ? 0.4 : 1; ctx.lineJoin = 'round'; ctx.setLineDash(dashed ? [6, 4] : []);
      ctx.beginPath();
      let pen = false;
      const at = s.x || xs;                                         // (a curve may have points of its own)
      for (let i = 0; i < at.length; i++) { const v = s.y[i]; if (!Number.isFinite(v)) { pen = false; continue; } const px = X(at[i]), py = Y(r, v); if (pen) ctx.lineTo(px, py); else { ctx.moveTo(px, py); pen = true; } }
      ctx.stroke();
    }
    ctx.setLineDash([]); ctx.globalAlpha = 1;
  };
  if (L) draw(o.left, L, false);
  if (Rr) draw(o.right, Rr, true);
  if (o.over && L) o.over(ctx, X, (v) => Y(L, v), R);
  ctx.restore();
  // where the pointer is
  if (o.hover != null) {
    const px = clamp(o.hover * ctx.canvas.clientWidth, R.x, R.x + R.w), v = x0 + ((px - R.x) / R.w) * (x1 - x0);
    let best = 0, bd = Infinity;
    for (let i = 0; i < n; i++) { const d = Math.abs(lx(xs[i]) - v); if (d < bd) { bd = d; best = i; } }
    const bx = X(xs[best]);
    ctx.save(); ctx.strokeStyle = o.ink; ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.moveTo(bx + 0.5, R.y); ctx.lineTo(bx + 0.5, R.y + R.h); ctx.stroke(); ctx.restore();
    if (!o.quietTip) {
      const lines = [[fmtSI(xs[best], o.xUnit, 4), o.ink]];
      for (const s of o.left || []) if (!s.quiet) lines.push([`${s.label}: ${o.leftUnit === 'dB' ? `${s.y[best].toFixed(2)} dB${s.ph ? `, ${s.ph[best].toFixed(1)}°` : ''}` : fmtSI(s.y[best], o.leftUnit, 4)}`, s.color]);
      for (const s of o.left || []) if (s.more) lines.push([s.more(xs[best]), s.color]);
      for (const s of o.right || []) lines.push([`${s.label}: ${fmtSI(s.y[best], o.rightUnit, 4)}`, s.color]);
      ctx.font = `500 11px ${FONT}`;
      const w = Math.max(...lines.map((l) => ctx.measureText(l[0]).width)) + 14, tx = bx + w + 12 > R.x + R.w ? bx - w - 8 : bx + 8;
      ctx.fillStyle = o.tip; ctx.beginPath(); ctx.roundRect(tx, R.y + 4, w, lines.length * 15 + 8, 7); ctx.fill();
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      lines.forEach(([t, c], i) => { ctx.fillStyle = c === o.ink ? o.tipInk : c; ctx.fillText(t, tx + 7, R.y + 9 + i * 15); });
    }
  }
}
function niceStep(v) {
  const e = Math.pow(10, Math.floor(Math.log10(Math.abs(v) || 1))), m = Math.abs(v) / e;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * e;
}
