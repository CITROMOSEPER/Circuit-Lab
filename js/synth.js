'use strict';
// What analog synthesizers are made of: a keyboard that puts out a voltage for each note (1 V an octave) and a gate, with a sequencer; an oscillator,
// a filter, an envelope generator and a gain cell that voltages control; and the knobs of a front panel. They stand for the integrated circuits such instruments are built around; what goes between
// them (mixers, filters, the ways a voltage takes to a control) is wired from ordinary parts (js/examples.js, “Analog synthesizer”).
//
// None of them needs a second look at a step: what a control voltage does counts from the next step on (some 20 µs later), so to the solver they
// are plain sources and resistors, and a whole synthesizer keeps up with real time.

const OUT_G = 1;                                       // (an output: 1 Ω, so that what hangs on it doesn't put it out of tune)
/** A voltage v at a node, through OUT_G. */
const putOut = (S, node, v) => { if (node > 0) { S.G(node, 0, OUT_G); S.Isrc(0, node, v * OUT_G); } };
const outI = (S, node, v) => (S.V(node) - v) * OUT_G;
/** A block that isn't logic, from its layout. */
const blockPart = (l, title, o = {}) => ({
  terms: l.pins.map((p) => [p.x, p.y]), box: l.box, termNames: l.pins.map((p) => p.name), labelOff: [0, l.box[1] - 0.4],
  draw(g) { drawBlock(g, l, title, { titleSize: 1, ...o }); }, paths: () => l.pins.map((p, k) => ({ pts: [[p.x, p.y], [p.bx, p.by]], k })),
});

/* ---------- the oscillator ----------
   CV takes a current, as such chips do: it stays at ground, and each volt that comes through 100 kΩ is an octave. So any number of voltages can be
   added up there, each through a resistor of its own. PW: how wide the pulse is, 0 to 5 V for 5 to 95 % (not wired: a square). SEL: which wave is at OUT.
   The jumps of the saw and the square are rounded over the step they fall in (polyBLEP), wherever in it: so they sound as they should, and in
   tune, though the steps are far apart.
   With “Digital control” its three inputs are buses (VCO_DIG, which takes the part's place in the simulation: as): CV is the frequency itself, so many
   steps of `step` Hz; PW the width, as a part of all its values; SEL has a bit for each wave (bit 0 the saw, then square, triangle and sine), and
   several of them are averaged; none is the square. An input that isn't known (floating, or changing) leaves things as they were.
   SYNC OUT goes high as a cycle ends, for a twentieth of the next one (a step at least); a rising edge at SYNC IN starts the cycle anew. Where in a step
   either happens counts, or a synced oscillator would jitter: the pulse's edge is so high at the ends of the steps that a straight line through them crosses
   the threshold at the right moment (always as long after it), and SYNC IN takes that crossing, of whatever wave. The jump comes a step later
   still, as it has to be known a step ahead to be rounded as the others are (st.sy: 2 it comes in the next step, 1 in this one; at: where in it). */
const vcoLayout = (sync, cv = {}, pw = {}, sel = {}, out = {}) => blockLayout({ hw: 3, sp: 2, pins: [{ name: 'CV', side: 'l', ...cv }, { name: 'PW', side: 'l', ...pw }, { name: 'SEL', side: 'l', ...sel }, ...['SAW', 'SQR', 'TRI', 'SIN', 'OUT'].map((name) => ({ name, side: 'r', ...out })),
  ...(sync ? [{ name: 'SYNC_IN', label: 'SYNC IN', side: 't', ...out }, { name: 'SYNC_OUT', label: 'SYNC OUT', side: 'b', ...out }] : [])] });
const VCO_LS = [vcoLayout(false), vcoLayout(true)], vcoL = (c) => VCO_LS[c.props.sync ? 1 : 0];
/** The four waves at phase p, unrounded, from −1 to 1. */
const vcoShape = (p, pw) => [2 * p - 1, p < pw ? 1 : -1, p < 0.5 ? 4 * p - 1 : 3 - 4 * p, Math.sin(2 * Math.PI * p)];
const vcoSync = () => ({ sy: 0, at: 0, J: [0, 0, 0, 0], sv: NaN, so: 0, hi: 0, hi1: 0 });      // (sv: SYNC IN, not seen yet)
/** Which of n things a voltage from 0 to 5 V chooses. */
const chosen = (v, n) => clamp(Math.floor((v / 5) * n), 0, n - 1);
const blep = (p, d) => { if (p < d) { const x = p / d; return x + x - x * x - 1; } if (p > 1 - d) { const x = (p - 1) / d; return x * x + x + x + 1; } return 0; };
def('vco', {
  name: 'Oscillator (VCO)', cat: 'Synthesizer', prefix: 'U', ...blockPart(VCO_LS[1], 'VCO'),
  desc: 'Four waves at once, ±5 V, from slow to beyond hearing. Each volt that reaches CV through 100 kΩ makes it an octave higher; several can be added there. PW: the width of the pulse, 0 to 5 V. OUT: the wave that SEL chooses, 0 to 5 V. With digital control, CV, PW and SEL are buses: the frequency, the width, and a bit for each wave. SYNC OUT goes high as each cycle ends; SYNC IN going high starts the cycle anew.',
  props: [{ key: 'dig', label: 'Digital control', type: 'bool', def: false }, { key: 'f', label: 'Frequency at 0 V', unit: 'Hz', def: 261.6256, min: 1e-4, max: 20000, when: (p) => !p.dig },
    { key: 'step', label: 'Each step of CV', unit: 'Hz', def: 1, min: 1e-4, max: 20000, when: (p) => p.dig }, { key: 'fbits', label: 'CV bits', def: 16, min: 2, max: BUS_MAX, int: true, when: (p) => p.dig }, { key: 'pbits', label: 'PW bits', def: 8, min: 2, max: BUS_MAX, int: true, when: (p) => p.dig },
    { key: 'sync', label: 'Sync pins', type: 'bool', def: true, old: false, pins: true }],
  label: (c) => (c.props.dig ? '' : fmtSI(c.props.f, 'Hz')),
  as: (c) => (c.props.dig ? VCO_DIG : null),
  termNameOf: (c, k) => (c.props.dig ? VCO_DIG.termNameOf(c, k) : vcoL(c).pins[k]?.name),
  termsOf: (c) => vcoL(c).pins.map((p) => [p.x, p.y]), box: (c) => vcoL(c).box, paths: (c) => vcoL(c).pins.map((p, k) => ({ pts: [[p.x, p.y], [p.bx, p.by]], k })),
  labelOff: (c) => (c.props.sync ? [4.3, vcoL(c).top] : [0, vcoL(c).box[1] - 0.4]),
  draw(g, c) { drawBlock(g, c.props.dig ? VCO_DIG.lay(c) : vcoL(c), 'VCO', { titleSize: 1 }); },
  init(el) { Object.assign(el.st, { ph: 0, f: +el.c.props.f || 0, pw: 0.5, y: [0, 0, 0, 0], sel: 0, ...vcoSync() }); },
  /** the waves after a step of h, and the phase then (it may be asked again for the same step: only took goes on) */
  wave(st, h) {
    const d = clamp(st.f * h, 0, 0.45), p = (st.ph + d) % 1, q = (p - st.pw + 1) % 1, y = st.y, fresh = (1 - st.at) * d, cut = st.sy === 1;
    this.pulse(st, st.ph + d >= 1 && !(cut && p <= fresh) ? 1 - p / d : -1, !cut && p < 0.05);
    if (st.sy) return this.jump(st, d, p, q, fresh);
    y[0] = 5 * (2 * p - 1 - blep(p, d)); y[1] = 5 * ((p < st.pw ? 1 : -1) + blep(p, d) - blep(q, d)); y[2] = 5 * (p < 0.5 ? 4 * p - 1 : 3 - 4 * p); y[3] = 5 * Math.sin(2 * Math.PI * p);
    return p;
  },
  /** the same in the step before a sync, and in the one it is in */
  jump(st, d, p, q, fresh) {
    const y = st.y, t = st.at, cut = st.sy === 1, pw = st.pw, now = cut ? fresh : p, v = vcoShape(now, pw);
    // (of its own jumps, those that come before the sync: u is how far the phase is past one)
    const own = (u) => ((cut ? u < d && u > fresh : u < d || 1 - u < t * d) ? blep(u, d) : 0), a = own(p), b = own(q);
    v[0] -= a; v[1] += a - b;
    if (cut) { const u = (fresh - pw + 1) % 1; if (fresh >= pw || u > 1 - d) v[1] -= blep(u, d); }
    else { const from = vcoShape((p + t * d) % 1, pw), to = vcoShape(0, pw); st.J = to.map((x, k) => (x - from[k]) / 2); }
    for (let k = 0; k < 4; k++) y[k] = 5 * (v[k] + st.J[k] * (cut ? -t * t : (1 - t) ** 2));
    return now;
  },
  /** SYNC OUT in a step in which a cycle ended at x (0 to 1; −1: none did); on: it may stay high. (hi: 1 it is high, 2 it has to be in the next step) */
  pulse(st, x, on) {
    const H = LOGIC_HIGH, T = LOGIC_TH, e = x + T / H;
    st.so = 0; st.hi1 = 0;
    if (x >= 0) { st.so = e <= 1 ? T / e : Math.max(0, (T - (e - 1) * H) / (2 - e)); st.hi1 = st.so < (T + H) / 2 ? 2 : 1; }
    else if (st.hi === 2 || (st.hi && on)) { st.so = H; st.hi1 = 1; }
  },
  /** a step is taken: v is the voltage at SYNC IN */
  took(st, S, v) {
    if (S.mode === 'tran' && st.p1 !== undefined) {
      st.ph = st.p1; st.hi = st.hi1; if (st.sy) st.sy--;
      if (st.sv <= LOGIC_TH && v > LOGIC_TH) { st.sy = 2; st.at = (LOGIC_TH - st.sv) / (v - st.sv); }
    }
    st.sv = v;
  },
  stamp(el, S) {
    const st = el.st, n = el.n;
    S.G(n[0], 0, 1); S.G(n[1], 0, 1e-7); S.Isrc(0, n[1], 2.5e-7);
    if (S.mode === 'tran' && S.iter === 0) st.p1 = this.wave(st, S.dt);
    const on = S.mode === 'tran'; for (let k = 0; k < 4; k++) putOut(S, n[k + 3], on ? st.y[k] : 0); putOut(S, n[7], on ? st.y[st.sel] : 0);
    if (n.length > 8) { S.G(n[8], 0, 1e-7); putOut(S, n[9], on ? st.so : 0); }
  },
  accept(el, S) {
    const st = el.st, n = el.n, i = S.V(n[0]);
    this.took(st, S, n.length > 8 ? S.V(n[8]) : 0);
    st.f = Math.min(20000, el.c.props.f * 2 ** clamp(i * 1e5, -14, 14)); st.pw = clamp(0.05 + S.V(n[1]) * 0.18, 0.05, 0.95); st.sel = chosen(S.V(n[2]), 4);
  },
  flow(el, S) { const n = el.n; const on = S.mode === 'tran', y = el.st.y; el.ti = [S.V(n[0]), 0, 0, ...y.map((v, k) => outI(S, n[k + 3], on ? v : 0)), outI(S, n[7], on ? y[el.st.sel] : 0), ...(n.length > 8 ? [0, outI(S, n[9], on ? el.st.so : 0)] : [])]; },
  measure: (el, S) => ({ v: S.V(el.n[7]), i: el.ti ? -el.ti[7] : 0 }),
  readout: (el) => [['Frequency', fmtSI(el.st.f, 'Hz', 5)]],
});

const VCO_DIG = ddef('vcodig', {
  name: 'Oscillator (VCO)', cat: 'Synthesizer', prefix: 'U', between: true, props: TYPES.vco.props,
  lkey: (c) => `${pv(c, 'fbits', 16, 2, BUS_MAX)},${pv(c, 'pbits', 8, 2, BUS_MAX)},${!!c.props.sync}`,
  layout: (c) => vcoLayout(c.props.sync, { w: pv(c, 'fbits', 16, 2, BUS_MAX) }, { w: pv(c, 'pbits', 8, 2, BUS_MAX) }, { w: 4 }, { w: 1, a: true }),
  draw: TYPES.vco.draw, wave: TYPES.vco.wave, jump: TYPES.vco.jump, pulse: TYPES.vco.pulse, took: TYPES.vco.took,
  setup(el) { Object.assign(el.st, { ph: 0, f: 0, pw: 0.5, y: [0, 0, 0, 0], sel: 0, mix: 0, ...vcoSync() }); },
  out(st) { const m = st.mix || 2, y = st.y; let v = 0, n = 0; for (let k = 0; k < 4; k++) if ((m >> k) & 1) { v += y[k]; n++; } return v / n; },
  astamp(el, S) {
    const st = el.st, n = el.n, on = S.mode === 'tran';
    if (on && S.iter === 0) st.p1 = this.wave(st, S.dt);
    for (let k = 0; k < 4; k++) putOut(S, n[k + 3], on ? st.y[k] : 0); putOut(S, n[7], on ? this.out(st) : 0);
    if (n.length > 8) { S.G(n[8], 0, 1e-7); putOut(S, n[9], on ? st.so : 0); }
  },
  eval(el, D) {
    const st = el.st, c = el.c;
    if (D.ok(0)) st.f = Math.min(20000, Number(D.v(0)) * (+c.props.step || 0)); if (D.ok(1)) st.pw = clamp(Number(D.v(1)) / 2 ** el.g[1].length, 0.05, 0.95); if (D.ok(2)) st.mix = D.v(2);
  },
  aaccept(el, S, ti) { const st = el.st, n = el.n, on = S.mode === 'tran'; for (let k = 0; k < 4; k++) ti[k + 3] = outI(S, n[k + 3], on ? st.y[k] : 0); ti[7] = outI(S, n[7], on ? this.out(st) : 0); if (n.length > 8) ti[9] = outI(S, n[9], on ? st.so : 0); },
  measure: TYPES.vco.measure,
  more: (el) => [['Frequency', fmtSI(el.st.f, 'Hz', 5)], ['Pulse width', `${fmtNum(el.st.pw * 100, 3)} %`]],
});
delete TYPES.vcodig; VCO_DIG.type = 'vco';               // (not a part of its own)
{ const read = VCO_DIG.accept; VCO_DIG.accept = (el, S) => { VCO_DIG.took(el.st, S, el.n.length > 8 ? S.V(el.n[8]) : 0); read(el, S); }; }

/* ---------- the filter ----------
   A state-variable one, two poles: low-pass, band-pass and high-pass at once, and at OUT the one SEL chooses. IN and CV take currents, as the oscillator's
   CV: every signal comes in through 100 kΩ of its own, and each volt through 100 kΩ on CV is an octave. RES: 0 V for none, from about 4 V on it
   swings by itself. Worked out by the trapezoidal rule, right up to the highest notes; what is stored in it is held within ±10 V, softly. */
const VCF_L = blockLayout({ hw: 3, sp: 2, pins: [{ name: 'IN', side: 'l' }, { name: 'CV', side: 'l' }, { name: 'RES', side: 'l' }, { name: 'SEL', side: 'l' }, { name: 'LP', side: 'r' }, { name: 'BP', side: 'r' }, { name: 'HP', side: 'r' }, { name: 'OUT', side: 'r' }] });
def('vcf', {
  name: 'Filter (VCF)', cat: 'Synthesizer', prefix: 'U', ...blockPart(VCF_L, 'VCF'),
  desc: 'Low-pass, band-pass and high-pass at once. Signals come to IN through 100 kΩ each. Each volt that reaches CV through 100 kΩ opens it an octave. RES: resonance, 0 to 5 V. OUT: the one that SEL chooses, 0 to 5 V.',
  props: [{ key: 'f', label: 'Frequency at 0 V', unit: 'Hz', def: 1000, min: 0.1, max: 20000 }],
  label: (c) => fmtSI(c.props.f, 'Hz'),
  init(el) { Object.assign(el.st, { a: 0, b: 0, f: +el.c.props.f || 0, k: 2, y: [0, 0, 0], sel: 0 }); },
  read(el, S) { const st = el.st, r = clamp(S.V(el.n[2]) / 4, 0, 1.25); st.f = clamp(el.c.props.f * 2 ** clamp(S.V(el.n[1]) * 1e5, -14, 14), 1, 21000); st.k = 2 * (1 - r) ** (r < 1 ? 1.5 : 1); if (r >= 1) st.k = (1 - r) * 0.2; st.sel = chosen(S.V(el.n[3]), 3); },
  stamp(el, S) {
    const st = el.st, n = el.n, on = S.mode === 'tran'; S.G(n[0], 0, 1); S.G(n[1], 0, 1);
    for (let k = 0; k < 3; k++) putOut(S, n[k + 4], on ? st.y[k] : 0); putOut(S, n[7], on ? st.y[st.sel] : 0);
  },
  accept(el, S) {
    const st = el.st;
    if (S.mode === 'tran') {
      const x = S.V(el.n[0]) * 1e5, g = Math.tan(Math.min(1.5, Math.PI * st.f * S.dt)), k = st.k, v = (st.a + g * (x - st.b)) / (1 + g * (g + k)), w = st.b + g * v;
      st.a = 10 * Math.tanh((2 * v - st.a) / 10); st.b = 10 * Math.tanh((2 * w - st.b) / 10); st.y[0] = w; st.y[1] = v; st.y[2] = x - k * v - w;
    }
    this.read(el, S);
  },
  flow(el, S) { const n = el.n, on = S.mode === 'tran', y = el.st.y; el.ti = [S.V(n[0]), S.V(n[1]), 0, 0, ...y.map((v, k) => outI(S, n[k + 4], on ? v : 0)), outI(S, n[7], on ? y[el.st.sel] : 0)]; },
  /* For the frequency analyses: what it makes of its input, as it is set at rest. */
  acAt(el, w, add) {
    const st = el.st, n = el.n; if (n[0] <= 0) return;
    const u = w / (2 * Math.PI * st.f), re = 1 - u * u, im = st.k * u, q = re * re + im * im, D = [re / q, -im / q], H = [D, [-D[1] * u, D[0] * u], [-u * u * D[0], -u * u * D[1]]];
    [[4, H[0]], [5, H[1]], [6, H[2]], [7, H[st.sel]]].forEach(([k, [a, b]]) => { if (n[k] > 0) add(n[k] - 1, n[0] - 1, -OUT_G * 1e5 * a, -OUT_G * 1e5 * b); });
  },
  measure: (el, S) => ({ v: S.V(el.n[7]), i: el.ti ? -el.ti[7] : 0 }),
  readout: (el) => [['Cut-off', fmtSI(el.st.f, 'Hz')], ['Q', el.st.k > 0.01 ? fmtNum(1 / el.st.k, 3) : '∞']],
});

/* ---------- the envelope generator ----------
   Attack, decay, sustain, release: 0 to 5 V each; the times go from 1 ms to 10 s, ten times longer for each 1.25 V. */
const EG_L = blockLayout({ hw: 4, sp: 2, pins: [{ name: 'GATE', side: 'l' }, { name: 'A', side: 'l' }, { name: 'D', side: 'l' }, { name: 'S', side: 'l' }, { name: 'R', side: 'l' }, { name: 'OUT', side: 'r' }, { name: '−OUT', side: 'r' }, { name: 'INV', side: 'b' }] });
const egTime = (v) => 1e-3 * 10 ** (clamp(v, 0, 5) * 0.8);
def('envgen', {
  name: 'Envelope Generator', cat: 'Synthesizer', prefix: 'U', ...blockPart(EG_L, 'ADSR'),
  desc: 'A voltage that rises when GATE goes high, falls to a level, stays, and dies away when it goes low. A, D, R: the times, 1 ms to 10 s; S: the level; all 0 to 5 V. INV high: upside down. −OUT: below 0 V.',
  props: [], label: () => '',
  init(el) { Object.assign(el.st, { v: 0, stage: 0, on: false, o: 0 }); },
  stamp(el, S) { const st = el.st, n = el.n; putOut(S, n[5], st.o); putOut(S, n[6], -st.o); },
  accept(el, S) {
    const st = el.st, n = el.n;
    if (S.mode === 'tran') {
      const on = S.V(n[0]) > LOGIC_TH, h = S.dt; if (on && !st.on) st.stage = 1; if (!on) st.stage = 0; st.on = on;
      if (st.stage === 1) { st.v += (1.3 - st.v) * (1 - Math.exp((-h * 1.47) / egTime(S.V(n[1])))); if (st.v >= 1) { st.v = 1; st.stage = 2; } }
      else { const to = st.stage ? clamp(S.V(n[3]) / 5, 0, 1) : 0; st.v += (to - st.v) * (1 - Math.exp((-h * 3) / egTime(S.V(n[st.stage ? 2 : 4])))); }
    }
    st.o = S.V(n[7]) > LOGIC_TH ? 5 - 5 * st.v : 5 * st.v;
  },
  flow(el, S) { const o = el.st.o; el.ti = [0, 0, 0, 0, 0, outI(S, el.n[5], o), outI(S, el.n[6], -o), 0]; },
  measure: (el, S) => ({ v: S.V(el.n[5]), i: el.ti ? -el.ti[5] : 0 }),
  readout: (el, S) => [['Output', fmtSI(S.V(el.n[5]), 'V')], ['Attack', fmtSI(egTime(S.V(el.n[1])), 's')], ['Decay', fmtSI(egTime(S.V(el.n[2])), 's')], ['Sustain', `${Math.round(clamp(S.V(el.n[3]) / 5, 0, 1) * 100)} %`], ['Release', fmtSI(egTime(S.V(el.n[4])), 's')]],
});

/* ---------- the gain cell ----------
   A current into IN (which stays at ground: put a resistor before it) is drawn at OUT, as much of it as CV lets through: all of it at 0 V, half as
   much for every 0.2 V more (33 mV for a decibel). With an op-amp's input behind OUT it is an amplifier; with a capacitor over that op-amp, the
   tuned half of a filter. */
const VCA_L = blockLayout({ hw: 2, sp: 2, pins: [{ name: 'IN', side: 'l' }, { name: 'OUT', side: 'r' }, { name: 'CV', side: 'b' }] });
def('vca', {
  name: 'Gain Cell (VCA)', cat: 'Synthesizer', prefix: 'U', ...blockPart(VCA_L, 'VCA', { titleSize: 0.8 }),
  desc: 'Passes a current on, more or less of it: all at 0 V on CV, 1 dB less for each 33 mV. Put a resistor before IN, and an op-amp behind OUT.',
  props: [{ key: 'max', label: 'Highest gain', unit: 'dB', def: 20, min: -20, max: 40 }], label: () => '',
  gain: (c, v) => 10 ** (clamp(-v / 0.033, -120, +c.props.max || 0) / 20),
  init(el) { el.st.g = 1; },
  stamp(el, S) { const n = el.n; S.G(n[0], 0, 0.1); S.VCCS(n[1], 0, n[0], 0, 0.1 * el.st.g); },
  flow(el, S) { const i = S.V(el.n[0]) * 0.1; el.ti = [i, i * el.st.g, 0]; },
  accept(el, S) { el.st.g = this.gain(el.c, S.V(el.n[2])); },
  measure: (el, S) => ({ v: S.V(el.n[2]), i: el.ti ? el.ti[1] : 0 }),
  readout: (el, S) => [['Gain', `${(20 * Math.log10(el.st.g)).toFixed(1)} dB`], ['Current in', fmtSI(el.ti ? el.ti[0] : 0, 'A')]],
});

/* ---------- the knobs of a front panel ----------
   A round knob to drag up or right (more), down or left (less), with its name above it: one that puts out a voltage (between any two), one that passes on a part of what comes in (either way up,
   if wanted), a potentiometer like any other, single or double (two on one shaft), or a switch, whose positions are written around it and which puts out a voltage for each (for a SEL pin). */
const KNOBS = ['0 to 5 V', '−5 to 5 V', 'part of IN', 'part of IN, + or −', 'switch', 'potentiometer', 'double potentiometer', 'X to Y'], KNOB_KINDS = [0, 1, 7, 2, 3, 4, 5, 6].map((i) => KNOBS[i]), KNOB_MOST = 8, knobThrough = (c) => String(c.props.kind).startsWith('part'), knobDual = (c) => c.props.kind === KNOBS[6], knobPot = (c) => c.props.kind === KNOBS[5] || knobDual(c);
/** A potentiometer's pins: each one's place and name, in threes: an end, the wiper, the other end. */
const knobPins = (c) => (knobDual(c) ? [[-5, 'A1'], [-3, 'AW'], [-1, 'A2'], [1, 'B1'], [3, 'BW'], [5, 'B2']] : [[-2, '1'], [0, 'W'], [2, '2']]);
const knobMarks = (c) => range(clamp(Math.round(+c.props.n || 2), 2, KNOB_MOST), (i) => String(c.props['m' + (i + 1)] || i + 1));
const knobAt = (c) => { const p = clamp(+c.props.pos || 0, 0, 1); if (c.props.kind !== 'switch') return p; const n = knobMarks(c).length; return Math.round(p * (n - 1)) / (n - 1); };
const knobGain = (c) => (c.props.kind === KNOBS[3] ? 2 * knobAt(c) - 1 : knobAt(c)), knobVolts = (c) => { const p = knobAt(c), k = c.props.kind; if (k === 'switch') { const n = knobMarks(c).length; return ((Math.round(p * (n - 1)) + 0.5) * 5) / n; } const e = knobEnds(c); if (e) return e[0] + (e[1] - e[0]) * p; return k === KNOBS[1] ? 10 * p - 5 : 5 * p; };
/** The voltages at its two ends, of one whose user says them. */
const knobEnds = (c) => (c.props.kind === KNOBS[7] ? [+c.props.lo || 0, +c.props.hi || 0] : null);
const knobFrom = new Map();                            // (while some are dragged, by a finger each: where from)
def('knob', {
  name: 'Panel Knob', cat: 'Synthesizer', terms: [[0, 3]], box: (c) => (knobDual(c) ? [-5, -3.1, 5, 3] : [-2, -3.1, 2, 3]), labelOff: [0, -3.5], interactive: true,
  termsOf: (c) => (knobPot(c) ? knobPins(c).map(([x]) => [x, 3]) : knobThrough(c) ? [[-1, 3], [1, 3]] : [[0, 3]]), termNameOf: (c, k) => (knobPot(c) ? knobPins(c)[k]?.[1] : knobThrough(c) ? ['IN', 'OUT'][k] : 'OUT'),
  pinKey: (n) => String(n).replace(/^A(?=[12W]$)/, ''),       // (a single one made double: its wires go to the first of the two)
  desc: 'Drag it up or right for more, down or left for less, or scroll over it. It puts out a voltage, between any two you set, or a part of what comes in; or it is a switch, with a voltage for each position; or a potentiometer, single or double.',
  props: [{ key: 'label', label: 'Label', type: 'text', def: '' }, { key: 'kind', label: 'What it does', type: 'select', def: KNOBS[0], options: KNOB_KINDS, pins: true }, { key: 'lo', label: 'X (turned down)', unit: 'V', def: 0, when: (p) => p.kind === KNOBS[7] }, { key: 'hi', label: 'Y (turned up)', unit: 'V', def: 10, when: (p) => p.kind === KNOBS[7] }, { key: 'pos', label: 'Position', type: 'range', def: 0.5, min: 0, max: 1, step: 0.01 }, { key: 'r', label: 'Resistance', unit: 'Ω', def: 10000, min: 1e-3, when: (p) => knobPot({ props: p }) }, { key: 'taper', label: 'Taper', type: 'select', def: 'linear', options: TAPERS, when: (p) => knobPot({ props: p }) },
    { key: 'n', label: 'Positions', def: 2, min: 2, max: KNOB_MOST, int: true, when: (p) => p.kind === 'switch' }, ...range(KNOB_MOST, (i) => ({ key: 'm' + (i + 1), label: `Position ${i + 1}`, type: 'text', def: '', when: (p) => p.kind === 'switch' && i < clamp(Math.round(+p.n || 2), 2, KNOB_MOST) }))],
  label: () => '',
  draw(g, c) {
    const f = g.fg, sw = c.props.kind === 'switch', n = sw ? knobMarks(c).length : 11, at = (u, r) => { const a = (-135 + 270 * u) * (Math.PI / 180); return [Math.sin(a) * r, -Math.cos(a) * r + 0.2]; }, p = knobAt(c), ends = knobEnds(c), two = c.props.kind === KNOBS[1] || c.props.kind === KNOBS[3] || (ends && ends[0] && ends[0] === -ends[1]);
    for (let i = 0; i < n; i++) { const u = i / (n - 1), a = at(u, 1.25), b = at(u, two && i === 5 ? 1.6 : 1.45); g.line(...a, ...b, g.muted); if (sw) g.text(knobMarks(c)[i], ...at(u, 1.85), { size: 0.5, color: g.muted }); }
    if (ends) ends.forEach((v, i) => g.text(fmtSI(v, 'V').replace('-', '−'), i ? 1.3 : -1.3, 1.6, { size: 0.45, color: g.muted }));
    g.circle(0, 0.2, 1.1, f, g.bg); g.line(...at(p, 0.35), ...at(p, 1), g.on, 3);
    if (c.props.label) g.text(c.props.label, 0, -2.6, { size: 0.75, weight: 600, color: f });
    if (knobPot(c)) {
      const dual = knobDual(c); knobPins(c).forEach(([x, t], i) => { const w = i % 3 === 1; g.line(x, w ? (dual ? 1.45 : 1.3) : 2.1, x, 3, g.tc(i)); g.text(t, x + (w ? (dual ? 0.45 : 0.35) : 0), w ? 2.2 : 1.8, { size: 0.4, color: g.muted }); });
      if (dual) for (let q = -3; q < 3; q += 0.5) g.line(q, 1.45, Math.min(q + 0.25, 3), 1.45, g.muted);      // (the shaft)
    }
    else if (knobThrough(c)) { g.line(-1, 2, -1, 3, g.tc(0)); g.line(1, 2, 1, 3, g.tc(1)); g.text('IN', -1, 1.7, { size: 0.4, color: g.muted }); g.text('OUT', 1, 1.7, { size: 0.4, color: g.muted }); } else g.line(0, 1.3, 0, 3, g.tc(0));
  },
  grabs: (c, p) => Math.hypot(p[0], p[1] - 0.2) < 1.5,
  turn(c, u) { const was = c.props.pos; c.props.pos = Math.round(clamp(u, 0, 1) * 1000) / 1000; return c.props.pos !== was; },
  interact(c, phase, p, o = {}) {
    const id = o.id ?? 0, was = knobFrom.get(id), [x, y] = xf(c, ...p);      // (up and right as on the board, however the knob is turned)
    if (phase === 'down' && this.grabs(c, p)) { knobFrom.set(id, { c, x, y, pos: knobAt(c) }); return false; }
    if (phase === 'drag' && was?.c === c) return this.turn(c, was.pos + (x - was.x + was.y - y) / 6);
    if (phase === 'up') { knobFrom.delete(id); if (was?.c === c && c.props.kind === 'switch') { const n = knobMarks(c).length, i = Math.round(knobAt(c) * (n - 1)); return this.turn(c, (Math.hypot(x - was.x, y - was.y) < 0.3 ? (i + 1) % n : i) / (n - 1)); } }
    return false;
  },
  wheel(c, d) { return this.turn(c, c.props.kind === 'switch' ? knobAt(c) - Math.sign(d) / (knobMarks(c).length - 1) : knobAt(c) - d * 0.02); },
  same: (el) => knobThrough(el.c) || knobPot(el.c),
  halves(c) { const r = +c.props.r || 1, p = potPart(c.props); return [1 / Math.max(r * p, 1e-3), 1 / Math.max(r * (1 - p), 1e-3)]; },
  stamp(el, S) { const n = el.n; if (knobPot(el.c)) { const [a, b] = this.halves(el.c); for (let k = 0; k < n.length; k += 3) { S.G(n[k], n[k + 1], a); S.G(n[k + 1], n[k + 2], b); } } else if (knobThrough(el.c)) { S.G(n[1], 0, OUT_G); S.VCCS(0, n[1], n[0], 0, OUT_G * knobGain(el.c)); } else putOut(S, n[0], knobVolts(el.c)); },
  accept() {},
  flow(el, S) { const n = el.n; if (knobPot(el.c)) { const [a, b] = this.halves(el.c); el.ti = []; for (let k = 0; k < n.length; k += 3) { const x = (S.V(n[k]) - S.V(n[k + 1])) * a, y = (S.V(n[k + 2]) - S.V(n[k + 1])) * b; el.ti.push(x, -(x + y), y); } return; } el.ti = knobThrough(el.c) ? [0, outI(S, n[1], S.V(n[0]) * knobGain(el.c))] : [outI(S, n[0], knobVolts(el.c))]; },
  paths: (c) => (knobPot(c) ? knobPins(c).map(([x], k) => ({ pts: [[x, 3], [x, k % 3 !== 1 ? 2.1 : knobDual(c) ? 1.45 : 1.3]], k })) : knobThrough(c) ? [{ pts: [[-1, 3], [-1, 2]], k: 0 }, { pts: [[1, 3], [1, 2]], k: 1 }] : [{ pts: [[0, 3], [0, 1.3]], k: 0 }]),
  measure: (el, S) => { const k = knobPot(el.c) ? 1 : el.n.length - 1; return { v: S.V(el.n[k]), i: el.ti ? -el.ti[k] : 0 }; },
  readout(el, S) { return [['Position', el.c.props.kind === 'switch' ? knobMarks(el.c)[Math.round(knobAt(el.c) * (knobMarks(el.c).length - 1))] : `${Math.round((knobThrough(el.c) ? knobGain(el.c) : knobAt(el.c)) * 100)} %`], ['Output', fmtSI(this.measure(el, S).v, 'V')]]; },
});

/* A frame around parts that belong together, with a title: only drawn. (It is taken hold of by its edge, so that what is in it can be.) */
def('frame', {
  name: 'Frame', cat: 'Annotation', terms: [], annotation: true,
  desc: 'A box with a title, to group parts. Hold it by its edge; selected, it has points to drag it to size.',
  props: [{ key: 'label', label: 'Title', type: 'text', def: 'Frame' }, { key: 'w', label: 'Width', def: 20, min: 2, max: 400 }, { key: 'h', label: 'Height', def: 12, min: 2, max: 400 }],
  box: (c) => [0, 0, Math.max(2, +c.props.w || 2), Math.max(2, +c.props.h || 2)], label: () => '',
  hit: (c, p) => { const w = Math.max(2, +c.props.w || 2), h = Math.max(2, +c.props.h || 2); return p[0] < 0.4 || p[1] < 0.6 || p[0] > w - 0.4 || p[1] > h - 0.4; },
  draw(g, c) {
    const w = Math.max(2, +c.props.w || 2), h = Math.max(2, +c.props.h || 2), t = String(c.props.label || ''), col = g.sel ? g.fg : g.muted, tw = t ? textW(t, 0.9, 600) + 0.8 : 0;
    if (t) { g.line(0, 0, 1, 0, col); g.line(Math.min(w, 1 + tw), 0, w, 0, col); g.text(t, 1 + tw / 2, 0, { size: 0.9, weight: 600, color: col }); } else g.line(0, 0, w, 0, col);
    g.poly([[w, 0], [w, h], [0, h], [0, 0]], col);
  },
  /** Its drag points: the corners, and the middles of the sides. dx, dy: which sides each one moves. */
  handles: (c) => { const [, , w, h] = TYPES.frame.box(c); return [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1]].map(([i, j]) => ({ x: (i * w) / 2, y: (j * h) / 2, dx: i - 1, dy: j - 1 })); },
  /** One of them dragged to (x, y), as the frame sees it: whole steps, the opposite side stays where it is. */
  resize(c, { dx, dy }, x, y) {
    const [, , w, h] = this.box(c);
    let l = 0, t = 0, r = w, b = h; x = Math.round(x); y = Math.round(y);
    if (dx > 0) r = Math.max(2, x); if (dx < 0) l = Math.min(Math.floor(w) - 2, x); if (dy > 0) b = Math.max(2, y); if (dy < 0) t = Math.min(Math.floor(h) - 2, y);
    if (!l && !t && r === w && b === h) return false;
    [c.x, c.y] = xf(c, l, t); c.props.w = r - l; c.props.h = b - t; return true;
  },
  measure: () => ({ v: 0, i: 0 }), readout: () => [],
});

/* ---------- the keyboard ----------
   CV: 0 V for middle C, 1 V more an octave up; it stays where it was after the key is let go. There is one CV, so of all the keys that are down the last
   one pressed sounds, and when it is let go the one before it again. A key pressed with Shift, or while another finger is on the keyboard, stays down until
   it is pressed again. Its sequencer (SeqPanel) plays `song` round and round, to the end of the last bar with a note in it; a sixteenth for each word: a
   note (C3, F#2), a dot for a rest, _ to hold the one before; a key that is down goes first. The keys are white and black whatever the app looks like. */
const KEY_W = 8 / 7, WHITE = [0, 2, 4, 5, 7, 9, 11], BLACK = [1, 3, -1, 6, 8, 10, -1], isBlack = (k) => BLACK.includes(((k % 12) + 12) % 12);
const noteOf = (s) => { const m = String(s).match(/^([A-Ga-g])([#b]?)(-?\d+)$/); return m ? { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * (+m[3] + 1) : null; };
const noteName = (n, sharp = '♯') => ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][((n % 12) + 12) % 12].replace('#', sharp) + (Math.floor(n / 12) - 1);
const BAR = 16, songs = new Map();
/** A line as a list (a note's number, '_', or null), and in `n` how many steps there are to go round: whole bars. */
const songOf = (s) => { let l = songs.get(s); if (!l) { l = String(s || '').trim().split(/\s+/).filter(Boolean).map((w) => (w === '_' ? '_' : noteOf(w))); while (l.length && (l[l.length - 1] === null || !l.some((w) => typeof w === 'number'))) l.pop(); l.n = Math.ceil(l.length / BAR) * BAR; if (songs.size > 50) songs.clear(); songs.set(s, l); } return l; };
const keyOct = (c) => clamp(Math.round(+c.props.octs || 2), 1, 8), keyLow = (c) => 12 * (Math.round(+c.props.oct || 0) + 1), keyLeft = (c) => 8 - 8 * keyOct(c);
/* Which keys are down: c._down, in the order they were pressed; c._stay: those that stay; c._hands: which finger is on which. */
const Keys = {
  down(c, k, o = {}) {
    const D = (c._down ||= []), T = (c._stay ||= []), H = (c._hands ||= []), id = o.id ?? 0, i = T.indexOf(k);
    if (i >= 0) { T.splice(i, 1); D.splice(D.indexOf(k), 1); H.push({ id, k: -1 }); return; }      // (it stayed down: now it comes up)
    const stay = o.shift || H.some((h) => h.id !== id && h.k >= 0); if (D.includes(k)) D.splice(D.indexOf(k), 1); D.push(k); if (stay) T.push(k); H.push({ id, k, stay });
  },
  up(c, id = 0) { const H = c._hands || [], i = H.findIndex((h) => h.id === id); if (i < 0) return false; const [h] = H.splice(i, 1); if (h.k >= 0 && !c._stay.includes(h.k) && !H.some((x) => x.k === h.k)) c._down.splice(c._down.indexOf(h.k), 1); return true; },
  slide(c, k, id = 0) { const h = (c._hands || []).find((x) => x.id === id); if (!h || h.k < 0 || h.stay || k < 0 || k === h.k) return false; this.up(c, id); if (c._stay.includes(k)) { c._hands.push({ id, k: -1 }); return true; } if (!c._down.includes(k)) c._down.push(k); c._hands.push({ id, k }); return true; },
  last: (c) => (c._down?.length ? c._down[c._down.length - 1] : -1), clear(c) { c._down = []; c._stay = []; c._hands = []; },
};
def('keyboard', {
  name: 'Keyboard', cat: 'Synthesizer', prefix: 'KB', terms: [[9, -1], [9, 1]], termNames: ['CV', 'GATE'], box: (c) => [keyLeft(c) - 2.2, -5.2, 9, 3.6], labelOff: (c) => [(keyLeft(c) + 7) / 2, -5.7], interactive: true, shifts: true,
  desc: 'Keys to play, with several fingers too; the last one pressed sounds. With Shift, or another finger on it, a key stays down until it is pressed again. CV: 1 V an octave, 0 V at middle C; GATE: 5 V while a key is down. SEQ opens its sequencer.',
  props: [
    { key: 'octs', label: 'Octaves', def: 2, min: 1, max: 8, int: true }, { key: 'oct', label: 'Lowest octave', def: 2, min: 0, max: 7, int: true },
    { key: 'lock', label: 'A click doesn’t select it', type: 'bool', def: false }, { key: 'play', label: 'Plays by itself', type: 'bool', def: false }, { key: 'bpm', label: 'Tempo', unit: 'BPM', def: 110, min: 20, max: 400 }, { key: 'song', label: 'song', type: 'text', def: '', hidden: true, tells: 'its melody, a sixteenth for each piece: a note (C4, F#3), _ holds the last one, . is a rest; with play=true' },
  ],
  label: () => '',
  draw(g, c, el) {
    const N = keyOct(c), x0 = keyLeft(c), f = g.fg, soft = 'rgba(120, 120, 128, 0.24)', edge = g.sel ? f : g.muted, low = keyLow(c), D = new Set(c._down || []), T = c._stay || []; if (!D.size && el?.st?.on) D.add(el.st.note - low);
    const round = (x, y, w, h, r, fill, line = 'rgba(0, 0, 0, 0)') => g.roundRect(x, y, w, h, r, line, fill);
    round(x0 - 2, -5, 10.5 - x0, 8.4, 0.9, g.bg); round(x0 - 2, -5, 10.5 - x0, 8.4, 0.9, 'rgba(120, 120, 128, 0.14)', edge);
    // its buttons: play or pause, back to the start, the sequencer; and on the left, whether a click selects it
    const y = -3.95, on = c.props.play, a = on ? '#fff' : f; round(x0, y - 0.65, 1.3, 1.3, 0.65, on ? g.on : soft);
    if (on) { round(x0 + 0.41, y - 0.28, 0.16, 0.56, 0.05, a); round(x0 + 0.73, y - 0.28, 0.16, 0.56, 0.05, a); } else g.poly([[x0 + 0.48, y - 0.3], [x0 + 0.98, y], [x0 + 0.48, y + 0.3]], a, true, a);
    round(x0 + 1.6, y - 0.65, 1.3, 1.3, 0.65, soft); round(x0 + 1.98, y - 0.28, 0.12, 0.56, 0.04, f); g.poly([[x0 + 2.58, y - 0.28], [x0 + 2.2, y], [x0 + 2.58, y + 0.28]], f, true, f);
    round(x0 + 3.2, y - 0.65, 2.7, 1.3, 0.65, soft); g.text('SEQ', x0 + 4.55, y, { size: 0.65, weight: 600, color: f });
    const lk = !!c.props.lock, lx = x0 - 1; round(lx - 0.6, -0.6, 1.2, 1.2, 0.35, lk ? g.on : soft); const lc = lk ? '#fff' : f; round(lx - 0.27, -0.08, 0.54, 0.42, 0.09, lc); g.shape((x) => { x.moveTo(lx - 0.17, -0.08); x.lineTo(lx - 0.17, -0.22); x.arc(lx, -0.22, 0.17, Math.PI, lk ? 0 : -0.5); if (lk) x.lineTo(lx + 0.17, -0.08); }, lc);
    for (let i = 0; i < 7 * N; i++) { const x = x0 + i * KEY_W, k = 12 * Math.floor(i / 7) + WHITE[i % 7]; round(x + 0.02, -3, KEY_W - 0.04, 6, [0.08, 0.08, 0.28, 0.28], D.has(k) ? '#6cb8ff' : '#f9f9fb', '#b4b4ba'); if (T.includes(k)) g.circle(x + KEY_W / 2, 2.45, 0.17, '#0a5fc4', '#0a5fc4'); }
    for (let i = 0; i < 7 * N; i++) { const b = BLACK[i % 7]; if (b < 0) continue; const x = x0 + (i + 1) * KEY_W, k = 12 * Math.floor(i / 7) + b, d = D.has(k); round(x - 0.35, -3, 0.7, 3.7, [0.06, 0.06, 0.2, 0.2], d ? '#0a84ff' : '#1c1c1f', d ? '#d6ebff' : '#1c1c1f'); if (d) { round(x - 0.24, -3, 0.48, 3.4, [0, 0, 0.14, 0.14], '#4aa8ff'); g.glow(x, 0.4, 1.1, '74,168,255', 0.55); } if (T.includes(k)) g.circle(x, 0.2, 0.15, '#fff', '#fff'); }
    g.line(8.5, -1, 9, -1, g.tc(0)); g.line(8.5, 1, 9, 1, g.tc(1));
  },
  paths: () => [{ pts: [[9, -1], [8.5, -1]], k: 0 }, { pts: [[9, 1], [8.5, 1]], k: 1 }],
  keyAt(c, p) {
    const x0 = keyLeft(c), n = 7 * keyOct(c); if (!p || p[0] <= x0 || p[0] >= 8 || Math.abs(p[1]) >= 3) return -1;
    const u = (p[0] - x0) / KEY_W;
    if (p[1] < 0.7) { const i = Math.round(u) - 1, k = i >= 0 && i < n ? BLACK[i % 7] : -1; if (k >= 0 && Math.abs(u - i - 1) < 0.35 / KEY_W) return 12 * Math.floor(i / 7) + k; }
    const i = Math.min(n - 1, Math.floor(u)); return 12 * Math.floor(i / 7) + WHITE[i % 7];
  },
  grabs(c, p) { return this.keyAt(c, p) >= 0; },
  onLock: (c, p) => Math.abs(p[0] - keyLeft(c) + 1) < 0.8 && Math.abs(p[1]) < 0.8,
  shy(c, p) { return !!c.props.lock || this.onLock(c, p); },
  interact(c, phase, p, o = {}) {
    if (phase === 'click') {
      if (this.onLock(c, p)) { c.props.lock = !c.props.lock; return true; }
      const x = p[0] - keyLeft(c); if (p[1] > -3.1 || p[1] < -4.8 || x < -0.1) return false;
      if (x < 1.45) { c.props.play = !c.props.play; return true; } if (x < 3.05) { c._rewind = true; return true; } if (x < 6) Instruments.open(window.app, c); return false;
    }
    if (phase === 'down') { const k = this.keyAt(c, p); if (k < 0) return false; Keys.down(c, k, o); return true; }
    if (phase === 'drag') return Keys.slide(c, this.keyAt(c, p), o.id); if (phase === 'up') return Keys.up(c, o.id); return false;
  },
  letGo(c) { Keys.clear(c); },
  init(el) { Object.assign(el.st, { pos: 0, note: 60, on: false }); },
  flow(el, S) { const st = el.st; el.ti = [outI(S, el.n[0], (st.note - 60) / 12), outI(S, el.n[1], st.on ? LOGIC_HIGH : 0)]; },
  stamp(el, S) { putOut(S, el.n[0], (el.st.note - 60) / 12); putOut(S, el.n[1], el.st.on ? LOGIC_HIGH : 0); },
  accept(el, S) {
    const st = el.st, c = el.c, p = c.props;
    if (S.mode !== 'tran') return;
    const song = songOf(p.song), n = song.n, go = p.play && n > 0; if (c._rewind) { c._rewind = false; st.pos = 0; } else if (go) { st.pos += (S.dt * (+p.bpm || 0)) / 15; if (st.pos >= n) st.pos %= n; }
    const k = Keys.last(c); if (k >= 0) { st.note = keyLow(c) + k; st.on = true; return; }
    if (!go) { st.on = false; return; }
    const i = Math.floor(st.pos); let q = i; while (song[q] === '_' && q > 0) q--;
    const w = song[q]; st.on = typeof w === 'number' && (st.pos - i < 0.6 || song[(i + 1) % n] === '_'); if (st.on) st.note = w;
  },
  measure: (el, S) => ({ v: S.V(el.n[0]), i: 0 }),
  readout: (el, S) => [['Note played', noteName(el.st.note)], ['CV', fmtSI(S.V(el.n[0]), 'V', 4)], ['Gate', el.st.on ? 'high' : 'low']],
  open(app, c) { Instruments.open(app, c); }, openLabel: 'Open the sequencer', panel: () => SeqPanel,
  roll: { low: keyLow, rows: (c) => 12 * keyOct(c), len: (c) => songOf(c.props.song).n, bpm: { min: 20, max: 400, get: (p) => +p.bpm, set: (v) => ['bpm', v] }, jump(el, i) { el.st.pos = i; } },
  inspect(app, host, c) { app.actions(host, [['inspector', 'Sequencer', () => Instruments.open(app, c)]]).classList.add('one'); },
});

/* A sequencer in a window of its own (the keyboard's, and those of js/euro.js): a roll without an end, its keys (which play) up the side, a column for each sixteenth. It goes round
   at the end of the last bar that has a note in it. Press an empty place for a note, and drag to the right to hold it or up and down to move it; press a
   note to take it away. Along the top: the bars; pressed there, it plays from there; dragged, the roll moves (as with two fingers anywhere).
   The part says in `roll`: low and rows (its lowest note, how many there are), len (how many steps it goes round), bpm: { min, max, get(p), set: its value and what it is set to },
   jump(el, i): it plays on from step i; and led(el), if there is such a thing: whether another one's clock sets its pace. */
const SEQ_Y = 20, SEQ_W = 24;
class SeqPanel extends InstrPanel {
  constructor(app, elId, type) { super(app, elId, type, 700); }
  get of() { return TYPES[this.type].roll; }
  get rh() { return 14; }                              // (how high a row is, how wide the column at the left)
  get cx() { return 46; }
  low(c = this.el().c) { return this.of.low(c); }
  grow(on) { this.big = on; this.root.classList.toggle('full', on); this.front(); this.build(); }
  close() { if (this.big) { this.grow(false); return; } super.close(); }
  words() { return [...songOf(this.p.song)]; }
  put(list) { const l = Array.from(list, (w) => (w === '_' ? '_' : typeof w === 'number' ? noteName(w, '#') : '.')); while (l.length && l[l.length - 1] === '.') l.pop(); this.write({ song: l.join(' ') }); }
  write(props) { const el = this.el(); if (!el) return; Object.assign(el.c.props, props); this.sig = JSON.stringify(el.c.props); this.changed(false); this.dirty = true; }
  wipe() { this.put([]); }
  help() { return 'Press for a note and drag right to hold it. Press a note to take it away. It goes round after the last bar with a note in it.'; }
  /** Where the roll is to begin with: how far down. */
  first(el) { const w = this.words().filter((x) => typeof x === 'number'), mid = w.length ? (Math.max(...w) + Math.min(...w)) / 2 : this.of.mid ?? this.low(el.c) + this.rows / 2; return (this.low(el.c) + this.rows - mid) * this.rh - this.roll.clientHeight / 2; }
  render(el) {
    // over the whole window, or back
    const big = document.createElement('button'); big.type = 'button'; big.className = 'ibtn sm seq-big'; big.innerHTML = document.querySelector('#cd-big').innerHTML; big.title = this.big ? 'Exit full screen' : 'Full screen'; big.setAttribute('aria-label', big.title); big.onclick = () => this.grow(!this.big); this.tools.append(big);
    const p = el.c.props, top = document.createElement('div'), B = this.of.bpm; top.className = 'ipills';
    const run = this.pill(p.play ? 'Pause' : 'Play', () => { this.set('play', !this.p.play); }, !!p.play), back = this.pill('Reset', () => { const e = this.el(); if (e) { e.c._rewind = true; e.st.pos = 0; this.roll.scrollLeft = 0; this.seen = [0, this.roll.scrollTop]; this.app.editor.dirty = this.dirty = true; } });
    top.append(run, back, ...(this.of.led?.(el) ? [] : [this.number(B.get(p), 'BPM', (v) => this.set(...B.set(v)), { min: B.min, max: B.max })]), this.pill('Clear', () => this.wipe())); this.body.appendChild(top);
    this.rows = this.of.rows(el.c);
    const seen = this.seen, roll = this.roll = document.createElement('div'), far = this.far = document.createElement('div'); roll.className = 'seq-roll'; roll.append(far); this.body.appendChild(roll);
    const cv = this.cv = this.screen(far, 100); this.fingers = new Map(); this.hold = this.pan = null;
    this.note(this.body, this.help());
    roll.addEventListener('scroll', () => { if (this.roll === roll && roll.isConnected) this.seen = [roll.scrollLeft, roll.scrollTop]; this.dirty = true; if (!this.led) this.looked = performance.now(); this.led = false; this.reach(); });
    cv.addEventListener('pointerdown', (e) => this.press(e)); cv.addEventListener('pointermove', (e) => this.drag(e)); for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, (e) => this.lift(e));
    this.dirty = true; this.reach();
    if (seen) [roll.scrollLeft, roll.scrollTop] = seen; else roll.scrollTop = this.first(el);
  }
  /** As much roll as there is something on, or as was looked at, and some more. */
  reach() {
    const R = this.roll, W = R.clientWidth, H = Math.min(R.clientHeight, SEQ_Y + this.rows * this.rh), steps = Math.max(this.of.len(this.el().c) + 2 * BAR, Math.ceil((R.scrollLeft + 2 * W) / SEQ_W));
    this.far.style.width = this.cx + steps * SEQ_W + 'px'; this.far.style.height = SEQ_Y + this.rows * this.rh + 'px'; this.cv.style.width = W + 'px'; this.cv.style.height = H + 'px';
  }
  where(e) { const b = this.cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, row = clamp(Math.floor((y - SEQ_Y + this.roll.scrollTop) / this.rh), 0, this.rows - 1); return { x, y, row, i: Math.max(0, Math.floor((x - this.cx + this.roll.scrollLeft) / SEQ_W)), note: this.low() + this.rows - 1 - row, top: y < SEQ_Y, keys: x < this.cx && y >= SEQ_Y }; }
  /** Which step the note that sounds at step i began at, or −1. */
  start(l, i) { let k = i; while (k > 0 && l[k] === '_') k--; return typeof l[k] === 'number' ? k : -1; }
  // the keys at the left: pressed, slid along, let go
  keyDown(w, e, id) { Keys.down(this.el().c, w.note - this.low(), { id, shift: e.shiftKey }); }
  keyMove(w, id) { return Keys.slide(this.el().c, w.note - this.low(), id); }
  keyUp(id, c = this.el().c) { Keys.up(c, id); }
  // a finger on the roll: put down (what it begins: this.hold, with `was`, how it was before), moved along
  begin(w, e) {
    const l = this.words(), was = l.slice(), k = this.start(l, w.i), cut = (from) => { for (let q = from; q < l.length && l[q] === '_'; q++) l[q] = null; };
    if (k >= 0 && l[k] === w.note) { if (k === w.i) { l[k] = null; cut(k + 1); } else cut(w.i); this.put(l); return; }
    cut(w.i + 1); l[w.i] = w.note; this.hold = { id: e.pointerId, i: w.i, note: w.note, to: w.i, was }; this.put(l);
  }
  go(h, { i, note }) {
    const l = this.words(), to = Math.max(h.i, i); if (to === h.to && note === h.note) return;
    for (let q = h.i + 1; q <= Math.max(h.to, to); q++) l[q] = q <= to ? '_' : null; if (l[to + 1] === '_') l[to + 1] = null; l[h.i] = note; h.to = to; h.note = note; this.put(l);
  }
  press(e) {
    const w = this.where(e); e.preventDefault(); try { this.cv.setPointerCapture(e.pointerId); } catch { /* (gone already) */ }
    if (w.keys) { this.keyDown(w, e, 'q' + e.pointerId); this.fingers.set(e.pointerId, 'key'); this.app.editor.dirty = this.dirty = true; return; }
    this.fingers.set(e.pointerId, 'roll');
    if (e.pointerType === 'touch' && [...this.fingers.values()].filter((v) => v === 'roll').length > 1) { if (this.hold) { this.put(this.hold.was); this.hold = null; } this.pan = { id: e.pointerId, x: e.clientX, y: e.clientY, l: this.roll.scrollLeft, t: this.roll.scrollTop }; return; }
    if (w.top) { this.pan = { id: e.pointerId, x: e.clientX, y: e.clientY, l: this.roll.scrollLeft, t: this.roll.scrollTop, bar: w.x >= this.cx ? w.i : null }; return; }
    this.begin(w, e);
  }
  drag(e) {
    const h = this.hold, n = this.pan;
    if (n?.id === e.pointerId) { if (Math.hypot(e.clientX - n.x, e.clientY - n.y) > 4) n.moved = true; if (n.moved) { this.roll.scrollLeft = n.l - e.clientX + n.x; if (n.bar === undefined) this.roll.scrollTop = n.t - e.clientY + n.y; } return; }
    if (this.fingers.get(e.pointerId) === 'key') { if (this.keyMove(this.where(e), 'q' + e.pointerId)) this.app.editor.dirty = this.dirty = true; return; }
    if (h?.id === e.pointerId) this.go(h, this.where(e));
  }
  lift(e) {
    if (this.fingers.get(e.pointerId) === 'key') { this.keyUp('q' + e.pointerId); this.app.editor.dirty = this.dirty = true; }
    const n = this.pan; if (n?.id === e.pointerId) { if (!n.moved && n.bar != null) { const el = this.el(), N = this.of.len(el.c); if (N) { this.of.jump(el, n.bar % N); this.app.editor.dirty = this.dirty = true; } } this.pan = null; }
    if (this.hold?.id === e.pointerId) this.hold = null; this.fingers.delete(e.pointerId);
  }
  closing() { const c = this.el()?.c; if (c) for (const id of this.fingers?.keys() || []) this.keyUp('q' + id, c); }
  /** What sounds, and what is written: when neither changes, nothing is drawn again. */
  lit(el) { const D = new Set((el.c._down || []).map((k) => k + this.low(el.c))); if (!D.size && el.st.on) D.add(el.st.note); return D; }
  text(p) { return p.song; }
  tick(el) {
    const R = this.roll, c = el.c, n = this.of.len(c), pos = c._rewind ? 0 : Math.min(el.st.pos || 0, Math.max(0, n - 1e-9)), at = n ? Math.floor(pos) : -1, D = this.lit(el);
    const sig = `${at}|${[...D]}|${R.clientWidth}|${this.text(c.props)}`; if (!this.dirty && sig === this.was) return; this.was = sig; this.dirty = false;
    // it follows what plays, unless someone just looked elsewhere
    if (c.props.play && this.app.running && at >= 0 && !this.hold && !this.pan && performance.now() - (this.looked || 0) > 2500) { const x = at * SEQ_W, W = R.clientWidth - this.cx; if (x < R.scrollLeft || x > R.scrollLeft + W - SEQ_W) { this.led = true; R.scrollLeft = Math.floor(at / 4) * 4 * SEQ_W; } }
    this.reach(); const f = this.fit(this.cv); if (!f) { this.dirty = true; return; }
    const { ctx, W, H } = f, CX = this.cx, rh = this.rh, sx = R.scrollLeft, sy = R.scrollTop, X = (i) => CX + i * SEQ_W - sx, Y = (row) => SEQ_Y + row * rh - sy, ink = this.css('--ink'), dim = this.css('--ink-2'), acc = this.css('--accent') || '#0a84ff', i0 = Math.floor(sx / SEQ_W), i1 = Math.ceil((sx + W) / SEQ_W), r0 = Math.floor(sy / rh), r1 = Math.min(this.rows - 1, Math.ceil((sy + H) / rh)), v = { ctx, W, X, Y, i0, i1, r0, r1, D, ink, dim, acc };
    ctx.save(); ctx.beginPath(); ctx.rect(CX, SEQ_Y, W, H); ctx.clip();
    for (let r = r0; r <= r1; r++) { ctx.fillStyle = this.dark(c, r) ? 'rgba(120,120,128,0.20)' : 'rgba(120,120,128,0.07)'; ctx.fillRect(CX, Y(r), W, rh - 1); }
    ctx.strokeStyle = dim; ctx.lineWidth = 1; for (let i = i0; i <= i1; i++) { ctx.globalAlpha = i % BAR === 0 ? 0.7 : i % 4 === 0 ? 0.32 : 0.1; ctx.beginPath(); ctx.moveTo(Math.round(X(i)) + 0.5, SEQ_Y); ctx.lineTo(Math.round(X(i)) + 0.5, H); ctx.stroke(); } ctx.globalAlpha = 1;
    if (X(n) < W) { ctx.fillStyle = 'rgba(120,120,128,0.16)'; ctx.fillRect(X(n), SEQ_Y, W, H); }                    // (after the end: not played)
    if (at >= 0) { ctx.fillStyle = acc; ctx.globalAlpha = 0.18; ctx.fillRect(X(at), SEQ_Y, SEQ_W, H); ctx.globalAlpha = 1; }
    this.notes(v, c); if (n) { ctx.strokeStyle = acc; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(X(n), SEQ_Y); ctx.lineTo(X(n), H); ctx.stroke(); } ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.rect(0, SEQ_Y, CX, H); ctx.clip(); this.side(v, c);
    ctx.restore(); ctx.save(); ctx.beginPath(); ctx.rect(CX, 0, W, SEQ_Y); ctx.clip(); ctx.font = `600 10.5px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    for (let b = Math.floor(i0 / BAR); b * BAR <= i1; b++) { ctx.fillStyle = b * BAR < n ? ink : dim; ctx.fillText(String(b + 1), X(b * BAR) + 5, SEQ_Y / 2); } if (at >= 0) { ctx.fillStyle = acc; ctx.beginPath(); ctx.roundRect(X(at), SEQ_Y - 5, SEQ_W, 4, 2); ctx.fill(); } ctx.restore();
  }
  // what differs from roll to roll: which rows are darker, what is on it, the column at its left
  dark(c, r) { return isBlack(this.low(c) + this.rows - 1 - r); }
  notes({ ctx, X, Y, acc }, c) {
    const song = songOf(c.props.song), top = this.low(c) + this.rows - 1; for (let i = 0; i < song.length; i++) if (typeof song[i] === 'number' && song[i] >= this.low(c) && song[i] <= top) { let k = i + 1; while (song[k] === '_') k++; ctx.fillStyle = acc; ctx.beginPath(); ctx.roundRect(X(i) + 1, Y(top - song[i]), (k - i) * SEQ_W - 2, this.rh - 1, 4); ctx.fill(); }
  }
  side({ ctx, Y, r0, r1, D }, c) {
    for (let r = r0; r <= r1; r++) { const q = this.low(c) + this.rows - 1 - r, b = isBlack(q), d = D.has(q); ctx.fillStyle = d ? (b ? '#0a84ff' : '#6cb8ff') : b ? '#1c1c1f' : '#f9f9fb'; ctx.beginPath(); ctx.roundRect(1, Y(r), this.cx - 4, this.rh - 1, [0, 3, 3, 0]); ctx.fill(); if (b && d) { ctx.strokeStyle = '#d6ebff'; ctx.lineWidth = 1.5; ctx.stroke(); } else if (!b) { ctx.strokeStyle = '#c4c4ca'; ctx.lineWidth = 0.75; ctx.stroke(); } if (q % 12 === 0) { ctx.fillStyle = '#5b5b60'; ctx.font = `600 9.5px ${FONT}`; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillText(noteName(q), this.cx - 7, Y(r) + this.rh / 2); } }
  }
}

/* The same for drums: a row for each, whose names at the left play it. Press a place for a beat, or a beat to take it away, and drag to go on so. */
const BEATS = 8, beatRow = (p, k) => String(p['t' + (k + 1)] || ''), beatNames = (c) => { const l = String(c.props.names || '').split(',').map((s) => s.trim()); return range(BEATS, (k) => l[k] || String(k + 1)); };
/** How many steps there are to go round: whole bars, one at least. */
const beatLen = (p) => { let n = 0; for (let k = 0; k < BEATS; k++) n = Math.max(n, beatRow(p, k).lastIndexOf('1') + 1); return Math.max(1, Math.ceil(n / BAR)) * BAR; };
class BeatPanel extends SeqPanel {
  get rh() { const h = this.roll?.clientHeight; return h ? clamp(Math.floor((h - SEQ_Y) / BEATS), 26, 60) : 30; }      // (the rows fill the window)
  get cx() { return 92; }
  low() { return 0; }
  put(rows) { this.write(Object.fromEntries(rows.map((s, k) => ['t' + (k + 1), s.replace(/0+$/, '')]))); }
  words() { const p = this.p; return range(BEATS, (k) => beatRow(p, k)); }
  wipe() { this.put(range(BEATS, () => '')); }
  help() { return 'Press for a beat, or drag to put down several. Press a beat to take it away. The names at the left play the drums; to change one, click it while paused, or hold it. It goes round after the last bar with a beat in it.'; }
  first() { return 0; }
  paint(row, a, b, on) { const l = this.words(), s = l[row].padEnd(b + 1, '0').split(''); for (let i = a; i <= b; i++) s[i] = on ? '1' : '0'; l[row] = s.join(''); this.put(l); }
  begin(w, e) { const was = this.words(), on = was[w.row][w.i] !== '1'; this.hold = { id: e.pointerId, row: w.row, i: w.i, on, was }; this.paint(w.row, w.i, w.i, on); }
  go(h, { i }) { if (i === h.i) return; this.paint(h.row, Math.min(i, h.i), Math.max(i, h.i), h.on); h.i = i; }
  // the names: pressed, they play; held, or clicked while nothing plays, they can be written
  keyDown(w, e, id) { (this.el().c._hits ||= new Map()).set(id, w.row); clearTimeout(this.held?.t); this.held = { id, row: w.row, t: setTimeout(() => { this.held = null; this.keyUp(id); this.app.editor.dirty = this.dirty = true; this.rename(w.row); }, 500) }; }
  keyMove(w, id) { const H = this.el().c._hits; if (!H?.has(id) || H.get(id) === w.row) return false; H.set(id, w.row); this.letBe(); return true; }
  keyUp(id, c = this.el().c) { c._hits?.delete(id); }
  letBe() { clearTimeout(this.held?.t); this.held = null; }
  lift(e) { const h = this.held, mine = h?.id === 'q' + e.pointerId; super.lift(e); if (mine) this.letBe(); if (mine && e.type !== 'pointercancel' && !(this.p.play && this.app.running)) this.rename(h.row); else this.field?.focus(); }      // (again, as a phone shows its keyboard only when a finger is lifted)
  /** A field over the name of a row. Enter keeps what is written, Tab goes on to the next one, Escape leaves it as it was. */
  rename(row) {
    this.field?.done(true); const el = this.el(); if (!el) return; const r = this.root.getBoundingClientRect(), b = this.cv.getBoundingClientRect(), old = beatNames(el.c)[row], f = this.field = document.createElement('input');
    f.type = 'text'; f.className = 'seq-name'; f.maxLength = 20; f.value = old; f.autocomplete = 'off'; f.spellcheck = false; f.setAttribute('aria-label', 'Name'); f.dataset.row = row;
    Object.assign(f.style, { left: b.left - r.left + 2 + 'px', top: b.top - r.top + SEQ_Y + row * this.rh - this.roll.scrollTop + 'px', width: this.cx + 44 + 'px', height: this.rh - 1 + 'px' });
    f.done = (keep) => {
      if (this.field !== f) return; this.field = null; const v = f.value.replace(/[,;]/g, ' ').replace(/\s+/g, ' ').trim(); f.remove(); if (!keep || v === old || !this.el()) return;
      const l = range(BEATS, (k) => String(this.p.names || '').split(',')[k]?.trim() || ''); l[row] = v === String(row + 1) ? '' : v; while (l.length && !l[l.length - 1]) l.pop(); this.write({ names: l.join(', ') });
    };
    f.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') f.done(true); else if (e.key === 'Escape') f.done(false); else if (e.key === 'Tab') { e.preventDefault(); f.done(true); this.rename((row + (e.shiftKey ? BEATS - 1 : 1)) % BEATS); } });
    f.addEventListener('blur', () => f.done(true)); this.root.appendChild(f); f.focus(); f.select();
  }
  render(el) { this.field?.done(false); super.render(el); this.roll.addEventListener('scroll', () => { if (this.field && this.roll.scrollTop) this.field.done(true); }); }
  closing() { this.letBe(); this.field?.done(true); super.closing(); }
  lit(el) { return new Set(range(BEATS, (k) => k).filter((k) => el.st.y?.[k] > 0)); }
  text(p) { return this.words().join('|') + p.names; }
  dark(c, r) { return r % 2 === 1; }
  notes({ ctx, X, Y, i0, i1, acc }, c) { for (let k = 0; k < BEATS; k++) { const s = beatRow(c.props, k); for (let i = Math.max(0, i0); i <= Math.min(i1, s.length - 1); i++) if (s[i] === '1') { ctx.fillStyle = acc; ctx.beginPath(); ctx.roundRect(X(i) + 2, Y(k) + 3, SEQ_W - 4, this.rh - 7, 5); ctx.fill(); } } }
  side({ ctx, Y, D, ink }, c) { const N = beatNames(c); ctx.font = `600 11.5px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; for (let k = 0; k < BEATS; k++) { const d = D.has(k); ctx.fillStyle = d ? '#0a84ff' : 'rgba(120,120,128,0.22)'; ctx.beginPath(); ctx.roundRect(2, Y(k) + 1, this.cx - 6, this.rh - 3, 7); ctx.fill(); ctx.fillStyle = d ? '#fff' : ink; ctx.fillText(N[k], 10, Y(k) + this.rh / 2, this.cx - 20); } }
}

/* ---------- a switch with more than two positions ---------- */
const rotN = (c) => clamp(Math.round(+c.props.n || 4), 2, 12), rotAt = (c) => clamp(Math.round(+c.props.pos || 1), 1, rotN(c)), rotY = (n, i) => (n % 2 || n > 1 ? 2 * i - (n - 1) : 0);
def('rotary', {
  name: 'Rotary Switch', cat: 'Switches', prefix: 'S', terms: [[-2, -3], [-2, -1], [-2, 1], [-2, 3], [2, 0]], labelOff: (c) => [0.4, -rotN(c) - 0.3], interactive: true,
  termsOf: (c) => [...Array.from({ length: rotN(c) }, (_, i) => [-2, rotY(rotN(c), i)]), [2, 0]], termNameOf: (c, k) => (k < rotN(c) ? String(k + 1) : 'COM'), box: (c) => [-2, -rotN(c), 2, rotN(c)],
  desc: 'Joins COM to one of its other pins. Click it for the next one, or scroll over it.',
  props: [{ key: 'n', label: 'Positions', def: 4, min: 2, max: 12, int: true, pins: true }, { key: 'pos', label: 'Position', def: 1, min: 1, max: 12, int: true }],
  label: (c) => `${rotAt(c)} / ${rotN(c)}`,
  draw(g, c) {
    const n = rotN(c), f = g.fg, at = rotAt(c) - 1;
    for (let i = 0; i < n; i++) { const y = rotY(n, i); g.line(-2, y, -1.1, y, g.tc(i)); g.circle(-1, y, 0.14, f, g.bg); }
    g.line(2, 0, 1, 0, g.tc(n)); g.circle(1, 0, 0.14, f, f); g.line(1, 0, -0.88, rotY(n, at), g.sel ? f : g.tc(n));
  },
  interact(c, phase) { if (phase !== 'click') return false; c.props.pos = (rotAt(c) % rotN(c)) + 1; return true; },
  wheel(c, d) { const p = clamp(rotAt(c) + Math.sign(d), 1, rotN(c)); if (p === rotAt(c)) return false; c.props.pos = p; return true; },
  stamp(el, S) { S.G(el.n[rotN(el.c)], el.n[rotAt(el.c) - 1], GON); },
  accept(el, S) { const n = rotN(el.c), k = rotAt(el.c) - 1, i = (S.V(el.n[n]) - S.V(el.n[k])) * GON, t = el.ti = new Array(n + 1).fill(0); t[n] = i; t[k] = -i; },
  paths: (c) => [{ pts: [[-2, rotY(rotN(c), rotAt(c) - 1)], [-1, rotY(rotN(c), rotAt(c) - 1)], [1, 0], [2, 0]], k: rotAt(c) - 1 }],
  measure: (el, S) => ({ v: S.V(el.n[rotN(el.c)]), i: el.ti ? el.ti[rotN(el.c)] : 0 }),
  readout: (el) => [['Position', String(rotAt(el.c))]],
});
