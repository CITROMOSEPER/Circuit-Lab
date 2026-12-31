'use strict';
// A custom part on a bench of its own: a small circuit made of the part and something on each of its pins,
// with a simulator that has nothing to do with the circuit on the board. The part editor's "Try it" runs on
// it (js/partedit.js), and so do the part's own tests (the Tests section of its file, js/parts.js).

const BENCH_TYPE = 'x:~bench';
const SUPPLY_RE = /^(v?(cc|dd|bat|in\+)|vdd[a-z0-9]*|vcc[a-z0-9]*|v\+|\+v|v_?supply|avdd|avcc|vbat)$/i, EARTH_RE = /^([ad]?gnd[a-z0-9]*|v?ss[a-z0-9]*|vee|com|v-)$/i;

/* What can be on a pin. drive: { kind, v… }. Everything but a bus comes from one source behind one resistor,
   so a value can change without the circuit being put together again. */
const BENCH_R = { volts: 1e-4, ground: 1e-4, logic: 10, clock: 10, sine: 1e-4 };

class PartBench {
  constructor(def, { drives = null } = {}) {
    this.def = def; this.sim = new Simulator(); this.sim.dt = 1e-5;
    this.pins = def.geo.pins.map((p, k) => ({ name: p.name, k, w: p.w, twin: p.twin, kind: p.kind, drive: { kind: 'open' } })).filter((p) => p.twin === undefined);
    this.comp = { id: 'part', type: def.type, x: 0, y: 0, rot: 0, props: propsFrom(def) };
    for (const p of this.pins) p.drive = drives?.get(p.name) || PartBench.usual(p);
    this.build();
  }
  /** What a pin is connected to unless told otherwise: supplies to their supply. */
  static usual(p) {
    if (p.w > 1) return { kind: 'open' };
    if (EARTH_RE.test(p.name)) return { kind: 'ground' };
    if (SUPPLY_RE.test(p.name)) return { kind: 'volts', v: 5 };
    return { kind: 'open' };
  }
  pin(name) { return this.pins.find((p) => p.name === name) || null; }

  build() {
    const comps = [this.comp], label = (name, x, y) => comps.push({ id: `l${comps.length}`, type: 'netlabel', x, y, rot: 0, props: { name, shape: 'input' } });
    const terms = this.def.terms;
    for (const p of this.pins) {
      const d = p.drive, id = 'd' + p.k, X = 1000 + p.k * 40, net = 'pin' + p.k;
      p.src = p.res = null;
      label(net, terms[p.k][0], terms[p.k][1]);
      const part = (type, y, props, nets) => {
        const c = { id: id + type, type, x: X, y, rot: 0, props: { ...defaultProps(type), ...props } };
        comps.push(c);
        termPos(c).forEach(([x, yy], i) => { if (nets[i]) label(nets[i], x, yy); });
        return c;
      };
      if (d.kind === 'open') continue;
      if (p.w > 1) { p.src = part('logicin', 0, { bits: p.w, value: keepWhole(d.v || 0) }, [net]); continue; }
      if (d.kind === 'amps') { p.src = part('isrc', 0, { i: d.v }, TYPES.isrc.terms[0][1] < TYPES.isrc.terms[1][1] ? [net, 'gnd'] : ['gnd', net]); continue; }
      const wavy = d.kind === 'clock' || d.kind === 'sine';
      if (d.kind === 'load') { p.res = part('resistor', 0, { r: Math.max(1e-3, d.r) }, [net, d.to ? net + 's' : 'gnd']); if (d.to) p.src = part('dc', 20, { v: d.to }, [net + 's', 'gnd']); continue; }
      p.res = part('resistor', 0, { r: BENCH_R[d.kind] || 0.01 }, [net, net + 's']);
      p.src = wavy ? part('ac', 20, this.waveOf(d), [net + 's', 'gnd']) : part('dc', 20, { v: this.volts(d) }, [net + 's', 'gnd']);
    }
    const g = { id: 'g', type: 'ground', x: 500, y: 500, rot: 0, props: {} };
    comps.push(g);
    label('gnd', ...termPos(g)[0]);
    this.net = buildNetlist({ components: comps, wires: [] });
    this.sim.setNetlist(this.net);
    this.byId = new Map(this.net.elements.map((e) => [e.id, e]));
    this.el = this.byId.get('part');
    for (const p of this.pins) p.load = p.res ? this.byId.get(p.res.id) : p.src ? this.byId.get(p.src.id) : null;
  }
  /** The voltage of a logic 1 (and 0) here: what the part itself calls high, or its supply, or the circuit's. */
  levels() {
    const l = this.el?.st?.vars && this.def.levels?.(this.el);
    if (l && l[1] > l[0] + 0.2) return l;
    const vcc = this.pins.find((p) => p.drive.kind === 'volts' && SUPPLY_RE.test(p.name));
    const v = vcc?.drive.v > 0.2 ? vcc.drive.v : LOGIC_HIGH;
    return [0, v, v / 2];
  }
  volts(d) { return d.kind === 'volts' ? d.v : d.kind === 'logic' ? this.levels()[d.v ? 1 : 0] : 0; }
  waveOf(d) {
    if (d.kind === 'sine') return { wave: 'sine', amp: d.amp ?? 1, f: d.f, offset: d.offset || 0 };
    const [lo, hi] = this.levels();
    return { wave: 'square', amp: (hi - lo) / 2, offset: (hi + lo) / 2, f: d.f, duty: 0.5 };
  }
  /** Put something else on a pin. */
  set(name, drive) {
    const p = this.pin(name);
    if (!p) return;
    const same = p.drive.kind === drive.kind && !!p.drive.to === !!drive.to;
    p.drive = drive;
    if (!same) { this.build(); return; }
    this.refresh();
  }
  /** The sources' values, from what is on the pins (a logic 1 follows the part's supply). */
  refresh() {
    for (const p of this.pins) {
      const d = p.drive;
      if (p.w > 1) { if (p.src && p.src.props.value !== d.v) { p.src.props.value = d.v; const e = this.byId.get(p.src.id); if (e) e.still = 0; } continue; }
      if (d.kind === 'amps') p.src.props.i = d.v;
      else if (d.kind === 'load') { p.res.props.r = Math.max(1e-3, d.r); this.sim.base = null; if (p.src) p.src.props.v = d.to; }
      else if (d.kind === 'clock' || d.kind === 'sine') Object.assign(p.src.props, this.waveOf(d));
      else if (p.src) p.src.props.v = this.volts(d);
    }
  }
  /** One of the part's own values. What is inside it follows. */
  param(key, v) { this.comp.props[key] = v; this.build(); }
  reset() { this.sim.reset(); this.refresh(); }
  step() { return this.sim.step(); }
  /** Run on for so many seconds; false when it can't be solved or the time (ms) is up. */
  run(sec, until = Infinity) {
    const n = Math.max(1, Math.round(sec / this.sim.dt));
    for (let i = 0; i < n; i++) {
      if (!this.sim.step()) return false;
      if ((i & 63) === 63 && performance.now() > until) { this.late = true; return false; }
    }
    return true;
  }
  V(name) { const p = this.pin(name); return p ? this.sim.V(this.el.n[p.k]) : NaN; }
  /** The current into the part at a pin: what its source gives. */
  I(name) {
    const p = this.pin(name);
    this.sim.catchUp();
    if (!p?.load?.ti || p.w > 1) return 0;
    let k = 0;                                                  // (the end of the source, or its resistor, that is on the pin)
    const n = this.el.pts[p.k], at = p.load.pts.findIndex((q) => q.node === n.node);
    if (at > 0) k = at;
    return -(p.load.ti[k] || 0);
  }
  codes(name) { const p = this.pin(name); return this.el.g ? this.el.g[p.k].map((g) => this.sim.code(g)) : []; }
  /** Is a pin driven by the part's logic just now (null: that can't be said)? */
  driven(name) {
    const p = this.pin(name), st = this.el.st;
    if (!this.def.driven.has(p.k)) return this.def.parts.logic && !this.def.parts.nets && !this.def.parts.eqs ? false : null;
    return p.w > 1 ? !st.o[p.k].every((c) => c === 2) : st.out[p.k] !== Z_STATE;
  }
  /** A pin's state in words: 0x3F, 1, or 3.3 V. */
  text(name) {
    const p = this.pin(name);
    return p.w > 1 ? codesText(this.codes(name)) : fmtSI(Math.abs(this.V(name)) < 1e-6 ? 0 : this.V(name), 'V');
  }
}

/* ------------------------------------------------------------------ */
/* Tests                                                               */
/* ------------------------------------------------------------------ */

const PartTests = {
  /** A line: { step } or { set: [{ name | param, … }], wait, want: [{ … }] }; throws what is wrong with it. */
  read(line, def) {
    const s = line.replace(/^[-*]\s+/, '').trim();
    const only = s.match(/^step\s+(\S+)$/i);
    if (only) { const v = parseSI(only[1]); if (!(v > 0)) throw new Error(`“${only[1]}” isn’t a number`); return { step: v }; }
    const cut = s.split(/->|→/);
    if (cut.length > 2) throw new Error(`can’t read “${s}”`);
    const pins = new Map(def.geo.pins.map((p) => [p.name, p])), params = new Map(def.props.map((p) => [p.key, p]));
    // (spaces around the signs, and before a unit, are left out)
    const tight = (t) => t.replace(/\s*(±|<=|>=|!=|==|=|<|>)\s*/g, '$1').replace(/(\d)\s+((?:[pnuµmkMG]|meg)?(?:V|A|ohms?|Hz)\b)(?![=<>!(\[])/g, '$1$2').replace(/(\d)\s+Ω/g, '$1Ω').replace(/,(?=\s|$)/g, ' ');
    const words = (t) => tight(t).match(/(?:`[^`]*`|"[^"]*"|\([^)]*\)|[^\s"`(])+/g) || [];
    const nameOf = (w) => { const n = unquote(w); if (pins.has(n)) return n; const b = n.replace(/\[[\d:]+\]$/, ''); if (pins.has(b)) return b; if (pins.has('~' + n)) throw new Error(`the pin is called “~${n}”`); throw new Error(`there is no pin “${n}”`); };
    const si = (t, unit) => { const m = t.match(new RegExp(`^([-+]?[\\d.]+(?:e[-+]?\\d+)?)(meg|[pnuµμmkKMG]?)(?:${unit})$`, 'i')); return m ? parseSI(m[1] + m[2]) : NaN; };
    const out = { set: [], wait: 1e-3, want: [] }, left = words(cut[0]);
    for (let i = 0; i < left.length; i++) {
      const w = left[i];
      if (/^wait$/i.test(w)) {
        const v = parseSI(left[++i] || '');
        if (!(v > 0)) throw new Error('“wait” is written wait 10m');
        out.wait = v; if (/^s$/.test(left[i + 1] || '')) i++;
        continue;
      }
      const m = w.match(/^([^=<>]+)=(.+)$/);
      if (!m) throw new Error(`can’t read “${w}”`);
      const key = unquote(m[1]), v = m[2];
      if (params.has(key) && !pins.has(key)) {
        const d = params.get(key), t = v.replace(/^"|"$/g, '');
        const x = d.type === 'bool' ? /^(1|on|true)$/i.test(t) : d.type === 'select' || d.type === 'text' ? t : parseSI(t);
        if (typeof x === 'number' && !Number.isFinite(x)) throw new Error(`“${v}” isn’t a number`);
        if (d.type === 'select' && !d.options.includes(x)) throw new Error(`“${v}” isn’t one of the options`);
        out.set.push({ param: key, v: x });
        continue;
      }
      const name = nameOf(m[1]), p = pins.get(name), n = INT_RE.test(v) || /^\d+$/.test(v) ? tidy(BigInt(v)) : NaN;
      let drive;
      if (/^(open|z|nc)$/i.test(v)) drive = { kind: 'open' };
      else if (p.w > 1) { if (!(n >= 0 && n < 2 ** p.w)) throw new Error(`“${name}” has only ${p.w} bits`); drive = { kind: 'logic', v: n }; }
      else if (n === 0 || n === 1 || /^(low|high)$/i.test(v)) drive = { kind: 'logic', v: n === 1 || /^high$/i.test(v) ? 1 : 0 };
      else if (/^gnd$/i.test(v)) drive = { kind: 'ground' };
      else if (/^pulse$/i.test(v)) drive = { kind: 'logic', v: 0, pulse: true };
      else if (Number.isFinite(si(v, 'V'))) drive = { kind: 'volts', v: si(v, 'V') };
      else if (Number.isFinite(si(v, 'A'))) drive = { kind: 'amps', v: si(v, 'A') };
      else if (Number.isFinite(si(v, 'Ω|ohms?'))) drive = { kind: 'load', r: si(v, 'Ω|ohms?') };
      else if (Number.isFinite(si(v, 'Hz'))) drive = { kind: 'clock', f: si(v, 'Hz') };
      else throw new Error(Number.isFinite(parseSI(v)) ? `“${w}” is written ${w}V` : `can’t read “${w}”`);
      out.set.push({ name, drive });
    }
    for (const w of cut.length > 1 ? words(cut[1]) : []) {
      const m = w.match(/^(I\(([^)]+)\)|[^=<>!]+)(==|<=|>=|!=|=|<|>)(.+)$/);
      if (!m) throw new Error(`can’t read “${w}”`);
      const amps = !!m[2] && !pins.has(m[1]), name = nameOf(amps ? m[2] : m[1]), p = pins.get(name), op = m[3] === '==' ? '=' : m[3], [v, tol] = m[4].split('±');
      const want = { text: w, name, op, amps };
      const n = INT_RE.test(v) || /^\d+$/.test(v) ? tidy(BigInt(v)) : NaN, unit = amps ? 'A' : 'V', x = si(v, unit);
      if (/^z$/i.test(v)) want.z = true;
      else if (!amps && (isWhole(n) || /^(low|high)$/i.test(v))) {
        want.n = isWhole(n) ? n : /^high$/i.test(v) ? 1 : 0;
        if (want.n >= 2 ** p.w) throw new Error(p.w > 1 ? `“${name}” has only ${p.w} bits` : `“${w}” is written ${w}V`);
        if (p.w === 1 && op !== '=' && op !== '!=') throw new Error(`“${w}” is written ${w}V`);
      } else if (Number.isFinite(x)) {
        if (p.w > 1) throw new Error(`“${name}” is a bus, not a single pin`);
        want.x = x;
        want.tol = !tol ? Math.max(Math.abs(x) * 0.05, amps ? 1e-6 : 0.02) : /%$/.test(tol) ? (Math.abs(x) * parseFloat(tol)) / 100 : si(tol, unit + '|');
        if (!(want.tol >= 0)) throw new Error(`can’t read “${w}”`);
      } else if (amps && Number.isFinite(parseSI(v))) throw new Error(`“${w}” is written ${w}A`);
      else throw new Error(`can’t read “${w}”`);
      out.want.push(want);
    }
    if (!out.set.length && !out.want.length && cut.length < 2) throw new Error(`can’t read “${s}”`);
    return out;
  },

  check(bench, q) {
    const V = bench.V(q.name), [lo, hi] = bench.levels(), p = bench.pin(q.name);
    if (q.z) { const d = bench.driven(q.name); return { ok: (q.op === '!=') !== (d === false), got: d === false ? 'z' : bench.text(q.name) }; }
    if (q.n !== undefined) {
      if (p.w > 1) {
        const c = bench.codes(q.name), known = c.every((b) => b < 2), v = tidy(c.reduceRight((a, b) => (a << 1n) | (b === 1 ? 1n : 0n), 0n));
        const ok = known && (q.op === '=' ? v === q.n : q.op === '!=' ? v !== q.n : q.op === '<' ? v < q.n : q.op === '>' ? v > q.n : q.op === '<=' ? v <= q.n : v >= q.n);
        return { ok, got: known && !/0x/i.test(q.text) ? String(v) : codesText(c) };
      }
      const one = V > (lo + hi) / 2 ? 1 : 0;
      return { ok: (one === q.n) === (q.op === '='), got: `${one} (${bench.text(q.name)})` };
    }
    const x = q.amps ? bench.I(q.name) : V;
    const ok = q.op === '=' ? Math.abs(x - q.x) <= q.tol + 1e-12 : q.op === '!=' ? Math.abs(x - q.x) > q.tol : q.op === '<' ? x < q.x : q.op === '>' ? x > q.x : q.op === '<=' ? x <= q.x : x >= q.x;
    return { ok, got: fmtSI(Math.abs(x) < 1e-12 ? 0 : x, q.amps ? 'A' : 'V', 4) };
  },

  /*
   * Try out a compiled part's tests. Returns { lines: [{ n: line number, text, ok, error?, got: [{ text, ok, got }] }],
   * failed, passed }. ms: the time all of it may take.
   */
  run(def, ms = 4000) {
    const lines = [], until = performance.now() + ms;
    if (!def?.tests.length) return { lines, failed: 0, passed: 0 };
    const was = TYPES[def.type];
    TYPES[def.type] = def;
    try {
      let bench = null, stop = null;
      for (const { s, n } of def.tests) {
        const r = { n, text: s.replace(/^[-*]\s+/, ''), ok: true, got: [] };
        lines.push(r);
        let q;
        try { q = PartTests.read(s, def); } catch (e) { r.ok = false; r.error = e.message; continue; }
        if (stop) { r.ok = false; r.error = stop; r.skipped = true; continue; }
        try {
          bench ||= new PartBench(def);
          if (q.step) { bench.sim.dt = Math.max(1e-12, q.step); r.plain = true; continue; }
          for (const w of q.set) if (w.param) bench.param(w.param, w.v);
          for (const w of q.set) if (w.name && !w.drive.pulse) bench.set(w.name, { ...w.drive });
          const pulses = q.set.filter((w) => w.drive?.pulse), dt = bench.sim.dt;
          // (the supply settles first, so that a logic 1 is what it will be)
          let ok = bench.run(dt * 4, until); bench.refresh();
          for (const v of pulses.length ? [0, 1, 0] : []) {
            for (const w of pulses) bench.set(w.name, { kind: 'logic', v });
            ok = ok && bench.run(Math.max(dt * 10, Math.min(q.wait / 4, 1e-4)), until);
          }
          ok = ok && bench.run(q.wait, until);
          if (!ok) { r.ok = false; r.error = stop = bench.late ? 'this takes too long to try out' : bench.sim.error || 'it can’t be solved'; continue; }
          for (const w of q.want) { const c = PartTests.check(bench, w); r.got.push({ text: w.text, ...c }); if (!c.ok) r.ok = false; }
          if (!q.want.length) r.plain = true;
        } catch (e) { r.ok = false; r.error = e.message || String(e); }
      }
    } finally { if (was) TYPES[def.type] = was; else delete TYPES[def.type]; }
    return { lines, failed: lines.filter((l) => !l.ok).length, passed: lines.filter((l) => l.ok && !l.plain).length };
  },
  /** What failed, in a line each (for the AI, and for scripts). */
  report(res) { return res.lines.filter((l) => !l.ok).map((l) => `Line ${l.n}, “${l.text}”: ${l.error || l.got.filter((g) => !g.ok).map((g) => `expected ${g.text}, got ${g.got}`).join('; ')}`); },
};
/** Everything there is to say about a part's file: { def, errors, warnings, notes, tests }. */
function checkPart(text, ms) {
  let r;
  try { r = compilePart(text, { type: BENCH_TYPE }); } catch (e) { return { def: null, errors: [e.message || String(e)], warnings: [], notes: [], tests: { lines: [], failed: 0, passed: 0 } }; }
  return { ...r, tests: PartTests.run(r.def, ms) };
}
