'use strict';
// What a PLC's ladder is made of, as in Zelio Soft 2: a sheet of lines, each with five contacts, a coil and a comment, joined by wires; and the functions
// its coils drive and its contacts read. js/plc.js has the controller, js/fbd.js the function blocks, js/plcedit.js draws and edits this.
//
//   ld: { lines: [{ c: [cell × 5], o: coil, v: [2, 5], note }], fn: { T0: {…}, C0: {…}, … }, seq }
//   cell   null (nothing) | '-' (a wire) | { c: 'no' | 'nc' | 'p' | 'n', a } | { c: 'cmp', e }
//   coil   { q: '=' | '/' | '~' | 'S' | 'R', a }     direct, inverted, impulse (each rise turns it over), set, reset (which wins over set)
//          { q: 'calc', e }                           a calculation, while there is power
//          { q: 'TT' | 'RT', a: 'T0' }   { q: 'CC' | 'RC' | 'DC', a: 'C0' }   { q: 'TK' | 'RK', a: 'K1' }   { q: 'TX' | 'RX', a: 'TX0' }   { q: 'TL' }
//   v      where the line is joined to the next one: after its 1st … 5th place. Before the 1st all lines are on the left rail.
//   fn     T0–T31  { k: a type of PLC_TIMER, t: '2s', t2 }       C0–C31  { from: 1 (counts down from p), p: 5 }      K1  { from, p, rep, w: '1s' }
//          A0–A15  { x: 'AI0', op, y: '' (the reference r) | 'AI1', r: 5, h }      V0–V7  { x: 'C0', xo, op, y: '' | 'C1', yo }
//          H1–H8   { r: [{ d: '12345', on: '08:00', off: '18:00' } × 4] }          TX0–TX15  { s: [four lines of 18; {C0.CV} is a value, {time}, {date}] }
// Power goes from left to right, and up and down where lines are joined, as the guide says. The older form, rungs, is turned into such a sheet when it is
// read (ldFromRungs), and does the same: seq says that sets and resets are done in their order, as rungs did.

const PLC_TIMER = { A: 'A: on-delay', a: 'a: on-delay, started by a pulse', C: 'C: off-delay', B: 'B: one pulse when it comes on', W: 'W: one pulse when it goes off', D: 'D: even flashing', PD: 'PD: even flashing, started by a pulse', T: 'T: time added up', AC: 'AC: on- and off-delay', L: 'L: flashing', l: 'l: flashing, started by a pulse' };
const PLC_TWO = new Set(['AC', 'L', 'l']), PLC_OPS = ['>', '>=', '=', '<>', '<=', '<'], LD_COLS = 5;
/** Which coils a function has. */
const PLC_COILS = { T: ['TT', 'RT'], C: ['CC', 'RC', 'DC'], K: ['TK', 'RK'], TX: ['TX', 'RX'], Q: ['=', '~', 'S', 'R', '/'], M: ['=', '~', 'S', 'R', '/'] };
const plcTest = (x, op, y) => (op === '>' ? x > y : op === '>=' ? x >= y - 1e-9 : op === '=' ? Math.abs(x - y) < 1e-9 : op === '<>' ? Math.abs(x - y) >= 1e-9 : op === '<=' ? x <= y + 1e-9 : x < y);

/* ---------- timers and counters ---------- */
/** One scan of a timer: s its state, k its type, a and b its times. The reset wins. */
function plcTimer(s, k, cmd, rst, a, b, dt) {
  const rise = cmd && !s.was, fall = !cmd && s.was, flip = (on, off) => { s.et += dt; if (s.et >= (s.q ? on : off) - 1e-9) { s.et = 0; s.q = s.q ? 0 : 1; } }; s.pt = a;
  if (rst) { s.q = 0; s.et = 0; s.run = 0; s.was = cmd; return 0; }
  switch (k) {
    case 'C': if (cmd) { s.q = 1; s.et = 0; } else if (s.q) { s.et = s.was ? 0 : s.et + dt; if (s.et >= a - 1e-9) { s.q = 0; s.et = a; } } break;
    case 'B': if (s.q) { s.et += dt; if (s.et >= a - 1e-9) { s.q = 0; s.et = a; } } else if (rise) { s.q = 1; s.et = 0; } else if (!cmd) s.et = 0; break;
    case 'W': if (fall) { s.q = 1; s.et = 0; } else if (s.q) { s.et += dt; if (s.et >= a - 1e-9) { s.q = 0; s.et = a; } } break;
    case 'a': if (rise) { s.run = 1; s.et = 0; s.q = 0; } else if (s.run) { s.et = Math.min(a, s.et + dt); if (s.et >= a - 1e-9) s.q = 1; } break;
    case 'T': if (cmd && s.was) s.et = Math.min(a, s.et + dt); s.q = s.et >= a - 1e-9 ? 1 : 0; break;
    case 'D': case 'L': if (rise) { s.q = 1; s.et = 0; } else if (cmd) flip(a, k === 'L' ? b : a); else { s.q = 0; s.et = 0; } break;
    case 'PD': case 'l': if (rise) { s.run = 1; s.q = 1; s.et = 0; } else if (s.run) flip(a, k === 'l' ? b : a); break;
    case 'AC': if (cmd) { if (rise) s.et = 0; else if (!s.q) s.et += dt; if (!s.q && s.et >= a - 1e-9) { s.q = 1; s.et = 0; } } else { if (fall) s.et = 0; else if (s.q) s.et += dt; if (s.q && s.et >= b - 1e-9) { s.q = 0; s.et = 0; } if (!s.q) s.et = 0; } break;
    default: s.et = cmd ? Math.min(a, s.was ? s.et + dt : 0) : 0; s.q = cmd && s.et >= a - 1e-9 ? 1 : 0;
  }
  s.was = cmd; return s.q;
}
/** A counter with a preset, for `d` more counts (or less): on at p, or at 0 when it counts down from p. rep: begins again there, and gives a pulse of w seconds. */
function plcPreset(s, f, d, init, dt) {
  const start = f.from ? f.p : 0; if (s.cv === undefined || init) { s.cv = start; s.tm = 0; if (init) d = 0; } s.pv = f.p; s.tm = Math.max(0, (s.tm || 0) - dt); s.cv = clamp(s.cv + d, -32768, 32767);
  const there = () => (f.from ? s.cv <= 0 : s.cv >= f.p); if (!f.rep) return (s.q = there() ? 1 : 0); if (there() && f.p > 0) { s.cv = start; s.tm = Math.max(f.w || 0.1, dt * 1.5); } return (s.q = s.tm > 1e-9 ? 1 : 0);
}

/* ---------- the clock ---------- (its time of day is kept as if it were UTC, so that no time zone gets in between) */
const plcNow = () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()); }, DAY = 864e5;
/** "2026-12-28 08:00" (or only the time) → that time; nothing, or what isn't one: the computer's. */
function plcClock(text) { const m = String(text ?? '').trim().match(/^(?:(\d{4})-(\d\d?)-(\d\d?))?[ T]*(?:(\d\d?):(\d\d)(?::(\d\d))?)?$/), n = plcNow(); if (!m || !m[0]) return n; const d = new Date(n); return Date.UTC(m[1] ? +m[1] : d.getUTCFullYear(), m[2] ? +m[2] - 1 : d.getUTCMonth(), m[3] ? +m[3] : d.getUTCDate(), +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)); }
/** The n-th Sunday of a month (n = 5: the last one), as a time at midnight. */
const sundayOf = (y, mon, n) => { if (n > 4) { const e = new Date(Date.UTC(y, mon + 1, 0)); return +e - e.getUTCDay() * DAY; } const f = new Date(Date.UTC(y, mon, 1)); return +f + (((7 - f.getUTCDay()) % 7) + 7 * (n - 1)) * DAY; };
function plcSummer(t, zone) { if (zone !== 'EU' && zone !== 'US') return 0; const y = new Date(t).getUTCFullYear(), eu = zone === 'EU', a = sundayOf(y, 2, eu ? 5 : 2) + 2 * 36e5, b = eu ? sundayOf(y, 9, 5) + 3 * 36e5 : sundayOf(y, 10, 1) + 2 * 36e5; return t >= a && t < b ? 1 : 0; }
const two = (n) => String(n).padStart(2, '0'), plcTimeText = (t) => { const d = new Date(t); return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`; }, plcDateText = (t) => { const d = new Date(t); return `${two(d.getUTCDate())}.${two(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`; };
const minutesOf = (s) => { const m = String(s ?? '').match(/^(\d\d?):(\d\d)$/); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
/* Events: { on, h: '08:00', mode: 'week' (d: days '1'–'7' from Monday, w: weeks of the month '1'–'5') | 'month' (day) | 'year' (day, mon) | 'date' (day, mon, y) }.
   The last one that happened says what the output is. */
function lastTime(e, t) {
  const h = minutesOf(e.h); if (h === null) return -Infinity; const at = Math.floor(t / DAY) * DAY, back = e.mode === 'year' ? 1470 : e.mode === 'month' ? 64 : 36; if (e.mode === 'date') { const q = Date.UTC(e.y, e.mon - 1, e.day) + h * 6e4; return q <= t ? q : -Infinity; }
  for (let k = 0; k <= back; k++) { const q = at - k * DAY; if (q + h * 6e4 > t) continue; const d = new Date(q), n = d.getUTCDate(); if (e.mode === 'year' ? n === +e.day && d.getUTCMonth() + 1 === +e.mon : e.mode === 'month' ? n === +e.day : (e.d ?? '1234567').includes(String(d.getUTCDay() || 7)) && (e.w ?? '12345').includes(String(Math.ceil(n / 7)))) return q + h * 6e4; } return -Infinity;
}
/** Is a list of events on at time t? Worked out once a minute (s: where that is kept). */
function plcEvents(s, list, t) { const min = Math.floor(t / 6e4); if (s.min === min && s.list === list) return s.q; let best = -Infinity, q = 0; for (const e of list) { const at = lastTime(e, t); if (at > best || (at === best && at > -Infinity && e.on)) { best = at; q = e.on ? 1 : 0; } } s.min = min; s.list = list; return (s.q = q); }
/** The ranges of a clock (H1…) as events: on each of its days, from … to …, over midnight if need be. */
const rangeEvents = (r) => (r || []).flatMap((q) => { const a = minutesOf(q.on), b = minutesOf(q.off), over = a !== null && b !== null && b <= a, d = q.d || ''; if (!d) return []; return [...(a === null ? [] : [{ on: 1, h: q.on, mode: 'week', d }]), ...(b === null ? [] : [{ on: 0, h: q.off, mode: 'week', d: over ? [...d].map((x) => (+x % 7) + 1).join('') : d }])]; });

/* ---------- reading a sheet from a file ---------- */
const FN_KEY = /^(T([12]?\d|3[01])|C([12]?\d|3[01])|K1|A(1[0-5]|\d)|V[0-7]|H[1-8]|TX(1[0-5]|\d))$/;
function ldRead(d) {
  const str = (v, n = 60) => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, n) : ''), num = (v, q = 0, a = -32768, b = 32767) => clamp(Number.isFinite(+v) ? +v : q, a, b), arr = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
  const cell = (i) => (i === '-' ? '-' : !i || typeof i !== 'object' ? null : ['no', 'nc', 'p', 'n'].includes(i.c) ? { c: i.c, a: str(i.a) } : i.c === 'cmp' ? { c: 'cmp', e: str(i.e, 200) } : null);
  const coil = (o) => (!o || typeof o !== 'object' ? null : o.q === 'calc' ? { q: 'calc', e: str(o.e, 200) } : o.q === 'TL' ? { q: 'TL' } : ['=', '/', '~', 'S', 'R', 'TT', 'RT', 'CC', 'RC', 'DC', 'TK', 'RK', 'TX', 'RX'].includes(o.q) ? { q: o.q, a: str(o.a) } : null);
  const lines = arr(d.lines, 1200).map((l) => { l = l && typeof l === 'object' ? l : {}; const c = arr(l.c, LD_COLS).map(cell); while (c.length < LD_COLS) c.push(null); return { c, o: coil(l.o), v: [...new Set(arr(l.v, 5).map(Number).filter((n) => n >= 1 && n <= LD_COLS && Number.isInteger(n)))].sort(), ...(l.note ? { note: str(l.note, 200) } : {}) }; }), fn = {};
  while (lines.length && ldEmpty(lines[lines.length - 1])) lines.pop(); if (lines.length) lines[lines.length - 1].v = [];
  for (const [k, f] of Object.entries(d.fn && typeof d.fn === 'object' ? d.fn : {}).slice(0, 200)) if (FN_KEY.test(k) && f && typeof f === 'object') fn[k] = { ...fnRead(k, f, str, num, arr), ...(f.note ? { note: str(f.note, 60) } : {}) };
  return { lines, fn, ...(d.seq ? { seq: 1 } : {}) };
}
const ldEmpty = (l) => !l.o && !l.note && !l.v.length && l.c.every((c) => !c);
function fnRead(k, f, str, num, arr) {
  const op = PLC_OPS.includes(f.op) ? f.op : '>='; switch (k.startsWith('TX') ? 'TX' : k[0]) {
    case 'T': return { k: PLC_TIMER[f.k] ? f.k : 'A', t: str(f.t ?? '1s', 20), ...(PLC_TWO.has(f.k) ? { t2: str(f.t2 ?? '1s', 20) } : {}) };
    case 'C': return { ...(f.from ? { from: 1 } : {}), p: Math.round(num(f.p, 5, 0, 1e6)), ...(f.wide ? { wide: 1 } : {}) };
    case 'K': return { ...(f.from ? { from: 1 } : {}), p: Math.round(num(f.p, 10, 0)), ...(f.rep ? { rep: 1 } : {}), w: str(f.w ?? '1s', 20) };
    case 'A': return { x: str(f.x || 'AI0'), op: f.op === '~' ? '~' : op, y: str(f.y), r: num(f.r, 5), h: num(f.h, 0.5) }; case 'V': return { x: str(f.x || 'C0'), xo: Math.round(num(f.xo)), op, y: str(f.y), yo: Math.round(num(f.yo)) };
    case 'H': return { r: arr(f.r, 4).map((q) => ({ d: str(q?.d, 7).replace(/[^1-7]/g, ''), on: str(q?.on, 5), off: str(q?.off, 5) })) }; default: return { s: [0, 1, 2, 3].map((i) => str(arr(f.s, 4)[i], 60)) };
  }
}
/** The settings a function begins with, when it is first used. */
const fnNew = (k) => fnRead(k, k[0] === 'H' ? { r: [{ d: '12345', on: '08:00', off: '18:00' }] } : {}, (v) => String(v ?? ''), (v, q = 0) => (Number.isFinite(+v) ? +v : q), (v) => (Array.isArray(v) ? v : []));

/* ---------- rungs, as a sheet ---------- */
/* A rung's items in series and branches side by side become lines; a timer or counter in it drives its function's coil, and its contact goes on in a line of
   its own. What is too long for five contacts, or has a timer in a branch, is kept in a memory bit nothing else uses (from M15.7 down). */
function ldFromRungs(rungs, tags) {
  const lines = [], fn = {}, all = JSON.stringify(rungs) + JSON.stringify(tags), free = []; for (let i = 127; i >= 0; i--) { const a = `M${i >> 3}.${i & 7}`; if (!new RegExp(`[^\\w]${a.replace('.', '\\.')}(?!\\d)`, 'i').test(all)) free.push(a); }
  const spare = () => ({ c: 'no', a: free.shift() || 'M0.0' }), boxy = (i) => !!PLC_BOX[i.c] || (i.or || []).some((b) => b.some(boxy)), width = (row) => row.reduce((s, i) => s + (i.or ? Math.max(1, ...i.or.map(width)) : 1), 0), keyOf = (a) => plcAddr(a, tags)?.text || a;
  let note = ''; const add = () => { const l = { c: [null, null, null, null, null], o: null, v: [] }; if (note) { l.note = note; note = ''; } lines.push(l); return l; }, join = (r, r2, b) => { if (b > 0) for (let k = r; k < r2; k++) if (!lines[k].v.includes(b)) lines[k].v.push(b); };
  /** A row into the sheet, from (line r, place b) on; next: the first line below that is free. Returns where it ends and the next free line. */
  const put = (row, r, b, next) => { for (const i of row) { if (!i.or) { lines[r].c[b++] = i; continue; } const w = Math.max(1, ...i.or.map(width)); let last = r; i.or.forEach((q, k) => { let y = r; if (k) { while (lines.length <= next) add(); y = next++; } const e = put(q, y, b, Math.max(next, y + 1)); next = Math.max(next, e.next); for (let x = e.b; x < b + w; x++) lines[y].c[x] = '-'; last = y; }); join(r, last, b); join(r, last, b + w); b += w; } return { b, next }; };
  /** A network: the row, and its coils one below the other. */
  const net = (row, coils) => { add(); const r = lines.length - 1, e = put(row, r, 0, r + 1); for (let x = e.b; x < LD_COLS; x++) lines[r].c[x] = '-'; coils.forEach((o, k) => { while (lines.length <= r + k) add(); lines[r + k].o = o; }); join(r, r + coils.length - 1, LD_COLS); };
  /** A row made to fit: what comes before a timer, or is too much, is written out, and a contact goes on for it. */
  const fit = (row, from = []) => {
    let seq = [...from]; for (let i of row) {
      if (PLC_BOX[i.c]) { const a = keyOf(i.a); if (i.c[0] === 't') { fn[a] = { k: { ton: 'A', tof: 'C', tp: 'B' }[i.c], t: i.pt }; net(seq, [{ q: 'TT', a: i.a }]); } else { fn[a] = { ...(i.c === 'ctd' ? { from: 1 } : {}), p: i.pv, wide: 1 }; net(seq, [{ q: 'CC', a: i.a }]); if (i.r) net([{ c: 'no', a: i.r }], [{ q: 'RC', a: i.a }]); } seq = [{ c: 'no', a: i.a }]; continue; }
      const out = () => { const m = spare(); net(seq, [{ q: '=', a: m.a }]); seq = [m]; };
      if (i.or && (i.or.some((b) => b.some(boxy)) || width([i]) > (seq.length ? 4 : 5))) { if (seq.length > 1 || (seq[0] && seq[0].c !== 'no')) out(); const start = seq; i = { or: i.or.map((b) => { const q = fit(b, start), m = spare(); net(q, [{ q: '=', a: m.a }]); return [m]; }) }; seq = []; }
      if (width([...seq, i]) > LD_COLS) out(); seq.push(i);
    } return seq;
  };
  for (const r of rungs) { note = r.note || ''; const q = fit(r.s); net(q, r.o); if (note) lines[lines.length - 1].note = note; } for (const l of lines) l.v.sort(); return { lines, fn, seq: 1 };
}

/* ---------- a sheet ready to run ---------- */
/** err(where, msg): what is wrong. where: 'l3.2' line and place, 'l3.o' its coil, 'f:T0' a function. */
function ldReady(ld, T, err) {
  const bit = (a, at) => { const q = plcAddr(a, T); if (!q) err(at, a ? `there is no “${a}”` : 'an address is missing'); else if (q.num || q.kind === 'TX') { err(at, `“${a}” is a number, not a bit`); return null; } return q; }, fn = {}, time = (s, at) => { const t = plcTime(s); if (t === null) err(at, `“${s}” is no time: write 2s or 500ms`); return t ?? 1; }, val = (a, at) => { const q = plcAddr(a, T); if (!q || !q.num) { err(at, `there is no “${a}”`); return { n: 0 }; } return { a: q }; };
  for (const [k, f] of Object.entries(ld.fn)) { const at = `f:${k}`; if (k.startsWith('TX')) fn[k] = f.s.map((s) => plcText(s, T, (m) => err(at, m))); else fn[k] = k[0] === 'T' ? { k: f.k, a: time(f.t, at), b: f.t2 === undefined ? 0 : time(f.t2, at) } : k[0] === 'K' ? { ...f, w: time(f.w, at) } : k[0] === 'A' ? { ...f, x: val(f.x, at), y: f.y ? val(f.y, at) : { n: f.r } } : k[0] === 'V' ? { ...f, x: val(/\.cv$/i.test(f.x) || !/^c\d+$/i.test(f.x) ? f.x : f.x + '.CV', at), y: f.y ? val(/^c\d+$/i.test(f.y) ? f.y + '.CV' : f.y, at) : { n: 0 } } : k[0] === 'H' ? rangeEvents(f.r) : f; }
  const def = (a, at) => { const q = plcAddr(a, T), k = q?.text; if (k && !fn[k] && FN_KEY.test(k)) fn[k] = k[0] === 'T' && k[1] !== 'X' ? { k: 'A', a: 1, b: 1 } : k[0] === 'C' ? { p: 5 } : k[0] === 'K' ? { p: 10, w: 1 } : k[0] === 'H' ? [] : k[1] === 'X' ? [] : undefined; void at; return q; };
  const lines = ld.lines.map((l, r) => ({
    v: l.v, c: l.c.map((i, j) => { const at = `l${r}.${j}`; if (!i || i === '-') return i; if (i.c === 'cmp') { const e = plcExpr(i.e, T); if (e.error) err(at, e.error); return { c: 'cmp', e: e.error ? { n: 0 } : e }; } def(i.a, at); return { c: i.c, a: bit(i.a, at), id: at }; }),
    o: ((o) => { const at = `l${r}.o`; if (!o) return null; if (o.q === 'TL') return o; if (o.q === 'calc') { const c = plcExpr(o.e, T, true); if (c.error) err(at, c.error); return c.error ? null : { q: 'calc', calc: c }; }
      const a = def(o.a, at), kind = { TT: 'T', RT: 'T', CC: 'C', RC: 'C', DC: 'C', TK: 'K', RK: 'K', TX: 'TX', RX: 'TX' }[o.q]; if (kind) { if (!a || a.kind !== kind || a.num) { err(at, { T: 'a timer is T0 to T31', C: 'a counter is C0 to C31', K: 'the fast counter is K1', TX: 'a text is TX0 to TX15' }[kind]); return null; } return { q: o.q, a, f: fn[a.text] || null, id: at }; }
      const q = bit(o.a, at); if (q && !plcMay(q) && !(q.kind === 'C' && o.q === 'R')) { err(at, `“${o.a}” can’t be set by the program`); return null; } return q && { q: o.q, a: q, id: at }; })(l.o),
  })); const nets = []; lines.forEach((l, r) => { if (!r || !lines[r - 1].v.length) nets.push([r, r]); else nets[nets.length - 1][1] = r; }); return { lines, nets, fn, seq: !!ld.seq, fast: !!fn.K1 && lines.some((l) => l.o?.q === 'TK') };
}
/** A text for the screen as pieces: a string, or { a } a value, { w: 'time' | 'date' }. */
function plcText(s, T, err) { return String(s ?? '').split(/(\{[^{}]*\})/).filter(Boolean).map((q) => { if (q[0] !== '{') return q; const n = q.slice(1, -1).trim(); if (/^(time|date)$/i.test(n)) return { w: n.toLowerCase() }; const a = plcAddr(n, T); if (!a) { err(`there is no “${n}”`); return q; } return { a }; }); }
const plcSay = (m, l) => l.map((q) => (typeof q === 'string' ? q : q.w === 'time' ? plcTimeText(m.clk) : q.w ? plcDateText(m.clk) : (() => { const v = plcGet(m, q.a); return q.a.kind === 'T' && q.a.num ? v.toFixed(1) : String(Math.round(v * 100) / 100); })())).join('');

/** One scan of a sheet. m.pw: the power at each line's six places, for the window. */
function ldScan(L, m, dt) {
  const n = L.lines.length; if (m.pw?.length !== 6 * n) m.pw = new Uint8Array(6 * n); const W = m.pw, off = new Set(), edge = (id, v) => { const w = m.was.get(id); m.was.set(id, v); return w; };
  for (const [r0, r1] of L.nets) {
    for (let r = r0; r <= r1; r++) W[6 * r] = 1;
    for (let j = 0; j < LD_COLS; j++) {
      for (let r = r0; r <= r1; r++) { const i = L.lines[r].c[j], p = W[6 * r + j]; let q = 0; if (i === '-') q = p; else if (i) { if (i.c === 'cmp') q = p && plcCalc(m, i.e) ? 1 : 0; else { const v = i.a && plcGet(m, i.a) ? 1 : 0; if (i.c === 'no') q = p && v; else if (i.c === 'nc') q = p && i.a && !v; else { const w = edge(i.id, v) ?? v; q = p && (i.c === 'p' ? v && !w : !v && w); } q = q ? 1 : 0; } } W[6 * r + j + 1] = q; }
      for (let r = r0; r < r1; r++) if (L.lines[r].v.includes(j + 1) && W[6 * r + j + 1]) W[6 * (r + 1) + j + 1] = 1; for (let r = r1; r > r0; r--) if (L.lines[r - 1].v.includes(j + 1) && W[6 * r + j + 1]) W[6 * (r - 1) + j + 1] = 1;
    }
    for (let r = r0; r <= r1; r++) {
      const o = L.lines[r].o, p = W[6 * r + 5]; if (!o) continue; const a = o.a, f = o.f; switch (o.q) {
        case '=': plcSet(m, a, p); break; case '/': plcSet(m, a, !p); break; case 'S': if (p && !off.has(a.text)) plcSet(m, a, 1); break; case 'R': if (p) { plcSet(m, a, 0); if (!L.seq) off.add(a.text); } break;
        case '~': if (p && !(edge(o.id, p) ?? p)) plcSet(m, a, !plcGet(m, a)); else if (!p) edge(o.id, 0); break; case 'calc': if (p) plcSet(m, o.calc.to, plcCalc(m, o.calc.e)); break; case 'TL': m.light = p; break;
        case 'TT': { const s = (m.T[a.i] ||= { et: 0, q: 0, was: 0 }); plcTimer(s, f.k, p, s.rst, f.a, f.b, dt); break; } case 'RT': { const s = (m.T[a.i] ||= { et: 0, q: 0, was: 0 }); s.rst = p; if (p) { s.q = 0; s.et = 0; s.run = 0; } break; }
        case 'CC': { const s = (m.C[a.i] ||= { cv: f.from ? f.p : 0, q: 0, was: 1 }); if (p && !s.was) { s.cv += (f.from ? -1 : 1) * (s.dc ? -1 : 1); if (!f.wide) s.cv = clamp(s.cv, 0, 32767); } s.was = p; s.pv = f.p; s.q = (f.from ? s.cv <= 0 : s.cv >= f.p) ? 1 : 0; break; }
        case 'RC': { const s = (m.C[a.i] ||= { cv: f.from ? f.p : 0, q: 0, was: 1 }); if (p) { s.cv = f.from ? f.p : 0; s.q = (f.from ? s.cv <= 0 : s.cv >= f.p) ? 1 : 0; } break; } case 'DC': (m.C[a.i] ||= { cv: f.from ? f.p : 0, q: 0, was: 1 }).dc = p; break;
        case 'TK': m.K.en = p; break; case 'RK': m.K.rst = p; break; case 'TX': if (p) m.tx[a.i] = 1; break; case 'RX': if (p) m.tx[a.i] = 0; break;
      }
    }
  }
  if (L.fn.K1) { const K = m.K; plcPreset(K, L.fn.K1, K.en ? K.d : 0, K.rst, dt); K.d = 0; }
}

/* ---------- its screen ---------- */
/** What the screen shows: four lines of 18. A text that is on, blocks that show something, or else the inputs and outputs. */
function plcScreen(m, P, s) {
  const pad = (t) => String(t).slice(0, 18).padEnd(18); if (m.first) return ['', '', '', ''].map(pad);
  let text = null; for (let i = 15; i >= 0 && !text; i--) if (m.tx[i] && P?.ld.fn['TX' + i]) text = P.ld.fn['TX' + i].map((l) => plcSay(m, l)); if (!text && m.lcd.text) text = m.lcd.text; if (text) return [0, 1, 2, 3].map((i) => pad(text[i] || ''));
  if (m.lcd.show.length) { const rows = [0, 1, 2, 3].map(() => ' '.repeat(18)); for (const { r, c, t } of m.lcd.show.slice(0, 32)) if (rows[r - 1] !== undefined) rows[r - 1] = (rows[r - 1].slice(0, c - 1) + t + rows[r - 1].slice(c - 1 + t.length)).slice(0, 18); return rows; }
  const bits = (l) => range(Math.min(16, s[l].length), (i) => (m[l][i] ? '1' : '0')).join(''), step = P?.steps.size ? P.d.steps.find((q) => q.n === m.X)?.name || `X${m.X}` : P ? 'RUN' : 'no program'; return [`I ${bits('I')}`, `Q ${bits('Q')}`, `${['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][new Date(m.clk).getUTCDay()]} ${plcDateText(m.clk).slice(0, 6)} ${plcTimeText(m.clk)}`, step].map(pad);
}
