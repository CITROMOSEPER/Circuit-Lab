'use strict';
// A PLC (programmable logic controller) and a few machines for it to run. Its program is made of ladder rungs and of a chart of states
// (js/plcedit.js draws and edits both); it is worked through from the top once every scan (10 ms), as in a real one: read the inputs, work out
// the program, set the outputs. A program is data only (JSON in the part's `prog`): expressions in it are read by a parser of our own, never run as code.
//
//   { tags: { Start: 'I0.0', … }, rungs: [{ note, s: [item…], o: [output…] }], steps: [{ n, name, x, y, first, acts: [text…] }], trans: [{ from, to, when }] }
//   item     { c: 'no' | 'nc' | 'p' | 'n', a }    a contact: closed when its bit is 1, 0, just rose, just fell
//            { c: 'cmp', e }                       a comparison: MW0 >= 5
//            { c: 'ton' | 'tof' | 'tp', a: 'T0', pt: '2s' }      { c: 'ctu' | 'ctd', a: 'C0', pv: 5, r: 'I0.1' }
//            { or: [[item…], [item…]] }            branches side by side
//   output   { q: '=' | '/' | 'S' | 'R', a }       { q: 'calc', e: 'MW0 := MW0 + 1' }
// Addresses: I0.0–I0.7, Q0.0–Q0.7, M0.0–M15.7 (bits), MW0–MW63 (numbers), AI0, AI1, AQ0 (volts), T0–T31 (T0, T0.ET), C0–C31 (C0, C0.CV), X1 (a step is on), X1.T.

/* ---------- addresses ---------- */
const PLC_MAX = { rungs: 200, steps: 60, trans: 200, tags: 200, items: 40 };
const PLC_ADDR = /^(?:([IQ])0\.([0-7])|M(1[0-5]|\d)\.([0-7])|MW(6[0-3]|[1-5]?\d)|AI([01])|AQ(0)|T([12]\d|3[01]|\d)(\.ET|\.Q)?|C([12]\d|3[01]|\d)(\.CV|\.Q)?|X([1-9]\d?)(\.T)?)$/;
/** An address or a tag → { kind, i, bit, num (is it a number?), text }, or null. */
function plcAddr(s, tags = {}) {
  let t = String(s ?? '').trim().replace(/^%/, ''); const own = Object.keys(tags).find((k) => k.toLowerCase() === t.toLowerCase()); if (own) t = tags[own];
  const m = t.toUpperCase().match(PLC_ADDR); if (!m) return null; const text = m[0];
  if (m[1]) return { kind: m[1], i: +m[2], text, num: false }; if (m[3]) return { kind: 'M', i: +m[3] * 8 + +m[4], text, num: false }; if (m[5]) return { kind: 'W', i: +m[5], text, num: true };
  if (m[6]) return { kind: 'AI', i: +m[6], text, num: true }; if (m[7]) return { kind: 'AQ', i: 0, text, num: true };
  if (m[8]) return { kind: 'T', i: +m[8], text, et: m[9] === '.ET', num: m[9] === '.ET' }; if (m[10]) return { kind: 'C', i: +m[10], text, cv: m[11] === '.CV', num: m[11] === '.CV' };
  return { kind: 'X', i: +m[12], text, t: !!m[13], num: !!m[13] };
}
/** What is kept while it runs. */
const plcMemory = () => ({ I: new Uint8Array(8), Q: new Uint8Array(8), M: new Uint8Array(128), W: new Float64Array(64), AI: [0, 0], AQ: [0], T: [], C: [], X: 0, xt: 0, was: new Map(), t: 0, dt: 0.01, on: new Map(), first: true });
function plcGet(m, a) {
  switch (a.kind) {
    case 'I': case 'Q': case 'M': return m[a.kind][a.i]; case 'W': return m.W[a.i]; case 'AI': return m.AI[a.i]; case 'AQ': return m.AQ[0];
    case 'T': { const t = m.T[a.i]; return a.et ? t?.et || 0 : t?.q ? 1 : 0; } case 'C': { const c = m.C[a.i]; return a.cv ? c?.cv || 0 : c?.q ? 1 : 0; }
    case 'X': return a.t ? (m.X === a.i ? m.xt : 0) : m.X === a.i ? 1 : 0;
  }
  return 0;
}
function plcSet(m, a, v) { if (a.kind === 'Q' || a.kind === 'M') m[a.kind][a.i] = v ? 1 : 0; else if (a.kind === 'W') m.W[a.i] = Number.isFinite(+v) ? clamp(+v, -1e12, 1e12) : 0; else if (a.kind === 'AQ') m.AQ[0] = clamp(+v || 0, 0, 10); else if (a.kind === 'C') { (m.C[a.i] ||= { cv: 0, q: 0, was: 0 }).cv = a.cv ? +v || 0 : v ? m.C[a.i].cv : 0; } }
const plcMay = (a) => a && ['Q', 'M', 'W', 'AQ'].includes(a.kind);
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
  for (const [k, v] of Object.entries(d.tags && typeof d.tags === 'object' ? d.tags : {}).slice(0, PLC_MAX.tags)) if (/^[A-Za-z_\u00C0-\uFFEF][\w\u00C0-\uFFEF]*$/.test(k) && k.length <= 30 && !plcAddr(k) && plcAddr(v)) tags[k] = plcAddr(v).text;
  const steps = arr(d.steps, PLC_MAX.steps).filter((s) => s && typeof s === 'object').map((s, i) => ({ n: clamp(Math.round(num(s.n, i + 1)), 1, 99), name: str(s.name, 40), x: clamp(num(s.x), -5000, 5000), y: clamp(num(s.y), -5000, 5000), ...(s.first ? { first: true } : {}), acts: arr(s.acts, 12).map((a) => str(a, 120)) })), ids = new Set(steps.map((s) => s.n));
  return { tags, rungs: arr(d.rungs, PLC_MAX.rungs).filter((r) => r && typeof r === 'object').map((r) => ({ ...(r.note ? { note: str(r.note, 200) } : {}), s: row(r.s), o: arr(r.o, 8).filter((o) => o && typeof o === 'object').map((o) => (o.q === 'calc' ? { q: 'calc', e: str(o.e, 200) } : { q: ['=', '/', 'S', 'R'].includes(o.q) ? o.q : '=', a: str(o.a) })) })), steps, trans: arr(d.trans, PLC_MAX.trans).filter((t) => t && ids.has(+t.from) && ids.has(+t.to)).map((t) => ({ from: +t.from, to: +t.to, when: str(t.when, 200) })) };
}
/** One action of a step: { on: address (while the step is on) } | { set, v } | { calc } | { error }. */
function plcAction(t, tags) { const s = String(t).trim(); if (/:=/.test(s)) { const c = plcExpr(s, tags, true); return c.error ? c : { calc: c }; } const m = s.match(/^([SR])\s+(\S+)$/i), a = plcAddr(m ? m[2] : s, tags); return !a || a.num || !plcMay(a) ? { error: `“${s.slice(0, 20)}” is no output or memory bit` } : m ? { set: a, v: m[1].toUpperCase() === 'S' ? 1 : 0 } : { on: a }; }
const plcCache = new Map();
/** A program ready to run: every address and expression read; what is wrong with it in errors: [{ where, msg }]. */
function plcReady(text) {
  let P = plcCache.get(text); if (P) return P; const d = plcProgram(text), errors = [], T = d.tags; let path = ''; const err = (msg) => { errors.push({ where: path, msg }); };
  const bit = (a) => { const q = plcAddr(a, T); if (!q) err(a ? `there is no “${a}”` : 'an address is missing'); else if (q.num) err(`“${a}” is a number, not a bit`); return q && !q.num ? q : null; };
  const row = (r, at) => r.map((i, k) => { path = `${at}.${k}`; const p = path; if (i.or) return { or: i.or.map((b, j) => row(b, `${p}.${j}`)), p }; if (i.c === 'cmp') { const e = plcExpr(i.e, T); if (e.error) err(e.error); return { c: 'cmp', e: e.error ? { n: 0 } : e, p }; } if (PLC_BOX[i.c]) { const a = plcAddr(i.a, T), timer = i.c[0] === 't'; if (!a || a.kind !== (timer ? 'T' : 'C')) { err(timer ? 'a timer is T0 to T31' : 'a counter is C0 to C31'); return { c: 'none', p }; } const pt = timer ? plcTime(i.pt) : +i.pv; if (pt === null) err(`“${i.pt}” is no time: write 2s or 500ms`); const r0 = !timer && i.r ? bit(i.r) : null; return { c: i.c, i: a.i, pt: pt ?? 1, r: r0, p }; } return { c: i.c, a: bit(i.a), p }; });
  const rungs = d.rungs.map((r, k) => ({ s: row(r.s, `r${k}`), o: r.o.map((o, j) => { path = `r${k}.o${j}`; if (o.q === 'calc') { const c = plcExpr(o.e, T, true); if (c.error) err(c.error); return c.error ? null : { calc: c }; } const a = bit(o.a); if (a && !plcMay(a) && !(a.kind === 'C' && o.q === 'R')) { err(`“${o.a}” can’t be set by the program`); return null; } return a && { q: o.q, a }; }) }));
  const steps = new Map(), held = new Map(); for (const s of d.steps) { path = `x${s.n}`; const acts = s.acts.filter((a) => a.trim()).map((a) => { const q = plcAction(a, T); if (q.error) err(q.error); if (q.on) held.set(q.on.text, q.on); return q; }); steps.set(s.n, { acts, out: [] }); }
  d.trans.forEach((t, k) => { path = `t${k}`; const e = plcExpr(t.when, T); if (e.error) err(e.error); steps.get(t.from)?.out.push({ to: t.to, e: e.error ? { n: 0 } : e }); });
  P = { rungs, steps, first: d.steps.find((s) => s.first)?.n || d.steps[0]?.n || 0, held: [...held.values()], errors, d }; if (plcCache.size > 60) plcCache.delete(plcCache.keys().next().value); plcCache.set(text, P); return P;
}
/** One scan of a program. m.on: what carries power (by place in the program), for the window. */
function plcScan(P, m, dt) {
  m.dt = dt; m.t += dt; m.on.clear(); const edge = (key, v) => { const was = m.was.get(key); m.was.set(key, v); return was === undefined ? v : was; };
  if (P.steps.size) {
    if (!P.steps.has(m.X)) { m.X = P.first; m.xt = 0; m.enter = true; } else m.xt += dt;
    if (!m.enter) for (const t of P.steps.get(m.X).out) if (plcCalc(m, t.e)) { m.X = t.to; m.xt = 0; m.enter = true; break; }
    for (const a of P.held) plcSet(m, a, 0); for (const a of P.steps.get(m.X)?.acts || []) { if (a.on) plcSet(m, a.on, 1); else if (m.enter && a.set) plcSet(m, a.set, a.v); else if (m.enter && a.calc) plcSet(m, a.calc.to, plcCalc(m, a.calc.e)); } m.enter = false;
  } else m.X = 0;
  const run = (row, p) => { for (const i of row) { if (i.or) { let q = 0; if (p) m.on.set(i.p + '<', 1); for (const b of i.or) if (run(b, p)) q = 1; p = q; if (p) m.on.set(i.p, 1); } else { const inn = p; switch (i.c) {
    case 'no': p = p && i.a && plcGet(m, i.a) ? 1 : 0; break; case 'nc': p = p && i.a && !plcGet(m, i.a) ? 1 : 0; break;
    case 'p': { const v = i.a ? plcGet(m, i.a) : 0, w = edge(i.p, v); p = p && v && !w ? 1 : 0; break; } case 'n': { const v = i.a ? plcGet(m, i.a) : 0, w = edge(i.p, v); p = p && !v && w ? 1 : 0; break; }
    case 'cmp': p = p && plcCalc(m, i.e) ? 1 : 0; break;
    case 'ton': { const t = (m.T[i.i] ||= { et: 0, q: 0, was: 0 }); t.et = inn ? Math.min(i.pt, t.was ? t.et + dt : 0) : 0; t.was = inn; t.pt = i.pt; p = t.q = inn && t.et >= i.pt - 1e-9 ? 1 : 0; break; }
    case 'tof': { const t = (m.T[i.i] ||= { et: 0, q: 0, was: 0 }); if (inn) { t.q = 1; t.et = 0; } else if (t.q) { t.et = t.was ? 0 : t.et + dt; if (t.et >= i.pt - 1e-9) { t.q = 0; t.et = i.pt; } } t.was = inn; t.pt = i.pt; p = t.q; break; }
    case 'tp': { const t = (m.T[i.i] ||= { et: 0, q: 0, was: 0 }); if (t.q) { t.et += dt; if (t.et >= i.pt - 1e-9) { t.q = 0; t.et = i.pt; } } else if (inn && !t.was) { t.q = 1; t.et = 0; } else if (!inn) t.et = 0; t.was = inn; t.pt = i.pt; p = t.q; break; }
    case 'ctu': case 'ctd': { const up = i.c === 'ctu', c = (m.C[i.i] ||= { cv: up ? 0 : i.pt, q: 0, was: 1 }); if (inn && !c.was) c.cv += up ? 1 : -1; c.was = inn; if (i.r && plcGet(m, i.r)) c.cv = up ? 0 : i.pt; c.pv = i.pt; p = c.q = (up ? c.cv >= i.pt : c.cv <= 0) ? 1 : 0; break; }
    default: p = 0; } if (inn) m.on.set(i.p + '<', 1); if (p) m.on.set(i.p, 1); } } return p; };
  P.rungs.forEach((r, k) => { const p = run(r.s, 1); if (p) m.on.set('r' + k, 1); for (const o of r.o) { if (!o) continue; if (o.calc) { if (p) plcSet(m, o.calc.to, plcCalc(m, o.calc.e)); } else if (o.q === '=') plcSet(m, o.a, p); else if (o.q === '/') plcSet(m, o.a, !p); else if (p) plcSet(m, o.a, o.q === 'S' ? 1 : 0); } });
  m.first = false;
}

/* ---------- the controller ---------- */
const PLC_TOP = ['+24V', 'M', ...range(8, (i) => `I0.${i}`), 'AI0', 'AI1'], PLC_LOW = [...range(8, (i) => `Q0.${i}`), 'AQ0', 'M'], PLC_PINS = [...PLC_TOP, ...PLC_LOW], PLC_AT = [...PLC_TOP.map((_, i) => [-11 + 2 * i, -6]), ...PLC_LOW.map((_, i) => [-9 + 2 * i, 6])], PK = Object.fromEntries(PLC_PINS.map((n, k) => [n, k]).reverse());
const PLC_G = 1, PLC_RIN = 4700;
def('plc', {
  name: 'PLC', cat: 'Automation', prefix: 'PLC', plc: true, open: (app, c) => app.openPlc(c), terms: PLC_AT, termNames: PLC_PINS, box: [-13, -6, 13, 6], labelOff: [0, -6.5], joins: () => [[PK.M, PLC_PINS.length - 1]], earth: [PK.M],
  desc: 'A programmable controller with 8 inputs and 8 outputs at 24 V, two analog inputs and an output (0 to 10 V). Double-tap it to write its program as ladder rungs or states.',
  props: [{ key: 'prog', hidden: true, label: 'prog', type: 'text' }, { key: 'scan', label: 'Scan time', unit: 's', def: 0.01, min: 1e-4, max: 1 }], label: () => '',
  draw(g, c, el) {
    const f = g.fg, m = el?.st?.m; g.roundRect(-12.5, -5, 25, 10, 0.5, f, g.bg); g.roundRect(-12.5, -5, 25, 2, 0.4, f, g.bg); g.roundRect(-12.5, 3, 25, 2, 0.4, f, g.bg);
    PLC_AT.forEach(([x, y], k) => { const s = y < 0 ? 1 : -1; g.line(x, y, x, y + s, g.tc(k)); g.circle(x, y + s * 1.45, 0.17, f, g.bg); g.text(PLC_PINS[k], x, y + s * 2.35, { size: 0.55, weight: 600, color: f, rotate: true }); });
    const led = (x, y, on, col) => { if (on && !g.print) g.glow(x, y, 0.8, col, 0.8); g.roundRect(x - 0.24, y - 0.15, 0.48, 0.3, 0.06, f, on ? `rgb(${col})` : g.bg); };
    for (let i = 0; i < 8; i++) { led(-7 + 2 * i, -1.75, m?.I[i], '48,209,88'); led(-9 + 2 * i, 1.75, m?.Q[i], '255,159,10'); }
    const P = c.props.prog ? plcReady(c.props.prog) : null, any = P && (P.rungs.length || P.steps.size); g.text('PLC', 9.6, -0.35, { size: 1.15, weight: 700, color: g.muted, rotate: true }); if (P?.errors.length) g.text('⚠', 11.6, -0.35, { size: 0.8, color: '#ff9f0a' });
    g.text(!any ? 'no program' : P.steps.size && m?.X ? P.d.steps.find((s) => s.n === m.X)?.name || `X${m.X}` : 'RUN', 9.6, 0.75, { size: 0.55, color: any ? '#30b553' : g.muted, rotate: true });
  },
  paths: () => PLC_AT.map(([x, y], k) => ({ pts: [[x, y], [x, y + (y < 0 ? 1 : -1)]], k })),
  mayRest: (k) => PLC_PINS[k] !== '+24V' && PLC_PINS[k] !== 'M', loneV(el, k) { const n = PLC_PINS[k], m = el.st.m; return n[0] === 'Q' ? (m.Q[+n[3]] ? 24 : 0) : n === 'AQ0' ? m.AQ[0] : 0; }, reactive: false,
  init(el) { el.st.m = plcMemory(); el.st.tick = clamp(+el.c.props.scan || 0.01, 1e-4, 1); }, connect(el) { el.idle = el.pts.map((p) => !!p.lone); },
  next: (el) => el.st.tick,
  fire(el, t) {
    const st = el.st, m = st.m, T = clamp(+el.c.props.scan || 0.01, 1e-4, 1), V = (k) => (el.idle[k] || !el.simV ? 0 : el.simV(el.n[k])); st.tick = (Math.round(t / T) + 1) * T;
    for (let i = 0; i < 8; i++) { const v = V(PK[`I0.${i}`]); m.I[i] = v > 11 ? 1 : v < 5 ? 0 : m.I[i]; } for (let i = 0; i < 2; i++) m.AI[i] = Math.round(clamp(V(PK[`AI${i}`]), 0, 11) * 2764.8) / 2764.8;
    if (el.c.props.prog) plcScan(plcReady(el.c.props.prog), m, T); else { m.Q.fill(0); m.AQ[0] = 0; }
  },
  stamp(el, S) {
    const n = el.n, m = el.st.m; S.G(n[0], 0, 20); S.Isrc(0, n[0], 480);                 // (its own 24 V supply, behind 50 mΩ)
    for (let i = 0; i < 8; i++) { const a = PK[`I0.${i}`], q = PK[`Q0.${i}`]; if (!el.idle[a]) S.G(n[a], 0, 1 / PLC_RIN); if (!el.idle[q]) { S.G(n[q], 0, m.Q[i] ? PLC_G : 1e-7); if (m.Q[i]) S.Isrc(0, n[q], 24 * PLC_G); } }
    for (const a of [PK.AI0, PK.AI1]) if (!el.idle[a]) S.G(n[a], 0, 1e-5); if (!el.idle[PK.AQ0]) { S.G(n[PK.AQ0], 0, 0.02); S.Isrc(0, n[PK.AQ0], 0.02 * m.AQ[0]); }
  },
  accept(el, S) {
    const n = el.n, m = el.st.m, ti = (el.ti ||= new Array(PLC_PINS.length).fill(0)); el.simV = S.V; ti.fill(0); let over = false; ti[0] = 20 * S.V(n[0]) - 480;
    for (let i = 0; i < 8; i++) { const a = PK[`I0.${i}`], q = PK[`Q0.${i}`]; if (!el.idle[a]) ti[a] = S.V(n[a]) / PLC_RIN; if (!el.idle[q]) { ti[q] = m.Q[i] ? (S.V(n[q]) - 24) * PLC_G : 1e-7 * S.V(n[q]); if (ti[q] < -0.5) over = true; } }
    for (const a of [PK.AI0, PK.AI1]) if (!el.idle[a]) ti[a] = 1e-5 * S.V(n[a]); if (!el.idle[PK.AQ0]) ti[PK.AQ0] = 0.02 * (S.V(n[PK.AQ0]) - m.AQ[0]); ti[PK.M] = -ti.reduce((s, v) => s + v, 0); el.st.hot = over || ti[0] < -2;
  },
  over: (el) => el.st.hot, scopes: [], measure: () => ({ v: 0, i: 0 }),
  readout(el) { const m = el.st.m, b = (a) => [...a].map((v) => (v ? '1' : '0')).join(' '), P = el.c.props.prog ? plcReady(el.c.props.prog) : null; return [['I0.0 – I0.7', b(m.I)], ['Q0.0 – Q0.7', b(m.Q)], ...(P?.steps.size ? [['Step', P.d.steps.find((s) => s.n === m.X)?.name || `X${m.X}`]] : []), ['Analog in', m.AI.map((v) => fmtSI(v, 'V')).join('  ')], ['Analog out', fmtSI(m.AQ[0], 'V')]]; },
  wrong(c) { const P = c.props.prog ? plcReady(c.props.prog) : null; return P?.errors.length ? `${P.errors.length > 1 ? `${P.errors.length} mistakes in the program, the first: ` : ''}${P.errors[0].msg}` : ''; },
  inspect(app, host, c) { app.actions(host, [['code', 'Program…', () => app.openPlc(c), 'wide']]); },
});

/* ---------- machines ---------- */
/* Their signals are 24 V (or 5 V, for a microcontroller), against the circuit's ground; each has its own power. d: ins, outs (names; a name with ~ is
   an analog output, 0 to 10 V), start(), go(st, u, dt, p) → the outputs' values, draw. A signal's name is written beside its terminal. */
const M_IN = 2200;
function machine(type, d) {
  const L = d.ins.length, H = d.outs.length, h = Math.max(L, H), y0 = -Math.floor(h / 2) * 2 + (d.shift || 0), W = d.w || 9, terms = [...d.ins.map((_, i) => [-W - 1, y0 + 2 * i]), ...d.outs.map((_, i) => [W + 1, y0 + 2 * i])], names = [...d.ins, ...d.outs.map((n) => n.replace('~', ''))], B = d.box || [-W, y0 - 2, W, y0 + 2 * h];
  def(type, {
    name: d.name, cat: 'Automation', prefix: d.prefix || 'MC', desc: d.desc, terms, termNames: names, box: [-W - 1, B[1], W + 1, B[3]], labelOff: [0, B[1] - 0.5], machine: true, label: () => '',
    props: [{ key: 'level', label: 'Signals', type: 'select', options: ['24', '5'], names: { 24: '24 V (PLC)', 5: '5 V (microcontroller)' }, def: '24' }, ...(d.props || [])], ...(d.more || {}), noBias: true,
    draw(g, c, el) {
      const f = g.fg; terms.forEach(([x, y], k) => { const s = x < 0 ? 1 : -1; g.line(x, y, x + s, y, g.tc(k)); }); g.roundRect(-W, B[1], 2 * W, B[3] - B[1], 0.5, f, g.bg);
      terms.forEach(([x, y], k) => { const s = x < 0 ? 1 : -1, on = el?.st?.lit?.[k]; g.text(names[k], x + s * 1.35, y, { size: 0.5, weight: 600, align: s > 0 ? 'left' : 'right', color: on ? '#ff9500' : g.muted, rotate: true }); }); d.draw(g, c, el?.st || d.start(c.props), c.props);
    },
    paths: () => terms.map(([x, y], k) => ({ pts: [[x, y], [x + (x < 0 ? 1 : -1), y]], k })), mayRest: () => true, loneV: (el, k) => (k < L ? 0 : el.st.out?.[k - L] || 0), connect(el) { el.idle = el.pts.map((p) => !!p.lone); },
    init(el) { Object.assign(el.st, d.start(el.c.props), { out: d.outs.map(() => 0), lit: [], u: d.ins.map(() => 0) }); },
    stamp(el, S) { for (let k = 0; k < terms.length; k++) { if (el.idle[k]) continue; if (k < L) S.G(el.n[k], 0, 1 / M_IN); else { S.G(el.n[k], 0, 0.05); S.Isrc(0, el.n[k], 0.05 * el.st.out[k - L]); } } }, stepwise: true,
    accept(el, S) {
      const st = el.st, V = +el.c.props.level === 5 ? 5 : 24, ti = (el.ti ||= new Array(terms.length).fill(0)); for (let k = 0; k < terms.length; k++) ti[k] = el.idle[k] ? 0 : k < L ? S.V(el.n[k]) / M_IN : 0.05 * (S.V(el.n[k]) - st.out[k - L]);
      if (S.mode !== 'tran') return; const u = d.ins.map((_, k) => (el.idle[k] ? 0 : S.V(el.n[k]) > (st.u[k] ? 0.3 : 0.45) * V ? 1 : 0)); st.u = u; const o = d.go(st, u, S.t - (st.t ?? S.t - S.dt), el.c.props, el.c); st.t = S.t; st.out = o.map((v, i) => (d.outs[i][0] === '~' ? clamp(v, 0, 1) * (V === 5 ? 5 : 10) : v ? V : 0)); st.lit = [...u, ...o.map((v, i) => (d.outs[i][0] === '~' ? 0 : v))];
    },
    scopes: [], measure: () => ({ v: 0, i: 0 }), readout: (el) => [...(d.tell?.(el.st, el.c.props) || []), ...names.map((n, k) => [n, k < L ? (el.st.u[k] ? 'on' : 'off') : d.outs[k - L][0] === '~' ? fmtSI(el.st.out[k - L], 'V') : el.st.out[k - L] ? 'on' : 'off'])],
  });
}
const WATER = 'rgba(10,132,255,0.45)', lampOn = (g, x, y, r, rgb, on) => { if (on && !g.print) g.glow(x, y, r * 2.6, rgb, 0.7); g.circle(x, y, r, g.fg, on ? `rgb(${rgb})` : g.bg); };
machine('m_tank', {
  name: 'Tank', prefix: 'TK', ins: ['PUMP', 'VALVE'], outs: ['LOW', 'HIGH', '~LEVEL'], w: 9, box: [-9, -7, 9, 7], desc: 'A water tank with a pump that fills it and a valve that empties it, two float switches and a level sensor. It holds 100 litres.',
  props: [{ key: 'fill', label: 'Pump', unit: 'L/s', def: 12, min: 0 }, { key: 'drain', label: 'Valve', unit: 'L/s', def: 8, min: 0 }, { key: 'use', label: 'Always used', unit: 'L/s', def: 0, min: 0 }, { key: 'v0', label: 'At the start', unit: 'L', def: 20, min: 0, max: 100 }],
  start: (p) => ({ v: +p.v0 || 0, a: 0, spill: 0 }), go(st, u, dt, p) { const out = u[1] * p.drain * (st.v > 0 ? Math.max(0.25, Math.sqrt(st.v / 50)) : 0) + (st.v > 0 ? +p.use : 0); st.v += (u[0] * p.fill - out) * dt; if (st.v < 0) st.v = 0; if (st.v > 100) { st.spill += st.v - 100; st.v = 100; } st.a += u[0] * dt * 8; st.o = u[1]; st.p = u[0]; return [st.v >= 20 ? 1 : 0, st.v >= 80 ? 1 : 0, st.v / 100]; },
  tell: (st) => [['Water', `${fmtNum(st.v, 3)} L`], ...(st.spill > 0.05 ? [['Spilled', `${fmtNum(st.spill, 3)} L`]] : [])],
  draw(g, c, st) {
    const f = g.fg, h = 9 * (st.v / 100), x0 = -3.2, w = 6.8, y1 = 4.4; g.shape((k) => k.rect(x0, y1 - h, w, h), 'transparent', g.print ? '#ddd' : WATER); g.poly([[x0, y1 - 9.6], [x0, y1], [x0 + w, y1], [x0 + w, y1 - 9.6]], f); g.text(`${Math.round(st.v)} L`, x0 + w / 2, y1 - 4.6, { size: 1, weight: 700, color: f, rotate: true });
    for (const [l, t] of [[20, st.v >= 20], [80, st.v >= 80]]) { const y = y1 - 0.09 * l; g.line(x0 + w, y, x0 + w + 0.9, y, f); lampOn(g, x0 + w + 1.2, y, 0.28, '255,159,10', t); }
    g.line(-6, -5.9, x0 + 1, -5.9, f); g.line(x0 + 1, -5.9, x0 + 1, -5.2, f); g.line(-6, -5.9, -6, -4.6, f); if (st.p && !g.print) g.line(x0 + 1, -5.1, x0 + 1, y1 - h, WATER.replace('0.45', '0.8'), 3); g.circle(-6, -3.6, 1, f, g.bg); const a = st.a; g.poly([[-6 + 0.8 * Math.cos(a), -3.6 + 0.8 * Math.sin(a)], [-6 + 0.8 * Math.cos(a + 2.1), -3.6 + 0.8 * Math.sin(a + 2.1)], [-6 + 0.8 * Math.cos(a + 4.2), -3.6 + 0.8 * Math.sin(a + 4.2)]], f, true, st.p ? '#30b553' : g.bg);
    g.line(0.2, y1, 0.2, y1 + 0.7, f); g.poly([[-0.5, y1 + 0.7], [0.9, y1 + 1.7], [0.9, y1 + 0.7], [-0.5, y1 + 1.7]], f, true, st.o ? '#30b553' : g.bg); if (st.o && st.v > 0 && !g.print) g.line(0.2, y1 + 1.8, 0.2, y1 + 2.5, WATER.replace('0.45', '0.8'), 3); if (st.v >= 100 && st.p) g.text('!', x0 + w / 2, y1 - 9.8, { size: 1, weight: 700, color: '#ff3b30' });
  },
});
machine('m_belt', {
  name: 'Conveyor', prefix: 'CV', ins: ['BELT', 'PUSH'], outs: ['EYE', 'METAL', 'END'], w: 13, box: [-13, -5, 13, 6], desc: 'Boxes come in at the left, some of metal. A light barrier and a metal sensor sit in front of a pusher, which takes a box off the belt into the bin.',
  props: [{ key: 'v', label: 'Belt speed', unit: 'm/s', def: 0.5, min: 0 }, { key: 'every', label: 'A box every', unit: 's', def: 2.5, min: 0.2 }, { key: 'share', label: 'Of metal', type: 'range', def: 0.4, min: 0, max: 1, step: 0.05 }],
  /* (2 grid steps are 10 cm along the belt; the sensors look at x = 0) */
  start: () => ({ box: [], next: 0.5, k: 0, x: 0, arm: 0, bin: 0, binM: 0, out: [], done: 0, doneM: 0 }), go(st, u, dt, p) {
    const V = u[0] * p.v * 20; st.x = (st.x + V * dt) % 1000; st.next -= dt; if (st.next <= 0 && !st.box.some((b) => b.x < -7.4 && !b.off)) { st.k++; const r = Math.abs(Math.sin(st.k * 127.1 + 3.7) * 43758.5453) % 1; st.box.push({ x: -9.6, y: 0, m: r < p.share }); st.next = Math.max(0.2, +p.every); }
    st.arm = clamp(st.arm + (u[1] ? 6 : -6) * dt, 0, 1); for (const b of st.box) { if (!b.off) { b.x += V * dt; if (Math.abs(b.x) < 1 && st.arm > 0.35) b.off = true; } if (b.off) b.y = Math.min(3.4, Math.max(b.y, st.arm * 2.4) + (st.arm > 0.9 || b.y > 2 ? 5 * dt : 0)); }
    st.box = st.box.filter((b) => { if (b.y >= 3.4) { b.m ? st.binM++ : st.bin++; return false; } if (b.x > 10.6) { b.m ? st.doneM++ : st.done++; return false; } return true; }); const at = st.box.find((b) => !b.off && Math.abs(b.x) < 0.9); st.eye = !!at; st.met = !!at?.m; st.end = st.box.some((b) => !b.off && b.x > 8.6); st.on = u[0]; return [st.eye, st.met, st.end];
  },
  tell: (st) => [['At the end', `${st.done} plain, ${st.doneM} metal`], ['In the bin', `${st.bin} plain, ${st.binM} metal`]],
  draw(g, c, st) {
    const f = g.fg; g.roundRect(-10.2, 0.4, 20.4, 1.5, 0.75, f, g.bg); for (let i = 0; i < 11; i++) { const x = -9.4 + i * 1.88, a = st.x * 1.4; g.circle(x, 1.15, 0.5, f, g.bg); g.line(x, 1.15, x + 0.42 * Math.cos(a), 1.15 + 0.42 * Math.sin(a), f, 0.7); }
    g.poly([[-1.6, 2.6], [-1.6, 5], [1.6, 5], [1.6, 2.6]], f); g.text(`${st.bin + st.binM}`, 0, 5.5, { size: 0.55, color: g.muted, rotate: true }); g.text(`${st.done + st.doneM}`, 10.6, 2.9, { size: 0.6, color: g.muted, rotate: true });
    for (const b of st.box) { g.roundRect(b.x - 0.8, -1.25 + b.y, 1.6, 1.6, 0.12, f, b.m ? (g.print ? '#bbb' : '#9aa4b2') : g.print ? '#eee' : '#d9a566'); if (b.m) g.line(b.x - 0.5, -0.95 + b.y, b.x + 0.1, -0.95 + b.y, '#fff', 0.8); }
    const y = -3.6 + 1.7 * st.arm; g.roundRect(-0.7, -4.7, 1.4, 1.2, 0.15, f, g.bg); g.line(0, -3.5, 0, y + 0.6, f, 1.6); g.line(-0.7, y + 0.6, 0.7, y + 0.6, f, 1.8); lampOn(g, -1.7, -2.1, 0.25, '255,69,58', st.eye); lampOn(g, 1.7, -2.1, 0.25, '10,132,255', st.met); lampOn(g, 9.4, -2.1, 0.25, '255,69,58', st.end); g.line(-1.7, -1.8, -1.1, -0.6, st.eye ? '#ff453a' : g.muted, 0.5); g.line(1.7, -1.8, 1.1, -0.6, st.met ? '#0a84ff' : g.muted, 0.5); g.line(9.4, -1.8, 9.4, 0.3, st.end ? '#ff453a' : g.muted, 0.5);
  },
});
const LIFT_Y = [6.2, 0.2, -5.8];
machine('m_lift', {
  name: 'Lift', prefix: 'LF', ins: ['UP', 'DOWN', 'OPEN'], outs: ['F1', 'F2', 'F3', 'B1', 'B2', 'B3', 'CLOSED'], w: 8, box: [-8, -9, 8, 9], shift: 0, desc: 'A lift between three floors: a switch at each floor, a call button at each (tap it), a motor each way and a door that opens while OPEN is on.',
  props: [{ key: 'v', label: 'Speed', unit: 'floors/s', def: 0.5, min: 0 }], start: () => ({ y: 0, door: 0, bad: 0, hit: [0, 0, 0] }),
  go(st, u, dt, p, c) { const m = u[0] - u[1]; if (m && st.door > 0.05) st.bad = 1.5; else st.bad = Math.max(0, st.bad - dt); if (u[0] && u[1]) st.bad = 1.5; if (st.door < 0.3) st.y = clamp(st.y + m * p.v * dt, -0.04, 2.04); st.door = clamp(st.door + (u[2] ? 1.4 : -1.4) * dt, 0, 1); st.m = m; if (c._call) { st.hit[c._call - 1] = 0.25; } st.hit = st.hit.map((v) => Math.max(0, v - dt)); return [0, 1, 2].map((k) => (Math.abs(st.y - k) < 0.025 ? 1 : 0)).concat(st.hit.map((v) => (v > 0 ? 1 : 0)), [st.door < 0.02 ? 1 : 0]); },
  tell: (st) => [['Floor', fmtNum(st.y + 1, 3)], ['Door', st.door < 0.02 ? 'closed' : st.door > 0.98 ? 'open' : 'moving']],
  more: { interactive: true, grabs: (c, p) => LIFT_Y.some((y) => Math.hypot(p[0] - 3.4, p[1] - y + 1.4) < 0.8), interact(c, phase, pos) { if (phase === 'down') { const k = LIFT_Y.findIndex((y) => Math.hypot(pos[0] - 3.4, pos[1] - y + 1.4) < 0.8); if (k < 0) return false; c._call = k + 1; return true; } if (phase === 'up' && c._call) { c._call = 0; return true; } return false; } },
  draw(g, c, st) {
    const f = g.fg; g.line(-2.6, -8.4, -2.6, 8.4, f); g.line(1.8, -8.4, 1.8, 8.4, f); LIFT_Y.forEach((y, k) => { g.line(1.8, y + 1.9, 5, y + 1.9, f); g.text(String(k + 1), 4.6, y - 1.4, { size: 0.8, weight: 700, color: g.muted, rotate: true }); lampOn(g, 3.4, y - 1.4, 0.5, '255,159,10', st.hit?.[k] > 0 || c._call === k + 1); });
    const y = 6.2 - 6 * st.y; g.line(-0.4, -8.4, -0.4, y - 2, g.muted, 0.7); g.roundRect(-2.3, y - 2, 3.8, 3.9, 0.15, st.bad > 0 ? '#ff3b30' : f, g.bg); const d = 1.75 * (1 - 0.92 * st.door); for (const s of [-1, 1]) g.shape((k) => k.rect(s < 0 ? -2.15 : 1.35 - d, y - 1.75, d, 3.5), f, g.print ? '#ddd' : 'rgba(142,142,147,0.35)'); if (st.m) g.text(st.m > 0 ? '▲' : '▼', -0.4, y - 2.6, { size: 0.7, color: '#30b553' }); if (st.bad > 0) g.text('!', -0.4, y, { size: 1.6, weight: 700, color: '#ff3b30' });
  },
});
machine('m_cross', {
  name: 'Crossing', prefix: 'TL', ins: ['R1', 'Y1', 'G1', 'R2', 'Y2', 'G2'], outs: ['CAR', 'WALK'], w: 11, box: [-11, -9, 11, 9], shift: 0, desc: 'A crossing with two sets of traffic lights: 1 for the main road (across), 2 for the side road. CAR is on while somebody waits in the side road; WALK while its button is pressed (tap it).',
  props: [{ key: 'q1', label: 'Main road: a car every', unit: 's', def: 1.6, min: 0.3 }, { key: 'q2', label: 'Side road: a car every', unit: 's', def: 5, min: 0.3 }],
  start: () => ({ a: [], b: [], na: 0.4, nb: 2, bad: 0, L: [0, 0, 0, 0, 0, 0], hit: 0, n: 0, k: 0 }), go(st, u, dt, p, c) {
    st.L = u; const road = (R, key, every, go, stop) => { st[key] -= dt; if (st[key] <= 0) { if (!R.some((x) => x.s < 1.6)) { R.push({ s: 0, v: 5, h: st.k++ % 5 }); st[key] = every * (0.6 + (0.8 * ((st.k * 7919) % 100)) / 100); } else st[key] = 0.2; } R.sort((x, y) => y.s - x.s); R.forEach((x, i) => { const ahead = i ? R[i - 1].s - 1.7 : Infinity, line = !go && x.s <= stop && x.s > stop - 5 ? stop : Infinity, room = Math.min(ahead, line) - x.s, want = Math.min(6, Math.max(0, room * 2.6)); x.v += clamp(want - x.v, -16 * dt, 7 * dt); x.s += Math.max(0, x.v) * dt; if (line < Infinity && x.s > line) x.s = line; }); };
    road(st.a, 'na', +p.q1, u[2] || (u[1] && !u[0] && st.a.some((x) => x.s > 5.9 && x.s < 6.6 && x.v > 4)), 6.2); road(st.b, 'nb', +p.q2, u[5], 4.4); st.n += st.a.filter((x) => x.s > 21).length + st.b.filter((x) => x.s > 17).length; st.a = st.a.filter((x) => x.s <= 21); st.b = st.b.filter((x) => x.s <= 17);
    if ((u[2] && (u[5] || u[4])) || (u[5] && u[1])) st.bad = 1; else st.bad = Math.max(0, st.bad - dt); if (c._walk) st.hit = 0.25; st.hit = Math.max(0, st.hit - dt); return [st.b.some((x) => x.s > 2.6 && x.s <= 4.5 && x.v < 1) ? 1 : 0, st.hit > 0 ? 1 : 0];
  },
  tell: (st) => [['Cars through', String(st.n)]],
  more: { interactive: true, grabs: (c, p) => Math.hypot(p[0] - 6.6, p[1] - 6.6) < 0.9, interact(c, phase, pos) { if (phase === 'down') { if (Math.hypot(pos[0] - 6.6, pos[1] - 6.6) >= 0.9) return false; c._walk = true; return true; } if (phase === 'up' && c._walk) { c._walk = false; return true; } return false; } },
  draw(g, c, st) {
    const f = g.fg, road = g.print ? '#e6e6e6' : 'rgba(142,142,147,0.28)', col = ['#ff453a', '#0a84ff', '#30d158', '#ffd60a', '#bf5af2']; g.shape((k) => { k.rect(-9, -1.6, 18, 3.2); k.rect(-1.6, -8.4, 3.2, 6.8); k.rect(-1.6, 1.6, 3.2, 6.8); }, 'transparent', road); for (let i = 0; i < 8; i++) { const x = -8.4 + i * 2.3; if (Math.abs(x + 0.5) > 2) g.line(x, 0, x + 1.1, 0, g.muted, 0.7); } for (const y of [-7.6, -5.4, -3.2, 2.4, 4.6, 6.8]) g.line(0, y, 0, y + 1, g.muted, 0.7);
    for (const x of st.a) { const X = -8.4 + (x.s * 17) / 21; g.roundRect(X - 0.75, 0.35, 1.5, 0.85, 0.25, f, g.print ? '#fff' : col[x.h]); } for (const x of st.b) { const Y = 7.8 - (x.s * 15.6) / 17; g.roundRect(0.35, Y - 0.75, 0.85, 1.5, 0.25, f, g.print ? '#fff' : col[x.h]); }
    const light = (x, y, L) => { g.roundRect(x - 0.55, y - 1.5, 1.1, 3, 0.3, f, g.bg); lampOn(g, x, y - 0.95, 0.36, '255,59,48', L[0]); lampOn(g, x, y, 0.36, '255,204,0', L[1]); lampOn(g, x, y + 0.95, 0.36, '48,209,88', L[2]); }; light(-3.6, 3.8, st.L); light(3.6, 3.8, st.L.slice(3)); g.text('1', -4.7, 3.8, { size: 0.7, color: g.muted, rotate: true }); g.text('2', 4.7, 3.8, { size: 0.7, color: g.muted, rotate: true });
    lampOn(g, 6.6, 6.6, 0.55, '10,132,255', st.hit > 0 || c._walk); g.text('WALK', 6.6, 7.7, { size: 0.5, color: g.muted, rotate: true }); if (st.bad > 0) g.text('!', 0, 0, { size: 2.4, weight: 700, color: '#ff3b30' });
  },
});
