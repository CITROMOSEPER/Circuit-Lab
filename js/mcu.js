'use strict';
// Arduino boards: the Uno and the Nano, two shapes of the same ATmega328P, and the Mega with its ATmega2560 (CHIPS). The processor and its peripherals
// are avr8js (js/vendor/avr8js); the program is machine code, compiled in the app by Arduino's own compiler
// (js/code.js) and kept in the part (props.prog), with the sketch it came from (props.files).
//
// The processor runs ahead of the circuit, at most to the end of the time step, and stops at the instruction
// that changes a wired pin: the solver's step ends exactly there (js/sim.js, adapt), the pin changes, and it runs
// on. So a pulse is as long as the program makes it, to a clock cycle, whatever the time step. What it reads
// of the circuit is as it was at the end of the last part of a step.
//
// Pins are as the chip's: an output has about 25 Ω, a pull-up 35 kΩ, inputs switch with hysteresis around half
// the supply, the ADC sees the pin's real voltage. I²C goes from the board to its devices byte by byte (its
// timing kept, its wires resting high): bit by bit, a screen would take the solver minutes.
// So do the serial ports (Wires), between boards whose TX and RX are joined: a byte takes its time, and at another speed it is garbage.

const F_CPU = 16e6;
const PIN_LOW = 0, PIN_HIGH = 1, PIN_IN = 2, PIN_PULLUP = 3;
const R_OUT = 25, R_PULLUP = 35e3, PIN_IMAX = 0.04;

const b64bytes = (s) => { try { return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); } catch { return new Uint8Array(0); } };
const bytesB64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
/** An Intel HEX file's bytes. */
function hexBytes(text) {
  const out = []; let hi = 0;
  for (const l of String(text).split(/\r?\n/)) {
    if (l[0] !== ':') continue;
    const n = parseInt(l.slice(1, 3), 16), at = parseInt(l.slice(3, 7), 16), kind = parseInt(l.slice(7, 9), 16);
    if (kind === 1) break;
    if (kind === 2) hi = parseInt(l.slice(9, 13), 16) * 16;
    if (kind === 4) hi = parseInt(l.slice(9, 13), 16) * 65536;
    if (kind === 0) for (let i = 0; i < n; i++) out[hi + at + i] = parseInt(l.slice(9 + 2 * i, 11 + 2 * i), 16);
  }
  return Uint8Array.from(out, (v) => v ?? 0xff);
}

/* ---------- serial ports joined by wires ---------- */

/* A part with serial ports has def.serial(c, el): a list of { tx, rx } (its terminals, −1: none); def.baud(el, port): its speed now, 0 when it
   isn't open; and el.st.sin[port]: what has arrived. An Arduino's other pins can be a serial port too (SoftwareSerial), bit by bit: its program
   makes and reads each edge itself, so there a byte is taken from its pin's edges (softEdge), or put on it as edges (softIn). */
const Wires = {
  /** Which ports hear each of a part's: el.hear[port] = [[part, its port], …]. */
  connect(el, net) {
    const own = el.def.serial(el.c, el); el.hear = own.map(() => []);
    for (const e of net.elements) if (e.def.serial) e.def.serial(e.c, e).forEach((q, j) => own.forEach((p, i) => { if (p.tx >= 0 && q.rx >= 0 && !el.pts[p.tx].lone && !e.pts[q.rx].lone && (el.n[p.tx] || 0) === e.n[q.rx] && e.n[q.rx]) el.hear[i].push([e, j]); }));
    for (const e of net.elements) if (e !== el && e.def.softPins) for (const pin of e.def.softPins(e)) own.forEach((p, i) => { if (p.tx >= 0 && el.n[p.tx] && e.n[e.def.io[pin]] === el.n[p.tx]) el.hear[i].push([e, ~pin]); });
  },
  send(el, port, byte) {
    const speed = el.def.baud(el, port);
    for (const [e, j] of el.hear?.[port] || []) {
      if (j < 0) { softIn(e, ~j, byte, speed); continue; }
      const b = e.def.baud(e, j); if (!b) continue;
      const q = (e.st.sin ||= [])[j] ||= []; if (q.length < 4096) q.push(Math.abs(b / speed - 1) < 0.045 ? byte : (byte * 73 + 41 + q.length * 17) & 255);
      e.def.heard?.(e, j);
    }
  },
};

/** A byte onto a pin of an Arduino, edge by edge, while its program runs. */
function softIn(el, pin, byte, speed) {
  const m = el.st.mcu; if (!m || !speed) return;
  const s = (m.soft ||= {})[pin] ||= { q: [], busy: false }; if (s.q.length < 4096) s.q.push(byte); if (s.busy) return;
  const cpu = m.cpu, [p, b] = el.def.chip.pins[pin], bit = F_CPU / speed; let k = 0, x = 0, t0 = 0; s.busy = true;
  const go = () => {
    if (!k) { if (!s.q.length) { s.busy = false; return; } x = s.q.shift(); t0 = cpu.cycles; }
    m.ports[p].setPin(b, k === 0 ? false : k < 9 ? !!((x >> (k - 1)) & 1) : true);
    k = k === 9 ? 10 : k === 10 ? 0 : k + 1; cpu.addClockEvent(go, Math.max(1, Math.round(t0 + (k || 11) * bit) - cpu.cycles));
  };
  cpu.addClockEvent(go, 1);
}
/** An edge on a pin that leads to a serial port: from the first, the byte's ten bits. */
function softEdge(m, s, state) {
  const o = (m.softs ||= {})[s.pin] ||= { lv: 0, on: false, up: false, e: [] }, cpu = m.cpu, lv = state === PIN_HIGH ? 1 : state === PIN_LOW ? 0 : o.lv; if (lv === o.lv) return;
  o.lv = lv; if (o.on) { o.e.push(cpu.cycles, lv); return; } if (lv) { o.up = true; return; }
  const baud = s.e.def.baud(s.e, s.j); if (!o.up || !baud) return;
  const t0 = cpu.cycles, bit = F_CPU / baud; o.on = true; o.e.length = 0; (m.txd ||= [])[s.pin] = true;          // (the circuit sees the line at rest)
  cpu.addClockEvent(() => {
    let x = 0; for (let i = 0; i < 8; i++) { const t = t0 + (1.5 + i) * bit; let v = 0; for (let k = 0; k < o.e.length && o.e[k] <= t; k += 2) v = o.e[k + 1]; x |= v << i; }
    o.on = false; o.up = !!o.lv; m.txd[s.pin] = false; m.look |= 1 << s.p;
    const q = (s.e.st.sin ||= [])[s.j] ||= []; if (q.length < 4096) q.push(x); s.e.def.heard?.(s.e, s.j);
  }, Math.round(9.5 * bit));
}

/* ---------- the processor in a board ---------- */

/* The two chips: their memory, the peripherals' registers, and which port and bit each of the board's pins is on. */
const CHIPS = (() => {
  const A = AVR8, row = (port, ...bits) => bits.map((b) => [port, b]), int = (n) => ({ EICR: n < 4 ? 0x69 : 0x6a, EIMSK: 0x3d, EIFR: 0x3c, index: n, iscOffset: 2 * (n % 4), interrupt: 2 + 2 * n });
  const P = 'A B C D E F G H J K L'.split(' '), port = (l, more) => ({ ...A[`port${l}Config`], externalInterrupts: [], pinChange: undefined, ...more }), pc = (n) => ({ PCIE: n, PCICR: 0x68, PCIFR: 0x3b, PCMSK: 0x6b + n, pinChangeInterrupt: 0x12 + 2 * n, mask: 0xff, offset: 0 });
  const B = port('B', { pinChange: pc(0) }), D = port('D', { externalInterrupts: [int(0), int(1), int(2), int(3)] }), E = port('E', { externalInterrupts: [null, null, null, null, int(4), int(5), int(6), int(7)] }), K = port('K', { pinChange: pc(2) });
  // (port J's first bits are pin changes 9 and 10: bits 1 and 2 of their mask; avr8js takes the offset)
  const J = port('J', { pinChange: { ...pc(1), mask: 0x03, offset: 1 } }), own = { B, D, E, J, K }, ports = P.map((l) => own[l] || port(l)), at = (l) => A[`port${l}Config`].PORT;
  const t16 = (base, tifr, timsk, vec, pins, clk) => ({ ...A.timer1Config, OCFC: 8, OCIEC: 8, TIFR: tifr, TIMSK: timsk, TCCRA: base, TCCRB: base + 1, TCCRC: base + 2, TCNT: base + 4, ICR: base + 6, OCRA: base + 8, OCRB: base + 10, OCRC: base + 12, captureInterrupt: vec, compAInterrupt: vec + 2, compBInterrupt: vec + 4, compCInterrupt: vec + 6, ovfInterrupt: vec + 8,
    compPortA: at(pins[0][0]), compPinA: pins[0][1], compPortB: at(pins[1][0]), compPinB: pins[1][1], compPortC: at(pins[2][0]), compPinC: pins[2][1], externalClockPort: at(clk[0]), externalClockPin: clk[1] });
  const usart = (base, vec) => ({ rxCompleteInterrupt: vec, dataRegisterEmptyInterrupt: vec + 2, txCompleteInterrupt: vec + 4, UCSRA: base, UCSRB: base + 1, UCSRC: base + 2, UBRRL: base + 4, UBRRH: base + 5, UDR: base + 6 });
  const one = A.ADCMuxInputType.SingleEnded, mux = { 0x1e: { type: A.ADCMuxInputType.Constant, voltage: 1.1 }, 0x1f: { type: A.ADCMuxInputType.Constant, voltage: 0 } }; for (let i = 0; i < 8; i++) { mux[i] = { type: one, channel: i }; mux[0x20 + i] = { type: one, channel: 8 + i }; }
  const R = A.ADCReference;
  return {
    m328: { flash: 0x8000, ram: 2048, ee: 1024, ports: [A.portDConfig, A.portBConfig, A.portCConfig], timers: [A.timer0Config, A.timer1Config, A.timer2Config], usarts: [A.usart0Config], adc: A.adcConfig, spi: A.spiConfig, eeprom: A.eepromConfig, twi: A.twiConfig, dog: A.watchdogConfig,
      pins: [...row(0, 0, 1, 2, 3, 4, 5, 6, 7), ...row(1, 0, 1, 2, 3, 4, 5), ...row(2, 0, 1, 2, 3, 4, 5)], a0: 14, analog: 8, sda: 18, scl: 19 },
    // (its registers go up to 0x1ff, its memory begins above them)
    m2560: { flash: 0x40000, ram: 8192 + 0x100, ee: 4096, ports, timers: [{ ...A.timer0Config, compAInterrupt: 0x2a, compBInterrupt: 0x2c, ovfInterrupt: 0x2e, compPortA: at('B'), compPinA: 7, compPortB: at('G'), compPinB: 5, externalClockPort: at('D'), externalClockPin: 7 },
      t16(0x80, 0x36, 0x6f, 0x20, [['B', 5], ['B', 6], ['B', 7]], ['D', 6]), { ...A.timer2Config, compAInterrupt: 0x1a, compBInterrupt: 0x1c, ovfInterrupt: 0x1e, compPortA: at('B'), compPinA: 4, compPortB: at('H'), compPinB: 6 },
      t16(0x90, 0x38, 0x71, 0x3e, [['E', 3], ['E', 4], ['E', 5]], ['E', 6]), t16(0xa0, 0x39, 0x72, 0x52, [['H', 3], ['H', 4], ['H', 5]], ['H', 7]), t16(0x120, 0x3a, 0x73, 0x5c, [['L', 3], ['L', 4], ['L', 5]], ['L', 2])],
      usarts: [usart(0xc0, 0x32), usart(0xc8, 0x48), usart(0xd0, 0x66), usart(0x130, 0x6c)],
      adc: { ...A.adcConfig, adcInterrupt: 0x3a, numChannels: 16, muxInputMask: 0x3f, muxChannels: mux, adcReferences: [R.AREF, R.AVCC, R.Internal1V1, R.Internal2V56] }, spi: { ...A.spiConfig, spiInterrupt: 0x30 }, eeprom: { ...A.eepromConfig, eepromReadyInterrupt: 0x3c }, twi: { ...A.twiConfig, twiInterrupt: 0x4e }, dog: { ...A.watchdogConfig, watchdogInterrupt: 0x18 },
      pins: 'E0 E1 E4 E5 G5 E3 H3 H4 H5 H6 B4 B5 B6 B7 J1 J0 H1 H0 D3 D2 D1 D0 A0 A1 A2 A3 A4 A5 A6 A7 C7 C6 C5 C4 C3 C2 C1 C0 D7 G2 G1 G0 L7 L6 L5 L4 L3 L2 L1 L0 B3 B2 B1 B0 F0 F1 F2 F3 F4 F5 F6 F7 K0 K1 K2 K3 K4 K5 K6 K7'.split(' ').map((s) => [P.indexOf(s[0]), +s[1]]), a0: 54, analog: 16, sda: 20, scl: 21 },
  };
})();
for (const c of Object.values(CHIPS)) c.of = c.ports.map((_, k) => c.pins.flatMap(([p, b], i) => (p === k ? [[i, b]] : [])));          // (each port's pins: [the board's, the bit])

/** A processor with a program in it, started at time t. */
function makeMcu(bytes, el, t, chip) {
  const flash = new Uint16Array(chip.flash / 2).fill(0xffff);
  new Uint8Array(flash.buffer).set(bytes.subarray(0, chip.flash));
  const A = AVR8, cpu = new A.CPU(flash, chip.ram), clock = new A.AVRClock(cpu, F_CPU, A.clockConfig);
  const m = { cpu, t0: t, src: el.c.props.prog, dirty: false, pending: false, tp: 0 };
  m.ports = chip.ports.map((p) => new A.AVRIOPort(cpu, p));
  m.timers = chip.timers.map((c) => new A.AVRTimer(cpu, c));
  m.usarts = chip.usarts.map((u) => new A.AVRUSART(cpu, u, F_CPU)); m.usart = m.usarts[0];
  m.adc = new A.AVRADC(cpu, chip.adc); m.adc.avcc = m.adc.aref = 5;
  m.spi = new A.AVRSPI(cpu, chip.spi, F_CPU);
  m.eeprom = new A.AVREEPROM(cpu, el.st.ee ||= new A.EEPROMMemoryBackend(chip.ee), chip.eeprom);
  m.dog = new A.AVRWatchdog(cpu, chip.dog, clock);
  m.ports.forEach((port, k) => port.addListener(() => { m.look |= 1 << k; const l = el.st.me?.softOut; if (l?.length) for (const s of l) if (s.p === k) softEdge(m, s, port.pinState(s.b)); }));
  m.look = (1 << m.ports.length) - 1;
  const st = el.st;
  m.usarts.forEach((u, k) => {
    u.onByteTransmit = (b) => {
      if (!k) { st.tx.push(b); if (st.tx.length > 60000) { st.tx.splice(0, 20000); st.txCut = (st.txCut || 0) + 20000; } st.txAt = cpu.cycles; }
      const me = st.me || el; if (me.hear?.[k]?.length) Wires.send(me, k, b);
    };
    u.onRxComplete = () => { if (!k) st.rxAt = cpu.cycles; };
  });
  // I²C: each byte takes its nine bits' time
  const twi = m.twi = new A.AVRTWI(cpu, chip.twi, F_CPU);
  const later = (f, bits = 9) => cpu.addClockEvent(f, Math.max(16, Math.round((bits * F_CPU) / twi.sclFrequency)));
  let dev = null;
  twi.eventHandler = {
    start: () => later(() => twi.completeStart(), 1),
    stop: () => { dev?.def.i2cStop?.(dev); dev = null; later(() => twi.completeStop(), 1); },
    connectToSlave: (addr, write) => {
      dev?.def.i2cStop?.(dev);
      dev = ((st.me || el).i2c || []).find((e) => e.def.i2cAddress(e.c) === addr && e.st.on) || null;
      if (dev) dev.def.i2cStart?.(dev, write);
      later(() => twi.completeConnect(!!dev));
    },
    writeByte: (b) => { const ok = dev ? dev.def.i2cWrite(dev, b) !== false : false; later(() => twi.completeWrite(ok)); },
    readByte: () => { const b = dev?.def.i2cRead ? dev.def.i2cRead(dev) & 255 : 255; later(() => twi.completeRead(b)); },
  };
  return m;
}
/** What the pins of the ports in `look` do now, into `out`: whether one that is wired has changed. An open serial port holds its TX high. */
function pinModes(m, chip, look, out, wired) {
  let hit = false;
  for (let k = 0; look; k++, look >>= 1) {
    if (!(look & 1)) continue;
    const port = m.ports[k];
    for (const [i, b] of chip.of[k]) { const v = m.txd?.[i] ? PIN_HIGH : port.pinState(b); if (out[i] !== v) { out[i] = v; if (wired[i]) hit = true; } }
  }
  return hit;
}

/* ---------- the boards ---------- */

/* Pins: [name, side, row or column]; io: the board's pin by the Arduino's own numbers (14–19 A0–A5, 20 and 21 the Nano's A6 and A7; on the Mega 54–69 A0–A15). */
const UNO_PINS = [
  ...['IOREF', 'RESET', '3V3', '5V', 'GND', 'GND', 'VIN'].map((n, i) => [n, 'l', i - 4]), ...range(6, (i) => ['A' + i, 'l', i + 4]),
  ...['SCL', 'SDA', 'AREF', 'GND'].map((n, i) => [n, 'r', i - 9]), ...range(6, (i) => ['D' + (13 - i), 'r', i - 5]), ...range(8, (i) => ['D' + (7 - i), 'r', i + 2]),
];
const NANO_PINS = [
  ...['D13', '3V3', 'AREF', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', '5V', 'RESET', 'GND', 'VIN'].map((n, i) => [n, 'l', i - 7]),
  ...['D12', 'D11', 'D10', 'D9', 'D8', 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'GND', 'RESET', 'D0', 'D1'].map((n, i) => [n, 'r', i - 7]),
];
const MEGA_PINS = [
  ...['IOREF', 'RESET', '3V3', '5V', 'GND', 'GND', 'VIN'].map((n, i) => [n, 'l', i - 9]), ...range(16, (i) => ['A' + i, 'l', i - 2]),
  ...['SCL', 'SDA', 'AREF', 'GND'].map((n, i) => [n, 'r', i - 13]), ...range(14, (i) => ['D' + (13 - i), 'r', i - 9]), ...range(8, (i) => ['D' + (14 + i), 'r', i + 5]),
  ['5V', 't', -8], ...range(16, (i) => ['D' + (23 + 2 * i), 't', i - 7]), ['GND', 't', 9], ['5V', 'b', -8], ...range(16, (i) => ['D' + (22 + 2 * i), 'b', i - 7]), ['GND', 'b', 9],
];
/* The Mega's double row at its end, taken apart: the even pins (its inner row) at the top, the odd ones (at the board's edge) at the bottom, 5 V at the
   side of the digital pins, as on the real board. Before version 2 both rows were the wrong way round: circuits made then keep them (rev). */
const MEGA_OLD = MEGA_PINS.map((p) => p);
MEGA_PINS.forEach(([n, s, y], k) => { if (s === 't' || s === 'b') MEGA_PINS[k] = [n, s === 't' ? 'b' : 't', 1 - y]; });
const PWM_PINS = new Set([3, 5, 6, 9, 10, 11]);

function boardDef(kind) {
  const uno = kind === 'uno', mega = kind === 'mega', chip = mega ? CHIPS.m2560 : CHIPS.m328, P = uno ? UNO_PINS : mega ? MEGA_PINS : NANO_PINS, hw = uno ? 8 : mega ? 12 : 4, top = uno ? -10 : mega ? -14 : -8, bot = uno ? 10 : mega ? 14 : 8;
  const DIG = chip.pins.length, N = mega ? DIG : 22, A0 = chip.a0, ioOf = (n) => (n === 'SDA' ? chip.sda : n === 'SCL' ? chip.scl : /^D\d/.test(n) ? +n.slice(1) : /^A\d/.test(n) ? A0 + +n.slice(1) : -1), isPwm = (d) => (mega ? (d > 1 && d < 14) || (d > 43 && d < 47) : PWM_PINS.has(d));
  const spot = (s, y, d) => (s === 'l' ? [-hw - d, y] : s === 'r' ? [hw + d, y] : s === 't' ? [y, top - d] : [y, bot + d]);
  const names = P.map((p) => p[0]), terms = P.map(([, s, y]) => spot(s, y, 1)), oldTerms = mega && MEGA_OLD.map(([, s, y]) => spot(s, y, 1)), was = (c) => mega && +c.props.rev !== 2, pinsOn = (c) => (was(c) ? MEGA_OLD : P);
  const at = (n) => names.indexOf(n), V5 = at('5V'), V3 = at('3V3'), RST = at('RESET'), GND = at('GND');
  // the pins that are one inside the board, and the first pin of each of the chip's
  const joins = [], first = new Map();
  names.forEach((n, k) => { const id = ioOf(n) >= 0 ? 'io' + ioOf(n) : n; if (first.has(id)) joins.push([first.get(id), k]); else first.set(id, k); });
  const io = range(N, (i) => first.get('io' + i) ?? -1);
  const RB = uno ? [4.2, -5.9] : mega ? [6, -9] : [0, 0.2];                                  // (its reset button)
  // the serial ports: [TX, RX] of each
  const SER = (mega ? [[1, 0], [18, 19], [16, 17], [14, 15]] : [[1, 0]]).map(([t, r]) => ({ tx: io[t], rx: io[r], pin: t }));
  return {
    name: uno ? 'Arduino Uno' : mega ? 'Arduino Mega' : 'Arduino Nano', cat: 'Microcontrollers', prefix: 'A', board: true,
    terms, box: [-hw - 1, top - (uno || mega ? 1 : 0.6), hw + 1, bot + (mega ? 1 : 0)], labelOff: [0, top - (uno ? 1.4 : mega ? 1.6 : 1)], termNames: names,
    serial: () => SER, baud: (el, k) => { const u = el.st?.mcu?.usarts[k]; return u && (u.txEnable || u.rxEnable) ? u.baudRate : 0; },
    desc: mega ? 'An ATmega2560 board with 54 digital pins, 16 analog inputs, four serial ports and 256 KB for the program. Double-tap it to write it; its GND is the circuit’s ground.' : uno ? 'An ATmega328P board, powered by its USB plug. Double-tap it to write its program; its GND is the circuit’s ground.' : 'The Uno’s ATmega328P on a smaller board, with two more analog inputs. Double-tap it to write its program; its GND is the circuit’s ground.',
    ...(mega ? { termsOf: (c) => (was(c) ? oldTerms : terms) } : {}),
    joins: () => joins, earth: names.map((n, k) => (n === 'GND' ? k : -1)).filter((k) => k >= 0),
    props: [
      { key: 'files', hidden: true, label: 'files' }, { key: 'prog', hidden: true, label: 'prog', type: 'text' },
      { key: 'progOf', hidden: true, label: 'progOf', type: 'text' }, { key: 'blocks', hidden: true, label: 'blocks', type: 'text' },
      ...(mega ? [{ key: 'rev', hidden: true, label: 'rev', def: 2, old: 1 }] : []),
    ],
    label: () => '',
    io, chip, compile: kind,
    /** The pins that may be a serial port in the program: those that are wired, but its real ports'. */
    softPins: (el) => range(DIG, (i) => i).filter((i) => io[i] >= 0 && !el.pts[io[i]].lone && !SER.some((s) => s.tx === io[i] || s.rx === io[i])),
    grabs: (c, p) => (uno || mega ? Math.hypot(p[0] - RB[0], p[1] - RB[1]) < 1 : Math.hypot(p[0], p[1] - 0.2) < 0.8),      // (pressed there, it is the reset button; anywhere else, the board)
    interact(c, phase, pos) {                              // (its reset button)
      if (phase === 'down') { c._rst = c._again = true; return true; }      // (_again: even a press too short for the circuit to see starts it again)
      if (phase === 'up' && c._rst) { c._rst = false; return true; }
      return false;
    },
    draw(g, c, el) {
      const f = g.fg, st = el?.st, on = !!(el && st?.m), run = !!st?.mcu;
      if (mega) {
        g.roundRect(-hw, top, 2 * hw, bot - top, 0.5, f, g.bg); g.roundRect(-hw - 0.6, -13, 3.6, 3, 0.2, f, g.bg);
      } else if (uno) {
        g.poly([[-hw, top], [hw - 0.8, top], [hw, top + 0.8], [hw, bot], [-hw, bot]], f, true, g.bg);
        g.roundRect(1, top - 1, 4, 3.4, 0.2, f, g.bg); g.roundRect(-5.4, top - 0.4, 3, 3, 0.3, f, g.bg);       // (USB, power jack)
      } else {
        g.roundRect(-hw, top, 2 * hw, bot - top, 0.4, f, g.bg);
        g.roundRect(-1.2, top - 0.6, 2.4, 2, 0.2, f, g.bg);
      }
      pinsOn(c).forEach(([n, s, y], k) => {
        const l = s === 'l', d = ioOf(n), t = /^D/.test(n) ? (isPwm(d) ? '~' : '') + d : n === '3V3' ? '3.3V' : n;
        g.line(...spot(s, y, 1), ...spot(s, y, 0), g.tc(k));
        g.circle(...spot(s, y, -0.35), 0.17, f, g.bg);
        if (s === 't' || s === 'b') { g.text(t, y, s === 't' ? top + 1.1 : bot - 1.1, { size: t.length > 2 ? 0.42 : 0.55, color: f, rotate: true }); return; }
        g.text(t, l ? -hw + 0.8 : hw - 0.8, y, { size: 0.6, align: l ? 'left' : 'right', color: f, rotate: true });
      });
      // the chip, the reset button and the lights
      if (uno) { g.roundRect(-1.4, 0.4, 2.8, 8.6, 0.25, f, g.bg); g.shape((x) => x.arc(0, 0.4, 0.4, 0, Math.PI), f); g.text('ATmega328P', 0, 4.9, { size: 0.42, color: g.muted, rotate: true }); } else if (!mega) g.poly([[0, 2], [1.6, 3.6], [0, 5.2], [-1.6, 3.6]], f, true, g.bg);
      if (mega) { g.roundRect(-2.4, -2.4, 4.8, 4.8, 0.3, f, g.bg); g.circle(-1.7, -1.7, 0.25, f); g.text('ATmega2560', 0, 0, { size: 0.6, color: g.muted, rotate: true }); }
      const [rx, ry] = RB;
      g.roundRect(rx - 0.75, ry - 0.75, 1.5, 1.5, 0.2, f, g.bg); g.circle(rx, ry, 0.42, f, c._rst ? g.on : g.bg);
      const now = run ? st.mcu.cpu.cycles : 0, lamp = (x, y, lit, rgb, t) => { if (lit) g.glow(x, y, 1, rgb, 0.9); g.roundRect(x - 0.32, y - 0.18, 0.64, 0.36, 0.08, f, lit ? `rgb(${rgb})` : g.bg); if (t) g.text(t, x + 0.55, y, { size: 0.45, align: 'left', color: g.muted, rotate: true }); };
      const [lx, ly, d] = uno ? [1.2, -4.8, 0.85] : mega ? [0, -9.6, 0.85] : [-0.7, -4.4, 0.75], busy = (t) => run && t !== undefined && now - t < F_CPU / 20;
      lamp(lx, ly, on && st.m[13] === PIN_HIGH, '255,170,40', 'L'); lamp(lx, ly + d, busy(st?.txAt), '255,170,40', 'TX'); lamp(lx, ly + 2 * d, busy(st?.rxAt), '255,170,40', 'RX'); lamp(lx, ly + 3 * d, on, '52,199,89', 'ON');
      g.text(uno ? 'UNO' : mega ? 'MEGA' : 'NANO', uno ? -2.2 : 0, uno ? -3.2 : mega ? 6 : -5.8, { size: uno ? 1.5 : mega ? 2 : 0.8, weight: 700, color: g.muted, rotate: true });
      if (!c.props.prog) g.text('no program', 0, uno ? -1.4 : mega ? 8 : 6.6, { size: 0.6, color: g.muted, rotate: true });
    },
    paths: (c) => pinsOn(c).map(([, s, y], k) => ({ pts: [spot(s, y, 1), spot(s, y, 0)], k })),
    mayRest: (k) => ioOf(names[k]) >= 0 || names[k] === 'IOREF' || names[k] === 'VIN',
    /** The voltage of a pin nothing is wired to: left as an input, it drifts about, as a real one picks things up. */
    loneV(el, k) { const st = el.st, i = ioOf(names[k]), q = i < 0 ? PIN_HIGH : st.m[i], v5 = st.vs?.[0] ?? 5; return q === PIN_HIGH || q === PIN_PULLUP ? v5 : q === PIN_LOW ? 0 : (st.drift ??= 1.4); },
    init(el) { const st = el.st; st.m = new Uint8Array(N).fill(PIN_IN); st.lv = new Uint8Array(N); st.tx = []; st.rx = []; },
    /** Which I²C devices share its wires, and which of its pins go anywhere. */
    connect(el, net) {
      const sda = el.n[io[chip.sda]], scl = el.n[io[chip.scl]];
      el.i2c = net.elements.filter((e) => { const p = e.def.i2cPins?.(e.c); return p && e.n[p[0]] === sda && e.n[p[1]] === scl; });
      el.idle = el.pts.map((p) => !!p.lone);
      el.wired = Uint8Array.from({ length: DIG }, (_, i) => (el.idle[io[i]] ? 0 : 1));
      Wires.connect(el, net); el.st.me = el; el.softOut = [];
      const free = this.softPins(el);
      for (const e of net.elements) if (e !== el && e.def.serial) e.def.serial(e.c, e).forEach((q, j) => { if (q.rx >= 0 && !e.pts[q.rx].lone && e.n[q.rx]) for (const pin of free) if (el.n[io[pin]] === e.n[q.rx]) el.softOut.push({ pin, p: chip.pins[pin][0], b: chip.pins[pin][1], e, j }); });
    },
    /* ---- time ---- */
    /** Run on, at most to time `limit`: when a wired pin changes before that, the time it does. */
    next(el, limit) {
      const st = el.st;
      if (el.c._again) { el.c._again = false; st.mcu = null; st.m.fill(PIN_IN); st.nm = null; st.tx.length = 0; st.txCut = 0; st.starts = (st.starts || 0) + 1; }
      let m = st.mcu;
      if (st.held || !el.c.props.prog) return Infinity;
      if (!m || m.src !== el.c.props.prog) { const old = m; m = st.mcu = makeMcu(b64bytes(el.c.props.prog), el, st.now || 0, chip); if (st.sin) st.sin.length = 0; if (old) { st.tx.length = 0; st.txCut = 0; st.starts = (st.starts || 0) + 1; } this.sense(el, st.vs); }
      if (m.pending) return m.tp;
      const cpu = m.cpu, end = Math.floor((limit - m.t0) * F_CPU), step = AVR8.avrInstruction;
      if (st.rx.length && !m.usart.rxBusy && m.usart.rxEnable && !(cpu.data[0xc0] & 0x80)) m.usart.writeByte(st.rx.shift());
      if (st.sin) for (let k = 0; k < m.usarts.length; k++) { const q = st.sin[k], u = m.usarts[k]; if (q?.length && !u.rxBusy && u.rxEnable && !(cpu.data[chip.usarts[k].UCSRA] & 0x80)) u.writeByte(q.shift()); }
      // (the TX of a port that is open and wired rests high)
      for (let k = 0; k < SER.length; k++) if (el.wired[SER[k].pin] && !!m.usarts[k].txEnable !== !!m.txd?.[SER[k].pin]) { (m.txd ||= [])[SER[k].pin] = !!m.usarts[k].txEnable; m.look |= 1 << chip.pins[SER[k].pin][0]; }
      while (cpu.cycles < end) {
        step(cpu);
        const ev = cpu.nextClockEvent;
        if ((ev !== null && ev.cycles <= cpu.cycles) || cpu.nextInterrupt >= 0) cpu.tick();
        if (!m.look) continue;
        const look = m.look; m.look = 0;
        if (pinModes(m, chip, look, st.nm ||= new Uint8Array(DIG).fill(PIN_IN), el.wired)) { m.pending = true; return (m.tp = m.t0 + cpu.cycles / F_CPU); }
        for (let k = 0, l = look; l; k++, l >>= 1) if (l & 1) for (const [i, b] of chip.of[k]) { if (st.nm[i] === PIN_PULLUP && st.m[i] !== PIN_PULLUP) { st.lv[i] = 1; m.ports[k].setPin(b, true); } st.m[i] = st.nm[i]; }          // (nothing on it: its pull-up is read at once)
      }
      return Infinity;
    },
    fire(el) { const st = el.st; if (!st.mcu?.pending) return; st.mcu.pending = false; for (let i = 0; i < DIG; i++) st.m[i] = st.nm[i]; },
    /** The pins' voltages, for the program to read. vs: [supply, reset, aref, the pins]. */
    sense(el, vs) {
      const st = el.st, m = st.mcu;
      if (!vs || !m) return;
      const vcc = Math.max(vs[0], 0.5);
      m.adc.avcc = vcc; m.adc.aref = vs[2];
      for (let i = 0; i < N; i++) {
        const v = vs[3 + i];
        if (i >= A0) m.adc.channelValues[i - A0] = v;
        if (i >= DIG) continue;
        const was = st.lv[i], hi = v > vcc * (was ? 0.44 : 0.54) ? 1 : 0;
        if (hi !== was || !m.told) { st.lv[i] = hi; m.ports[chip.pins[i][0]].setPin(chip.pins[i][1], !!hi); }
      }
      m.told = true;
    },
    /* ---- the circuit ---- */
    stamp(el, S) {
      const n = el.n, v5 = n[V5], m = el.st.m;
      S.G(v5, 0, 20); S.Isrc(0, v5, 100);                       // (USB: 5 V behind 50 mΩ)
      S.G(n[V3], 0, 5); S.Isrc(0, n[V3], 16.5);                 // (its regulator)
      S.G(n[RST], v5, 1e-4); if (!el.idle?.[at('VIN')]) S.G(n[at('VIN')], v5, 1e-3); S.G(n[at('AREF')], v5, 1e-5);
      if (!el.idle?.[at('IOREF')] && at('IOREF') >= 0) S.G(n[at('IOREF')], v5, 10);
      if (el.c._rst) S.G(n[RST], 0, 1);
      for (let i = 0; i < N; i++) {
        const k = io[i], q = m[i];
        if (k < 0 || el.idle?.[k]) continue;
        S.G(n[k], v5, q === PIN_HIGH ? 1 / R_OUT : q === PIN_PULLUP ? 1 / R_PULLUP : 1e-12);
        S.G(n[k], 0, q === PIN_LOW ? 1 / R_OUT : 1e-10);
      }
    },
    accept(el, S) {
      const n = el.n, st = el.st, v5 = S.V(n[V5]), ti = el.ti && el.ti.length === n.length ? el.ti.fill(0) : (el.ti = new Array(n.length).fill(0));
      const vs = st.vs ||= new Float64Array(3 + N);
      let gnd = 0, five = 0, over = false;
      for (let i = 0; i < N; i++) {
        const k = io[i];
        if (k < 0) continue;
        if (el.idle?.[k]) { vs[3 + i] = this.loneV(el, k); continue; }
        const v = S.V(n[k]), q = st.m[i];
        vs[3 + i] = v;
        const i5 = q === PIN_HIGH ? (v - v5) / R_OUT : q === PIN_PULLUP ? (v - v5) / R_PULLUP : 0, i0 = q === PIN_LOW ? v / R_OUT : 0;
        ti[k] = i5 + i0; five -= i5; gnd -= i0;
        if (Math.abs(ti[k]) > PIN_IMAX * 1.02 || v > v5 + 0.6 || v < -0.6) over = true;
      }
      const usb = (v5 - 5) * 20, i3 = S.V(n[V3]) * 5 - 16.5;
      ti[V5] += usb + five; ti[V3] += i3; gnd -= usb + i3; ti[GND] += gnd;
      st.over5 = -usb; st.hot = over || -usb > 0.5 || -i3 > 0.15;
      vs[0] = v5; vs[1] = S.V(n[RST]); vs[2] = S.V(n[at('AREF')]);
      if (S.mode !== 'tran') return;
      st.now = S.t; st.drift = clamp((st.drift ?? 1.4) + (Math.random() - 0.5) * 0.04, 0.6, 2.4);
      if (vs[1] < 0.2 * v5) { if (!st.held) { st.held = true; st.mcu = null; st.m.fill(PIN_IN); st.nm = null; st.tx.length = 0; st.txCut = 0; } } else st.held = false;
      this.sense(el, vs);
    },
    over: (el) => !!el.st.hot,
    scopes: [],
    measure: (el, S) => ({ v: S.V(el.n[V5]), i: el.st?.over5 || 0 }),
    readout(el, S) {
      const st = el.st || {}, m = st.mcu;
      return [['Program', !el.c.props.prog ? 'none yet' : st.held ? 'held in reset' : m ? 'running' : 'ready'], ['Running for', m ? fmtTime(m.cpu.cycles / F_CPU) : '—'], ['From USB', fmtSI(Math.max(0, st.over5 || 0), 'A')]];
    },
    inspect(app, host, c) { app.inspectBoard(host, c); if (was(c)) app.actions(host, [['rotate', 'Pins 22–53 as on the real board', () => { reshapePart(app.circuit, c, () => { c.props.rev = 2; }); app.commit(); app.refreshInspector(true); }, 'wide']]); },
    placed(app) { app.boardPace(); },
    openLabel: 'Code',
    open(app, c) { app.openBoard(c); },
  };
}
def('uno', boardDef('uno'));
def('nano', boardDef('nano'));
def('mega', boardDef('mega'));
