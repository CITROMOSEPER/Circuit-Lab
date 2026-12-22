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
    done(settings, scope) { return { components, wires, settings, scope }; },
  };
}

const EXAMPLE_GROUPS = ['Basics', 'Power', 'Transistors', 'Op-amps', 'Oscillators', 'Filters', 'Logic'];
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
];
