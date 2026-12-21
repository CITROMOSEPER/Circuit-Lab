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
      if (!TYPES[c.type]) upgradeComp(c);                  // (a part of an old type: js/devices.js)
      const def = TYPES[c.type];
      if (!def) continue;
      const tp = termPos(c).map(([x, y]) => { const p = P(scope, x, y); p.deg++; p.term++; return p; });
      const el = { id: scope + c.id, type: c.type, def, c, pts: tp, n: [], ti: null, scope };
      elements.push(el);
      if (c.type === 'ground') groundPts.push(tp[0]);
      if (c.type === 'netlabel') {
        const name = String(c.props.name || '').trim();
        if (name) {
          // every label of a name joins the first one; the tag lets a width mismatch name them all
          let L = labels.get(name);
          if (!L) { L = { pt: tp[0].i, tag: { kind: 'label', name, els: [] } }; labels.set(name, L); }
          else links.push([L.pt, tp[0].i, L.tag]);
          L.tag.els.push(el);
        }
      }
      if (def.hasSheet && c.sheet) {
        const inner = scope + c.id + '/', from = elements.length;
        walk(c.sheet, inner);
        const pins = c.sheet.pins || [];
        for (let k = 0; k < pins.length && k < tp.length; k++) {
          for (let q = from; q < elements.length; q++) {
            const e = elements[q];
            if (e.scope === inner && e.type === 'sheetpin' && e.c.props.pin === pins[k].id) { links.push([tp[k].i, e.pts[0].i, { kind: 'pin', name: pins[k].name, els: [e], block: el, k }]); break; }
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

  /* Net labels and sheet pins carry whatever width their net has: a net's width is that of the logic
     pins on it, 1 when it reaches any analog part, unknown with neither. Two ends of a label (or of a
     sheet pin, inside and out) join only when their widths agree (an unknown one takes the other's);
     otherwise they stay apart and it is an error, shown on the labels, the pins and their wires. */
  const info = new Map(), widthErrors = [], werrRoots = new Set();
  const note = (r, w, an) => { const i = info.get(r) || { w: 0, an: false }; i.w = Math.max(i.w, w); i.an ||= an; info.set(r, i); };
  for (const el of elements) {
    if (el.type === 'netlabel' || el.type === 'sheetpin' || el.def.hasSheet || el.def.anyWidth) continue;
    const ws = el.def.digital && el.def.widths ? el.def.widths(el.c) : null;
    el.pts.forEach((p, k) => (ws ? note(find(p.i), ws[k], false) : note(find(p.i), 0, true)));
  }
  const widthOf = (r) => { const i = info.get(r); return !i ? 0 : i.w || (i.an ? 1 : 0); };
  /* Where an error is: one place per part involved (its sheet, its id, a point on it). */
  const placeOfEl = (e) => { const [x, y] = termPos(e.c)[0] || [e.c.x, e.c.y]; return { scope: e.scope, id: e.c.id, x, y }; };
  const placeOfRoot = (r) => { const p = list.find((q) => !q.internal && find(q.i) === r); return p ? { scope: p.scope, x: p.x, y: p.y } : null; };
  for (const [r, i] of info) if (i.an && i.w > 1) { werrRoots.add(r); widthErrors.push({ kind: 'mixed', w: i.w, places: [placeOfRoot(r)].filter(Boolean) }); }
  for (const [a, b, tag] of links) {
    const ra = find(a), rb = find(b);
    if (ra === rb) continue;
    const wa = widthOf(ra), wb = widthOf(rb);
    if (tag && wa && wb && wa !== wb) {
      werrRoots.add(ra); werrRoots.add(rb);
      if (!tag.err) { tag.err = { kind: tag.kind, name: tag.name, wa, wb, places: [] }; widthErrors.push(tag.err); }
      tag.err.places = tag.kind === 'pin' ? [placeOfEl(tag.block), ...tag.els.map(placeOfEl)] : tag.els.map(placeOfEl);
      for (const e of tag.els) e.werr = true;
      if (tag.block) (tag.block.werrPins ||= new Set()).add(tag.k);
      continue;
    }
    const ia = info.get(ra), ib = info.get(rb);
    parent[ra] = rb;
    if (ia || ib) info.set(rb, { w: Math.max(ia?.w || 0, ib?.w || 0), an: !!(ia?.an || ib?.an) });
  }
  const werrFinal = new Set([...werrRoots].map(find));

  // Reference node.
  const groundRoots = new Set(groundPts.map((p) => find(p.i)));
  let autoGround = false;
  if (groundRoots.size === 0) {
    const src = elements.find((e) => e.def.autoGround !== undefined);
    if (src) { groundRoots.add(find(src.pts[src.def.autoGround].i)); autoGround = true; }
  }

  /* Digital pins (js/digital.js) have widths. A net any wider pin touches is a bus: its bits are
     digital only (no node in the matrix), resolved each step from what drives them. A 1-bit net is
     an ordinary node, read as a logic level. Splitters join bits of different nets; 1-bit nets joined
     through buses are one node. */
  const dEls = elements.filter((e) => e.def.digital);
  const rootW = new Map(), werr = new Set(), rootBits = new Map(), bitRoot = [];
  let nb = 0;
  for (const e of dEls) {
    e.w = e.def.widths ? e.def.widths(e.c) : e.pts.map(() => 1);
    e.pts.forEach((p, k) => {
      const r = find(p.i), w = e.w[k], was = rootW.get(r);
      if (was !== undefined && was !== w && !e.def.anyWidth) werr.add(r);
      rootW.set(r, Math.max(was || 0, w));
    });
  }
  const bitsOf = (r) => {
    let a = rootBits.get(r);
    if (!a) { const W = rootW.get(r) || 1; a = []; for (let i = 0; i < W; i++) { a.push(nb); bitRoot[nb++] = W === 1 ? r : -1; } rootBits.set(r, a); }
    return a;
  };
  for (const e of dEls) e.gb = e.pts.map((p, k) => { const a = bitsOf(find(p.i)), o = []; for (let i = 0; i < e.w[k]; i++) { if (i < a.length) o.push(a[i]); else { bitRoot[nb] = -1; o.push(nb++); } } return o; });
  const bpar = new Int32Array(nb).map((_, i) => i);
  const bfind = (i) => { while (bpar[i] !== i) { bpar[i] = bpar[bpar[i]]; i = bpar[i]; } return i; };
  for (const e of dEls) for (const [k1, i1, k2, i2] of e.def.links ? e.def.links(e.c) : []) {
    const a = e.gb[k1]?.[i1], b = e.gb[k2]?.[i2];
    if (a !== undefined && b !== undefined) { const x = bfind(a), y = bfind(b); if (x !== y) bpar[x] = y; }
  }
  const firstRoot = new Map();
  for (let b = 0; b < nb; b++) {
    if (bitRoot[b] < 0) continue;
    const R = bfind(b);
    if (firstRoot.has(R)) union(firstRoot.get(R), bitRoot[b]); else firstRoot.set(R, bitRoot[b]);
  }
  const busRoots = new Set();
  for (const [r, w] of rootW) if (w > 1) busRoots.add(find(r));
  for (const r of werr) widthErrors.push({ kind: 'mixed', places: [(() => { const p = list.find((q) => !q.internal && find(q.i) === find(r)); return p ? { scope: p.scope, x: p.x, y: p.y } : null; })()].filter(Boolean) });

  const nodeOf = new Map();
  let N = 1;
  for (const p of list) {
    const r = find(p.i);
    if (groundRoots.has(r) || busRoots.has(r)) { p.node = 0; continue; }
    if (!nodeOf.has(r)) nodeOf.set(r, N++);
    p.node = nodeOf.get(r);
  }
  for (const el of elements) el.n = el.pts.map((p) => p.node);

  // The bits' groups: each a node (a 1-bit net in it), or -1: digital only.
  const groupOf = new Int32Array(nb).fill(-1), gnode = [];
  for (let b = 0; b < nb; b++) {
    const R = bfind(b);
    if (groupOf[R] < 0) { groupOf[R] = gnode.length; const fr = firstRoot.get(R); gnode.push(fr === undefined ? -1 : (groundRoots.has(find(fr)) ? 0 : nodeOf.get(find(fr)) ?? 0)); }
    groupOf[b] = groupOf[R];
  }
  const biased = new Set(), busGroups = new Map();
  for (const e of dEls) {
    e.g = e.gb.map((a) => a.map((b) => groupOf[b]));
    const an = e.def.analogPins ? e.def.analogPins(e.c) : null;
    e.g.forEach((a, k) => { if (!an || !an.has(k)) for (const g of a) biased.add(g); });
  }
  for (const [r, a] of rootBits) if (a.length > 1) busGroups.set(find(r), a.map((b) => groupOf[b]));
  for (const p of list) {
    const r = find(p.i);
    if (werr.has(r) || werrFinal.has(r)) p.werr = true;
    if (busGroups.has(r)) p.g = busGroups.get(r);
  }
  const biasNodes = [...new Set([...biased].map((g) => gnode[g]).filter((n) => n > 0))];

  // Adjacency for wire-current reconstruction.
  const adj = list.map(() => []);
  for (const e of edges) { adj[e.a.i].push(e); adj[e.b.i].push(e); }

  return { points: pts, list, edges, adj, elements, nodeCount: N, autoGround, gnode: Int32Array.from(gnode), biasNodes, widthErrors };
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
    if (max < 1e-13) { solve.failed = k; return false; }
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
    this.error = null; this.errorAt = null;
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
    // Digital parts: where each output bit goes (a node to drive, or a digital-only group to resolve).
    this.digital = net.elements.filter((el) => el.def.digital);
    this.gv = new Uint8Array(net.gnode ? net.gnode.length : 0).fill(2);
    for (const el of this.digital) {
      if (!el.def.shapeOk?.(el)) el.def.init(el);
      el.aouts = []; el.douts = [];
      el.def.outPins(el.c).forEach((k) => (el.g[k] || []).forEach((g, i) => {
        const nd = net.gnode[g];
        if (nd > 0) el.aouts.push(k, i, nd); else if (nd < 0) el.douts.push(k, i, g);
      }));
    }

    this.nodeRows = nodeRows;
    this.nonlinear = nonlinear;
    if (rows !== this.size) {
      this.size = rows;
      this.A = new Float64Array(rows * rows);
      this.b = new Float64Array(rows);
      this.x = new Float64Array(rows);
    } else this.x.fill(0);
    this.error = null; this.errorAt = null;
    this.buildContext();
  }

  reset() {
    this.t = 0;
    this.states.clear();
    this.error = null; this.errorAt = null;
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
      /* What is being worked out (js/analysis.js): 'tran' a moment in time; 'dc' the operating point
         (capacitors open, inductors shorted, sources at their DC value); 'ac' the small-signal
         linearisation at it (reactive parts leave themselves out, see acStamp). acx: AC sources add this. */
      mode: 'tran', acx: 0,
      V: (k) => (k > 0 ? S.x[k - 1] : 0),
      /** a digital bit group's state: 0, 1, 2 (floating) or 3 (undefined) — read from its node's
          voltage when it has one, else as resolved at the end of the last step */
      code(g) {
        const nd = sim.net.gnode[g];
        if (nd < 0) return sim.gv[g];
        const v = nd > 0 ? S.x[nd - 1] : 0;
        return v > LOGIC_TH + LOGIC_X ? 1 : v < LOGIC_TH - LOGIC_X ? 0 : 3;
      },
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
  /** Where the last error was: the places (sheet, point, part) of the unknown the solver stopped at —
      a node's points, or the source (or other part) whose current it is. */
  errorPlaces() {
    const net = this.net, k = this.errorAt;
    if (!net || k === undefined || k === null) return [];
    if (k < this.nodeRows) {
      const out = [], seen = new Set();
      for (const p of net.list) if (p.node === k + 1 && !p.internal && !seen.has(p.scope)) { seen.add(p.scope); out.push({ scope: p.scope, x: p.x, y: p.y }); }
      return out;
    }
    for (const el of net.elements) {
      const rows = typeof el.def.vsrc === 'function' ? el.def.vsrc(el.c) : (el.def.vsrc || 0);
      if (!rows || k < el.vrow || k >= el.vrow + rows) continue;
      let e = el;
      if (el.internal) { const id = el.id.slice(0, el.id.indexOf('#')); e = net.elements.find((q) => q.id === id) || el; }   // (inside a custom part: the part)
      const [x, y] = termPos(e.c)[0] || [e.c.x, e.c.y];
      return [{ scope: e.scope, id: e.c.id, x, y }];
    }
    return [];
  }
  /** The parts given more than they take (they would burn out), by id: a custom part's own, for
      what is inside it. */
  overloaded() {
    const out = new Set();
    for (const el of this.net?.elements || []) if (el.st?.over) out.add(el.internal ? el.id.slice(0, el.id.indexOf('#')) : el.id);
    return out;
  }
  /** a digital bit group's state (see S.code) */
  code(g) { return this.S ? this.S.code(g) : 2; }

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
      this.resolveDigital();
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
      // Logic inputs hold a net nobody drives half way (10 MΩ to 2.5 V): it reads as undefined.
      for (const nd of net.biasNodes || []) { S.G(nd, 0, 1e-7); S.Isrc(0, nd, LOGIC_TH * 1e-7); }
      if (!solve(A, b, n)) {
        this.errorAt = solve.failed;
        this.error = 'The circuit can’t be solved — look for a short circuit across a source, or voltage sources in parallel.';
        return false;
      }
      let conv = true;
      for (let i = 0; i < n; i++) {
        const v = b[i];
        if (!Number.isFinite(v) || Math.abs(v) > 1e12) {
          this.errorAt = i;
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
      if (el.def.over) el.st.over = !!el.def.over(el, S);     // (more than it takes: it would burn out)
    }
    this.resolveDigital();
    return true;
  }

  /** The digital-only bits: each what drives it, floating (2) if nothing does, undefined (3) when drivers disagree. */
  resolveDigital() {
    const gv = this.gv;
    if (!gv || !gv.length) return;
    gv.fill(2);
    for (const el of this.digital) {
      const o = el.st.o, d = el.douts;
      for (let j = 0; j < d.length; j += 3) {
        const c = o[d[j]][d[j + 1]], g = d[j + 2];
        if (c === 2) continue;
        const r = gv[g];
        gv[g] = r === 2 ? c : r === c ? r : 3;
      }
    }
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
