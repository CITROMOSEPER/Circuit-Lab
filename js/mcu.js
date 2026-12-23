'use strict';
// Arduino boards: the Uno and the Nano, two shapes of the same ATmega328P. The processor and its peripherals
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

/* ---------- the processor in a board ---------- */

/** A processor with a program in it, started at time t. pins(mask of D0–D13, A0–A5): called when some change. */
function makeMcu(bytes, el, t) {
  const flash = new Uint16Array(0x4000).fill(0xffff);
  new Uint8Array(flash.buffer).set(bytes.subarray(0, 0x8000));
  const A = AVR8, cpu = new A.CPU(flash, 2048), clock = new A.AVRClock(cpu, F_CPU, A.clockConfig);
  const m = { cpu, t0: t, src: el.c.props.prog, wired: 0, dirty: false, pending: false, tp: 0 };
  m.ports = [A.portDConfig, A.portBConfig, A.portCConfig].map((p) => new A.AVRIOPort(cpu, p));
  m.timers = [A.timer0Config, A.timer1Config, A.timer2Config].map((c) => new A.AVRTimer(cpu, c));
  m.usart = new A.AVRUSART(cpu, A.usart0Config, F_CPU);
  m.adc = new A.AVRADC(cpu, A.adcConfig); m.adc.avcc = m.adc.aref = 5;
  m.spi = new A.AVRSPI(cpu, A.spiConfig, F_CPU);
  m.eeprom = new A.AVREEPROM(cpu, el.st.ee ||= new A.EEPROMMemoryBackend(1024));
  m.dog = new A.AVRWatchdog(cpu, A.watchdogConfig, clock);
  // D0–7 are port D, D8–13 port B, A0–5 port C
  m.ports.forEach((port, k) => port.addListener(() => { m.look |= 1 << k; }));
  m.look = 7;
  const st = el.st;
  m.usart.onByteTransmit = (b) => { st.tx.push(b); if (st.tx.length > 60000) { st.tx.splice(0, 20000); st.txCut = (st.txCut || 0) + 20000; } st.txAt = cpu.cycles; };
  m.usart.onRxComplete = () => { st.rxAt = cpu.cycles; };
  // I²C: each byte takes its nine bits' time
  const twi = m.twi = new A.AVRTWI(cpu, A.twiConfig, F_CPU);
  const later = (f, bits = 9) => cpu.addClockEvent(f, Math.max(16, Math.round((bits * F_CPU) / twi.sclFrequency)));
  let dev = null;
  twi.eventHandler = {
    start: () => later(() => twi.completeStart(), 1),
    stop: () => { dev?.def.i2cStop?.(dev); dev = null; later(() => twi.completeStop(), 1); },
    connectToSlave: (addr, write) => {
      dev?.def.i2cStop?.(dev);
      dev = (el.i2c || []).find((e) => e.def.i2cAddress(e.c) === addr && e.st.on) || null;
      if (dev) dev.def.i2cStart?.(dev, write);
      later(() => twi.completeConnect(!!dev));
    },
    writeByte: (b) => { const ok = dev ? dev.def.i2cWrite(dev, b) !== false : false; later(() => twi.completeWrite(ok)); },
    readByte: () => { const b = dev?.def.i2cRead ? dev.def.i2cRead(dev) & 255 : 255; later(() => twi.completeRead(b)); },
  };
  return m;
}
/** What each of the 20 pins does now, from the ports. */
function pinModes(m, out) {
  let changed = 0;
  for (let i = 0; i < 20; i++) {
    const v = m.ports[i < 8 ? 0 : i < 14 ? 1 : 2].pinState(i < 8 ? i : i < 14 ? i - 8 : i - 14);
    if (out[i] !== v) { out[i] = v; changed |= 1 << i; }
  }
  return changed;
}

/* ---------- the boards ---------- */

/* Pins: [name, side, row]; io: the chip's pin (0–13 digital, 14–19 A0–A5, 20 and 21 the Nano's A6 and A7). */
const UNO_PINS = [
  ...['IOREF', 'RESET', '3V3', '5V', 'GND', 'GND', 'VIN'].map((n, i) => [n, 'l', i - 4]), ...range(6, (i) => ['A' + i, 'l', i + 4]),
  ...['SCL', 'SDA', 'AREF', 'GND'].map((n, i) => [n, 'r', i - 9]), ...range(6, (i) => ['D' + (13 - i), 'r', i - 5]), ...range(8, (i) => ['D' + (7 - i), 'r', i + 2]),
];
const NANO_PINS = [
  ...['D13', '3V3', 'AREF', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', '5V', 'RESET', 'GND', 'VIN'].map((n, i) => [n, 'l', i - 7]),
  ...['D12', 'D11', 'D10', 'D9', 'D8', 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'GND', 'RESET', 'D0', 'D1'].map((n, i) => [n, 'r', i - 7]),
];
const PWM_PINS = new Set([3, 5, 6, 9, 10, 11]);
const ioOf = (n) => (n === 'SDA' ? 18 : n === 'SCL' ? 19 : /^D\d/.test(n) ? +n.slice(1) : /^A\d/.test(n) ? 14 + +n.slice(1) : -1);

function boardDef(kind) {
  const uno = kind === 'uno', P = uno ? UNO_PINS : NANO_PINS, hw = uno ? 8 : 4, top = uno ? -10 : -8, bot = uno ? 10 : 8;
  const names = P.map((p) => p[0]), terms = P.map(([, s, y]) => [s === 'l' ? -hw - 1 : hw + 1, y]);
  const at = (n) => names.indexOf(n), V5 = at('5V'), V3 = at('3V3'), RST = at('RESET'), GND = at('GND');
  // the pins that are one inside the board, and the first pin of each of the chip's
  const joins = [], first = new Map();
  names.forEach((n, k) => { const id = ioOf(n) >= 0 ? 'io' + ioOf(n) : n; if (first.has(id)) joins.push([first.get(id), k]); else first.set(id, k); });
  const io = range(22, (i) => first.get('io' + i) ?? -1);
  return {
    name: uno ? 'Arduino Uno' : 'Arduino Nano', cat: 'Microcontrollers', prefix: 'A', board: true,
    terms, box: [-hw - 1, top - (uno ? 1 : 0.6), hw + 1, bot], labelOff: [0, top - (uno ? 1.4 : 1)], termNames: names,
    desc: uno ? 'An ATmega328P board, powered by its USB plug. Double-tap it to write its program; its GND is the circuit’s ground.' : 'The Uno’s ATmega328P on a smaller board, with two more analog inputs. Double-tap it to write its program; its GND is the circuit’s ground.',
    joins: () => joins, earth: names.map((n, k) => (n === 'GND' ? k : -1)).filter((k) => k >= 0),
    props: [
      { key: 'files', hidden: true, label: 'files' }, { key: 'prog', hidden: true, label: 'prog', type: 'text' },
      { key: 'progOf', hidden: true, label: 'progOf', type: 'text' }, { key: 'blocks', hidden: true, label: 'blocks', type: 'text' },
    ],
    label: () => '',
    io, compile: kind,
    grabs: (c, p) => (uno ? Math.hypot(p[0] + 5.9, p[1] + 5.9) < 1 : Math.hypot(p[0], p[1] - 0.2) < 0.8),      // (pressed there, it is the reset button; anywhere else, the board)
    interact(c, phase, pos) {                              // (its reset button)
      if (phase === 'down') { c._rst = c._again = true; return true; }      // (_again: even a press too short for the circuit to see starts it again)
      if (phase === 'up' && c._rst) { c._rst = false; return true; }
      return false;
    },
    draw(g, c, el) {
      const f = g.fg, st = el?.st, on = !!(el && st?.m), run = !!st?.mcu;
      if (uno) {
        g.poly([[-hw, top], [hw - 0.8, top], [hw, top + 0.8], [hw, bot], [-hw, bot]], f, true, g.bg);
        g.roundRect(-6, top - 1, 4, 3.4, 0.2, f, g.bg); g.roundRect(1.8, top - 0.4, 3, 3, 0.3, f, g.bg);       // (USB, power jack)
      } else {
        g.roundRect(-hw, top, 2 * hw, bot - top, 0.4, f, g.bg);
        g.roundRect(-1.2, top - 0.6, 2.4, 2, 0.2, f, g.bg);
      }
      P.forEach(([n, s, y], k) => {
        const l = s === 'l', d = ioOf(n);
        g.line(l ? -hw - 1 : hw + 1, y, l ? -hw : hw, y, g.tc(k));
        g.circle(l ? -hw + 0.35 : hw - 0.35, y, 0.17, f, g.bg);
        const t = /^D/.test(n) ? (PWM_PINS.has(d) ? '~' : '') + d : n === '3V3' ? '3.3V' : n;
        g.text(t, l ? -hw + 0.8 : hw - 0.8, y, { size: 0.6, align: l ? 'left' : 'right', color: f, rotate: true });
      });
      // the chip, the reset button and the lights
      if (uno) { g.roundRect(-1.4, 0.4, 2.8, 8.6, 0.25, f, g.bg); g.shape((x) => x.arc(0, 0.4, 0.4, 0, Math.PI), f); g.text('ATmega328P', 0, 4.9, { size: 0.42, color: g.muted, rotate: true }); } else g.poly([[0, 2], [1.6, 3.6], [0, 5.2], [-1.6, 3.6]], f, true, g.bg);
      const [rx, ry] = uno ? [-5.9, -5.9] : [0, 0.2];
      g.roundRect(rx - 0.75, ry - 0.75, 1.5, 1.5, 0.2, f, g.bg); g.circle(rx, ry, 0.42, f, c._rst ? g.on : g.bg);
      const now = run ? st.mcu.cpu.cycles : 0, lamp = (x, y, lit, rgb, t) => { if (lit) g.glow(x, y, 1, rgb, 0.9); g.roundRect(x - 0.32, y - 0.18, 0.64, 0.36, 0.08, f, lit ? `rgb(${rgb})` : g.bg); if (t) g.text(t, x + 0.55, y, { size: 0.45, align: 'left', color: g.muted, rotate: true }); };
      const [lx, ly, d] = uno ? [1.2, -4.8, 0.85] : [-0.7, -4.4, 0.75], busy = (t) => run && t !== undefined && now - t < F_CPU / 20;
      lamp(lx, ly, on && st.m[13] === PIN_HIGH, '255,170,40', 'L'); lamp(lx, ly + d, busy(st?.txAt), '255,170,40', 'TX'); lamp(lx, ly + 2 * d, busy(st?.rxAt), '255,170,40', 'RX'); lamp(lx, ly + 3 * d, on, '52,199,89', 'ON');
      g.text(uno ? 'UNO' : 'NANO', uno ? -2.2 : 0, uno ? -3.2 : -5.8, { size: uno ? 1.5 : 0.8, weight: 700, color: g.muted, rotate: true });
      if (!c.props.prog) g.text('no program', 0, uno ? -1.4 : 6.6, { size: 0.6, color: g.muted, rotate: true });
    },
    paths: () => P.map(([, s, y], k) => ({ pts: [[s === 'l' ? -hw - 1 : hw + 1, y], [s === 'l' ? -hw : hw, y]], k })),
    mayRest: (k) => ioOf(names[k]) >= 0 || names[k] === 'IOREF' || names[k] === 'VIN',
    /** The voltage of a pin nothing is wired to: left as an input, it drifts about, as a real one picks things up. */
    loneV(el, k) { const st = el.st, i = ioOf(names[k]), q = i < 0 ? PIN_HIGH : st.m[i], v5 = st.vs?.[0] ?? 5; return q === PIN_HIGH || q === PIN_PULLUP ? v5 : q === PIN_LOW ? 0 : (st.drift ??= 1.4); },
    init(el) { const st = el.st; st.m = new Uint8Array(22).fill(PIN_IN); st.lv = new Uint8Array(22); st.tx = []; st.rx = []; },
    /** Which I²C devices share its wires, and which of its pins go anywhere. */
    connect(el, net) {
      const sda = el.n[io[18]], scl = el.n[io[19]];
      el.i2c = net.elements.filter((e) => { const p = e.def.i2cPins?.(e.c); return p && e.n[p[0]] === sda && e.n[p[1]] === scl; });
      el.wired = 0;
      el.idle = el.pts.map((p) => !!p.lone);
      for (let i = 0; i < 20; i++) if (!el.idle[io[i]]) el.wired |= 1 << i;
    },
    /* ---- time ---- */
    /** Run on, at most to time `limit`: when a wired pin changes before that, the time it does. */
    next(el, limit) {
      const st = el.st;
      if (el.c._again) { el.c._again = false; st.mcu = null; st.m.fill(PIN_IN); st.nm = null; st.tx.length = 0; st.txCut = 0; st.starts = (st.starts || 0) + 1; }
      let m = st.mcu;
      if (st.held || !el.c.props.prog) return Infinity;
      if (!m || m.src !== el.c.props.prog) { const old = m; m = st.mcu = makeMcu(b64bytes(el.c.props.prog), el, st.now || 0); if (old) { st.tx.length = 0; st.txCut = 0; st.starts = (st.starts || 0) + 1; } this.sense(el, st.vs); }
      if (m.pending) return m.tp;
      const cpu = m.cpu, end = Math.floor((limit - m.t0) * F_CPU), step = AVR8.avrInstruction;
      if (st.rx.length && !m.usart.rxBusy && m.usart.rxEnable && !(cpu.data[0xc0] & 0x80)) m.usart.writeByte(st.rx.shift());
      while (cpu.cycles < end) {
        step(cpu);
        const ev = cpu.nextClockEvent;
        if ((ev !== null && ev.cycles <= cpu.cycles) || cpu.nextInterrupt >= 0) cpu.tick();
        if (!m.look) continue;
        m.look = 0;
        const ch = pinModes(m, st.nm ||= new Uint8Array(20).fill(PIN_IN));
        if (ch & el.wired) { m.pending = true; return (m.tp = m.t0 + cpu.cycles / F_CPU); }
        for (let i = 0; i < 20; i++) if ((ch >> i) & 1) st.m[i] = st.nm[i];
      }
      return Infinity;
    },
    fire(el) { const st = el.st; if (!st.mcu?.pending) return; st.mcu.pending = false; for (let i = 0; i < 20; i++) st.m[i] = st.nm[i]; },
    /** The pins' voltages, for the program to read. vs: [supply, reset, aref, 22 pins]. */
    sense(el, vs) {
      const st = el.st, m = st.mcu;
      if (!vs || !m) return;
      const vcc = Math.max(vs[0], 0.5);
      m.adc.avcc = vcc; m.adc.aref = vs[2];
      for (let i = 0; i < 22; i++) {
        const v = vs[3 + i];
        if (i >= 14) m.adc.channelValues[i - 14] = v;
        if (i >= 20) continue;
        const was = st.lv[i], hi = v > vcc * (was ? 0.44 : 0.54) ? 1 : 0;
        if (hi !== was || !m.told) { st.lv[i] = hi; m.ports[i < 8 ? 0 : i < 14 ? 1 : 2].setPin(i < 8 ? i : i < 14 ? i - 8 : i - 14, !!hi); }
      }
      m.told = true;
    },
    /* ---- the circuit ---- */
    stamp(el, S) {
      const n = el.n, v5 = n[V5], m = el.st.m;
      S.G(v5, 0, 20); S.Isrc(0, v5, 100);                       // (USB: 5 V behind 50 mΩ)
      S.G(n[V3], 0, 5); S.Isrc(0, n[V3], 16.5);                 // (its regulator)
      S.G(n[RST], v5, 1e-4); if (!el.idle?.[at('VIN')]) S.G(n[at('VIN')], v5, 1e-3); S.G(n[at('AREF')], v5, 1e-5);
      if (uno && !el.idle?.[at('IOREF')]) S.G(n[at('IOREF')], v5, 10);
      if (el.c._rst) S.G(n[RST], 0, 1);
      for (let i = 0; i < 22; i++) {
        const k = io[i], q = m[i];
        if (k < 0 || el.idle?.[k]) continue;
        S.G(n[k], v5, q === PIN_HIGH ? 1 / R_OUT : q === PIN_PULLUP ? 1 / R_PULLUP : 1e-12);
        S.G(n[k], 0, q === PIN_LOW ? 1 / R_OUT : 1e-10);
      }
    },
    accept(el, S) {
      const n = el.n, st = el.st, v5 = S.V(n[V5]), ti = el.ti && el.ti.length === n.length ? el.ti.fill(0) : (el.ti = new Array(n.length).fill(0));
      const vs = st.vs ||= new Float64Array(25);
      let gnd = 0, five = 0, over = false;
      for (let i = 0; i < 22; i++) {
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
    inspect(app, host, c) { app.inspectBoard(host, c); },
    placed(app) { app.boardPace(); },
    openLabel: 'Code',
    open(app, c) { app.openBoard(c); },
  };
}
def('uno', boardDef('uno'));
def('nano', boardDef('nano'));
