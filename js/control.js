'use strict';
// Loop analysis: how a feedback loop behaves, worked out from the circuit itself, blocks and electronics alike (js/signals.js).
//
// The circuit is made linear at its operating point (as for the AC sweep) and written as a system of first-order equations,
//   x' = A·x + B·u,  y = C·x + D·u,
// from the same matrices the other analyses use. Its eigenvalues are the poles. The loop is cut open at the output of one block: a signal of 1 is
// put into the wire there, and what the block then gives back, turned over, is the loop's transfer function L. The loop is closed again with
// a gain K in it for the root locus. The curves over frequency are exact (a delay is a delay); for the poles a delay and a sampler
// are stood in for by rational functions that are close to them at the frequencies that matter (Padé).

const Control = {
  /* ---------- the circuit as first-order equations ---------- */
  /** (plain: without the delays, for the straight lines of a Bode plot.) Every block with a transfer function of its own: { el, r (its row), no (its output's node), ins: [[node, factor]], num, den }. */
  blocks(sim, plain = false) {
    const out = [];
    for (const el of sim.net.elements) {
      const D = el.def, c = el.c;
      if (el.type === 'opamp') {
        const p = c.props; if (!(p.gbw > 0) || el.n[2] <= 0) continue;
        out.push({ el, r: el.vrow, no: el.n[2], ins: [[el.n[1], 1], [el.n[0], -1]], num: [+p.gain], den: [p.gain / (2 * Math.PI * p.gbw), 1] }); continue;
      }
      if (!D.acAt || el.n[D.no] <= 0) continue;
      let m = null, rough = false;
      if (el.type === 'sigdelay') { m = this.pade(plain ? 0 : Math.max(0, +c.props.T || 0)); rough = true; }
      else if (el.type === 'sigzoh') { m = this.pade(plain ? 0 : periodOf(c) / 2, 2); rough = true; }
      else if (el.type === 'sigdtf') { m = this.tustin(D.poly(c), periodOf(c), !plain); rough = true; }
      else m = D.tf?.(c);
      if (m) out.push({ el, r: el.vrow, no: el.n[D.no], ins: [[el.n[0], 1]], num: m.num, den: m.den, rough });
    }
    return out;
  },
  /** e^(−sT) as a ratio of polynomials of order n. */
  pade(T, n = 3) {
    if (!(T > 0)) return { num: [1], den: [1] };
    const f = (k) => { let r = 1; for (let i = 2; i <= k; i++) r *= i; return r; }, a = [];
    for (let k = 0; k <= n; k++) a.push((f(2 * n - k) * f(n)) / (f(2 * n) * f(k) * f(n - k)) * T ** k);
    return { num: a.map((v, k) => (k % 2 ? -v : v)).reverse(), den: a.slice().reverse() };
  },
  /** A discrete transfer function as a continuous one: z = (1 + sT/2) / (1 − sT/2), and half a sample time of delay for its hold. */
  tustin(m, T, hold = true) {
    if (!m) return null;
    const n = m.den.length - 1, pw = (p, k) => { let r = [1]; for (let i = 0; i < k; i++) r = polyMul(r, p); return r; }, sum = (P) => { const L = new Array(n + 1).fill(0); for (const p of P) p.forEach((v, i) => { L[L.length - p.length + i] += v; }); return L; };
    const go = (p) => sum(p.map((c, i) => { const k = p.length - 1 - i; return polyMul(pw([T / 2, 1], k), pw([-T / 2, 1], n - k)).map((v) => v * c); }));
    const h = this.pade(hold ? T / 2 : 0, 1), den = go(m.den), num = go(m.num);
    return { num: trimPoly(polyMul(num, h.num)), den: trimPoly(polyMul(den, h.den)) };
  },
  /** The circuit's equations M·x + N·x' = 0 (matrices as arrays of rows), at its operating point: { M, N, size, rows: how many of them are the circuit's own }. */
  equations(sim, plain = false) {
    const L = Analysis.linear(sim), n = L.n, blocks = this.blocks(sim, plain), mine = new Set(blocks.map((b) => b.el));
    sim.S.mode = 'dc'; sim.S.acx = 0;
    const M = Array.from({ length: n }, (_, i) => Array.from(L.A0.subarray(i * n, i * n + n))), N = Array.from({ length: n }, () => new Array(n).fill(0)), extra = [];
    for (const el of sim.net.elements) {
      if (!el.def.acStamp || mine.has(el)) continue;
      const { Cm, Lm } = L.reactive(el);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (Cm[i * n + j]) N[i][j] += Cm[i * n + j];
      // What goes with 1/s: as many states as it has currents of its own (q' = W·x, and U·q goes into the rows).
      const Q = Array.from({ length: n }, (_, i) => Array.from(Lm.subarray(i * n, i * n + n)));
      for (const [U, W] of this.factors(Q)) extra.push({ U, W, a: 0 });
    }
    const all = extra.length + blocks.reduce((s, b) => s + trimPoly(b.den).length - 1, 0), size = n + all, wide = (r) => { while (r.length < size) r.push(0); return r; };
    M.forEach(wide); N.forEach(wide);
    let at = n; const add = () => { M.push(new Array(size).fill(0)); N.push(new Array(size).fill(0)); return at++; };
    for (const { U, W } of extra) { const k = add(); N[k][k] = 1; W.forEach((v, j) => { if (v) M[k][j] = -v; }); U.forEach((v, i) => { if (v) M[i][k] += v; }); }
    for (const b of blocks) {
      const s = ssOf(b.num, b.den); if (!s) continue;
      // (its row of the matrix says only: its output is …)
      M[b.r].fill(0); N[b.r].fill(0); M[b.r][b.no - 1] = 1;
      for (const [nd, f] of b.ins) if (nd > 0) M[b.r][nd - 1] -= s.D * f;
      const k0 = at; for (let i = 0; i < s.n; i++) add();
      for (let i = 0; i < s.n; i++) {
        M[b.r][k0 + i] -= s.C[i]; N[k0 + i][k0 + i] = 1;
        for (let j = 0; j < s.n; j++) M[k0 + i][k0 + j] -= s.A[i][j];
        for (const [nd, f] of b.ins) if (nd > 0) M[k0 + i][nd - 1] -= s.B[i] * f;
      }
    }
    return { M, N, size, n, L, rough: blocks.some((b) => b.rough) };
  },
  /** A small matrix as a sum of columns times rows (as few as it takes). */
  factors(Q) {
    const out = [], top = Math.max(0, ...Q.map((r) => Math.max(...r.map(Math.abs))));
    for (let k = 0; k < 12 && top; k++) {
      let p = 0, a = 0, b = 0; Q.forEach((r, i) => r.forEach((v, j) => { if (Math.abs(v) > p) { p = Math.abs(v); a = i; b = j; } }));
      if (p <= top * 1e-10) break;
      const W = Q[a].slice(), U = Q.map((r) => r[b] / W[b]);
      Q.forEach((r, i) => { if (U[i]) for (let j = 0; j < r.length; j++) r[j] -= U[i] * W[j]; }); out.push([U, W]);
    }
    return out;
  },
  /** M·x + N·x' = b·u, y = c·x + d·u  →  { A, B, C, D } with as many states as there are, or null. */
  reduce(M0, N0, b0, c0, d0, e0 = null) {
    const m = M0.length, M = M0.map((r) => r.slice()), N = N0.map((r) => r.slice()), b = b0.slice(), c = c0.slice(), e = e0 ? e0.slice() : new Array(m).fill(0), size = N.map((r) => Math.max(...r.map(Math.abs)));
    // N made into ones on the diagonal, as far as it goes: rows and columns of both worked on alike.
    let r = 0;
    for (; r < m; r++) {
      let p = 0, a = -1, q = -1;
      for (let i = r; i < m; i++) if (size[i]) for (let j = r; j < m; j++) { const v = Math.abs(N[i][j]) / size[i]; if (v > p) { p = v; a = i; q = j; } }
      if (p < 1e-9) break;
      [M[a], M[r]] = [M[r], M[a]]; [N[a], N[r]] = [N[r], N[a]]; [b[a], b[r]] = [b[r], b[a]]; [e[a], e[r]] = [e[r], e[a]]; [size[a], size[r]] = [size[r], size[a]];
      if (q !== r) { for (let i = 0; i < m; i++) { [M[i][q], M[i][r]] = [M[i][r], M[i][q]]; [N[i][q], N[i][r]] = [N[i][r], N[i][q]]; } [c[q], c[r]] = [c[r], c[q]]; }
      const v = N[r][r]; for (let j = 0; j < m; j++) { M[r][j] /= v; N[r][j] /= v; } b[r] /= v; e[r] /= v; size[r] = 1;
      for (let i = 0; i < m; i++) if (i !== r && N[i][r]) { const f = N[i][r]; for (let j = 0; j < m; j++) { M[i][j] -= f * M[r][j]; N[i][j] -= f * N[r][j]; } b[i] -= f * b[r]; e[i] -= f * e[r]; }
      for (let j = r + 1; j < m; j++) if (N[r][j]) { const f = N[r][j]; for (let i = 0; i < m; i++) { M[i][j] -= f * M[i][r]; N[i][j] -= f * N[i][r]; } c[j] -= f * c[r]; }
    }
    for (let i = r; i < m; i++) { const k = Math.max(...M[i].map(Math.abs)) || 1; for (let j = 0; j < m; j++) M[i][j] /= k; b[i] /= k; e[i] /= k; }
    const n2 = m - r, M22 = Array.from({ length: n2 }, (_, i) => M[r + i].slice(r)), rhs = [];
    for (let j = 0; j < r; j++) rhs.push(Array.from({ length: n2 }, (_, i) => M[r + i][j])); rhs.push(b.slice(r), e.slice(r));
    let X = n2 ? smallSolve(M22.map((q) => q.slice()), rhs.map((q) => q.slice())) : rhs;
    if (!X || X.some((q) => q.some((v) => !Number.isFinite(v) || Math.abs(v) > 1e13))) {
      const less = this.tied(M, N, b, c, e, r); if (less) return this.reduce(less.M, less.N, less.b, c, d0, less.e);
      X = smallSolve(M22.map((q, i) => { const o = q.slice(); o[i] += 1e-9; return o; }), rhs);       // (the last resort)
    }
    if (!X) return null;
    const dot = (row, k) => { let s = 0; for (let i = 0; i < n2; i++) s += row[r + i] * X[k][i]; return s; };
    const A = range(r, (i) => range(r, (j) => -(M[i][j] - dot(M[i], j)))), B = range(r, (i) => b[i] - dot(M[i], r)), C = range(r, (j) => c[j] - dot(c, j)), D = d0 + dot(c, r), E = range(r, (i) => e[i] - dot(M[i], r + 1));
    // (x' = A·x + B·u + E·u' is, for x − E·u, one without u')
    if (E.some((v) => v)) return { A, B: B.map((v, i) => v + A[i].reduce((q, a, j) => q + a * E[j], 0)), C, D: D + C.reduce((q, v, j) => q + v * E[j], 0) };
    return { A, B, C, D };
  },
  /** A capacitor right across a source, or in a ring of capacitors with one, has no say in its voltage (nor a coil in series with a current source in its
      current): of the states x1, one is given by the others and the input. The rows that say so are those that nothing else is in (M22 has no pivot for
      them): a·x1 = β·u. So a·x1' = β·u' too, and that takes the place of one state's own equation: one state less. e: what goes with u'. N is ones up to r here. */
  tied(M, N, b, c, e, r) {
    const m = M.length, n2 = m - r, R = range(n2, (i) => M[r + i].slice(r)), Y = range(n2, (i) => range(n2, (j) => +(i === j)));
    for (let go = 0; go < 3; go++) { R.forEach((q, i) => { const k = Math.max(...q.map(Math.abs)); if (k) { for (let j = 0; j < n2; j++) { q[j] /= k; Y[i][j] /= k; } } }); for (let j = 0; j < n2; j++) { const k = Math.max(...R.map((q) => Math.abs(q[j]))); if (k) for (const q of R) q[j] /= k; } }
    let k = 0;
    for (; k < n2; k++) {
      let p = 1e-11, a = -1, q = 0; for (let i = k; i < n2; i++) for (let j = k; j < n2; j++) if (Math.abs(R[i][j]) > p) { p = Math.abs(R[i][j]); a = i; q = j; }
      if (a < 0) break;
      [R[a], R[k]] = [R[k], R[a]]; [Y[a], Y[k]] = [Y[k], Y[a]]; if (q !== k) for (const w of R) [w[q], w[k]] = [w[k], w[q]];
      for (let i = k + 1; i < n2; i++) { const f = R[i][k] / R[k][k]; if (!f) continue; for (let j = k; j < n2; j++) R[i][j] -= f * R[k][j]; for (let j = 0; j < n2; j++) Y[i][j] -= f * Y[k][j]; }
    }
    if (k === n2 || !r) return null;
    const M1 = M.map((q) => q.slice()), N1 = range(m, (i) => range(m, (j) => +(i === j && i < r))), b1 = b.slice(), e1 = e.slice(), gone = [];
    const said = []; for (let y = k; y < n2; y++) { const w = Y[y], mix = (g) => w.reduce((q, v, i) => q + v * g(r + i), 0), top = Math.max(...w.map(Math.abs)); said.push({ a: range(r, (j) => mix((i) => M[i][j])).map((v) => (Math.abs(v) < 1e-12 * top ? 0 : v)), beta: mix((i) => b[i]), late: mix((i) => e[i]), top }); }
    for (let i = 0; i < said.length; i++) {
      const s = said[i]; if (Math.abs(s.late) > 1e-9 * s.top) return null;
      let p = -1; s.a.forEach((v, j) => { if (!gone.includes(j) && Math.abs(v) > (p < 0 ? 0 : Math.abs(s.a[p]))) p = j; }); if (p < 0) return null;
      // (the next ones without this state)
      for (const t of said.slice(i + 1)) { const f = t.a[p] / s.a[p]; if (f) { t.a = t.a.map((v, j) => (j === p ? 0 : v - f * s.a[j])); t.beta -= f * s.beta; } }
      gone.push(p); N1[p].fill(0);
      M1[p] = range(m, (j) => s.a.reduce((q, v, i2) => q + v * M[i2][j], 0)); b1[p] = s.a.reduce((q, v, i2) => q + v * b[i2], 0); e1[p] = s.a.reduce((q, v, i2) => q + v * e[i2], 0) - s.beta;
    }
    return { M: M1, N: N1, b: b1, e: e1 };
  },

  /* ---------- eigenvalues ---------- */
  /** All eigenvalues of a real matrix, as [real, imaginary]: balanced, brought to Hessenberg form, then the QR method with double shifts. */
  eig(A0) {
    const n = A0.length, a = A0.map((r) => r.slice()), w = []; if (!n) return w; if (a.some((r) => r.some((v) => !Number.isFinite(v)))) return [];
    for (let go = true, k = 0; go && k < 100; k++) { go = false; for (let i = 0; i < n; i++) { let c = 0, r = 0; for (let j = 0; j < n; j++) if (j !== i) { c += Math.abs(a[j][i]); r += Math.abs(a[i][j]); } if (!c || !r) continue; let f = 1; const s = c + r; while (c < r / 2) { c *= 4; f *= 2; } while (c >= r * 2) { c /= 4; f /= 2; } if ((c + r) / f < 0.95 * s) { go = true; for (let j = 0; j < n; j++) a[i][j] /= f; for (let j = 0; j < n; j++) a[j][i] *= f; } } }
    for (let m = 1; m < n - 1; m++) { let x = 0, i = m; for (let j = m; j < n; j++) if (Math.abs(a[j][m - 1]) > Math.abs(x)) { x = a[j][m - 1]; i = j; } if (i !== m) { for (let j = m - 1; j < n; j++) [a[i][j], a[m][j]] = [a[m][j], a[i][j]]; for (let j = 0; j < n; j++) [a[j][i], a[j][m]] = [a[j][m], a[j][i]]; } if (x) for (i = m + 1; i < n; i++) { let y = a[i][m - 1]; if (y) { y /= x; a[i][m - 1] = 0; for (let j = m; j < n; j++) a[i][j] -= y * a[m][j]; for (let j = 0; j < n; j++) a[j][m] += y * a[j][i]; } } }
    for (let i = 2; i < n; i++) for (let j = 0; j < i - 1; j++) a[i][j] = 0;
    let norm = 0; for (let i = 0; i < n; i++) for (let j = Math.max(i - 1, 0); j < n; j++) norm += Math.abs(a[i][j]);
    let nn = n - 1, t = 0;
    while (nn >= 0) {
      let its = 0, l;
      do {
        for (l = nn; l >= 1; l--) { let s = Math.abs(a[l - 1][l - 1]) + Math.abs(a[l][l]); if (!s) s = norm; if (Math.abs(a[l][l - 1]) < 2.3e-16 * s) { a[l][l - 1] = 0; break; } }
        if (l < 0) l = 0;
        let x = a[nn][nn];
        if (l === nn) { w[nn] = [x + t, 0]; nn--; } else {
          let y = a[nn - 1][nn - 1], q = a[nn][nn - 1] * a[nn - 1][nn];
          if (l === nn - 1) { const p = 0.5 * (y - x), d = p * p + q, z = Math.sqrt(Math.abs(d)); x += t; if (d >= 0) { const zz = p + (p >= 0 ? z : -z); w[nn - 1] = w[nn] = [x + zz, 0]; if (zz) w[nn] = [x - q / zz, 0]; } else { w[nn - 1] = [x + p, z]; w[nn] = [x + p, -z]; } nn -= 2; } else {
            if (its >= 90) return w.filter(Boolean);
            if (its && its % 10 === 0) { t += x; for (let i = 0; i <= nn; i++) a[i][i] -= x; const s = Math.abs(a[nn][nn - 1]) + Math.abs(a[nn - 1][nn - 2]); y = x = 0.75 * s; q = -0.4375 * s * s; }
            its++;
            let m, p, r, z; for (m = nn - 2; m >= l; m--) { z = a[m][m]; const rr = x - z, ss = y - z; p = (rr * ss - q) / a[m + 1][m] + a[m][m + 1]; const qq = a[m + 1][m + 1] - z - rr - ss; r = a[m + 2][m + 1]; const s = Math.abs(p) + Math.abs(qq) + Math.abs(r); p /= s; var Q1 = qq / s; r /= s; if (m === l) break; const u = Math.abs(a[m][m - 1]) * (Math.abs(Q1) + Math.abs(r)), v = Math.abs(p) * (Math.abs(a[m - 1][m - 1]) + Math.abs(z) + Math.abs(a[m + 1][m + 1])); if (u < 2.3e-16 * v) break; }
            let qq = Q1; for (let i = m + 2; i <= nn; i++) { a[i][i - 2] = 0; if (i !== m + 2) a[i][i - 3] = 0; }
            for (let k = m; k <= nn - 1; k++) {
              if (k !== m) { p = a[k][k - 1]; qq = a[k + 1][k - 1]; r = k !== nn - 1 ? a[k + 2][k - 1] : 0; x = Math.abs(p) + Math.abs(qq) + Math.abs(r); if (x) { p /= x; qq /= x; r /= x; } }
              const s0 = Math.sqrt(p * p + qq * qq + r * r), s = p >= 0 ? s0 : -s0; if (!s) continue;
              if (k === m) { if (l !== m) a[k][k - 1] = -a[k][k - 1]; } else a[k][k - 1] = -s * x;
              p += s; x = p / s; y = qq / s; z = r / s; qq /= p; r /= p;
              for (let j = k; j <= nn; j++) { p = a[k][j] + qq * a[k + 1][j]; if (k !== nn - 1) { p += r * a[k + 2][j]; a[k + 2][j] -= p * z; } a[k + 1][j] -= p * y; a[k][j] -= p * x; }
              const mm = nn < k + 3 ? nn : k + 3; for (let i = l; i <= mm; i++) { p = x * a[i][k] + y * a[i][k + 1]; if (k !== nn - 1) { p += z * a[i][k + 2]; a[i][k + 2] -= p * r; } a[i][k + 1] -= p * qq; a[i][k] -= p; }
            }
          }
        }
      } while (nn >= 0 && l < nn - 1);
    }
    return w;
  },
  /** The poles of M·x + N·x' = 0 straight from its matrices, up to some 30 times the angular frequency w (faster ones are left out). Those of
      (M + wN)⁻¹·N are 1 / (w − pole): what no capacitor or coil holds comes out as 0 there, also a capacitor right across a source, which `reduce` takes out one by one. With b, c and d (the input and the output, as there) the same gives the zeros. */
  modes(M, N, w, io = null) {
    let A = M, B = N; if (io) { A = [...M.map((r, i) => [...r, -io.b[i]]), [...io.c, io.d]]; B = [...N.map((r) => [...r, 0]), new Array(M.length + 1).fill(0)]; }
    w *= 1.2345; const n = A.length, S = [], R = [];
    for (let i = 0; i < n; i++) { const r = A[i].map((v, j) => v + w * B[i][j]), k = Math.max(...r.map(Math.abs)); if (!(k > 0)) return null; S.push(r.map((v) => v / k)); R.push(B[i].map((v) => v / k)); }
    const X = smallSolve(S, range(n, (j) => R.map((r) => r[j]))); if (!X) return null;
    return this.eig(range(n, (i) => X.map((c) => c[i] * w))).filter(([a, b]) => Math.hypot(a, b) > 1e-3).map(([a, b]) => { const q = a * a + b * b; return [w * (1 - a / q), (w * b) / q]; }).filter((z) => Math.hypot(...z) < 30 * w);
  },
  /** The zeros of { A, B, C, D }. */
  zeros(s) {
    const n = s.A.length; let C = s.C.slice(), D = s.D, r = 0; const nrm = (v) => Math.hypot(...v), b = nrm(s.B), top = Math.max(1e-300, ...s.A.map(nrm));
    if (!n || !b) return [];
    const T = 1 / top, first = nrm(C);                            // (time in the units of the fastest thing there is, so that powers of A stay near one)
    const small = (d, c) => Math.abs(d) <= 1e-10 * Math.max(nrm(c) * b, 1e-300);
    if (Math.abs(D) < 1e-11 * (1 + first * b * T)) D = 0;
    while (!D && r < n) { const d = C.reduce((q, v, i) => q + v * s.B[i], 0) * T, c = C; C = s.A.map((_, j) => c.reduce((q, v, i) => q + v * s.A[i][j], 0) * T); r++; if (!small(d / T, c)) D = d; if (nrm(c) < first * 1e-14) return []; }
    if (!D) return [];
    return this.eig(s.A.map((row, i) => row.map((v, j) => v - (s.B[i] * C[j]) / D))).sort((p, q) => Math.hypot(...p) - Math.hypot(...q)).slice(r);
  },

  /* ---------- cutting the loop ---------- */
  /** The blocks where a loop can be cut: their output is set by a row of their own. */
  cuts(app) { return (app.net?.elements || []).filter((e) => !e.internal && ((e.def.signal && !e.def.mixed && e.def.no > 0) || e.type === 'opamp') && e.n[e.def.no ?? 2] > 0).map((e) => ({ id: e.id, label: `${e.c.name || e.def.name} (${WB.l10n ? WB.l10n.t(e.def.name) : e.def.name})`, type: e.type })); },
  inputs(app) { return (app.net?.elements || []).filter((e) => !e.internal && (['sigstep', 'sigconst', 'siggen', 'sigramp'].includes(e.type) || SWEEP_KEYS[e.type] === 'v' || e.type === 'ac')).map((e) => ({ id: e.id, type: e.type, label: `${e.c.name || e.def.name} (${WB.l10n ? WB.l10n.t(e.def.name) : e.def.name})`, row: e.vrow })); },
  outputs(app) {
    const L = (app.net?.elements || []).filter((e) => !e.internal && e.def.sigOut && [...e.def.sigOut(e.c)].length), out = [];
    for (const e of L) if (!['sigstep', 'sigconst', 'siggen', 'sigramp', 'signoise'].includes(e.type)) for (const k of e.def.sigOut(e.c)) if (e.n[k] > 0) out.push({ id: `${e.id}:${k}`, label: `${e.c.name || e.def.name}${e.def.sigOut(e.c).size > 1 ? ' · ' + termName(e.c, k) : ''} (${WB.l10n ? WB.l10n.t(e.def.name) : e.def.name})`, el: e.id, k });
    for (const e of (app.net?.elements || [])) if (!e.internal && e.type === 'opamp' && e.n[2] > 0) out.push({ id: `${e.id}:2`, label: `${e.c.name || 'Op-Amp'} (${WB.l10n ? WB.l10n.t(e.def.name) : e.def.name})`, el: e.id, k: 2 });
    return out;
  },
  /** Everything about the loop cut at the output of the block `id`: its transfer function over frequency, margins, poles, zeros; and the closed circuit's poles. */
  loop(app, id, lines = false) {
    const sim = Analysis.make(app), r = Analysis.settle(sim); if (!r.ok) return { error: r.error };
    const E = this.equations(sim), el = sim.net.elements.find((e) => e.id === id), none = new Array(E.size).fill(0);
    const whole = this.reduce(E.M, E.N, none, none, 0); if (!whole) return { error: 'The circuit can’t be written as equations: it may have a short circuit.' };
    const res = { poles: this.eig(whole.A).sort((a, b) => b[0] - a[0]), rough: E.rough, sim, E };
    if (!el) return res;
    const no = el.n[el.def.no ?? 2], row = el.vrow, cut = ({ M: M0, N: N0, size }) => {
      const none = new Array(size).fill(0), M = M0.map((q) => q.slice()), N = N0.map((q) => q.slice()), b = none.slice(); M[row] = none.slice(); N[row] = none.slice(); M[row][no - 1] = 1; b[row] = 1;
      return { M, N, b, c: M0[row].map((v, j) => (j === no - 1 ? 1 - v : -v)), d: 0 };
    }, open = cut(E), ss = this.reduce(open.M, open.N, open.b, open.c, 0); if (!ss) return res;          // (what the block gives back for a 1 in its wire)
    res.back = ss; res.open = this.eig(ss.A); res.zeros = this.zeros(ss);
    // over frequency, exactly
    const { L } = E, n = L.n, mags = [...res.open, ...res.zeros, ...res.poles].map((z) => Math.hypot(...z)).filter((v) => v > 1e-9 && v < 1e12), lo = Math.min(1, ...mags), hi = Math.max(1e-3, ...mags);
    const w0 = 10 ** Math.floor(Math.log10(mags.length ? lo : 0.1) - 1.5), w1 = 10 ** Math.ceil(Math.log10(mags.length ? hi : 10) + 1.5), pts = clamp(Math.round(Math.log10(w1 / w0) * 60), 120, 700);
    const A0 = L.A0.slice(), Cm = L.Cm.slice(), kept = Array.from(A0.subarray(row * n, row * n + n)), keptC = Array.from(Cm.subarray(row * n, row * n + n)), er = new Float64Array(n), ei = new Float64Array(n);
    for (let j = 0; j < n; j++) { A0[row * n + j] = j === no - 1 ? 1 : 0; Cm[row * n + j] = 0; } er[row] = 1;
    const point = (u, w = Math.exp(u)) => {
      const X = L.at(w), x = Analysis.solveAt(n, A0, Cm, L.Lm, w, er, ei, X.filter((q) => q[0] !== row)); if (!x) return { u, w, mag: [NaN], ph: [NaN] };
      let re = 0, im = 0; for (let j = 0; j < n; j++) { const c = [kept[j], w * keptC[j]]; for (const q of X) if (q[0] === row && q[1] === j) { c[0] += q[2]; c[1] += q[3]; } if (c[0] || c[1]) { const v = cmul(c, [x[j], x[n + j]]); re += v[0]; im += v[1]; } }
      const own1 = el.type === 'opamp' ? [1, (w * el.c.props.gain) / (2 * Math.PI * el.c.props.gbw || Infinity)] : [1, 0], y = cdiv([re, im], own1);                                // (its row: its output less what it makes of its inputs)
      const z = [y[0] - 1, y[1]]; return { u, w, z, mag: [20 * Math.log10(Math.max(Math.hypot(...z), 1e-15))], ph: [(Math.atan2(z[1], z[0]) * 180) / Math.PI] };
    };
    // (closer together where the curve bends, so that no sharp resonance, and no margin at one, is missed; what is 60 dB below 1 says nothing about them)
    const grid = range(pts, (i) => { const w = w0 * (w1 / w0) ** (i / (pts - 1)); return point(Math.log(w), w); });
    const fine = Analysis.refine(grid, point, Analysis.ringing([...res.open, ...res.zeros]), clamp(Math.round(3e9 / ((2 * n) ** 3 / 3 + 1e4)), 200, 2000), (top) => Math.min(top, 0) - 60), good = fine.pts.filter((p) => p.z);
    res.w = good.map((p) => p.w); res.L = good.map((p) => p.z); res.coarse = fine.rough;
    res.none = Math.max(...res.L.map((z) => Math.hypot(...z))) < 1e-9;
    Object.assign(res, this.margins(res.w, res.L));
    if (lines && !res.none) { const s = E.rough ? cut(this.equations(sim, true)) : open; res.lines = BodeLines.make(s, res.w, res.mag, res.ph, E.rough); }
    return res;
  },
  /** Gain and phase of L with the phase unrolled, and the margins where the loop comes nearest to −1. */
  margins(w, L) {
    const mag = L.map((z) => 20 * Math.log10(Math.max(Math.hypot(...z), 1e-15))), ph = []; let turn = 0;
    L.forEach((z, i) => { let p = (Math.atan2(z[1], z[0]) * 180) / Math.PI + turn; if (i) { while (p - ph[i - 1] > 180) { p -= 360; turn -= 360; } while (p - ph[i - 1] < -180) { p += 360; turn += 360; } } else if (p > 90.5) { p -= 360; turn -= 360; } ph.push(p); });
    const out = { mag, ph, gm: null, pm: null }, at = (i, t) => w[i - 1] * (w[i] / w[i - 1]) ** t;
    for (let i = 1; i < w.length; i++) {
      if (mag[i - 1] > 0 !== mag[i] > 0) { const t = mag[i - 1] / (mag[i - 1] - mag[i]), p = ph[i - 1] + (ph[i] - ph[i - 1]) * t; let m = (((p + 180) % 360) + 360) % 360; if (m > 180) m -= 360; if (!out.pm || Math.abs(m) < Math.abs(out.pm.v)) out.pm = { v: m, w: at(i, t) }; }
      const a = (ph[i - 1] + 180) / 360, b = (ph[i] + 180) / 360; if (Math.floor(a) !== Math.floor(b) && a !== b) { const k = Math.max(Math.floor(a), Math.floor(b)), t = (k - a) / (b - a), g = -(mag[i - 1] + (mag[i] - mag[i - 1]) * t); if (mag[i - 1] > -200 && (!out.gm || Math.abs(g) < Math.abs(out.gm.v))) out.gm = { v: g, w: at(i, t) }; }
    }
    return out;
  },
  /** The closed loop's poles as the gain in it grows from 0: [{ K, z: [[re, im]…] }], each branch keeping its place in the list. */
  locus(back) {
    const { A, B, C, D } = back, Ks = [0]; for (let i = 0; i <= 260; i++) Ks.push(10 ** (-3 + (6 * i) / 260)); Ks.push(1); Ks.sort((a, b) => a - b);
    const out = []; let was = null;
    for (const K of Ks) {
      const q = 1 - K * D; if (Math.abs(q) < 1e-9) continue;
      let z = this.eig(A.map((r, i) => r.map((v, j) => v + (K * B[i] * C[j]) / q)));
      if (was && z.length === was.length) { const left = z.slice(); z = was.map((p) => { let k = 0, d = Infinity; left.forEach((c, i) => { const e = Math.hypot(c[0] - p[0], c[1] - p[1]); if (e < d) { d = e; k = i; } }); return left.splice(k, 1)[0]; }); }
      out.push({ K, z }); was = z;
    }
    return out;
  },
  /** e^(M) by halving and squaring. */
  expm(M) {
    const n = M.length, nm = Math.max(...M.map((r) => r.reduce((a, v) => a + Math.abs(v), 0))), k = Math.max(0, Math.ceil(Math.log2(nm || 1e-9)) + 4), S = M.map((r) => r.map((v) => v / 2 ** k));
    const mul = (a, b) => a.map((r) => { const o = new Array(n).fill(0); r.forEach((v, j) => { if (v) for (let c = 0; c < n; c++) o[c] += v * b[j][c]; }); return o; });
    let T = S.map((r, i) => r.map((_, j) => +(i === j))), E = T.map((r) => r.slice()); for (let i = 1; i <= 10; i++) { T = mul(T, S).map((r) => r.map((v) => v / i)); E = E.map((r, a) => r.map((v, b) => v + T[a][b])); } for (let i = 0; i < k; i++) E = mul(E, E); return E;
  },
  /** The closed circuit's answer at `out` to a step of 1 at the source `src`: { t, y, final, rise, settle, over }. */
  response(app, src, out) {
    const sim = Analysis.make(app), r = Analysis.settle(sim); if (!r.ok) return { error: r.error };
    const E = this.equations(sim), a = sim.net.elements.find((e) => e.id === src), [id, k] = [out.slice(0, out.lastIndexOf(':')), +out.slice(out.lastIndexOf(':') + 1)], b = sim.net.elements.find((e) => e.id === id); if (!a || !b) return null;
    const rhs = new Array(E.size).fill(0), c = rhs.slice(); rhs[a.vrow] = 1; c[b.n[k] - 1] = 1;
    const s = this.reduce(E.M, E.N, rhs, c, 0); if (!s) return null;
    const p = this.eig(s.A), n = s.A.length, heard = p.filter((z) => Math.hypot(...z) > 1e-9), grows = heard.some((z) => z[0] > 1e-9 * Math.hypot(...z)), slow = heard.length ? Math.min(...heard.map((z) => Math.max(Math.abs(z[0]), Math.hypot(...z) * 0.02))) : 1, fast = heard.length ? Math.max(...heard.map((z) => z[0])) : 0;
    let span = grows ? 4 / Math.max(fast, slow * 0.1) : 7 / slow, y, t; const N = 700;
    const go = (T) => { const h = T / N, X = this.expm([...s.A.map((q, i) => [...q.map((v) => v * h), s.B[i] * h]), new Array(n + 1).fill(0)]); let x = new Array(n + 1).fill(0); x[n] = 1; const Y = []; for (let i = 0; i <= N; i++) { Y.push(s.C.reduce((q, v, j) => q + v * x[j], 0) + s.D); x = X.map((q) => q.reduce((w, v, j) => w + v * x[j], 0)); } return Y; };
    y = go(span); const res = { grows, rough: E.rough };
    if (!grows) {
      const f = y[N], top = Math.max(...y.map((v) => Math.abs(v - f))); let e = N; while (e > 0 && Math.abs(y[e] - f) < 0.005 * top) e--; if (e < N * 0.45 && e > 0) { span *= Math.max(e / N, 0.004) * 1.8; y = go(span); }
      // (where it ends, exactly, if it has a place to come to rest at)
      const rest = p.every((z) => Math.hypot(...z) > 1e-7) && n ? smallSolve(s.A.map((q) => q.slice()), [s.B.map((v) => -v)]) : null, g = rest ? rest[0].reduce((q, v, j) => q + v * s.C[j], s.D) : y[N], m = Math.sign(g) || 1; t = (i) => (i * span) / N; const cross = (q) => { for (let i = 1; i <= N; i++) if (m * y[i] >= m * g * q) { const d = y[i] - y[i - 1]; return t(i - 1 + (d ? (g * q - y[i - 1]) / d : 0)); } return null; };
      let st = N; while (st > 0 && Math.abs(y[st] - g) <= 0.02 * Math.abs(g)) st--;
      const settled = p.every((z) => z[0] < -1e-9 * Math.hypot(...z) || Math.hypot(...z) < 1e-9) && Math.abs(y[N] - y[Math.round(N * 0.97)]) < 0.02 * Math.max(Math.abs(g), 1e-12);
      if (settled && Math.abs(g) > 1e-9) Object.assign(res, { final: g, rise: cross(0.9) - cross(0.1), settle: st < N ? t(st + 1) : null, over: Math.max(0, Math.max(...y.map((v) => m * v)) / Math.abs(g) - 1) });
    }
    return Object.assign(res, { xs: y.map((_, i) => (i * span) / N), y });
  },
};

/* ---------- its window (js/analysis.js, AnalysisPanel) ---------- */
/* ---------- the Bode plot as it is drawn by hand ----------
   Straight lines instead of curves. Of the gain: the slope changes by 20 dB a decade at every pole (down) and zero (up), by 40 at a pair of complex ones.
   The curve is 3 dB off at a single one's corner; at a pair's by as much as its damping makes it. Of the phase: 90° for each, along a line from a tenth
   of the corner frequency to ten times it; a pair's 180° the sooner, the less it is damped (10 to the power of ±ζ). They come from the poles and zeros of the
   circuit (Control); what the lines start from is taken from the curves themselves, and with it they are checked. */
const BodeLines = {
  /** s: { M, N, b, c, d } (Control.reduce); mag, ph: the curves at the angular frequencies w; rough: with delays, which the lines leave out. → { mag(w), ph(w), corners, slopes(a, b), delays } or null. */
  make(s, w, mag, ph, rough) {
    const size = (z) => Math.hypot(...z), w1 = w[w.length - 1], P = Control.modes(s.M, s.N, w1), Z = Control.modes(s.M, s.N, w1, s), at = (y, v) => Sweep.between(w, y, v);
    if (!P || !Z) return null;
    // (a pole and a zero on the same spot: neither is seen)
    for (let i = Z.length - 1; i >= 0; i--) { let k = -1, d = 0.0005 * size(Z[i]) + w[0] * 1e-6; P.forEach((p, j) => { const e = Math.hypot(p[0] - Z[i][0], p[1] - Z[i][1]); if (e <= d) { d = e; k = j; } }); if (k >= 0) { P.splice(k, 1); Z.splice(i, 1); } }
    let n0 = 0; const F = [];
    for (const [list, up] of [[P, -1], [Z, 1]]) for (const z of list) {
      const wc = size(z), side = z[0] > 0 ? -1 : 1; if (wc < w[0] * 1e-5) { n0 += up; continue; }
      if (Math.abs(z[1]) < 0.02 * wc) F.push({ w: wc, up, n: 1, side }); else if (z[1] > 0) F.push({ w: wc, up, n: 2, side, zeta: Math.abs(z[0]) / wc });
    }
    F.sort((a, b) => a.w - b.w);
    // (with no damping, which side of the axis it is on is only rounding: the curve says which way it turns)
    for (const f of F) if (f.zeta < 1e-3 && f.w > w[0] && f.w < w[w.length - 1]) { const d = at(ph, f.w * 1.01) - at(ph, f.w / 1.01); if (Math.abs(d) > 90) f.side = Math.sign(d) * f.up; }
    const D = 180 / Math.PI, db = (f, v) => { const x = v / f.w; return f.up * 10 * Math.log10(f.n === 1 ? 1 + x * x : (1 - x * x) ** 2 + (2 * f.zeta * x) ** 2); }, turn = (f, v) => { const x = v / f.w; return f.up * f.side * D * (f.n === 1 ? Math.atan(x) : Math.atan2(2 * f.zeta * x, 1 - x * x)); };
    const top = Math.max(...mag.filter(Number.isFinite)), off = [];
    w.forEach((v, i) => { if (mag[i] > top - 100) off.push(mag[i] - F.reduce((q, f) => q + db(f, v), n0 * 20 * Math.log10(v))); });
    const seen = off.slice(0, rough ? Math.max(1, off.length >> 2) : undefined).filter(Number.isFinite).sort((a, b) => a - b), K = seen[seen.length >> 1];
    if (!Number.isFinite(K) || (!rough && seen[Math.floor(seen.length * 0.97)] - seen[Math.floor(seen.length * 0.03)] > 0.3)) return null;
    const i0 = ph.findIndex(Number.isFinite), base = 180 * Math.round((ph[i0] - n0 * 90 - F.reduce((q, f) => q + turn(f, w[i0]), 0)) / 180), wide = (f) => (f.n === 1 ? 1 : clamp(f.zeta, 0.002, 1));
    const gain = (v) => F.reduce((q, f) => q + (v > f.w ? f.up * f.n * 20 * Math.log10(v / f.w) : 0), K + n0 * 20 * Math.log10(v)), phase = (v) => F.reduce((q, f) => q + f.up * f.side * 90 * f.n * clamp((Math.log10(v / f.w) / wide(f) + 1) / 2, 0, 1), base + n0 * 90);
    const corners = [];
    for (const f of F) { if (f.w < w[0] || f.w > w[w.length - 1]) continue; const l = corners[corners.length - 1]; if (l && l.up === f.up && l.n === f.n && f.w < l.w * 1.02) { l.count++; continue; } corners.push({ w: f.w, up: f.up, n: f.n, zeta: f.zeta, count: 1 }); }
    for (const c of corners) c.off = at(mag, c.w) - gain(c.w);
    const inside = (L) => [w[0], ...L.filter((v) => v > w[0] && v < w[w.length - 1]).sort((a, b) => a - b), w[w.length - 1]];
    return { gain, phase, corners, bends: inside(F.map((f) => f.w)), turns: inside(F.flatMap((f) => [f.w / 10 ** wide(f), f.w * 10 ** wide(f)])), delays: !!rough };
  },
  /** For plotXY: the lines, with the curves faint behind them. per: how many rad/s one unit of the plot's frequency is. */
  series(list, key, per) { return list.flatMap((s) => (s.lines ? [{ ...s, y: s[key], faint: true, more: (x) => `${WB.l10n ? WB.l10n.t('Straight lines') : 'Straight lines'}: ${s.lines.gain(x * per).toFixed(2)} dB, ${s.lines.phase(x * per).toFixed(1)}°` }, { color: s.color, quiet: true, x: s.lines[key === 'mag' ? 'bends' : 'turns'].map((w) => w / per), y: s.lines[key === 'mag' ? 'bends' : 'turns'].map(s.lines[key === 'mag' ? 'gain' : 'phase']) }] : [{ ...s, y: s[key] }])); },
  /** What is written on the plot of the gain: how steep each line is, and at each corner how far the curve is from it. */
  marks(list, key, per, ink) {
    return (ctx, X, Y, R) => {
      const taken = [], write = (t, x, y, color) => { const w = ctx.measureText(t).width + 4, r = [x - w / 2, y - 7, x + w / 2, y + 7]; if (r[0] < R.x || r[2] > R.x + R.w || r[1] < R.y || r[3] > R.y + R.h || taken.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])) return false; taken.push(r); ctx.fillStyle = color; ctx.fillText(t, x, y); return true; };
      ctx.font = `600 10.5px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const L = list.filter((s) => s.lines), gain = key === 'mag';
      for (const s of L) for (const c of s.lines.corners) {
        const x = X(c.w / per), y = Y(gain ? s.lines.gain(c.w) : s.lines.phase(c.w));
        if (gain && Number.isFinite(c.off) && Math.abs(c.off) > 0.05) { const e = clamp(Y(s.lines.gain(c.w) + c.off), R.y, R.y + R.h); ctx.strokeStyle = ink; ctx.lineWidth = 1.2; ctx.setLineDash([3, 2]); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, e); ctx.stroke(); ctx.setLineDash([]); }
        ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(x, y, 3.2, 0, 7); ctx.fill();
      }
      if (!gain) return;
      for (const s of L) for (const c of s.lines.corners) if (Number.isFinite(c.off) && Math.abs(c.off) > 0.05 && !s.lines.corners.some((q) => q !== c && Math.abs(X(q.w / per) - X(c.w / per)) < 32)) { const x = X(c.w / per), e = Y(s.lines.gain(c.w) + c.off), t = this.dB(c.off), d = c.off < 0 ? 1 : -1, up = s.lines.gain(c.w * 1.5) + s.lines.gain(c.w) > s.lines.gain(c.w / 1.5) + s.lines.gain(c.w) + 0.1 ? d : -d; for (const [dx, dy] of [[28 * up, 12 * d], [36 * up, 26 * d], [-28 * up, 14 * d], [-34 * up, -14 * d]]) if (write(t, x + dx, clamp(e, R.y, R.y + R.h) + dy, ink)) break; }
      for (const s of L) s.lines.bends.forEach((b, i, all) => { if (!i) return; const a = all[i - 1], x0 = X(a / per), x1 = X(b / per); if (x1 - x0 < 46) return; const m = Math.sqrt(a * b), n = Math.round((s.lines.gain(b) - s.lines.gain(a)) / Math.log10(b / a)), side = -Math.sign(n); for (const [dx, dy] of [[34 * side, -12], [40 * side, -22], [-38 * side, 16]]) if (write(`${this.sign(n)} dB/dec`, (x0 + x1) / 2 + dx, Y(s.lines.gain(m)) + dy, s.color)) break; });
    };
  },
  sign: (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n), dB: (v) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)} dB`,
  /** The corners in a table under the plot. say(w): a frequency as text. */
  table(pn, out, list, say) {
    if (list.some((s) => !s.lines)) pn.note(out, 'The straight lines can’t be worked out here: not everything in it is made of poles and zeros.');
    const some = list.filter((s) => s.lines); if (!some.length) return;
    for (const s of some) {
      const g = pn.group(out, 'Straight lines'); if (list.length > 1) pn.note(g, s.label);
      for (const c of s.lines.corners) { const slope = `${this.sign(20 * c.up * c.n * c.count)} dB/dec`, name = c.up < 0 ? (c.n === 1 ? 'Single pole' : 'Pair of poles') : c.n === 1 ? 'Single zero' : 'Pair of zeros'; pn.row(g, name, Object.assign(document.createElement('b'), { className: 'an-val', textContent: `${c.count > 1 ? `${c.count} × ` : ''}${say(c.w)}${c.n > 1 ? `, ζ ${fmtNum(c.zeta, 3)}` : ''}   ${slope}${Number.isFinite(c.off) ? `   Δ ${this.dB(c.off)}` : ''}` })); }
      if (!s.lines.corners.length) pn.note(g, 'No pole or zero has its corner in this range.');
    }
    pn.note(out, 'Δ: how far the real curve is from the lines at the corner. Of a single pole or zero it is 3 dB, if no other is near; of a pair it depends on the damping. The phase turns by 90° for each, from a tenth of its frequency to ten times it.');
    if (some.some((s) => s.lines.delays)) pn.note(out, 'Delays and samplers are left out of the straight lines.');
  },
};

ANALYSES.push({ v: 'ctl', label: 'Loop analysis', sub: 'Step response, margins, Nyquist, root locus' });
ANALYSIS_ICONS.ctl = '<svg viewBox="0 0 24 24"><circle cx="7" cy="9" r="3"/><path d="M10 9h4M14 5.500h6v7h-6zM20 9h1.500M17 12.500V18H7v-6M2 9h2"/></svg>'.replace(/\.500/g, '.5');
const CTL_VIEWS = [{ v: 'step', label: 'Step response' }, { v: 'bode', label: 'Bode' }, { v: 'nyq', label: 'Nyquist' }, { v: 'loc', label: 'Root locus' }, { v: 'pz', label: 'Poles' }];
const ControlPanel = {
  /** What the window looks at: remembered with the circuit's analysis settings; what is not there (any more) is chosen anew. */
  pick(app, cfg) {
    const cuts = Control.cuts(app), ins = Control.inputs(app), outs = Control.outputs(app), has = (L, id) => L.some((q) => q.id === id);
    const cut = has(cuts, cfg.ctlCut) ? cfg.ctlCut : (cuts.find((q) => q.type === 'sigpid') || cuts.find((q) => this.looped(app, q.id)) || cuts[0])?.id;
    const seen = app.scope.traces.map((t) => outs.find((o) => o.el === t.id)).filter(Boolean), src = has(ins, cfg.ctlIn) ? cfg.ctlIn : (ins.find((q) => q.type === 'sigstep') || ins[0])?.id;
    return { cuts, ins, outs, cut, src, out: has(outs, cfg.ctlOut) ? cfg.ctlOut : (seen[seen.length - 1] || outs[outs.length - 1])?.id };
  },
  /** Does this block's output come back to its input? */
  looped(app, id) {
    const net = app.net, from = net.elements.find((e) => e.id === id); if (!from) return false;
    const ends = (e) => (e.type === 'opamp' ? [2] : e.def.sigOut ? [...e.def.sigOut(e.c), ...(e.def.mixed ? [0, 1, 2].filter((k) => k < e.n.length) : [])] : e.n.map((_, k) => k)), by = new Map();
    for (const e of net.elements) e.n.forEach((q) => { if (q > 0) { if (!by.has(q)) by.set(q, new Set()); by.get(q).add(e); } });
    const seen = new Set(), todo = ends(from).map((k) => from.n[k]); while (todo.length) { const q = todo.pop(); if (!(q > 0) || seen.has(q)) continue; seen.add(q); for (const e of by.get(q) || []) { if (e === from) { if (e.n.some((x, k) => x === q && !ends(e).includes(k))) return true; continue; } if (e.def.sig && !e.def.mixed && ends(e).every((k) => e.n[k] === q)) continue; for (const k of ends(e)) todo.push(e.n[k]); } }
    return false;
  },
  controls(pn, g) {
    const app = pn.app, p = this.pick(app, pn.cfg), v = pn.cfg.ctlView || 'step';
    pn.row(g, 'Show', pn.dd(CTL_VIEWS, v, (x) => pn.setCfg('ctlView', x)));
    if (v === 'step') {
      if (p.ins.length) pn.row(g, 'Step at', pn.dd(p.ins.map((q) => ({ v: q.id, label: q.label })), p.src, (x) => pn.setCfg('ctlIn', x)));
      if (p.outs.length) pn.row(g, 'Output', pn.dd(p.outs.map((q) => ({ v: q.id, label: q.label })), p.out, (x) => pn.setCfg('ctlOut', x)));
      pn.note(g, 'The source jumps by 1, from rest. The circuit is taken as linear around its operating point, so limits don’t show here: run it to see those.');
    } else {
      if (p.cuts.length) pn.row(g, 'Loop cut after', pn.dd(p.cuts.map((q) => ({ v: q.id, label: q.label })), p.cut, (x) => pn.setCfg('ctlCut', x)));
      if (v === 'bode') pn.row(g, 'Straight-line approximation', pn.toggle(!!pn.cfg.bodeLines, 'Straight-line approximation', (on) => pn.setCfg('bodeLines', on)));
      pn.note(g, { bode: 'The loop’s gain and phase, all the way round. The margins say how much more gain, or lag, it would take before it swings by itself.', nyq: 'The same as one curve. The closed loop is stable when the curve doesn’t go round the point −1 (if the open loop is stable).', loc: 'Where the poles go as the gain in the loop grows from 0. Dots: the circuit as it is. Left of the axis is stable.', pz: 'The poles of the closed loop: how it moves by itself. The further left, the sooner it dies away; the higher up, the faster it swings.' }[v]);
    }
  },
  run(pn) {
    const app = pn.app, p = this.pick(app, pn.cfg), v = pn.cfg.ctlView || 'step', t0 = performance.now(); pn.net = app.net; let r;
    try {
      if (!p.cuts.length && !p.outs.length) r = { error: 'There is no loop to look at yet: build one from the blocks under Signals, or open an example of one.' };
      else if (v === 'step') { if (!p.src) r = { error: 'There is no source to step: put down a Step, a Constant or a voltage source.' }; else r = Control.response(app, p.src, p.out) || { error: 'This can’t be worked out here.' }; }
      else { r = Control.loop(app, p.cut, v === 'bode' && !!pn.cfg.bodeLines); if (!r.error && v !== 'pz' && (!r.L || r.none)) r = { error: 'Nothing comes back to this block: it isn’t in a loop. Choose another one.' }; if (v === 'loc' && r.back) r.locus = Control.locus(r.back); }
    } catch (e) { console.error(e); r = { error: `The analysis failed: ${e.message || e}` }; }
    r.mode = 'ctl'; r.view = v; r.ms = performance.now() - t0; r.label = p.outs.find((q) => q.id === p.out)?.label || ''; pn.result = r; if (pn.out) pn.showResult();
  },
  figures(r) {
    const hz = (w) => `${fmtNum(w, 3)} rad/s`, F = [];
    if (r.view === 'step') {
      if (r.grows) F.push(['Stable', 'no: it grows without end']); else if (r.final === undefined) F.push(['Stable', 'it doesn’t come to rest']);
      else F.push(['Ends at', fmtNum(r.final)], ['Rise time (10 to 90 %)', r.rise > 0 ? fmtSI(r.rise, 's') : '—'], ['Overshoot', `${fmtNum(r.over * 100, 3)} %`], ['Settled within 2 % after', r.settle ? fmtSI(r.settle, 's') : '—']); return F;
    }
    const worst = r.poles.filter((z) => Math.hypot(...z) > 1e-7)[0], ok = !worst || worst[0] < -1e-9 * Math.hypot(...worst); F.push(['Closed loop', ok ? 'stable' : 'unstable']);
    if (r.view === 'bode' || r.view === 'nyq') F.push(['Gain margin', r.gm ? `${fmtNum(r.gm.v, 3)} dB at ${hz(r.gm.w)}` : 'without end'], ['Phase margin', r.pm ? `${fmtNum(r.pm.v, 3)}° at ${hz(r.pm.w)}` : 'without end']);
    return F;
  },
  cplx: (z) => (Math.abs(z[1]) < 1e-9 * Math.hypot(...z) || !z[1] ? fmtNum(z[0], 4) : `${fmtNum(z[0], 4)} ± ${fmtNum(Math.abs(z[1]), 4)}j`),
  show(pn, out) {
    const r = pn.result, F = this.figures(r);
    pn.cv = pn.screen(out, r.view === 'bode' ? 440 : 400); pn.hoverAt = null; pn.hoverXY = null;
    pn.cv.addEventListener('pointermove', (e) => { const b = pn.cv.getBoundingClientRect(); pn.hoverAt = (e.clientX - b.left) / b.width; pn.hoverXY = [e.clientX - b.left, e.clientY - b.top]; pn.plotDirty = true; });
    pn.cv.addEventListener('pointerleave', () => { pn.hoverAt = pn.hoverXY = null; pn.plotDirty = true; });
    const g = pn.group(out); for (const [k, v] of F) pn.row(g, k, Object.assign(document.createElement('b'), { className: 'an-val', textContent: v }));
    if (r.view === 'pz' || r.view === 'loc') {
      const h = pn.group(out, 'Poles of the closed loop'); const L = (r.poles || []).filter((z) => z[1] >= -1e-9 * Math.hypot(...z));
      for (const z of L.slice(0, 24)) { const w = Math.hypot(...z); pn.row(h, this.cplx(z), Object.assign(document.createElement('b'), { className: 'an-val', textContent: w < 1e-7 ? 'an integrator' : z[1] ? `ω ${fmtNum(w, 3)} rad/s, ζ ${fmtNum(-z[0] / w, 3)}` : z[0] < 0 ? `time constant ${fmtSI(-1 / z[0], 's')}` : 'grows' })); }
    }
    if (r.view === 'bode' && r.lines !== undefined) BodeLines.table(pn, out, [{ label: 'Loop', lines: r.lines }], (w) => `${fmtNum(w, 4)} rad/s`);
    if (r.coarse && (r.view === 'bode' || r.view === 'nyq')) pn.note(out, 'In places the loop’s curve changes faster than could be followed: the margins may not be exact.');
    if (r.rough) pn.note(out, 'Delays and samplers are taken roughly for the poles and the step response (exactly for Bode and Nyquist).');
    pn.plotDirty = true;
  },
  draw(pn) {
    const r = pn.result, f = pn.fit(pn.cv); if (!f || !r || r.error) return; const { ctx, W, H } = f, ink = pn.css('--ink-2'), grid = pn.css('--scope-grid'), col = PALETTE[1], tip = pn.css('--tip'), tipInk = pn.css('--tip-ink'); ctx.font = `500 10.5px ${FONT}`;
    const o = { grid, ink, hover: pn.hoverAt, tip, tipInk };
    if (r.view === 'step') { plotXY(ctx, { x: 58, y: 8, w: W - 76, h: H - 30 }, { ...o, xs: r.xs, xUnit: 's', left: [{ label: r.label, color: col, y: r.y }], leftUnit: '' }); return; }
    if (r.view === 'bode') {
      const top = { x: 58, y: 8, w: W - 76, h: (H - 46) * 0.55 }, bot = { x: 58, y: 26 + (H - 46) * 0.55, w: W - 76, h: (H - 46) * 0.45 }, xs = r.w, S = [{ label: 'Loop', color: col, mag: r.mag, ph: r.ph, lines: r.lines }], over = (k) => r.lines && BodeLines.marks(S, k, 1, ink);
      plotXY(ctx, top, { ...o, xs, log: true, xUnit: 'rad/s', left: BodeLines.series(S, 'mag', 1), over: over('mag'), leftUnit: 'dB', noXLabels: true, dbAxis: true }); plotXY(ctx, bot, { ...o, xs, log: true, xUnit: 'rad/s', left: BodeLines.series(S, 'ph', 1), over: over('ph'), leftUnit: '°', phaseAxis: true, quietTip: true });
      const x0 = Math.log10(xs[0]), x1 = Math.log10(xs[xs.length - 1]), X = (w) => top.x + ((Math.log10(w) - x0) / (x1 - x0)) * top.w; ctx.save(); ctx.setLineDash([4, 4]); ctx.lineWidth = 1.3;
      for (const [m, c] of [[r.pm, PALETTE[2]], [r.gm, PALETTE[0]]]) if (m) { ctx.strokeStyle = m.v > 0 ? c : PALETTE[3]; ctx.beginPath(); ctx.moveTo(X(m.w), top.y); ctx.lineTo(X(m.w), bot.y + bot.h); ctx.stroke(); } ctx.restore(); return;
    }
    if (r.view === 'nyq') this.nyquist(ctx, W, H, r, { ink, grid, col, tip, tipInk, at: pn.hoverXY }); else this.plane(ctx, W, H, r, { ink, grid, col, tip, tipInk, at: pn.hoverXY });
  },
  /** A frame with equal scales both ways round a middle: { X, Y, k }, with its grid drawn. */
  frame(ctx, W, H, cx, cy, hw, hh, o, equal = true) {
    const R = { x: 52, y: 8, w: W - 66, h: H - 32 }; let kx = R.w / 2 / hw, ky = R.h / 2 / hh; if (equal) kx = ky = Math.min(kx, ky); const X = (v) => R.x + R.w / 2 + (v - cx) * kx, Y = (v) => R.y + R.h / 2 - (v - cy) * ky;
    ctx.save(); ctx.strokeStyle = o.grid; ctx.fillStyle = o.ink; ctx.lineWidth = 1; ctx.beginPath(); const sx = niceStep(R.w / kx / 7), sy = niceStep(R.h / ky / 6), lx = cx - R.w / 2 / kx, ly = cy - R.h / 2 / ky;
    ctx.textAlign = 'center'; ctx.textBaseline = 'top'; for (let v = Math.ceil(lx / sx) * sx; v <= cx + R.w / 2 / kx; v += sx) { const p = Math.round(X(v)) + 0.5; ctx.moveTo(p, R.y); ctx.lineTo(p, R.y + R.h); ctx.fillText(fmtNum(Math.abs(v) < sx * 1e-6 ? 0 : v, 3), p, R.y + R.h + 4); }
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; for (let v = Math.ceil(ly / sy) * sy; v <= cy + R.h / 2 / ky; v += sy) { const p = Math.round(Y(v)) + 0.5; ctx.moveTo(R.x, p); ctx.lineTo(R.x + R.w, p); ctx.fillText(fmtNum(Math.abs(v) < sy * 1e-6 ? 0 : v, 3), R.x - 6, p); } ctx.stroke();
    ctx.strokeStyle = o.ink; ctx.globalAlpha = 0.6; ctx.beginPath(); if (X(0) >= R.x && X(0) <= R.x + R.w) { ctx.moveTo(X(0), R.y); ctx.lineTo(X(0), R.y + R.h); } if (Y(0) >= R.y && Y(0) <= R.y + R.h) { ctx.moveTo(R.x, Y(0)); ctx.lineTo(R.x + R.w, Y(0)); } ctx.stroke(); ctx.restore();
    ctx.beginPath(); ctx.rect(R.x, R.y, R.w, R.h); ctx.clip(); return { X, Y, R };
  },
  label(ctx, W, lines, x, y, o) { ctx.font = `500 11px ${FONT}`; const w = Math.max(...lines.map((t) => ctx.measureText(t).width)) + 14, tx = x + w + 14 > W ? x - w - 10 : x + 10; ctx.fillStyle = o.tip; ctx.beginPath(); ctx.roundRect(tx, Math.max(6, y - 10), w, lines.length * 15 + 8, 7); ctx.fill(); ctx.fillStyle = o.tipInk; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; lines.forEach((t, i) => ctx.fillText(t, tx + 7, Math.max(6, y - 10) + 5 + i * 15)); },
  nyquist(ctx, W, H, r, o) {
    // Near the middle and −1 is what matters: a loop with an integrator goes off to infinity.
    const pts = r.L.filter((z) => Math.hypot(...z) < 4), xs = [...pts.map((z) => z[0]), -1.4, 0.4], ys = pts.map((z) => Math.abs(z[1])), x0 = Math.min(...xs), x1 = Math.max(...xs), hh = Math.max(1.1, ...ys) * 1.1; ctx.save();
    const { X, Y } = this.frame(ctx, W, H, (x0 + x1) / 2, 0, ((x1 - x0) / 2) * 1.1, hh, o);
    ctx.strokeStyle = o.ink; ctx.globalAlpha = 0.6; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.arc(X(0), Y(0), X(1) - X(0), 0, 7); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    for (const m of [1, -1]) { ctx.strokeStyle = o.col; ctx.globalAlpha = m > 0 ? 1 : 0.4; ctx.lineWidth = 2; ctx.beginPath(); r.L.forEach((z, i) => { const a = clamp(X(z[0]), -4000, 4000), b = clamp(Y(m * z[1]), -4000, 4000); if (i) ctx.lineTo(a, b); else ctx.moveTo(a, b); }); ctx.stroke(); }
    ctx.globalAlpha = 1; ctx.strokeStyle = PALETTE[3]; ctx.lineWidth = 2.5; ctx.beginPath(); for (const [a, b] of [[-5, -5], [-5, 5]]) { ctx.moveTo(X(-1) + a, Y(0) + b); ctx.lineTo(X(-1) - a, Y(0) - b); } ctx.stroke();
    const i = Math.round(r.L.length * 0.5); void i; ctx.restore(); if (!o.at) return; let k = 0, d = Infinity; r.L.forEach((z, j) => { const e = Math.hypot(X(z[0]) - o.at[0], Y(z[1]) - o.at[1]); if (e < d) { d = e; k = j; } });
    if (d < 40) { const z = r.L[k]; ctx.fillStyle = o.col; ctx.beginPath(); ctx.arc(X(z[0]), Y(z[1]), 4, 0, 7); ctx.fill(); this.label(ctx, W, [`${fmtNum(r.w[k], 3)} rad/s`, `${fmtNum(r.mag[k], 3)} dB, ${fmtNum(r.ph[k], 4)}°`], X(z[0]), Y(z[1]), o); }
  },
  /** The plane the poles live in: the root locus, or the poles and zeros alone. */
  plane(ctx, W, H, r, o) {
    const loc = r.view === 'loc', now = r.poles.filter((z) => Math.hypot(...z) < 1e12), marks = [...now, ...(loc ? [...r.open, ...r.zeros] : [])], size = marks.map((z) => Math.hypot(...z)).filter((v) => v > 1e-9).sort((a, b) => a - b), mid = size[Math.floor(size.length / 2)] || 1, near = size.filter((v) => v < mid * 30), far = (near[near.length - 1] || 1) * 1.35;
    const xs = marks.filter((z) => Math.hypot(...z) <= far).map((z) => z[0]), x0 = Math.min(-far * 0.15, ...xs) - far * 0.15, x1 = Math.max(far * 0.12, ...xs) + far * 0.18, hh = Math.max(far * 0.35, ...marks.filter((z) => Math.hypot(...z) <= far).map((z) => Math.abs(z[1]) * 1.25)); ctx.save();
    const { X, Y, R } = this.frame(ctx, W, H, (x0 + x1) / 2, 0, (x1 - x0) / 2, loc ? hh * 1.3 : hh, o); ctx.fillStyle = 'rgba(255,55,95,0.07)'; ctx.fillRect(X(0), R.y, 1e4, R.h);
    if (loc) for (let b = 0; b < r.back.A.length; b++) { ctx.strokeStyle = PALETTE[b % PALETTE.length]; ctx.lineWidth = 1.8; ctx.beginPath(); r.locus.forEach((q, i) => { const z = q.z[b]; if (!z) return; const p = [clamp(X(z[0]), -4000, 5000), clamp(Y(z[1]), -4000, 5000)]; if (i) ctx.lineTo(...p); else ctx.moveTo(...p); }); ctx.stroke(); }
    ctx.lineWidth = 2; ctx.strokeStyle = o.ink; if (loc) { for (const z of r.open) { const x = X(z[0]), y = Y(z[1]); ctx.beginPath(); ctx.moveTo(x - 5, y - 5); ctx.lineTo(x + 5, y + 5); ctx.moveTo(x - 5, y + 5); ctx.lineTo(x + 5, y - 5); ctx.stroke(); } for (const z of r.zeros) { ctx.beginPath(); ctx.arc(X(z[0]), Y(z[1]), 5, 0, 7); ctx.stroke(); } }
    for (const z of now) { const x = X(z[0]), y = Y(z[1]); if (loc) { ctx.fillStyle = PALETTE[1]; ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 7); ctx.fill(); } else { ctx.strokeStyle = z[0] < 0 ? PALETTE[1] : PALETTE[3]; ctx.beginPath(); ctx.moveTo(x - 6, y - 6); ctx.lineTo(x + 6, y + 6); ctx.moveTo(x - 6, y + 6); ctx.lineTo(x + 6, y - 6); ctx.stroke(); } }
    ctx.restore(); if (!o.at) return; let best = null, d = 26; const take = (z, K) => { const e = Math.hypot(X(z[0]) - o.at[0], Y(z[1]) - o.at[1]); if (e < d) { d = e; best = { z, K }; } }; for (const z of now) take(z, loc ? 1 : null); if (loc) for (const q of r.locus) for (const z of q.z) take(z, q.K);
    if (best) { const { z, K } = best, w = Math.hypot(...z); ctx.fillStyle = PALETTE[1]; ctx.beginPath(); ctx.arc(X(z[0]), Y(z[1]), 4, 0, 7); ctx.fill(); this.label(ctx, W, [...(K !== null ? [`gain × ${fmtNum(K, 3)}`] : []), this.cplx(z), ...(w > 1e-9 ? [`ω ${fmtNum(w, 3)} rad/s, ζ ${fmtNum(-z[0] / w, 3)}`] : [])], X(z[0]), Y(z[1]), o); }
  },
  csv(r) {
    if (r.view === 'step') return [['Time (s)', r.label], ...r.xs.map((x, i) => [x, r.y[i]])]; if (r.view === 'bode' || r.view === 'nyq') return [['rad/s', 'dB', '°', 'Re', 'Im'], ...r.w.map((w, i) => [w, r.mag[i], r.ph[i], ...r.L[i]])];
    if (r.view === 'loc') return [['Gain', ...r.locus[0].z.flatMap((_, i) => [`Re ${i + 1}`, `Im ${i + 1}`])], ...r.locus.map((q) => [q.K, ...q.z.flat()])]; return [['Re', 'Im'], ...r.poles];
  },
  update() {},
};
