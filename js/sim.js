'use strict';
// Netlist extraction + Modified Nodal Analysis transient simulator
// (Newton-Raphson for non-linear parts, trapezoidal / backward-Euler integration).


const GMIN = 1e-9;

/* ------------------------------------------------------------------ */
/* Netlist                                                             */
/* ------------------------------------------------------------------ */

/*
 * The netlist of a circuit and every sheet inside it, flattened into one (hierarchical sheets are
 * simulated, not just drawn). Each sheet has its own points: their keys and the ids of its parts
 * carry the sheet's path ("<block id>/"), so the same coordinates on two sheets are different
 * places. A block's pin joins the sheet pin of the same id inside it. Net labels connect on their
 * own sheet; grounds connect everywhere. A part may also expand into parts of its own (a custom
 * part's netlist): those have internal points, never drawn.
 */
function buildNetlist(root) {
  const pts = new Map();
  const list = [];
  const P = (scope, x, y, key, internal) => {
    const k = scope + (key ?? (x + ',' + y));
    let p = pts.get(k);
    if (!p) { p = { k, x, y, i: list.length, deg: 0, term: 0, node: 0, scope, internal: !!internal }; pts.set(k, p); list.push(p); }
    return p;
  };
  const elements = [], edges = [], links = [], groundPts = [];

  function walk(circ, scope) {
    const labels = new Map();
    for (const c of circ.components) {
      const def = TYPES[c.type];
      if (!def) continue;
      const tp = termPos(c).map(([x, y]) => { const p = P(scope, x, y); p.deg++; p.term++; return p; });
      const el = { id: scope + c.id, type: c.type, def, c, pts: tp, n: [], ti: null, scope };
      elements.push(el);
      if (c.type === 'ground') groundPts.push(tp[0]);
      if (c.type === 'netlabel') {
        const name = String(c.props.name || '').trim();
        if (name) { if (labels.has(name)) links.push([labels.get(name), tp[0].i]); else labels.set(name, tp[0].i); }
      }
      if (def.hasSheet && c.sheet) {
        const inner = scope + c.id + '/', from = elements.length;
        walk(c.sheet, inner);
        const pins = c.sheet.pins || [];
        for (let k = 0; k < pins.length && k < tp.length; k++) {
          for (let q = from; q < elements.length; q++) {
            const e = elements[q];
            if (e.scope === inner && e.type === 'sheetpin' && e.c.props.pin === pins[k].id) { links.push([tp[k].i, e.pts[0].i]); break; }
          }
        }
      }
      if (def.expand) {
        const base = el.id + '#';
        def.expand(c, el, {
          /** a node by name: a pin of the part, '0' (ground) or an internal node of its own */
          node(name) {
            name = String(name);
            if (name === '0') { const g = P('', 0, 0, '#gnd', true); groundPts.push(g); return g; }
            const k = def.pinIndex ? def.pinIndex(c, name) : -1;
            if (k >= 0) return tp[k];
            return P(base, 0, 0, name, true);
          },
          add(type, props, nodes, id) {
            const d = TYPES[type];
            if (!d) return null;
            const sub = { id: base + id, type, def: d, c: { id: base + id, type, x: 0, y: 0, rot: 0, props: { ...defaultProps(type), ...props } }, pts: nodes, n: [], ti: null, scope, internal: true };
            elements.push(sub);
            return sub;
          },
        });
      }
    }
    for (const w of circ.wires) { P(scope, w.x1, w.y1).deg++; P(scope, w.x2, w.y2).deg++; }
    // Split wires at every point of this sheet that lies on them (T-junctions).
    const local = list.filter((p) => p.scope === scope && !p.internal);
    for (const w of circ.wires) {
      const dx = w.x2 - w.x1, dy = w.y2 - w.y1, L2 = dx * dx + dy * dy;
      if (L2 === 0) continue;
      const a = P(scope, w.x1, w.y1), b = P(scope, w.x2, w.y2);
      const on = [[0, a], [1, b]];
      const minx = Math.min(w.x1, w.x2), maxx = Math.max(w.x1, w.x2);
      const miny = Math.min(w.y1, w.y2), maxy = Math.max(w.y1, w.y2);
      for (const p of local) {
        if (p === a || p === b || p.x < minx || p.x > maxx || p.y < miny || p.y > maxy) continue;
        const px = p.x - w.x1, py = p.y - w.y1;
        if (px * dy - py * dx !== 0) continue;
        const t = (px * dx + py * dy) / L2;
        if (t > 0 && t < 1) { on.push([t, p]); p.deg += 2; }
      }
      on.sort((u, v) => u[0] - v[0]);
      for (let i = 0; i + 1 < on.length; i++) edges.push({ w, a: on[i][1], b: on[i + 1][1], I: 0, phase: 0, scope });
    }
  }
  walk(root, '');

  // Union-find.
  const parent = list.map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
  for (const e of edges) union(e.a.i, e.b.i);
  for (const [a, b] of links) union(a, b);

  // Reference node.
  const groundRoots = new Set(groundPts.map((p) => find(p.i)));
  let autoGround = false;
  if (groundRoots.size === 0) {
    const src = elements.find((e) => e.def.autoGround !== undefined);
    if (src) { groundRoots.add(find(src.pts[src.def.autoGround].i)); autoGround = true; }
  }

  const nodeOf = new Map();
  let N = 1;
  for (const p of list) {
    const r = find(p.i);
    if (groundRoots.has(r)) { p.node = 0; continue; }
    if (!nodeOf.has(r)) nodeOf.set(r, N++);
    p.node = nodeOf.get(r);
  }
  for (const el of elements) el.n = el.pts.map((p) => p.node);

  // Adjacency for wire-current reconstruction.
  const adj = list.map(() => []);
  for (const e of edges) { adj[e.a.i].push(e); adj[e.b.i].push(e); }

  return { points: pts, list, edges, adj, elements, nodeCount: N, autoGround };
}

/* ------------------------------------------------------------------ */
/* Linear solver (dense LU with partial pivoting, in place)            */
/* ------------------------------------------------------------------ */

function solve(A, b, n) {
  for (let k = 0; k < n; k++) {
    let p = k, max = Math.abs(A[k * n + k]);
    for (let i = k + 1; i < n; i++) {
      const v = Math.abs(A[i * n + k]);
      if (v > max) { max = v; p = i; }
    }
    if (max < 1e-13) return false;
    if (p !== k) {
      for (let j = 0; j < n; j++) { const t = A[k * n + j]; A[k * n + j] = A[p * n + j]; A[p * n + j] = t; }
      const t = b[k]; b[k] = b[p]; b[p] = t;
    }
    const pv = A[k * n + k];
    for (let i = k + 1; i < n; i++) {
      const f = A[i * n + k] / pv;
      if (f === 0) continue;
      A[i * n + k] = 0;
      for (let j = k + 1; j < n; j++) A[i * n + j] -= f * A[k * n + j];
      b[i] -= f * b[k];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let j = i + 1; j < n; j++) s -= A[i * n + j] * b[j];
    b[i] = s / A[i * n + i];
  }
  return true;
}

/* ------------------------------------------------------------------ */
/* Simulator                                                           */
/* ------------------------------------------------------------------ */

class Simulator {
  constructor() {
    this.dt = 5e-6;
    this.trap = true;
    this.t = 0;
    this.states = new Map();
    this.net = null;
    this.size = 0;
    this.error = null;
    this.converged = true;
    this.x = new Float64Array(0);
  }

  setNetlist(net) {
    this.net = net;
    const nodeRows = net.nodeCount - 1;
    let rows = nodeRows;
    const live = new Set();
    let nonlinear = false;
    for (const el of net.elements) {
      live.add(el.id);
      el.vrow = rows;
      const k = typeof el.def.vsrc === 'function' ? el.def.vsrc(el.c) : (el.def.vsrc || 0);
      rows += k;
      if (el.def.nonlinear) nonlinear = true;
      let st = this.states.get(el.id);
      if (!st || st._type !== el.type) {
        st = { _type: el.type };
        this.states.set(el.id, st);
        el.st = st;
        el.def.init?.(el);
      } else el.st = st;
      if (st.ti) el.ti = st.ti;
    }
    for (const id of [...this.states.keys()]) if (!live.has(id)) this.states.delete(id);

    this.nodeRows = nodeRows;
    this.nonlinear = nonlinear;
    if (rows !== this.size) {
      this.size = rows;
      this.A = new Float64Array(rows * rows);
      this.b = new Float64Array(rows);
      this.x = new Float64Array(rows);
    } else this.x.fill(0);
    this.error = null;
    this.buildContext();
  }

  reset() {
    this.t = 0;
    this.states.clear();
    this.error = null;
    if (this.net) {
      for (const el of this.net.elements) el.ti = null;
      this.setNetlist(this.net);
    }
  }

  buildContext() {
    const sim = this;
    const n = this.size, A = this.A, b = this.b;
    const S = {
      x: this.x, t: 0, dt: this.dt, trap: this.trap, iter: 0, limited: false,
      V: (k) => (k > 0 ? S.x[k - 1] : 0),
      I: (row) => S.x[row],
      M(i, j, v) { if (i >= 0 && j >= 0) A[i * n + j] += v; },
      R(i, v) { if (i >= 0) b[i] += v; },
      /** conductance g between nodes a and b */
      G(a, c, g) {
        if (a > 0) A[(a - 1) * n + a - 1] += g;
        if (c > 0) A[(c - 1) * n + c - 1] += g;
        if (a > 0 && c > 0) { A[(a - 1) * n + c - 1] -= g; A[(c - 1) * n + a - 1] -= g; }
      },
      /** current i flowing from node a, through the element, into node c */
      Isrc(a, c, i) {
        if (a > 0) b[a - 1] -= i;
        if (c > 0) b[c - 1] += i;
      },
      /** voltage source V(a) - V(c) = v using extra row `row`; current var flows a -> c through it */
      VS(row, a, c, v) {
        if (a > 0) { A[(a - 1) * n + row] += 1; A[row * n + a - 1] += 1; }
        if (c > 0) { A[(c - 1) * n + row] -= 1; A[row * n + c - 1] -= 1; }
        b[row] += v;
      },
      /** current g*(V(c)-V(d)) flowing from a through element into b */
      VCCS(a, bb, c, d, g) {
        const m = (i, j, v) => { if (i > 0 && j > 0) A[(i - 1) * n + j - 1] += v; };
        m(a, c, g); m(a, d, -g); m(bb, c, -g); m(bb, d, g);
      },
      /** generic linearised multi-terminal: I_k = I0_k + sum_j J[k][j](V_j - V0_j) (current into element) */
      NL(nodes, I0, J, V0) {
        for (let k = 0; k < nodes.length; k++) {
          const nk = nodes[k];
          if (nk <= 0) continue;
          let r = I0[k];
          for (let j = 0; j < nodes.length; j++) {
            const g = J[k][j];
            if (g === 0) continue;
            r -= g * V0[j];
            const nj = nodes[j];
            if (nj > 0) A[(nk - 1) * n + nj - 1] += g;
          }
          b[nk - 1] -= r;
        }
      },
    };
    this.S = S;
  }

  V(node) { return node > 0 ? this.x[node - 1] : 0; }

  /** Advance one timestep. Returns false on a fatal (singular) error. */
  step() {
    const net = this.net;
    if (!net) return true;
    const n = this.size;
    const S = this.S;
    S.dt = this.dt; S.trap = this.trap; S.t = this.t + this.dt;
    if (n === 0) {
      this.t += this.dt;
      for (const el of net.elements) el.def.accept?.(el, S);
      return true;
    }
    const A = this.A, b = this.b, x = this.x;
    const maxIter = this.nonlinear ? 100 : 1;
    let ok = false;
    for (let iter = 0; iter < maxIter; iter++) {
      A.fill(0); b.fill(0);
      for (let i = 0; i < this.nodeRows; i++) A[i * n + i] = GMIN;
      S.limited = false; S.iter = iter; S.x = x;
      for (const el of net.elements) el.def.stamp?.(el, S);
      if (!solve(A, b, n)) {
        this.error = 'The circuit can’t be solved — look for a short circuit across a source, or voltage sources in parallel.';
        return false;
      }
      let conv = true;
      for (let i = 0; i < n; i++) {
        const v = b[i];
        if (!Number.isFinite(v) || Math.abs(v) > 1e12) {
          this.error = 'The solution diverged — the circuit may contain an unrealistic loop (e.g. ideal sources in parallel).';
          return false;
        }
        if (conv && Math.abs(v - x[i]) > 1e-6 + 1e-5 * Math.abs(v)) conv = false;
      }
      x.set(b);
      if (!this.nonlinear || (conv && !S.limited)) { ok = true; break; }
    }
    this.converged = ok;
    this.t += this.dt;
    S.x = x;
    for (const el of net.elements) {
      el.def.accept?.(el, S);
      el.st.ti = el.ti;
    }
    return true;
  }

  /** Reconstruct currents in wire segments from element terminal currents (spanning-tree peeling). */
  wireCurrents() {
    const net = this.net;
    if (!net) return;
    const np = net.list.length;
    const inj = new Float64Array(np);
    for (const el of net.elements) {
      if (!el.ti) continue;
      for (let k = 0; k < el.pts.length; k++) inj[el.pts[k].i] -= el.ti[k] || 0;
    }
    for (const e of net.edges) e.I = 0;
    const seen = new Uint8Array(np);
    const pe = new Array(np);
    const acc = new Float64Array(np);
    for (let r = 0; r < np; r++) {
      if (seen[r] || net.adj[r].length === 0) continue;
      const order = [r];
      seen[r] = 1; pe[r] = null;
      for (let q = 0; q < order.length; q++) {
        const v = order[q];
        for (const e of net.adj[v]) {
          const o = e.a.i === v ? e.b.i : e.a.i;
          if (seen[o]) continue;
          seen[o] = 1; pe[o] = e; order.push(o);
        }
      }
      for (let q = order.length - 1; q > 0; q--) {
        const v = order[q];
        const f = inj[v] + acc[v];
        const e = pe[v];
        // f flows from v toward its parent
        e.I = e.a.i === v ? f : -f;
        const par = e.a.i === v ? e.b.i : e.a.i;
        acc[par] += f;
      }
    }
  }
}
