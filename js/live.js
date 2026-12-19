'use strict';
// Live sessions: everyone who opened the same share link edits the same circuit, with the changes
// going straight between the browsers (js/p2p.js, from Whiteboard).
//
// Every part, wire and picture has an id and a version: a Lamport clock with the session as
// tie-breaker. A change sends the whole object as it is now; the newer version wins everywhere, and
// a deleted object leaves a tombstone so an older copy can't come back. When two people link up
// they swap everything they have, and both end up with the newest of each object. The circuit's
// settings, board and name travel the same way as one more object.
//
// Each browser runs its own simulation of the shared circuit. Undo only undoes your own steps.

const Live = (() => {
  const COLORS = ['#ff3b30', '#34c759', '#007aff', '#ff9500', '#af52de', '#ff2d55', '#30b0c7', '#ffcc00', '#5856d6', '#a2845e', '#00c7be'];
  let host = null, room = null, code = '', sid = '', clock = 0;
  let vers = new Map();          // id -> { t, p, dead }
  let known = new Map();         // id -> JSON of the object as last sent or received
  let metaV = { t: 0, p: '' }, metaKnown = '';
  const peers = new Map();       // peer id -> { name, at, t, color }
  const sentImages = new Set(), asked = new Set();
  let st = { peers: 0, connecting: 0, trackers: 0, failed: 0 };
  let flushT = 0, lastFlush = 0, ptrT = 0, ptr = null, ptrSent = 0, loading = false;

  const newer = (a, b) => !b || a.t > b.t || (a.t === b.t && a.p > b.p);
  const colorOf = (id) => { let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; };
  const on = () => !!room;

  function objects() {
    const c = host.circuit(), m = new Map();
    for (const o of c.components) m.set(o.id, { k: 'c', o });
    for (const o of c.wires) m.set(o.id, { k: 'w', o });
    for (const o of c.pictures || []) m.set(o.id, { k: 'p', o });
    return m;
  }
  const json = (k, o) => JSON.stringify(host.plain(k, o));

  /* ---- Joining and leaving ---- */
  async function start(r, opt = {}) {
    stop();
    code = r;
    sid = Math.random().toString(36).slice(2, 10);
    clock = 0; vers = new Map(); known = new Map(); sentImages.clear(); asked.clear(); peers.clear();
    for (const [id, { k, o }] of objects()) { vers.set(id, { t: 0, p: '' }); known.set(id, json(k, o)); }
    metaV = { t: 0, p: '' }; metaKnown = JSON.stringify(host.meta());
    loading = !!opt.joining;
    st = { peers: 0, connecting: 0, trackers: 0, failed: 0 };
    const ice = [];
    const t = host.turn();
    if (t && t.url) ice.push({ urls: t.url.split(/[\s,]+/).filter(Boolean), username: t.user || undefined, credential: t.pass || undefined });
    const my = room = { pending: true };
    host.status(status());
    let rm;
    try {
      rm = await WB.p2p.join(r, {
        ice,
        onPeer: (id) => { send({ k: 'hi', name: host.nickname() }, id); if (ptr) send({ k: 'ptr', at: ptr }, id); host.status(status()); },
        onLink: (id) => sendState(id),
        onLeave: (id) => { peers.delete(id); host.status(status()); host.redraw(); },
        onMessage: (id, m) => { if (room === rm) handle(id, m); },
        onStatus: (s) => { if (room === rm) { st = s; host.status(status()); } },
        onProgress: () => {},
      });
    } catch (e) { if (room === my) room = null; host.status(status()); throw e; }
    if (room !== my) { rm.leave(); return; }
    room = rm;
    host.status(status());
  }
  function stop() {
    if (room && room.leave) room.leave();
    room = null; code = '';
    clearTimeout(flushT); flushT = 0;
    peers.clear(); loading = false;
    host && host.status(status());
  }
  function status() {
    return { on: !!room, code, peers: st.peers || 0, connecting: st.connecting || 0, trackers: st.trackers || 0, failed: st.failed || 0, loading, people: [...peers.values()] };
  }

  /* ---- What I changed ---- */
  /** After any change (soon: during a drag, at most every 60 ms). */
  function changed(soon) {
    if (!room) return;
    if (soon) {
      if (flushT) return;
      const wait = Math.max(0, 60 - (performance.now() - lastFlush));
      flushT = setTimeout(flush, wait);
      return;
    }
    clearTimeout(flushT); flushT = 0;
    flush();
  }
  function flush() {
    flushT = 0; lastFlush = performance.now();
    if (!room || !room.send) return;
    const ops = [], now = objects();
    for (const [id, { k, o }] of now) {
      const s = json(k, o);
      if (known.get(id) === s) continue;
      known.set(id, s);
      const v = { t: ++clock, p: sid };
      vers.set(id, v);
      ops.push(op(id, k, o, v));
    }
    for (const id of [...known.keys()]) {
      if (now.has(id)) continue;
      known.delete(id);
      const v = { t: ++clock, p: sid, dead: true };
      vers.set(id, v);
      ops.push({ id, t: v.t, p: v.p, dead: 1 });
    }
    if (ops.length) send({ k: 'ops', ops });
    const m = JSON.stringify(host.meta());
    if (m !== metaKnown) { metaKnown = m; metaV = { t: ++clock, p: sid }; send({ k: 'meta', t: metaV.t, p: metaV.p, meta: host.meta() }); }
  }
  function op(id, k, o, v) {
    const out = { id, k, t: v.t, p: v.p, o: host.plain(k, o) };
    if (k === 'p' && o.img && !sentImages.has(o.img)) { const src = host.imageSrc(o.img); if (src) { out.src = src; sentImages.add(o.img); } }
    return out;
  }
  function send(m, to) { if (room && room.send) room.send(m, to); }
  function sendState(to) {
    if (!room || !room.send) return;
    flush();
    const items = [];
    for (const [id, { k, o }] of objects()) {
      const v = vers.get(id) || { t: 0, p: '' };
      const it = { id, k, t: v.t, p: v.p, o: host.plain(k, o) };
      if (k === 'p' && o.img) it.src = host.imageSrc(o.img);
      items.push(it);
    }
    for (const [id, v] of vers) if (v.dead) items.push({ id, t: v.t, p: v.p, dead: 1 });
    send({ k: 'state', items, meta: host.meta(), mt: metaV.t, mp: metaV.p }, to);
  }

  /* ---- What others changed ---- */
  const stamp = (t) => (Number.isFinite(t) && t >= 0 && t < 1e13 ? +t : 0);
  function handle(from, m) {
    if (!m || typeof m !== 'object') return;
    if (m.k === 'ops' && Array.isArray(m.ops)) apply(m.ops);
    else if (m.k === 'state' && Array.isArray(m.items)) {
      apply(m.items);
      if (m.meta) applyMeta({ t: stamp(m.mt), p: String(m.mp || ''), meta: m.meta });
      if (loading) { loading = false; host.status(status()); host.joined(); }
    } else if (m.k === 'meta' && m.meta) applyMeta({ t: stamp(m.t), p: String(m.p || ''), meta: m.meta });
    else if (m.k === 'hi') {
      const p = peers.get(from) || { color: colorOf(from) };
      p.name = String(m.name || '').slice(0, 32);
      peers.set(from, p);
      host.status(status());
    } else if (m.k === 'ptr') {
      const p = peers.get(from) || { color: colorOf(from), name: '' };
      p.at = Array.isArray(m.at) && m.at.length === 2 && m.at.every(Number.isFinite) ? [+m.at[0], +m.at[1]] : null;
      p.t = performance.now();
      peers.set(from, p);
      host.redraw();
    } else if (m.k === 'img?' && typeof m.key === 'string') {
      const src = host.imageSrc(m.key);
      if (src) send({ k: 'img', key: m.key, src }, from);
    } else if (m.k === 'img' && typeof m.key === 'string' && typeof m.src === 'string') {
      if (/^data:image\/(png|jpeg|webp|gif|bmp|svg\+xml);base64,/.test(m.src)) host.addImage(m.key, m.src);
    }
  }
  function apply(list) {
    const changes = [];
    for (const it of list) {
      if (!it || typeof it.id !== 'string' || it.id.length > 64) continue;
      const v = { t: stamp(it.t), p: String(it.p || '') };
      if (it.dead) v.dead = true;
      if (!newer(v, vers.get(it.id))) continue;
      clock = Math.max(clock, v.t);
      vers.set(it.id, v);
      if (v.dead) { known.delete(it.id); changes.push({ id: it.id, dead: true }); continue; }
      if (!['c', 'w', 'p'].includes(it.k) || !it.o || typeof it.o !== 'object') continue;
      if (it.k === 'p' && it.o.img) {
        if (it.src && typeof it.src === 'string' && /^data:image\//.test(it.src)) host.addImage(it.o.img, it.src);
        else if (!host.imageSrc(it.o.img) && !asked.has(it.o.img)) { asked.add(it.o.img); send({ k: 'img?', key: it.o.img }); }
      }
      const obj = host.accept(it.k, { ...it.o, id: it.id });
      if (!obj) continue;
      known.set(it.id, json(it.k, obj));
      changes.push({ id: it.id, k: it.k, o: obj });
    }
    if (changes.length) host.applyRemote(changes);
  }
  function applyMeta(m) {
    if (!newer({ t: m.t, p: m.p }, metaV)) return;
    metaV = { t: m.t, p: m.p };
    clock = Math.max(clock, m.t);
    host.applyMeta(m.meta);
    metaKnown = JSON.stringify(host.meta());
  }

  /* ---- Pointers ---- */
  function pointer(at) {
    if (!room) return;
    ptr = at ? [Math.round(at[0] * 100) / 100, Math.round(at[1] * 100) / 100] : null;
    const now = performance.now();
    if (now - ptrSent > 50) { ptrSent = now; send({ k: 'ptr', at: ptr }); return; }
    clearTimeout(ptrT);
    ptrT = setTimeout(() => { ptrSent = performance.now(); send({ k: 'ptr', at: ptr }); }, 50);
  }
  function people() {
    const now = performance.now();
    return [...peers.values()].map((p) => ({ name: p.name, color: p.color, at: p.at && now - (p.t || 0) < 30000 ? p.at : null }));
  }
  function hello() { send({ k: 'hi', name: host.nickname() }); }

  return { init: (h) => { host = h; }, start, stop, on, changed, pointer, people, hello, status, code: () => code };
})();
