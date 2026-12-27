'use strict';
// The examples of what came later: signals and control, PLCs, power (js/examples.js has the others, and how one is made).
const EXAMPLE_ORDER = {
  Basics: ['LED and switch', 'Voltage divider', 'Wheatstone bridge', 'RC charge & discharge', 'RLC ringing'],
  Power: ['Half-wave rectifier', 'Bridge rectifier', 'Zener regulator', 'Boost converter'],
  Transistors: ['Relay driver', 'MOSFET switch', 'Common-emitter amplifier', 'JFET amplifier', 'Differential pair', 'Push-pull output stage', 'CMOS inverter'],
  'Op-amps': ['Inverting amplifier', 'Integrator', 'Schmitt trigger', 'Gain and bandwidth', 'Slew rate'],
  Oscillators: ['555 oscillator', 'Astable multivibrator', 'Relaxation oscillator', 'Wien bridge oscillator'],
  Filters: ['Sallen–Key low-pass', 'Twin-T notch'],
  'Simulation types': ['Two tones beating', 'Bias point', 'Phasors of a series circuit', 'Zener curve', 'Band-pass curve', 'Damping, step by step', 'Two hundred filters'],
  'Lab exercises: insulators': ['Insulation resistance', 'Surface resistance', 'Permittivity and loss factor', 'Ceramic capacitors by frequency'],
  Logic: ['Half adder', 'Full adder', 'SR latch from NAND gates', 'Counter with display', 'Delay timers', 'Staircase light'],
  'FPGA as a schematic': ['Adder from gates', 'Adder from sheets', 'Running light', 'Counting digit', 'Two lights fading', 'Electronic dice'],
  FPGA: ['Binary counter', 'Breathing light', 'Traffic light', 'Stopwatch', 'Parking sensor'],
  Arduino: ['Blink', 'Button and LED', 'Dimmer', 'Servo and knob', 'Rainbow', 'Distance meter', 'Motion alarm', 'Weather station', 'Wi-Fi thermometer'],
  'Arduino in blocks': ['Night light', 'Servo sweep', 'Three things at once', 'Melody from a list', 'Room thermometer', 'Reaction game'],
  'Arduino Mega': ['Eight knobs, eight lights', 'Scrolling text', 'Step sequencer'],
  'Mega in blocks': ['Chasing lights', 'Crossroads', 'Scoreboard'],
  'Raspberry Pi Pico': ['Pico dimmer', 'Pico rainbow', 'Pico weather station'],
  'Pico in blocks': ['Pico traffic light', 'Pico color knob', 'Pico parking sensor', 'Pico thermometer'],
  ESP32: ['ESP32 waveforms', 'ESP32 web switch', 'Internet weather clock', 'ESP-NOW remote', 'Bluetooth dimmer'],
  'ESP32 in blocks': ['Knob to voltage', 'Web page in blocks', 'ESP-NOW doorbell', 'Outdoor thermometer'],
  'Signals and control': ['Spectrum of a noisy signal', 'Electronics and its block diagram', 'Thermostat', 'PID control loop', 'P, PI and PID side by side', 'Wind-up', 'Motor speed control', 'How far from swinging', 'Nyquist and a delay', 'Root locus', 'Digital controller'],
  'PLC and automation': ['Start and stop', 'Stairway light', 'Keep a tank filled', 'Tank level in volts', 'From tank to tank', 'Five boxes at a time', 'Red, black and silver boxes', 'Two conveyors in a row', 'Lift for three floors', 'Traffic lights'],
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
  add(A, 'Lift for three floors', 'Calls are remembered in ladder, the ride is a chart of states. Tap the call buttons at the floors', () => {
    const st = (n, name, x, y, acts) => ({ n, name, x, y, acts, ...(n === 1 ? { first: true } : {}) }), go = (from, to, when) => ({ from, to, when }), b = builder(), fl = [1, 2, 3], I = {}, tags = { Up: 'Q0.0', Down: 'Q0.1', Open: 'Q0.2', Close: 'Q0.3', Closed: 'I0.6', Opened: 'I0.7', Floor: 'MW0', Above: 'M1.0', Below: 'M1.1', Here: 'M1.2' }; fl.forEach((n) => { tags['F' + n] = `I0.${n - 1}`; tags['B' + n] = `I0.${n + 2}`; tags['Call' + n] = `M0.${n}`; I[`I0.${n - 1}`] = 'F' + n; I[`I0.${n + 2}`] = 'B' + n; });
    plc(b, 0, 0, { tags, rungs: [...fl.map((n) => rung(n === 1 ? 'Which floor it is at, or was last' : '', [k('F' + n)], calc(`Floor := ${n}`))), ...fl.map((n) => rung(n === 1 ? 'A call is remembered until the door opens there' : '', [k('B' + n)], coil('Call' + n, 'S'))), ...fl.map((n) => rung('', [k('X4'), k('F' + n)], coil('Call' + n, 'R'))), rung('Is there a call above, below, or here?', [or([k('Call2'), cmp('Floor < 2')], [k('Call3'), cmp('Floor < 3')]), k('Closed'), nc('Here')], coil('Above')), rung('', [or([k('Call1'), cmp('Floor > 1')], [k('Call2'), cmp('Floor > 2')]), k('Closed'), nc('Here')], coil('Below')), rung('', [or(...fl.map((n) => [k('F' + n), k('Call' + n)]))], coil('Here'))],
      steps: [st(1, 'Wait', 0, 0, []), st(2, 'Going up', -210, 140, ['Up']), st(3, 'Going down', 210, 140, ['Down']), st(4, 'Door opens', 0, 280, ['Open']), st(5, 'Door is open', 0, 410, []), st(6, 'Door closes', 280, 410, ['Close'])], trans: [go(1, 4, 'Here'), go(1, 2, 'Above'), go(1, 3, 'Below'), go(2, 4, 'Here'), go(3, 4, 'Here'), go(4, 5, 'Opened'), go(5, 6, 'X5.T >= 2s'), go(6, 4, 'Here'), go(6, 1, 'Closed')] });
    b.c('m_lift', 32, 0); tie(b, 0, 0, { ...I, 'I0.6': 'Closed', 'I0.7': 'Opened', 'Q0.0': 'Up', 'Q0.1': 'Down', 'Q0.2': 'Open', 'Q0.3': 'Close' }); tieTo(b, 'm_lift', 32, 0, { UP: 'Up', DOWN: 'Down', OPEN: 'Open', CLOSE: 'Close', OPENED: 'Opened', F1: 'F1', F2: 'F2', F3: 'F3', B1: 'B1', B2: 'B2', B3: 'B3', CLOSED: 'Closed' }); return b.done({ ...AUTO });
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
  EXAMPLE_GROUPS.splice(0, EXAMPLE_GROUPS.length, ...Object.keys(EXAMPLE_ORDER)); const place = new Map(Object.values(EXAMPLE_ORDER).flat().map((n, i) => [n, i]));
  EXAMPLES.sort((p, q) => EXAMPLE_GROUPS.indexOf(p.group) - EXAMPLE_GROUPS.indexOf(q.group) || (place.get(p.name) ?? 1e4) - (place.get(q.name) ?? 1e4));
}
