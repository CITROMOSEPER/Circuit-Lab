'use strict';
// What people wire to an Arduino: a servo, a character LCD, an OLED screen, addressable LEDs, and sensors whose
// surroundings are set in the side panel ("Sensed values": props with sensed: true). They follow the real ones'
// signals, so the usual libraries drive them: pulses to the microsecond (a part's own events: next and fire, see
// js/sim.js), and I²C byte by byte (i2cPins, i2cAddress, i2cWrite, i2cRead: see js/mcu.js).

const V_LOGIC = 1.5;                                          // (from here up a module takes its input as a 1)
const powered = (el, S, v, g, min = 2.7) => S.V(el.n[v]) - S.V(el.n[g]) > min;
/** An output of a module: high or low through r, or let go. The matrix keeps its shape. */
function drive(S, out, vcc, gnd, level, r = 100) { S.G(out, vcc, level === 1 ? 1 / r : 1e-12); S.G(out, gnd, level === 0 ? 1 / r : 1e-12); }
const driveI = (S, out, vcc, gnd, level, r = 100) => (level === 1 ? (S.V(out) - S.V(vcc)) / r : level === 0 ? (S.V(out) - S.V(gnd)) / r : 0);
/* Pulses to come: st.q, a list of { t, v } in order; each sets st.out when its time is there. */
const QUEUE = {
  next: (el) => (el.st.q?.length ? el.st.q[0].t : Infinity),
  fire: (el, t) => { const q = el.st.q; while (q.length && q[0].t <= t + 1e-12) el.st.out = q.shift().v; },
};
/** When its input has just changed: a new level (1 or 0) and the moment it did, else null. */
function edgeOf(el, S, k, gnd, key = 'in') {
  const st = el.st, v = S.V(el.n[k]) - S.V(el.n[gnd]) > V_LOGIC ? 1 : 0;
  if (v === st[key]) return null;
  st[key] = v;
  return { v, t: S.t - S.dt };                                 // (a change falls between two parts of a step: it was at the start of this one)
}
/* A small module: a body with its name and its pins on one side. */
function moduleBody(g, box, pins, title, side = 'b') {
  const f = g.fg, [x1, y1, x2, y2] = box;
  g.roundRect(x1, y1, x2 - x1, y2 - y1, 0.35, f, g.bg);
  pins.forEach(([n, x, y], k) => {
    if (side === 'b') { g.line(x, y2, x, y, g.tc(k)); g.text(n, x, y2 - 0.5, { size: 0.45, color: f, rotate: true }); }
    else { g.line(x1, y, x, y, g.tc(k)); g.text(n, x1 + 0.25, y, { size: 0.5, align: 'left', color: f, rotate: true }); }
  });
  if (title) g.text(title, (x1 + x2) / 2, y1 + 0.75, { size: 0.6, weight: 600, color: g.muted, rotate: true });
}
const deadLoad = (n) => new Array(n).fill(0);

/* ---------- servo ---------- */

def('servo', {
  name: 'Servo', cat: 'Modules', prefix: 'SV', terms: [[-5, -1], [-5, 0], [-5, 1]], box: [-5, -2.6, 4.6, 2.6], labelOff: [0, -2.9],
  desc: 'A hobby servo: its arm turns to the angle its signal’s pulses ask for (544 µs for 0° to 2400 µs for 180°, 50 times a second).',
  termNames: ['SIG', '5V', 'GND'],
  props: [{ key: 'speed', label: 'Turning speed', unit: '°/s', def: 500, min: 1 }, { key: 'horn', label: 'Arm', type: 'select', def: 'single', options: ['single', 'double', 'cross'] }],
  label: (c, el) => (el?.st ? `${Math.round(el.st.a ?? 90)}°` : ''), liveLabel: true,
  draw(g, c, el) {
    const f = g.fg, a = el?.st?.a ?? 90;
    moduleBody(g, [-3.6, -1.8, 4, 1.8], [['S', -5, -1], ['+', -5, 0], ['−', -5, 1]], '', 'l');
    g.circle(1.8, 0, 1.45, f, g.bg);
    const n = c.props.horn === 'cross' ? 4 : c.props.horn === 'double' ? 2 : 1, ctx = g.ctx;
    ctx.save(); ctx.translate(1.8, 0);
    for (let k = 0; k < n; k++) {
      ctx.save(); ctx.rotate((-a * Math.PI) / 180 + (k * 2 * Math.PI) / n);
      g.shape((x) => { x.moveTo(0, -0.42); x.lineTo(2.2, -0.24); x.arc(2.2, 0, 0.24, -Math.PI / 2, Math.PI / 2); x.lineTo(0, 0.42); x.closePath(); }, f, k ? g.bg : g.on);
      ctx.restore();
    }
    ctx.restore();
    g.circle(1.8, 0, 0.42, f, g.bg); g.circle(1.8, 0, 0.12, f, f);
  },
  init(el) { Object.assign(el.st, { a: 90, want: null, in: 0, up: 0, go: 0 }); },
  stamp(el, S) { S.G(el.n[1], el.n[2], el.st.go ? 1 / 30 : 1 / 800); S.G(el.n[0], el.n[2], 1e-5); },
  accept(el, S) {
    const st = el.st, on = powered(el, S, 1, 2, 3.5), i = (S.V(el.n[1]) - S.V(el.n[2])) * (st.go ? 1 / 30 : 1 / 800), is = (S.V(el.n[0]) - S.V(el.n[2])) * 1e-5;
    el.ti = [is, i, -i - is];
    if (S.mode !== 'tran') return;
    const e = edgeOf(el, S, 0, 2);
    if (e?.v) st.up = e.t;
    else if (e && on) { const us = (e.t - st.up) * 1e6; if (us > 300 && us < 3000) { st.us = us; st.want = clamp(((us - 544) / (2400 - 544)) * 180, 0, 180); } }
    const d = on && st.want !== null ? st.want - st.a : 0, most = (+el.c.props.speed || 500) * S.dt;
    st.go = Math.abs(d) > 1;
    if (d) st.a += clamp(d, -most, most);
  },
  scopes: ['v'],
  measure: (el, S) => ({ v: S.V(el.n[0]) - S.V(el.n[2]), i: el.ti ? el.ti[1] : 0 }),
  readout: (el) => [['Angle', `${Math.round(el.st?.a ?? 90)}°`], ['Pulse', el.st?.us ? `${Math.round(el.st.us)} µs` : '—'], ['Current', fmtSI(el.ti ? el.ti[1] : 0, 'A')]],
});

/* ---------- a character LCD (HD44780) ---------- */

/* Its letters, 5 columns each from the left, the top dot the lowest bit: from the space on. */
const LCD_FONT = '000000000000005F00000007000700147F147F14242A7F2A12231308646236495620500008070300001C2241000041221C002A1C7F1C2A08083E080800807030000808080808000060600020100804023E5149453E00427F400072494949462141494D331814127F1027454545393C4A49493141211109073649494936464949291E0000140000004034000000081422411414141414004122140802015909063E415D594E7C1211127C7F494949363E414141227F4141413E7F494949417F090909013E414151737F0808087F00417F41002040413F017F081422417F404040407F021C027F7F0408107F3E4141413E7F090909063E4151215E7F09192946264949493203017F01033F4040403F1F2040201F3F4038403F631408146303047804036159494D43007F4141410204081020004141417F04020102044040404040000307080020545478407F284444383844444428384444287F385454541800087E090218A4A49C787F0804047800447D40002040403D007F1028440000417F40007C047804787C080404783844444438FC1824241818242418FC7C08040408485454542404043F44243C4040207C1C2040201C3C4030403C44281028444C9090907C4464544C440008364100000077000000413608000201020402';
const lcdGlyph = (code) => {
  const i = code === 0x7e ? -2 : code === 0x7f ? -3 : code === 0xdf ? -4 : code - 32;
  if (i === -2) return [8, 8, 42, 28, 8]; if (i === -3) return [8, 28, 42, 8, 8]; if (i === -4) return [0, 7, 5, 7, 0];
  if (code === 0xff) return [127, 127, 127, 127, 127];
  if (i < 0 || i * 10 + 10 > LCD_FONT.length) return [0, 0, 0, 0, 0];
  return range(5, (k) => parseInt(LCD_FONT.substr(i * 10 + k * 2, 2), 16));
};
const LCD_PINS = ['VSS', 'VDD', 'V0', 'RS', 'RW', 'E', 'D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'A', 'K'];
const lcdI2c = (c) => c.props.wiring === 'I²C (4 wires)';
const lcdSize = (c) => (c.props.size === '20 × 4' ? [20, 4] : [16, 2]);
/** One byte into the controller: a command, or a character (rs). */
function lcdPut(st, b, rs) {
  const move = (d) => { st.ac = (st.ac + d) & 127; if (st.two) { if (st.ac === 0x28) st.ac = 0x40; else if (st.ac === 0x68) st.ac = 0; else if (d < 0 && st.ac === 127) st.ac = 0x67; else if (d < 0 && st.ac === 0x3f) st.ac = 0x27; } };
  if (rs) {
    if (st.cg !== null) { st.cgram[st.cg & 63] = b; st.cg = (st.cg + 1) & 63; } else { st.dd[st.ac] = b; move(st.inc); if (st.shiftOn) st.shift += st.inc; }
    return;
  }
  if (b & 0x80) { st.ac = b & 127; st.cg = null; }
  else if (b & 0x40) st.cg = b & 63;
  else if (b & 0x20) { st.eight = !!(b & 0x10); st.two = !!(b & 8); st.half = null; }
  else if (b & 0x10) { const d = b & 4 ? 1 : -1; if (b & 8) st.shift -= d; else move(d); }
  else if (b & 8) { st.show = !!(b & 4); st.cursor = !!(b & 2); st.blink = !!(b & 1); }
  else if (b & 4) { st.inc = b & 2 ? 1 : -1; st.shiftOn = !!(b & 1); }
  else if (b & 2) { st.ac = 0; st.shift = 0; st.cg = null; }
  else if (b & 1) { st.dd.fill(32); st.ac = 0; st.shift = 0; st.inc = 1; st.cg = null; }
}
/** E goes down: the data pins (d4 to d7 in the upper half) are taken. */
function lcdClock(st, data, rs) {
  if (st.eight) return lcdPut(st, data, rs);
  if (st.half === null) st.half = data & 0xf0; else { const b = st.half | (data >> 4); st.half = null; lcdPut(st, b, rs); }
}
const lcdReset = (st) => Object.assign(st, { dd: new Uint8Array(128).fill(32), cgram: new Uint8Array(64), ac: 0, cg: null, inc: 1, shiftOn: false, shift: 0, show: false, cursor: false, blink: false, eight: true, two: false, half: null, e: 0, light: st.light || 0, pcf: 0, on: false });
def('lcd', {
  name: 'Character LCD', cat: 'Modules', prefix: 'LCD', terms: LCD_PINS.map((_, i) => [i - 8, 6]), termNames: LCD_PINS,
  desc: 'A 16 × 2 (or 20 × 4) character display, wired in parallel (LiquidCrystal) or through its I²C backpack (LiquidCrystal I2C, address 0x27).',
  props: [
    { key: 'size', label: 'Characters', type: 'select', def: '16 × 2', options: ['16 × 2', '20 × 4'] },
    { key: 'wiring', label: 'Wiring', type: 'select', def: 'parallel (16 pins)', options: ['parallel (16 pins)', 'I²C (4 wires)'] },
    { key: 'addr', label: 'I²C address', type: 'select', def: '0x27', options: ['0x27', '0x3F'], when: (p) => p.wiring === 'I²C (4 wires)' },
    { key: 'color', label: 'Backlight', type: 'select', def: 'green', options: ['green', 'blue'] },
  ],
  body: (c) => { const [w, h] = lcdSize(c); return w === 20 ? [-12, -6 - 1, 12, 5] : [-10, h === 2 ? -3 : -7, 10, 5]; },
  termsOf(c) { const b = this.body(c); return lcdI2c(c) ? range(4, (i) => [b[0] - 1, b[1] + 2 + i]) : LCD_PINS.map((_, i) => [i - 8, 6]); },
  termNameOf: (c, k) => (lcdI2c(c) ? ['GND', 'VCC', 'SDA', 'SCL'][k] : LCD_PINS[k]),
  box(c) { const b = this.body(c); return [b[0] - (lcdI2c(c) ? 1 : 0), b[1], b[2], b[3] + (lcdI2c(c) ? 0 : 1)]; },
  labelOff(c) { return [0, this.body(c)[1] - 0.3]; },
  label: () => '',
  draw(g, c, el) {
    const f = g.fg, b = this.body(c), i2c = lcdI2c(c), [W, H] = lcdSize(c), st = el?.st;
    g.roundRect(b[0], b[1], b[2] - b[0], b[3] - b[1], 0.35, f, g.bg);
    this.termsOf(c).forEach(([x, y], k) => {
      const n = this.termNameOf(c, k);
      if (i2c) { g.line(x, y, b[0], y, g.tc(k)); g.text(n, b[0] + 0.2, y, { size: 0.42, align: 'left', color: f, rotate: true }); } else { g.line(x, y, x, b[3], g.tc(k)); g.text(n, x, b[3] - 0.4, { size: 0.4, color: f, rotate: true }); }
    });
    // the glass: each character 5 × 8 dots
    const x0 = i2c ? b[0] + 1.6 : b[0] + 0.8, x1 = b[2] - 0.8, y0 = b[1] + 0.8, y1 = b[3] - (i2c ? 0.8 : 1), ctx = g.ctx;
    const lit = st?.on ? st.light || 0 : 0, blue = c.props.color === 'blue', base = blue ? [20, 60, 200] : [150, 200, 40], dim = 0.3 + 0.7 * lit;
    const glass = `rgb(${base.map((v) => Math.round(v * dim)).join(',')})`, ink = blue ? `rgba(235,245,255,${0.25 + 0.75 * lit})` : '#14200a';
    g.roundRect(x0, y0, x1 - x0, y1 - y0, 0.2, f, glass);
    const cw = (x1 - x0 - 0.6) / W, ch = (y1 - y0 - 0.5) / H, d = Math.min(cw / 6, ch / 9), ox = (x0 + x1) / 2 - (d * 6 * W - d) / 2, oy = (y0 + y1) / 2 - (d * 9 * H - d) / 2;
    const contrast = st?.on ? st.contrast ?? 1 : 0;
    ctx.fillStyle = ink;
    const rowAt = [0, 0x40, W, 0x40 + W], blinkOn = Math.floor(performance.now() / 400) % 2 === 0;
    for (let r = 0; r < H; r++) for (let q = 0; q < W; q++) {
      const cx = ox + q * 6 * d, cy = oy + r * 9 * d;
      ctx.globalAlpha = 0.07; ctx.fillRect(cx, cy, 5 * d, 8 * d);
      if (!(contrast > 0) || !st?.dd) continue;
      if (!st.show) { if (contrast > 1.2 || (!st.two && r === 0 && contrast > 0.6 && st.eight)) { ctx.globalAlpha = 0.5; ctx.fillRect(cx, cy, 5 * d, 8 * d); } continue; }
      const line = rowAt[r] & 0x40, a = line | ((((rowAt[r] & 63) + q + st.shift) % 40 + 40) % 40), code = st.dd[a];
      ctx.globalAlpha = Math.min(1, contrast);
      ctx.beginPath();
      const cols = code < 16 ? null : lcdGlyph(code);
      for (let x = 0; x < 5; x++) for (let y = 0; y < 8; y++) {
        let on = cols ? (cols[x] >> y) & 1 : (st.cgram[(code & 7) * 8 + y] >> (4 - x)) & 1;
        if (a === st.ac && ((st.cursor && y === 7) || (st.blink && blinkOn))) on = 1;
        if (on) ctx.rect(cx + x * d, cy + y * d, d * 0.9, d * 0.9);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  },
  i2cPins: (c) => (lcdI2c(c) ? [2, 3] : null), i2cAddress: (c) => parseInt(c.props.addr) || 0x27,
  i2cWrite(el, b) { const st = el.st, was = st.pcf; st.pcf = b; st.light = b & 8 ? 1 : 0; if (was & 4 && !(b & 4) && !(b & 2)) lcdClock(st, b & 0xf0, b & 1); },
  i2cRead: (el) => el.st.pcf,
  init(el) { lcdReset(el.st); el.st.kind = lcdI2c(el.c); },
  stamp(el, S) {
    const n = el.n;
    if (lcdI2c(el.c)) { S.G(n[1], n[0], el.st.light ? 1 / 200 : 1 / 2500); S.G(n[2], n[1], 1e-4); S.G(n[3], n[1], 1e-4); return; }
    S.G(n[1], n[0], 1 / 2500); S.G(n[2], n[1], 1e-5); S.G(n[14], n[15], 1 / 250);
    for (let k = 3; k < 14; k++) S.G(n[k], n[0], 1e-7);
  },
  accept(el, S) {
    const n = el.n, st = el.st, V = (k) => S.V(n[k]), i2c = lcdI2c(el.c), on = i2c ? powered(el, S, 1, 0, 3) : powered(el, S, 1, 0, 3);
    if (st.kind !== i2c) { lcdReset(st); st.kind = i2c; }
    const ti = el.ti = deadLoad(n.length);
    if (S.mode === 'tran' && on !== st.on) { lcdReset(st); st.on = on; }
    if (i2c) { const i = (V(1) - V(0)) * (st.light ? 1 / 200 : 1 / 2500); ti[1] = i; ti[0] = -i; st.contrast = 1; return; }
    const i = (V(1) - V(0)) / 2500, ib = (V(14) - V(15)) / 250; ti[1] = i; ti[0] = -i; ti[14] = ib; ti[15] = -ib;
    st.light = clamp((V(14) - V(15) - 2) / 2, 0, 1);
    st.contrast = el.pts[2].deg > 1 ? clamp((V(1) - V(2) - 2.6) / 1.4, 0, 1.4) : 1;      // (V0 near ground: dark dots; near the supply: none)
    if (S.mode !== 'tran' || !on) return;
    const hi = (k) => V(k) - V(0) > V_LOGIC, e = hi(5) ? 1 : 0;
    if (st.e && !e && !hi(4)) { let d = 0; for (let k = 0; k < 8; k++) if (hi(6 + k)) d |= 1 << k; lcdClock(st, d, hi(3)); }
    st.e = e;
  },
  scopes: [], measure: () => ({ v: 0, i: 0 }),
  readout(el) {
    const st = el.st, [W, H] = lcdSize(el.c), rows = [0, 0x40, W, 0x40 + W];
    return [['Power', st?.on ? 'on' : 'off'], ...(st?.dd ? range(H, (r) => [`Line ${r + 1}`, String.fromCharCode(...st.dd.subarray(rows[r], rows[r] + W)).replace(/[^\x20-\x7e]/g, '·').trimEnd() || '—']) : [])];
  },
});

/* ---------- an OLED screen (SSD1306) ---------- */

const OLED_COLORS = { white: [235, 245, 255], blue: [80, 170, 255], yellow: [255, 220, 60] };
const OLED_ARGS = { 0x20: 1, 0x21: 2, 0x22: 2, 0x81: 1, 0x8d: 1, 0xa3: 2, 0xa8: 1, 0xd3: 1, 0xd5: 1, 0xd9: 1, 0xda: 1, 0xdb: 1, 0x26: 6, 0x27: 6, 0x29: 5, 0x2a: 5 };
const oledReset = (st) => Object.assign(st, { ram: new Uint8Array(1024), mode: 2, col: 0, page: 0, c0: 0, c1: 127, p0: 0, p1: 7, show: false, inv: false, all: false, line: 0, offset: 0, remap: false, flip: false, cmd: null, ctl: null, pump: false, bright: 0x7f, dirty: true });
function oledCommand(st, b) {
  if (st.cmd) {
    st.cmd.a.push(b);
    if (st.cmd.a.length < st.cmd.n) return;
    const [x, y] = st.cmd.a, c = st.cmd.c; st.cmd = null;
    if (c === 0x20) st.mode = x & 3;
    else if (c === 0x21) { st.c0 = st.col = x & 127; st.c1 = y & 127; }
    else if (c === 0x22) { st.p0 = st.page = x & 7; st.p1 = y & 7; }
    else if (c === 0x81) st.bright = x; else if (c === 0x8d) st.pump = !!(x & 4); else if (c === 0xd3) st.offset = x & 63;
  } else if (OLED_ARGS[b]) st.cmd = { c: b, n: OLED_ARGS[b], a: [] };
  else if (b < 0x10) st.col = (st.col & 0x70) | b; else if (b < 0x20) st.col = (st.col & 15) | ((b & 7) << 4);
  else if (b >= 0x40 && b < 0x80) st.line = b & 63; else if (b >= 0xb0 && b < 0xb8) st.page = b & 7;
  else if (b === 0xae || b === 0xaf) st.show = b === 0xaf; else if (b === 0xa6 || b === 0xa7) st.inv = b === 0xa7;
  else if (b === 0xa4 || b === 0xa5) st.all = b === 0xa5; else if (b === 0xa0 || b === 0xa1) st.remap = b === 0xa1; else if (b === 0xc0 || b === 0xc8) st.flip = b === 0xc8;
  st.dirty = true;
}
function oledData(st, b) {
  st.ram[st.page * 128 + (st.remap ? st.col : 127 - st.col)] = b;
  if (st.mode === 0) { if (st.col === st.c1) { st.col = st.c0; st.page = st.page === st.p1 ? st.p0 : (st.page + 1) & 7; } else st.col = (st.col + 1) & 127; }
  else if (st.mode === 1) { if (st.page === st.p1) { st.page = st.p0; st.col = st.col === st.c1 ? st.c0 : (st.col + 1) & 127; } else st.page = (st.page + 1) & 7; }
  else st.col = (st.col + 1) & 127;
  st.dirty = true;
}
def('oled', {
  name: 'OLED Display', cat: 'Modules', prefix: 'OLED', terms: [[-3, -7], [-1, -7], [1, -7], [3, -7]], termNames: ['GND', 'VCC', 'SCL', 'SDA'],
  box: [-7, -7, 7, 5], labelOff: [7.3, 0],
  desc: 'A 128 × 64 screen with an SSD1306, on I²C (Adafruit SSD1306 or U8g2).',
  props: [{ key: 'addr', label: 'I²C address', type: 'select', def: '0x3C', options: ['0x3C', '0x3D'] }, { key: 'color', label: 'Color', type: 'select', def: 'white', options: Object.keys(OLED_COLORS) }],
  label: () => '',
  draw(g, c, el) {
    const f = g.fg, st = el?.st, ctx = g.ctx;
    g.roundRect(-7, -6, 14, 11, 0.4, f, g.bg);
    this.terms.forEach(([x, y], k) => { g.line(x, y, x, -6, g.tc(k)); g.text(this.termNames[k], x, -5.45, { size: 0.5, color: f, rotate: true }); });
    g.roundRect(-6.6, -4.6, 13.2, 6.8, 0.2, f, '#05070a');
    const on = st?.on && st.show && st.pump;
    if (!on) { g.text('128 × 64', 0, 3.6, { size: 0.55, color: g.muted, rotate: true }); return; }
    if (st.dirty || !st.img || st.imgOf !== c.props.color) {
      const cv = st.img ||= Object.assign(document.createElement('canvas'), { width: 128, height: 64 }), x2 = cv.getContext('2d', { willReadFrequently: true }), im = x2.createImageData(128, 64), rgb = OLED_COLORS[c.props.color] || OLED_COLORS.white, k = 0.55 + (0.45 * st.bright) / 255;
      for (let y = 0; y < 64; y++) {
        const ry = ((st.flip ? y : 63 - y) + st.line + st.offset) & 63;
        for (let x = 0; x < 128; x++) {
          const p = (y * 128 + x) * 4, v = (st.all || (st.ram[(ry >> 3) * 128 + x] >> (ry & 7)) & 1) ? !st.inv : st.inv;
          if (v) { im.data[p] = rgb[0] * k; im.data[p + 1] = rgb[1] * k; im.data[p + 2] = rgb[2] * k; im.data[p + 3] = 255; }
        }
      }
      x2.putImageData(im, 0, 0); st.dirty = false; st.imgOf = c.props.color;
    }
    const smooth = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false;
    ctx.drawImage(st.img, -6.4, -4.4, 12.8, 6.4); ctx.imageSmoothingEnabled = smooth;
  },
  i2cPins: () => [3, 2], i2cAddress: (c) => parseInt(c.props.addr) || 0x3c,
  i2cStart(el) { el.st.ctl = null; },
  i2cWrite(el, b) { const st = el.st; if (st.ctl === null) { st.ctl = b; return; } if (st.ctl & 0x40) oledData(st, b); else oledCommand(st, b); if (st.ctl & 0x80) st.ctl = null; },
  i2cRead: (el) => (el.st.show ? 0 : 0x40),
  init(el) { oledReset(el.st); el.st.on = false; },
  stamp(el, S) { S.G(el.n[1], el.n[0], el.st.show ? 1 / 330 : 1 / 5000); S.G(el.n[2], el.n[1], 1e-4); S.G(el.n[3], el.n[1], 1e-4); },
  accept(el, S) {
    const st = el.st, on = powered(el, S, 1, 0), i = (S.V(el.n[1]) - S.V(el.n[0])) * (st.show ? 1 / 330 : 1 / 5000);
    el.ti = [-i, i, 0, 0];
    if (S.mode === 'tran' && on !== st.on) { oledReset(st); st.on = on; }
  },
  scopes: [], measure: () => ({ v: 0, i: 0 }),
  readout: (el) => [['Power', el.st?.on ? 'on' : 'off'], ['Screen', el.st?.on && el.st.show ? 'on' : 'off'], ['Address', el.c.props.addr]],
});

/* ---------- addressable LEDs (WS2812, NeoPixel) ---------- */

const pixels = (c) => ci(c.props.count ?? 8, 1, 24);
def('neopixel', {
  name: 'LED Strip (WS2812)', cat: 'Modules', prefix: 'PX', terms: [[0, 0], [0, 1], [0, 2]], termNames: ['DIN', '5V', 'GND'],
  desc: 'LEDs of any colour on one wire, each taking its own from the pulses and passing the rest on (Adafruit NeoPixel or FastLED).',
  props: [{ key: 'count', label: 'LEDs', def: 8, min: 1, max: 24, int: true }],
  label: (c) => `${pixels(c)} LEDs`,
  box: (c) => [0, -0.6, 2.4 + 2 * pixels(c), 2.6], labelOff: (c) => [1.2 + pixels(c), -0.9],
  draw(g, c, el) {
    const f = g.fg, n = pixels(c), px = el?.st?.show;
    moduleBody(g, [1, -0.6, 2.4 + 2 * n, 2.6], [['DI', 0, 0], ['5V', 0, 1], ['G', 0, 2]], '', 'l');
    for (let i = 0; i < n; i++) {
      const x = 3.2 + 2 * i, [r, gr, b] = px?.[i] || [0, 0, 0], m = Math.max(r, gr, b) / 255;
      if (m > 0.02) g.glow(x, 1, 0.9 + 1.2 * Math.sqrt(m), `${r},${gr},${b}`, Math.sqrt(m));
      const k = m > 0 ? 255 * Math.sqrt(m) / Math.max(r, gr, b) : 0;
      g.roundRect(x - 0.7, 0.3, 1.4, 1.4, 0.2, f, g.bg); g.circle(x, 1, 0.5, f, m > 0.004 ? `rgb(${Math.round(r * k)},${Math.round(gr * k)},${Math.round(b * k)})` : g.bg);
    }
  },
  init(el) { Object.assign(el.st, { in: 0, up: 0, down: 0, bits: 0, n: 0, buf: [], show: [], g: 1e-3 }); },
  stamp(el, S) { S.G(el.n[1], el.n[2], el.st.g); S.G(el.n[0], el.n[2], 1e-6); },
  accept(el, S) {
    const st = el.st, i = (S.V(el.n[1]) - S.V(el.n[2])) * st.g; el.ti = [0, i, -i];
    if (S.mode !== 'tran') return;
    if (!powered(el, S, 1, 2, 3)) { st.show = []; st.g = 1e-3; return; }
    const N = pixels(el.c), e = edgeOf(el, S, 0, 2);
    if (st.buf.length + st.n && !st.in && S.t - st.down > 50e-6) {           // (a rest: what came is shown)
      st.buf.forEach((p, k) => { if (k < N) st.show[k] = p; });
      st.g = N * 2e-4 + st.show.slice(0, N).reduce((s, p) => s + p[0] + p[1] + p[2], 0) / 255 * 0.0025; st.buf = []; st.bits = 0; st.n = 0;
    }
    if (e?.v) st.up = e.t;
    else if (e) { st.down = e.t; st.bits = ((st.bits << 1) | (e.t - st.up > 0.55e-6 ? 1 : 0)) & 0xffffff; if (++st.n === 24) { if (st.buf.length < N) st.buf.push([(st.bits >> 8) & 255, st.bits >> 16, st.bits & 255]); st.n = 0; st.bits = 0; } }
  },
  scopes: ['v'], measure: (el, S) => ({ v: S.V(el.n[0]) - S.V(el.n[2]), i: el.ti ? el.ti[1] : 0 }),
  readout: (el) => [['Current', fmtSI(el.ti ? el.ti[1] : 0, 'A')], ['First LED', el.st?.show?.[0] ? el.st.show[0].join(', ') : '0, 0, 0']],
});

/* ---------- sensors ---------- */

const pct = (x) => `${Math.round(x)}%`, degC = (x) => `${+(+x).toFixed(1)} °C`;
const sense = (key, label, d, min, max, step, fmt, more = {}) => ({ key, label, type: 'range', def: d, min, max, step, fmt, sensed: true, ...more });
const SUPPLY = 1 / 1500;                                        // (what a small module draws)

def('ultrasonic', {
  name: 'Ultrasonic Sensor', cat: 'Sensors', prefix: 'US', terms: [[-3, 4], [-1, 4], [1, 4], [3, 4]], termNames: ['VCC', 'TRIG', 'ECHO', 'GND'],
  box: [-5, -3, 5, 4], labelOff: [0, -3.3],
  desc: 'HC-SR04: a 10 µs pulse on TRIG, and ECHO stays high for as long as the sound takes to the obstacle and back (58 µs for each cm).',
  props: [sense('dist', 'Distance', 50, 2, 450, 1, (x) => (x > 400 ? 'nothing there' : `${Math.round(x)} cm`))],
  label: (c) => (c.props.dist > 400 ? '—' : `${Math.round(c.props.dist)} cm`),
  wheel(c, d) { c.props.dist = clamp(c.props.dist - d * 5, 2, 450); return true; },
  draw(g, c, el) {
    const f = g.fg;
    moduleBody(g, [-5, -3, 5, 3], this.termNames.map((n, k) => [n, ...this.terms[k]]), '');
    for (const x of [-2.7, 2.7]) { g.circle(x, -0.6, 1.8, f, g.bg); g.circle(x, -0.6, 1.25, g.muted); }
    g.text('T', -2.7, -0.6, { size: 0.7, color: g.muted, rotate: true }); g.text('R', 2.7, -0.6, { size: 0.7, color: g.muted, rotate: true });
    if (el?.st?.q?.length) g.circle(0, -2.3, 0.2, f, g.on);
  },
  init(el) { Object.assign(el.st, { out: 0, in: 0, q: [], up: 0 }); },
  ...QUEUE,
  stamp(el, S) { const n = el.n; S.G(n[0], n[3], SUPPLY); S.G(n[1], n[3], 1e-5); drive(S, n[2], n[0], n[3], el.st.out); },
  accept(el, S) {
    const st = el.st, n = el.n, i = (S.V(n[0]) - S.V(n[3])) * SUPPLY, io = driveI(S, n[2], n[0], n[3], st.out);
    el.ti = [i - (st.out ? io : 0), 0, io, -i - (st.out ? 0 : io)];
    if (S.mode !== 'tran') return;
    const e = edgeOf(el, S, 1, 3);
    if (e?.v) st.up = e.t;
    else if (e && e.t - st.up > 8e-6 && !st.q.length && powered(el, S, 0, 3, 4)) {
      const d = +el.c.props.dist, w = d > 400 ? 0.038 : (2 * d) / 34300, t = e.t + 460e-6;          // (it sends its burst first)
      st.width = w; st.q.push({ t, v: 1 }, { t: t + w, v: 0 });
    }
  },
  scopes: ['v'], measure: (el, S) => ({ v: S.V(el.n[2]) - S.V(el.n[3]), i: 0 }),
  readout: (el) => [['Distance', TYPES.ultrasonic.label(el.c)], ['Last echo', el.st?.width ? `${Math.round(el.st.width * 1e6)} µs` : '—']],
});

def('dht', {
  name: 'Temperature & Humidity Sensor', cat: 'Sensors', prefix: 'DHT', terms: [[-2, 5], [0, 5], [2, 5]], termNames: ['VCC', 'DATA', 'GND'],
  box: [-3, -3, 3, 5], labelOff: [3.3, 0],
  desc: 'DHT22 or DHT11: temperature and humidity as 40 bits on one wire (DHT sensor library). Its module has the pull-up resistor.',
  props: [
    { key: 'model', label: 'Type', type: 'select', def: 'DHT22', options: ['DHT22', 'DHT11'] },
    sense('temp', 'Temperature', 22, -40, 80, 0.5, degC), sense('hum', 'Humidity', 45, 0, 100, 1, pct),
  ],
  label: (c) => `${degC(c.props.temp)} · ${pct(c.props.hum)}`,
  draw(g, c) {
    moduleBody(g, [-3, -3, 3, 4], this.termNames.map((n, k) => [n, ...this.terms[k]]), '');
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) g.roundRect(-2.2 + x * 1.15, -2.4 + y * 1.05, 0.9, 0.7, 0.12, g.muted, g.bg);
    g.text(c.props.model, 0, 2.3, { size: 0.65, weight: 600, color: g.fg, rotate: true });
  },
  init(el) { Object.assign(el.st, { out: 2, in: 1, q: [], down: 0 }); },
  ...QUEUE,
  stamp(el, S) { const n = el.n; S.G(n[0], n[2], SUPPLY); S.G(n[1], n[0], 1 / 5100); S.G(n[1], n[2], el.st.out === 0 ? 1 / 60 : 1e-12); },
  accept(el, S) {
    const st = el.st, n = el.n, i = (S.V(n[0]) - S.V(n[2])) * SUPPLY, up = (S.V(n[0]) - S.V(n[1])) / 5100, dn = st.out === 0 ? (S.V(n[1]) - S.V(n[2])) / 60 : 0;
    el.ti = [i + up, dn - up, -i - dn];
    if (S.mode !== 'tran') return;
    const e = edgeOf(el, S, 1, 2);
    if (!e) return;
    if (!e.v) { st.down = e.t; return; }                         // (its own pulses too: letting go of the last is no new request)
    if (st.q.length) return;
    if (e.t - st.down < 0.8e-3 || !powered(el, S, 0, 2)) return;
    const { temp, hum, model } = el.c.props, d11 = model === 'DHT11', T = d11 ? clamp(+temp, 0, 50) : +temp, H = d11 ? clamp(+hum, 20, 90) : +hum;
    const h = Math.round(H * 10), t = Math.round(Math.abs(T) * 10);
    const by = d11 ? [Math.round(H), 0, Math.floor(T), Math.round((T % 1) * 10)] : [h >> 8, h & 255, (t >> 8) | (T < 0 ? 128 : 0), t & 255];
    by.push((by[0] + by[1] + by[2] + by[3]) & 255);
    let at = e.t + 30e-6;
    const go = (v, us) => { st.q.push({ t: at, v }); at += us * 1e-6; };
    go(0, 80); go(2, 80);
    for (const b of by) for (let k = 7; k >= 0; k--) { go(0, 50); go(2, (b >> k) & 1 ? 70 : 26); }
    go(0, 50); go(2, 0);
  },
  scopes: ['v'], measure: (el, S) => ({ v: S.V(el.n[1]) - S.V(el.n[2]), i: 0 }),
  readout: (el) => [['Temperature', degC(el.c.props.temp)], ['Humidity', pct(el.c.props.hum)]],
});

def('pir', {
  name: 'Motion Sensor', cat: 'Sensors', prefix: 'PIR', terms: [[-2, 4], [0, 4], [2, 4]], termNames: ['VCC', 'OUT', 'GND'], box: [-3, -3, 3, 4], labelOff: [3.3, 0], interactive: true,
  desc: 'HC-SR501: its output goes high when something warm moves, and stays so for a while. Click it to move in front of it.',
  props: [{ key: 'motion', label: 'Something moves', type: 'bool', def: false, sensed: true }, { key: 'hold', label: 'Stays on for', unit: 's', def: 2, min: 0 }],
  label: (c) => (c.props.motion ? 'motion' : ''),
  interact(c, phase) { if (phase === 'click') { c.props.motion = !c.props.motion; return true; } return false; },
  draw(g, c, el) {
    const f = g.fg;
    moduleBody(g, [-3, -3, 3, 3], this.termNames.map((n, k) => [n, ...this.terms[k]]), '');
    g.circle(0, -0.5, 2, f, el?.st?.out ? 'rgba(255,149,0,0.35)' : g.bg);
    for (const r of [1.35, 0.7]) g.circle(0, -0.5, r, g.muted);
    if (c.props.motion) for (const s of [-1, 1]) g.shape((x) => { x.moveTo(s * 2.2, -2.7); x.quadraticCurveTo(s * 2.75, -2.2, s * 2.7, -1.5); }, g.on);
  },
  init(el) { Object.assign(el.st, { out: 0, seen: -1e9 }); },
  stamp(el, S) { const n = el.n; S.G(n[0], n[2], SUPPLY); drive(S, n[1], n[0], n[2], el.st.out, 1000); },
  accept(el, S) {
    const st = el.st, n = el.n, i = (S.V(n[0]) - S.V(n[2])) * SUPPLY, io = driveI(S, n[1], n[0], n[2], st.out, 1000);
    el.ti = [i - (st.out ? io : 0), io, -i - (st.out ? 0 : io)];
    if (S.mode !== 'tran') return;
    if (el.c.props.motion) st.seen = S.t; else if (st.seen > S.t) st.seen = -1e9;
    st.out = powered(el, S, 0, 2) && S.t - st.seen <= Math.max(0, +el.c.props.hold || 0) ? 1 : 0;
  },
  scopes: ['v'], measure: (el, S) => ({ v: S.V(el.n[1]) - S.V(el.n[2]), i: 0 }),
  readout: (el, S) => [['Output', el.st?.out ? 'high' : 'low'], ['V_out', fmtSI(S.V(el.n[1]) - S.V(el.n[2]), 'V')]],
});

/* A resistor that depends on something: light or heat. */
const varistor = (r, extra) => ({
  terms: TWO, labelOff: [0, -1.5], box: [-2, -1.2, 2, 1], cat: 'Sensors',
  ohms: r,
  stamp(el, S) { S.G(el.n[0], el.n[1], 1 / Math.max(r(el.c), 1e-3)); },
  accept(el, S) { put2(el, (S.V(el.n[0]) - S.V(el.n[1])) / Math.max(r(el.c), 1e-3)); },
  ...TWO_TERM,
  readout(el, S) { return [['Resistance', fmtSI(r(el.c), 'Ω')], ...TWO_TERM.readout.call(this, el, S)]; }, ...extra,
});
const luxOf = (c) => 10 ** (c.props.light / 20);                // (0 to 100: from 1 lux, a moonlit night, to 100 000, the sun)
def('ldr', varistor((c) => +c.props.r10 * (10 / luxOf(c)) ** 0.7, {
  name: 'Photoresistor (LDR)', prefix: 'R', desc: 'Its resistance falls as light grows: 10 kΩ at 10 lux, a few hundred ohms in daylight.',
  props: [sense('light', 'Light', 50, 0, 100, 1, (x) => `${fmtSI(10 ** (x / 20), 'lx', 2)}`), { key: 'r10', label: 'Resistance at 10 lx', unit: 'Ω', def: 1e4, min: 1 }],
  label: (c) => fmtSI(luxOf(c), 'lx', 2),
  wheel(c, d) { c.props.light = clamp(c.props.light - d * 2, 0, 100); return true; },
  draw(g) {
    const f = g.fg; g.line(-2, 0, -1, 0, g.tc(0)); g.line(1, 0, 2, 0, g.tc(1)); g.circle(0, 0, 1.15, f, g.bg);
    g.line(-1.15, 0, -1, 0, f); g.line(1, 0, 1.15, 0, f); g.ctx.save(); g.ctx.scale(0.85, 0.8); resistorBody(g); g.ctx.restore();
    for (const d of [0, 0.6]) { g.line(-1.9 + d, -1.9, -1.25 + d, -1.25, f); arrowHead(g, -1.1 + d, -1.1, Math.PI / 4, f, 0.28); }
  },
  box: [-2, -1.9, 2, 1.15], labelOff: [0, 1.4],
}));
def('ntc', varistor((c) => +c.props.r25 * Math.exp(+c.props.beta * (1 / (+c.props.temp + 273.15) - 1 / 298.15)), {
  name: 'Thermistor (NTC)', prefix: 'TH', desc: 'Its resistance falls as it warms up: 10 kΩ at 25 °C.',
  props: [sense('temp', 'Temperature', 25, -40, 125, 1, degC), { key: 'r25', label: 'Resistance at 25 °C', unit: 'Ω', def: 1e4, min: 1 }, { key: 'beta', label: 'B value', unit: 'K', def: 3950, min: 1 }],
  label: (c) => degC(c.props.temp),
  wheel(c, d) { c.props.temp = clamp(c.props.temp - d, -40, 125); return true; },
  draw(g) { const f = g.fg; g.line(-2, 0, -1, 0, g.tc(0)); g.line(1, 0, 2, 0, g.tc(1)); resistorBody(g); g.poly([[-1.4, 0.8], [-0.9, 0.8], [0.9, -0.8]], f); g.text('−t°', 0.95, 0.8, { size: 0.5, color: f }); },
}));

/* A module with an analog output between its supply and ground. */
function analogModule(d, volts) {
  return {
    cat: 'Sensors', terms: [[-2, 4], [0, 4], [2, 4]], termNames: ['VCC', 'OUT', 'GND'], box: [-3, -3, 3, 4], labelOff: [3.3, 0],
    stamp(el, S) { const n = el.n; S.G(n[0], n[2], SUPPLY); S.G(n[1], n[2], 1 / 200); S.VCCS(n[2], n[1], n[0], n[2], (el.st.k || 0) / 200); },
    init(el) { el.st.k = 0; },
    accept(el, S) {
      const n = el.n, vs = S.V(n[0]) - S.V(n[2]), i = vs * SUPPLY, io = (S.V(n[1]) - S.V(n[2]) - vs * (el.st.k || 0)) / 200;
      el.ti = [i - io, io, -i];
      el.st.k = vs > 2.5 ? clamp(volts(el.c, vs) / vs, 0, 1) : 0;
    },
    scopes: ['v'], measure: (el, S) => ({ v: S.V(el.n[1]) - S.V(el.n[2]), i: 0 }),
    readout: (el, S) => [['V_out', fmtSI(S.V(el.n[1]) - S.V(el.n[2]), 'V')]], ...d,
  };
}
def('tmp36', analogModule({
  name: 'Temperature Sensor (TMP36)', prefix: 'U', desc: 'Its output is 0.5 V at 0 °C, and 10 mV more for each degree.',
  props: [sense('temp', 'Temperature', 25, -40, 125, 0.5, degC)], label: (c) => degC(c.props.temp),
  wheel(c, d) { c.props.temp = clamp(c.props.temp - d, -40, 125); return true; },
  draw(g) {
    const f = g.fg;
    g.shape((x) => { x.moveTo(-2.6, 2.4); x.lineTo(-2.6, 0); x.arc(0, 0, 2.6, Math.PI, 0); x.lineTo(2.6, 2.4); x.closePath(); }, f, g.bg);
    this.terms.forEach(([x, y], k) => { g.line(x, 2.4, x, y, g.tc(k)); g.text(this.termNames[k], x, 1.9, { size: 0.45, color: f, rotate: true }); });
    g.text('TMP36', 0, -0.4, { size: 0.75, weight: 600, color: g.muted, rotate: true });
  },
}, (c) => 0.5 + 0.01 * c.props.temp));
def('soil', analogModule({
  name: 'Soil Moisture Sensor', prefix: 'U', desc: 'A fork in the soil: the wetter it is, the higher its output, up to about 4 V.',
  props: [sense('wet', 'Moisture', 40, 0, 100, 1, pct)], label: (c) => pct(c.props.wet),
  wheel(c, d) { c.props.wet = clamp(c.props.wet - d * 2, 0, 100); return true; },
  draw(g, c) {
    const f = g.fg;
    moduleBody(g, [-3, 0.6, 3, 3], this.termNames.map((n, k) => [n, ...this.terms[k]]), '');
    for (const x of [-1.7, 0.5]) g.poly([[x, 0.6], [x, -2.4], [x + 0.6, -3], [x + 1.2, -2.4], [x + 1.2, 0.6]], f, true, g.bg);
    const y = 0.5 - 3 * (c.props.wet / 100); if (c.props.wet > 0) for (const x of [-1.55, 0.65]) g.line(x + 0.45, 0.4, x + 0.45, Math.min(0.35, y), g.on, 3);
  },
}, (c, vs) => (vs * 0.8 * c.props.wet) / 100));

/* A motion sensor on I²C: how the board it is on is tilted, as the three axes of gravity. */
def('imu', {
  name: 'Accelerometer (MPU-6050)', cat: 'Sensors', prefix: 'U', terms: [[-3, 4], [-1, 4], [1, 4], [3, 4]], termNames: ['VCC', 'GND', 'SCL', 'SDA'], box: [-4, -4, 4, 4], labelOff: [4.3, 0],
  desc: 'MPU-6050 on I²C: acceleration, turning rate and temperature (Adafruit MPU6050). Tilt it in the side panel.',
  props: [sense('pitch', 'Tilt forward', 0, -180, 180, 1, (x) => `${Math.round(x)}°`), sense('roll', 'Tilt sideways', 0, -180, 180, 1, (x) => `${Math.round(x)}°`), sense('temp', 'Temperature', 25, -40, 85, 1, degC)],
  label: (c) => `${Math.round(c.props.pitch)}° / ${Math.round(c.props.roll)}°`,
  draw(g, c) {
    const f = g.fg, p = (c.props.pitch * Math.PI) / 180, r = (c.props.roll * Math.PI) / 180;
    moduleBody(g, [-4, -4, 4, 3], this.termNames.map((n, k) => [n, ...this.terms[k]]), '');
    const at = (x, y) => { const z = -x * Math.sin(r), y1 = y * Math.cos(p) - z * Math.sin(p), z1 = y * Math.sin(p) + z * Math.cos(p); return [x * Math.cos(r), -0.8 + y1 * 0.75 - z1 * 0.5]; };
    g.poly([at(-2, -2), at(2, -2), at(2, 2), at(-2, 2)], f, true, g.bg); g.circle(...at(-1.4, -1.4), 0.2, f, g.on);
  },
  axes(c) { const p = (c.props.pitch * Math.PI) / 180, r = (c.props.roll * Math.PI) / 180; return [Math.sin(p), -Math.sin(r) * Math.cos(p), Math.cos(r) * Math.cos(p)]; },
  i2cPins: () => [3, 2], i2cAddress: () => 0x68,
  i2cStart(el, write) { if (write) el.st.reg = null; },
  i2cWrite(el, b) { const st = el.st; if (st.reg === null) { st.reg = b & 127; return; } if (st.reg === 0x6b && b & 0x80) this.init(el); else st.r[st.reg] = b; st.reg = (st.reg + 1) & 127; },
  i2cRead(el) {
    const st = el.st, k = st.reg ?? 0, full = 16384 >> ((st.r[0x1c] >> 3) & 3); st.reg = (k + 1) & 127;
    if (k < 0x3b || k > 0x48) return st.r[k];
    const w = (k - 0x3b) >> 1, v = w < 3 ? Math.round(this.axes(el.c)[w] * full) : w === 3 ? Math.round((el.c.props.temp - 36.53) * 340) : 0, u = clamp(v, -32768, 32767) & 0xffff;
    return (k - 0x3b) & 1 ? u & 255 : u >> 8;
  },
  init(el) { const st = el.st; st.r = new Uint8Array(128); st.r[0x75] = 0x68; st.r[0x6b] = 0x40; st.reg = null; },
  stamp(el, S) { S.G(el.n[0], el.n[1], SUPPLY); S.G(el.n[2], el.n[0], 1e-4); S.G(el.n[3], el.n[0], 1e-4); },
  accept(el, S) { const i = (S.V(el.n[0]) - S.V(el.n[1])) * SUPPLY; el.ti = [i, -i, 0, 0]; el.st.on = powered(el, S, 0, 1); },
  scopes: [], measure: () => ({ v: 0, i: 0 }),
  readout(el) { const [x, y, z] = this.axes(el.c), a = (v) => `${v.toFixed(2)} g`; return [['X', a(x)], ['Y', a(y)], ['Z', a(z)]]; },
});

/* A Bluetooth module on a serial port (js/mcu.js, Wires): what comes in on RX goes out by radio to whoever is connected, and back. Its radio side is
   js/net.js's Air: the service FFE0 with the characteristic FFE1, as the real one has, so an ESP32 can talk to it too. */
const BT_BAUDS = ['9600', '19200', '38400', '57600', '115200'], btUuid = (n) => Uint8Array.from([n & 255, n >> 8]);
def('btmodule', {
  name: 'Bluetooth Module (HM-10)', cat: 'Modules', prefix: 'BT', terms: [[-3, 4], [-1, 4], [1, 4], [3, 4]], termNames: ['VCC', 'GND', 'TXD', 'RXD'], box: [-4, -5, 4, 4], labelOff: [0, -5.4],
  desc: 'Bluetooth LE as a serial port: what is sent to its RXD comes out at the module (or ESP32) it is connected to. One of the two waits, the other connects to it by its name.',
  props: [{ key: 'bt', label: 'Bluetooth name', type: 'text', def: 'HM-10' }, { key: 'role', label: 'Role', type: 'select', def: 'waits', options: ['waits', 'connects'] }, { key: 'to', label: 'Connects to', type: 'text', def: 'HM-10', when: (p) => p.role === 'connects' }, { key: 'baud', label: 'Baud rate', type: 'select', def: '9600', options: BT_BAUDS }],
  label: (c) => c.props.bt,
  draw(g, c, el) {
    const f = g.fg, on = el?.st?.on, link = el?.st?.link;
    moduleBody(g, [-4, -5, 4, 3], this.termNames.map((n, k) => [n, ...this.terms[k]]), '');
    g.poly([[-2.6, -3], [-2.6, -4.4], [-1.6, -4.4], [-1.6, -3.3], [-0.6, -3.3], [-0.6, -4.4], [0.4, -4.4], [0.4, -3.3], [1.4, -3.3], [1.4, -4.4], [2.6, -4.4]], f, false);
    g.poly([[-1, -1.2], [1, 0.8], [0, 1.8], [0, -2.2], [1, -1.2], [-1, 0.8]], link ? 'rgb(10,132,255)' : f, false);
    const lit = on && (link || (performance.now() / 500) & 1); if (lit) g.glow(3, 1.4, 0.8, '255,80,70', 0.9); g.roundRect(2.7, 1.2, 0.64, 0.4, 0.08, f, lit ? 'rgb(255,80,70)' : g.bg);
  },
  serial: () => [{ tx: 2, rx: 3 }], baud: (el) => (el.st?.on ? +el.c.props.baud : 0),
  heard(el) { const st = el.st, q = st.sin?.[0]; if (!q?.length) return; st.in.push(...q); q.length = 0; st.last = st.now; },
  init(el) { Object.assign(el.st, { on: false, in: [], last: 0, now: 0, link: null, node: null }); },
  connect(el, net) { Wires.connect(el, net); },
  /** Switched on: it is on the air. */
  wake(el) {
    const st = el.st, c = el.c, say = (b) => { for (const x of b) Wires.send(el, 0, x); }, h = parseInt(hashText(el.id), 36) >>> 0;
    const node = st.node = { id: el.id, mac: Uint8Array.from([0xd4, 0x36, 0x39, (h >>> 16) & 255, (h >>> 8) & 255, h & 252]), name: c.name, now: null, ble: (code, ...a) => {
      if (code === EV.seen && !st.link && c.props.role === 'connects') { const d = a[4]; for (let i = 0; d && i < d.length && d[i]; i += d[i] + 1) if (d[i + 1] === 9 && new TextDecoder().decode(d.subarray(i + 2, i + 1 + d[i])) === String(c.props.to)) { const to = a[1]; st.call = to; } }
      else if (code === EV.peerIn || code === EV.centralIn) { st.link = { no: a[0].u16, mine: code === EV.peerIn }; Air.scan(node, false); }
      else if (code === EV.peerOut || code === EV.centralOut) { st.link = null; this.show(el); }
      else if (code === EV.written) { const v = Air.att(node, a[1].u16)?.value; if (v) say(v); }
      else if (code === EV.notify || code === EV.indicate) say(a[2]);
    } };
    Air.join(node); node.b.on = true; node.b.atts = [{ h: 16, kind: 's', uuid: btUuid(0xffe0), end: 19, value: new Uint8Array(0) }, { h: 18, kind: 'c', uuid: btUuid(0xffe1), flags: 0x1e, value: new Uint8Array(0) }, { h: 19, kind: 'd', uuid: btUuid(0x2902), flags: 10, value: Uint8Array.from([0, 0]) }];
    this.show(el);
  },
  /** It can be found, or looks for the one it connects to. */
  show(el) {
    const { node } = el.st, n = new TextEncoder().encode(String(el.c.props.bt).slice(0, 20)); if (!node) return;
    if (el.c.props.role === 'connects') { Air.advertise(node, null); Air.scan(node, true); } else Air.advertise(node, Uint8Array.from([2, 1, 6, 3, 3, 0xe0, 0xff, n.length + 1, 9, ...n]), new Uint8Array(0), true);
  },
  stamp(el, S) { S.G(el.n[0], el.n[1], SUPPLY); S.G(el.n[2], el.n[0], 1e-3); S.G(el.n[3], el.n[0], 1e-6); },
  accept(el, S) {
    const st = el.st, i = (S.V(el.n[0]) - S.V(el.n[1])) * SUPPLY, on = powered(el, S, 0, 1); el.ti = [i, -i, 0, 0]; if (S.mode !== 'tran') return; st.now = S.t;
    const key = JSON.stringify([el.c.props.bt, el.c.props.role, el.c.props.to]); if (on !== st.on || (on && key !== st.key)) { st.on = on; st.key = key; Air.leave(el.id); st.link = null; st.node = null; if (on) this.wake(el); }
    if (!on) { st.in.length = 0; return; }
    if (st.call) { const to = st.call; st.call = null; if (!st.link) Air.connect(st.node, to); }
    // (what came in goes out once it pauses for as long as a few characters take, or is a packet's worth)
    if (st.in.length && (st.in.length >= 20 || S.t - st.last > 40 / +el.c.props.baud)) {
      const b = Uint8Array.from(st.in.splice(0, st.link ? 20 : st.in.length)); st.last = S.t;
      if (st.link) { if (st.link.mine) { const p = Air.link(st.node, st.link.no), a = p?.b.atts.find((q) => q.kind === 'c' && q.uuid.length === 2 && q.uuid[0] === 0xe1 && q.uuid[1] === 0xff); if (a) Air.write(st.node, st.link.no, a.h, b); } else Air.notify(st.node, st.link.no, 18, b, false); }
      else { const t = new TextDecoder().decode(b).trim(), r = t === 'AT' ? 'OK' : t === 'AT+NAME?' ? `OK+NAME:${el.c.props.bt}` : /^AT\+/.test(t) ? 'OK+Get:0' : ''; if (r) for (const x of new TextEncoder().encode(r)) Wires.send(el, 0, x); }
    }
  },
  scopes: [], measure: () => ({ v: 0, i: 0 }),
  readout: (el) => [['Bluetooth', !el.st?.on ? 'off' : el.st.link ? 'connected' : el.c.props.role === 'connects' ? 'searching' : 'waiting']],
});
