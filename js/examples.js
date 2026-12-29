'use strict';
// Built-in example circuits (grid coordinates), listed under the headings of EXAMPLE_GROUPS. A new visitor sees
// FIRST_EXAMPLE. Their order is EXAMPLE_ORDER, at the end of js/labexamples.js.


function builder() {
  const components = [], wires = [];
  let n = 0;
  return {
    c(type, x, y, props = {}, rot = 0, flip = false) {
      const id = `${type}${n++}`;
      components.push({ id, type, x, y, rot, flip, props: { ...defaultProps(type), ...props } });
      return id;
    },
    /** polyline: w(x1,y1, x2,y2, x3,y3, ...) */
    w(...p) {
      for (let i = 0; i + 3 < p.length; i += 2) wires.push({ id: `w${n++}`, x1: p[i], y1: p[i + 1], x2: p[i + 2], y2: p[i + 3] });
      return 'w:' + wires[wires.length - 1].id;            // (its last piece, for the oscilloscope)
    },
    // the commonest parts, by their one value: turned upright with up = 1
    r(x, y, r, up = 0) { return this.c('resistor', x, y, { r }, up); },
    cap(x, y, c, up = 0) { return this.c('capacitor', x, y, { c }, up); },
    gnd(...at) { for (let i = 0; i < at.length; i += 2) this.c('ground', at[i], at[i + 1]); },
    /** A net label: at its wire end, its body to the right (0), down (1), left (2) or up (3). */
    net(name, x, y, rot = 0) { return this.c('netlabel', x, y, { name, shape: 'passive' }, rot); },
    done(settings, scope) { return { components, wires, settings, scope }; },
  };
}

/** A 1N5819's values: a Schottky diode, for the converters. */
const SCHOTTKY = { is: 31.7e-6, rs: 0.051, n: 1.373, cj: 110e-12, m: 0.35, bv: 40, model: '1N5819' };
/* The switching converters: an input that the user turns, a power stage, and one controller for all three. It works as an MC34063 does: at each tick of its clock it
   switches on if the output is too low, and off again when the current has reached 2 A. So it needs no tuning, whatever comes in. */
const CONVERTER = { dt: 2e-7, speed: 84, rate: 5e-4, vhigh: 5, vth: 1.5 };
/** The input, from lo to hi volts as a knob says; behind it (from 17, −4 on) a resistor whose drop turns a transistor on at 2 A. */
function converterInput(b, lo, hi, pos) {
  b.c('knob', -10, -5, { label: 'Input', kind: KNOBS[7], lo, hi, pos }); b.w(-10, -2, -6, -2); b.c('vcvs', -4, 0, { gain: 1 }); b.gnd(-6, 2, -2, 2);
  const inp = b.w(-2, -2, -2, -4, 3, -4); b.w(3, -4, 8, -4); b.c('voltmeter', 3, -1, {}, 1); b.w(3, -4, 3, -3); b.gnd(3, 1);
  b.r(10, -4, 0.3); b.cap(10, -6, 10e-9); b.w(8, -6, 8, -4); b.w(12, -6, 12, -4); b.w(12, -4, 17, -4); b.c('pnp', 10, -8, {}, 1); b.w(8, -7, 8, -6); b.w(10, -10, 10, -12, 11, -12); b.r(13, -12, 1000); b.w(15, -12, 17, -12, 17, -4); b.net('LIMIT', 12, -7);
  return inp;
}
/** A switch in the upper line, from (17, −4) to (25, −4): a P-MOSFET, whose gate a small transistor pulls down. The capacitor behind it is a snubber: without one, that point jumps faster than anything can follow. */
function highSide(b) {
  b.c('pmos', 21, -5, { k: 2 }, 1); b.w(17, -4, 19, -4); b.w(23, -4, 25, -4); b.cap(23, -2, 1e-9, 1); b.gnd(23, 0); b.w(19, -4, 19, -7); b.r(19, -9, 1000, 1); b.w(19, -11, 21, -11, 22, -11); b.w(21, -11, 21, -7);
  b.r(24, -11, 220); b.w(26, -11, 30, -11, 30, -10); b.c('nmos', 29, -8, { k: 0.2 }); b.gnd(30, -6); b.net('DRIVE', 27, -8, 2);
}
/** The output, from (33, −4) on: capacitor, load, meter, and two resistors that make 2.5 V of the voltage wanted (or 0 V, against a reference, of a negative one). */
function converterOutput(b, c, load, r1, r2, ref) {
  b.cap(33, -2, c, 1); b.w(33, -4, 38, -4, 43, -4, 48, -4); const out = b.r(38, -2, load, 1); b.c('voltmeter', 43, -2, {}, 1); b.r(48, -2, r1, 1); b.r(48, 2, r2, 1); b.gnd(33, 0, 38, 0, 43, 0); b.net('FEEDBACK', 48, 0);
  if (ref) b.c('rail', 48, 4, { v: ref }, 2); else b.gnd(48, 4); return out;
}
function converterControl(b, negative) {
  const y = 13; b.c('opamp', 12, y, { gain: 2000, gbw: 0, sr: 0, vmin: 0, vmax: 5 }); b.net('FEEDBACK', 9, negative ? y + 1 : y - 1, 2);
  if (negative) { b.w(9, y - 1, 7, y - 1); b.gnd(7, y - 1); } else { b.w(9, y + 1, 7, y + 1); b.c('rail', 7, y + 1, { v: 2.5 }, 2); }
  b.w(15, y, 19, y); b.c('dff', 22, y + 1); b.c('clock', 13, y + 5, { f: 100e3 }); b.w(15, y + 5, 17, y + 5, 17, y + 2, 19, y + 2); b.w(25, y, 27, y); b.net('DRIVE', 27, y);
  b.w(22, y + 5, 22, y + 7, 27, y + 7); b.w(27, y + 7, 30, y + 7, 33, y + 7); b.r(27, y + 9, 1000, 1); b.gnd(27, y + 11); b.c('diode', 30, y + 5, {}, 3); b.c('rail', 30, y + 3, { v: 5 }); b.net('LIMIT', 33, y + 7);
  b.c('text', 7, y - 5, { text: 'On at the clock while the output is too low, off at 2 A', size: 0.9 });
}
const FIRST_EXAMPLE = 'Astable multivibrator';
const EXAMPLE_GROUPS = ['Basics', 'Power', 'Power converters', 'Transistors', 'Op-amps', 'Oscillators', 'Filters', 'Logic', 'Simulation types', 'Lab exercises: insulators', 'Arduino', 'Arduino in blocks', 'Arduino Mega', 'Mega in blocks', 'Raspberry Pi Pico', 'Pico in blocks', 'ESP32', 'ESP32 in blocks', 'FPGA', 'FPGA as a schematic'];
/** An FPGA's logic as a schematic: its inside, made with a builder of its own. */
const drawn = (name) => { const p = EXAMPLE_PROGRAMS[name] || ['', '']; return { prog: p[1], progOf: p[0] }; };
const withInside = (d, inner) => { const n = {}; for (const c of inner.components) { const p = TYPES[c.type].prefix; if (p) c.name = p + (n[p] = (n[p] || 0) + 1); } Object.assign(d.components.find((c) => TYPES[c.type].fabric), { sheet: { w: 8, h: 6, pins: [], board: { kind: 'infinite' }, components: inner.components, wires: inner.wires, pictures: [] } }); return d; };
/** The inside of a full adder's sheet: A + B + a carry in, as a sum and a carry out. */
function fullAdder() {
  const s = builder(), pins = [['A', 'input', 'l', 1], ['B', 'input', 'l', 3], ['CI', 'input', 'l', 5], ['S', 'output', 'r', 1], ['CO', 'output', 'r', 3]].map(([name, kind, side, pos]) => ({ id: 'p' + name, name, kind, side, pos }));
  const port = (n, x, y, rot) => s.c('sheetpin', x, y, { pin: 'p' + n, name: n, kind: pins.find((p) => p.name === n).kind }, rot);
  port('A', -16, -1, 2); port('B', -16, 1, 2); port('CI', -16, 5, 2); port('S', 17, 1, 0); port('CO', 17, 9, 0);
  s.c('xor', -4, 0); s.c('xor', 8, 1); s.c('and', 2, 7); s.c('and', 2, 12); s.c('or', 11, 9);
  s.w(-16, -1, -13, -1, -7, -1); s.w(-16, 1, -11, 1, -7, 1); s.w(-1, 0, 1, 0, 5, 0); s.w(-16, 5, -8, 5, -5, 5, 3, 5, 3, 2, 5, 2); s.w(11, 1, 17, 1);
  s.w(1, 0, 1, 4, -3, 4, -3, 6, -1, 6); s.w(-5, 5, -5, 8, -1, 8); s.w(-13, -1, -13, 11, -1, 11); s.w(-11, 1, -11, 13, -1, 13);
  s.w(5, 7, 6, 7, 6, 8, 8, 8); s.w(5, 12, 7, 12, 7, 10, 8, 10); s.w(14, 9, 17, 9);
  const d = s.done(), n = {};
  for (const c of d.components) { const p = TYPES[c.type].prefix; if (p) c.name = p + (n[p] = (n[p] || 0) + 1); }
  return { w: 8, h: 6, pins, board: { kind: 'infinite' }, components: d.components, wires: d.wires, pictures: [] };
}
/** An Arduino's program in blocks (made in the app, and kept with its code in js/example-programs.js). */
const inBlocks = (name) => { const p = EXAMPLE_PROGRAMS[name] || ['', '', '', '']; return { blocks: p[2] || '', files: p[3] ? [{ name: 'sketch.ino', text: p[3] }] : [], prog: p[1], progOf: p[0] }; };
/** A board's sketch (or Verilog), with its program compiled already (js/example-programs.js: made again when a sketch changes). */
const sketch = (name, ...files) => { const p = EXAMPLE_PROGRAMS[name] || ['', '']; return { files: files.map(([n, text]) => ({ name: n, text })), prog: p[1], progOf: p[0] }; };
/** A Pico's program: its files are what runs, so there is nothing to compile. lib: the driver files it takes from the app's own (js/code.js). */
const python = (files, ...lib) => pyOn('pico', files, ...lib), esp = (files, ...lib) => pyOn('esp32', files, ...lib);
const pyOn = (type, files, ...lib) => { const l = [...files, ...lib.map((n) => { const q = PY_LIBRARIES.find((x) => x[1] === n); return [n, q[3]]; })].map(([name, text]) => ({ name, text })); return { files: l, prog: JSON.stringify(l.map((f) => [f.name, f.text])), progOf: sketchKey(type, l) }; };
/** A Pico's program in blocks: made in the app, and kept in js/example-programs.js: its blocks, main.py, and the drivers it takes. */
const inEspBlocks = (name) => { const p = EXAMPLE_PROGRAMS[name] || ['', '', '', '']; return { ...esp([['main.py', p[3]]], ...(p[4] || [])), blocks: p[2] }; };
const inPicoBlocks = (name) => { const p = EXAMPLE_PROGRAMS[name] || ['', '', '', '']; return { ...python([['main.py', p[3]]], ...(p[4] || [])), blocks: p[2] }; };
/** Where a part's pins are, by their names, once it is put somewhere. */
const pinsOf = (type, x, y, props = {}, rot = 0) => { const c = { type, x, y, rot, flip: false, props: { ...defaultProps(type), ...props } }; return Object.fromEntries(termPos(c).map((p, k) => [termName(c, k) || k, p])); };
const REAL_TIME = { dt: 1e-4, speed: 167, rate: 1 };
const EXAMPLES = [
  {
    name: 'Astable multivibrator', group: 'Oscillators',
    desc: 'Two transistors take turns blinking LEDs.',
    build() {
      const b = builder();
      const q1 = b.c('npn', 5, 4, {}, 0, true), q2 = b.c('npn', 23, 4);
      b.r(4, -7, 470, 1); b.c('led', 4, -3, { color: 'red' }, 1);
      b.r(24, -7, 470, 1); b.c('led', 24, -3, { color: 'green' }, 1);
      b.r(10, -7, 47000, 1); b.r(18, -7, 47000, 1);
      b.cap(14, -1, 10e-6); b.cap(14, 2, 15e-6);
      b.c('rail', 14, -9, { v: 9 });
      b.gnd(4, 6, 24, 6);
      b.w(4, -9, 10, -9, 14, -9, 18, -9, 24, -9);
      b.w(4, -1, 4, 2); b.w(24, -1, 24, 2);
      b.w(10, -5, 10, 2, 10, 4, 7, 4); b.w(18, -5, 18, -1, 18, 4, 21, 4);
      b.w(4, -1, 12, -1); b.w(16, -1, 18, -1);
      b.w(24, 2, 16, 2); b.w(12, 2, 10, 2);
      b.c('text', 14, -12, { text: 'The LEDs blink alternately', halign: 'center' });
      return b.done({ dt: 5e-5, speed: 200 }, { timeDiv: 0.2, traces: [{ id: q1, kind: 'v' }, { id: q2, kind: 'v' }] });
    },
  },

  /* ---------- basics ---------- */
  {
    name: 'LED and switch', group: 'Basics',
    desc: 'The hello-world of electronics.',
    build() {
      const b = builder();
      b.c('dc', 0, 0, { v: 9 });
      b.c('switch', 3, -4, { closed: true });
      b.r(8, -4, 470);
      b.c('led', 11, 0, { color: 'blue', vf: 3 }, 1);
      b.gnd(0, 4);
      b.w(0, -2, 0, -4, 1, -4); b.w(5, -4, 6, -4);
      b.w(10, -4, 11, -4, 11, -2);
      b.w(11, 2, 11, 4, 0, 4, 0, 2);
      return b.done({ dt: 5e-6, speed: 10 });
    },
  },
  {
    name: 'Voltage divider', group: 'Basics',
    desc: 'Two resistors split a voltage.',
    build() {
      const b = builder();
      b.c('dc', 0, 0, { v: 9 });
      b.r(6, -2, 1000, 1); b.r(6, 2, 2000, 1);
      b.c('voltmeter', 11, 2, {}, 1);
      b.gnd(0, 4);
      b.w(0, -2, 0, -4, 6, -4);
      b.w(0, 2, 0, 4, 6, 4);
      b.w(6, 0, 11, 0); b.w(6, 4, 11, 4);
      return b.done({ dt: 5e-6, speed: 10 });
    },
  },
  {
    name: 'Wheatstone bridge', group: 'Basics',
    desc: 'Turn the potentiometer until the meter reads zero.',
    build() {
      const b = builder();
      b.c('dc', 0, 0, { v: 5 });
      b.r(6, -2, 1000, 1); b.r(6, 2, 2000, 1);
      b.c('voltmeter', 10, 0);
      b.c('pot', 14, 0, { r: 3000, pos: 0.5 }, 3);
      b.gnd(0, 4);
      b.w(0, -2, 0, -4, 6, -4, 14, -4, 14, -2);
      b.w(0, 2, 0, 4, 6, 4, 14, 4, 14, 2);
      b.w(6, 0, 8, 0);
      return b.done({ dt: 5e-6, speed: 10 });
    },
  },
  {
    name: 'RC charge & discharge', group: 'Basics',
    desc: 'Flip the switch and watch the capacitor charge.',
    build() {
      const b = builder();
      b.c('dc', 0, 0, { v: 5 });
      b.c('spdt', 4, -4, { pos: 'A' }, 0, true);
      const r = b.r(9, -4, 1000), c = b.cap(13, 0, 100e-6, 1);
      b.gnd(2, -3, 0, 4);
      b.w(0, -2, 0, -5, 2, -5); b.w(6, -4, 7, -4);
      b.w(11, -4, 13, -4, 13, -2);
      b.w(13, 2, 13, 4, 0, 4, 0, 2);
      b.c('text', 0, -8, { text: 'Click the switch  ·  τ = RC = 100 ms' });
      return b.done({ dt: 5e-5, speed: 40 }, { timeDiv: 0.05, traces: [{ id: c, kind: 'v' }, { id: r, kind: 'i' }] });
    },
  },
  {
    name: 'RLC ringing', group: 'Basics',
    desc: 'A pulse excites a damped series resonance (~500 Hz).',
    build() {
      const b = builder();
      b.c('ac', 0, 0, { wave: 'pulse', amp: 5, f: 100 });
      b.r(3, -4, 10);
      const l = b.c('inductor', 8, -4, { l: 10e-3 }), c = b.cap(12, 0, 10e-6, 1);
      b.gnd(0, 4);
      b.w(0, -2, 0, -4, 1, -4); b.w(5, -4, 6, -4);
      b.w(10, -4, 12, -4, 12, -2);
      b.w(12, 2, 12, 4, 0, 4, 0, 2);
      return b.done({ dt: 2e-6, speed: 40 }, { timeDiv: 1e-3, traces: [{ id: c, kind: 'v' }, { id: l, kind: 'i' }] });
    },
  },

  /* ---------- power ---------- */
  {
    name: 'A circle from two sines', group: 'Basics',
    desc: 'Two sine waves 90° apart, one across and one up on the oscilloscope (X–Y), draw a circle.',
    build() {
      const b = builder();
      const x = b.c('ac', 0, 0, { amp: 5, f: 100 }); b.r(5, 0, 1000, 1); b.w(0, -2, 5, -2); b.gnd(0, 2, 5, 2);
      const y = b.c('ac', 14, 0, { amp: 5, f: 100, phase: 90 }); b.r(19, 0, 1000, 1); b.w(14, -2, 19, -2); b.gnd(14, 2, 19, 2);
      b.c('text', 0, -6, { text: 'Change the phase of V2: 45° makes an ellipse, 0° a line.\nTwice the frequency makes an eight.', size: 0.7 });
      return b.done({ dt: 2e-5, speed: 42, rate: 0.05 }, { timeDiv: 2e-3, xy: true, traces: [{ id: x, kind: 'v', x: true }, { id: y, kind: 'v' }] });
    },
  },
  {
    name: 'Half-wave rectifier', group: 'Power',
    desc: 'A diode and a smoothing capacitor turn AC into DC.',
    build() {
      const b = builder();
      const src = b.c('ac', 0, 0, { amp: 10, f: 50 });
      b.c('diode', 5, -4);
      b.cap(9, 0, 100e-6, 1);
      const load = b.r(14, 0, 1000, 1);
      b.gnd(0, 4);
      b.w(0, -2, 0, -4, 3, -4);
      b.w(7, -4, 9, -4, 9, -2);
      b.w(9, -4, 14, -4, 14, -2);
      b.w(14, 2, 14, 4, 9, 4, 0, 4, 0, 2); b.w(9, 2, 9, 4);
      return b.done({ dt: 1e-5, speed: 20 }, { timeDiv: 0.01, traces: [{ id: src, kind: 'v' }, { id: load, kind: 'v' }] });
    },
  },
  {
    name: 'Bridge rectifier', group: 'Power',
    desc: 'Mains transformer and a full-wave diode bridge.',
    build() {
      const b = builder();
      b.c('ac', 0, 0, { amp: 325, f: 50 });
      const tr = b.c('transformer', 6, 0, { l: 10, ratio: 0.05 });
      b.gnd(0, 2);
      b.c('diode', 11, -4, {}, 3); b.c('diode', 17, -4, {}, 3);
      b.c('diode', 11, 4, {}, 3); b.c('diode', 17, 4, {}, 3);
      b.cap(22, 0, 47e-6, 1);
      const load = b.r(27, 0, 1000, 1);
      b.gnd(27, 6);
      b.w(0, -2, 4, -2); b.w(0, 2, 4, 2);
      b.w(8, -2, 11, -2, 11, 2);
      b.w(17, -2, 17, 0, 17, 2);
      b.w(8, 2, 8, 0, 17, 0);
      b.w(11, -6, 17, -6, 22, -6, 22, -2);
      b.w(11, 6, 17, 6, 22, 6, 22, 2);
      b.w(22, -6, 27, -6, 27, -2);
      b.w(22, 6, 27, 6, 27, 2);
      return b.done({ dt: 2e-5, speed: 25 }, { timeDiv: 0.01, traces: [{ id: tr, kind: 'v' }, { id: load, kind: 'v' }] });
    },
  },
  {
    name: 'Zener regulator', group: 'Power',
    desc: 'The output stays at 5.6 V while the input swings.',
    build() {
      const b = builder();
      const src = b.c('ac', 0, 0, { amp: 3, offset: 12, f: 100 });
      b.r(5, -4, 330); b.c('zener', 9, 0, { vz: 5.6 }, 3);
      const load = b.r(14, 0, 1000, 1);
      b.gnd(0, 4);
      b.w(0, -2, 0, -4, 3, -4); b.w(7, -4, 9, -4, 9, -2); b.w(9, -4, 14, -4, 14, -2);
      b.w(14, 2, 14, 4, 9, 4, 0, 4, 0, 2); b.w(9, 2, 9, 4);
      return b.done({ dt: 1e-5, speed: 15 }, { timeDiv: 5e-3, traces: [{ id: src, kind: 'v' }, { id: load, kind: 'v' }] });
    },
  },
  {
    name: 'Boost converter', group: 'Power converters',
    desc: '12 V out of anything from 3 to 9 V, as from batteries that run down. Drag the knob: the input changes, the output stays.',
    build() {
      const b = builder(); const inp = converterInput(b, 3, 9, 1 / 3);
      const l = b.c('inductor', 19, -4, { l: 47e-6 }); b.w(21, -4, 22, -4, 25, -4, 26, -4); b.w(22, -4, 22, -2); b.c('nmos', 21, 0, { k: 2 }); b.cap(25, -2, 1e-9, 1); b.gnd(22, 2, 25, 0); b.net('DRIVE', 19, 0, 2); b.c('diode', 28, -4, SCHOTTKY); b.w(30, -4, 33, -4);
      const out = converterOutput(b, 68e-6, 100, 38e3, 10e3); converterControl(b);
      return b.done(CONVERTER, { timeDiv: 5e-4, split: true, traces: [{ id: inp, kind: 'v' }, { id: out, kind: 'v' }, { id: l, kind: 'i' }] });
    },
  },
  {
    name: 'Buck converter', group: 'Power converters',
    desc: '5 V out of anything from 7 to 24 V, with little loss. Drag the knob: the input changes, the output stays.',
    build() {
      const b = builder(); const inp = converterInput(b, 7, 24, 5 / 17); highSide(b);
      b.c('diode', 25, -2, SCHOTTKY, 3); b.gnd(25, 0); const l = b.c('inductor', 28, -4, { l: 47e-6 }); b.w(25, -4, 26, -4); b.w(30, -4, 33, -4);
      const out = converterOutput(b, 150e-6, 10, 10e3, 10e3); converterControl(b);
      return b.done(CONVERTER, { timeDiv: 5e-4, split: true, traces: [{ id: inp, kind: 'v' }, { id: out, kind: 'v' }, { id: l, kind: 'i' }] });
    },
  },
  {
    name: 'Buck-boost converter', group: 'Power converters',
    desc: '−12 V out of anything from 5 to 24 V: the input may be lower or higher than the output. Drag the knob: the input changes, the output stays.',
    build() {
      const b = builder(); const inp = converterInput(b, 5, 24, 7 / 19); highSide(b);
      const l = b.c('inductor', 25, -2, { l: 47e-6 }, 1); b.gnd(25, 0); b.c('diode', 28, -4, SCHOTTKY, 2); b.w(25, -4, 26, -4); b.w(30, -4, 33, -4);
      const out = converterOutput(b, 150e-6, 47, 48e3, 10e3, 2.5); converterControl(b, true);
      return b.done(CONVERTER, { timeDiv: 5e-4, split: true, traces: [{ id: inp, kind: 'v' }, { id: out, kind: 'v' }, { id: l, kind: 'i' }] });
    },
  },
  {
    name: 'Linear ±5 V supply', group: 'Power converters',
    desc: 'Mains, a transformer, a bridge and two regulators: a 7805 for +5 V and a 7905 for −5 V. The ripple of the capacitors stays before them.',
    build() {
      const b = builder();
      b.c('ac', 0, 0, { amp: 325, f: 50 }); b.c('cttransformer', 6, 0, { l: 10, ratio: 0.08, k: 0.99 }); b.gnd(0, 2); b.w(0, -2, 4, -2); b.w(0, 2, 4, 2);
      for (const x of [12, 16]) { b.c('diode', x, -4, {}, 3); b.c('diode', x, 4, {}, 3); }
      b.w(8, -2, 12, -2, 12, 2); b.w(8, 2, 10, 2, 10, 1, 16, 1); b.w(16, -2, 16, 1, 16, 2); b.w(8, 0, 9, 0, 9, 8); b.gnd(9, 8);
      const raw = b.w(12, -6, 16, -6, 20, -6, 23, -6); b.w(12, 6, 16, 6, 20, 6, 23, 6);
      b.cap(20, -3, 1000e-6, 1); b.cap(20, 3, 1000e-6, 1); b.w(20, -6, 20, -5); b.w(20, -1, 20, 0, 20, 1); b.w(20, 5, 20, 6);
      b.c('reg78', 26, -6); b.c('reg79', 26, 6); b.w(26, -3, 26, 0, 26, 3);
      b.cap(32, -3, 1e-6, 1); b.cap(32, 3, 1e-6, 1); b.r(37, -3, 20, 1); b.r(37, 3, 20, 1);
      const p = b.w(29, -6, 32, -6, 37, -6); b.w(37, -6, 37, -5); b.w(32, -6, 32, -5); const n = b.w(29, 6, 32, 6, 37, 6); b.w(37, 6, 37, 5); b.w(32, 6, 32, 5); b.w(32, -1, 32, 0, 32, 1); b.w(37, -1, 37, 0, 37, 1); b.w(20, 0, 26, 0, 32, 0, 37, 0, 42, 0); b.gnd(42, 0);
      return b.done({ dt: 2e-5, speed: 25 }, { timeDiv: 0.01, traces: [{ id: raw, kind: 'v' }, { id: p, kind: 'v' }, { id: n, kind: 'v' }] });
    },
  },
  {
    name: 'Wall adapter', group: 'Power converters',
    desc: 'As in a phone charger: 5 V out of any mains, 120 V 60 Hz or 230 V 50 Hz. Tap the switch to change it. A flyback converter, its output watched through an optocoupler.',
    build() {
      const b = builder(), note = (x, y, text, size = 1) => b.c('text', x, y, { text, size });
      // the mains, rectified
      b.c('ac', 0, 0, { amp: 170, f: 60 }); b.c('ac', 5, 0, { amp: 325, f: 50 }); b.c('spdt', 9, -6, {}, 0, true); b.w(0, -2, 0, -7, 7, -7); b.w(5, -2, 5, -5, 7, -5); b.w(0, 2, 0, 4, 5, 4, 17, 4, 17, -1, 25, -1); b.w(5, 2, 5, 4);
      b.w(11, -6, 12, -6); b.r(14, -6, 10); b.w(16, -6, 20, -6);
      for (const x of [20, 25]) { b.c('diode', x, -9, {}, 3); b.c('diode', x, 3, {}, 3); }
      b.w(20, -7, 20, -6, 20, 1); b.w(25, -7, 25, -1, 25, 1); b.w(20, 5, 20, 7, 25, 7, 31, 7, 42, 7, 47, 7, 50, 7); b.w(25, 5, 25, 7); b.w(25, -11, 25, -17); b.w(20, -11, 20, -17, 25, -17, 31, -17, 35, -17, 38, -17, 42, -17, 42, -11);
      const bulk = b.cap(31, -3, 22e-6, 1); b.w(31, -17, 31, -5); b.w(31, -1, 31, 7); b.gnd(31, 7);
      // the switch and the coils; what is left in the primary goes into the clamp
      b.c('transformer', 44, -9, { l: 1.2e-3, ratio: 0.06 }); b.w(42, -7, 42, -6, 42, -5); b.c('nmos', 41, -3, { k: 0.5 }); b.r(42, 1, 2.7, 1); b.w(42, 3, 42, 7); b.net('DRIVE', 39, -3, 2); b.w(42, -1, 41, -1); b.net('SENSE', 41, -1, 2);
      b.w(42, -6, 38, -6); b.c('diode', 38, -8, {}, 3); b.w(38, -10, 38, -11, 35, -11); b.r(38, -13, 100e3, 1); b.cap(35, -13, 2.2e-9, 1); b.w(38, -15, 38, -17); b.w(35, -15, 35, -17);
      // the output
      b.w(46, -7, 48, -7, 48, -13, 50, -13); b.c('diode', 52, -13, SCHOTTKY); b.w(46, -11, 47, -11, 47, -3, 57, -3, 60, -3, 65, -3); b.cap(57, -8, 470e-6, 1); const load = b.r(65, -8, 10, 1);
      b.w(54, -13, 57, -13, 65, -13, 72, -13, 72, -12); b.w(57, -13, 57, -10); b.w(57, -6, 57, -3); b.w(65, -13, 65, -10); b.w(65, -6, 65, -3);
      // back over the optocoupler
      b.r(72, -10, 100, 1); b.w(72, -8, 72, -7); b.c('zener', 72, -5, { vz: 3.9 }, 3); b.w(72, -3, 72, 2, 53, 2); b.c('optocoupler', 50, 3, {}, 0, true); b.w(53, 4, 57, 4, 57, -3); b.w(47, 4, 47, 7); b.w(47, 2, 45, 2); b.net('FEEDBACK', 45, 2, 3);
      b.cap(52, 7, 1e-9); b.w(54, 7, 60, 7, 60, -3);
      // the controller
      const P = pinsOf('dff', 32, 17), q = (n) => P[n]; b.c('dff', 32, 17); b.net('FEEDBACK', q('D')[0] - 8, q('D')[1], 2); b.w(q('D')[0] - 8, q('D')[1], q('D')[0] - 4, q('D')[1], ...q('D')); b.r(q('D')[0] - 4, q('D')[1] - 2, 10e3, 1); b.c('rail', q('D')[0] - 4, q('D')[1] - 4, { v: 12 });
      const k = pinsOf('clock', 0, 0), kp = Object.values(k)[0]; b.c('clock', q('CLK')[0] - 4 - kp[0], q('CLK')[1] - kp[1], { f: 50e3 }); b.w(q('CLK')[0] - 4, q('CLK')[1], ...q('CLK'));
      b.w(...q('Q'), q('Q')[0] + 2, q('Q')[1]); b.net('DRIVE', q('Q')[0] + 2, q('Q')[1]); b.w(...q('CLR'), q('CLR')[0], q('CLR')[1] + 1, q('CLR')[0] + 5, q('CLR')[1] + 1); b.net('SENSE', q('CLR')[0] + 5, q('CLR')[1] + 1);
      note(-1, -20, '1. Any mains, made into a high DC voltage'); note(34, -20, '2. A fast switch and a small transformer'); note(56, -16, '3. Safe 5 V, no wire to the mains'); note(41, 14, '4. The controller: a pulse at each clock while the output is under 5 V,', 0.9); note(41, 15.6, 'each until the current in the transformer is high enough', 0.9);
      return b.done({ dt: 2e-7, speed: 84, vhigh: 12, vth: 1 }, { timeDiv: 1e-3, split: true, traces: [{ id: bulk, kind: 'v' }, { id: load, kind: 'v' }] });
    },
  },
  {
    name: 'Relay driver', group: 'Transistors',
    desc: 'A small current through the button switches a 12 V lamp.',
    build() {
      const b = builder();
      b.c('rail', -5, 5, { v: 5 }); b.c('button', -2, 5); b.r(4, 5, 1000); b.c('npn', 9, 5);
      b.c('relay', 12, -2); b.c('diode', 5, -2, {}, 3); b.c('rail', 7, -5, { v: 5 });
      b.c('lamp', 19, -5); b.c('rail', 18, 1, { v: 12 });
      b.gnd(10, 7, 22, -5);
      b.w(-5, 5, -4, 5); b.w(0, 5, 2, 5); b.w(6, 5, 7, 5);
      b.w(10, 3, 10, 1, 5, 1, 5, 0); b.w(5, -4, 5, -5, 7, -5, 10, -5);
      b.w(15, -5, 17, -5); b.w(21, -5, 22, -5); b.w(14, 1, 14, 2, 18, 2, 18, 1);
      return b.done({ dt: 2e-5, speed: 100 });
    },
  },

  /* ---------- transistors ---------- */
  {
    name: 'MOSFET switch', group: 'Transistors',
    desc: 'A clock drives an N-MOSFET that switches an LED.',
    build() {
      const b = builder();
      b.c('clock', 0, 0, { f: 2 }); b.c('nmos', 7, 0);
      b.gnd(8, 2);
      b.c('led', 8, -4, { color: 'yellow' }, 1);
      b.r(8, -8, 220, 1); b.c('rail', 8, -10, { v: 5 });
      b.w(2, 0, 5, 0);
      return b.done({ dt: 1e-4, speed: 80 });
    },
  },
  {
    name: 'Common-emitter amplifier', group: 'Transistors',
    desc: 'One transistor amplifies 5 mV about 130 times.',
    build() {
      const b = builder();
      const src = b.c('ac', -6, 2, { amp: 0.005, f: 1000 });
      b.cap(-1, 0, 1e-6); b.r(4, -6, 47e3, 1); b.r(4, 2, 10e3, 1);
      b.c('npn', 9, 0); b.r(10, -6, 2200, 1); b.r(10, 4, 470, 1); b.cap(15, 4, 22e-6, 1);
      b.cap(15, -3, 1e-6); const load = b.r(20, -1, 10e3, 1);
      b.c('rail', 7, -8, { v: 12 });
      b.gnd(-6, 4, 4, 4, 10, 6, 15, 6, 20, 1);
      b.w(-6, 0, -3, 0); b.w(1, 0, 4, 0, 7, 0); b.w(4, -4, 4, 0);
      b.w(4, -8, 7, -8, 10, -8); b.w(10, -4, 10, -3, 10, -2); b.w(10, -3, 13, -3); b.w(17, -3, 20, -3); b.w(10, 2, 15, 2);
      return b.done({ dt: 1e-5, speed: 20 }, { timeDiv: 5e-4, split: true, traces: [{ id: src, kind: 'v' }, { id: load, kind: 'v' }] });
    },
  },
  {
    name: 'JFET amplifier', group: 'Transistors',
    desc: 'A JFET biases itself, and takes almost no current from its input.',
    build() {
      const b = builder();
      const src = b.c('ac', -5, 2, { amp: 0.2, f: 1000 });
      b.cap(0, 0, 1e-8); b.r(4, 2, 1e6, 1);
      b.c('njf', 9, 0); b.r(10, -6, 1500, 1); b.r(10, 4, 330, 1); b.cap(15, 4, 22e-6, 1);
      b.cap(15, -3, 1e-7); const load = b.r(20, -1, 100e3, 1);
      b.c('rail', 10, -8, { v: 15 });
      b.gnd(-5, 4, 4, 4, 10, 6, 15, 6, 20, 1);
      b.w(-5, 0, -2, 0); b.w(2, 0, 4, 0, 7, 0); b.w(10, -4, 10, -3, 10, -2); b.w(10, -3, 13, -3); b.w(17, -3, 20, -3); b.w(10, 2, 15, 2);
      return b.done({ dt: 1e-5, speed: 20 }, { timeDiv: 5e-4, traces: [{ id: src, kind: 'v' }, { id: load, kind: 'v' }] });
    },
  },
  {
    name: 'Differential pair', group: 'Transistors',
    desc: 'Amplifies the difference of its two inputs: the heart of an op-amp.',
    build() {
      const b = builder();
      b.c('ac', -2, 2, { amp: 0.02, f: 1000 });
      const q1 = b.c('npn', 4, 0), q2 = b.c('npn', 14, 0, {}, 0, true);
      b.r(5, -5, 10e3, 1); b.r(13, -5, 10e3, 1); b.r(9, 6, 10e3, 1);
      b.c('rail', 9, -7, { v: 12 }); b.c('rail', 9, 8, { v: -12 }, 2);
      b.gnd(-2, 4, 18, 0);
      b.w(-2, 0, 2, 0); b.w(16, 0, 18, 0);
      b.w(5, -7, 9, -7, 13, -7); b.w(5, -3, 5, -2); b.w(13, -3, 13, -2);
      b.w(5, 2, 5, 4, 9, 4, 13, 4, 13, 2);
      return b.done({ dt: 5e-6, speed: 10 }, { timeDiv: 5e-4, traces: [{ id: q1, kind: 'v' }, { id: q2, kind: 'v' }] });
    },
  },
  {
    name: 'Push-pull output stage', group: 'Transistors',
    desc: 'Near zero neither transistor conducts: that gap is crossover distortion.',
    build() {
      const b = builder();
      const src = b.c('ac', 0, 3, { amp: 3, f: 1000 });
      b.c('npn', 9, -2); b.c('pnp', 9, 4, {}, 2, true);
      const load = b.r(17, 3, 100, 1);
      b.c('rail', 10, -4, { v: 9 }); b.c('rail', 10, 6, { v: -9 }, 2);
      b.gnd(0, 5, 17, 5);
      b.w(0, 1, 5, 1); b.w(7, -2, 5, -2, 5, 1, 5, 4, 7, 4);
      b.w(10, 0, 10, 1, 10, 2); b.w(10, 1, 17, 1);
      return b.done({ dt: 2e-6, speed: 25 }, { timeDiv: 2e-4, traces: [{ id: src, kind: 'v' }, { id: load, kind: 'v' }] });
    },
  },
  {
    name: 'CMOS inverter', group: 'Transistors',
    desc: 'Two MOSFETs make a NOT gate. Click the input.',
    build() {
      const b = builder();
      b.c('logicin', 0, 0, { label: 'A' });
      b.c('pmos', 9, -3, {}, 2, true); b.c('nmos', 9, 3);
      b.c('rail', 10, -5, { v: 5 }); b.gnd(10, 5);
      b.c('logicout', 17, 0, { label: 'Y' });
      b.w(2, 0, 5, 0); b.w(7, -3, 5, -3, 5, 0, 5, 3, 7, 3);
      b.w(10, -1, 10, 0, 10, 1); b.w(10, 0, 15, 0);
      return b.done({ dt: 1e-7, speed: 10 });
    },
  },

  /* ---------- op-amps ---------- */
  {
    name: 'Inverting amplifier', group: 'Op-amps',
    desc: 'Op-amp with a gain of −4.7.',
    build() {
      const b = builder();
      const src = b.c('ac', 0, 1, { amp: 1, f: 1000 });
      b.r(4, -1, 1000); b.r(12, -5, 4700); b.c('opamp', 12, 0);
      const load = b.r(20, 2, 10e3, 1);
      b.gnd(0, 3, 9, 3, 20, 4);
      b.w(0, -1, 2, -1); b.w(6, -1, 8, -1, 9, -1);
      b.w(8, -1, 8, -5, 10, -5); b.w(14, -5, 16, -5, 16, 0);
      b.w(15, 0, 16, 0, 20, 0); b.w(9, 1, 9, 3);
      return b.done({ dt: 2e-6, speed: 10 }, { timeDiv: 2e-4, traces: [{ id: src, kind: 'v' }, { id: load, kind: 'v' }] });
    },
  },
  {
    name: 'Gain and bandwidth', group: 'Op-amps',
    desc: 'With a gain of 100, a 1 MHz op-amp is only good to 10 kHz. Try an AC sweep.',
    build() {
      const b = builder();
      const src = b.c('ac', 1, 3, { amp: 0.05, f: 10e3 });
      const u = b.c('opamp', 11, 0); b.r(3, -5, 1000); b.r(11, -5, 99e3);
      b.r(19, 2, 10e3, 1);
      b.gnd(1, 5, 0, -5, 19, 4);
      b.w(0, -5, 1, -5); b.w(1, 1, 8, 1);
      b.w(5, -5, 7, -5, 9, -5); b.w(7, -5, 7, -1, 8, -1);
      b.w(13, -5, 15, -5, 15, 0); b.w(14, 0, 15, 0, 19, 0);
      return b.done({ dt: 5e-7, speed: 10 }, { timeDiv: 2e-5, traces: [{ id: src, kind: 'v' }, { id: u, kind: 'v' }] });
    },
  },
  {
    name: 'Slew rate', group: 'Op-amps',
    desc: 'An output that moves 0.5 V/µs turns a fast square wave into slopes.',
    build() {
      const b = builder();
      const src = b.c('ac', 0, 3, { wave: 'square', amp: 5, f: 20e3 }), u = b.c('opamp', 9, 0);
      b.r(16, 2, 10e3, 1);
      b.gnd(0, 5, 16, 4);
      b.w(0, 1, 6, 1); b.w(6, -1, 5, -1, 5, -4, 13, -4, 13, 0); b.w(12, 0, 13, 0, 16, 0);
      return b.done({ dt: 2e-7, speed: 10 }, { timeDiv: 1e-5, traces: [{ id: src, kind: 'v' }, { id: u, kind: 'v' }] });
    },
  },
  {
    name: 'Integrator', group: 'Op-amps',
    desc: 'Adds up its input over time: a square wave becomes a triangle.',
    build() {
      const b = builder();
      const src = b.c('ac', 0, 1, { wave: 'square', amp: 1, f: 1000 });
      b.r(4, -1, 10e3); b.cap(12, -4, 1e-8); b.r(12, -8, 1e6); const u = b.c('opamp', 12, 0);
      b.gnd(0, 3, 9, 3);
      b.w(0, -1, 2, -1); b.w(6, -1, 8, -1, 9, -1); b.w(9, 1, 9, 3);
      b.w(8, -1, 8, -4, 10, -4); b.w(8, -4, 8, -8, 10, -8); b.w(14, -8, 16, -8, 16, -4); b.w(14, -4, 16, -4, 16, 0); b.w(15, 0, 16, 0);
      return b.done({ dt: 2e-6, speed: 40 }, { timeDiv: 5e-4, traces: [{ id: src, kind: 'v' }, { id: u, kind: 'v' }] });
    },
  },
  {
    name: 'Schmitt trigger', group: 'Op-amps',
    desc: 'Switches at one voltage going up and at another going down.',
    build() {
      const b = builder();
      const src = b.c('ac', 0, 1, { wave: 'triangle', amp: 5, f: 100 }), u = b.c('opamp', 9, 0, { vmax: 10, vmin: -10 });
      b.r(9, 4, 10e3); b.r(5, 6, 4700, 1);
      b.gnd(0, 3, 5, 8);
      b.w(0, -1, 6, -1); b.w(6, 1, 5, 1, 5, 4, 7, 4); b.w(11, 4, 13, 4, 13, 0); b.w(12, 0, 13, 0);
      return b.done({ dt: 1e-5, speed: 20 }, { timeDiv: 2e-3, traces: [{ id: src, kind: 'v' }, { id: u, kind: 'v' }] });
    },
  },

  /* ---------- oscillators ---------- */
  {
    name: '555 oscillator', group: 'Oscillators',
    desc: 'The classic timer chip blinks an LED.',
    build() {
      const b = builder();
      const u = b.c('timer555', 10, 0), c = b.cap(2, 4, 1e-5, 1);
      b.c('rail', 6, -7, { v: 5 }); b.r(2, -5, 1000, 1); b.r(2, 0, 47e3, 1); b.cap(16, 4, 1e-8, 1);
      b.r(20, -2, 330); b.c('led', 24, 0, { color: 'orange' }, 1);
      b.gnd(2, 6, 10, 5, 16, 6, 24, 2);
      b.w(2, -7, 6, -7, 9, -7, 11, -7, 11, -5); b.w(9, -7, 9, -5);
      b.w(2, -3, 2, -2); b.w(2, -3, 5, -3, 5, 2, 6, 2); b.w(2, 2, 4, 2, 4, 0, 6, 0); b.w(4, 0, 4, -2, 6, -2);
      b.w(14, 2, 16, 2); b.w(14, -2, 18, -2); b.w(22, -2, 24, -2);
      return b.done({ dt: 1e-4, speed: 80 }, { timeDiv: 0.2, traces: [{ id: c, kind: 'v' }, { id: u, kind: 'v' }] });
    },
  },
  {
    name: 'Relaxation oscillator', group: 'Oscillators',
    desc: 'A capacitor charges until the op-amp flips, over and over.',
    build() {
      const b = builder();
      const c = b.cap(1, 1, 1e-7, 1), u = b.c('opamp', 9, 0);
      b.r(9, -5, 10e3); b.r(9, 4, 10e3); b.r(5, 6, 10e3, 1);
      b.gnd(1, 3, 5, 8);
      b.w(1, -1, 6, -1); b.w(1, -1, 1, -5, 7, -5); b.w(11, -5, 13, -5, 13, 0);
      b.w(6, 1, 5, 1, 5, 4, 7, 4); b.w(11, 4, 13, 4, 13, 0); b.w(12, 0, 13, 0);
      return b.done({ dt: 5e-6, speed: 20 }, { timeDiv: 5e-4, traces: [{ id: c, kind: 'v' }, { id: u, kind: 'v' }] });
    },
  },
  {
    name: 'Wien bridge oscillator', group: 'Oscillators',
    desc: 'A sine wave grows out of almost nothing, at 1.6 kHz.',
    build() {
      const b = builder();
      const u = b.c('opamp', 12, 0);
      b.r(4, -5, 10e3); b.r(12, -5, 21e3); b.r(8, 5, 10e3); b.cap(14, 5, 1e-8); b.r(4, 8, 10e3, 1); b.cap(-1, 8, 1e-8, 1);
      b.gnd(1, -5, 4, 10, -1, 10);
      b.w(1, -5, 2, -5); b.w(6, -5, 8, -5, 10, -5); b.w(8, -5, 8, -1, 9, -1);
      b.w(14, -5, 18, -5, 18, 0); b.w(15, 0, 18, 0, 18, 5, 16, 5); b.w(10, 5, 12, 5);
      b.w(9, 1, 4, 1, 4, 5, 6, 5); b.w(4, 5, 4, 6); b.w(4, 5, -1, 5, -1, 6);
      return b.done({ dt: 1e-5, speed: 20 }, { timeDiv: 1e-3, traces: [{ id: u, kind: 'v' }] });
    },
  },

  /* ---------- filters ---------- */
  {
    name: 'Sallen–Key low-pass', group: 'Filters',
    desc: 'Passes what is below 1.1 kHz. Try an AC sweep.',
    build() {
      const b = builder();
      b.c('ac', -4, 3, { amp: 1, f: 1000 });
      b.r(1, 1, 10e3); b.r(8, 1, 10e3); b.cap(11, 3, 1e-8, 1); b.cap(9, -5, 2e-8); const u = b.c('opamp', 17, 0);
      b.r(24, 2, 10e3, 1);
      b.gnd(-4, 5, 11, 5, 24, 4);
      b.w(-4, 1, -1, 1); b.w(3, 1, 5, 1, 6, 1); b.w(10, 1, 11, 1, 14, 1);
      b.w(5, 1, 5, -5, 7, -5); b.w(11, -5, 21, -5, 21, -3, 21, 0); b.w(14, -1, 14, -3, 21, -3); b.w(20, 0, 21, 0, 24, 0);
      return b.done({ dt: 5e-6, speed: 10 }, { timeDiv: 5e-4, traces: [{ id: u, kind: 'v' }] });
    },
  },
  {
    name: 'Twin-T notch', group: 'Filters',
    desc: 'Lets everything through but 159 Hz. Try an AC sweep.',
    build() {
      const b = builder();
      b.c('ac', -4, 2, { amp: 1, f: 159 });
      b.r(3, 0, 10e3); b.r(11, 0, 10e3); b.cap(7, 2, 2e-7, 1); b.cap(3, 8, 1e-7); b.cap(11, 8, 1e-7); b.r(7, 10, 5000, 1);
      const load = b.r(18, 2, 1e6, 1);
      b.gnd(-4, 4, 7, 4, 7, 12, 18, 4);
      b.w(-4, 0, 0, 0, 1, 0); b.w(0, 0, 0, 8, 1, 8); b.w(5, 0, 7, 0, 9, 0); b.w(5, 8, 7, 8, 9, 8); b.w(13, 8, 14, 8, 14, 0); b.w(13, 0, 14, 0, 18, 0);
      return b.done({ dt: 2e-5, speed: 15 }, { timeDiv: 5e-3, traces: [{ id: load, kind: 'v' }] });
    },
  },

  /* ---------- logic ---------- */
  {
    name: 'Half adder', group: 'Logic',
    desc: 'XOR + AND add two bits. Click the inputs.',
    build() {
      const b = builder();
      b.c('logicin', 0, 0, { label: 'A' }); b.c('logicin', 0, 2, { label: 'B' });
      b.c('xor', 9, 1); b.c('and', 9, 7);
      b.c('logicout', 15, 1, { label: 'Sum' }); b.c('logicout', 15, 7, { label: 'Carry' });
      b.w(2, 0, 4, 0, 6, 0); b.w(4, 0, 4, 6, 6, 6);
      b.w(2, 2, 3, 2, 6, 2); b.w(3, 2, 3, 8, 6, 8);
      b.w(12, 1, 13, 1); b.w(12, 7, 13, 7);
      b.c('text', -2, -3, { text: 'Half adder — click A and B' });
      return b.done({ dt: 1e-5, speed: 10 });
    },
  },
  {
    name: 'Full adder', group: 'Logic',
    desc: 'Adds two bits and the carry from the digit before.',
    build() {
      const b = builder();
      b.c('logicin', -10, -1, { label: 'A', high: true }); b.c('logicin', -10, 1, { label: 'B', high: true }); b.c('logicin', -10, 4, { label: 'Carry in' });
      b.c('xor', 0, 0); b.c('xor', 12, 1); b.c('and', 12, 6); b.c('and', 0, 11); b.c('or', 21, 8);
      b.c('logicout', 27, 1, { label: 'Sum' }); b.c('logicout', 27, 8, { label: 'Carry' });
      b.w(-8, -1, -5, -1, -3, -1); b.w(-5, -1, -5, 10, -3, 10); b.w(-8, 1, -6, 1, -3, 1); b.w(-6, 1, -6, 12, -3, 12);
      b.w(3, 0, 7, 0, 9, 0); b.w(7, 0, 7, 5, 9, 5); b.w(-8, 4, 6, 4, 6, 2, 9, 2); b.w(6, 4, 6, 7, 9, 7);
      b.w(15, 1, 25, 1); b.w(15, 6, 16, 6, 16, 7, 18, 7); b.w(3, 11, 16, 11, 16, 9, 18, 9); b.w(24, 8, 25, 8);
      return b.done({ dt: 1e-5, speed: 10 });
    },
  },
  {
    name: 'SR latch from NAND gates', group: 'Logic',
    desc: 'Two NAND gates remember which input was last at 0.',
    build() {
      const b = builder();
      b.c('logicin', -9, -1, { label: 'S', high: true }); b.c('logicin', -9, 7, { label: 'R', high: true });
      b.c('nand', 0, 0); b.c('nand', 0, 6);
      b.c('logicout', 9, 0, { label: 'Q' }); b.c('logicout', 9, 6, { label: 'Q̅' });
      b.w(-7, -1, -3, -1); b.w(-7, 7, -3, 7);
      b.w(3, 0, 5, 0, 7, 0); b.w(5, 0, 5, 2, -4, 2, -4, 5, -3, 5); b.w(3, 6, 5, 6, 7, 6); b.w(5, 6, 5, 4, -5, 4, -5, 1, -3, 1);
      return b.done({ dt: 1e-5, speed: 10 });
    },
  },
  {
    name: 'Counter with display', group: 'Logic',
    desc: 'Counts from 0 to 9 on a 7-segment display.',
    build() {
      const b = builder();
      b.c('clock', -8, 3, { f: 2 }); b.c('counter', 0, 0, { bits: 4, max: 9 }); b.c('splitter', 6, -3, { bits: 4, fan: 4 });
      b.c('bcd7', 16, 1); b.c('seg7', 26, 2); b.r(26, 10, 100, 1); b.gnd(26, 12);
      b.w(-6, 3, -4, 3); b.w(4, -3, 6, -3);
      b.w(8, -2, 13, -2); b.w(8, -1, 11, -1, 11, 0, 13, 0); b.w(8, 0, 10, 0, 10, 2, 13, 2); b.w(8, 1, 9, 1, 9, 4, 13, 4);
      for (let k = 0; k < 7; k++) b.w(19, k - 2, 22, k - 2);
      return b.done({ dt: 1e-4, speed: 80 });
    },
  },
  {
    name: 'Delay timers', group: 'Logic',
    desc: 'On delay, off delay and both, on one input. Click it.',
    build() {
      const b = builder(), out = [];
      b.c('logicin', 0, 6, { label: 'IN' });
      ['on delay', 'off delay', 'on-off delay'].forEach((mode, k) => {
        const y = 6 * k;
        b.c('delaytimer', 10, y, { mode, ton: 1, toff: 1 });
        b.c('logicout', 17, y);
        b.w(4, y, 7, y); out.push(b.w(13, y, 15, y));
      });
      const inp = b.w(2, 6, 4, 6); b.w(4, 0, 4, 6, 4, 12);
      return b.done({ dt: 1e-3, speed: 16 }, { timeDiv: 0.5, split: true, traces: [inp, ...out].map((id) => ({ id, kind: 'v' })) });
    },
  },
  {
    name: 'Staircase light', group: 'Logic',
    desc: 'Press the button: the lamp goes out by itself 3 seconds later.',
    build() {
      const b = builder();
      b.c('rail', -3, 0, { v: 5 }); b.c('button', 0, 0); b.r(5, 2, 10e3, 1);
      b.c('delaytimer', 12, 0, { mode: 'off delay', toff: 3 }); b.c('nmos', 20, 0, { k: 2 });
      b.c('lamp', 21, -5, {}, 1); b.c('rail', 21, -7, { v: 12 });
      b.gnd(5, 4, 21, 2);
      b.w(-3, 0, -2, 0); b.w(2, 0, 5, 0, 9, 0); b.w(15, 0, 18, 0); b.w(21, -3, 21, -2);
      return b.done({ dt: 1e-3, speed: 16 });
    },
  },

  /* ---------- one for each simulation type ---------- (analysis: what is set in the menu beside the play button; a part is told by its name) */
  {
    name: 'Music through effects', group: 'Sound',
    desc: 'Music through a high-pass, an overdrive, a bit crusher and a low-pass, all played live. Turn your sound on, then the knobs: scroll over them. A slower computer may stutter.',
    sound: 'evening-loop.mp3',
    build() {
      const b = builder(), audio = { gbw: 10e6, sr: 13e6 }, pins = (...a) => Object.fromEntries(Object.entries(pinsOf(...a)).map(([n, q]) => [n.replace(/ \[.*/, ''), q])), bus = (x, y, n, rot = 0) => b.net(n, x, y, rot), note = (x, y, text, size = 0.9) => b.c('text', x, y, { text, size });
      // the player, and a high-pass (Sallen–Key) around 2.5 V, the middle of what the converters take
      b.c('soundfile', 0, 3, { sound: 'x-evening-loop-1', file: 'evening-loop.mp3', amp: 1.1, start: 0.15, stop: 80.15 }); b.gnd(0, 5); const src = b.w(0, 1, 3, 1);
      b.cap(5, 1, 10e-9); b.w(7, 1, 9, 1, 11, 1); b.cap(13, 1, 10e-9); b.w(15, 1, 17, 1, 20, 1); b.c('opamp', 23, 0, audio);
      b.w(9, 1, 9, -8, 10, -8); b.r(12, -8, 10e3); b.w(14, -8, 15, -8); b.c('dualpot', 20, -8, { r: 820e3, pos: 0, taper: 'antilog' }); b.w(15, -8, 15, -10, 17, -10); b.w(21, -8, 21, -10, 23, -10);
      b.w(19, -8, 19, -4, 28, -4, 28, 0); b.w(17, 1, 17, -1); b.r(17, -3, 10e3, 1); b.w(17, -5, 21, -5, 21, -8); b.w(25, -8, 27, -8); bus(27, -8, 'BIAS');
      b.w(26, 0, 28, 0); b.w(20, -1, 18, -1, 18, 5, 21, 5); b.r(23, 5, 5860); b.w(25, 5, 28, 5, 28, 0); b.r(18, 7, 10e3, 1); bus(18, 9, 'BIAS', 1);
      // the overdrive: up to 11 times as loud, then no further than an LED lets it
      b.w(28, 0, 34, 0); b.c('opamp', 37, -1, audio); b.w(34, -2, 32, -2, 32, -7, 35, -7); b.c('pot', 37, -7, { r: 10e3, pos: 0, taper: 'log' }); b.w(37, -9, 39, -9, 39, -7, 42, -7, 42, -1);
      b.w(32, -2, 32, 3); b.r(32, 5, 1000, 1); b.cap(32, 9, 470e-9, 1); b.gnd(32, 11); b.w(40, -1, 42, -1, 44, -1); b.r(46, -1, 3300);
      b.w(48, -1, 51, -1, 55, -1, 59, -1); b.w(51, -1, 51, 0); b.w(55, -1, 55, 0); b.c('led', 51, 2, { color: 'red' }, 1); b.c('led', 55, 2, { color: 'red' }, 3); b.w(51, 4, 53, 4, 55, 4); bus(53, 4, 'BIAS', 1); bus(59, -1, 'DRIVEN');
      b.c('rail', 59, 6, { v: 2.5 }); b.w(59, 6, 59, 8, 61, 8); bus(61, 8, 'BIAS');
      // the bit crusher: the lowest bits masked away
      b.c('adc', 8, 26, { bits: 16 }); bus(4, 23, 'DRIVEN', 2); b.c('rail', -2, 25, { v: 5 }); b.w(-2, 25, 4, 25); b.w(4, 27, 2, 27, 2, 29); b.gnd(2, 29);
      b.c('and', 24, 26, { bits: 16 }); b.w(12, 25, 21, 25); b.c('const', 6, 35, { bits: 16, value: 65535 }); b.c('shifter', 13, 36, { bits: 16 }); b.w(8, 35, 10, 35); b.w(16, 35, 18, 35, 18, 27, 21, 27);
      b.c('slider', 4, 40, { bits: 4, value: 0 }); b.w(8, 40, 9, 40, 9, 37, 10, 37);
      // the sample rate crusher: a new sample is let through only every so many steps, and held in between
      b.c('mux', 44, 25, { bits: 16 }); b.w(27, 26, 41, 26); b.w(47, 25, 49, 25, 56, 25); b.w(49, 25, 49, 21, 39, 21, 39, 24, 41, 24);
      b.c('counter', 38, 41, { bits: 5, dir: 'down', edge: 'both edges' }); b.w(42, 44, 44, 44, 44, 28); b.w(44, 44, 44, 51, 32, 51, 32, 40, 34, 40); b.w(38, 47, 38, 48); b.gnd(38, 48);
      b.c('slider', 26, 38, { bits: 5, value: 0 }); b.w(30, 38, 34, 38); b.c('ac', 28, 48, { wave: 'square', amp: 2.5, offset: 2.5, f: 24000, phase: 90 }); b.w(34, 44, 28, 44, 28, 46); b.gnd(28, 50);
      b.c('dac', 60, 27, { bits: 16 }); b.c('rail', 54, 31, { v: 5 }, 2); b.w(54, 31, 54, 27, 56, 27); b.w(56, 29, 56, 31); b.gnd(56, 31);
      // a low-pass (Sallen–Key), and the speaker
      b.w(64, 27, 66, 27); b.r(68, 27, 3900); b.w(70, 27, 72, 27); b.c('dualpot', 77, 27, { r: 640e3, pos: 1, taper: 'antilog' }); b.w(72, 27, 72, 25, 74, 25); b.w(76, 27, 77, 27, 78, 27); b.w(78, 27, 78, 25, 80, 25); b.w(82, 27, 84, 27); b.r(86, 27, 3900);
      b.w(88, 27, 91, 27, 94, 27); b.c('opamp', 97, 26, audio); b.w(91, 27, 91, 29); b.cap(91, 31, 750e-12, 1); b.gnd(91, 33); b.w(94, 25, 93, 25, 93, 22, 102, 22, 102, 26);
      b.w(77, 27, 77, 20, 84, 20); b.cap(86, 20, 1.5e-9); b.w(88, 20, 102, 20, 102, 22); b.w(100, 26, 102, 26); const out = b.w(102, 26, 106, 26, 106, 28); b.c('speaker', 106, 30, { r: 1000, vfs: 2.2, vol: 0.5 }, 1); b.gnd(106, 32);
      note(-2, -15, '1. High-pass: turn it up, and the bass goes', 1.1); note(31, -15, '2. Overdrive: the LEDs light where they cut the wave', 1.1); note(-2, 17, '3. Bit crusher: 16 bits, less those the slider takes away', 1.1); note(33, 17, '4. Sample rate: every sample held for longer', 1.1); note(64, 17, '5. Low-pass: turn it down, and the treble goes', 1.1);
      note(0, 43, 'Bits ignored: 0 to 15'); note(22, 41, '48 kHz / (value + 1)');
      return b.done({ dt: 1 / 48000, speed: 800, rate: 1, fixed: true }, { timeDiv: 2e-3, split: true, traces: [{ id: src, kind: 'v' }, { id: out, kind: 'v' }] });
    },
  },
  {
    name: 'Analog synthesizer', group: 'Sound',
    desc: 'Two oscillators, a filter with resonance, two envelopes and an LFO that can move all of it. With sync on, oscillator 2 starts anew with each cycle of oscillator 1: Detune then changes its tone, not its pitch. Turn your sound on, drag the knobs, play the keys; SEQ opens the sequencer.',
    build() {
      const b = builder(), net = (n, x, y, rot = 0) => b.net(n, x, y, rot), [VOLT, BOTH, PART, EITHER, SWITCH] = KNOBS;
      // ---- the front panel ----
      const frame = (x, y, w, h, label) => b.c('frame', x, y, { w, h, label });
      frame(0, 0, 26, 26, 'LFO'); frame(28, 0, 26, 26, 'Oscillators'); frame(56, 0, 14, 26, 'Filter'); frame(72, 0, 26, 12, 'Filter envelope'); frame(72, 14, 26, 12, 'Volume envelope'); frame(100, 0, 8, 26, 'Amplifier');
      /** A knob and what its pins are called. */
      const knob = (x, y, label, kind, pos, out, from, marks) => { b.c('knob', x, y, { label, kind, pos, ...(marks && { n: marks.split(' ').length, ...Object.fromEntries(marks.split(' ').map((m, i) => ['m' + (i + 1), m])) }) }); if (from) { net(from, x - 1, y + 3, 1); net(out, x + 1, y + 3, 1); } else net(out, x, y + 3, 1); };
      const [T, U] = [6, 19], WAVES = 'SAW SQR TRI SIN';
      knob(4, T, 'Rate', BOTH, 0.4, 'RATE'); knob(10, T, 'Waveform', SWITCH, 1, 'WAVE3', '', WAVES); knob(16, T, 'Pitch 1', PART, 0.01, 'VIB1', 'LFO'); knob(22, T, 'Pitch 2', PART, 0.01, 'VIB2', 'LFO');
      knob(4, U, 'Pulse width', PART, 0.3, 'PWM', 'LFO'); knob(10, U, 'Cut-off', PART, 0.2, 'SWEEP', 'LFO'); knob(16, U, 'Resonance', PART, 0, 'WAH', 'LFO'); knob(22, U, 'Volume', PART, 0, 'TREM', 'LFO');
      knob(32, T, 'Wave 1', SWITCH, 0, 'WAVE1', '', WAVES); knob(38, T, 'Pulse width', VOLT, 0.8, 'WIDTH'); knob(44, T, 'Level 1', PART, 0.8, 'LVL1', 'OSC1');
      knob(32, U, 'Wave 2', SWITCH, 1 / 3, 'WAVE2', '', WAVES); knob(38, U, 'Detune', BOTH, 0.79, 'DET'); knob(44, U, 'Level 2', PART, 0.6, 'LVL2', 'OSC2');
      b.c('text', 48, T, { text: 'Sync 2 to 1', size: 0.75 }); net('SYNC1', 50, 11, 3); b.w(50, 11, 50, 12); b.c('switch', 50, 14, { closed: true }, 3); net('SYNC2', 50, 16, 1);
      knob(60, T, 'Cut-off', BOTH, 0.42, 'CUT'); knob(66, T, 'Resonance', VOLT, 0.55, 'RES'); knob(60, U, 'Envelope', EITHER, 0.8, 'SHAPE', 'ENV'); knob(66, U, 'Mode', SWITCH, 0, 'MODE', '', 'LP BP HP');
      [[T, 'F', [0.1, 0.55, 0.2, 0.45]], [U, 'V', [0.05, 0.5, 0.8, 0.35]]].forEach(([y, n, at]) => ['Attack', 'Decay', 'Sustain', 'Release'].forEach((t, k) => knob(76 + 6 * k, y, t, VOLT, at[k], n + '·' + t[0])));
      knob(104, T, 'Volume', PART, 0.7, 'VOL', 'VCF'); knob(104, U, 'Envelope', SWITCH, 1, 'INV', '', 'INV NORM');
      b.c('keyboard', 66, 35, { octs: 5, oct: 1, play: true, bpm: 108, song: 'A2 . A3 A2 . C3 . A2 E3 . D3 _ C3 . G2 B2 F2 . F3 F2 . A2 . C3 G2 . G3 _ E3 D3 B2 G2' }); b.w(75, 34, 77, 34); net('CV', 77, 34); b.w(75, 36, 77, 36); net('GATE', 77, 36);
      // ---- what is behind it ----
      const X = 118, Y = X + 30, Z = Y + 34, note = (x, y, text) => b.c('text', x, y, { text, size: 1.1 });
      /** Voltages added up, each through a resistor: rows of [name, y, ohms]; they come together at x + d, and go on to a pin at (to, at). */
      const sum = (x, d, to, at, rows) => { const ys = [...rows.map((r) => r[1]), at].sort((p, q) => p - q); for (const [n, y, r] of rows) { net(n, x, y, 2); b.r(x + 2, y, r); b.w(x + 4, y, x + d, y); } ys.slice(1).forEach((y, i) => { if (y !== ys[i]) b.w(x + d, ys[i], x + d, y); }); b.w(x + d, at, to, at); };
      note(X - 3, -1, 'Oscillators');
      const vco = (y, rows, wave, out, more) => { b.c('vco', X + 14, y, more); sum(X, 5, X + 10, y - 2, rows); net(wave, X + 10, y + 2, 2); b.w(X + 18, y + 4, X + 20, y + 4); net(out, X + 20, y + 4); };
      vco(7, [['VIB1', 2, 500e3], ['CV', 5, 100e3]], 'WAVE1', 'OSC1', {}); net('PW', X + 10, 7, 2);
      vco(25, [['VIB2', 20, 500e3], ['CV', 23, 100e3], ['DET', 26, 500e3]], 'WAVE2', 'OSC2', {}); net('PW', X + 10, 25, 2);
      b.w(X + 14, 14, X + 14, 15, X + 18, 15); net('SYNC1', X + 18, 15); b.w(X + 14, 18, X + 14, 17, X + 18, 17); net('SYNC2', X + 18, 17);
      vco(40, [['RATE', 38, 100e3]], 'WAVE3', 'LFO', { f: 1.5, sync: false });
      sum(Y, 5, Y + 7, 3, [['WIDTH', 3, 47e3], ['PWM', 6, 47e3]]); net('PW', Y + 7, 3);
      note(Y - 3, 9.5, 'Filter');
      b.c('vcf', Y + 14, 22, { f: 700 }); sum(Y, 5, Y + 10, 19, [['LVL1', 13, 220e3], ['LVL2', 16, 220e3]]); sum(Y, 6, Y + 10, 21, [['CUT', 21, 100e3], ['SHAPE', 24, 100e3], ['SWEEP', 27, 200e3]]); sum(Y, 7, Y + 10, 23, [['RES', 30, 10e3], ['WAH', 33, 47e3]]);
      b.w(Y + 10, 25, Y + 9, 25, Y + 9, 27); net('MODE', Y + 9, 27, 1); b.w(Y + 18, 25, Y + 20, 25); net('VCF', Y + 20, 25);
      note(Z - 3, -1, 'Envelopes');
      [[8, 'F', 'ENV'], [22, 'V', 'AMP']].forEach(([y, n, out]) => { b.c('envgen', Z + 7, y); net('GATE', Z + 2, y - 4, 2); ['A', 'D', 'S', 'R'].forEach((k, i) => net(n + '·' + k, Z + 2, y - 2 + 2 * i, 2)); b.w(Z + 12, y - 2, Z + 14, y - 2); net(out, Z + 14, y - 2); if (n === 'V') net('INV', Z + 7, y + 7, 1); });
      note(Y + 18, 31.5, 'Amplifier');
      const V = Y + 20; net('VOL', V, 36, 2); b.r(V + 2, 36, 30e3); b.w(V + 4, 36, V + 5, 36); b.c('vca', V + 8, 36, { max: 0 }); b.w(V + 11, 36, V + 13, 36, V + 14, 36); b.c('opamp', V + 17, 37, { gbw: 10e6, sr: 13e6 }); b.gnd(V + 14, 38);
      b.w(V + 13, 36, V + 13, 33, V + 15, 33); b.r(V + 17, 33, 30e3); b.w(V + 19, 33, V + 22, 33, V + 22, 37); b.w(V + 20, 37, V + 22, 37); const out = b.w(V + 22, 37, V + 26, 37, V + 26, 38); b.c('speaker', V + 26, 40, { r: 1000, vfs: 2.5, vol: 0.5 }, 1); b.gnd(V + 26, 42);
      b.w(V + 8, 39, V + 8, 41); b.w(V + 3, 41, V + 8, 41, V + 13, 41); [['AMP', 3, 16e3], ['TREM', 8, 100e3], ['', 13, 33e3]].forEach(([n, x, r]) => { b.r(V + x, 43, r, 1); if (n) net(n, V + x, 45, 1); else b.gnd(V + x, 45); });
      return b.done({ dt: 1 / 48000, speed: 800, rate: 1, fixed: true }, { timeDiv: 5e-3, traces: [{ id: out, kind: 'v' }] });
    },
  },
  {
    name: 'Two tones beating', group: 'Simulation types',
    desc: 'Time domain: 1 kHz and 1.1 kHz in series grow and fade together, a hundred times a second.',
    analysis: { mode: 'tran' },
    build() {
      const b = builder();
      const one = b.c('ac', 0, 0, { amp: 1, f: 1000 }); b.c('ac', 0, -4, { amp: 1, f: 1100 }); const r = b.r(7, -2, 1000, 1);
      b.w(0, -6, 7, -6, 7, -4); b.w(7, 0, 7, 2, 0, 2); b.gnd(0, 2);
      return b.done({ dt: 5e-6, speed: 10 }, { timeDiv: 2e-3, split: true, traces: [{ id: one, kind: 'v' }, { id: r, kind: 'v' }] });
    },
  },
  {
    name: 'Bias point', group: 'Simulation types',
    desc: 'DC operating point: where a transistor amplifier rests without a signal. Every voltage and current is on the circuit.',
    analysis: { mode: 'op' },
    build() {
      const b = builder();
      b.r(4, -6, 47e3, 1); b.r(4, 2, 10e3, 1); b.c('npn', 9, 0); b.r(10, -6, 2200, 1); b.r(10, 4, 470, 1); b.c('rail', 7, -8, { v: 12 }); b.gnd(4, 4, 10, 6);
      b.w(4, -4, 4, 0); b.w(4, 0, 7, 0); b.w(4, -8, 7, -8, 10, -8); b.w(10, -4, 10, -2);
      return b.done({ dt: 1e-5, speed: 20 });
    },
  },
  {
    name: 'Phasors of a series circuit', group: 'Simulation types',
    desc: 'AC phasors: amplitude and angle at one frequency. At 1.59 kHz the coil and the capacitor cancel out: try it in the bar.',
    analysis: { mode: 'phasor', f: 1000, phChain: true },
    build() {
      const b = builder();
      b.c('ac', 0, 0, { amp: 5, f: 1000 }); b.r(9, -7, 100); b.c('inductor', 21, -7, { l: 10e-3 }); b.cap(34, 0, 1e-6, 1); b.gnd(0, 6);
      b.w(0, -2, 0, -7, 7, -7); b.w(11, -7, 19, -7); b.w(23, -7, 34, -7, 34, -2); b.w(34, 2, 34, 6, 0, 6, 0, 2);
      return b.done({ dt: 5e-6, speed: 10 });
    },
  },
  {
    name: 'Zener curve', group: 'Simulation types',
    desc: 'DC sweep: the source goes from −3 to 12 V, and the Zener diode holds the output at 5.1 V.',
    analysis: { mode: 'dc', dcSrc: 'V1', dcStart: -3, dcStop: 12, dcN: 201 },
    build() {
      const b = builder();
      b.c('dc', 0, 0, { v: 9 }); const r = b.r(4, -4, 220); b.c('zener', 9, 0, { vz: 5.1 }, 3); b.gnd(0, 4);
      b.w(0, -2, 0, -4, 2, -4); const out = b.w(6, -4, 9, -4, 9, -2); b.w(9, 2, 9, 4, 0, 4, 0, 2);
      return b.done({ dt: 1e-5, speed: 20 }, { timeDiv: 1e-3, traces: [{ id: out, kind: 'v' }, { id: r, kind: 'i' }] });
    },
  },
  {
    name: 'Band-pass curve', group: 'Simulation types',
    desc: 'AC sweep: a Bode plot of a series coil and capacitor, which let only what is near 1 kHz through.',
    analysis: { mode: 'ac', acF0: 20, acF1: 50e3, acPpd: 50 },
    build() {
      const b = builder();
      b.c('ac', 0, 0, { amp: 1, f: 1000 }); b.c('inductor', 4, -4, { l: 0.1 }); b.cap(10, -4, 253e-9); const r = b.r(15, 0, 220, 1); b.gnd(0, 4);
      b.w(0, -2, 0, -4, 2, -4); b.w(6, -4, 8, -4); b.w(12, -4, 15, -4, 15, -2); b.w(15, 2, 15, 4, 0, 4, 0, 2);
      return b.done({ dt: 5e-6, speed: 10 }, { timeDiv: 5e-4, traces: [{ id: r, kind: 'v' }] });
    },
  },
  {
    name: 'Damping, step by step', group: 'Simulation types',
    desc: 'Parameter sweep: the same step with R1 from 20 to 400 Ω, from ringing to creeping.',
    analysis: { mode: 'step', manyOf: 'tran', tranT: 2e-3, stepId: 'R1', stepKey: 'r', stepA: 20, stepB: 400, stepN: 5, stepLog: true },
    build() {
      const b = builder();
      b.c('ac', 0, 0, { wave: 'square', amp: 2.5, offset: 2.5, f: 250 }); b.r(4, -4, 100); b.c('inductor', 10, -4, { l: 10e-3 }); const c = b.cap(15, 0, 1e-6, 1); b.gnd(0, 4);
      b.w(0, -2, 0, -4, 2, -4); b.w(6, -4, 8, -4); b.w(12, -4, 15, -4, 15, -2); b.w(15, 2, 15, 4, 0, 4, 0, 2);
      return b.done({ dt: 2e-6, speed: 10 }, { timeDiv: 5e-4, traces: [{ id: c, kind: 'v' }] });
    },
  },
  {
    name: 'Two hundred filters', group: 'Simulation types',
    desc: 'Monte Carlo: how far the cut-off of a low-pass is off with 5% resistors and 10% capacitors, and how many stay from 1.5 to 1.7 kHz.',
    analysis: { mode: 'mc', manyOf: 'ac', acF0: 100, acF1: 20e3, acPpd: 50, mcN: 200, mcBell: true, mcFig: 'f3', mcLim: { 'f3:Hz': { lo: 1500, hi: 1700 } } },
    build() {
      const b = builder();
      b.c('ac', 0, 0, { amp: 1, f: 1000 }); b.r(4, -4, 1000); const c = b.cap(10, 0, 100e-9, 1); b.gnd(0, 4);
      b.w(0, -2, 0, -4, 2, -4); b.w(6, -4, 10, -4, 10, -2); b.w(10, 2, 10, 4, 0, 4, 0, 2);
      return b.done({ dt: 5e-6, speed: 10, mc: { kinds: { r: 5, c: 10 } } }, { timeDiv: 5e-4, traces: [{ id: c, kind: 'v' }] });
    },
  },

  /* ---------- a student lab on insulators ---------- (materials as measured there) */
  {
    name: 'Insulation resistance', group: 'Lab exercises: insulators',
    desc: '500 V on glass and on polyester for ten minutes. Read the currents after 1 and 10 minutes: their ratio is the polarization index.',
    build() {
      const b = builder();
      b.c('dc', 0, 0, { v: 500 }); b.c('switch', 5, -6, { closed: true }); const g = b.c('insulator', 14, -6, { mat: 'glass', d: 2.85 }); b.c('ammeter', 21, -6); const p = b.c('insulator', 14, -1, { mat: 'pet', d: 1.45 }); b.c('ammeter', 21, -1); b.gnd(0, 6);
      b.w(0, -2, 0, -6, 3, -6); b.w(7, -6, 9, -6, 12, -6); b.w(9, -6, 9, -1, 12, -1); b.w(16, -6, 19, -6); b.w(16, -1, 19, -1); b.w(23, -6, 26, -6, 26, -1); b.w(23, -1, 26, -1, 26, 6, 0, 6); b.w(0, 6, 0, 2);
      b.c('text', 0, 9, { text: 'R = U / I, and ρ = R · A / d with A = 42.43 cm².\nAt first the plates charge: clear the oscilloscope after a second. Then the current falls for minutes.', size: 0.9 });
      return b.done({ dt: 0.02, speed: 8, rate: 10 }, { timeDiv: 60, split: true, traces: [{ id: g, kind: 'i' }, { id: p, kind: 'i' }] });
    },
  },
  {
    name: 'Surface resistance', group: 'Lab exercises: insulators',
    desc: 'A comb of tracks is many squares in parallel: what is measured, times their number, is the resistance of one square.',
    build() {
      const b = builder();
      [['pi', 630, 0], ['fr4', 130, 6]].forEach(([mat, sq, y]) => { b.c('dc', 0, y, { v: 100 }); const s = b.c('insulator', 6, y - 2, { mat, how: 'comb', sq }); b.c('ammeter', 13, y - 2); b.gnd(0, y + 2); b.w(0, y - 2, 4, y - 2); b.w(8, y - 2, 11, y - 2); b.w(15, y - 2, 17, y - 2, 17, y + 2, 0, y + 2); void s; });
      b.c('text', 20, 0, { text: 'R□ = (U / I) · d/l\nd/l: 630 and 130 squares', size: 0.9 });
      return b.done({ dt: 1e-4, speed: 10 });
    },
  },
  {
    name: 'Permittivity and loss factor', group: 'Lab exercises: insulators',
    desc: 'Phasors at 100 kHz: the same head with a sample in it and with air. The ratio of the currents, less the head’s own capacitance, is the permittivity.',
    analysis: { mode: 'phasor', f: 100e3 },
    build() {
      const b = builder();
      b.c('ac', 0, 0, { amp: 1, f: 100e3 }); b.gnd(0, 16);
      b.c('insulator', 16, -8, { mat: 'fr4', d: 1 }); b.cap(16, -1, 21.5e-12); b.c('ammeter', 28, -8); b.cap(16, 6, 37.6e-12); b.cap(16, 13, 21.5e-12); b.c('ammeter', 28, 6);
      b.w(0, -2, 0, -8, 8, -8, 14, -8); b.w(8, -8, 8, -1, 14, -1); b.w(8, -1, 8, 6, 14, 6); b.w(8, 6, 8, 13, 14, 13); b.w(18, -8, 24, -8, 26, -8); b.w(18, -1, 24, -1, 24, -8); b.w(18, 6, 24, 6, 26, 6); b.w(18, 13, 24, 13, 24, 6); b.w(30, -8, 34, -8, 34, 6); b.w(30, 6, 34, 6, 34, 16, 0, 16); b.w(0, 16, 0, 2);
      b.c('text', 0, 20, { text: 'Above: a circuit board of 1 mm. Below: air of 1 mm, 37.6 pF. The head itself adds 21.5 pF to both.\nC = I / (2π f U), εr = (C − Chead) / Cair. tan δ: how far the angle is from 90°.', size: 0.9 });
      return b.done({ dt: 1e-7, speed: 10 });
    },
  },
  {
    name: 'Ceramic capacitors by frequency', group: 'Lab exercises: insulators',
    desc: 'AC sweep from 100 Hz to 5 MHz against a perfect capacitor: type I stays, type II loses some capacitance in every decade.',
    analysis: { mode: 'ac', acF0: 100, acF1: 5e6, acPpd: 20 },
    build() {
      const b = builder(), out = [];
      b.c('ac', 0, 0, { amp: 1, f: 1e5 }); b.gnd(0, 4);
      [['cer1', 0.2, 0.5, 30e-12, 12], ['cer2', 0.1, 0.5, 354e-12, 20]].forEach(([mat, area, d, c, x]) => { b.c('insulator', x, -3, { mat, area, d }, 1); b.cap(x, 2, c, 1); out.push(b.w(x, -1, x, 0)); b.r(x + 3, 2, 1e9, 1); b.w(x, 0, x + 3, 0); });
      b.w(0, -2, 0, -6, 12, -6, 12, -5); b.w(12, -6, 20, -6, 20, -5); b.w(12, 4, 15, 4, 20, 4, 23, 4); b.w(0, 4, 12, 4); b.w(0, 4, 0, 2);
      b.c('text', 0, 7, { text: 'Each sample stands over a perfect capacitor of about its size: −6 dB where they are alike.\nFalling: less capacitance. The angle: losses.', size: 0.9 });
      return b.done({ dt: 1e-7, speed: 10 }, { timeDiv: 1e-5, traces: out.map((id) => ({ id, kind: 'v' })) });
    },
  },

  /* ---------- Arduino ---------- */
  {
    name: 'Blink', group: 'Arduino',
    desc: 'The first program of every Arduino. Double-tap the board to change it.',
    build() {
      const b = builder();
      b.c('uno', 0, 0, sketch('Blink', ['blink.ino', `// Double-tap the board to open this window.
// Change the numbers, then press Upload.

const int led = 13;

void setup() {
  pinMode(led, OUTPUT);
}

void loop() {
  digitalWrite(led, HIGH);   // light on
  delay(700);                // wait 700 ms
  digitalWrite(led, LOW);    // light off
  delay(300);
}
`]));
      b.r(13, -5, 330); b.c('led', 17, -3, { color: 'red' }, 1); b.gnd(17, -1);
      b.w(9, -5, 11, -5); b.w(15, -5, 17, -5);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Button and LED', group: 'Arduino',
    desc: 'Each press switches the LED. The serial monitor counts them.',
    build() {
      const b = builder();
      b.c('uno', 0, 0, sketch('Button and LED', ['button.ino', `const int led = 13;
const int button = 2;       // to ground: pressed reads LOW

bool on = false;
int presses = 0;
int before = HIGH;

void setup() {
  pinMode(led, OUTPUT);
  pinMode(button, INPUT_PULLUP);
  Serial.begin(9600);
  Serial.println("Press the button");
}

void loop() {
  int now = digitalRead(button);
  if (now == LOW && before == HIGH) {
    on = !on;
    presses++;
    digitalWrite(led, on);
    Serial.print("Press ");
    Serial.println(presses);
    delay(20);              // let the contacts settle
  }
  before = now;
}
`]));
      b.r(13, -5, 330); b.c('led', 17, -3, { color: 'green' }, 1); b.gnd(17, -1);
      b.c('button', 13, 7); b.gnd(17, 7);
      b.w(9, -5, 11, -5); b.w(15, -5, 17, -5); b.w(9, 7, 11, 7); b.w(15, 7, 17, 7);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Dimmer', group: 'Arduino',
    desc: 'analogRead and analogWrite: the knob sets the brightness by PWM.',
    build() {
      const b = builder();
      b.c('uno', 0, 0, sketch('Dimmer', ['dimmer.ino', `const int knob = A0;
const int led = 9;          // a pin marked ~ can do PWM

void setup() {
  pinMode(led, OUTPUT);
}

void loop() {
  int turned = analogRead(knob);               // 0 to 1023
  analogWrite(led, map(turned, 0, 1023, 0, 255));
  delay(10);
}
`]));
      b.c('pot', -14, 4, { r: 10000, pos: 0.6 }, 1, true); b.gnd(-14, 6);
      const r = b.r(13, -1, 330); b.c('led', 17, 1, { color: 'blue', vf: 3 }, 1); b.gnd(17, 3);
      b.w(-14, 2, -14, -1, -9, -1); b.w(-12, 4, -9, 4); const out = b.w(9, -1, 11, -1); b.w(15, -1, 17, -1); void r;
      return b.done(REAL_TIME, { timeDiv: 1e-3, traces: [{ id: out, kind: 'v' }] });
    },
  },
  {
    name: 'Servo and knob', group: 'Arduino',
    desc: 'The servo follows the potentiometer, with the Servo library.',
    build() {
      const b = builder();
      b.c('uno', 0, 0, sketch('Servo and knob', ['servo.ino', `#include <Servo.h>

Servo arm;

void setup() {
  arm.attach(9);
}

void loop() {
  int turned = analogRead(A0);                 // 0 to 1023
  arm.write(map(turned, 0, 1023, 0, 180));     // 0 to 180 degrees
  delay(15);
}
`]));
      b.c('pot', -14, 4, { r: 10000, pos: 0.7 }, 1, true); b.gnd(-14, 6);
      b.c('servo', 18, 0); b.net('5V', 13, 0, 2); b.net('5V', -14, -1, 2); b.gnd(13, 1);
      b.w(-14, 2, -14, -1, -9, -1); b.w(-12, 4, -9, 4); b.w(9, -1, 13, -1);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Distance meter', group: 'Arduino',
    desc: 'An ultrasonic sensor and an LCD. Select the sensor to move the obstacle.',
    build() {
      const b = builder();
      b.c('uno', 0, 0, sketch('Distance meter', ['distance.ino', `#include <LiquidCrystal_I2C.h>

const int trig = 7;
const int echo = 6;
LiquidCrystal_I2C lcd(0x27, 16, 2);

void setup() {
  pinMode(trig, OUTPUT);
  pinMode(echo, INPUT);
  lcd.init();
  lcd.backlight();
  lcd.print("Distance:");
}

float measure() {
  digitalWrite(trig, HIGH);                    // a 10 us pulse: go
  delayMicroseconds(10);
  digitalWrite(trig, LOW);
  long us = pulseIn(echo, HIGH, 30000);        // how long the echo took
  return us / 58.0;                            // there and back: 58 us a cm
}

void loop() {
  float cm = measure();
  lcd.setCursor(0, 1);
  if (cm > 0) {
    lcd.print(cm, 1);
    lcd.print(" cm      ");
  } else {
    lcd.print("nothing there ");
  }
  delay(200);
}
`]));
      b.c('ultrasonic', 18, -6, { dist: 42 }); b.net('5V', 15, -2, 2); b.gnd(21, -2);
      b.c('lcd', 22, 14, { wiring: 'I²C (4 wires)' }); b.c('ground', 11, 13, {}, 1); b.net('5V', 8, 14, 2); b.net('5V', -9, -1, 2);
      b.w(17, -2, 17, 2, 9, 2); b.w(19, -2, 19, 3, 9, 3); b.w(8, 14, 11, 14);
      b.w(-9, 8, -11, 8, -11, 15, 11, 15); b.w(-9, 9, -10, 9, -10, 16, 11, 16);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Weather station', group: 'Arduino',
    desc: 'A Nano shows a DHT22’s temperature and humidity on an OLED.',
    build() {
      const b = builder();
      b.c('nano', 0, 0, sketch('Weather station', ['weather.ino', `#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <DHT.h>

Adafruit_SSD1306 display(128, 64, &Wire, -1);
DHT dht(2, DHT22);

void setup() {
  dht.begin();
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.setTextColor(SSD1306_WHITE);
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();

  display.clearDisplay();
  display.setTextSize(1);
  display.setCursor(0, 0);
  display.print(F("Weather station"));
  display.drawLine(0, 11, 127, 11, SSD1306_WHITE);
  display.setTextSize(2);
  display.setCursor(0, 20);
  display.print(t, 1);
  display.print(F(" C"));
  display.setCursor(0, 44);
  display.print(h, 0);
  display.print(F(" %"));
  display.fillRect(64, 46, (int)(h * 0.6), 12, SSD1306_WHITE);
  display.drawRect(64, 46, 60, 12, SSD1306_WHITE);
  display.display();
  delay(1000);
}
`]));
      b.c('dht', 12, -4, { temp: 21.5, hum: 48 }); b.net('5V', 10, 1, 2); b.gnd(14, 1);
      b.c('oled', -16, 10); b.net('5V', -17, 3, 3); b.c('ground', -19, 3, {}, 1); b.net('5V', -5, 4, 2);
      b.w(12, 1, 12, 3, 5, 3); b.w(-5, 1, -15, 1, -15, 3); b.w(-5, 0, -13, 0, -13, 3);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Wi-Fi thermometer', group: 'Arduino',
    desc: 'An Uno with a web page: select the Wi-Fi module and choose Web page to read the temperature and switch the light.',
    build() {
      const b = builder(), U = pinsOf('uno', 0, 0);
      b.c('uno', 0, 0, sketch('Wi-Fi thermometer', ['thermometer.ino', `#include <SoftwareSerial.h>
#include <WiFiEspAT.h>
#include <DHT.h>

SoftwareSerial esp(2, 3);          // the module's TXD on pin 2, its RXD on pin 3
WiFiServer server(80);
DHT dht(7, DHT22);
const int LIGHT = 9;

void setup() {
  Serial.begin(9600);
  pinMode(LIGHT, OUTPUT);
  dht.begin();
  esp.begin(9600);
  if (!WiFi.init(esp)) Serial.println("No Wi-Fi module");
  while (WiFi.begin("CircuitLab", "circuitlab") != WL_CONNECTED) Serial.println("No connection");
  server.begin();
  Serial.print("http://");
  Serial.println(WiFi.localIP());
}

void loop() {
  WiFiClient client = server.available();
  if (!client) return;

  // the first line says what is asked for: GET /on HTTP/1.1
  String asked = client.readStringUntil('\\r');
  while (client.available()) client.read();
  if (asked.startsWith("GET /on")) digitalWrite(LIGHT, HIGH);
  if (asked.startsWith("GET /off")) digitalWrite(LIGHT, LOW);

  client.print(F("HTTP/1.1 200 OK\\r\\nContent-Type: text/html\\r\\nConnection: close\\r\\n\\r\\n"
                 "<body style='font-family:sans-serif;text-align:center'><h1>"));
  client.print(dht.readTemperature(), 1);
  client.print(F(" &deg;C</h1><p>The light is "));
  client.print(digitalRead(LIGHT) ? F("on") : F("off"));
  client.print(F(".<p><a href='/on'>On</a> &nbsp; <a href='/off'>Off</a>"));
  client.stop();
  Serial.println(asked);
}
`]));
      b.c('wifimodule', 25, 4); b.net('5V', 22, 8, 1); b.gnd(24, 8); b.net('ESP TX', 26, 8, 1); b.net('ESP RX', 28, 8, 1); b.net('ESP TX', ...U.D2); b.net('ESP RX', ...U.D3);
      b.w(...U.D9, 11, U.D9[1]); b.r(13, U.D9[1], 330); b.c('led', 17, U.D9[1], { color: 'yellow' }); b.gnd(19, U.D9[1]);
      b.c('dht', -20, -2, { temp: 21.5, hum: 48 }); b.net('5V', -22, 3, 1); b.net('DATA', -20, 3, 1); b.gnd(-18, 3); b.net('DATA', ...U.D7); b.net('5V', ...U['5V'], 2);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Rainbow', group: 'Arduino',
    desc: 'Eight LEDs on one wire. The sketch has three files: see the tabs.',
    build() {
      const b = builder();
      b.c('nano', 0, 0, sketch('Rainbow', ['rainbow.ino', `#include <Adafruit_NeoPixel.h>
#include "wheel.h"

const int count = 8;
Adafruit_NeoPixel strip(count, 6, NEO_GRB + NEO_KHZ800);

void setup() {
  strip.begin();
}

void loop() {
  static byte turn = 0;
  for (int i = 0; i < count; i++) {
    Color c = wheel(turn + i * 256 / count);   // from wheel.cpp
    strip.setPixelColor(i, c.r, c.g, c.b);
  }
  strip.show();
  turn += 4;
  delay(30);
}
`], ['wheel.h', `#pragma once
#include <Arduino.h>

struct Color { byte r, g, b; };

// A colour of the rainbow, 0 to 255 once around
Color wheel(byte at);
`], ['wheel.cpp', `#include "wheel.h"

Color wheel(byte at) {
  if (at < 85) return { byte(255 - at * 3), byte(at * 3), 0 };
  at -= 85;
  if (at < 85) return { 0, byte(255 - at * 3), byte(at * 3) };
  at -= 85;
  return { byte(at * 3), 0, byte(255 - at * 3) };
}
`]));
      b.c('neopixel', 9, -1); b.net('5V', 9, 0, 2); b.gnd(9, 1); b.net('5V', -5, 4, 2);
      b.w(5, -1, 9, -1);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Motion alarm', group: 'Arduino',
    desc: 'Click the motion sensor to set off the siren.',
    build() {
      const b = builder();
      b.c('uno', 0, 0, sketch('Motion alarm', ['alarm.ino', `const int sensor = 2;
const int buzzer = 4;

void setup() {
  pinMode(sensor, INPUT);
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  if (digitalRead(sensor) == HIGH) {
    digitalWrite(LED_BUILTIN, HIGH);
    for (int f = 600; f < 1200; f += 40) {     // a rising siren
      tone(buzzer, f);
      delay(12);
    }
  } else {
    noTone(buzzer);
    digitalWrite(LED_BUILTIN, LOW);
  }
}
`]));
      b.c('pir', 20, -3); b.net('5V', 18, 1, 2); b.gnd(22, 1); b.net('5V', -9, -1, 2);
      b.c('buzzer_a', 13, 5); b.gnd(15, 5);
      b.w(20, 1, 20, 7, 9, 7); b.w(9, 5, 11, 5);
      return b.done(REAL_TIME);
    },
  },

  {
    name: 'Night light', group: 'Arduino in blocks',
    desc: 'Double-tap the board to see its blocks. Make it dark on the light sensor.',
    build() {
      const b = builder();
      b.c('uno', 0, 0, inBlocks('Night light'));
      b.net('5V', -9, -1, 2); b.net('5V', -15, -2, 3); b.c('ldr', -15, 0, {}, 1); b.r(-15, 6, 10e3, 1); b.gnd(-15, 8);
      b.w(-15, 2, -15, 4, -9, 4);
      b.r(13, -5, 330); b.c('led', 17, -3, { color: 'yellow' }, 1); b.gnd(17, -1); b.w(9, -5, 11, -5); b.w(15, -5, 17, -5);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Servo sweep', group: 'Arduino in blocks',
    desc: 'A loop with a variable turns the servo there and back.',
    build() {
      const b = builder();
      b.c('uno', 0, 0, inBlocks('Servo sweep'));
      b.c('servo', 20, 0); b.w(9, -1, 15, -1); b.net('5V', 15, 0, 2); b.gnd(15, 3); b.w(15, 1, 15, 3); b.net('5V', -9, -1, 2);
      return b.done(REAL_TIME);
    },
  },

  {
    name: 'Three things at once', group: 'Arduino in blocks',
    desc: 'Two lights blink, each at its own pace, and the button switches the third. Nothing waits for the others.',
    build() {
      const b = builder();
      b.c('uno', 0, 0, inBlocks('Three things at once'));
      [['red', -5], ['green', -2], ['blue', 2]].forEach(([color, y]) => { b.r(13, y, 220); b.c('led', 17, y, { color }); b.w(9, y, 11, y); b.w(19, y, 21, y); });
      b.w(21, -5, 21, -2, 21, 2, 21, 4); b.gnd(21, 4);
      b.c('button', 13, 7); b.gnd(17, 8); b.w(9, 7, 11, 7); b.w(15, 7, 17, 7, 17, 8);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Melody from a list', group: 'Arduino in blocks',
    desc: 'The notes are the numbers of a list, played one after another. Turn your sound on.',
    build() {
      const b = builder();
      b.c('uno', 0, 0, inBlocks('Melody from a list'));
      b.r(13, 0, 150); b.c('speaker', 17, 2, { r: 8, vfs: 0.25 }, 1); b.gnd(17, 4);
      b.w(9, 0, 11, 0); b.w(15, 0, 17, 0);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Reaction game', group: 'Arduino in blocks',
    desc: 'Press the button as soon as the light goes on: the serial monitor says how fast you were.',
    build() {
      const b = builder();
      b.c('uno', 0, 0, inBlocks('Reaction game'));
      b.r(13, -5, 330); b.c('led', 17, -3, { color: 'green' }, 1); b.gnd(17, -1); b.w(9, -5, 11, -5); b.w(15, -5, 17, -5);
      b.c('button', 13, 7); b.gnd(17, 8); b.w(9, 7, 11, 7); b.w(15, 7, 17, 7, 17, 8);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Room thermometer', group: 'Arduino in blocks',
    desc: 'Temperature and humidity on an LCD, read every two seconds. Change them on the sensor.',
    build() {
      const b = builder();
      b.c('uno', 0, 0, inBlocks('Room thermometer'));
      b.c('dht', 20, -7, { temp: 22.5, hum: 48 }); const [v, d, g] = TYPES.dht.terms.map(([x, y]) => [x + 20, y - 7]);
      b.net('5V', v[0] - 2, v[1] + 1, 2); b.w(v[0] - 2, v[1] + 1, v[0], v[1] + 1, ...v); b.w(...d, d[0], 2, 9, 2); b.gnd(g[0], g[1] + 1); b.w(...g, g[0], g[1] + 1);
      b.c('lcd', 22, 14, { wiring: 'I²C (4 wires)' }); b.c('ground', 11, 13, {}, 1); b.net('5V', 8, 14, 2); b.net('5V', -9, -1, 2); b.w(8, 14, 11, 14);
      b.w(-9, 8, -11, 8, -11, 15, 11, 15); b.w(-9, 9, -10, 9, -10, 16, 11, 16);
      return b.done(REAL_TIME);
    },
  },

  /* ---------- Arduino Mega: what needs many pins ---------- */
  {
    name: 'Scrolling text', group: 'Arduino Mega',
    desc: 'Sixteen pins drive 64 LEDs, a column at a time, each through a transistor: two whole ports are written at once. Change the text in the code.',
    build() {
      const b = builder(), mx = { rows: 8, cols: 8 }, M = pinsOf('mega', 0, 0), L = pinsOf('ledmatrix', 32, 2, mx);
      b.c('mega', 0, 0, sketch('Scrolling text', ['scrolling.ino', `// Rows: pins 22 to 29 (port A). Columns: pins 37 to 30 (port C), each through a transistor,
// as a column's eight LEDs together take more than a pin can.
#include "font.h"

const char text[] = "MEGA  ";

void setup() {
  DDRA = 255;
  DDRC = 255;
}

byte columnOf(int x) {    // the dots of the text's column x
  char c = text[(x / 6) % (sizeof(text) - 1)];
  return x % 6 == 5 ? 0 : pgm_read_byte(&font[(c == ' ' ? 26 : c - 'A') * 5 + x % 6]);
}

void loop() {
  int shift = millis() / 110;
  for (byte x = 0; x < 8; x++) {
    PORTC = 0;            // (dark while the dots change)
    PORTA = columnOf(shift + x);
    PORTC = 1 << x;
    delay(2);
  }
}
`], ['font.h', `// The letters A to Z and a space, five columns each, the top dot first.
const byte font[] PROGMEM = {
  0x7E, 0x11, 0x11, 0x11, 0x7E,  0x7F, 0x49, 0x49, 0x49, 0x36,  0x3E, 0x41, 0x41, 0x41, 0x22,  0x7F, 0x41, 0x41, 0x22, 0x1C,
  0x7F, 0x49, 0x49, 0x49, 0x41,  0x7F, 0x09, 0x09, 0x09, 0x01,  0x3E, 0x41, 0x49, 0x49, 0x7A,  0x7F, 0x08, 0x08, 0x08, 0x7F,
  0x00, 0x41, 0x7F, 0x41, 0x00,  0x20, 0x40, 0x41, 0x3F, 0x01,  0x7F, 0x08, 0x14, 0x22, 0x41,  0x7F, 0x40, 0x40, 0x40, 0x40,
  0x7F, 0x02, 0x0C, 0x02, 0x7F,  0x7F, 0x04, 0x08, 0x10, 0x7F,  0x3E, 0x41, 0x41, 0x41, 0x3E,  0x7F, 0x09, 0x09, 0x09, 0x06,
  0x3E, 0x41, 0x51, 0x21, 0x5E,  0x7F, 0x09, 0x19, 0x29, 0x46,  0x46, 0x49, 0x49, 0x49, 0x31,  0x01, 0x01, 0x7F, 0x01, 0x01,
  0x3F, 0x40, 0x40, 0x40, 0x3F,  0x1F, 0x20, 0x40, 0x20, 0x1F,  0x3F, 0x40, 0x38, 0x40, 0x3F,  0x63, 0x14, 0x08, 0x14, 0x63,
  0x07, 0x08, 0x70, 0x08, 0x07,  0x61, 0x51, 0x49, 0x45, 0x43,  0x00, 0x00, 0x00, 0x00, 0x00,
};
`]));
      b.c('ledmatrix', 32, 2, mx);
      for (let i = 0; i < 8; i++) {
        const [rx, ry] = L[`R${i + 1}`], [cx, cy] = L[`C${i + 1}`], p = M[`D${22 + i}`], q = M[`D${37 - i}`];
        b.net(`R${i + 1}`, ...p, p[1] > 0 ? 1 : 3); b.net(`T${i + 1}`, ...q, q[1] > 0 ? 1 : 3); b.net(`C${i + 1}`, cx, cy, 3);
        const tx = -22 + 9 * i; b.net(`T${i + 1}`, tx - 2, 28, 2); b.c('nmos', tx, 28); b.net(`C${i + 1}`, tx + 1, 26, 3); b.gnd(tx + 1, 30);
        const x = rx - 3 - 6 * (i % 2); b.r(x, ry, 100); if (x + 2 < rx) b.w(x + 2, ry, rx, ry); b.net(`R${i + 1}`, x - 2, ry, 2);
      }
      return b.done({ dt: 1e-3, speed: 17, rate: 1, fixed: true });
    },
  },
  {
    name: 'Eight knobs, eight lights', group: 'Arduino Mega',
    desc: 'Eight analog inputs (A8 to A15) dim eight LEDs on eight PWM pins (2 to 9): more than an Uno has.',
    build() {
      const b = builder(), M = pinsOf('mega', 0, 0);
      b.c('mega', 0, 0, sketch('Eight knobs, eight lights', ['mixer.ino', `void setup() {
  for (int i = 0; i < 8; i++) pinMode(2 + i, OUTPUT);
}

void loop() {
  for (int i = 0; i < 8; i++) analogWrite(2 + i, analogRead(A8 + i) / 4);
  delay(20);
}
`]));
      const colors = ['red', 'orange', 'yellow', 'green', 'blue', 'white', 'red', 'green'];
      for (let i = 0; i < 8; i++) {
        const y = -14 + 5 * i, x = -34 + 12 * (i % 2);
        b.c('pot', x, y, { r: 10000, pos: (i + 1) / 9 }, 1, true); b.net('5V', x, y - 2, 3); b.gnd(x, y + 2); b.net(`A${8 + i}`, x + 2, y); b.net(`A${8 + i}`, ...M[`A${8 + i}`], 2);
        const ly = -14 + 3.5 * i | 0; b.net(`D${2 + i}`, ...M[`D${2 + i}`]); b.net(`D${2 + i}`, 24, ly, 2); b.r(26, ly, 330); b.c('led', 30, ly, { color: colors[i] }); b.w(32, ly, 34, ly);
      }
      b.w(34, -14, 34, 12); b.gnd(34, 12); b.net('5V', ...M['5V'], 3);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Step sequencer', group: 'Arduino Mega',
    desc: 'Sixteen buttons and sixteen lights, each on a pin of its own. A button puts a note on its step or takes it away; the knobs set the tempo and the note. Turn your sound on.',
    build() {
      const b = builder(), M = pinsOf('mega', 0, 0);
      b.c('mega', 0, 0, sketch('Step sequencer', ['sequencer.ino', `// Sixteen steps: lights on pins 22 to 37, buttons on pins 38 to 53.
const byte LIGHT = 22, BUTTON = 38, SPEAKER = 9;

const int scale[] = {262, 294, 330, 392, 440, 523, 587, 659, 784, 880};
int note[16] = {262, 0, 392, 0, 523, 0, 392, 440, 0, 330, 0, 392, 294, 0, 330, 0};

bool wasDown[16];
byte now = 15;                   // the step that plays
unsigned long next = 0;          // when the next one comes

void setup() {
  for (byte i = 0; i < 16; i++) {
    pinMode(LIGHT + i, OUTPUT);
    pinMode(BUTTON + i, INPUT_PULLUP);
  }
}

void loop() {
  if (millis() >= next) {
    now = (now + 1) % 16;
    next = millis() + map(analogRead(A0), 0, 1023, 500, 90);
    if (note[now]) tone(SPEAKER, note[now], 80);
  }
  for (byte i = 0; i < 16; i++) {
    bool down = !digitalRead(BUTTON + i);
    if (down && !wasDown[i]) {
      note[i] = note[i] ? 0 : scale[analogRead(A1) / 103];
      if (note[i]) tone(SPEAKER, note[i], 80);
    }
    wasDown[i] = down;
    // a light is on where there is a note; the step that plays is the other way round
    digitalWrite(LIGHT + i, (note[i] > 0) != (i == now));
  }
  delay(5);
}
`]));
      for (let i = 0; i < 16; i++) {
        const l = M[`D${22 + i}`], k = M[`D${38 + i}`], x = -38 + 5 * i;
        b.net(`${22 + i}`, ...l, l[1] > 0 ? 1 : 3); b.net(`${38 + i}`, ...k, k[1] > 0 ? 1 : 3);
        b.net(`${22 + i}`, x, 25, 3); b.r(x, 27, 330, 1); b.c('led', x, 31, { color: ['red', 'yellow', 'green', 'blue'][i >> 2] }, 1); b.gnd(x, 33);
        b.net(`${38 + i}`, x, 41, 3); b.c('button', x, 43, {}, 1); b.gnd(x, 45);
      }
      [['A0', 'tempo', 0.6], ['A1', 'note', 0.5]].forEach(([n, t, pos], i) => { const x = -30 + 9 * i; b.c('pot', x, -6, { r: 10000, pos }, 1, true); b.net('5V', x, -8, 3); b.gnd(x, -4); b.net(n, x + 2, -6); b.net(n, ...M[n], 2); b.c('text', x, -12, { text: t }); });
      b.net('5V', ...M['5V'], 3); b.w(...M.D9, 17, M.D9[1]); b.c('buzzer_a', 19, M.D9[1]); b.gnd(21, M.D9[1]);
      return b.done({ dt: 1e-3, speed: 17, rate: 1 });
    },
  },
  /* ---------- the Mega in blocks ---------- */
  {
    name: 'Chasing lights', group: 'Mega in blocks',
    desc: 'Sixteen LEDs on pins 22 to 37: a loop with a variable is enough for all of them.',
    build() {
      const b = builder(), M = pinsOf('mega', 0, 0);
      b.c('mega', 0, 0, inBlocks('Chasing lights'));
      for (let i = 0; i < 16; i++) { const p = M[`D${22 + i}`], x = -23 + 3 * i; b.net(`${22 + i}`, ...p, p[1] > 0 ? 1 : 3); b.net(`${22 + i}`, x, 24, 3); b.r(x, 26, 330, 1); b.c('led', x, 30, { color: ['red', 'yellow', 'green', 'blue'][i >> 2] }, 1); }
      b.w(-23, 32, 22, 32); b.gnd(22, 32);
      return b.done({ dt: 1e-3, speed: 17, rate: 1 });
    },
  },
  {
    name: 'Crossroads', group: 'Mega in blocks',
    desc: 'Two roads and a crossing for people: eight lights, and a button that lets them walk.',
    build() {
      const b = builder(), M = pinsOf('mega', 0, 0);
      b.c('mega', 0, 0, inBlocks('Crossroads'));
      [['red', 30], ['yellow', 32], ['green', 34], ['red', 36], ['yellow', 38], ['green', 40], ['red', 42], ['green', 44]].forEach(([color, n], i) => { const y = 20 + 3 * (i % 3), x = -22 + 18 * Math.floor(i / 3); b.net(`${n}`, ...M[`D${n}`], M[`D${n}`][1] > 0 ? 1 : 3); b.net(`${n}`, x, y, 2); b.r(x + 2, y, 330); b.c('led', x + 6, y, { color }); b.w(x + 8, y, x + 10, y); });
      for (const x of [-12, 6]) { b.w(x, 20, x, 26); b.gnd(x, 26); } b.w(24, 20, 24, 23); b.gnd(24, 23);
      b.w(...M.D2, 18, M.D2[1]); b.c('button', 20, M.D2[1]); b.gnd(22, M.D2[1]);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Scoreboard', group: 'Mega in blocks',
    desc: 'Four digits without any other chip: 28 segments on 28 pins. Two buttons count for the two teams, the third starts again.',
    build() {
      const b = builder(), M = pinsOf('mega', 0, 0);
      b.c('mega', 0, 0, inBlocks('Scoreboard'));
      for (let d = 0; d < 4; d++) {
        const x = -34 + 25 * d + (d > 1 ? 4 : 0);
        b.c('seg7', x, 30, { color: d > 1 ? 'yellow' : 'red' }); b.gnd(x, 36);
        for (let s = 0; s < 7; s++) { const n = 22 + 7 * d + s, p = M[`D${n}`]; b.net(`${n}`, ...p, p[1] > 0 ? 1 : 3); const rx = x - 6 - 7 * (s % 2); b.net(`${n}`, rx - 2, 26 + s, 2); b.r(rx, 26 + s, 470); if (s % 2) b.w(rx + 2, 26 + s, x - 4, 26 + s); }
      }
      b.c('text', -26, 21, { text: 'HOME', size: 1.6 }); b.c('text', 28, 21, { text: 'GUEST', size: 1.6 });
      [['D4', 'home'], ['D3', 'guest'], ['D2', 'again']].forEach(([n, t], i) => { const x = 24, y = -4 + 6 * i; b.net(n, ...M[n]); b.net(n, x - 2, y, 2); b.c('button', x, y); b.gnd(x + 2, y); b.c('text', x + 6, y, { text: t }); });
      b.w(...M.D8, 15, M.D8[1]); b.c('buzzer_a', 17, M.D8[1]); b.gnd(19, M.D8[1]);
      return b.done({ dt: 1e-3, speed: 17, rate: 1 });
    },
  },

  /* ---------- Raspberry Pi Pico ---------- */
  {
    name: 'Pico dimmer', group: 'Raspberry Pi Pico',
    desc: 'A Pico in MicroPython: the knob dims the LED, and its own LED blinks.',
    build() {
      const b = builder();
      b.c('pico', 0, 0, python([['main.py', `# Double-tap the board to open this window.
# Change the program, then press Upload.
from machine import Pin, ADC, PWM, Timer
import time

knob = ADC(26)
led = PWM(Pin(15), freq=1000)
own = Pin(25, Pin.OUT)

# The board's own LED, by a timer: it needs no place in the loop.
Timer(period=500, callback=lambda t: own.toggle())

last = -1
while True:
    v = knob.read_u16()
    led.duty_u16(v)
    percent = round(v / 655.35)
    if abs(percent - last) > 1:
        print("Brightness:", percent, "%")
        last = percent
    time.sleep_ms(20)
`]]));
      b.w(-6, 9, -9, 9); b.r(-11, 9, 220); b.c('led', -13, 11, { color: 'green' }, 1); b.gnd(-13, 13);
      b.c('pot', 12, -1, { r: 10000, pos: 0.4 }, 3); b.w(6, -1, 10, -1); b.gnd(12, 1); b.w(6, -6, 12, -6, 12, -3);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Pico weather station', group: 'Raspberry Pi Pico',
    desc: 'A Pico shows a DHT22’s temperature on an OLED, with its history as a curve.',
    build() {
      const b = builder();
      b.c('pico', 0, 0, python([['main.py', `from machine import Pin, I2C
from ssd1306 import SSD1306
import dht, time

oled = SSD1306(I2C(0, sda=Pin(0), scl=Pin(1), freq=400000))
sensor = dht.DHT22(Pin(16))
history = []

while True:
    sensor.measure()
    t, h = sensor.temperature(), sensor.humidity()
    history = (history + [t])[-64:]

    oled.fill(0)
    oled.text("Temp  {:.1f} C".format(t), 0, 0)
    oled.text("Humid {:.0f} %".format(h), 0, 12)
    low = min(history) - 0.5
    span = max(history) + 0.5 - low
    for i, v in enumerate(history):
        oled.pixel(2 * i, 63 - int((v - low) / span * 36), 1)
    oled.show()
    time.sleep(1)
`]], 'ssd1306.py'));
      b.c('oled', -18, -2); b.c('ground', -21, -9, {}, 1); b.net('3V3', -19, -9, 3); b.w(-6, -9, -9, -9, -9, -11, -17, -11, -17, -9); b.w(-6, -10, -15, -10, -15, -9);
      b.net('3V3', 6, -6); b.c('dht', 14, 2, { temp: 21.5, hum: 48 }); b.net('3V3', 12, 7, 2); b.w(6, 9, 14, 9, 14, 7); b.gnd(16, 7);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Pico rainbow', group: 'Raspberry Pi Pico',
    desc: 'Eight color LEDs driven by the Pico’s PIO; the button changes the pattern.',
    build() {
      const b = builder();
      b.c('pico', 0, 0, python([['main.py', `from machine import Pin
from neopixel import NeoPixel
from patterns import PATTERNS
import time

strip = NeoPixel(Pin(22), 8)
button = Pin(14, Pin.IN, Pin.PULL_UP)
which = 0

def pressed(pin):
    global which, last
    if time.ticks_diff(time.ticks_ms(), last) > 200:       # (a button bounces)
        which = (which + 1) % len(PATTERNS)
        last = time.ticks_ms()
        print("Pattern", which + 1)

last = time.ticks_ms()
button.irq(pressed, Pin.IRQ_FALLING)

step = 0
while True:
    for i in range(8):
        strip[i] = PATTERNS[which](i, step)
    strip.write()
    step += 1
    time.sleep_ms(30)
`], ['patterns.py', `# Each pattern: (which LED, which step) -> (red, green, blue)

def rainbow(i, step):
    p = (i * 32 + step * 4) % 256
    if p < 85:
        return (255 - p * 3, p * 3, 0)
    if p < 170:
        p -= 85
        return (0, 255 - p * 3, p * 3)
    p -= 170
    return (p * 3, 0, 255 - p * 3)

def chase(i, step):
    return (0, 60, 255) if (step // 3) % 8 == i else (0, 4, 16)

def breathe(i, step):
    v = step * 4 % 512
    v = v if v < 256 else 511 - v
    return (v, v // 5, 0)

PATTERNS = [rainbow, chase, breathe]
`]]));
      b.w(6, 1, 10, 1); b.c('neopixel', 10, 1); b.net('5V', 10, 2, 2); b.gnd(10, 3); b.net('5V', 6, -10);
      b.w(-6, 8, -9, 8); b.c('button', -11, 8); b.gnd(-13, 8);
      return b.done(REAL_TIME);
    },
  },
  /* ---------- a Pico in blocks ---------- */
  {
    name: 'Pico traffic light', group: 'Pico in blocks',
    desc: 'A function of your own sets three lights at once. Double-tap the board to see its blocks.',
    build() {
      const b = builder();
      b.c('pico', 0, 0, inPicoBlocks('Pico traffic light'));
      [['red', -1], ['yellow', 3], ['green', 6]].forEach(([color, y]) => { b.r(-11, y, 220); b.c('led', -15, y, { color }, 2); b.w(-6, y, -9, y); });
      b.w(-17, -1, -17, 3, -17, 6, -17, 8); b.gnd(-17, 8);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Pico color knob', group: 'Pico in blocks',
    desc: 'The knob turns eight LEDs through the colors of the rainbow.',
    build() {
      const b = builder();
      b.c('pico', 0, 0, inPicoBlocks('Pico color knob'));
      b.c('pot', 14, -5, { r: 10000, pos: 0.4 }, 3); b.w(6, -1, 9, -1, 9, -5, 12, -5); b.w(6, -6, 8, -6, 8, -9, 14, -9, 14, -7); b.gnd(14, -3);
      b.w(6, 1, 12, 1); b.c('neopixel', 12, 1); b.net('5V', 12, 2, 2); b.gnd(12, 3); b.net('5V', 6, -10);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Pico parking sensor', group: 'Pico in blocks',
    desc: 'The nearer, the faster it beeps. Two resistors bring the sensor’s 5 V down to the Pico’s 3.3 V. Turn your sound on.',
    build() {
      const b = builder();
      b.c('pico', 0, 0, inPicoBlocks('Pico parking sensor'));
      b.c('ultrasonic', -17, 0, { dist: 60 }); b.net('5V', -20, 4, 1); b.gnd(-14, 4); b.net('5V', 6, -10);
      b.r(-16, 6, 1000, 1); b.w(-16, 8, -12, 8, -6, 8); b.r(-12, 10, 2000, 1); b.gnd(-12, 12); b.w(-18, 4, -18, 15, -8, 15, -8, 9, -6, 9);
      b.w(6, 9, 8, 9); b.r(10, 9, 330); b.w(12, 9, 14, 9); b.c('speaker', 14, 11, { r: 8, vfs: 0.12 }, 1); b.gnd(14, 13);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Pico thermometer', group: 'Pico in blocks',
    desc: 'The temperature in big digits, and a list of the last ones as a curve. Change it on the sensor.',
    build() {
      const b = builder();
      b.c('pico', 0, 0, inPicoBlocks('Pico thermometer'));
      b.c('oled', -18, -2); b.c('ground', -21, -9, {}, 1); b.net('3V3', -19, -9, 3); b.w(-6, -9, -9, -9, -9, -11, -17, -11, -17, -9); b.w(-6, -10, -15, -10, -15, -9);
      b.net('3V3', 6, -6); b.c('dht', 14, 2, { temp: 21.5, hum: 48 }); b.net('3V3', 12, 7, 2); b.w(6, 9, 14, 9, 14, 7); b.gnd(16, 7);
      return b.done(REAL_TIME);
    },
  },

  /* ---------- ESP32 ---------- */
  {
    name: 'ESP32 waveforms', group: 'ESP32',
    desc: 'The two analog outputs (DACs) on pins 25 and 26 draw a sine and a sawtooth, step by step.',
    build() {
      const b = builder();
      b.c('esp32', 0, 0, esp([['main.py', `from machine import Pin, DAC
import math, time

one = DAC(Pin(25))
two = DAC(Pin(26))
sine = bytes(round(127.5 + 120 * math.sin(2 * math.pi * i / 40)) for i in range(40))

while True:
    for i in range(40):
        one.write(sine[i])         # 0 to 255: 0 to 3.3 V
        two.write(6 * i)
        time.sleep_us(200)
`]]));
      const one = b.w(-6, 0, -14, 0); b.r(-14, 2, 10000, 1); b.gnd(-14, 4); const two = b.w(-6, 1, -10, 1); b.r(-10, 3, 10000, 1); b.gnd(-10, 5);
      return b.done({ dt: 5e-5, speed: 167, rate: 0.1 }, { timeDiv: 5e-3, traces: [{ id: one, kind: 'v' }, { id: two, kind: 'v' }] });
    },
  },
  {
    name: 'ESP32 draws figures', group: 'ESP32',
    desc: 'Its two DACs draw on the oscilloscope (X–Y): circle, ellipses, Lissajous figures, cardioid, rose. The button brings the next one, the knob changes it, and the screen shows what it should look like.',
    build() {
      const b = builder();
      b.c('esp32', 0, 0, esp([['main.py', `from machine import Pin, DAC, ADC, I2C
from ssd1306 import SSD1306
from math import sin, cos, pi
import time

across = DAC(Pin(25))                      # X on the oscilloscope
up = DAC(Pin(26))                          # Y
knob = ADC(Pin(34), atten=ADC.ATTN_11DB)
button = Pin(18, Pin.IN, Pin.PULL_UP)
oled = SSD1306(I2C(0, sda=Pin(21), scl=Pin(22), freq=400000))
N = 128                                    # points in a figure

# Each figure: a point (x, y) for the angle t. k is the knob, 0 to 12.
def lissajous(a, b):
    return lambda t, k: (sin(a * t + k * pi / 12), sin(b * t))

def limacon(t, k):                         # k = 6: a cardioid
    r = 1 + k / 6 * cos(t)
    return r * cos(t), r * sin(t)

def rose(t, k):
    r = cos(3 * t)
    return r * cos(t + k * pi / 12), r * sin(t + k * pi / 12)

FIGURES = [("1:1", lissajous(1, 1)), ("1:2", lissajous(1, 2)), ("3:2", lissajous(3, 2)),
           ("3:4", lissajous(3, 4)), ("Limacon", limacon), ("Rose", rose)]

def title(name, k):
    if name == "1:1":
        return "Circle" if k == 6 else "Line" if k in (0, 12) else "Ellipse"
    if name == "Limacon":
        return "Circle" if k == 0 else "Cardioid" if k == 6 else name
    return name

xs, ys = bytearray(N), bytearray(N)

def prepare(which, k):
    name, figure = FIGURES[which]
    points = [figure(2 * pi * i / N, k) for i in range(N)]
    x0, x1 = min(p[0] for p in points), max(p[0] for p in points)
    y0, y1 = min(p[1] for p in points), max(p[1] for p in points)
    half = max(x1 - x0, y1 - y0) / 2       # as large as it fits, not distorted
    oled.fill(0)
    oled.text(title(name, k), 0, 0)
    oled.text("r = 1 +" if name == "Limacon" else "turned" if name == "Rose" else "phase", 0, 24)
    oled.text("%.1f cos" % (k / 6) if name == "Limacon" else "%d deg" % (15 * k), 0, 36)
    for i, (x, y) in enumerate(points):
        x, y = (x - (x0 + x1) / 2) / half, (y - (y0 + y1) / 2) / half
        xs[i], ys[i] = round(128 + 110 * x), round(128 + 110 * y)
    for i in range(N):                     # the same figure, small
        oled.line(68 + xs[i - 1] * 59 // 255, 61 - ys[i - 1] * 59 // 255, 68 + xs[i] * 59 // 255, 61 - ys[i] * 59 // 255, 1)
    oled.show()

which, pressed = 0, False

def press(pin):
    global pressed
    pressed = True

button.irq(press, Pin.IRQ_FALLING)
shown = None

while True:
    if pressed:
        pressed = False
        which = (which + 1) % len(FIGURES)
    k = min(12, knob.read_uv() * 13 // 3300000)
    if (which, k) != shown:
        shown = which, k
        prepare(which, k)
    for i in range(N):
        across.write(xs[i])
        up.write(ys[i])
        time.sleep_us(20)
`]], 'ssd1306.py'));
      b.c('pot', -22, -4, { r: 10000, pos: 0.5 }, 1, true); b.w(-20, -4, -6, -4); b.net('3V3', -22, -6, 3); b.gnd(-22, -2);
      // each DAC's steps smoothed
      b.w(-6, 0, -9, 0); b.r(-11, 0, 1000); b.w(-13, 0, -15, 0); b.cap(-15, 2, 22e-9, 1); b.gnd(-15, 4); const x = b.w(-15, 0, -18, 0); b.net('X', -18, 0, 2);
      b.w(-6, 1, -7, 1, -7, 8, -9, 8); b.r(-11, 8, 1000); b.w(-13, 8, -15, 8); b.cap(-15, 10, 22e-9, 1); b.gnd(-15, 12); const y = b.w(-15, 8, -18, 8); b.net('Y', -18, 8, 2);
      b.c('oled', 20, -4); b.c('ground', 17, -11, {}, 1); b.net('3V3', 19, -11, 3); b.net('3V3', 6, 7); b.net('SCL', 6, -6); b.net('SDA', 6, -3); b.net('SCL', 21, -11, 3); b.net('SDA', 23, -11, 3);
      b.w(6, -1, 9, -1, 9, 4, 12, 4); b.c('button', 14, 4, { latch: 0 }); b.gnd(16, 4);
      b.c('text', 13, 9, { text: 'Button: the next figure\nKnob: its phase or shape', size: 0.9 });
      return b.done({ dt: 5e-5, speed: 167, rate: 0.1 }, { timeDiv: 2e-3, xy: true, traces: [{ id: x, kind: 'v', x: true }, { id: y, kind: 'v' }] });
    },
  },
  {
    name: 'Internet weather clock', group: 'ESP32',
    desc: 'Over the app’s Wi-Fi: the time from an NTP server, and the weather at Greenwich from open-meteo.com. The app asks before it goes online.',
    build() {
      const b = builder();
      b.c('esp32', 0, 0, esp([['main.py', `import network, ntptime, requests, time
from machine import Pin, I2C
from ssd1306 import SSD1306

oled = SSD1306(I2C(0, sda=Pin(21), scl=Pin(22), freq=400000))
URL = "https://api.open-meteo.com/v1/forecast?latitude=51.48&longitude=0&current=temperature_2m,wind_speed_10m"

def say(text, line):
    oled.fill_rect(0, 12 * line, 128, 8, 0)
    oled.text(text, 0, 12 * line)
    oled.show()

say("Wi-Fi...", 0)
wlan = network.WLAN(network.STA_IF)
wlan.active(True)
wlan.connect("CircuitLab", "circuitlab")
while not wlan.isconnected():
    time.sleep_ms(50)
say(wlan.ifconfig()[0], 0)

ntptime.settime()
asked = None
while True:
    t = time.gmtime()
    say("{:02d}:{:02d}:{:02d} UTC".format(*t[3:6]), 1)
    if t[4] != asked:                       # once a minute
        asked = t[4]
        try:
            now = requests.get(URL).json()["current"]
            say("{} C".format(now["temperature_2m"]), 3)
            say("wind {} km/h".format(now["wind_speed_10m"]), 4)
        except (OSError, ValueError, KeyError):
            say("no weather", 3)
    time.sleep_ms(200)
`]], 'ssd1306.py'));
      b.c('oled', 20, -4); b.c('ground', 17, -11, {}, 1); b.net('3V3', 19, -11, 3); b.net('3V3', 6, 7); b.net('SCL', 6, -6); b.net('SDA', 6, -3); b.net('SCL', 21, -11, 3); b.net('SDA', 23, -11, 3);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'ESP32 web switch', group: 'ESP32',
    desc: 'A web server on the board: select it and choose Web page in its parameters to switch the light and read the knob.',
    build() {
      const b = builder();
      b.c('esp32', 0, 0, esp([['main.py', `import network, socket, time
from machine import Pin, ADC
from page import PAGE

light = Pin(4, Pin.OUT)
knob = ADC(Pin(34), atten=ADC.ATTN_11DB)

wlan = network.WLAN(network.STA_IF)
wlan.active(True)
wlan.connect("CircuitLab", "circuitlab")
while not wlan.isconnected():
    time.sleep_ms(50)
print("http://" + wlan.ifconfig()[0])

server = socket.socket()
server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
server.bind(("", 80))
server.listen(3)
while True:
    client, _ = server.accept()
    try:
        path = client.recv(1024).decode().split()[1]
        if path == "/on":
            light.on()
        elif path == "/off":
            light.off()
        client.send("HTTP/1.0 200 OK\\r\\nContent-Type: text/html; charset=utf-8\\r\\n\\r\\n")
        client.send(PAGE.format("on" if light.value() else "off", knob.read_uv() / 1e6))
    except (OSError, IndexError):
        pass
    client.close()
`], ['page.py', `PAGE = """<!doctype html>
<meta name=viewport content="width=device-width">
<style>body{{font:18px sans-serif;text-align:center;margin:2em}} a{{display:inline-block;margin:.5em;padding:.6em 1.4em;border-radius:.6em;background:#0a84ff;color:#fff;text-decoration:none}}</style>
<h1>My ESP32</h1>
<p>The light is <b>{}</b>.<br>The knob gives <b>{:.2f} V</b>.</p>
<a href="/on">On</a><a href="/off">Off</a>
"""
`]]));
      b.w(6, 3, 9, 3); b.r(11, 3, 220); b.c('led', 15, 3, { color: 'yellow' }); b.gnd(17, 3);
      b.c('pot', -14, -4, { r: 10000, pos: 0.4 }, 1, true); b.w(-12, -4, -6, -4); b.net('3V3', -14, -6, 3); b.gnd(-14, -2); b.net('3V3', 6, 7);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'ESP-NOW remote', group: 'ESP32',
    desc: 'Two ESP32s without any network: the button on one switches the light on the other. Both run the same program.',
    build() {
      const b = builder(), prog = esp([['main.py', `import network, espnow
from machine import Pin
import time

light = Pin(4, Pin.OUT)
button = Pin(15, Pin.IN, Pin.PULL_UP)

network.WLAN(network.STA_IF).active(True)
radio = espnow.ESPNow()
radio.active(True)
ALL = b"\\xff" * 6
radio.add_peer(ALL)

was = 1
while True:
    now = button.value()
    if was and not now:
        radio.send(ALL, "toggle")
        print("sent")
    was = now
    who, message = radio.recv(40)          # waits 40 ms at most
    if message == b"toggle":
        light.value(not light.value())
        print("from", who.hex(":"))
`]]);
      for (const x of [-16, 16]) { b.c('esp32', x, 0, prog); b.w(x + 6, 3, x + 7, 3); b.r(x + 9, 3, 220); b.c('led', x + 13, 3, { color: x < 0 ? 'green' : 'red' }); b.gnd(x + 15, 3); b.w(x + 6, 5, x + 7, 5); b.c('button', x + 9, 5); b.gnd(x + 11, 5); }
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Bluetooth dimmer', group: 'ESP32',
    desc: 'An Uno sends its knob through a Bluetooth module (HM-10); the ESP32 finds it, connects, and dims its light.',
    build() {
      const b = builder();
      b.c('uno', -30, 0, sketch('Bluetooth dimmer', ['sender.ino', `// The module is on the Uno's own serial port: what is printed goes out over Bluetooth.
void setup() {
  Serial.begin(9600);
}

void loop() {
  Serial.println(analogRead(A0) / 4);
  delay(100);
}
`]));
      const U = pinsOf('uno', -30, 0); b.c('pot', -46, U.A0[1], { r: 10000, pos: 0.7 }, 1, true); b.w(-44, U.A0[1], ...U.A0); b.net('5V', -46, U.A0[1] - 2, 3); b.gnd(-46, U.A0[1] + 2); b.net('5V', ...U['5V'], 2);
      b.c('btmodule', -13, 0, { bt: 'Knob' }); b.net('5V', -16, 4, 1); b.gnd(-14, 4); b.net('TXD', -12, 4, 1); b.net('RXD', -10, 4, 1); b.net('RXD', ...U.D1); b.net('TXD', ...U.D0);
      b.c('esp32', 14, 0, esp([['main.py', `import bluetooth, time
from machine import Pin, PWM

light = PWM(Pin(4), freq=1000, duty_u16=0)
ble = bluetooth.BLE()
ble.active(True)
UART = bluetooth.UUID(0xFFE1)              # the module's serial characteristic
text = b""

def event(what, data):
    global text
    if what == 5:                          # someone advertises
        if b"Knob" in bytes(data[4]):
            ble.gap_scan(None)
            ble.gap_connect(data[0], bytes(data[1]))
    elif what == 7:                        # connected
        print("connected")
        ble.gattc_discover_characteristics(data[0], 1, 65535, UART)
    elif what == 8:                        # gone: search again
        ble.gap_scan(0)
    elif what == 18:                       # the module sends something
        text += bytes(data[2])
        *lines, text = text.split(b"\\n")
        for line in lines:
            if line.strip().isdigit():
                light.duty_u16(int(line) * 257)

ble.irq(event)
ble.gap_scan(0)
while True:
    time.sleep(1)
`]]));
      b.w(20, 3, 21, 3); b.r(23, 3, 220); b.c('led', 27, 3, { color: 'blue' }); b.gnd(29, 3);
      return b.done(REAL_TIME);
    },
  },
  /* ---------- the ESP32 in blocks ---------- */
  {
    name: 'Knob to voltage', group: 'ESP32 in blocks',
    desc: 'What the knob gives on an analog input comes out of an analog output, a real voltage and not pulses.',
    build() {
      const b = builder();
      b.c('esp32', 0, 0, inEspBlocks('Knob to voltage'));
      b.c('pot', -16, -4, { r: 10000, pos: 0.6 }, 1, true); b.w(-14, -4, -6, -4); b.net('3V3', -16, -6, 3); b.gnd(-16, -2); b.net('3V3', 6, 7);
      const out = b.w(-6, 0, -12, 0); b.r(-12, 2, 10000, 1); b.gnd(-12, 4); b.c('voltmeter', -18, 2, {}, 1); b.w(-18, 0, -12, 0); b.gnd(-18, 4);
      return b.done(REAL_TIME, { timeDiv: 0.2, traces: [{ id: out, kind: 'v' }] });
    },
  },
  {
    name: 'Web page in blocks', group: 'ESP32 in blocks',
    desc: 'A web server without a line of code: select the board and choose Web page to switch the light.',
    build() {
      const b = builder();
      b.c('esp32', 0, 0, inEspBlocks('Web page in blocks')); b.w(6, 3, 9, 3); b.r(11, 3, 220); b.c('led', 15, 3, { color: 'yellow' }); b.gnd(17, 3);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'ESP-NOW doorbell', group: 'ESP32 in blocks',
    desc: 'The button on one ESP32 rings the bell of the other. Turn your sound on.',
    build() {
      const b = builder();
      b.c('esp32', -14, 0, inEspBlocks('ESP-NOW doorbell')); b.w(-8, 3, -7, 3); b.c('button', -5, 3); b.gnd(-3, 3);
      b.c('esp32', 14, 0, inEspBlocks('ESP-NOW doorbell')); b.w(20, -2, 21, -2); b.r(23, -2, 220); b.c('speaker', 27, 0, { r: 8, vfs: 0.15 }, 1); b.w(25, -2, 27, -2); b.gnd(27, 2);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Outdoor thermometer', group: 'ESP32 in blocks',
    desc: 'Blocks fetch the temperature at Greenwich from the internet and write it on the screen. The app asks before it goes online.',
    build() {
      const b = builder();
      b.c('esp32', 0, 0, inEspBlocks('Outdoor thermometer'));
      b.c('oled', 20, -4); b.c('ground', 17, -11, {}, 1); b.net('3V3', 19, -11, 3); b.net('3V3', 6, 7); b.net('SCL', 6, -6); b.net('SDA', 6, -3); b.net('SCL', 21, -11, 3); b.net('SDA', 23, -11, 3);
      return b.done(REAL_TIME);
    },
  },

  /* ---------- FPGA ---------- */
  {
    name: 'Running light', group: 'FPGA as a schematic',
    desc: 'A counter and a decoder: one light after another. Hold BTN0 and it runs the other way.',
    build() {
      const b = builder(), i = builder();
      b.c('fpga', 0, 0, drawn('Running light'));
      i.c('fpgain', -20, 3, { pin: 'CLK' }); i.c('clkdiv', -13, 3, { f: 8 }); i.w(-18, 3, -16, 3); i.w(-10, 3, -8, 3);
      i.c('counter', -4, 0, { bits: 3 }); i.c('fpgain', -12, 8, { pin: 'BTN0' }); i.w(-10, 8, -2, 8, -2, 6);
      i.c('decoder', 6, -3, { sel: 3 }); i.w(0, -3, 3, -3);
      i.c('splitter', 13, -7, { bits: 8, fan: 8 }, 0, true); for (let y = -6; y <= 1; y++) i.w(9, y, 11, y);
      i.c('fpgaout', 17, -7, { pin: 'LED0', bits: 8 }); i.w(13, -7, 15, -7);
      return withInside(b.done(REAL_TIME), i.done());
    },
  },
  {
    name: 'Electronic dice', group: 'FPGA as a schematic',
    desc: 'While BTN0 is held it counts ten thousand times a second; let go, and it shows 1 to 6.',
    build() {
      const b = builder(), i = builder();
      b.c('fpga', 0, 0, drawn('Electronic dice'));
      b.c('seg7', 21, -3); for (let y = -7; y <= -1; y++) { b.r(11, y, 68); b.w(7, y, 9, y); b.w(13, y, 17, y); }
      b.gnd(21, 3);
      // (a clock with an odd beat: a press is as long as so many time steps, and 1200 cycles of 12 MHz would always end on the same numbers)
      i.c('fpgain', -23, 3, { pin: 'CLK' }); i.w(-21, 3, -19, 3); i.c('clkdiv', -16, 3, { f: 9884.68 }); i.w(-13, 3, -8, 3); i.c('fpgain', -17, -1, { pin: 'BTN0' }); i.w(-15, -1, -10, -1, -10, 1, -8, 1);
      i.c('counter', -4, 0, { bits: 4, max: 5 }); i.c('text', -7, -6, { text: 'counts 0 to 5 …', size: 0.8 }); i.c('text', 6, -7, { text: '… plus 1', size: 0.8 });
      i.c('adder', 9, -2, { bits: 4 }); i.w(0, -3, 6, -3); i.c('const', 3, -1, { bits: 4, value: '1' }); i.w(5, -1, 6, -1);
      i.c('splitter', 14, -3, { bits: 4, fan: 4 }); i.w(12, -3, 14, -3); i.c('bcd7', 22, 1);
      i.w(16, -2, 19, -2); i.w(16, -1, 18, -1, 18, 0, 19, 0); i.w(16, 0, 17, 0, 17, 2, 19, 2); i.w(16, 1, 16, 4, 19, 4);
      i.c('splitter', 28, -3, { bits: 7, fan: 7 }, 0, true); for (let y = -2; y <= 4; y++) i.w(25, y, 26, y);
      i.c('fpgaout', 32, -3, { pin: 'IO16', bits: 7 }); i.w(28, -3, 30, -3);
      return withInside(b.done(REAL_TIME), i.done());
    },
  },
  {
    name: 'Two lights fading', group: 'FPGA as a schematic',
    desc: 'PWM drawn: a fast counter compared with a slow one. As LED0 grows brighter, LED7 fades.',
    build() {
      const b = builder(), i = builder();
      b.c('fpga', 0, 0, drawn('Two lights fading'));
      i.c('fpgain', -22, 3, { pin: 'CLK' }); i.w(-20, 3, -18, 3, -16, 3); i.c('clkdiv', -13, 3, { f: 100 }); i.w(-10, 3, -8, 3);
      i.c('counter', -4, 0, { bits: 8 }); i.c('counter', -4, 14, { bits: 8 }); i.w(-18, 3, -18, 17, -8, 17);
      i.c('text', -7, -6, { text: 'slow: the brightness', size: 0.8 }); i.c('text', -7, 8, { text: 'fast: 12 MHz', size: 0.8 });
      i.c('comparator', 10, 0, { bits: 8 }); i.w(0, -3, 3, -3, 3, -2, 7, -2); i.w(0, 11, 4, 11, 4, 0, 7, 0);
      i.c('fpgaout', 18, -2, { pin: 'LED0' }); i.w(13, -2, 16, -2); i.c('fpgaout', 18, 2, { pin: 'LED7' }); i.w(13, 2, 16, 2);
      return withInside(b.done(REAL_TIME), i.done());
    },
  },
  {
    name: 'Adder from sheets', group: 'FPGA as a schematic',
    desc: 'A full adder is a sheet, used twice: open one. LED1–0 + LED3–2, the sum on LED6–4.',
    build() {
      const b = builder(), i = builder();
      b.c('fpga', 0, 0, drawn('Adder from sheets'));
      i.c('fpgain', -30, 3, { pin: 'CLK' }); i.w(-28, 3, -26, 3); i.c('clkdiv', -23, 3, { f: 1 }); i.w(-20, 3, -18, 3); i.c('counter', -14, 0, { bits: 4 });
      i.w(-10, -3, -9, -3, -8, -3); i.w(-9, -3, -9, -7, -4, -7); i.c('fpgaout', -2, -7, { pin: 'LED0', bits: 4 }); i.c('splitter', -8, -3, { bits: 4, fan: 4 });
      const one = i.c('subsheet', 2, 0, { title: 'Full adder' }), two = i.c('subsheet', 2, 9, { title: 'Full adder' });
      i.w(-6, -2, -1, -2, -1, 1, 1, 1); i.w(-6, 0, -2, 0, -2, 3, 1, 3); i.w(-6, -1, -3, -1, -3, 10, 1, 10); i.w(-6, 1, -4, 1, -4, 12, 1, 12);
      i.c('const', -2, 5, { value: '0' }); i.w(0, 5, 1, 5); i.w(11, 3, 13, 3, 13, 8, -1, 8, -1, 14, 1, 14);
      i.c('fpgaout', 17, 1, { pin: 'LED4' }); i.w(11, 1, 15, 1); i.c('fpgaout', 17, 10, { pin: 'LED5' }); i.w(11, 10, 15, 10); i.c('fpgaout', 17, 12, { pin: 'LED6' }); i.w(11, 12, 15, 12);
      const d = i.done();
      for (const c of d.components) if (c.id === one || c.id === two) c.sheet = fullAdder();
      return withInside(b.done(REAL_TIME), d);
    },
  },
  {
    name: 'Adder from gates', group: 'FPGA as a schematic',
    desc: 'Double-tap the board to go inside. BTN0 + BTN1 on the lights, in binary.',
    build() {
      const b = builder(), i = builder();
      b.c('fpga', 0, 0, drawn('Adder from gates'));
      i.c('fpgain', -12, -4, { pin: 'BTN0' }); i.c('fpgain', -12, 4, { pin: 'BTN1' });
      i.c('xor', 0, -3); i.c('and', 0, 3); i.c('fpgaout', 8, -3, { pin: 'LED0' }); i.c('fpgaout', 8, 3, { pin: 'LED1' });
      i.w(-10, -4, -6, -4, -3, -4); i.w(-6, -4, -6, 2, -3, 2); i.w(-10, 4, -8, 4, -3, 4); i.w(-8, 4, -8, -2, -3, -2);
      i.w(3, -3, 6, -3); i.w(3, 3, 6, 3);
      i.c('text', 6, -5, { text: 'sum', size: 0.8 }); i.c('text', 6, 1, { text: 'carry', size: 0.8 });
      return withInside(b.done(REAL_TIME), i.done());
    },
  },
  {
    name: 'Counting digit', group: 'FPGA as a schematic',
    desc: 'A slow clock, a counter to 9 and a decoder. BTN0 sets it to 0.',
    build() {
      const b = builder(), i = builder();
      b.c('fpga', 0, 0, drawn('Counting digit'));
      b.c('seg7', 21, -3); for (let y = -7; y <= -1; y++) { b.r(11, y, 68); b.w(7, y, 9, y); b.w(13, y, 17, y); }
      b.gnd(21, 3);
      i.c('fpgain', -20, 3, { pin: 'CLK' }); i.c('clkdiv', -13, 3, { f: 2 }); i.c('counter', -4, 0, { bits: 4, max: 9 }); i.c('fpgain', -12, 8, { pin: 'BTN0' });
      i.w(-18, 3, -16, 3); i.w(-10, 3, -8, 3); i.w(-10, 8, -4, 8, -4, 6);
      i.c('splitter', 2, -3, { bits: 4, fan: 4 }); i.w(0, -3, 2, -3); i.c('bcd7', 10, 1);
      i.w(4, -2, 7, -2); i.w(4, -1, 6, -1, 6, 0, 7, 0); i.w(4, 0, 5, 0, 5, 2, 7, 2); i.w(4, 1, 4, 4, 7, 4);
      i.c('splitter', 16, -3, { bits: 7, fan: 7 }, 0, true); for (let y = -2; y <= 4; y++) i.w(13, y, 14, y);
      i.c('fpgaout', 20, -3, { pin: 'IO16', bits: 7 }); i.w(16, -3, 18, -3);
      return withInside(b.done(REAL_TIME), i.done());
    },
  },
  {
    name: 'Binary counter', group: 'FPGA',
    desc: 'A 26-bit counter at 12 MHz, its top bits on the lights. Hold BTN0 to stop it, BTN1 to count down.',
    build() {
      const b = builder();
      b.c('fpga', 0, 0, sketch('Binary counter', ['counter.v', `// Double-tap the board to open this window.
// Verilog doesn't run line by line: it describes hardware, all of it working at once.

module top (
  input        CLK,        // 12 MHz
  input  [1:0] BTN,
  output [7:0] LED,
  output       IO16
);
  reg [25:0] count = 0;

  always @(posedge CLK) begin
    if (BTN[1])
      count <= count - 1;
    else if (!BTN[0])
      count <= count + 1;
  end

  assign LED  = count[25:18];
  assign IO16 = count[23];   // changes about three times a second
endmodule
`]));
      b.r(11, -7, 220); b.c('led', 15, -5, { color: 'green' }, 1); b.gnd(15, -3);
      b.w(7, -7, 9, -7); b.w(13, -7, 15, -7);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Breathing light', group: 'FPGA',
    desc: 'PWM made of a counter and a comparator: no processor, no program.',
    build() {
      const b = builder();
      b.c('fpga', 0, 0, sketch('Breathing light', ['breathe.v', `module top (
  input        CLK,
  output [7:0] LED,
  output       IO16
);
  // up and down, once in about 2.8 s
  reg [24:0] t = 0;
  always @(posedge CLK) t <= t + 1;
  wire [7:0] ramp  = t[24] ? ~t[23:16] : t[23:16];

  // the eye sees brightness by its square
  wire [15:0] square = ramp * ramp;
  wire [7:0]  level  = square[15:8];

  // on while the fast counter is below the level: 12 MHz / 256 = 47 kHz
  wire pwm = t[7:0] < level;

  assign IO16 = pwm;
  assign LED  = {8{pwm}};
endmodule
`]));
      b.r(11, -7, 100); b.c('led', 15, -5, { color: 'blue', vf: 2.8 }, 1); b.gnd(15, -3);
      b.w(7, -7, 9, -7); b.w(13, -7, 15, -7);
      return b.done({ ...REAL_TIME, speed: 33, rate: 0.2 });
    },
  },
  {
    name: 'Traffic light', group: 'FPGA',
    desc: 'A state machine. The button asks for green; pins.pcf says which port is which pin.',
    build() {
      const b = builder();
      b.c('fpga', 0, 0, sketch('Traffic light', ['traffic.v', `module top (
  input      CLK,
  input      button,       // to ground, with a pull-up: pressed is 0
  output reg red, yellow, green
);
  // a tick every 0.1 s
  reg [20:0] div = 0;
  wire tick = div == 1_200_000 - 1;
  always @(posedge CLK) div <= tick ? 0 : div + 1;

  localparam STOP = 0, READY = 1, GO = 2, SLOW = 3;
  reg [1:0] state = STOP;
  reg [5:0] left  = 0;      // ticks left in this state
  reg       asked = 0;

  // the button comes whenever it likes: brought to the clock first
  reg [1:0] sync = 2'b11;
  always @(posedge CLK) sync <= {sync[0], button};

  always @(posedge CLK) begin
    if (!sync[1]) asked <= 1;
    if (tick) begin
      if (left != 0)
        left <= left - 1;
      else
        case (state)
          STOP:  if (asked) begin state <= READY; left <= 10; end
          READY: begin state <= GO;   left <= 40; asked <= 0; end
          GO:    begin state <= SLOW; left <= 15; end
          SLOW:  begin state <= STOP; left <= 20; end
        endcase
    end
  end

  always @* begin
    red    = state == STOP || state == READY;
    yellow = state == READY || state == SLOW;
    green  = state == GO;
  end
endmodule
`], ['pins.pcf', `# set_io  port  pin
set_io red    IO16
set_io yellow IO19
set_io green  IO22
set_io -pullup yes button IO0
`]));
      [['red', -7], ['yellow', -4], ['green', -1]].forEach(([color, y]) => { b.r(11, y, 220); b.c('led', 15, y, { color }); b.w(7, y, 9, y); b.w(17, y, 19, y); });
      b.w(19, -7, 19, -4, 19, -1, 19, 1); b.gnd(19, 1);
      b.c('button', -11, -7); b.w(-9, -7, -7, -7); b.w(-13, -7, -13, -5); b.gnd(-13, -5);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Stopwatch', group: 'FPGA',
    desc: 'BTN0 starts and stops it, BTN1 sets it to 0. Three files, each a module.',
    build() {
      const b = builder();
      b.c('fpga', 0, 0, sketch('Stopwatch', ['stopwatch.v', `// Seconds and tenths, on two displays.
module top (
  input         CLK,
  input  [1:0]  BTN,
  output [31:16] IO
);
  wire start, zero;
  press p0 (.clk(CLK), .btn(BTN[0]), .pressed(start));
  press p1 (.clk(CLK), .btn(BTN[1]), .pressed(zero));

  reg run = 1;
  always @(posedge CLK) if (start) run <= !run;

  // tenths of a second
  reg [20:0] div = 0;
  wire tick = run && div == 1_200_000 - 1;
  always @(posedge CLK)
    if (zero || tick) div <= 0;
    else if (run)     div <= div + 1;

  reg [3:0] tenths = 0, ones = 0;
  always @(posedge CLK)
    if (zero) begin
      tenths <= 0; ones <= 0;
    end else if (tick) begin
      tenths <= tenths == 9 ? 0 : tenths + 1;
      if (tenths == 9) ones <= ones == 9 ? 0 : ones + 1;
    end

  digit d0 (.n(tenths), .seg(IO[22:16]));
  digit d1 (.n(ones),   .seg(IO[30:24]));
  assign IO[23] = 0;
  assign IO[31] = 1;         // the point
endmodule
`], ['digit.v', `// A number 0-9 to the segments g f e d c b a.
module digit (
  input      [3:0] n,
  output reg [6:0] seg
);
  always @*
    case (n)
      0: seg = 7'b0111111;
      1: seg = 7'b0000110;
      2: seg = 7'b1011011;
      3: seg = 7'b1001111;
      4: seg = 7'b1100110;
      5: seg = 7'b1101101;
      6: seg = 7'b1111101;
      7: seg = 7'b0000111;
      8: seg = 7'b1111111;
      9: seg = 7'b1101111;
      default: seg = 7'b1000000;
    endcase
endmodule
`], ['press.v', `// One clock long, when a button goes down: its contacts have 5 ms to settle.
module press (
  input  clk, btn,
  output pressed
);
  reg [1:0]  sync = 0;
  reg [15:0] wait_ = 0;
  reg        state = 0, was = 0;

  always @(posedge clk) begin
    sync <= {sync[0], btn};
    if (sync[1] == state) wait_ <= 0;
    else begin
      wait_ <= wait_ + 1;
      if (wait_ == 60_000) state <= sync[1];
    end
    was <= state;
  end

  assign pressed = state && !was;
endmodule
`]));
      // the ones, with its point, and the tenths: a resistor for each segment, so all are as bright whatever the digit
      b.c('seg7', 21, 5); for (let y = 1; y <= 8; y++) { b.r(11, y, 68); b.w(7, y, 9, y); b.w(13, y, 17, y); }
      b.gnd(21, 11);
      b.c('seg7', 33, -3); for (let y = -7; y <= -1; y++) { b.r(11, y, 68); b.w(7, y, 9, y); b.w(13, y, 29, y); }
      b.gnd(33, 3);
      return b.done(REAL_TIME);
    },
  },
  {
    name: 'Parking sensor', group: 'FPGA',
    desc: 'It times the echo in clock cycles: 696 are 1 cm. Set the distance on the sensor.',
    build() {
      const b = builder();
      b.c('fpga', 0, 0, sketch('Parking sensor', ['parking.v', `// The nearer it is, the more lights: one for every 10 cm under 90.
module top (
  input            CLK,
  output           trig,
  input            echo,
  output reg [7:0] LED
);
  // a new measurement every 87 ms, begun by a pulse of 10 us
  reg [19:0] t = 0;
  always @(posedge CLK) t <= t + 1;
  assign trig = t < 120;

  reg [2:0] sync = 0;
  always @(posedge CLK) sync <= {sync[1:0], echo};
  wire high = sync[1], ended = sync[2] && !sync[1];

  // centimetres: sound takes 58 us there and back, 696 clocks
  reg [9:0] sub = 0;
  reg [8:0] cm  = 0;
  integer i;

  always @(posedge CLK) begin
    if (t == 0) begin
      sub <= 0; cm <= 0;
    end else if (high) begin
      sub <= sub == 695 ? 0 : sub + 1;
      if (sub == 695 && cm != 511) cm <= cm + 1;
    end
    if (ended)
      for (i = 0; i < 8; i = i + 1)
        LED[i] <= cm < 90 - 10 * i;
  end
endmodule
`], ['pins.pcf', `# The sensor's echo is 5 V, too much for the chip's 3.3 V pins:
# two resistors bring it down.
set_io trig IO16
set_io echo IO20
`]));
      b.c('ultrasonic', 18, -12, { dist: 42 }); b.net('5V', 15, -8, 2); b.gnd(21, -8); b.net('5V', -7, -9, 2);
      b.w(17, -8, 17, -7, 7, -7); b.w(19, -8, 19, -7); b.r(19, -5, 1000, 1); b.r(19, -1, 2000, 1); b.gnd(19, 1); b.w(19, -3, 7, -3);
      return b.done(REAL_TIME);
    },
  },
];
