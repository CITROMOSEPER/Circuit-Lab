'use strict';
// Netlist extraction + Modified Nodal Analysis transient simulator
// (Newton-Raphson for non-linear parts, trapezoidal / backward-Euler integration, in steps as small as the waves need).


const GMIN = 1e-9;                 // from every node to ground, so that none floats (but see leaksOf)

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
/* scope0: how the ids of its parts and points begin (for a sheet looked at on its own: js/fabric.js). */
function buildNetlist(root, scope0 = '') {
  const pts = new Map();
  const list = [];
  const P = (scope, x, y, key, internal) => {
    const k = scope + (key ?? (x + ',' + y));
    let p = pts.get(k);
    if (!p) { p = { k, x, y, i: list.length, deg: 0, term: 0, node: 0, scope, internal: !!internal }; pts.set(k, p); list.push(p); }
    return p;
  };
  const elements = [], edges = [], links = [], groundPts = [];

  /** The parts a part is made of (custom parts can be made of custom parts). */
  function expand(el, depth) {
    const { c, def, scope } = el, tp = el.pts, base = el.id + '#';
    if (depth > 12) return;
    def.expand(c, el, {
      /** a node by name: a pin of the part, '0' (ground) or an internal node of its own */
      node(name) {
        name = String(name);
        if (name === '0') { const g = P('', 0, 0, '#gnd', true); groundPts.push(g); return g; }
        const k = def.pinIndex ? def.pinIndex(c, name) : -1;
        if (k >= 0) return tp[k];
        return P(base, 0, 0, name, true);
      },
      /** a pin by its number */
      pin: (k) => tp[k],
      /** type: a part's type, or its definition */
      add(type, props, nodes, id) {
        const d = typeof type === 'string' ? TYPES[type] : type;
        if (!d) return null;
        const own = {};
        for (const p of d.props) own[p.key] = p.def;
        const sub = { id: base + id, type: d.type, def: d, c: { id: base + id, type: d.type, x: 0, y: 0, rot: 0, props: { ...own, ...props } }, pts: nodes, n: [], ti: null, scope, internal: true };
        elements.push(sub);
        if (d.expand) expand(sub, depth + 1);
        return sub;
      },
    });
  }
  function walk(circ, scope) {
    const labels = new Map();
    for (const c of circ.components) {
      if (!TYPES[c.type]) upgradeComp(c);                  // (a part of an old type: js/devices.js)
      const def = TYPES[c.type];                           // (as: with some of its values a part works in another way, js/synth.js)
      if (!def) continue;
      const tp = termPos(c).map(([x, y]) => { const p = P(scope, x, y); p.deg++; p.term++; return p; });
      const el = { id: scope + c.id, type: c.type, def: def.as?.(c) || def, c, pts: tp, n: [], ti: null, scope };
      elements.push(el);
      if (c.type === 'ground') groundPts.push(tp[0]);
      for (const k of def.earth || []) groundPts.push(tp[k]);                        // (a board on USB: its GND is the circuit's)
      for (const [a, b] of def.joins ? def.joins(c) : []) links.push([tp[a].i, tp[b].i, null]);      // (pins that are one inside the part)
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
      if (def.expand) expand(el, 0);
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
  walk(root, scope0);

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

  // A board's pins that nothing is wired to need no node: the board knows what they do (js/mcu.js).
  const lone = new Map();
  for (const el of elements) if (el.def.mayRest) {
    const mine = new Map();
    el.pts.forEach((p) => { const r = find(p.i); mine.set(r, (mine.get(r) || 0) + 1); });
    el.pts.forEach((p, k) => { if (el.def.mayRest(k, el) && p.deg === 1) lone.set(find(p.i), [el, k, mine.get(find(p.i))]); });
  }
  if (lone.size) { const all = new Map(); for (const p of list) { const r = find(p.i); if (lone.has(r)) all.set(r, (all.get(r) || 0) + (p.deg === 1 ? 1 : 99)); } for (const [r, n] of all) if (n !== lone.get(r)[2]) lone.delete(r); }

  const nodeOf = new Map();
  let N = 1;
  for (const p of list) {
    const r = find(p.i);
    p.root = groundRoots.has(r) ? -1 : r;                                             // (which net it is on, buses too)
    if (lone.has(r) && !groundRoots.has(r)) { p.node = 0; p.lone = lone.get(r); continue; }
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

  const net = { points: pts, list, edges, adj, elements, nodeCount: N, autoGround, gnode: Int32Array.from(gnode), biasNodes, widthErrors };
  checkSignals(net);                                         // (which nets carry signals, and who drives them: js/signals.js)
  return net;
}

/* ------------------------------------------------------------------ */
/* Linear solver (dense LU with partial pivoting, in place)            */
/* ------------------------------------------------------------------ */

function solve(A, b, n) {
  let swaps = 1;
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
      swaps = -swaps;
    }
    const pv = A[k * n + k];
    if (pv < 0) swaps = -swaps;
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
  solve.sign = swaps;
  return true;
}
/** 1 or -1: whether putting these numbers in order takes an even or an odd number of swaps. */
function parity(p) {
  const seen = new Uint8Array(p.length);
  let s = 1;
  for (let i = 0; i < p.length; i++) for (let j = p[i], first = true; !seen[j]; j = p[j], first = false) { seen[j] = 1; if (!first) s = -s; }
  return s;
}

/* A circuit's matrix is mostly zeros, and the same ones step after step. So the order to eliminate in is
   chosen once (each time the pivot that fills in least, among those large enough), and from then on only
   the entries that matter are touched. When a pivot has become too small for that order, or an entry has
   turned up where there was none, solve() above does it, and the order is chosen anew. */
class SparseLU {
  constructor(n) {
    this.n = n; this.W = new Float64Array(n * n); this.last = new Float64Array(n * n); this.y = new Float64Array(n);
    this.pat = new Uint8Array(n * n); this.ready = false; this.have = false; this.count = 0; this.misses = 0;
    this.kept = [];                // the last few orders, the one in use first
    this.stray = 0;                // (something was put where there never was anything: see the simulator's stamps, buildContext)
  }
  /** Choose the order, by the matrix as it is. False: it can't be solved. */
  plan(A) {
    const n = this.n, W = this.W, P = this.pat;
    for (let i = 0; i < n * n; i++) { W[i] = A[i]; if (A[i] !== 0) P[i] = 1; }
    this.nz = Int32Array.from([...P.keys()].filter((i) => P[i])); this.stray = 0;
    const F = Uint8Array.from(P), rowUp = new Uint8Array(n).fill(1), colUp = new Uint8Array(n).fill(1), rn = new Int32Array(n), cn = new Int32Array(n), cm = new Float64Array(n);
    const pr = this.pr = new Int32Array(n), pc = this.pc = new Int32Array(n), lr = [], uc = [], lp = this.lp = new Int32Array(n + 1), up = this.up = new Int32Array(n + 1);
    for (let k = 0; k < n; k++) {
      rn.fill(0); cn.fill(0); cm.fill(0);
      for (let i = 0; i < n; i++) if (rowUp[i]) for (let j = 0; j < n; j++) if (colUp[j] && F[i * n + j]) { rn[i]++; cn[j]++; const v = Math.abs(W[i * n + j]); if (v > cm[j]) cm[j] = v; }
      let best = Infinity, bv = 0, r = -1, c = -1;
      for (let i = 0; i < n; i++) if (rowUp[i]) for (let j = 0; j < n; j++) {
        if (!colUp[j] || !F[i * n + j]) continue;
        const v = Math.abs(W[i * n + j]);
        if (v < 1e-13 || v < 0.1 * cm[j]) continue;
        const m = (rn[i] - 1) * (cn[j] - 1);
        if (m < best || (m === best && v > bv)) { best = m; bv = v; r = i; c = j; }
      }
      if (r < 0) return (this.ready = false);
      pr[k] = r; pc[k] = c; rowUp[r] = 0; colUp[c] = 0; lp[k] = lr.length; up[k] = uc.length;
      const cols = [];
      for (let j = 0; j < n; j++) if (colUp[j] && F[r * n + j]) cols.push(j);
      for (const j of cols) uc.push(j);
      for (let i = 0; i < n; i++) if (rowUp[i] && F[i * n + c]) {
        lr.push(i);
        const f = W[i * n + c] / W[r * n + c];
        for (const j of cols) { F[i * n + j] = 1; W[i * n + j] -= f * W[r * n + j]; }
      }
    }
    lp[n] = lr.length; up[n] = uc.length;
    this.lr = Int32Array.from(lr); this.uc = Int32Array.from(uc);
    this.par = parity(pr) * parity(pc);
    // Where everything it touches lies in the matrix, in the order it is wanted: the pivots, the entries under and beside them, what each step changes.
    const di = [], beside = Int32Array.from(uc), under = Int32Array.from(lr);
    this.pi = Int32Array.from(pr, (r, k) => r * n + pc[k]);
    for (let k = 0; k < n; k++) {
      for (let u = up[k]; u < up[k + 1]; u++) beside[u] = pr[k] * n + uc[u];
      for (let l = lp[k]; l < lp[k + 1]; l++) { under[l] = lr[l] * n + pc[k]; for (let u = up[k]; u < up[k + 1]; u++) di.push(lr[l] * n + uc[u]); }
    }
    this.ui = beside; this.li = under; this.di = Int32Array.from(di); this.fresh = Int32Array.from([...F.keys()].filter((i) => F[i] && !P[i]));
    this.have = false;
    this.kept.unshift(Object.fromEntries(['nz', 'pr', 'pc', 'lp', 'up', 'lr', 'uc', 'pi', 'ui', 'li', 'di', 'fresh', 'par'].map((k) => [k, this[k]]))); if (this.kept.length > 6) this.kept.pop();
    return (this.ready = true);
  }
  /** Factor the matrix in the order chosen. False: that order no longer does. */
  factor(A) {
    const { n, W, pi, li, ui, di, lp, up, nz, fresh } = this;
    if (this.stray) return false;
    for (let i = 0; i < nz.length; i++) W[nz[i]] = A[nz[i]];
    for (let i = 0; i < fresh.length; i++) W[fresh[i]] = 0;
    for (let k = 0, d = 0; k < n; k++) {
      const pv = W[pi[k]], small = Math.abs(pv) * 1e4, u0 = up[k], u1 = up[k + 1];
      if (!(small > 1e-9)) return false;
      for (let l = lp[k], l1 = lp[k + 1]; l < l1; l++) {
        const a = W[li[l]];
        if (a === 0) { d += u1 - u0; continue; }
        if (a > small || a < -small) return false;
        const f = (W[li[l]] = a / pv);
        for (let u = u0; u < u1; u++) W[di[d++]] -= f * W[ui[u]];
      }
    }
    return true;
  }
  /** Solve for b (into b) with the factors at hand. */
  back(b) {
    const { n, W, pr, pc, pi, li, ui, lr, uc, lp, up, y } = this;
    for (let k = 0; k < n; k++) {
      const v = b[pr[k]];
      if (v !== 0) for (let l = lp[k], l1 = lp[k + 1]; l < l1; l++) b[lr[l]] -= W[li[l]] * v;
    }
    for (let k = n - 1; k >= 0; k--) {
      let s = b[pr[k]];
      for (let u = up[k], u1 = up[k + 1]; u < u1; u++) s -= W[ui[u]] * y[uc[u]];
      y[pc[k]] = s / W[pi[k]];
    }
    b.set(y);
  }
  /** The sign of the determinant of the matrix solved last. */
  sign() {
    if (this.whole) return solve.sign;
    const { n, W, pr, pc } = this;
    let s = this.par;
    for (let k = 0; k < n; k++) if (W[pr[k] * n + pc[k]] < 0) s = -s;
    return s;
  }
  /** As solve(A, b, n). keep: the matrix is often the same as last time (a circuit without nonlinear parts): then its factors are used again. */
  solve(A, b, keep) {
    const n = this.n;
    this.whole = this.dense;
    if (this.dense) return solve(A, b, n);
    this.count++;
    if (keep && this.have) {
      const L = this.last, nz = this.nz;
      let same = !this.stray;
      for (let i = 0; same && i < nz.length; i++) same = A[nz[i]] === L[nz[i]];
      if (same) { this.back(b); return true; }
    }
    if ((this.ready && this.factor(A)) || this.another(A) || (this.miss() && this.plan(A) && this.factor(A))) {
      if (keep) { this.last.set(A); this.have = true; }
      this.back(b);
      return true;
    }
    this.have = this.ready = false; this.whole = true;
    return solve(A, b, n);
  }
  /** An order that did before: a circuit that goes back and forth (an op-amp between its rails) needs the same few again and again. */
  another(A) {
    if (this.stray) { this.kept.length = 0; return false; }      // (there is more in the matrix now than any of them knew of)
    for (let i = 1; i < this.kept.length; i++) {
      const o = this.kept[i]; Object.assign(this, o);
      if (this.factor(A)) { this.kept.splice(i, 1); this.kept.unshift(o); this.have = false; return this.ready = true; }
    }
    if (this.kept.length) Object.assign(this, this.kept[0]);
    return false;
  }
  /** The order has to be chosen anew. A circuit that keeps needing that is better off without. */
  miss() { if (++this.misses > 40 && this.misses > this.count * 0.02) this.dense = true; return !this.dense; }
}

/* Parts with nothing to remember from a step but their currents. */
/* Parts that put the same into the matrix at every step, as long as nobody changes them (and then the circuit is put together anew: setNetlist). */
const SAME = { has: (el) => el.type === 'resistor' || el.type === 'pot' || el.type === 'dualpot' || !!el.def.same?.(el) };
const LATER = new Set(['rotary', 'resistor', 'pot', 'dualpot', 'analogstick', 'dc', 'ac', 'iac', 'isrc', 'rail', 'switch', 'button', 'button_nc', 'spdt', 'zener', 'ammeter']);
/* Nonlinear parts whose curves bend gently on the scale of a tenth of a millivolt (see newton). */
const SMOOTH = new Set(['diode', 'zener', 'led', 'npn', 'pnp', 'nmos', 'pmos', 'njf', 'pjf', 'rgbled', 'seg7', 'ledmatrix', 'optocoupler']);

/* What the adaptive step watches: everything that has a memory of its own (a capacitor's voltage, a coil's
   current, an op-amp's output, a transistor's gate), as it would be after the step just worked out. */
const WATCH = {
  capacitor: (el, S) => S.V(el.n[0]) - S.V(el.n[1]),
  inductor: (el, S) => el.geq * (S.V(el.n[0]) - S.V(el.n[1])) + el.ih,
  transformer: [0, 1].map((k) => (el, S) => { const m = el.m, n = el.n, a = S.V(n[0]) - S.V(n[1]), b = S.V(n[2]) - S.V(n[3]); return k ? m.g12 * a + m.g22 * b + m.ih2 : m.g11 * a + m.g12 * b + m.ih1; }),
  cttransformer: [0, 1, 2].map((k) => (el, S) => { const n = el.n, v = [S.V(n[0]) - S.V(n[1]), S.V(n[2]) - S.V(n[3]), S.V(n[3]) - S.V(n[4])]; return el.m.G[k].reduce((s, g, j) => s + g * v[j], el.m.ih[k]); }),
  relay: (el, S) => el.rl.g * (S.V(el.n[0]) - S.V(el.n[1])) + el.rl.ih,
  motor: (el, S) => el.rl.g * (S.V(el.n[0]) - S.V(el.n[1])) + el.rl.ih,
  // (the last bit of the way to its rails says nothing about its course: watched, it would hold the step at its smallest, where the output rests a little short of the rail)
  opamp: (el, S) => {
    const v = S.V(el.n[2]); let q = el.edge;                 // (its values' rails, less that; worked out once for a circuit put together)
    if (q === undefined) { const c = el.c.props, m = 0.01 * (c.vmax - c.vmin); q = el.edge = c.supply || !(c.gbw > 0) || !(m > 0) ? null : [+c.vmin + m, c.vmax - m]; }
    if (q) return v < q[0] ? q[0] : v > q[1] ? q[1] : v;
    if (!el.c.props.supply) return v;
    const p = S.V(el.n[3]), n = S.V(el.n[4]), m = 0.01 * (p - n); return m > 0 ? clamp(v, n + m, p - m) : v;
  },
  npn: (el, S) => S.V(el.n[0]) - S.V(el.n[1]), pnp: (el, S) => S.V(el.n[0]) - S.V(el.n[1]),
  nmos: (el, S) => S.V(el.n[0]) - S.V(el.n[1]), pmos: (el, S) => S.V(el.n[0]) - S.V(el.n[1]),
  njf: (el, S) => S.V(el.n[0]) - S.V(el.n[1]), pjf: (el, S) => S.V(el.n[0]) - S.V(el.n[1]),
};
const AMPS = new Set(['inductor', 'transformer', 'cttransformer', 'relay', 'motor']);
const FINEST = 9;                  // the smallest step: the time step / 2^FINEST
const DEEPEST = 20;                // … and where Newton finds no answer (two transistors flipping each other over)
const SETTLE = 2e-7;               // the time a circuit gets to follow a pin before a processor reads it (s)
const AFTER_JUMP = 6;              // the step taken after something switches: the time step / 2^AFTER_JUMP
const STEP_TOL = 1e-3;             // the error a step may make, as a part of how big the signal is
/* Where a generator's wave jumps or bends, as parts of its period. */
const EDGES = { square: (d) => [0, d], pulse: (d) => [0, d], triangle: () => [0, 0.5], sawtooth: () => [0] };
const waveOf = (el) => (el.type === 'clock' ? { wave: 'pulse', amp: 1, f: +el.c.props.f } : el.c.props);

/* ------------------------------------------------------------------ */
/* Simulator                                                           */
/* ------------------------------------------------------------------ */

/* What leaks from each node to ground: GMIN, so that a node nothing holds has a voltage too. In a sharp resonance that is a loss of its own (a
   crystal has femtofarads behind its coil). So the nodes at a coil that are held anyway go without: those with a way to ground through coils, resistors
   and voltage sources, and with something besides the coil to say what they are at (a capacitor, or ground itself through resistors) however
   small the step. Of a piece with coils that hangs in the air, one node keeps its leak: the one with the largest capacitor. */
const HOLDS = new Set(['resistor', 'dc', 'ac', 'rail', 'soundfile', 'ammeter']);
function leaksOf(net, m) {
  const leak = new Float64Array(m).fill(GMIN), coils = net.elements.filter((el) => el.type === 'inductor');
  if (!coils.length) return leak;
  const near = range(m + 1, (i) => i), far = near.slice(), top = (p, i) => { while (p[i] !== i) i = p[i] = p[p[i]]; return i; }, join = (p, a, b) => { p[top(p, a)] = top(p, b); };
  const farads = new Float64Array(m + 1), at = (el, k) => Math.max(0, el.n[k] || 0);
  for (const el of net.elements) {
    if (HOLDS.has(el.type)) { join(near, at(el, 0), at(el, 1)); join(far, at(el, 0), at(el, 1)); }
    else if (el.type === 'inductor') join(far, at(el, 0), at(el, 1));
    else if (el.type === 'capacitor' && at(el, 0) !== at(el, 1)) for (const k of [0, 1]) farads[at(el, k)] += +el.c.props.c || 0;
  }
  const coil = new Set(coils.flatMap((el) => [top(near, at(el, 0)), top(near, at(el, 1))])), firm = new Set([top(near, 0)]), keep = new Map();
  for (let i = 1; i <= m; i++) {
    if (farads[i] > 0) firm.add(top(near, i));
    const f = top(far, i); if (f !== top(far, 0) && !(farads[keep.get(f)] >= farads[i])) keep.set(f, i);
  }
  for (let i = 1; i <= m; i++) { const g = top(near, i); if (coil.has(g) && firm.has(g) && keep.get(top(far, i)) !== i) leak[i - 1] = 0; }
  return leak;
}

class Simulator {
  constructor() {
    this.dt = 5e-6;
    this.trap = true;
    this.adaptive = true;          // the step gets smaller where the waves need it (the time step is the largest it takes)
    this.t = 0;
    this.states = new Map();
    this.net = null;
    this.size = 0;
    this.error = null; this.errorAt = null;
    this.converged = true;
    this.x = new Float64Array(0);
    this.lightTau = 0;             // what the eye blurs together, in circuit time (js/app.js sets it from the speed; 0: nothing)
    this.boot = 1;                 // starting: the logic settles, nothing counts as a clock edge yet (0: started)
    this.noise = 0;                // the board is being shaken: noise on every node (js/app.js), 0 to 1
  }

  setNetlist(net) {
    for (const el of this.net?.elements || []) if (el.st) el.st.ti = el.ti;       // (a part keeps its currents through a change)
    this.net = net; net.sim = this;
    this.side = 0; this.turns = this.looks = 0;                 // (see falls)
    const nodeRows = net.nodeCount - 1;
    let rows = nodeRows;
    const live = new Set();
    let nonlinear = false, kept = 0;
    for (const el of net.elements) {
      live.add(el.id);
      el.vrow = rows; el.mem = null; el.edge = undefined; el.seen = null;                          // (what a junction remembers of its last look: js/components.js)
      const k = typeof el.def.vsrc === 'function' ? el.def.vsrc(el.c) : (el.def.vsrc || 0);
      rows += k;
      if (el.def.nonlinear) nonlinear = true;
      let st = this.states.get(el.id);
      if (!st || st._type !== el.type) {
        st = { _type: el.type };
        this.states.set(el.id, st);
        el.st = st;
        el.def.init?.(el);
      } else { el.st = st; kept++; }
      if (st.ti) el.ti = st.ti;
    }
    for (const id of [...this.states.keys()]) if (!live.has(id)) this.states.delete(id);
    if (!kept) this.boot = 1;                                // (another circuit: it starts from the beginning)
    // Digital parts: where each output bit goes (a node to drive, or a digital-only group to resolve).
    this.digital = net.elements.filter((el) => el.def.digital);
    this.gv = new Uint8Array(net.gnode ? net.gnode.length : 0).fill(2);
    for (const el of this.digital) {
      if (!el.def.shapeOk?.(el)) el.def.init(el);
      el.lay = el.def.lay?.(el.c);
      el.aouts = []; el.douts = []; el.sc = null;
      el.def.outPins(el.c).forEach((k) => (el.g[k] || []).forEach((g, i) => {
        const nd = net.gnode[g];
        if (nd > 0) el.aouts.push(k, i, nd); else if (nd < 0) el.douts.push(k, i, g);
      }));
    }

    // What each part has to do, once a pass and once a step: only those that do it are asked.
    const custom = (el) => el.def.nonlinear || el.def.custom;
    this.stampers = net.elements.filter((el) => el.def.stamp && !custom(el) && !SAME.has(el)); this.same = net.elements.filter((el) => SAME.has(el)); this.base = null; this.benders = net.elements.filter((el) => el.def.stamp && custom(el));
    // (LATER: parts whose taking a step is nothing but writing down their currents: see catchUp)
    this.later = net.elements.filter((el) => LATER.has(el.type)); this.accepters = net.elements.filter((el) => el.def.accept && !LATER.has(el.type) && el.type !== 'ground'); this.flows = net.elements.filter((el) => el.def.flow);
    this.takers = net.elements.filter((el) => el.def.over && !LATER.has(el.type));
    this.stale = false;
    this.smooth = nonlinear && this.benders.every((el) => SMOOTH.has(el.type));
    // (when every part that bends can tell whether its straight line was right, a pass that was needs no second one to show it)
    this.sure = nonlinear && this.benders.every((el) => el.def.right);
    for (const el of this.digital) el.still = 0;
    this.lights = net.elements.filter((el) => el.def.light);
    this.reactive = net.elements.some((el) => el.def.acStamp || el.def.reactive);
    // Logic decides once every time step (that is its delay), however small the steps between.
    const logic = (el) => (el.def.digital && !el.def.between) || el.def.logicOuts?.length || el.def.stepwise;
    this.between = this.accepters.filter((el) => !logic(el));
    this.watch = [];
    for (const el of net.elements) { const w = WATCH[el.type] || el.def.watch?.(el); if (w) for (const get of Array.isArray(w) ? w : [w]) this.watch.push({ el, get, amps: AMPS.has(el.type) }); }
    this.waves = net.elements.filter((el) => el.type === 'ac' || el.type === 'iac' || el.type === 'clock');
    this.edged = net.elements.filter((el) => el.def.edge); this.swings = net.elements.filter((el) => el.def.fastest);       // (signal sources: js/signals.js)
    const nw = this.watch.length;
    this.w0 = new Float64Array(nw); this.w1 = new Float64Array(nw); this.w2 = new Float64Array(nw); this.wn = new Float64Array(nw); this.wtop = new Float64Array(nw);
    // Parts with a time of their own (a processor, a sensor's pulses): those that only wait first, then the
    // processors, which may run on until the first of them.
    this.timed = net.elements.filter((el) => el.def.next).sort((a, b) => !!a.def.board - !!b.def.board);
    for (const el of net.elements) el.def.connect?.(el, net);
    this.known = 0; this.h1 = this.h2 = 0;                   // (how many past values there are, and the steps between them)
    this.fine = AFTER_JUMP; this.took = 1; this.easy = false;
    this.findDrivers();

    this.nodeRows = nodeRows; this.leak = leaksOf(net, nodeRows);
    this.nonlinear = nonlinear;
    if (rows !== this.size) {
      this.size = rows;
      this.A = new Float64Array(rows * rows);
      this.b = new Float64Array(rows);
      this.x = new Float64Array(rows);
      this.A0 = new Float64Array(rows * rows); this.b0 = new Float64Array(rows);
    } else this.x.fill(0);
    this.lu = rows > 4 ? new SparseLU(rows) : null;
    this.xo = new Float64Array(rows); this.d1 = new Float64Array(rows); this.e1 = new Float64Array(rows);
    this.be = 2; this.ncSkip = 0;
    this.error = null; this.errorAt = null;
    this.buildContext();
  }

  /* The nets more than one logic output drives: { drv: [[element, its code]], n, hit }. Two of them
     driving a 0 and a 1 for longer than a passing glitch (n steps running) is a conflict. */
  findDrivers() {
    const by = new Map(), net = this.net;
    const add = (key, el, code) => { let a = by.get(key); if (!a) by.set(key, a = []); a.push({ el, code }); };
    for (const el of this.digital) {
      for (const [list, node] of [[el.aouts, true], [el.douts, false]]) {
        for (let j = 0; j < list.length; j += 3) { const k = list[j], i = list[j + 1]; add((node ? 'n' : 'g') + list[j + 2], el, () => el.st.o[k][i]); }
      }
    }
    for (const el of net.elements) for (const k of el.def.logicOuts || []) if (el.n[k] > 0) add('n' + el.n[k], el, () => el.def.logicCode(el, k));
    this.shared = [...by.values()].filter((d) => new Set(d.map((q) => q.el)).size > 1).map((drv) => ({ drv, n: 0, hit: false }));
  }
  checkDrivers() {
    for (const s of this.shared) {
      let zero = false, one = false;
      for (const d of s.drv) { const c = d.code(); if (c === 0) zero = true; else if (c === 1) one = true; }
      if (!(zero && one)) s.n = 0; else if (++s.n >= 3) s.hit = true;
    }
  }
  /** The parts that drove a net against each other since this was last asked: [[element…]…]. */
  conflicts() {
    const out = [];
    for (const s of this.shared || []) if (s.hit) { s.hit = false; out.push([...new Set(s.drv.filter((d) => d.code() !== 2).map((d) => d.el))]); }
    return out.filter((a) => a.length > 1);
  }

  reset() {
    this.t = 0;
    this.boot = 1;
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
    // Every number put into the matrix goes through here: the solver has to know when one lands where there has been none (SparseLU).
    const lu = this.lu || { stray: 0 }, pat = this.lu ? this.lu.pat : new Uint8Array(n * n);
    const put = (k, v) => { A[k] += v; if (pat[k] === 0 && v !== 0) lu.stray = 1; };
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
        let c;
        if (nd < 0) c = sim.gv[g];
        else { const v = nd > 0 ? S.x[nd - 1] : 0; c = v > LOGIC_TH + LOGIC_X ? 1 : v < LOGIC_TH - LOGIC_X ? 0 : 3; }
        return c === 3 && sim.noise && S.inStep ? (Math.random() < 0.5 ? 0 : 1) : c;       // (noise pushes an undefined level one way or the other)
      },
      I: (row) => S.x[row],
      M(i, j, v) { if (i >= 0 && j >= 0) put(i * n + j, v); },
      R(i, v) { if (i >= 0) b[i] += v; },
      /** conductance g between nodes a and b */
      G(a, c, g) {
        if (a > 0) put((a - 1) * n + a - 1, g);
        if (c > 0) put((c - 1) * n + c - 1, g);
        if (a > 0 && c > 0) { put((a - 1) * n + c - 1, -g); put((c - 1) * n + a - 1, -g); }
      },
      /** current i flowing from node a, through the element, into node c */
      Isrc(a, c, i) {
        if (a > 0) b[a - 1] -= i;
        if (c > 0) b[c - 1] += i;
      },
      /** voltage source V(a) - V(c) = v using extra row `row`; current var flows a -> c through it */
      VS(row, a, c, v) {
        if (a > 0) { put((a - 1) * n + row, 1); put(row * n + a - 1, 1); }
        if (c > 0) { put((c - 1) * n + row, -1); put(row * n + c - 1, -1); }
        b[row] += v;
      },
      /** current g*(V(c)-V(d)) flowing from a through element into b */
      VCCS(a, bb, c, d, g) {
        const m = (i, j, v) => { if (i > 0 && j > 0) put((i - 1) * n + j - 1, v); };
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
            if (nj > 0) put((nk - 1) * n + nj - 1, g);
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

  /** Advance one timestep. Returns false on a fatal (singular) error. quick: many steps follow each other and
      nobody looks at the currents in between; before they are looked at, catchUp(). */
  step(quick = false) {
    if (!this.net) return true;
    this.S.inStep = true; this.S.quick = quick;
    const tran = this.S.mode === 'tran', timed = tran && this.timed.length > 0;
    this.care = this.adaptive && this.reactive;                  // (are the waves watched, or only the timed parts' events met)
    let ok;
    if ((this.care || timed) && tran && !this.noise && this.size) ok = this.adapt();
    else {
      ok = this.advance(this.dt, 0);
      if (timed) for (const el of this.timed) for (let k = 0; k < 1e4 && el.def.next(el, this.t) <= this.t; k++) el.def.fire(el, this.t);
    }
    this.S.inStep = this.S.quick = false;
    return ok;
  }

  /* ---------- the adaptive step ----------
     One time step, in as many parts as it needs: dt / 2^fine each. After each part, how far it is off is
     estimated (settled); one that is off by too much is thrown away and taken again, smaller, and when they are
     well within what is allowed the next are larger. Powers of two, so that a linear circuit's
     matrix comes round again (SparseLU.solve, keep). A generator's edges are met exactly: a part ends just
     before the edge and the next starts there, small. */
  adapt() {
    const dt = this.dt, t0 = this.t, eps = dt * 1e-6, timed = this.timed.length > 0;
    let done = 0, n = 0;
    const floor = this.care ? this.waveFloor() : 0;
    let edge = this.nextEdge(t0) - t0;
    /* Timed parts: ev is when the next of them does something (it is met exactly, then done: fire). After that
       the circuit takes a moment (SETTLE) before a processor runs on, so that it reads what came of it. */
    let ev = timed ? this.nextEvent(t0, t0 + dt) - t0 : Infinity, look = false;
    while (true) {
      if (ev <= done + eps * 0.01) { for (const el of this.timed) if (el.at <= t0 + done + eps * 0.01) { el.at = Infinity; el.def.fire(el, t0 + ev); } ev = Infinity; look = true; this.afresh(); }
      if (dt - done <= eps) break;
      const meet = ev < dt - 2 * eps, end = meet ? ev : dt;
      const atEdge = edge < end - 2 * eps, onEnd = !meet && !atEdge && edge < dt + 2 * eps, rem = (atEdge ? edge - eps : end) - done;
      if (rem <= eps * 0.01) { this.afresh(); edge = this.nextEdge(t0 + done + 2 * eps) - t0; continue; }
      let h = dt / 2 ** Math.max(this.fine, floor);
      if (look && h > SETTLE) h = SETTLE;
      if (h > rem * 0.8) h = rem;
      const last = !atEdge && !meet && rem === h, r = this.attempt(h, last, last && onEnd ? 4 * eps : 0);
      if (r < 0) return false;
      if (!r) continue;
      done += h; n++;
      if (last && onEnd) this.afresh();
      if (atEdge && rem === h) { this.afresh(); edge = this.nextEdge(t0 + done + 2 * eps) - t0; }
      if (look && !last) { look = false; ev = this.nextEvent(t0 + done, t0 + dt) - t0; }
      if (!last) { this.each?.(this.t); }
      // Larger again, when it lets the parts line up.
      const up = dt / 2 ** (this.fine - 1);
      if (this.easy && this.fine > 0 && (timed || Math.abs(done / up - Math.round(done / up)) < 1e-6 || last)) this.fine--;
      if (last) break;
    }
    this.t = t0 + dt; this.took = n;
    return true;
  }
  /** When the next of the timed parts does something, at the latest at `until` (else Infinity). */
  nextEvent(now, until) {
    let first = Infinity;
    for (const el of this.timed) { const t = el.at = el.def.next(el, Math.min(until, first), now); if (t < first) first = t; }
    return first <= until ? first : Infinity;
  }
  /** Something switches here: what was learnt of the waves so far says nothing about what follows. */
  afresh() { this.known = Math.min(this.known, 1); this.be = 2; if (this.care) this.fine = Math.max(this.fine, AFTER_JUMP); this.d1.fill(0); this.e1.fill(0); }
  /** The next edge of a generator after time t (Infinity: none; one with more than a few to a step is left alone). */
  nextEdge(t) {
    let next = Infinity;
    if (this.care) for (const el of this.waves) {
      const p = waveOf(el), at = EDGES[p.wave]?.(p.duty ?? 0.5);
      if (!at || !(p.amp && p.f * this.dt < 0.25)) continue;
      const ph = t * p.f + (p.phase || 0) / 360, base = Math.floor(ph);
      for (const a of at) next = Math.min(next, t + (base + a + (base + a > ph + 1e-9 ? 0 : 1) - ph) / p.f);
    }
    if (this.care) for (const el of this.edged) next = Math.min(next, el.def.edge(el, t));
    return next;
  }
  /** At least how fine the parts have to be for the sine waves put in: 20 to a cycle (where that can be had). */
  waveFloor() {
    let f = 0;
    for (const el of this.waves) { const p = waveOf(el); if (p.amp && p.f > f) f = p.f; }
    for (const el of this.swings) f = Math.max(f, el.def.fastest(el));
    const k = Math.ceil(Math.log2(20 * f * this.dt));
    return k > 0 && k <= FINEST ? k : 0;
  }
  /** The clocks that change more often than the steps look at them: a step longer than half a period misses edges, and one
      of a whole period sees no edge at all. (At two steps to a period only rounding loses one now and then: measured, 5 in 200 000 at most.) */
  missedClocks() {
    const step = this.dt / 2 ** (this.adaptive && this.reactive ? this.waveFloor() : 0);
    return this.waves.filter((el) => el.type === 'clock' && !el.internal && +el.c.props.f * step > 0.5 * (1 + 1e-6));
  }
  /** One part of h: 1 taken, 0 not good enough (fine is raised: try again), -1 it can't be solved.
      shy: the generators as they are this much before its end (an edge falls right on it). */
  attempt(h, last, shy = 0) {
    const n = this.size, S = this.S, x = this.x, xo = this.xo, m = this.nodeRows, d1 = this.d1, e1 = this.e1, dt = this.dt;
    const smaller = h > (dt / 2 ** FINEST) * 1.5;               // (there is a smaller one to try)
    const again = (k) => { x.set(xo); S.x = x; this.fine = Math.min(DEEPEST, Math.max(k, Math.ceil(Math.log2(dt / h) - 1e-9) + 1)); return 0; };
    S.dt = h; S.trap = this.trap && this.be <= 0; S.t = this.t + h - shy;
    xo.set(x);
    if (this.smooth && S.trap) for (let i = 0; i < m; i++) x[i] += d1[i] * h;       // (start where the voltages are heading)
    const below = h > (dt / 2 ** DEEPEST) * 1.5, deeper = below && !(this.ncSkip > 0);
    /* A circuit just put together (or changed, as by a button) starts with the smallest step: a long one could find it
       in a balance it can't stay in, and take that for how it is (falls). */
    if (this.care && this.nonlinear && this.side === 0 && below) return again(DEEPEST);
    /* No answer (it didn't settle, or ran away): a smaller step has one. What Newton left half done must never be
       taken for an answer, or the next step sets out from nonsense. */
    const failed = (r) => (r === 0 && deeper) || (r === -2 && below), smallerStill = () => { this.error = null; this.errorAt = null; return again(this.fine + 3); };
    let r = this.newton(deeper ? 24 : 100);
    if (failed(r)) return smallerStill();
    if (r < 0) return -1;
    if (!r) { if (!(this.ncSkip > 0)) this.ncSkip = 200; } else if (this.ncSkip > 0) this.ncSkip--;
    if (this.care && this.known > 1 && this.jumped(h)) {                      // something switched: in small steps from here
      if (h > (dt / 2 ** AFTER_JUMP) * 1.01) { again(AFTER_JUMP); this.afresh(); return 0; }
      if (S.trap) {                                              // (the trapezoidal rule rings after a jump: backward Euler settles)
        S.trap = false; this.be = 2; x.set(xo);
        r = this.newton(deeper ? 24 : 100);
        if (failed(r)) return smallerStill();
        if (r < 0) return -1;
      }
    }
    if (this.care && this.nonlinear && this.side !== null && r > 0 && !this.falls(below)) return again(this.fine + 2);
    const e = this.care ? this.off(h) : 0;
    if (e > 1 && smaller) return again(Math.min(FINEST, this.fine + (e > 60 ? 2 : 1)));
    this.easy = e < (S.trap ? 0.08 : 0.2);                       // (a step twice as large would still do)
    for (let i = 0; i < m; i++) { const d = (x[i] - xo[i]) / h; e1[i] = d - d1[i]; d1[i] = d; }
    const { w0, w1, w2, wn } = this;
    w2.set(w1); w1.set(w0); w0.set(wn);
    this.h2 = this.h1; this.h1 = h; this.known = Math.min(3, this.known + 1);
    if (this.be > 0) this.be--;
    this.converged = !!r;
    this.t += h;
    this.finish(h, last);
    return 1;
  }
  /* Two transistors that turn each other over leave a balance no real circuit stays in, like a pencil on its tip. A step
     longer than the fall takes doesn't see it fall: it finds the pencil still balanced, step after step. That shows in
     the sign of the matrix's determinant, which such a step turns over (each way the circuit can run away from a balance
     faster than the step does it once). So a step with the other sign is taken again, smaller. True: this one will do. */
  falls(below) {
    const s = this.lu ? this.lu.sign() : solve.sign;
    this.looks = (this.looks || 0) + 1;
    if (!this.side || s === this.side) { this.side = s; return true; }
    if (below) return false;
    this.side = s;                                               // (the other sign in the smallest step too: it is this circuit's own)
    if (++this.turns > 20 && this.turns > this.looks * 0.02) this.side = null;      // (one that keeps changing it says nothing)
    return true;
  }
  /* How far off the step just worked out is, 1 being all that is allowed: each watched value against where the
     last ones point (a line for backward Euler, a parabola for the trapezoidal rule), which tells the bend
     each rule leaves out. */
  off(h) {
    const { watch, w0, w1, w2, wn, wtop, h1, h2, S } = this, trap = S.trap && this.known > 2;
    let worst = 0, top = 0;
    for (let i = 0; i < this.nodeRows; i++) { const a = Math.abs(this.x[i]); if (a > top) top = a; }
    const kt = (h * h) / (2 * (h + h1) * (h + h1 + h2)), ke = h / (h + h1);
    for (let i = 0; i < watch.length; i++) {
      const v = wn[i] = watch[i].get(watch[i].el, S), a = Math.abs(v);
      if (a > wtop[i]) wtop[i] = a; else wtop[i] -= (wtop[i] - a) * 1e-4;
      if (this.known < 2) continue;
      const s = (w0[i] - w1[i]) / h1;
      let p = w0[i] + s * h, k = ke;
      if (trap) { p += ((s - (w1[i] - w2[i]) / h2) / (h1 + h2)) * h * (h + h1); k = kt; }
      const e = (Math.abs(v - p) * k) / (STEP_TOL * (watch[i].amps ? wtop[i] : Math.max(wtop[i], 0.02 * top)) + 1e-7);
      if (e > worst) worst = e;
    }
    return worst;
  }
  /** The currents a quick step left out, as of the last one. */
  catchUp() {
    if (!this.stale || this.error) return;
    this.stale = false;
    const S = this.S, q = S.quick;
    S.quick = false;
    for (const el of this.later) { el.def.accept(el, S); if (el.def.over) el.st.over = !!el.def.over(el, S); }
    for (const el of this.digital) el.def.currents(el, S);
    for (const el of this.flows) el.def.flow(el, S);
    S.quick = q;
  }
  /** One step of h (or, where Newton finds no answer for it, two of half as much, a few times over). */
  advance(h, depth) {
    const net = this.net, n = this.size, S = this.S, x = this.x, xo = this.xo;
    S.dt = h; S.trap = this.trap && this.be <= 0; S.t = this.t + h;
    if (n === 0) {
      this.t += h;
      this.finish(h);
      return true;
    }
    if (this.noise) this.kick();
    xo.set(x);
    // Start where the voltages are heading: the answer is nearly there already.
    if (this.smooth && S.trap && S.mode === 'tran' && !this.noise) { const d1 = this.d1; for (let i = 0; i < this.nodeRows; i++) x[i] += d1[i] * h; }
    let r = this.newton();
    if (r === -2 && S.mode === 'tran' && depth < 4) { this.error = null; this.errorAt = null; r = 0; this.ncSkip = 0; }      // (it ran away: in halves it may not)
    if (r < 0) return false;
    if (!r && S.mode === 'tran' && depth < 4 && !(this.ncSkip > 0)) {
      x.set(xo);
      if (!this.advance(h / 2, depth + 1) || !this.advance(h / 2, depth + 1)) return false;
      if (depth === 0) { S.dt = h; if (!this.converged) this.ncSkip = 200; }       // (no use: don't spend it on every step)
      return true;
    }
    if (this.ncSkip > 0) this.ncSkip--;
    /* The trapezoidal rule is exact for smooth waves but rings after a jump (a square wave's edge, a
       switch, a logic output): for ever, across an ideal source and a capacitor. So a step with a jump in
       it is worked out again, and the next one too, by backward Euler, which settles at once. */
    if (this.reactive && this.trap && S.mode === 'tran') {
      if (S.trap && this.jumped(h)) {
        this.be = 2; S.trap = false;
        const keep = this.xt && this.xt.length === n ? this.xt : (this.xt = new Float64Array(n));
        keep.set(x); x.set(xo);
        r = this.newton();
        if (r === -2) { this.error = null; this.errorAt = null; r = 0; }        // (it ran away: the first answer stands)
        if (r < 0) return false;
        if (!r) { x.set(keep); S.trap = true; r = this.newton(); if (r < 0) return false; }
      }
      for (let i = 0; i < this.nodeRows; i++) { const d = (x[i] - xo[i]) / h; this.e1[i] = d - this.d1[i]; this.d1[i] = d; }
    }
    if (this.be > 0) this.be--;
    this.converged = !!r;
    this.t += h;
    S.x = x;
    this.finish(h);
    return true;
  }
  /** Did a node's voltage jump in this step: leave its course by far more than it bent before? (d1: how fast each
      was changing, e1: how much that changed.) */
  jumped(h) {
    const x = this.x, xo = this.xo, d1 = this.d1, e1 = this.e1;
    for (let i = 0; i < this.nodeRows; i++) {
      const e = Math.abs(x[i] - xo[i] - d1[i] * h);
      if (e > 1e-6 + 1e-3 * Math.max(Math.abs(x[i]), Math.abs(xo[i])) + 4 * h * Math.max(Math.abs(d1[i]), Math.abs(e1[i]))) return true;
    }
    return false;
  }
  /** Every part takes the step as worked out (last: it ends a time step, where the logic decides). */
  finish(h, last = true) {
    const S = this.S, net = this.net;
    /* Starting up, every output begins at 0 and the levels the inputs hold ripple through the logic:
       a clock that is simply high from the start must not look like it just rose. So until a step
       changes no output (or for 200 steps, if they never rest) edges don't count. */
    const sig = () => this.digital.map((el) => el.st.o.map((o) => o.join('')).join()).join('|');
    S.boot = this.boot > 0;
    const was = S.boot && this.digital.length ? sig() : '';
    this.stale = true;
    S.noisy = !!this.noise;
    if (!S.quick) this.catchUp();
    for (const el of last ? this.accepters : this.between) el.def.accept(el, S);
    for (const el of this.takers) el.st.over = !!el.def.over(el, S);     // (more than it takes: it would burn out)
    if (this.noise) for (const el of net.elements) if (el.st.q === 3) el.st.q = Math.random() < 0.5 ? 0 : 1;
    if (last && S.boot) this.boot = this.boot >= 200 || (this.boot > 2 && sig() === was) ? 0 : this.boot + 1;
    if (last) this.resolveDigital();
    if (last && this.shared.length) this.checkDrivers();
    if (this.lights.length) {
      const k = this.lightTau > 0 ? 1 - Math.exp(-h / this.lightTau) : 1;
      for (const el of this.lights) {
        const v = el.def.light(el, S), st = el.st;
        if (Array.isArray(v)) { if (!Array.isArray(st.lum) || st.lum.length !== v.length) st.lum = v; else for (let j = 0; j < v.length; j++) st.lum[j] += (v[j] - st.lum[j]) * k; }
        else st.lum = (st.lum || 0) + (v - (st.lum || 0)) * k;
      }
    }
  }
  /* The board is being shaken: each node is nudged by a random voltage behind 100 kΩ (from where it is,
     so nothing is loaded down), a new one each step. */
  kick() {
    const m = this.nodeRows, k = this.kicks && this.kicks.length === m ? this.kicks : (this.kicks = new Float64Array(m));
    for (let i = 0; i < m; i++) k[i] = this.x[i] + (Math.random() - 0.5) * this.noise;
  }
  /** Newton-Raphson for the step at hand: 1 settled, 0 not within its tries, -1 it can't be solved, -2 it ran away. */
  newton(tries = 100) {
    const net = this.net, n = this.size, S = this.S, lu = this.lu;
    const A = this.A, b = this.b, x = this.x;
    const maxIter = this.nonlinear ? tries : 1;
    // (of a big circuit's matrix only the places that are ever used are cleared and copied, while the solver knows which they are)
    const known = () => (lu && lu.nz && !lu.stray && !lu.whole && !lu.dense ? lu.nz : null);
    let kept = null;
    for (let iter = 0; iter < maxIter; iter++) {
      S.limited = false; S.iter = iter; S.x = x;
      if (iter === 0) {
        // The linear parts put in the same in every pass of a step: once.
        b.fill(0);
        if (!this.base) { A.fill(0); for (let i = 0; i < this.nodeRows; i++) A[i * n + i] = this.leak[i]; for (const el of this.same) el.def.stamp(el, S); this.base = Float64Array.from(A); }
        const nz = known(), base = this.base; if (nz) for (let i = 0; i < nz.length; i++) A[nz[i]] = base[nz[i]]; else A.set(base);
        for (const el of this.stampers) el.def.stamp(el, S);
        // Logic inputs hold a net nobody drives at the threshold (through 10 MΩ): it reads as undefined.
        for (const nd of net.biasNodes || []) { S.G(nd, 0, 1e-7); S.Isrc(0, nd, LOGIC_TH * 1e-7); }
        if (this.noise) for (let i = 0; i < this.nodeRows; i++) { S.G(i + 1, 0, 1e-5); S.Isrc(0, i + 1, this.kicks[i] * 1e-5); }
        if (maxIter > 1) { kept = known(); if (kept) for (let i = 0; i < kept.length; i++) this.A0[kept[i]] = A[kept[i]]; else this.A0.set(A); this.b0.set(b); }
      } else {
        if (kept) { const nz = known(); if (nz) for (let i = 0; i < nz.length; i++) A[nz[i]] = 0; else A.fill(0); for (let i = 0; i < kept.length; i++) A[kept[i]] = this.A0[kept[i]]; } else A.set(this.A0);
        b.set(this.b0);
      }
      for (const el of this.benders) el.def.stamp(el, S);
      if (this.tap) this.tap(A, b);                            // (someone looks at the equations: js/maths.js)
      if (!(lu ? lu.solve(A, b, maxIter === 1) : solve(A, b, n))) {
        this.errorAt = solve.failed;
        this.error = 'The circuit can’t be solved — look for a short circuit across a source, or voltage sources in parallel.';
        return -1;
      }
      /* Settled: the last pass changed nothing that matters. With parts that bend gently, a pass that moved
         every node by less than 0.2 mV has left an error of its square over some 50 mV: under a microvolt. */
      let conv = true, near = this.smooth;
      for (let i = 0; i < n; i++) {
        const v = b[i];
        if (!Number.isFinite(v) || Math.abs(v) > 1e12) {
          this.errorAt = i;
          this.error = 'The solution diverged — the circuit may contain an unrealistic loop (e.g. ideal sources in parallel).';
          return -2;
        }
        const d = Math.abs(v - x[i]);
        if (conv && d > 1e-6 + 1e-5 * Math.abs(v)) conv = false;
        if (near && i < this.nodeRows && d > 2e-4) near = false;
      }
      x.set(b);
      if (!this.nonlinear || ((conv || near) && !S.limited)) return 1;
      if (this.sure && !S.limited && S.mode === 'tran' && this.benders.every((el) => el.def.right(el, S))) return 1;
    }
    return 0;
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
