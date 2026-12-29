'use strict';
// The maths behind a running circuit, to be looked at: the equations the simulator (js/sim.js) solves at every step, as a matrix or written out, and the two triangles
// they are solved with. What is shown is the step that comes next, worked out once more without being taken: looking changes nothing.
// While the AC phasors are shown, it is their equations instead: the same circuit at one frequency, in complex numbers, written as amplitude and angle or as a + bj, as chosen for the circuit.

const MATHS_ID = '__maths';
/** The next step's equations: { n, nodes, A, b, x, passes, F: the factors in the order of elimination, pr and pc: which row and which unknown come when }, or null. */
function mathsOf(sim) {
  const n = sim.size, S = sim.S; if (!n || !sim.net || sim.error || S.mode !== 'tran') return null;
  const x = Float64Array.from(sim.x), xo = Float64Array.from(sim.xo), t = S.t; let A = null, b = null, passes = 0;
  sim.tap = (a, r) => { A = Float64Array.from(a); b = Float64Array.from(r); passes++; }; S.t = sim.t + S.dt; let ok = false, y = null, F = null, pr = null, pc = null;
  try {
    ok = sim.newton() > 0; y = Float64Array.from(sim.x); const lu = sim.lu;
    if (lu && lu.ready && !lu.whole) { F = new Float64Array(n * n); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) F[i * n + j] = lu.W[lu.pr[i] * n + lu.pc[j]]; pr = Array.from(lu.pr); pc = Array.from(lu.pc); }
  } finally { sim.tap = null; sim.x.set(x); sim.xo.set(xo); S.t = t; S.x = sim.x; sim.error = null; sim.errorAt = null; }
  return A && ok ? { n, nodes: sim.nodeRows, A, b, x: y, passes, ...(F ? { F, pr, pc } : trianglesOf(A, n)) } : null;
}
/** A = L·U with row swaps, both in one square (L's ones left out): for the small ones, which the simulator solves without keeping them. */
function trianglesOf(A, n) {
  const F = Float64Array.from(A), W = F, pr = Array.from({ length: n }, (_, i) => i), pc = pr.slice();
  for (let k = 0; k < n; k++) {
    let p = k; for (let i = k + 1; i < n; i++) if (Math.abs(W[i * n + k]) > Math.abs(W[p * n + k])) p = i; if (!W[p * n + k]) break;
    if (p !== k) [pr[k], pr[p]] = [pr[p], pr[k]]; if (p !== k) for (let j = 0; j < n; j++) [W[k * n + j], W[p * n + j]] = [W[p * n + j], W[k * n + j]];
    for (let i = k + 1; i < n; i++) { const f = (W[i * n + k] /= W[k * n + k]); if (f) for (let j = k + 1; j < n; j++) W[i * n + j] -= f * W[k * n + j]; }
  }
  return { F, pr, pc };
}
/** The equations of the AC phasors (Analysis.board), in the same form; the imaginary parts are in Ai, bi, xi and Fi. pr: the rows in the order of elimination. */
function mathsOfPhasors(res) {
  const { n, w, A0, Cm, Lm, X, er, ei, x } = res.maths, A = Float64Array.from(A0), Ai = new Float64Array(n * n);
  for (let k = 0; k < n * n; k++) Ai[k] = w * Cm[k] - Lm[k] / w; for (const [i, j, re, im] of X) { A[i * n + j] += re; Ai[i * n + j] += im; }
  const M = { ac: true, f: res.f, w, n, nodes: res.sim.nodeRows, A, Ai, b: er, bi: ei, x: x.slice(0, n), xi: x.slice(n), passes: 1, ...complexTriangles(A, Ai, n) }; M.U = unknownsOf(res.net, M.nodes, n); return M;
}
function complexTriangles(A, Ai, n) {
  const F = Float64Array.from(A), Fi = Float64Array.from(Ai), pr = Array.from({ length: n }, (_, i) => i), size = (k) => Math.hypot(F[k], Fi[k]);
  for (let k = 0; k < n; k++) {
    let p = k; for (let i = k + 1; i < n; i++) if (size(i * n + k) > size(p * n + k)) p = i; const d = size(p * n + k) ** 2; if (!d) break;
    if (p !== k) { [pr[k], pr[p]] = [pr[p], pr[k]]; for (let j = 0; j < n; j++) for (const W of [F, Fi]) [W[k * n + j], W[p * n + j]] = [W[p * n + j], W[k * n + j]]; }
    const c = F[k * n + k] / d, s = -Fi[k * n + k] / d;
    for (let i = k + 1; i < n; i++) {
      const q = i * n + k, a = F[q], e = Fi[q]; if (!a && !e) continue; const u = (F[q] = a * c - e * s), v = (Fi[q] = a * s + e * c);
      for (let j = k + 1; j < n; j++) { const g = F[k * n + j], h = Fi[k * n + j]; if (g || h) { F[i * n + j] -= u * g - v * h; Fi[i * n + j] -= u * h + v * g; } }
    }
  }
  return { F, Fi, pr, pc: Array.from({ length: n }, (_, i) => i) };
}
/** What each unknown is: { name: 'V(N1)' or 'I(V1)', unit, own: the parts that write into its row, els: their names, of: of a current, its source }. What is inside a part counts as that part. */
function unknownsOf(net, nodes, n) {
  const label = new Map(), U = Array.from({ length: n }, (_, i) => ({ name: i < nodes ? '' : `I(${i})`, unit: i < nodes ? 'V' : 'A', own: new Set() })), called = (el) => el.c.name || TYPES[el.c.type]?.name || el.type; let own = null;
  for (const el of net.elements) {
    if (!el.internal) own = el;                                    // (what a part is made of comes right after it)
    if (el.type === 'netlabel' && el.n[0] > 0) { if (!label.has(el.n[0])) label.set(el.n[0], String(el.c.props.name)); continue; } if (el.def.annotation || el.type === 'ground' || !el.def.stamp) continue;
    const me = own || el, tail = el === me ? '' : '.' + el.id.slice(me.id.length).replace(/^\W+/, '');
    for (const k of new Set(el.n)) if (k > 0) U[k - 1]?.own.add(me);
    const rows = typeof el.def.vsrc === 'function' ? el.def.vsrc(el.c) : el.def.vsrc || 0; for (let k = 0; k < rows; k++) { const u = U[el.vrow + k]; if (u) { u.name = `I(${called(me)}${tail}${rows > 1 ? '.' + (k + 1) : ''})`; u.own.add(me); u.of = me; } }
  }
  for (let i = 0; i < nodes; i++) U[i].name = `V(${label.get(i + 1) || 'N' + (i + 1)})`; for (const u of U) u.els = [...u.own].map(called); return U;
}
const mathNum = (v) => { if (!v) return '0'; const a = Math.abs(v), s = a >= 1e5 || a < 1e-3 ? v.toExponential(1).replace('e+', 'e') : String(+v.toPrecision(3)); return s.replace(/-/g, '−'); };
/** A complex number, in one or two pieces (above each other in a cell): 0.01 | + 0.0063j, or 0.0118 | ∠ 32.1°. What is only real, or only imaginary (as far as its three figures go), is one. */
const mathZ = ([re, im], form) => {
  const m = Math.hypot(re, im); if (!m) return ['0']; if (form !== 'complex') { const a = angleOf([re, im]); return a ? [mathNum(m), `∠ ${String(a).replace('-', '−')}°`] : [mathNum(m)]; }
  if (Math.abs(im) < 5e-4 * m) return [mathNum(re)]; if (Math.abs(re) < 5e-4 * m) return [mathNum(im) + 'j']; return [mathNum(re), `${im < 0 ? '−' : '+'} ${mathNum(Math.abs(im))}j`];
};
const MATH_FEW = 10, MATH_FEW_Z = 8, MATH_ROWS = 60;   // (so many unknowns can be read as numbers, complex ones; more equations than this aren't written out)

/** A value of the matrix or of a column beside it, in pieces (above each other in a cell); with its unit, a voltage or a current. form: 'complex' (a + bj) or not (A∠φ). */
function mathParts(M, form, re, im, i, unit) {
  if (!M.ac) return [unit ? fmtSI(re[i], unit, 3) : mathNum(re[i])]; const z = [re[i], im[i]]; if (!unit) return mathZ(z, form);
  return form === 'complex' ? complexText(z, unit).split(/ (?=[+−] )/) : phasorText(z, unit).split(/ (?=∠)/);
}
/** Its equations, written out: [{ terms: [[sign and factor, unknown], …], b, x: the unknown of this row and its value, els }]. */
function equationsOf(M, form, most = MATH_ROWS) {
  const { n, A, Ai, b, bi, x, xi, U, ac } = M, rows = [], one = (re, im, i, unit) => mathParts(M, form, re, im, i, unit).join(' ');
  for (let i = 0; i < Math.min(n, most); i++) {
    const terms = []; for (let j = 0; j < n; j++) {
      const k = i * n + j, v = A[k], first = !terms.length; let neg = v < 0, t; if (!v && !Ai?.[k]) continue;
      if (ac && Ai[k]) { const p = mathParts(M, form, A, Ai, k); neg = p.length === 1 && p[0][0] === '−'; t = (p.length > 1 ? `(${p.join(' ')})` : neg ? p[0].slice(1) : p[0]) + ' '; } else t = Math.abs(v) === 1 ? '' : mathNum(Math.abs(v)) + ' ';
      terms.push([(first ? (neg ? '−' : '') : neg ? ' − ' : ' + ') + t, U[j].name, j]);
    }
    rows.push({ terms, b: ac ? one(b, bi, i) : mathNum(b[i]), x: [U[i].name, ac ? one(x, xi, i, U[i].unit) : fmtSI(x[i], U[i].unit)], els: U[i].els });
  }
  return rows;
}

/* What was tapped lights up in the circuit: the node, or source, of the equation in blue, that of the unknown in orange, and the parts that join them in purple. */
const MATH_LIT = { eq: '#0a84ff', un: '#ff9f0a', part: '#bf5af2' };
class MathsPanel extends InstrPanel {
  constructor(app) { super(app, MATHS_ID, 'maths', 600); this.root.querySelector('.instr-icon').remove(); this.root.querySelector('.instr-title b').textContent = 'The maths'; this.root.querySelector('.instr-title span').textContent = 'What is solved at every step'; this.ac = false; this.form = app.settings.phasorForm; }
  el() { return null; }
  build() {
    this.view ||= 'matrix'; this.body.textContent = ''; this.tools.textContent = ''; this.at = null; this.last = 0;
    this.root.querySelector('.instr-title span').textContent = this.ac ? 'What is solved for the AC phasors' : 'What is solved at every step'; if (this.ac) this.tools.append(this.app.phasorSeg());
    this.tools.append(this.pill(this.held ? 'Go on' : 'Hold', () => { this.held = !this.held; this.build(); }, !!this.held));
    this.body.appendChild(this.seg([{ v: 'matrix', label: 'Matrix' }, { v: 'equations', label: 'Equations' }, { v: 'solve', label: 'Solving' }], this.view, (v) => { this.view = v; this.build(); }));
    this.note(this.body, this.ac ? { matrix: 'A · x = b, in complex numbers: each value has an amplitude and an angle. The color is the angle: green 0°, purple 90° (j), red 180°, orange −90° (−j).',
      equations: 'At each node, the currents add up to zero; each voltage source adds an equation of its own. A capacitor takes part as jωC, a coil as 1/(jωL); diodes and transistors as a straight line at their operating point.',
      solve: 'One unknown after another is eliminated, until two triangles are left. What is blue was not in the matrix before.' }[this.view] : { matrix: 'A · x = b. Each row is one equation, each column one unknown: the voltages of the nodes, then the currents of the voltage sources. x is what comes out.',
      equations: 'At each node, the currents add up to zero; each voltage source adds an equation of its own. Capacitors and coils take part as a resistor and a source, set anew at every step; diodes and transistors as a straight line along their curve.',
      solve: 'One unknown after another is eliminated, until two triangles are left. What is blue was not in the matrix before; the order is chosen so that there is little of it.' }[this.view]);
    this.note(this.body, 'Tap a number or an equation, and what it belongs to lights up in the circuit.');
    if (this.view === 'equations') { this.list = document.createElement('div'); this.list.className = 'math-eq'; this.list.dataset.l10n = 'off'; this.body.appendChild(this.list);
      // (written anew several times a second: what is under the pointer when it is let go counts, not what was pressed)
      let from = null; this.list.addEventListener('pointerdown', (e) => { from = [e.clientX, e.clientY]; }); this.list.addEventListener('pointerup', (e) => { const p = from; from = null; if (!p || e.button || Math.hypot(e.clientX - p[0], e.clientY - p[1]) > 6) return; const t = document.elementFromPoint(e.clientX, e.clientY), d = t?.closest('.math-eq [data-i]'), b = t?.closest('b[data-j]'); if (d) this.choose(b ? { kind: 'cell', i: +d.dataset.i, j: +b.dataset.j } : { kind: 'row', i: +d.dataset.i }); }); }
    else { this.cv = this.screen(this.body, 300); this.cv.classList.add('math-cv'); this.cv.__l10n = false; const at = (e) => { const r = this.cv.getBoundingClientRect(); this.at = [e.clientX - r.left, e.clientY - r.top]; this.paint(); }; this.cv.addEventListener('pointermove', at); this.cv.addEventListener('pointerdown', at); this.cv.addEventListener('pointerleave', () => { this.at = null; this.paint(); }); this.cv.addEventListener('click', (e) => { const r = this.cv.getBoundingClientRect(), p = this.spot([e.clientX - r.left, e.clientY - r.top]); this.choose(p && p.kind === 'b' ? { kind: 'row', i: p.i } : p); }); }
    this.info = document.createElement('p'); this.info.className = 'math-info'; this.info.dataset.l10n = 'off'; this.body.appendChild(this.info);
    this.facts = this.group(this.body); this.fact = {}; for (const k of ['Unknowns', 'Not zero', ...(this.ac ? ['Frequency', 'Angular frequency'] : ['Time step', 'Newton passes'])]) { const v = document.createElement('span'); v.dataset.l10n = 'off'; this.fact[k] = v; this.row(this.facts, k, v); }
    if (this.M) this.show();
  }
  closing() { this.pick = null; this.app.editor.dirty = true; }
  /** Lights up a cell ({ kind: 'cell', i: equation, j: unknown }), an equation ('row') or an unknown ('x'); the same again, or nothing: none. */
  choose(p) {
    const was = this.pick; this.pick = p && was && p.kind === was.kind && p.i === was.i && p.j === was.j ? null : p; this.sig = this.signature(); this.app.editor.dirty = true; if (this.pick) this.reveal(); if (this.M) this.show();
  }
  /** What the unknowns are: with another circuit, nothing stays lit. */
  signature() { return this.M ? this.M.U.map((u) => u.name + ':' + u.els).join('|') : ''; }
  /** The parts that put something into a cell. */
  between(i, j) { const { A, Ai, U, n } = this.M; return A[i * n + j] || Ai?.[i * n + j] ? [...U[i].own].filter((e) => U[j].own.has(e)) : []; }
  /** What is lit on the board shown (pre: its place among the sheets): { wires: [[wire, color]], pins: [[x, y, color]], parts: [[part, color]] }. */
  lit(pre = this.app.scopePrefix || '') {
    const M = this.M, p = this.pick, out = { wires: [], pins: [], parts: [] }; if (!M || !p || !M.U[p.i]) return out; const cs = this.app.circuit.components, seen = new Set(), pts = this.app.net?.points;
    const part = (el, col) => { const c = cs.find((q) => el.id === pre + q.id || el.id.startsWith(pre + q.id + '/')); if (c && !seen.has(c.id)) { seen.add(c.id); out.parts.push([c, col]); } };      // (one inside a sheet: its block)
    const unknown = (k, col) => {
      if (k >= M.nodes) { if (M.U[k].of) part(M.U[k].of, col); return; } const on = (x, y) => { const q = pts?.get(pre + x + ',' + y); return !!q && !q.g && q.node === k + 1; };
      for (const w of this.app.circuit.wires) if (on(w.x1, w.y1)) out.wires.push([w, col]); for (const c of cs) for (const [x, y] of termPos(c)) if (on(x, y)) out.pins.push([x, y, col]);
    };
    unknown(p.i, MATH_LIT.eq); if (p.kind === 'cell' && p.j !== p.i) unknown(p.j, MATH_LIT.un);
    for (const el of p.kind === 'row' ? M.U[p.i].own : p.kind === 'cell' ? this.between(p.i, p.j) : []) part(el, MATH_LIT.part); return out;
  }
  /** Under the wires, in the board's units. */
  light(ctx, pre) {
    const { wires, pins, parts } = this.lit(pre); ctx.save(); ctx.lineCap = 'round';
    for (const [c, col] of parts) { const b = worldBox(c), m = 0.35; ctx.beginPath(); ctx.roundRect(b[0] - m, b[1] - m, b[2] - b[0] + 2 * m, b[3] - b[1] + 2 * m, 0.5); ctx.fillStyle = ctx.strokeStyle = col; ctx.globalAlpha = 0.2; ctx.fill(); ctx.globalAlpha = 0.9; ctx.lineWidth = 0.12; ctx.stroke(); }
    ctx.globalAlpha = 0.5; const by = new Map(); for (const [w, col] of wires) { if (!by.has(col)) by.set(col, []); by.get(col).push(w); }
    for (const [col, l] of by) { ctx.beginPath(); for (const w of l) { ctx.moveTo(w.x1, w.y1); ctx.lineTo(w.x2, w.y2); } ctx.strokeStyle = col; ctx.lineWidth = 0.8; ctx.stroke(); }
    ctx.globalAlpha = 0.9; ctx.lineWidth = 0.14; for (const [x, y, col] of pins) { ctx.beginPath(); ctx.arc(x, y, 0.42, 0, 2 * Math.PI); ctx.strokeStyle = col; ctx.stroke(); } ctx.restore();
  }
  /** The names of the lit nodes, over the circuit, in pixels: nowhere else is it written which node is N2. */
  tags(ctx, ed) {
    const { wires, pins } = this.lit(), p = this.pick, M = this.M; if (!M || !p) return; ctx.save(); ctx.font = `600 11px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const [k, col] of p.kind === 'cell' && p.j !== p.i ? [[p.i, MATH_LIT.eq], [p.j, MATH_LIT.un]] : [[p.i, MATH_LIT.eq]]) {
      if (k >= M.nodes) continue; const len = (w) => Math.abs(w.x2 - w.x1) + Math.abs(w.y2 - w.y1), w = wires.filter((q) => q[1] === col).map((q) => q[0]).sort((a, b) => len(b) - len(a))[0], q = pins.find((a) => a[2] === col); if (!w && !q) continue;
      const [x, y] = w ? ed.toScreen(w.x1 + (w.x2 - w.x1) * 0.25, w.y1 + (w.y2 - w.y1) * 0.25) : ed.toScreen(q[0], q[1]), t = M.U[k].name, W = ctx.measureText(t).width + 12, up = w && w.x1 === w.x2 ? [W / 2 + 10, 0] : [0, -17];
      ctx.beginPath(); ctx.roundRect(x + up[0] - W / 2, y + up[1] - 9, W, 18, 9); ctx.fillStyle = col; ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillText(t, x + up[0], y + up[1] + 0.5);
    }
    ctx.restore();
  }
  /** Brings what is lit into view, when all of it is off the screen or behind this window. */
  reveal() {
    const { wires, pins, parts } = this.lit(), ed = this.app.editor, box = [...parts.map(([c]) => worldBox(c)), ...wires.map(([w]) => [Math.min(w.x1, w.x2), Math.min(w.y1, w.y2), Math.max(w.x1, w.x2), Math.max(w.y1, w.y2)]), ...pins.map(([x, y]) => [x, y, x, y])]; if (!box.length) return;
    const ins = this.app.insets(), r = this.root.getBoundingClientRect(), o = ed.cv.getBoundingClientRect(), P = [r.left - o.left, r.top - o.top, r.right - o.left, r.bottom - o.top], S = [ins.left, ins.top, ed.W - ins.right, ed.H - ins.bottom], within = ([x, y], q) => x > q[0] && x < q[2] && y > q[1] && y < q[3];
    if (box.some((b) => { const p = ed.toScreen((b[0] + b[2]) / 2, (b[1] + b[3]) / 2); return within(p, S) && !within(p, P); })) return;
    const free = [[S[0], S[1], P[0], S[3]], [P[2], S[1], S[2], S[3]], [S[0], S[1], S[2], P[1]], [S[0], P[3], S[2], S[3]]].sort((a, b) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]) - Math.max(0, a[2] - a[0]) * Math.max(0, a[3] - a[1]))[0]; if (free[2] - free[0] < 60 || free[3] - free[1] < 60) return;
    const x = (Math.min(...box.map((b) => b[0])) + Math.max(...box.map((b) => b[2]))) / 2, y = (Math.min(...box.map((b) => b[1])) + Math.max(...box.map((b) => b[3]))) / 2, s = ed.scale; ed.animateTo(s, (free[0] + free[2]) / 2 - x * s, (free[1] + free[3]) / 2 - y * s); ed.dirty = true;
  }
  /** What is at a place of the picture: a cell, or a place in x or b, with the equation and the unknown it belongs to; or null. */
  spot(at) {
    const g = this.geo, M = this.M; if (!g || !M || !at) return null; const r = Math.floor((at[1] - g.top) / g.ch), c = Math.floor((at[0] - g.X0) / g.cw); if (r < 0 || r >= M.n) return null;
    if (c >= 0 && c < M.n) return g.solve ? { kind: 'cell', i: M.pr[r], j: M.pc[c] } : { kind: 'cell', i: r, j: c }; return g.solve ? null : at[0] >= g.bs - g.gap / 2 ? { kind: 'b', i: r } : at[0] >= g.xs - g.gap / 2 ? { kind: 'x', i: r } : null;
  }
  /** What a cell, an equation or an unknown is, in words. */
  tell(p) {
    const M = this.M, U = M.U, n = M.n, one = (re, im, i, unit) => escapeHtml(this.parts(re, im, i, unit).join(' ')), name = (k, col) => `<b style="color:${col}">${escapeHtml(U[k].name)}</b>`, list = (l) => (l.length ? ` (${escapeHtml(l.length > 6 ? l.slice(0, 6).join(', ') + ' …' : l.join(', '))})` : ''), I = name(p.i, MATH_LIT.eq);
    if (p.kind === 'row') return I + list(U[p.i].els); if (p.kind === 'x') return `${I} = ${M.ac ? one(M.x, M.xi, p.i, U[p.i].unit) : escapeHtml(fmtSI(M.x[p.i], U[p.i].unit))}`; if (p.kind === 'b') return `b, ${I}: ${one(M.b, M.bi, p.i)}`;
    const els = this.between(p.i, p.j).map((e) => U[p.i].els[[...U[p.i].own].indexOf(e)]), solve = this.view === 'solve', r = solve ? M.pr.indexOf(p.i) : 0, c = solve ? M.pc.indexOf(p.j) : 0;
    return `${solve ? (r > c ? 'L, ' : 'U, ') : ''}${I} × ${name(p.j, p.i === p.j ? MATH_LIT.eq : MATH_LIT.un)}: ${solve ? one(M.F, M.Fi, r * n + c) : one(M.A, M.Ai, p.i * n + p.j)}${list(els)}`;
  }
  update() {
    const form = this.app.settings.phasorForm, res = this.app.results, ac = res?.mode === 'phasor' && res.maths ? res : null; if (form !== this.form) { this.form = form; if (this.ac) this.build(); }
    if (this.held && this.M) return; if (!!ac !== this.ac) { this.ac = !!ac; this.M = this.res = null; this.last = 0; this.build(); }
    if (ac) { if (this.res !== ac) { this.res = ac; this.M = mathsOfPhasors(ac); this.show(); } return; }
    const now = performance.now(), sim = this.app.sim; if (now - (this.last || 0) < 300) return;
    if (!this.app.running && this.M && this.net === sim.net && this.t === sim.t) return; this.last = now;
    const M = mathsOf(sim); this.t = sim.t; this.net = sim.net; this.M = M; if (M) M.U = unknownsOf(sim.net, M.nodes, M.n); if (M) M.dt = sim.S.dt; this.show();
  }
  show() {
    const M = this.M, f = this.fact; if (!M) { this.info.textContent = ''; if (this.list) this.list.textContent = ''; for (const v of Object.values(f)) v.textContent = '—'; if (this.cv) this.paint(); return; }
    let nz = 0; for (let k = 0; k < M.n * M.n; k++) if (M.A[k] || M.Ai?.[k]) nz++; f.Unknowns.textContent = `${M.nodes} V + ${M.n - M.nodes} I = ${M.n}`; f['Not zero'].textContent = `${nz} / ${M.n * M.n} (${((100 * nz) / (M.n * M.n)).toFixed(0)} %)`; if (M.ac) { f.Frequency.textContent = fmtSI(M.f, 'Hz'); f['Angular frequency'].textContent = `ω = ${fmtSI(M.w, 'rad/s')}`; } else { f['Time step'].textContent = fmtSI(M.dt, 's'); f['Newton passes'].textContent = String(M.passes); }
    if (this.pick && this.sig !== this.signature()) { this.pick = null; this.app.editor.dirty = true; }
    if (this.view === 'equations') this.write(); else this.paint();
  }
  parts(re, im, i, unit) { return mathParts(this.M, this.form, re, im, i, unit); }
  write() {
    const n = this.M.n, p = this.pick, rows = equationsOf(this.M, this.form).map((q, i) => `<div data-i="${i}"${p?.i === i ? ' class="on"' : ''} title="${escapeHtml(q.els.join(', '))}"><span>${q.terms.map(([f, u, j]) => `${escapeHtml(f)}<b data-j="${j}"${p?.kind === 'cell' && p.i === i && p.j === j ? ' class="on"' : ''}>${escapeHtml(u)}</b>`).join('') || '0'} = ${escapeHtml(q.b)}</span><i>${escapeHtml(q.x.join(' = '))}</i></div>`);
    if (n > MATH_ROWS) rows.push(`<div>… + ${n - MATH_ROWS}</div>`); this.list.innerHTML = rows.join(''); this.info.innerHTML = p ? this.tell(p) : '\u00a0';
  }
  paint() {
    const M = this.M, wide = this.cv.clientWidth; if (!wide) return; const few = M && M.n <= (M.ac ? MATH_FEW_Z : MATH_FEW), solve = this.view === 'solve', n = M ? M.n : 1;
    const side = solve ? 0 : few ? (M.ac ? 66 : 62) : 26, gap = few ? (M.ac ? 14 : 20) : 12, W0 = wide - 16 - (solve ? 0 : 2 * (side + gap)), top = few && !solve ? 22 : 10, cw = few ? W0 / n : Math.min(W0, 420) / n, ch = few ? (M.ac ? 36 : 26) : cw, H = Math.round(top + n * ch + 10); if (this.cv.style.height !== H + 'px') this.cv.style.height = H + 'px';
    const f = this.fit(this.cv); if (!f || !M) { this.info.textContent = ''; return; } const { ctx } = f, ink = this.css('--ink'), dim = this.css('--ink-2'), X0 = 8, dark = document.documentElement.dataset.theme === 'dark', Q = solve ? M.F : M.A, Qi = solve ? M.Fi : M.Ai;
    const shade = (v) => clamp((Math.log10(Math.abs(v)) + 9) / 12, 0.15, 1), green = dark ? [48, 209, 88] : [40, 160, 70], wheel = [green, [175, 82, 222], [255, 69, 58], [255, 159, 10]];
    const tint = (v, w = 0, blue) => { let c = v > 0 ? wheel[0] : wheel[2]; if (blue) c = [10, 132, 255]; else if (w) { const a = ((Math.atan2(w, v) / Math.PI) * 2 + 4) % 4, k = Math.floor(a) % 4; c = wheel[k].map((q, i) => Math.round(q + (wheel[(k + 1) % 4][i] - q) * (a - Math.floor(a)))); } return `rgba(${c.join(', ')}, ${(few ? 0.35 : 0.9) * shade(w ? Math.hypot(v, w) : v)})`; };
    const say = (p, x, y) => p.forEach((t, k) => ctx.fillText(t, x, y + (k - (p.length - 1) / 2) * 13));
    const xs = X0 + n * cw + gap, bs = xs + side + gap, at = this.at, i = at ? Math.floor((at[1] - top) / ch) : -1, inside = i >= 0 && i < n, j = at ? Math.floor((at[0] - X0) / cw) : -1, col = inside && j >= 0 && j < n ? j : -1;
    this.geo = { X0, cw, ch, top, xs, bs, gap, solve };
    const own = (r, c) => !solve || M.A[M.pr[r] * n + M.pc[c]] !== 0 || !!M.Ai?.[M.pr[r] * n + M.pc[c]];      // (in the order of elimination, where the matrix had nothing: filled in)
    ctx.font = `${few && !M.ac ? 11 : 10}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (inside) { ctx.fillStyle = 'rgba(120, 120, 128, 0.16)'; ctx.fillRect(X0, top + i * ch, n * cw, ch); if (col >= 0) ctx.fillRect(X0 + col * cw, top, cw, n * ch); }
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const v = Q[r * n + c], w = Qi?.[r * n + c] || 0; if (!v && !w) { if (few) { ctx.fillStyle = dim; ctx.globalAlpha = 0.45; ctx.fillText('0', X0 + (c + 0.5) * cw, top + (r + 0.5) * ch); ctx.globalAlpha = 1; } continue; }
      ctx.fillStyle = tint(v, w, solve && !own(r, c)); const p = few ? 1 : Math.min(0.5, cw * 0.08); ctx.fillRect(X0 + c * cw + p, top + r * ch + p, cw - 2 * p, ch - 2 * p); if (few) { ctx.fillStyle = ink; say(this.parts(Q, Qi, r * n + c), X0 + (c + 0.5) * cw, top + (r + 0.5) * ch); }
    }
    const bracket = (x0, x1) => { ctx.strokeStyle = dim; ctx.lineWidth = 1.2; for (const [x, d] of [[x0 - 3, 4], [x1 + 3, -4]]) { ctx.beginPath(); ctx.moveTo(x + d, top - 2); ctx.lineTo(x, top - 2); ctx.lineTo(x, top + n * ch + 2); ctx.lineTo(x + d, top + n * ch + 2); ctx.stroke(); } };
    bracket(X0, X0 + n * cw);
    if (solve) { ctx.strokeStyle = dim; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X0, top); for (let k = 0; k < n; k++) { ctx.lineTo(X0 + k * cw, top + (k + 1) * ch); ctx.lineTo(X0 + (k + 1) * cw, top + (k + 1) * ch); } ctx.stroke(); }
    else {
      for (let r = 0; r < n; r++) for (const [x, re, im, u] of [[xs, M.x, M.xi, M.U[r].unit], [bs, M.b, M.bi, '']]) { const v = re[r], w = im?.[r] || 0; if (few) { ctx.fillStyle = v || w ? tint(v, w) : 'transparent'; ctx.fillRect(x + 1, top + r * ch + 1, side - 2, ch - 2); ctx.fillStyle = ink; say(this.parts(re, im, r, u), x + side / 2, top + (r + 0.5) * ch); } else if (v || w) { ctx.fillStyle = tint(v, w); ctx.fillRect(x, top + r * ch, side, Math.max(1, ch - 0.6)); } }
      bracket(xs, xs + side); bracket(bs, bs + side); ctx.fillStyle = dim; ctx.fillText('·', xs - gap / 2, top + (n * ch) / 2); ctx.fillText('=', bs - gap / 2, top + (n * ch) / 2); if (few) { ctx.fillText('A', X0 + (n * cw) / 2, 9); ctx.fillText('x', xs + side / 2, 9); ctx.fillText('b', bs + side / 2, 9); }
    }
    const p = this.pick; if (p) {
      const r = solve ? M.pr.indexOf(p.i) : p.i, c = p.kind === 'cell' ? (solve ? M.pc.indexOf(p.j) : p.j) : -1, frame = (x, w, col) => { ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x, top + r * ch, Math.max(w, 3), Math.max(ch, 3), few ? 4 : 1); ctx.stroke(); };
      if (c >= 0) frame(X0 + c * cw, cw, MATH_LIT.part); else if (p.kind === 'x' && !solve) frame(xs, side, MATH_LIT.eq); else { frame(X0, n * cw, MATH_LIT.eq); if (!solve) frame(bs, side, MATH_LIT.eq); }
    }
    const q = this.spot(at) || p; this.info.innerHTML = q ? this.tell(q) : '\u00a0';
  }
}

const MathsMixin = {
  openMaths() { let pn = Instruments.panels.get(MATHS_ID); if (!pn) { pn = new MathsPanel(this); Instruments.panels.set(MATHS_ID, pn); } pn.front(); pn.flash(); return pn; },
};
