'use strict';
// The FPGA board's logic drawn as a schematic: inside the board is a sheet (c.sheet, js/sheets.js) of logic parts, with
// parts for the board's pins. It is not simulated as the circuit around it is (that could never keep up with 12 MHz):
// schematicVerilog() writes Verilog of it, which goes the same way as Verilog written by hand (js/code.js, js/fpga.js).
// While its sheet is open, its wires show what the running design has on them (FabricView).

const FABRIC_BUILT = new Set(['buf', 'not', 'and', 'nand', 'or', 'nor', 'xor', 'xnor', 'tribuf', 'triinv', 'srlatchh', 'srlatch', 'srff', 'dff', 'jkff', 'tff', 'mux', 'demux', 'decoder', 'encoder', 'bitsel', 'bin2bcd', 'bcd7',
  'adder', 'subtractor', 'multiplier', 'divider', 'negator', 'comparator', 'shifter', 'bitadder', 'register', 'counter', 'shiftreg', 'ram', 'rom', 'const', 'fpgain', 'fpgaout', 'clkdiv']);
/* What can be put into it: what is built, and what only shows or joins. */
const FABRIC_PARTS = new Set([...FABRIC_BUILT, 'splitter', 'logicout', 'netlabel', 'text', 'subsheet', 'sheetpin']);

/* ---------- the board's pins, inside ---------- */
const pinGroup = (n) => String(n).replace(/\d+$/, ''), pinNumber = (n) => +(String(n).match(/\d+$/)?.[0] ?? 0);
const PINS_IN = FPGA_PINS.filter((p) => !p.startsWith('LED')).sort((a, b) => (b === 'CLK') - (a === 'CLK') || b.startsWith('BTN') - a.startsWith('BTN')), PINS_OUT = FPGA_PINS.filter((p) => /^(LED|IO)/.test(p)).sort((a, b) => b.startsWith('LED') - a.startsWith('LED'));
/** The board's pins a pin part stands for, the lowest first. */
function fabricPins(c) {
  const list = c.type === 'fpgain' ? PINS_IN : PINS_OUT, first = list.includes(c.props.pin) ? c.props.pin : c.type === 'fpgain' ? 'CLK' : 'LED0', g = pinGroup(first), n0 = pinNumber(first);
  const last = { CLK: 0, BTN: FPGA_BTNS - 1, LED: FPGA_LEDS - 1, IO: FPGA_IO - 1 }[g], n = g === 'CLK' ? 1 : ci(c.props.bits ?? 1, 1, last - n0 + 1);
  return g === 'CLK' ? ['CLK'] : range(n, (i) => g + (n0 + i));
}
const fabricPinText = (c) => { const p = fabricPins(c); return p.length > 1 ? `${p[0]}–${pinNumber(p[p.length - 1])}` : p[0]; };
function pinPart(out) {
  return {
    name: out ? 'Output Pin' : 'Input Pin', cat: 'Board pins', prefix: out ? 'PO' : 'PI', inFabric: true, labelOff: [0, -1.3],
    desc: out ? 'Goes out on a pin of the board, or on a light. With more bits, on as many pins one after another.' : 'What comes in on a pin of the board: its clock, a button, or an IO pin. With more bits, from as many pins one after another.',
    props: [
      { key: 'pin', label: 'Pin', type: 'select', def: out ? 'LED0' : 'CLK', options: out ? PINS_OUT : PINS_IN },
      { key: 'bits', label: 'Pins', def: 1, min: 1, max: 32, int: true, when: (p) => p.pin !== 'CLK' },
      { key: 'std', label: 'I/O standard', type: 'select', def: IO_STD[0].name, options: IO_STD.map((s) => s.name), when: (p) => String(p.pin).startsWith('IO') },
      ...(out ? [] : [{ key: 'pull', label: 'Pull-up', type: 'bool', def: false, when: (p) => String(p.pin).startsWith('IO') }]),
    ],
    label: () => '',
    lkey: (c) => fabricPinText(c),
    layout(c) {
      const n = fabricPins(c).length, tw = Math.max(1.4, textW(fabricPinText(c), 0.8, 600) + 0.7) + 0.5, s = out ? 1 : -1;
      return { pins: [{ x: out ? -2 : 2, y: 0, w: n, o: !out, name: out ? 'A' : 'Y' }], box: out ? [-2, -0.8, tw - 0.8, 0.8] : [0.8 - tw, -0.8, 2, 0.8], tw, s };
    },
    draw(g, c) {
      const l = this.lay(c), w = l.pins[0].w, t = l.tw;
      lead(g, out ? -0.8 : 0.8, 0, out ? -2 : 2, 0, 0, w);
      if (out) g.poly([[-0.8, -0.7], [t - 1.3, -0.7], [t - 0.8, 0], [t - 1.3, 0.7], [-0.8, 0.7]], g.fg, true, g.bg);
      else g.poly([[0.8 - t, -0.7], [0.3, -0.7], [0.8, 0], [0.3, 0.7], [0.8 - t, 0.7]], g.fg, true, g.bg);
      g.text(fabricPinText(c), out ? -0.8 + (t - 0.5) / 2 : 0.55 - t / 2, 0, { size: 0.8, weight: 600, color: g.fg, rotate: true });
    },
    eval() {},
  };
}
ddef('fpgain', pinPart(false));
ddef('fpgaout', pinPart(true));
/* So many clocks to half a period, for a frequency from the board's 12 MHz. */
const divHalf = (c) => { const f = +c.props.f; return clamp(Math.round(FPGA_CLK / 2 / (f > 0 ? f : 1)), 1, 4294967295); };
ddef('clkdiv', {
  name: 'Clock Divider', cat: 'Board pins', prefix: 'U', inFabric: true, labelOff: [0, -1.6],
  desc: 'A slower clock made from the board’s 12 MHz: wire CLK to its input and set the frequency.',
  props: [{ key: 'f', label: 'Frequency', unit: 'Hz', def: 1, min: 0.002, max: 6e6 }],
  label: () => '', lkey: () => '',
  layout() { return { pins: [{ x: -3, y: 0, w: 1, name: 'CLK' }, { x: 3, y: 0, w: 1, o: true, name: 'Y' }], box: [-3, -1.1, 3, 1.1] }; },
  draw(g, c) {
    lead(g, -3, 0, -2, 0, 0, 1); lead(g, 2, 0, 3, 0, 1, 1);
    g.poly([[-2, -1], [2, -1], [2, 1], [-2, 1]], g.fg, true, g.bg); g.poly([[-2, -0.35], [-1.55, 0], [-2, 0.35]], g.fg);
    g.text(fmtSI(FPGA_CLK / 2 / divHalf(c), 'Hz', 3), 0.2, 0, { size: 0.65, weight: 600, color: g.fg, rotate: true });
  },
  eval() {},
});

/* ---------- to Verilog ---------- */
const HDL_RESERVED = new Set('always and assign automatic begin buf bufif0 bufif1 case casex casez cell config deassign default defparam design disable edge else end endcase endconfig endfunction endgenerate endmodule endprimitive endspecify endtable endtask event for force forever fork function generate genvar highz0 highz1 if ifnone incdir include initial inout input instance integer join large liblist library localparam macromodule medium module nand negedge nmos nor not notif0 notif1 or output parameter pmos posedge primitive pull0 pull1 pulldown pullup rcmos real realtime reg release repeat rnmos rpmos rtran rtranif0 rtranif1 scalared signed small specify specparam strong0 strong1 supply0 supply1 table task time top tran tranif0 tranif1 tri tri0 tri1 triand trior trireg unsigned use vectored wait wand weak0 weak1 while wire wor xnor xor logic bit byte int const var do return break continue type ref this new string enum struct union void static local protected virtual class package import export interface final unique priority inside with'.split(' '));
const PIN_WORDS = { 'Q̅': 'Qn', '>': 'gt', '=': 'eq', '<': 'lt' };

/** Verilog of a board's schematic: { text, pcf, files (memories' contents), wires: [{ name, g: its bits in net }], errors: [{ msg, places }], warnings (the same), net }. */
function schematicVerilog(sheet, scope = '') {
  const net = buildNetlist(sheet, scope), errors = [], warnings = [], files = [];
  const say = (list, el, msg) => { const [x, y] = termPos(el.c)[0] || [el.c.x, el.c.y]; list.push({ msg, places: [{ scope: el.scope, id: el.c.id, x, y }] }); };
  const called = (el) => el.c.name || el.def.name;
  for (const e of net.widthErrors) errors.push({ width: e, places: e.places || [] });
  const els = net.elements.filter((e) => !e.internal);
  for (const e of els) if (!FABRIC_PARTS.has(e.type)) say(errors, e, `${called(e)} can’t be built in an FPGA: only logic can`);
  const parts = els.filter((e) => FABRIC_BUILT.has(e.type) && e.g);

  /* ---- names ---- */
  const used = new Set(FPGA_PINS);
  const ident = (s) => { let n = String(s).replace(/[^\w]+/g, '_').replace(/^_+|_+$/g, '') || 'n'; if (/^\d/.test(n)) n = '_' + n; if (HDL_RESERVED.has(n)) n += '_'; let k = n, i = 2; while (used.has(k)) k = `${n}_${i++}`; used.add(k); return k; };
  const titles = new Map();
  for (const e of els) if (e.type === 'subsheet') titles.set(e.id + '/', ident(e.c.name || e.c.props.title || 'sheet'));
  const inSheet = (e) => (titles.has(e.scope) ? titles.get(e.scope) + '_' : '');
  const nodeGroup = new Map(); net.gnode.forEach((n, g) => { if (n > 0) nodeGroup.set(n, g); });
  const labelled = new Map();              // a wire's bits → what a net label calls it
  for (const e of els) if (e.type === 'netlabel' && String(e.c.props.name || '').trim()) { const p = e.pts[0], g = p.g || (nodeGroup.has(p.node) ? [nodeGroup.get(p.node)] : null); if (g && !labelled.has(g.join())) labelled.set(g.join(), inSheet(e) + e.c.props.name); }

  /* ---- what drives each bit ---- */
  const drives = new Map(), outName = new Map(), wires = [], decl = new Map();
  const lets = (e) => e.type === 'tribuf' || e.type === 'triinv' || (e.type === 'ram' && e.pts[3].deg > 1);      // (can it let go of its wire?)
  for (const e of parts) {
    const l = e.def.lay(e.c), outs = l.outs;
    e.base = null;
    for (const k of outs) {
      const g = e.g[k], key = g.join(), others = new Set(g.flatMap((b) => drives.get(b) || []).map((d) => d.e));
      if (others.size) {
        const all = [...others, e];
        if (!all.every((q) => lets(q))) { say(errors, e, `Two outputs drive the same wire: ${all.map(called).join(', ')}`); continue; }
        const same = g.map((b) => drives.get(b)?.[0]);
        if (!same.every((d, i) => d && d.name === same[0].name && d.i === i)) { say(errors, e, `${called(e)} lets go of only a part of a bus others drive: that can’t be built`); continue; }
        outName.set(e.id + ':' + k, same[0].name); g.forEach((b) => drives.get(b).push({ e, name: same[0].name, i: 0, w: g.length })); continue;
      }
      // (one pin of the board: the port itself)
      if (e.type === 'fpgain' && g.length === 1) { const name = fabricPins(e.c)[0]; outName.set(e.id + ':' + k, name); wires.push({ name, g }); drives.set(g[0], [{ e, name, i: 0, w: 1 }]); continue; }
      const word = PIN_WORDS[l.pins[k].name] || l.pins[k].name, name = ident(labelled.get(key) || inSheet(e) + (e.type === 'fpgain' ? fabricPins(e.c)[0] + '_to_' + pinNumber(fabricPins(e.c)[g.length - 1]) : (e.c.name || e.type) + (outs.length > 1 ? '_' + word : '')));
      outName.set(e.id + ':' + k, name); wires.push({ name, g });
      if (new Set(g).size !== g.length) say(errors, e, `Two bits of ${called(e)}’s output are joined`);
      g.forEach((b, i) => drives.set(b, [{ e, name, i, w: g.length }]));
    }
  }
  const bus = (w) => (w > 1 ? `[${w - 1}:0] ` : '');
  /** What an input pin reads. def: what it is when nothing is wired to it (undefined: that is told). */
  const read = (e, k, def) => {
    const g = e.g[k];
    if (e.pts[k].deg <= 1 && def !== undefined) return def;
    const bits = g.map((b) => drives.get(b)?.[0]);
    if (bits.some((b) => !b)) say(warnings, e, e.pts[k].deg <= 1 ? `${called(e)}: its input ${termName(e.c, k) || ''} isn’t connected (taken as 0)`.replace('  ', ' ') : `${called(e)}: nothing drives its input ${termName(e.c, k) || ''} (taken as 0)`.replace('  ', ' '));
    return spelled(bits);
  };
  /** Bits by their drivers, as Verilog: names, parts of them, joined. */
  const spelled = (bits) => {
    const out = [], w = bits.length;
    for (let i = 0; i < w;) {
      const b = bits[i]; let j = i + 1;
      while (j < w && (b ? bits[j] && bits[j].name === b.name && bits[j].i === b.i + j - i : !bits[j])) j++;
      out.unshift(!b ? `${j - i}'b0` : b.w === 1 ? b.name : b.i === 0 && j - i === b.w ? b.name : j - i === 1 ? `${b.name}[${b.i}]` : `${b.name}[${b.i + j - i - 1}:${b.i}]`);
      i = j;
    }
    return out.length > 1 ? `{${out.join(', ')}}` : out[0];
  };
  const code = [], ports = new Map(), pcf = [];
  const sectionOf = (e) => (titles.has(e.scope) ? titles.get(e.scope) : '');
  const lit = (w, v) => `${w}'d${v}`;

  /* ---- each part ---- */
  const build = (e) => {
    const c = e.c, l = e.def.lay(c), out = (k) => outName.get(e.id + ':' + k), W = (k) => l.pins[k].w, L = [], P = c.props;
    const wire = (k, x) => L.push(`wire ${bus(W(k))}${out(k)} = ${x};`), reg = (k, init = 0) => L.push(`reg  ${bus(W(k))}${out(k)} = ${init};`);
    if (l.outs.some((k) => !out(k))) return L;
    const clock = (k) => { const x = read(e, k); return /^\d/.test(x) ? null : x; };
    /** A register's always block: what happens at the clock, what CLR does. */
    const clocked = (ck, clr, then, zero) => {
      const at = clock(ck), r = clr === null ? null : read(e, clr, null), rst = r && !/^\d/.test(r) ? r : null;
      if (at === null) { return; }
      L.push(`always @(posedge ${at}${rst ? ` or posedge ${rst}` : ''})`, ...(rst ? [`  if (${rst}) ${zero}`, `  else ${then}`] : [`  ${then}`]));
    };
    const vector = (k) => { const x = read(e, k); return /^\w+$/.test(x) ? x : (L.push(`wire ${bus(W(k))}${out(l.outs[0])}_${l.pins[k].name} = ${x};`), `${out(l.outs[0])}_${l.pins[k].name}`); };      // (a name, where a part of it is taken)
    switch (e.type) {
      case 'buf': wire(1, read(e, 0)); break;
      case 'not': wire(1, `~${read(e, 0)}`); break;
      case 'and': case 'nand': case 'or': case 'nor': case 'xor': case 'xnor': {
        const n = l.pins.length - 1, x = range(n, (i) => read(e, i)).join({ and: ' & ', nand: ' & ', or: ' | ', nor: ' | ', xor: ' ^ ', xnor: ' ^ ' }[e.type]);
        wire(n, e.type === 'and' || e.type === 'or' || e.type === 'xor' ? x : `~(${x})`); break;
      }
      case 'tribuf': case 'triinv': {
        const w = W(2), y = out(2), a = `${e.type === 'triinv' ? '~' : ''}${read(e, 0)}`, en = read(e, 1, null);
        if (!decl.has(y)) { decl.set(y, 1); L.push(`wire ${bus(w)}${y};`); }
        L.push(`assign ${y} = ${en ? `${en} ? ${a} : ${w}'bz` : a};`); break;
      }
      case 'const': wire(0, `${W(0)}'h${W(0) > 32 ? constVal(c, W(0)).toString(16) : (((parseNum(P.value) % 2 ** W(0)) + 2 ** W(0)) % 2 ** W(0)).toString(16)}`); break;
      case 'fpgain': { const p = fabricPins(c); for (const q of p) ports.set(q, ports.get(q) === 'output' ? 'inout' : ports.get(q) || 'input'); if (p.length > 1) wire(0, `{${[...p].reverse().join(', ')}}`); break; }
      case 'fpgaout': { const p = fabricPins(c); for (const q of p) { if (/^(out|inout)/.test(ports.get(q) || '')) say(errors, e, `${called(e)}: another output goes to ${q} already`); ports.set(q, ports.get(q) === 'input' ? 'inout' : 'output'); } L.push(`assign ${p.length > 1 ? `{${[...p].reverse().join(', ')}}` : p[0]} = ${read(e, 0)};`); break; }
      case 'clkdiv': {
        const y = out(1), n = divHalf(c), at = clock(0), b = Math.max(1, Math.ceil(Math.log2(n)));
        reg(1);
        if (at === null) break;
        if (n === 1) { L.push(`always @(posedge ${at}) ${y} <= ~${y};`); break; }
        L.push(`reg  ${bus(b)}${y}_n = 0;             // counts to ${n}: half a period`, `always @(posedge ${at})`, `  if (${y}_n == ${lit(b, n - 1)}) begin ${y}_n <= 0; ${y} <= ~${y}; end`, `  else ${y}_n <= ${y}_n + 1;`); break;
      }
      case 'dff': case 'tff': case 'jkff': case 'srff': {
        const n = l.pins.length - 3, q = out(n), D = () => read(e, 0);
        reg(n);
        const then = e.type === 'dff' ? `${q} <= ${D()};` : e.type === 'tff' ? `if (${D()}) ${q} <= ~${q};` : e.type === 'jkff' ? `${q} <= ${q} ? ~${read(e, 2)} : ${D()};` : `if (${D()}) ${q} <= 1; else if (${read(e, 2)}) ${q} <= 0;`;
        clocked(1, n + 2, then, `${q} <= 0;`); L.push(`wire ${out(n + 1)} = ~${q};`); break;
      }
      case 'srlatchh': case 'srlatch': {
        // (gates that feed themselves: it holds because of the q in it)
        const q = out(2), s = read(e, 0), r = read(e, 1), clr = read(e, 4, null), low = e.type === 'srlatch', S1 = low ? `~${s}` : s, R1 = low ? `~${r}` : r, keep = low ? r : `~${r}`, off = clr ? ` & ~${clr}` : '';
        L.push(`wire ${q};`, low ? `assign ${q} = (${S1} | (${q} & ${keep}))${off};` : `assign ${q} = ${keep} & (${S1} | ${q})${off};`, `wire ${out(3)} = ${low ? `~${q} | ${R1}` : `~${q} & ~${S1}`}${clr ? ` | ${clr}` : ''};`); break;
      }
      case 'mux': {
        const n = l.pins.length - 2, s = read(e, n + 1);
        if (n === 2) { wire(2, `${s} ? ${read(e, 1)} : ${read(e, 0)}`); break; }
        L.push(`reg  ${bus(W(n))}${out(n)};`, 'always @*', `  case (${s})`, ...range(n, (i) => `    ${i === n - 1 ? 'default' : i}: ${out(n)} = ${read(e, i)};`), '  endcase'); break;
      }
      case 'demux': { const n = l.pins.length - 2, s = read(e, n + 1), a = read(e, 0); for (let i = 0; i < n; i++) wire(i + 1, `${s} == ${i} ? ${a} : ${W(0)}'d0`); break; }
      case 'decoder': { const n = l.pins.length - 1, a = read(e, 0); for (let i = 0; i < n; i++) wire(i + 1, `${a} == ${i}`); break; }
      case 'encoder': { const n = l.pins.length - 2, x = range(n, (i) => read(e, i)); wire(n, range(n - 1, (i) => `${x[n - 1 - i]} ? ${lit(W(n), n - 1 - i)} : `).join('') + lit(W(n), 0)); wire(n + 1, x.join(' | ')); break; }
      case 'bitsel': wire(2, `${read(e, 0)} >> (${read(e, 1)} * ${W(2)})`); break;
      case 'bin2bcd': { const n = l.pins.length - 1, a = read(e, 0); for (let i = 1; i <= n; i++) { const x = 10 ** (n - i), d = x >= 2 ** 31 ? lit(W(0), x) : x; wire(i, d === 1 ? `${a} % 10` : i === 1 ? `${a} / ${d}` : `(${a} / ${d}) % 10`); } break; }
      case 'bcd7': {
        const y = out(4).replace(/_a$/, '') + '_seg', low = String(P.active || '').startsWith('low'), n = P.hex ? 16 : 10;
        L.push(`reg  [6:0] ${y};                 // g f e d c b a`, 'always @*', `  case (${([0, 1, 2, 3].forEach((k) => read(e, k)), spelled([0, 1, 2, 3].map((k) => drives.get(e.g[k][0])?.[0])))})`, ...range(n, (i) => `    ${i}: ${y} = 7'b${SEG7[i].toString(2).padStart(7, '0')};`), `    default: ${y} = 7'b0000000;`, '  endcase', ...range(7, (i) => `wire ${out(4 + i)} = ${low ? '~' : ''}${y}[${i}];`)); break;
      }
      case 'adder': { const cin = read(e, 2, null); L.push(`wire ${bus(W(3))}${out(3)};`, `wire ${out(4)};`, `assign {${out(4)}, ${out(3)}} = ${read(e, 0)} + ${read(e, 1)}${cin ? ` + ${cin}` : ''};`); break; }
      case 'subtractor': { const b = read(e, 2, null); L.push(`wire ${bus(W(3))}${out(3)};`, `wire ${out(4)};`, `assign {${out(4)}, ${out(3)}} = ${read(e, 0)} - ${read(e, 1)}${b ? ` - ${b}` : ''};`); break; }
      case 'multiplier': { const x = read(e, 2, null); L.push(`wire ${bus(W(3))}${out(3)};`, `wire ${bus(W(4))}${out(4)};`, `assign {${out(4)}, ${out(3)}} = ${read(e, 0)} * ${read(e, 1)}${x ? ` + ${x}` : ''};`); break; }
      case 'divider': { const u = read(e, 2, null), a = u ? `{${u}, ${read(e, 0)}}` : read(e, 0), b = read(e, 1); wire(3, `${a} / ${b}`); wire(4, `${a} % ${b}`); break; }
      case 'negator': wire(1, `-${read(e, 0)}`); break;
      case 'comparator': { const s = P.signed === 'signed', f = (x) => (s ? `$signed(${x})` : x), a = f(read(e, 0)), b = f(read(e, 1)); wire(2, `${a} > ${b}`); wire(3, `${a} == ${b}`); wire(4, `${a} < ${b}`); break; }
      case 'shifter': {
        const w = W(0), a = read(e, 0), s0 = read(e, 1), s = Number.isInteger(Math.log2(w)) && w > 1 ? s0 : `(${s0} % ${w})`, m = P.mode || 'logical left';
        wire(2, m === 'logical left' ? `${a} << ${s}` : m === 'logical right' ? `${a} >> ${s}` : m === 'arithmetic right' ? `$signed(${a}) >>> ${s}` : m === 'rotate left' ? `({${a}, ${a}} << ${s}) >> ${w}` : `{${a}, ${a}} >> ${s}`); break;
      }
      case 'bitadder': { const a = vector(0); wire(1, W(0) > 1 ? range(W(0), (i) => `${a}[${i}]`).join(' + ') : a); break; }
      case 'register': { const q = out(3), en = read(e, 1, null); reg(3); clocked(2, 4, `${en ? `if (${en}) ` : ''}${q} <= ${read(e, 0)};`, `${q} <= 0;`); break; }
      case 'counter': {
        if (P.edge === 'both edges') say(errors, e, `${called(e)} counts on both edges of its clock: in an FPGA it can only on one`);
        const q = out(4), w = W(4), m = wmask(w), top = counterTop(c, w), dn = read(e, 7, null), always = P.dir === 'down', ld = read(e, 1, null), en = read(e, 2, null), whole = top === m;
        const up = whole ? `${q} + 1` : `${q} >= ${lit(w, top)} ? ${lit(w, 0)} : ${q} + 1`, down = whole ? `${q} - 1` : `${q} == 0 ? ${lit(w, top)} : ${q} - 1`;
        const step = always ? `${q} <= ${down};` : dn ? `if (${dn}) ${q} <= ${down}; else ${q} <= ${up};` : `${q} <= ${up};`;
        reg(4);
        clocked(3, 6, `${ld ? `if (${ld}) ${q} <= ${whole ? read(e, 0) : `${read(e, 0)} % ${w > 32 ? lit(w, top + 1n) : top + 1}`}; else ` : ''}${en ? `if (${en}) ` : ''}${step}`, `${q} <= 0;`);
        const atTop = `${q} == ${lit(w, top)}`, at0 = `${q} == 0`; wire(5, always ? at0 : dn ? `${dn} ? ${at0} : ${atTop}` : atTop); break;
      }
      case 'shiftreg': {
        const n = l.pins.length - 4, q = range(n, (i) => out(3 + i)), sh = read(e, 1, null);
        q.forEach((_, i) => reg(3 + i));
        clocked(2, n + 3, `${sh ? `if (${sh}) ` : ''}begin ${q.map((x, i) => `${x} <= ${i ? q[i - 1] : read(e, 0)};`).join(' ')} end`, `begin ${q.map((x) => `${x} <= 0;`).join(' ')} end`); break;
      }
      case 'rom': case 'ram': {
        if (addrBits(c) > 16) { say(errors, e, `${called(e)}: too many address bits for the chip’s memory (at most 16)`); break; }
        const ram = e.type === 'ram', q = out(ram ? 5 : 1), w = W(ram ? 5 : 1), n = memSize(c), mem = `${q}_mem`, a = read(e, 0), file = `${q}.hex`, words = memFromText(c);
        L.push(`reg  ${bus(w)}${mem} [0:${n - 1}];`);
        if (words.some((v) => v)) { files.push({ name: file, text: [...words].map((v) => v.toString(16)).join('\n') + '\n' }); L.push(`initial $readmemh("${file}", ${mem});`); }
        else L.push('integer ' + q + '_i;', `initial for (${q}_i = 0; ${q}_i < ${n}; ${q}_i = ${q}_i + 1) ${mem}[${q}_i] = 0;`);
        if (!ram) { L.push(`wire ${bus(w)}${q} = ${mem}[${a}];`); break; }
        if (e.pts[6].deg > 1) say(errors, e, `${called(e)}: the chip can’t clear a whole memory at once (leave CLR unconnected)`);
        const we = read(e, 2, '1\'b0'), oe = read(e, 3, null), at = clock(4);
        if (at !== null) L.push(`always @(posedge ${at}) if (${we}) ${mem}[${a}] <= ${read(e, 1)};`);
        if (!decl.has(q)) { decl.set(q, 1); L.push(`wire ${bus(w)}${q};`); }
        L.push(`assign ${q} = ${oe ? `${oe} ? ${mem}[${a}] : ${w}'bz` : `${mem}[${a}]`};`); break;
      }
    }
    return L;
  };
  /* The parts, sheet by sheet: the inputs first, the outputs last. A wire is declared where it is made; what reads one
     before that needs no more, but tools ask for it: so the wires made later are said first (below). */
  const order = [...parts].sort((a, b) => sectionOf(a).localeCompare(sectionOf(b)) || (b.type === 'fpgain') - (a.type === 'fpgain') || (a.type === 'fpgaout') - (b.type === 'fpgaout') || a.c.x - b.c.x || a.c.y - b.c.y);
  if (!errors.length || errors.every((q) => !q.width)) { let now = ''; for (const e of order) { const s = sectionOf(e), L = build(e); if (s !== now) { code.push('', `// ---- sheet ${s} ----`); now = s; } if (L.length > 1 && code.length && code[code.length - 1] !== '' && !code[code.length - 1].startsWith('//')) code.push(''); code.push(...L); if (L.length > 1) code.push(''); } }
  // every wire and register at the top, then what makes them
  const heads = [], rest = [];
  for (const l of code) {
    const m = l.match(/^(wire|reg ) (\[[^\]]+\] )?(\w+)( = (.*))?;(.*)$/);
    if (!m || /\[0:\d+\]/.test(l)) { rest.push(l); continue; }
    if (m[1] === 'wire' && m[4]) { heads.push(`wire ${m[2] || ''}${m[3]};`); rest.push(`assign ${m[3]} = ${m[5]};${m[6]}`); } else heads.push(l);
  }
  const memories = rest.filter((l) => /^(reg .*\[0:\d+\];|integer )/.test(l)), body = rest.filter((l) => !memories.includes(l));
  const byPin = (a, b) => FPGA_PINS.indexOf(a) - FPGA_PINS.indexOf(b), names = [...ports.keys()].sort((a, b) => (b === 'CLK') - (a === 'CLK') || byPin(a, b));
  const text = ['// Made from the schematic: change that, not this.', 'module top (', names.map((n) => `  ${ports.get(n).padEnd(6)} ${n}`).join(',\n'), ');', ...[...heads, ...memories].map((l) => '  ' + l), '', ...body.map((l) => (l ? '  ' + l : '')), 'endmodule', ''].join('\n').replace(/\n{3,}/g, '\n\n');
  for (const e of parts) if ((e.type === 'fpgain' || e.type === 'fpgaout') && String(e.c.props.pin).startsWith('IO')) { const std = IO_STD.find((s) => s.name === e.c.props.std) || IO_STD[0], pull = e.type === 'fpgain' && e.c.props.pull; if (std !== IO_STD[0] || pull) for (const p of fabricPins(e.c)) pcf.push(`set_io ${pull ? '-pullup yes ' : ''}${std !== IO_STD[0] ? `-iostandard ${std.id} ` : ''}${p} ${p}`); }
  if (!parts.some((e) => e.type === 'fpgaout')) warnings.push({ msg: 'Nothing goes out: put an Output Pin into the schematic', places: [] });
  return { text, pcf: pcf.length ? pcf.join('\n') + '\n' : '', files, wires, errors, warnings, net };
}

/** The Verilog of a board's schematic, made once for each state of it. */
const FABRIC_MADE = new WeakMap();
function fabricOf(c) {
  const sig = JSON.stringify([c.sheet.components, c.sheet.wires]), had = FABRIC_MADE.get(c);
  if (had?.sig === sig) return had.gen;
  const gen = schematicVerilog(c.sheet);
  FABRIC_MADE.set(c, { sig, gen });
  return gen;
}
const fabricFiles = (c) => { const g = fabricOf(c); return [{ name: 'top.v', text: g.text }, ...g.files, ...(g.pcf ? [{ name: 'pins.pcf', text: g.pcf }] : [])]; };
/** What a new schematic has in it: a light that blinks. */
function newFabric() {
  const part = (type, x, props, name) => ({ id: uid(), type, x, y: 0, rot: 0, flip: false, name, props: { ...defaultProps(type), ...props } });
  return { w: 8, h: 6, pins: [], board: { kind: 'infinite' }, pictures: [], components: [part('fpgain', -10, { pin: 'CLK' }, 'PI1'), part('clkdiv', -2, { f: 2 }, 'U1'), part('fpgaout', 6, { pin: 'LED0' }, 'PO1')], wires: [{ id: uid(), x1: -8, y1: 0, x2: -5, y2: 0 }, { id: uid(), x1: 1, y1: 0, x2: 4, y2: 0 }] };
}

/* ---------- what is on its wires, while it runs ---------- */
/** For the editor, in the place of the simulator (V of a node, code of a bit): what the board's design has now. */
class FabricView {
  constructor(app, c, gen) {
    this.app = app; this.c = c; this.gen = gen; const net = gen.net;
    this.g = new Uint8Array(net.gnode.length).fill(2); this.x = new Float64Array(Math.max(0, net.nodeCount - 1)); this.nodeRows = this.x.length;
    for (const el of net.elements) { el.inFabric = true; el.st = {}; if (el.def.digital) el.def.init?.(el); }
    this.S = { V: (k) => (k > 0 ? this.x[k - 1] : 0), code: (g) => this.g[g] ?? 2, x: this.x, mode: 'tran' };
  }
  V(k) { return k > 0 ? this.x[k - 1] : 0; }
  code(g) { return this.g[g] ?? 2; }
  /** Read it afresh (once for each picture drawn). */
  look() {
    const el = this.app.elById.get(this.app.idOfBoard(this.c)), st = el?.st, L = st?.logic;
    this.live = !!(L?.probe && st.run && this.c.props.progOf === (this.key ||= sketchKey('fpga', sketchOf(this.c))));
    this.g.fill(2); this.x.fill(0);
    if (this.live) {
      const R = L.look(st.run, st.I, st.B);
      for (const { name, g } of this.gen.wires) { const p = L.probe.get(name); if (!p) continue; g.forEach((b, i) => { if (i < p[1]) this.g[b] = (R[p[0] + (i >> 5)] >>> (i & 31)) & 1; }); }
      this.gen.net.gnode.forEach((n, g) => { if (n > 0 && this.g[g] === 1) this.x[n - 1] = 3.3; });
    }
    for (const e of this.gen.net.elements) {
      if (!e.st.o || !e.g) { if (e.st) e.st.lum = 0; continue; }
      e.st.o.forEach((o, k) => { for (let i = 0; i < o.length; i++) o[i] = this.code(e.g[k][i]); });
      e.st.lum = e.type === 'logicout' && this.code(e.g[0][0]) === 1 ? 1 : 0;
    }
  }
}
