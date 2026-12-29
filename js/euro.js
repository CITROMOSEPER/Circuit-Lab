'use strict';
// Eurorack modules: a panel each, with knobs, switches, lights and jacks (inputs at the left, outputs at the right), to be patched with wires. They follow the
// do-it-yourself modules made for teaching (docs/README.md): one thing each, and what it does is what its circuit would do.
//
// Levels: sound ±5 V; envelopes and control voltages 0 to 5 V; pitch 1 V an octave, 0 V for middle C; gates and triggers are high from the logic's threshold on.
// As the parts of js/synth.js, a module reads its jacks at the end of a step and puts out the answer in the next: to the solver it is sources
// and resistors, whose matrix never changes, so a rack full of them keeps up with real time. A module is one entry below: its jacks, its controls in rows,
// and run(st, x, y, p, h, el): from the inputs x (V) and the settings p (knobs 0 to 1) the outputs y, a step of h seconds later.
// The names on a panel are not translated.

(function () {
const EURO_IN = 1e-5, EURO_TOP = 8;                    // (an input: 100 kΩ. All panels are as high as each other, as in a rack)
const expo = (u, lo, hi) => lo * (hi / lo) ** clamp(u, 0, 1);
/** Noise that is the same at every run: from −1 to 1. */
const hiss = (st) => { let s = st.seed | 0 || 0x2545f491; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; st.seed = s; return s / 2147483648; };
/** Did input v go high since the last step? (k: which one) */
const rose = (st, k, v) => { const was = (st.hi ||= {})[k], on = v > LOGIC_TH; st.hi[k] = on; return on && was === false; };
const soft = (v, top) => top * Math.tanh(v / top);
/** How much is left of something after h seconds that falls to a thousandth in t. */
const fall = (h, t) => Math.exp((-6.9 * h) / t);
const patched = (el, k) => { const p = el.pts[k]; return !!p && p.deg > 1; };
const euroHold = new Map();                            // (what each finger holds: { c, k, x, y, pos })

const K = (k, t, def, say) => ({ k, t, def, say }), SW = (k, t, def = false) => ({ k, t, def, sw: true });
/** Where everything on a panel is. */
function panelOf(s) {
  const cols = Math.max(1, ...(s.rows || []).map((r) => r.length)), hw = s.hw || 3 + 2 * cols, ctl = [], n = (s.rows || []).length, ys = s.ys || [[], [1], [-2, 4], [-3.6, 1, 5.6]][n];
  (s.rows || []).forEach((r, j) => r.forEach((q, i) => { if (q) ctl.push({ ...q, x: (i - (r.length - 1) / 2) * 4 + (s.dx || 0), y: ys[j] }); }));
  const side = (l, at) => l.map((t, i) => ({ t, name: (at > 0 && (s.ins || []).includes(t) ? t + '_OUT' : t).replace(/ /g, ''), x: at * (hw + 1), y: 2 - l.length + 2 * i + (at < 0 ? s.low || 0 : 0), jx: at * (hw - 0.9), at }));
  const pins = [...side(s.ins || [], -1), ...side(s.outs || [], 1).map((p) => ({ ...p, out: true }))]; for (const p of pins) { const q = s.jacks?.[p.name]; if (q) Object.assign(p, { t: p.out && q[0] < 0 ? p.t + ' OUT' : p.t, at: q[0], x: q[0] * (hw + 1), y: q[1], jx: q[0] * (hw - 0.9) }); }      // (jacks: { name: [side, y] } for those that go somewhere else)
  return { hw, ctl, pins, button: s.button ? { x: -hw + 1.6, y: 6.4 } : null };
}
function euro(type, name, title, desc, s) {
  const L = panelOf(s), nin = (s.ins || []).length, nout = (s.outs || []).length, hw = L.hw, knobs = L.ctl.filter((q) => !q.sw);
  const at = (c, p) => L.ctl.find((q) => (q.sw ? Math.abs(p[0] - q.x) < 1 && Math.abs(p[1] - q.y) < 0.8 : Math.hypot(p[0] - q.x, p[1] - q.y) < 1.35)) || (L.button && Math.hypot(p[0] - L.button.x, p[1] - L.button.y) < 0.9 ? 'button' : null) || s.at?.(c, p) || null;
  const turn = (c, k, u) => { const was = c.props[k]; c.props[k] = Math.round(clamp(u, 0, 1) * 1000) / 1000; return c.props[k] !== was; };
  def(type, {
    name, cat: 'Eurorack modules', prefix: 'EM', desc, jacksIn: nin, terms: L.pins.map((p) => [p.x, p.y]), termNames: L.pins.map((p) => p.name), box: [-hw - 1, -EURO_TOP, hw + 1, EURO_TOP], labelOff: [0, -EURO_TOP - 0.6], interactive: true, label: () => '',
    props: [...L.ctl.map((q) => (q.sw ? { key: q.k, label: q.t, type: 'bool', def: q.def } : { key: q.k, label: q.t, type: 'range', def: q.def, min: 0, max: 1, step: 0.001, fmt: q.say })), ...(s.props || [])],
    draw(g, c, el) {
      const f = g.fg, m = g.muted, st = el?.st;
      g.roundRect(-hw, -EURO_TOP, 2 * hw, 2 * EURO_TOP, 0.4, m, g.bg); g.roundRect(-hw, -EURO_TOP, 2 * hw, 2 * EURO_TOP, 0.4, g.sel ? f : m, 'rgba(120, 120, 128, 0.12)');
      for (const x of [-hw + 0.7, hw - 0.7]) if (!L.pins.some((p) => p.at === Math.sign(x) && Math.abs(p.y) > 6)) for (const y of [-EURO_TOP + 0.7, EURO_TOP - 0.7]) { g.circle(x, y, 0.26, m); g.line(x - 0.14, y - 0.14, x + 0.14, y + 0.14, m); }
      g.text(title, 0, -EURO_TOP + 1, { size: 1, weight: 700, color: f });
      L.pins.forEach((p, k) => { g.line(p.x, p.y, p.jx, p.y, g.tc(k)); g.circle(p.jx, p.y, 0.55, f, g.bg); g.circle(p.jx, p.y, 0.27, g.tc(k), p.out ? 'rgba(120, 120, 128, 0.45)' : null); g.text(p.t, p.jx - p.at * 0.8, p.y, { size: 0.5, weight: 600, align: p.at < 0 ? 'left' : 'right', color: f }); });
      for (const q of L.ctl) {
        const v = c.props[q.k]; g.text(q.t, q.x, q.y - (q.sw ? 0.95 : 1.65), { size: 0.55, weight: 600, color: f });
        if (q.sw) { g.roundRect(q.x - 0.8, q.y - 0.4, 1.6, 0.8, 0.4, v ? g.on : m, v ? g.on : g.bg); g.circle(q.x + (v ? 0.4 : -0.4), q.y, 0.28, v ? '#fff' : m, v ? '#fff' : m); continue; }
        const dir = (u, r) => { const a = (-135 + 270 * u) * (Math.PI / 180); return [q.x + Math.sin(a) * r, q.y - Math.cos(a) * r]; };
        for (let i = 0; i <= 10; i++) g.line(...dir(i / 10, 1.08), ...dir(i / 10, 1.24), m);
        g.circle(q.x, q.y, 0.92, f, g.bg); g.line(...dir(clamp(+v || 0, 0, 1), 0.3), ...dir(clamp(+v || 0, 0, 1), 0.84), g.on, 3);
      }
      if (L.button) { const on = !!c._press, b = L.button; g.circle(b.x, b.y, 0.72, f, on ? g.on : g.bg); g.circle(b.x, b.y, 0.45, on ? '#fff' : m); g.text(s.button, b.x + 0.95, b.y, { size: 0.5, weight: 600, align: 'left', color: f }); }
      const lamp = (x, y, v) => { const a = clamp(+v || 0, 0, 1); if (a > 0.02) g.glow(x, y, 0.8, '255,69,58', a); g.circle(x, y, 0.2, m, a > 0.02 ? `rgba(255, 69, 58, ${0.25 + 0.75 * a})` : g.bg); };
      if (s.lamp) lamp(hw - 1.6, 6.4, st?.lit);
      s.draw?.(g, c, st, lamp);
    },
    paths: () => L.pins.map((p, k) => ({ pts: [[p.x, p.y], [p.jx, p.y]], k })),
    grabs: (c, p) => !!at(c, p), wheelAt: (c, p) => { const q = at(c, p); return !!q && !!q.k && !q.sw; },
    interact(c, phase, p, o = {}) {
      const id = o.id ?? 0, was = euroHold.get(id), [x, y] = xf(c, ...p);
      if (phase === 'down') {
        const q = at(c, p); if (!q) return false; euroHold.set(id, { c, k: q === 'button' ? '' : q.k, x, y, pos: +c.props[q.k] || 0, button: q === 'button', still: !!(q.sw || q.press || q.open), open: !!q.open });
        if (q === 'button') { c._press = (c._press || 0) + 1; return true; } if (q.sw) { c.props[q.k] = !c.props[q.k]; return true; } if (q.open) return false; return q.press ? q.press() : false;
      }
      if (phase === 'drag') return was?.c === c && !was.still && !was.button ? turn(c, was.k, was.pos + (x - was.x + was.y - y) / 6) : false;
      if (phase === 'up') { euroHold.delete(id); if (was?.c === c && was.button) { c._press = Math.max(0, (c._press || 1) - 1); return true; } if (was?.c === c && was.open && Math.hypot(x - was.x, y - was.y) < 0.6) Instruments.open(window.app, c); } return false;
    },
    letGo(c) { c._press = 0; Keys.clear(c); c._hits?.clear(); },
    wheel(c, d, p) { const q = p && at(c, p); return !!q && !!q.k && !q.sw && turn(c, q.k, (+c.props[q.k] || 0) - d * 0.02); },
    init(el) { let h = 7; for (const ch of String(el.id)) h = (h * 31 + ch.charCodeAt(0)) | 0; Object.assign(el.st, { x: new Float64Array(nin), y: new Float64Array(nout), seed: h | 1, lit: 0 }, s.init?.(el.c.props)); },
    stamp(el, S) { const n = el.n, y = el.st.y, on = S.mode === 'tran'; for (let k = 0; k < nin; k++) S.G(n[k], 0, EURO_IN); for (let k = 0; k < nout; k++) putOut(S, n[nin + k], on ? y[k] : 0); },
    accept(el, S) { const st = el.st, n = el.n, x = st.x; for (let k = 0; k < nin; k++) x[k] = S.V(n[k]); if (S.mode === 'tran') s.run(st, x, st.y, el.c.props, S.dt, el, S); },
    flow(el, S) { const n = el.n, on = S.mode === 'tran', t = el.ti = []; for (let k = 0; k < nin; k++) t.push(S.V(n[k]) * EURO_IN); for (let k = 0; k < nout; k++) t.push(outI(S, n[nin + k], on ? el.st.y[k] : 0)); },
    measure: (el, S) => ({ v: S.V(el.n[nout ? nin : 0]), i: 0 }),
    readout: (el, S) => [...(s.tell?.(el.st, el.c.props) || []), ...(nout ? [['Output', fmtSI(S.V(el.n[nin]), 'V')]] : [['Input', fmtSI(S.V(el.n[0]), 'V')]])],
    ...s.more,
  });
}
const pct = (u) => `${Math.round(u * 100)}%`, both = (u) => `${u >= 0.5 ? '+' : '−'}${Math.round(Math.abs(2 * u - 1) * 100)}%`, hz = (f) => fmtSI(f, 'Hz', 3), secs = (t) => fmtSI(t, 's', 2);

/* ---------- where sound begins ---------- */
{
  const semis = (u) => Math.round(u * 72) - 36, V = TYPES.vco;
  euro('eu_vco', 'VCO Module', 'VCO', 'An oscillator, where a sound begins. V/OCT takes the pitch, 1 V an octave; FM bends it, PWM changes the pulse’s width, SYNC starts the wave anew.', {
    ins: ['V/OCT', 'FM', 'PWM', 'SYNC'], outs: ['SAW', 'SQR', 'TRI', 'SIN', 'SYNC'],
    rows: [[K('tune', 'TUNE', 0.5, (u) => `${semis(u) > 0 ? '+' : ''}${semis(u)}`.replace('-', '−')), K('fine', 'FINE', 0.5, (u) => `${u >= 0.5 ? '+' : '−'}${Math.round(Math.abs(2 * u - 1) * 100)} ct`)], [K('fm', 'FM', 0.5, pct), K('pw', 'PULSE', 0.5, (u) => pct(0.05 + 0.9 * u))]],
    init: () => ({ ph: 0, f: 0, pw: 0.5, w: [0, 0, 0, 0], sel: 0, ...vcoSync(), sv: NaN }),
    run(st, x, y, p, h, el, S) {
      const w = st.osc ||= { ph: 0, f: 0, pw: 0.5, y: [0, 0, 0, 0], ...vcoSync() }; V.took(w, S, x[3]);
      st.f = w.f = Math.min(20000, 261.6256 * 2 ** clamp(semis(p.tune) / 12 + (2 * p.fine - 1) / 12 + x[0] + x[1] * p.fm, -14, 14)); w.pw = clamp(0.05 + 0.9 * p.pw + x[2] * 0.09, 0.05, 0.95);
      w.p1 = V.wave(w, h); for (let k = 0; k < 4; k++) y[k] = w.y[k]; y[4] = w.so;
    },
    tell: (st) => [['Frequency', fmtSI(st.f || 0, 'Hz', 5)]],
  });
}
const lfoRate = (u) => expo(u, 0.05, 50);
euro('eu_lfo', 'LFO Module', 'LFO', 'A slow oscillator that moves other things: pitch for vibrato, a filter for wah, loudness for tremolo. RESET starts its wave anew.', {
  ins: ['RATE', 'RESET'], outs: ['TRI', 'SIN', 'SAW', 'SQR'], rows: [[K('rate', 'RATE', 0.5, (u) => hz(lfoRate(u)))], [K('level', 'LEVEL', 1, pct)]], lamp: true, init: () => ({ ph: 0 }),
  run(st, x, y, p, h) {
    if (rose(st, 1, x[1])) st.ph = 0; const f = (st.f = Math.min(200, lfoRate(p.rate) * 2 ** clamp(x[0], -10, 10))), q = (st.ph = (st.ph + f * h) % 1), a = 5 * p.level;
    y[0] = a * (q < 0.25 ? 4 * q : q < 0.75 ? 2 - 4 * q : 4 * q - 4); y[1] = a * Math.sin(2 * Math.PI * q); y[2] = a * (2 * q - 1); y[3] = q < 0.5 ? a : -a; st.lit = 0.5 + 0.5 * Math.sin(2 * Math.PI * q);
  },
  tell: (st) => [['Frequency', fmtSI(st.f || 0, 'Hz', 3)]],
});
const shRate = (u) => expo(u, 0.5, 50);
euro('eu_noise', 'Noise and Sample & Hold Module', 'NOISE S&H', 'White and pink noise. At each trigger, S&H takes the voltage at IN and holds it. With nothing at IN it takes the noise; with nothing at TRIG it goes by RATE.', {
  ins: ['IN', 'TRIG'], outs: ['WHITE', 'PINK', 'S&H'], rows: [[K('rate', 'RATE', 0.5, (u) => hz(shRate(u)))], [K('glide', 'GLIDE', 0, pct)]], lamp: true, init: () => ({ ph: 0, a: 0, b: 0, c: 0, held: 0 }),
  run(st, x, y, p, h, el) {
    const w = hiss(st), k = (f) => 1 - Math.exp(-2 * Math.PI * f * h); st.a += (w - st.a) * k(20); st.b += (w - st.b) * k(320); st.c += (w - st.c) * k(5100);
    y[0] = 4 * w; y[1] = clamp(18 * st.a + 9 * st.b + 3 * st.c, -5, 5);
    let go; if (patched(el, 1)) go = rose(st, 1, x[1]); else { st.ph += shRate(p.rate) * h; go = st.ph >= 1; if (go) st.ph %= 1; }
    if (go) { st.held = patched(el, 0) ? x[0] : 5 * w; st.lit = 1; } else st.lit *= fall(h, 0.3);
    y[2] += (st.held - y[2]) * (p.glide > 0.005 ? 1 - Math.exp(-h / (0.3 * p.glide * p.glide)) : 1);
  },
});

/* ---------- what shapes it ---------- */
euro('eu_mix', 'Mixer Module', 'MIXER', 'Adds up to four signals, each as loud as its knob. Too much at once is rounded off softly; then the light is on.', {
  ins: ['1', '2', '3', '4'], outs: ['OUT'], rows: [[K('a', '1', 0.7, pct), K('b', '2', 0.7, pct)], [K('c', '3', 0.7, pct), K('d', '4', 0.7, pct)], [K('m', 'MASTER', 0.8, pct)]], lamp: true,
  run(st, x, y, p, h) { const v = p.m * (x[0] * p.a + x[1] * p.b + x[2] * p.c + x[3] * p.d); y[0] = soft(v, 10); st.lit = Math.max(st.lit * fall(h, 0.3), Math.abs(v) > 7 ? 1 : 0); },
});
const cutHz = (u) => 20 * 1000 ** clamp(u, 0, 1);
/* Four one-pole stages in a row with feedback around them, as in a ladder of transistors or diodes, each worked out by the trapezoidal rule without a delay in the loop;
   what goes in is rounded off, so that at full resonance it swings by itself at an even level. */
euro('eu_vcf', 'VCF Module', 'VCF', 'A ladder filter: LP keeps what is below CUTOFF, HP what is above, BP what is around it. RES makes it ring, and at the top whistle by itself. CV moves the cut-off.', {
  ins: ['IN', 'V/OCT', 'CV'], outs: ['LP', 'BP', 'HP'], rows: [[K('cut', 'CUTOFF', 0.5, (u) => hz(cutHz(u))), K('res', 'RES', 0.3, pct)], [K('cv', 'CV', 0.75, both), K('drive', 'DRIVE', 0.2, pct)]], init: () => ({ s: new Float64Array(4) }),
  run(st, x, y, p, h) {
    const f = (st.f = clamp(cutHz(p.cut) * 2 ** clamp(x[1] + x[2] * (2 * p.cv - 1) * 2, -12, 12), 10, 0.45 / h)), g = Math.tan(Math.PI * Math.min(f * h, 0.45)), G = g / (1 + g), s = st.s, k = 5.2 * p.res, d = 1 + 4 * p.drive;
    const S = (((s[0] * G + s[1]) * G + s[2]) * G + s[3]) / (1 + g), u = soft((x[0] * d * (1 + 0.35 * k) + 1e-3 * hiss(st) - k * S) / (1 + k * G ** 4), 6);
    let v = u; const q = st.q ||= [0, 0, 0, 0]; for (let i = 0; i < 4; i++) { const e = (v - s[i]) * G; v = q[i] = e + s[i]; s[i] = v + e; }
    const out = 1 / (1 + 0.5 * (d - 1)); y[0] = q[3] * out; y[1] = 2 * (q[1] - q[3]) * out; y[2] = (u - 4 * q[0] + 6 * q[1] - 4 * q[2] + q[3]) * out;
  },
  tell: (st) => [['Cut-off', hz(st.f || 0)]],
});
const egSecs = (u) => expo(u, 1e-3, 10);
euro('eu_eg', 'Envelope Module (ADSR)', 'ADSR', 'The shape of a note: it rises in ATTACK, falls in DECAY to SUSTAIN while GATE is high, then dies away in RELEASE. With LOOP it starts again by itself.', {
  ins: ['GATE', 'RETRIG'], outs: ['ENV', '−ENV'], rows: [[K('a', 'ATTACK', 0.1, (u) => secs(egSecs(u))), K('d', 'DECAY', 0.55, (u) => secs(egSecs(u)))], [K('s', 'SUSTAIN', 0.6, pct), K('r', 'RELEASE', 0.55, (u) => secs(egSecs(u)))], [SW('loop', 'LOOP')]], button: 'GATE', lamp: true, init: () => ({ v: 0, up: false, on: false }),
  run(st, x, y, p, h, el) {
    const on = x[0] > LOGIC_TH || !!el.c._press, again = rose(st, 1, x[1]); if ((on && !st.on) || (again && on)) st.up = true; st.on = on; if (!on && !p.loop) st.up = false;
    if (st.up) { st.v += (1.3 - st.v) * (1 - Math.exp((-1.47 * h) / egSecs(p.a))); if (st.v >= 1) { st.v = 1; st.up = false; } }
    else { const to = on && !p.loop ? p.s : 0; st.v += (to - st.v) * (1 - Math.exp((-3 * h) / egSecs(on || p.loop ? p.d : p.r))); if (p.loop && st.v < 0.03) st.up = true; }
    y[0] = 5 * st.v; y[1] = -y[0]; st.lit = st.v;
  },
});
euro('eu_vca', 'Dual VCA Module', 'DUAL VCA', 'Two amplifiers whose loudness a voltage sets: 0 V at CV is silence, 5 V as much as LEVEL says. With nothing at CV, LEVEL alone counts.', {
  ins: ['IN 1', 'CV 1', 'IN 2', 'CV 2'], outs: ['OUT 1', 'OUT 2', 'MIX'], rows: [[K('a', 'LEVEL 1', 1, pct)], [K('b', 'LEVEL 2', 1, pct)]],
  run(st, x, y, p, h, el) { const g = (k, u) => u * (patched(el, k) ? clamp(x[k] / 5, 0, 1.6) : 1); y[0] = x[0] * g(1, p.a); y[1] = x[2] * g(3, p.b); y[2] = soft(y[0] + y[1], 10); },
});
/* The folder: a sine of the input, so that what goes over the top comes back down. Between two steps its mean is taken (from its integral), which keeps the new overtones from folding back below. */
euro('eu_fold', 'Wavefolder Module', 'WAVEFOLDER', 'Folds the tops of a wave back down, again and again, which makes new overtones. Give it a sine or a triangle, and move FOLD with an envelope.', {
  ins: ['IN', 'FOLD', 'SHAPE'], outs: ['OUT'], rows: [[K('fold', 'FOLD', 0.4, pct)], [K('cv', 'FOLD CV', 0.7, both), K('sym', 'SHAPE', 0.5, both)]], init: () => ({ u: 0 }),
  run(st, x, y, p) {
    const f = clamp(p.fold + (x[1] / 5) * (2 * p.cv - 1), 0, 1), u = x[0] * (0.5 + 7.5 * f * f) + 5 * (2 * p.sym - 1) + x[2], w = Math.PI / 10, d = u - st.u;
    y[0] = 5 * (Math.abs(d) > 1e-5 ? (Math.cos(w * st.u) - Math.cos(w * u)) / (w * d) : Math.sin(w * u)); st.u = u; st.blk = (st.blk || 0) + (y[0] - (st.blk || 0)) * 4e-4; y[0] -= st.blk;
  },
});

/* ---------- echoes and rooms ---------- */
/* A bucket brigade: a row of 4096 capacitors, each handing its charge to the next at every tick of a clock. Two stages hold one sample, so the delay is 4096 / 2 clock periods. A longer
   delay is a slower clock: the filters before and behind it have to close, and what they let through anyway comes back as other tones, as in real ones. */
const BBD = 4096, bbdSecs = (u) => expo(u, 0.01, 0.8);
euro('eu_bbd', 'Bucket Brigade Delay Module', 'BBD DELAY', 'An echo from 4096 capacitors in a row that pass the signal on like buckets of water. A longer TIME is a slower clock, and a darker sound. FEEDBACK repeats it.', {
  ins: ['IN', 'TIME'], outs: ['OUT', 'WET'], rows: [[K('time', 'TIME', 0.75, (u) => secs(bbdSecs(u)))], [K('fb', 'FEEDBACK', 0.4, pct), K('mix', 'MIX', 0.4, pct)]], lamp: true, init: () => ({ b: new Float32Array(BBD / 2), i: 0, ph: 0, a: 0, a2: 0, o: 0, o2: 0, held: 0 }),
  run(st, x, y, p, h) {
    const T = clamp(bbdSecs(p.time) * 2 ** clamp(-x[1] / 2.5, -5, 5), 0.005, 1.5), f = (st.f = BBD / (2 * T)), k = 1 - Math.exp(-2 * Math.PI * Math.min(9000, 0.35 * f) * h), v = soft(x[0] + 1.1 * p.fb * st.o2, 5), was = st.a2;
    st.a += (v - st.a) * k; st.a2 += (st.a - st.a2) * k; const n = f * h; let q = 1 - st.ph;
    for (; q <= n; q++) { st.held = st.b[st.i]; st.b[st.i] = was + ((st.a2 - was) * q) / n; st.i = (st.i + 1) % (BBD / 2); } st.ph = (st.ph + n) % 1;
    st.o += (st.held - st.o) * k; st.o2 += (st.o - st.o2) * k; y[1] = st.o2; y[0] = x[0] * Math.min(1, 2 - 2 * p.mix) + st.o2 * Math.min(1, 2 * p.mix); st.lit = Math.min(1, Math.abs(st.o2) / 4);
  },
  tell: (st) => [['Delay', secs(st.f ? BBD / 2 / st.f : 0)], ['Clock', hz(st.f || 0)]],
});
/* The room: the sound is first smeared by all-pass filters, then goes round in four delay lines of lengths without a common measure, whose ends are mixed into each other's beginnings. At 24 kHz, whatever the step. */
const REV_FS = 24000, REV_A = [113, 173, 281, 419], REV_L = [1103, 1447, 1811, 2203], revSecs = (u) => expo(u, 0.2, 20);
euro('eu_verb', 'Reverb Module', 'REVERB', 'A room around the sound. DECAY is how long it rings, SIZE how far the walls are, DAMP how much of the high notes they swallow.', {
  ins: ['IN'], outs: ['OUT', 'WET'], rows: [[K('decay', 'DECAY', 0.5, (u) => secs(revSecs(u))), K('size', 'SIZE', 0.7, pct)], [K('damp', 'DAMP', 0.4, pct), K('mix', 'MIX', 0.35, pct)]],
  init: () => ({ ph: 0, i: 0, lp: 0, w0: 0, w1: 0, al: REV_A.map((n) => new Float32Array(n)), dl: REV_L.map((n) => new Float32Array(n)), d: [0, 0, 0, 0], g: [0, 0, 0, 0] }),
  run(st, x, y, p, h) {
    st.lp += (x[0] - st.lp) * (1 - Math.exp(-2 * Math.PI * 9000 * h)); st.ph += REV_FS * h;
    while (st.ph >= 1) {
      st.ph -= 1; const i = st.i++; let v = st.lp * 0.5; for (const b of st.al) { const j = i % b.length, o = b[j]; b[j] = v + 0.6 * o; v = o - 0.6 * b[j]; }
      const D = st.d, r = 0.35 + 0.65 * p.size, t = revSecs(p.decay), damp = 0.75 * p.damp; let sum = 0;
      for (let k = 0; k < 4; k++) { const b = st.dl[k], n = b.length, L = Math.max(1, Math.round(n * r)), o = b[(i - L + 2 * n) % n]; D[k] += (o - D[k]) * (1 - damp); st.g[k] = D[k] * 10 ** ((-3 * L) / (REV_FS * t)); sum += st.g[k]; }
      for (let k = 0; k < 4; k++) st.dl[k][i % REV_L[k]] = v + st.g[k] - sum / 2;
      st.w0 = st.w1; st.w1 = soft(D[0] - D[1] + D[2] - D[3], 8); if (st.i > 1e9) st.i = 0;
    }
    const w = st.w0 + (st.w1 - st.w0) * st.ph; y[1] = w; y[0] = x[0] * Math.min(1, 2 - 2 * p.mix) + w * Math.min(1, 2 * p.mix);
  },
});

/* ---------- drums ---------- */
/** Is a drum hit now: by its jack or its button? */
const struck = (st, el, x) => { const b = !!el.c._press, by = b && !st.by; st.by = b; return rose(st, 0, x[0]) || by; };
const kickHz = (u) => expo(u, 25, 120), drumSecs = (lo, hi) => (u) => expo(u, lo, hi);
const kickD = drumSecs(0.08, 3), kickS = drumSecs(0.01, 0.4), snareD = drumSecs(0.05, 1), snareHz = (u) => expo(u, 90, 400), hatC = drumSecs(0.02, 0.3), hatO = drumSecs(0.1, 2), clapD = drumSecs(0.05, 1);
euro('eu_kick', 'Kick Drum Module', 'KICK', 'A sine that falls in pitch as it dies away. PITCH is how far it falls, SWEEP how fast; DRIVE makes it growl, CLICK is the beater.', {
  ins: ['TRIG', 'V/OCT'], outs: ['OUT'], rows: [[K('tune', 'TUNE', 0.4, (u) => hz(kickHz(u))), K('decay', 'DECAY', 0.5, (u) => secs(kickD(u)))], [K('pitch', 'PITCH', 0.6, pct), K('sweep', 'SWEEP', 0.4, (u) => secs(kickS(u)))], [K('drive', 'DRIVE', 0.2, pct), K('click', 'CLICK', 0.3, pct)]], button: 'HIT', init: () => ({ ph: 0, a: 0, e: 0, k: 0 }),
  run(st, x, y, p, h, el) {
    if (struck(st, el, x)) { st.a = st.e = st.k = 1; st.ph = 0; } if (st.a < 1e-5) { y[0] = 0; return; }
    st.ph = (st.ph + kickHz(p.tune) * 2 ** (clamp(x[1], -5, 5) + 5 * p.pitch * st.e) * h) % 1; st.a *= fall(h, kickD(p.decay)); st.e *= fall(h, kickS(p.sweep)); st.k *= fall(h, 0.012);
    const d = 1 + 7 * p.drive; y[0] = 5 * (Math.tanh(d * st.a * Math.sin(2 * Math.PI * st.ph)) / Math.tanh(d)) + 3 * p.click * st.k * hiss(st);
  },
});
euro('eu_snare', 'Snare Drum Module', 'SNARE', 'A skin of two short tones, and the wires under it, a burst of noise. SNAP is how much of the wires is heard.', {
  ins: ['TRIG', 'V/OCT'], outs: ['OUT'], rows: [[K('tune', 'TUNE', 0.5, (u) => hz(snareHz(u))), K('decay', 'DECAY', 0.6, (u) => secs(snareD(u)))], [K('snap', 'SNAP', 0.6, pct), K('tone', 'TONE', 0.5, pct)]], button: 'HIT', init: () => ({ ph: 0, p2: 0, a: 0, n: 0, l: 0, g: 0 }),
  run(st, x, y, p, h, el) {
    if (struck(st, el, x)) { st.a = st.n = 1; st.ph = st.p2 = 0; } if (st.n + st.a < 1e-5) { y[0] = 0; return; }
    const T = snareD(p.decay), f = snareHz(p.tune) * 2 ** clamp(x[1], -5, 5) * (1 + 0.6 * st.a ** 4); st.ph = (st.ph + f * h) % 1; st.p2 = (st.p2 + 1.78 * f * h) % 1; st.a *= fall(h, T * 0.7); st.n *= fall(h, T);
    const w = hiss(st); st.l += (w - st.l) * (1 - Math.exp(-2 * Math.PI * expo(p.tone, 2500, 14000) * h)); st.g += (st.l - st.g) * (1 - Math.exp(-2 * Math.PI * expo(p.tone, 400, 2500) * h));
    y[0] = 4.5 * (1 - 0.7 * p.snap) * st.a * (0.65 * Math.sin(2 * Math.PI * st.ph) + 0.35 * Math.sin(2 * Math.PI * st.p2)) + 9 * p.snap * st.n * (st.l - st.g);
  },
});
const HAT = [205.3, 304.4, 369.6, 522.7, 540, 800];
euro('eu_hat', 'Hi-Hat Module', 'HI-HAT', 'Six squares that don’t fit together, without their low notes: metal. CLOSED is short; OPEN rings on until CLOSED cuts it off.', {
  ins: ['CLOSED', 'OPEN'], outs: ['OUT'], rows: [[K('tune', 'TUNE', 0.5, both), K('tone', 'TONE', 0.5, pct)], [K('closed', 'CLOSED', 0.4, (u) => secs(hatC(u))), K('open', 'OPEN', 0.5, (u) => secs(hatO(u)))]], button: 'HIT', init: () => ({ ph: [0, 0.3, 0.6, 0.1, 0.8, 0.45], a: 0, long: false, l1: 0, l2: 0 }),
  run(st, x, y, p, h, el) {
    if (rose(st, 1, x[1])) { st.a = 1; st.long = true; } if (struck(st, el, x)) { st.a = 1; st.long = false; } if (st.a < 1e-5) { y[0] = 0; return; }
    let v = 0; const m = 2 ** (2 * p.tune + 1) * h; for (let i = 0; i < 6; i++) { const q = (st.ph[i] = (st.ph[i] + HAT[i] * m) % 1); v += q < 0.5 ? 1 : -1; } v = v / 6 + 0.25 * hiss(st);
    const k = 1 - Math.exp(-2 * Math.PI * expo(p.tone, 3000, 11000) * h); st.l1 += (v - st.l1) * k; const u = v - st.l1; st.l2 += (u - st.l2) * k; st.a *= fall(h, st.long ? hatO(p.open) : hatC(p.closed)); y[0] = soft(20 * st.a * (u - st.l2), 6);
  },
});
euro('eu_clap', 'Clap Module', 'CLAP', 'Noise in three quick bursts and a tail, as hands never clap at quite the same moment. SPREAD is how far apart they are.', {
  ins: ['TRIG'], outs: ['OUT'], rows: [[K('tone', 'TONE', 0.4, (u) => hz(expo(u, 500, 3000)))], [K('spread', 'SPREAD', 0.4, pct)], [K('decay', 'DECAY', 0.5, (u) => secs(clapD(u)))]], button: 'HIT', init: () => ({ t: 1e9, a: 0, b: 0 }),
  run(st, x, y, p, h, el) {
    if (struck(st, el, x)) st.t = 0; if (st.t > 4) { y[0] = 0; return; }
    const gap = 0.004 + 0.02 * p.spread, i = Math.floor(st.t / gap), e = i < 3 ? Math.exp((-3 * (st.t - i * gap)) / gap) : fall(st.t - 3 * gap, clapD(p.decay)); st.t += h;
    const g = Math.tan(Math.PI * Math.min(0.45, expo(p.tone, 500, 3000) * h)), k = 0.7, v = (st.a + g * (hiss(st) - st.b)) / (1 + g * (g + k)), w = st.b + g * v; st.a = 2 * v - st.a; st.b = 2 * w - st.b; y[0] = 7 * e * v;
  },
});

/* ---------- what plays it ----------
   A step is a sixteenth. With a clock at CLOCK they go by its pulses; with none, by their own TEMPO. After RESET the next pulse is step 1. */
const bpmOf = (u) => Math.round(40 + 200 * u), stepsOf = (u, n) => 1 + Math.round(u * (n - 1));
/** The clock of a sequencer: did a step begin? st.gate: whether its first part (len of it) still runs. */
function tick(st, el, clk, rst, run, bpm, swing, len, h) {
  if (rose(st, 'r', rst)) { st.at = -1; st.ph = 1; }
  let go = false;
  if (patched(el, 0)) { st.since = (st.since || 0) + h; if (rose(st, 'c', clk)) { st.per = st.had && st.since < 4 ? st.since : 0.125; st.had = true; st.since = 0; go = true; } st.gate = st.at >= 0 && st.since < len * (st.per || 0.125); }
  else if (!run) { st.gate = false; return false; }
  else { const long = st.at % 2 === 0 ? 1 + swing : 1 - swing; st.ph += (h * bpm) / 15 / long; if (st.ph >= 1) { st.ph %= 1; go = true; } st.gate = go ? true : st.at >= 0 && st.ph < len; }
  if (go) st.gate = true; return go;
}
const cell = (g, x, y, w, h, on, now) => g.roundRect(x - w / 2, y - h / 2, w, h, 0.2, now ? g.on : g.muted, on ? g.on : now ? 'rgba(10, 132, 255, 0.3)' : 'rgba(120, 120, 128, 0.18)');
const SEQN = 8, seqSemi = (u) => Math.round(clamp(+u || 0, 0, 1) * 24), seqLow = (u) => 24 + 12 * Math.round(6 * clamp(+(u ?? 0.5), 0, 1)), seqX = (i) => (i - 3.5) * 3.4;
euro('eu_seq', 'Sequencer Module', 'SEQUENCER', 'Eight steps, each with a knob for its note and a field to switch it off. OCTAVE is the lowest note the knobs reach; they go two octaves up from there. A clock at CLOCK sets the pace; without one, TEMPO does.', {
  ins: ['CLOCK', 'RESET'], outs: ['CV', 'GATE', 'CLOCK'], hw: 17, low: 3, ys: [-3.4, 5],
  rows: [[], [K('tempo', 'TEMPO', 0.4, (u) => `${bpmOf(u)} BPM`), K('steps', 'STEPS', 1, (u) => String(stepsOf(u, SEQN))), K('low', 'OCTAVE', 0.5, (u) => noteName(seqLow(u))), K('len', 'GATE', 0.5, pct), SW('play', 'RUN', true)]],
  props: [...[0, 0.292, 0.5, 0.417, 0, 0.292, 0.625, 0.5].map((d, i) => ({ key: 'n' + (i + 1), label: `NOTE ${i + 1}`, type: 'range', def: d, min: 0, max: 1, step: 1 / 24, fmt: (u, p) => noteName(seqLow(p?.low) + seqSemi(u)) })), { key: 'on', label: 'on', type: 'text', def: '11111111', hidden: true, tells: 'which of the eight steps sound' }],
  init: () => ({ ph: 1, at: -1, cv: 0 }),
  at(c, p) {
    for (let i = 0; i < SEQN; i++) { if (Math.hypot(p[0] - seqX(i), p[1] + 3.4) < 1.35) return { k: 'n' + (i + 1) }; if (Math.abs(p[0] - seqX(i)) < 1.2 && Math.abs(p[1] + 0.6) < 0.6) return { press: () => { const s = String(c.props.on || '').padEnd(SEQN, '0').split(''); s[i] = s[i] === '1' ? '0' : '1'; c.props.on = s.join(''); return true; } }; }
    return null;
  },
  draw(g, c, st) {
    for (let i = 0; i < SEQN; i++) {
      const x = seqX(i), u = clamp(+c.props['n' + (i + 1)] || 0, 0, 1), dir = (v, r) => { const a = (-135 + 270 * v) * (Math.PI / 180); return [x + Math.sin(a) * r, -3.4 - Math.cos(a) * r]; };
      g.text(noteName(seqLow(c.props.low) + seqSemi(u)), x, -5.05, { size: 0.6, weight: 600 }); for (let k = 0; k <= 8; k++) g.line(...dir(k / 8, 1.08), ...dir(k / 8, 1.24), g.muted); g.circle(x, -3.4, 0.92, g.fg, g.bg); g.line(...dir(u, 0.3), ...dir(u, 0.84), g.on, 3);
      cell(g, x, -0.6, 2.2, 1, String(c.props.on)[i] === '1', st?.at === i); if (st?.at === i) g.circle(x, 0.45, 0.18, g.on, g.on); if (i >= stepsOf(c.props.steps, SEQN)) g.line(x - 1.1, -0.6, x + 1.1, -0.6, g.muted);
    }
  },
  run(st, x, y, p, h, el) {
    if (tick(st, el, x[0], x[1], p.play, bpmOf(p.tempo), 0, 0.5, h)) { st.at = (st.at + 1) % stepsOf(p.steps, SEQN); st.t = 0; }
    st.t = (st.t || 0) + h; const i = st.at, on = i >= 0 && String(p.on)[i] === '1', per = patched(el, 0) ? st.per || 0.125 : 15 / bpmOf(p.tempo), end = patched(el, 0) || p.play;
    if (on) st.cv = (seqLow(p.low) - 60 + seqSemi(p['n' + (i + 1)])) / 12; y[0] = st.cv; y[1] = on && end && st.t < per * (0.05 + 0.9 * p.len) ? LOGIC_HIGH : 0; y[2] = st.gate ? LOGIC_HIGH : 0;
  },
  tell: (st) => [['Position', String((st.at ?? -1) + 1)]],
});
const TRK = 4, TRN = 16, trX = (i) => (i - 7.5) * 1.6 + Math.floor(i / 4) * 0.4 - 0.6, trY = (k) => -4.6 + 1.7 * k;
euro('eu_trig', 'Drum Sequencer Module', 'DRUM SEQUENCER', 'Four rows of sixteen steps; each lit one sends a trigger. CLOCK and START keep other sequencers in step. SWING delays every second step.', {
  ins: ['CLOCK', 'RESET'], outs: ['1', '2', '3', '4', 'CLOCK', 'START'], hw: 17, low: 3, ys: [5], rows: [[K('tempo', 'TEMPO', 0.4, (u) => `${bpmOf(u)} BPM`), K('steps', 'STEPS', 1, (u) => String(stepsOf(u, TRN))), K('swing', 'SWING', 0, pct), SW('play', 'RUN', true)]],
  props: ['1000100010001000', '0000100000001000', '1010101010101010', '0000000000000000'].map((d, i) => ({ key: 't' + (i + 1), label: 't' + (i + 1), type: 'text', def: d, hidden: true, tells: `the sixteen steps of row ${i + 1}, 1 where it plays` })),
  init: () => ({ ph: 1, at: -1 }),
  at(c, p) {
    for (let k = 0; k < TRK; k++) for (let i = 0; i < TRN; i++) if (Math.abs(p[0] - trX(i)) < 0.75 && Math.abs(p[1] - trY(k)) < 0.8) return { press: () => { const q = 't' + (k + 1), s = String(c.props[q] || '').padEnd(TRN, '0').split(''); s[i] = s[i] === '1' ? '0' : '1'; c.props[q] = s.join(''); return true; } };
    return null;
  },
  draw(g, c, st) { const n = stepsOf(c.props.steps, TRN); for (let k = 0; k < TRK; k++) { g.text(String(k + 1), trX(0) - 1.4, trY(k), { size: 0.6, weight: 600 }); for (let i = 0; i < TRN; i++) { cell(g, trX(i), trY(k), 1.35, 1.35, String(c.props['t' + (k + 1)])[i] === '1', st?.at === i); if (i >= n) g.line(trX(i) - 0.67, trY(k), trX(i) + 0.67, trY(k), g.muted); } } },
  run(st, x, y, p, h, el) {
    if (tick(st, el, x[0], x[1], p.play, bpmOf(p.tempo), 0.5 * p.swing, 0.5, h)) st.at = (st.at + 1) % stepsOf(p.steps, TRN);
    const g = st.gate ? LOGIC_HIGH : 0; for (let k = 0; k < TRK; k++) y[k] = st.at >= 0 && String(p['t' + (k + 1)])[st.at] === '1' ? g : 0; y[4] = g; y[5] = st.at === 0 ? g : 0;
  },
  tell: (st) => [['Position', String((st.at ?? -1) + 1)]],
});
/* Two with a roll without an end, in a window of its own (SeqPanel and BeatPanel, js/synth.js); the panel shows the bars around what plays. They go round after the last bar with something in it.
   CLOCK_OUT goes high at each step, START only at the first one after a start: so sequencers of different lengths stay together, bar by bar. */
const ROLL = { x: -12, y: -5.7, w: 24.4, h: 8 }, onRoll = (p) => p[0] > ROLL.x && p[0] < ROLL.x + ROLL.w && p[1] > ROLL.y && p[1] < ROLL.y + ROLL.h, TEMPO = { min: 40, max: 240, get: (p) => bpmOf(p.tempo), set: (v) => ['tempo', (clamp(+v || 0, 40, 240) - 40) / 200] };
/** One step of theirs: starts over where that is asked for, and goes on with the clock. n: how many steps there are. True as a step begins. (RUN off: led by another's clock it goes on, silent, so that it is in the right place when it is on again.) */
function rolling(st, el, x, p, n, h) {
  const c = el.c, own = !patched(el, 0), b = !!c._press; if (c._rewind || (b && !st.bt)) { if (own) { st.at = -1; st.ph = 1; } else if (st.at >= 0) st.at %= BAR; c._rewind = false; } st.bt = b;      // (led by another's clock, it stays on its beat)
  const go = tick(st, el, x[0], x[1], p.play, bpmOf(p.tempo), 0.5 * p.swing, 0.5, h); if (go) { st.top = st.at < 0; st.at = (st.at + 1) % n; } st.pos = Math.max(0, st.at);
  st.part = own ? (p.play ? st.ph : 9) : st.at < 0 ? 9 : st.since / (st.per || 0.125); return go;                      // (how much of the step is over)
}
const jumpTo = (el, i) => { const st = el.st, b = Math.floor(i / BAR) * BAR; if (patched(el, 0) || el.c.props.play) st.at = b + Math.max(0, st.at) % BAR; else { st.at = b - 1; st.ph = 1; } st.pos = Math.max(0, st.at); };
/** The screen of such a panel: two bars, those that play. each(x of a step, its width, the first step). */
function rollScreen(g, c, st, n, bars, each) {
  const { x, y, w, h } = ROLL, N = bars * BAR, at = Math.min(st?.pos || 0, n - 1), i0 = Math.floor(at / N) * N, W = (w - 0.6) / N; g.roundRect(x, y, w, h, 0.4, g.muted, 'rgba(120, 120, 128, 0.14)');
  for (let i = 0; i <= N; i += 4) if (i0 + i <= n) g.line(x + 0.3 + i * W, y + 0.9, x + 0.3 + i * W, y + h - 0.3, i % BAR ? 'rgba(120, 120, 128, 0.25)' : g.muted);
  if (st && st.at >= 0) g.roundRect(x + 0.3 + (at - i0) * W, y + 0.9, W, h - 1.2, 0.1, 'rgba(0, 0, 0, 0)', 'rgba(10, 132, 255, 0.3)');
  for (let b = 0; b < bars; b++) if (i0 + b * BAR < n) g.text(`${i0 / BAR + b + 1} / ${n / BAR}`, x + 0.45 + b * BAR * W, y + 0.5, { size: 0.5, align: 'left', color: g.muted }); each((i) => x + 0.3 + (i - i0) * W, W, i0, i0 + N);
}
const rollMore = (panel, roll) => ({ open(app, c) { Instruments.open(app, c); }, openLabel: 'Open the sequencer', panel, roll, inspect(app, host, c) { app.actions(host, [['inspector', 'Sequencer', () => Instruments.open(app, c)]]).classList.add('one'); } });
const rollRow = () => [K('tempo', 'TEMPO', 0.4, (u) => `${bpmOf(u)} BPM`), K('swing', 'SWING', 0, pct)];
euro('eu_notes', 'Melody Sequencer Module', 'MELODY SEQUENCER', 'A melody as long as you like, from C0 up to B8. Press its screen for the roll: there you put down notes, hold them and move them. CLOCK takes the pace from another sequencer.', {
  ins: ['CLOCK', 'RESET'], outs: ['CV', 'GATE', 'CLOCK', 'START'], hw: 17, ys: [5], rows: [[...rollRow(), K('len', 'GATE', 0.5, pct), SW('play', 'RUN', true)]], button: 'RESTART',
  props: [{ key: 'song', label: 'song', type: 'text', def: 'C3 . C4 . G3 . D#4 . C3 . C4 . G3 . A#3 .', hidden: true, tells: 'its melody, a sixteenth for each piece: a note (C2, F#3), _ holds the last one, . is a rest' }],
  init: () => ({ ph: 1, at: -1, pos: 0, note: 60, on: false }), at: (c, p) => (onRoll(p) ? { open: true } : null),
  draw(g, c, st) {
    const l = songOf(c.props.song), n = Math.max(BAR, l.n), all = l.filter((w) => typeof w === 'number'), lo = Math.min(...all, 1e3), hi = Math.max(...all, -1e3), rows = Math.max(12, hi - lo + 1), H = (ROLL.h - 1.5) / rows, mid = (rows - (hi - lo + 1)) / 2;
    rollScreen(g, c, st, n, 2, (X, W, i0, i1) => { for (let i = 0; i < l.length; i++) if (typeof l[i] === 'number') { let k = i + 1; while (l[k] === '_') k++; const a = Math.max(i, i0), b = Math.min(k, i1); if (a < b) g.roundRect(X(a) + 0.04, ROLL.y + 1.05 + (hi - l[i] + mid) * H, (b - a) * W - 0.08, Math.max(H - 0.05, 0.18), 0.08, g.on, g.on); } });
    if (!all.length) g.text('+', ROLL.x + ROLL.w / 2, ROLL.y + ROLL.h / 2, { size: 2, color: g.muted });
  },
  run(st, x, y, p, h, el) {
    if (st.text !== p.song) { st.text = p.song; st.song = songOf(p.song); } const l = st.song, n = Math.max(BAR, l.n); rolling(st, el, x, p, n, h);
    const k = Keys.last(el.c); if (k >= 0) { st.note = 12 + k; st.on = true; }
    else { const i = st.at; let q = i; while (q > 0 && l[q] === '_') q--; const w = i >= 0 ? l[q] : null; st.on = p.play && typeof w === 'number' && st.part < (l[(i + 1) % n] === '_' ? 4 : 0.05 + 0.9 * p.len); if (st.on) st.note = w; }
    y[0] = (st.note - 60) / 12; y[1] = st.on ? LOGIC_HIGH : 0; y[2] = st.gate ? LOGIC_HIGH : 0; y[3] = st.gate && st.top ? LOGIC_HIGH : 0;
  },
  tell: (st) => [['Position', `${Math.floor((st.pos || 0) / BAR) + 1}.${((st.pos || 0) % BAR) + 1}`], ['Note played', noteName(st.note ?? 60)]],
  more: rollMore(() => SeqPanel, { low: () => 12, rows: () => 108, mid: 54, len: (c) => Math.max(BAR, songOf(c.props.song).n), bpm: TEMPO, jump: jumpTo, led: (el) => patched(el, 0) }),
});
euro('eu_beats', 'Beat Sequencer Module', 'BEAT SEQUENCER', 'Eight drums, for as many bars as you like. Press its screen for the roll, and put down the beats there. A step sends a trigger to each drum that has a beat on it. CLOCK and START lead other sequencers.', {
  ins: ['CLOCK', 'RESET'], outs: ['1', '2', '3', '4', '5', '6', '7', '8', 'CLOCK', 'START'], hw: 17, ys: [5], rows: [[...rollRow(), SW('play', 'RUN', true)]], button: 'RESTART',
  jacks: { CLOCK: [-1, -4], RESET: [-1, -2], CLOCK_OUT: [-1, 0], START: [-1, 2], ...Object.fromEntries(range(8, (i) => [String(i + 1), [1, 2 * i - 7]])) },
  props: [{ key: 'names', label: 'Names of the rows', type: 'text', def: 'Kick, Snare, Closed hat, Open hat, Clap', hidden: true, sep: ', ', tells: 'what its eight rows are called' },
    ...['1000100010001000', '0000100000001000', '1010101010101000', '000000000000001', '', '', '', ''].map((d, i) => ({ key: 't' + (i + 1), label: 't' + (i + 1), type: 'text', def: d.replace(/0+$/, ''), hidden: true, tells: `row ${i + 1}, a sixteenth for each figure, 1 where it plays, for as many bars as needed` }))],
  init: () => ({ ph: 1, at: -1, pos: 0 }), at: (c, p) => (onRoll(p) ? { open: true } : null),
  draw(g, c, st) { const p = c.props, n = beatLen(p), H = (ROLL.h - 1.4) / BEATS; rollScreen(g, c, st, n, 1, (X, W, i0, i1) => { for (let k = 0; k < BEATS; k++) { const s = beatRow(p, k), y = ROLL.y + 1 + k * H; for (let i = i0; i < i1; i++) g.roundRect(X(i) + 0.08, y + 0.05, W - 0.16, H - 0.1, 0.12, 'rgba(0, 0, 0, 0)', s[i] === '1' ? g.on : 'rgba(120, 120, 128, 0.13)'); } }); },
  run(st, x, y, p, h, el) {
    let T = st.T; if (!T || T[0] !== p.t1 || T[1] !== p.t2 || T[2] !== p.t3 || T[3] !== p.t4 || T[4] !== p.t5 || T[5] !== p.t6 || T[6] !== p.t7 || T[7] !== p.t8) { T = st.T = range(BEATS, (k) => p['t' + (k + 1)]); st.n = beatLen(p); }
    if (rolling(st, el, x, p, st.n, h) || st.ofs !== T) { st.ofs = T; st.m = T.map((s) => String(s || '')[st.at] === '1'); }
    const H = el.c._hits, on = p.play && st.gate && st.at >= 0; for (let k = 0; k < BEATS; k++) y[k] = on && st.m[k] ? LOGIC_HIGH : 0; if (H?.size) for (const k of H.values()) y[k] = LOGIC_HIGH; y[8] = st.gate ? LOGIC_HIGH : 0; y[9] = st.gate && st.top ? LOGIC_HIGH : 0;
  },
  tell: (st) => [['Position', `${Math.floor((st.pos || 0) / BAR) + 1}.${((st.pos || 0) % BAR) + 1}`]],
  more: rollMore(() => BeatPanel, { low: () => 0, rows: () => BEATS, len: (c) => beatLen(c.props), bpm: TEMPO, jump: jumpTo, led: (el) => patched(el, 0) }),
});
euro('eu_out', 'Output Module', 'OUTPUT', 'Plays what comes in through your speakers. The lights show how loud it is; red is too much.', {
  ins: ['1', '2'], outs: [], hw: 5, rows: [[K('vol', 'VOLUME', 0.5, pct)]], props: [{ key: 'rlen', label: 'Render length', unit: 's', def: 10, min: 0.01 }], ys: [1], dx: 0.4,
  init: () => ({ ring: new Float32Array(SPK_RING), w: 0, sent: 0, nt: -1, pt: 0, pv: 0, hx: 0, hy: 0, sr: 0, live: false, amp: 0, top: 0 }),
  draw(g, c, st) { for (let i = 0; i < 8; i++) { const on = (st?.top || 0) > (i + 1) / 9, col = i > 6 ? '255, 69, 58' : i > 4 ? '255, 159, 10' : '48, 209, 88'; g.roundRect(3.2, 4.2 - i * 0.95, 1, 0.6, 0.12, g.muted, on ? `rgb(${col})` : 'rgba(120, 120, 128, 0.18)'); } },
  run(st, x, y, p, h, el, S) { const v = x[0] + x[1]; hearSpeaker(st, S, v, 8); st.top = Math.max(st.top * fall(h, 1.5), Math.abs(v) / 8); },
  more: { stream: true, sound: (el) => (el.st?.ring ? { stream: el.st, vol: +el.c.props.vol } : null), inspect(app, host, c) { app.inspectSpeaker(host, c); } },
});
})();
