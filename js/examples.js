'use strict';
// Built-in example circuits (grid coordinates).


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
    },
    done(settings, scope) { return { components, wires, settings, scope }; },
  };
}

const EXAMPLES = [
  {
    name: 'Astable multivibrator',
    desc: 'Two transistors take turns blinking LEDs.',
    build() {
      const b = builder();
      const q1 = b.c('npn', 8, 4, {}, 0, true);
      const q2 = b.c('npn', 20, 4);
      b.c('led', 7, -3, { color: 'red' }, 1);
      b.c('resistor', 7, -7, { r: 470 }, 1);
      b.c('led', 21, -3, { color: 'green' }, 1);
      b.c('resistor', 21, -7, { r: 470 }, 1);
      b.c('resistor', 10, -7, { r: 47000 }, 1);
      b.c('resistor', 18, -7, { r: 47000 }, 1);
      b.c('capacitor', 14, -1, { c: 10e-6 });
      b.c('capacitor', 14, 2, { c: 15e-6 });
      b.c('rail', 14, -9, { v: 9 });
      b.c('ground', 7, 6); b.c('ground', 21, 6);
      b.w(7, -1, 7, 2); b.w(21, -1, 21, 2);
      b.w(10, -5, 10, 4); b.w(18, -5, 18, 4);
      b.w(7, -1, 12, -1); b.w(16, -1, 18, -1);
      b.w(21, 2, 16, 2); b.w(12, 2, 10, 2);
      b.w(7, -9, 21, -9);
      b.c('text', 8, -12, { text: 'The LEDs blink alternately', size: 1 });
      return b.done({ dt: 5e-5, speed: 200 }, { timeDiv: 0.2, traces: [{ id: q1, kind: 'v' }, { id: q2, kind: 'v' }] });
    },
  },
  {
    name: 'Voltage divider',
    desc: 'Two resistors split a voltage.',
    build() {
      const b = builder();
      b.c('dc', 0, 0, { v: 9 });
      b.c('resistor', 6, -2, { r: 1000 }, 1);
      b.c('resistor', 6, 2, { r: 2000 }, 1);
      b.c('voltmeter', 10, 2, {}, 1);
      b.c('ground', 0, 4);
      b.w(0, -2, 0, -4, 6, -4);
      b.w(0, 2, 0, 4, 6, 4);
      b.w(6, 0, 10, 0); b.w(6, 4, 10, 4);
      return b.done({ dt: 5e-6, speed: 10 });
    },
  },
  {
    name: 'RC charge & discharge',
    desc: 'Flip the switch and watch the capacitor charge.',
    build() {
      const b = builder();
      b.c('dc', 0, 0, { v: 5 });
      b.c('spdt', 4, -4, { pos: 'A' }, 0, true);
      b.c('ground', 2, -3);
      const r = b.c('resistor', 8, -4, { r: 1000 });
      const c = b.c('capacitor', 12, 0, { c: 100e-6 }, 1);
      b.c('ground', 0, 4);
      b.w(0, -2, 0, -5, 2, -5);
      b.w(10, -4, 12, -4, 12, -2);
      b.w(12, 2, 12, 4, 0, 4, 0, 2);
      b.c('text', -1, -8, { text: 'Click the switch  ·  τ = RC = 100 ms' });
      return b.done({ dt: 5e-5, speed: 40 }, { timeDiv: 0.05, traces: [{ id: c, kind: 'v' }, { id: r, kind: 'i' }] });
    },
  },
  {
    name: 'LED and switch',
    desc: 'The hello-world of electronics.',
    build() {
      const b = builder();
      b.c('dc', 0, 0, { v: 9 });
      b.c('switch', 3, -4, { closed: true });
      b.c('resistor', 7, -4, { r: 470 });
      b.c('led', 10, 0, { color: 'blue', vf: 3 }, 1);
      b.c('ground', 0, 4);
      b.w(0, -2, 0, -4, 1, -4);
      b.w(9, -4, 10, -4, 10, -2);
      b.w(10, 2, 10, 4, 0, 4, 0, 2);
      return b.done({ dt: 5e-6, speed: 10 });
    },
  },
  {
    name: 'Half-wave rectifier',
    desc: 'A diode and a smoothing capacitor turn AC into DC.',
    build() {
      const b = builder();
      const src = b.c('ac', 0, 0, { amp: 10, f: 50 });
      b.c('diode', 3, -4);
      b.c('capacitor', 7, 0, { c: 100e-6 }, 1);
      const load = b.c('resistor', 11, 0, { r: 1000 }, 1);
      b.c('ground', 0, 4);
      b.w(0, -2, 0, -4, 1, -4);
      b.w(5, -4, 7, -4, 7, -2);
      b.w(7, -4, 11, -4, 11, -2);
      b.w(11, 2, 11, 4, 0, 4, 0, 2);
      b.w(7, 2, 7, 4);
      return b.done({ dt: 1e-5, speed: 20 }, { timeDiv: 0.01, traces: [{ id: src, kind: 'v' }, { id: load, kind: 'v' }] });
    },
  },
  {
    name: 'Bridge rectifier',
    desc: 'Mains transformer and a full-wave diode bridge.',
    build() {
      const b = builder();
      b.c('ac', 0, 0, { amp: 325, f: 50 });
      const tr = b.c('transformer', 4, 0, { l: 10, ratio: 0.05 });
      b.c('ground', 0, 2);
      b.c('diode', 8, -4, {}, 3); b.c('diode', 14, -4, {}, 3);
      b.c('diode', 8, 4, {}, 3); b.c('diode', 14, 4, {}, 3);
      b.c('capacitor', 18, 0, { c: 470e-6 }, 1);
      const load = b.c('resistor', 22, 0, { r: 1000 }, 1);
      b.c('ground', 22, 6);
      b.w(0, -2, 2, -2); b.w(0, 2, 2, 2);
      b.w(6, -2, 8, -2, 8, 2);
      b.w(14, -2, 14, 2);
      b.w(6, 2, 6, 0, 14, 0);
      b.w(8, -6, 14, -6, 18, -6, 18, -2);
      b.w(8, 6, 14, 6, 18, 6, 18, 2);
      b.w(18, -6, 22, -6, 22, -2);
      b.w(18, 6, 22, 6, 22, 2);
      return b.done({ dt: 2e-5, speed: 25 }, { timeDiv: 0.01, traces: [{ id: tr, kind: 'v' }, { id: load, kind: 'v' }] });
    },
  },
  {
    name: 'Inverting amplifier',
    desc: 'Op-amp with a gain of −4.7.',
    build() {
      const b = builder();
      const src = b.c('ac', 0, 1, { amp: 1, f: 1000 });
      b.c('resistor', 4, -1, { r: 1000 });
      b.c('resistor', 10, -4, { r: 4700 });
      b.c('opamp', 10, 0);
      const load = b.c('resistor', 17, 2, { r: 10000 }, 1);
      b.c('ground', 0, 3); b.c('ground', 7, 3); b.c('ground', 17, 4);
      b.w(0, -1, 2, -1);
      b.w(6, -1, 7, -1);
      b.w(6, -1, 6, -4, 8, -4);
      b.w(12, -4, 14, -4, 14, 0);
      b.w(13, 0, 17, 0);
      b.w(7, 1, 7, 3);
      return b.done({ dt: 2e-6, speed: 10 }, { timeDiv: 2e-4, traces: [{ id: src, kind: 'v' }, { id: load, kind: 'v' }] });
    },
  },
  {
    name: 'RLC ringing',
    desc: 'A pulse excites a damped series resonance (~500 Hz).',
    build() {
      const b = builder();
      b.c('ac', 0, 0, { wave: 'pulse', amp: 5, f: 100 });
      b.c('resistor', 3, -4, { r: 10 });
      const l = b.c('inductor', 7, -4, { l: 10e-3 });
      const c = b.c('capacitor', 11, 0, { c: 10e-6 }, 1);
      b.c('ground', 0, 4);
      b.w(0, -2, 0, -4, 1, -4);
      b.w(9, -4, 11, -4, 11, -2);
      b.w(11, 2, 11, 4, 0, 4, 0, 2);
      return b.done({ dt: 2e-6, speed: 40 }, { timeDiv: 1e-3, traces: [{ id: c, kind: 'v' }, { id: l, kind: 'i' }] });
    },
  },
  {
    name: 'MOSFET switch',
    desc: 'A clock drives an N-MOSFET that switches an LED.',
    build() {
      const b = builder();
      b.c('clock', 0, 0, { f: 2 });
      b.c('nmos', 6, 0);
      b.c('ground', 7, 2);
      b.c('led', 7, -4, { color: 'yellow' }, 1);
      b.c('resistor', 7, -8, { r: 220 }, 1);
      b.c('rail', 7, -10, { v: 5 });
      b.w(2, 0, 4, 0);
      return b.done({ dt: 1e-4, speed: 80 });
    },
  },
  {
    name: 'Half adder',
    desc: 'XOR + AND add two bits. Click the inputs.',
    build() {
      const b = builder();
      b.c('logicin', 0, 0, { label: 'A' });
      b.c('logicin', 0, 4, { label: 'B' });
      b.c('xor', 8, 1); b.c('and', 8, 7);
      b.c('logicout', 13, 1, { label: 'Sum' });
      b.c('logicout', 13, 7, { label: 'Carry' });
      b.w(2, 0, 5, 0);
      b.w(3, 0, 3, 6, 5, 6);
      b.w(2, 4, 4, 4);
      b.w(4, 4, 4, 2, 5, 2);
      b.w(4, 4, 4, 8, 5, 8);
      b.c('text', -2, -3, { text: 'Half adder — click A and B' });
      return b.done({ dt: 1e-5, speed: 10 });
    },
  },
];
