'use strict';
// Analyses that work the circuit out many times over, each time a little different (js/analysis.js has the others):
//   Parameter sweep   one value of one part goes from a start to a stop: a curve for each value it takes, of a run in time, a DC sweep or an
//                     AC sweep; or, of the operating point, the probes against the value itself.
//   Monte Carlo       every part's value is drawn from its tolerance, for as many copies of the circuit as asked for: all their curves, and how
//                     far a figure taken from them spreads (with the share of them within limits).
//
// A run changes the parts' values for no longer than it takes to work out a slice of it (apply, undo), and never the circuit's file, its undo
// history or the running simulation. The tolerances are the circuit's (settings.mc: a share for each kind of part, and of single parts by id).

/* What a tolerance is of, by kind: { type: the value's key }. */
const TOL_KINDS = [
  { k: 'r', label: 'Resistors', def: 5, of: { resistor: 'r', pot: 'r', dualpot: 'r', ldr: 'r10', ntc: 'r25' } },
  { k: 'c', label: 'Capacitors', def: 10, of: { capacitor: 'c' } },
  { k: 'l', label: 'Inductors', def: 10, of: { inductor: 'l', transformer: 'l', cttransformer: 'l' } },
  { k: 's', label: 'Semiconductors', def: 20, of: { npn: 'beta', pnp: 'beta', nmos: 'k', pmos: 'k', njf: 'idss', pjf: 'idss', zener: 'vz' } },
  { k: 'v', label: 'Sources', def: 0, of: { dc: 'v', rail: 'v', isrc: 'i', ac: 'amp', iac: 'amp' } },
];
const SWEPT = [{ v: 'tran', label: 'Time domain' }, { v: 'op', label: 'DC operating point' }, { v: 'dc', label: 'DC sweep' }, { v: 'ac', label: 'AC sweep' }];
ANALYSES.push({ v: 'step', label: 'Parameter sweep', sub: 'A curve for each value of a part' }, { v: 'mc', label: 'Monte Carlo', sub: 'What the parts’ tolerances do' });
ANALYSIS_ICONS.step = '<svg viewBox="0 0 24 24"><path d="M4 4v16h16"/><path d="M6 17c5 0 6-3 14-3M6 17c5 0 6-7 14-7M6 17c4 0 5-11 14-11"/></svg>';
ANALYSIS_ICONS.mc = '<svg viewBox="0 0 24 24"><path d="M3 20h18"/><path d="M6 20v-4M9 20v-8M12 20V6M15 20v-8M18 20v-4"/></svg>';
const MANY = (mode) => mode === 'step' || mode === 'mc' || mode === 'ctl';          // (analyses with a window of their own making)
const panelOf = (mode) => (mode === 'ctl' ? ControlPanel : SweepPanel);             // (js/control.js)
/** Numbers at random, the same ones for the same seed. */
const randomOf = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const Sweep = {
  /** Every part of the circuit and of its sheets: { id, c, label }. */
  parts: (app) => (app.net?.elements || []).filter((e) => !e.internal && !e.def.annotation).map((e) => ({ id: e.id, c: e.c, def: e.def, label: `${e.c.name || e.def.name}${e.scope ? `  ·  ${sheetPathName(app, e.scope)}` : ''}` })),
  /** The values of a part that are numbers. */
  numbers: (p) => p.def.props.filter((q) => !q.hidden && (!q.type || q.type === 'range') && Number.isFinite(+(p.c.props[q.key] ?? q.def)) && (!q.when || q.when(p.c.props))),

  /* ---- tolerances ---- */
  tol(app) { const s = app.root.settings, t = s.mc && typeof s.mc === 'object' ? s.mc : {}; return { kinds: Object.fromEntries(TOL_KINDS.map((k) => [k.k, clamp(num(t.kinds?.[k.k], k.def), 0, 95)])), parts: t.parts && typeof t.parts === 'object' ? t.parts : {} }; },
  setTol(app, kind, id, v) {
    const t = this.tol(app);
    if (kind) t.kinds[kind] = clamp(v, 0, 95); else { t.parts = { ...t.parts }; if (v === null) delete t.parts[id]; else t.parts[id] = clamp(v, 0, 95); }
    app.root.settings.mc = t; app.commit();
  },
  /** The parts that have a tolerance: [{ part, kind, key, tol (%), own }]. */
  loose(app) {
    const t = this.tol(app), out = [];
    for (const p of this.parts(app)) { const k = TOL_KINDS.find((q) => q.of[p.c.type]); if (k) { const own = Number.isFinite(+t.parts[p.id]); out.push({ part: p, kind: k.k, key: k.of[p.c.type], tol: own ? +t.parts[p.id] : t.kinds[k.k], own }); } }
    return out;
  },

  /* ---- one circuit worked out: a generator, that gives way now and then ---- */
  /** gives { xs, ys: a list of values for each probe, y2 (phases) } or { error }. */
  *once(app, of, cfg, probes) {
    if (of === 'op') {
      const sim = Analysis.make(app), r = Analysis.settle(sim);
      return r.ok ? { xs: [0], ys: probes.map((p) => [Analysis.read(sim, p)]) } : { error: r.error };
    }
    if (of === 'dc') { const r = Analysis.dc(app, { src: cfg.dcSrc, start: cfg.dcStart, stop: cfg.dcStop, n: Math.min(num(cfg.dcN, 101), 201) }); return r.error ? r : { xs: r.xs, ys: r.series.map((s) => s.y), src: r.src }; }
    if (of === 'ac') { const r = Analysis.ac(app, { f0: cfg.acF0, f1: cfg.acF1, ppd: cfg.acPpd, most: 400 }); return r.error ? r : { rough: r.rough, xs: r.freqs, ys: r.series.map((s) => s.mag), y2: r.series.map((s) => s.ph) }; }
    const s = app.root.settings, T = this.time(app, cfg), sim = new Simulator(), M = 400;
    sim.dt = Math.max(Math.min(s.dt, T / M), T / 20000); sim.trap = app.sim.trap; sim.adaptive = app.sim.adaptive;
    sim.setNetlist(buildNetlist(app.root));
    const N = Math.max(M, Math.round(T / sim.dt)), every = N / M, xs = [], ys = probes.map(() => []);
    for (let i = 0, next = 1; i < N; i++) {
      if (!sim.step()) return { error: sim.error };
      if (i + 1 >= next - 1e-9) { xs.push(sim.t); probes.forEach((p, k) => ys[k].push(Analysis.read(sim, p))); next += every; }
      if (!(i & 15)) yield;
    }
    return { xs, ys };
  },
  time: (app, cfg) => clamp(num(cfg.tranT, 0) > 0 ? +cfg.tranT : app.root.settings.dt * 2000, 1e-9, 1e4),

  /** All of them, a slice at a time. runs: [{ label, set: [[component, key, value], …] }]; tell(done, all) as it goes; stop(): given up? */
  async many(app, runs, of, cfg, probes, tell, stop) {
    const out = [], pause = () => new Promise((r) => setTimeout(r, 0));
    for (let i = 0; i < runs.length; i++) {
      const run = runs[i], it = this.once(app, of, cfg, probes); let r = null, was = null;
      while (!r) {
        const t0 = performance.now();
        was = run.set.map(([c, k]) => c.props[k]);
        try {
          for (const [c, k, v] of run.set) c.props[k] = v;
          for (;;) { const q = it.next(); if (q.done) { r = q.value; break; } if (performance.now() - t0 > 24) break; }
        } catch (e) { console.error(e); r = { error: String(e.message || e) }; } finally { run.set.forEach(([c, k], j) => { c.props[k] = was[j]; }); }
        if (performance.now() - (this.last || 0) > 24) { tell(i + (r ? 1 : 0.5), runs.length); await pause(); this.last = performance.now(); if (stop()) return null; }
      }
      if (r.error && !i) return { error: r.error };                // (as it stands, it can't be worked out at all)
      out.push({ ...run, ...r });
    }
    return out;
  },
  stats(v) {
    const a = v.filter(Number.isFinite), n = a.length;
    if (!n) return null;
    const mean = a.reduce((s, x) => s + x, 0) / n;
    return { n, mean, sd: Math.sqrt(a.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, n - 1)), min: Math.min(...a), max: Math.max(...a) };
  },
  /* The curves of an AC sweep have points of their own each, closer together where each one bends. What they are read at, all of them: */
  axis(r) { return r.axis ||= r.of === 'ac' && r.mode === 'step' ? [...new Set(r.runs.flatMap((q) => q.xs))].sort((a, b) => a - b) : r.runs[0].xs; },
  /** The value of a curve at the frequency f, between its points. */
  between(xs, y, f) {
    let a = 0, b = xs.length - 1;
    if (f <= xs[0]) return y[0]; if (f >= xs[b]) return y[b];
    while (b - a > 1) { const m = (a + b) >> 1; if (xs[m] <= f) a = m; else b = m; }
    return xs[a] === f ? y[a] : y[a] + ((y[b] - y[a]) * Math.log(f / xs[a])) / Math.log(xs[b] / xs[a]);
  },
  /** The value of the run q's curve y at the i-th point of the axis. */
  look(r, q, y, i) { return r.of === 'ac' ? this.between(q.xs, y, this.axis(r)[i]) : y[i]; },
  /* A figure taken from a curve. */
  FIGURES: [
    { v: 'at', label: 'Value at the mark' }, { v: 'max', label: 'Highest value' }, { v: 'min', label: 'Lowest value' }, { v: 'mean', label: 'Mean', of: ['tran', 'dc'] }, { v: 'f3', label: '−3 dB frequency', of: ['ac'] },
  ],
  figure(kind, xs, y, at) {
    const ok = y.filter(Number.isFinite);
    if (!ok.length) return NaN;
    if (kind === 'max') return Math.max(...ok);
    if (kind === 'min') return Math.min(...ok);
    if (kind === 'mean') return ok.reduce((s, x) => s + x, 0) / ok.length;
    if (kind === 'f3') {                                           // (from the peak upwards; a high-pass: downwards)
      const top = Math.max(...ok), p = y.indexOf(top), lim = top - 3.0103, cross = (i, j) => xs[i] * (xs[j] / xs[i]) ** ((lim - y[i]) / (y[j] - y[i]));
      const up = () => { let q = p; for (let i = p; i < y.length; i++) if (y[i] >= top - 0.01) q = i; for (let i = q + 1; i < y.length; i++) if (y[i] < lim) return cross(i - 1, i); return NaN; };
      const down = () => { for (let i = p - 1; i >= 0; i--) if (y[i] < lim) return cross(i + 1, i); return NaN; };
      const u = up(); return Number.isFinite(u) ? u : down();
    }
    return y[clamp(at, 0, y.length - 1)];
  },
};

/* ---------- in the analysis window ---------- */

const SweepPanel = {
  controls(pn, g) {
    const cfg = pn.cfg, app = pn.app, mc = pn.mode === 'mc', of = cfg.manyOf || 'tran';
    pn.row(g, mc ? 'Repeat' : 'Plot', pn.dd(SWEPT, of, (v) => { cfg.mark = null; pn.setCfg('manyOf', v); }));
    if (!mc) {
      const parts = Sweep.parts(app).filter((p) => Sweep.numbers(p).length), p = parts.find((q) => q.id === cfg.stepId) || parts.find((q) => q.c.type === 'resistor') || parts[0];
      if (!p) { pn.note(g, 'There is no part with a value to sweep.'); return; }
      const keys = Sweep.numbers(p), q = keys.find((x) => x.key === cfg.stepKey) || keys.find((x) => x.key === p.def.key) || keys[0], now = +(p.c.props[q.key] ?? q.def), same = cfg.stepId === p.id && cfg.stepKey === q.key;
      // (for a value not swept yet: from half of it to twice as much)
      const [a, b] = this.range(cfg, p, q, now, same);
      pn.row(g, 'Part', pn.dd(parts.map((x) => ({ v: x.id, label: x.label })), p.id, (v) => { cfg.stepKey = null; cfg.stepA = cfg.stepB = null; pn.setCfg('stepId', v); }));
      if (keys.length > 1) pn.row(g, 'Value', pn.dd(keys.map((x) => ({ v: x.key, label: x.label })), q.key, (v) => { cfg.stepId = p.id; cfg.stepA = cfg.stepB = null; pn.setCfg('stepKey', v); }));
      const set = (k, v) => { cfg.stepId = p.id; cfg.stepKey = q.key; if (cfg.stepA == null) cfg.stepA = a; if (cfg.stepB == null) cfg.stepB = b; pn.setCfg(k, v); };
      pn.row(g, 'From', pn.number(a, q.unit || '', (v) => set('stepA', v), { min: q.min, max: q.max }));
      pn.row(g, 'To', pn.number(b, q.unit || '', (v) => set('stepB', v), { min: q.min, max: q.max }));
      pn.row(g, 'Steps', pn.dd((of === 'op' ? [11, 21, 51, 101] : [2, 3, 5, 7, 11, 21]).map((v) => ({ v, label: String(v) })), this.count(cfg, of), (v) => set(of === 'op' ? 'stepNop' : 'stepN', v)));
      pn.row(g, 'Spacing', pn.seg([{ v: 'lin', label: 'Even' }, { v: 'log', label: 'Logarithmic' }], cfg.stepLog ? 'log' : 'lin', (v) => set('stepLog', v === 'log')));
    } else {
      pn.row(g, 'Circuits', pn.dd([20, 50, 100, 200, 500, 1000].map((v) => ({ v, label: String(v) })), num(cfg.mcN, 100), (v) => pn.setCfg('mcN', v)));
      pn.row(g, 'Spread', pn.seg([{ v: 'even', label: 'Even' }, { v: 'bell', label: 'Bell curve' }], cfg.mcBell === false ? 'even' : 'bell', (v) => pn.setCfg('mcBell', v === 'bell')));
    }
    if (of === 'tran') pn.row(g, 'Time', pn.number(Sweep.time(app, cfg), 's', (v) => { cfg.mark = null; pn.setCfg('tranT', v); }, { min: 1e-9 }));
    if (of === 'dc') {
      const srcs = Analysis.sources(app), cur = srcs.find((s) => s.id === cfg.dcSrc) || srcs[0];
      if (cur) { pn.row(g, 'Source', pn.dd(srcs.map((s) => ({ v: s.id, label: s.label })), cur.id, (v) => pn.setCfg('dcSrc', v))); pn.row(g, 'Source from', pn.number(num(cfg.dcStart, 0), cur.unit, (v) => pn.setCfg('dcStart', v))); pn.row(g, 'Source to', pn.number(num(cfg.dcStop, 10), cur.unit, (v) => pn.setCfg('dcStop', v))); }
    }
    if (of === 'ac') { pn.row(g, 'Frequency from', pn.number(num(cfg.acF0, 10), 'Hz', (v) => pn.setCfg('acF0', v), { min: 1e-3 })); pn.row(g, 'Frequency to', pn.number(num(cfg.acF1, 1e6), 'Hz', (v) => pn.setCfg('acF1', v), { min: 1e-3 })); }
  },
  count: (cfg, of) => (of === 'op' ? num(cfg.stepNop, 51) : num(cfg.stepN, 5)),
  range(cfg, p, q, now, same) {
    const lim = (v) => Math.min(q.max ?? Infinity, Math.max(q.min ?? -Infinity, v)), sg = (v) => +(+v).toPrecision(3);
    const a = same && cfg.stepA != null ? +cfg.stepA : q.type === 'range' ? q.min : now ? lim(sg(now / 2)) : 0, b = same && cfg.stepB != null ? +cfg.stepB : q.type === 'range' ? q.max : now ? lim(sg(now * 2)) : 1;
    return [a, b];
  },
  tolerances(pn) {
    const app = pn.app, t = Sweep.tol(app), loose = Sweep.loose(app), kinds = TOL_KINDS.filter((k) => loose.some((l) => l.kind === k.k)), g = pn.group(pn.body, 'Tolerances');
    if (!kinds.length) { pn.note(g, 'No part here has a tolerance.'); return; }
    const change = (fn) => { fn(); pn.build(); pn.run(); };
    for (const k of kinds) pn.row(g, k.label, pn.number(t.kinds[k.k], '± %', (v) => change(() => Sweep.setTol(app, k.k, null, v)), { min: 0, max: 95 }));
    const more = pn.pill(pn.each ? 'Hide the parts' : 'Part by part…', () => { pn.each = !pn.each; pn.build(); }, false, 'quiet'); pn.row(g, `${loose.length} parts`, more);
    if (pn.each) for (const l of loose) {
      const r = pn.row(g, `${l.part.label}`, l.own ? pn.pill('As the rest', () => change(() => Sweep.setTol(app, null, l.part.id, null)), false, 'quiet') : null, pn.number(l.tol, '± %', (v) => change(() => Sweep.setTol(app, null, l.part.id, v)), { min: 0, max: 95 }));
      r.classList.toggle('own', l.own);
    }
    pn.note(g, 'A bell curve has nearly all of them (99.7%) within the tolerance, most near the middle.');
  },

  /* ---- running ---- */
  async run(pn, again) {
    const cfg = pn.cfg, app = pn.app, mode = pn.mode, of = cfg.manyOf || 'tran', job = pn.job = {}, probes = Analysis.probes(app).filter((p) => of !== 'ac' || p.kind === 'v'), fail = (error) => { pn.result = { mode, error }; pn.showResult(); };
    if (!probes.length) return fail('No probes yet. Select a part or a wire and choose Scope voltage (or Scope current): those are what is plotted.');
    let runs, step = null;
    if (mode === 'step') {
      const parts = Sweep.parts(app).filter((p) => Sweep.numbers(p).length), p = parts.find((q) => q.id === cfg.stepId) || parts.find((q) => q.c.type === 'resistor') || parts[0];
      if (!p) return fail('There is no part with a value to sweep.');
      const keys = Sweep.numbers(p), q = keys.find((x) => x.key === cfg.stepKey) || keys.find((x) => x.key === p.def.key) || keys[0], [a, b] = this.range(cfg, p, q, +(p.c.props[q.key] ?? q.def), cfg.stepId === p.id && cfg.stepKey === q.key), N = this.count(cfg, of);
      const log = cfg.stepLog && a > 0 && b > 0, vs = range(N, (i) => (log ? a * (b / a) ** (i / (N - 1)) : a + ((b - a) * i) / (N - 1))).map((v) => (q.int ? Math.round(v) : +v.toPrecision(12)));
      if (a === b) return fail('The sweep starts and stops at the same value.');
      step = { part: p.label, label: q.label, unit: q.unit || '', log };
      runs = vs.map((v) => ({ value: v, label: fmtSI(v, q.unit || '', 4), set: [[p.c, q.key, v]] }));
    } else {
      const loose = Sweep.loose(app).filter((l) => l.tol > 0);
      if (!loose.length) return fail('Every tolerance is 0: all the circuits would be the same.');
      if (again || !pn.seed) pn.seed = (Math.random() * 2 ** 31) | 0;
      const rnd = randomOf(pn.seed), bell = cfg.mcBell !== false, draw = () => (bell ? clamp(Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd()) / 3, -1.5, 1.5) : 2 * rnd() - 1);
      runs = [{ label: 'As drawn', set: [] }, ...range(clamp(num(cfg.mcN, 100), 2, 1000), (i) => ({ label: `#${i + 1}`, set: loose.map((l) => { const v = +(l.part.c.props[l.key] ?? l.part.def.props.find((q) => q.key === l.key).def); return [l.part.c, l.key, v * (1 + (l.tol / 100) * draw())]; }) }))];
    }
    pn.result = { mode, busy: 0 }; pn.showResult();
    const t0 = performance.now(), done = await Sweep.many(app, runs, of, cfg, probes, (i, n) => { if (pn.job === job && pn.bar) { pn.bar.style.width = `${(100 * i) / n}%`; pn.barText.textContent = `${Math.floor(i)} / ${n}`; } }, () => pn.job !== job);
    if (!done || pn.job !== job) return undefined;
    if (done.error) return fail(done.error);
    const bad = done.filter((r) => r.error).length, good = done.filter((r) => !r.error);
    // (a phase is the same a whole turn further: every circuit's begins where the first one's does)
    if (of === 'ac') for (const q of good) q.y2.forEach((y, k) => { const at = (a) => a.find(Number.isFinite), d = 360 * Math.round((at(y) - at(good[0].y2[k])) / 360); if (d) q.y2[k] = y.map((v) => v - d); });
    pn.result = { mode, of, probes, runs: good, bad, step, src: good[0].src, ms: performance.now() - t0 };
    pn.showResult();
    return undefined;
  },

  /* ---- what came of it ---- */
  show(pn, out) {
    const r = pn.result, cfg = pn.cfg;
    if (r.busy !== undefined) {
      const box = document.createElement('div'); box.className = 'an-busy'; box.innerHTML = '<div><i></i></div>'; pn.bar = box.querySelector('i'); pn.barText = document.createElement('span'); pn.barText.dataset.l10n = 'off';
      box.append(pn.barText, pn.pill('Stop', () => { pn.job = null; pn.result = null; pn.showResult(); }, false, 'quiet')); out.appendChild(box); return;
    }
    const line = r.mode === 'step' && r.of === 'op';                                       // (the value itself across, the probes up)
    if (r.of !== 'op' || line) {
      pn.cv = pn.screen(out, r.of === 'ac' ? 440 : 360); pn.hoverAt = null; pn.bg = null;
      pn.cv.addEventListener('pointermove', (e) => { const b = pn.cv.getBoundingClientRect(); pn.hoverAt = (e.clientX - b.left) / b.width; pn.plotDirty = true; });
      pn.cv.addEventListener('pointerleave', () => { pn.hoverAt = null; pn.plotDirty = true; });
      if (r.mode === 'mc') pn.cv.addEventListener('click', (e) => { const b = pn.cv.getBoundingClientRect(), q = (e.clientX - b.left - 52) / (b.width - this.right(r)); cfg.mark = r.of === 'ac' ? clamp(q, 0, 1) : this.indexAt(r, q) / Math.max(1, r.runs[0].xs.length - 1); cfg.mcFig = 'at'; pn.app.saveSettings(); this.statistics(pn); pn.plotDirty = true; });
      const keys = document.createElement('div'); keys.className = 'imeas';
      const key = (color, text, own) => { const s = document.createElement('span'), i = document.createElement('i'), t = document.createElement('em'); i.style.background = color; t.textContent = text; if (own) t.dataset.l10n = 'off'; s.append(i, t); keys.appendChild(s); };
      if (r.mode === 'step' && !line) { if (r.probes.length > 1) for (const p of r.probes) key(p.color, p.label, true); r.runs.forEach((q, i) => key(this.colour(r, 0, i), q.label, true)); } else for (const p of r.probes) key(p.color, p.label, true);
      out.appendChild(keys);
    }
    if (r.mode === 'step') pn.note(out, `${r.step.part} — ${r.step.label}`);
    if (r.runs.some((q) => q.rough)) pn.note(out, ROUGH);
    if (r.bad) pn.note(out, `${r.bad} of the circuits couldn’t be worked out: they are left out.`);
    if (r.mode === 'mc') { pn.stat = document.createElement('div'); out.appendChild(pn.stat); this.statistics(pn); }
    pn.plotDirty = true;
  },
  right: (r) => (r.of === 'ac' || (r.mode === 'step' && r.of === 'op' && !r.probes.some((p) => p.kind === 'i')) ? 70 : 104),
  /** Which point of the curves is at a share of the plot's width. */
  indexAt(r, q) {
    const xs = r.mode === 'step' && r.of === 'op' ? r.runs.map((s) => s.value) : Sweep.axis(r), log = r.of === 'ac' || (r.mode === 'step' && r.of === 'op' && r.step?.log), L = (v) => (log ? Math.log10(v) : v), x = L(xs[0]) + clamp(q, 0, 1) * (L(xs[xs.length - 1]) - L(xs[0]));
    let best = 0; for (let i = 1; i < xs.length; i++) if (Math.abs(L(xs[i]) - x) < Math.abs(L(xs[best]) - x)) best = i;
    return best;
  },
  colour(r, k, i) {
    const n = r.runs.length;
    if (r.probes.length === 1) return `hsl(${Math.round(215 - (215 * i) / Math.max(1, n - 1))} 78% 52%)`;
    const [a, b, c] = hexToRgb(r.probes[k].color); return `rgba(${a}, ${b}, ${c}, ${(0.3 + (0.7 * i) / Math.max(1, n - 1)).toFixed(2)})`;
  },
  draw(pn) {
    const r = pn.result;
    if (!pn.cv || !r.runs) return;
    const f = pn.fit(pn.cv); if (!f) return;
    const { ctx, W, H } = f, line = r.mode === 'step' && r.of === 'op', ink = pn.css('--ink-2'), ac = r.of === 'ac', xs = line ? r.runs.map((q) => q.value) : Sweep.axis(r), log = ac || !!r.step?.log && line;
    const plots = ac ? [{ x: 52, y: 8, w: W - 70, h: (H - 46) * 0.55 }, { x: 52, y: 26 + (H - 46) * 0.55, w: W - 70, h: (H - 46) * 0.45 }] : [{ x: 52, y: 8, w: W - this.right(r), h: H - 30 }];
    // All the curves take a while: they are drawn once, and what follows the pointer over them.
    const sig = `${W}x${H}:${pn.css('--scope-grid')}`;
    if (!pn.bg || pn.bgOf !== r || pn.bgSig !== sig) {
      ctx.font = `500 10.5px ${FONT}`;
      const list = (kind, key) => (line ? r.probes.map((p, k) => ({ p, color: p.color, y: r.runs.map((q) => q.ys[k][0]) })) : r.mode === 'mc' ? r.probes.flatMap((p, k) => { const [a, b, c] = hexToRgb(p.color); return [...r.runs.slice(1).map((q) => ({ p, color: `rgba(${a}, ${b}, ${c}, ${clamp(12 / r.runs.length, 0.06, 0.5)})`, x: q.xs, y: q[key][k] })), { p, color: p.color, x: r.runs[0].xs, y: r.runs[0][key][k] }]; }) : r.probes.flatMap((p, k) => r.runs.map((q, i) => ({ p, color: this.colour(r, k, i), x: q.xs, y: q[key][k] })))).filter((s) => s.p.kind === kind);
      const base = { xs, log, grid: pn.css('--scope-grid'), ink };
      if (ac) { plotXY(ctx, plots[0], { ...base, xUnit: 'Hz', left: list('v', 'ys'), leftUnit: 'dB', noXLabels: true, dbAxis: true }); plotXY(ctx, plots[1], { ...base, xUnit: 'Hz', left: list('v', 'y2'), leftUnit: '°', phaseAxis: true }); }
      else plotXY(ctx, plots[0], { ...base, xUnit: line ? r.step.unit : r.of === 'dc' ? r.src.unit : 's', left: list('v', 'ys'), leftUnit: this.unit(pn, r.probes.find((p) => p.kind === 'v')), right: list('i', 'ys'), rightUnit: 'A' });
      pn.bg = document.createElement('canvas'); pn.bg.width = pn.cv.width; pn.bg.height = pn.cv.height; pn.bg.getContext('2d').drawImage(pn.cv, 0, 0); pn.bgOf = r; pn.bgSig = sig;
    } else { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(pn.bg, 0, 0); ctx.restore(); }
    const L = (v) => (log ? Math.log10(v) : v), R = plots[0], X = (i) => R.x + ((L(xs[i]) - L(xs[0])) / (L(xs[xs.length - 1]) - L(xs[0]) || 1)) * R.w, bar = (i, dash) => { ctx.save(); ctx.strokeStyle = ink; ctx.globalAlpha = dash ? 0.9 : 0.5; ctx.setLineDash(dash ? [4, 3] : []); for (const q of plots) { ctx.beginPath(); ctx.moveTo(X(i), q.y); ctx.lineTo(X(i), q.y + q.h); ctx.stroke(); } ctx.restore(); };
    if (r.mode === 'mc' && (pn.cfg.mcFig || 'at') === 'at') bar(this.mark(pn), true);
    if (pn.hoverAt === null) return;
    const i = this.indexAt(r, (pn.hoverAt * W - R.x) / R.w), xu = ac ? 'Hz' : line ? r.step.unit : r.of === 'dc' ? r.src.unit : 's', val = (p, v) => (ac ? `${v.toFixed(2)} dB` : this.said(v, this.unit(pn, p))), deg = (v) => `${v.toFixed(1)}°`, lines = [[fmtSI(xs[i], xu, 4), pn.css('--tip-ink')]];
    bar(i, false);
    r.probes.forEach((p, k) => {
      if (line) lines.push([`${p.label}: ${val(p, r.runs[i].ys[k][0])}`, p.color]);
      else if (r.mode === 'mc') {
        const of = (key, say) => { const s = Sweep.stats(r.runs.slice(1).map((q) => Sweep.look(r, q, q[key][k], i))); return s && `${say(Sweep.look(r, r.runs[0], r.runs[0][key][k], i))}  (${say(s.min)} … ${say(s.max)})`; }, a = of('ys', (v) => val(p, v)), b = ac && of('y2', deg);
        if (a) lines.push([`${p.label}: ${a}`, p.color]); if (a && b) lines.push([`${p.label}: ${b}`, p.color]);
      }
      else r.runs.slice(0, 24).forEach((q, j) => lines.push([`${r.probes.length > 1 ? p.label + ', ' : ''}${q.label}: ${val(p, Sweep.look(r, q, q.ys[k], i))}${ac ? `, ${deg(Sweep.look(r, q, q.y2[k], i))}` : ''}`, this.colour(r, k, j)]));
    });
    const most = Math.floor((H - 24) / 15), cut = lines.length > most ? [...lines.slice(0, most - 1), ['…', ink]] : lines;
    ctx.font = `500 11px ${FONT}`;
    const w = Math.max(...cut.map((l) => ctx.measureText(l[0]).width)) + 14, px = X(i), tx = clamp(px + w + 12 > R.x + R.w ? px - w - 8 : px + 8, 2, W - w - 2);
    ctx.fillStyle = pn.css('--tip'); ctx.beginPath(); ctx.roundRect(tx, R.y + 4, w, cut.length * 15 + 8, 7); ctx.fill(); ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    cut.forEach(([t, c], j) => { ctx.fillStyle = c; ctx.fillText(t, tx + 7, R.y + 9 + j * 15); });
  },
  /** What a probe is counted in: a signal's number has no unit. */
  unit: (pn, p) => (!p ? 'V' : p.kind !== 'v' ? 'A' : pn.app.scope.isSignal(p) ? '' : 'V'),
  said: (v, unit) => (unit === '' ? fmtNum(v, 4) : fmtSI(v, unit, 4)),
  /** The point the figure is taken at: the last, until one is chosen (of an AC sweep, the middle). */
  mark(pn) { const r = pn.result, m = pn.cfg.mark; return r.of === 'ac' ? this.indexAt(r, m == null ? 0.5 : +m || 0) : Math.round((r.runs[0].xs.length - 1) * (m == null ? 1 : clamp(+m || 0, 0, 1))); },
  /** How a figure of the circuits spreads: a histogram, its numbers, and how many are within limits. */
  statistics(pn) {
    const r = pn.result, cfg = pn.cfg, host = pn.stat, op = r.of === 'op', one = r.probes.length === 1;
    host.textContent = '';
    const g = pn.group(host, 'Spread'), k = Math.max(0, r.probes.findIndex((p) => p.id + p.kind === cfg.mcProbe)), p = r.probes[k], figs = Sweep.FIGURES.filter((f) => !f.of || f.of.includes(r.of)), fig = op ? 'at' : figs.some((f) => f.v === cfg.mcFig) ? cfg.mcFig : 'at';
    if (!one) pn.row(g, 'Probe', pn.dd(r.probes.map((q) => ({ v: q.id + q.kind, label: q.label })), p.id + p.kind, (v) => { cfg.mcProbe = v; pn.app.saveSettings(); this.statistics(pn); }));
    if (!op) pn.row(g, 'Of each curve', pn.dd(figs, fig, (v) => { cfg.mcFig = v; pn.app.saveSettings(); this.statistics(pn); pn.plotDirty = true; }));
    const at = this.mark(pn), xs = r.runs[0].xs, unit = fig === 'f3' ? 'Hz' : r.of === 'ac' ? 'dB' : this.unit(pn, p), show = (v) => (unit === 'dB' ? `${v.toFixed(3)} dB` : this.said(v, unit)), all = r.runs.map((q) => (fig === 'at' ? Sweep.look(r, q, q.ys[k], at) : Sweep.figure(fig, q.xs, q.ys[k]))), v = all.slice(1), s = Sweep.stats(v), val = (t) => Object.assign(document.createElement('b'), { className: 'an-val', textContent: t });
    if (!op && fig === 'at') pn.row(g, 'The mark is at', val(fmtSI(xs[at], r.of === 'ac' ? 'Hz' : r.of === 'dc' ? r.src.unit : 's', 4)));
    if (!s) { pn.note(g, 'No curve has this figure.'); return; }
    const cv = pn.screen(g, 170); cv.classList.add('an-hist');
    pn.row(g, 'As drawn', val(show(all[0]))); pn.row(g, 'Mean', val(show(s.mean))); pn.row(g, 'Standard deviation', val(show(s.sd) + (s.mean && unit !== 'dB' ? `  (${((100 * s.sd) / Math.abs(s.mean)).toFixed(2)}%)` : ''))); pn.row(g, 'Lowest and highest', val(`${show(s.min)} … ${show(s.max)}`));
    // The limits a circuit has to keep: the share that does.
    const L = (cfg.mcLim ||= {}), key = `${fig}:${unit}`, lim = L[key] ||= {}, box = (q) => pn.number(Number.isFinite(lim[q]) ? lim[q] : q === 'lo' ? s.min : s.max, unit === 'dB' ? 'dB' : unit, (x) => { lim[q] = x; pn.app.saveSettings(); this.statistics(pn); });
    pn.row(g, 'Lowest allowed', box('lo')); pn.row(g, 'Highest allowed', box('hi'));
    const lo = Number.isFinite(lim.lo) ? lim.lo : -Infinity, hi = Number.isFinite(lim.hi) ? lim.hi : Infinity, good = v.filter((x) => x >= lo && x <= hi).length;
    if (Number.isFinite(lo) || Number.isFinite(hi)) pn.row(g, 'Within the limits', val(`${((100 * good) / v.length).toFixed(1)}%  (${good} / ${v.length})`), pn.pill('No limits', () => { delete L[key]; pn.app.saveSettings(); this.statistics(pn); }, false, 'quiet'));
    requestAnimationFrame(() => {
      const f = pn.fit(cv); if (!f) return;
      const { ctx, W, H } = f, n = clamp(Math.round(Math.sqrt(s.n)), 6, 30), wide = s.max - s.min || Math.abs(s.max) * 1e-3 || 1, bins = new Array(n).fill(0), a = s.min;
      for (const x of v) if (Number.isFinite(x)) bins[Math.min(n - 1, Math.floor(((x - a) / wide) * n))]++;
      const top = Math.max(...bins), X = (x) => 14 + ((x - a) / wide) * (W - 28), bw = (W - 28) / n;
      bins.forEach((b, i) => { const mid = a + ((i + 0.5) / n) * wide, h = (b / top) * (H - 44); ctx.globalAlpha = mid >= lo && mid <= hi ? 0.85 : 0.25; ctx.fillStyle = p.color; ctx.beginPath(); ctx.roundRect(14 + i * bw + 1, H - 24 - h, bw - 2, h, 2); ctx.fill(); if (b && bw > 16) { ctx.globalAlpha = 1; ctx.fillStyle = pn.css('--ink-2'); ctx.font = `500 10px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(String(b), 14 + (i + 0.5) * bw, H - 26 - h); } });
      ctx.globalAlpha = 1; ctx.strokeStyle = ctx.fillStyle = pn.css('--ink-2'); ctx.beginPath(); ctx.moveTo(14, H - 23.5); ctx.lineTo(W - 14, H - 23.5); ctx.stroke();
      ctx.font = `500 10.5px ${FONT}`; ctx.textBaseline = 'top';
      [0, 0.5, 1].forEach((q) => { ctx.textAlign = q === 0 ? 'left' : q === 1 ? 'right' : 'center'; ctx.fillText(show(a + q * wide), 14 + q * (W - 28), H - 18); });
      if (all[0] >= a && all[0] <= a + wide) { ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(X(all[0]), 8); ctx.lineTo(X(all[0]), H - 24); ctx.stroke(); ctx.setLineDash([]); }
    });
  },
  csv(r) {
    if (!r.runs) return null;
    if (r.of === 'op') return [[r.mode === 'step' ? `${r.step.part} ${r.step.label}` : 'Circuit', ...r.probes.map((p) => p.label)], ...r.runs.map((q) => [r.mode === 'step' ? q.value : q.label, ...q.ys.map((y) => y[0])])];
    const head = r.of === 'ac' ? 'Frequency (Hz)' : r.of === 'dc' ? r.src.label : 'Time (s)', xs = Sweep.axis(r), all = (q, y) => xs.map((_, i) => Sweep.look(r, q, y, i)), cols = r.runs.flatMap((q) => r.probes.flatMap((p, k) => (r.of === 'ac' ? [[`${p.label} (dB) ${q.label}`, all(q, q.ys[k])], [`${p.label} (°) ${q.label}`, all(q, q.y2[k])]] : [[`${p.label} ${q.label}`, q.ys[k]]])));
    return [[head, ...cols.map((c) => c[0])], ...xs.map((x, i) => [x, ...cols.map((c) => c[1][i])])];
  },
};
