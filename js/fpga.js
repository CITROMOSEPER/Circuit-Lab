'use strict';
// The logic inside the FPGA board (its part is at the end; its code window is js/code.js's).
//
// Yosys (js/vendor/yosys) reads the Verilog and gives the design as cells and wires: adders, multiplexers,
// registers, memories, whole words at a time. packDesign() makes a small, plain-data program of that, which is kept
// in the part (props.prog); makeLogic() checks it and writes one JavaScript function that runs it: so many clock
// edges, until a wired pin changes. A file never holds code, only the design.
//
// Two values, as in the chip: what Verilog leaves undefined (x) is 0, and registers start as the design says, or at
// 0. Logic takes no time of its own; what goes from a pin through logic to a pin takes PIN_DELAY.

const FPGA_CLK = 12e6, PIN_DELAY = 1e-8;
const FPGA_IO = 32, FPGA_LEDS = 8, FPGA_BTNS = 2;
/* The pins a design can use, as numbers: IO0–IO31, LED0–LED7, BTN0, BTN1, CLK. */
const FPGA_PINS = [...range(FPGA_IO, (i) => 'IO' + i), ...range(FPGA_LEDS, (i) => 'LED' + i), ...range(FPGA_BTNS, (i) => 'BTN' + i), 'CLK'];
/* What a pin can be set to (its I/O standard, as Quartus calls it): the name in pins.pcf, the name shown, the voltage of a 1, the
   output's resistance (a lower voltage drives less), and where an input turns to 1 and back to 0: LVTTL at fixed
   voltages, LVCMOS around half of its own. The first is what a pin has when nothing is said. */
const IO_STD = [
  { id: 'LVCMOS33', name: '3.3-V LVCMOS', v: 3.3, r: 30 }, { id: 'LVTTL33', name: '3.3-V LVTTL', v: 3.3, r: 30, up: 1.5, down: 1.3 },
  { id: 'LVCMOS25', name: '2.5 V', v: 2.5, r: 40 }, { id: 'LVCMOS18', name: '1.8 V', v: 1.8, r: 60 },
];
const PIN_LED = FPGA_IO, PIN_BTN = PIN_LED + FPGA_LEDS, PIN_CLK = PIN_BTN + FPGA_BTNS;

/* ---------- from Yosys ----------
   A design: { v: 1, n: how many wires, cells: [[type, parameters, { port: bits }]], io: [[pin, out bits, on bits, in bit]], init, names }.
   Bits are run-length pairs [first, count, …]: wire numbers from 2 on; 0 and 1 (repeated) are constants. */

const packBits = (bits) => { const o = []; for (const q of bits) { const b = q === '1' ? 1 : typeof q === 'number' ? q : 0, k = o.length; if (k && (b < 2 ? o[k - 2] === b : o[k - 2] >= 2 && o[k - 2] + o[k - 1] === b)) o[k - 1]++; else o.push(b, 1); } return o; };
const bitsOf = (p) => { const o = []; for (let k = 0; k < p.length; k += 2) for (let j = 0; j < p[k + 1]; j++) o.push(p[k] < 2 ? p[k] : p[k] + j); return o; };
/** A parameter: Yosys writes them as binary text (or, when short, as numbers). */
const parNum = (v) => (typeof v === 'number' ? v : /^[01xz]+$/.test(v || '') ? parseInt(v.replace(/[xz]/g, '0').slice(-32), 2) : 0);
const parBits = (v, w) => (typeof v === 'number' ? (v >>> 0).toString(2) : String(v || '')).replace(/[^01]/g, '0').padStart(w, '0').slice(-w);

const TWO_IN = new Set(['$and', '$or', '$xor', '$xnor', '$add', '$sub', '$mul', '$div', '$mod', '$divfloor', '$modfloor', '$pow', '$shl', '$shr', '$sshl', '$sshr', '$shift', '$shiftx', '$lt', '$le', '$eq', '$ne', '$eqx', '$nex', '$ge', '$gt', '$logic_and', '$logic_or']);
const ONE_IN = new Set(['$not', '$pos', '$buf', '$neg', '$reduce_and', '$reduce_or', '$reduce_xor', '$reduce_xnor', '$reduce_bool', '$logic_not']);
const CHOOSE = new Set(['$mux', '$pmux', '$bmux', '$demux', '$bwmux']);
const REGS = new Set(['$dff', '$dffe', '$adff', '$adffe', '$sdff', '$sdffe', '$sdffce', '$aldff', '$aldffe', '$dffsr', '$dffsre', '$dlatch', '$adlatch', '$dlatchsr', '$sr']);

/** The program for the board: { design } or { error }. pins: what pins.pcf says (readPcf). notes: what to tell. probes: names of wires whose values can be asked for while it runs. */
function packDesign(json, pins, probes = []) {
  const mods = Object.entries(json.modules || {}), found = mods.find(([, m]) => parNum(m.attributes?.top)) || mods.find(([, m]) => !m.attributes?.blackbox);
  if (!found) return { error: 'There is no module in it.' };
  const top = found[1], notes = [], cells = [], init = [], tri = new Map(), driven = new Set();
  let n = 2;
  const see = (bits) => { for (const b of bits) if (typeof b === 'number' && b >= n) n = b + 1; return bits; };
  for (const [name, c] of Object.entries(top.cells || {})) {
    const p = c.parameters || {}, C = c.connections, q = {}, at = String(c.attributes?.src || '').split('|')[0].replace(/^(.*?):(\d+).*$/, '$1:$2');
    for (const k of Object.keys(C)) see(C[k]);
    if (c.type === '$tribuf') { C.Y.forEach((y, i) => tri.set(y, [C.A[i], C.EN[0]])); continue; }
    for (const k of Object.keys(C)) if (c.port_directions?.[k] === 'output') for (const b of C[k]) driven.add(b);
    if (TWO_IN.has(c.type) || ONE_IN.has(c.type) || CHOOSE.has(c.type)) {
      const s = (parNum(p.A_SIGNED) ? 1 : 0) + (parNum(p.B_SIGNED) ? 2 : 0);
      if (s) q.s = s;
      if (c.type === '$pos' || c.type === '$buf') c.type = '$pos';
    } else if (REGS.has(c.type)) {
      for (const k of ['CLK', 'EN', 'ARST', 'SRST', 'ALOAD', 'SET', 'CLR']) if (p[k + '_POLARITY'] !== undefined && !parNum(p[k + '_POLARITY'])) (q.neg ||= []).push(k);
      for (const k of ['ARST', 'SRST']) if (p[k + '_VALUE'] !== undefined) q[k] = parBits(p[k + '_VALUE'], C.Q.length);
    } else if (c.type === '$mem_v2') {
      const w = parNum(p.WIDTH), size = parNum(p.SIZE), rd = parNum(p.RD_PORTS), wr = parNum(p.WR_PORTS);
      Object.assign(q, { w, size, a: parNum(p.ABITS), off: parNum(p.OFFSET), rd, wr });
      if (wr && /0/.test(parBits(p.WR_CLK_ENABLE, wr))) return { error: `${at ? at + ': ' : ''}error: a memory is written without a clock` };
      if (rd && /1/.test(parBits(p.RD_CLK_ENABLE, rd))) return { error: 'A memory’s read port has a clock of its own.' };
      q.neg = parBits(p.WR_CLK_POLARITY, Math.max(1, wr)).split('').reverse().map((b) => (b === '0' ? 1 : 0));
      const all = String(p.INIT || ''); if (/1/.test(all)) { const b = all.replace(/[^01]/g, '0').padStart(w * size, '0'); q.init = range(size, (i) => { const e = b.length - i * w, h = b.slice(e - w, e).replace(/^0+/, ''); return h ? BigInt('0b' + h).toString(16) : ''; }).join(','); }
    } else return { error: `${at ? at + ': ' : ''}error: “${c.type}” can’t be used here (${name.replace(/^\\/, '').slice(0, 60)})` };
    cells.push([c.type, q, Object.fromEntries(Object.entries(C).filter(([k]) => !/^RD_(CLK|EN|ARST|SRST)$/.test(k)).map(([k, v]) => [k, packBits(v)]))]);
  }
  for (const w of Object.values(top.netnames || {})) {
    see(w.bits);
    const v = w.attributes?.init; if (v === undefined) continue;
    const b = parBits(v, w.bits.length); w.bits.forEach((q, i) => { if (typeof q === 'number' && b[b.length - 1 - i] === '1') init.push(q); });
  }
  // The ports, to pins: as pins.pcf says, else by their names (LED[3] is LED3).
  const io = [], ports = [], used = new Map(), pull = [], std = [], bothWays = new Set(Object.values(top.ports || {}).filter((p) => p.direction === 'inout').flatMap((p) => p.bits));
  for (const [name, p] of Object.entries(top.ports || {})) {
    see(p.bits);
    const low = p.offset || 0, wide = p.bits.length > 1 || p.offset !== undefined;
    p.bits.forEach((b, i) => {
      const idx = p.upto ? low + p.bits.length - 1 - i : low + i, port = wide ? `${name}[${idx}]` : name, set = pins.map.get(port) || (wide ? null : pins.map.get(name + '[0]')), own = name.toUpperCase() + (wide ? idx : ''), pin = set ? set.pin : FPGA_PINS.indexOf(own);
      ports.push([port, p.direction, pin]);
      if (pin < 0) { notes.push(`${port}: warning: this port has no pin (choose one under Pins)`); return; }
      if (used.has(pin)) { notes.push(`${port}: warning: ${FPGA_PINS[pin]} is taken by ${used.get(pin)}`); ports[ports.length - 1][2] = -1; return; }
      const out = p.direction === 'output' || (p.direction === 'inout' && (tri.has(b) || driven.has(b) || b === '0' || b === '1'));
      if (out && pin >= PIN_BTN) { notes.push(`${port}: warning: ${FPGA_PINS[pin]} can only be an input`); ports[ports.length - 1][2] = -1; return; }
      if (p.direction !== 'output' && pin >= PIN_LED && pin < PIN_BTN) { notes.push(`${port}: warning: ${FPGA_PINS[pin]} can only be an output`); ports[ports.length - 1][2] = -1; return; }
      used.set(pin, port);
      if (set?.pull) pull.push(pin);
      if (set?.std && pin < FPGA_IO) std.push([pin, set.std]);
      // (an output that only passes on what is on a two-way pin has no z of its own)
      const t = p.direction === 'output' && bothWays.has(b) ? undefined : tri.get(b), one = (q) => packBits([q])[0];
      // a pin the design reads: every input, and what is let go (z) by a pin that also puts out
      io.push([pin, !out ? 0 : t ? one(t[0]) : one(b), !out || b === 'z' ? 0 : t ? one(t[1]) : 1, typeof b === 'number' && (!out || t) ? b : 0]);
    });
  }
  const probe = probes.map((name) => [name, top.netnames?.[name] && packBits(top.netnames[name].bits)]).filter((p) => p[1]);
  return { design: { v: 1, n, cells, io, init, pull, std, ports, ...(probe.length ? { probe } : {}) }, notes };
}

/** pins.pcf (as for the iCE40 tools): lines of “set_io [-pullup yes] [-iostandard LVTTL33] port pin”. { map: port → { pin, pull, std }, notes } */
function readPcf(text, file = 'pins.pcf') {
  const map = new Map(), notes = [];
  String(text || '').split('\n').forEach((l, k) => {
    const w = l.replace(/#.*/, '').trim().split(/\s+/).filter(Boolean);
    if (!w.length) return;
    let pull = false, std = 0; const rest = [];
    for (let i = 1; i < w.length; i++) { if (w[i] === '-pullup') pull = /^(yes|1|true)$/i.test(w[++i] || ''); else if (w[i] === '-iostandard') { i++; std = IO_STD.findIndex((s) => s.id === String(w[i]).toUpperCase()); if (std < 0) { std = 0; notes.push(`${file}:${k + 1}: warning: not a standard of this chip: ${w[i]} (${IO_STD.map((s) => s.id).join(', ')})`); } } else if (/^-?-(nowarn|warn-no-port)$/.test(w[i])) continue; else if (w[i][0] === '-') i++; else rest.push(w[i]); }
    const pin = FPGA_PINS.indexOf(String(rest[1] || '').toUpperCase());
    if (w[0] === 'set_frequency') return;
    if (w[0] !== 'set_io' || rest.length !== 2) notes.push(`${file}:${k + 1}: warning: not understood: ${l.trim()}`);
    else if (pin < 0) notes.push(`${file}:${k + 1}: warning: the board has no pin “${rest[1]}”`);
    else map.set(rest[0], { pin, pull, std });
  });
  return { map, notes };
}

/* ---------- the design as a function ---------- */

const LIMITS = { cells: 60000, wires: 2e6, memory: 4e6, wide: 4096 };
/* What is done with whole numbers of any length: words wider than 32 bits where it is seldom needed. */
const bigOf = (a, w, signed) => { let v = 0n; for (let i = a.length - 1; i >= 0; i--) v = (v << 32n) | BigInt(a[i] >>> 0); return signed ? BigInt.asIntN(w, v) : v; };
const bigPut = (v, w, out) => { v = BigInt.asUintN(w, v); for (let i = 0; i < out.length; i++) { out[i] = Number(v & 0xffffffffn) | 0; v >>= 32n; } return out; };
function bigCell(type, a, aw, as, b, bw, bs, yw, out) {
  const signed = as && bs, x = bigOf(a, aw, type.includes('sh') ? as : signed), y = bigOf(b, bw, type === '$shift' || type === '$shiftx' ? bs : type.includes('sh') ? false : signed);
  let r = 0n;
  switch (type) {
    case '$mul': r = x * y; break;
    case '$div': r = y ? x / y : -1n; break;
    case '$mod': r = y ? x % y : x; break;
    case '$divfloor': if (y) { r = x / y; if (x % y && (x < 0n) !== (y < 0n)) r -= 1n; } else r = -1n; break;
    case '$modfloor': if (y) { r = x % y; if (r && (r < 0n) !== (y < 0n)) r += y; } else r = x; break;
    case '$pow': { let e = y < 0n ? 0n : y, m = x; r = 1n; if (y < 0n) r = x === 1n ? 1n : x === -1n ? (y & 1n ? -1n : 1n) : 0n; else while (e) { if (e & 1n) r = BigInt.asUintN(yw, r * m); m = BigInt.asUintN(yw, m * m); e >>= 1n; } break; }
    case '$shl': case '$sshl': r = y >= BigInt(yw) ? 0n : x << y; break;
    case '$sshr': if (as) { r = x >> (y > 99999n ? 99999n : y); break; } // falls through
    case '$shr': { const w = Math.max(aw, yw); r = y >= BigInt(w) ? 0n : BigInt.asUintN(w, x) >> y; break; }
    case '$shift': case '$shiftx': { const w = Math.max(aw, yw), u = BigInt.asUintN(w, type === '$shift' ? x : bigOf(a, aw, false)); r = y >= 0n ? (y >= BigInt(w) ? 0n : u >> y) : -y >= BigInt(yw) ? 0n : u << -y; break; }
  }
  return bigPut(r, yw, out);
}

/** A design (props.prog) made ready to run, or null when it isn't one. */
function makeLogic(prog) {
  let d;
  try { d = JSON.parse(prog); } catch { return null; }
  const int = (v, max) => Number.isInteger(v) && v >= 0 && v <= max, vec = (p) => { if (!Array.isArray(p) || p.length % 2) throw 0; let w = 0; for (let i = 0; i < p.length; i += 2) { if (!int(p[i], d.n) || !int(p[i + 1], LIMITS.wide * 64) || (p[i] > 1 && p[i] + p[i + 1] > d.n)) throw 0; w += p[i + 1]; if (w > LIMITS.wide * 64) throw 0; } return bitsOf(p); };
  try {
    if (d?.v !== 1 || !int(d.n, LIMITS.wires) || !Array.isArray(d.cells) || d.cells.length > LIMITS.cells || !Array.isArray(d.io) || d.io.length > FPGA_PINS.length || !Array.isArray(d.init)) return null;
    const cells = d.cells.map(([type, q, C]) => {
      if (!(TWO_IN.has(type) || ONE_IN.has(type) || CHOOSE.has(type) || REGS.has(type) || type === '$mem_v2') || !q || typeof q !== 'object') throw 0;
      const c = {}; for (const k of ['A', 'B', 'S', 'Y', 'D', 'Q', 'CLK', 'EN', 'ARST', 'SRST', 'ALOAD', 'AD', 'SET', 'CLR', 'RD_ADDR', 'RD_DATA', 'WR_CLK', 'WR_EN', 'WR_ADDR', 'WR_DATA']) c[k] = C[k] ? vec(C[k]) : null;
      return { type, q, ...c };
    });
    const pins = new Set();
    for (const p of d.io) { if (!Array.isArray(p) || p.length !== 4 || !int(p[0], PIN_CLK) || pins.has(p[0]) || ![1, 2, 3].every((k) => int(p[k], d.n))) return null; pins.add(p[0]); }
    return writeLogic(cells, d.io, new Set(d.init), (Array.isArray(d.pull) ? d.pull : []).filter((p) => int(p, FPGA_IO - 1)),
      (Array.isArray(d.std) ? d.std : []).filter((p) => Array.isArray(p) && int(p[0], FPGA_IO - 1) && int(p[1], IO_STD.length - 1)),
      (Array.isArray(d.probe) ? d.probe : []).slice(0, 5000).map((p) => [String(p[0]), vec(p[1])]));
  } catch { return null; }
}

function writeLogic(cells, io, init, pull, std, probes = []) {
  const at = new Map();                       // a wire → [the variable that has it, which bit of it]
  const state = [], mems = [], src = [];      // state: variables kept between calls, with what they start as
  let names = 0;
  const limbs = (w) => Math.ceil(w / 32), hex = (v) => ((v | 0) < 0 ? `(${v | 0})` : String(v | 0)), mask = (n) => (n >= 32 ? -1 : (1 << n) - 1);
  /** Variables for a word: [names]. keep: it has a state, starting from init. */
  const word = (bits, keep, start) => {
    const id = 'v' + names++, vs = range(limbs(bits.length), (l) => `${id}_${l}`);
    bits.forEach((b, i) => { if (b > 1) at.set(b, [vs[i >> 5], i & 31]); });
    if (keep) vs.forEach((v, l) => { let x = 0; for (let i = 0; i < 32 && l * 32 + i < bits.length; i++) if (start ? start(l * 32 + i) : init.has(bits[l * 32 + i])) x |= 1 << i; state.push([v, x]); });
    return vs;
  };
  /** Bits lo … lo + n - 1 of a word, as a number (zeros above). */
  const get = (bits, lo = 0, n = 32) => {
    const end = Math.min(bits.length, lo + n), parts = []; let fixed = 0;
    for (let i = lo; i < end;) {
      const b = bits[i], w = b > 1 ? at.get(b) : null;
      if (!w) { if (b === 1) fixed |= 1 << (i - lo); i++; continue; }
      let j = i + 1; while (j < end) { const q = bits[j] > 1 ? at.get(bits[j]) : null; if (!q || q[0] !== w[0] || q[1] !== w[1] + j - i) break; j++; }
      const len = j - i, sh = w[1] - (i - lo), m = mask(len);
      let e = w[0];
      if (sh > 0) e = `${e}>>>${sh}`; else if (sh < 0) e = `${e}<<${-sh}`;
      if (len < 32) e = `(${e})&${hex(m << (i - lo))}`;
      parts.push(`(${e})`); i = j;
    }
    if (fixed || !parts.length) parts.push(hex(fixed));
    return parts.length > 1 ? `(${parts.join('|')})` : parts[0];
  };
  /** The l-th 32 bits of a word stretched to w bits (with its sign, or zeros). */
  const wide = (bits, l, w, signed) => {
    const lo = l * 32, n = Math.min(32, w - lo), have = bits.length - lo;
    if (!signed || have >= n || !bits.length) return get(bits, lo, n);
    const sign = `(-${get(bits, bits.length - 1, 1)}|0)`;
    let e = have <= 0 ? sign : `(${get(bits, lo, have)}|(${sign}<<${have}))`;
    if (n < 32) e = `(${e}&${hex(mask(n))})`;
    return e;
  };
  const cut = (e, w, l) => { const n = w - l * 32; return n < 32 ? `(${e})&${hex(mask(n))}` : `(${e})|0`; };
  const any = (bits) => range(limbs(bits.length), (l) => get(bits, l * 32)).join('|') || '0';
  const bit = (bits, neg) => (neg ? `(${get(bits, 0, 1)}^1)` : get(bits, 0, 1));

  /* ---- what holds a value between edges ---- */
  const inputs = [], regs = [], memories = [], comb = [];
  const clkPin = io.find((p) => p[0] === PIN_CLK), CLK = clkPin && clkPin[3] > 1 ? clkPin[3] : -1;
  for (const [pin, , , b] of io) if (b > 1 && !at.has(b)) at.set(b, pin === PIN_CLK ? ['ck', 0] : pin < FPGA_IO ? ['I', pin] : ['B', pin - PIN_BTN]);
  for (const c of cells) {
    if (REGS.has(c.type)) { if (!c.Q) throw 0; c.q_ = word(c.Q, true); regs.push(c); }
    else if (c.type === '$mem_v2') {
      const { w, size, a, rd, wr } = c.q, off = c.q.off || 0;
      if (![w, size, a].every((v) => Number.isInteger(v) && v > 0) || ![off, rd, wr].every((v) => Number.isInteger(v) && v >= 0) || w > LIMITS.wide || a > 32 || limbs(w) * size > LIMITS.memory || (c.RD_ADDR || []).length < a * rd || (c.RD_DATA || []).length < w * rd || (c.WR_ADDR || []).length < a * wr || (c.WR_DATA || []).length < w * wr || (c.WR_EN || []).length < w * wr || (c.WR_CLK || []).length < wr) throw 0;
      const n = limbs(w), data = new Int32Array(size * n);
      if (typeof c.q.init === 'string') c.q.init.split(',').slice(0, size).forEach((h, i) => { if (/^[\da-f]+$/.test(h)) bigPut(BigInt('0x' + h), w, data.subarray(i * n, i * n + n)); });
      c.m = mems.length; c.n = n; c.off = off; mems.push(data); memories.push(c);
      for (let k = 0; k < rd; k++) comb.push({ type: 'read', mem: c, A: c.RD_ADDR.slice(k * a, (k + 1) * a), Y: c.RD_DATA.slice(k * w, (k + 1) * w) });
    } else { if (!c.Y || (!c.A && c.type !== '$bwmux')) throw 0; if (TWO_IN.has(c.type) && !c.B) throw 0; comb.push(c); }
  }

  /* ---- the logic, in an order in which each cell comes after those it reads ---- */
  const from = new Map(), order = [], loops = [];
  comb.forEach((c) => { for (const b of c.Y) if (b > 1) from.set(b, c); });
  const mark = new Map();
  for (const first of comb) {
    if (mark.get(first)) continue;
    const stack = [[first, null]];
    mark.set(first, 1);
    while (stack.length) {
      const s = stack[stack.length - 1], c = s[0];
      s[1] ||= [...new Set([...(c.A || []), ...(c.B || []), ...(c.S || [])].filter((b) => b > 1).map((b) => from.get(b)).filter(Boolean))];
      const next = s[1].pop();
      if (!next) { mark.set(c, 2); order.push(c); stack.pop(); continue; }
      if (mark.get(next) === 2) continue;
      if (mark.get(next) === 1) { if (!next.loop) { next.loop = true; loops.push(next); } continue; }      // (it feeds itself: from what it was, until it settles)
      mark.set(next, 1); stack.push([next, null]);
    }
  }
  for (const c of order) c.y_ = word(c.Y, !!c.loop, () => false);
  let big = 0;
  const cellCode = (c) => {
    const { type, A, B, S, Y } = c, yw = Y.length, n = limbs(yw), y = c.y_, o = [], sA = !!(c.q?.s & 1), sB = !!(c.q?.s & 2), signed = sA && (sB || !B);
    const set = (l, e) => o.push(`${y[l]}=${e};`), flag = (e) => { set(0, `(${e})?1:0`); for (let l = 1; l < n; l++) set(l, '0'); };
    const both = (f) => { for (let l = 0; l < n; l++) set(l, cut(f(wide(A, l, yw, signed), wide(B, l, yw, signed)), yw, l)); };
    const throughBig = () => { const k = big++, la = limbs(A.length), lb = limbs(B.length); o.push(`{const a=T[${k}][0],b=T[${k}][1],y=T[${k}][2];${range(la, (l) => `a[${l}]=${get(A, l * 32)};`).join('')}${range(lb, (l) => `b[${l}]=${get(B, l * 32)};`).join('')}big(${JSON.stringify(type)},a,${A.length},${sA},b,${B.length},${sB},${yw},y);${range(n, (l) => `${y[l]}=y[${l}];`).join('')}}`); temps.push([new Int32Array(la), new Int32Array(lb), new Int32Array(n)]); };
    /** a < b (both w bits): from the highest word down. */
    const less = (a, b, w, orEqual) => {
      const m = limbs(w); let e = orEqual ? '1' : '0';
      for (let l = 0; l < m; l++) {
        const u = wide(a, l, w, signed), v = wide(b, l, w, signed), topOne = l === m - 1, k = topOne && signed ? 32 - (w - l * 32) : 0, cmp = topOne && signed ? [`(${u}<<${k})`, `(${v}<<${k})`] : [`(${u}>>>0)`, `(${v}>>>0)`];
        e = m === 1 ? `${cmp[0]}${orEqual ? '<=' : '<'}${cmp[1]}` : `(${cmp[0]}<${cmp[1]}||(${cmp[0]}===${cmp[1]}&&(${e})))`;
      }
      return e;
    };
    switch (type) {
      case 'read': {
        const m = c.mem, a = get(A), k = m.off ? `((${a}>>>0)-${m.off})` : `(${a}>>>0)`;
        if (n === 1) set(0, `M${m.m}[${k}]|0`); else { o.push(`t=${k}*${m.n};`); for (let l = 0; l < n; l++) set(l, `M${m.m}[t+${l}]|0`); }
        break;
      }
      case '$and': both((a, b) => `${a}&${b}`); break;
      case '$or': both((a, b) => `${a}|${b}`); break;
      case '$xor': both((a, b) => `${a}^${b}`); break;
      case '$xnor': both((a, b) => `~(${a}^${b})`); break;
      case '$not': for (let l = 0; l < n; l++) set(l, cut(`~${wide(A, l, yw, sA)}`, yw, l)); break;
      case '$pos': for (let l = 0; l < n; l++) set(l, wide(A, l, yw, sA)); break;
      case '$neg': case '$add': case '$sub': {
        const minus = type !== '$add', a = (l) => (type === '$neg' ? '0' : wide(A, l, yw, signed)), b = (l) => wide(type === '$neg' ? A : B, l, yw, type === '$neg' ? sA : signed);
        if (n === 1) { set(0, cut(`${a(0)}${minus ? '-' : '+'}${b(0)}`, yw, 0)); break; }
        o.push(minus ? 't=1;' : 't=0;');
        for (let l = 0; l < n; l++) o.push(`t+=(${a(l)}>>>0)+(${minus ? '~' : ''}${b(l)}>>>0);`, `${y[l]}=${cut('t', yw, l)};`, l < n - 1 ? 't=t>=4294967296?1:0;' : '');
        break;
      }
      case '$mul': if (n === 1) set(0, cut(`Math.imul(${wide(A, 0, yw, signed)},${wide(B, 0, yw, signed)})`, yw, 0)); else throughBig(); break;
      case '$div': case '$mod': {
        if (Math.max(A.length, B.length) > 31 || n > 1) { throughBig(); break; }
        const a = signed ? `${wide(A, 0, 32, true)}` : get(A), b = signed ? `${wide(B, 0, 32, true)}` : get(B);
        o.push(`t=${b};`); set(0, cut(type === '$div' ? `t?${a}/t:-1` : `t?${a}%t:${a}`, yw, 0)); break;
      }
      case '$divfloor': case '$modfloor': case '$pow': throughBig(); break;
      case '$shl': case '$sshl': case '$shr': case '$sshr': {
        const right = type.endsWith('shr'), w = right ? Math.max(A.length, yw) : yw;
        if (w > 32) { throughBig(); break; }
        const over = B.length > 5 ? `(${any(B.slice(5))})` : '', by = get(B, 0, 5), arith = type === '$sshr' && sA;
        const a = arith ? wide(A, 0, 32, true) : wide(A, 0, w, sA);
        set(0, cut(arith ? (over ? `${a}>>(${over}?31:${by})` : `${a}>>${by}`) : `${over ? `${over}?0:` : ''}${a}${right ? '>>>' : '<<'}${by}`, yw, 0)); break;
      }
      case '$shift': case '$shiftx':
        // a bit or a few out of a word (a[k], a[k +: 4]): most often this
        if (!sB && yw <= 32 && A.length <= 32) set(0, cut(`${B.length > 5 ? `(${any(B.slice(5))})?0:` : ''}${wide(A, 0, Math.max(A.length, yw), type === '$shift' && sA)}>>>${get(B, 0, 5)}`, yw, 0));
        else if (!sB && yw === 1 && B.length <= 30) { const m = limbs(A.length); o.push(`t=${get(B)};`); set(0, `(t<${A.length}?(${range(m, (l) => (l < m - 1 ? `(t>>>5)===${l}?${get(A, l * 32)}:` : get(A, l * 32))).join('')})>>>(t&31):0)&1`); } else throughBig();
        break;
      case '$eq': case '$eqx': case '$ne': case '$nex': { const w = Math.max(A.length, B.length), e = range(limbs(w), (l) => `(${wide(A, l, w, signed)}^${wide(B, l, w, signed)})`).join('|'); flag(type === '$eq' || type === '$eqx' ? `(${e})===0` : e); break; }
      case '$lt': flag(less(A, B, Math.max(A.length, B.length), false)); break;
      case '$le': flag(less(A, B, Math.max(A.length, B.length), true)); break;
      case '$gt': flag(less(B, A, Math.max(A.length, B.length), false)); break;
      case '$ge': flag(less(B, A, Math.max(A.length, B.length), true)); break;
      case '$reduce_or': case '$reduce_bool': flag(any(A)); break;
      case '$logic_not': flag(`!(${any(A)})`); break;
      case '$logic_and': flag(`(${any(A)})&&(${any(B)})`); break;
      case '$logic_or': flag(`(${any(A)})||(${any(B)})`); break;
      case '$reduce_and': flag(range(limbs(A.length), (l) => `${get(A, l * 32)}===${hex(mask(A.length - l * 32))}`).join('&&')); break;
      case '$reduce_xor': case '$reduce_xnor':
        o.push(`t=${range(limbs(A.length), (l) => get(A, l * 32)).join('^')};t^=t>>>16;t^=t>>>8;t^=t>>>4;t^=t>>>2;t^=t>>>1;`);
        set(0, `(t&1)${type === '$reduce_xnor' ? '^1' : ''}`); for (let l = 1; l < n; l++) set(l, '0');
        break;
      case '$mux': { if (!B || !S) throw 0; o.push(`t=${bit(S)};`); for (let l = 0; l < n; l++) set(l, `t?${get(B, l * 32)}:${get(A, l * 32)}`); break; }
      case '$pmux': { if (!B || !S || B.length < S.length * yw) throw 0; o.push(S.map((s, k) => `if(${bit([s])}){${range(n, (l) => `${y[l]}=${get(B.slice(k * yw, (k + 1) * yw), l * 32)};`).join('')}}else `).join('') + `{${range(n, (l) => `${y[l]}=${get(A, l * 32)};`).join('')}}`); break; }
      case '$bmux': { if (!S || S.length > 12) throw 0; o.push(`switch(${get(S)}){${range(1 << S.length, (k) => `case ${k}:${range(n, (l) => `${y[l]}=${get(A.slice(k * yw, (k + 1) * yw), l * 32)};`).join('')}break;`).join('')}}`); break; }
      case '$demux': { if (!S || S.length > 12) throw 0; const w = A.length; for (let l = 0; l < n; l++) { const ks = [...new Set(range(Math.min(32, yw - l * 32), (i) => Math.floor((l * 32 + i) / w)))]; set(l, ks.map((k) => { const lo = k * w - l * 32; return `(${get(S)}===${k}?${lo >= 0 ? `${get(A, 0, 32 - lo)}<<${lo}` : get(A, -lo, 32)}:0)`; }).join('|')); } break; }
      case '$bwmux': { if (!A || !B || !S) throw 0; for (let l = 0; l < n; l++) set(l, `(${get(A, l * 32)}&~${get(S, l * 32)})|(${get(B, l * 32)}&${get(S, l * 32)})`); break; }
      default: throw 0;
    }
    return o.join('');
  };
  const temps = [];
  const logic = order.map((c) => (c.loop ? `${c.y_.map((v) => `const o${v}=${v};`).join('')}${cellCode(c)}if(${c.y_.map((v) => `${v}!==o${v}`).join('||')})ch=1;` : cellCode(c))).map((s) => (s.startsWith('const') ? `{${s}}` : s)).join('\n');

  /* ---- registers: on the board's clock, on other clocks, or as long as a level lasts ---- */
  const low = (c, k) => Array.isArray(c.q.neg) && c.q.neg.includes(k);
  const one = (c, k) => bit(c[k], low(c, k)), constant = (s, l) => { let v = 0; const w = s.length; for (let i = 0; i < 32 && l * 32 + i < w; i++) if (s[w - 1 - l * 32 - i] === '1') v |= 1 << i; return hex(v); };
  const chk = (c, k) => { if (typeof c.q[k] !== 'string' || !/^[01]+$/.test(c.q[k]) || c.q[k].length !== c.Q.length) throw 0; return c.q[k]; };
  const setOf = (c, l) => (low(c, 'SET') ? `(~${get(c.SET, l * 32)})` : get(c.SET, l * 32)), clrOf = (c, l) => (low(c, 'CLR') ? `(~${get(c.CLR, l * 32)})` : get(c.CLR, l * 32));
  /** What a register takes at its clock's edge, word l. */
  const next = (c, l) => {
    const q = c.q_[l]; let e = get(c.D, l * 32);
    if (c.type === '$sdffce') e = `(${one(c, 'SRST')}?${constant(chk(c, 'SRST'), l)}:${e})`;
    if (c.EN) e = `(${one(c, 'EN')}?${e}:${q})`;
    if (c.SRST && c.type !== '$sdffce') e = `(${one(c, 'SRST')}?${constant(chk(c, 'SRST'), l)}:${e})`;
    // (a reset let go at this very edge still counts: it was there before it)
    if (c.ARST) e = `(${one(c, 'ARST')}?${constant(chk(c, 'ARST'), l)}:${e})`;
    if (c.ALOAD) e = `(${one(c, 'ALOAD')}?${get(c.AD, l * 32)}:${e})`;
    if (c.SET && c.CLR) e = cut(`((${e})|${setOf(c, l)})&~${clrOf(c, l)}`, c.Q.length, l);
    return e;
  };
  const groups = new Map();       // clock (wire and edge) → what happens at it
  const grp = (b, neg) => { const k = `${b}:${neg ? 1 : 0}`; if (!groups.has(k)) groups.set(k, { b, neg: !!neg, regs: [], writes: [] }); return groups.get(k); };
  const levels = [];
  for (const c of regs) {
    if (!c.D && c.type !== '$sr') throw 0;
    if (c.D && c.D.length < c.Q.length) throw 0;
    if (c.CLK) grp(c.CLK[0], low(c, 'CLK')).regs.push(c);
    // while a level lasts: resets, loads, latches
    const n = c.q_.length, put = (cond, f) => levels.push(`if(${cond}){${range(n, (l) => `t=${f(l)};if(t!==${c.q_[l]}){${c.q_[l]}=t;ch=1;}`).join('')}}`);
    const setClr = () => { for (let l = 0; l < n; l++) levels.push(`t=${cut(`(${c.q_[l]}|${setOf(c, l)})&~${clrOf(c, l)}`, c.Q.length, l)};if(t!==${c.q_[l]}){${c.q_[l]}=t;ch=1;}`); };
    if (c.type === '$dlatch' || c.type === '$dlatchsr') put(one(c, 'EN'), (l) => get(c.D, l * 32));
    if (c.type === '$adlatch') { put(`${one(c, 'EN')}&&!${one(c, 'ARST')}`, (l) => get(c.D, l * 32)); }
    if (c.ARST) { chk(c, 'ARST'); put(one(c, 'ARST'), (l) => constant(c.q.ARST, l)); }
    if (c.ALOAD) put(one(c, 'ALOAD'), (l) => get(c.AD, l * 32));
    if (c.SET && c.CLR) setClr();
  }
  for (const c of memories) for (let k = 0; k < c.q.wr; k++) grp(c.WR_CLK[k], Array.isArray(c.q.neg) && c.q.neg[k]).writes.push([c, k]);
  const temp = [], tmp = () => { const x = 'x' + temp.length; temp.push(x); return x; };
  /** All that happens at one edge: [what is read, what is then written]. */
  const edge = (g) => {
    const read = [], write = [];
    for (const c of g.regs) c.q_.forEach((v, l) => { const x = tmp(); read.push(`${x}=${next(c, l)};`); write.push(`${v}=${x};`); });
    for (const [c, k] of g.writes) {
      const { w, a, size } = c.q, en = c.WR_EN.slice(k * w, (k + 1) * w), x = tmp(); temp.push(x + 'e', x + 'a', ...range(c.n, (l) => [`${x}d${l}`, `${x}m${l}`]).flat());
      read.push(`${x}e=${any(en)};${x}a=(${get(c.WR_ADDR.slice(k * a, (k + 1) * a))}>>>0)-${c.off};`);
      for (let l = 0; l < c.n; l++) read.push(`${x}d${l}=${get(c.WR_DATA.slice(k * w, (k + 1) * w), l * 32)};${x}m${l}=${get(en, l * 32)};`);
      write.push(`if(${x}e&&${x}a>=0&&${x}a<${size}){${range(c.n, (l) => `M${c.m}[${x}a*${c.n}+${l}]=(M${c.m}[${x}a*${c.n}+${l}]&~${x}m${l})|(${x}d${l}&${x}m${l});`).join('')}}`);
    }
    return [read.join(''), write.join('')];
  };
  const rise = groups.get(`${CLK}:0`), fall = groups.get(`${CLK}:1`), others = [...groups.values()].filter((g) => g.b !== CLK && g.b > 1);
  others.forEach((g, k) => { g.was = `w${k}`; state.push([g.was, 1]); });
  // (first all edges are found and what they take is read; a clock made by a register has its edge once that has changed)
  const does = others.map((g) => edge(g));
  const asked = !others.length ? '' : `if(!ch){${others.map((g) => `const ${g.was}n=${bit([g.b], g.neg)},${g.was}e=${g.was}n&&!${g.was};${g.was}=${g.was}n;`).join('')}${others.map((g, k) => `if(${g.was}e){${does[k][0]}ch=1;}`).join('')}${others.map((g, k) => `if(${g.was}e){${does[k][1]}}`).join('')}}`;
  const settles = !!(loops.length || levels.length || others.length);
  const clockRead = (() => { const all = [...comb.flatMap((c) => [...(c.A || []), ...(c.B || []), ...(c.S || [])]), ...regs.flatMap((c) => [c.D, c.EN, c.ARST, c.SRST, c.ALOAD, c.AD, c.SET, c.CLR].flatMap((v) => v || [])), ...others.map((g) => g.b), ...memories.flatMap((c) => [...(c.WR_EN || []), ...(c.WR_ADDR || []), ...(c.WR_DATA || [])]), ...io.filter((p) => p[0] !== PIN_CLK).flatMap((p) => [p[1], p[2]])]; return CLK > 1 && all.includes(CLK); })();
  const both = !!fall || clockRead, clocked = !!(rise || fall || clockRead);

  /* ---- the pins ---- */
  const out = { O: [], E: [], L: [] };
  for (const [pin, a, en] of io) {
    if (pin >= PIN_BTN || (!a && !en)) continue;
    const led = pin >= PIN_LED, to = led ? pin - PIN_LED : pin;
    if (led) out.L.push([to, a, en]); else { out.O.push([to, a]); out.E.push([to, en]); }
  }
  const pinWord = (list) => { const bits = new Array(32).fill(0); for (const [i, b] of list) bits[i] = b; return get(bits); };
  const oExpr = pinWord(out.O), eExpr = pinWord(out.E), lExpr = pinWord(out.L), lOn = out.L.every((q) => q[2] === 1) ? '' : `&${pinWord(out.L.map((q) => [q[0], q[2]]))}`;

  state.push(['ck', 0]);
  const nets = [...new Set(order.filter((c) => !c.loop).flatMap((c) => c.y_))], M = mems.map((_, k) => `M${k}`);
  /* run(S, M, T, big, n, I, B, W): n more edges of the board's clock (half periods), with the pins at I and the
     buttons at B; it stops after one that changes a pin of W. Returns how many are left. S ends with [O, E, L, stuck]. */
  const up = rise ? edge(rise).join('') : '', down = fall ? edge(fall).join('') : '';
  const body = `let ${state.map(([v], i) => `${v}=S[${i}]`).join(',')},t=0,ch=0;
${nets.length + temp.length ? `let ${[...nets, ...temp].map((v) => v + '=0').join(',')};` : ''}
${M.length ? `const ${M.map((m, k) => `${m}=MM[${k}]`).join(',')};` : ''}
let o=0,e=0;const o0=S[${state.length}],e0=S[${state.length + 1}];let stuck=0;
for(;;){
${settles ? 'for(let it=0;;it++){ch=0;' : ''}
${logic}
${levels.join('\n')}
${asked}
${settles ? 'if(!ch)break;if(it>300){stuck=1;break;}}' : ''}
e=${eExpr};o=(${oExpr})&e;
if(((o^o0)|(e^e0))&W)break;
if(n<${both ? 1 : 2})break;
${both ? `n--;if(ck){${down}ck=0;}else{${up}ck=1;}` : `n-=2;${up}`}
}
${state.map(([v], i) => `S[${i}]=${v};`).join('')}S[${state.length}]=o;S[${state.length + 1}]=e;S[${state.length + 2}]=(${lExpr})${lOn};S[${state.length + 3}]=stuck;
return n;`;
  // (what is on some of its wires now, for its schematic: 32 bits a word, each wire from where probe says)
  const probe = new Map(), shows = []; for (const [name, bits] of probes) { probe.set(name, [shows.length, bits.length]); for (let l = 0; l < limbs(bits.length); l++) shows.push(get(bits, l * 32)); }
  let looker = null;
  const look = `let ${state.map(([v], i) => `${v}=S[${i}]`).join(',')},t=0,ch=0;
${nets.length ? `let ${nets.map((v) => v + '=0').join(',')};` : ''}
${M.length ? `const ${M.map((m, k) => `${m}=MM[${k}]`).join(',')};` : ''}
${logic}
${shows.map((e, i) => `R[${i}]=${e};`).join('')}return R;`;
  const run = new Function('S', 'MM', 'T', 'big', 'n', 'I', 'B', 'W', '"use strict";' + body);
  return {
    clocked, both, pull, std: std.reduce((a, [p, s]) => { a[p] = s; return a; }, new Uint8Array(FPGA_IO)), loops: loops.length, out: state.length, words: body.length,
    /** A fresh start: { S, M }, as the chip has it when it has just been set up. */
    fresh: () => ({ S: Int32Array.from([...state.map((s) => s[1]), 0, 0, 0, 0]), M: mems.map((m) => m.slice()) }),
    probe: probe.size ? probe : null,
    look: (s, I, B) => { looker ||= new Function('S', 'MM', 'T', 'big', 'I', 'B', 'R', '"use strict";' + look); return looker(s.S, s.M, temps, bigCell, I, B, s.R ||= new Int32Array(shows.length)); },
    run: (s, n, I, B, W) => run(s.S, s.M, temps, bigCell, n, I, B, W),
  };
}

/* ---------- the board ----------
   Its pins: an output is 0 V or the voltage of its standard (IO_STD), an input switches where that says, and a pull-up is as the
   chip's own (100 kΩ). As a processor does (js/mcu.js), it runs ahead of the circuit, at most to the end of the time
   step, and stops at the clock edge that changes a wired pin. */
const R_IOPULL = 100e3, IO_IMAX = 0.025;
const FPGA_SIDE = [...['5V', 'GND'].map((n, i) => [n, 'l', i - 9]), ...range(16, (i) => ['IO' + i, 'l', i - 7]), ...['3V3', 'GND'].map((n, i) => [n, 'r', i - 9]), ...range(16, (i) => ['IO' + (16 + i), 'r', i - 7])];
const btnAt = (k) => [-1.8 + 3.6 * k, 7.6], ledAt = (k) => [-3.15 + 0.9 * k, -4.6];

def('fpga', {
  name: 'FPGA Board', cat: 'Microcontrollers', prefix: 'F', board: true, lang: 'verilog', fabric: true,
  terms: FPGA_SIDE.map(([, s, y]) => [s === 'l' ? -7 : 7, y]), termNames: FPGA_SIDE.map((p) => p[0]), box: [-7, -10.6, 7, 9], labelOff: [0, -11],
  desc: 'A Lattice iCE40 HX1K with a 12 MHz clock, eight lights and two buttons, powered by its USB plug. Double-tap it to write its logic in Verilog; its GND is the circuit’s ground.',
  joins: () => [[1, 19]], earth: [1, 19],
  props: [{ key: 'files', hidden: true, label: 'files' }, { key: 'prog', hidden: true, label: 'prog', type: 'text' }, { key: 'progOf', hidden: true, label: 'progOf', type: 'text' }],
  label: () => '',
  io: range(FPGA_IO, (i) => (i < 16 ? 2 + i : 4 + i)),
  grabs: (c, p) => [0, 1].some((k) => Math.hypot(p[0] - btnAt(k)[0], p[1] - btnAt(k)[1]) < 1),
  interact(c, phase, pos) {                              // (its two buttons)
    if (phase === 'down') { const k = range(FPGA_BTNS, (i) => i).find((i) => Math.hypot(pos[0] - btnAt(i)[0], pos[1] - btnAt(i)[1]) < 1); if (k === undefined) return false; c._btn = c._tap = 1 << k; return true; }
    if (phase === 'up' && c._btn) { c._btn = 0; return true; }
    return false;
  },
  draw(g, c, el) {
    const f = g.fg, st = el?.st, on = !!st?.O;
    g.roundRect(-6, -10, 12, 19, 0.4, f, g.bg); g.roundRect(-1.2, -10.6, 2.4, 2, 0.2, f, g.bg);
    FPGA_SIDE.forEach(([n, s, y], k) => {
      const l = s === 'l';
      g.line(l ? -7 : 7, y, l ? -6 : 6, y, g.tc(k)); g.circle(l ? -5.65 : 5.65, y, 0.17, f, g.bg);
      g.text(n === '3V3' ? '3.3V' : n.replace('IO', ''), l ? -5.2 : 5.2, y, { size: 0.6, align: l ? 'left' : 'right', color: f, rotate: true });
    });
    g.text('FPGA', 0, -7, { size: 1.2, weight: 700, color: g.muted, rotate: true });
    // the chip
    g.roundRect(-2.6, -2.2, 5.2, 5.2, 0.25, f, g.bg); g.circle(-2, -1.6, 0.2, f, g.bg);
    for (let k = 0; k < 8; k++) { const p = -1.75 + 0.62 * k; for (const [x1, y1, x2, y2] of [[p, -2.7, p, -2.2], [p, 3, p, 3.5]]) g.line(x1, y1, x2, y2, f); g.line(-3.1, p + 0.4, -2.6, p + 0.4, f); g.line(2.6, p + 0.4, 3.1, p + 0.4, f); }
    g.text('iCE40', 0, 0, { size: 0.75, weight: 600, color: f, rotate: true }); g.text('HX1K', 0, 1, { size: 0.55, color: g.muted, rotate: true });
    // LED7 at the left, as the bits of a number are written
    for (let k = 0; k < FPGA_LEDS; k++) { const [x, y] = ledAt(FPGA_LEDS - 1 - k), b = on ? st.glow[k] : 0; if (b > 0.02) g.glow(x, y, 0.9, '255,70,60', 0.35 + 0.65 * Math.sqrt(b)); g.roundRect(x - 0.27, y - 0.27, 0.54, 0.54, 0.1, f, b > 0.02 ? `rgba(255,70,60,${0.25 + 0.75 * Math.sqrt(b)})` : g.bg); g.text(String(k), x, y - 0.75, { size: 0.42, color: g.muted, rotate: true }); }
    for (let k = 0; k < FPGA_BTNS; k++) { const [x, y] = btnAt(k); g.roundRect(x - 0.75, y - 0.75, 1.5, 1.5, 0.2, f, g.bg); g.circle(x, y, 0.42, f, c._btn & (1 << k) ? g.on : g.bg); g.text('BTN' + k, x, y - 1.2, { size: 0.45, color: g.muted, rotate: true }); }
    if (!c.props.prog) g.text('no design', 0, 4.7, { size: 0.6, color: g.muted, rotate: true });
  },
  paths: () => FPGA_SIDE.map(([, s, y], k) => ({ pts: [[s === 'l' ? -7 : 7, y], [s === 'l' ? -6 : 6, y]], k })),
  mayRest: (k) => FPGA_SIDE[k][0].startsWith('IO'),
  loneV(el, k) { const st = el.st, i = this.io.indexOf(k); if (i < 0) return 3.3; const v = IO_STD[st.std[i]].v; return (st.E[0] >>> i) & 1 ? ((st.O[0] >>> i) & 1 ? v : 0) : (st.pull >>> i) & 1 ? v : Math.min(v, st.drift ??= 1.2); },
  init(el) { Object.assign(el.st, { O: new Int32Array(1), E: new Int32Array(1), glow: new Float64Array(FPGA_LEDS), std: new Uint8Array(FPGA_IO), I: 0, B: 0, L: 0, nL: 0, pull: 0, k: 0, tap: 0, tapEnd: 0 }); },
  connect(el) { el.wired = 0; el.idle = el.pts.map((p) => !!p.lone); this.io.forEach((k, i) => { if (!el.idle[k]) el.wired |= 1 << i; }); },
  /* ---- time ---- */
  /** Set up with its design, if it has none or another: it starts at time t. */
  ready(el, t) {
    const st = el.st, prog = el.c.props.prog;
    if (st.src === prog) return st.logic;
    st.src = prog; st.logic = prog ? logicOf(prog) : null; st.pending = false; st.t0 = t; st.k = 0;
    if (st.logic) { st.run = st.logic.fresh(); st.pull = st.logic.pull.reduce((m, p) => m | (1 << p), 0); st.std = st.logic.std; st.touched = true; } else { st.pull = 0; st.std = new Uint8Array(FPGA_IO); st.nO = st.nE = st.nL = 0; st.pending = !!(st.O[0] | st.E[0]); st.tp = t; st.glow.fill(0); }
    return st.logic;
  },
  /** Run on, at most to time `limit`: when a wired pin changes before that, the time it does. */
  next(el, limit, now = 0) {
    const st = el.st;
    if (el.c._again) { el.c._again = false; st.src = null; }
    const L = this.ready(el, now);
    if (st.pending) return Math.max(st.tp, now);
    if (!L) return Infinity;
    // a press lasts 30 ms at least, however short the click was or slow the circuit runs
    if (el.c._tap) { st.tap = el.c._tap; st.tapEnd = now + 0.03; el.c._tap = 0; }
    const B = (el.c._btn || 0) | (now < st.tapEnd ? st.tap : 0), W = el.wired;
    if (B !== st.B) { st.B = B; st.touched = true; }
    const stop = (t) => { const S = st.run.S; st.nO = S[L.out]; st.nE = S[L.out + 1]; st.nL = S[L.out + 2]; if (!(((st.nO ^ st.O[0]) | (st.nE ^ st.E[0])) & W)) { st.O[0] = st.nO; st.E[0] = st.nE; st.L = st.nL; return false; } st.pending = true; st.tp = t; return true; };
    // what goes straight from a pin through logic to a pin
    if (st.touched) { st.touched = false; L.run(st.run, 0, st.I, st.B, W); if (stop(now + PIN_DELAY)) return st.tp; }
    if (!L.clocked) return Infinity;
    for (;;) {
      const n = Math.floor((limit - st.t0) * 2 * FPGA_CLK) - st.k;
      if (n < (L.both ? 1 : 2)) return Infinity;
      const m = Math.min(n, 1e9), left = L.run(st.run, m, st.I, st.B, W);
      st.k += m - left;
      if (stop(st.t0 + st.k / (2 * FPGA_CLK))) return Math.max(st.tp, now);
      if (m === n) return Infinity;
    }
  },
  fire(el) { const st = el.st; if (!st.pending) return; st.pending = false; st.O[0] = st.nO; st.E[0] = st.nE; st.L = st.nL; },
  /* ---- the circuit ---- */
  stamp(el, S) {
    const n = el.n, v3 = n[18], { O, E, pull } = el.st;
    S.G(n[0], 0, 20); S.Isrc(0, n[0], 100);                       // (USB: 5 V behind 50 mΩ)
    S.G(v3, 0, 20); S.Isrc(0, v3, 66);                            // (its regulator)
    for (let i = 0; i < FPGA_IO; i++) {
      const k = this.io[i];
      if (el.idle?.[k]) continue;
      const on = (E[0] >>> i) & 1, hi = (O[0] >>> i) & 1;
      const s = IO_STD[el.st.std[i]], up = on && hi ? 1 / s.r : !on && (pull >>> i) & 1 ? 1 / R_IOPULL : 0, own = s.v < 3.3;
      S.G(n[k], v3, own ? 1e-12 : up || 1e-12);
      S.G(n[k], 0, on && !hi ? 1 / s.r : own ? up || 1e-10 : 1e-10);
      if (own && up) S.Isrc(0, n[k], up * s.v);                   // (a supply of its own)
    }
  },
  accept(el, S) {
    const n = el.n, st = el.st, v3 = S.V(n[18]), ti = el.ti && el.ti.length === n.length ? el.ti.fill(0) : (el.ti = new Array(n.length).fill(0));
    let gnd = 0, three = 0, low = 0, over = false, I = 0;
    for (let i = 0; i < FPGA_IO; i++) {
      const k = this.io[i], on = (st.E[0] >>> i) & 1, hi = (st.O[0] >>> i) & 1;
      const s = IO_STD[st.std[i]], own = s.v < 3.3, vio = own ? s.v : v3;
      let v;
      if (el.idle?.[k]) v = this.loneV(el, k);
      else {
        v = S.V(n[k]);
        const a = on && hi ? (v - vio) / s.r : !on && (st.pull >>> i) & 1 ? (v - vio) / R_IOPULL : 0, b = on && !hi ? v / s.r : 0;
        ti[k] = a + b; if (own) { gnd -= a; low -= a; } else three -= a; gnd -= b;
        if (Math.abs(ti[k]) > IO_IMAX || v > vio + 0.6 || v < -0.6) over = true;
      }
      if (v > ((st.I >>> i) & 1 ? s.down ?? vio * 0.44 : s.up ?? vio * 0.54)) I |= 1 << i;
    }
    const usb = (S.V(n[0]) - 5) * 20, i3 = (v3 - 3.3) * 20;
    ti[0] = usb; ti[18] = i3 + three; ti[1] = gnd - usb - i3;
    st.over5 = Math.max(0, -usb) + Math.max(0, -i3) + Math.max(0, low) + 0.004; st.hot = over || -usb > 0.5 || -i3 > 0.3;
    if (S.mode !== 'tran') return;
    if (I !== st.I) { st.I = I; st.touched = true; }
    st.drift = clamp((st.drift ?? 1.2) + (Math.random() - 0.5) * 0.04, 0.4, 1.9); st.now = S.t;
    // its lights, as the eye sees them: evened out over some 20 ms
    const L = st.logic, lit = L ? st.L : 0, a = Math.min(1, S.dt / 0.02);
    for (let i = 0; i < FPGA_LEDS; i++) st.glow[i] += (((lit >>> i) & 1) - st.glow[i]) * a;
  },
  over: (el) => !!el.st.hot,
  scopes: [],
  measure: (el, S) => ({ v: S.V(el.n[18]), i: el.st?.over5 || 0 }),
  readout(el) {
    const st = el.st || {}, L = st.logic;
    return [['Design', !el.c.props.prog ? 'none yet' : !L ? 'ready' : st.run.S[L.out + 3] ? 'never settles' : 'running'], ['Running for', L ? fmtTime(Math.max(0, (st.now || 0) - st.t0)) : '—'], ['From USB', fmtSI(st.over5 || 0, 'A')]];
  },
  inspect(app, host, c) { app.inspectBoard(host, c); },
  placed(app) { app.boardPace(); },
  openLabel: 'Code',
  open(app, c) { app.openBoard(c); },
});
/* A design's function is made once for all that have it (the netlist is built afresh at every change of the circuit). */
const LOGICS = new Map();
function logicOf(prog) {
  if (LOGICS.has(prog)) return LOGICS.get(prog);
  const l = makeLogic(prog);
  if (LOGICS.size > 12) LOGICS.delete(LOGICS.keys().next().value);
  LOGICS.set(prog, l);
  return l;
}
