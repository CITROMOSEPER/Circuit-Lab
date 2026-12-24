'use strict';
// The Wi-Fi module for the Arduinos: an ESP-01 (ESP8266) on its adapter board, with Espressif's AT commands on its serial port. What it does
// goes over the app's own network (js/net.js, Lan) in whole packets, like an ESP32's, so the two can reach each other, and a page of an
// Arduino's own server can be seen in the app.

/** A machine on the network with a small TCP/IP of its own. on: { open(l), data(l), end(l) }. Nothing is lost here, so nothing is sent twice but the first call. */
class NetHost {
  constructor(id, mac, name, on) { this.on = on; this.inbox = []; this.links = []; this.serving = 0; this.ports = 50000 + Math.floor(Math.random() * 9000); this.node = { id, mac, name, ip: '', push: (u) => { if (this.inbox.length < 400) this.inbox.push(u); } }; }
  get ip() { return this.node.ip; }
  up() { Lan.join(this.node); this.node.ip = Lan.lease(this.node); }
  down() { for (const l of this.links) if (l) l.state = 'gone'; this.links = []; this.inbox.length = 0; Lan.leave(this.node.id); this.node.ip = ''; }
  send(dst, proto, body) {
    const h = [0x45, 0, ...w16(20 + body.length), 0, 0, 0x40, 0, 64, proto, 0, 0, ...ip4(this.ip), ...ip4(dst)], c = Lan.sum(h); h[10] = c >> 8; h[11] = c & 255;
    const to = dst.startsWith('192.168.4.') && Lan.byIp.get(dst)?.mac || Lan.MAC; Lan.from(this.node, Uint8Array.from([...to, ...this.node.mac, 8, 0, ...h, ...body]));
  }
  room(l) { return Math.max(0, 5840 - l.in.length); }
  seg(l, flags, data = []) {
    const syn = flags & 2, o = syn ? [2, 4, 5, 0xb4] : [], t = [...w16(l.my), ...w16(l.port), ...w32(l.snd >>> 0), ...w32(l.rcv >>> 0), (5 + o.length / 4) << 4, flags, ...w16(l.told = this.room(l)), 0, 0, 0, 0, ...o, ...data], c = Lan.sum([...ip4(this.ip), ...ip4(l.ip), 0, 6, ...w16(t.length), ...t]);
    t[16] = c >> 8; t[17] = c & 255; this.send(l.ip, 6, t);
  }
  /** Calls someone: the link, which opens later (on.open), or ends (on.end). */
  call(k, kind, ip, port, my) {
    const l = this.links[k] = { k, kind, ip, port, my: my || this.ports++, state: 'calling', snd: 7000, una: 7000, rcv: 0, win: 0, in: [], out: [], tries: 0, at: -1, got: 0 };
    if (kind === 'UDP') l.state = 'open'; return l;
  }
  write(l, bytes) {
    if (l.kind === 'UDP') { const u = [...w16(l.my), ...w16(l.port), ...w16(8 + bytes.length), 0, 0, ...bytes], c = Lan.sum([...ip4(this.ip), ...ip4(l.ip), 0, 17, ...w16(u.length), ...u]) || 65535; u[6] = c >> 8; u[7] = c & 255; this.send(l.ip, 17, u); return; }
    l.out.push(...bytes); this.flush(l);
  }
  flush(l) {
    if (l.state !== 'open') return;
    for (let n; l.out.length && (n = Math.min(l.out.length, 1400, l.win - ((l.snd - l.una) >>> 0))) > 0;) { this.seg(l, 0x18, l.out.splice(0, n)); l.snd = (l.snd + n) >>> 0; }
    if (l.ending && !l.out.length && !l.fin) { l.fin = true; this.seg(l, 0x11); l.snd = (l.snd + 1) >>> 0; }
  }
  /** Bytes that arrived, taken: the other side hears that there is room again. */
  read(l, n) { const b = l.in.splice(0, n); if (l.kind !== 'UDP' && l.state === 'open' && l.told < 1460 && this.room(l) >= 1460) this.seg(l, 0x10); return b; }
  close(l) { if (l.kind === 'UDP' || l.state === 'calling') { this.end(l); return; } l.ending = true; this.flush(l); this.end(l); }
  end(l) { if (l.over) return; l.over = true; if (!l.fin && l.state === 'open') { this.flush(l); } this.on.end(l); }
  /** Whatever came since, and the calls that nobody answered yet. t: the circuit's time. */
  tick(t) {
    for (const l of this.links) if (l?.state === 'calling' && !l.over && t - l.at > 1) { if (l.tries++ > 6) { l.state = 'gone'; this.end(l); continue; } l.at = t; this.seg(l, 2); }
    for (let u; (u = this.inbox.shift());) this.frame(u);
  }
  frame(u) {
    const type = be16(u, 12);
    if (type === 0x0806) {                                             // (who has this address?)
      if (be16(u, 20) === 1 && this.ip && ipText(u, 38) === this.ip) Lan.from(this.node, Uint8Array.from([...u.subarray(22, 28), ...this.node.mac, 8, 6, 0, 1, 8, 0, 6, 4, 0, 2, ...this.node.mac, ...ip4(this.ip), ...u.subarray(22, 32)]));
      return;
    }
    if (type !== 0x0800 || !this.ip) return;
    const p = u.subarray(14, 14 + be16(u, 16)), src = ipText(p, 12), b = p.subarray((p[0] & 15) * 4); if (ipText(p, 16) !== this.ip) return;
    if (p[9] === 1 && b[0] === 8) { const e = Uint8Array.from(b); e[0] = e[2] = e[3] = 0; const c = Lan.sum(e); e[2] = c >> 8; e[3] = c & 255; this.send(src, 1, [...e]); return; }
    const port = be16(b, 0), my = be16(b, 2);
    if (p[9] === 17) { const l = this.links.find((q) => q?.kind === 'UDP' && !q.over && q.my === my); if (l) this.take(l, b.subarray(8, be16(b, 4))); return; }
    if (p[9] !== 6) return;
    const fl = b[13], seq = be32(b, 4), ack = be32(b, 8), data = b.subarray((b[12] >> 4) * 4); let l = this.old?.find((q) => q.my === my && q.port === port && q.ip === src) || this.links.find((q) => q && q.kind !== 'UDP' && q.my === my && q.port === port && q.ip === src);
    if (fl & 2 && !(fl & 16)) {                                       // someone calls this one
      if (l && !l.over) { l.rcv = (seq + 1) >>> 0; return; }
      const k = [0, 1, 2, 3, 4].find((i) => !this.links[i] || (this.links[i].over && !this.links[i].in.length));
      l = { k, kind: 'TCP', ip: src, port, my, state: 'open', snd: 9000, una: 9000, rcv: (seq + 1) >>> 0, win: be16(b, 14), in: [], out: [], got: 0, served: true };
      if (my !== this.serving || k === undefined) { l.snd = 0; this.seg(l, 0x14); return; }
      this.links[k] = l; this.seg(l, 0x12); l.snd++; this.on.open(l); return;
    }
    if (!l) return;
    if (fl & 4) { l.state = 'gone'; this.end(l); return; }
    l.una = ack; l.win = be16(b, 14);
    if (l.state === 'calling') { if (!(fl & 2)) return; l.snd++; l.rcv = (seq + 1) >>> 0; l.state = 'open'; this.seg(l, 0x10); if (l.over) { l.ending = true; } else this.on.open(l); this.flush(l); return; }
    if (data.length) { if (seq === l.rcv) { l.rcv = (l.rcv + data.length) >>> 0; if (!l.over) this.take(l, data); } this.seg(l, 0x10); }
    if (fl & 1 && ((seq + data.length) >>> 0) === l.rcv) { l.rcv = (l.rcv + 1) >>> 0; this.seg(l, 0x10); l.ending = true; this.flush(l); this.end(l); return; }
    this.flush(l);
  }
  take(l, d) { for (const x of d) l.in.push(x); l.got += d.length; this.on.data(l, d.length); }
}

/* What it says to each command: as AT firmware 1.7 does, the one most of these modules have. A line's answer comes after a moment, a network's
   after the network has answered. */
const WM_BAUDS = ['9600', '19200', '38400', '57600', '115200'];
class AtModem {
  constructor(el) { this.el = el; this.text = new TextEncoder(); this.boot(0); }
  boot(t) { this.host?.down(); Object.assign(this, { echo: true, mux: false, passive: false, through: false, line: [], want: null, todo: [], busy: false, start: t, ready: false, joined: false, joining: null, calls: new Map(), sntp: false, zone: 0, mode: 1, piping: null, quiet: 0, max: 5 }); }
  get mac() { const h = parseInt(hashText(this.el.id), 36) >>> 0; return Uint8Array.from([0x5c, 0xcf, 0x7f, (h >>> 16) & 255, (h >>> 8) & 255, h & 255]); }
  raw(b) { for (const x of b) Wires.send(this.el, 0, x); }
  say(s) { this.raw(this.text.encode(s)); }
  ok() { this.say('\r\nOK\r\n'); this.busy = false; }
  no() { this.say('\r\nERROR\r\n'); this.busy = false; }
  after(t, f) { this.todo.push([this.now + t, f]); }
  id(l) { return this.mux ? l.k + ',' : ''; }
  /** Bytes from the Arduino. */
  feed(b, t) {
    this.now = t; this.last = t;
    if (this.want) {                                                    // what it is to send
      this.want.b.push(b); if (this.want.b.length < this.want.n) return;
      const { l, b: d } = this.want; this.want = null; this.say(`\r\nRecv ${d.length} bytes\r\n`);
      if (l.over) { this.no(); return; } this.host.write(l, d); this.after(0.003, () => { this.say('\r\nSEND OK\r\n'); this.busy = false; }); return;
    }
    if (this.piping) { this.pipe.push(b); return; }
    if (this.echo && this.ready) this.raw([b]);
    // (a command ends at its \n, not at the \r before it: an Uno's SoftwareSerial can't hear while it sends)
    if (b === 10) { const s = String.fromCharCode(...this.line).trim(); this.line = []; if (s && this.ready) this.command(s); } else if (this.line.length < 256) this.line.push(b);
  }
  tick(t) {
    this.now = t; const el = this.el;
    if (!this.ready) { if (t - this.start > 0.25) { this.ready = true; this.say('\r\nready\r\n'); } return; }
    for (let i = 0; i < this.todo.length;) if (this.todo[i][0] <= t) { const [, f] = this.todo.splice(i, 1)[0]; f(); } else i++;
    // (the bytes between two commands, sent on as they are: +++ by itself ends it)
    if (this.piping && this.pipe.length && (t - this.last > 0.02 || this.pipe.length > 1400)) { const b = this.pipe.splice(0); if (b.length === 3 && b.every((x) => x === 43)) this.piping = null; else if (!this.piping.over) this.host.write(this.piping, b); }
    if (this.joined && (String(el.c.props.ssid) !== this.joined[0] || String(el.c.props.pass) !== this.joined[1])) this.drop();
    this.host?.tick(t);
  }
  drop() { this.host?.down(); this.host = null; this.piping = null; if (this.joined) { this.joined = null; this.say('WIFI DISCONNECT\r\n'); } }
  join(ssid, pass) {
    if (this.joined) this.drop();
    const p = this.el.c.props, code = ssid !== String(p.ssid) ? 3 : String(p.pass) && pass !== String(p.pass) ? 2 : 0;
    if (code) { this.after(1, () => { this.say(`+CWJAP:${code}\r\n\r\nFAIL\r\n`); this.busy = false; }); return; }
    this.after(0.5, () => {
      this.joined = [ssid, String(p.pass)];
      const h = this.host = new NetHost(this.el.id, this.mac, this.el.c.name || 'ESP-01', {
        open: (l) => { this.say(`${this.id(l)}CONNECT\r\n`); if (this.calls.get(l)) { this.calls.delete(l); this.ok(); } },
        end: (l) => { if (this.calls.get(l)) { this.calls.delete(l); this.no(); } this.say(`${this.id(l)}CLOSED\r\n`); if (this.piping === l) this.piping = null; },
        data: (l, n) => {
          if (this.piping === l) { this.raw(h.read(l, l.in.length)); return; }
          if (this.passive) { this.say(`\r\n+IPD,${this.id(l)}${n}\r\n`); return; }
          while (l.in.length) { const b = h.read(l, 1460); this.say(`\r\n+IPD,${this.id(l)}${b.length}:`); this.raw(b); }
        },
      });
      h.up(); this.say('WIFI CONNECTED\r\nWIFI GOT IP\r\n'); this.ok();
    });
  }
  command(s) {
    // (one at a time, as the real one: the next is refused while the network is still being asked)
    if (this.busy) { this.say('\r\nbusy p...\r\n'); return; }
    this.busy = true; this.after(0.001, () => this.run(s));
  }
  link(k) { const l = this.host?.links[this.mux ? +k : 0]; return l && !l.over ? l : null; }
  run(s) {
    if (/^ATE[01]$/i.test(s)) { this.echo = s[3] === '1'; this.ok(); return; }
    if (/^AT$/i.test(s)) { this.ok(); return; }
    const m = s.match(/^AT\+([A-Z]+?)(?:_(?:CUR|DEF))?(\?|=\?|=(.*))?$/i), p = this.el.c.props; if (!m) { this.no(); return; }
    const name = m[1].toUpperCase(), ask = m[2] === '?', a = m[3] === undefined || m[2] === '=?' ? [] : [...m[3].matchAll(/"((?:\\.|[^"\\])*)"|([^,]+)|(?<=,)(?=,|$)/g)].map((q) => (q[1] !== undefined ? q[1].replace(/\\(.)/g, '$1') : q[2] ?? '')), h = this.host;
    const flag = (key, on = 1) => { if (ask) this.say(`+${name}:${+this[key]}\r\n`); else this[key] = +a[0] === on; this.ok(); };
    switch (name) {
      case 'RST': case 'RESTORE': this.ok(); this.after(0.05, () => { const t = this.now; this.boot(t); this.now = t; }); return;
      case 'GMR': this.say('AT version:1.7.4.0 (Circuit Lab)\r\n'); this.ok(); return;
      case 'UART': if (ask) this.say(`+UART:${this.el.st.baud},8,1,0,0\r\n`); else if (!WM_BAUDS.includes(a[0])) { this.no(); return; } this.ok(); if (!ask) this.after(0.02, () => { this.el.st.baud = +a[0]; }); return;
      case 'CWMODE': if (ask) this.say(`+CWMODE:${this.mode}\r\n`); else if (!/^[123]$/.test(a[0])) { this.no(); return; } else this.mode = +a[0]; this.ok(); return;
      case 'CWLAP': this.after(0.8, () => { this.say(`+CWLAP:(${String(p.pass) ? 3 : 0},"${p.ssid}",-48,"${macText(Lan.MAC)}",6)\r\n`); this.ok(); }); return;
      case 'CWJAP': if (ask) { this.say(this.joined ? `+CWJAP:"${this.joined[0]}","${macText(Lan.MAC)}",6,-48\r\n` : 'No AP\r\n'); this.ok(); } else this.join(a[0] || '', a[1] || ''); return;
      case 'CWQAP': this.ok(); this.drop(); return;
      case 'CIFSR': this.say(`+CIFSR:STAIP,"${h?.ip || '0.0.0.0'}"\r\n+CIFSR:STAMAC,"${macText(this.mac)}"\r\n`); this.ok(); return;
      case 'CIPSTA': if (ask) this.say(`+CIPSTA:ip:"${h?.ip || '0.0.0.0'}"\r\n+CIPSTA:gateway:"${Lan.IP}"\r\n+CIPSTA:netmask:"255.255.255.0"\r\n`); this.ok(); return;
      case 'CIPSTAMAC': this.say(`+CIPSTAMAC:"${macText(this.mac)}"\r\n`); this.ok(); return;
      case 'CIPMUX': if (!ask && (h?.links.some((l) => l && !l.over) || (h?.serving && a[0] === '0'))) { this.say('link is builded\r\n'); this.no(); return; } flag('mux'); return;
      case 'CIPMODE': flag('through'); return;
      case 'CIPRECVMODE': flag('passive'); return;
      case 'CIPSERVERMAXCONN': if (ask) this.say(`+CIPSERVERMAXCONN:${this.max}\r\n`); else this.max = clamp(+a[0] || 5, 1, 5); this.ok(); return;
      case 'CWAUTOCONN': case 'CWDHCP': case 'CIPSTO': case 'CIPDINFO': case 'CIPSSLSIZE': case 'SLEEP': case 'CWHOSTNAME': this.ok(); return;
      case 'CIPSTATUS': {
        const l = (h?.links || []).filter((q) => q && !q.over && q.state === 'open'); this.say(`STATUS:${!this.joined ? 5 : l.length ? 3 : 2}\r\n`);
        for (const q of l) this.say(`+CIPSTATUS:${q.k},"${q.kind}","${q.ip}",${q.port},${q.my},${q.served ? 1 : 0}\r\n`); this.ok(); return;
      }
      case 'CIPDOMAIN': { const ip = h && Lan.find(a[0]); if (!ip) { this.no(); return; } this.say(`+CIPDOMAIN:${ip}\r\n`); this.ok(); return; }
      case 'PING': { const ip = h && Lan.find(a[0]); if (!ip) { this.no(); return; } this.say('+4\r\n'); this.ok(); return; }
      case 'CIPSNTPCFG': if (!ask) { this.sntp = a[0] === '1'; this.zone = +a[1] || 0; } this.ok(); return;
      case 'CIPSNTPTIME': { const d = new Date(this.sntp && this.joined ? Date.now() + this.zone * 36e5 : 0).toUTCString().match(/(\w+), (\d+) (\w+) (\d+) ([\d:]+)/); this.say(`+CIPSNTPTIME:${d[1]} ${d[3]} ${d[2]} ${d[5]} ${d[4]}\r\n`); this.ok(); return; }
      case 'CIPSTART': {
        const [k, kind, host, port, my] = this.mux ? [+a[0], ...a.slice(1)] : [0, ...a], type = String(kind).toUpperCase(); if (!h || !['TCP', 'SSL', 'UDP'].includes(type) || !(k >= 0 && k < 5) || !(+port > 0)) { this.no(); return; }
        if (this.link(k)) { this.say('ALREADY CONNECTED\r\n'); this.no(); return; }
        const ip = Lan.find(host); if (!ip) { this.say('DNS Fail\r\n'); this.no(); return; }
        const l = h.call(k, type, ip, +port, type === 'UDP' ? +my : 0); if (type === 'UDP') { this.say(`${this.id(l)}CONNECT\r\n`); this.ok(); } else this.calls.set(l, true); return;
      }
      case 'CIPSEND': {
        if (m[2] === undefined) { const l = this.link(0); if (!this.through || this.mux || !l) { this.no(); return; } this.ok(); this.say('\r\n>'); this.piping = l; this.pipe = []; return; }
        const [k, n] = this.mux ? a : [0, a[0]], l = this.link(k); if (!l) { this.say('link is not valid\r\n'); this.no(); return; } if (!(+n > 0 && +n <= 2048)) { this.no(); return; }
        this.say('\r\nOK\r\n> '); this.want = { l, n: +n, b: [] }; return;
      }
      case 'CIPCLOSE': { if (this.mux && a[0] === '5') { for (const l of h?.links || []) if (l && !l.over) h.close(l); this.ok(); return; } const l = this.link(a[0]); if (!l) { this.no(); return; } h.close(l); l.in = []; this.ok(); return; }
      case 'CIPSERVER': if (!h || !this.mux) { this.no(); return; } h.serving = a[0] === '1' ? +(a[1] || 333) : 0; this.ok(); return;
      case 'CIPRECVLEN': this.say(`+CIPRECVLEN:${[0, 1, 2, 3, 4].map((i) => h?.links[i]?.in.length ?? -1).join()}\r\n`); this.ok(); return;
      case 'CIPRECVDATA': { const [k, n] = this.mux ? a : [0, a[0]], l = h?.links[+k]; if (!l?.in.length) { this.no(); return; } const b = h.read(l, clamp(+n || 1, 1, 2048)); this.say(`+CIPRECVDATA,${b.length}:`); this.raw(b); this.ok(); return; }
      default: this.no();
    }
  }
}

def('wifimodule', {
  name: 'Wi-Fi Module (ESP-01)', cat: 'Modules', prefix: 'WF', terms: [[-3, 4], [-1, 4], [1, 4], [3, 4]], termNames: ['VCC', 'GND', 'TXD', 'RXD'], box: [-4, -5, 4, 4], labelOff: [0, -5.4],
  desc: 'Wi-Fi for an Arduino: an ESP8266 with AT commands on its serial port, on an adapter for 5 V. The library WiFiEspAT speaks to it. Its network is in the app.',
  props: [{ key: 'ssid', label: 'Wi-Fi name', type: 'text', def: 'CircuitLab' }, { key: 'pass', label: 'Wi-Fi password', type: 'text', def: 'circuitlab' }, { key: 'baud', label: 'Baud rate', type: 'select', def: '9600', options: WM_BAUDS }],
  label: () => '',
  draw(g, c, el) {
    const f = g.fg, st = el?.st, on = st?.on, ip = on && st.ip;
    moduleBody(g, [-4, -5, 4, 3], this.termNames.map((n, k) => [n, ...this.terms[k]]), '');
    g.poly([[-2.6, -3], [-2.6, -4.4], [-1.6, -4.4], [-1.6, -3.3], [-0.6, -3.3], [-0.6, -4.4], [0.4, -4.4], [0.4, -3.3], [1.4, -3.3], [1.4, -4.4], [2.6, -4.4]], f, false);
    const w = ip ? 'rgb(10,132,255)' : f; for (const r of [0.7, 1.4, 2.1]) g.shape((x) => x.arc(0, 0.5, r, -Math.PI * 0.75, -Math.PI * 0.25), w); g.circle(0, 0.4, 0.18, w, w);
    g.text(ip || 'ESP-01', 0, 1.35, { size: 0.55, color: g.muted, rotate: true });
    if (on) g.glow(3, 1.4, 0.8, '255,80,70', 0.9); g.roundRect(2.7, 1.2, 0.64, 0.4, 0.08, f, on ? 'rgb(255,80,70)' : g.bg);
  },
  serial: () => [{ tx: 2, rx: 3 }], baud: (el) => (el.st?.on ? el.st.baud : 0),
  heard(el) { const st = el.st, q = st.sin?.[0]; if (!q?.length) return; for (const b of q.splice(0)) st.at?.feed(b, st.now); },
  init(el) { Object.assign(el.st, { on: false, now: 0, at: null, baud: 9600, set: '', ip: '' }); },
  connect(el, net) { Wires.connect(el, net); if (el.st.at) el.st.at.el = el; },
  stamp(el, S) { S.G(el.n[0], el.n[1], SUPPLY); S.G(el.n[2], el.n[0], 1e-3); S.G(el.n[3], el.n[0], 1e-6); },
  accept(el, S) {
    const st = el.st, i = (S.V(el.n[0]) - S.V(el.n[1])) * SUPPLY, on = powered(el, S, 0, 1); el.ti = [i, -i, 0, 0]; if (S.mode !== 'tran') return; st.now = S.t;
    if (st.set !== el.c.props.baud) { st.set = el.c.props.baud; st.baud = +st.set; }
    if (on !== st.on) { st.on = on; if (on) { st.at = new AtModem(el); st.at.boot(S.t); st.baud = +st.set; } else { st.at?.host?.down(); st.at = null; } }
    st.at?.tick(S.t); st.ip = st.at?.host?.ip || '';
  },
  scopes: [], measure: () => ({ v: 0, i: 0 }),
  readout: (el) => [['Wi-Fi', !el.st?.on ? 'off' : el.st.ip ? 'connected' : 'waiting'], ...(el.st?.ip ? [['Wi-Fi address', el.st.ip]] : [])],
  inspect(app, host, c) { app.actions(host, [['globe', 'Web page', () => app.openNet(c), 'wide']]); },
});
