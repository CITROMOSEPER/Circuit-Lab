'use strict';
// Circuits from a list of parts and nets (what Nova builds, js/nova.js): reading the list, checking it,
// and drawing it as a schematic. An AI is good at saying what is joined to what, and bad at saying where
// on a grid things go, so it only does the first; the app does the rest.
//
// A line is a part:  R1 resistor 1=VCC 2=OUT r=4.7k   (name, type, pin=net…, value=…). Pins on the same
// net are joined. GND is ground; a net written as a pin that is already there ("Q1.B") or a node of the
// board ("@3") joins that.

/* ---------- pins and types by name ---------- */

const PIN_NAMES = {
  pot: ['1', '2', 'W'], dualpot: ['A1', 'A2', 'AW', 'B1', 'B2', 'BW'], transformer: ['P1', 'P2', 'S1', 'S2'], rail: ['+'], isrc: ['out', 'in'], iac: ['out', 'in'],
  dc: ['+', '-'], ac: ['+', '-'], soundfile: ['+', '-'], voltmeter: ['+', '-'], ammeter: ['+', '-'], motor: ['+', '-'], buzzer: ['+', '-'],
  diode: ['A', 'K'], zener: ['A', 'K'], led: ['A', 'K'], spdt: ['COM', 'A', 'B'], opamp: ['-', '+', 'out'], dmm: ['V', 'COM', 'A'], clock: ['Y'],
};
const PIN_ALIASES = {
  '+': ['p', 'pos', 'positive', 'plus', 'v+', '1'], '-': ['n', 'neg', 'negative', 'minus', 'v-', '2'],
  A: ['anode', '+', '1'], K: ['cathode', 'c', 'k', '-', '2'], B: ['base'], C: ['collector'], E: ['emitter'], G: ['gate'], D: ['drain'], S: ['source'],
  W: ['wiper', '3', 'w', 'mid'], out: ['output', 'o', 'vout', 'y'], in: ['input'], Y: ['out', 'output', 'q', 'o'], CLK: ['clock', 'ck', 'cp', 'c', '>'], CLR: ['clear', 'reset', 'rst', 'r'],
  nQ: ['qn', '/q', '!q', '~q', 'qbar', "q'", 'q_n', 'nq', 'q_bar', 'qb'], TRIG: ['trigger', 'tr'], THR: ['threshold', 'thres', 'th'], DIS: ['discharge', 'disch'], OUT: ['output', 'q'], CTRL: ['control', 'cv', 'cont'], RESET: ['rst', 'reset', 'r'], VCC: ['vdd', 'v+', '+'], GND: ['vss', 'ground', '-', 'v-'],
  '1': ['a', 'p1', '+', 'in'], '2': ['b', 'p2', '-', 'out'], COM: ['common', 'c', 'com'], NO: ['no'], NC: ['nc'], A1: ['coil1', 'coil+'], A2: ['coil2', 'coil-'],
};
const OPAMP_PINS = { '-': ['in-', 'inv', 'inverting', '-in', 'v-', 'vin-', 'inn', 'n', 'in_neg', 'inm', 'minus', '1'], '+': ['in+', 'noninv', 'non-inverting', 'noninverting', '+in', 'v+', 'vin+', 'inp', 'p', 'in_pos', 'plus', '2'], out: ['output', 'o', 'vout', '3'] };
const plainPin = (s) => {
  s = String(s).trim().replace(/−/g, '-').replace(/–/g, '-').replace(/\s*\[\d+\]$/, '').replace(/\s+/g, '');
  return s.includes('\u0305') || s.includes('\u0304') ? 'n' + s.replace(/[\u0304\u0305]/g, '') : s;
};
/** What the pins of a part are called in a list: plain letters, in terminal order. */
function pinNames(c) {
  const t = termsOf(c), own = PIN_NAMES[c.type];
  return t.map((_, k) => (own && own[k]) || plainPin(termName(c, k) || '') || String(k + 1));
}
/** The terminal a name means (−1: none). */
function pinIndex(c, name) {
  const names = pinNames(c), s = plainPin(name), l = s.toLowerCase();
  let k = names.indexOf(s);
  if (k < 0) k = names.findIndex((n) => n.toLowerCase() === l);
  if (k < 0) k = names.findIndex((n) => ((c.type === 'opamp' ? OPAMP_PINS[n] : PIN_ALIASES[n]) || []).includes(l));
  if (k < 0 && /^\d+$/.test(l) && +l >= 1 && +l <= names.length) k = +l - 1;
  return k;
}
/* Pins a list may leave out: they work unwired, or are often not needed. */
function pinOptional(c, k) {
  const d = TYPES[c.type], n = pinNames(c)[k];
  if (d.optTerms && k >= termsOf(c).length - d.optTerms) return true;
  if (['Microcontrollers', 'Modules', 'Sensors', 'Automation', 'MPS stations', 'Synthesizer', 'Eurorack modules'].includes(d.cat) || c.type === 'rotary') return true;
  if (d.sig) return (d.sigOut?.(c)?.has(k) ?? false) || c.type === 'sigsum' || c.type === 'encmotor' && k === 2;
  if (d.power3) return /N$/.test(n);
  if (['Instruments', 'Annotation'].includes(d.cat) && !['voltmeter', 'ammeter'].includes(c.type)) return true;
  if (d.digital) return (d.outPins?.(c) || []).includes(k) || !/^(buf|not|n?and|n?or|xn?or|tri|[sjdt]+[rk]*ff|srlatch|logicout)/.test(c.type);
  return { relay: ['NC', 'NO'], spdt: ['A', 'B'], pot: ['1', '2'], dualpot: ['A1', 'A2', 'B1', 'B2'], analogstick: ['X', 'Y', 'SW'], cttransformer: ['CT'], timer555: ['CTRL', 'RESET', 'DIS'], optocoupler: [], }[c.type]?.includes(n) || ['seg7', 'ledmatrix', 'rgbled'].includes(c.type) || (c.type === 'relay' && /^(NC|NO|COM)/.test(n) && k > 4);
}

const TYPE_WORDS = {
  r: 'resistor', res: 'resistor', c: 'capacitor', cap: 'capacitor', l: 'inductor', ind: 'inductor', coil: 'inductor', d: 'diode', potentiometer: 'pot', trimmer: 'pot', dualpotentiometer: 'dualpot', stereopotentiometer: 'dualpot', stereopot: 'dualpot', analogjoystick: 'analogstick', thumbstick: 'analogstick', bulb: 'lamp', lightbulb: 'lamp', light: 'lamp',
  v: 'dc', vsource: 'dc', voltagesource: 'dc', battery: 'dc', vdc: 'dc', dcsource: 'dc', dcvoltagesource: 'dc', cell: 'dc', powersupply: 'dc', supply: 'dc', vcc: 'rail', vdd: 'rail', power: 'rail', voltagerail: 'rail',
  vac: 'ac', acsource: 'ac', acvoltage: 'ac', acvoltagesource: 'ac', signal: 'ac', signalsource: 'ac', signalgenerator: 'ac', generator: 'ac', sine: 'ac', sinesource: 'ac', functiongenerator: 'ac', squarewave: 'ac', vpulse: 'ac', vsin: 'ac',
  i: 'isrc', idc: 'isrc', currentsource: 'isrc', isource: 'isrc', iacsource: 'iac', accurrent: 'iac', accurrentsource: 'iac', isin: 'iac',
  '7805': 'reg78', lm7805: 'reg78', l7805: 'reg78', voltageregulator: 'reg78', regulator: 'reg78', positiveregulator: 'reg78', '7905': 'reg79', lm7905: 'reg79', l7905: 'reg79', negativeregulator: 'reg79',
  gnd: 'ground', earth: 'ground', q: 'npn', transistor: 'npn', bjt: 'npn', npntransistor: 'npn', pnptransistor: 'pnp', mosfet: 'nmos', nmosfet: 'nmos', nfet: 'nmos', arduino: 'uno', arduinouno: 'uno', arduinonano: 'nano', raspberrypipico: 'pico', rpipico: 'pico', rp2040: 'pico', picow: 'pico', arduinomega: 'mega', arduinomega2560: 'mega', mega2560: 'mega', atmega2560: 'mega', esp32devkit: 'esp32', esp32wroom32: 'esp32', esp32wroom: 'esp32', esp: 'esp32', hm10: 'btmodule', esp01: 'wifimodule', esp8266: 'wifimodule', wifi: 'wifimodule', bluetooth: 'btmodule', bluetoothmodule: 'btmodule', fpgaboard: 'fpga', ice40: 'fpga', icestick: 'fpga', hcsr04: 'ultrasonic', ultrasonicsensor: 'ultrasonic', dht22: 'dht', dht11: 'dht', ssd1306: 'oled', ws2812: 'neopixel', ledstrip: 'neopixel', lcd1602: 'lcd', servomotor: 'servo', photoresistor: 'ldr', thermistor: 'ntc', mpu6050: 'imu', motionsensor: 'pir', jfet: 'njf', njfet: 'njf', pjfet: 'pjf', nchanneljfet: 'njf', pchanneljfet: 'pjf', delay: 'delaytimer', timerelay: 'delaytimer', ton: 'delaytimer', tof: 'delaytimer', ondelay: 'delaytimer', offdelay: 'delaytimer', nchannelmosfet: 'nmos', pmosfet: 'pmos', pfet: 'pmos',
  operationalamplifier: 'opamp', amplifier: 'opamp', '555': 'timer555', ne555: 'timer555', timer: 'timer555', '555timer': 'timer555', inverter: 'not', notgate: 'not', buffer: 'buf',
  pushbutton: 'button', momentary: 'button', spst: 'switch', toggle: 'switch', schottky: 'diode', lightemittingdiode: 'led', dflipflop: 'dff', jkflipflop: 'jkff', tflipflop: 'tff', srflipflop: 'srff', input: 'logicin', output: 'logicout', probe: 'logicout', label: 'netlabel', netlabel: 'netlabel', clocksource: 'clock',
};
function typeByName(t) {
  t = String(t || '').trim();
  if (TYPES[t]) return t;
  const l = t.toLowerCase(), k = l.replace(/[^a-z0-9]/g, '');
  if (TYPES[l]) return l;
  if (TYPES[k]) return k;
  if (TYPE_WORDS[k]) return TYPE_WORDS[k];
  const by = Object.values(TYPES).find((d) => !d.hidden && d.name.toLowerCase().replace(/[^a-z0-9]/g, '') === k);
  if (by) return by.type;
  const g = k.replace(/gate$/, '');
  return TYPES[g] ? g : null;
}
/** The value a name means: its key, its label, or (value, val) the part's first number. */
/* A value set in a window of its own (a melody, the steps of a drum, a memory's contents) isn't in the side panel, but can be told in a list: `tells` says what it is, `sep` what is
   between its pieces, which in a list is a semicolon (with ", ", a space inside a piece is an underscore). */
const isTold = (p) => !p.hidden || !!p.tells;
const toldOut = (p, v) => (p.sep === ', ' ? String(v).split(',').map((q) => q.trim().replace(/\s+/g, '_')) : String(v).trim().split(/\s+/)).join(';');
function propByName(type, key) {
  const ps = TYPES[type].props.filter(isTold), l = String(key).toLowerCase(), k = l.replace(/[^a-z0-9]/g, '');
  return ps.find((p) => p.key === key) || ps.find((p) => p.key.toLowerCase() === l) || ps.find((p) => p.label.toLowerCase().replace(/[^a-z0-9]/g, '') === k)
    || (/^(value|val)$/.test(k) || { resistance: 1, ohms: 1, capacitance: 1, farads: 1, inductance: 1, voltage: 1, volts: 1, current: 1, amps: 1, freq: 0 }[k] ? ps.find((p) => typeof p.def === 'number') : null)
    || ({ freq: 'f', hz: 'f', frequency: 'f', amplitude: 'amp', waveform: 'wave', shape: 'wave', hfe: 'beta', gain: 'beta', vth: 'vt', colour: 'color', dutycycle: 'duty' }[k] && ps.find((p) => p.key === { freq: 'f', hz: 'f', frequency: 'f', amplitude: 'amp', waveform: 'wave', shape: 'wave', hfe: 'beta', gain: 'beta', vth: 'vt', colour: 'color', dutycycle: 'duty' }[k])) || null;
}
/** A value as the part keeps it (undefined: it makes no sense). */
function propValue(p, v) {
  if (p.whole) { const x = wholeIn(v); return x === null || x < 0 ? undefined : x; }
  if (typeof p.def === 'number') {
    let x = typeof v === 'number' ? v : parseSI(v);
    if (/%\s*$/.test(String(v))) x /= 100;
    if (!Number.isFinite(x)) return undefined;
    if (p.key === 'duty' && x > 1) x /= 100;
    if (p.min !== undefined) x = Math.max(p.min, x);
    if (p.max !== undefined) x = Math.min(p.max, x);
    return p.int ? Math.round(x) : x;
  }
  if (p.tells) return Array.isArray(v) || String(v).includes(';') || p.sep === ', ' ? (Array.isArray(v) ? v.map(String) : String(v).split(p.sep === ', ' ? /[;,]/ : ';')).map((q) => (p.sep === ', ' ? q.replace(/_/g, ' ') : q).trim()).join(p.sep || ' ') : String(v);
  if (p.type === 'bool') return v === true || /^(true|1|yes|on|high)$/i.test(String(v));
  if (p.options) { const o = p.options.map((q) => (typeof q === 'object' ? q.value : q)), s = String(v).toLowerCase(), bare = (q) => String(q).toLowerCase().replace(/−/g, '-').replace(/[\s,;]/g, ''); return o.find((q) => String(q).toLowerCase() === s) ?? o.find((q) => bare(q) === bare(s)) ?? o.find((q) => String(q).toLowerCase().startsWith(s.slice(0, 3))); }
  return String(v);
}

/* ---------- reading a list ---------- */

const NO_NET = /^(nc|n\/c|none|null|open|floating|unconnected|)$/i;
const netName = (n) => { n = String(n ?? '').trim(); return /^(gnd|0|ground|agnd|dgnd|0v)$/i.test(n) ? 'GND' : n; };
/* Lines, or objects { ref, type, pins: { pin: net } | [nets in order], props } → { parts: [{ ref, type, nets: [net per
   terminal], props }], problems }. */
function readBuild(items) {
  const parts = [], problems = [], refs = new Set(), same = new Map();
  if (typeof items === 'string') items = items.split(/\r?\n|;/);
  if (items && !Array.isArray(items) && typeof items === 'object') items = Object.entries(items).map(([ref, v]) => (typeof v === 'string' ? `${ref} ${v}` : { ref, ...v }));
  for (const it of items || []) {
    let ref, type, sets = [], order = [];
    if (typeof it === 'string') {
      const w = it.replace(/^\s*[-•*]\s+/, '').replace(/(=[-+]?[\d.]+)\s+((?:k|M|m|u|µ|n|p)?(?:Ω|ohms?|F|H|V|A|Hz)|k|M|u|µ|n|p)(?=\s|,|$)/gi, '$1$2').replace(/\s*=\s*(?==?[^=\s]|[^\s=])/g, '=').trim().split(/[\s,]+/).filter(Boolean);
      if (w.length < 2 || /^(#|\/\/)/.test(w[0])) continue;
      [ref, type] = w;
      if (!typeByName(type) && typeByName(ref)) [ref, type] = [type, ref];
      for (const q of w.slice(2)) { const m = q.match(/^(.+?)=(.*)$/); if (m) sets.push([m[1], m[2]]); else order.push(q); }
    } else if (it && typeof it === 'object') {
      ({ ref, type } = it);
      const pins = it.pins ?? it.nodes ?? it.nets ?? it.connections;
      if (Array.isArray(pins)) order = pins.map(String); else if (pins && typeof pins === 'object') sets = Object.entries(pins).map(([k, v]) => [k, v, 'pin']);
      for (const [k, v] of Object.entries(it.props || it.values || {})) sets.push([k, v, 'prop']);
    } else continue;
    ref = String(ref || '').trim(); 
    const t = typeByName(type);
    if (!t || TYPES[t].hidden || TYPES[t].hasSheet || TYPES[t].fixed) { problems.push(`${ref}: there is no part type “${type}”`); continue; }
    const props = defaultProps(t), c = { type: t, x: 0, y: 0, rot: 0, flip: false, props };
    // Values first: how many pins a part has can depend on them.
    const rest = [];
    for (const [k, v, how] of sets) {
      const exact = pinNames(c).includes(plainPin(k)), p = how === 'pin' ? null : propByName(t, k);
      if (p && !(how !== 'prop' && exact && !TYPES[t].props.some((q) => q.key === k))) { const x = propValue(p, v); if (x === undefined) problems.push(`${ref}: “${v}” is no value for ${k}`); else props[p.key] = x; } else rest.push([k, v, how]);
    }
    const nets = termsOf(c).map(() => null);
    for (const [k, v, how] of rest) {
      const i = pinIndex(c, k);
      if (i >= 0) { if (!NO_NET.test(String(v ?? '').trim())) nets[i] = netName(v); }
      else if (how === 'prop' || /^(v\+|v-|vcc|vdd|vss|vee|gnd|vs\+|vs-|name|label|rot|at|tolerance)$/i.test(k)) continue;      // (supply pins of parts that need none here)
      else problems.push(`${ref}: a ${t} has no pin or value “${k}” (its pins: ${pinNames(c).join(' ')})`);
    }
    order.splice(nets.length).forEach((v) => { const p = TYPES[t].props.find((q) => typeof q.def === 'number' && !q.hidden), x = /^[-+]?[\d.]/.test(v) && p ? propValue(p, v) : undefined; if (x !== undefined && !sets.some(([k]) => propByName(t, k) === p)) props[p.key] = x; });      // ("V1 dc VCC GND 9V")
    order.forEach((n, i) => { if (i < nets.length && nets[i] === null && !NO_NET.test(n)) nets[i] = netName(n); });
    if (t === 'ground' || t === 'netlabel') {                    // (these only name a net)
      const to = t === 'ground' ? 'GND' : netName(props.name && props.name !== 'N1' ? props.name : ref);
      if (nets[0]) same.set(nets[0], to);
      continue;
    }
    if (!ref || refs.has(ref)) { const pre = TYPES[t].prefix || 'X'; let n = 1; while (refs.has(pre + n)) n++; ref = pre + n; }
    refs.add(ref);
    parts.push({ ref, type: t, nets, props });
  }
  const to = (n) => { for (let i = 0; i < 9 && same.has(n) && same.get(n) !== n; i++) n = same.get(n); return n; };
  for (const p of parts) p.nets = p.nets.map((n) => (n === null ? null : to(n)));
  /* A pin of one of the parts used as a net ("R1.2"): the net that pin is on. */
  const byRef = new Map(parts.map((p) => [p.ref.toLowerCase(), p]));
  for (let round = 0; round < 4; round++) for (const p of parts) p.nets = p.nets.map((n) => {
    const m = n && n.match(/^(.+)\.([^.]+)$/), q = m && byRef.get(m[1].toLowerCase());
    if (!q) return n;
    const k = pinIndex({ type: q.type, x: 0, y: 0, rot: 0, props: q.props }, m[2]);
    if (k < 0) return n;
    if (q.nets[k] === null) q.nets[k] = `${q.ref}.${k + 1}`;
    return q.nets[k];
  });
  // No ground named: the negative end of the first source is it.
  if (parts.length > 1 && !parts.some((p) => p.nets.includes('GND')) && !parts.some((p) => p.nets.some((n) => n && /^@|\./.test(n)))) {
    const src = parts.find((p) => ['dc', 'ac', 'soundfile'].includes(p.type) && p.nets[1]), g = src && src.nets[1];
    if (g) for (const p of parts) p.nets = p.nets.map((n) => (n === g ? 'GND' : n));
  }
  return { parts, problems };
}

/* ---------- checking it ---------- */

/** What is electrically wrong with it, as texts for whoever wrote it. joined(net): it is on the board already. */
function checkBuild(parts, joined = () => false) {
  const out = [], on = new Map(), as = (p) => ({ type: p.type, x: 0, y: 0, rot: 0, flip: false, props: p.props });
  for (const p of parts) p.nets.forEach((n, k) => { if (n !== null) { if (!on.has(n)) on.set(n, []); on.get(n).push([p, k]); } });
  const nm = (p, k) => `${p.ref}.${pinNames(as(p))[k]}`, sources = new Map();
  for (const p of parts) {
    const c = as(p), open = p.nets.map((n, k) => k).filter((k) => p.nets[k] === null && !pinOptional(c, k));
    if (open.length) out.push(`${open.map((k) => nm(p, k)).join(' and ')} ${open.length > 1 ? 'are' : 'is'} not connected to anything`);
    if (p.nets.length === 2 && p.nets[0] !== null && p.nets[0] === p.nets[1]) out.push(`both ends of ${p.ref} are on ${p.nets[0]}: it is shorted out`);
    if (p.nets.length === 2) p.nets.forEach((n, k) => { if (n && n !== 'GND' && on.get(n).length === 1 && !joined(n)) out.push(`${nm(p, k)} is the only pin on net ${n}, so it is not connected to anything`); });
    if (p.type === 'dc' || p.type === 'rail') {
      const key = p.type === 'rail' ? [p.nets[0], 'GND'] : [...p.nets];
      if (p.type === 'rail' && p.nets[0] === 'GND') out.push(`${p.ref} is shorted to ground`);
      const k = [...key].sort().join('|'), was = sources.get(k);
      if (was && key[0] !== key[1]) out.push(`${was} and ${p.ref} are two voltage sources across the same two nets`); else sources.set(k, p.ref);
    }
  }
  return out;
}
/** Runs the parts, joined by name and laid out nowhere, for a moment: what fails, as texts. `on`: { components, wires,
    settings } they join (or nothing), `at(net)`: where on it a net is. */
function tryBuild(parts, on, at) {
  const out = [], comps = [], add = (type, x, y, props) => comps.push({ id: 'b' + comps.length, type, x, y, rot: 0, flip: false, props: { ...defaultProps(type), ...props } });
  const label = (n, x, y) => (n === 'GND' ? add('ground', x, y) : add('netlabel', x, y, { name: '§' + n })), mine = new Map(), used = new Map();
  parts.forEach((p, i) => {
    const c = { id: 'q' + i, type: p.type, name: p.ref, x: 5000 + i * 80, y: 5000, rot: 0, flip: false, props: { ...p.props } };
    comps.push(c); mine.set(c.id, p.ref);
    termPos(c).forEach(([x, y], k) => { const n = p.nets[k]; if (n) { label(n, x, y); used.set(n, true); } });
  });
  for (const n of used.keys()) { const p = n !== 'GND' && at?.(n); if (p) label(n, p[0], p[1]); }
  try {
    // At rest (capacitors charged, so a start's inrush is no fault): what burns out, what is shorted.
    const rest = (d) => { const s = new Simulator(); s.dt = 1; s.trap = false; s.setNetlist(buildNetlist(d)); s.S.mode = 'dc'; s.S.acx = 0; return [s, Analysis.settle(s)]; };
    const whole = { components: [...(on?.components || []), ...comps], wires: on?.wires || [] }, before = new Set();
    if (on?.components?.length) { const [s0] = rest(on); if (s0.error) return out; for (const id of s0.overloaded()) before.add(id); }      // (it didn't work before either)
    const [dc] = rest(whole);
    const sim = new Simulator(), t0 = performance.now();
    sim.dt = on?.settings?.dt || 5e-6;
    sim.setNetlist(buildNetlist(whole));
    let clash = 0;
    for (let k = 0; k < 300 && performance.now() - t0 < 150; k++) {
      if (!sim.step()) { out.push('the simulation fails: ' + String(sim.error)); break; }
      if (sim.conflicts().length) clash++;
    }
    for (const w of sim.net.widthErrors || []) if (w.kind === 'signal' || w.kind === 'driven') out.push(w.kind === 'signal' ? 'a signal is joined to a normal wire: it needs a converter between them (v2s, i2s, s2v or s2i)' : `two outputs drive the same signal: ${w.name}`);
    const nameOf = (id) => mine.get(id) || on?.components?.find((c) => c.id === id)?.name;
    for (const id of dc.error ? [] : dc.overloaded()) if (!before.has(id) && nameOf(id)) out.push(`too much current flows through ${nameOf(id)}: it would burn out (is a series resistor missing, or is it across the supply?)`);
    if (clash > 80) out.push('two logic outputs drive the same net to different values');
    // A source that is short-circuited: kiloamperes.
    for (const el of dc.error ? [] : dc.net.elements) if (mine.has(el.id) && ['dc', 'rail', 'ac'].includes(el.type) && Math.abs(el.ti?.[0] || 0) > 1000) out.push(`${mine.get(el.id)} is short-circuited`);
  } catch (e) { console.warn(e); }
  return out;
}

/* ---------- drawing it ---------- */

/*
 * Places new parts as a textbook schematic: sources on the left, the signal going right, supplies up,
 * each ground symbol under its pin, joined pins in line. comps: the parts, in circ already; nets:
 * [{ name, pins: [{ c, k }], at: [[x, y]…] where it is on the board already }]. Ground symbols and the
 * labels of nets too wide to draw as wires are added. Returns { added, joins } for layOut (js/route.js).
 *
 * It is a search: many small changes to the places and turns of the parts, kept when the drawing gets
 * better (or, early on, not much worse), by a cost of what makes a schematic hard to read: parts and
 * their texts over each other, long wires, corners, wires through parts, crossings, grounds that don't
 * point down. The best of a few runs is taken. The same parts always give the same drawing.
 */
const SOURCES = new Set(['dc', 'ac', 'soundfile', 'isrc', 'iac', 'rail', 'clock', 'logicin', 'const', 'slider', 'joystick', 'awg']);
const SINKS = new Set(['led', 'lamp', 'speaker', 'buzzer', 'buzzer_a', 'motor', 'logicout', 'eu_out', 'voltmeter', 'seg7', 'rgbled', 'oscilloscope']);
function arrange(circ, comps, nets) {
  const N = comps.length, all = new Set(comps), old = circ.components.filter((c) => !all.has(c));
  const fixedBoxes = [...old.filter((c) => !TYPES[c.type].annotation || c.type === 'netlabel').map((c) => worldBox(c)), ...circ.wires.map((w) => [Math.min(w.x1, w.x2) - 0.3, Math.min(w.y1, w.y2) - 0.3, Math.max(w.x1, w.x2) + 0.3, Math.max(w.y1, w.y2) + 0.3])];
  let seed = 7 + N * 13;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, int = (n) => Math.floor(rnd() * n);

  // Each net: ground, a supply, or a signal; drawn as wires, or (a big one) as a label at each pin.
  const at = comps.map((c) => termsOf(c).map(() => null)), idx = new Map(comps.map((c, i) => [c, i]));
  const list = nets.map((n) => {
    const gnd = n.name === 'GND', src = n.pins.some(({ c, k }) => (c.type === 'rail') || (c.type === 'dc' && k === 0)), size = n.pins.length + (n.at?.length ? 1 : 0);
    const q = { name: n.name, gnd, sup: !gnd && src, label: !gnd && size > (src ? 5 : 7), pins: n.pins.map(({ c, k }) => [idx.get(c), k]), at: n.at || [] };
    for (const [i, k] of q.pins) at[i][k] = q;
    return q;
  });
  const wired = list.filter((n) => !n.gnd && !n.label && n.pins.length + n.at.length > 1);

  // Each part's ways to lie: its pins, which way each leaves it, what it covers, and how good that way is.
  const dirOf = ([x, y], b) => { const d = [[x - b[0], -1, 0], [b[2] - x, 1, 0], [y - b[1], 0, -1], [b[3] - y, 0, 1]].sort((p, q) => p[0] - q[0])[0]; return [d[1], d[2]]; };
  const TR = new Set(['npn', 'pnp', 'nmos', 'pmos', 'njf', 'pjf']), UP = new Set(['dc', 'ac', 'soundfile', 'isrc', 'iac']);
  const opts = comps.map((c, i) => {
    const two = termsOf(c).length === 2 && !TYPES[c.type].digital, out = [], text = `${c.name || ''} ${(() => { try { return TYPES[c.type].label?.(c) || ''; } catch { return ''; } })()}`.trim(), tw = textW(text, 0.75) + 0.3;
    for (const flip of [false, true]) for (let rot = 0; rot < 4; rot++) {
      let pen = 0;
      if (two) { if (flip) continue; if (UP.has(c.type)) pen += [0, 14, 7, 14][rot]; else if (rot === 2) pen += 0.3; else if (rot) pen += 0.6; }
      else if (TR.has(c.type)) { const p = c.type[0] === 'p', dn = rot === 2; pen += rot & 1 ? 12 : (dn !== p ? (p ? 4 : 9) : 0) + ((dn ? !flip : flip) ? 0.8 : 0); }      // (emitter or source down, a P type's up; or mirrored)
      else if (c.type === 'opamp') { if (rot === 2 && flip) pen += 0.4; else if (rot || flip) continue; }
      else if (rot || (flip && (TYPES[c.type].digital || ['timer555', 'seg7'].includes(c.type) || ['Instruments', 'Modules', 'Microcontrollers'].includes(TYPES[c.type].cat)))) { if (c.type !== 'pot' || flip) continue; pen += [0, 2, 3, 2][rot]; }
      else if (flip) pen += 2;
      const o = { ...c, x: 0, y: 0, rot, flip }, b = worldBox(o), t = termPos(o), dirs = t.map((p) => dirOf(p, b));
      const full = [...b], grow = (q) => { full[0] = Math.min(full[0], q[0]); full[1] = Math.min(full[1], q[1]); full[2] = Math.max(full[2], q[2]); full[3] = Math.max(full[3], q[3]); };
      // its name and value: over it when it lies, on its right when it stands
      const off = (() => { const d = TYPES[c.type], f = d.labelOff; return (typeof f === 'function' ? d.labelOff(c) : f) || [0, -1.2]; })(), [lx, ly] = xf(o, off[0], off[1]);
      if (Math.abs(lx) > Math.abs(ly)) grow(lx > 0 ? [lx, ly - 0.5, lx + tw, ly + 0.5] : [lx - tw, ly - 0.5, lx, ly + 0.5]); else grow([lx - tw / 2, ly - 0.5, lx + tw / 2, ly + 0.5]);
      const stubs = [];
      at[i].forEach((n, k) => {
        if (!n) return;
        const [dx, dy] = dirs[k], [x, y] = t[k];
        if (n.gnd) {
          pen += dy > 0 ? 0 : dx ? (two ? 5.5 : 3) : 18;
          const g = dy > 0 ? [x, y] : dx ? [x + dx, y] : [Math.ceil(b[2]) + 1, y - 1];
          stubs.push({ k, type: 'ground', x: g[0], y: g[1], rot: 0 }); grow([g[0] - 0.9, g[1], g[0] + 0.9, g[1] + 1.9]);
        } else if (n.label) {
          pen += n.sup ? (dy < 0 ? 0 : dx ? 2 : 8) : dx ? 0 : 1.5;
          const r = dx > 0 ? 0 : dx < 0 ? 2 : dy < 0 ? 3 : 1, W = labelGeom(n.name, 'input').x1 + 0.3, x1 = x + dx, y1 = y + dy;
          stubs.push({ k, type: 'netlabel', x: x1, y: y1, rot: r, name: n.name }); grow([Math.min(x1, x1 + dx * W) - (dx ? 0 : 0.6), Math.min(y1, y1 + dy * W) - (dy ? 0 : 0.6), Math.max(x1, x1 + dx * W) + (dx ? 0 : 0.6), Math.max(y1, y1 + dy * W) + (dy ? 0 : 0.6)]);
        } else if (n.sup && !(c.type === 'rail')) pen += dy < 0 ? 0 : dx ? (two ? 2.2 : 1) : 8;
      });
      out.push({ rot, flip, pen, t, dirs, core: [b[0] + 0.3, b[1] + 0.3, b[2] - 0.3, b[3] - 0.3], full, stubs });
    }
    return out;
  });

  // The cost of a drawing: X, Y, O (place and way of each part).
  const X = new Array(N).fill(0), Y = new Array(N).fill(0), O = new Array(N).fill(0);
  const opt = (i) => opts[i][O[i]];
  const segs = [];                                                              // [x1, y1, x2, y2, net]
  const hits = (x1, y1, x2, y2) => {
    let h = 0;
    if (x1 > x2) [x1, x2] = [x2, x1];
    if (y1 > y2) [y1, y2] = [y2, y1];
    for (let i = 0; i < N; i++) { const b = opt(i).core; if (x1 < X[i] + b[2] && x2 > X[i] + b[0] && y1 < Y[i] + b[3] && y2 > Y[i] + b[1]) h++; }
    for (const b of fixedBoxes) if (x1 < b[2] - 0.35 && x2 > b[0] + 0.35 && y1 < b[3] - 0.35 && y2 > b[1] + 0.35) h++;
    return h;
  };
  /* A wire between two pins, a and b: [x, y, the way it leaves]. */
  const way = (a, b, put, net) => {
    const [ax, ay, adx, ady] = a, [bx, by, bdx, bdy] = b, dx = bx - ax, dy = by - ay;
    let best = Infinity, pick = null;
    const tryPath = (pts, bends) => {
      let c = bends * 1.6;
      const f = pts[1], l = pts[pts.length - 2];
      // leaving against the way the pin points means going round the part
      const s = (f[0] - ax) * adx + (f[1] - ay) * ady, e = (l[0] - bx) * bdx + (l[1] - by) * bdy;
      if (s < 0) c += 7; else if (s === 0) c += 0.8;
      if (e < 0) c += 7; else if (e === 0) c += 0.8;
      if (c >= best) return;
      for (let i = 0; i + 1 < pts.length; i++) c += 8 * hits(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
      if (c < best) { best = c; pick = pts; }
    };
    if (!dx && !dy) return 0;
    if (!dx || !dy) tryPath([[ax, ay], [bx, by]], 0);
    else {
      tryPath([[ax, ay], [bx, ay], [bx, by]], 1); tryPath([[ax, ay], [ax, by], [bx, by]], 1);
      const mx = Math.round((ax + bx) / 2), my = Math.round((ay + by) / 2);
      if (Math.abs(dx) > 1) tryPath([[ax, ay], [mx, ay], [mx, by], [bx, by]], 2);
      if (Math.abs(dy) > 1) tryPath([[ax, ay], [ax, my], [bx, my], [bx, by]], 2);
    }
    if (put) for (let i = 0; i + 1 < pick.length; i++) segs.push([pick[i][0], pick[i][1], pick[i + 1][0], pick[i + 1][1], net]);
    return best + (Math.abs(dx) + Math.abs(dy)) * 0.55;
  };
  const pinAt = (i, k) => { const o = opt(i); return [X[i] + o.t[k][0], Y[i] + o.t[k][1], o.dirs[k][0], o.dirs[k][1]]; };
  const tree = (n) => {                                                         // (each net as a tree of its nearest pins)
    const P = n.pins.map(([i, k]) => pinAt(i, k));
    if (n.at.length) {                                                          // (what is on the board already counts as one pin: the nearest)
      const [cx, cy] = P[0]; let b = null, d = Infinity;
      for (const p of n.at) { const e = Math.abs(p[0] - cx) + Math.abs(p[1] - cy); if (e < d) { d = e; b = p; } }
      P.push([b[0], b[1], 0, 0]);
    }
    const m = P.length, inn = new Uint8Array(m), D = new Float64Array(m).fill(Infinity), from = new Int32Array(m), out = [];
    let u = 0; inn[0] = 1;
    for (let c = 1; c < m; c++) {
      let v = -1;
      for (let j = 0; j < m; j++) if (!inn[j]) { const d = Math.abs(P[j][0] - P[u][0]) + Math.abs(P[j][1] - P[u][1]) + (P[j][0] === P[u][0] || P[j][1] === P[u][1] ? 0 : 1.5); if (d < D[j]) { D[j] = d; from[j] = u; } if (v < 0 || D[j] < D[v]) v = j; }
      inn[v] = 1; out.push([from[v], v]); u = v;
    }
    return [P, out];
  };
  const drives = comps.map((c) => new Set(TYPES[c.type].digital ? TYPES[c.type].outPins(c) : c.type === 'opamp' || c.type.startsWith('reg7') ? [2] : c.type === 'timer555' ? [3] : TR.has(c.type) ? [1, 2] : SOURCES.has(c.type) ? termsOf(c).map((_, k) => k) : []));
  const gates = comps.map((c) => new Set(TR.has(c.type) ? [0] : c.type === 'opamp' ? [0, 1] : TYPES[c.type].digital ? termsOf(c).map((_, k) => k).filter((k) => !TYPES[c.type].outPins(c).includes(k)) : c.type === 'timer555' ? [0, 1] : []));
  const role = comps.map((c) => (SOURCES.has(c.type) ? 1 : SINKS.has(c.type) ? -1 : 0));
  const cost = () => {
    let c = 0, x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (let i = 0; i < N; i++) {
      const o = opt(i), b = o.full;
      c += o.pen;
      x1 = Math.min(x1, X[i] + b[0]); y1 = Math.min(y1, Y[i] + b[1]); x2 = Math.max(x2, X[i] + b[2]); y2 = Math.max(y2, Y[i] + b[3]);
      for (let j = 0; j < i; j++) {
        const q = opt(j).full, w = Math.min(X[i] + b[2], X[j] + q[2]) - Math.max(X[i] + b[0], X[j] + q[0]) + 1, h = Math.min(Y[i] + b[3], Y[j] + q[3]) - Math.max(Y[i] + b[1], Y[j] + q[1]) + 1;
        if (w > 0 && h > 0) c += (w > 1 && h > 1 ? 30 : 8) + 6 * Math.min(w, h) + w * h;
      }
      for (const q of fixedBoxes) { const w = Math.min(X[i] + b[2], q[2]) - Math.max(X[i] + b[0], q[0]) + 1, h = Math.min(Y[i] + b[3], q[3]) - Math.max(Y[i] + b[1], q[1]) + 1; if (w > 0 && h > 0) c += (w > 1 && h > 1 ? 30 : 8) + 6 * Math.min(w, h) + Math.min(60, w * h); }
    }
    c += 0.08 * (x2 - x1) + 0.45 * (y2 - y1);
    for (let i = 0; i < N; i++) if (role[i]) c += Math.max(0, (role[i] > 0 ? X[i] - x1 : x2 - X[i]) - 3) * 0.2;
    segs.length = 0;
    for (const n of wired) {
      const [P, T] = tree(n);
      for (const [a, b] of T) c += way(P[a], P[b], true, n);
      for (const [i, k] of n.pins) if (drives[i].has(k)) for (const [j, m] of n.pins) if (j !== i && gates[j].has(m)) { const d = P[n.pins.findIndex((q) => q[0] === j && q[1] === m)][0] - P[n.pins.findIndex((q) => q[0] === i && q[1] === k)][0]; if (d < 3) c += Math.min(6, (3 - d) * 0.5); }
    }
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i], sx1 = Math.min(s[0], s[2]), sx2 = Math.max(s[0], s[2]), sy1 = Math.min(s[1], s[3]), sy2 = Math.max(s[1], s[3]);
      for (let j = 0; j < i; j++) {
        const q = segs[j];
        if (q[4] === s[4] || Math.max(q[0], q[2]) < sx1 || Math.min(q[0], q[2]) > sx2 || Math.max(q[1], q[3]) < sy1 || Math.min(q[1], q[3]) > sy2) continue;
        c += (s[0] === s[2]) === (q[0] === q[2]) ? 9 : 3.5;                       // (one over the other; or only across)
      }
      for (let p = 0; p < N; p++) { const o = opt(p); for (let k = 0; k < o.t.length; k++) { if (at[p][k] === s[4]) continue; const x = X[p] + o.t[k][0], y = Y[p] + o.t[k][1]; if (x >= sx1 && x <= sx2 && y >= sy1 && y <= sy2) c += 9; } }
    }
    return c;
  };

  // Where to start: from the sources on, each part one column further, hung on what it is joined to.
  const touch = comps.map((_, i) => wired.filter((n) => n.pins.some((p) => p[0] === i)));
  const anchor = wired.map((n) => n.at[0]).find(Boolean), box0 = fixedBoxes.length ? fixedBoxes.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]) : null;
  const start = () => {
    const depth = new Array(N).fill(-1), q = comps.map((c, i) => i).filter((i) => role[i] > 0);
    if (!q.length && N) q.push(int(N));
    q.forEach((i) => { depth[i] = 0; });
    for (let i = 0; i < q.length; i++) for (const n of touch[q[i]]) for (const [j] of n.pins) if (depth[j] < 0) { depth[j] = depth[q[i]] + 1; q.push(j); }
    const rows = [], x0 = anchor ? anchor[0] + 4 : 0, y0 = anchor ? anchor[1] : 0;
    for (let i = 0; i < N; i++) { const d = Math.max(0, depth[i]); rows[d] = (rows[d] || 0) + 1; X[i] = x0 + d * 8; Y[i] = y0 + rows[d] * 7; O[i] = opts[i].reduce((b, o, k) => (o.pen < opts[i][b].pen ? k : b), 0); }
  };
  const run = (steps) => {
    let now = cost(), best = now, keep = [X.slice(), Y.slice(), O.slice()];
    for (let s = 0; s < steps; s++) {
      const T = 9 * Math.pow(0.012, s / steps), i = int(N), r = rnd(), sx = X.slice(), sy = Y.slice(), so = O.slice();
      if (r < 0.4 && touch[i].length) {                                            // beside, or in line with, a pin it is joined to
        const n = touch[i][int(touch[i].length)], mine = n.pins.filter((p) => p[0] === i), others = n.pins.filter((p) => p[0] !== i);
        if (!others.length && !n.at.length) continue;
        const k = mine[int(mine.length)][1], e = others.length ? pinAt(...others[int(others.length)]) : [...n.at[int(n.at.length)], 0, 0];
        if (rnd() < 0.5) O[i] = int(opts[i].length);
        const [tx, ty] = opt(i).t[k], g = 2 + int(4);
        if (rnd() < 0.6 && (e[2] || e[3])) { X[i] = e[0] + e[2] * g - tx; Y[i] = e[1] + e[3] * g - ty; }
        else if (rnd() < 0.5) X[i] = e[0] - tx; else Y[i] = e[1] - ty;
      } else if (r < 0.62) { if (rnd() < 0.5) X[i] += int(9) - 4; else Y[i] += int(9) - 4; }
      else if (r < 0.75) O[i] = int(opts[i].length);
      else if (r < 0.84 && N > 1) { const j = int(N); [X[i], X[j]] = [X[j], X[i]]; [Y[i], Y[j]] = [Y[j], Y[i]]; }
      else if (N > 1) {                                                            // all on one side of a line, together
        const d = (int(2) * 2 - 1) * (1 + int(3)), v = rnd() < 0.5 ? X : Y, l = v[i], side = rnd() < 0.5;
        for (let j = 0; j < N; j++) if (side ? v[j] >= l : v[j] <= l) v[j] += d;
      }
      const c = cost();
      if (c <= now || rnd() < Math.exp((now - c) / T)) { now = c; if (c < best - 1e-9) { best = c; keep = [X.slice(), Y.slice(), O.slice()]; } }
      else for (let j = 0; j < N; j++) { X[j] = sx[j]; Y[j] = sy[j]; O[j] = so[j]; }
    }
    return { best, keep };
  };
  let top = null;
  const t0 = performance.now(), steps = Math.round(clamp(40000 / Math.sqrt(Math.max(1, N)), 5000, 14000));
  if (N) for (let r = 0; r < 5 && (r < 1 || performance.now() - t0 < 700); r++) { start(); const q = run(N === 1 && !wired.length ? 200 : steps); if (!top || q.best < top.best) top = q; }
  if (top) top.keep.forEach((v, k) => { const to = [X, Y, O][k]; v.forEach((q, i) => { to[i] = q; }); });

  // Beside what is there (when it joins none of it), at the middle of what is there.
  let dx = 0, dy = 0;
  if (N && !wired.some((n) => n.at.length)) {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < N; i++) { const f = opt(i).full; b[0] = Math.min(b[0], X[i] + f[0]); b[1] = Math.min(b[1], Y[i] + f[1]); b[2] = Math.max(b[2], X[i] + f[2]); b[3] = Math.max(b[3], Y[i] + f[3]); }
    if (box0) { dx = Math.ceil(box0[2] + 5 - b[0]); dy = Math.round((box0[1] + box0[3]) / 2 - (b[1] + b[3]) / 2); } else { dx = -Math.round((b[0] + b[2]) / 2); dy = -Math.round((b[1] + b[3]) / 2); }
    if (circ.board && confined(circ.board)) {
      const p = pageOf(circ.board);
      if (!box0) { dx += Math.round(p.x + p.w / 2); dy += Math.round(p.y + p.h / 2); } else if (b[2] + dx > p.x + p.w) { dx = Math.round(box0[0] - b[0]); dy = Math.ceil(box0[3] + 5 - b[1]); }
      [dx, dy] = clampMove(circ.board, b, dx, dy);
    }
  }
  const added = [...comps], joins = [];
  comps.forEach((c, i) => {
    const o = opt(i);
    c.x = X[i] + dx; c.y = Y[i] + dy; c.rot = o.rot; c.flip = o.flip;
    for (const s of o.stubs) {
      const g = { id: uid(), type: s.type, x: c.x + s.x, y: c.y + s.y, rot: s.rot, flip: false, props: defaultProps(s.type) };
      if (s.name) g.props.name = s.name;
      circ.components.push(g); added.push(g); joins.push([{ c, k: s.k }, { c: g, k: 0 }]);
    }
  });
  for (const n of list) {
    if (n.label && n.at.length) { const [x, y] = n.at[0], g = { id: uid(), type: 'netlabel', x, y, rot: 0, flip: false, props: { ...defaultProps('netlabel'), name: n.name } }; circ.components.push(g); }
    if (n.gnd || n.label) continue;
    const P = [...n.pins.map(([i, k]) => ({ c: comps[i], k }))], [pts, T] = n.pins.length + n.at.length > 1 ? tree(n) : [[], []];
    for (const [a, b] of T) joins.push(Object.assign([P[a] || { x: pts[a][0], y: pts[a][1] }, P[b] || { x: pts[b][0], y: pts[b][1] }], { net: n.name }));
  }
  return { added, joins };
}

/* ---------- known circuits, as such lists ---------- */

/** A drawn circuit as a list of lines (its open ends named IN and OUT, the leftmost and the rightmost). */
function listOf(d, ends_ = true) {
  const net = buildNetlist({ components: d.components, wires: d.wires }), names = new Map(), count = {}, lines = [];
  const key = (x, y) => { const p = net.points.get(x + ',' + y); return !p ? null : p.lone ? `alone ${x},${y}` : p.g ? 'g' + p.g[0] : p.node === 0 ? 'GND' : p.node; };      // (a pin nothing is joined to is at 0 V in the netlist, but not on GND)
  for (const c of d.components) if (c.type === 'ground') { const k = key(c.x, c.y); if (k !== null) names.set(k, 'GND'); }
  for (const c of d.components) if (c.type === 'netlabel') { const k = key(c.x, c.y); if (k !== null && !names.has(k)) names.set(k, c.props.name); }
  for (const c of d.components) if (c.type === 'rail') { const k = key(c.x, c.y); if (k !== null && !names.has(k)) names.set(k, [...names.values()].includes('VCC') ? 'VCC' + names.size : 'VCC'); }
  const pins = new Set(d.components.flatMap((c) => termPos(c).map((p) => p.join()))), ends = new Map();
  for (const w of d.wires) for (const p of [[w.x1, w.y1], [w.x2, w.y2]]) ends.set(p.join(), (ends.get(p.join()) || 0) + 1);
  // Its open ends: wires that end nowhere, and pins nothing is joined to.
  const alone = new Map();
  for (const c of d.components) if (!['text'].includes(c.type)) termPos(c).forEach((p, k) => { const q = key(...p); if (q !== null) alone.set(q, [...(alone.get(q) || []), [p, c, k]]); });
  const single = [...alone.values()].filter((a) => a.length === 1).map((a) => a[0]);
  const unused = new Set(single.filter(([p, c, k]) => pinOptional(c, k) && !ends.has(p.join())).map(([, c, k]) => c.id + '.' + k));
  const open = !ends_ ? [] : [...[...ends].filter(([p, n]) => n === 1 && !pins.has(p)).map(([p]) => p.split(',').map(Number)), ...single.filter(([, c, k]) => !unused.has(c.id + '.' + k)).map(([p]) => p)].sort((a, b) => a[0] - b[0]);
  const mid = d.components.reduce((s, c) => s + c.x, 0) / Math.max(1, d.components.length);
  for (const p of open) { const k = key(...p); if (k === null || names.has(k)) continue; const s = p[0] < mid ? 'IN' : 'OUT'; let n = s, i = 2; while ([...names.values()].includes(n)) n = s + i++; names.set(k, n); }
  let num = 0;
  const nameOf = (k) => { if (!names.has(k)) names.set(k, 'N' + ++num); return names.get(k); };
  for (const c of d.components) {
    const t = TYPES[c.type];
    if (['ground', 'netlabel', 'text'].includes(c.type) || t.annotation || t.hidden || t.hasSheet) continue;
    const pre = t.prefix || 'X', ref = c.name || pre + (count[pre] = (count[pre] || 0) + 1);
    const vals = t.props.filter((p, i) => isTold(p) && !(p.tells && String(c.props[p.key]).length > 600) && c.props[p.key] !== undefined && c.props[p.key] !== '' && (c.props[p.key] !== p.def || (i === 0 && ['resistor', 'capacitor', 'inductor', 'dc', 'rail', 'zener', 'clock'].includes(c.type)))).map((p) => `${p.key}=${p.tells ? toldOut(p, c.props[p.key]) : typeof c.props[p.key] === 'number' ? fmtSI(c.props[p.key], '', 3, false) : String(c.props[p.key]).replace(/\s*,\s*/g, ';').replace(/\s+/g, '')}`);
    lines.push([ref, c.type, ...termPos(c).map(([x, y], k) => { const n = key(x, y); return n === null || unused.has(c.id + '.' + k) ? null : `${pinNames(c)[k]}=${nameOf(n)}`; }).filter(Boolean), ...vals].join(' '));
  }
  return lines;
}
/** The built-in stickers and examples as lists: circuits known to work, for the AI to copy and adapt. */
let recipesText = null;
function recipes() {
  if (recipesText) return recipesText;
  const out = [];
  try {
    for (const ex of EXAMPLES) out.push([ex.name, listOf(ex.build(), false)]);
    for (const g of WB.builtins.tree()) for (const it of g.items) out.push([it.label, listOf(WB.parse(it.make()))]);
  } catch (e) { console.warn(e); }
  return (recipesText = out.map(([n, l]) => `${n}: ${l.join(' | ')}`).join('\n'));
}
