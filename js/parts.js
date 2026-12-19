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
text between sections, are notes for people and are ignored. Coordinates are grid
units (one grid step = 0.1 inch); y grows downwards.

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
(p n u µ m k M G). The key is used in formulas and the netlist.

    - vcc: Supply voltage = 5 V
    - rout: Output resistance = 25 Ω

## Pins

One per line: \`- number name place [kind]\`. The place is a side of the body
with a position along it in grid steps from its top or left corner (\`left 2\`,
\`right 4\`, \`top 2\`, \`bottom 4\`; keep pins 2 steps apart, at even positions;
leave the position out to take the next free one), or a point: \`at x y\`. A pin
on a side gets a 2-step lead outside the body; the body grows to fit its pins. kind (drawing only): input, output, bidirectional, power, passive.
Pin names have no spaces; in formulas write odd names in backticks: \`\` \`~CLR\` \`\`.

    - 1 1A left 2 input
    - 2 1B left 4 input
    - 3 1Y right 2 output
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

## Behaviour: any of the three sections below, together

### Netlist — the part built from built-in parts (like a SPICE subcircuit)

One part per line: \`type ref node node … key=value …\`. Nodes are the part's pin
names, \`0\` for the circuit's ground, or any other name for a node inside the
part. Nodes are in the built-in part's terminal order. Values are numbers with SI
prefixes, or a formula in braces using the parameters: \`r={rout*2}\`.

    resistor R1 VCC OUT r={rout}
    npn Q1 B C E beta=100
    opamp U1 INM INP OUT gain=1e5 vmax=15 vmin=-15
    nand G1 1A 1B 1Y

Built-in types and their terminals in order:
${'${BUILTIN_LIST}'}

### Logic — digital behaviour, worked out once per time step

Lines \`target = formula\`. A pin name read in a formula is true when its voltage
is above the threshold. Assigning to a pin drives it: true gives \`high\`, false
gives \`low\`, \`z\` leaves it undriven (tri-state). Any other name is a value the
part remembers between steps (a counter, a latch…). Special names, which may
be set first: \`high\` (default 5), \`low\` (default 0), \`threshold\` (default
high / 2), \`rout\` the output resistance (default 10 Ω).

    high = V(VCC)
    low = V(GND)
    1Y = !(1A & 1B)
    count = rising(CLK) ? (count + 1) % 16 : count
    Q0 = bit(count, 0)

### Equations — analog behaviour, solved with the circuit

\`V(a, b) = formula\`: an ideal voltage source from pin b to pin a (b may be left
out for ground). \`I(a, b) = formula\`: a current flowing into pin a, through the
part and out of pin b. A bare pin name in these formulas is its voltage.

    V(OUT, GND) = clamp(1e5 * (V(INP) - V(INM)), V(GND), V(VCC))
    I(VCC, GND) = 1m

## Formulas

Numbers (with SI prefixes), parameters, pins, remembered values, \`t\` (time, s)
and \`pi\`. Operators: \`+ - * / %\`, comparisons \`< <= > >= == !=\`, logic
\`! & | ^\` (also \`&& ||\`), and \`a ? b : c\`. Functions: V(pin) V(pin, pin)
rising(pin) falling(pin) bit(x, n) min max abs sqrt exp log pow sin cos tan atan
tanh floor ceil round clamp(x, lo, hi) if(c, a, b).
`;

/* ------------------------------------------------------------------ */
/* Formulas: a tiny language, compiled to closures (never eval)        */
/* ------------------------------------------------------------------ */

const Z_STATE = 'z';
const NUM_RE = /^(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?(?:meg|Meg|MEG|[TGMkKmuµμnpf])?$/;

function lexFormula(src) {
  const out = [];
  let i = 0;
  const s = String(src);
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '`') {
      const j = s.indexOf('`', i + 1);
      if (j < 0) throw new Error('a name in backticks has no closing backtick');
      out.push({ t: 'id', v: s.slice(i + 1, j) }); i = j + 1; continue;
    }
    if (/[A-Za-z0-9_.µμ]/.test(ch)) {
      let j = i;
      while (j < s.length && /[A-Za-z0-9_.µμ]/.test(s[j])) j++;
      // an exponent's sign belongs to the number: 1e-3
      if (/^(?:\d+\.?\d*|\.\d+)[eE]$/.test(s.slice(i, j)) && /[-+]/.test(s[j]) && /\d/.test(s[j + 1] || '')) { j += 2; while (j < s.length && /\d/.test(s[j])) j++; }
      const w = s.slice(i, j);
      if (NUM_RE.test(w)) out.push({ t: 'num', v: parseSI(w) });
      else out.push({ t: 'id', v: w });
      i = j; continue;
    }
    const two = s.slice(i, i + 2);
    if (['<=', '>=', '==', '!=', '&&', '||'].includes(two)) { out.push({ t: 'op', v: two }); i += 2; continue; }
    if ('+-*/%<>!&|^?:(),'.includes(ch)) { out.push({ t: 'op', v: ch }); i++; continue; }
    throw new Error(`“${ch}” can’t be used in a formula`);
  }
  return out;
}

const FUNCS = {
  min: Math.min, max: Math.max, abs: Math.abs, sqrt: (x) => Math.sqrt(Math.max(0, x)), exp: (x) => Math.exp(Math.min(x, 80)),
  log: (x) => Math.log(Math.max(x, 1e-300)), pow: Math.pow, sin: Math.sin, cos: Math.cos, tan: Math.tan, atan: Math.atan, tanh: Math.tanh,
  floor: Math.floor, ceil: Math.ceil, round: Math.round, clamp: (x, a, b) => Math.max(a, Math.min(b, x)),
  bit: (x, n) => ((Math.floor(x) >> Math.floor(n)) & 1),
};
const truth = (v) => (v === Z_STATE ? 0 : v ? 1 : 0);

/*
 * Compile a formula. ctx.resolve(name) gives a function (env) => value for a bare name, or throws;
 * ctx.node(name) the index of a pin for V(); ctx.edges (logic only) allows rising/falling.
 * Returns { fn(env), deps: Set of pin indices read through V() or as voltages }.
 */
function compileFormula(src, ctx) {
  const toks = lexFormula(src);
  let p = 0;
  const deps = new Set();
  const peek = () => toks[p], next = () => toks[p++];
  const isOp = (v) => toks[p] && toks[p].t === 'op' && toks[p].v === v;
  const expect = (v) => { if (!isOp(v)) throw new Error(`expected “${v}”`); p++; };
  const bin = (sub, ops, f) => () => {
    let a = sub();
    while (toks[p] && toks[p].t === 'op' && ops.includes(toks[p].v)) {
      const op = next().v, b = sub(), l = a;
      a = (env) => f(op, l(env), b(env));
    }
    return a;
  };
  const num = (x) => (x === Z_STATE ? NaN : +x);
  const primary = () => {
    const t = next();
    if (!t) throw new Error('the formula ends too soon');
    if (t.t === 'num') { const v = t.v; return () => v; }
    if (t.t === 'op' && t.v === '(') { const e = ternary(); expect(')'); return e; }
    if (t.t === 'op' && (t.v === '-' || t.v === '+')) { const e = unary(); return t.v === '-' ? (env) => -num(e(env)) : e; }
    if (t.t === 'op' && t.v === '!') { const e = unary(); return (env) => (truth(e(env)) ? 0 : 1); }
    if (t.t !== 'id') throw new Error(`“${t.v}” is out of place`);
    const name = t.v;
    if (isOp('(')) {
      p++;
      const args = [];
      if (!isOp(')')) { do { args.push(name === 'V' || name === 'rising' || name === 'falling' ? next() : ternary()); } while (isOp(',') && ++p); }
      expect(')');
      if (name === 'V') {
        const ks = args.map((a) => { if (!a || a.t !== 'id') throw new Error('V() takes pin names'); const k = ctx.node(a.v); if (k < 0) throw new Error(`there is no pin “${a.v}”`); deps.add(k); return k; });
        if (ks.length === 1) { const a = ks[0]; return (env) => env.V(a); }
        if (ks.length === 2) { const [a, b] = ks; return (env) => env.V(a) - env.V(b); }
        throw new Error('V() takes one or two pins');
      }
      if (name === 'rising' || name === 'falling') {
        if (!ctx.edges) throw new Error(`${name}() only works in the Logic section`);
        const a = args[0];
        if (!a || a.t !== 'id' || args.length !== 1) throw new Error(`${name}() takes one pin`);
        const k = ctx.node(a.v);
        if (k < 0) throw new Error(`there is no pin “${a.v}”`);
        return name === 'rising' ? (env) => env.rising(k) : (env) => env.falling(k);
      }
      if (name === 'if') { if (args.length !== 3) throw new Error('if() takes 3 values'); const [c, a, b] = args; return (env) => (truth(c(env)) ? a(env) : b(env)); }
      const f = FUNCS[name];
      if (!f) throw new Error(`there is no function “${name}”`);
      return (env) => f(...args.map((a) => num(a(env))));
    }
    if (name === 'pi') return () => Math.PI;
    if (name === 'true') return () => 1;
    if (name === 'false') return () => 0;
    if (name === 'z') return () => Z_STATE;
    if (name === 't') return (env) => env.t;
    return ctx.resolve(name, deps);
  };
  const unary = primary;
  const mul = bin(unary, ['*', '/', '%'], (op, a, b) => (op === '*' ? num(a) * num(b) : op === '/' ? num(a) / num(b) : num(a) % num(b)));
  const add = bin(mul, ['+', '-'], (op, a, b) => (op === '+' ? num(a) + num(b) : num(a) - num(b)));
  const rel = bin(add, ['<', '<=', '>', '>='], (op, a, b) => +(op === '<' ? num(a) < num(b) : op === '<=' ? num(a) <= num(b) : op === '>' ? num(a) > num(b) : num(a) >= num(b)));
  const eq = bin(rel, ['==', '!='], (op, a, b) => +(op === '==' ? a === b || num(a) === num(b) : !(a === b || num(a) === num(b))));
  const and = bin(eq, ['&', '&&'], (op, a, b) => truth(a) & truth(b));
  const xor = bin(and, ['^'], (op, a, b) => truth(a) ^ truth(b));
  const or = bin(xor, ['|', '||'], (op, a, b) => truth(a) | truth(b));
  function ternary() {
    const c = or();
    if (!isOp('?')) return c;
    p++;
    const a = ternary(); expect(':'); const b = ternary();
    return (env) => (truth(c(env)) ? a(env) : b(env));
  }
  const fn = ternary();
  if (p < toks.length) throw new Error(`“${peek().v}” is out of place`);
  return { fn, deps };
}

/* ------------------------------------------------------------------ */
/* Reading a part file                                                 */
/* ------------------------------------------------------------------ */

function splitPart(text) {
  const src = String(text).replace(/\r\n?/g, '\n');
  const meta = {}, sections = {};
  let body = src;
  const m = src.match(/^\s*---\n([\s\S]*?)\n---\s*(?:\n|$)/);
  if (m) {
    for (const line of m[1].split('\n')) {
      const k = line.match(/^\s*([A-Za-z][\w-]*)\s*:\s*(.*?)\s*$/);
      if (k) meta[k[1].toLowerCase()] = k[2].replace(/\s+\(.*\)\s*$/, '');
    }
    body = src.slice(m[0].length);
  }
  let cur = null;
  for (const raw of body.split('\n')) {
    const h = raw.match(/^\s*#{2,4}\s+(.+?)\s*$/);
    if (h) {
      const name = h[1].toLowerCase().replace(/[^a-z ]/g, '').trim();
      const key = ['parameters', 'pins', 'symbol', 'netlist', 'logic', 'equations'].find((k) => name.startsWith(k));
      cur = key || null;
      if (cur) sections[cur] = sections[cur] || [];
      continue;
    }
    if (!cur) continue;
    const line = raw.replace(/\s+\/\/.*$/, '').replace(/^\s*```.*$/, '').trim();
    if (line) sections[cur].push(line);
  }
  return { meta, sections };
}
const partTitle = (text) => (splitPart(text).meta.name || 'Part').slice(0, 80);
/** The same file with another name (and, for a copy, a new id). */
function retitlePart(text, name, newId) {
  let src = String(text).replace(/\r\n?/g, '\n');
  if (!/^\s*---\n[\s\S]*?\n---/.test(src)) src = `---\nname: Part\n---\n\n` + src;
  const set = (s, k, v) => (new RegExp(`^(\\s*---\\n[\\s\\S]*?)^${k}\\s*:.*$`, 'm').test(s) ? s.replace(new RegExp(`^${k}\\s*:.*$`, 'm'), `${k}: ${v}`) : s.replace(/^(\s*---\n)/, `$1${k}: ${v}\n`));
  src = set(src, 'name', name);
  if (newId) src = set(src, 'id', newPartId());
  return src;
}
const newPartId = () => Math.random().toString(36).slice(2, 10);
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'part';

/*
 * Turn a part file into a part type. Returns { def, errors }: def is null when the file can't make a
 * part at all; errors are the lines that were skipped, with why (shown in the part editor).
 */
function compilePart(text) {
  const errors = [];
  const { meta, sections } = splitPart(text);
  const err = (where, e) => errors.push(`${where}: ${e && e.message ? e.message : e}`);
  const name = (meta.name || '').trim() || 'Part';
  const id = (meta.id || '').trim() || 'h' + hashText(name);
  const type = 'x:' + id.replace(/[^\w-]/g, '').slice(0, 40);

  // Parameters
  const props = [];
  for (const line of sections.parameters || []) {
    const m = line.match(/^[-*]\s*([A-Za-z_]\w*)\s*:\s*(.*?)\s*=\s*([^\s]+)\s*(.*)$/);
    if (!m) { err('Parameters', `can’t read “${line}”`); continue; }
    const v = parseSI(m[3]);
    if (!Number.isFinite(v)) { err('Parameters', `“${m[3]}” isn’t a number`); continue; }
    if (props.some((p) => p.key === m[1])) { err('Parameters', `“${m[1]}” is there twice`); continue; }
    props.push({ key: m[1], label: m[2] || m[1], def: v, unit: m[4].trim() || undefined });
  }
  const paramIx = new Set(props.map((p) => p.key));

  // Pins
  const pins = [];
  for (const line of sections.pins || []) {
    const m = line.match(/^[-*]\s*(\S+)\s+(\S+)\s+(left|right|top|bottom|at)\b\s*(.*)$/i);
    if (!m) { err('Pins', `can’t read “${line}”`); continue; }
    const pin = { num: m[1], name: m[2], side: m[3].toLowerCase(), pos: null, x: 0, y: 0, kind: 'passive' };
    const rest = m[4].trim().split(/\s+/).filter(Boolean);
    if (pin.side === 'at') {
      const x = parseFloat(rest[0]), y = parseFloat(rest[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) { err('Pins', `“${line}” needs at x y`); continue; }
      pin.x = Math.round(x); pin.y = Math.round(y); rest.splice(0, 2);
    } else if (rest.length && /^\d+$/.test(rest[0])) pin.pos = +rest.shift();
    if (rest.length) pin.kind = rest[0].toLowerCase();
    if (pins.some((q) => q.name === pin.name)) { err('Pins', `two pins are called “${pin.name}”`); continue; }
    pins.push(pin);
  }
  if (!pins.length) err('Pins', 'the part has no pins');
  const pinIx = new Map(pins.map((p, i) => [p.name, i]));

  // Where the side pins go, and the body's size.
  const sides = { left: [], right: [], top: [], bottom: [] };
  for (const p of pins) if (p.side !== 'at') sides[p.side].push(p);
  for (const list of Object.values(sides)) {                // left out: every 2 steps (2, 4, 6…)
    const used = new Set(list.filter((p) => p.pos).map((p) => p.pos));
    let n = 2;
    for (const p of list) { if (p.pos) continue; while (used.has(n)) n += 2; p.pos = n; used.add(n); }
  }
  const maxPos = (l) => l.reduce((a, p) => Math.max(a, p.pos), 0);
  const nameW = (l) => l.reduce((a, p) => Math.max(a, textW(p.name, 0.7)), 0);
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
  for (const line of sections.symbol || ['box']) {
    const words = line.match(/"[^"]*"|\S+/g) || [];
    const op = (words[0] || '').toLowerCase(), a = words.slice(1);
    const bad = () => err('Symbol', `can’t read “${line}”`);
    if (op === 'box') cmds.push({ op });
    else if (op === 'rect' && a.length === 4 && nums(a).every(Number.isFinite)) cmds.push({ op, v: nums(a) });
    else if ((op === 'line' || op === 'poly') && a.length >= 4 && a.length % 2 === 0 && nums(a).every(Number.isFinite)) cmds.push({ op, v: nums(a) });
    else if (op === 'circle' && a.length === 3 && nums(a).every(Number.isFinite)) cmds.push({ op, v: nums(a) });
    else if (op === 'arc' && a.length === 5 && nums(a).every(Number.isFinite)) cmds.push({ op, v: nums(a) });
    else if (op === 'text' && a.length >= 3 && /^".*"$/.test(a[0])) {
      const x = +a[1], y = +a[2], size = a[3] && Number.isFinite(+a[3]) ? +a[3] : 0.7;
      const align = ['left', 'center', 'right'].includes((a[4] || a[3] || '').toLowerCase()) ? (a[4] || a[3]).toLowerCase() : 'center';
      if (!Number.isFinite(x) || !Number.isFinite(y)) { bad(); continue; }
      cmds.push({ op, s: a[0].slice(1, -1), x, y, size, align });
    } else if (op === 'builtin' && a[0] && TYPES[a[0]] && !TYPES[a[0]].custom) cmds.push({ op, type: a[0] });
    else bad();
  }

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

  // Formulas
  const pinOf = (n) => (pinIx.has(n) ? pinIx.get(n) : -1);
  const logic = [], logicVars = new Set(['high', 'low', 'threshold', 'rout']), assignedPins = new Set();
  for (const line of sections.logic || []) {
    const m = line.match(/^[-*]?\s*(`[^`]+`|[^\s=]+)\s*=(?!=)\s*(.+)$/);
    if (!m) { err('Logic', `can’t read “${line}”`); continue; }
    const target = m[1].replace(/^`|`$/g, '');
    if (pinIx.has(target)) assignedPins.add(target); else logicVars.add(target);
  }
  const logicCtx = {
    edges: true, node: pinOf,
    resolve: (n) => {
      if (pinIx.has(n)) {
        const k = pinIx.get(n);
        if (assignedPins.has(n)) return (env) => env.out(k);           // an output reads back what it drives
        return (env) => env.bool(k);
      }
      if (logicVars.has(n)) return (env) => env.get(n);
      if (paramIx.has(n)) return (env) => env.param(n);
      throw new Error(`“${n}” isn’t a pin, a parameter or a value set here`);
    },
  };
  for (const line of sections.logic || []) {
    const m = line.match(/^[-*]?\s*(`[^`]+`|[^\s=]+)\s*=(?!=)\s*(.+)$/);
    if (!m) continue;
    const target = m[1].replace(/^`|`$/g, '');
    try { const f = compileFormula(m[2], logicCtx); logic.push({ target, pin: pinIx.has(target) ? pinIx.get(target) : -1, fn: f.fn }); }
    catch (e) { err('Logic', `${target}: ${e.message}`); }
  }
  const eqs = [];
  const eqCtx = {
    node: pinOf,
    resolve: (n, deps) => {
      if (pinIx.has(n)) { const k = pinIx.get(n); deps.add(k); return (env) => env.V(k); }
      if (paramIx.has(n)) return (env) => env.param(n);
      if (logicVars.has(n)) return (env) => env.get(n);
      throw new Error(`“${n}” isn’t a pin or a parameter`);
    },
  };
  for (const line of sections.equations || []) {
    const m = line.match(/^[-*]?\s*([VI])\s*\(\s*(`[^`]+`|[^,\s)]+)\s*(?:,\s*(`[^`]+`|[^\s)]+)\s*)?\)\s*=\s*(.+)$/);
    if (!m) { err('Equations', `can’t read “${line}”`); continue; }
    const a = pinOf(m[2].replace(/^`|`$/g, '')), b = m[3] ? pinOf(m[3].replace(/^`|`$/g, '')) : -1;
    if (a < 0 || (m[3] && b < 0)) { err('Equations', `“${line}” names a pin the part doesn’t have`); continue; }
    try { const f = compileFormula(m[4], eqCtx); eqs.push({ kind: m[1], a, b, fn: f.fn, deps: [...f.deps] }); }
    catch (e) { err('Equations', e.message); }
  }
  const nets = [];
  const valCtx = { node: () => -1, resolve: (n) => { if (paramIx.has(n)) return (env) => env.param(n); throw new Error(`“${n}” isn’t a parameter`); } };
  for (const line of sections.netlist || []) {
    const words = line.replace(/^[-*]\s*/, '').match(/\{[^}]*\}|\S+/g) || [];
    const [tname, ref, ...rest] = words;
    const d = TYPES[tname];
    if (!d || d.hidden || d.custom || d.annotation || d.hasSheet || tname === 'text') { err('Netlist', `“${tname}” isn’t a built-in part`); continue; }
    if (!ref) { err('Netlist', `“${line}” has no name`); continue; }
    const nodes = rest.filter((w) => !/=/.test(w)), sets = rest.filter((w) => /=/.test(w));
    const nt = d.terms.length;
    if (nodes.length !== nt) { err('Netlist', `${ref}: a ${tname} has ${nt} terminal${nt === 1 ? '' : 's'} (${(d.termNames || []).join(', ') || 'in order'}), not ${nodes.length}`); continue; }
    const vals = [];
    let ok = true;
    for (const st of sets) {
      const [k, ...vv] = st.split('='); const v = vv.join('=');
      const pd = d.props.find((q) => q.key === k);
      if (!pd) { err('Netlist', `${ref}: a ${tname} has no value “${k}”`); ok = false; continue; }
      if (/^\{.*\}$/.test(v)) { try { const f = compileFormula(v.slice(1, -1), valCtx); vals.push({ k, fn: f.fn }); } catch (e) { err('Netlist', `${ref}: ${e.message}`); ok = false; } }
      else if (pd.type === 'select' || pd.type === 'text') vals.push({ k, fn: () => v.replace(/^"|"$/g, '') });
      else if (pd.type === 'bool') vals.push({ k, fn: () => /^(1|true|on|yes)$/i.test(v) });
      else { const n = parseSI(v); if (!Number.isFinite(n)) { err('Netlist', `${ref}: “${v}” isn’t a number`); ok = false; } else vals.push({ k, fn: () => n }); }
    }
    if (ok) nets.push({ type: tname, ref, nodes, vals });
  }

  const labelTpl = meta.label || '';
  const def = {
    type, name, custom: true, partId: id, source: String(text),
    cat: (meta.category || 'My parts').slice(0, 40), prefix: (meta.prefix || 'U').replace(/[^\w]/g, '').slice(0, 6) || 'U',
    desc: (meta.description || '').slice(0, 300), props, terms, box,
    termNames: pins.map((p) => p.name),
    labelOff: [0, box[1] - 0.4],
    label: labelTpl ? (c) => labelTpl.replace(/\{(\w+)\}/g, (_, k) => { const pd = props.find((q) => q.key === k); return pd ? fmtSI(c.props[k], pd.unit || '') : ''; }) : () => '',
    pinIndex: (c, n) => pinOf(n),
    nonlinear: eqs.some((q) => q.deps.length) || nets.some((n) => TYPES[n.type].nonlinear),
    vsrc: eqs.filter((q) => q.kind === 'V').length,
    draw(g, c, el, S) { drawPart(g, c, { pins, cmds, W, H, ox, oy, name, pinNums: true }); },
    paths: () => pins.filter((p) => p.side !== 'at').map((p, k) => ({ pts: [[p.x - ox, p.y - oy], [p.ex - ox, p.ey - oy]], k: pins.indexOf(p) })),
  };
  if (nets.length) {
    def.expand = (c, el, X) => {
      const penv = { param: (k) => c.props[k] };
      for (const n of nets) {
        const props = {};
        for (const v of n.vals) props[v.k] = v.fn(penv);
        X.add(n.type, props, n.nodes.map((nm) => X.node(nm)), n.ref);
      }
    };
  }
  if (logic.length || eqs.length) attachBehaviour(def, { pins, logic, eqs });
  def.readout = (el, S) => {
    const rows = pins.slice(0, 10).map((p, k) => [p.name, fmtSI(S.V(el.n[k]), 'V')]);
    for (const [k, v] of Object.entries(el.st?.vars || {})) if (!['high', 'low', 'threshold', 'rout'].includes(k) && rows.length < 14) rows.push([k, v === Z_STATE ? 'z' : String(+(+v).toPrecision(4))]);
    return rows;
  };
  def.measure = (el, S) => ({ v: el.n.length > 1 ? S.V(el.n[0]) - S.V(el.n[1]) : S.V(el.n[0] ?? 0), i: el.ti ? el.ti[0] || 0 : 0 });
  return { def, errors, meta };
}
function hashText(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }

/* Logic and equations: how the part takes part in the simulation (see the Simulator's stamp/accept). */
function attachBehaviour(def, { pins, logic, eqs }) {
  const N = pins.length, outPins = [...new Set(logic.filter((q) => q.pin >= 0).map((q) => q.pin))];
  const vEqs = eqs.filter((q) => q.kind === 'V'), iEqs = eqs.filter((q) => q.kind === 'I');
  const env = (el, S, over) => {
    const st = el.st, vars = st.vars;
    const high = () => (Number.isFinite(+vars.high) ? +vars.high : 5), low = () => (Number.isFinite(+vars.low) ? +vars.low : 0);
    const th = () => (Number.isFinite(+vars.threshold) ? +vars.threshold : (high() + low()) / 2);
    const V = (k) => { const n = el.n[k]; if (over && over.has(n)) return over.get(n); return S ? S.V(n) : 0; };
    return {
      t: S ? S.t : 0, V,
      bool: (k) => (V(k) > th() ? 1 : 0),
      out: (k) => (st.out[k] === Z_STATE ? (V(k) > th() ? 1 : 0) : st.out[k] ? 1 : 0),
      rising: (k) => (!st.prev[k] && V(k) > th() ? 1 : 0),
      falling: (k) => (st.prev[k] && !(V(k) > th()) ? 1 : 0),
      get: (n) => vars[n] ?? 0,
      param: (n) => el.c.props[n] ?? 0,
    };
  };
  const runLogic = (el, S) => {
    const st = el.st, e = env(el, S);
    for (const q of logic) {
      let v;
      try { v = q.fn(e); } catch { v = 0; }
      if (q.pin >= 0) st.out[q.pin] = v === Z_STATE ? Z_STATE : (typeof v === 'number' && Number.isNaN(v) ? 0 : v ? 1 : 0);
      else st.vars[q.target] = v;
    }
    for (let k = 0; k < N; k++) st.prev[k] = e.bool(k);
  };
  const G = (el) => 1 / Math.max(1e-3, Number.isFinite(+el.st.vars.rout) ? +el.st.vars.rout : 10);
  const level = (el, k) => (el.st.out[k] ? (Number.isFinite(+el.st.vars.high) ? +el.st.vars.high : 5) : (Number.isFinite(+el.st.vars.low) ? +el.st.vars.low : 0));
  def.init = (el) => {
    el.st.vars = {}; el.st.out = new Array(N).fill(0); el.st.prev = new Array(N).fill(0);
    if (logic.length) runLogic(el, null);
  };
  const H = 1e-6;
  def.stamp = (el, S) => {
    const st = el.st;
    if (!st.out) def.init(el);
    for (const k of outPins) {
      if (st.out[k] === Z_STATE) continue;
      const g = G(el);
      S.G(el.n[k], 0, g);
      S.Isrc(0, el.n[k], level(el, k) * g);
    }
    // Equations, linearised about the present guess (Newton): f(V) ≈ f(V0) + Σ ∂f/∂Vk (Vk − V0k).
    const lin = (q) => {
      const nodes = [...new Set(q.deps.map((k) => el.n[k]))];
      const e0 = env(el, S), f0 = num(q.fn(e0));
      const g = nodes.map((n) => {
        if (n <= 0) return 0;
        const over = new Map([[n, S.V(n) + H]]);
        return (num(q.fn(env(el, S, over))) - f0) / H;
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
  def.accept = (el, S) => {
    const st = el.st, ti = new Array(N).fill(0);
    for (const k of outPins) if (st.out[k] !== Z_STATE) ti[k] += (S.V(el.n[k]) - level(el, k)) * G(el);
    let row = el.vrow;
    for (const q of vEqs) { const i = S.I(row++); ti[q.a] += i; if (q.b >= 0) ti[q.b] -= i; }
    for (const q of iEqs) { const i = num(q.fn(env(el, S))); ti[q.a] += i; if (q.b >= 0) ti[q.b] -= i; }
    el.ti = ti;
    if (logic.length) runLogic(el, S);
  };
  function num(v) { v = +v; return Number.isFinite(v) ? v : 0; }
}

/* Drawing a custom part: the leads of its side pins, then its symbol. */
function drawPart(g, c, P) {
  const ctx = g.ctx, f = g.fg;
  ctx.save();
  ctx.translate(-P.ox, -P.oy);
  P.pins.forEach((p, k) => { if (p.side !== 'at') g.line(p.x, p.y, p.ex, p.ey, g.tc(k)); });
  for (const cmd of P.cmds) {
    const v = cmd.v;
    if (cmd.op === 'box') {
      g.poly([[0, 0], [P.W, 0], [P.W, P.H], [0, P.H]], f, true, g.bg);
      for (const p of P.pins) {
        if (p.side === 'at') continue;
        const align = p.side === 'left' ? 'left' : p.side === 'right' ? 'right' : 'center';
        const x = p.side === 'left' ? 0.3 : p.side === 'right' ? P.W - 0.3 : p.x;
        const y = p.side === 'top' ? 0.65 : p.side === 'bottom' ? P.H - 0.65 : p.y;
        g.text(p.name, x, y, { size: 0.7, align, color: f, rotate: true });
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
  const numeric = d.props.filter((p) => !p.type || p.type === 'range');
  const lines = ['---', `id: ${newPartId()}`, `name: ${d.name} copy`, 'category: My parts', `prefix: ${d.prefix || 'U'}`, `description: ${d.desc || 'A copy of the built-in ' + d.name.toLowerCase() + '.'}`];
  if (numeric.length) lines.push(`label: {${numeric[0].key}}`);
  lines.push('---', '', `# ${d.name} copy`, '', `Made from the built-in ${d.name.toLowerCase()}: change its drawing, pins or behaviour below.`, '');
  if (numeric.length) {
    lines.push('## Parameters', '');
    for (const p of numeric) lines.push(`- ${p.key}: ${p.label} = ${fmtSI(p.def, '', 6, false)}${p.unit ? ' ' + p.unit : ''}`);
    lines.push('');
  }
  lines.push('## Pins', '');
  d.terms.forEach(([x, y], k) => lines.push(`- ${k + 1} ${names[k]} at ${x} ${y}`));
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
`;

/* The built-in types, their terminals in order (for the format's help and the AI). */
function builtinList() {
  return Object.values(TYPES).filter((d) => !d.custom && !d.hidden && !d.annotation && !d.hasSheet && !['text', 'netlabel', 'logicin', 'logicout'].includes(d.type) && d.terms.length)
    .map((d) => `    ${d.type.padEnd(11)} ${d.terms.length} terminal${d.terms.length > 1 ? 's' : ''}${d.termNames ? ' (' + d.termNames.join(', ') + ')' : d.cat === 'Logic' && d.terms.length > 1 ? ' (inputs, then the output)' : ''}${d.props.filter((p) => !p.type).length ? '; values: ' + d.props.filter((p) => !p.type).map((p) => p.key + (p.unit ? ' [' + p.unit + ']' : '')).join(', ') : ''}`).join('\n');
}
const partSpec = () => PART_SPEC.replace('${BUILTIN_LIST}', builtinList());

/* ------------------------------------------------------------------ */
/* The registry: parts from the library and from circuits              */
/* ------------------------------------------------------------------ */

/** Make a part file a part type (or replace the one with its id). Returns { def, errors }. */
function registerPart(text, { replace = true } = {}) {
  let r;
  try { r = compilePart(text); } catch (e) { return { def: null, errors: [e.message || String(e)] }; }
  if (!r.def) return r;
  if (TYPES[r.def.type] && !replace) return { def: TYPES[r.def.type], errors: r.errors };
  r.def.props ??= [];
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

  /* ---------- the part editor: the file on the left, the part as it looks on the right ---------- */
  buildPartEditor() {
    const ta = $('#pe-text');
    ta.addEventListener('input', () => { clearTimeout(this.peT); this.peT = setTimeout(() => this.renderPartEditor(), 180); });
    ta.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Tab') { e.preventDefault(); document.execCommand('insertText', false, '  '); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); this.savePartEditor(); }
    });
    $('#pe-save').onclick = () => this.savePartEditor();
    $('#pe-help').onclick = () => { const h = $('#pe-spec'); h.hidden = !h.hidden; $('#pe-help').setAttribute('aria-pressed', String(!h.hidden)); if (!h.hidden) h.textContent = partSpec(); };
    $('#pe-ai').onclick = () => this.openPartAi();
    $('#pe-ai-file').onclick = () => $('#pe-ai-input').click();
    $('#pe-ai-input').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; this.partAiFile = f || null; $('#pe-ai-name').textContent = f ? f.name : 'No datasheet chosen'; };
    $('#pe-ai-go').onclick = () => this.runPartAi();
    $('#pe-ai-notes').addEventListener('keydown', (e) => e.stopPropagation());
  },
  /** Open the editor: on a file of the library (ref: where it is), a copy of a built-in part, or a new part. */
  editPart(text, ref = null) {
    this.closeSheets();
    this.peRef = ref;
    $('#pe-text').value = text;
    $('#pe-spec').hidden = true; $('#pe-help').setAttribute('aria-pressed', 'false');
    $('#pe-ai-box').hidden = true;
    this.renderPartEditor();
    this.openSheet('#parteditor');
    setTimeout(() => { const ta = $('#pe-text'); if (!matchMedia('(pointer: coarse)').matches) { ta.focus(); ta.setSelectionRange(0, 0); ta.scrollTop = 0; } }, 80);
  },
  newPart() { this.editPart(BLANK_PART()); },
  editBuiltinCopy(type) { this.editPart(partFromBuiltin(type)); },
  importPart() {
    const inp = $('#part-input');
    inp.onchange = async (e) => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      const text = await f.text();
      const r = compilePart(text);
      if (!r.def) { this.toast('That isn’t a part file'); return; }
      await WB.partsLib.write(text, null);
      this.toast(`“${r.def.name}” added to your parts`);
    };
    inp.click();
  },
  renderPartEditor() {
    const text = $('#pe-text').value, r = compilePart(text), msgs = $('#pe-msgs'), host = $('#pe-preview');
    host.textContent = '';
    if (r.def) {
      const prev = TYPES[r.def.type];
      TYPES[r.def.type] = r.def;
      try {
        const bg = this.canvasColor(), dark = isDarkColor(bg);
        const ink = dark ? { fg: '#f5f5f7', muted: '#a1a1a6', wire: '#a1a1a6' } : { fg: '#1d1d1f', muted: '#6e6e73', wire: '#6e6e73' };
        const cv = Editor.thumbnail({ components: [{ id: 'pv', type: r.def.type, x: 0, y: 0, rot: 0, props: defaultProps(r.def.type) }], wires: [] }, { ...this.editor.colors, ...ink, bg, fill: bg }, 520, 390);
        cv.style.background = bg;
        host.appendChild(cv);
      } finally { if (prev) TYPES[r.def.type] = prev; else delete TYPES[r.def.type]; }
      $('#pe-name').textContent = r.def.name;
      const what = [r.def.terms.length + ' pins', r.def.props.length && r.def.props.length + ' parameters', r.def.expand && 'netlist', r.def.stamp && 'logic or equations'].filter(Boolean).join(' · ');
      $('#pe-what').textContent = what;
    }
    msgs.textContent = '';
    for (const e of r.errors) { const p = document.createElement('p'); p.textContent = e; msgs.appendChild(p); }
    msgs.hidden = !r.errors.length;
    $('#pe-ok').hidden = !!r.errors.length || !r.def;
    return r;
  },
  async savePartEditor() {
    const text = $('#pe-text').value, r = this.renderPartEditor();
    if (!r.def) { this.toast('The part can’t be read yet: see the notes under its picture'); return; }
    try {
      const ok = await WB.partsLib.write(text, this.peRef);
      if (!ok) return;
      this.peRef = ok;
      registerPart(text);
      this.rebuildParts();
      this.commitParts?.();
      this.closeSheet('#parteditor');
      this.toast(`“${r.def.name}” saved to your parts${r.errors.length ? ' (with notes to look at)' : ''}`, 'Place it', () => this.startPlacing(r.def.type, true), 6000);
    } catch (e) { this.report('Couldn’t save the part', e, 'saving a part'); }
  },

  /* ---------- making a part from a datasheet, with the AI of your choosing (Settings → AI) ---------- */
  openPartAi() {
    const box = $('#pe-ai-box');
    box.hidden = !box.hidden;
    $('#pe-ai').setAttribute('aria-pressed', String(!box.hidden));
    const ready = WB.ai.ready();
    $('#pe-ai-state').textContent = ready ? `Using ${WB.ai.PROVIDERS[WB.ai.get().provider].name} · ${WB.ai.model()}` : 'Add an AI key in Settings → AI first.';
    $('#pe-ai-go').disabled = !ready;
  },
  async runPartAi() {
    if (!WB.ai.ready()) { this.toast('Add an AI key in Settings → AI first'); return; }
    const notes = $('#pe-ai-notes').value.trim(), file = this.partAiFile;
    if (!file && !notes) { this.toast('Choose a datasheet, or describe the part'); return; }
    const go = $('#pe-ai-go');
    go.disabled = true; go.textContent = 'Reading the datasheet…';
    this.partAbort?.abort();
    const ctl = (this.partAbort = new AbortController());
    try {
      let attach = null;
      if (file) {
        if (file.size > 30e6) throw new Error('the datasheet is larger than 30 MB');
        const data = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(file); });
        const mime = file.type || (/\.pdf$/i.test(file.name) ? 'application/pdf' : 'text/plain');
        attach = /^text\//.test(mime) ? null : { mime, data, name: file.name };
        if (/^text\//.test(mime)) $('#pe-ai-notes').value = notes + '\n\n' + (await file.text()).slice(0, 200000);
      }
      const system = PART_AI_SYSTEM + '\n\n' + partSpec();
      const prompt = `Write the Circuit Lab part file (.crctlbpart) for this part.${notes ? '\n\nNotes from the user:\n' + $('#pe-ai-notes').value.trim() : ''}\n\nReply with the part file only.`;
      const out = await WB.ai.generate(system, prompt, attach, ctl.signal);
      let text = String(out).trim().replace(/^```[a-z]*\n/i, '').replace(/\n```\s*$/, '');
      const m = text.match(/---[\s\S]*$/);
      if (m) text = m[0];
      if (!/^\s*---/.test(text)) throw new Error('the answer wasn’t a part file');
      if (!/^id\s*:/m.test(text)) text = text.replace(/^(\s*---\n)/, `$1id: ${newPartId()}\n`);
      $('#pe-text').value = text.endsWith('\n') ? text : text + '\n';
      const r = this.renderPartEditor();
      this.toast(r.errors.length ? 'Here is the part: a few lines need a look (see the notes)' : 'Here is the part: check it against the datasheet, then save it');
      $('#pe-ai-box').hidden = true; $('#pe-ai').setAttribute('aria-pressed', 'false');
    } catch (e) {
      if (e.name !== 'AbortError') this.toast('The AI couldn’t make the part: ' + (e.message || e), null, null, 8000);
    } finally { go.disabled = !WB.ai.ready(); go.textContent = 'Make the part'; }
  },
};

const PART_AI_SYSTEM = `You turn electronic component datasheets into part files for Circuit Lab, a circuit simulator.
Read the datasheet (or the user's description) and write ONE part file in the format below.
- Use the datasheet's part number as the name, its pin numbers and pin names, and a short description.
- Choose the clearest symbol: the IC box (just "box") for chips; a builtin drawing or simple lines for
  discrete parts. Put inputs on the left, outputs on the right, power on top, ground at the bottom.
- Model the behaviour as simply as the simulator allows while keeping what matters for a learner:
  Logic for digital chips (one line per output; flip-flops and counters with rising()), a Netlist of
  built-in parts for analog building blocks, Equations for anything else. Supply pins set high/low
  where they make sense (high = V(VCC), low = V(GND)).
- Parameters only for values a user may want to change (supply, gain, resistance, frequency…).
- Never invent pins. If something can't be modelled, leave it out and say so in a note line in the body.
Reply with the file only, starting with ---.`;
