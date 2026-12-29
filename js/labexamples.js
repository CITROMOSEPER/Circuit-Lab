'use strict';
// The examples of what came later: signals and control, PLCs, power (js/examples.js has the others, and how one is made).
const EXAMPLE_ORDER = {
  Basics: ['LED and switch', 'Voltage divider', 'Wheatstone bridge', 'RC charge & discharge', 'RLC ringing', 'A circle from two sines'],
  Power: ['Half-wave rectifier', 'Bridge rectifier', 'Zener regulator'],
  'Power converters': ['Linear ±5 V supply', 'Buck converter', 'Boost converter', 'Buck-boost converter', 'Wall adapter'],
  Transistors: ['Relay driver', 'MOSFET switch', 'Common-emitter amplifier', 'JFET amplifier', 'Differential pair', 'Push-pull output stage', 'CMOS inverter'],
  'Op-amps': ['Inverting amplifier', 'Integrator', 'Schmitt trigger', 'Gain and bandwidth', 'Slew rate'],
  Oscillators: ['555 oscillator', 'Astable multivibrator', 'Relaxation oscillator', 'Wien bridge oscillator'],
  Filters: ['Sallen–Key low-pass', 'Twin-T notch'],
  Sound: ['Music through effects', 'Analog synthesizer'],
  'Modular synth': ['A first patch', 'Four drums and a bass', 'Four bars and a fill', 'Wavefolder in a cave', 'Dice for a melody', 'Inside a VCO', 'Inside a wavefolder', 'Inside a kick drum'],
  'Simulation types': ['Two tones beating', 'Bias point', 'Phasors of a series circuit', 'Zener curve', 'Band-pass curve', 'Damping, step by step', 'Two hundred filters', 'Margins of a loop'],
  'Lab exercises: insulators': ['Insulation resistance', 'Surface resistance', 'Permittivity and loss factor', 'Ceramic capacitors by frequency'],
  Logic: ['Half adder', 'Full adder', 'SR latch from NAND gates', 'Counter with display', 'Delay timers', 'Staircase light'],
  Arduino: ['Blink', 'Button and LED', 'Dimmer', 'Servo and knob', 'Rainbow', 'Distance meter', 'Motion alarm', 'Weather station', 'Wi-Fi thermometer'],
  'Arduino in blocks': ['Night light', 'Servo sweep', 'Three things at once', 'Melody from a list', 'Room thermometer', 'Reaction game'],
  'Arduino Mega': ['Eight knobs, eight lights', 'Scrolling text', 'Step sequencer'],
  'Mega in blocks': ['Chasing lights', 'Crossroads', 'Scoreboard'],
  'Raspberry Pi Pico': ['Pico dimmer', 'Pico rainbow', 'Pico weather station'],
  'Pico in blocks': ['Pico traffic light', 'Pico color knob', 'Pico parking sensor', 'Pico thermometer'],
  ESP32: ['ESP32 waveforms', 'ESP32 draws figures', 'ESP32 web switch', 'Internet weather clock', 'ESP-NOW remote', 'Bluetooth dimmer'],
  'ESP32 in blocks': ['Knob to voltage', 'Web page in blocks', 'ESP-NOW doorbell', 'Outdoor thermometer'],
  'FPGA as a schematic': ['Adder from gates', 'Adder from sheets', 'Running light', 'Counting digit', 'Two lights fading', 'Electronic dice'],
  FPGA: ['Binary counter', 'Breathing light', 'Traffic light', 'Stopwatch', 'Parking sensor'],
  'Signals and control': ['Spectrum of a noisy signal', 'Electronics and its block diagram', 'Thermostat', 'PID control loop', 'P, PI and PID side by side', 'Wind-up', 'Motor speed control', 'How far from swinging', 'Nyquist and a delay', 'Root locus', 'Digital controller'],
  'PLC and automation': ['Start and stop', 'Stairway light', 'Opening hours', 'Keep a tank filled', 'Tank level in volts', 'From tank to tank', 'Five boxes at a time', 'Red, black and silver boxes', 'Two conveyors in a row', 'Lift for three floors', 'Traffic lights'],
  'PLC in FBD': ['Start and stop, in FBD', 'Stairway light, in FBD', 'Keep a tank filled, in FBD', 'Tank level in volts, in FBD', 'Greenhouse window', 'A tank in steps', 'Five boxes at a time, in FBD', 'Red, black and silver boxes, in FBD', 'Traffic lights, in FBD'],
  'PLC in states and FBD': ['Water in batches', 'Five boxes at a time, in states and FBD', 'Traffic lights, in states and FBD', 'Lift for three floors, in states and FBD', 'MPS I: dispenser, in states and FBD', 'MPS II: turnover, in states and FBD', 'MPS III: drilling, in states and FBD', 'MPS IV: handling, in states and FBD', 'MPS V: sorting, in states and FBD', 'The whole MPS line, in states and FBD'],
  'MPS stations': ['MPS I: dispenser', 'MPS II: turnover', 'MPS III: drilling', 'MPS IV: handling', 'MPS V: sorting', 'The whole MPS line'],
  'MPS stations in FBD': ['MPS I: dispenser, in FBD', 'MPS II: turnover, in FBD', 'MPS III: drilling, in FBD', 'MPS IV: handling, in FBD', 'MPS V: sorting, in FBD', 'The whole MPS line, in FBD'],
  'Three-phase power': ['Three phases', 'Phasors of a three-phase load', 'Star and delta', 'Power factor correction', 'From 10 kV to a house', 'Starting a motor', 'A short circuit', 'One phase to ground', 'A generator alone', 'A generator on the grid', 'Six-pulse rectifier', 'The peak of a solar panel'],
};
{
  const NEW = ['Signals and control', 'PLC and automation', 'Three-phase power'];
  const SLOW = { dt: 1e-3, speed: 17, rate: 1 }, add = (group, name, desc, build, more = {}) => EXAMPLES.push({ name, group, desc, build, ...more });
  const note = (b, x, y, text) => b.c('text', x, y, { text, size: 0.9 });
  /** Setpoint → sum → controller → plant, and back: { ids }. plants: [[type, props]…], one after another. */
  const loop = (b, src, ctl, plants, o = {}) => {
    const S = b.c(src[0], 0, 0, src[1]), E = b.c('sigsum', 6, 0), C = b.c(ctl[0], 12, 0, ctl[1]); b.w(3, 0, 4, 0); b.w(8, 0, 9, 0); let x = 15; const P = [];
    for (const [t, p] of plants) { b.w(x, 0, x + 2, 0); P.push(b.c(t, x + 5, 0, p)); x += 8; }
    b.w(x, 0, x + 3, 0); b.w(x + 3, 0, x + 3, 5, 6, 5, 6, 2); if (o.show !== false) { b.w(x + 3, 0, x + 5, 0); b.c('sigmeter', x + 8, 0); } return { S, E, C, P, x };
  };
  const G = NEW[0];
  add(G, 'PID control loop', 'The controller brings a slow, swinging system to its setpoint. Change Kp, Ki and Kd while it runs', () => {
    const b = builder(), q = loop(b, ['sigstep', { t: 0.5, a: 0, b: 1 }], ['sigpid', { kp: 3, ki: 2.5, kd: 1, N: 60 }], [['sigosc', { k: 1, wn: 2, z: 0.25 }]]);
    note(b, 0, -5, 'Kp: how hard it pushes. Ki: takes away what is left of the error. Kd: brakes in time.\nBeside the play button, Loop analysis shows the margins and the root locus.');
    return b.done({ ...SLOW }, { timeDiv: 1, traces: [{ id: q.S, kind: 'v' }, { id: q.P[0], kind: 'v' }] });
  });
  add(G, 'P, PI and PID side by side', 'The same plant with three controllers: what is left over, what overshoots, what is quick', () => {
    const b = builder(), T = [], S = b.c('sigstep', -8, 0, { t: 0.2 }); b.w(-5, 0, -2, 0, 0, 0); b.w(-2, 0, -2, 10, 0, 10); b.w(-2, 10, -2, 20, 0, 20);
    [{ kp: 3, ki: 0, kd: 0 }, { kp: 3, ki: 2.4, kd: 0 }, { kp: 6, ki: 5, kd: 1.4, N: 80 }].forEach((p, i) => { const y = i * 10; b.c('sigsum', 2, y); b.w(4, y, 5, y); b.c('sigpid', 8, y, p); b.w(11, y, 13, y); T.push(b.c('sigtf', 16, y, { num: '1', den: '0.4, 1.4, 1' })); b.w(19, y, 22, y, 22, y + 5, 2, y + 5, 2, y + 2); });
    return b.done({ ...SLOW }, { timeDiv: 0.5, traces: [{ id: S, kind: 'v' }, ...T.map((id) => ({ id, kind: 'v' }))] });
  });
  add(G, 'How far from swinging', 'A loop with three lags. Its gain margin says how much more gain it can take: try the gain at 8', () => {
    const b = builder(), q = loop(b, ['sigstep', { t: 0.2 }], ['siggain', { k: 3 }], [['sigtf', { num: '1', den: '1, 3, 3, 1' }]]); note(b, 0, -5, 'Gain margin: 8 / 3, or 8.5 dB. At a gain of 8 it swings for ever, above that it grows.');
    return b.done({ ...SLOW }, { timeDiv: 1, traces: [{ id: q.P[0], kind: 'v' }] });
  }, { analysis: { mode: 'ctl', ctlView: 'bode' } });
  add('Simulation types', 'Margins of a loop', 'Loop analysis: the Bode plot of a loop with three lags, in straight lines as drawn by hand, and how far it is from swinging', () => {
    const b = builder(), q = loop(b, ['sigstep', { t: 0.2 }], ['siggain', { k: 20 }], [['siglag', { k: 1, T: 1 }], ['siglag', { k: 1, T: 0.1 }], ['siglag', { k: 1, T: 0.01 }]]);
    note(b, 0, -6, 'The gain is 20 (26 dB) up to 1 rad/s. There, at 10 and at 100 rad/s the line bends by 20 dB a decade, where the real curve is 3 dB lower.\nIt can take 15.7 dB more gain: at a gain of 122 it swings for ever.');
    return b.done({ ...SLOW }, { timeDiv: 0.5, traces: [{ id: q.S, kind: 'v' }, { id: q.P[2], kind: 'v' }] });
  }, { analysis: { mode: 'ctl', ctlView: 'bode', bodeLines: true } });
  add(G, 'Root locus', 'Where the poles go as the gain grows: at first quicker, then swinging, in the end unstable', () => {
    const b = builder(); loop(b, ['sigstep', {}], ['siggain', { k: 2 }], [['sigtf', { num: '1, 3', den: '1, 7, 14, 8, 0' }]]); return b.done({ ...SLOW });
  }, { analysis: { mode: 'ctl', ctlView: 'loc' } });
  add(G, 'Nyquist and a delay', 'A delay in the loop turns the curve round the middle, closer and closer to −1', () => {
    const b = builder(); loop(b, ['sigstep', {}], ['sigpid', { kp: 1.2, ki: 0.9, kd: 0 }], [['siglag', { k: 1, T: 1 }], ['sigdelay', { T: 0.6 }]]); return b.done({ ...SLOW });
  }, { analysis: { mode: 'ctl', ctlView: 'nyq' } });
  add(G, 'Motor speed control', 'A real motor in the loop: signals set its voltage, its encoder gives the speed back, and a load comes on at 2 s', () => {
    const b = builder(), R = b.c('sigstep', 0, 0, { t: 0.2, a: 0, b: 100 }); b.c('sigsum', 6, 0); const C = b.c('sigpid', 12, 0, { kp: 0.12, ki: 1.6, kd: 0, lim: true, lo: 0, hi: 24 }); b.c('s2v', 19, 0); const M = b.c('encmotor', 28, 0); const L = b.c('sigstep', 23, 6, { t: 2, a: 0, b: 0.15 });
    b.w(3, 0, 4, 0); b.w(8, 0, 9, 0); b.w(15, 0, 16, 0); b.w(22, -1, 24, -1); b.w(22, 1, 24, 1); b.w(26, 6, 28, 6, 28, 3); b.gnd(23, 1); b.w(32, -1, 36, -1, 36, 10, 6, 10, 6, 2); b.w(36, -1, 38, -1); b.c('sigmeter', 41, -1, { unit: 'rad/s' }); void L;
    note(b, 0, -5, 'Setpoint 100 rad/s. The integral part finds the voltage the load needs.'); return b.done({ ...SLOW }, { timeDiv: 0.5, split: true, traces: [{ id: M, kind: 'v' }, { id: C, kind: 'v' }, { id: R, kind: 'v' }] });
  });
  add(G, 'Wind-up', 'Both controllers can give at most 3. The upper one is told so; the lower one goes on adding, and overshoots', () => {
    const b = builder(), T = [], S = b.c('sigstep', -8, 0, { t: 0.2, b: 2 }); b.w(-5, 0, -2, 0, 0, 0); b.w(-2, 0, -2, 10, 0, 10);
    [true, false].forEach((lim, i) => { const y = i * 10; b.c('sigsum', 2, y); b.w(4, y, 5, y); b.c('sigpid', 8, y, { kp: 2, ki: 3, kd: 0, lim, lo: -3, hi: 3 }); b.w(11, y, 13, y); b.c('sigsat', 16, y, { lo: -3, hi: 3 }); b.w(19, y, 21, y); T.push(b.c('siglag', 24, y, { k: 1, T: 1.5 })); b.w(27, y, 30, y, 30, y + 5, 2, y + 5, 2, y + 2); });
    return b.done({ ...SLOW }, { timeDiv: 1, traces: [{ id: S, kind: 'v' }, ...T.map((id) => ({ id, kind: 'v' }))] });
  });
  add(G, 'Digital controller', 'The same controller worked out ten times a second: it looks, thinks, and holds its answer', () => {
    const b = builder(), q = loop(b, ['sigstep', { t: 0.5 }], ['sigzoh', { Ts: 0.1 }], [['sigdtf', { num: '2.2, -2', den: '1, -1', Ts: 0.1 }], ['siglag', { k: 1, T: 1 }]]); note(b, 0, -5, 'u[k] = u[k−1] + 2.2·e[k] − 2·e[k−1]\nTry a sample time of 0.8 s in both blocks.');
    return b.done({ ...SLOW }, { timeDiv: 0.5, traces: [{ id: q.P[1], kind: 'v' }, { id: q.P[0], kind: 'v' }] });
  });
  add(G, 'Thermostat', 'On below, off above: a relay with two thresholds never comes to rest, and doesn’t need to', () => {
    const b = builder(), S = b.c('sigconst', 0, 0, { v: 21 }); b.c('sigsum', 6, 0); b.w(3, 0, 4, 0); b.w(8, 0, 9, 0); const R = b.c('sigrelay', 12, 0, { on: 0.5, off: -0.5, y1: 1, y0: 0 }); b.w(15, 0, 17, 0); b.c('siggain', 20, 0, { k: 20 }); b.w(23, 0, 26, 0); b.c('sigsum', 28, 0, { s2: '+' }); const O = b.c('sigconst', 22, 6, { v: 8 }); b.w(25, 6, 28, 6, 28, 2); b.w(30, 0, 32, 0); const P = b.c('siglag', 35, 0, { k: 1, T: 20 }); b.w(38, 0, 42, 0, 42, 10, 6, 10, 6, 2); b.w(42, 0, 44, 0); b.c('sigmeter', 47, 0, { unit: '°C' }); void S; void O;
    note(b, 16, -5, 'The heater warms the room by 20 °C, slowly. Outside it is 8 °C.'); return b.done({ dt: 0.01, speed: 17, rate: 10 }, { timeDiv: 10, split: true, traces: [{ id: P, kind: 'v' }, { id: R, kind: 'v' }] });
  });
  add(G, 'Spectrum of a noisy signal', 'Two sines hidden in noise: hard to see in time, two clear lines in the spectrum', () => {
    const b = builder(); b.c('siggen', 0, -5, { f: 50, amp: 1 }); b.c('siggen', 0, 0, { f: 120, amp: 0.4 }); b.c('signoise', 0, 5, { rms: 0.8, Ts: 5e-4 }); const A = b.c('sigsum', 8, 0, { s1: '+', s2: '+', s3: '+' }); b.w(3, 0, 6, 0); b.w(3, -5, 8, -5, 8, -2); b.w(3, 5, 8, 5, 8, 2); b.w(10, 0, 13, 0); const F = b.c('sigfilter', 16, 0, { kind: 'low-pass', f: 80, q: 0.707 }); void F;
    note(b, 0, -10, 'The button with the bars above the graph switches between time and frequency.'); return b.done({ dt: 1e-4, speed: 17, rate: 0.1 }, { timeDiv: 0.1, spec: true, traces: [{ id: A, kind: 'v' }, { id: F, kind: 'v' }] });
  });
  add(G, 'Electronics and its block diagram', 'An RLC circuit, and the transfer function that describes it: one curve lies on the other', () => {
    const b = builder(); b.c('siggen', 0, 0, { wave: 'square', amp: 0.5, offset: 0.5, f: 20 }); b.w(3, 0, 5, 0, 5, -5, 6, -5); b.c('s2v', 9, -5); b.w(12, -6, 14, -6); b.r(16, -6, 20); b.c('inductor', 21, -6, { l: 0.01 }); b.w(18, -6, 19, -6); b.w(23, -6, 25, -6); b.cap(25, -4, 1e-5, 1); b.w(25, -2, 12, -2, 12, -4); b.gnd(12, -2); b.w(25, -6, 29, -6); b.w(25, -2, 29, -2, 29, -4); const V = b.c('v2s', 32, -5); b.w(5, 0, 5, 3, 13, 3); const T = b.c('sigtf', 16, 3, { num: '1', den: '1e-7, 2e-4, 1' });
    note(b, 5, 6, '1 / (LC·s² + RC·s + 1)'); return b.done({ dt: 1e-5, speed: 17, rate: 0.02 }, { timeDiv: 0.01, traces: [{ id: V, kind: 'v' }, { id: T, kind: 'v' }] });
  });

  /* ---- PLCs ---- */
  const A = NEW[1], AUTO = { dt: 1e-3, speed: 17, rate: 1 }, k = (a) => ({ c: 'no', a }), nc = (a) => ({ c: 'nc', a }), up = (a) => ({ c: 'p', a }), or = (...r) => ({ or: r }), cmp = (e) => ({ c: 'cmp', e }), coil = (a, q = '=') => ({ q, a }), calc = (e) => ({ q: 'calc', e }), ton = (a, pt) => ({ c: 'ton', a, pt }), rung = (note, s, ...o) => ({ note, s, o });
  /** A PLC with its program at (x, y). */
  const plc = (b, x, y, prog, props = {}) => b.c('plc', x, y, { ...props, prog: JSON.stringify(prog) });
  /** Net labels on pins: { pin: name } on the PLC at (x, y), or on a machine. */
  const tie = (b, x, y, map, props = {}) => { const { at, k: K } = plcPins({ props }); for (const [pin, n] of Object.entries(map)) { const [a, c] = at[K[pin]], s = Math.sign(c); b.w(x + a, y + c, x + a, y + c + s); b.net(n, x + a, y + c + s, s < 0 ? 3 : 1); } };
  const tieTo = (b, type, x, y, map, props = {}) => { const s = TYPES[type].shapeOf({ type, props: { ...defaultProps(type), ...props } }); s.terms.forEach(([a, c], i) => { const net = map[s.names[i]]; if (net) label(b, net, x, y, a, c, s.dir[i]); }); };
  const label = (b, name, x, y, a, c, [dx, dy]) => { b.w(x + a, y + c, x + a - dx, y + c - dy); b.net(name, x + a - dx, y + c - dy, dx > 0 ? 2 : dx < 0 ? 0 : dy > 0 ? 3 : 1); };
  const btn = (b, x, y, key = '', type = 'button') => { b.c(type, x, y - 3, key ? { key } : {}, 1); b.w(x, y - 1, x, y); return y - 5; };
  add(A, 'Start and stop', 'A PLC with two buttons and a lamp. Press Start and let go: the lamp stays on by its own contact. Double-tap the PLC to see its ladder', () => {
    const b = builder(); plc(b, 0, 0, { tags: { Start: 'I0.0', Stop: 'I0.1', Lamp: 'Q0.0' }, rungs: [rung('Start puts it on, its own contact keeps it on, Stop breaks it', [or([k('Start')], [k('Lamp')]), nc('Stop')], coil('Lamp'))], steps: [], trans: [] });
    const t = btn(b, -7, -6); btn(b, -5, -6); b.w(-11, -6, -11, t, -7, t); b.w(-7, t, -5, t); note(b, -7.4, t - 1.2, 'Start  ·  Stop'); b.c('lamp', -5, 11, { v: 24, p: 5 }); b.w(-9, 6, -9, 11, -7, 11); b.w(-3, 11, 9, 11, 9, 6); return b.done({ ...AUTO });
  });
  add(A, 'Stairway light', 'Each press lights the stairs for five more seconds: an off-delay timer', () => {
    const b = builder(); plc(b, 0, 0, { tags: { Button: 'I0.0', Light: 'Q0.0' }, rungs: [rung('Stays on for 5 s after the button is let go', [k('Button'), { c: 'tof', a: 'T0', pt: '5s' }], coil('Light')), rung('How long it has left, on the analog output (1 V for each second)', [], calc('AQ0 := T0 * (5 - T0.ET)'))] });
    const t = btn(b, -7, -6); b.w(-11, -6, -11, t, -7, t); b.c('lamp', -5, 11, { v: 24, p: 7 }); b.w(-9, 6, -9, 11, -7, 11); b.w(-3, 11, 9, 11); b.w(9, 6, 9, 11); b.w(7, 6, 7, 7, 14, 7); b.w(9, 11, 14, 11); const V = b.c('voltmeter', 14, 9, {}, 1); void V; return b.done({ ...AUTO });
  });
  add(A, 'Keep a tank filled', 'Water is always taken from the tank. The pump starts at the low float and stops at the high one', () => {
    const b = builder(); plc(b, 0, 0, { tags: { Low: 'I0.0', High: 'I0.1', Pump: 'Q0.0' }, rungs: [rung('Below the low float: start', [nc('Low')], coil('Pump', 'S')), rung('At the high float: stop', [k('High')], coil('Pump', 'R'))] });
    b.c('m_tank', 30, 0, { use: 5, v0: 35 }); tie(b, 0, 0, { 'I0.0': 'Low', 'I0.1': 'High', 'Q0.0': 'Pump' }); tieTo(b, 'm_tank', 30, 0, { PUMP: 'Pump', LOW: 'Low', HIGH: 'High' }); return b.done({ ...AUTO });
  });
  add(A, 'Tank level in volts', 'The level sensor gives 0 to 10 V. The program compares it with a setpoint in a memory word and opens the pump or the valve', () => {
    const b = builder(); plc(b, 0, 0, { tags: { Level: 'AI0', Setpoint: 'MW0', Pump: 'Q0.0', Valve: 'Q0.1', Lower: 'I0.0', Higher: 'I0.1' }, rungs: [rung('At the start: 50 %', [cmp('Setpoint = 0')], calc('Setpoint := 50')), rung('Each press moves it by 10 %', [up('Higher'), cmp('Setpoint < 90')], calc('Setpoint := Setpoint + 10')), rung('', [up('Lower'), cmp('Setpoint > 10')], calc('Setpoint := Setpoint - 10')), rung('10 V is 100 %', [cmp('Level * 10 < Setpoint - 1')], coil('Pump')), rung('', [cmp('Level * 10 > Setpoint + 1')], coil('Valve')), rung('The setpoint, on the analog output', [], calc('AQ0 := Setpoint / 10'))] });
    const t = btn(b, -7, -6); btn(b, -5, -6); b.w(-11, -6, -11, t, -7, t); b.w(-7, t, -5, t); note(b, -7.4, t - 1.2, 'Lower  ·  Higher'); const M = b.c('m_tank', 32, 0, { v0: 10 }); void M; tie(b, 0, 0, { AI0: 'Level', 'Q0.0': 'Pump', 'Q0.1': 'Valve', AQ0: 'Setpoint' }); tieTo(b, 'm_tank', 32, 0, { PUMP: 'Pump', VALVE: 'Valve', LEVEL: 'Level' }); return b.done({ ...AUTO });
  });
  add(A, 'Red, black and silver boxes', 'The light barrier sees red and silver, the metal sensor black and silver: from the two together the PLC knows each box, and pushes it into its own bin', () => {
    const b = builder(), kinds = ['Red', 'Black', 'Silver'], see = (i, e, m) => [{ c: e, a: 'Eye' + i }, { c: m, a: 'Metal' + i }, { c: 'tp', a: 'T' + (i - 1), pt: '400ms' }], tags = { Belt: 'Q0.0' }, pins = { 'Q0.0': 'Belt' }, mine = { BELT: 'Belt' };
    kinds.forEach((_, k) => { const i = k + 1; for (const [n, a, pin] of [['Eye' + i, `I0.${2 * k}`, 'EYE' + i], ['Metal' + i, `I0.${2 * k + 1}`, 'METAL' + i], ['Push' + i, 'Q0.' + i, 'PUSH' + i]]) { tags[n] = a; pins[a] = n; mine[pin] = n; } });
    plc(b, 0, 0, { tags, rungs: [rung('Red: only the light barrier sees it', see(1, 'no', 'nc'), coil('Push1')), rung('Black: only the metal sensor does', see(2, 'nc', 'no'), coil('Push2')), rung('Silver: both do', see(3, 'no', 'no'), coil('Push3')), rung('The belt waits until the pushers are back', [or([k('T0')], [k('T1')], [k('T2')]), { c: 'tof', a: 'T3', pt: '200ms' }], coil('M0.0')), rung('', [nc('M0.0')], coil('Belt'))] });
    b.c('m_belt', 40, 0); tie(b, 0, 0, pins); tieTo(b, 'm_belt', 40, 0, mine); return b.done({ ...AUTO });
  });
  add(A, 'Five boxes at a time', 'States and a counter: the belt runs until five boxes have left, then waits three seconds for the next crate', () => {
    const b = builder(); plc(b, 0, 0, { tags: { End: 'I0.0', Belt: 'Q0.0', Full: 'Q0.7' }, rungs: [rung('Boxes that left, counted from zero for each crate', [k('End'), { c: 'ctu', a: 'C0', pv: 5, r: 'X2' }], coil('M0.0'))], steps: [{ n: 1, name: 'Fill', x: 0, y: 0, first: true, acts: ['Belt'] }, { n: 2, name: 'Change crate', x: 0, y: 160, acts: ['Full'] }], trans: [{ from: 1, to: 2, when: 'C0' }, { from: 2, to: 1, when: 'X2.T >= 3s' }] });
    b.c('m_belt', 34, 0, { pushers: 0, every: 1.5, black: 0, silver: 0 }); tie(b, 0, 0, { 'I0.0': 'End', 'Q0.0': 'Belt' }); tieTo(b, 'm_belt', 34, 0, { BELT: 'Belt', EYEOUT: 'End' }, { pushers: 0 }); b.c('lamp', 9, 12, { v: 24, p: 5 }); b.w(5, 6, 5, 12, 7, 12); b.w(11, 12, 13, 12, 13, 8, 9, 8, 9, 6); return b.done({ ...AUTO });
  });
  add(A, 'Traffic lights', 'A chart of states drives a crossing. The side road gets its green only when a car waits there, or somebody presses WALK 1 to cross the main road', () => {
    const st = (n, name, x, y, acts) => ({ n, name, x, y, acts, ...(n === 1 ? { first: true } : {}) }), go = (from, to, when) => ({ from, to, when }), b = builder();
    plc(b, 0, 0, { tags: { Car: 'I0.0', Walk: 'I0.1', R1: 'Q0.0', Y1: 'Q0.1', G1: 'Q0.2', R2: 'Q0.3', Y2: 'Q0.4', G2: 'Q0.5', PR1: 'Q0.6', PG1: 'Q0.7', PR2: 'Q1.0', PG2: 'Q1.1', Asked: 'M0.0' }, rungs: [rung('Somebody waits: remembered until the side road has its green', [or([k('Car')], [k('Walk')]), nc('G2')], coil('Asked', 'S')), rung('', [k('G2')], coil('Asked', 'R')), rung('Red for people whenever they have no green', [nc('PG1')], coil('PR1')), rung('', [nc('PG2')], coil('PR2'))], steps: [st(1, 'Main road', 0, 0, ['G1', 'R2', 'PG2']), st(2, 'Main stops', 280, 0, ['Y1', 'R2']), st(3, 'All red', 280, 130, ['R1', 'R2', 'Y2']), st(4, 'Side road', 280, 270, ['R1', 'G2', 'PG1']), st(5, 'Side stops', 0, 270, ['R1', 'Y2']), st(6, 'All red again', 0, 130, ['R1', 'Y1', 'R2'])], trans: [go(1, 2, 'X1.T >= 5s AND Asked'), go(2, 3, 'X2.T >= 1.5s'), go(3, 4, 'X3.T >= 1s'), go(4, 5, 'X4.T >= 4s'), go(5, 6, 'X5.T >= 1.5s'), go(6, 1, 'X6.T >= 1s')] }, { dq: 10 });
    b.c('m_cross', 32, 0); tie(b, 0, 0, { 'I0.0': 'Car', 'I0.1': 'Walk', 'Q0.0': 'R1', 'Q0.1': 'Y1', 'Q0.2': 'G1', 'Q0.3': 'R2', 'Q0.4': 'Y2', 'Q0.5': 'G2', 'Q0.6': 'PR1', 'Q0.7': 'PG1', 'Q1.0': 'PR2', 'Q1.1': 'PG2' }, { dq: 10 }); tieTo(b, 'm_cross', 32, 0, { ...Object.fromEntries(['R1', 'Y1', 'G1', 'R2', 'Y2', 'G2', 'PR1', 'PG1', 'PR2', 'PG2'].map((n) => [n, n])), CAR2: 'Car', WALK1: 'Walk' }); return b.done({ ...AUTO });
  });
  add(A, 'From tank to tank', 'Two pumps fill the upper tank; its valve lets the water run on into the lower one, from OUT to IN. The PLC keeps the lower one between its floats', () => {
    const b = builder(), two = { pumps: 2, v0: 60, fill: 6, drain: 14 }, props = { relay: 'Q0.0 Q0.1' }; plc(b, 0, 0, { tags: { Low: 'I0.0', High: 'I0.1', LowUp: 'I0.2', HighUp: 'I0.3', Pump1: 'Q0.0', Pump2: 'Q0.1', Valve: 'Q0.2' }, rungs: [rung('The lower tank: open the valve at its low float, close it at the high one', [nc('Low')], coil('Valve', 'S')), rung('', [k('High')], coil('Valve', 'R')), rung('The upper tank: one pump until it is full', [nc('HighUp')], coil('Pump1')), rung('Both when it is nearly empty', [nc('LowUp')], coil('Pump2', 'S')), rung('', [k('HighUp')], coil('Pump2', 'R'))] }, props);
    b.c('m_tank', 32, -10, two); b.c('m_tank', 32, 11, { v0: 30, use: 6 }); b.w(32, -2, 32, 1);
    tie(b, 0, 0, { 'I0.0': 'Low', 'I0.1': 'High', 'I0.2': 'LowUp', 'I0.3': 'HighUp', 'Q0.0': 'Pump1', 'L0.0': '24V', 'Q0.1': 'Pump2', 'L0.1': '24V', 'Q0.2': 'Valve', '+24V': '24V' }, props);
    tieTo(b, 'm_tank', 32, -10, { PUMP1: 'Pump1', PUMP2: 'Pump2', VALVE: 'Valve', LOW: 'LowUp', HIGH: 'HighUp' }, two); tieTo(b, 'm_tank', 32, 11, { LOW: 'Low', HIGH: 'High' }); return b.done({ ...AUTO });
  });
  add(A, 'Two conveyors in a row', 'The first conveyor pushes off what its metal sensor sees; the red boxes leave it by OUT and go on at the second one, which counts them', () => {
    const b = builder(), one = { pushers: 1, name1: 'metal' }, none = { pushers: 0 }; plc(b, 0, 0, { tags: { Metal: 'I0.0', End: 'I0.1', Belt: 'Q0.0', Push: 'Q0.1', Belt2: 'Q0.2' }, rungs: [rung('A metal box in front of the pusher: push for 0.4 s', [k('Metal'), { c: 'tp', a: 'T0', pt: '400ms' }], coil('Push')), rung('The belt waits until the pusher is back', [k('T0'), { c: 'tof', a: 'T1', pt: '200ms' }], coil('M0.0')), rung('', [nc('M0.0')], coil('Belt')), rung('The second belt always runs', [], coil('Belt2')), rung('Red boxes counted at its end', [up('End')], calc('MW0 := MW0 + 1'))] });
    b.c('m_belt', 32, 0, one); b.c('m_belt', 60, 0, none); const A1 = pinsOf('m_belt', 32, 0, one), B1 = pinsOf('m_belt', 60, 0, none); b.w(...A1.OUT, ...B1.IN);
    tie(b, 0, 0, { 'I0.0': 'Metal', 'I0.1': 'End', 'Q0.0': 'Belt', 'Q0.1': 'Push', 'Q0.2': 'Belt2' }); tieTo(b, 'm_belt', 32, 0, { BELT: 'Belt', PUSH1: 'Push', METAL1: 'Metal' }, one); tieTo(b, 'm_belt', 60, 0, { BELT: 'Belt2', EYEOUT: 'End' }, none); return b.done({ ...AUTO });
  });
  /** A sheet of function blocks: each block as [id, kind, x, y, settings, comment], the connections as 'A>B', 'A.1>B.2' (output 1 of A to input 2 of B; the first is 0); 'A>B:name' is shown as a name instead of a line. */
  const sheet = (blocks, links) => ({ b: blocks.map(([id, t, x, y, p = {}, note]) => ({ id, t, x, y, p, ...(note ? { note } : {}) })), l: links.split(/\s+/).map((q) => { const [a, ...name] = q.split(':'); return [...a.split('>').flatMap((e) => { const [n, k] = e.split('.'); return [n, +(k || 0)]; }), ...(name.length ? [name.join(':')] : [])]; }) });
  const AF = 'PLC in FBD', sameIn = (n) => `The same as “${n}”, programmed with function blocks`;
  /** A circuit with every PLC’s plan written over (js/steps.js). */
  const written = (d, how) => { for (const c of d.components) if (c.type === 'plc') c.props.prog = JSON.stringify(how(JSON.parse(c.props.prog))); return d; };
  add(AF, 'Start and stop, in FBD', 'The same with function blocks: SET/RESET remembers which button came last. The lamp comes on a second later, and the screen says so', () => {
    const b = builder(); plc(b, 0, 0, { tags: { Start: 'I0.0', Stop: 'I0.1', Lamp: 'Q0.0' }, fbd: sheet([['B00', 'di', 0, 40, { a: 'Start' }], ['B01', 'di', 0, 110, { a: 'Stop' }], ['B02', 'sr', 180, 60, {}, 'which came last'], ['B03', 'timac', 350, 60, { a: '1s', c: '0s' }], ['B04', 'do', 0, 70, { a: 'Lamp' }], ['B05', 'display', 520, 160, { r: 2, c: 5, s: 'LAMP ON' }]], 'B00>B02 B01>B02.1 B02>B03 B03>B04 B03>B05') });
    const t = btn(b, -7, -6); btn(b, -5, -6); b.w(-11, -6, -11, t, -7, t); b.w(-7, t, -5, t); note(b, -7.4, t - 1.2, 'Start  ·  Stop'); b.c('lamp', -5, 11, { v: 24, p: 5 }); b.w(-9, 6, -9, 11, -7, 11); b.w(-3, 11, 9, 11, 9, 6); return b.done({ ...AUTO });
  });
  add(A, 'Opening hours', 'A ladder with a clock, a counter and a text on the screen. The light follows the opening hours, or the key Z1 on the PLC; the button counts visitors. Five minutes pass in a second', () => {
    const b = builder(), W5 = ['-', '-', '-', '-', '-'], L = (c, o, v = [], n = '') => ({ c: [...c, ...W5].slice(0, 5), o, v, ...(n ? { note: n } : {}) });
    plc(b, 0, 0, { tags: { Door: 'I0.0', Light: 'Q0.0', ByHand: 'M0.0' }, ld: { lines: [L([k('Z1')], coil('ByHand', '~'), [], 'Key Z1 changes it over'), L([k('H1')], coil('Light'), [1], 'On in the opening hours, or by hand'), { c: [k('ByHand'), null, null, null, null], o: null, v: [] }, L([k('Door')], coil('C0', 'CC'), [], 'One more visitor'), L([up('H1')], coil('C0', 'RC'), [], 'A new day: from zero'), L([], coil('TX0', 'TX'), [], 'The text is always shown'), L([k('Light')], { q: 'TL' }, [], 'and lit while the light is on')], fn: { H1: { r: [{ d: '12345', on: '08:00', off: '18:00' }, { d: '6', on: '09:00', off: '13:00' }] }, C0: { p: 100 }, TX0: { s: ['{date} {time}', 'Visitors: {C0.CV}', '', 'Z1: light by hand'] } } } }, { clock: '2026-12-28 07:30', fast: 300 });
    const t = btn(b, -7, -6); b.w(-11, -6, -11, t, -7, t); b.c('lamp', -5, 11, { v: 24, p: 7 }); b.w(-9, 6, -9, 11, -7, 11); b.w(-3, 11, 9, 11, 9, 6); return b.done({ ...AUTO });
  });
  add(AF, 'Greenhouse window', 'Function blocks with numbers and the time of day: by day the window opens when it is warm, at noon already above 10 °C, at night never. Turn the knob for the temperature. A day takes 48 seconds', () => {
    const b = builder(), day = (from, to) => ({ ev: [{ on: 1, h: from, mode: 'week', d: '1234567' }, { on: 0, h: to, mode: 'week', d: '1234567' }] }); plc(b, 0, 0, { tags: { Temp: 'AI0', Window: 'Q0.0' }, fbd: sheet([['B00', 'ai', 0, 40, { a: 'Temp' }], ['B01', 'gain', 150, 30, { a: 50, b: 255, c: -10 }, '0–10 V is −10 to 40 °C'], ['B02', 'num', 170, 130, { v: 20 }], ['B03', 'num', 170, 180, { v: 25 }], ['B04', 'trigger', 320, 100, {}, 'open above 25, closed below 20'], ['B05', 'timeprog', 320, 220, day('07:00', '21:00'), 'day'], ['B06', 'num', 170, 330, { v: 10 }], ['B07', 'compare', 320, 290, { op: '>' }], ['B08', 'timeprog', 320, 400, day('12:00', '15:00'), 'noon'], ['B09', 'and', 500, 170], ['B10', 'and', 500, 340], ['B11', 'or', 620, 240], ['B12', 'do', 0, 270, { a: 'Window' }], ['B13', 'display', 500, 20, { r: 1, c: 1, s: '' }, 'temperature'], ['B14', 'display', 640, 20, { r: 1, c: 10, w: 'time' }], ['B15', 'display', 640, 390, { r: 3, c: 1, s: 'Window open' }]], 'B00>B01.1 B01>B13.1 B01>B04.1 B02>B04.2 B03>B04.3 B01>B07.1 B06>B07.2 B04>B09 B05>B09.1 B07>B10 B08>B10.1 B09>B11 B10>B11.1 B11>B12 B11>B15') }, { clock: '2026-12-28 05:00', fast: 1800 });
    b.c('rail', 15, -14, { v: 10 }); b.c('pot', 15, -11, {}, 1); const q = pinsOf('pot', 15, -11, {}, 1), R1 = pinsOf('rail', 15, -14, {}), at = plcPins({ props: defaultProps('plc') }), [ax, ay] = at.at[at.k.AI0]; b.w(...Object.values(R1)[0], ...q[0]); b.w(...q[2], ax, q[2][1], ax, ay); b.w(...q[1], q[1][0], q[1][1] + 1); b.gnd(q[1][0], q[1][1] + 1); b.c('lamp', -5, 11, { v: 24, p: 5 }); b.w(-9, 6, -9, 11, -7, 11); b.w(-3, 11, 9, 11, 9, 6); return b.done({ ...AUTO });
  });
  add(AF, 'A tank in steps', 'A chart of steps among the function blocks, as Zelio’s SFC: fill, let it settle for three seconds, empty, and again. Press Start once', () => {
    const b = builder(); plc(b, 0, 0, { tags: { Low: 'I0.0', High: 'I0.1', Start: 'I0.2', Pump: 'Q0.0', Valve: 'Q0.1' }, fbd: sheet([['B00', 'di', 0, 40, { a: 'Start' }], ['B01', 'di', 0, 150, { a: 'High' }], ['B02', 'di', 0, 380, { a: 'Low' }], ['B03', 'init', 220, 30, {}, 'waits'], ['B04', 'step', 220, 130, {}, 'fills'], ['B05', 'step', 220, 240, {}, 'settles'], ['B06', 'timac', 380, 230, { a: '3s', c: '0s' }], ['B07', 'not', 130, 370], ['B08', 'step', 220, 350, {}, 'empties'], ['B09', 'do', 0, 130, { a: 'Pump' }], ['B10', 'do', 0, 350, { a: 'Valve' }]], 'B00>B03.2 B03.1>B04 B01>B04.2 B04.1>B05 B05>B06 B06>B05.2 B05.1>B08 B02>B07 B07>B08.2 B08.1>B04.1 B04>B09 B08>B10') });
    const t = btn(b, -3, -6); b.w(-11, -6, -11, t, -3, t); note(b, -3.4, t - 1.2, 'Start'); b.c('m_tank', 32, 0, { v0: 10 }); tie(b, 0, 0, { 'I0.0': 'Low', 'I0.1': 'High', 'Q0.0': 'Pump', 'Q0.1': 'Valve' }); tieTo(b, 'm_tank', 32, 0, { PUMP: 'Pump', VALVE: 'Valve', LOW: 'Low', HIGH: 'High' }); return b.done({ ...AUTO });
  });
  add(A, 'Lift for three floors', 'Calls are remembered in ladder, the ride is a chart of states. Tap the call buttons at the floors', () => {
    const st = (n, name, x, y, acts) => ({ n, name, x, y, acts, ...(n === 1 ? { first: true } : {}) }), go = (from, to, when) => ({ from, to, when }), b = builder(), fl = [1, 2, 3], I = {}, tags = { Up: 'Q0.0', Down: 'Q0.1', Open: 'Q0.2', Close: 'Q0.3', Closed: 'I0.6', Opened: 'I0.7', Floor: 'MW0', Above: 'M1.0', Below: 'M1.1', Here: 'M1.2' }; fl.forEach((n) => { tags['F' + n] = `I0.${n - 1}`; tags['B' + n] = `I0.${n + 2}`; tags['Call' + n] = `M0.${n}`; I[`I0.${n - 1}`] = 'F' + n; I[`I0.${n + 2}`] = 'B' + n; });
    plc(b, 0, 0, { tags, rungs: [...fl.map((n) => rung(n === 1 ? 'Which floor it is at, or was last' : '', [k('F' + n)], calc(`Floor := ${n}`))), ...fl.map((n) => rung(n === 1 ? 'A call is remembered until the door opens there' : '', [k('B' + n)], coil('Call' + n, 'S'))), ...fl.map((n) => rung('', [k('X4'), k('F' + n)], coil('Call' + n, 'R'))), rung('Is there a call above, below, or here?', [or([k('Call2'), cmp('Floor < 2')], [k('Call3'), cmp('Floor < 3')]), k('Closed'), nc('Here')], coil('Above')), rung('', [or([k('Call1'), cmp('Floor > 1')], [k('Call2'), cmp('Floor > 2')]), k('Closed'), nc('Here')], coil('Below')), rung('', [or(...fl.map((n) => [k('F' + n), k('Call' + n)]))], coil('Here'))],
      steps: [st(1, 'Wait', 0, 0, []), st(2, 'Going up', -210, 140, ['Up']), st(3, 'Going down', 210, 140, ['Down']), st(4, 'Door opens', 0, 280, ['Open']), st(5, 'Door is open', 0, 410, []), st(6, 'Door closes', 280, 410, ['Close'])], trans: [go(1, 4, 'Here'), go(1, 2, 'Above'), go(1, 3, 'Below'), go(2, 4, 'Here'), go(3, 4, 'Here'), go(4, 5, 'Opened'), go(5, 6, 'X5.T >= 2s'), go(6, 4, 'Here'), go(6, 1, 'Closed')] });
    b.c('m_lift', 32, 0); tie(b, 0, 0, { ...I, 'I0.6': 'Closed', 'I0.7': 'Opened', 'Q0.0': 'Up', 'Q0.1': 'Down', 'Q0.2': 'Open', 'Q0.3': 'Close' }); tieTo(b, 'm_lift', 32, 0, { UP: 'Up', DOWN: 'Down', OPEN: 'Open', CLOSE: 'Close', OPENED: 'Opened', F1: 'F1', F2: 'F2', F3: 'F3', B1: 'B1', B2: 'B2', B3: 'B3', CLOSED: 'Closed' }); return b.done({ ...AUTO });
  });

  /* ---- a chart of states, with function blocks beside it ---- */
  const AS = 'PLC in states and FBD', statesOf = (n) => `The same as “${n}”: the order of things is a chart of states, the logic beside it function blocks`;
  for (const n of ['Five boxes at a time', 'Traffic lights']) { const e = EXAMPLES.find((q) => q.name === n && q.group === A); add(AS, `${n}, in states and FBD`, statesOf(n), () => written(e.build(), asChart)); }
  add(AS, 'Water in batches', 'The chart says what comes after what: fill, settle, empty. The blocks beside it switch the plant on, compare the level, and count the batches. Three batches, then it stops: Start begins again', () => {
    const b = builder(), st = (n, name, x, y, acts) => ({ n, name, x, y, acts, ...(n === 1 ? { first: true } : {}) }), go = (from, to, when) => ({ from, to, when });
    plc(b, 0, 0, { tags: { Start: 'I0.0', Stop: 'I0.1', Level: 'AI0', Pump: 'Q0.0', Valve: 'Q0.1', Lamp: 'Q0.2', On: 'M0.0', Full: 'M0.1', Empty: 'M0.2' },
      steps: [st(1, 'Wait', 0, 0, []), st(2, 'Fill', 280, 0, ['Pump']), st(3, 'Settle', 280, 150, []), st(4, 'Empty it', 0, 150, ['Valve'])], trans: [go(1, 2, 'On'), go(2, 3, 'Full'), go(3, 4, 'X3.T >= 2s'), go(4, 1, 'Empty')],
      fbd: sheet([['B00', 'di', 0, 40, { a: 'Start' }], ['B01', 'di', 0, 110, { a: 'Stop' }], ['B02', 'di', 0, 220, { a: 'X4' }, 'state 4: a batch leaves'], ['B03', 'ai', 0, 370, { a: 'Level' }], ['B04', 'count', 200, 200, { p: 3 }, 'three batches'], ['B05', 'or', 370, 100], ['B06', 'sr', 510, 40, {}, 'the plant is on'], ['B07', 'do', 0, 40, { a: 'On' }], ['B08', 'num', 200, 330, { v: 204 }, '80 % of 255'], ['B09', 'num', 200, 460, { v: 51 }, '20 % of 255'], ['B10', 'compare', 510, 320, { op: '>=' }], ['B11', 'compare', 510, 430, { op: '<=' }], ['B12', 'do', 0, 330, { a: 'Full' }], ['B13', 'do', 0, 440, { a: 'Empty' }], ['B14', 'do', 0, 110, { a: 'Lamp' }], ['B15', 'display', 510, 180, { r: 2, c: 10, s: '' }], ['B16', 'display', 660, 180, { r: 2, c: 1, s: 'Batches' }]], 'B00>B06 B00>B04.2 B01>B05 B02>B04 B04>B05.1 B05>B06.1 B06>B07 B06>B14 B04.1>B15.1 B03>B10.1 B08>B10.2 B03>B11.1 B09>B11.2 B10>B12 B11>B13') });
    const t = btn(b, -7, -6); btn(b, -5, -6); b.w(-11, -6, -11, t, -7, t); b.w(-7, t, -5, t); note(b, -7.4, t - 1.2, 'Start  ·  Stop'); b.c('m_tank', 32, 0, { v0: 10, fill: 20, drain: 20 }); tie(b, 0, 0, { AI0: 'Level', 'Q0.0': 'Pump', 'Q0.1': 'Valve', 'Q0.2': 'Lamp' }); tieTo(b, 'm_tank', 32, 0, { PUMP: 'Pump', VALVE: 'Valve', LEVEL: 'Level' }); b.c('lamp', -5, 14, { v: 24, p: 5 }); b.net('Lamp', -7, 14, 2); b.gnd(-3, 14); return b.done({ ...AUTO });
  });
  { const lift = EXAMPLES.find((q) => q.name === 'Lift for three floors' && q.group === A), fl = [1, 2, 3], F = [], L = []; let y = 30;
    fl.forEach((n) => { F.push([`B0${n}`, 'di', 0, y, { a: 'B' + n }], [`B1${n}`, 'di', 0, y + 60, { a: 'F' + n }], [`B2${n}`, 'and', 190, y + 40, {}, n === 1 ? 'the door opens there' : ''], [`B3${n}`, 'sr', 330, y, {}, `call for floor ${n}`], [`B4${n}`, 'and', 490, y + 10]); L.push(`B0${n}>B3${n}`, `B1${n}>B2${n}`, `B07>B2${n}.1:X4`, `B2${n}>B3${n}.1`, `B3${n}>B4${n}`, `B1${n}>B4${n}.1:F${n}`, `B4${n}>B50.${n - 1}`); y += 140; });
    F.push(['B07', 'di', 0, y, { a: 'X4' }, 'state 4'], ['B08', 'di', 0, y + 150, { a: 'Closed' }], ['B50', 'or', 640, 150, {}, 'a call where it stands'], ['B51', 'do', 0, 170, { a: 'Here' }], ['B52', 'not', 640, y + 10],
      ['B60', 'sr', 190, y + 30, {}, 'was last at floor 1'], ['B61', 'sr', 190, y + 130, {}, 'was last at floor 3'], ['B62', 'or', 40 + 150, y + 220], ['B63', 'or', 330, y + 230], ['B64', 'not', 330, y + 60], ['B65', 'not', 330, y + 150], ['B70', 'and', 490, y], ['B71', 'and', 490, y + 110], ['B72', 'and', 490, y + 220], ['B73', 'and', 490, y + 330], ['B74', 'or', 640, y + 80], ['B75', 'or', 640, y + 260], ['B76', 'and', 780, y + 70], ['B77', 'and', 780, y + 250], ['B78', 'do', 0, y + 90, { a: 'Above' }], ['B79', 'do', 0, y + 270, { a: 'Below' }]);
    L.push('B50>B51', 'B50>B52:here', 'B11>B60:F1', 'B12>B62:F2', 'B13>B62.1:F3', 'B62>B60.1', 'B13>B61:F3', 'B11>B63:F1', 'B12>B63.1:F2', 'B63>B61.1', 'B60>B64', 'B61>B65', 'B32>B70:call2', 'B60>B70.1', 'B33>B71:call3', 'B65>B71.1', 'B31>B72:call1', 'B64>B72.1', 'B32>B73:call2', 'B61>B73.1:top', 'B70>B74', 'B71>B74.1', 'B72>B75', 'B73>B75.1', 'B74>B76', 'B08>B76.1:closed', 'B52>B76.2', 'B75>B77', 'B08>B77.1:closed', 'B52>B77.2', 'B76>B78', 'B77>B79');
    add(AS, 'Lift for three floors, in states and FBD', statesOf('Lift for three floors'), () => written(lift.build(), (P) => ({ tags: Object.fromEntries(Object.entries(P.tags).filter(([k]) => !/^(Call|Floor)/.test(k))), steps: P.steps, trans: P.trans, fbd: sheet(F, L.join(' ')) }))); }

  /* ---- those before, in FBD ---- */
  for (const n of ['Keep a tank filled', 'Five boxes at a time', 'Red, black and silver boxes', 'Traffic lights']) { const e = EXAMPLES.find((q) => q.name === n && q.group === A); add(AF, `${n}, in FBD`, sameIn(n), () => written(e.build(), asBlocks)); }
  const redone = (n, fbd, tags) => { const e = EXAMPLES.find((q) => q.name === n && q.group === A); add(AF, `${n}, in FBD`, sameIn(n), () => written(e.build(), () => ({ tags, fbd }))); };
  redone('Stairway light', sheet([['B00', 'di', 0, 60, { a: 'Button' }], ['B01', 'timac', 170, 50, { a: '0s', c: '5s' }, 'goes off 5 s later'], ['B02', 'do', 0, 50, { a: 'Light' }], ['B03', 'gain', 330, 140, { a: -1023, b: 100, c: 512 }, 'time left, 1 V a second'], ['B04', 'mux', 480, 120], ['B05', 'ao', 0, 140, { a: 'AQ0', s: '1023' }]], 'B00>B01 B01>B02 B01.1>B03.1 B01>B04 B03>B04.2 B04>B05'), { Button: 'I0.0', Light: 'Q0.0' });
  redone('Tank level in volts', sheet([['B00', 'di', 0, 40, { a: 'Higher' }], ['B01', 'di', 0, 110, { a: 'Lower' }], ['B02', 'ai', 0, 330, { a: 'Level' }], ['B03', 'and', 260, 20], ['B04', 'and', 260, 120], ['B05', 'status', 260, 210], ['B06', 'num', 260, 330, { v: 5 }, 'at first 50 %'], ['B07', 'updown', 400, 70, {}, 'the setpoint, 10 % a step'], ['B08', 'num', 400, -50, { v: 9 }], ['B09', 'compare', 540, 20, { op: '<' }, 'not above 90 %'], ['B10', 'num', 400, 240, { v: 1 }], ['B11', 'compare', 540, 130, { op: '>' }, 'not below 10 %'], ['B12', 'gain', 540, 240, { a: 255, b: 10, c: 0 }, '100 % is 255'], ['B13', 'gain', 540, 340, { a: 1023, b: 10, c: 0 }], ['B14', 'num', 540, 440, { v: 2 }], ['B15', 'addsub', 690, 180], ['B16', 'addsub', 690, 310], ['B17', 'compare', 850, 170, { op: '<' }, 'too low'], ['B18', 'compare', 850, 300, { op: '>' }, 'too high'], ['B19', 'do', 0, 180, { a: 'Pump' }], ['B20', 'do', 0, 310, { a: 'Valve' }], ['B21', 'ao', 0, 420, { a: 'AQ0', s: '1023' }], ['B22', 'gain', 690, 20, { a: 10, b: 1, c: 0 }], ['B23', 'display', 850, 30, { r: 2, c: 12, s: '' }], ['B24', 'display', 850, 420, { r: 2, c: 1, s: 'Setpoint %' }]].map(([id, t, x, ...q]) => [id, t, x + (x > 840 ? 190 : x > 680 ? 150 : x > 530 ? 70 : 0), ...q]), 'B00>B03 B09>B03.1:<90 B01>B04 B11>B04.1:>10 B03>B07 B04>B07.1 B05.2>B07.3 B06>B07.4 B07.1>B09.1:steps B08>B09.2 B07.1>B11.1:steps B10>B11.2 B07.1>B12.1:steps B07.1>B13.1:steps B12>B15.1:want B14>B15.3:margin B12>B16.1:want B14>B16.2:margin B02>B17.1:level B15>B17.2 B02>B18.1:level B16>B18.2 B17>B19 B18>B20 B13>B21:volts B07.1>B22.1:steps B22>B23.1'), { Level: 'AI0', Pump: 'Q0.0', Valve: 'Q0.1', Lower: 'I0.0', Higher: 'I0.1' });

  /* ---- the MPS stations ---- (js/mps.js; each with the plan of its program, a chart of states with rungs beside it, which js/steps.js writes as a ladder and as function blocks; and its signals in the order of its PLC's pins: inputs, then outputs. In the line, each tells the one
     before it when it is ready for a part (ready), and is told so itself as NextReady) */
  const M = 'MPS stations', MF = 'MPS stations in FBD', S = (list) => list.map(([name, x, y, ...acts], i) => ({ n: i + 1, name, x, y, acts, ...(i ? {} : { first: true }) })), T = (...l) => l.map(([from, to, when]) => ({ from, to, when }));
  const MPS = [
    { type: 'mps1', I: { NoParts: 'NOPARTS', PusherIn: 'PUSHERATIN', PusherOut: 'PUSHERATOUT', AtPickup: 'ARMATIN', AtNext: 'ARMATOUT', Sucked: 'VACUUMOK' }, Q: { Push: 'PUSHEROUT', ToPickup: 'ARMIN', ToNext: 'ARMOUT', Vacuum: 'VACUUM', BlowOff: 'BLOWOFF' },
      prog: (free) => ({ rungs: [], steps: S([['Arm out of the way', 0, 0, 'ToNext'], ['Push a part out', 0, 130, 'Push'], ['Arm to the part', 0, 260, 'ToPickup'], ['Suck', 280, 260, 'Vacuum'], ['Carry', 280, 130, 'ToNext', 'Vacuum'], ['Let go', 280, 0, 'BlowOff']]), trans: T([1, 2, 'AtNext AND PusherIn AND NOT NoParts'], [2, 3, 'PusherOut'], [3, 4, 'AtPickup AND PusherIn'], [4, 5, 'Sucked'], [4, 1, 'X4.T >= 2s AND NOT Sucked'], [5, 6, `AtNext${free}`], [6, 1, 'X6.T >= 300ms']) }) },
    { type: 'mps2', ready: 'NOT Part AND NOT (X3 OR X4 OR X5 OR X6 OR X7)', I: { AtLeft: 'ATLEFT', AtRight: 'ATRIGHT', Closed: 'CLOSED', Open: 'OPEN', Up: 'UP', Down: 'DOWN', Part: 'PART', RightWayUp: 'RIGHTWAYUP', AtPickup: 'ARMATIN', AtNext: 'ARMATOUT', Sucked: 'VACUUMOK' }, Q: { TurnLeft: 'TURNLEFT', TurnRight: 'TURNRIGHT', Grip: 'GRIP', LiftUp: 'LIFTUP', LiftDown: 'LIFTDOWN', ToPickup: 'ARMIN', ToNext: 'ARMOUT', Vacuum: 'VACUUMIN', BlowOff: 'VACUUMOUT' },
      prog: (free) => ({ rungs: [], steps: S([['Wait for a part', 0, 0, 'ToNext', 'LiftDown'], ['Grip', 280, 0, 'Grip'], ['Lift', 280, 130, 'Grip', 'LiftUp'], ['Turn to the right', 140, 270, 'Grip', 'TurnRight'], ['Turn to the left', 420, 270, 'Grip', 'TurnLeft'], ['Lower', 280, 410, 'Grip', 'LiftDown'], ['Let go', 0, 410], ['Arm to the part', -280, 410, 'ToPickup'], ['Suck', -280, 270, 'Vacuum'], ['Carry', -280, 130, 'ToNext', 'Vacuum'], ['Blow off', -280, 0, 'BlowOff']]),
        trans: T([1, 2, 'AtNext AND Down AND Part AND NOT RightWayUp'], [1, 8, 'AtNext AND Part AND RightWayUp'], [2, 3, 'Closed'], [3, 4, 'Up AND AtLeft'], [3, 5, 'Up AND AtRight'], [4, 6, 'AtRight'], [5, 6, 'AtLeft'], [6, 7, 'Down'], [7, 8, 'Open'], [8, 9, 'AtPickup'], [9, 10, 'Sucked'], [10, 11, `AtNext${free}`], [11, 1, 'X11.T >= 300ms']) }) },
    { type: 'mps3', ready: 'NOT PartAt1 AND NOT X2', I: { InPosition: 'TABLEINPOSITION', PartAt1: 'PARTAT1', PartAt3: 'PARTAT3', HoleOnTop: 'HOLEONTOP', Up: 'UP', Down: 'DOWN' }, Q: { Turn: 'TURNTABLE', Eject: 'EJECT', Test: 'TESTDOWN', Clamp: 'CLAMP', Lower: 'DRILLLOWER', Raise: 'DRILLRAISE', Drill: 'DRILLON' },
      tags: { At2: 'M0.0', At4: 'M0.1', Good2: 'M0.2', Good3: 'M0.3', Drilled: 'M0.4', DrillIt: 'M0.5', Ejecting: 'M0.6' }, prog: (free) => ({
        rungs: [rung('Place 2: is the hole on top? Remembered for the next step', [k('Work'), { c: 'tp', a: 'T2', pt: '700ms' }, k('At2')], coil('Test')), rung('', [k('Test'), k('HoleOnTop')], coil('Good2', 'S')), rung('Place 3: only what lay the right way up is drilled', [k('Work'), k('PartAt3'), k('Good3'), nc('Drilled')], coil('DrillIt')), rung('', [or([k('DrillIt')], [k('Work'), nc('Up')])], coil('Clamp')), rung('', [k('Clamp')], coil('Drill')), rung('Once the clamp holds it: down, and up again', [k('DrillIt'), ton('T0', '400ms')], coil('Lower')), rung('', [k('Lower'), k('Down')], coil('Drilled', 'S')), rung('', [nc('Lower')], coil('Raise')), rung('Place 4: out with it, for half a second', [k('Work'), k('At4'), ...(free ? [k('NextReady')] : [])], coil('Ejecting', 'S')), rung('', [k('Ejecting')], coil('Eject')), rung('', [k('Eject'), ton('T1', '500ms')], coil('At4', 'R'), coil('Ejecting', 'R'))],
        steps: S([['Wait for a part', 0, 0], ['Turn by 60°', 0, 140, 'At4 := PartAt3', 'Good3 := Good2', 'At2 := PartAt1', 'Turn'], ['Test, drill, push out', 0, 340, 'Good2 := 0', 'Drilled := 0']]), trans: T([1, 2, 'X1.T >= 300ms AND Up AND (PartAt1 OR At2 OR PartAt3)'], [2, 3, 'X2.T >= 400ms AND InPosition'], [3, 1, 'X3.T >= 1s AND Up AND NOT DrillIt AND NOT At4']) }), more: { Work: 'X3' } },
    { type: 'mps4', ready: 'NOT Part', I: { AtPickup: 'ATPICKUP', AtSlide: 'ATSLIDE', AtNext: 'ATOUT', Up: 'ATUP', Down: 'ATDOWN', Laser: 'LASER', Metal: 'METAL', RightWayUp: 'RIGHTWAYUP', Hole: 'HOLE', Part: 'PART' }, pick: ['Red', 'Black', 'Silver', 'UpsideDown', 'NoHole'], on: ['Black'], Q: { ToPickup: 'TOPICKUP', ToNext: 'TOOUT', OpenIt: 'GRIPPEROPEN', Lower: 'GRIPPERDOWN' }, tags: { Out: 'M0.0', IsRed: 'M0.1', IsBlack: 'M0.2', IsSilver: 'M0.3' },
      prog: (free) => ({ rungs: [rung('Which colour is it? A black part gives no light back, only a silver one is metal', [k('Laser'), nc('Metal')], coil('IsRed')), rung('', [k('Laser'), k('Metal')], coil('IsSilver')), rung('', [nc('Laser')], coil('IsBlack')), rung('Does a switch say that such a part goes onto the slide? Looked at before it is lifted', [k('X3'), or([k('IsRed'), k('Red')], [k('IsBlack'), k('Black')], [k('IsSilver'), k('Silver')], [nc('RightWayUp'), k('UpsideDown')], [nc('Hole'), k('NoHole')]), k('Part')], coil('Out', 'S')), rung('Forgotten when the next one is fetched', [k('X1')], coil('Out', 'R'))],
        steps: S([['To the pickup', 0, 0, 'ToPickup', 'OpenIt'], ['Down', 0, 130, 'OpenIt', 'Lower'], ['Look at it', 0, 260, 'OpenIt', 'Lower'], ['Grip', 0, 390, 'Lower'], ['Up', 0, 520], ['To the slide', -280, 520, 'ToNext'], ['Drop', -280, 130, 'OpenIt'], ['To the next station', 280, 520, 'ToNext'], ['Lower', 280, 390, 'Lower'], ['Let go', 280, 260, 'Lower', 'OpenIt'], ['Up again', 280, 0, 'OpenIt']]),
        trans: T([1, 2, 'AtPickup AND Up AND Part'], [2, 3, 'Down'], [3, 4, 'X3.T >= 200ms'], [4, 5, 'X4.T >= 400ms'], [5, 6, 'Up AND Out'], [5, 8, 'Up AND NOT Out'], [6, 7, 'AtSlide'], [7, 1, 'X7.T >= 300ms'], [8, 9, `AtNext${free}`], [9, 10, 'Down'], [10, 11, 'X10.T >= 300ms'], [11, 1, 'Up']) }) },
    { type: 'mps5', ready: 'NOT Part', I: { Part: 'PART', Metal: 'METAL', NotBlack: 'NOTBLACK', Gate1In: 'GATE1ATIN', Gate1Out: 'GATE1ATOUT', Gate2In: 'GATE2ATIN', Gate2Out: 'GATE2ATOUT', Full: 'SLIDEFULL' }, Q: { StopBack: 'STOPPERBACK', Gate1: 'GATE1OUT', Gate2: 'GATE2OUT', Belt: 'BELTON' }, tags: { Red: 'M0.0', Silver: 'M0.1', Waiting: 'MW0' },
      prog: () => ({ rungs: [rung('The belt always runs', [], coil('Belt')), rung('Parts that came in, and are not sorted yet', [up('Part')], calc('Waiting := Waiting + 1')), rung('Gate 1 takes the red ones, gate 2 the silver ones; the black ones go on to the end', [k('Red')], coil('Gate1')), rung('', [k('Silver')], coil('Gate2'))],
        steps: S([['Wait for a part', 0, 0], ['To the stopper', 0, 130], ['Which is it?', 0, 260, 'Silver := Metal', 'Red := NotBlack AND NOT Metal'], ['Let it through', 280, 260, 'StopBack', 'Waiting := Waiting - 1'], ['On its way', 280, 0]]), trans: T([1, 2, 'Waiting > 0'], [2, 3, 'X2.T >= 1.2s'], [3, 4, '(Gate1Out OR Gate1In AND NOT Red) AND (Gate2Out OR Gate2In AND NOT Silver) AND NOT Full'], [4, 5, 'X4.T >= 250ms'], [5, 1, 'X5.T >= 3.2s']) }) },
  ];
  /** What happens at each, in the order of its program's states. */
  const TOLD = [
    'What happens here\n1  The arm swings out of the way\n2  The pusher moves the lowest part out of the magazine\n3  The arm comes back, and its suction cup takes hold of the part\n4  VACUUM OK tells that it holds: the arm carries it to the next station\n5  A puff of air lets it go\nSelect the station: buttons in the side panel put parts into its magazine.',
    'What happens here\n1  A part arrives. PART sees it, RIGHT WAY UP tells how it lies\n2  If it is upside down, the gripper takes it and the lift raises it\n3  It is turned by 180°, lowered, and let go\n4  The arm carries it on with its suction cup\nA part that lies the right way up goes straight to step 4.',
    'What happens here\nEach step of the table brings four parts one place further, and four things are done at the same time:\n1  a new part comes in\n2  a probe tests whether the hole is on top; the PLC remembers it for the next place\n3  if it was, the part is clamped and drilled\n4  the finished part is pushed out\nThen, when all are ready, the table turns again.',
    'What happens here\n1  The gripper fetches a part, and looks at it before it lifts it\n2  The laser sees red and silver, the metal sensor only silver: neither means black\n3  The sensors below tell whether it lies the right way up, and whether it has a hole\n4  If a switch is on for such a part, it goes onto the slide; the others go on\nTap the switches: they choose what is taken out.',
    'What happens here\n1  The belt brings a part to the stopper\n2  Two sensors tell its colour, and the PLC sets a gate: gate 1 for red, gate 2 for silver\n3  The stopper lets one part through\n4  The gate leads it onto its slide; a black one passes both and lands on the last\nWhen a slide is full, the stopper waits. Tap a slide to empty it.',
  ], tale = (b, i, x, y, top) => b.c('text', x, y, { text: TOLD[i], size: 0.9, ...(top ? { valign: 'bottom' } : {}) });
  /** A station at (x, y) and its PLC at (px, py), joined by net labels: pre before each name (in the line, every station's are its own), next: does another one follow? */
  const mps = (b, i, x, y, px, py, pre = '', next = false, props = {}) => {
    const q = MPS[i], ready = pre && q.ready, I = Object.entries(q.I), Q = Object.entries(q.Q), tags = {}, on = {}, mine = {}; I.forEach(([n, pin], j) => { const a = plcBits('I', j); tags[n] = a; on[a] = pre + n; mine[pin] = pre + n; }); Q.forEach(([n, pin], j) => { const a = plcBits('Q', j); tags[n] = a; on[a] = pre + n; mine[pin] = pre + n; }); if (next) { const a = plcBits('I', I.length); tags.NextReady = a; on[a] = `${i + 2}.Ready`; } if (ready) { const a = plcBits('Q', Q.length); tags.Ready = a; on[a] = pre + 'Ready'; }
    const n0 = I.length + (next ? 1 : 0); (q.pick || []).forEach((n, j) => { const a = plcBits('I', n0 + j); tags[n] = a; on[a] = pre + n; });
    const size = { di: Math.max(8, n0 + (q.pick?.length || 0)), dq: Math.max(8, Q.length + (ready ? 1 : 0)), ai: 0, aq: 0 }, P = q.prog(next ? ' AND NextReady' : ''); if (ready) P.rungs.push(rung('Tells the station before it that it may hand over a part', [cmp(ready)], coil('Ready'))); plc(b, px, py, { tags: { ...tags, ...q.tags, ...q.more }, ...P }, size); b.c(q.type, x, y, props); tie(b, px, py, q.pick ? { ...on, '+24V': pre + '24V' } : on, size); tieTo(b, q.type, x, y, mine, props);
    // (the switches that choose what is taken out: a row of them below, all from the PLC's 24 V)
    if (q.pick) { const X = pre ? px - 10 : x - 12, Y = pre ? py + 21 : y + 27; note(b, X - 1, Y - 5.6, 'These go onto the slide:'); b.net(pre + '24V', X - 2, Y - 3, 2); b.w(X - 2, Y - 3, X, Y - 3); q.pick.forEach((n, j) => { const u = X + 5 * j; if (j) b.w(u - 5, Y - 3, u, Y - 3); b.w(u, Y - 3, u, Y - 2); b.c('switch', u, Y, { closed: q.on.includes(n) }, 1); b.w(u, Y + 2, u, Y + 3); b.net(pre + n, u, Y + 3, 1); }); }
  };
  /** An example in both languages. */
  const twice = (name, desc, build) => { add(M, name, desc, () => written(build(), asLadder)); add(AS, `${name}, in states and FBD`, statesOf(name), () => written(build(), asChart)); add(MF, `${name}, in FBD`, sameIn(name), () => written(build(), asBlocks)); };
  const single = (i, name, desc) => twice(name, desc, () => { const b = builder(); mps(b, i, i === 3 ? 60 : 46, 0, 0, 0); tale(b, i, -13, 18); return b.done({ ...AUTO }); });
  single(0, 'MPS I: dispenser', 'The first of five stations as in a school’s automation lab. A pusher takes parts out of a magazine, and an arm with a suction cup hands them on. Select the station to put parts into its magazine');
  single(1, 'MPS II: turnover', 'Some parts come in upside down. The gripper lifts those and turns them over, and the arm hands all of them on the right way up');
  single(2, 'MPS III: drilling', 'A rotary table with four places at work at the same time. The program remembers what the probe found, and drills only the parts whose hole is on top');
  single(3, 'MPS IV: handling', 'A gripper on an axis tells the parts apart by their colour, by which way up they lie and by their hole. Five switches choose which go onto the slide');
  single(4, 'MPS V: sorting', 'A stopper, two sensors and two gates: red, silver and black parts each onto their own slide. Tap a slide to empty it');
  twice('The whole MPS line', 'All five stations, each with a PLC of its own. The parts go from OUT to IN: dispensed, turned the right way up, drilled, the black ones taken out, and the rest sorted. Each tells the one before it when it is ready for the next part', () => {
    const b = builder(), X = (i) => 52 * i, out = [1, 1, 1, 5], into = [0, -7, 1, 5, -2];
    MPS.forEach((_, i) => mps(b, i, X(i), 0, X(i) - 4, 32, `${i + 1}.`, i < 4)); out.forEach((y, i) => { const a = X(i) + 22, z = X(i + 1) - 22, m = (a + z) / 2, q = into[i + 1]; if (q === y) b.w(a, y, z, y); else b.w(a, y, m, y, m, q, z, q); }); TOLD.forEach((_, i) => tale(b, i, X(i) - 21, -21, true)); return b.done({ ...AUTO, dt: 2e-3 });
  });

  /* ---- three-phase power ---- (its parts have their lines at y = −3, −1 and 1, and the neutral at 3, so parts in a row join up) */
  const P = NEW[2], GRID = { dt: 1e-4, speed: 17, rate: 0.02 }, SRC = { v: 400, r: 0.05, l: 2e-4 }, bus = (b, x0, x1, n = 3, y = 0) => { for (let k = 0; k < n; k++) b.w(x0, y - 3 + 2 * k, x1, y - 3 + 2 * k); }, V3 = (id, more = []) => [{ id, kind: 'v' }, ...more];
  add(P, 'Three phases', 'Three voltages a third of a cycle apart, a load in star, and a power meter. The three currents add up to nothing: no current flows in the neutral', () => {
    const b = builder(), G1 = b.c('src3', 0, 0, SRC), M = b.c('meter3', 14, 0), Z = b.c('load3', 28, 0, { p: 10e3, pf: 0.8 }); bus(b, 4, 10, 4); bus(b, 18, 24); b.w(7, 3, 7, 5, 21, 5, 21, 3, 24, 3); b.gnd(7, 5); void M; const w = b.net('L1', 7, -6, 3), u = b.net('L2', 9, -6, 3), v = b.net('L3', 5, -6, 3); b.w(7, -3, 7, -6); b.w(9, -1, 9, -6); b.w(5, 1, 5, -6);
    const wires = b.done({ ...GRID }, {}); const id = (x, y) => 'w:' + wires.wires.find((q) => q.y2 === y && q.x2 === x).id; wires.scope = { timeDiv: 5e-3, traces: [{ id: id(7, -6), kind: 'v' }, { id: id(9, -6), kind: 'v' }, { id: id(5, -6), kind: 'v' }, { id: Z, kind: 'i' }] }; void w; void u; void v; void G1; return wires;
  });
  add(P, 'Phasors of a three-phase load', 'The same as arrows: voltages 120° apart, and each current behind its voltage by the load’s angle', () => {
    const b = builder(); b.c('src3', 0, 0, SRC); b.c('load3', 22, 0, { p: 10e3, pf: 0.8 }); bus(b, 4, 18, 4); b.w(11, 3, 11, 5); b.gnd(11, 5); return b.done({ ...GRID });
  }, { analysis: { mode: 'phasor', f: 50, phPick: ['Z1 · U1', 'Z1 · U2', 'Z1 · U3', 'Z1 · I1', 'Z1 · I2', 'Z1 · I3'] } });
  add(P, 'Star and delta', 'The same three resistors take three times the power in delta: each has the whole line voltage across it', () => {
    const b = builder(); b.c('src3', 0, 0, SRC); bus(b, 4, 14); bus(b, 4, 14, 0); b.w(4, 3, 7, 3); b.gnd(7, 3); b.w(8, -3, 8, 9, 14, 9); b.w(10, -1, 10, 11, 14, 11); b.w(12, 1, 12, 13, 14, 13); b.c('meter3', 18, 0); b.c('meter3', 18, 12); bus(b, 22, 28); bus(b, 22, 28, 3, 12); b.c('load3', 32, 0, { p: 2e3, pf: 1 }); b.c('load3', 32, 12, { p: 6e3, pf: 1, conn: 'Delta' }); return b.done({ ...GRID, rate: 0.05 });
  });
  add(P, 'Power factor correction', 'Three capacitors give the reactive power the load needs, so the grid doesn’t have to: close the breaker and watch the current fall', () => {
    const b = builder(); b.c('src3', 0, 0, SRC); b.w(4, 3, 6, 3); b.gnd(6, 3); bus(b, 4, 10); const M = b.c('meter3', 14, 0); bus(b, 18, 34); b.c('load3', 38, 0, { p: 10e3, pf: 0.7 }); b.w(22, -3, 22, 9, 24, 9); b.w(24, -1, 24, 7, 23, 7, 23, 11, 24, 11); b.w(26, 1, 26, 6, 21, 6, 21, 13, 24, 13); b.c('break3', 28, 12, { closed: false, auto: false }); [[34, 9], [37, 11], [40, 13]].forEach(([x, y]) => { b.w(32, y, x, y); b.w(x, y, x, 15); b.cap(x, 17, 2.03e-4, 1); b.w(x, 19, x, 20); }); b.w(34, 20, 37, 20, 40, 20);
    return b.done({ ...GRID, rate: 0.05 }, { timeDiv: 0.01, traces: [{ id: M, kind: 'v' }, { id: M, kind: 'i' }] });
  });
  add(P, 'From 10 kV to a house', 'A transformer in Dy11, a kilometre of cable and a load. In the phasors: the 30° between its sides, and what the cable takes', () => {
    const b = builder(); b.c('src3', 0, 0, { v: 1e4, r: 0.5, l: 5e-3 }); b.w(4, 3, 6, 3); b.gnd(6, 3); bus(b, 4, 18); b.c('xfmr3', 22, 0, { group: 'Dy11', s: 1e5, v1: 1e4, v2: 400 }); bus(b, 26, 38); b.c('line3', 42, 0, { km: 0.5, r: 0.2, l: 3e-4 }); bus(b, 46, 58); b.c('load3', 62, 0, { p: 4e4, pf: 0.9 }); b.w(26, 3, 58, 3); b.gnd(32, 3); return b.done({ ...GRID });
  }, { analysis: { mode: 'phasor', f: 50, phPick: ['T1 · 1U12', 'T1 · 2U12', 'Z1 · U1', 'Z1 · I1', 'W1 · ΔU1'] } });
  add(P, 'Starting a motor', 'An induction motor straight on the grid: some seven times its current until it is up to speed. The breaker has to put up with that', () => {
    const b = builder(); b.c('src3', 0, 0, SRC); b.w(4, 3, 6, 3); b.gnd(6, 3); bus(b, 4, 8); b.c('break3', 12, 0, { in: 10, mag: 12, at: 0.05 }); bus(b, 16, 20); b.c('meter3', 24, 0); bus(b, 28, 32); const M = b.c('im3', 36, 0, { kind: 'Fan or pump', load: 1, j: 0.05 }); return b.done({ ...GRID, rate: 0.1 }, { timeDiv: 0.1, traces: [{ id: M, kind: 'i' }] });
  });
  add(P, 'A short circuit', 'After 60 ms the cable is short-circuited. The breaker trips, and each pole breaks as its current passes zero. Tap it twice to close it again', () => {
    const b = builder(); b.c('src3', 0, 0, SRC); b.w(4, 3, 6, 3); b.gnd(6, 3); bus(b, 4, 8); const Q = b.c('break3', 12, 0, { in: 32, mag: 8 }); bus(b, 16, 20); b.c('line3', 24, 0, { km: 0.1 }); bus(b, 28, 44); b.c('load3', 48, 0, { p: 10e3 }); b.w(32, -3, 32, 7, 36, 7); b.w(34, -1, 34, 9, 36, 9); b.w(35, 1, 35, 11, 36, 11); b.c('fault3', 40, 10, { t: 0.06 }); return b.done({ ...GRID }, { timeDiv: 0.02, traces: [{ id: Q, kind: 'i' }] });
  });
  add(P, 'One phase to ground', 'The commonest fault. In a grid with its neutral grounded, that phase’s current is large and its voltage gone', () => {
    const b = builder(); b.c('src3', 0, 0, SRC); b.w(4, 3, 6, 3); b.gnd(6, 3); bus(b, 4, 16); b.c('line3', 20, 0, { km: 0.3 }); bus(b, 24, 54); b.c('load3', 58, 0, { p: 10e3 }); b.w(35, -3, 35, 7, 42, 7); b.w(37, -1, 37, 9, 42, 9); b.w(39, 1, 39, 11, 42, 11); b.c('fault3', 46, 10, { kind: 'One phase to ground', t: 0.05, r: 0.05 }); return b.done({ ...GRID });
  }, { analysis: { mode: 'phasor', f: 50, phPick: ['Z1 · U1', 'Z1 · U2', 'Z1 · U3', 'W1 · I1', 'W1 · I2', 'W1 · I3'] } });
  add(P, 'A generator on the grid', 'The turbine pushes its rotor ahead of the grid until it gives what it gets. It swings to its place: change the turbine’s power, or its excitation', () => {
    const b = builder(), G2 = b.c('sm3', 0, 0, { pm: 3e4 }); b.w(4, 3, 6, 3); b.gnd(6, 3); bus(b, 4, 10); b.c('meter3', 14, 0); bus(b, 18, 24); const S = b.c('src3', 28, 0, SRC, 0, true); b.w(24, 3, 22, 3); b.gnd(22, 3); void S; return b.done({ ...GRID, rate: 0.2 }, { timeDiv: 0.2, traces: [{ id: G2, kind: 'i' }] });
  });
  add(P, 'A generator alone', 'After a second a second load comes on. The frequency falls, and the governor holds it a little lower than before', () => {
    const b = builder(), G2 = b.c('sm3', 0, 0, { pm: 2e4, h: 0.6 }); b.w(4, 3, 6, 3); b.gnd(6, 3); bus(b, 4, 22); b.c('load3', 26, 0, { p: 15e3, pf: 0.95 }); b.w(8, -3, 8, 9, 10, 9); b.w(7, -1, 7, 11, 10, 11); b.w(6, 1, 6, 2, 5, 2, 5, 13, 10, 13); b.c('break3', 14, 12, { at: 1, auto: false }); bus(b, 18, 22, 3, 12); b.c('load3', 26, 12, { p: 15e3, pf: 0.95 }); return b.done({ ...GRID, rate: 0.2 }, { timeDiv: 0.2, traces: [{ id: G2, kind: 'i' }] });
  });
  add(P, 'Six-pulse rectifier', 'Three phases and six diodes: hardly any ripple even without a capacitor', () => {
    const b = builder(); b.c('src3', 0, 0, { v: 24, r: 0.05, l: 1e-5 }); const X = [12, 17, 22]; X.forEach((x, k) => { b.c('diode', x, -9, {}, 3); b.c('diode', x, 5, {}, 3); b.w(x, -7, x, 3); b.w(4, -3 + 2 * k, x, -3 + 2 * k); }); b.w(12, -11, 17, -11, 22, -11, 30, -11, 30, -4); b.w(12, 7, 17, 7, 22, 7, 30, 7, 30, 0); const R = b.r(30, -2, 330, 1); b.gnd(12, 7); return b.done({ ...GRID, dt: 5e-5 }, { timeDiv: 5e-3, traces: [{ id: R, kind: 'v' }] });
  });
  add(P, 'The peak of a solar panel', 'A sweep of the voltage across the panel. Its current hardly changes until near the end; the power, worked out by signals, has a peak: the point its electronics have to find', () => {
    const b = builder(); b.c('solar', 0, 0); b.w(0, -2, 0, -6, 6, -6); const I = b.c('i2s', 9, -5); b.w(6, -4, 6, -2, 16, -2); b.c('dc', 16, 0, { v: 18 }); b.w(0, 2, 0, 5, 16, 5, 16, 2); b.gnd(0, 5); b.w(16, -2, 20, -2); b.w(16, 5, 18, 5, 18, 0, 20, 0); b.c('v2s', 23, -1); b.w(12, -5, 29, -5, 29, -4, 30, -4); b.w(26, -1, 29, -1, 29, -2, 30, -2); const W = b.c('sigmul', 33, -3);
    return b.done({ dt: 1e-3, speed: 17, rate: 0.1 }, { timeDiv: 0.1, traces: [{ id: W, kind: 'v' }, { id: I, kind: 'v' }] });
  }, { analysis: { mode: 'dc', dcSrc: 'V1', dcStart: 0, dcStop: 22, dcN: 201 } });

  /* ---- their order ---- (as the parts are listed: what a circuit is made of, then semiconductors and what is built of them, measuring, logic, boards,
     and whole systems; in each from the simplest on. One that isn't listed comes last in its group.) */
  // ---- Eurorack modules, patched; and circuits that show what is inside such modules ----
  const RACK = { dt: 1 / 48000, speed: 800, rate: 1, fixed: true };
  /** A rack: modules side by side, their jacks as id.JACK; cable(from, to, lane): straight to a neighbour, or along a line above or below the rack. */
  const rack = (b, y, list, x0 = 0, gap = 4) => {
    const at = {}, mid = {}; let x = x0;
    for (const [id, type, props = {}] of list) { const q = boxOf({ type, x: 0, y: 0, rot: 0, props: { ...defaultProps(type), ...props } }), X = x - q[0]; b.c(type, X, y, props); mid[id] = X; at[id] = pinsOf(type, X, y, props); x = X + q[2] + gap; }
    const pin = (s) => { const [id, n] = s.split('.'), p = at[id][n]; if (!p) throw new Error(s); return p; };
    /** The same net label at each of these jacks. */
    const name = (net, ...jacks) => jacks.forEach((s) => { const [id] = s.split('.'), p = pin(s); b.net(net, ...p, p[0] > mid[id] ? 0 : 2); });
    return { pin, name,
      cable(from, to, d1 = 2, lane = null, d2 = 2) { const p = pin(from), q = pin(to); return lane === null ? b.w(...p, p[0] + d1, p[1], p[0] + d1, q[1], ...q) : b.w(...p, p[0] + d1, p[1], p[0] + d1, lane, q[0] - d2, lane, q[0] - d2, q[1], ...q); } };
  };
  const synth = (name, desc, build) => add('Modular synth', name, desc, build);
  synth('A first patch', 'VCO, VCF, VCA and an envelope: what most synthesizers begin with. Turn your sound on, play the keys and turn the knobs.', () => {
    const b = builder(), R = rack(b, 0, [['O', 'eu_vco', { tune: 1 / 3 }], ['F', 'eu_vcf', { cut: 0.28, res: 0.45, cv: 0.85 }], ['E', 'eu_eg', { a: 0.05, d: 0.62, s: 0.25, r: 0.6 }], ['A', 'eu_vca', { a: 0.8 }], ['P', 'eu_out']], 0, 6);
    R.cable('O.SAW', 'F.IN', 3); R.cable('F.LP', 'A.IN1', 1, -10, 1); const out = R.cable('A.OUT1', 'P.1', 3); R.cable('E.ENV', 'A.CV1', 3); const e = R.pin('E.ENV'), f = R.pin('F.CV'); b.w(e[0] + 3, e[1], e[0] + 3, 10, f[0] - 2, 10, f[0] - 2, f[1], ...f);
    const kx = 40, ky = 22; b.c('keyboard', kx, ky, { octs: 4, oct: 2, play: true, bpm: 100, song: 'A2 . A3 . E3 . C3 . G2 . G3 . D3 . B2 . F2 . F3 . C3 . A2 . E2 . E3 _ B2 D3 G#2 .' });
    const [v, g] = [R.pin('O.V/OCT'), R.pin('E.GATE')]; b.w(kx + 9, ky - 1, kx + 11, ky - 1, kx + 11, 13, v[0] - 2, 13, v[0] - 2, v[1], ...v); b.w(kx + 9, ky + 1, kx + 13, ky + 1, kx + 13, 12, g[0] - 1, 12, g[0] - 1, g[1], ...g);
    return b.done(RACK, { timeDiv: 5e-3, traces: [{ id: out, kind: 'v' }] });
  });
  synth('Four drums and a bass', 'A drum sequencer leads a kick, a snare, a hi-hat, a clap and a bass line. Turn your sound on, and press the steps to make your own beat.', () => {
    const b = builder();
    const D = rack(b, 0, [['T', 'eu_trig', { tempo: 0.42, t1: '1001001000100100', t2: '0000100000001000', t3: '0010001000100011', t4: '0000000000001000', swing: 0.15 }], ['K', 'eu_kick', { drive: 0.35 }], ['S', 'eu_snare'], ['H', 'eu_hat', { closed: 0.45 }], ['C', 'eu_clap'], ['M', 'eu_mix', { a: 0.9, b: 0.5, c: 0.4, d: 0.5 }]], 0, 8);
    const B = rack(b, 24, [['Q', 'eu_seq', { len: 0.45, on: '10110110' }], ['O', 'eu_vco', { tune: 1 / 3 }], ['F', 'eu_vcf', { cut: 0.3, res: 0.6, cv: 0.75, drive: 0.4 }], ['E', 'eu_eg', { a: 0, d: 0.5, s: 0.1, r: 0.4 }], ['A', 'eu_vca', { a: 0.6 }], ['X', 'eu_mix', { a: 0.9, b: 0.8 }], ['V', 'eu_verb', { decay: 0.3, mix: 0.12 }], ['P', 'eu_out']], 0, 8);
    D.name('KICK', 'T.1', 'K.TRIG'); D.name('SNARE', 'T.2', 'S.TRIG'); D.name('HAT', 'T.3', 'H.CLOSED'); D.name('CLAP', 'T.4', 'C.TRIG'); D.name('CLOCK', 'T.CLOCK_OUT'); D.name('START', 'T.START');
    D.name('BD', 'K.OUT', 'M.1'); D.name('SD', 'S.OUT', 'M.2'); D.name('HH', 'H.OUT', 'M.3'); D.name('CP', 'C.OUT', 'M.4'); D.name('DRUMS', 'M.OUT');
    B.name('CLOCK', 'Q.CLOCK'); B.name('START', 'Q.RESET'); B.name('NOTE', 'Q.CV', 'O.V/OCT'); B.name('GATE', 'Q.GATE', 'E.GATE'); B.cable('O.SAW', 'F.IN', 4); B.name('ENV', 'E.ENV', 'A.CV1', 'F.CV'); B.name('BASS', 'F.LP', 'A.IN1'); B.cable('A.OUT1', 'X.1', 4); B.name('DRUMS', 'X.2'); const out = B.cable('X.OUT', 'V.IN', 4); B.cable('V.OUT', 'P.1', 4);
    return b.done(RACK, { timeDiv: 0.05, traces: [{ id: out, kind: 'v' }] });
  });
  synth('Four bars and a fill', 'Two melody sequencers, a bass and a lead, and a beat sequencer that leads them, four bars long. Turn your sound on, and press a sequencer’s screen to change what it plays.', () => {
    const b = builder(), bar = (n, o, end) => `${n}${o} . . ${n}${o} . . ${n}${o} . . ${n}${o} . . ${n}${o + 1} . ${end} .`;
    const bass = [bar('A', 1, 'G1'), bar('F', 1, 'F1'), bar('C', 2, 'B1'), bar('G', 1, 'G#1')].join(' '), lead = 'E4 _ _ . A4 _ . C5 _ _ B4 _ A4 _ . . C5 _ _ . A4 _ . F4 _ _ G4 _ A4 _ _ . G4 _ _ . E4 _ . G4 _ _ C5 _ E5 _ . . D5 _ _ . B4 _ . G4 _ _ _ _ . . G#4 _';
    const beat = (a, last) => a.repeat(3) + last, D = rack(b, 0, [['T', 'eu_beats', { tempo: 0.35, t1: beat('1000100010001000', '1000100010000000'), t2: beat('0000100000001000', '0000100000101011'), t3: beat('0010001000100010', '0010001000000000'), t4: beat('0000000000000001', '') }], ['K', 'eu_kick', { drive: 0.3 }], ['S', 'eu_snare'], ['H', 'eu_hat', { closed: 0.35, open: 0.4 }], ['M', 'eu_mix', { a: 0.9, b: 0.5, c: 0.35 }]], 0, 8);
    const B = rack(b, 24, [['Q', 'eu_notes', { song: bass, len: 0.7 }], ['O', 'eu_vco'], ['F', 'eu_vcf', { cut: 0.3, res: 0.4, cv: 0.7 }], ['E', 'eu_eg', { a: 0, d: 0.5, s: 0.2, r: 0.3 }], ['A', 'eu_vca', { a: 0.7, b: 0.5 }], ['X', 'eu_mix', { a: 0.9, b: 0.7 }], ['V', 'eu_verb', { decay: 0.4, mix: 0.2 }], ['P', 'eu_out']], 0, 8);
    const L = rack(b, 48, [['Q', 'eu_notes', { song: lead, len: 0.8 }], ['O', 'eu_vco'], ['E', 'eu_eg', { a: 0.15, d: 0.6, s: 0.6, r: 0.45 }]], 0, 8);
    D.name('CLOCK', 'T.CLOCK_OUT'); D.name('START', 'T.START'); for (const [n, a, z] of [['KICK', 'T.1', 'K.TRIG'], ['SNARE', 'T.2', 'S.TRIG'], ['HAT', 'T.3', 'H.CLOSED'], ['OPEN', 'T.4', 'H.OPEN'], ['BD', 'K.OUT', 'M.1'], ['SD', 'S.OUT', 'M.2'], ['HH', 'H.OUT', 'M.3']]) D.name(n, a, z); D.name('DRUMS', 'M.OUT');
    B.name('CLOCK', 'Q.CLOCK'); B.name('START', 'Q.RESET'); B.name('NOTE', 'Q.CV', 'O.V/OCT'); B.name('GATE', 'Q.GATE', 'E.GATE'); B.cable('O.SAW', 'F.IN', 4); B.name('ENV', 'E.ENV', 'A.CV1', 'F.CV'); B.name('BASS', 'F.LP', 'A.IN1'); B.name('LEAD', 'A.IN2'); B.name('ENV2', 'A.CV2'); B.name('SYNTHS', 'A.MIX', 'X.1'); B.name('DRUMS', 'X.2'); const out = B.cable('X.OUT', 'V.IN', 4); B.cable('V.OUT', 'P.1', 4);
    L.name('CLOCK', 'Q.CLOCK'); L.name('START', 'Q.RESET'); L.name('NOTE2', 'Q.CV', 'O.V/OCT'); L.name('GATE2', 'Q.GATE', 'E.GATE'); L.name('LEAD', 'O.TRI'); L.name('ENV2', 'E.ENV');
    return b.done(RACK, { timeDiv: 0.05, traces: [{ id: out, kind: 'v' }] });
  });
  synth('Wavefolder in a cave', 'A plain sine, folded by an envelope and a slow LFO, then echo and a long reverb. Turn your sound on, and move FOLD.', () => {
    const b = builder(), R = rack(b, 0, [['Q', 'eu_seq', { tempo: 0.1, len: 0.7, n1: 0, n2: 7 / 24, n3: 10 / 24, n4: 14 / 24, n5: 12 / 24, n6: 3 / 24, n7: 10 / 24, n8: 7 / 24, on: '10011010' }], ['O', 'eu_vco', { tune: 5 / 12 }], ['L', 'eu_lfo', { rate: 0.12, level: 0.35 }], ['E', 'eu_eg', { a: 0.4, d: 0.75, s: 0.2, r: 0.8 }]], 0, 8);
    const S = rack(b, 24, [['W', 'eu_fold', { fold: 0.25, cv: 0.75 }], ['A', 'eu_vca', { a: 0.6 }], ['D', 'eu_bbd', { time: 0.85, fb: 0.5, mix: 0.35 }], ['V', 'eu_verb', { decay: 0.72, size: 1, damp: 0.3, mix: 0.45 }], ['P', 'eu_out']], 12, 8);
    R.name('NOTE', 'Q.CV', 'O.V/OCT'); R.name('GATE', 'Q.GATE', 'E.GATE'); R.name('SINE', 'O.SIN'); R.name('SLOW', 'L.TRI'); R.name('ENV', 'E.ENV'); S.name('SINE', 'W.IN'); S.name('ENV', 'W.FOLD', 'A.CV1'); S.name('SLOW', 'W.SHAPE');
    const f = S.cable('W.OUT', 'A.IN1', 4); S.cable('A.OUT1', 'D.IN', 4); S.cable('D.OUT', 'V.IN', 4); S.cable('V.OUT', 'P.1', 4); return b.done(RACK, { timeDiv: 5e-3, traces: [{ id: f, kind: 'v' }] });
  });
  synth('Dice for a melody', 'Sample & Hold throws a random voltage at every clock, which sets the filter: no two bars are alike. Turn your sound on.', () => {
    const b = builder(), R = rack(b, 0, [['Q', 'eu_seq', { tempo: 0.45, len: 0.3, on: '11101101', n1: 0, n2: 12 / 24, n3: 7 / 24, n4: 0, n5: 15 / 24, n6: 12 / 24, n7: 0, n8: 19 / 24 }], ['N', 'eu_noise', { glide: 0.15 }], ['O', 'eu_vco', { tune: 5 / 12, pw: 0.3 }], ['U', 'eu_vco', { tune: 0.7, fm: 0 }]], 0, 8);
    const S = rack(b, 24, [['M', 'eu_mix', { a: 0.6, b: 0.25, c: 0.05 }], ['F', 'eu_vcf', { cut: 0.5, res: 0.72, cv: 0.62 }], ['E', 'eu_eg', { a: 0.02, d: 0.45, s: 0.15, r: 0.5 }], ['A', 'eu_vca', { a: 0.7 }], ['D', 'eu_bbd', { time: 0.78, fb: 0.45, mix: 0.3 }], ['P', 'eu_out']], 0, 8);
    R.name('NOTE', 'Q.CV', 'O.V/OCT', 'U.V/OCT'); R.name('GATE', 'Q.GATE'); R.name('CLOCK', 'Q.CLOCK_OUT', 'N.TRIG'); R.name('DICE', 'N.S&H'); R.name('ONE', 'O.SQR'); R.name('TWO', 'U.SIN'); S.name('ONE', 'M.1'); S.name('TWO', 'M.2'); S.name('DICE', 'F.CV'); S.name('GATE', 'E.GATE');
    S.cable('M.OUT', 'F.IN', 4); S.name('VOICE', 'F.LP', 'A.IN1'); S.cable('E.ENV', 'A.CV1', 4); S.cable('A.OUT1', 'D.IN', 4); const out = S.cable('D.OUT', 'P.1', 4); return b.done(RACK, { timeDiv: 0.05, traces: [{ id: out, kind: 'v' }] });
  });
  synth('Inside a VCO', 'A capacitor is filled in a moment and emptied slowly by a transistor. 18 mV more at its base doubles the current, and the pitch: 1 V an octave. Play the keys.', () => {
    const b = builder(), op = { vmin: 0, vmax: 12, gbw: 10e6, sr: 13e6 };
    b.c('keyboard', -14, 6, { octs: 2, oct: 3 }); b.w(-5, 5, -3, 5); b.r(-1, 5, 100e3); b.w(1, 5, 4, 5, 8, 5, 10, 5); b.c('rail', 4, -1, { v: 12 }); b.r(4, 2, 40.1e3, 1); b.w(4, -1, 4, 0); b.w(4, 4, 4, 5); b.r(8, 8, 1910, 1); b.w(8, 5, 8, 6); b.gnd(8, 10);
    b.c('npn', 12, 5); b.gnd(13, 7); b.w(13, 3, 13, 0, 17, 0, 20, 0); b.cap(17, 3, 10e-9, 1); b.w(17, 0, 17, 1); b.gnd(17, 5); const saw = b.w(20, 0, 22, 0, 24, 0);
    b.c('opamp', 27, 1, op); b.w(24, 2, 23, 2, 23, 7); b.w(23, 7, 25, 7); b.r(27, 7, 100e3); b.w(29, 7, 32, 7, 32, 1); b.w(30, 1, 32, 1); b.w(23, 7, 23, 8); b.r(23, 10, 100e3, 1); b.gnd(23, 12); b.w(23, 7, 20, 7); b.r(20, 9, 100e3, 1); b.c('rail', 20, 11, { v: 12 }, 2);
    b.w(32, 1, 32, -5); b.w(32, -5, 30, -5); b.r(28, -5, 220); b.c('diode', 24, -5, {}, 2); b.w(22, -5, 22, 0);
    b.w(20, 0, 20, -7, 36, -7); b.c('opamp', 39, -8, op); b.w(42, -8, 43, -8, 46, -8); b.w(43, -8, 43, -11, 35, -11, 35, -9, 36, -9); b.c('speaker', 46, -6, { r: 1000, vfs: 8, vol: 0.4 }, 1); b.gnd(46, -4);
    note(b, 9, -2, 'Emptied slowly'); note(b, 21, 15, 'Full at 8 V, empty at 4 V'); note(b, 22, -13, 'Filled in a moment');
    return b.done({ dt: 1 / 48000, speed: 800, rate: 1 }, { timeDiv: 2e-3, traces: [{ id: saw, kind: 'v' }] });
  });
  synth('Inside a wavefolder', 'Above 0.6 V the diodes hold one input of the op-amp, and its output turns back. A second stage folds the folds. Turn the potentiometer and watch the scope.', () => {
    const b = builder(), op = { gbw: 10e6, sr: 13e6 };
    b.c('ac', 0, 2, { amp: 5, f: 110 }); b.gnd(0, 4); b.w(0, 0, 0, -3, 4, -3); b.c('pot', 4, -1, { r: 1000, pos: 0.8 }, 1, true); b.gnd(4, 1); const src = b.w(6, -1, 8, -1);
    /** One fold, its input at (x − 12, −1), its output at (x + 4, 0). */
    const fold = (x) => {
      b.w(x - 12, -1, x - 11, -1, x - 10, -1); b.w(x - 11, -1, x - 11, 1, x - 10, 1); b.r(x - 8, -1, 10e3); b.r(x - 8, 1, 10e3); b.w(x - 6, -1, x - 4, -1, x - 3, -1); b.w(x - 6, 1, x - 4, 1, x - 3, 1);
      b.c('diode', x - 6, 3, {}, 1); b.c('diode', x - 4, 3, {}, 3); b.gnd(x - 6, 5, x - 4, 5); b.c('opamp', x, 0, op); b.w(x - 4, -1, x - 4, -4, x - 2, -4); b.r(x, -4, 10e3); b.w(x + 2, -4, x + 4, -4, x + 4, 0); return b.w(x + 3, 0, x + 4, 0);
    };
    b.w(8, -1, 9, -1); const one = fold(21); b.w(25, 0, 27, 0, 27, -1, 28, -1); const two = fold(40); b.w(44, 0, 47, 0, 47, 1); b.c('speaker', 47, 3, { r: 1000, vfs: 4, vol: 0.4 }, 1); b.gnd(47, 5);
    note(b, 2, -7, 'How hard it is folded'); note(b, 15, -7, 'First fold'); note(b, 34, -7, 'Second fold');
    return b.done({ dt: 1 / 48000, speed: 800, rate: 1 }, { timeDiv: 5e-3, split: true, traces: [{ id: src, kind: 'v' }, { id: one, kind: 'v' }, { id: two, kind: 'v' }] });
  });
  synth('Inside a kick drum', 'An op-amp circuit that rings at 62 Hz when it is struck, like a bell. A larger R3 lets it ring longer; a smaller R2 makes it higher.', () => {
    const b = builder();
    b.c('ac', 0, 4, { wave: 'square', amp: 2.5, offset: 2.5, f: 2 }); b.gnd(0, 6); b.w(0, 2, 0, 0, 1, 0); b.cap(3, 0, 10e-9); b.w(5, 0, 6, 0); b.r(8, 0, 47e3); b.w(10, 0, 12, 0, 13, 0);
    b.cap(15, 0, 22e-9); b.w(17, 0, 19, 0, 21, 0); b.c('opamp', 24, 1); b.gnd(21, 2); b.r(12, 3, 2900, 1); b.w(12, 0, 12, 1); b.gnd(12, 5);
    b.w(12, 0, 12, -7, 18, -7); b.cap(20, -7, 22e-9); b.w(22, -7, 29, -7, 29, -4); b.w(19, 0, 19, -4, 20, -4); b.r(22, -4, 4.7e6); b.w(24, -4, 29, -4, 29, 1); b.w(27, 1, 29, 1); const out = b.w(29, 1, 32, 1, 32, 2); b.c('speaker', 32, 4, { r: 1000, vfs: 8, vol: 0.6 }, 1); b.gnd(32, 6);
    note(b, 0, -3, 'The stick'); note(b, 15, -10, 'What rings');
    return b.done({ dt: 1 / 48000, speed: 800, rate: 1 }, { timeDiv: 0.05, traces: [{ id: out, kind: 'v' }] });
  });
  EXAMPLE_GROUPS.splice(0, EXAMPLE_GROUPS.length, ...Object.keys(EXAMPLE_ORDER)); const place = new Map(Object.values(EXAMPLE_ORDER).flat().map((n, i) => [n, i]));
  EXAMPLES.sort((p, q) => EXAMPLE_GROUPS.indexOf(p.group) - EXAMPLE_GROUPS.indexOf(q.group) || (place.get(p.name) ?? 1e4) - (place.get(q.name) ?? 1e4));
}
