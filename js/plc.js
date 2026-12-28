'use strict';
// A PLC (programmable logic controller) and a few machines for it to run. Its program is made of ladder rungs and of a chart of states
// (js/plcedit.js draws and edits both); it is worked through from the top once every scan (10 ms), as in a real one: read the inputs, work out
// the program, set the outputs. A program is data only (JSON in the part's `prog`): expressions in it are read by a parser of our own, never run as code.
//
//   { tags: { Start: 'I0.0', … }, ld: a ladder sheet (js/plcfn.js), fbd: a sheet of function blocks (js/fbd.js),
//     steps: [{ n, name, x, y, first, acts: [text…] }], trans: [{ from, to, when }] }
// All three may be used side by side, with the same bits. Instead of ld, the ladder may be given as rungs, which is shorter to write; they are made into a sheet:
//   rungs: [{ note, s: [item…], o: [output…] }]
//   item     { c: 'no' | 'nc' | 'p' | 'n', a }    a contact: closed when its bit is 1, 0, just rose, just fell
//            { c: 'cmp', e }                       a comparison: MW0 >= 5
//            { c: 'ton' | 'tof' | 'tp', a: 'T0', pt: '2s' }      { c: 'ctu' | 'ctd', a: 'C0', pv: 5, r: 'I0.1' }
//            { or: [[item…], [item…]] }            branches side by side
//   output   { q: '=' | '/' | 'S' | 'R', a }       { q: 'calc', e: 'MW0 := MW0 + 1' }
// Addresses: I0.0–I3.7, Q0.0–Q3.7 (as many as the PLC has), M0.0–M15.7 (bits), MW0–MW63 (numbers), AI0–AI7, AQ0–AQ7 (volts), T0–T31 (T0, T0.ET), C0–C31 (C0, C0.CV), X1 (a step is on), X1.T;
// comparators A0–A15 and V0–V7, clocks H1–H8, the fast counter K1 (K1, K1.CV), the keys Z1–Z4, summer time W1, texts TX0–TX15 (only coils).

/* ---------- addresses ---------- */
const PLC_MAX = { rungs: 200, steps: 60, trans: 200, tags: 200, items: 40 };
const PLC_ADDR = /^(?:([IQ][0-3])\.([0-7])|M(1[0-5]|\d)\.([0-7])|MW(6[0-3]|[1-5]?\d)|AI([0-7])|AQ([0-7])|T([12]\d|3[01]|\d)(\.ET|\.Q)?|C([12]\d|3[01]|\d)(\.CV|\.Q)?|X([1-9]\d?)(\.T)?|(A)(1[0-5]|\d)|(V)([0-7])|(K)(1)(\.CV)?|(H)([1-8])|(Z)([1-4])|(W)(1)|(TX)(1[0-5]|\d))$/;
/* Which addresses a program uses (while plcReady reads it). What could be a name before there were more analog pins still can. */
let plcSeen = null; const PLC_NAMES = /^(AI[2-7]|AQ[1-7]|A(1[0-5]|\d)|V[0-7]|K1|H[1-8]|Z[1-4]|W1|TX(1[0-5]|\d))$/i;
/** An address or a tag → { kind, i, bit, num (is it a number?), text }, or null. */
function plcAddr(s, tags = {}) {
  let t = String(s ?? '').trim().replace(/^%/, ''); const own = Object.keys(tags).find((k) => k.toLowerCase() === t.toLowerCase()); if (own) t = tags[own];
  const m = t.toUpperCase().match(PLC_ADDR); if (!m) return null; const a = plcAddrOf(m, m[0]); if (plcSeen) plcSeen.push(a); return a;
}
function plcAddrOf(m, text) {
  if (m[1]) return { kind: m[1][0], i: +m[1][1] * 8 + +m[2], text, num: false }; if (m[3]) return { kind: 'M', i: +m[3] * 8 + +m[4], text, num: false }; if (m[5]) return { kind: 'W', i: +m[5], text, num: true };
  if (m[6]) return { kind: 'AI', i: +m[6], text, num: true }; if (m[7]) return { kind: 'AQ', i: +m[7], text, num: true };
  if (m[8]) return { kind: 'T', i: +m[8], text, et: m[9] === '.ET', num: m[9] === '.ET' }; if (m[10]) return { kind: 'C', i: +m[10], text, cv: m[11] === '.CV', num: m[11] === '.CV' };
  if (m[12]) return { kind: 'X', i: +m[12], text, t: !!m[13], num: !!m[13] };
  for (const k of [14, 16, 18, 21, 23, 25, 27]) if (m[k]) return { kind: m[k], i: +m[k + 1], text, cv: k === 18 && !!m[20], num: k === 18 && !!m[20] };
  return null;
}
/** What is kept while it runs. */
const plcMemory = () => ({ I: new Uint8Array(32), Q: new Uint8Array(32), M: new Uint8Array(128), W: new Float64Array(64), AI: new Array(8).fill(0), AQ: new Array(8).fill(0), T: [], C: [], X: 0, xt: 0, was: new Map(), t: 0, dt: 0.01, first: true, K: { d: 0, f: 0 }, H: [], Z: [0, 0, 0, 0], tx: [], lcd: { show: [], text: null }, light: 0, clk: 0, fast: 1, sum: 0, P: null, f: new Map(), force: new Map() });
function plcGet(m, a) {
  switch (a.kind) {
    case 'I': case 'Q': case 'M': return m[a.kind][a.i]; case 'W': return a.text[0] === 'W' ? m.sum : m.W[a.i]; case 'AI': return m.AI[a.i]; case 'AQ': return m.AQ[a.i];
    case 'T': { const t = m.T[a.i]; return a.et ? t?.et || 0 : t?.q ? 1 : 0; } case 'C': { const c = m.C[a.i]; return a.cv ? c?.cv || 0 : c?.q ? 1 : 0; }
    case 'X': return a.t ? (m.X === a.i ? m.xt : 0) : m.X === a.i ? 1 : 0; case 'K': return a.cv ? m.K.cv || 0 : m.K.q ? 1 : 0; case 'Z': return m.Z[a.i - 1];
    case 'A': case 'V': { const f = m.P?.ld.fn[a.text]; if (!f) return 0; const v = (q) => (q.a ? plcGet(m, q.a) : q.n), x = v(f.x) + (f.xo || 0), y = v(f.y) + (f.yo || 0); return (f.op === '~' ? y >= x - f.h - 1e-9 && y <= x + f.h + 1e-9 : plcTest(x, f.op, y)) ? 1 : 0; }
    case 'H': { const f = m.P?.ld.fn[a.text]; return f ? plcEvents((m.H[a.i] ||= {}), f, m.clk) : 0; }
  }
  return 0;
}
function plcSet(m, a, v) { if (a.kind === 'Q' || a.kind === 'M') m[a.kind][a.i] = v ? 1 : 0; else if (a.kind === 'W' && a.num) m.W[a.i] = Number.isFinite(+v) ? clamp(+v, -1e12, 1e12) : 0; else if (a.kind === 'AQ') m.AQ[a.i] = clamp(+v || 0, 0, 10); else if (a.kind === 'C') { (m.C[a.i] ||= { cv: 0, q: 0, was: 0 }).cv = a.cv ? +v || 0 : v ? m.C[a.i].cv : 0; } }
const plcMay = (a) => a && ['Q', 'M', 'W', 'AQ'].includes(a.kind) && a.text !== 'W1';
/** "2s", "500ms", "1.5" (seconds) → seconds, or null. */
function plcTime(s) { const m = String(s ?? '').trim().replace(/^(t|time)#/i, '').match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|min|h)?$/i); return m ? +m[1] * { ms: 1e-3, s: 1, m: 60, min: 60, h: 3600 }[(m[2] || 's').toLowerCase()] : null; }

/* ---------- expressions ---------- */
/** An expression as a tree, or { error }. Words AND, OR, XOR, NOT; = <> < > <= >=; + − * / MOD; numbers, times (2s), addresses, tags. assign: "target := expression". */
function plcExpr(src, tags = {}, assign = false) {
  const S = String(src ?? '').slice(0, 300), tok = []; const re = /\s*(?:(\d+(?:\.\d+)?)(ms|min|s|h)?(?![\w.])|(:=|<=|>=|<>|!=|&&|\|\||[=<>()+\-*/!&|−≤≥≠])|(%?[A-Za-z_\u00C0-\u024F\u0370-\u1FFF\u3040-\uFFEF][\w.\u00C0-\u024F\u0370-\u1FFF\u3040-\uFFEF]*))/gy; let last = 0;
  for (let m; (m = re.exec(S));) { tok.push(m[1] !== undefined ? { n: m[2] ? plcTime(m[1] + m[2]) : +m[1] } : m[3] ? { o: { '&&': 'AND', '&': 'AND', '||': 'OR', '|': 'OR', '!': 'NOT', '!=': '<>', '≠': '<>', '≤': '<=', '≥': '>=', '−': '-' }[m[3]] || m[3] } : /^(and|or|xor|not|mod|true|false)$/i.test(m[4]) ? (/^(true|false)$/i.test(m[4]) ? { n: +/^t/i.test(m[4]) } : { o: m[4].toUpperCase() }) : { w: m[4] }); last = re.lastIndex; }
  if (S.slice(last).trim()) return { error: `“${S.slice(last).trim().slice(0, 12)}” isn’t understood` }; if (!tok.length) return { error: 'nothing is written here' };
  let p = 0, bad = ''; const is = (...o) => tok[p]?.o && o.includes(tok[p].o), fail = (m) => { bad ||= m; return { n: 0 }; };
  const prim = () => { const t = tok[p]; if (!t) return fail('something is missing at the end'); if (t.n !== undefined) { p++; return t; } if (t.w) { p++; const a = plcAddr(t.w, tags); return a ? { a } : fail(`there is no “${t.w}”`); } if (is('(')) { p++; const e = lvl(0); if (is(')')) p++; else fail('a ) is missing'); return e; } if (is('NOT')) { p++; return { f: 'NOT', x: prim() }; } if (is('-')) { p++; return { f: 'neg', x: prim() }; } return fail(`“${t.o}” isn’t expected here`); };
  const L = [['OR'], ['XOR'], ['AND'], ['=', '<>', '<', '>', '<=', '>='], ['+', '-'], ['*', '/', 'MOD']], lvl = (k) => { if (k === L.length) return prim(); let x = lvl(k + 1); while (is(...L[k])) { const f = tok[p++].o; x = { f, x, y: lvl(k + 1) }; } return x; };
  let to = null; if (assign) { if (!tok[0].w || tok[1]?.o !== ':=') return { error: 'write it as target := value' }; to = plcAddr(tok[0].w, tags); if (!plcMay(to)) return { error: `“${tok[0].w}” can’t be set` }; p = 2; }
  const e = lvl(0); if (!bad && p < tok.length) bad = 'there is something too much at the end'; return bad ? { error: bad } : to ? { to, e } : e;
}
function plcCalc(m, e) {
  if (e.n !== undefined) return e.n; if (e.a) return plcGet(m, e.a); const x = plcCalc(m, e.x); if (e.f === 'NOT') return x ? 0 : 1; if (e.f === 'neg') return -x;
  if (e.f === 'AND') return x && plcCalc(m, e.y) ? 1 : 0; if (e.f === 'OR') return x || plcCalc(m, e.y) ? 1 : 0; const y = plcCalc(m, e.y);
  switch (e.f) { case 'XOR': return !x !== !y ? 1 : 0; case '=': return Math.abs(x - y) < 1e-9 ? 1 : 0; case '<>': return Math.abs(x - y) < 1e-9 ? 0 : 1; case '<': return +(x < y); case '>': return +(x > y); case '<=': return +(x <= y); case '>=': return +(x >= y); case '+': return x + y; case '-': return x - y; case '*': return x * y; case '/': return y ? x / y : 0; case 'MOD': return y ? x - y * Math.floor(x / y) : 0; }
  return 0;
}

/* ---------- programs ---------- */
const PLC_BOX = { ton: 'On-delay timer', tof: 'Off-delay timer', tp: 'Pulse', ctu: 'Counter up', ctd: 'Counter down' };
/** A program from a file: only what is known, of the right kinds and sizes. */
function plcProgram(text) {
  let d = null; try { d = typeof text === 'string' ? JSON.parse(text) : text; } catch { /* none */ } d = d && typeof d === 'object' ? d : {};
  const str = (v, n = 60) => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, n) : ''), arr = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []), num = (v, q = 0) => (Number.isFinite(+v) ? +v : q);
  const item = (i, deep) => { if (!i || typeof i !== 'object') return null; if (Array.isArray(i.or)) return deep > 6 ? null : { or: arr(i.or, 12).map((b) => row(b, deep + 1)) }; if (['no', 'nc', 'p', 'n'].includes(i.c)) return { c: i.c, a: str(i.a) }; if (i.c === 'cmp') return { c: 'cmp', e: str(i.e, 200) }; if (['ton', 'tof', 'tp'].includes(i.c)) return { c: i.c, a: str(i.a), pt: str(i.pt, 20) }; if (i.c === 'ctu' || i.c === 'ctd') return { c: i.c, a: str(i.a), pv: clamp(Math.round(num(i.pv, 5)), 0, 1e6), r: str(i.r) }; return null; };
  const row = (r, deep = 0) => arr(r, PLC_MAX.items).map((i) => item(i, deep)).filter(Boolean), tags = {};
  for (const [k, v] of Object.entries(d.tags && typeof d.tags === 'object' ? d.tags : {}).slice(0, PLC_MAX.tags)) if (/^[A-Za-z_\u00C0-\uFFEF][\w\u00C0-\uFFEF]*$/.test(k) && k.length <= 30 && (!plcAddr(k) || PLC_NAMES.test(k)) && plcAddr(v)) tags[k] = plcAddr(v).text;
  const steps = arr(d.steps, PLC_MAX.steps).filter((s) => s && typeof s === 'object').map((s, i) => ({ n: clamp(Math.round(num(s.n, i + 1)), 1, 99), name: str(s.name, 40), x: clamp(num(s.x), -5000, 5000), y: clamp(num(s.y), -5000, 5000), ...(s.first ? { first: true } : {}), acts: arr(s.acts, 12).map((a) => str(a, 120)) })), ids = new Set(steps.map((s) => s.n));
  const rungs = arr(d.rungs, PLC_MAX.rungs).filter((r) => r && typeof r === 'object').map((r) => ({ ...(r.note ? { note: str(r.note, 200) } : {}), s: row(r.s), o: arr(r.o, 8).filter((o) => o && typeof o === 'object').map((o) => (o.q === 'calc' ? { q: 'calc', e: str(o.e, 200) } : { q: ['=', '/', 'S', 'R'].includes(o.q) ? o.q : '=', a: str(o.a) })) }));
  return { tags, ld: d.ld && typeof d.ld === 'object' ? ldRead(d.ld) : rungs.length ? ldFromRungs(rungs, tags) : { lines: [], fn: {} }, fbd: fbdRead(d.fbd), steps, trans: arr(d.trans, PLC_MAX.trans).filter((t) => t && ids.has(+t.from) && ids.has(+t.to)).map((t) => ({ from: +t.from, to: +t.to, when: str(t.when, 200) })) };
}
/** One action of a step: { on: address (while the step is on) } | { set, v } | { calc } | { error }. */
function plcAction(t, tags) { const s = String(t).trim(); if (/:=/.test(s)) { const c = plcExpr(s, tags, true); return c.error ? c : { calc: c }; } const m = s.match(/^([SR])\s+(\S+)$/i), a = plcAddr(m ? m[2] : s, tags); return !a || a.num || !plcMay(a) ? { error: `“${s.slice(0, 20)}” is no output or memory bit` } : m ? { set: a, v: m[1].toUpperCase() === 'S' ? 1 : 0 } : { on: a }; }
const plcCache = new Map();
/** A program ready to run: every address and expression read; what is wrong with it in errors: [{ where, msg }]. */
function plcReady(text) {
  let P = plcCache.get(text); if (P) return P; const d = plcProgram(text), errors = [], T = d.tags; let path = ''; const err = (msg) => { errors.push({ where: path, msg }); }, at = (where, msg) => { errors.push({ where, msg }); };
  plcSeen = []; const ld = ldReady(d.ld, T, at);
  const steps = new Map(), held = new Map(); for (const s of d.steps) { path = `x${s.n}`; const acts = s.acts.filter((a) => a.trim()).map((a) => { const q = plcAction(a, T); if (q.error) err(q.error); if (q.on) held.set(q.on.text, q.on); return q; }); steps.set(s.n, { acts, out: [] }); }
  d.trans.forEach((t, k) => { path = `t${k}`; const e = plcExpr(t.when, T); if (e.error) err(e.error); steps.get(t.from)?.out.push({ to: t.to, e: e.error ? { n: 0 } : e }); });
  const fbd = fbdReady(d.fbd, T, at); P = { ld, fbd, steps, first: d.steps.find((s) => s.first)?.n || d.steps[0]?.n || 0, held: [...held.values()], errors, used: plcSeen, d, fast: ld.fast || fbd.fast, any: ld.lines.length + steps.size + fbd.list.length > 0 }; plcSeen = null; if (plcCache.size > 60) plcCache.delete(plcCache.keys().next().value); plcCache.set(text, P); return P;
}
/** One scan of a program: its states, its ladder, its blocks, one after the other. */
function plcScan(P, m, dt) {
  m.dt = dt; m.t += dt; m.P = P; m.light = 0; m.lcd = { show: [], text: null };
  if (P.steps.size) {
    if (!P.steps.has(m.X)) { m.X = P.first; m.xt = 0; m.enter = true; } else m.xt += dt;
    if (!m.enter) for (const t of P.steps.get(m.X).out) if (plcCalc(m, t.e)) { m.X = t.to; m.xt = 0; m.enter = true; break; }
    for (const a of P.held) plcSet(m, a, 0); for (const a of P.steps.get(m.X)?.acts || []) { if (a.on) plcSet(m, a.on, 1); else if (m.enter && a.set) plcSet(m, a.set, a.v); else if (m.enter && a.calc) plcSet(m, a.calc.to, plcCalc(m, a.calc.e)); } m.enter = false;
  } else m.X = 0;
  ldScan(P.ld, m, dt); fbdScan(P.fbd, m, dt); m.first = false;
}

/* ---------- the controller ---------- */
/* How many inputs and outputs it has is chosen (di, dq, ai, aq). An output is a transistor, which gives 24 V, or the contact of a relay between Q and its
   own L, joined to nothing else (relay: '' none, 'all', or a list: 'Q0.0 Q0.3'). Its pins, for each choice, once: names, places, and which is where. */
const PLC_G = 1, PLC_RIN = 4700, PLC_RELAY = 20, plcBits = (l, i) => `${l}${i >> 3}.${i & 7}`;
const plcRelays = (p) => { const n = ci(p.dq ?? 8, 0, 32), s = String(p.relay ?? '').trim(); if (/^all$/i.test(s)) return range(n, () => true); const L = new Set((s.toUpperCase().match(/[0-3]\.[0-7]/g) || [])); return range(n, (i) => L.has(plcBits('', i))); };
const plcShapes = new Map();
function plcPins(c) {
  const p = c.props, di = ci(p.di ?? 8, 0, 32), dq = ci(p.dq ?? 8, 0, 32), ai = ci(p.ai ?? 2, 0, 8), aq = ci(p.aq ?? 1, 0, 8), relay = plcRelays(p), key = [di, ai, aq, !!p.panel, relay.map(Number).join('')].join(); let s = plcShapes.get(key); if (s) return s;
  const top = ['+24V', 'M', ...range(di, (i) => plcBits('I', i)), ...range(ai, (i) => 'AI' + i)], low = [...range(dq, (i) => (relay[i] ? [plcBits('Q', i), plcBits('L', i)] : [plcBits('Q', i)])).flat(), ...range(aq, (i) => 'AQ' + i), 'M'], names = [...top, ...low];
  const at = [...top.map((_, i) => [-11 + 2 * i, -6]), ...low.map((_, i) => [-9 + 2 * i, 6])], k = Object.fromEntries(names.map((n, j) => [n, j]).reverse()), right = Math.max(-11 + 2 * top.length, -9 + 2 * low.length, p.panel ? 5 : -1);
  s = { names, at, k, right, relay, I: range(di, (i) => k[plcBits('I', i)]), Q: range(dq, (i) => k[plcBits('Q', i)]), L: range(dq, (i) => (relay[i] ? k[plcBits('L', i)] : -1)), AI: range(ai, (i) => k['AI' + i]), AQ: range(aq, (i) => k['AQ' + i]) }; if (plcShapes.size > 200) plcShapes.clear(); plcShapes.set(key, s); return s;
}
/** What of a program the PLC has no pin for: its address, or ''. */
const plcBeyond = (c, P) => { const s = plcPins(c); return P.used.find((a) => (a.kind === 'I' || a.kind === 'Q' || a.kind === 'AI' || a.kind === 'AQ') && a.i >= s[a.kind].length)?.text || ''; };
/* The keys on its front: the first one's place, and which one is at q. */
const PLC_KEYS = -4, plcKey = (c, q) => { const k = Math.round(q[0] - PLC_KEYS); return c.props.panel && k >= 0 && k < 4 && Math.hypot(q[0] - PLC_KEYS - k, q[1] + 0.25) < 0.45 ? k + 1 : 0; };
const PLC_AT = plcPins({ props: {} }).at, PLC_PINS = plcPins({ props: {} }).names;
def('plc', {
  name: 'PLC', cat: 'Automation', prefix: 'PLC', plc: true, open: (app, c) => app.openPlc(c), terms: PLC_AT, termNames: PLC_PINS, termsOf: (c) => plcPins(c).at, termNameOf: (c, k) => plcPins(c).names[k], box: (c) => [-13, -6, plcPins(c).right, 6], labelOff: [0, -6.5], joins: (c) => [[1, plcPins(c).names.length - 1]], earth: [1],
  desc: 'A programmable controller at 24 V. Choose how many digital and analog (0 to 10 V) inputs and outputs it has, and which outputs are relay contacts. Double-tap it to write its program: as a ladder, as function blocks, or as states. It has a screen, four keys and a clock.',
  props: [{ key: 'prog', hidden: true, label: 'prog', type: 'text' }, { key: 'di', label: 'Digital inputs', def: 8, min: 0, max: 32, int: true, pins: true }, { key: 'dq', label: 'Digital outputs', def: 8, min: 0, max: 32, int: true, pins: true }, { key: 'ai', label: 'Analog inputs', def: 2, min: 0, max: 8, int: true, pins: true }, { key: 'aq', label: 'Analog outputs', def: 1, min: 0, max: 8, int: true, pins: true },
    { key: 'relay', label: 'Relay outputs', type: 'text', def: '', own: true, pins: true }, { key: 'scan', label: 'Scan time', unit: 's', def: 0.01, min: 1e-4, max: 1 },
    { key: 'panel', label: 'Screen and keys', type: 'bool', def: true, old: false }, { key: 'clock', label: 'Clock at the start', type: 'text', def: '' }, { key: 'fast', label: 'Clock speed', unit: '×', def: 1, min: 0, max: 1e5 }, { key: 'dst', label: 'Summer time', type: 'select', options: ['off', 'EU', 'US'], names: { off: 'Off', EU: 'Europe', US: 'USA' }, def: 'off' }], label: () => '',
  grabs: (c, q) => plcKey(c, q) > 0, interact(c, phase, q) { if (phase === 'down') { const k = plcKey(c, q); if (!k) return false; c._z = k; return true; } if (phase === 'up' && c._z) { c._z = 0; return true; } return false; },
  draw(g, c, el) {
    const f = g.fg, m = el?.st?.m, s = plcPins(c), r = s.right - 0.5, W = r + 12.5; g.roundRect(-12.5, -5, W, 10, 0.5, f, g.bg); g.roundRect(-12.5, -5, W, 2, 0.4, f, g.bg); g.roundRect(-12.5, 3, W, 2, 0.4, f, g.bg);
    s.at.forEach(([x, y], k) => { const d = y < 0 ? 1 : -1; g.line(x, y, x, y + d, g.tc(k)); g.circle(x, y + d * 1.45, 0.17, f, g.bg); g.text(s.names[k], x, y + d * 2.35, { size: 0.55, weight: 600, color: f, rotate: true }); });
    const led = (x, y, on, col) => { if (on && !g.print) g.glow(x, y, 0.8, col, 0.8); g.roundRect(x - 0.24, y - 0.15, 0.48, 0.3, 0.06, f, on ? `rgb(${col})` : g.bg); };
    s.I.forEach((k, i) => led(s.at[k][0], -1.75, m?.I[i], '48,209,88'));
    s.Q.forEach((k, i) => { const x = s.at[k][0], on = m?.Q[i]; if (!s.relay[i]) { led(x, 1.75, on, '255,159,10'); return; }       // (a relay: its contact, between Q and L)
      led(x + 1, 1.2, on, '255,159,10'); g.line(x, 3, x, 2.3, f); g.line(x, 2.3, x + 0.45, 2.3, f); g.line(x + 2, 3, x + 2, 2.3, f); g.line(x + 2, 2.3, x + 1.55, 2.3, f); g.circle(x + 0.45, 2.3, 0.1, f, f); g.circle(x + 1.55, 2.3, 0.1, f, f); g.line(x + 0.45, 2.3, x + 1.55, on ? 2.3 : 1.8, f, 1.3); });
    const P = c.props.prog ? plcReady(c.props.prog) : null, any = P?.any, tx = r - 2.9; g.text('PLC', tx, -0.35, { size: 1.15, weight: 700, color: g.muted, rotate: true }); if (P && (P.errors.length || plcBeyond(c, P))) g.text('⚠', tx + 2, -0.35, { size: 0.8, color: '#ff9f0a' });
    g.text(!any ? 'no program' : P.steps.size && m?.X ? P.d.steps.find((q) => q.n === m.X)?.name || `X${m.X}` : 'RUN', tx, 0.75, { size: 0.55, color: any ? '#30b553' : g.muted, rotate: true });
    if (!c.props.panel) return;      // (the screen: dark green on light, and lit while the program says so; the keys Z1 to Z4)
    const lit = m?.light && !g.print; g.roundRect(-12, -1.45, 7.2, 2.4, 0.15, f, g.print ? '#fff' : lit ? '#b8e06a' : '#8fa37a'); const rows = m ? plcScreen(m, any ? P : null, s) : []; rows.forEach((t, i) => { if (t.trim()) g.text(t.replace(/ /g, '\u00a0'), -11.8, -1.1 + 0.57 * i, { size: 0.6, weight: 600, align: 'left', color: '#16210b', mono: true, rotate: true }); });
    for (let i = 0; i < 4; i++) { const on = c._z === i + 1, x = PLC_KEYS + i; g.circle(x, -0.25, 0.38, f, on && !g.print ? '#ff9f0a' : g.bg); g.text(String(i + 1), x, -0.25, { size: 0.45, weight: 700, color: on ? '#fff' : f, rotate: true }); }
  },
  paths: (c) => plcPins(c).at.map(([x, y], k) => ({ pts: [[x, y], [x, y + (y < 0 ? 1 : -1)]], k })),
  mayRest: (k, el) => { const n = plcPins(el.c).names[k]; return n !== '+24V' && n !== 'M'; }, loneV(el, k) { const s = plcPins(el.c), m = el.st.m, q = s.Q.indexOf(k), a = s.AQ.indexOf(k); return q >= 0 ? (m.Q[q] && !s.relay[q] ? 24 : 0) : a >= 0 ? m.AQ[a] : 0; }, reactive: false,
  init(el) { el.st.m = plcMemory(); el.st.m.t0 = plcClock(el.c.props.clock); el.st.tick = clamp(+el.c.props.scan || 0.01, 1e-4, 1); }, connect(el) { el.idle = el.pts.map((p) => !!p.lone); },
  next: (el) => el.st.tick,
  fire(el, t) {
    const st = el.st, m = st.m, s = plcPins(el.c), T = clamp(+el.c.props.scan || 0.01, 1e-4, 1), V = (k) => (el.idle[k] || !el.simV ? 0 : el.simV(el.n[k])); st.tick = (Math.round(t / T) + 1) * T;
    s.I.forEach((k, i) => { const v = V(k); m.I[i] = v > 11 ? 1 : v < 5 ? 0 : m.I[i]; }); s.AI.forEach((k, i) => { m.AI[i] = Math.round(clamp(V(k), 0, 11) * 2764.8) / 2764.8; });
    for (let i = s.I.length; i < 32; i++) m.I[i] = 0; for (let i = s.AI.length; i < 8; i++) m.AI[i] = 0;
    for (const [a, v] of m.force) if (a[0] === 'I') m.I[+a[1] * 8 + +a[3]] = v; else if (a.startsWith('AI')) m.AI[+a[2]] = v;
    const p = el.c.props; m.fast = Number.isFinite(+p.fast) ? +p.fast : 1; m.clk = m.t0 + t * 1000 * m.fast; m.sum = plcSummer(m.clk, p.dst); for (let i = 0; i < 4; i++) m.Z[i] = el.c._z === i + 1 ? 1 : 0;
    if (p.prog) plcScan(plcReady(p.prog), m, T); else { m.Q.fill(0); m.AQ.fill(0); m.first = false; }
  },
  stamp(el, S) {
    const n = el.n, m = el.st.m, s = plcPins(el.c); S.G(n[0], 0, 20); S.Isrc(0, n[0], 480);                 // (its own 24 V supply, behind 50 mΩ)
    for (const k of s.I) if (!el.idle[k]) S.G(n[k], 0, 1 / PLC_RIN);
    s.Q.forEach((k, i) => {
      const l = s.L[i]; if (l >= 0) { if (!el.idle[k]) S.G(n[k], 0, 1e-10); if (!el.idle[l]) S.G(n[l], 0, 1e-10); if (!el.idle[k] && !el.idle[l]) S.G(n[k], n[l], m.Q[i] ? PLC_RELAY : 1e-10); return; }
      if (!el.idle[k]) { S.G(n[k], 0, m.Q[i] ? PLC_G : 1e-7); if (m.Q[i]) S.Isrc(0, n[k], 24 * PLC_G); }
    });
    for (const k of s.AI) if (!el.idle[k]) S.G(n[k], 0, 1e-5); s.AQ.forEach((k, i) => { if (!el.idle[k]) { S.G(n[k], 0, 0.02); S.Isrc(0, n[k], 0.02 * m.AQ[i]); } });
  },
  accept(el, S) {
    const n = el.n, m = el.st.m, s = plcPins(el.c), N = s.names.length, ti = el.ti?.length === N ? el.ti : (el.ti = new Array(N).fill(0)); el.simV = S.V; ti.fill(0); let over = false; ti[0] = 20 * S.V(n[0]) - 480; let own = ti[0];
    for (const k of s.I) if (!el.idle[k]) own += ti[k] = S.V(n[k]) / PLC_RIN;
    s.Q.forEach((k, i) => {
      const l = s.L[i]; if (l >= 0) { if (!el.idle[k] && !el.idle[l]) { ti[k] = (S.V(n[k]) - S.V(n[l])) * (m.Q[i] ? PLC_RELAY : 1e-10); ti[l] = -ti[k]; if (Math.abs(ti[k]) > 2) over = true; } return; }
      if (!el.idle[k]) { own += ti[k] = m.Q[i] ? (S.V(n[k]) - 24) * PLC_G : 1e-7 * S.V(n[k]); if (ti[k] < -0.5) over = true; }
    });
    for (const k of s.AI) if (!el.idle[k]) own += ti[k] = 1e-5 * S.V(n[k]); s.AQ.forEach((k, i) => { if (!el.idle[k]) own += ti[k] = 0.02 * (S.V(n[k]) - m.AQ[i]); }); ti[1] = -own; el.st.hot = over || ti[0] < -2;
    // (the fast counter sees every step of the simulation, not only the scans: up at the first input, down at the second)
    if (S.mode === 'tran' && el.c.props.prog && plcReady(el.c.props.prog).fast) for (let i = 0; i < 2 && i < s.I.length; i++) { const k = s.I[i], v = el.idle[k] ? 0 : S.V(n[k]), w = (m.K.was ||= [0, 0]), on = v > 11 ? 1 : v < 5 ? 0 : w[i]; if (on && !w[i]) { m.K.d += i ? -1 : 1; m.K.f += i ? -1 : 1; } w[i] = on; }
  },
  over: (el) => el.st.hot, scopes: [], measure: () => ({ v: 0, i: 0 }),
  readout(el) {
    const m = el.st.m, s = plcPins(el.c), P = el.c.props.prog ? plcReady(el.c.props.prog) : null, bytes = (l) => range(Math.ceil(s[l].length / 8), (b) => { const n = Math.min(8, s[l].length - 8 * b); return [n > 1 ? `${l}${b}.0 – ${l}${b}.${n - 1}` : `${l}${b}.0`, range(n, (i) => (m[l][8 * b + i] ? '1' : '0')).join(' ')]; });
    return [...bytes('I'), ...bytes('Q'), ...(P?.steps.size ? [['Step', P.d.steps.find((q) => q.n === m.X)?.name || `X${m.X}`]] : []), ...(s.AI.length ? [['Analog in', s.AI.map((_, i) => fmtSI(m.AI[i], 'V')).join('  ')]] : []), ...(s.AQ.length ? [['Analog out', s.AQ.map((_, i) => fmtSI(m.AQ[i], 'V')).join('  ')]] : [])];
  },
  wrong(c) { const P = c.props.prog ? plcReady(c.props.prog) : null, far = P && !P.errors.length ? plcBeyond(c, P) : ''; return P?.errors.length ? `${P.errors.length > 1 ? `${P.errors.length} mistakes in the program, the first: ` : ''}${P.errors[0].msg}` : far ? `the program uses ${far}, which this PLC doesn’t have` : ''; },
  inspect(app, host, c) {
    const s = plcPins(c), n = s.Q.length, on = s.relay.filter(Boolean).length, put = (v) => { reshapePart(app.circuit, c, () => { c.props.relay = v; }); app.commit(); app.refreshInspector(true); };
    if (n) {
      const sec = app.section(host, 'Digital outputs'); app.row(sec, 'All of them', app.dropdown([{ value: '', label: '24 V' }, { value: 'all', label: 'Relay' }, ...(on && on < n ? [{ value: 'some', label: 'Mixed' }] : [])], !on ? '' : on === n ? 'all' : 'some', (v) => { if (v !== 'some') put(v); }));
      const box = document.createElement('div'); box.className = 'ph-pick'; box.style.setProperty('--c', 'var(--accent)'); s.Q.forEach((_, i) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.l10n = 'off'; b.textContent = plcBits('Q', i); b.setAttribute('aria-pressed', String(s.relay[i])); b.onclick = () => { const r = s.relay.map((v, j) => (j === i ? !v : v)); put(r.map((v, j) => (v ? plcBits('Q', j) : '')).filter(Boolean).join(' ')); }; box.append(b); }); sec.append(box);
      const p = document.createElement('div'); p.className = 'isub inote'; p.textContent = 'Tap an output to change it. The marked ones are relay contacts, each between its Q and its own L; the others give 24 V.'; sec.append(p);
    }
    app.actions(host, [['code', 'Program…', () => app.openPlc(c), 'wide']]);
  },
});

/* ---------- machines ---------- */
/* Their signals are 24 V (or 5 V or 3.3 V, for a microcontroller), against the circuit's ground; each has its own power. d.io(values) says what pins one
   has: ins, outs (names; a name with ~ is an analog output, 0 to 10 V), its half width w and its box [top, bottom], and links: { in, out }, the places of
   the pins IN and OUT (or only one of them) by which machines pass on what they carry (d.link: 'water' or 'boxes'), and say: { name: [line, line] }, names written in two lines. d: start(), go(st, u, dt, p, c, el) → the outputs' values,
   draw. A signal's name is written beside its terminal. Without at (a place for each pin) they are in a column at each side.
   Water is a voltage, FLOW for each litre a second, whatever the signals' level; several OUTs on one IN add up, one OUT on several INs is shared out. A
   box is a pulse, 0.6 of the level for a red one, 0.8 for a black and all of it for a silver one, 0.04 less when it is upside down and 0.08 less when it is
   drilled (boxLevel); between machines it is handed over as it is, so none gets lost. */
const M_IN = 2200, FLOW = 0.1, M_LEVEL = (p) => ([5, 3.3].includes(+p.level) ? +p.level : 24), mShapes = new Map(), mKnown = new WeakMap();
const many = (name, n) => (n === 1 ? [name] : range(n, (i) => name + (i + 1)));
function mShape(type, d, c) {
  const o = d.io(c.props); let s = mKnown.get(o); if (s) return s; const key = type + JSON.stringify(o); s = mShapes.get(key); if (s) return s;     // (d.io may give the same object each time)
  const W = o.w, L = o.ins.length, H = o.outs.length, y0 = -Math.floor(Math.max(L, H) / 2) * 2 + (o.shift || 0), side = o.at || [...o.ins.map((_, i) => [-W - 1, y0 + 2 * i]), ...o.outs.map((_, i) => [W + 1, y0 + 2 * i])], ways = ['in', 'out'].filter((w) => o.links?.[w]), links = ways.map((w) => o.links[w]), way = (w) => (ways.includes(w) ? L + H + ways.indexOf(w) : -1);
  const B = [-W, o.box[0], W, o.box[1]], ys = [...side, ...links].map((q) => q[1]); s = { ...o, L, H, side: L + H, in: way('in'), out: way('out'), terms: [...side, ...links], names: [...o.ins, ...o.outs.map((n) => n.replace('~', '')), ...ways.map((w) => w.toUpperCase())], B, box: [-W - 1, Math.min(B[1], ...ys), W + 1, Math.max(B[3], ...ys)] };
  s.dir = s.terms.map(([x, y]) => (x === -W - 1 ? [1, 0] : x === W + 1 ? [-1, 0] : y < 0 ? [0, 1] : [0, -1])); if (mShapes.size > 300) mShapes.clear(); mShapes.set(key, s); mKnown.set(o, s); return s;
}
function machine(type, d) {
  const S0 = (c) => mShape(type, d, c), topOf = (p) => (d.top ? d.top(p) : M_LEVEL(p) === 24 ? 10 : M_LEVEL(p)), props = [{ key: 'level', label: 'Signals', type: 'select', options: ['24', '5', '3.3'], names: { 24: '24 V (PLC)', 5: '5 V (microcontroller)', 3.3: '3.3 V (Pico, ESP32)' }, def: '24' }, ...(d.props || [])], usual = { type, props: Object.fromEntries(props.map((p) => [p.key, p.def])) }, at0 = S0(usual);
  def(type, {
    name: d.name, cat: 'Automation', prefix: d.prefix || 'MC', desc: d.desc, terms: at0.terms, termNames: at0.names, termsOf: (c) => S0(c).terms, termNameOf: (c, k) => S0(c).names[k], pinKey: (n) => String(n).replace(/^(PUMP|PUSH|EYE|METAL|WALK)1$/, '$1').replace(/^END$/, 'EYEOUT').replace(/^CAR$/, 'CAR2'), box: (c) => S0(c).box, labelOff: (c) => [0, S0(c).box[1] - 0.5], machine: true, link: d.link, tells: d.tells, label: () => '',
    props, ...(d.more || {}), noBias: true,
    draw(g, c, el) {
      const f = g.fg, { terms, names, dir, B, side, over, say, in: a } = S0(c), W = B[2], st = el?.st; terms.forEach(([x, y], k) => g.line(x, y, x + dir[k][0], y + dir[k][1], g.tc(k))); g.roundRect(-W, B[1], 2 * W, B[3] - B[1], 0.5, f, g.bg);
      terms.forEach(([x, y], k) => {
        const [dx, dy] = dir[k], on = k >= side ? (k === a ? st?.got : st?.send) > 0 : st?.lit?.[k], two = say?.[names[k]];
        if (dy && two) two.forEach((q, i) => g.text(q, x, y + dy * (1.6 + 0.62 * (dy > 0 ? i : two.length - 1 - i)), { size: 0.5, weight: 600, color: on ? '#ff9500' : g.muted, rotate: true }));
        else if (dx) g.text(two?.join(' ') || names[k], x + dx * 1.35, y, { size: 0.5, weight: 600, align: dx > 0 ? 'left' : 'right', color: on ? '#ff9500' : g.muted, rotate: true }); else g.text(names[k], x + (over ? 0 : 0.45), y + dy * (over ? 1.6 : 1.5), { size: 0.5, weight: 600, align: over ? 'center' : 'left', color: on ? (over ? '#ff9500' : '#0a84ff') : g.muted, rotate: true });
      });
      d.draw(g, c, st?.out ? st : d.start(c.props), c.props, S0(c));
    },
    paths: (c) => { const { terms, dir } = S0(c); return terms.map(([x, y], k) => ({ pts: [[x, y], [x + dir[k][0], y + dir[k][1]]], k })); }, mayRest: () => true,
    loneV(el, k) { const s = S0(el.c); return k < s.L || k === s.in ? 0 : k === s.out ? el.st.send || 0 : el.st.out?.[k - s.L] || 0; },
    /** Which machines its OUT leads to, and how what comes in at its IN is shared. */
    connect(el, net) {
      el.idle = el.pts.map((p) => !!p.lone); el.to = []; el.ring = undefined; el.fed = 0; el.share = 1; el.self = el.odd = false; const s = S0(el.c); if (s.in < 0 && s.out < 0) return;
      const nodeOf = (e, way) => { if (!e.def.machine || !e.def.link) return -1; const q = e.def.shapeOf(e.c), k = q[way]; return k < 0 || e.pts[k].lone || !(e.n[k] > 0) ? -1 : e.n[k]; }, a = nodeOf(el, 'in'), b = nodeOf(el, 'out'); let ins = 0;
      for (const e of net.elements) {
        if (!e.def.link) continue; const i = nodeOf(e, 'in'), o = nodeOf(e, 'out'), same = e.def.link === d.link; if (a > 0 && o === a) { if (same) el.fed++; else el.odd = true; } if (a > 0 && i === a && same) ins++; if (b > 0 && i === b) { if (same) el.to.push(e); else el.odd = true; }
      }
      el.self = a > 0 && a === b; if (el.fed) el.share = el.fed / ins;
    },
    inspect(app, host, c) { if (props.includes(REV) && !isNew(c.props)) app.actions(host, [['rotate', 'Renew this part', () => { reshapePart(app.circuit, c, () => { d.renew?.(c.props); c.props.rev = 2; }); app.commit(); app.refreshInspector(true); }, 'wide']]); d.inspect?.(app, host, c); },
    shapeOf: S0, topOf, wrong: (c, el) => (el?.self ? d.selfText : el?.odd ? 'its IN or OUT is joined to a machine that carries something else' : ''),
    init(el) { const s = S0(el.c); Object.assign(el.st, d.start(el.c.props), { out: s.outs.map(() => 0), lit: [], u: s.ins.map(() => 0), send: 0, got: 0, come: [] }); },
    stamp(el, S) {
      const { terms, L, in: a, out: b } = S0(el.c), st = el.st;
      for (let k = 0; k < terms.length; k++) { if (el.idle[k]) continue; if (k < L) S.G(el.n[k], 0, 1 / M_IN); else if (k === a) S.G(el.n[k], 0, 1e-6); else { S.G(el.n[k], 0, 0.05); S.Isrc(0, el.n[k], 0.05 * ((k === b ? st.send : st.out[k - L]) || 0)); } }
    }, stepwise: true,
    accept(el, S) {
      const st = el.st, s = S0(el.c), { terms, L, outs, in: a, out: b } = s, V = M_LEVEL(el.c.props), top = topOf(el.c.props), ti = el.ti?.length === terms.length ? el.ti : (el.ti = new Array(terms.length).fill(0));
      for (let k = 0; k < terms.length; k++) ti[k] = el.idle[k] ? 0 : k < L ? S.V(el.n[k]) / M_IN : k === a ? 1e-6 * S.V(el.n[k]) : 0.05 * (S.V(el.n[k]) - ((k === b ? st.send : st.out[k - L]) || 0));
      if (S.mode !== 'tran') return; const u = s.ins.map((_, k) => (el.idle[k] ? 0 : S.V(el.n[k]) > (st.u[k] ? 0.3 : 0.45) * V ? 1 : 0)); st.u = u; st.got = a >= 0 && !el.idle[a] ? Math.max(0, S.V(el.n[a])) : 0;
      const o = d.go(st, u, S.t - (st.t ?? S.t - S.dt), el.c.props, el.c, el); st.t = S.t; st.out = o.map((v, i) => (outs[i][0] === '~' ? clamp(v, 0, 1) * top : v ? V : 0)); st.lit = [...u, ...o.map((v, i) => (outs[i][0] === '~' ? 0 : v))];
    },
    scopes: [], measure: () => ({ v: 0, i: 0 }), readout: (el) => { const s = S0(el.c), st = el.st; return [...(d.tell?.(st, el.c.props, el) || []), ...s.names.slice(0, s.side).map((n, k) => [n, k < s.L ? (st.u[k] ? 'on' : 'off') : s.outs[k - s.L][0] === '~' ? fmtSI(st.out[k - s.L] || 0, 'V') : st.out[k - s.L] ? 'on' : 'off'])]; },
  });
}
const WATER = 'rgba(10,132,255,0.45)', FLOWING = 'rgba(10,132,255,0.8)', lampOn = (g, x, y, r, rgb, on) => { if (on && !g.print) g.glow(x, y, r * 2.6, rgb, 0.7); g.circle(x, y, r, g.fg, on ? `rgb(${rgb})` : g.bg); };
/* rev 2: the pins lie where what they do is drawn. A machine from before (rev 1) keeps its pins, its few signals and what it does, until it is renewed. */
const isNew = (p) => +p.rev === 2, REV = { key: 'rev', hidden: true, label: 'rev', def: 2, old: 1 };
/** A line inside a machine from a pin's name to what it belongs to, lit with the signal. */
const mLead = (g, on, ...pts) => g.poly(pts, on && !g.print ? '#ff9500' : g.muted);
const pumpsOf = (p) => (isNew(p) ? ci(p.pumps ?? 1, 0, 6) : 1), pumpY = (p, i) => (pumpsOf(p) > 5 ? -7 : -5) + 2 * i;
machine('m_tank', {
  name: 'Tank', prefix: 'TK', link: 'water', selfText: 'its OUT is joined to its own IN: the water only goes round', desc: 'A water tank with pumps that fill it and a valve that empties it, two float switches and a level sensor. It holds 100 litres. Joined from OUT to the next one’s IN, tanks pour into each other.',
  io: (p) => { const n = pumpsOf(p), o = { ins: [...many('PUMP', n), 'VALVE'], outs: ['LOW', 'HIGH', '~LEVEL'], w: 9, box: [-7, 7] }; return isNew(p) ? { ...o, box: [-9, 7], at: [...range(n, (i) => [-10, pumpY(p, i)]), [-10, 5], [10, 2], [10, -4], [10, -7]], links: { in: [0, -10], out: [0, 8] } } : o; },
  props: [REV, { key: 'pumps', label: 'Pumps', def: 1, min: 0, max: 6, int: true, pins: true, when: isNew }, { key: 'fill', label: 'Each pump', unit: 'L/s', def: 12, min: 0 }, { key: 'drain', label: 'Valve', unit: 'L/s', def: 8, min: 0 }, { key: 'use', label: 'Always used (leak)', unit: 'L/s', def: 0, min: 0 }, { key: 'v0', label: 'At the start', unit: 'L', def: 20, min: 0, max: 100 }],
  tells: { PUMP: 'Fills the tank while it is on', VALVE: 'Empties the tank while it is on', LOW: 'On from 20 L up', HIGH: 'On from 80 L up', LEVEL: 'The water level: the top of its range is 100 L', IN: 'Water in: 0.1 V for each L/s', OUT: 'Water out through the valve: 0.1 V for each L/s' },
  start: (p) => ({ v: +p.v0 || 0, a: 0, spill: 0, run: [] }), go(st, u, dt, p, c, el) {
    const n = pumpsOf(p), valve = u[n], on = u.slice(0, n), pumps = on.reduce((s, v) => s + v, 0), pour = Math.min(1e4, (st.got / FLOW) * el.share), out = valve * p.drain * (st.v > 0 ? Math.max(0.25, Math.sqrt(st.v / 50)) : 0), use = st.v > 0 ? +p.use : 0;
    const come = (pumps * p.fill + pour) * dt, gone = Math.min(out * dt, st.v + come); st.v += come - gone - use * dt; if (st.v < 0) st.v = 0; if (st.v > 100) { st.spill += st.v - 100; st.v = 100; } st.a += (pumps ? 1 : 0) * dt * 8; st.o = valve; st.p = pumps; st.run = on; st.pour = pour; st.outs = dt > 0 ? gone / dt : 0; st.send = st.outs * FLOW;
    return [st.v >= 20 ? 1 : 0, st.v >= 80 ? 1 : 0, st.v / 100];
  },
  tell: (st, p) => [['Water', `${fmtNum(st.v, 3)} L`], ...(isNew(p) ? [['Flows in', `${fmtNum(st.pour || 0, 3)} L/s`], ['Flows out', `${fmtNum(st.outs || 0, 3)} L/s`]] : []), ...(st.spill > 0.05 ? [['Spilled', `${fmtNum(st.spill, 3)} L`]] : [])],
  draw(g, c, st, p) {
    const f = g.fg, wheel = (x, y, r, on) => { const a = on ? st.a : 0; g.circle(x, y, r, f, g.bg); g.poly([0, 2.1, 4.2].map((b) => [x + 0.8 * r * Math.cos(a + b), y + 0.8 * r * Math.sin(a + b)]), f, true, on ? '#30b553' : g.bg); }, valve = (x, y) => g.poly([[x - 0.7, y - 0.5], [x + 0.7, y + 0.5], [x + 0.7, y - 0.5], [x - 0.7, y + 0.5]], f, true, st.o ? '#30b553' : g.bg), flow = (x, y1, y2) => { if (!g.print && y2 > y1) g.line(x, y1, x, y2, FLOWING, 3); };
    if (!isNew(p)) {
      const h = 9 * (st.v / 100), x0 = -3.2, w = 6.8, y1 = 4.4, y = y1 - h; g.shape((k) => k.rect(x0, y, w, h), 'transparent', g.print ? '#ddd' : WATER); g.poly([[x0, y1 - 9.6], [x0, y1], [x0 + w, y1], [x0 + w, y1 - 9.6]], f); g.text(`${Math.round(st.v)} L`, x0 + w / 2, y1 - 4.6, { size: 1, weight: 700, color: f, rotate: true });
      for (const l of [20, 80]) { const q = y1 - 0.09 * l; g.line(x0 + w, q, x0 + w + 0.9, q, f); lampOn(g, x0 + w + 1.2, q, 0.28, '255,159,10', st.v >= l); }
      g.poly([[-6, -4.6], [-6, -5.9], [x0 + 1, -5.9], [x0 + 1, -5.2]], f); if (st.p) flow(x0 + 1, -5.1, y); wheel(-6, -3.6, 1, st.p); g.line(0.2, y1, 0.2, y1 + 0.7, f); valve(0.2, y1 + 1.2); if (st.o && st.v > 0) flow(0.2, y1 + 1.8, y1 + 2.5); if (st.v >= 100 && st.p) g.text('!', x0 + w / 2, y1 - 8.6, { size: 1, weight: 700, color: '#ff3b30' }); return;
    }
    // (1 L is 0.1 high, from y = 4 up: the floats' pins are at their heights)
    const n = pumpsOf(p), X = 3.5, y = 4 - st.v / 10; g.shape((k) => k.rect(-X, y, 2 * X, 4 - y), 'transparent', g.print ? '#ddd' : WATER); g.poly([[-X, -6.8], [-X, 4], [X, 4], [X, -6.8]], f);
    for (const [l, w] of [[20, 7.2], [80, 7]]) { const q = 4 - l / 10, on = st.v >= l; mLead(g, on, [X + 1.5, q], [w, q]); g.line(X, q, X + 0.9, q, f); lampOn(g, X + 1.2, q, 0.3, '255,159,10', on); }
    mLead(g, false, [2.9, -7], [6.8, -7]); g.roundRect(1.5, -7.5, 1.4, 1, 0.15, f, g.bg); for (const r of [0.35, 0.7]) g.shape((q) => q.arc(2.2, -6.5, r, Math.PI / 2 - 0.6, Math.PI / 2 + 0.6), g.muted);
    if (n) { const last = pumpY(p, n - 1); g.poly([[-4.6, last], [-4.6, -7.8], [-2.5, -7.8], [-2.5, -7]], f); if (st.p) flow(-2.5, -7, y); for (let i = 0; i < n; i++) { const q = pumpY(p, i); mLead(g, st.run?.[i], [n > 1 ? -6.75 : -7, q], [-6.3, q]); g.line(-5, q, -4.6, q, f); wheel(-5.65, q, 0.7, st.run?.[i]); } }
    mLead(g, st.o, [-6.9, 5], [-0.7, 5]); g.line(0, 4, 0, 4.5, f); g.line(0, 5.5, 0, 7, f); valve(0, 5); if (st.outs > 0.01) flow(0, 5.6, 7);
    g.line(0, -9, 0, -7.3, f); if (st.pour > 0.01) flow(0, -9, y); g.text(`${Math.round(st.v)} L`, 1.7, -1, { size: 1, weight: 700, color: f, rotate: true }); if (st.v >= 100 && (st.p || st.pour > 0.01)) g.text('!', -1.6, -5, { size: 1, weight: 700, color: '#ff3b30' });
  },
});
/* The conveyor, along x: 2 grid steps are 10 cm. A pusher's sensors look at the place in front of it. Its boxes are red (0: only light barriers see them),
   black (1: only metal sensors do) or silver (2: both). Before rev 2 there was one pusher, and an END that sees any box; its boxes are red and silver. */
const pushersOf = (p) => (isNew(p) ? ci(p.pushers ?? 3, 0, 6) : 1), beltHalf = (p) => 9.2 + 4 * (Math.max(1, pushersOf(p)) - 1), pushAt = (p) => { const n = pushersOf(p); return range(n, (i) => 8 * i - 4 * (n - 1)); };
/* What a box is, in one number k: its colour (k % 3), 3 more when it is upside down and 6 more when it is drilled (the MPS stations, js/mps.js, do and mind that;
   a conveyor only carries it on). */
const BOXES = [['#ff453a', 0.6], ['#2c2c2e', 0.8], ['#c3c9d1', 1]], colourOf = (k) => k % 3, isDown = (k) => k % 6 > 2, isDrilled = (k) => k > 5, boxLevel = (k) => BOXES[k % 3][1] - (isDown(k) ? 0.04 : 0) - (isDrilled(k) ? 0.08 : 0);
/** Which box a pulse of this height means (a part of the signals' level). One that is none of theirs, made by hand, is a plain box of the nearest colour. */
const boxFor = (q) => { const k = range(12, (i) => i).find((i) => Math.abs(boxLevel(i) - q) < 0.015); return k ?? (q > 0.9 ? 2 : q > 0.7 ? 1 : 0); };
/** The pulses at a machine's IN, as boxes that wait to come in (st.come). */
function boxesIn(st, el, level, dt) { if (el.fed) return; const hi = st.got > 0.4 * level; if (hi && !st.high) { st.high = 1e-9; st.peak = 0; } if (st.high) { st.peak = Math.max(st.peak, st.got); st.high += dt; if (!hi) { st.come.push(boxFor(st.peak / level)); st.high = 0; } } }
/** A box leaves by OUT: a pulse, and handed to the next machine. */
function boxOut(st, el, k) { if (st.pulse.length < 200) st.pulse.push(boxLevel(k)); if (el.to.length) { const q = el.to[(st.turn = ((st.turn || 0) + 1) % el.to.length)].st; if ((q.come ||= []).length < 500) q.come.push(k); } }
/** The pulses at OUT: 0.1 s a box, and 0.05 s between two. */
function boxPulse(st, level, dt) { if (st.pulse.length) { st.pt += dt; st.send = st.pt < 0.1 ? st.pulse[0] * level : 0; if (st.pt >= 0.15) { st.pulse.shift(); st.pt = 0; } } else st.send = 0; }
/** A box from the side, open at its top: its middle, its size, and up: 1, or −1 upside down (between them: turning over). A drilled one has a hole in its bottom. */
function drawBox(g, x, y, w, h, k, up = 1, line = null) {
  const c = colourOf(k), f = line || g.fg, a = 0.23 * w, X = w / 2, Y = (h / 2) * up, d = Y - 0.38 * h * up, fill = g.print ? ['#fff', '#555', '#ccc'][c] : BOXES[c][0]; if (Math.abs(up) < 0.06) { g.line(x - X, y, x + X, y, f, 1.5); return; }
  g.poly([[-X, -Y], [a - X, -Y], [a - X, d], [X - a, d], [X - a, -Y], [X, -Y], [X, Y], [-X, Y]].map(([p, q]) => [x + p, y + q]), f, true, fill); if (isDrilled(k)) { g.shape((q) => q.rect(x - 0.08 * w, y + Math.min(d, Y), 0.16 * w, Math.abs(Y - d)), f, g.bg); }
  if (c === 2) { const s = 0.09 * w; g.line(x - X + 0.1 * w, y + Y * 0.5, x - X + 0.1 * w + s, y + Y * 0.05, '#fff', 1.3); }
}
const bySight = (b) => b.k % 3 !== 1, byField = (b) => b.k % 3 !== 0, inBin = (st, i) => (st.bin[i] || []).reduce((a, b) => a + b, 0), countOf = (l) => `${l?.[0] || 0} red, ${l?.[1] || 0} black, ${l?.[2] || 0} silver`;
/** What is on the belt when it has become longer or shorter: at the same place from its start; what lies beyond its end, or before a pusher that is gone, goes. */
function beltFit(st, p) {
  const E = beltHalf(p), n = pushersOf(p); if (st.E !== undefined && (st.E !== E || st.n !== n)) { const d = st.E - E; st.box = st.box.filter((b) => { b.x += d; return b.off === undefined && b.x <= E + 1.4; }); for (const l of [st.arm, st.bin, st.eye, st.met]) if (l.length > n) l.length = n; } st.E = E; st.n = n;
}
machine('m_belt', {
  name: 'Conveyor', prefix: 'CV', link: 'boxes', selfText: 'its OUT is joined to its own IN: the boxes only go round', desc: 'Red, black and silver boxes come in at the left. A light barrier (EYE) sees the red and the silver ones, a metal sensor (METAL) the black and the silver ones: a pair at the start, one at each pusher, which takes a box off the belt into its bin, and one at the end. Each bin tells when the set number of boxes is in it (BIN) and how full it is (LEVEL). Joined from OUT to the next one’s IN, conveyors pass on their boxes.',
  io(p) {
    if (!isNew(p)) return { ins: ['BELT', 'PUSH'], outs: ['EYE', 'METAL', 'END'], w: 13, box: [-5, 6] };
    const X = pushAt(p), n = X.length, a = X[0] ?? 0, z = X[n - 1] ?? 0, w = 12 + 4 * (Math.max(1, n) - 1), T = -7;
    return { ins: ['BELT', ...X.map((_, i) => 'PUSH' + (i + 1))], outs: ['EYEIN', 'METALIN', ...X.flatMap((_, i) => ['EYE' + (i + 1), 'METAL' + (i + 1)]), 'EYEOUT', 'METALOUT', ...X.flatMap((_, i) => ['BIN' + (i + 1), '~LEVEL' + (i + 1)])], w, box: [-6, 8], at: [[-w - 1, 4], ...X.map((x) => [x, T]), [a - 8, T], [a - 5, T], ...X.flatMap((x) => [[x - 2, T], [x + 2, T]]), [z + 5, T], [z + 8, T], ...X.flatMap((x) => [[x - 2, 9], [x + 2, 9]])], links: { in: [-w - 1, 1], out: [w + 1, 1] }, over: true };
  },
  props: [REV, { key: 'pushers', label: 'Pushers', def: 3, old: 1, min: 0, max: 6, int: true, pins: true, when: isNew }, ...['red', 'black', 'silver', '', '', ''].flatMap((t, i) => { const o = { own: true, when: (p) => isNew(p) && pushersOf(p) > i }, n = i + 1; return [{ key: 'name' + n, label: `Bin ${n}`, type: 'text', def: t, old: '', ...o }, { key: 'at' + n, label: `Bin ${n}: signal from`, unit: 'boxes', def: 5, min: 1, int: true, ...o }, { key: 'full' + n, label: `Bin ${n}: full at`, unit: 'boxes', def: 10, min: 1, int: true, ...o }]; }),
    { key: 'range', label: 'Bin level output', type: 'select', options: ['supply', '10'], names: { supply: '0–24 V', 10: '0–10 V (PLC)' }, def: 'supply', when: (p) => isNew(p) && M_LEVEL(p) === 24 },
    { key: 'v', label: 'Belt speed', unit: 'm/s', def: 0.5, min: 0 }, { key: 'every', label: 'A box every', unit: 's', def: 2.5, min: 0.2 }, { key: 'share', label: 'Of metal', type: 'range', def: 0.4, min: 0, max: 1, step: 0.05, when: (p) => !isNew(p) },
    ...['red', 'black', 'silver'].map((k) => ({ key: k, label: `Share of ${k} boxes`, def: 1, min: 0, when: isNew }))],
  top: (p) => (p.range === '10' && M_LEVEL(p) === 24 ? 10 : M_LEVEL(p)),
  inspect(app, host, c) { if (isNew(c.props)) pushAt(c.props).forEach((_, i) => { const sec = app.section(host, `Bin ${i + 1}`); for (const [k, label] of [['name', 'Name'], ['at', 'Signal from'], ['full', 'Full at']]) app.row(sec, label, app.propControl(c, TYPES.m_belt.props.find((q) => q.key === k + (i + 1)))).dataset.key = k + (i + 1); }); },
  renew: (p) => { p.red = +(1 - p.share).toFixed(2); p.black = 0; p.silver = +p.share; },
  tells: { BELT: 'The belt runs while it is on', PUSH: 'Pushes the box in front of it into the bin', EYEIN: 'On while a red or silver box is at the start', METALIN: 'On while a black or silver box is at the start', EYE: 'On while a red or silver box is in front of the pusher', METAL: 'On while a black or silver box is in front of the pusher', EYEOUT: 'On while a red or silver box is at the end', METALOUT: 'On while a black or silver box is at the end', END: 'On while a box is at the end', IN: 'Boxes in, instead of its own: one for each pulse', OUT: 'Boxes out: a pulse for each that leaves the belt', BIN: 'On while the set number of boxes, or more, is in the bin', LEVEL: 'How full the bin is: the top of its range is a full bin' },
  start: () => ({ box: [], next: 0.5, k: 0, x: 0, arm: [], bin: [], gone: [0, 0, 0], pulse: [], pt: 0, eye: [], met: [], e2: [] }), go(st, u, dt, p, c, el) {
    beltFit(st, p); const V = u[0] * p.v * 20, E = beltHalf(p), at = pushAt(p), n = at.length, level = M_LEVEL(p), now = isNew(p); st.x = (st.x + V * dt) % 1000;
    const room = () => !st.box.some((b) => b.x < 1.8 - E && b.off === undefined), rnd = () => { st.k++; return Math.abs(Math.sin(st.k * 127.1 + 3.7) * 43758.5453) % 1; }, put = (k) => st.box.push({ x: -0.4 - E, y: 0, k });
    const kind = () => { const r = rnd(); if (!now) return r < p.share ? 2 : 0; const w = [p.red, p.black, p.silver].map((v) => Math.max(0, +v || 0)), q = r * (w[0] + w[1] + w[2]); return q < w[0] || !(w[1] + w[2]) ? 0 : q < w[0] + w[1] ? 1 : 2; };
    st.wired = now && el.idle[mBelt.in(c)] === false;
    if (st.wired) { boxesIn(st, el, level, dt); if (st.come.length && room()) put(st.come.shift()); }
    // (a ring of conveyors gets its first boxes from itself: nothing else would bring any)
    if (!st.wired || (st.k < 3 && ringOf(el))) { st.next -= dt; if (st.next <= 0 && room()) { put(kind()); st.next = Math.max(0.2, +p.every); } }
    for (let i = 0; i < n; i++) st.arm[i] = clamp((st.arm[i] || 0) + (u[1 + i] ? 6 : -6) * dt, 0, 1);
    for (const b of st.box) { if (b.off === undefined) { b.x += V * dt; const i = at.findIndex((x, j) => Math.abs(b.x - x) < 1 && st.arm[j] > 0.35); if (i >= 0) b.off = i; } if (b.off !== undefined) b.y = Math.min(3.4, Math.max(b.y, (st.arm[b.off] || 0) * 2.4) + ((st.arm[b.off] || 0) > 0.9 || b.y > 2 ? 5 * dt : 0)); }
    st.box = st.box.filter((b) => { if (b.y >= 3.4) { (st.bin[b.off] ||= [0, 0, 0])[colourOf(b.k)]++; return false; } if (b.x > E + 1.4) { st.gone[colourOf(b.k)]++; if (now) boxOut(st, el, b.k); return false; } return true; });
    boxPulse(st, level, dt);
    const see = (x) => { const b = st.box.find((q) => q.off === undefined && Math.abs(q.x - x) < 0.9); return [!!b && bySight(b), !!b && byField(b)]; }; at.forEach((x, i) => { [st.eye[i], st.met[i]] = see(x); }); st.on = u[0];
    if (!now) { st.end = st.box.some((b) => b.off === undefined && b.x > E - 0.6); return [st.eye[0], st.met[0], st.end]; }
    st.e2 = [...see((at[0] ?? 0) - 6.5), ...see((at[n - 1] ?? 0) + 6.5)]; return [st.e2[0], st.e2[1], ...at.flatMap((_, i) => [st.eye[i], st.met[i]]), st.e2[2], st.e2[3], ...at.flatMap((_, i) => { const m = inBin(st, i); return [m >= Math.max(1, p['at' + (i + 1)] ?? 5) ? 1 : 0, m / Math.max(1, p['full' + (i + 1)] ?? 10)]; })];
  },
  tell: (st, p) => [['At the end', countOf(st.gone)], ...pushAt(p).map((_, i) => [(isNew(p) && p['name' + (i + 1)]) || `Bin ${i + 1}`, countOf(st.bin[i])]), ...(st.come?.length ? [['Waiting to come in', String(st.come.length)]] : [])],
  draw(g, c, st, p, s) {
    beltFit(st, p); const f = g.fg, now = isNew(p), E = beltHalf(p), at = pushAt(p), n = at.length, red = '255,69,58', blue = '10,132,255', sum = (l) => (l || []).reduce((a, b) => a + b, 0); g.roundRect(-E - 1, 0.4, 2 * E + 2, 1.5, 0.75, f, g.bg); const N = Math.round((2 * E + 0.4) / 1.88) + 1; for (let i = 0; i < N; i++) { const x = -E - 0.2 + (i * (2 * E + 0.4)) / (N - 1), a = st.x * 1.4; g.circle(x, 1.15, 0.5, f, g.bg); g.line(x, 1.15, x + 0.42 * Math.cos(a), 1.15 + 0.42 * Math.sin(a), f, 0.7); }
    at.forEach((x, i) => { if (now) { const m = inBin(st, i), h = 2.4 * Math.min(1, m / Math.max(1, p['full' + (i + 1)] ?? 10)), y = s.B[3] - 1.1; if (h) g.shape((q) => q.rect(x - 1.6, 5 - h, 3.2, h), 'transparent', g.print ? '#ddd' : 'rgba(142,142,147,0.35)'); mLead(g, m >= Math.max(1, p['at' + (i + 1)] ?? 5), [x - 1.6, 4.4], [x - 2, 4.4], [x - 2, y]); mLead(g, m > 0, [x + 1.6, 4.4], [x + 2, 4.4], [x + 2, y]); } g.poly([[x - 1.6, 2.6], [x - 1.6, 5], [x + 1.6, 5], [x + 1.6, 2.6]], f); g.text(`${sum(st.bin[i])}`, x, 4.3, { size: 0.7, weight: 600, color: g.muted, rotate: true }); if (now) g.text(String(p['name' + (i + 1)] || '').slice(0, 12), x, 5.8, { size: 0.65, weight: 600, color: f, rotate: true }); }); g.text(`${sum(st.gone)}`, E + 0.2, 2.9, { size: 0.6, color: g.muted, rotate: true });
    for (const b of st.box) drawBox(g, b.x, b.y - 0.45, 1.6, 1.6, b.k, isDown(b.k) ? -1 : 1);
    /* A sensor: its housing, which lights up, and what it looks with (a beam of light down to the belt; a magnetic field). Its pin is above it. */
    const sensor = (x, name, on, rgb, tx) => {
      const col = on ? `rgb(${rgb})` : g.muted; if (now) g.line(x, -5, x, -3.75, col, on ? 1.6 : 1); if (on && !g.print) g.glow(x, -3.2, 1.9, rgb, 0.55); g.roundRect(x - 1.1, -3.75, 2.2, 1.1, 0.2, f, on ? (g.print ? '#ccc' : `rgb(${rgb})`) : g.bg); g.text(name, x, -3.2, { size: 0.52, weight: 700, color: on && !g.print ? '#fff' : f, rotate: true });
      if (name === 'EYE') { const y2 = on ? -1.25 : 0.4, y1 = -2.65, k = (y) => x + ((tx - x) * (y - y1)) / (0.4 - y1); if (on) g.line(x, y1, k(y2), y2, col, 2); else for (let y = y1; y < y2 - 0.1; y += 0.5) g.line(k(y), y, k(y + 0.28), y + 0.28, `rgba(${rgb},0.75)`, 1); g.circle(x, y1, 0.16, col, col); }
      else for (const r of [0.5, 0.85, 1.2]) { const a = Math.atan2(2.4, tx - x); g.shape((q) => q.arc(x, -2.75, r, a - 0.6, a + 0.6), on ? col : `rgba(${rgb},0.6)`); }
    };
    at.forEach((x, i) => { const a = st.arm[i] || 0, y = -3.6 + 1.7 * a, o = now ? 2 : 2.1; sensor(x - o, 'EYE', st.eye[i], red, x - 0.3); sensor(x + o, 'METAL', st.met[i], blue, x + 0.3); if (now) mLead(g, st.u?.[1 + i], [x, -5], [x, -4.7]); g.roundRect(x - 0.7, -4.7, 1.4, 1.2, 0.15, f, g.bg); if (now) g.text(String(i + 1), x, -4.1, { size: 0.7, weight: 700, color: g.muted, rotate: true }); g.line(x, -3.5, x, y + 0.6, f, 1.6); g.line(x - 0.7, y + 0.6, x + 0.7, y + 0.6, f, 1.8); });
    if (!now) { g.text('END', E + 0.2, -4.35, { size: 0.42, color: g.muted, rotate: true }); sensor(E + 0.2, 'EYE', st.end, red, E + 0.2); return; }
    const a = (at[0] ?? 0) - 6.5, z = (at[n - 1] ?? 0) + 6.5, W = s.B[2]; for (const [x, e, m] of [[a, st.e2[0], st.e2[1]], [z, st.e2[2], st.e2[3]]]) { sensor(x - 1.5, 'EYE', e, red, x - 0.3); sensor(x + 1.5, 'METAL', m, blue, x + 0.3); }
    const mx = -E - 0.2 + (2 * E + 0.4) / (N - 1); mLead(g, st.on, [-W + 1.8, 4], [mx - 0.8, 4]); g.line(mx - 0.3, 3.3, mx - 0.3, 1.9, f, 0.8); g.line(mx + 0.3, 3.3, mx + 0.3, 1.9, f, 0.8); g.circle(mx, 4, 0.8, f, st.on && !g.print ? '#30b553' : g.bg); g.text('M', mx, 4, { size: 0.75, weight: 700, color: f, rotate: true });
    if (st.come?.length) g.text(`+${st.come.length}`, -W + 0.9, 2.3, { size: 0.6, color: '#ff9500', rotate: true });
  },
});
/** Do a machine's boxes come back to it, by itself or by others? */
function ringOf(el) { if (el.ring === undefined) { const seen = new Set(), todo = [...el.to]; while (todo.length) { const e = todo.pop(); if (!seen.has(e)) { seen.add(e); todo.push(...(e.to || [])); } } el.ring = seen.has(el); } return el.ring; }
const mBelt = { in: (c) => TYPES.m_belt.shapeOf(c).in };
/* The lift: y of the car's middle at a floor, and of the floor's call button. */
const floorsOf = (p) => (isNew(p) ? ci(p.floors ?? 3, 2, 10) : 3), liftY = (p, k) => (isNew(p) ? 3 * floorsOf(p) - 3 : 6.2) - 6 * k, liftBtnY = (p, k) => liftY(p, k) - (isNew(p) ? 1 : 1.4), liftBtn = (c, q) => range(floorsOf(c.props), (k) => k).findIndex((k) => Math.hypot(q[0] - 3.4, q[1] - liftBtnY(c.props, k)) < 0.8);
machine('m_lift', {
  name: 'Lift', prefix: 'LF', desc: 'A lift between as many floors as you like: a switch at each floor, a call button at each (tap it), a motor each way, and a door that OPEN and CLOSE move, and that can stop half way. OPENED and CLOSED tell where it is.',
  io(p) {
    const n = floorsOf(p), o = { ins: ['UP', 'DOWN', 'OPEN'], outs: [...range(n, (i) => 'F' + (i + 1)), ...range(n, (i) => 'B' + (i + 1)), 'CLOSED'], w: 8, box: [-9, 9] }; if (!isNew(p)) return o;
    const y = (k) => liftY(p, k); return { ...o, ins: [...o.ins, 'CLOSE'], outs: [...o.outs, 'OPENED'], box: [-3 * n - 3, 3 * n], at: [[-9, -3 * n - 1], [-9, -3 * n + 1], [-9, y(0) - 4], [-9, y(0) - 2], ...range(n, (k) => [9, y(k) + 1]), ...range(n, (k) => [9, y(k) - 1]), [-9, y(0) + 2], [-9, y(0)]] };
  },
  props: [REV, { key: 'floors', label: 'Floors', def: 3, min: 2, max: 10, int: true, pins: true, when: isNew }, { key: 'v', label: 'Speed', unit: 'floors/s', def: 0.5, min: 0 }], start: () => ({ y: 0, door: 0, bad: 0, hit: [] }),
  tells: { UP: 'The motor lifts the car while it is on', DOWN: 'The motor lowers the car while it is on', OPEN: 'The door opens while it is on', CLOSE: 'The door closes while it is on', OPENED: 'On while the door is fully open', F: 'On while the car is at this floor', B: 'On while the call button of this floor is pressed', CLOSED: 'On while the door is closed' },
  go(st, u, dt, p, c) { const n = floorsOf(p), m = u[0] - u[1]; if (m && st.door > 0.05) st.bad = 1.5; else st.bad = Math.max(0, st.bad - dt); if (u[0] && u[1]) st.bad = 1.5; if (st.door < 0.3) st.y = clamp(st.y + m * p.v * dt, -0.04, n - 0.96); if (isNew(p) && u[2] && u[3]) st.bad = 1.5; st.dm = isNew(p) ? u[2] - u[3] : u[2] ? 1 : -1; st.door = clamp(st.door + st.dm * (isNew(p) ? 0.8 : 1.4) * dt, 0, 1); st.m = m; if (c._call) { st.hit[c._call - 1] = 0.25; } st.hit = range(n, (k) => Math.max(0, (st.hit[k] || 0) - dt)); return range(n, (k) => (Math.abs(st.y - k) < 0.025 ? 1 : 0)).concat(st.hit.map((v) => (v > 0 ? 1 : 0)), [st.door < 0.02 ? 1 : 0], isNew(p) ? [st.door > 0.98 ? 1 : 0] : []); },
  tell: (st) => [['Floor', fmtNum(st.y + 1, 3)], ['Door', st.door < 0.02 ? 'closed' : st.door > 0.98 ? 'open' : st.dm ? 'moving' : 'half open']],
  more: { interactive: true, grabs: (c, p) => liftBtn(c, p) >= 0, interact(c, phase, pos) { if (phase === 'down') { const k = liftBtn(c, pos); if (k < 0) return false; c._call = k + 1; return true; } if (phase === 'up' && c._call) { c._call = 0; return true; } return false; } },
  draw(g, c, st, p) {
    const f = g.fg, now = isNew(p), n = floorsOf(p), H = 3 * n - 0.6, top = now ? -3 * n - 1.5 : -H; g.line(-2.6, now ? -3 * n + 0.8 : -H, -2.6, H, f); g.line(1.8, now ? -3 * n + 0.8 : -H, 1.8, H, f);
    for (let k = 0; k < n; k++) {
      const y = liftY(p, k), b = liftBtnY(p, k), hit = st.hit?.[k] > 0 || c._call === k + 1, here = Math.abs(st.y - k) < 0.025; g.line(1.8, y + (now ? 2 : 1.9), 5, y + (now ? 2 : 1.9), f); if (now) { mLead(g, hit, [3.9, b], [6.8, b]); mLead(g, here, [2.7, y + 1], [6.8, y + 1]); g.line(1.8, y + 1, 2.2, y + 1, f); lampOn(g, 2.45, y + 1, 0.28, '48,209,88', here); }
      g.text(String(k + 1), now ? 5.6 : 4.6, now ? y : b, { size: 0.8, weight: 700, color: g.muted, rotate: true }); lampOn(g, 3.4, b, 0.5, '255,159,10', hit);
    }
    const y = liftY(p, st.y); g.line(-0.4, now ? -3 * n : top, -0.4, y - 2, g.muted, 0.7); g.roundRect(-2.3, y - 2, 3.8, 3.9, 0.15, st.bad > 0 ? '#ff3b30' : f, g.bg); const d = 1.75 * (1 - 0.92 * st.door); for (const s of [-1, 1]) g.shape((k) => k.rect(s < 0 ? -2.15 : 1.35 - d, y - 1.75, d, 3.5), f, g.print ? '#ddd' : 'rgba(142,142,147,0.35)'); if (st.m && !now) g.text(st.m > 0 ? '▲' : '▼', -0.4, y - 2.6, { size: 0.7, color: '#30b553' }); if (st.bad > 0) g.text('!', -0.4, y, { size: 1.6, weight: 700, color: '#ff3b30' });
    if (!now) return;
    // (the motor at the top of the shaft, and the door's drive beside the lowest floor: where their pins are)
    const m = -3 * n, q = liftY(p, 0); mLead(g, st.u?.[0], [-6.9, m - 1], [-5.2, m - 1]); mLead(g, st.u?.[1], [-6, m + 1], [-5.2, m + 1]); g.line(-3, m - 0.7, -0.4, m - 0.7, f, 0.8); g.line(-3, m + 0.7, -0.4, m + 0.7, f, 0.8); g.circle(-0.4, m, 0.7, f, g.bg); g.circle(-0.4, m, 0.12, f, f); g.roundRect(-5.2, m - 1.5, 2.2, 3, 0.25, f, g.bg); g.text(st.m ? (st.m > 0 ? '▲' : '▼') : 'M', -4.1, m, { size: 1, weight: 700, color: st.m ? '#30b553' : f });
    for (const [dy, x, on] of [[-4, -6.3, st.u?.[2]], [-2, -6.1, st.u?.[3]], [0, -5.6, st.door > 0.98], [2, -5.7, st.door < 0.02]]) mLead(g, on, [x, q + dy], [-5.2, q + dy]); /* (its motor, and the door it moves below) */ g.line(-4.4, q - 1.5, -4.4, q - 0.9, f, 0.8); g.line(-3.8, q - 1.5, -3.8, q - 0.9, f, 0.8); g.roundRect(-5.2, q - 4.5, 2.2, 3, 0.25, f, g.bg); g.roundRect(-5.2, q - 0.9, 2.2, 3.5, 0.25, f, g.bg); const w = 0.85 * (1 - 0.85 * st.door), go = st.u?.[2] - st.u?.[3]; if (!go) g.text('M', -4.1, q - 3, { size: 1, weight: 700, color: f }); for (const s of [-1, 1]) { if (go) g.text((go > 0) === (s < 0) ? '◀' : '▶', -4.1 + 0.5 * s, q - 3, { size: 0.8, color: '#30b553' }); g.shape((k) => k.rect(s < 0 ? -4.95 : -3.25 - w, q - 0.6, w, 2.9), f, g.print ? '#ddd' : 'rgba(142,142,147,0.35)'); }
  },
});
const mainRoad = (p) => (isNew(p) ? [5.43, 24.2, -10] : [6.2, 21, -8.4]);
/* The crossing's buttons: [x, y] of each. What belongs to one light, crosswalk or button stands together, with its pins beside it. */
const walkAt = (p) => (isNew(p) ? [[-4, -8], [4, -8]] : [[6.6, 6.6]]), walkHit = (c, q) => walkAt(c.props).findIndex(([x, y]) => Math.hypot(q[0] - x, q[1] - y) < 0.9);
machine('m_cross', {
  name: 'Crossing', prefix: 'TL', desc: 'A crossing with two sets of traffic lights: 1 for the main road (across), 2 for the side road. People cross each road at a light of their own (PR red, PG green), and ask for it with the button WALK (tap it). CAR1 and CAR2 are on while a car waits in that road.',
  io: (p) => (isNew(p) ? { ins: ['R1', 'Y1', 'G1', 'R2', 'Y2', 'G2', 'PR1', 'PG1', 'PR2', 'PG2'], outs: ['CAR2', 'WALK1', 'WALK2', 'CAR1'], w: 11, box: [-10, 10], over: true, at: [[-8, 11], [-6, 11], [-4, 11], [12, 4], [12, 6], [12, 8], [-12, -6], [-12, -4], [12, -6], [12, -4], [2, 11], [-12, -8], [12, -8], [-10, 11]] } : { ins: ['R1', 'Y1', 'G1', 'R2', 'Y2', 'G2'], outs: ['CAR', 'WALK'], w: 11, box: [-9, 9] }),
  props: [REV, { key: 'q1', label: 'Main road: a car every', unit: 's', def: 1.6, min: 0.3 }, { key: 'q2', label: 'Side road: a car every', unit: 's', def: 5, min: 0.3 }],
  tells: { R1: 'Red light of the main road', Y1: 'Yellow light of the main road', G1: 'Green light of the main road', R2: 'Red light of the side road', Y2: 'Yellow light of the side road', G2: 'Green light of the side road', PR1: 'Red light for people crossing the main road', PG1: 'Green light for people crossing the main road', PR2: 'Red light for people crossing the side road', PG2: 'Green light for people crossing the side road', CAR: 'On while a car waits in the side road', CAR1: 'On while a car waits in the main road', WALK: 'On while the button for crossing the main road is pressed', WALK2: 'On while the button for crossing the side road is pressed' },
  /* (where the cars of the main road stop, where they are gone, and where they come in: since rev 2 before the crosswalk, on a longer road) */
  start: () => ({ a: [], b: [], na: 0.4, nb: 2, bad: 0, L: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], hit: [], who: [[], []], n: 0, k: 0 }), go(st, u, dt, p, c) {
    const [stop1, end1] = mainRoad(p); st.L = u; const road = (R, key, every, go, stop) => { st[key] -= dt; if (st[key] <= 0) { if (!R.some((x) => x.s < 1.6)) { R.push({ s: 0, v: 5, h: st.k++ % 5 }); st[key] = every * (0.6 + (0.8 * ((st.k * 7919) % 100)) / 100); } else st[key] = 0.2; } R.sort((x, y) => y.s - x.s); R.forEach((x, i) => { const ahead = i ? R[i - 1].s - 1.7 : Infinity, line = !go && x.s <= stop && x.s > stop - 5 ? stop : Infinity, room = Math.min(ahead, line) - x.s, want = Math.min(6, Math.max(0, room * 2.6)); x.v += clamp(want - x.v, -16 * dt, 7 * dt); x.s += Math.max(0, x.v) * dt; if (line < Infinity && x.s > line) x.s = line; }); };
    road(st.a, 'na', +p.q1, u[2] || (u[1] && !u[0] && st.a.some((x) => x.s > stop1 - 0.3 && x.s < stop1 + 0.4 && x.v > 4)), stop1); road(st.b, 'nb', +p.q2, u[5], 4.4); st.n += st.a.filter((x) => x.s > end1).length + st.b.filter((x) => x.s > 17).length; st.a = st.a.filter((x) => x.s <= end1); st.b = st.b.filter((x) => x.s <= 17); const now = isNew(p);
    // the people: whoever pressed a button waits for the green, then takes 2.5 s to the other side
    if (now) [0, 1].forEach((k) => { const W = st.who[k], new1 = c._walk === k + 1 && !(st.hit[k] > 0), green = u[7 + 2 * k]; if (new1 && W.length < 6) W.push({ s: 0 }); for (const x of W) if (x.s > 0 || green) x.s += dt / 2.5; st.who[k] = W.filter((x) => x.s < 1); });
    if ((u[2] && (u[5] || u[4])) || (u[5] && u[1]) || (now && ((u[7] && u[2]) || (u[9] && u[5]) || (u[2] && st.who[0].some((x) => x.s > 0.1)) || (u[5] && st.who[1].some((x) => x.s > 0.1))))) st.bad = 1; else st.bad = Math.max(0, st.bad - dt);
    const n = walkAt(p).length; if (c._walk) st.hit[c._walk - 1] = 0.25; st.hit = range(n, (k) => Math.max(0, (st.hit[k] || 0) - dt)); return [(st.car = st.b.some((x) => x.s > 2.6 && x.s <= 4.5 && x.v < 1) ? 1 : 0), ...st.hit.map((v) => (v > 0 ? 1 : 0)), ...(now ? [(st.car1 = st.a.some((x) => x.s > stop1 - 1.8 && x.s <= stop1 + 0.1 && x.v < 1) ? 1 : 0)] : [])];
  },
  tell: (st, p) => [['Cars through', String(st.n)], ...(isNew(p) ? [['People waiting', String(st.who.flat().filter((x) => !x.s).length)]] : [])],
  more: { interactive: true, grabs: (c, p) => walkHit(c, p) >= 0, interact(c, phase, pos) { if (phase === 'down') { const k = walkHit(c, pos); if (k < 0) return false; c._walk = k + 1; return true; } if (phase === 'up' && c._walk) { c._walk = 0; return true; } return false; } },
  draw(g, c, st, p) {
    const f = g.fg, now = isNew(p), H = now ? 9.4 : 8.4, R = now ? 10.4 : 9, X0 = mainRoad(p)[2], road = g.print ? '#e6e6e6' : 'rgba(142,142,147,0.28)', col = ['#ff453a', '#0a84ff', '#30d158', '#ffd60a', '#bf5af2'], RGB = ['255,59,48', '255,204,0', '48,209,88']; g.shape((k) => { k.rect(-R, -1.6, 2 * R, 3.2); k.rect(-1.6, -H, 3.2, H - 1.6); k.rect(-1.6, 1.6, 3.2, H - 1.6); }, 'transparent', road); for (let i = 0; i < 8; i++) { const x = -8.4 + i * 2.3; if (Math.abs(x + 0.5) > 2 && !(now && x < -3 && x > -6)) g.line(x, 0, x + 1.1, 0, g.muted, 0.7); } for (const y of [-7.6, -5.4, -3.2, 2.4, 4.6, 6.8]) if (!(now && (y === -5.4 || y === -3.2))) g.line(0, y, 0, y + 1, g.muted, 0.7);
    if (now) { const z = g.print ? '#fff' : 'rgba(255,255,255,0.85)', zebra = (x, y, w, h) => g.shape((k) => k.rect(x, y, w, h), g.muted, z); for (let i = 0; i < 4; i++) { zebra(-4.6, -1.4 + 0.76 * i, 1.2, 0.42); zebra(-1.4 + 0.76 * i, -4.6, 0.42, 1.2); } mLead(g, st.car, [2, 8.9], [2, 3.8], [1.4, 3.8]); mLead(g, st.car1, [-10, 8.9], [-10, 2], [-5.65, 2], [-5.65, 1.4]); g.roundRect(-6.65, 0.18, 1.95, 1.2, 0.2, st.car1 && !g.print ? '#ff9500' : g.muted, null); g.roundRect(0.18, 2.8, 1.2, 1.95, 0.2, st.car && !g.print ? '#ff9500' : g.muted, null); }
    for (const x of st.a) { const X = X0 + (x.s * 17) / 21; g.roundRect(X - 0.75, 0.35, 1.5, 0.85, 0.25, f, g.print ? '#fff' : col[x.h]); } for (const x of st.b) { const Y = 7.8 - (x.s * 15.6) / 17; g.roundRect(0.35, Y - 0.75, 0.85, 1.5, 0.25, f, g.print ? '#fff' : col[x.h]); }
    /* The lights lie along their road: those of the main road across, those of the side road upright; an arrow says which way they are for. */
    if (!now) {
      const light = (x, y, L, flat) => { g.roundRect(x - (flat ? 1.5 : 0.55), y - (flat ? 0.55 : 1.5), flat ? 3 : 1.1, flat ? 1.1 : 3, 0.3, f, g.bg); RGB.forEach((r, i) => lampOn(g, x + (flat ? 0.95 * (i - 1) : 0), y + (flat ? 0 : 0.95 * (i - 1)), 0.36, r, L[i])); }; light(-5.6, 2.9, st.L, true); g.text('1 →', -8, 2.9, { size: 0.8, weight: 700, color: g.muted, rotate: true }); light(3, 4.2, st.L.slice(3, 6), false); g.text('2 ↑', 4.7, 4.2, { size: 0.8, weight: 700, color: g.muted, rotate: true });
      const [[x, y]] = walkAt(p); lampOn(g, x, y, 0.55, '10,132,255', st.hit[0] > 0 || c._walk); g.text('WALK', x, y + 1.1, { size: 0.5, color: g.muted, rotate: true });
    } else {
      const L = st.L; [-8, -6, -4].forEach((x, i) => mLead(g, L[i], [x, 8.9], [x, 3.6])); [4, 6, 8].forEach((y, i) => mLead(g, L[3 + i], [3.6, y], [9.7, y]));
      g.roundRect(-8.75, 2.35, 5.5, 1.3, 0.4, f, g.bg); g.roundRect(2.75, 3.25, 1.3, 5.5, 0.4, f, g.bg); RGB.forEach((r, i) => { lampOn(g, -8 + 2 * i, 3, 0.46, r, L[i]); lampOn(g, 3.4, 4 + 2 * i, 0.46, r, L[3 + i]); }); g.text('1 →', -2.45, 3, { size: 0.8, weight: 700, color: g.muted, rotate: true }); g.text('2 ↑', 5.3, 9.2, { size: 0.8, weight: 700, color: g.muted, rotate: true });
      for (const [k, s] of [[0, -1], [1, 1]]) { const x = 4 * s, hit = st.hit[k] > 0 || c._walk === k + 1; [[-8, hit, 8.6], [-6, L[6 + 2 * k], 9.4], [-4, L[7 + 2 * k], 9.4]].forEach(([y, on, e]) => mLead(g, on, [x + 0.6 * s, y], [e * s, y])); g.roundRect(x - 0.65, -6.75, 1.3, 3.5, 0.4, f, g.bg); lampOn(g, x, -6, 0.44, RGB[0], L[6 + 2 * k]); lampOn(g, x, -4, 0.44, RGB[2], L[7 + 2 * k]); lampOn(g, x, -8, 0.55, '10,132,255', hit); g.text(k ? '2 ↔' : '1 ↕', x - 1.45 * s, -8, { size: 0.8, weight: 700, color: g.muted, rotate: true }); }
      /* (they wait in line with their button, their light and their crosswalk, and walk straight on) */
      const man = (x, y) => { g.circle(x, y - 0.32, 0.2, f, '#ffd6a5'); g.line(x, y - 0.12, x, y + 0.2, f, 1.6); g.line(x, y + 0.2, x - 0.16, y + 0.5, f, 1.2); g.line(x, y + 0.2, x + 0.16, y + 0.5, f, 1.2); };
      st.who.forEach((W, k) => { const wait = W.filter((q) => !q.s); for (const x of W) { const i = Math.max(0, wait.indexOf(x)), w = 0.55 * Math.ceil(i / 2) * (i % 2 ? 1 : -1); if (k) man(x.s ? 2.3 - 4.6 * x.s : 2.3 + (i % 2) * 0.55, -4 + (x.s ? 0 : 0.95 * Math.floor(i / 2))); else man(-4 + (x.s ? 0 : w), -2.35 + (x.s ? 4.5 * x.s : 0)); } });
    }
    if (st.bad > 0) g.text('!', 0, 0, { size: 2.4, weight: 700, color: '#ff3b30' });
  },
});
