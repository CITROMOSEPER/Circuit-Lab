'use strict';
// Share links: the whole circuit packed into the part of a link after "#c=".
//
// The fragment never leaves the browser (it is not sent to any server), so the circuit stays
// between the people who have the link, and the link keeps working forever: whoever opens it gets
// the circuit even when the sharer is long gone. A live session adds "&r=<room>" to the same link:
// while the sharer (or anyone else) is in the room, the receiver joins them and edits live; when
// nobody is there, the receiver simply has the circuit from the link.
//
// To keep links short the circuit is written compactly (only the properties that differ from a
// part's defaults), then deflated and written as base64url. Pictures are left out: they would make
// links far too long.

const Share = (() => {
  const b64url = (u8) => {
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const MAX = 32 * 1024 * 1024;

  async function deflate(bytes) {
    if (typeof CompressionStream === 'undefined') return null;
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  }
  async function inflate(bytes) {
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const parts = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX) { reader.cancel().catch(() => {}); throw new Error('the circuit in the link is too large'); }
      parts.push(value);
    }
    const out = new Uint8Array(total);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }

  /** circuit file object -> compact object (v 2) */
  function compact(d) {
    const comps = (d.components || []).filter((c) => TYPES[c.type]).map((c) => {
      const def = defaultProps(c.type), props = {};
      for (const p of TYPES[c.type].props) if ('old' in p) delete def[p.key];             // (always said: a link without it is from before)
      for (const k in c.props || {}) if (c.props[k] !== def[k]) props[k] = c.props[k];
      const row = [c.id, c.type, c.x, c.y, (c.rot & 3) | (c.flip ? 4 : 0)];
      if (Object.keys(props).length || c.name || c.sheet) row.push(props);
      if (c.name || c.sheet) row.push(c.name || '');
      if (c.sheet) row.push(c.sheet);                      // (what is inside: a hierarchical sheet, an FPGA's schematic)
      return row;
    });
    const out = { v: 2, c: comps, w: (d.wires || []).map((w) => [w.id, w.x1, w.y1, w.x2, w.y2]) };
    if (d.title) out.t = d.title;
    if (d.board && d.board.kind === 'sheet') out.b = [d.board.name, d.board.orient === 'portrait' ? 1 : 0, d.board.offPage ? 1 : 0, ...(d.board.name === 'Custom' ? [d.board.pw, d.board.ph] : [])];
    if (d.parts && Object.keys(d.parts).length) out.p = d.parts;
    if (d.settings) out.s = d.settings;
    if (d.scope && d.scope.traces && d.scope.traces.length) out.sc = d.scope;
    return out;
  }
  /** compact object (or an older plain circuit) -> circuit file object */
  function expand(o) {
    if (!o || o.v !== 2) return o;                  // version 1 links held the plain circuit
    return {
      title: o.t || '',
      board: o.b ? normalizeBoard({ kind: 'sheet', name: o.b[0], orient: o.b[1] ? 'portrait' : 'landscape', offPage: !!o.b[2], pw: o.b[3], ph: o.b[4] }) : { kind: 'infinite' },
      components: (o.c || []).map((r) => ({ id: r[0], type: r[1], x: r[2], y: r[3], rot: r[4] & 3, flip: !!(r[4] & 4), props: TYPES[r[1]] ? savedProps(r[1], r[5]) : { ...(r[5] || {}) }, name: r[6] || undefined, ...(r[7] && typeof r[7] === 'object' ? { sheet: r[7] } : {}) })),
      ...(o.p && typeof o.p === 'object' ? { parts: o.p } : {}),
      wires: (o.w || []).map((r) => ({ id: r[0], x1: r[1], y1: r[2], x2: r[3], y2: r[4] })),
      pictures: [],
      settings: o.s,
      scope: o.sc,
    };
  }

  async function encode(d) {
    const bytes = new TextEncoder().encode(JSON.stringify(compact(d)));
    const z = await deflate(bytes);
    return z ? 'z' + b64url(z) : 'j' + b64url(bytes);
  }
  async function decode(code) {
    const kind = code[0];
    const bytes = unb64url(code.slice(1));
    const text = kind === 'z' ? new TextDecoder().decode(await inflate(bytes)) : new TextDecoder().decode(bytes);
    const data = expand(JSON.parse(text));
    if (!data || !Array.isArray(data.components)) throw new Error('not a circuit');
    return data;
  }

  /** The part of a link after "#": circuit and/or room. */
  function parseHash(hash) {
    const h = String(hash || '').replace(/^#/, '');
    const q = new URLSearchParams(h);
    return { c: q.get('c') || '', r: q.get('r') || '' };
  }
  /** A link someone pasted, or a room code -> { c, r } or null. */
  function parseLink(text) {
    const t = String(text || '').trim();
    if (!t) return null;
    const i = t.indexOf('#');
    if (i >= 0) { const p = parseHash(t.slice(i)); return p.c || p.r ? p : null; }
    const room = WB.p2p && WB.p2p.roomOf(t);
    return room ? { c: '', r: room } : null;
  }
  const site = () => (location.protocol.startsWith('http') ? location.origin + location.pathname : location.href.split('#')[0]);
  const link = (code, room) => `${site()}#${code ? 'c=' + code : ''}${code && room ? '&' : ''}${room ? 'r=' + encodeURIComponent(room) : ''}`;

  return { encode, decode, parseHash, parseLink, link, site };
})();
