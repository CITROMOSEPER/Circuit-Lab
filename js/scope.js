'use strict';
// Multi-trace oscilloscope. Voltage traces share the left axis, current traces the right.


const PALETTE = ['#ff9f0a', '#0a84ff', '#30d158', '#ff375f', '#bf5af2', '#64d2ff', '#ffd60a', '#ac8e68'];
const HZ_SLACK = 0.15;
const XY_N = 8192;                    // X–Y: the moments kept to a screen, at most
const SCOPE_FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI Variable", "Segoe UI", system-ui, sans-serif';

class Scope {
  constructor(canvas, app) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.app = app;
    this.traces = [];
    this.timeDiv = 0.01;  // seconds per division
    this.frozen = false;
    this.cap = 2400;
    this.t = new Float64Array(this.cap);
    this.n = 0; this.head = 0;
    this.lastT = -Infinity;
    this.cursor = null;
    new ResizeObserver(() => { this.dirty = true; }).observe(canvas);
    canvas.addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(); this.cursor = e.clientX - r.left; this.cursorY = e.clientY - r.top; this.dirty = true; });
    canvas.addEventListener('pointerleave', () => { this.cursor = null; this.dirty = true; });
  }

  has(id, kind) { return this.traces.some((t) => t.id === id && t.kind === kind); }

  add(id, kind) {
    if (this.has(id, kind)) return false;
    const used = new Set(this.traces.map((t) => t.color));
    const color = PALETTE.find((c) => !used.has(c)) || PALETTE[this.traces.length % PALETTE.length];
    this.traces.push({ id, kind, color, data: new Float64Array(this.cap) });
    this.clear();
    return true;
  }
  remove(i) { this.traces.splice(i, 1); this.dirty = true; }
  clear() { for (const t of this.traces) t.hz = null; this.un = 0; this.ut = undefined; this.n = 0; this.head = 0; this.lastT = -Infinity; this.b0 = undefined; for (const t of this.traces) t.data.fill(0); this.xn = 0; this.xt = -Infinity; this.dirty = true; }

  serialize() { return { timeDiv: this.timeDiv, ...(this.split ? { split: true } : {}), ...(this.spec ? { spec: true } : {}), ...(this.count ? { count: true } : {}), ...(this.xy ? { xy: true } : {}), traces: this.traces.map((t) => ({ id: t.id, kind: t.kind, ...(t.across ? { x: true } : {}) })) }; }
  load(s) {
    this.traces = [];
    if (!s) return;
    if (s.timeDiv) this.timeDiv = s.timeDiv;
    this.split = !!s.split; this.spec = !!s.spec; this.count = !!s.count; this.xy = !!s.xy; this.app.showScopeXY?.(); this.app.showScopeSpec?.(); this.app.showScopeCount?.();
    this.app.showScopeSplit?.();
    const dd = document.getElementById('scope-tdiv');
    if (dd && dd.setValue) dd.setValue(this.timeDiv);
    for (const t of s.traces || []) { this.add(t.id, t.kind); if (t.x) this.setAcross(this.traces.find((q) => q.id === t.id && q.kind === t.kind)); }
  }

  /* X–Y: one trace goes across (the first, unless another was chosen), the others up. Each point has to be one moment: so the traces are kept once more
     for it, as they are at a step, not as the lowest and highest of a while. (Turned on, it starts with what the screen has.) */
  get across() { return this.traces.find((t) => t.across) || this.traces[0] || null; }
  setAcross(tr) { if (!tr) return; for (const t of this.traces) t.across = t === tr; this.dirty = true; }
  setXY(on) {
    this.xy = on; this.dirty = true; this.xn = 0; this.xt = -Infinity;
    if (on) for (let k = 0; k < this.n; k++) { const i = (this.head - this.n + k + this.cap) % this.cap; if (this.t[i] > this.xt) this.keepXY(this.t[i], (tr) => tr.data[i], true); }
  }
  keepXY(time, of, all) {
    if (time < this.xt) { this.xn = 0; this.xt = -Infinity; }
    if (!all && time - this.xt < ((this.timeDiv * 10) / XY_N) * 0.999) return;
    const i = this.xn++ % XY_N; (this.xts ||= new Float64Array(XY_N))[i] = this.xt = time;
    for (const tr of this.traces) (tr.p ||= new Float64Array(XY_N))[i] = of(tr);
    if (!all) this.dirty = true;
  }

  /* A wire's trace: its id is "w:" and the wire's (with its sheet's path). Its voltage is its node's;
     its current, the current through it (towards its second end, as reconstructed from the parts'). */
  wireOf(id) {
    const net = this.app.mainNet;
    if (!net) return null;
    if (this.wnet !== net) {
      this.wnet = net; this.wmap = new Map();
      for (const e of net.edges) { const k = 'w:' + e.scope + e.w.id; if (!this.wmap.has(k)) this.wmap.set(k, e); }
    }
    return this.wmap.get(id) || null;
  }
  wireValue(id, kind) {
    const e = this.wireOf(id);
    if (!e) return 0;
    if (kind === 'v') return this.app.sim.V(e.a.node);
    const w = e.w;
    return e.a.x === w.x1 && e.a.y === w.y1 ? e.I : -e.I;
  }

  /** prune traces of deleted parts */
  sync() {
    const ids = new Set((this.app.mainNet?.elements || []).map((e) => e.id));     // (ids of parts inside sheets carry their path)
    for (const e of this.app.mainNet?.edges || []) ids.add('w:' + e.scope + e.w.id);
    const before = this.traces.length;
    this.traces = this.traces.filter((t) => ids.has(t.id));
    if (this.traces.length !== before) { this.dirty = true; return true; }
    return false;
  }

  /* The screen is as wide as about a thousand moments. With more steps than that on it, each of them
     keeps the lowest and the highest value the trace reached in its time (as a real scope's peak
     detection does), so a wave too fast for the screen shows as a band, never as a slower wave that
     isn't there. */
  sample(time) {
    if (this.frozen || !this.traces.length) return;
    this.evenly(time); if (this.count) for (const tr of this.traces) this.tally(tr, time, tr.uv); if (this.xy) this.keepXY(time, (tr) => tr.uv);
    const bin = (this.timeDiv * 10) / (this.cap * 0.45);
    if (time < this.lastT) { this.lastT = -Infinity; this.b0 = undefined; }
    if (time - this.lastT < bin / 12) return;                  // (a dozen looks at each moment are plenty)
    this.lastT = time;
    const app = this.app;
    if (this.traces.some((t) => t.kind === 'i')) app.sim.catchUp();      // (the parts' currents: nothing else needs them now)
    if (this.traces.some((t) => t.kind === 'i' && t.id.startsWith('w:'))) app.sim.wireCurrents();   // (wire currents, fresh for this moment)
    if (this.b0 === undefined) { this.b0 = time; this.bn = 0; }
    for (const tr of this.traces) {
      let v = 0;
      if (tr.id.startsWith('w:')) v = this.wireValue(tr.id, tr.kind);
      else { const el = app.elById.get(tr.id); if (el) { const m = el.def.measure(el, app.sim); v = tr.kind === 'v' ? m.v : m.i; } }
      if (!this.bn || v < tr.lo) { tr.lo = v; tr.tlo = time; }
      if (!this.bn || v > tr.hi) { tr.hi = v; tr.thi = time; }
      tr.last = v;
    }
    this.bn++;
    const next = time + (app.sim.S?.dt || app.sim.dt || 0);
    if (next - this.b0 < bin * 0.999) return;                  // (this moment isn't over)
    if (this.bn === 1) this.push(time, (tr) => tr.last);
    else {
      const w = time - this.b0;
      this.push(this.b0 + w * 0.25, (tr) => (tr.tlo <= tr.thi ? tr.lo : tr.hi));
      this.push(this.b0 + w * 0.75, (tr) => (tr.tlo <= tr.thi ? tr.hi : tr.lo));
    }
    this.b0 = undefined;
    this.dirty = true;
  }
  /** A trace's value now. */
  now(tr) {
    if (tr.id.startsWith('w:')) return this.wireValue(tr.id, tr.kind);
    const el = this.app.elById.get(tr.id); if (!el) return 0; const m = el.def.measure(el, this.app.sim); return tr.kind === 'v' ? m.v : m.i;
  }
  /* For the spectrum the traces are kept a second way: at even distances in time (SPEC_N to a screen), each the mean of what happened in between,
     so that what is too fast to be shown fades out instead of coming back as something slow. */
  evenly(time) {
    const d = (this.timeDiv * 10) / SPEC_N;
    if (this.ut === undefined || time < this.ut - d) { this.ut = time; this.ul = time; this.un = 0; for (const tr of this.traces) { tr.us = 0; tr.uv = this.now(tr); (tr.u ||= new Float64Array(SPEC_N)); } return; }
    if (this.traces.some((t) => t.kind === 'i')) { this.app.sim.catchUp(); if (this.traces.some((t) => t.kind === 'i' && t.id.startsWith('w:'))) this.app.sim.wireCurrents(); }
    const vals = this.traces.map((tr) => this.now(tr)); let from = this.ul, n = 0;
    while (this.ut + d <= time && n++ < SPEC_N) {
      const e = this.ut + d, i = this.un % SPEC_N;
      this.traces.forEach((tr, k) => { const at = (x) => (time > this.ul ? tr.uv + ((vals[k] - tr.uv) * (x - this.ul)) / (time - this.ul) : vals[k]); tr.us += ((at(from) + at(e)) / 2) * (e - from); (tr.u ||= new Float64Array(SPEC_N))[i] = tr.us / d; tr.us = 0; });
      this.un++; this.ut = e; from = e;
    }
    this.traces.forEach((tr, k) => { const a = time > this.ul ? tr.uv + ((vals[k] - tr.uv) * (from - this.ul)) / (time - this.ul) : vals[k]; tr.us = (tr.us || 0) + ((a + vals[k]) / 2) * (time - from); tr.uv = vals[k]; });
    this.ul = time;
  }
  /* The frequency counter: at every step of the simulation, whatever the screen shows, it looks for the moments a trace rises through the middle of its wave, between two steps by a
     straight line. It counts again only after the wave was well below the middle (HZ_SLACK of its height), so that a ripple on it doesn't count. The height is that of the last two waves. */
  tally(tr, t, v) {
    let q = tr.hz; if (!q || t < q.t) { tr.hz = { t, v, lo: v, hi: v, clo: v, chi: v, plo: Infinity, phi: -Infinity, low: false, k: 0, last: NaN, a: null, b: null, idle: 0, wait: 4, f: null }; return; } if (t === q.t) return;
    if (v < q.lo) q.lo = v; if (v > q.hi) q.hi = v; if (v < q.clo) q.clo = v; if (v > q.chi) q.chi = v;
    const mid = (q.lo + q.hi) / 2;
    if (v < mid - HZ_SLACK * (q.hi - q.lo)) q.low = true;
    else if (q.low && v >= mid) {
      q.last = q.v < mid ? q.t + ((mid - q.v) / (v - q.v)) * (t - q.t) : t; q.low = false; q.k++; q.idle = 0;
      if (q.k > 1) { q.lo = Math.min(q.clo, q.plo); q.hi = Math.max(q.chi, q.phi); q.plo = q.clo; q.phi = q.chi; } q.clo = q.chi = v; if (!q.a || q.k < 3) q.a = q.b = { t: q.last, k: q.k };      // (the first waves only show how high it is)
    }
    q.t = t; q.v = v;
  }
  /** Several times a second: the frequency of each trace since the reading before last (at least one whole wave), or null. */
  reckon() {
    for (const tr of this.traces) {
      const q = tr.hz; if (!q) continue; if (q.t === q.seen) continue; q.seen = q.t;                      // (paused: it stays as it is)
      const n = q.a ? q.k - q.a.k : 0, T = n > 0 ? (q.last - q.a.t) / n : 0, big = Math.max(Math.abs(q.lo), Math.abs(q.hi)), flat = !(q.hi - q.lo > 2e-5 * big + (tr.kind === 'v' ? 1e-7 : 1e-11));
      if (n > 0) { q.per = T; q.wait = 4; } if (flat || (q.per && q.t - q.last > 3 * q.per)) q.f = null; else if (n > 0) q.f = 1 / T;
      if (q.b && q.k > q.b.k) { q.a = q.b; q.b = { t: q.last, k: q.k }; }
      if (++q.idle > q.wait && !(q.per && q.t - q.last <= 3 * q.per)) { q.lo = q.hi = q.clo = q.chi = q.v; q.plo = Infinity; q.phi = -Infinity; q.low = false; q.k = 0; q.a = q.b = null; q.per = 0; q.idle = 0; q.wait = Math.min(240, q.wait * 2); }      // (nothing came: it may be a smaller wave than there was, or a very slow one)
    }
  }
  push(time, of) {
    const i = this.head;
    this.t[i] = time;
    for (const tr of this.traces) tr.data[i] = of(tr);
    this.head = (i + 1) % this.cap;
    if (this.n < this.cap) this.n++;
  }

  /** Is this trace a signal's (js/signals.js), a number without a unit? */
  isSignal(tr) {
    if (tr.kind !== 'v') return false;
    if (tr.id.startsWith('w:')) return !!this.wireOf(tr.id)?.a.sig;
    const el = this.app.elById.get(tr.id), d = el?.def; return !!(d?.signal && (d.sigOut(el.c).size || d.terms.length === 1));
  }
  unitOf(tr) { return tr.kind === 'v' ? (this.isSignal(tr) ? '' : 'V') : 'A'; }
  text(tr, v, d = 3) { return this.isSignal(tr) ? fmtNum(v, d + 1) : fmtSI(v, this.unitOf(tr), d); }

  labelOf(tr) {
    if (tr.id.startsWith('w:')) {
      const e = this.wireOf(tr.id), net = this.app.mainNet;
      if (!e) return '?';
      const lab = net.elements.find((x) => x.type === 'netlabel' && x.n[0] === e.a.node && e.a.node);
      const name = e.a.node === 0 ? 'GND' : lab ? String(lab.c.props.name) : `N${e.a.node}`;
      return `Wire ${name}${tr.kind === 'v' ? (e.a.sig ? '' : ' V') : ' I'}`;
    }
    const c = this.app.elById.get(tr.id)?.c;
    if (!c) return '?';
    return `${c.name || TYPES[c.type].name}${tr.kind === 'v' ? (this.isSignal(tr) ? '' : ' V') : ' I'}`;
  }

  render() {
    const cv = this.cv, ctx = this.ctx;
    const dpr = window.devicePixelRatio || 1;
    const W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const css = getComputedStyle(document.documentElement);
    const grid = css.getPropertyValue('--scope-grid').trim();
    const ink = css.getPropertyValue('--ink-2').trim();
    const ink1 = css.getPropertyValue('--ink').trim();

    const L = 58, R = 58, T = 8, B = 20;
    const pw = W - L - R, ph = H - T - B;
    if (pw < 40 || ph < 20) return;

    if (this.xy && this.traces.length) { this.renderXY(ctx, { L, T, pw, ph, ink, ink1, grid, css }); return; }
    if (this.spec && this.traces.length) { this.renderSpectrum(ctx, { L, T, pw, ph, ink, ink1, grid, css }); return; }
    const span = this.timeDiv * 10;
    const now = this.n ? this.t[(this.head - 1 + this.cap) % this.cap] : this.app.sim.t;
    const t0 = Math.max(0, now - span);
    const tEnd = t0 + span;

    // grid
    ctx.strokeStyle = grid; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i <= 10; i++) { const x = Math.round(L + (pw * i) / 10) + 0.5; ctx.moveTo(x, T); ctx.lineTo(x, T + ph); }
    for (let i = 0; i <= 8; i++) { const y = Math.round(T + (ph * i) / 8) + 0.5; ctx.moveTo(L, y); ctx.lineTo(L + pw, y); }
    ctx.stroke();

    ctx.font = `500 10.5px ${SCOPE_FONT}`;
    ctx.fillStyle = ink;
    ctx.textBaseline = 'top'; ctx.textAlign = 'left';
    ctx.fillText(fmtSI(t0, 's'), L, T + ph + 5);
    ctx.textAlign = 'right';
    ctx.fillText(`${fmtSI(this.timeDiv, 's')}/div`, L + pw, T + ph + 5);

    if (!this.traces.length) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `500 13px ${SCOPE_FONT}`;
      ctx.fillText('Select a part and choose “Scope voltage” or “Scope current”', L + pw / 2, T + ph / 2);
      return;
    }

    // ranges per axis
    const idx = [];
    for (let k = 0; k < this.n; k++) {
      const i = (this.head - this.n + k + this.cap) % this.cap;
      if (this.t[i] >= t0 - 1e-15) idx.push(i);
    }
    const range = (kind) => {
      let lo = Infinity, hi = -Infinity;
      for (const tr of this.traces) {
        if (tr.kind !== kind) continue;
        for (const i of idx) { const v = tr.data[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
      }
      if (!Number.isFinite(lo)) return null;
      if (lo > 0) lo = 0; if (hi < 0) hi = 0;
      const m = Math.max(Math.abs(lo), Math.abs(hi));
      const nice = niceCeil(m || (kind === 'v' ? 1 : 1e-3));
      const sym = lo < -1e-3 * nice;
      return sym ? [-nice, nice] : [0, nice];
    };
    const rv = range('v'), ri = range('i');
    if (this.split && this.traces.length > 1) { this.renderSplit(ctx, { L, T, pw, ph, t0, span, idx, ink, ink1, grid, css }); return; }

    const axis = (r, x, align, unit) => {
      if (!r) return;
      ctx.textAlign = align; ctx.textBaseline = 'middle';
      for (let i = 0; i <= 4; i++) {
        const v = r[1] - ((r[1] - r[0]) * i) / 4;
        ctx.fillText(unit === '' ? fmtNum(v, 3) : fmtSI(v, unit, 3), x, T + (ph * i) / 4);
      }
    };
    ctx.fillStyle = ink;
    axis(rv, L - 6, 'right', this.traces.some((t) => t.kind === 'v' && !this.isSignal(t)) ? 'V' : '');
    axis(ri, L + pw + 6, 'left', 'A');

    ctx.save();
    ctx.beginPath(); ctx.rect(L, T, pw, ph); ctx.clip();
    ctx.lineWidth = 1.6; ctx.lineJoin = 'round';
    for (const tr of this.traces) {
      const r = tr.kind === 'v' ? rv : ri;
      if (!r) continue;
      ctx.strokeStyle = tr.color;
      ctx.beginPath();
      let first = true;
      for (const i of idx) {
        const x = L + ((this.t[i] - t0) / span) * pw;
        const y = T + ph - ((tr.data[i] - r[0]) / (r[1] - r[0])) * ph;
        if (first) { ctx.moveTo(x, y); first = false; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();

    // cursor readout
    if (this.cursor !== null && this.cursor >= L && this.cursor <= L + pw && idx.length) {
      const tc = t0 + ((this.cursor - L) / pw) * span;
      let best = idx[0], bd = Infinity;
      for (const i of idx) { const d = Math.abs(this.t[i] - tc); if (d < bd) { bd = d; best = i; } }
      const x = L + ((this.t[best] - t0) / span) * pw;
      ctx.strokeStyle = ink; ctx.globalAlpha = 0.5;
      ctx.beginPath(); ctx.moveTo(x + 0.5, T); ctx.lineTo(x + 0.5, T + ph); ctx.stroke();
      ctx.globalAlpha = 1;
      const lines = [[fmtSI(this.t[best], 's'), ink1]];
      for (const tr of this.traces) lines.push([`${this.labelOf(tr)}: ${this.text(tr, tr.data[best])}`, tr.color]);
      ctx.font = `500 11px ${SCOPE_FONT}`;
      const w = Math.max(...lines.map((l) => ctx.measureText(l[0]).width)) + 14;
      const bx = x + w + 12 > L + pw ? x - w - 8 : x + 8;
      ctx.fillStyle = css.getPropertyValue('--tip').trim();
      ctx.beginPath(); ctx.roundRect(bx, T + 4, w, lines.length * 15 + 8, 7); ctx.fill();
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      lines.forEach(([s, c], i) => { ctx.fillStyle = c; ctx.fillText(s, bx + 7, T + 9 + i * 15); });
    }
    void tEnd;
  }
}

const SPEC_N = 4096;
/** The spectrum of a trace's last screen: amplitudes (peak) by frequency. A Hann window keeps a line narrow whatever its phase at the ends. */
function spectrumOf(u, count) {
  let n = 1; while (n * 2 <= Math.min(count, SPEC_N)) n *= 2; if (n < 64) return null;
  const re = new Float64Array(n), im = new Float64Array(n), first = count - n; let mean = 0; for (let i = 0; i < n; i++) mean += u[(first + i) % SPEC_N]; mean /= n;
  for (let i = 0; i < n; i++) re[i] = (u[(first + i) % SPEC_N] - mean) * (1 - Math.cos((2 * Math.PI * i) / n));
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) [re[i], re[j]] = [re[j], re[i]]; }
  for (let s = 2; s <= n; s *= 2) for (let k = 0; k < s / 2; k++) { const a = (-2 * Math.PI * k) / s, c = Math.cos(a), d = Math.sin(a); for (let i = k; i < n; i += s) { const j = i + s / 2, x = re[j] * c - im[j] * d, y = re[j] * d + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; } }
  const A = new Float64Array(n / 2); A[0] = Math.abs(mean); for (let i = 1; i < n / 2; i++) A[i] = (2 * Math.hypot(re[i], im[i])) / n; return { A, n };
}
Scope.prototype.renderSpectrum = function (ctx, o) {
  const { L, T, pw, ph, ink, ink1, grid, css } = o, d = (this.timeDiv * 10) / SPEC_N, S = this.traces.map((tr) => (tr.u ? spectrumOf(tr.u, this.un || 0) : null)), f1 = 0.1 / d / 2, top = Math.max(1e-12, ...S.filter(Boolean).map((s) => Math.max(...s.A)));
  const hi = Math.ceil((20 * Math.log10(top)) / 20) * 20, lo = hi - 100, X = (f) => L + (f / f1) * pw, Y = (a) => T + ph - ((clamp(20 * Math.log10(Math.max(a, 1e-15)), lo, hi) - lo) / (hi - lo)) * ph;
  ctx.strokeStyle = grid; ctx.fillStyle = ink; ctx.lineWidth = 1; ctx.font = `500 10.5px ${SCOPE_FONT}`; ctx.beginPath(); ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (let v = lo; v <= hi; v += 20) { const y = Math.round(Y(10 ** (v / 20))) + 0.5; ctx.moveTo(L, y); ctx.lineTo(L + pw, y); ctx.fillText(`${v} dB`, L - 6, y); }
  const st = niceStep(f1 / 8); ctx.textAlign = 'center'; ctx.textBaseline = 'top'; for (let f = 0; f <= f1 * 1.0001; f += st) { const x = Math.round(X(f)) + 0.5; ctx.moveTo(x, T); ctx.lineTo(x, T + ph); ctx.fillText(fmtSI(f, 'Hz', 3), x, T + ph + 5); } ctx.stroke();
  if (!S.some(Boolean)) { ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(WB.l10n ? WB.l10n.t('The spectrum comes once a little has been recorded') : 'The spectrum comes once a little has been recorded', L + pw / 2, T + ph / 2); return; }
  ctx.save(); ctx.beginPath(); ctx.rect(L, T, pw, ph); ctx.clip(); ctx.lineWidth = 1.6; ctx.lineJoin = 'round';
  this.traces.forEach((tr, k) => { const s = S[k]; if (!s) return; const df = 1 / (s.n * d); ctx.strokeStyle = tr.color; ctx.beginPath(); for (let i = 0; i < s.A.length && i * df <= f1 * 1.02; i++) { const x = X(i * df), y = Y(s.A[i]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.stroke(); }); ctx.restore();
  if (this.cursor === null || this.cursor < L || this.cursor > L + pw) return;
  // the tallest line near the pointer
  let best = null; const at = ((this.cursor - L) / pw) * f1, w = (8 / pw) * f1; this.traces.forEach((tr, k) => { const s = S[k]; if (!s) return; const df = 1 / (s.n * d); for (let i = Math.max(0, Math.floor((at - w) / df)); i * df <= at + w && i < s.A.length; i++) if (!best || s.A[i] > best.a) best = { a: s.A[i], f: i * df }; }); if (!best) return;
  const x = X(best.f); ctx.strokeStyle = ink; ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.moveTo(x, T); ctx.lineTo(x, T + ph); ctx.stroke(); ctx.globalAlpha = 1;
  const lines = [[fmtSI(best.f, 'Hz', 4), ink1], ...this.traces.map((tr, k) => { const s = S[k]; if (!s) return null; const i = Math.round(best.f * s.n * d), a = Math.max(s.A[i] || 0, s.A[i - 1] || 0, s.A[i + 1] || 0); return [`${this.labelOf(tr)}: ${this.text(tr, a)} (${(20 * Math.log10(Math.max(a, 1e-15))).toFixed(1)} dB)`, tr.color]; }).filter(Boolean)];
  ctx.font = `500 11px ${SCOPE_FONT}`; const bw = Math.max(...lines.map((l) => ctx.measureText(l[0]).width)) + 14, bx = x + bw + 12 > L + pw ? x - bw - 8 : x + 8; ctx.fillStyle = css.getPropertyValue('--tip').trim(); ctx.beginPath(); ctx.roundRect(bx, T + 4, bw, lines.length * 15 + 8, 7); ctx.fill(); ctx.textAlign = 'left'; ctx.textBaseline = 'top'; lines.forEach(([s, c], i) => { ctx.fillStyle = c; ctx.fillText(s, bx + 7, T + 9 + i * 15); });
};

/* X–Y: the traces against each other instead of against time (Lissajous figures, a diode's curve, a hysteresis loop). The screen is square; where what
   goes across and what goes up is the same (volts and volts) and both go both ways, their scales are too, so a circle is round. */
Scope.prototype.renderXY = function (ctx, o) {
  const { L, T, pw, ph, ink, ink1, grid, css } = o, X = this.across, Ys = this.traces.filter((t) => t !== X), say = (t) => { ctx.fillStyle = ink; ctx.font = `500 13px ${SCOPE_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t, L + pw / 2, T + ph / 2); };
  if (!Ys.length) { say('X–Y needs two traces: put another one on the scope'); return; }
  const n = Math.min(this.xn || 0, XY_N), now = n ? this.xt : 0, span = this.timeDiv * 10, idx = [];
  for (let k = 0; k < n; k++) { const i = (this.xn - n + k) % XY_N; if (this.xts[i] >= now - span - 1e-15 && X.p) idx.push(i); }
  const range = (trs) => {
    let lo = 0, hi = 0; for (const t of trs) if (t.p) for (const i of idx) { const v = t.p[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const m = niceCeil(Math.max(-lo, hi) || (trs[0]?.kind === 'i' ? 1e-3 : 1)); return lo < -1e-3 * m ? (hi > 1e-3 * m ? [-m, m] : [-m, 0]) : [0, m];
  };
  let rx = range([X]); const kinds = ['v', 'i'], ry = {}; for (const k of kinds) { const t = Ys.filter((q) => q.kind === k); if (t.length) ry[k] = range(t); }
  const own = ry[X.kind], both = (a) => a[0] < 0 && a[1] > 0; if (own && both(rx) && both(own)) { const m = Math.max(rx[1], own[1]); rx = ry[X.kind] = [-m, m]; }
  const S = Math.min(pw, ph), x0 = L + (pw - S) / 2, px = (v) => x0 + ((v - rx[0]) / (rx[1] - rx[0])) * S, py = (v, q) => T + S - ((v - q[0]) / (q[1] - q[0])) * S;
  // the grid, with what is zero drawn stronger, and the scales
  ctx.strokeStyle = grid; ctx.lineWidth = 1; ctx.beginPath();
  for (let i = 0; i <= 8; i++) { const x = Math.round(x0 + (S * i) / 8) + 0.5, y = Math.round(T + (S * i) / 8) + 0.5; ctx.moveTo(x, T); ctx.lineTo(x, T + S); ctx.moveTo(x0, y); ctx.lineTo(x0 + S, y); }
  if (both(rx)) { ctx.moveTo(px(0), T); ctx.lineTo(px(0), T + S); } const q0 = ry.v || ry.i; if (both(q0)) { ctx.moveTo(x0, py(0, q0)); ctx.lineTo(x0 + S, py(0, q0)); } ctx.stroke();
  const num = (v, trs) => (trs.some((t) => !this.isSignal(t)) ? fmtSI(v, trs[0].kind === 'v' ? 'V' : 'A', 3) : fmtNum(v, 3)); ctx.font = `500 10.5px ${SCOPE_FONT}`; ctx.fillStyle = ink; ctx.textBaseline = 'middle';
  for (const k of kinds) if (ry[k]) { const left = k === 'v' || !ry.v; ctx.textAlign = left ? 'right' : 'left'; for (let i = 0; i <= 4; i++) ctx.fillText(num(ry[k][1] - ((ry[k][1] - ry[k][0]) * i) / 4, Ys.filter((t) => t.kind === k)), left ? x0 - 6 : x0 + S + 6, T + (S * i) / 4); }
  ctx.textBaseline = 'top'; for (let i = 0; i <= 4; i += S < 230 ? 2 : 1) { ctx.textAlign = 'center'; ctx.fillText(num(rx[0] + ((rx[1] - rx[0]) * i) / 4, [X]), x0 + (S * i) / 4, T + S + 5); }
  // the curves, what is older fainter, and the spot where each is now
  ctx.save(); ctx.beginPath(); ctx.rect(x0 - 4, T - 4, S + 8, S + 8); ctx.clip(); ctx.lineWidth = 1.6; ctx.lineJoin = 'round';
  const parts = 6, at = Ys.filter((t) => t.p).map((t) => ({ t, q: ry[t.kind] }));
  for (const { t, q } of at) {
    ctx.strokeStyle = ctx.fillStyle = t.color;
    for (let c = 0; c < parts; c++) { const a = Math.floor((idx.length * c) / parts), b = Math.min(idx.length - 1, Math.floor((idx.length * (c + 1)) / parts)); if (b <= a) continue; ctx.globalAlpha = 0.25 + (0.75 * (c + 1)) / parts; ctx.beginPath(); for (let k = a; k <= b; k++) { const x = px(X.p[idx[k]]), y = py(t.p[idx[k]], q); if (k > a) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.stroke(); }
    ctx.globalAlpha = 1; if (idx.length) { const i = idx[idx.length - 1]; ctx.beginPath(); ctx.arc(px(X.p[i]), py(t.p[i], q), 3.2, 0, 7); ctx.fill(); }
  }
  ctx.restore();
  // the point nearest to the pointer
  if (this.cursor === null || this.cursor < x0 || this.cursor > x0 + S || !idx.length) return;
  let best = null; for (const { t, q } of at) for (const i of idx) { const d = Math.hypot(px(X.p[i]) - this.cursor, py(t.p[i], q) - this.cursorY); if (!best || d < best.d) best = { d, i, t, q }; } if (!best) return;
  const x = px(X.p[best.i]), y = py(best.t.p[best.i], best.q); ctx.strokeStyle = ink; ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.moveTo(x, T); ctx.lineTo(x, T + S); ctx.moveTo(x0, y); ctx.lineTo(x0 + S, y); ctx.stroke(); ctx.globalAlpha = 1;
  const lines = [[fmtSI(this.xts[best.i], 's'), ink1], ...[X, best.t].map((t) => [`${this.labelOf(t)}: ${this.text(t, t.p[best.i])}`, t.color])];
  ctx.font = `500 11px ${SCOPE_FONT}`; const bw = Math.max(...lines.map((l) => ctx.measureText(l[0]).width)) + 14, beside = x0 + S + 62, bx = beside + bw < L + pw + 50 ? beside : x + bw + 12 > L + pw + 50 ? x - bw - 8 : x + 8; ctx.fillStyle = css.getPropertyValue('--tip').trim(); ctx.beginPath(); ctx.roundRect(bx, T + 4, bw, lines.length * 15 + 8, 7); ctx.fill(); ctx.textAlign = 'left'; ctx.textBaseline = 'top'; lines.forEach(([l, c], i) => { ctx.fillStyle = c; ctx.fillText(l, bx + 7, T + 9 + i * 15); });
};

/* Separate channels: each trace in a band of its own, with its own scale at the left. */
Scope.prototype.renderSplit = function (ctx, o) {
  const { L, T, pw, ph, t0, span, idx, ink, ink1, grid, css } = o, n = this.traces.length, bh = ph / n;
  ctx.save();
  this.traces.forEach((tr, k) => {
    const y0 = T + k * bh;
    let lo = Infinity, hi = -Infinity;
    for (const i of idx) { const v = tr.data[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
    if (hi - lo < 1e-12) { const m = Math.abs(hi) || (tr.kind === 'v' ? 1 : 1e-3); lo -= m * 0.5; hi += m * 0.5; }
    const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    const Y = (v) => y0 + bh - ((v - lo) / (hi - lo)) * bh;
    // the band's frame, its middle, and its scale
    ctx.strokeStyle = grid; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(L, Math.round(y0 + bh) + 0.5); ctx.lineTo(L + pw, Math.round(y0 + bh) + 0.5); ctx.stroke();
    ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(L, Math.round(y0 + bh / 2) + 0.5); ctx.lineTo(L + pw, Math.round(y0 + bh / 2) + 0.5); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = ink; ctx.font = `500 10px ${SCOPE_FONT}`; ctx.textAlign = 'right';
    ctx.textBaseline = 'top'; ctx.fillText(this.text(tr, hi, 2), L - 6, y0 + 2);
    ctx.textBaseline = 'bottom'; ctx.fillText(this.text(tr, lo, 2), L - 6, y0 + bh - 2);
    ctx.fillStyle = tr.color; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.font = `600 10.5px ${SCOPE_FONT}`;
    ctx.fillText(this.labelOf(tr), L + pw + 6, y0 + 3);
    ctx.save(); ctx.beginPath(); ctx.rect(L, y0, pw, bh); ctx.clip();
    ctx.strokeStyle = tr.color; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.beginPath();
    let first = true;
    for (const i of idx) { const x = L + ((this.t[i] - t0) / span) * pw, y = Y(tr.data[i]); if (first) { ctx.moveTo(x, y); first = false; } else ctx.lineTo(x, y); }
    ctx.stroke(); ctx.restore();
  });
  // the cursor's readout, as when the traces share the screen
  if (this.cursor !== null && this.cursor >= L && this.cursor <= L + pw && idx.length) {
    const tc = t0 + ((this.cursor - L) / pw) * span;
    let best = idx[0], bd = Infinity;
    for (const i of idx) { const d = Math.abs(this.t[i] - tc); if (d < bd) { bd = d; best = i; } }
    const x = L + ((this.t[best] - t0) / span) * pw;
    ctx.strokeStyle = ink; ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.moveTo(x + 0.5, T); ctx.lineTo(x + 0.5, T + ph); ctx.stroke(); ctx.globalAlpha = 1;
    const lines = [[fmtSI(this.t[best], 's'), ink1], ...this.traces.map((tr) => [`${this.labelOf(tr)}: ${this.text(tr, tr.data[best])}`, tr.color])];
    ctx.font = `500 11px ${SCOPE_FONT}`;
    const w = Math.max(...lines.map((l) => ctx.measureText(l[0]).width)) + 14, bx = x + w + 12 > L + pw ? x - w - 8 : x + 8;
    ctx.fillStyle = css.getPropertyValue('--tip').trim(); ctx.beginPath(); ctx.roundRect(bx, T + 4, w, lines.length * 15 + 8, 7); ctx.fill();
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    lines.forEach(([s, c], i) => { ctx.fillStyle = c; ctx.fillText(s, bx + 7, T + 9 + i * 15); });
  }
  ctx.restore();
};

function niceCeil(v) {
  const e = Math.pow(10, Math.floor(Math.log10(v)));
  const m = v / e;
  const n = m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10;
  return n * e;
}
