'use strict';
// The maths behind a running circuit, to be looked at: the equations the simulator (js/sim.js) solves at every step, as a matrix or written out, and the two triangles
// they are solved with. What is shown is the step that comes next, worked out once more without being taken: looking changes nothing.
// While the AC phasors are shown, it is their equations instead: the same circuit at one frequency, in complex numbers, written as amplitude and angle or as a + bj, as chosen for the circuit.

const MATHS_ID = '__maths';
/** The next step's equations: { n, nodes, A, b, x, passes, F: the factors in the order of elimination }, or null. */
function mathsOf(sim) {
  const n = sim.size, S = sim.S; if (!n || !sim.net || sim.error || S.mode !== 'tran') return null;
  const x = Float64Array.from(sim.x), xo = Float64Array.from(sim.xo), t = S.t; let A = null, b = null, passes = 0;
  sim.tap = (a, r) => { A = Float64Array.from(a); b = Float64Array.from(r); passes++; }; S.t = sim.t + S.dt; let ok = false, y = null, F = null;
  try {
    ok = sim.newton() > 0; y = Float64Array.from(sim.x); const lu = sim.lu;
    if (lu && lu.ready && !lu.whole) { F = new Float64Array(n * n); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) F[i * n + j] = lu.W[lu.pr[i] * n + lu.pc[j]]; }
  } finally { sim.tap = null; sim.x.set(x); sim.xo.set(xo); S.t = t; S.x = sim.x; sim.error = null; sim.errorAt = null; }
  return A && ok ? { n, nodes: sim.nodeRows, A, b, x: y, passes, F: F || trianglesOf(A, n) } : null;
}
/** A = L·U with row swaps, both in one square (L's ones left out): for the small ones, which the simulator solves without keeping them. */
function trianglesOf(A, n) {
  const W = Float64Array.from(A);
  for (let k = 0; k < n; k++) {
    let p = k; for (let i = k + 1; i < n; i++) if (Math.abs(W[i * n + k]) > Math.abs(W[p * n + k])) p = i; if (!W[p * n + k]) return W;
    if (p !== k) for (let j = 0; j < n; j++) [W[k * n + j], W[p * n + j]] = [W[p * n + j], W[k * n + j]];
    for (let i = k + 1; i < n; i++) { const f = (W[i * n + k] /= W[k * n + k]); if (f) for (let j = k + 1; j < n; j++) W[i * n + j] -= f * W[k * n + j]; }
  }
  return W;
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
  return { F, Fi, pr };
}
/** What each unknown is: { name: 'V(N1)' or 'I(V1)', unit, els: the parts that write into its row }. */
function unknownsOf(net, nodes, n) {
  const label = new Map(), U = Array.from({ length: n }, (_, i) => (i < nodes ? { name: '', unit: 'V', els: [] } : { name: `I(${i})`, unit: 'A', els: [] })), of = (el) => (el.internal ? el.id : el.c.name || TYPES[el.c.type]?.name || el.type);
  for (const el of net.elements) {
    if (el.type === 'netlabel' && el.n[0] > 0) { if (!label.has(el.n[0])) label.set(el.n[0], String(el.c.props.name)); continue; } if (el.def.annotation || el.type === 'ground' || !el.def.stamp) continue;
    for (const k of new Set(el.n)) if (k > 0) U[k - 1]?.els.push(of(el));
    const rows = typeof el.def.vsrc === 'function' ? el.def.vsrc(el.c) : el.def.vsrc || 0; for (let k = 0; k < rows; k++) { const u = U[el.vrow + k]; if (u) { u.name = `I(${of(el)}${rows > 1 ? '.' + (k + 1) : ''})`; u.els.push(of(el)); } }
  }
  for (let i = 0; i < nodes; i++) U[i].name = `V(${label.get(i + 1) || 'N' + (i + 1)})`; return U;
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
      terms.push([(first ? (neg ? '−' : '') : neg ? ' − ' : ' + ') + t, U[j].name]);
    }
    rows.push({ terms, b: ac ? one(b, bi, i) : mathNum(b[i]), x: [U[i].name, ac ? one(x, xi, i, U[i].unit) : fmtSI(x[i], U[i].unit)], els: U[i].els });
  }
  return rows;
}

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
    if (this.view === 'equations') { this.list = document.createElement('div'); this.list.className = 'math-eq'; this.list.dataset.l10n = 'off'; this.body.appendChild(this.list); }
    else { this.cv = this.screen(this.body, 300); this.cv.classList.add('math-cv'); this.cv.__l10n = false; const at = (e) => { const r = this.cv.getBoundingClientRect(); this.at = [e.clientX - r.left, e.clientY - r.top]; this.paint(); }; this.cv.addEventListener('pointermove', at); this.cv.addEventListener('pointerdown', at); this.cv.addEventListener('pointerleave', () => { this.at = null; this.paint(); }); }
    this.info = document.createElement('p'); this.info.className = 'math-info'; this.info.dataset.l10n = 'off'; this.body.appendChild(this.info);
    this.facts = this.group(this.body); this.fact = {}; for (const k of ['Unknowns', 'Not zero', ...(this.ac ? ['Frequency', 'Angular frequency'] : ['Time step', 'Newton passes'])]) { const v = document.createElement('span'); v.dataset.l10n = 'off'; this.fact[k] = v; this.row(this.facts, k, v); }
    if (this.M) this.show();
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
    if (this.view === 'equations') this.write(); else this.paint();
  }
  parts(re, im, i, unit) { return mathParts(this.M, this.form, re, im, i, unit); }
  write() {
    const n = this.M.n, rows = equationsOf(this.M, this.form).map((q) => `<div title="${escapeHtml(q.els.join(', '))}"><span>${q.terms.map(([f, u]) => `${escapeHtml(f)}<b>${escapeHtml(u)}</b>`).join('') || '0'} = ${escapeHtml(q.b)}</span><i>${escapeHtml(q.x.join(' = '))}</i></div>`);
    if (n > MATH_ROWS) rows.push(`<div>… + ${n - MATH_ROWS}</div>`); this.list.innerHTML = rows.join('');
  }
  paint() {
    const M = this.M, wide = this.cv.clientWidth; if (!wide) return; const few = M && M.n <= (M.ac ? MATH_FEW_Z : MATH_FEW), solve = this.view === 'solve', n = M ? M.n : 1;
    const side = solve ? 0 : few ? (M.ac ? 66 : 62) : 26, gap = few ? (M.ac ? 14 : 20) : 12, W0 = wide - 16 - (solve ? 0 : 2 * (side + gap)), top = few && !solve ? 22 : 10, cw = few ? W0 / n : Math.min(W0, 420) / n, ch = few ? (M.ac ? 36 : 26) : cw, H = Math.round(top + n * ch + 10); if (this.cv.style.height !== H + 'px') this.cv.style.height = H + 'px';
    const f = this.fit(this.cv); if (!f || !M) { this.info.textContent = ''; return; } const { ctx } = f, ink = this.css('--ink'), dim = this.css('--ink-2'), X0 = 8, dark = document.documentElement.dataset.theme === 'dark', Q = solve ? M.F : M.A, Qi = solve ? M.Fi : M.Ai;
    const shade = (v) => clamp((Math.log10(Math.abs(v)) + 9) / 12, 0.15, 1), green = dark ? [48, 209, 88] : [40, 160, 70], wheel = [green, [175, 82, 222], [255, 69, 58], [255, 159, 10]];
    const tint = (v, w = 0, blue) => { let c = v > 0 ? wheel[0] : wheel[2]; if (blue) c = [10, 132, 255]; else if (w) { const a = ((Math.atan2(w, v) / Math.PI) * 2 + 4) % 4, k = Math.floor(a) % 4; c = wheel[k].map((q, i) => Math.round(q + (wheel[(k + 1) % 4][i] - q) * (a - Math.floor(a)))); } return `rgba(${c.join(', ')}, ${(few ? 0.35 : 0.9) * shade(w ? Math.hypot(v, w) : v)})`; };
    const say = (p, x, y) => p.forEach((t, k) => ctx.fillText(t, x, y + (k - (p.length - 1) / 2) * 13));
    const xs = X0 + n * cw + gap, bs = xs + side + gap, at = this.at, i = at ? Math.floor((at[1] - top) / ch) : -1, inside = i >= 0 && i < n, j = at ? Math.floor((at[0] - X0) / cw) : -1, col = inside && j >= 0 && j < n ? j : -1;
    // in the order of elimination, where the matrix had nothing: filled in
    const lu = this.app.sim.lu, own = solve && M.ac ? (r, c) => M.A[M.pr[r] * n + c] !== 0 || M.Ai[M.pr[r] * n + c] !== 0 : solve && lu?.ready && !lu.whole && lu.pr?.length === n ? (r, c) => M.A[lu.pr[r] * n + lu.pc[c]] !== 0 : () => true;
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
    const names = (l) => (l.length > 6 ? l.slice(0, 6).join(', ') + ' …' : l.join(', ')); let t = ''; const one = (re, im, i, unit) => this.parts(re, im, i, unit).join(' '), k = i * n + col;
    if (inside && !solve) {
      const u = M.U[i], w = col >= 0 ? M.U[col] : null, both = w && w !== u ? u.els.filter((e) => w.els.includes(e)) : u.els;
      t = col >= 0 ? `${u.name} × ${w.name}: ${one(M.A, M.Ai, k)}${(M.A[k] || M.Ai?.[k]) && both.length ? ` (${names([...new Set(both)])})` : ''}` : at[0] >= bs - gap / 2 ? `b, ${u.name}: ${one(M.b, M.bi, i)}` : at[0] >= xs - gap / 2 ? `${u.name} = ${M.ac ? one(M.x, M.xi, i, u.unit) : fmtSI(M.x[i], u.unit)}` : '';
    } else if (inside && col >= 0) t = `${i > col ? 'L' : 'U'}: ${one(M.F, M.Fi, k)}`;
    this.info.textContent = t || '\u00a0';
  }
}

const MathsMixin = {
  openMaths() { let pn = Instruments.panels.get(MATHS_ID); if (!pn) { pn = new MathsPanel(this); Instruments.panels.set(MATHS_ID, pn); } pn.front(); pn.flash(); return pn; },
};
