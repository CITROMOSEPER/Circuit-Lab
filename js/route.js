'use strict';
// Wires that follow what is moved, always at right angles, as in KiCad: worked out afresh from how
// everything was when the move began, so what is seen while dragging is what is there when it is let
// go. The same code shows someone else's move on a live circuit (js/editor.js, shiftPeerMoves) and
// lays the wires the AI asks for (js/nova.js).
//
// A route never runs through a pin, a wire's end or a corner of another net, and never puts a corner
// of its own on another net's wire: either would join them.

const segHas = (s, x, y) => x >= Math.min(s[0], s[2]) && x <= Math.max(s[0], s[2]) && y >= Math.min(s[1], s[3]) && y <= Math.max(s[1], s[3]) && (s[2] - s[0]) * (y - s[1]) === (s[3] - s[1]) * (x - s[0]);
const wireDir = (w) => (w.y1 === w.y2 ? (w.x1 === w.x2 ? null : 'h') : w.x1 === w.x2 ? 'v' : null);
const wireSeg = (w) => [w.x1, w.y1, w.x2, w.y2];

/* What is around a route: points that would join it (pins, wire ends), wires and parts, each with its net. */
class RouteEnv {
  constructor(circ) {
    this.pts = []; this.segs = []; this.boxes = [];
    this.over = 0.5;                                           // how bad running over a part is
    let net = null;
    try { net = buildNetlist({ ...circ, components: circ.components, wires: circ.wires }); } catch { /* every net counts as foreign */ }
    this.net = net;
  }
  /** the net at a point: a key, equal for points joined to each other (a pin nothing is joined to is a net of its own: the
      netlist has them all at 0 V) */
  at(x, y) {
    const p = this.net?.points.get(x + ',' + y);
    return !p || p.lone ? `?${x},${y}` : p.g ? 'g' + p.g[0] : 'n' + p.node;
  }
  addComp(c, dx = 0, dy = 0) {
    for (const [x, y] of termPos(c)) this.pts.push({ x: x + dx, y: y + dy, k: this.at(x, y) });
    if (TYPES[c.type].annotation || c.type === 'netlabel') return;
    const b = worldBox(c);
    this.boxes.push([b[0] + dx + 0.4, b[1] + dy + 0.4, b[2] + dx - 0.4, b[3] + dy - 0.4]);
  }
  addWire(s, k, ends = true) {
    this.segs.push({ s, k });
    if (ends) this.pts.push({ x: s[0], y: s[1], k }, { x: s[2], y: s[3], k });
  }
  addPath(pts, k) { for (let i = 0; i + 1 < pts.length; i++) this.addWire([pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]], k); }
  /** How bad a path is: 10 for each unwanted join, a little for crossing other wires and running over parts. */
  cost(pts, k) {
    let c = 0;
    const A = pts[0], Z = pts[pts.length - 1], n = pts.length, isEnd = (x, y) => (x === A[0] && y === A[1]) || (x === Z[0] && y === Z[1]);
    for (let i = 0; i + 1 < n; i++) {
      const s = [pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]];
      if (s[0] === s[2] && s[1] === s[3]) continue;
      const x1 = Math.min(s[0], s[2]), x2 = Math.max(s[0], s[2]), y1 = Math.min(s[1], s[3]), y2 = Math.max(s[1], s[3]);
      for (const p of this.pts) if (p.k !== k && p.x >= x1 && p.x <= x2 && p.y >= y1 && p.y <= y2 && segHas(s, p.x, p.y) && !isEnd(p.x, p.y)) c += 10;
      for (const w of this.segs) {
        if (w.k === k) continue;
        const q = w.s;
        if (Math.max(q[0], q[2]) < x1 || Math.min(q[0], q[2]) > x2 || Math.max(q[1], q[3]) < y1 || Math.min(q[1], q[3]) > y2) continue;
        c += 0.1;
        if (i > 0 && segHas(q, s[0], s[1])) c += 10;
      }
      for (const b of this.boxes) if (x1 < b[2] && x2 > b[0] && y1 < b[3] && y2 > b[1]) c += this.over;
    }
    return c;
  }
  /** The best of the paths: [[what it costs as it is, points]…]. */
  best(cands, k) {
    cands.sort((a, b) => a[0] - b[0]);
    let top = null, low = Infinity;
    for (const c of cands) {
      if (c[0] >= low) break;
      const v = c[0] + this.cost(c[1], k);
      if (v < low) { low = v; top = c; }
    }
    if (top) top.total = low;
    return top;
  }
}

/* The best of the paths, or, when each of them joins something, of ones with a corner more. */
function pickRoute(env, cands, F, M, k) {
  const top = env.best(cands, k);
  if (top.total < Math.min(10, env.over > 1 ? env.over : 10)) return top;
  const [fx, fy] = F, [mx, my] = M, near = (a, b) => { const lo = Math.min(a, b) - 6, hi = Math.max(a, b) + 6, out = []; for (let v = lo; v <= hi && out.length < 40; v++) out.push(v); return out; };
  const xs = near(fx, mx), ys = near(fy, my), more = [];
  const len = (p) => p.reduce((s, q, i) => (i ? s + Math.abs(q[0] - p[i - 1][0]) + Math.abs(q[1] - p[i - 1][1]) : 0), 0), min = Math.abs(fx - mx) + Math.abs(fy - my);
  for (const a of xs) for (const b of ys) for (const p of [[F, [a, fy], [a, b], [mx, b], M], [F, [fx, b], [a, b], [a, my], M]]) more.push([5 + 0.1 * (len(p) - min), p]);
  const alt = env.best(more, k);
  return alt && alt.total < top.total ? alt : top;
}

/** Ways from F to M: straight, a Z leaving both ends the way dir says, an L, or round. */
function routesBetween(F, M, dir, far = 4) {
  const [fx, fy] = F, [mx, my] = M, out = [];
  if (fx === mx && fy === my) return [[0, [F, M]]];
  if (fx === mx || fy === my) {
    out.push([0, [F, M]]);
    for (let o = 1; o <= far; o++) for (const q of [-o, o]) out.push([3 + o * 0.3, fx === mx ? [F, [fx + q, fy], [mx + q, my], M] : [F, [fx, fy + q], [mx, my + q], M]]);
    return out;
  }
  out.push([dir === 'v' ? 1.1 : dir ? 1.6 : 1, [F, [fx, my], M]], [dir === 'h' ? 1.1 : dir ? 1.6 : 1.05, [F, [mx, fy], M]]);
  const Z = (a, b, mk, base) => {
    const lo = Math.min(a, b), hi = Math.max(a, b), mid = Math.round((a + b) / 2);
    for (let v = Math.max(lo + 1, mid - 24); v <= Math.min(hi - 1, mid + 24); v++) out.push([base + 0.05 * Math.abs(v - mid), mk(v)]);
    for (let o = 1; o <= far; o++) out.push([3 + o * 0.3, mk(lo - o)], [3 + o * 0.3, mk(hi + o)]);
  };
  Z(fx, mx, (v) => [F, [v, fy], [v, my], M], dir === 'h' ? 0.3 : dir === 'v' ? 2 : 1.5);
  Z(fy, my, (v) => [F, [fx, v], [mx, v], M], dir === 'v' ? 0.3 : dir === 'h' ? 2 : 1.5);
  return out;
}

/*
 * What moving these objects (sel: their ids) does to the wires that touch them:
 *   carry    wires that go along whole (both their ends move, or they hang between things that move)
 *   ends     wires with one end on what moves: { w, e: that end, F: the other, m, dir, bend }
 *            bend: F is a plain corner with one other wire (q, its end qe) going off across: it slides
 *   leads    a new wire is drawn out from F, where a pin, a junction or a wire was touched directly
 * m: the moving point, where it was. slide: it is on the inside of a moving wire ('h' or 'v').
 */
function planMove(circ, sel) {
  const comps = circ.components.filter((c) => sel.has(c.id)), wires = circ.wires.filter((w) => sel.has(w.id));
  const plan = { circ, comps, wires, carry: [], ends: [], leads: [], touched: new Set() };
  const key = (x, y) => x + ',' + y;
  const still = circ.wires.filter((w) => !sel.has(w.id)), stillC = circ.components.filter((c) => !sel.has(c.id));
  const mp = new Map();                                             // the moving points: key -> { x, y, pin, dirs, slide }
  const put = (x, y, o) => { const k = key(x, y), j = mp.get(k) || { x, y, pin: false, dirs: new Set(), slide: null }; if (o.pin) j.pin = true; if (o.dir) j.dirs.add(o.dir); mp.set(k, j); };
  for (const c of comps) for (const [x, y] of termPos(c)) put(x, y, { pin: true });
  for (const w of wires) { put(w.x1, w.y1, { dir: wireDir(w) }); put(w.x2, w.y2, { dir: wireDir(w) }); }
  const pins = new Set();
  for (const c of stillC) for (const [x, y] of termPos(c)) pins.add(key(x, y));
  // What touches a moving wire along its length.
  const inside = (x, y) => { if (mp.has(key(x, y))) return; for (const w of wires) if (wireDir(w) && segHas(wireSeg(w), x, y)) { mp.set(key(x, y), { x, y, pin: false, dirs: new Set([wireDir(w)]), slide: w }); return; } };
  for (const w of still) { inside(w.x1, w.y1); inside(w.x2, w.y2); }
  for (const k of pins) { const [x, y] = k.split(',').map(Number); inside(x, y); }
  if (!mp.size) return plan;

  const endsAt = new Map();                                         // still wires by their ends
  for (const w of still) for (const [e, x, y] of [[1, w.x1, w.y1], [2, w.x2, w.y2]]) { const k = key(x, y); let a = endsAt.get(k); if (!a) endsAt.set(k, a = []); a.push({ w, e }); }
  const other = (w, e) => (e === 1 ? [w.x2, w.y2] : [w.x1, w.y1]);
  const passing = (x, y) => still.filter((w) => !(w.x1 === x && w.y1 === y) && !(w.x2 === x && w.y2 === y) && segHas(wireSeg(w), x, y));
  /** the one other wire at a plain corner */
  const corner = (w, x, y) => {
    const k = key(x, y), a = (endsAt.get(k) || []).filter((q) => q.w !== w);
    return a.length === 1 && !pins.has(k) && !mp.has(k) && !passing(x, y).length ? a[0] : null;
  };
  /** where something joins a wire along its length, from its end e on: the nearest first */
  const inner = (w, e) => {
    const s = wireSeg(w), [ax, ay] = e === 1 ? [w.x1, w.y1] : [w.x2, w.y2], out = [];
    const see = (x, y) => { if (!(x === w.x1 && y === w.y1) && !(x === w.x2 && y === w.y2) && segHas(s, x, y)) out.push([x, y]); };
    for (const k of [...pins, ...mp.keys(), ...endsAt.keys()]) see(...k.split(',').map(Number));
    return out.sort((p, q) => Math.abs(p[0] - ax) + Math.abs(p[1] - ay) - Math.abs(q[0] - ax) - Math.abs(q[1] - ay));
  };
  // Wires that hang between moving points, through plain corners: they go along.
  const gone = new Set();
  const carry = (w) => { if (!gone.has(w)) { gone.add(w); plan.carry.push(w); } };
  for (const j of mp.values()) {
    if (j.slide) continue;
    for (const s of endsAt.get(key(j.x, j.y)) || []) {
      const chain = [s.w];
      let w = s.w, e = s.e;
      for (let guard = 0; guard < 64; guard++) {
        if (inner(w, e).length) break;
        const [x, y] = other(w, e), m = mp.get(key(x, y));
        if (m) { if (!m.slide) chain.forEach(carry); break; }
        const q = corner(w, x, y);
        if (!q || chain.includes(q.w)) break;
        chain.push(q.w); w = q.w; e = q.e;
      }
    }
  }
  for (const j of mp.values()) {
    const k = key(j.x, j.y), at = (endsAt.get(k) || []).filter((q) => !gone.has(q.w)), carried = (endsAt.get(k) || []).length - at.length;
    const pin = pins.has(k), mid = passing(j.x, j.y);
    if (!at.length && !pin && !mid.length) continue;
    const m = [j.x, j.y], one = at.length === 1 && !pin && !mid.length ? at[0] : null, dir = one && wireDir(one.w);
    if (one && !carried && (!dir || j.pin || !j.dirs.has(dir))) {
      const cut = dir ? inner(one.w, one.e)[0] : null;              // (something joins it on the way: from there on it stays)
      const F = cut || other(one.w, one.e), q = dir && !cut && corner(one.w, F[0], F[1]), qd = q && wireDir(q.w);
      plan.ends.push({ w: one.w, e: one.e, F, m, dir, cut: !!cut, slide: j.slide, bend: q && qd && qd !== dir && !gone.has(q.w) ? { w: q.w, e: q.e, stop: inner(q.w, q.e)[0] || null } : null });
    } else plan.leads.push({ F: m, m, slide: j.slide, avoid: at.map((q) => wireDir(q.w)) });
  }
  for (const w of plan.carry) plan.touched.add(w.id);
  for (const o of plan.ends) { plan.touched.add(o.w.id); if (o.bend) plan.touched.add(o.bend.w.id); }
  // The surroundings, as they are before the move.
  const env = plan.env = new RouteEnv(circ);
  for (const c of stillC) env.addComp(c);
  for (const w of still) if (!plan.touched.has(w.id)) env.addWire(wireSeg(w), env.at(w.x1, w.y1));
  for (const o of [...plan.ends, ...plan.leads]) env.pts.push({ x: o.F[0], y: o.F[1], k: env.at(o.F[0], o.F[1]) });
  for (const o of plan.ends) if (o.cut) env.addWire([...o.F, ...other(o.w, o.e)], env.at(o.F[0], o.F[1])); else if (o.bend?.stop) env.addWire([...o.bend.stop, ...other(o.bend.w, o.bend.e)], env.at(o.F[0], o.F[1]));
  plan.base = { pts: env.pts, segs: env.segs, boxes: env.boxes };
  plan.orig = new Map([...wires, ...circ.wires.filter((w) => plan.touched.has(w.id))].map((w) => [w, wireSeg(w)]));
  plan.nets = new Map([...plan.orig.keys()].map((w) => [w, env.at(w.x1, w.y1)]));
  plan.xy = new Map(comps.map((c) => [c, [c.x, c.y]]));
  plan.mpins = comps.map((c) => ({ c, at: termPos(c).map(([x, y]) => env.at(x, y)) }));
  for (const o of [...plan.ends, ...plan.leads]) o.k = env.at(o.m[0], o.m[1]);
  return plan;
}

/* The wires after a move by (dx, dy): { set: Map(wire -> its ends now), add: [new ones] }. pos: where the
   moving parts and wires are now, when they were turned as well: { comp(c), wire(w), pt(m) }. */
function routeMove(plan, dx, dy, pos = null) {
  // Wires are laid one after the other: where that joins two nets, in another order, or without sliding corners.
  let best = null;
  for (const how of [{}, { back: true }, { still: true }, { back: true, still: true }]) {
    const r = routeOnce(plan, dx, dy, pos, how);
    if (!r.joins) return r;
    if (!best || r.joins < best.joins) best = r;
    if (plan.ends.length + plan.leads.length < 2) break;
  }
  return best;
}
function routeOnce(plan, dx, dy, pos, how) {
  const turn = (a) => (how.back ? a.slice().reverse() : a), net = new Map();
  const set = new Map(), add = [];
  const shift = (s) => [s[0] + dx, s[1] + dy, s[2] + dx, s[3] + dy];
  for (const w of plan.carry) set.set(w, pos ? pos.seg(plan.orig.get(w)) : shift(plan.orig.get(w)));
  if (!plan.ends.length && !plan.leads.length) return { set, add, joins: 0 };
  const env = plan.env;
  env.pts = plan.base.pts.slice(); env.segs = plan.base.segs.slice(); env.boxes = plan.base.boxes.slice();
  for (const { c, at } of plan.mpins) {
    const now = pos ? pos.comp(c) : { ...c, x: plan.xy.get(c)[0] + dx, y: plan.xy.get(c)[1] + dy };
    termPos(now).forEach(([x, y], i) => env.pts.push({ x, y, k: at[i] }));
    if (!TYPES[c.type].annotation && c.type !== 'netlabel') { const b = worldBox(now); env.boxes.push([b[0] + 0.4, b[1] + 0.4, b[2] - 0.4, b[3] - 0.4]); }
  }
  for (const w of plan.wires) env.addWire(pos ? pos.seg(plan.orig.get(w)) : shift(plan.orig.get(w)), plan.nets.get(w));
  for (const w of plan.carry) env.addWire(set.get(w), plan.nets.get(w));
  const target = (o) => {
    if (pos) return pos.pt(o.m);
    if (!o.slide) return [o.m[0] + dx, o.m[1] + dy];
    const s = shift(plan.orig.get(o.slide)), h = s[1] === s[3];     // (it stays where it is along the wire, as long as the wire reaches there)
    return h ? [clamp(o.m[0], Math.min(s[0], s[2]), Math.max(s[0], s[2])), s[1]] : [s[0], clamp(o.m[1], Math.min(s[1], s[3]), Math.max(s[1], s[3]))];
  };
  const now = (w) => set.get(w) || plan.orig.get(w);
  const setEnd = (w, e, x, y) => { const s = now(w).slice(); if (e === 1) { s[0] = x; s[1] = y; } else { s[2] = x; s[3] = y; } set.set(w, s); };
  for (const o of turn(plan.ends)) {
    const M = target(o), F = o.F;
    net.set(o.w, o.k); if (o.bend) net.set(o.bend.w, o.k);
    if (!o.dir) { setEnd(o.w, o.e, M[0], M[1]); continue; }          // (a slanted wire: it only follows)
    const cands = routesBetween(F, M, o.dir);
    if (o.bend && !how.still) {
      const q = now(o.bend.w), G = o.bend.e === 1 ? [q[2], q[3]] : [q[0], q[1]], C = o.dir === 'h' ? [F[0], M[1]] : [M[0], F[1]];
      const J = o.bend.stop, v = o.dir === 'h' ? 1 : 0;             // (J: up to where its other wire has to stay)
      if (!J) cands.push([-0.5, [G, C, M], C]);
      else if ((C[v] - J[v]) * (F[v] - J[v]) >= 0) cands.push([-0.5, [J, C, M], C]);
      else if ((C[v] - G[v]) * (J[v] - G[v]) >= 0) cands.push([-0.5, [J, C, M], J]);        // (past it: it meets that wire further along)
    }
    const top = pickRoute(env, cands, F, M, o.k), pts = top[1], P = pts[pts.length - 2];
    if (o.cut) {
      setEnd(o.w, o.e, F[0], F[1]);
      for (let i = 0; i + 1 < pts.length; i++) if (pts[i][0] !== pts[i + 1][0] || pts[i][1] !== pts[i + 1][1]) add.push([...pts[i], ...pts[i + 1]]);
      env.addPath(pts, o.k);
      continue;
    }
    const ends = o.e === 1 ? [M[0], M[1], P[0], P[1]] : [P[0], P[1], M[0], M[1]];
    set.set(o.w, ends);
    if (top[2]) setEnd(o.bend.w, o.bend.e, top[2][0], top[2][1]);
    else for (let i = 0; i + 2 < pts.length; i++) if (pts[i][0] !== pts[i + 1][0] || pts[i][1] !== pts[i + 1][1]) add.push([...pts[i], ...pts[i + 1]]);
    env.addPath(pts, o.k);
  }
  for (const o of turn(plan.leads)) {
    const M = target(o), F = o.F;
    if (M[0] === F[0] && M[1] === F[1]) continue;
    if (env.segs.some((q) => q.k === o.k && segHas(q.s, F[0], F[1]) && segHas(q.s, M[0], M[1]))) continue;      // (a wire is there already)
    const lead = o.avoid.length && o.avoid.every((d) => d === 'h') ? 'v' : o.avoid.length && o.avoid.every((d) => d === 'v') ? 'h' : null;
    const cands = routesBetween(F, M, null).map(([c, p]) => [c + (lead && (p[0][0] === p[1][0] ? 'v' : 'h') !== lead ? 0.4 : 0), p]);
    const pts = pickRoute(env, cands, F, M, o.k)[1].filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
    for (let i = 0; i + 1 < pts.length; i++) add.push([...pts[i], ...pts[i + 1]]);
    env.addPath(pts, o.k);
  }
  // Does what came out join two nets? (each wire's ends, and the pins, against every other net's wires)
  const segs = [...set].map(([w, s]) => ({ s, k: net.get(w) ?? plan.nets.get(w) })).filter((q) => q.k !== undefined);
  const laid = env.segs.concat(segs);
  let joins = 0;
  for (const a of segs) for (const b of laid) if (a.k !== b.k && (segHas(b.s, a.s[0], a.s[1]) || segHas(b.s, a.s[2], a.s[3]) || segHas(a.s, b.s[0], b.s[1]) || segHas(a.s, b.s[2], b.s[3]))) joins++;
  for (const b of laid) for (const p of env.pts) if (p.k !== b.k && segHas(b.s, p.x, p.y)) joins++;
  return { set, add, joins };
}

/** A path for a new wire between two points, clear of other nets where it can be (points, corner by corner). */
function routeNew(circ, a, b, { env = null, far = 8 } = {}) {
  if (!env) { env = new RouteEnv(circ); for (const c of circ.components) env.addComp(c); for (const w of circ.wires) env.addWire(wireSeg(w), env.at(w.x1, w.y1)); }
  const keyOf = (p) => (env.pts.find((q) => q.x === p[0] && q.y === p[1]) || env.segs.map((q) => segHas(q.s, p[0], p[1]) && q).find(Boolean) || { k: env.at(p[0], p[1]) }).k;     // (as joined by now)
  const ka = keyOf(a), kb = keyOf(b);
  if (ka === kb) return { pts: [], clean: true, env, k: ka };
  const before = [env.pts.map((p) => p.k), env.segs.map((s) => s.k)];
  if (kb !== ka) { for (const p of env.pts) if (p.k === kb) p.k = ka; for (const s of env.segs) if (s.k === kb) s.k = ka; }      // (one net from now on)
  const top = pickRoute(env, routesBetween(a, b, null, far), a, b, ka), pts = top[1].filter((p, i, q) => !i || p[0] !== q[i - 1][0] || p[1] !== q[i - 1][1]);
  const over = env.over;
  env.over = 0; const clean = env.cost(pts, ka) < 10; env.over = over;         // (joins nothing it shouldn't)
  if (clean) env.addPath(pts, ka);
  else { env.pts.forEach((p, i) => { p.k = before[0][i]; }); env.segs.forEach((s, i) => { s.k = before[1][i]; }); }
  return { pts, clean, env, k: ka, kb };
}

/* ---------- laying out what the AI adds (js/nova.js) ---------- */

/** Turn or mirror a part (change: does it), its wires following its terminals. */
function turnPart(circ, c, change) {
  const from = termPos(c), plan = planMove(circ, new Set([c.id]));
  change(c);
  const to = termPos(c), pt = (m) => { const k = from.findIndex((p) => p[0] === m[0] && p[1] === m[1]); return k >= 0 && to[k] ? to[k] : m; };
  applyMovePlan(circ, plan, 0, 0, { pt, seg: (s) => [...pt([s[0], s[1]]), ...pt([s[2], s[3]])], comp: (q) => q });
}
/** Change a part so that its pins are others, or elsewhere (change: does it). What hangs on a pin (a wire with a label or a ground) goes along
    with it; wires that lead on to other parts are drawn anew; what is on a pin that is gone goes too. */
function reshapePart(circ, c, change) {
  const keep = JSON.stringify([circ.components.map((q) => [q.x, q.y, q.rot]), circ.wires.map((w) => [w.x1, w.y1, w.x2, w.y2])]), comps = circ.components.slice(), wires = circ.wires.slice(), props = { ...c.props }, was = pinGroups(circ, c);
  const back = () => { const [C, W] = JSON.parse(keep); circ.components = comps.slice(); circ.wires = wires.slice(); comps.forEach((q, i) => { [q.x, q.y, q.rot] = C[i]; }); wires.forEach((w, i) => { [w.x1, w.y1, w.x2, w.y2] = W[i]; }); c.props = { ...props }; };
  reshapeOnce(circ, c, change, false); if (!was || !pinJoins(was, pinGroups(circ, c))) return;
  back(); reshapeOnce(circ, c, change, true);                 // (drawn as wires it would join what doesn't belong together: net labels instead)
}
const pinKeyOf = (c, k) => { const d = TYPES[c.type], n = termName(c, k); return n == null ? String(k) : d.pinKey ? d.pinKey(n) : n; };
/** Which pins are joined: each pin's net; a pin nothing is on has none. */
function pinGroups(circ) {
  let net; try { net = buildNetlist({ ...circ }); } catch { return null; } const m = new Map();
  for (const q of circ.components) if (TYPES[q.type] && termsOf(q).length > 1) termPos(q).forEach(([x, y], k) => { const p = net.points.get(x + ',' + y); m.set(`${q.id}.${pinKeyOf(q, k)}`, !p || p.lone || p.deg < 2 ? null : p.g ? 'g' + p.g[0] : 'n' + p.node); }); return m;
}
/** Are pins joined now that weren't? (A pin that is new, or had nothing on it, is to be on its own.) */
function pinJoins(was, now) {
  if (!now) return false; const by = new Map(); for (const [pin, n] of now) if (n !== null) { const o = was.get(pin) ?? '?' + pin; if (by.has(n) && by.get(n) !== o) return true; by.set(n, o); } return false;
}
function reshapeOnce(circ, c, change, labels) {
  const d = TYPES[c.type], namesOf = (q) => { const n = new Map(); return termsOf(q).map((_, k) => { const s = d.pinKey ? d.pinKey(termName(q, k)) : termName(q, k) || String(k), i = n.get(s) || 0; n.set(s, i + 1); return s + '#' + i; }); };
  const from = termPos(c), A = namesOf(c), next = { ...c, props: { ...c.props } }; change.call(null); const after = { ...c, props: { ...c.props } }; c.props = next.props;
  const to = termPos(after), B = namesOf(after), own = new Set(from.map((p) => p.join())), segs = new Map(circ.wires.map((w) => [w, wireSeg(w)]));
  const single = (q) => termsOf(q).length === 1 && !q.locked, at = new Map(); for (const q of circ.components) if (q !== c) for (const p of termPos(q)) { const k = p.join(); if (!at.has(k)) at.set(k, []); at.get(k).push(q); }
  /** What is joined to a point: { wires, parts, free: nothing but labels and grounds }. */
  const hang = (p0) => {
    const W = new Set(), Q = new Set(), seen = new Set(), todo = [p0]; let free = true;
    while (todo.length) {
      const p = todo.pop(), k = p.join(); if (seen.has(k)) continue; seen.add(k); if (p !== p0 && own.has(k)) free = false;
      for (const q of at.get(k) || []) if (single(q)) Q.add(q); else free = false;
      for (const [w, s] of segs) if (!W.has(w) && ((s[0] === p[0] && s[1] === p[1]) || (s[2] === p[0] && s[3] === p[1]) || segHas(s, p[0], p[1]))) { W.add(w); todo.push([s[0], s[1]], [s[2], s[3]]); for (const pt of at.keys()) { const [x, y] = pt.split(',').map(Number); if (segHas(s, x, y)) todo.push([x, y]); } for (const v of segs.values()) for (const e of [[v[0], v[1]], [v[2], v[3]]]) if (segHas(s, e[0], e[1])) todo.push(e); }
    }
    return { W, Q, free };
  };
  const drop = new Set(), along = [], named = [], hung = from.map(hang), joined = (h) => h.W.size || h.Q.size;
  /* Grown into something next to it, it steps aside, as little as it has to. */
  const mine = new Set(hung.filter((h) => h.free).flatMap((h) => [...h.W, ...h.Q])), box0 = worldBox(c), hits = (p, q, m = 0) => p[0] < q[2] + m && p[2] > q[0] - m && p[1] < q[3] + m && p[3] > q[1] - m;
  const others = circ.components.filter((q) => q !== c && !mine.has(q)).map((q) => ({ b: worldBox(q), t: termPos(q) })), wires = circ.wires.filter((w) => !mine.has(w) && !hung.some((h) => h.W.has(w))).map(wireSeg);
  /* Where what hangs on a pin comes to: with the pin, and turned with it when the pin goes to another side. */
  const edge = (p, b) => [[b[2] - p[0], 0], [b[3] - p[1], 1], [p[0] - b[0], 2], [p[1] - b[1], 3]].sort((q, r) => q[0] - r[0])[0][1], box1 = worldBox(after), turns = from.map((p, k) => { const j = B.indexOf(A[k]); return j < 0 ? 0 : (edge(to[j], box1) - edge(p, box0) + 4) & 3; });
  const taken = (k, t, x, y) => { let a = x - from[k][0], b = y - from[k][1]; for (let i = 0; i < turns[k]; i++) [a, b] = [-b, a]; return [t[0] + a, t[1] + b]; };
  const clear = (dx, dy) => {
    const t = termPos({ ...after, x: c.x + dx, y: c.y + dy }), b = worldBox({ ...after, x: c.x + dx, y: c.y + dy }), pts = t.slice(), segsOf = [];
    from.forEach((p, k) => { const j = B.indexOf(A[k]), h = hung[k]; if (j < 0 || !h.free) return; for (const w of h.W) segsOf.push([...taken(k, t[j], w.x1, w.y1), ...taken(k, t[j], w.x2, w.y2)]); for (const q of h.Q) pts.push(taken(k, t[j], ...termPos(q)[0])); });
    const on = (s, x, y) => segHas(s, x, y); if (others.some((o) => (hits(b, o.b) && !hits(box0, o.b)) || o.t.some(([x, y]) => pts.some((p) => p[0] === x && p[1] === y && !own.has(p.join())) || segsOf.some((s) => on(s, x, y))))) return false;
    return !wires.some((s) => pts.some((p) => on(s, p[0], p[1])) || segsOf.some((q) => on(q, s[0], s[1]) || on(q, s[2], s[3])) || hits(b, [Math.min(s[0], s[2]), Math.min(s[1], s[3]), Math.max(s[0], s[2]), Math.max(s[1], s[3])], -0.1) && !hits(box0, [Math.min(s[0], s[2]), Math.min(s[1], s[3]), Math.max(s[0], s[2]), Math.max(s[1], s[3])], -0.1));
  };
  const grew = B.some((n) => !A.includes(n)), shift = !grew || clear(0, 0) ? [0, 0] : (() => { for (let r = 1; r <= 80; r++) for (const [x, y] of [[-r, 0], [0, -r], [0, r], [r, 0]]) if (clear(x, y)) return [x, y]; return [0, 0]; })();
  after.x = c.x + shift[0]; after.y = c.y + shift[1]; to.forEach((p) => { p[0] += shift[0]; p[1] += shift[1]; });
  if (labels) from.forEach((p, k) => {
    const j = B.indexOf(A[k]), h = hung[k]; if (!h.W.size) return; const own1 = [...h.Q].filter((q) => q.type !== 'netlabel'), tag = [...h.Q].find((q) => q.type === 'netlabel'), name = tag?.props.name || `${c.name || TYPES[c.type].name} ${termName(c, k) || k + 1}`;
    if (h.free) { for (const o of [...h.W, ...h.Q]) drop.add(o); if (j >= 0) named.push({ j, name: own1.length && !tag ? null : name, parts: own1.slice(0, 1).map((q) => ({ type: q.type, props: { ...q.props }, name: q.name })) }); return; }
    // (its wire goes as far as it leads to nothing else; there it gets the same label)
    let q = p; for (let guard = 0; guard < 200; guard++) { const L = [...h.W].filter((w) => !drop.has(w) && ((w.x1 === q[0] && w.y1 === q[1]) || (w.x2 === q[0] && w.y2 === q[1]))); if (L.length !== 1 || (guard && at.has(q.join())) || [...h.W].some((w) => w !== L[0] && !drop.has(w) && segHas(segs.get(w), ...q))) break; const w = L[0], e = w.x1 === q[0] && w.y1 === q[1] ? [w.x2, w.y2] : [w.x1, w.y1]; if ([...at.keys()].some((t) => { const [x, y] = t.split(',').map(Number); return (x !== e[0] || y !== e[1]) && (x !== q[0] || y !== q[1]) && segHas(segs.get(w), x, y); }) || [...h.W].some((v) => v !== w && !drop.has(v) && [[v.x1, v.y1], [v.x2, v.y2]].some(([x, y]) => (x !== e[0] || y !== e[1]) && segHas(segs.get(w), x, y)))) break; drop.add(w); q = e; }
    if (q === p) return; named.push({ at: q, name }); if (j >= 0) named.push({ j, name });
  });
  else from.forEach((p, k) => {
    const j = B.indexOf(A[k]); if (j >= 0 && to[j][0] === p[0] && to[j][1] === p[1]) return; const h = hung[k]; if (!joined(h)) return;
    if (j < 0) { if (h.free) for (const o of [...h.W, ...h.Q]) drop.add(o); else for (const w of h.W) if ((w.x1 === p[0] && w.y1 === p[1]) || (w.x2 === p[0] && w.y2 === p[1])) drop.add(w); }
    else if (h.free) along.push({ ...h, at: (x, y) => taken(k, to[j], x, y), turn: turns[k], k: 'hang' + k });
  });
  const moved = new Set(along.flatMap((h) => [...h.W, ...h.Q])), keep = (l) => l.filter((o) => !drop.has(o) && !moved.has(o)), back = (l, kind) => l.push(...along.flatMap((h) => [...h[kind]]));
  circ.wires = keep(circ.wires); circ.components = keep(circ.components);
  const plan = planMove(circ, new Set([c.id])); c.props = after.props; c.x = after.x; c.y = after.y;
  for (const h of along) { for (const w of h.W) { [w.x1, w.y1] = h.at(w.x1, w.y1); [w.x2, w.y2] = h.at(w.x2, w.y2); plan.env?.addWire(wireSeg(w), h.k); } for (const q of h.Q) { const [x, y] = termPos(q)[0], [nx, ny] = h.at(x, y); if (q.type === 'netlabel') q.rot = ((q.rot || 0) + h.turn) & 3; const [mx, my] = termPos(q)[0]; q.x += nx - mx; q.y += ny - my; } }
  if (plan.mpins) for (const m of plan.mpins) m.at = B.map((n) => { const i = A.indexOf(n); return i >= 0 && m.at[i] != null ? m.at[i] : 'pin ' + n; });
  const pt = (m) => { const k = from.findIndex((p) => p[0] === m[0] && p[1] === m[1]), j = k < 0 ? -1 : B.indexOf(A[k]); return j >= 0 ? to[j] : m; };
  applyMovePlan(circ, plan, 0, 0, { pt, seg: (s) => [...pt([s[0], s[1]]), ...pt([s[2], s[3]])], comp: (q) => q });
  back(circ.wires, 'W'); back(circ.components, 'Q');
  const put = (type, x, y, rot, props, name) => circ.components.push({ id: uid(), type, x, y, rot, flip: false, props: { ...defaultProps(type), ...props }, ...(name ? { name } : {}) });
  for (const o of named) {
    if (o.at) { put('netlabel', o.at[0], o.at[1], 0, { name: o.name }); continue; }
    const [x, y] = to[o.j], q = edge(to[o.j], worldBox(c)), e = [x + [1, 0, -1, 0][q], y + [0, 1, 0, -1][q]]; circ.wires.push({ id: uid(), x1: x, y1: y, x2: e[0], y2: e[1] }); if (o.name) put('netlabel', e[0], e[1], q, { name: o.name }); for (const r of o.parts || []) put(r.type, e[0], e[1], 0, r.props, r.name);
  }
}
function applyMovePlan(circ, plan, dx, dy, pos = null) {
  const r = routeMove(plan, dx, dy, pos);
  for (const [w, s] of r.set) [w.x1, w.y1, w.x2, w.y2] = s;
  for (const s of r.add) circ.wires.push({ id: uid(), x1: s[0], y1: s[1], x2: s[2], y2: s[3] });
}

/*
 * Put down parts and connect them. added: parts already in circ, where they were asked to be; joins:
 * [[end, end]…], an end being { c, k } (a part's k-th terminal) or { x, y }. Parts that lie on something,
 * or touch what they aren't to be joined to, move to the nearest free place (parts put terminal to
 * terminal move together). Then each connection is routed clear of everything else; one that can't be
 * is made with a pair of net labels, or a ground. Returns what is still wrong, as texts.
 */
function layOut(circ, added, joins) {
  const isPart = (e) => !!e.c, posOf = (e) => (isPart(e) ? termPos(e.c)[e.k] : [e.x, e.y]);
  const all = new Set(added), same = (p, q) => p && q && p[0] === q[0] && p[1] === q[1];
  // Points that are nothing but a corner between terminals: what they join is joined directly.
  const old = { ...circ, components: circ.components.filter((c) => !all.has(c)) };
  const ends = joins.map((j) => Object.assign(j.map((e) => {
    if (isPart(e)) return e;
    for (const c of circ.components) { const k = termPos(c).findIndex((p) => same(p, [e.x, e.y])); if (k >= 0) return { c, k }; }
    return e;
  }), { net: j.net }));
  const id = (e) => (isPart(e) ? e.c.id + '.' + e.k : e.x + ',' + e.y), up = new Map();
  const root = (a) => { while (up.has(a) && up.get(a) !== a) a = up.get(a); return a; };
  const free = new Map(), list = [];
  for (const j of ends) {
    up.set(root(id(j[0])), root(id(j[1])));
    const f = j.find((e) => !isPart(e) && !old.wires.some((w) => segHas(wireSeg(w), e.x, e.y)));
    if (!f) { list.push(j); continue; }
    let a = free.get(id(f)); if (!a) free.set(id(f), a = { at: f, to: [] });
    a.to.push(j[0] === f ? j[1] : j[0]);
  }
  for (const { at, to } of free.values()) {
    const real = to.filter((e) => !free.has(id(e))), loose = to.filter((e) => free.has(id(e)));
    if (!loose.length && real.length > 1) for (let i = 1; i < real.length; i++) list.push([real[i - 1], real[i]]);
    else for (const e of to) list.push([at, e]);
  }
  const named = new Set(ends.flat().map(id));

  // Where the new parts go.
  const box = (c, g = 0) => { const b = worldBox(c); return [b[0] - g, b[1] - g, b[2] + g, b[3] + g]; };
  const hit = (a, b) => a[0] < b[2] - 0.05 && a[2] > b[0] + 0.05 && a[1] < b[3] - 0.05 && a[3] > b[1] + 0.05;
  const joined = (c, k, q, n) => root(c.id + '.' + k) === root(q.id + '.' + n) || !named.has(c.id + '.' + k) || !named.has(q.id + '.' + n);      // (these two may touch)
  const clash = (c, q, g) => {
    const tc = termPos(c), tq = termPos(q);
    let touch = false;
    for (let k = 0; k < tc.length; k++) for (let n = 0; n < tq.length; n++) if (same(tc[k], tq[n])) { if (!joined(c, k, q, n)) return true; touch = true; }
    if (TYPES[c.type].annotation && TYPES[q.type].annotation && c.type !== 'netlabel') return false;
    return hit(box(c, touch ? 0 : g), box(q));
  };
  const onWire = (c) => {
    const b = box(c), t = termPos(c);
    return old.wires.some((w) => hit([Math.min(w.x1, w.x2) - 0.1, Math.min(w.y1, w.y2) - 0.1, Math.max(w.x1, w.x2) + 0.1, Math.max(w.y1, w.y2) + 0.1], b) && !t.some((p) => same(p, [w.x1, w.y1]) || same(p, [w.x2, w.y2])))
      || t.some((p, k) => named.has(c.id + '.' + k) && old.wires.some((w) => segHas(wireSeg(w), p[0], p[1])));
  };
  const groups = [], done = new Set();
  for (const c of added) {
    if (done.has(c)) continue;
    const g = [c]; done.add(c);
    for (let i = 0; i < g.length; i++) for (const q of added) if (!done.has(q) && !clash(g[i], q, 0) && termPos(g[i]).some((p) => termPos(q).some((r) => same(p, r)))) { done.add(q); g.push(q); }
    groups.push(g);
  }
  const placed = [...old.components], shifted = new Set();
  groups.sort((a, b) => (a.length === 1 && termPos(a[0]).length === 1) - (b.length === 1 && termPos(b[0]).length === 1));     // (grounds and rails last, by the parts they belong to)
  for (const g of groups) {
    const at = g.map((c) => [c.x, c.y]), bad = (gap) => g.some((c) => onWire(c) || placed.some((q) => clash(c, q, gap)));
    // A ground or a rail stays in line with the pin it is for.
    const lone = g.length === 1 && termPos(g[0]).length === 1 ? g[0] : null;
    const mate = lone && list.map(([a, b]) => (a.c === lone ? b : b.c === lone ? a : null)).filter((e) => e && isPart(e) && placed.includes(e.c)).sort((a, b) => { const d = (e) => { const p = posOf(e); return Math.hypot(p[0] - lone.x, p[1] - lone.y); }; return d(a) - d(b); })[0];
    if (bad(0) || (mate && shifted.has(mate.c))) {
      const pin = mate && posOf(mate);
      const tries = [];
      for (let dx = -24; dx <= 24; dx++) for (let dy = -24; dy <= 24; dy++) if (dx || dy) tries.push([pin ? 3 * Math.abs(at[0][0] + dx - pin[0]) + Math.abs(at[0][1] + dy - pin[1]) + 0.1 * Math.hypot(dx, dy) + (lone.type === 'ground' ? (at[0][1] + dy < pin[1] ? 9 : 0) : at[0][1] + dy > pin[1] ? 9 : 0) : Math.hypot(dx, dy), dx, dy]);
      tries.sort((a, b) => a[0] - b[0]);
      let ok = false;
      for (const [, dx, dy] of tries) { g.forEach((c, i) => { c.x = at[i][0] + dx; c.y = at[i][1] + dy; }); if (!bad(1)) { ok = true; break; } }
      if (!ok) g.forEach((c, i) => { [c.x, c.y] = at[i]; }); else g.forEach((c) => shifted.add(c));
    }
    placed.push(...g);
  }

  // The wires, the shortest first.
  const env = new RouteEnv(circ);
  env.over = 4;
  for (const c of circ.components) env.addComp(c);
  for (const w of circ.wires) env.addWire(wireSeg(w), env.at(w.x1, w.y1));
  const want = new Map(), top = (a) => { while (want.has(a) && want.get(a) !== a) a = want.get(a); return a; };
  for (const [a, b] of list) { const p = posOf(a), q = posOf(b); if (p && q) want.set(top(env.at(...p)), top(env.at(...q))); }
  for (const c of circ.components) for (const [m, n] of TYPES[c.type].joins?.(c) || []) { const t = termPos(c); want.set(top(env.at(...t[m])), top(env.at(...t[n]))); }      // (pins that are one inside the part)
  const far = ([a, b]) => { const p = posOf(a), q = posOf(b); return p && q ? Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) : 0; };
  let num = 0;
  const mine = new Set(), called = new Set(circ.components.filter((c) => c.type === 'netlabel').map((c) => c.props.name));
  const label = (p, name) => circ.components.push({ id: uid(), type: 'netlabel', x: p[0], y: p[1], rot: 0, flip: false, props: { ...defaultProps('netlabel'), name } });
  for (const j of list.sort((x, y) => far(x) - far(y))) {
    const [a, b] = j;
    const p = posOf(a), q = posOf(b);
    if (!p || !q || same(p, q)) continue;
    const r = routeNew(circ, p, q, { env, far: 10 });
    if (r.clean) { for (let i = 0; i + 1 < r.pts.length; i++) circ.wires.push({ id: uid(), x1: r.pts[i][0], y1: r.pts[i][1], x2: r.pts[i + 1][0], y2: r.pts[i + 1][1] }); continue; }
    if (r.k === 'n0' || r.kb === 'n0') { const [x, y] = r.k === 'n0' ? q : p; circ.components.push({ id: uid(), type: 'ground', x, y, rot: 0, flip: false, props: defaultProps('ground') }); }
    else {
      const has = (k) => circ.components.find((c) => c.type === 'netlabel' && env.pts.some((t) => t.x === c.x && t.y === c.y && t.k === k)), la = has(r.k), lb = has(r.kb);
      let name = (la || lb)?.props.name;
      if (!name && j.net && (mine.has(j.net) || !called.has(j.net))) mine.add(name = j.net);                     // (the net's own name)
      if (!name) do name = 'N' + ++num; while (circ.components.some((c) => c.type === 'netlabel' && c.props.name === name));
      if (!la || la.props.name !== name) label(p, name);
      if (!lb || lb.props.name !== name) label(q, name);
    }
    for (const t of [...env.pts, ...env.segs]) if (t.k === r.kb) t.k = r.k;
  }

  // As asked? Nothing joined that wasn't to be, nothing left open.
  const now = new RouteEnv(circ), seen = new Map(), wrong = new Set(), nm = (c, k) => `${c.name || TYPES[c.type].name}.${termName(c, k) || k + 1}`;
  for (const c of circ.components) termPos(c).forEach(([x, y], k) => {
    const n = now.at(x, y), w = env.net?.points.has(x + ',' + y) ? top(env.at(x, y)) : null;
    if (w === null) return;
    const s = seen.get(n);
    if (!s) seen.set(n, { w, by: nm(c, k) }); else if (s.w !== w) wrong.add(`${s.by} and ${nm(c, k)} got joined`);
  });
  for (const [a, b] of list) { const p = posOf(a), q = posOf(b); if (p && q && now.at(...p) !== now.at(...q)) wrong.add(`${isPart(a) ? nm(a.c, a.k) : id(a)} and ${isPart(b) ? nm(b.c, b.k) : id(b)} are not connected`); }
  return [...wrong];
}

/*
 * One wire per straight run. Wires in one line that touch or overlap become one, except where
 * something else joins there (a pin, another wire's end, a wire across): cut there, they stay as
 * they were joined. A run left in pieces looks whole, but each of its hidden ends would join any wire
 * laid across it. Returns whether anything changed. skip(id): wires to leave alone.
 */
function tidyWires(circ, skip = () => false) {
  const before = circ.wires.length;
  circ.wires = circ.wires.filter((w) => w.x1 !== w.x2 || w.y1 !== w.y2);
  let changed = circ.wires.length !== before;
  const pins = new Set();
  for (const c of circ.components) for (const [x, y] of termPos(c)) pins.add(x + ',' + y);
  const lines = new Map();
  for (const w of circ.wires) { const d = wireDir(w); if (!d) continue; const k = d + (d === 'h' ? w.y1 : w.x1); let a = lines.get(k); if (!a) lines.set(k, a = []); a.push(w); }
  const drop = new Set(), more = [];
  for (const [k, list] of lines) {
    if (list.length < 2) continue;
    const h = k[0] === 'h', at = +k.slice(1), lo = (w) => (h ? Math.min(w.x1, w.x2) : Math.min(w.y1, w.y2)), hi = (w) => (h ? Math.max(w.x1, w.x2) : Math.max(w.y1, w.y2));
    list.sort((a, b) => lo(a) - lo(b));
    for (let i = 0; i < list.length;) {
      const run = [list[i]];
      let end = hi(list[i]);
      while (++i < list.length && lo(list[i]) <= end) { run.push(list[i]); end = Math.max(end, hi(list[i])); }
      if (run.length < 2 || run.some((w) => skip(w.id))) continue;
      const cuts = [...new Set(run.flatMap((w) => [lo(w), hi(w)]))].sort((a, b) => a - b);
      const joint = (v) => { const x = h ? v : at, y = h ? at : v; return pins.has(x + ',' + y) || circ.wires.some((w) => !run.includes(w) && segHas(wireSeg(w), x, y)); };
      const apart = (v) => { const e = run.filter((w) => lo(w) === v || hi(w) === v); return e.length === run.filter((w) => lo(w) <= v && hi(w) >= v).length && new Set(e.map((w) => JSON.stringify(w.g || []))).size > 1; };      // (two groups' wires meeting)
      const keep = cuts.filter((v, n) => n === 0 || n === cuts.length - 1 || joint(v) || apart(v));
      if (keep.length - 1 === run.length && run.every((w) => keep.indexOf(hi(w)) === keep.indexOf(lo(w)) + 1)) continue;
      changed = true;
      const free = new Set(run);
      for (let n = 0; n + 1 < keep.length; n++) {
        const a = keep[n], b = keep[n + 1];
        let w = null, most = 0;
        for (const q of free) { const o = Math.min(b, hi(q)) - Math.max(a, lo(q)); if (o > most) { most = o; w = q; } }
        if (w) { free.delete(w); w._next = [a, b]; } else more.push({ id: uid(), ...(h ? { x1: a, y1: at, x2: b, y2: at } : { x1: at, y1: a, x2: at, y2: b }) });
      }
      for (const w of run) {
        if (free.has(w)) { drop.add(w); continue; }
        const [a, b] = w._next; delete w._next;
        if (h) { w.x1 = a; w.x2 = b; } else { w.y1 = a; w.y2 = b; }
      }
    }
  }
  if (drop.size || more.length) circ.wires = [...circ.wires.filter((w) => !drop.has(w)), ...more];
  return changed;
}
