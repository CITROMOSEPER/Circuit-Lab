'use strict';
// Custom parts: a part (an IC, a sensor, anything) described in one readable Markdown file, its
// .crctlbpart: what it is called, its parameters, its pins, how it looks and what it does. The app
// turns it into a part like the built-in ones: in the dock, the parts browser, on the board and in
// the simulation. Nothing in a part file is ever run as code: its formulas go through the small
// expression language below, which can only do arithmetic and logic on the part's own values.
//
// The format is PART_SPEC (shown in the part editor's help, given to the AI that writes parts from a
// datasheet, and kept for Claude Code in .claude/skills/circuit-lab-part/SKILL.md).

const PART_EXT = '.crctlbpart';

const PART_SPEC = `# The Circuit Lab part format (.crctlbpart)

A part is one Markdown file: a header, then sections. Lines in other sections, and
text before the first section, are notes for people and are ignored; so is what follows
\` // \` on a line. Coordinates are grid units (one grid step = 0.1 inch); y grows downwards.

## Header (between --- lines)

    ---
    id: 7f3a9c21            (made by the app; keep it, it ties placed parts to this file)
    name: 74HC00            (shown everywhere)
    category: Logic ICs     (the heading it is listed under)
    prefix: U               (names on the board: U1, U2, …)
    description: Quad 2-input NAND gate (CMOS, 2–6 V).
    size: 6 x 8             (optional: the body box, width x height)
    label: {r}              (optional: the value shown beside it, {param} filled in)
    ---

## Parameters

One per line: \`- key: Label = default unit\`. Numbers may use SI prefixes
(p n u µ m k M G). The key is used in formulas and the netlist. Limits go in
square brackets: \`[0 to 100]\`. A choice lists its options there, a switch is \`on\`
or \`off\`, a text is in quotes. In a formula a switch is 1 or 0, and a choice or a
text is compared with one in quotes: \`mode == "fast"\`. The name \`t\` is taken (time).

    - vcc: Supply voltage = 5 V
    - duty: Duty cycle = 50 % [0 to 100]
    - mode: Mode = fast [slow, fast]
    - inv: Inverted = off

## Pins

One per line: \`- number name place [kind]\`. The place is a side of the body
with a position along it in grid steps from its top or left corner (\`left 2\`,
\`right 4\`, \`top 2\`, \`bottom 4\`; keep pins 2 steps apart, at even positions;
leave the position out to take the next free one), or a point: \`at x y\`. A pin
on a side gets a 2-step lead outside the body; the body grows to fit its pins.
kind (drawing only): input, output, bidirectional, power, passive.
Pin names have no spaces; in formulas write odd names in backticks: \`\` \`CS+\` \`\`.
Pins with the same name (two GNDs) are joined inside the part. A bus is one pin
with its number of bits in square brackets: \`D[8]\` (2 to 64 bits; only for the
Logic section, and for the bus pins of logic parts in the Netlist).

    - 1 1A left 2 input
    - 2 1B left 4 input
    - 3 1Y right 2 output
    - 4 D[8] right 4 bidirectional
    - 7 GND bottom 4 power
    - 14 VCC top 4 power

## Symbol (optional)

Drawing commands, one per line, in the body's frame (the body box runs from 0,0
to its width, height). Without this section the part is drawn as an IC box with
its pin names inside.

    box                          the IC box with pin names (and the part's name)
    rect x1 y1 x2 y2             a rectangle (filled with the paper colour)
    line x1 y1 x2 y2 …           a line through the points
    poly x1 y1 x2 y2 x3 y3 …     a closed shape (filled)
    circle x y r
    arc x y r from to            degrees, clockwise from the right
    text "words" x y [size] [left|center|right]
    builtin type                 a built-in part's own drawing (resistor, nand, opamp, …)

## Behaviour: any of the sections below, together

### Netlist — the part built from other parts (like a SPICE subcircuit)

One part per line: \`type ref node node … key=value …\`. Nodes are the part's pin
names, \`0\` for the circuit's ground, or any other name for a node inside the
part. Nodes are in the part's terminal order. Values are numbers with SI
prefixes, or a formula in braces using the parameters: \`r={rout*2}\`. The type is
a built-in one from the list, or the name of another custom part in quotes: its
nodes are then its pins, in the order of its file.

    resistor R1 VCC OUT r={rout}
    npn Q1 B C E beta=100
    opamp U1 INM INP OUT gain=1e5 vmax=15 vmin=-15
    nand G1 1A 1B 1Y
    "74HC00" U2 A B n1 GND VCC

Built-in types and their terminals in order:
${'${BUILTIN_LIST}'}

### Logic — digital behaviour, worked out once per time step

Lines \`target = formula\`, from the top down. A pin name read in a formula is true
when its voltage is above the threshold; a bus is a number. Assigning to a pin
drives it: true gives \`high\`, false gives \`low\`, \`z\` leaves it undriven
(tri-state). Any other name is a value the part remembers between steps (a
counter, a latch…). A target can also be one bit or some bits of a bus or a value
(\`D[3]\`, \`D[7:4]\`), a word of a memory (\`ram[A]\`), or several at once, the highest
bit first: \`{Q3, Q2, Q1, Q0} = count\`.

Special names, which may be set first (or be parameters): \`high\` (default: the
circuit's logic high level, 5 unless changed), \`low\` (default 0), \`threshold\`
(default: half way between \`low\` and \`high\` when \`high\` is set, else the circuit's
threshold), \`rout\` the output resistance (default 10 Ω), \`delay\` how much later
the output pins follow (s). With \`high = V(VCC)\` and \`low = V(GND)\`, just so, what
the outputs give and take flows through those supply pins.

    high = V(VCC)
    low = V(GND)
    delay = 10n
    1Y = !(1A & 1B)
    count = rising(CLK) ? (count + 1) % 16 : count
    {Q3, Q2, Q1, Q0} = count
    ram[A] = WE ? D : ram[A]
    D = OE & !WE ? ram[A] : z

### Memory — tables and memories for the formulas

One per line: \`- name[words] = values from address 0\` (decimal, 0x… or 0b…,
separated by spaces or commas, on as many lines as needed; the rest is 0). Read a
word with \`name[address]\`. Only the Logic section can write one.

    - font[16] = 0x3F 0x06 0x5B 0x4F 0x66 0x6D 0x7D 0x07
      0x7F 0x6F 0x77 0x7C 0x39 0x5E 0x79 0x71
    - ram[256]

### Equations — analog behaviour, solved with the circuit

\`V(a, b) = formula\`: an ideal voltage source from pin b to pin a (b may be left
out for ground). \`I(a, b) = formula\`: a current flowing into pin a, through the
part and out of pin b. A bare pin name in these formulas is its voltage.

    V(OUT, GND) = clamp(1e5 * (V(INP) - V(INM)), V(GND), V(VCC))
    I(VCC, GND) = 1m

## Formulas

Numbers (with SI prefixes, 0x… or 0b…), parameters, pins, remembered values,
\`t\` (time, s) and \`pi\`. Operators: \`+ - * / %\`, shifts \`<< >>\`, comparisons
\`< <= > >= == !=\`, \`!\` (not), \`& | ^\` and \`~\` (bit by bit on numbers), \`&& ||\`, and
\`a ? b : c\`. Bits: \`x[3]\`, \`x[7:4]\`, and \`{a, b[3:0]}\` puts bits together, the
highest first. In a part with a pin of more than 32 bits, whole numbers are exact
however long they get (a division that leaves something over is not a whole
number: write \`(a - a % b) / b\`). Functions: V(pin) V(pin, pin) bit(x, n) min max abs sign sqrt exp
log log10 pow sin cos tan asin acos atan atan2 tanh floor ceil round
clamp(x, lo, hi) if(c, a, b); only in Logic: rising(pin) falling(pin) and
after(time, x), what x was that long ago. A time shorter than the circuit's time
step can't be seen.

## Tests (optional, but do write them)

What the part should do, tried out by the app from the top down on a bench of its
own; the part keeps its state from one line to the next. Each line sets pins or
parameters, waits, then (after \`->\`) says what must come of it.

    - VCC=5V -> I(VCC)<1mA
    - 1A=1 1B=0 -> 1Y=1
    - 1A=1 1B=1 -> 1Y=0 1Y<0.2V
    - CLK=pulse -> Q=1
    - IN=2.5V OUT=1kΩ wait 5m -> OUT=5V±2%
    - D=0xA5 WE=1 -> D=0xA5

Set a pin to \`0\` or \`1\` (a logic level: the voltage on VCC is a 1), a number (a
bus), a voltage (with its V), a current pushed in (\`10mA\`), a resistor to ground
(\`1kΩ\`), \`pulse\` (up and down again), a clock (\`1kHz\`) or \`open\`. Each line waits
1 ms, or as long as it says (\`wait 10m\`). Expect a level, a number, a voltage
(±5 % unless it says how much), \`z\` (undriven), or a limit with \`<\` or \`>\`;
\`I(pin)\` is the current into a pin. Supply pins that no line sets are connected:
VCC, VDD and V+ to 5 V, GND and VSS to 0 V, the rest of the pins to nothing.
\`step 1u\` alone on a line sets the time step (10 µs otherwise).
`;

/* ------------------------------------------------------------------ */
/* Formulas: a tiny language, compiled to closures (never eval)        */
/* ------------------------------------------------------------------ */

const Z_STATE = 'z';
const NUM_RE = /^(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?(?:meg|Meg|MEG|[TGMkKmuµμnpf])?$/;
const INT_RE = /^0[xX][\da-fA-F]+$|^0[bB][01]+$/;
const FORMULA_WORDS = new Set(['t', 'pi', 'true', 'false', 'z']);

/* known(name): is there a pin of this name (so that ~CLR is that pin, and not "not CLR"). */
function lexFormula(src, known = () => false) {
  const out = [];
  let i = 0;
  const s = String(src);
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '`') {
      const j = s.indexOf('`', i + 1);
      if (j < 0) throw new Error('a name in backticks has no closing backtick');
      out.push({ t: 'id', v: s.slice(i + 1, j), quoted: true }); i = j + 1; continue;
    }
    if (ch === '"') {
      const j = s.indexOf('"', i + 1);
      if (j < 0) throw new Error('“"” is missing');
      out.push({ t: 'text', v: s.slice(i + 1, j) }); i = j + 1; continue;
    }
    if (ch === '~') {
      const w = s.slice(i).match(/^~\w+/);
      if (w && known(w[0])) { out.push({ t: 'id', v: w[0], quoted: true }); i += w[0].length; continue; }
    }
    if (/[A-Za-z0-9_.µμ]/.test(ch)) {
      let j = i;
      while (j < s.length && /[A-Za-z0-9_.µμ]/.test(s[j])) j++;
      // an exponent's sign belongs to the number: 1e-3
      if (/^(?:\d+\.?\d*|\.\d+)[eE]$/.test(s.slice(i, j)) && /[-+]/.test(s[j]) && /\d/.test(s[j + 1] || '')) { j += 2; while (j < s.length && /\d/.test(s[j])) j++; }
      const w = s.slice(i, j), lit = s.slice(j).match(/^\[\d+\]/);
      if (lit && known(w + lit[0])) { out.push({ t: 'id', v: w + lit[0], quoted: true }); i = j + lit[0].length; continue; }      // (pins called A[0], A[1]…)
      if (INT_RE.test(w)) out.push({ t: 'num', v: Number(w), x: tidy(BigInt(w)) });
      else if (/^\d+$/.test(w)) out.push({ t: 'num', v: parseSI(w), x: tidy(BigInt(w)) });
      else if (NUM_RE.test(w)) out.push({ t: 'num', v: parseSI(w) });
      else out.push({ t: 'id', v: w });
      i = j; continue;
    }
    const two = s.slice(i, i + 2);
    if (['<=', '>=', '==', '!=', '&&', '||', '<<', '>>'].includes(two)) { out.push({ t: 'op', v: two }); i += 2; continue; }
    if ('+-*/%<>!&|^?:(),~[]{}'.includes(ch)) { out.push({ t: 'op', v: ch }); i++; continue; }
    throw new Error(`“${ch}” can’t be used in a formula`);
  }
  return out;
}

const FUNCS = {
  min: Math.min, max: Math.max, abs: Math.abs, sign: Math.sign, sqrt: (x) => Math.sqrt(Math.max(0, x)), exp: (x) => Math.exp(Math.min(x, 80)),
  log: (x) => Math.log(Math.max(x, 1e-300)), log10: (x) => Math.log10(Math.max(x, 1e-300)), pow: Math.pow, sin: Math.sin, cos: Math.cos, tan: Math.tan,
  asin: (x) => Math.asin(Math.max(-1, Math.min(1, x))), acos: (x) => Math.acos(Math.max(-1, Math.min(1, x))), atan: Math.atan, atan2: Math.atan2, tanh: Math.tanh,
  floor: Math.floor, ceil: Math.ceil, round: Math.round, clamp: (x, a, b) => Math.max(a, Math.min(b, x)),
  bit: (x, n) => bitsAt(x, Math.floor(n), 1),
};
const ARITY = { sign: 1, abs: 1, sqrt: 1, exp: 1, log: 1, log10: 1, pow: 2, sin: 1, cos: 1, tan: 1, asin: 1, acos: 1, atan: 1, atan2: 2, tanh: 1, floor: 1, ceil: 1, round: 1, clamp: 3, bit: 2 };
const truth = (v) => (v === Z_STATE ? 0 : v ? 1 : 0);
/** w bits of x from bit lo (a negative x as two's complement). */
function bitsAt(x, lo, w) {
  x = Math.floor(x);
  if (!Number.isFinite(x) || !(lo >= 0)) return 0;
  const v = Math.floor(x / 2 ** lo), m = 2 ** w;
  return ((v % m) + m) % m;
}
/* In a part with a pin of more than 32 bits, whole numbers are exact at any length: a number while that is exact, a BigInt
   beyond (tidy, js/digital.js). Parts without one work as they always did, to the last bit. */
const isWhole = (v) => typeof v === 'bigint' || (typeof v === 'number' && Number.isInteger(v));
function bitsExact(x, lo, w) {
  if (!(lo >= 0) || lo > 4096) return 0;
  if (typeof x !== 'bigint') { x = Math.floor(x); if (!Number.isFinite(x)) return 0; if (x >= 0 && w <= 52 && Number.isSafeInteger(x)) return Math.floor(x / 2 ** lo) % 2 ** w; x = BigInt(x); }
  return tidy(BigInt.asUintN(w, x >> BigInt(lo)));
}
function exactOp(op, a, b) {
  if (isWhole(a) && isWhole(b)) {
    const quick = typeof a === 'number' && typeof b === 'number';
    if (op === '+' || op === '-' || op === '*') {
      if (quick) { const r = op === '+' ? a + b : op === '-' ? a - b : a * b; if (Number.isSafeInteger(r)) return r; }
      const x = BigInt(a), y = BigInt(b); return tidy(op === '+' ? x + y : op === '-' ? x - y : x * y);
    }
    if ((op === '<<' || op === '>>') && b >= 0 && b <= 4096) return tidy(op === '<<' ? BigInt(a) << BigInt(b) : BigInt(a) >> BigInt(b));
    if ((op === '/' || op === '%') && !quick && b != 0) { const x = BigInt(a), y = BigInt(b); if (op === '%') return tidy(x % y); if (x % y === 0n) return tidy(x / y); }
  }
  a = Number(a); b = Number(b);
  return op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : op === '/' ? a / b : op === '%' ? a % b : op === '<<' ? a * 2 ** Math.floor(b) : Math.floor(a / 2 ** Math.floor(b));
}
const EXACT_FUNCS = {
  floor: (x) => x, ceil: (x) => x, round: (x) => x, abs: (x) => (x < 0 ? -x : x), min: (...a) => a.reduce((m, x) => (x < m ? x : m)), max: (...a) => a.reduce((m, x) => (x > m ? x : m)),
  clamp: (x, a, b) => { const y = x < b ? x : b; return y > a ? y : a; },
};

/*
 * Compile a formula. ctx: resolve(name) gives a function (env) => value for a bare name, or throws;
 * node(name) the index of a pin for V(); mem(name) a memory; edges (logic only) allows rising, falling and after.
 * Returns { fn(env), deps: the pins read through V() or as voltages }. What a formula gives says how many bits
 * it has, where that is known (fn.w), and whether it is a voltage (fn.volts: & and | then only ask if it is there).
 */
function compileFormula(src, ctx) {
  const toks = Array.isArray(src) ? src : lexFormula(src, (n) => !!ctx.known?.(n));
  let p = 0;
  const deps = new Set();
  const peek = () => toks[p], next = () => toks[p++];
  const isOp = (v) => toks[p] && toks[p].t === 'op' && toks[p].v === v;
  const expect = (v) => { if (!isOp(v)) throw new Error(`“${v}” is missing`); p++; };
  const exact = !!ctx.exact, bitsOf = exact ? bitsExact : bitsAt;
  const num = (x) => (x === Z_STATE ? NaN : typeof x === 'bigint' ? x : +x);
  const mark = (fn, w, volts) => { fn.w = w; fn.volts = !!volts; return fn; };
  const bin = (sub, ops, make) => () => {
    let a = sub();
    while (toks[p] && toks[p].t === 'op' && ops.includes(toks[p].v)) a = make(next().v, a, sub());
    return a;
  };
  const arith = (f) => (op, l, r) => mark(exact ? (env) => exactOp(op, num(l(env)), num(r(env))) : (env) => f(op, num(l(env)), num(r(env))), undefined, l.volts || r.volts);
  const both = (l, r) => (l.w && r.w ? Math.max(l.w, r.w) : undefined);
  const whole = (v) => typeof v === 'number' && Number.isInteger(v);
  // (exact: a long or negative one as a BigInt; Boolean logic on those is the same)
  const long = (v) => typeof v === 'bigint' || v < 0 || v > 4294967295;
  const bitwise = (ints, bools) => (op, l, r) => {
    if (op.length > 1 || l.volts || r.volts || !ctx.edges || both(l, r) === 1) return mark((env) => bools(truth(l(env)), truth(r(env))), 1);
    return mark((env) => { const a = l(env), b = r(env); if (exact && isWhole(a) && isWhole(b) && (long(a) || long(b))) return tidy(ints(BigInt(a), BigInt(b))); return whole(a) && whole(b) ? ints(a, b) >>> 0 : bools(truth(a), truth(b)); }, both(l, r));
  };
  const pinArg = (a, fname) => {
    if (!a || a.t !== 'id') throw new Error(`“${fname}” is written ${fname}(pin)`);
    const k = ctx.node(a.v);
    if (k < 0) throw new Error(`there is no pin “${a.v}”`);
    if (ctx.width?.(k) > 1) throw new Error(`“${a.v}” is a bus, not a single pin`);
    return k;
  };
  /** [n], [n:m] or [formula] after something: which bits. */
  const slice = () => {
    if (toks[p]?.t === 'num' && toks[p + 1]?.v === ':' && toks[p + 1].t === 'op' && toks[p + 2]?.t === 'num') {
      const hi = toks[p].v, lo = toks[p + 2].v;
      p += 3; expect(']');
      if (!(hi >= lo && whole(hi) && whole(lo))) throw new Error(`“[${hi}:${lo}]” is written [${lo}:${hi}]`);
      return { lo: () => lo, w: hi - lo + 1 };
    }
    const at = ternary();
    expect(']');
    return { lo: (env) => Math.floor(Number(num(at(env)))), w: 1 };
  };
  const post = (e) => {
    while (isOp('[')) {
      p++;
      const s = slice(), x = e;
      if (!ctx.edges) throw new Error('[ ] only works in the Logic section');
      e = mark((env) => bitsOf(num(x(env)), s.lo(env), s.w), s.w);
    }
    return e;
  };
  const primary = () => {
    const t = next();
    if (!t) throw new Error('the formula ends too soon');
    if (t.t === 'num') { const v = exact ? t.x ?? t.v : t.v; return () => v; }
    if (t.t === 'text') { const v = t.v; return () => v; }
    if (t.t === 'op' && t.v === '(') { const e = ternary(); expect(')'); return post(e); }
    if (t.t === 'op' && t.v === '{') {
      const items = [];
      do { items.push(ternary()); } while (isOp(',') && ++p);
      expect('}');
      if (items.some((e) => !e.w)) throw new Error('“{ }” needs a number of bits: write x[3:0]');
      if (exact) return post(mark((env) => tidy(items.reduce((v, e) => (v << BigInt(e.w)) | BigInt(bitsExact(num(e(env)) || 0, 0, e.w)), 0n)), items.reduce((n, e) => n + e.w, 0)));
      return post(mark((env) => items.reduce((v, e) => v * 2 ** e.w + bitsAt(num(e(env)) || 0, 0, e.w), 0), items.reduce((n, e) => n + e.w, 0)));
    }
    if (t.t === 'op' && (t.v === '-' || t.v === '+')) { const e = primary(); return t.v === '-' ? mark((env) => -num(e(env)), undefined, e.volts) : e; }
    if (t.t === 'op' && t.v === '!') { const e = primary(); return mark((env) => (truth(e(env)) ? 0 : 1), 1); }
    if (t.t === 'op' && t.v === '~') {
      const e = primary(), w = e.w;
      if (!w) throw new Error('“~” needs a number of bits: write x[3:0]');
      if (exact) return mark((env) => tidy((1n << BigInt(w)) - 1n - BigInt(bitsExact(num(e(env)) || 0, 0, w))), w);
      return mark((env) => 2 ** w - 1 - bitsAt(num(e(env)) || 0, 0, w), w);
    }
    if (t.t !== 'id') throw new Error(`“${t.v}” is out of place`);
    const name = t.v;
    if (isOp('(') && !t.quoted) {
      p++;
      if (name === 'V' || name === 'rising' || name === 'falling') {
        const args = [];
        if (!isOp(')')) do args.push(next()); while (isOp(',') && ++p);
        expect(')');
        if (name === 'V') {
          const ks = args.map((a) => { const k = pinArg(a, 'V'); deps.add(k); return k; });
          if (ks.length === 1) { const a = ks[0]; return mark((env) => env.V(a), undefined, true); }
          if (ks.length === 2) { const [a, b] = ks; return mark((env) => env.V(a) - env.V(b), undefined, true); }
          throw new Error('“V” is written V(pin, pin)');
        }
        if (!ctx.edges) throw new Error(`${name}() only works in the Logic section`);
        if (args.length !== 1) throw new Error(`“${name}” is written ${name}(pin)`);
        const k = pinArg(args[0], name);
        return mark(name === 'rising' ? (env) => env.rising(k) : (env) => env.falling(k), 1);
      }
      const args = [];
      if (!isOp(')')) do args.push(ternary()); while (isOp(',') && ++p);
      expect(')');
      if (name === 'if') { if (args.length !== 3) throw new Error('“if” is written if(c, a, b)'); const [c, a, b] = args; return mark((env) => (truth(c(env)) ? a(env) : b(env)), both(a, b), a.volts || b.volts); }
      if (name === 'after') {
        if (!ctx.edges) throw new Error('after() only works in the Logic section');
        if (args.length !== 2) throw new Error('“after” is written after(time, x)');
        const [d, x] = args, site = ctx.sites = (ctx.sites || 0) + 1;
        return mark((env) => env.after(site, Number(num(d(env))), x(env)), x.w, x.volts);
      }
      const f = Object.hasOwn(FUNCS, name) ? FUNCS[name] : null;
      if (!f) throw new Error(`there is no function “${name}”`);
      if (ARITY[name] ? args.length !== ARITY[name] : !args.length) throw new Error(`“${name}” is written ${name}(${name === 'clamp' ? 'x, lo, hi' : name === 'bit' ? 'x, n' : ARITY[name] === 1 ? 'x' : 'a, b'})`);
      if (exact) { const g = Object.hasOwn(EXACT_FUNCS, name) ? EXACT_FUNCS[name] : null; return mark((env) => { const v = args.map((a) => num(a(env))); return name === 'bit' ? bitsExact(v[0], Math.floor(Number(v[1])), 1) : g && v.some((x) => typeof x === 'bigint') ? g(...v) : f(...v.map(Number)); }, name === 'bit' ? 1 : undefined, args.some((a) => a.volts)); }
      return mark((env) => f(...args.map((a) => num(a(env)))), name === 'bit' ? 1 : undefined, args.some((a) => a.volts));
    }
    const M = ctx.mem?.(name);
    if (M) {
      if (!isOp('[')) throw new Error(`“${name}” is written ${name}[address]`);
      p++;
      const at = ternary();
      expect(']');
      return post(mark((env) => env.word(name, Number(num(at(env))))));
    }
    if (!t.quoted) {
      if (name === 'pi') return () => Math.PI;
      if (name === 'true') return mark(() => 1, 1);
      if (name === 'false') return mark(() => 0, 1);
      if (name === 'z') return () => Z_STATE;
      if (name === 't') return (env) => env.t;
    }
    return post(ctx.resolve(name, deps, mark));
  };
  const mul = bin(primary, ['*', '/', '%'], arith((op, a, b) => (op === '*' ? a * b : op === '/' ? a / b : a % b)));
  const add = bin(mul, ['+', '-'], arith((op, a, b) => (op === '+' ? a + b : a - b)));
  const shift = bin(add, ['<<', '>>'], arith((op, a, b) => (op === '<<' ? a * 2 ** Math.floor(b) : Math.floor(a / 2 ** Math.floor(b)))));
  const rel = bin(shift, ['<', '<=', '>', '>='], (op, l, r) => mark((env) => { const a = num(l(env)), b = num(r(env)); return +(op === '<' ? a < b : op === '<=' ? a <= b : op === '>' ? a > b : a >= b); }, 1));
  const same = (a, b) => a === b || (a !== '' && b !== '' && num(a) === num(b));
  const eq = bin(rel, ['==', '!='], (op, l, r) => mark((env) => +(same(l(env), r(env)) === (op === '==')), 1));
  const and = bin(eq, ['&', '&&'], bitwise((a, b) => a & b, (a, b) => a & b));
  const xor = bin(and, ['^'], bitwise((a, b) => a ^ b, (a, b) => a ^ b));
  const or = bin(xor, ['|', '||'], bitwise((a, b) => a | b, (a, b) => a | b));
  function ternary() {
    const c = or();
    if (!isOp('?')) return c;
    p++;
    const a = ternary(); expect(':'); const b = ternary();
    return mark((env) => (truth(c(env)) ? a(env) : b(env)), both(a, b), a.volts || b.volts);
  }
  const fn = ternary();
  if (p < toks.length) throw new Error(`“${peek().v}” is out of place`);
  return { fn, deps };
}

/* ------------------------------------------------------------------ */
/* Reading a part file                                                 */
/* ------------------------------------------------------------------ */

const PART_SECTIONS = ['parameters', 'pins', 'symbol', 'netlist', 'logic', 'memory', 'equations', 'tests'];
/* The custom parts a part is made of travel inside its file, after everything else. */
const CARRY_HEAD = '## Parts inside', CARRY_RE = /(?:^|\n)## Parts inside[ \t]*\n/;
function uncarry(text) {
  const src = String(text).replace(/\r\n?/g, '\n'), m = src.match(CARRY_RE);
  if (!m) return { text: src, inside: [] };
  const inside = [...src.slice(m.index + m[0].length).matchAll(/^~~~~part[ \t]*\n([\s\S]*?)\n~~~~[ \t]*$/gm)].map((q) => q[1] + '\n');
  return { text: src.slice(0, m.index).replace(/\n+$/, '\n'), inside };
}
const carryWith = (text, inside) => (inside.length ? `${text.replace(/\n+$/, '')}\n\n${CARRY_HEAD}\n\nThe custom parts this one is made of, so that it works anywhere.\n\n${inside.map((t) => `~~~~part\n${t.replace(/\n+$/, '')}\n~~~~`).join('\n\n')}\n` : text);

/** { meta, metaAt, sections: { name: [{ s: the line, n: its number }] }, heads: { name: its line }, inside }. Lines are counted from 1. */
function splitPart(text) {
  const { text: src, inside } = uncarry(text);
  const meta = {}, metaAt = {}, sections = {}, heads = {};
  const lines = src.split('\n');
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  if (/^\s*---\s*$/.test(lines[i] || '')) {
    const end = lines.findIndex((l, j) => j > i && /^---\s*$/.test(l));
    if (end > 0) {
      for (let j = i + 1; j < end; j++) {
        const k = lines[j].match(/^\s*([A-Za-z][\w-]*)\s*:\s*(.*?)\s*$/);
        if (k) { meta[k[1].toLowerCase()] = k[2].replace(/\s{2,}\(.*\)\s*$/, ''); metaAt[k[1].toLowerCase()] = j + 1; }
      }
      i = end + 1;
    }
  }
  let cur = null;
  for (; i < lines.length; i++) {
    const raw = lines[i], h = raw.match(/^\s*#{2,4}\s+(.+?)\s*$/);
    if (h) {
      const name = h[1].toLowerCase().replace(/[^a-z ]/g, '').trim();
      cur = PART_SECTIONS.find((k) => (k === 'memory' || k === 'tests' ? name === k : name.startsWith(k))) || null;
      if (cur) { sections[cur] ||= []; heads[cur] ||= i + 1; }
      continue;
    }
    if (!cur) continue;
    const line = raw.replace(/(?:^|\s+)\/\/.*$/, '').replace(/^\s*```.*$/, '').trim();
    if (line) sections[cur].push({ s: line, n: i + 1 });
  }
  return { meta, metaAt, sections, heads, inside };
}
const partTitle = (text) => (splitPart(text).meta.name || 'Part').slice(0, 80);
/** The same file with another name (and, for a copy, a new id). */
function retitlePart(text, name, newId) {
  let src = String(text).replace(/\r\n?/g, '\n');
  if (!/^\s*---\n[\s\S]*?\n---/.test(src)) src = `---\nname: Part\n---\n\n` + src;
  src = setPartMeta(src, 'name', name);
  if (newId) src = setPartMeta(src, 'id', newPartId());
  return src;
}
/** One value of the header (empty: taken out). */
function setPartMeta(text, key, value) {
  const lines = String(text).split('\n'), at = splitPart(text).metaAt[key];
  if (at) { if (value === '' && key !== 'name') lines.splice(at - 1, 1); else lines[at - 1] = `${key}: ${value}`; return lines.join('\n'); }
  if (value === '') return text;
  const open = lines.findIndex((l) => l.trim());
  if (/^\s*---\s*$/.test(lines[open] || '')) { const end = lines.findIndex((l, j) => j > open && /^---\s*$/.test(l)); lines.splice(key === 'id' ? open + 1 : end > 0 ? end : open + 1, 0, `${key}: ${value}`); return lines.join('\n'); }
  return `---\n${key}: ${value}\n---\n\n${text}`;
}
const newPartId = () => Math.random().toString(36).slice(2, 10);
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'part';

const LOGIC_LINE = /^(?:[-*]\s+)?(\{[^}]*\}|`[^`]+`(?:\s*\[.*?\])?|[^\s=[{]+(?:\s*\[.*?\])?)\s*=(?!=)\s*(.+)$/;
const SPECIAL = ['high', 'low', 'threshold', 'rout', 'delay'];
const unquote = (s) => s.replace(/^`|`$/g, '');
const paramValue = (v) => (typeof v === 'boolean' ? +v : typeof v === 'string' && NUM_RE.test(v) ? parseSI(v) : v ?? 0);

/** A parameter's line: { key, label, def, unit, type… } or an Error. */
function readParam(line) {
  const m = line.match(/^[-*]\s*([A-Za-z_]\w*)\s*:\s*(.*?)\s*=\s*(.+)$/);
  if (!m) return new Error(`can’t read “${line}”`);
  const [, key, label0, rest0] = m, label = label0 || key;
  if (FORMULA_WORDS.has(key)) return new Error(`“${key}” means something else in formulas: choose another name`);
  const q = rest0.match(/^"([^"]*)"$/);
  if (q) return { key, label, def: q[1], type: 'text' };
  const br = rest0.match(/^(.*?)\s*\[([^\]]*)\]\s*$/), rest = (br ? br[1] : rest0).trim();
  const lim = br && br[2].match(/^\s*(\S+)\s*(?:to|…|\.\.)\s*(\S+)\s*$/);
  if (br && !lim) {
    const options = br[2].split(/[,|]/).map((o) => o.trim().replace(/^"|"$/g, '')).filter(Boolean);
    const d = rest.replace(/^"|"$/g, '');
    if (options.length < 2) return new Error(`“[${br[2]}]” is written [slow, fast]`);
    if (!options.includes(d)) return new Error(`“${d}” isn’t one of the options`);
    return { key, label, def: d, type: 'select', options };
  }
  if (/^(on|off)$/i.test(rest)) return { key, label, def: /^on$/i.test(rest), type: 'bool' };
  const w = rest.match(/^(\S+)\s*(.*)$/) || ['', '', ''], v = parseSI(w[1]);
  if (!Number.isFinite(v)) return new Error(`“${w[1]}” isn’t a number`);
  const p = { key, label, def: v, unit: w[2].trim() || undefined };
  if (lim) {
    p.min = parseSI(lim[1]); p.max = parseSI(lim[2]);
    if (!(p.min < p.max)) return new Error(`“[${br[2]}]” is written [0 to 100]`);
    p.def = Math.max(p.min, Math.min(p.max, v));
  }
  return p;
}
/** A pin's line: { num, name, w, side, pos, x, y, kind } or an Error. */
function readPin(line) {
  const m = line.match(/^[-*]\s*(\S+)\s+(\S+)\s+(left|right|top|bottom|at)\b\s*(.*)$/i);
  if (!m) return new Error(`can’t read “${line}”`);
  const pin = { num: m[1], name: unquote(m[2]), w: 1, side: m[3].toLowerCase(), pos: null, x: 0, y: 0, kind: 'passive' };
  const rest = m[4].trim().split(/\s+/).filter(Boolean);
  if (pin.side === 'at') {
    const x = parseFloat(rest[0]), y = parseFloat(rest[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return new Error('“at” is written at 0 2');
    pin.x = Math.round(x); pin.y = Math.round(y); rest.splice(0, 2);
  } else if (rest.length && /^\d+$/.test(rest[0])) pin.pos = +rest.shift();
  if (rest.length) pin.kind = rest[0].toLowerCase();
  return pin;
}

/* The custom part of a name, among those a file carries and those there are. */
function customNamed(name, carried) {
  const n = name.toLowerCase(), mine = carried.find((d) => d.name.toLowerCase() === n);
  if (mine) return TYPES[mine.type] || mine;                                    // (the library's version, where it has it)
  const all = Object.values(TYPES).filter((d) => d.custom && !d.type.startsWith('x:~') && d.name.toLowerCase() === n);
  return all.find((d) => d.library) || all[0] || null;
}
const propsFrom = (d) => Object.fromEntries(d.props.map((p) => [p.key, p.def]));

/*
 * Turn a part file into a part type. Returns { def, errors, warnings, notes, meta }: errors are the lines that
 * were skipped, with why; warnings what looks forgotten; notes both, as { line, where, msg, warn } (shown in
 * the part editor). opt.type: the type to make it (else by its id).
 */
function compilePart(text, opt = {}) {
  const notes = [];
  const { meta, metaAt, sections, heads, inside } = splitPart(text);
  let line = 0;
  const err = (where, e) => notes.push({ line, where, msg: e && e.message ? e.message : String(e) });
  const warn = (where, msg) => notes.push({ line, where, msg, warn: true });
  const each = (sec, f) => { for (const l of sections[sec] || []) { line = l.n; f(l.s); } line = 0; };
  const name = (meta.name || '').trim() || 'Part';
  const id = (meta.id || '').trim() || 'h' + hashText(name);
  const type = opt.type || 'x:' + id.replace(/[^\w-]/g, '').slice(0, 40);
  const own = 'x:' + id.replace(/[^\w-]/g, '').slice(0, 40);
  // (the parts it carries, each made of those before it)
  const carried = [...(opt.carried || [])];
  if (!opt.carried) for (const t of inside) { const q = compilePart(t, { carried }); carried.push(q.def); for (const e of q.errors) err('Parts inside', `${q.def.name}: ${e}`); }

  // Parameters
  const props = [];
  each('parameters', (s) => {
    const p = readParam(s);
    if (p instanceof Error) { err('Parameters', p); return; }
    if (props.some((q) => q.key === p.key)) { err('Parameters', `the name “${p.key}” is taken`); return; }
    props.push({ ...p, line });
  });
  const paramIx = new Set(props.map((p) => p.key)), usedParams = new Set([...(meta.label || '').matchAll(/\{(\w+)\}/g)].map((m) => m[1]));
  const param = (n) => { usedParams.add(n); return (env) => env.param(n); };

  // Pins. (Written A[0], A[1]… they are single pins of those names; alone, D[8] or D[7:0] is a bus.)
  const pins = [];
  each('pins', (s) => { const p = readPin(s); if (p instanceof Error) err('Pins', p); else pins.push({ ...p, line }); });
  const stem = (n) => n.replace(/\[[\d:]+\]$/, ''), stems = {};
  for (const p of pins) if (/\[[\d:]+\]$/.test(p.name)) stems[stem(p.name)] = (stems[stem(p.name)] || 0) + 1;
  for (const p of pins) {
    const m = p.name.match(/^(.+)\[(?:(\d+):0|(\d+))\]$/);
    if (!m || stems[m[1]] > 1) continue;
    const w = m[2] !== undefined ? +m[2] + 1 : +m[3];
    line = p.line;
    if (w > BUS_MAX) err('Pins', `“${p.name}”: from 2 to 64`);
    else if (w > 1) { p.name = m[1]; p.w = w; }
  }
  const pinIx = new Map();
  for (let i = 0; i < pins.length; i++) {
    const p = pins[i], k = pinIx.get(p.name);
    if (k === undefined) pinIx.set(p.name, i);
    else if (p.w > 1 || pins[k].w > 1) { line = p.line; err('Pins', `the name “${p.name}” is taken`); pins.splice(i--, 1); }
    else p.twin = k;
  }
  line = heads.pins || 0;
  if (!pins.length) err('Pins', 'the part has no pins');
  const hasBus = pins.some((p) => p.w > 1), exact = pins.some((p) => p.w > 32);

  // Where the side pins go, and the body's size.
  const sides = { left: [], right: [], top: [], bottom: [] };
  for (const p of pins) if (p.side !== 'at') sides[p.side].push(p);
  for (const list of Object.values(sides)) {                // left out: every 2 steps (2, 4, 6…)
    const used = new Set(list.filter((p) => p.pos).map((p) => p.pos));
    let n = 2;
    for (const p of list) { if (p.pos) continue; while (used.has(n)) n += 2; p.pos = n; used.add(n); }
    const at = new Map();
    for (const p of list) { line = p.line; if (at.has(p.pos)) warn('Pins', `“${p.name}” is in the same place as “${at.get(p.pos)}”`); else at.set(p.pos, p.name); }
  }
  const shownName = (p) => p.name + (p.w > 1 ? `[${p.w}]` : '');
  const maxPos = (l) => l.reduce((a, p) => Math.max(a, p.pos), 0);
  const nameW = (l) => l.reduce((a, p) => Math.max(a, textW(shownName(p), 0.7)), 0);
  let W = Math.max(4, maxPos(sides.top) + 2, maxPos(sides.bottom) + 2, Math.ceil(nameW(sides.left) + nameW(sides.right) + 1.6));
  let H = Math.max(2, maxPos(sides.left) + 2, maxPos(sides.right) + 2);
  W += W % 2; H += H % 2;
  const sz = (meta.size || '').match(/(\d+)\s*[x×*]\s*(\d+)/);
  if (sz) { W = Math.max(1, +sz[1]); H = Math.max(1, +sz[2]); }
  for (const p of pins) {
    if (p.side === 'left') { p.x = -2; p.y = p.pos; p.ex = 0; p.ey = p.pos; }
    else if (p.side === 'right') { p.x = W + 2; p.y = p.pos; p.ex = W; p.ey = p.pos; }
    else if (p.side === 'top') { p.x = p.pos; p.y = -2; p.ex = p.pos; p.ey = 0; }
    else if (p.side === 'bottom') { p.x = p.pos; p.y = H + 2; p.ex = p.pos; p.ey = H; }
  }

  // Symbol
  const cmds = [];
  const nums = (a) => a.map(Number);
  if (!sections.symbol) cmds.push({ op: 'box' });
  each('symbol', (s) => {
    const words = s.match(/"[^"]*"|\S+/g) || [];
    const op = (words[0] || '').toLowerCase(), a = words.slice(1), ok = nums(a).every(Number.isFinite);
    const add = (c) => cmds.push({ ...c, line });
    if (op === 'box') add({ op });
    else if (op === 'rect' && a.length === 4 && ok) add({ op, v: nums(a) });
    else if ((op === 'line' || op === 'poly') && a.length >= 4 && a.length % 2 === 0 && ok) add({ op, v: nums(a) });
    else if (op === 'circle' && a.length === 3 && ok) add({ op, v: nums(a) });
    else if (op === 'arc' && a.length === 5 && ok) add({ op, v: nums(a) });
    else if (op === 'text' && a.length >= 3 && /^".*"$/.test(a[0]) && Number.isFinite(+a[1]) && Number.isFinite(+a[2])) {
      const size = a[3] && Number.isFinite(+a[3]) ? +a[3] : 0.7;
      const align = ['left', 'center', 'right'].includes((a[4] || a[3] || '').toLowerCase()) ? (a[4] || a[3]).toLowerCase() : 'center';
      add({ op, s: a[0].slice(1, -1), x: +a[1], y: +a[2], size, align });
    } else if (op === 'builtin' && a[0] && Object.hasOwn(TYPES, a[0]) && !TYPES[a[0]].custom) add({ op, type: a[0] });
    else if (op === 'builtin') err('Symbol', `there is no part “${a[0] || ''}”`);
    else err('Symbol', `can’t read “${s}”`);
  });

  // Bounds: the body (when drawn as a box), the pins and everything drawn.
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  const grow = (x, y) => { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y); };
  for (const p of pins) grow(p.x, p.y);
  for (const c of cmds) {
    if (c.op === 'box') { grow(0, 0); grow(W, H); }
    else if (c.op === 'circle' || c.op === 'arc') { grow(c.v[0] - c.v[2], c.v[1] - c.v[2]); grow(c.v[0] + c.v[2], c.v[1] + c.v[2]); }
    else if (c.op === 'text') { const w = textW(c.s, c.size); const l = c.align === 'left' ? c.x : c.align === 'right' ? c.x - w : c.x - w / 2; grow(l, c.y - c.size / 2); grow(l + w, c.y + c.size / 2); }
    else if (c.op === 'builtin') { const d = TYPES[c.type]; const b = typeof d.box === 'function' ? d.box({ props: defaultProps(c.type), type: c.type }) : d.box; if (b) { grow(b[0], b[1]); grow(b[2], b[3]); } }
    else for (let i = 0; i < c.v.length; i += 2) grow(c.v[i], c.v[i + 1]);
  }
  if (!Number.isFinite(x1)) { x1 = 0; y1 = 0; x2 = W; y2 = H; }
  // The part's own origin near its middle (so it turns about it), on the grid.
  const ox = Math.round((x1 + x2) / 2), oy = Math.round((y1 + y2) / 2);
  const box = [x1 - ox - 0.2, y1 - oy - 0.2, x2 - ox + 0.2, y2 - oy + 0.2];
  const terms = pins.map((p) => [p.x - ox, p.y - oy]);

  // Memories
  const mems = new Map();
  let last = null;
  each('memory', (s) => {
    const m = s.match(/^[-*]\s*([A-Za-z_]\w*)\s*\[\s*(\w+)\s*\]\s*(?:=\s*(.*))?$/);
    let vals = s;
    if (m) {
      last = null;
      const size = INT_RE.test(m[2]) ? Number(m[2]) : parseInt(m[2], 10);
      if (!(size >= 1 && size <= 65536)) { err('Memory', `“${m[1]}”: from 1 to 65536`); return; }
      if (pinIx.has(m[1]) || paramIx.has(m[1]) || mems.has(m[1]) || FORMULA_WORDS.has(m[1]) || SPECIAL.includes(m[1])) { err('Memory', `the name “${m[1]}” is taken`); return; }
      last = { name: m[1], size, words: [], line }; mems.set(m[1], last); vals = m[3] || '';
    } else if (/^[-*]\s/.test(s) || !last) { err('Memory', `can’t read “${s}”`); return; }
    for (const w of vals.split(/[\s,]+/).filter(Boolean)) {
      const v = exact && (INT_RE.test(w) || /^\d+$/.test(w)) ? tidy(BigInt(w)) : INT_RE.test(w) ? Number(w) : NUM_RE.test(w.replace(/^-/, '')) ? parseSI(w) : NaN;
      if (!Number.isFinite(Number(v))) { err('Memory', `“${w}” isn’t a number`); return; }
      if (last.words.length >= last.size) { err('Memory', `“${last.name}” has more values than its ${last.size} words`); return; }
      last.words.push(v);
    }
  });
  for (const m of mems.values()) { if (exact) m.init = Array.from({ length: m.size }, (_, i) => m.words[i] ?? 0); else { m.init = new Float64Array(m.size); m.init.set(m.words); } }

  // Formulas
  const usedPins = new Set();
  const pinOf = (n) => { if (!pinIx.has(n)) return -1; const k = pinIx.get(n); usedPins.add(k); return k; };
  const known = (n) => pinIx.has(n), width = (k) => pins[k].w, mem = (n) => (mems.has(n) && !pinIx.has(n) ? mems.get(n) : null);
  const logic = [], logicVars = new Set(), assigned = new Set(), rails = {}, read = [];
  /** What a line of logic sets: a list of { pin | value | mem, at, w }, the highest bits first. */
  const targets = (src) => {
    const t = src.trim();
    if (t[0] === '{') return t.slice(1, -1).split(',').flatMap(targets);
    if (pinIx.has(unquote(t))) { const k = pinOf(unquote(t)); return [{ pin: k, w: pins[k].w }]; }
    const m = t.match(/^(`[^`]+`|[^\s[]+)(?:\s*\[(.*)\])?$/);
    if (!m) throw new Error(`can’t read “${t}”`);
    const n = unquote(m[1]), k = pinIx.has(n) ? pinOf(n) : -1, sl = m[2] !== undefined && m[2].match(/^\s*(\d+)\s*:\s*(\d+)\s*$/), M = mem(n);
    if (M) { if (m[2] === undefined) throw new Error(`“${n}” is written ${n}[address]`); return [{ mem: n, at: m[2] }]; }
    if (m[2] === undefined) return [{ value: n, w: 0 }];
    if (k >= 0 && pins[k].w === 1) throw new Error(`“${n}” is a single pin, not a bus`);
    if (sl && +sl[1] < +sl[2]) throw new Error(`“${t}” is written ${m[1]}[${sl[2]}:${sl[1]}]`);
    const o = sl ? { lo: +sl[2], w: +sl[1] - +sl[2] + 1 } : /^\s*\d+\s*$/.test(m[2]) ? { lo: +m[2], w: 1 } : { at: m[2], w: 1 };
    if (k >= 0 && o.lo + o.w > pins[k].w) throw new Error(`“${n}” has only ${pins[k].w} bits`);
    return [{ ...(k >= 0 ? { pin: k } : { value: n }), ...o, part: true }];
  };
  each('logic', (s) => {
    const m = s.match(LOGIC_LINE);
    if (!m) { err('Logic', `can’t read “${s}”`); return; }
    try {
      const ts = targets(m[1]);
      for (const t of ts) {
        if (t.pin !== undefined) assigned.add(t.pin);
        else if (t.value !== undefined) {
          if (paramIx.has(t.value)) throw new Error(`“${t.value}” is a parameter: it can’t be set here`);
          if (!/^[A-Za-z_~]\w*$/.test(t.value) && !/^\d+[A-Za-z_]\w*$/.test(t.value) && m[1][0] !== '`') throw new Error(`can’t read “${s}”`);
          if (FORMULA_WORDS.has(t.value)) throw new Error(`“${t.value}” means something else in formulas: choose another name`);
          logicVars.add(t.value);
        }
      }
      read.push({ ts, rhs: m[2], line, many: m[1].trim()[0] === '{' });
    } catch (e) { err('Logic', e); }
  });
  const nothing = (n) => new Error(pinIx.has('~' + n) ? `the pin is called “~${n}”` : `“${n}” isn’t a pin, a parameter or a value set here`);
  const logicCtx = {
    edges: true, exact, node: pinOf, known, width, mem, sites: 0,
    resolve: (n, deps, mark) => {
      if (pinIx.has(n)) {
        const k = pinOf(n), w = pins[k].w;
        if (w > 1) return mark(assigned.has(k) ? (env) => env.busOut(k) : (env) => env.bus(k), w);
        return mark(assigned.has(k) ? (env) => env.out(k) : (env) => env.bool(k), 1);      // (an output reads back what it drives)
      }
      if (logicVars.has(n)) return (env) => env.get(n);
      if (paramIx.has(n)) return param(n);
      if (SPECIAL.includes(n)) return (env) => env.special(n);
      throw nothing(n);
    },
  };
  for (const q of read) {
    line = q.line;
    try {
      const f = compileFormula(q.rhs, logicCtx);
      for (const t of q.ts) if (t.at !== undefined) t.lo = compileFormula(t.at, logicCtx).fn;
      const one = q.ts.length === 1 && q.ts[0].value, rail = q.rhs.match(/^V\(\s*(`[^`]+`|[^\s(),]+)\s*\)$/);
      if ((one === 'high' || one === 'low') && rail && pinIx.has(unquote(rail[1]))) rails[one] = pinIx.get(unquote(rail[1]));
      logic.push({ ts: q.ts, fn: f.fn, many: q.many });
    } catch (e) { err('Logic', e); }
  }
  // (a level set twice, in different ways, is no plain supply pin)
  for (const n of ['high', 'low']) if (read.filter((q) => q.ts.some((t) => t.value === n)).length > 1) delete rails[n];
  const eqs = [];
  const eqCtx = {
    exact, node: pinOf, known, width, mem,
    resolve: (n, deps, mark) => {
      if (pinIx.has(n)) { const k = pinOf(n); if (pins[k].w > 1) throw new Error(`“${n}” is a bus, not a single pin`); deps.add(k); return mark((env) => env.V(k), undefined, true); }
      if (logicVars.has(n)) return (env) => env.get(n);
      if (paramIx.has(n)) return param(n);
      throw nothing(n);
    },
  };
  each('equations', (s) => {
    const m = s.match(/^(?:[-*]\s+)?([VI])\s*\(\s*(`[^`]+`|[^,\s)]+)\s*(?:,\s*(`[^`]+`|[^\s)]+)\s*)?\)\s*=\s*(.+)$/);
    if (!m) { err('Equations', `can’t read “${s}”`); return; }
    const a = pinOf(unquote(m[2])), b = m[3] ? pinOf(unquote(m[3])) : -1;
    if (a < 0 || (m[3] && b < 0)) { err('Equations', `there is no pin “${unquote(a < 0 ? m[2] : m[3])}”`); return; }
    if ([a, b].some((k) => k >= 0 && pins[k].w > 1)) { err('Equations', `“${pins[pins[a].w > 1 ? a : b].name}” is a bus, not a single pin`); return; }
    try { const f = compileFormula(m[4], eqCtx); eqs.push({ kind: m[1], a, b, fn: f.fn, deps: [...f.deps] }); }
    catch (e) { err('Equations', e); }
  });

  // Netlist
  const nets = [], uses = new Set(), nodeUse = new Map();
  const valCtx = { node: () => -1, resolve: (n) => { if (paramIx.has(n)) return param(n); throw nothing(n); } };
  each('netlist', (s) => {
    const words = s.replace(/^[-*]\s+/, '').match(/(?:"[^"]*"|\{[^}]*\}|[^\s"{])+/g) || [];
    let [tname, ref, ...rest] = words;
    if (!tname) { err('Netlist', `can’t read “${s}”`); return; }
    const plain = unquote(tname.replace(/^"|"$/g, ''));
    let d = tname[0] === '"' || !Object.hasOwn(TYPES, tname) ? null : TYPES[tname];
    const alias = !d && Object.hasOwn(TYPE_ALIASES, tname) && TYPE_ALIASES[tname];             // (a part that became another: what it is set to comes first)
    if (alias) { d = TYPES[alias[0]]; rest = [...Object.entries(alias[1]).map(([k, v]) => `${k}=${v}`), ...rest]; }
    if (d && (d.custom || d.hidden || d.annotation || d.hasSheet || d.board || d.type === 'text')) d = null;
    if (!d) d = customNamed(plain, carried);
    if (!d) { err('Netlist', `there is no part “${plain}”`); return; }
    if (d.custom && (d.type === own || d.name === name || partsWithin(d).has(own))) { err('Netlist', `“${d.name}” can’t be inside itself`); return; }
    if (!ref || /=/.test(ref)) { err('Netlist', `can’t read “${s}”`); return; }
    if (nets.some((n) => n.ref === ref)) { err('Netlist', `the name “${ref}” is taken`); return; }
    const nodes = rest.filter((w) => !/=/.test(w)).map(unquote), sets = rest.filter((w) => /=/.test(w));
    const vals = [], sets0 = propsFrom(d), penv = { param: (k) => paramValue(props.find((p) => p.key === k)?.def) };
    let ok = true;
    for (const st of sets) {
      const [k, ...vv] = st.split('='), v = vv.join('=');
      const pd = d.props.find((q) => q.key === k);
      if (!pd) { err('Netlist', `“${plain}” has no value “${k}”`); ok = false; continue; }
      if (/^\{.*\}$/.test(v)) { try { const f = compileFormula(v.slice(1, -1), valCtx); vals.push({ k, fn: pd.type === 'bool' ? (env) => !!truth(f.fn(env)) : pd.type === 'select' || pd.type === 'text' ? (env) => String(f.fn(env)) : f.fn }); } catch (e) { err('Netlist', e); ok = false; continue; } }
      else if (pd.type === 'select') {
        const w = v.replace(/^"|"$/g, ''), o = (pd.options || []).map((x) => (typeof x === 'object' ? x.value : x));
        if (o.length && !o.map(String).includes(w)) { err('Netlist', `“${k}” is one of ${o.join(', ')}`); ok = false; continue; }
        vals.push({ k, fn: () => w });
      } else if (pd.type === 'text' || pd.type === 'multiline') { const w = v.replace(/^"|"$/g, ''); vals.push({ k, fn: () => w }); }
      else if (pd.type === 'bool') { const w = /^(1|true|on|yes)$/i.test(v); vals.push({ k, fn: () => w }); }
      else { const n = parseSI(v); if (!Number.isFinite(n)) { err('Netlist', `“${v}” isn’t a number`); ok = false; continue; } vals.push({ k, fn: () => n }); }
      sets0[k] = vals[vals.length - 1].fn(penv);
    }
    if (!ok) return;
    // (how many terminals it has can depend on its values: a gate's inputs)
    let nt = d.terms.length, tn = d.termNames || [];
    if (d.termsOf) { try { const c0 = { type: d.type, props: sets0 }; nt = d.termsOf(c0).length; tn = Array.from({ length: nt }, (_, k) => d.termNameOf?.(c0, k) || tn[k]); } catch { /* as it is by itself */ } }
    if (nodes.length > nt || nodes.length < nt - (d.optTerms || 0)) { err('Netlist', `“${plain}” needs ${nt} nodes (${tn.filter(Boolean).join(', ') || '…'}), not ${nodes.length}`); return; }
    for (const n of nodes) { if (pinIx.has(n)) usedPins.add(pinIx.get(n)); else if (n !== '0') nodeUse.set(n, [...(nodeUse.get(n) || []), line]); }
    if (d.custom) uses.add(d);
    nets.push({ d, ref, nodes, vals, nt });
  });
  for (const [n, at] of nodeUse) if (at.length === 1) { line = at[0]; warn('Netlist', `the node “${n}” is connected to nothing else`); }

  // What looks forgotten.
  if (pins.length && !nets.length && !logic.length && !eqs.length && !notes.some((n) => !n.warn)) { line = 0; warn('Behaviour', 'the part does nothing yet: it has no Netlist, Logic or Equations'); }
  else if (nets.length || logic.length || eqs.length) {
    const drives = new Set([...assigned].map((k) => pins[k].name));
    for (const p of pins) {
      line = p.line;
      const k = pinIx.get(p.name);
      if (!usedPins.has(k)) { if (p.twin === undefined && !/^(nc|dnc|n\.c\.?)\d*$/i.test(p.name)) warn('Pins', `nothing uses the pin “${p.name}”`); }
      else if (p.kind === 'output' && logic.length && !nets.length && !eqs.length && !drives.has(p.name)) warn('Pins', `“${p.name}” is an output, but nothing drives it`);
    }
    for (const p of props) if (!usedParams.has(p.key) && !(logic.length && SPECIAL.includes(p.key))) { line = p.line; warn('Parameters', `nothing uses “${p.key}”`); }
  }
  line = 0;

  /* Its outputs: the pins whose value the part alone decides (on the bench, nothing can be set there). Those it drives by logic, by a voltage or by the output of a part inside it, and those
     that are called outputs; but not one that it lets go of (z) and reads as well, nor one called an input, a supply or bidirectional. */
  const outs = new Set(), wordsOf = (s) => new Set((s.match(/`[^`]+`|[A-Za-z_~][\w~]*|\d+[A-Za-z_]\w*/g) || []).map(unquote)), loose = new Set(['z']), looked = new Set(); read.forEach((q) => { for (const w of wordsOf(q.rhs)) looked.add(w); });
  for (let go = true; go;) { go = false; for (const q of read) if ([...wordsOf(q.rhs)].some((w) => loose.has(w))) for (const t of q.ts) { const n = t.value ?? pins[t.pin]?.name; if (n && !loose.has(n)) { loose.add(n); go = true; } } }
  for (const k of assigned) if (!(loose.has(pins[k].name) && looked.has(pins[k].name))) outs.add(k);
  for (const q of eqs) if (q.kind === 'V') outs.add(q.a);
  for (const n of nets) {
    let o = []; try { o = n.d.custom ? [...(n.d.outs || [])] : n.d.type === 'opamp' ? [2] : n.d.digital && !/^(tri|ram|splitter)/.test(n.d.type) ? n.d.outPins({ type: n.d.type, props: { ...defaultProps(n.d.type), ...Object.fromEntries(n.vals.map((v) => [v.k, v.fn({ param: (k) => paramValue(props.find((p) => p.key === k)?.def) })])) } }) : []; } catch { /* it isn't known */ }
    for (const k of o) if (pinIx.has(n.nodes[k])) outs.add(pinIx.get(n.nodes[k]));
  }
  pins.forEach((p, k) => { if (p.kind === 'output') outs.add(k); else if (['input', 'power', 'bidirectional'].includes(p.kind)) outs.delete(k); });

  // (digits: the pins its logic reads or drives; what only its equations or its netlist use is a voltage)
  const labelTpl = meta.label || '';
  const def = {
    type, name, custom: true, partId: id, source: String(text),
    cat: (meta.category || 'My parts').slice(0, 40), prefix: (meta.prefix || 'U').replace(/[^\w]/g, '').slice(0, 6) || 'U',
    desc: (meta.description || '').slice(0, 300), props, terms, box,
    termNames: pins.map(shownName),
    labelOff: [0, box[1] - 0.4],
    label: labelTpl ? (c) => labelTpl.replace(/\{(\w+)\}/g, (_, k) => { const pd = props.find((q) => q.key === k), v = c.props[k]; return !pd ? '' : typeof v === 'number' ? fmtSI(v, pd.unit || '') : typeof v === 'boolean' ? (v ? 'on' : 'off') : String(v ?? ''); }) : () => '',
    pinIndex: (c, n) => (pinIx.has(n) ? pinIx.get(n) : -1),
    nonlinear: eqs.some((q) => q.deps.length) || nets.some((n) => n.d.nonlinear),
    vsrc: eqs.filter((q) => q.kind === 'V').length,
    // (for the editor and the bench: where everything is in the file)
    geo: { pins, cmds, W, H, ox, oy, sized: !!sz }, parts: { logic: logic.length, nets: nets.length, eqs: eqs.length }, driven: assigned, outs, digits: new Set([...pins.keys()].filter((k) => looked.has(pins[k].name) || assigned.has(k) || pins[k].w > 1)), uses, tests: sections.tests || [],
    draw(g, c, el, S) { drawPart(g, c, { pins, cmds, W, H, ox, oy, name, pinNums: true }); },
    paths: () => pins.filter((p) => p.side !== 'at' && p.w === 1).map((p) => ({ pts: [[p.x - ox, p.y - oy], [p.ex - ox, p.ey - oy]], k: pins.indexOf(p) })),
  };
  const defaults = propsFrom(def);                                          // (a part placed before it had this parameter)
  const twins = pins.map((p, k) => [k, p.twin]).filter(([, t]) => t !== undefined);
  if (nets.length || twins.length) {
    def.expand = (c, el, X) => {
      const penv = { param: (k) => paramValue(c.props[k] ?? defaults[k]) };
      // (pins of the same name: a wire inside the part)
      for (const [k, t] of twins) X.add('resistor', { r: 1e-3 }, [X.pin(k), X.pin(t)], 'join' + (k + 1));
      for (const n of nets) {
        const props = {};
        for (const v of n.vals) props[v.k] = v.fn(penv);
        const nodes = n.nodes.map((nm) => X.node(nm));
        while (nodes.length < n.nt) nodes.push(X.node('0'));      // (pins that may be left out: a flip-flop's CLR)
        X.add(n.d, props, nodes, n.ref);
      }
    };
  }
  if (logic.length || eqs.length) attachBehaviour(def, { pins, logic, eqs, mems, rails, assigned, defaults, special: new Set(SPECIAL.filter((n) => logicVars.has(n) || paramIx.has(n))), vars: logicVars });
  if (hasBus) attachBuses(def, { pins, assigned });
  def.readout = (el, S) => {
    const rows = pins.slice(0, 10).map((p, k) => [p.name, p.w > 1 ? codesText(el.g ? el.g[k].map((g) => S.code(g)) : null) : fmtSI(S.V(el.n[k]), 'V')]);
    for (const [k, v] of Object.entries(el.st?.vars || {})) if (!SPECIAL.includes(k) && rows.length < 14) rows.push([k, typeof v === 'string' ? v : String(+(+v).toPrecision(4))]);
    return rows;
  };
  def.measure = (el, S) => ({ v: el.n.length > 1 ? S.V(el.n[0]) - S.V(el.n[1]) : S.V(el.n[0] ?? 0), i: el.ti ? el.ti[0] || 0 : 0 });
  const say = (n) => `${n.line ? `Line ${n.line}, ` : ''}${n.where}: ${n.msg}`;
  notes.sort((a, b) => !!a.warn - !!b.warn || a.line - b.line);
  return { def, errors: notes.filter((n) => !n.warn).map(say), warnings: notes.filter((n) => n.warn).map(say), notes, meta, metaAt, heads, inside, carried };
}
/** The types of the custom parts a part is made of, and those they are made of. */
function partsWithin(def, out = new Set()) {
  for (const d of def.uses || []) if (!out.has(d.type)) { out.add(d.type); partsWithin(d, out); }
  return out;
}
/** A part's file with the custom parts it is made of put in it (or none, when it is made of none). */
function carryParts(text) {
  const own = uncarry(text).text, def = compilePart(text).def, seen = new Map();
  const walk = (d) => { for (const u of d.uses) if (!seen.has(u.type)) { walk(u); seen.set(u.type, uncarry(u.source).text); } };
  if (def) walk(def);
  return carryWith(own, [...seen.values()]);
}
function hashText(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }

/* Logic and equations: how the part takes part in the simulation (see the Simulator's stamp/accept).
   st.out: what each single pin is driven to (0, 1 or z); st.o: the bits of each bus. */
function attachBehaviour(def, { pins, logic, eqs, mems, rails, assigned, defaults, special, vars: names }) {
  const exact = pins.some((p) => p.w > 32), bitsOf = exact ? bitsExact : bitsAt, sum = (codes) => tidy(codes.reduceRight((m, c) => (m << 1n) | BigInt(c), 0n));
  const N = pins.length, outPins = [...assigned].filter((k) => pins[k].w === 1);
  const vEqs = eqs.filter((q) => q.kind === 'V'), iEqs = eqs.filter((q) => q.kind === 'I');
  const spec = (el, n, d) => { if (!special.has(n)) return d; const v = Number(names.has(n) ? el.st.vars[n] : paramValue(el.c.props[n] ?? defaults[n])); return Number.isFinite(v) ? v : d; };
  const num = (v) => { if (typeof v === 'bigint') return v; v = +v; return Number.isFinite(v) ? v : 0; }, real = (v) => Number(num(v));
  const highOf = (el) => spec(el, 'high', LOGIC_HIGH), lowOf = (el) => spec(el, 'low', 0);
  const thOf = (el) => spec(el, 'threshold', special.has('high') ? (highOf(el) + lowOf(el)) / 2 : LOGIC_TH);
  const env = (el, S, over) => {
    const st = el.st, vars = st.vars;
    const V = (k) => { const n = el.n[k]; if (over && over.has(n)) return over.get(n); return S ? S.V(n) : 0; };
    const bool = (k) => (V(k) > thOf(el) ? 1 : 0);
    const net = (k) => { const g = el.g?.[k]; if (exact && S && g) return sum(g.map((q) => (S.code(q) === 1 ? 1 : 0))); let v = 0; if (S && g) for (let i = 0; i < g.length; i++) if (S.code(g[i]) === 1) v += 2 ** i; return v; };
    return {
      t: S ? S.t : 0, V, bool, bus: net,
      out: (k) => (st.out[k] === Z_STATE ? bool(k) : st.out[k] ? 1 : 0),
      busOut: (k) => { const o = st.o[k]; let v = 0; const on = o.includes(2) ? net(k) : 0; if (exact) return sum(Array.from(o, (c, i) => (c === 1 || (c === 2 && bitsExact(on, i, 1)) ? 1 : 0))); for (let i = 0; i < o.length; i++) if (o[i] === 1 || (o[i] === 2 && bitsAt(on, i, 1))) v += 2 ** i; return v; },
      rising: (k) => (!S?.boot && !st.prev[k] && V(k) > thOf(el) ? 1 : 0),
      falling: (k) => (!S?.boot && st.prev[k] && !(V(k) > thOf(el)) ? 1 : 0),
      get: (n) => vars[n] ?? 0,
      special: (n) => (n === 'high' ? highOf(el) : n === 'low' ? lowOf(el) : n === 'threshold' ? thOf(el) : spec(el, n, n === 'rout' ? 10 : 0)),
      param: (n) => paramValue(el.c.props[n] ?? defaults[n]),
      word: (n, a) => (st.mem?.[n] || mems.get(n).init)[Math.floor(a)] || 0,
      /* what x was d ago, where this is written (site); starting up, and at rest, there is no before */
      after: (site, d, x) => {
        const q = (st.late ||= {})[site] ||= { now: x, last: x, list: [] };
        if (!S || S.boot || S.mode !== 'tran' || !(d > 0)) { q.now = q.last = x; q.list.length = 0; return x; }
        if (x !== q.last) { q.last = x; q.list.push([S.t + d, x]); if (q.list.length > 1e5) q.list.shift(); }
        while (q.list.length && q.list[0][0] <= S.t * (1 + 1e-12) + 1e-15) q.now = q.list.shift()[1];
        return q.now;
      },
    };
  };
  const drive = (st, k, lo, w, v) => {
    if (pins[k].w === 1) { st.out[k] = v === Z_STATE ? Z_STATE : (typeof v === 'number' && Number.isNaN(v) ? 0 : v ? 1 : 0); return; }
    const o = st.o[k];
    if (v !== Z_STATE) v = num(v);
    for (let i = 0; i < w; i++) if (lo + i < o.length && lo + i >= 0) o[lo + i] = v === Z_STATE ? 2 : bitsOf(v, i, 1);
  };
  const runLogic = (el, S) => {
    const st = el.st, e = env(el, S), late = special.has('delay');
    logic.forEach((q, n) => {
      let v;
      try { v = q.fn(e); } catch { v = 0; }
      if (late && q.ts.some((t) => t.pin !== undefined)) v = e.after('o' + n, spec(el, 'delay', 0), v);
      let up = 0;                                            // (the bits already given out, from the lowest: the last target)
      for (let i = q.ts.length - 1; i >= 0; i--) {
        const t = q.ts[i], w = t.w || 1, x = v === Z_STATE || !q.many ? v : bitsOf(num(v), up, w);
        up += w;
        const lo = typeof t.lo === 'function' ? Math.floor(real(t.lo(e))) : t.lo || 0;
        if (t.pin !== undefined) drive(st, t.pin, lo, w, x);
        else if (t.mem) { const M = (st.mem ||= Object.create(null))[t.mem] ||= mems.get(t.mem).init.slice(); if (lo >= 0 && lo < M.length) M[lo] = num(x); }
        else if (t.part && exact) { const was = num(st.vars[t.value]), b = isWhole(was) ? was : Math.floor(was); if (lo >= 0 && lo <= 4096) st.vars[t.value] = tidy(BigInt(b) + ((BigInt(bitsExact(num(x), 0, w)) - BigInt(bitsExact(b, lo, w))) << BigInt(lo))); }
        else if (t.part) { const was = num(st.vars[t.value]); st.vars[t.value] = was + (bitsAt(num(x), 0, w) - bitsAt(was, lo, w)) * 2 ** lo; }
        else st.vars[t.value] = x;
      }
    });
    for (let k = 0; k < N; k++) if (pins[k].w === 1) st.prev[k] = e.bool(k);
  };
  def.logicOuts = outPins;
  def.stepwise = logic.length > 0;
  def.logicCode = (el, k) => (el.st.out[k] === Z_STATE ? 2 : el.st.out[k] ? 1 : 0);
  const G = (el) => 1 / Math.max(1e-3, spec(el, 'rout', 10));
  def.levels = (el) => [lowOf(el), highOf(el), thOf(el)];
  def.init = (el) => {
    el.st.vars = Object.create(null); el.st.out = new Array(N).fill(0); el.st.prev = new Array(N).fill(0); el.st.mem = null; el.st.late = null;
    el.st.o = pins.map((p) => new Uint8Array(p.w));
    if (logic.length) runLogic(el, null);
  };
  const H = 1e-6;
  def.stamp = (el, S) => {
    const st = el.st;
    if (!st.out) def.init(el);
    for (const k of outPins) {
      if (st.out[k] === Z_STATE) continue;
      const g = G(el), rail = rails[st.out[k] ? 'high' : 'low'];
      if (rail !== undefined && rail !== k) { S.G(el.n[k], el.n[rail], g); continue; }      // (through the supply pin it hangs on)
      S.G(el.n[k], 0, g);
      S.Isrc(0, el.n[k], (st.out[k] ? highOf(el) : lowOf(el)) * g);
    }
    // Equations, linearised about the present guess (Newton): f(V) ≈ f(V0) + Σ ∂f/∂Vk (Vk − V0k).
    const lin = (q) => {
      const nodes = [...new Set(q.deps.map((k) => el.n[k]))];
      const e0 = env(el, S), f0 = real(q.fn(e0));
      const g = nodes.map((n) => {
        if (n <= 0) return 0;
        const over = new Map([[n, S.V(n) + H]]);
        return (real(q.fn(env(el, S, over))) - f0) / H;
      });
      return { nodes, f0, g };
    };
    let row = el.vrow;
    for (const q of vEqs) {
      const { nodes, f0, g } = lin(q), a = el.n[q.a], b = q.b >= 0 ? el.n[q.b] : 0;
      if (a > 0) { S.M(a - 1, row, 1); S.M(row, a - 1, 1); }
      if (b > 0) { S.M(b - 1, row, -1); S.M(row, b - 1, -1); }
      let rhs = f0;
      nodes.forEach((n, i) => { if (n > 0 && g[i]) { S.M(row, n - 1, -g[i]); rhs -= g[i] * S.V(n); } });
      S.R(row, rhs);
      row++;
    }
    for (const q of iEqs) {
      const { nodes, f0, g } = lin(q), a = el.n[q.a], b = q.b >= 0 ? el.n[q.b] : 0;
      const all = [...new Set([a, b, ...nodes])];
      const I0 = all.map((n) => (n === a ? f0 : n === b ? -f0 : 0));
      const gOf = (n) => { const i = nodes.indexOf(n); return i >= 0 ? g[i] : 0; };
      const J = all.map((n) => all.map((m) => (n === a ? gOf(m) : n === b ? -gOf(m) : 0)));
      S.NL(all, I0, J, all.map((n) => S.V(n)));
    }
  };
  def.currents = (el, S) => {
    const st = el.st, ti = new Array(N).fill(0);
    for (const k of outPins) {
      if (st.out[k] === Z_STATE) continue;
      const rail = rails[st.out[k] ? 'high' : 'low'], tied = rail !== undefined && rail !== k;
      const i = (S.V(el.n[k]) - (tied ? S.V(el.n[rail]) : st.out[k] ? highOf(el) : lowOf(el))) * G(el);
      ti[k] += i;
      if (tied) ti[rail] -= i;
    }
    let row = el.vrow;
    for (const q of vEqs) { const i = S.I(row++); ti[q.a] += i; if (q.b >= 0) ti[q.b] -= i; }
    for (const q of iEqs) { const i = real(q.fn(env(el, S))); ti[q.a] += i; if (q.b >= 0) ti[q.b] -= i; }
    el.ti = ti;
  };
  def.accept = (el, S) => { def.currents(el, S); if (logic.length) runLogic(el, S); };
}

/* Pins of several bits: the part is a digital one too (js/digital.js), as far as those go. */
function attachBuses(def, { pins, assigned }) {
  const ws = pins.map((p) => p.w), single = new Set(pins.map((p, k) => (p.w === 1 ? k : -1)).filter((k) => k >= 0));
  def.digital = true;
  def.widths = () => ws;
  def.analogPins = () => single;
  def.outPins = () => [...assigned].filter((k) => ws[k] > 1);
  def.shapeOk = (el) => { const o = el.st.o; return !!o && o.length === ws.length && ws.every((w, k) => o[k].length === w); };
  const init = def.init;
  def.init = (el) => { if (init) init(el); else el.st.o = ws.map((w) => new Uint8Array(w)); };
  def.currents ||= () => {};
}

/* Drawing a custom part: the leads of its side pins, then its symbol. */
function drawPart(g, c, P) {
  const ctx = g.ctx, f = g.fg;
  ctx.save();
  ctx.translate(-P.ox, -P.oy);
  P.pins.forEach((p, k) => { if (p.side !== 'at') g.line(p.x, p.y, p.ex, p.ey, p.w > 1 ? f : g.tc(k), p.w > 1 ? 2.6 : 1); });
  for (const cmd of P.cmds) {
    const v = cmd.v;
    if (cmd.op === 'box') {
      g.poly([[0, 0], [P.W, 0], [P.W, P.H], [0, P.H]], f, true, g.bg);
      for (const p of P.pins) {
        if (p.side === 'at') continue;
        const align = p.side === 'left' ? 'left' : p.side === 'right' ? 'right' : 'center';
        const x = p.side === 'left' ? 0.3 : p.side === 'right' ? P.W - 0.3 : p.x;
        const y = p.side === 'top' ? 0.65 : p.side === 'bottom' ? P.H - 0.65 : p.y;
        g.text(p.w > 1 ? `${p.name}[${p.w}]` : p.name, x, y, { size: 0.7, align, color: f, rotate: true });
        if (P.pinNums) {
          const nx = p.side === 'left' ? -1 : p.side === 'right' ? P.W + 1 : p.x + 0.35;
          const ny = p.side === 'top' ? -1 : p.side === 'bottom' ? P.H + 1 : p.y - 0.35;
          g.text(p.num, nx, ny, { size: 0.5, color: g.muted, rotate: true });
        }
      }
      const tops = P.pins.some((p) => p.side === 'top'), bottoms = P.pins.some((p) => p.side === 'bottom');
      if (!tops) g.text(P.name, P.W / 2, -0.8, { size: 0.8, weight: 600, color: f, rotate: true });
      else if (!bottoms) g.text(P.name, P.W / 2, P.H + 0.8, { size: 0.8, weight: 600, color: f, rotate: true });
      else g.text(P.name, P.W / 2, P.H / 2, { size: 0.75, weight: 600, color: g.muted, rotate: true });
    } else if (cmd.op === 'rect') g.poly([[v[0], v[1]], [v[2], v[1]], [v[2], v[3]], [v[0], v[3]]], f, true, g.bg);
    else if (cmd.op === 'line') { const pts = []; for (let i = 0; i < v.length; i += 2) pts.push([v[i], v[i + 1]]); g.poly(pts, f); }
    else if (cmd.op === 'poly') { const pts = []; for (let i = 0; i < v.length; i += 2) pts.push([v[i], v[i + 1]]); g.poly(pts, f, true, g.bg); }
    else if (cmd.op === 'circle') g.circle(v[0], v[1], v[2], f, g.bg);
    else if (cmd.op === 'arc') g.shape((x) => x.arc(v[0], v[1], v[2], (v[3] * Math.PI) / 180, (v[4] * Math.PI) / 180), f);
    else if (cmd.op === 'text') g.text(cmd.s, cmd.x, cmd.y, { size: cmd.size, align: cmd.align, color: f, rotate: true });
    else if (cmd.op === 'builtin') { try { TYPES[cmd.type].draw(g, { ...c, type: cmd.type, props: { ...defaultProps(cmd.type), ...c.props } }, g.el, null); } catch { /* left out */ } }
  }
  ctx.restore();
}

/* A built-in part as a part file: its pins where they are, its own drawing, and itself as the netlist.
   That is where "Edit a copy" of a built-in part starts. */
function partFromBuiltin(type) {
  const d = TYPES[type];
  const names = d.terms.map((_, k) => {
    let n = (d.termNames?.[k] || '').replace(/\s+/g, '').replace(/−/g, '-');
    if (n === '+' || n === '-') n = 'IN' + n;
    if (!n || !/^[A-Za-z0-9_+\-~]+$/.test(n) || /^\d/.test(n)) n = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'][k] || 'P' + (k + 1);
    return n;
  });
  const seen = new Map();
  names.forEach((n, k) => { if (seen.has(n)) names[k] = n + (k + 1); seen.set(names[k], 1); });
  const numeric = d.props.filter((p) => !p.hidden && typeof p.def === 'number' && (!p.type || p.type === 'range'));
  const lines = ['---', `id: ${newPartId()}`, `name: ${d.name} copy`, 'category: My parts', `prefix: ${d.prefix || 'U'}`, `description: ${d.desc || 'A copy of the built-in ' + d.name.toLowerCase() + '.'}`];
  if (numeric.length) lines.push(`label: {${numeric[0].key}}`);
  lines.push('---', '', `# ${d.name} copy`, '', `Made from the built-in ${d.name.toLowerCase()}: change its drawing, pins or behaviour below.`, '');
  if (numeric.length) {
    lines.push('## Parameters', '');
    for (const p of numeric) lines.push(`- ${p.key}: ${p.label} = ${fmtSI(p.def, '', 6, false)}${p.unit ? ' ' + p.unit : ''}`);
    lines.push('');
  }
  lines.push('## Pins', '');
  const ws = d.widths ? d.widths({ type, props: defaultProps(type) }) : [];
  d.terms.forEach(([x, y], k) => lines.push(`- ${k + 1} ${names[k]}${ws[k] > 1 ? `[${ws[k]}]` : ''} at ${x} ${y}`));
  lines.push('', '## Symbol', '', `builtin ${type}`, '', '## Netlist', '');
  lines.push(`${type} X1 ${names.join(' ')}${numeric.map((p) => ` ${p.key}={${p.key}}`).join('')}`);
  return lines.join('\n') + '\n';
}

const BLANK_PART = () => `---
id: ${newPartId()}
name: New part
category: My parts
prefix: U
description: What this part is.
---

# New part

## Parameters

- r: Resistance = 1k Ω

## Pins

- 1 A left 2
- 2 B right 2

## Symbol

box

## Netlist

resistor R1 A B r={r}

## Tests

- A=5V B=0V -> I(A)=5mA
- r=500 -> I(A)=10mA
`;

/* The built-in types, their terminals in order (for the format's help and the AI). */
function builtinList() {
  return Object.values(TYPES).filter((d) => !d.custom && !d.hidden && !d.annotation && !d.hasSheet && !d.board && !['text', 'netlabel', 'logicin', 'logicout'].includes(d.type) && d.terms.length)
    .map((d) => `    ${d.type.padEnd(11)} ${d.terms.length} terminal${d.terms.length > 1 ? 's' : ''}${d.termNames ? ' (' + d.termNames.join(', ') + ')' : d.cat === 'Logic' && d.terms.length > 1 ? ' (inputs, then the output)' : ''}${d.props.filter((p) => !p.type && !p.hidden).length ? '; values: ' + d.props.filter((p) => !p.type && !p.hidden).map((p) => p.key + (p.unit ? ' [' + p.unit + ']' : '')).join(', ') : ''}`).join('\n');
}
const partSpec = () => PART_SPEC.replace('${BUILTIN_LIST}', builtinList());

/* ------------------------------------------------------------------ */
/* The registry: parts from the library and from circuits              */
/* ------------------------------------------------------------------ */

/** Make a part file a part type (or replace the one with its id). Returns { def, errors }. */
function registerPart(text, { replace = true } = {}) {
  let r;
  try { r = compilePart(text); } catch (e) { return { def: null, errors: [e.message || String(e)], warnings: [], notes: [] }; }
  if (!r.def) return r;
  if (TYPES[r.def.type] && !replace) return { def: TYPES[r.def.type], errors: r.errors };
  // (what it is made of: known too, but not among the parts to choose from)
  for (const q of r.carried) if (!TYPES[q.type]) { q.hidden = q.inside = true; TYPES[q.type] = q; }
  TYPES[r.def.type] = r.def;
  return r;
}

/* ------------------------------------------------------------------ */
/* The app's side: the library, the browser, the editor, the AI        */
/* ------------------------------------------------------------------ */

const PartsMixin = {
  /** Every part file in the parts library (the parts gallery's folder), made into parts. */
  async loadPartsLibrary() {
    let root = null;
    try { root = await WB.gallery.rootFor('parts'); } catch { /* no library yet */ }
    const found = new Set();
    if (root) {
      const walk = async (dir, depth) => {
        for await (const [name, h] of dir.entries()) {
          if (h.kind === 'directory' && depth < 6) await walk(h, depth + 1);
          else if (h.kind === 'file' && name.toLowerCase().endsWith(PART_EXT)) {
            try { const r = registerPart(await (await h.getFile()).text()); if (r.def) { r.def.library = true; found.add(r.def.type); } } catch { /* skipped */ }
          }
        }
      };
      try { await walk(root, 0); } catch (e) { console.warn('reading the parts library', e); }
    }
    for (const d of Object.values(TYPES)) if (d.custom && d.library && !found.has(d.type) && !this.usedTypes().has(d.type)) delete TYPES[d.type];
    this.rebuildParts();
  },
  partsChanged() { clearTimeout(this.partsT); this.partsT = setTimeout(() => this.loadPartsLibrary(), 250); },
  /** Custom part types used anywhere in the circuit. */
  usedTypes() {
    const out = new Set();
    for (const circ of allCircuits(this.root)) for (const c of circ.components) if (TYPES[c.type]?.custom) out.add(c.type);
    return out;
  },
  /** A saved circuit carries the custom parts it uses, so it opens anywhere. */
  embedParts(out) {
    const used = this.usedTypes();
    if (!used.size) return;
    out.parts = {};
    for (const t of used) out.parts[t] = TYPES[t].source;
  },
  /** Custom parts from a file or a sticker: known ones keep the library's version. */
  adoptParts(data) {
    if (!data || !data.parts || typeof data.parts !== 'object') return;
    let added = false;
    for (const [t, text] of Object.entries(data.parts)) {
      if (TYPES[t]?.inside) { TYPES[t].hidden = TYPES[t].inside = false; added = true; }      // (known from inside another part; here it is a part by itself)
      if (typeof text !== 'string' || TYPES[t]) continue;
      const r = registerPart(text, { replace: false });
      if (r.def && r.def.type === t) added = true;
      else if (r.def && r.def.type !== t) delete TYPES[r.def.type];
    }
    if (added) this.rebuildParts();
  },
  /** The dock and the search after the parts changed (and the icons, which follow the symbols). */
  rebuildParts() {
    if (!this.editor) return;
    this.fillParts();
    if ($('#search-menu')?.classList.contains('open')) this.renderSearch();
    this.editor.dirty = true;
  },

  /* ---------- the parts browser: the parts gallery (js/gallery.js), opened by "More…" ---------- */
  openPartsBrowser() { this.closeMenus(); WB.partsLib.open(); },
  partPreview(text) {
    const r = compilePart(text);
    const cv = document.createElement('canvas');
    if (!r.def) return cv;
    const bg = this.canvasColor(), dark = isDarkColor(bg);
    const ink = dark ? { fg: '#f5f5f7', muted: '#a1a1a6', wire: '#a1a1a6' } : { fg: '#1d1d1f', muted: '#6e6e73', wire: '#6e6e73' };
    const prev = TYPES[r.def.type];
    TYPES[r.def.type] = r.def;
    try {
      const c = { id: 'pv', type: r.def.type, x: 0, y: 0, rot: 0, props: defaultProps(r.def.type) };
      const out = Editor.thumbnail({ components: [c], wires: [] }, { ...this.editor.colors, ...ink, bg, fill: bg }, 360, 270);
      out.style.background = bg;
      return out;
    } finally { if (prev) TYPES[r.def.type] = prev; else if (!this.usedTypes().has(r.def.type)) delete TYPES[r.def.type]; }
  },
  builtinPartPreview(type) {
    const bg = this.canvasColor(), dark = isDarkColor(bg);
    const ink = dark ? { fg: '#f5f5f7', muted: '#a1a1a6', wire: '#a1a1a6' } : { fg: '#1d1d1f', muted: '#6e6e73', wire: '#6e6e73' };
    const out = Editor.thumbnail({ components: [{ id: 'pv', type, x: 0, y: 0, rot: 0, props: defaultProps(type) }], wires: [] }, { ...this.editor.colors, ...ink, bg, fill: bg }, 360, 270);
    out.style.background = bg;
    return out;
  },
  /** A part chosen in the browser: it is put down at every tap or click, as from the dock. */
  placePart(text, builtinType) {
    this.closeSheets();
    if (builtinType) { this.startPlacing(builtinType, true); return; }
    const r = registerPart(text);
    if (!r.def) { this.toast('That part file can’t be read'); return; }
    this.rebuildParts();
    this.startPlacing(r.def.type, true);
  },
};
