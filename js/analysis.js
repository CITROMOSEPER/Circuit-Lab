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
//                     a 1 V source, so the gain is the transfer from it.
// The probes are the oscilloscope's traces (a part's or a wire's voltage, or current).
//
// Each analysis builds its own netlist and simulator from the circuit as it is, so the running
// simulation is never disturbed. The AC sweep linearises the circuit once at its operating point
// (Newton's Jacobian: every part as it stamps itself, reactive parts left out), then adds the
// capacitors' jωC and the inductors' and transformers' 1/(jω)·L⁻¹ (their acStamp) at each frequency,
// and solves the complex system as a real one of twice the size.

const ANALYSES = [
  { v: 'tran', label: 'Time domain', sub: 'Transient: the circuit running in time' },
  { v: 'op', label: 'DC operating point', sub: 'Every voltage and current at rest' },
  { v: 'dc', label: 'DC sweep', sub: 'The probes while a source’s value is swept' },
  { v: 'ac', label: 'AC sweep', sub: 'Gain and phase over frequency (Bode plot)' },
];
const ANALYSIS_ICONS = {
  tran: '<svg viewBox="0 0 24 24"><path d="M7 5v14l11-7z" fill="currentColor" stroke="none"/></svg>',
  op: '<svg viewBox="0 0 24 24"><path d="M4 9h16M4 15h16"/><path d="M8 5v4M16 15v4"/></svg>',
  dc: '<svg viewBox="0 0 24 24"><path d="M4 20h16M4 20V4"/><path d="M6 18c4 0 5-1 7-5s3-6 7-6"/></svg>',
  ac: '<svg viewBox="0 0 24 24"><path d="M4 4v16h16"/><path d="M6 7h6c3 0 4 3 7 9"/></svg>',
};
const SWEEP_KEYS = { dc: 'v', rail: 'v', isrc: 'i', ac: 'offset' };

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
    return (app.net?.elements || []).filter((e) => !e.internal && SWEEP_KEYS[e.type]).map((e) => ({ id: e.id, label: `${e.c.name || e.def.name} (${e.def.name})`, key: SWEEP_KEYS[e.type], unit: e.type === 'isrc' ? 'A' : 'V', type: e.type, value: e.c.props[SWEEP_KEYS[e.type]] }));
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

  ac(app, cfg) {
    const probes = this.probes(app).filter((p) => p.kind === 'v');
    const sim = this.make(app), r = this.settle(sim);
    if (!r.ok) return { error: r.error };
    const net = sim.net;
    if (!net.elements.some((e) => e.def.acSource)) return { error: 'There is no AC source: put down a function generator or a waveform generator. Each one is a 1 V source for this sweep.' };
    if (!probes.length) return { error: 'No voltage probes yet. Select a part or a wire and choose Scope voltage: those are what the sweep plots.' };
    const S = sim.S, n = sim.size, A = sim.A, b = sim.b;
    // The linearisation at the operating point, and the excitation (what the AC sources add, at 1 V).
    const stampAll = (acx) => {
      A.fill(0); b.fill(0);
      for (let i = 0; i < sim.nodeRows; i++) A[i * n + i] = GMIN;
      S.mode = 'ac'; S.acx = acx; S.iter = 1; S.x = sim.x; S.limited = false;
      for (const el of net.elements) el.def.stamp?.(el, S);
    };
    stampAll(0);
    const A0 = Float64Array.from(A), b0 = Float64Array.from(b);
    stampAll(1);
    const ex = Float64Array.from(b, (v, i) => v - b0[i]);
    S.mode = 'dc'; S.acx = 0;
    // What is proportional to ω (capacitors) and to 1/ω (inductors, transformers).
    const Cm = new Float64Array(n * n), Lm = new Float64Array(n * n);
    const stamper = (M) => ({
      G(a, c, g) { if (a > 0) M[(a - 1) * n + a - 1] += g; if (c > 0) M[(c - 1) * n + c - 1] += g; if (a > 0 && c > 0) { M[(a - 1) * n + c - 1] -= g; M[(c - 1) * n + a - 1] -= g; } },
      VCCS(a, bb, c, d, g) { const m = (i, j, v) => { if (i > 0 && j > 0) M[(i - 1) * n + j - 1] += v; }; m(a, c, g); m(a, d, -g); m(bb, c, -g); m(bb, d, g); },
    });
    const sc = stamper(Cm), sl = stamper(Lm);
    for (const el of net.elements) el.def.acStamp?.(el, sc, sl);
    const f0 = Math.max(1e-3, num(cfg.f0, 10)), f1 = Math.max(f0 * 1.001, num(cfg.f1, 1e6)), ppd = clamp(Math.round(num(cfg.ppd, 20)), 2, 200);
    const N = Math.min(4000, Math.max(2, Math.round(Math.log10(f1 / f0) * ppd) + 1));
    const freqs = [], mags = probes.map(() => []), phs = probes.map(() => []);
    const N2 = 2 * n, M2 = new Float64Array(N2 * N2), rhs = new Float64Array(N2);
    const els = new Map(net.elements.map((e) => [e.id, e]));
    for (let q = 0; q < N; q++) {
      const f = f0 * Math.pow(f1 / f0, q / (N - 1)), w = 2 * Math.PI * f;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const ar = A0[i * n + j], ai = w * Cm[i * n + j] - Lm[i * n + j] / w;
        M2[i * N2 + j] = ar; M2[i * N2 + j + n] = -ai; M2[(i + n) * N2 + j] = ai; M2[(i + n) * N2 + j + n] = ar;
      }
      for (let i = 0; i < n; i++) { rhs[i] = ex[i]; rhs[i + n] = 0; }
      freqs.push(f);
      if (!solve(M2, rhs, N2)) { probes.forEach((_, k) => { mags[k].push(NaN); phs[k].push(NaN); }); continue; }
      const Sr = { V: (k) => (k > 0 ? rhs[k - 1] : 0), I: (r) => rhs[r] }, Si = { V: (k) => (k > 0 ? rhs[n + k - 1] : 0), I: (r) => rhs[n + r] };
      probes.forEach((p, k) => {
        let re = NaN, im = NaN;
        if (p.id.startsWith('w:')) {
          const e = net.edges.find((x) => 'w:' + x.scope + x.w.id === p.id);
          if (e) { re = Sr.V(e.a.node); im = Si.V(e.a.node); }
        } else {
          const el = els.get(p.id);
          if (el && el.def.measure) { try { re = el.def.measure(el, Sr).v; im = el.def.measure(el, Si).v; } catch { /* ignore */ } }
        }
        const a = Math.hypot(re, im), none = !(a > 1e-10);          // (below −200 dB: nothing of the source gets there)
        mags[k].push(none ? NaN : 20 * Math.log10(a));
        phs[k].push(none ? NaN : (Math.atan2(im, re) * 180) / Math.PI);
      });
    }
    // phase: unwrapped along the frequencies
    for (const ph of phs) for (let i = 1; i < ph.length; i++) { if (!Number.isFinite(ph[i]) || !Number.isFinite(ph[i - 1])) continue; while (ph[i] - ph[i - 1] > 180) ph[i] -= 360; while (ph[i] - ph[i - 1] < -180) ph[i] += 360; }
    const skipped = this.probes(app).length - probes.length;
    const silent = probes.filter((p, k) => mags[k].every((v) => !Number.isFinite(v))).map((p) => p.label);
    return { freqs, series: probes.map((p, k) => ({ ...p, mag: mags[k], ph: phs[k] })), skipped, silent };
  },
};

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
  get cfg() { return this.app.analysisCfg(); }
  get mode() { return this.cfg.mode; }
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
    const again = this.pill('Run again', () => this.run());
    again.title = 'Work it out again';
    const csv = this.pill('Copy CSV', () => this.copyCsv());
    csv.title = 'Copy the results as comma-separated values';
    this.tools.append(again, csv);
    const g = this.group(this.body);
    if (this.mode === 'op') {
      this.note(g, 'Capacitors open, inductors shorted, every source at its DC value (a function generator at its offset).');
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
      this.note(g, 'Small-signal, around the operating point. Every function generator and waveform-generator output is a 1 V source, so each curve is the gain from it.');
    }
    this.out = document.createElement('div');
    this.out.className = 'an-out';
    this.body.appendChild(this.out);
    this.showResult();
  }
  run() {
    const t0 = performance.now();
    let res;
    try { res = this.mode === 'op' ? Analysis.op(this.app) : this.mode === 'dc' ? Analysis.dc(this.app, { src: this.cfg.dcSrc, start: this.cfg.dcStart, stop: this.cfg.dcStop, n: this.cfg.dcN }) : this.mode === 'ac' ? Analysis.ac(this.app, { f0: this.cfg.acF0, f1: this.cfg.acF1, ppd: this.cfg.acPpd }) : null; }
    catch (e) { console.error(e); res = { error: `The analysis failed: ${e.message || e}` }; }
    if (res) { res.ms = performance.now() - t0; res.mode = this.mode; }
    this.result = res;
    this.net = this.app.net;
    if (this.out) this.showResult();
  }
  showResult() {
    const r = this.result, out = this.out;
    if (!out) return;
    out.textContent = '';
    this.cv = null;
    if (!r || r.mode !== this.mode) return;
    if (r.error) { const p = document.createElement('p'); p.className = 'an-msg'; p.textContent = r.error; out.appendChild(p); return; }
    if (this.mode === 'op') {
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
        for (const [k, v] of part.rows) this.row(g, k, Object.assign(document.createElement('b'), { className: 'an-val', textContent: v }));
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
    if (r.bad) this.note(out, `${r.bad} point${r.bad > 1 ? 's' : ''} didn’t settle fully.`);
    this.plotDirty = true;
  }
  draw() {
    const r = this.result;
    if (!this.cv || !r || r.error || r.mode !== this.mode) return;
    const f = this.fit(this.cv);
    if (!f) return;
    const { ctx, W, H } = f, ink2 = this.css('--ink-2'), grid = this.css('--scope-grid');
    ctx.font = `500 10.5px ${FONT}`;
    if (this.mode === 'dc') {
      const vs = r.series.filter((s) => s.kind === 'v'), is = r.series.filter((s) => s.kind === 'i');
      plotXY(ctx, { x: 52, y: 8, w: W - 104, h: H - 30 }, { xs: r.xs, xUnit: r.src.unit, left: vs, leftUnit: 'V', right: is, rightUnit: 'A', grid, ink: ink2, hover: this.hoverAt, tip: this.css('--tip'), tipInk: this.css('--tip-ink'), xLabel: r.src.label });
    } else {
      const top = { x: 52, y: 8, w: W - 70, h: (H - 46) * 0.55 }, bot = { x: 52, y: top.y + top.h + 18, w: W - 70, h: (H - 46) * 0.45 };
      plotXY(ctx, top, { xs: r.freqs, log: true, xUnit: 'Hz', left: r.series.map((s) => ({ ...s, y: s.mag })), leftUnit: 'dB', grid, ink: ink2, hover: this.hoverAt, tip: this.css('--tip'), tipInk: this.css('--tip-ink'), noXLabels: true, dbAxis: true });
      plotXY(ctx, bot, { xs: r.freqs, log: true, xUnit: 'Hz', left: r.series.map((s) => ({ ...s, y: s.ph })), leftUnit: '°', grid, ink: ink2, hover: this.hoverAt, tip: this.css('--tip'), tipInk: this.css('--tip-ink'), phaseAxis: true, quietTip: true });
    }
  }
  async copyCsv() {
    const r = this.result;
    if (!r || r.error) return;
    let rows;
    if (this.mode === 'op') rows = [['Part', 'Quantity', 'Value'], ...r.probes.map((p) => ['Probe', p.label, p.value]), ...r.parts.flatMap((p) => p.rows.map(([k, v]) => [p.name, k, v]))];
    else if (this.mode === 'dc') rows = [[r.src.label, ...r.series.map((s) => s.label)], ...r.xs.map((x, i) => [x, ...r.series.map((s) => s.y[i])])];
    else rows = [['Frequency (Hz)', ...r.series.flatMap((s) => [`${s.label} (dB)`, `${s.label} (°)`])], ...r.freqs.map((x, i) => [x, ...r.series.flatMap((s) => [s.mag[i], s.ph[i]])])];
    const text = rows.map((row) => row.map((v) => (typeof v === 'string' && /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(',')).join('\n');
    try { await navigator.clipboard.writeText(text); this.app.toast('Results copied as CSV'); } catch { this.app.toast('This browser doesn’t allow copying here'); }
  }
}

/* A plot of series against x (linear or logarithmic), with a left and an optional right axis, and
   a readout where the pointer is. */
function plotXY(ctx, R, o) {
  const xs = o.xs, n = xs.length;
  if (!n) return;
  const lx = o.log ? (v) => Math.log10(v) : (v) => v;
  const x0 = lx(xs[0]), x1 = lx(xs[n - 1]) === x0 ? x0 + 1 : lx(xs[n - 1]);
  const X = (v) => R.x + ((lx(v) - x0) / (x1 - x0)) * R.w;
  const range = (list, phase, db) => {
    let lo = Infinity, hi = -Infinity;
    for (const s of list) for (const v of s.y) if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    if (!Number.isFinite(lo)) return null;
    if (phase) { const step = 45; lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step; if (hi - lo < 90) { lo -= 45; hi += 45; } return [lo, hi, step]; }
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
      ctx.strokeStyle = s.color; ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.setLineDash(dashed ? [6, 4] : []);
      ctx.beginPath();
      let pen = false;
      for (let i = 0; i < n; i++) { const v = s.y[i]; if (!Number.isFinite(v)) { pen = false; continue; } const px = X(xs[i]), py = Y(r, v); if (pen) ctx.lineTo(px, py); else { ctx.moveTo(px, py); pen = true; } }
      ctx.stroke();
    }
    ctx.setLineDash([]);
  };
  if (L) draw(o.left, L, false);
  if (Rr) draw(o.right, Rr, true);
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
      for (const s of o.left || []) lines.push([`${s.label}: ${o.leftUnit === 'dB' ? `${s.y[best].toFixed(2)} dB${s.ph ? `, ${s.ph[best].toFixed(1)}°` : ''}` : fmtSI(s.y[best], o.leftUnit, 4)}`, s.color]);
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
