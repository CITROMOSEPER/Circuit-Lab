'use strict';
// The simulated boards' radio: a Wi-Fi network that is only in the app, ESP-NOW and Bluetooth LE between the boards and modules of the circuit.
//
// Lan is the network: the boards' packets (whole Ethernet frames, as their own Wi-Fi chip sends them) go from one to the other, and to a router at
// 192.168.4.1, which gives addresses (DHCP), answers names (DNS) and the time (NTP), and stands for the internet. It has no way to send packets
// out of a web page, so what goes out is what a page may do: a web request (HTTP, and HTTPS through js/esp32.js's stand-in for TLS) becomes a fetch(),
// MQTT becomes a WebSocket to the brokers that have one. A site that doesn't let web pages read it can't be read here either. Nothing goes out
// before the user has allowed it (ask), never to the user's own network, and nothing of the user's goes along (no cookies, no referrer).
//
// Air is what needs no network: ESP-NOW messages and Bluetooth LE's connections, services and values, by meaning, not by radio waves.

const ip4 = (s) => s.split('.').map(Number), ipText = (b, i = 0) => `${b[i]}.${b[i + 1]}.${b[i + 2]}.${b[i + 3]}`, be16 = (b, i) => (b[i] << 8) | b[i + 1], be32 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const w16 = (v) => [(v >> 8) & 255, v & 255], w32 = (v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
const macText = (m) => [...m].map((x) => x.toString(16).padStart(2, '0')).join(':');

const Lan = {
  IP: '192.168.4.1', MAC: Uint8Array.from([0x26, 0x0a, 0xc4, 0, 0, 1]), nodes: new Map(), leases: new Map(), names: new Map(), byIp: new Map(), flows: new Map(), log: [], allowed: null, ports: 49152,
  /** A board on the network: { id, mac, push(frame) }. */
  join(node) { this.nodes.set(node.id, node); },
  leave(id) { const n = this.nodes.get(id); if (!n) return; this.nodes.delete(id); for (const [k, f] of this.flows) if (f.node === n) { f.dead = true; f.ws?.close(); this.flows.delete(k); } },
  note(text) { this.log.push([new Date(), text]); if (this.log.length > 200) this.log.shift(); this.changed?.(); },
  /** A frame from a board: to the others, and to the router. */
  from(node, u) {
    if (u.length < 14) return;
    const all = u[0] & 1, me = this.MAC.every((x, i) => u[i] === x);
    if (!me) for (const n of this.nodes.values()) if (n !== node && (all || n.mac.every((x, i) => u[i] === x))) n.push(u);
    if (all || me) this.router(node, u);
  },
  eth: (dst, type, body) => Uint8Array.from([...dst, ...Lan.MAC, ...w16(type), ...body]),
  sum(b, s = 0) { for (let i = 0; i < b.length; i += 2) s += (b[i] << 8) | (b[i + 1] || 0); while (s >> 16) s = (s & 65535) + (s >> 16); return ~s & 65535; },
  /** An IP packet to a board. */
  ip(node, src, dst, proto, body) {
    const h = [0x45, 0, ...w16(20 + body.length), 0, 0, 0x40, 0, 64, proto, 0, 0, ...ip4(src), ...ip4(dst)], c = this.sum(h); h[10] = c >> 8; h[11] = c & 255;
    node.push(this.eth(node.mac, 0x0800, [...h, ...body]));
  },
  udp(node, src, sp, dst, dp, data) {
    const u = [...w16(sp), ...w16(dp), ...w16(8 + data.length), 0, 0, ...data], c = this.sum([...ip4(src), ...ip4(dst), 0, 17, ...w16(u.length), ...u]) || 65535; u[6] = c >> 8; u[7] = c & 255;
    this.ip(node, src, dst, 17, u);
  },
  router(node, u) {
    const type = be16(u, 12);
    if (type === 0x0806 && be16(u, 20) === 1) {                                   // who has…? the router (and whoever isn't here: it leads there)
      const want = ipText(u, 38), from = ipText(u, 28); if (from !== '0.0.0.0') this.byIp.set(from, node);
      if (want === this.IP) node.push(this.eth(node.mac, 0x0806, [0, 1, 8, 0, 6, 4, 0, 2, ...this.MAC, ...ip4(want), ...u.subarray(22, 28), ...u.subarray(28, 32)]));
      return;
    }
    if (type !== 0x0800) return;
    const p = u.subarray(14, 14 + be16(u, 16)), hl = (p[0] & 15) * 4, src = ipText(p, 12), dst = ipText(p, 16), b = p.subarray(hl);
    if (src !== '0.0.0.0') this.byIp.set(src, node);
    if (p[9] === 17) {
      const sp = be16(b, 0), dp = be16(b, 2), d = b.subarray(8, be16(b, 4));
      if (dp === 67) this.dhcp(node, d); else if (dp === 53 && (dst === this.IP || !dst.startsWith('192.168.4.'))) this.dns(node, src, sp, dst, d); else if (dp === 123) this.ntp(node, src, sp, dst, d);
    } else if (p[9] === 1 && b[0] === 8 && !dst.startsWith('192.168.4.2') && dst !== '255.255.255.255') { const e = Uint8Array.from(b); e[0] = 0; e[2] = e[3] = 0; const c = this.sum(e); e[2] = c >> 8; e[3] = c & 255; this.ip(node, dst, src, 1, e); } else if (p[9] === 6) this.tcp(node, src, dst, b);
  },
  leaseOf(node) { const key = macText(node.mac); if (!this.leases.has(key)) { const used = new Set(this.leases.values()); let n = 2; while (used.has(`192.168.4.${n}`)) n++; this.leases.set(key, `192.168.4.${n}`); } return this.leases.get(key); },
  /** An address for one that has no DHCP of its own (js/wifi.js). */
  lease(node) { const ip = this.leaseOf(node); this.byIp.set(ip, node); this.note(`${node.name} joined: ${ip}`); return ip; },
  /** The address of a name (or of an address), or null. */
  find(name) { name = String(name || '').toLowerCase(); if (/^\d+\.\d+\.\d+\.\d+$/.test(name)) return name; const bare = name.replace(/\.(local|lan)$/, ''); return this.names.get(name) || this.names.get(bare) || (/^(router|gateway)$/.test(bare) ? this.IP : bare === name && /\./.test(name) ? this.addressOf(name) : null); },
  dhcp(node, d) {
    const opt = {}; for (let i = 240; i < d.length && d[i] !== 255;) { if (!d[i]) { i++; continue; } opt[d[i]] = d.subarray(i + 2, i + 2 + d[i + 1]); i += 2 + d[i + 1]; }
    const kind = opt[53]?.[0]; if (kind !== 1 && kind !== 3) return;
    const ip = this.leaseOf(node); if (opt[12]) this.names.set(new TextDecoder().decode(opt[12]).toLowerCase(), ip);
    const ask = opt[50] ? ipText(opt[50]) : ip, type = kind === 1 ? 2 : ask === ip ? 5 : 6, o = [53, 1, type, 54, 4, ...ip4(this.IP), 51, 4, ...w32(86400), 1, 4, 255, 255, 255, 0, 3, 4, ...ip4(this.IP), 6, 4, ...ip4(this.IP), 255];
    const r = [2, 1, 6, 0, ...d.subarray(4, 8), 0, 0, d[10], d[11], 0, 0, 0, 0, ...ip4(type === 6 ? '0.0.0.0' : ip), ...ip4(this.IP), 0, 0, 0, 0, ...d.subarray(28, 44), ...new Array(192).fill(0), 0x63, 0x82, 0x53, 0x63, ...o];
    this.udp(node, this.IP, 67, '255.255.255.255', 68, r); if (type === 5) { this.byIp.set(ip, node); node.ip = ip; this.note(`${node.name || macText(node.mac)} joined: ${ip}`); }
  },
  /* Names of the internet get an address of their own here (198.18.…, which is nobody's): the router keeps which name it stands for. */
  hosts: new Map(), hostOf: new Map(),
  addressOf(name) { if (!this.hostOf.has(name)) { const n = this.hostOf.size + 1, ip = `198.18.${n >> 8}.${n & 255}`; this.hostOf.set(name, ip); this.hosts.set(ip, name); } return this.hostOf.get(name); },
  dns(node, src, sp, dst, d) {
    let i = 12; const l = []; while (d[i] && i < d.length) { l.push(new TextDecoder().decode(d.subarray(i + 1, i + 1 + d[i]))); i += d[i] + 1; }
    const name = l.join('.').toLowerCase(), type = be16(d, i + 1), q = d.subarray(12, i + 5), known = this.find(name);
    const ok = known && type === 1, r = [d[0], d[1], 0x81, known ? 0x80 : 0x83, 0, 1, 0, ok ? 1 : 0, 0, 0, 0, 0, ...q, ...(ok ? [0xc0, 12, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, ...ip4(known)] : [])];
    this.udp(node, dst, 53, src, sp, r);
  },
  /** The time: this computer's. */
  ntp(node, src, sp, dst, d) {
    const t = Date.now() / 1000 + 2208988800, s = Math.floor(t), f = Math.floor((t - s) * 2 ** 32), T = [...w32(s >>> 0), ...w32(f >>> 0)];
    this.udp(node, dst, 123, src, sp, [0x24, 2, 6, 0xec, 0, 0, 0, 1, 0, 0, 0, 1, 0x4c, 0x4f, 0x43, 0x4c, ...T, ...(d.length >= 48 ? d.subarray(40, 48) : new Array(8).fill(0)), ...T, ...T]);
  },

  /* ---- TCP: this end of a connection. Nothing is lost on this network, so there is nothing to send again. ---- */
  tcp(node, src, dst, b) {
    const sp = be16(b, 0), dp = be16(b, 2), key = `${src}:${sp}>${dst}:${dp}`, fl = b[13], seq = be32(b, 4), ack = be32(b, 8), data = b.subarray((b[12] >> 4) * 4); let f = this.flows.get(key);
    if (fl & 4) { if (f) { this.flows.delete(key); f.dead = true; f.ws?.close(); f.onEnd?.(true); } return; }
    if (fl & 2 && !(fl & 16)) {                                                        // it opens one: to the internet, or to the router's own page
      f = { key, node, me: dst, my: dp, it: src, its: sp, rcv: (seq + 1) >>> 0, snd: 1000, una: 1000, win: be16(b, 14), out: [], n: 0, open: true };
      const serve = dst === this.IP ? (dp === 80 ? 'home' : null) : this.hosts.has(dst) || !this.isPrivate(dst) ? (dp === 80 || dp === 8080 || dp === 443 ? 'web' : dp === 1883 || dp === 8883 ? 'mqtt' : null) : null;
      if (!serve) { this.seg(f, 0x14, [], 0, f.rcv); if (dst !== this.IP) this.note(`${this.hosts.get(dst) || dst}:${dp} can’t be reached from a web page (only HTTP, HTTPS, MQTT and NTP can)`); return; }
      this.flows.set(key, f); f.serve = serve; f.host = this.hosts.get(dst) || dst; f.got = new Uint8Array(0);
      this.seg(f, 0x12, []); f.snd++; if (serve === 'mqtt') this.mqtt(f); return;
    }
    if (!f) { if (!(fl & 4)) this.seg({ node, me: dst, my: dp, it: src, its: sp, win: 0 }, 0x14, [], ack, (seq + data.length + (fl & 1)) >>> 0); return; }
    if (fl & 16) { f.una = ack; f.win = be16(b, 14); if (f.wait && fl & 2) { f.wait = false; f.rcv = (seq + 1) >>> 0; this.seg(f, 0x10, []); f.onOpen?.(); return; } }
    if (data.length && seq === f.rcv) { f.rcv = (f.rcv + data.length) >>> 0; this.seg(f, 0x10, []); this.arrived(f, data); } else if (data.length) this.seg(f, 0x10, []);
    if (fl & 1 && ((seq + data.length) >>> 0) === f.rcv) { f.rcv = (f.rcv + 1) >>> 0; f.half = true; this.seg(f, 0x10, []); f.ws?.close(); if (f.onEnd) f.onEnd(false); if (f.serve !== 'web' || !f.busy) this.close(f); }
    this.flush(f);
    if (f.fin && f.half && f.una === f.snd) this.flows.delete(f.key);
  },
  seg(f, flags, data, seq = f.snd, ack = f.rcv) {
    const syn = flags & 2, o = syn ? [2, 4, 5, 0xb4] : [], t = [...w16(f.my), ...w16(f.its), ...w32(seq >>> 0), ...w32(ack >>> 0), (5 + o.length / 4) << 4, flags, 0x7f, 0xff, 0, 0, 0, 0, ...o, ...data], c = this.sum([...ip4(f.me), ...ip4(f.it), 0, 6, ...w16(t.length), ...t]);
    t[16] = c >> 8; t[17] = c & 255; this.ip(f.node, f.me, f.it, 6, t);
  },
  /** Bytes to the board: as many as it has room for, the rest as it reads. */
  send(f, u) { if (f.dead || f.fin) return; f.out.push(u instanceof Uint8Array ? u : new TextEncoder().encode(u)); this.flush(f); },
  close(f) { f.ending = true; this.flush(f); },
  flush(f) {
    while (f.out.length && !f.dead) {
      const room = f.win - ((f.snd - f.una) >>> 0), q = f.out[0]; if (room <= 0) return;
      const n = Math.min(room, 1400, q.length); this.seg(f, 0x18, q.subarray(0, n)); f.snd = (f.snd + n) >>> 0; if (n < q.length) f.out[0] = q.subarray(n); else f.out.shift();
    }
    if (f.ending && !f.fin && !f.dead && !f.wait) { f.fin = true; this.seg(f, 0x11, []); f.snd = (f.snd + 1) >>> 0; }
  },
  /** A connection from here to a server on a board. */
  connect(ip, port, on) {
    const node = this.byIp.get(ip); if (!node) return null;
    const my = this.ports++, f = { key: `${ip}:${port}>${this.IP}:${my}`, node, me: this.IP, my, it: ip, its: port, rcv: 0, snd: 5000, una: 5000, win: 0, out: [], wait: true, got: new Uint8Array(0), ...on };
    if (this.ports > 65000) this.ports = 49152; this.flows.set(f.key, f); f.snd++; let n = 0; const ask = () => { if (!f.wait || f.dead) return; this.seg(f, 2, [], 5000, 0); if (++n < 12) setTimeout(ask, 1000); }; ask(); return f;          // (asked again: the board may still be starting)
  },
  arrived(f, data) {
    if (f.onData) { f.onData(data); return; }
    if (f.serve === 'mqtt') { if (f.ws?.readyState === 1) f.ws.send(data.slice()); else (f.early ||= []).push(data.slice()); return; }
    const g = new Uint8Array(f.got.length + data.length); g.set(f.got); g.set(data, f.got.length); f.got = g;
    for (let r; (r = httpMessage(f.got, true));) { f.got = f.got.slice(r.used); this.request(f, r); }
  },

  /* ---- the internet, as far as a page can go ---- */
  isPrivate: (h) => /^(localhost|.*\.local|.*\.localhost|.*\.internal|.*\.lan|\[.*|0\.|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(h) || !/[.]/.test(h),
  /** May the circuit's boards use the internet? Asked once for each circuit that is opened. */
  async may(host) { if (this.isPrivate(host)) { this.note(`${host} is on your own network: the simulated boards can’t reach it`); return false; } if (this.allowed === null) this.allowed = this.ask ? this.ask(host) : Promise.resolve(false); return this.allowed; },
  async request(f, r) {
    const say = (code, text, body, type = 'text/plain; charset=utf-8') => { const b = body instanceof Uint8Array ? body : new TextEncoder().encode(body); this.send(f, `HTTP/1.1 ${code} ${text}\r\nContent-Type: ${type}\r\nContent-Length: ${b.length}\r\nConnection: close\r\n\r\n`); if (r.method !== 'HEAD') this.send(f, b); f.busy = false; this.close(f); };
    if (f.serve === 'home') { say(200, 'OK', `<!doctype html><title>Circuit Lab</title><h1>Circuit Lab’s network</h1><ul>${[...this.leases.values()].map((ip) => `<li>${ip}</li>`).join('')}</ul>`, 'text/html; charset=utf-8'); return; }
    const host = (r.headers.host || f.host).replace(/:\d+$/, ''), url = `https://${host}${r.path.startsWith('/') ? r.path : '/' + r.path}`; f.busy = true;
    if (!await this.may(host)) { say(403, 'Forbidden', 'Circuit Lab: the internet isn’t allowed for this circuit.'); return; }
    const keep = {}; for (const [k, v] of Object.entries(r.headers)) if (/^(accept|content-type|authorization|x-[\w-]+|api-?key)$/i.test(k)) keep[k] = v;
    try {
      const a = await fetch(url, { method: r.method, headers: keep, body: ['GET', 'HEAD'].includes(r.method) ? undefined : r.body, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' }), b = new Uint8Array(await a.arrayBuffer());
      this.note(`${r.method} ${host}${r.path.split('?')[0]}: ${a.status}, ${b.length} B`); say(a.status, a.statusText || 'OK', b, a.headers.get('content-type') || 'application/octet-stream');
    } catch { this.note(`${host} didn’t answer, or doesn’t let web pages read it (CORS)`); say(502, 'Bad Gateway', `Circuit Lab: ${host} didn't answer, or doesn't let web pages read it (CORS).`); }
  },
  /* The brokers that also listen to web pages: MQTT's own bytes, over a WebSocket. */
  BROKERS: { 'broker.hivemq.com': 'wss://broker.hivemq.com:8884/mqtt', 'test.mosquitto.org': 'wss://test.mosquitto.org:8081/mqtt', 'broker.emqx.io': 'wss://broker.emqx.io:8084/mqtt' },
  async mqtt(f) {
    const url = this.BROKERS[f.host]; f.onEnd = () => f.ws?.close();
    if (!url) { this.note(`${f.host}: the MQTT brokers that can be reached are ${Object.keys(this.BROKERS).join(', ')}`); this.close(f); return; }
    if (!await this.may(f.host)) { this.close(f); return; }
    if (f.dead) return;
    const ws = f.ws = new WebSocket(url, 'mqtt'); ws.binaryType = 'arraybuffer';
    ws.onopen = () => { this.note(`MQTT: ${f.host}`); for (const d of f.early || []) ws.send(d); f.early = null; }; ws.onmessage = (e) => this.send(f, new Uint8Array(e.data)); ws.onclose = () => this.close(f); ws.onerror = () => this.note(`${f.host} didn’t answer`);
  },
  /** A web page from a board's own server: { status, type, body }, or null when it doesn't answer. */
  page(ip, { method = 'GET', path = '/', body = '', type = '' } = {}, wait = 15000) {
    return new Promise((done) => {
      let got = new Uint8Array(0), end = false; const fin = (v) => { if (end) return; end = true; clearTimeout(tm); done(v); }, tm = setTimeout(() => { fin(null); if (f) { f.dead = true; this.flows.delete(f.key); } }, wait);
      const f = this.connect(ip, 80, { onOpen: () => { const b = new TextEncoder().encode(body); this.send(f, `${method} ${path} HTTP/1.1\r\nHost: ${ip}\r\nConnection: close\r\nAccept: */*\r\n${type ? `Content-Type: ${type}\r\n` : ''}${b.length || method !== 'GET' ? `Content-Length: ${b.length}\r\n` : ''}\r\n`); if (b.length) this.send(f, b); },
        onData: (d) => { const g = new Uint8Array(got.length + d.length); g.set(got); g.set(d, got.length); got = g; const m = httpMessage(got, false); if (m) { fin(m); this.close(f); } },
        onEnd: () => { const m = httpMessage(got, false, true); fin(m || (got.length ? { status: 200, headers: {}, body: got } : null)); if (f) this.close(f); } });
      if (!f) fin(null);
    });
  },
};
/** A whole HTTP request (ask) or answer in these bytes: { method, path | status, headers, body, used }, or null while some is missing. end: no more will come. */
function httpMessage(u, ask, end = false) {
  let n = -1; for (let i = 0; i + 1 < u.length; i++) { if (u[i] === 10 && u[i + 1] === 10) { n = i + 2; break; } if (u[i] === 13 && u[i + 1] === 10 && u[i + 2] === 13 && u[i + 3] === 10) { n = i + 4; break; } }
  if (n < 0) return null;
  const [first, ...l] = new TextDecoder().decode(u.subarray(0, n)).trim().split(/\r?\n/), h = {}; for (const x of l) { const k = x.indexOf(':'); if (k > 0) h[x.slice(0, k).trim().toLowerCase()] = x.slice(k + 1).trim(); }
  const w = first.split(' '), size = +h['content-length']; let body = u.subarray(n), used = u.length;
  if (/chunked/i.test(h['transfer-encoding'] || '')) {
    const parts = []; let i = n; for (;;) { let e = i; while (e < u.length && u[e] !== 10) e++; if (e >= u.length) { if (!end) return null; break; } const k = parseInt(new TextDecoder().decode(u.subarray(i, e)), 16) || 0; i = e + 1; if (!k) { i += 2; break; } if (i + k > u.length && !end) return null; parts.push(u.subarray(i, i + k)); i += k + 2; }
    body = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of parts) { body.set(p, o); o += p.length; } used = Math.min(i, u.length);
  } else if (Number.isFinite(size)) { if (body.length < size && !end) return null; body = body.slice(0, size); used = n + size; } else if (ask) { body = new Uint8Array(0); used = n; } else if (!end) return null;
  return ask ? { method: w[0], path: w[1] || '/', headers: h, body, used } : { status: +w[1] || 200, headers: h, body, used };
}

/* ---------- ESP-NOW and Bluetooth LE ---------- */

/* A node: { id, mac, name, now(from, bytes): an ESP-NOW message, or absent; ble(event, …): what its Bluetooth stack says }.
   Its Bluetooth side, kept here: node.b = { on, adv, resp, open (may be connected to), scan, atts: [{ h, kind: 's' | 'c' | 'd', uuid, flags, end, value }], conns: Map(its number → { peer, no }) }. */
const EV = { centralIn: 1, centralOut: 2, written: 3, seen: 5, scanned: 6, peerIn: 7, peerOut: 8, service: 9, services: 10, char: 11, chars: 12, desc: 13, descs: 14, read: 15, readDone: 16, writeDone: 17, notify: 18, indicate: 19, indicated: 20, mtu: 21 };
const Air = {
  nodes: new Map(),
  join(n) { n.b = { on: false, adv: null, atts: [], conns: new Map(), next: 0 }; this.nodes.set(n.id, n); },
  leave(id) { const n = this.nodes.get(id); if (!n) return; for (const no of [...n.b.conns.keys()]) this.drop(n, no); this.nodes.delete(id); },
  /** An ESP-NOW message: whether someone took it. */
  now(from, mac, data) { const all = mac.every((x) => x === 255); let ok = all; for (const n of this.nodes.values()) if (n !== from && n.now && (all || n.mac.every((x, i) => x === mac[i]))) { if (n.now(from.mac, data)) ok = true; } return ok; },
  addr: (n) => Uint8Array.from([...n.mac.slice(0, 5), (n.mac[5] + 2) & 255]),                    // (a chip's Bluetooth address is its own plus two)
  see(who, n) { const b = n.b; who.ble(EV.seen, 0, this.addr(n), b.open ? 0 : 3, -45, b.adv); if (b.resp?.length) who.ble(EV.seen, 0, this.addr(n), 4, -45, b.resp); },
  advertise(n, adv, resp, open) { const b = n.b; b.adv = adv; b.resp = resp; b.open = open; if (adv) for (const m of this.nodes.values()) if (m !== n && m.b.on && m.b.scan) this.see(m, n); },
  scan(n, on) { n.b.scan = on; if (on) for (const m of this.nodes.values()) if (m !== n && m.b.on && m.b.adv) this.see(n, m); },
  link(n, no) { const c = n.b.conns.get(no); return c ? c.peer : null; },
  /** One connects to another that advertises. */
  connect(n, addr) {
    const p = [...this.nodes.values()].find((m) => m !== n && m.b.on && m.b.adv && m.b.open && this.addr(m).every((x, i) => x === addr[i])); if (!p) return false;
    const a = n.b.next++, z = p.b.next++; n.b.conns.set(a, { peer: p, no: z }); p.b.conns.set(z, { peer: n, no: a }); p.b.adv = null;
    p.ble(EV.centralIn, { u16: z }, 0, this.addr(n)); n.ble(EV.peerIn, { u16: a }, 0, this.addr(p)); n.b.conns.get(a).mine = true; return true;
  },
  drop(n, no) { const c = n.b.conns.get(no); if (!c) return false; n.b.conns.delete(no); c.peer.b.conns.delete(c.no); n.ble(c.mine ? EV.peerOut : EV.centralOut, { u16: no }, 0, this.addr(c.peer)); c.peer.ble(c.mine ? EV.centralOut : EV.peerOut, { u16: c.no }, 0, this.addr(n)); return true; },
  att: (n, h) => n.b.atts.find((a) => a.h === h),
  /** A value a client writes at the other end of its connection. */
  write(n, no, h, data) { const c = n.b.conns.get(no), a = c && this.att(c.peer, h); if (!a) return false; a.value = a.append ? Uint8Array.from([...a.value, ...data]).slice(-512) : data; c.peer.ble(EV.written, { u16: c.no }, { u16: h }); return true; },
  notify(n, no, h, data, sure) { const c = n.b.conns.get(no), a = this.att(n, h); if (!c || !a) return false; c.peer.ble(sure ? EV.indicate : EV.notify, { u16: c.no }, { u16: h }, data || a.value); if (sure) n.ble(EV.indicated, { u16: no }, { u16: h }, 0); return true; },
};

/* ---------- the app's side ---------- */
const NetMixin = {
  buildNet() {
    Lan.ask = (host) => this.confirm(`A board in this circuit wants to use the internet (${host}). Allow it, for as long as this circuit is open?`, 'Allow');
    const go = () => this.netPage($('#np-path').value); $('#np-go').onclick = go; $('#np-path').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); go(); } });
    // (what the page asks for: its links, forms and fetch() calls go to the board)
    addEventListener('message', async (e) => {
      const f = $('#np-frame'), m = e.data; if (e.source !== f.contentWindow || !m || m.net !== 1 || !this.netFor) return;
      if (m.go) { this.netPage(m.go, m); return; }
      const r = await Lan.page(this.netFor.st.ip, { method: m.method, path: m.path, body: m.body, type: m.type }); f.contentWindow?.postMessage({ net: 2, id: m.id, status: r?.status || 0, body: r ? new TextDecoder().decode(r.body) : '', type: r?.headers['content-type'] || '' }, '*');
    });
    Lan.changed = () => { if ($('#netpage').classList.contains('open')) this.netLog(); };
  },
  /** A board's own web page, in a window. */
  openNet(c) { this.netFor = this.elOf(c); $('#np-path').value = '/'; $('#np-frame').srcdoc = ''; this.netLog(); this.openSheet('#netpage'); if (this.netFor?.st.ip) this.netPage('/'); else $('#np-note').textContent = 'The board isn’t on the network yet.'; },
  netLog() { const h = $('#np-log'); h.textContent = Lan.log.slice(-12).map(([t, s]) => `${t.toLocaleTimeString()}  ${s}`).join('\n'); h.hidden = !Lan.log.length; h.scrollTop = 1e6; },
  async netPage(path, { method = 'GET', body = '', type = '' } = {}) {
    const el = this.netFor, ip = el?.st.ip; if (!ip) return; path = '/' + String(path || '/').replace(/^(https?:\/\/[^/]*)?\/*/, '');
    $('#np-ip').textContent = 'http://' + ip; $('#np-path').value = path; $('#np-note').textContent = 'Waiting for the board…'; if (!this.running && this.analysisCfg().mode === 'tran') this.setRunning(true);
    const r = await Lan.page(ip, { method, path, body, type }); if (this.netFor !== el) return;
    $('#np-note').textContent = r ? '' : 'The board didn’t answer: does its program have a web server on port 80?'; if (!r) return;
    if (r.status >= 300 && r.status < 400 && r.headers.location) { this.netPage(r.headers.location); return; }
    const text = new TextDecoder().decode(r.body), html = /html/i.test(r.headers['content-type'] || '') || /^\s*</.test(text) ? text : `<pre>${escapeHtml(text)}</pre>`;
    // The page runs in a frame of its own that can do nothing but show itself and ask this window; it can't reach the app or the internet.
    $('#np-frame').srcdoc = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:"><script>(${NET_FRAME})()</script>${html}`;
  },
};
/* What runs in that frame before the page's own scripts. */
const NET_FRAME = `function(){
  const to=(m)=>parent.postMessage({net:1,...m},'*'), wait=new Map(); let n=0;
  addEventListener('message',(e)=>{const m=e.data;if(e.source===parent&&m&&m.net===2){const w=wait.get(m.id);wait.delete(m.id);if(w)w(m)}});
  const path=(u)=>String(u&&u.url||u).replace(/^https?:\\/\\/[^/]*/,'')||'/';
  window.fetch=(u,o)=>new Promise((ok,no)=>{const id=++n;o=o||{};const b=o.body instanceof URLSearchParams?o.body.toString():o.body||'';wait.set(id,(m)=>m.status?ok(new Response(m.body,{status:m.status,headers:{'content-type':m.type||'text/plain'}})):no(new TypeError('no answer')));to({id,method:(o.method||'GET').toUpperCase(),path:path(u),body:String(b),type:(o.headers&&(o.headers['Content-Type']||o.headers['content-type']))||(b?'application/x-www-form-urlencoded':'')})});
  window.XMLHttpRequest=class{open(m,u){this.m=m;this.u=u}setRequestHeader(){}send(b){fetch(this.u,{method:this.m,body:b}).then(async(r)=>{this.readyState=4;this.status=r.status;this.responseText=this.response=await r.text();this.onreadystatechange&&this.onreadystatechange();this.onload&&this.onload()},()=>{this.readyState=4;this.status=0;this.onerror&&this.onerror()})}};
  addEventListener('click',(e)=>{const a=e.target.closest&&e.target.closest('a[href]');if(!a||e.defaultPrevented)return;const h=a.getAttribute('href');if(h[0]==='#')return;e.preventDefault();to({go:path(h)})});
  addEventListener('submit',(e)=>{if(e.defaultPrevented)return;e.preventDefault();const f=e.target,q=new URLSearchParams(new FormData(f,e.submitter)).toString(),p=path(f.getAttribute('action')||'/');if((f.method||'get').toLowerCase()==='post')to({go:p,method:'POST',body:q,type:'application/x-www-form-urlencoded'});else to({go:p.split('?')[0]+'?'+q})});
}`;
