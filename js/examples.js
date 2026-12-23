'use strict';
// Built-in example circuits (grid coordinates), listed under the headings of EXAMPLE_GROUPS. The first one is what a
// new visitor sees.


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

const EXAMPLE_GROUPS = ['Basics', 'Power', 'Transistors', 'Op-amps', 'Oscillators', 'Filters', 'Logic', 'Arduino', 'Arduino in blocks', 'FPGA', 'FPGA as a schematic'];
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
      b.cap(22, 0, 470e-6, 1);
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
    name: 'Boost converter', group: 'Power',
    desc: 'A coil and a fast switch make 12 V out of 5 V.',
    build() {
      const b = builder();
      b.c('rail', 0, -4, { v: 5 });
      const l = b.c('inductor', 4, -4, { l: 330e-6 });
      b.c('nmos', 7, 0, { k: 2 }); b.c('ac', 1, 3, { wave: 'pulse', amp: 5, f: 50e3, duty: 0.6 });
      b.c('diode', 12, -4); b.cap(16, -2, 10e-6, 1);
      const load = b.r(21, -2, 100, 1);
      b.gnd(1, 5, 8, 2, 16, 0, 21, 0);
      b.w(0, -4, 2, -4); b.w(6, -4, 8, -4, 8, -2); b.w(8, -4, 10, -4);
      b.w(1, 1, 1, 0, 5, 0); b.w(14, -4, 16, -4, 21, -4);
      return b.done({ dt: 5e-7, speed: 20 }, { timeDiv: 1e-5, traces: [{ id: load, kind: 'v' }, { id: l, kind: 'i' }] });
    },
  },
  {
    name: 'Relay driver', group: 'Power',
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
