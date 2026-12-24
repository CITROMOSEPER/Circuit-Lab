'use strict';
// The ESP32 (a DevKit board): Espressif's own emulator (js/vendor/esp-emu) running MicroPython, joined to the circuit.
//
// It is the real firmware on an emulated chip. The chip tells of each change of a pin with its time to the nanosecond, so as with the other boards (js/mcu.js)
// the solver's step ends exactly there; it runs at most a few microseconds ahead of the circuit, so what it reads is that much old. Its bus (cosim: small
// protobuf messages, put together here by hand) carries pin levels, voltages for the ADC, I²C transactions and serial bytes. What the emulator doesn't
// say is read from the chip's registers: which pins are outputs, their pulls, and the two DACs, which it doesn't emulate but whose settings it keeps.
//
// Wi-Fi is the chip's own, its packets go to js/net.js. ESP-NOW and Bluetooth the emulator can't do: programs that import them get modules of the same
// names (ESP_PY) that talk to js/net.js through a side door: a message's place in the chip's RTC memory, which can be read from here, and the answer
// four bits at a time on pads the board doesn't bring out. TLS is left out in the same way: what a program sends through it goes as it is to js/net.js.

const ESP_R = 30, ESP_PULL = 45e3, ESP_IMAX = 0.04, ESP_VMAX = 3.6, ESP_DACR = 100;
const ESP_LEFT = ['EN', 'IO36', 'IO39', 'IO34', 'IO35', 'IO32', 'IO33', 'IO25', 'IO26', 'IO27', 'IO14', 'IO12', 'IO13', 'GND', 'VIN'], ESP_RIGHT = ['IO23', 'IO22', 'IO1', 'IO3', 'IO21', 'IO19', 'IO18', 'IO5', 'IO17', 'IO16', 'IO4', 'IO2', 'IO15', 'GND', '3V3'];
const ESP_NAMES = [...ESP_LEFT, ...ESP_RIGHT], espAt = (n) => ESP_NAMES.indexOf(n), espIo = ESP_NAMES.map((n) => (/^IO/.test(n) ? +n.slice(2) : -1)), espTerm = range(40, (i) => espAt('IO' + i)), ESP_PINS = range(40, (i) => i).filter((i) => espTerm[i] >= 0);
const ESP_ADC = new Set([0, 2, 4, 12, 13, 14, 15, 25, 26, 27, 32, 33, 34, 35, 36, 39]), ESP_INPUT = new Set([34, 35, 36, 39]);
/* Where each pin's pulls are: in its RTC register (from 0x3ff48400) with the bits of up and down, or in the IO multiplexer's (from 0x3ff49000, bits 8 and 7). */
const ESP_RTC = { 25: [0x84, 27, 28], 26: [0x88, 27, 28], 33: [0x8c, 27, 28], 32: [0x8c, 22, 23], 4: [0x94, 27, 28], 0: [0x98, 27, 28], 2: [0x9c, 27, 28], 15: [0xa0, 27, 28], 13: [0xa4, 27, 28], 12: [0xa8, 27, 28], 14: [0xac, 27, 28], 27: [0xb0, 27, 28] };
const ESP_MUX = { 1: 0x88, 3: 0x84, 5: 0x6c, 16: 0x4c, 17: 0x50, 18: 0x70, 19: 0x74, 21: 0x7c, 22: 0x80, 23: 0x8c };

/* The modules that go on the board beside a program that needs them. _cl is the side door; its boot puts the others in the place of the firmware's. */
const ESP_PY = {
  _cl: `# From Circuit Lab: how the modules beside it talk to the app.
import machine, micropython, uctypes
_m = machine.mem32
_n = _m[0x50001F0C] & 0xFFFF
hooks = []
@micropython.viper
def _take(buf: ptr8, a: int, z: int, port: ptr32, box: ptr32):
    i = a
    while i < z:
        v = port[0]
        if (v >> 20) & 1 == (i + 1) & 1:
            k = ((v >> 6) & 7) | ((v >> 8) & 8)
            j = (i - a) >> 1
            if i & 1:
                buf[j] = buf[j] | (k << 4)
            else:
                buf[j] = k
            i += 1
            box[0] = i
def call(op, data=b""):
    global _n
    s = machine.disable_irq()
    d = bytes(data) or b"\\0"
    _n = (_n + 1) & 0xFFFF
    _m[0x50001F00] = uctypes.addressof(d)
    _m[0x50001F04] = len(data)
    _m[0x50001F08] = op
    _m[0x50001F10] = 0
    _m[0x50001F0C] = 0xC1AB0000 | _n
    h = bytearray(2)
    _take(h, 0, 4, 0x3FF4403C, 0x50001F10)
    n = h[0] | h[1] << 8
    r = bytearray(n)
    if n:
        _take(r, 4, 4 + 2 * n, 0x3FF4403C, 0x50001F10)
    machine.enable_irq(s)
    return r
def waiting():
    return _m[0x3FF44040] >> 5 & 1
def _mail(p):
    for h in hooks:
        h()
def listen(f):
    if not hooks:
        machine.Pin(37, machine.Pin.IN).irq(_mail, machine.Pin.IRQ_RISING)
    if f not in hooks:
        hooks.append(f)
`,
  espnow: `# ESP-NOW between the simulated boards: the same as the firmware's espnow.
import _cl, io, time
MAX_DATA_LEN = 250
ADDR_LEN = 6
KEY_LEN = 16
MAX_TOTAL_PEER_NUM = 20
MAX_ENCRYPT_PEER_NUM = 6
class ESPNow(io.IOBase):
    def __init__(self):
        self._on = False
        self._p = {}
        self._cb = None
        self._wait = 300000
        self._sent = self._ok = self._got = 0
        self.peers_table = {}
    def active(self, on=None):
        if on is not None:
            self._on = bool(on)
            _cl.call(1, b"\\1" if on else b"\\0")
        return self._on
    def config(self, *a, **k):
        if "timeout_ms" in k:
            self._wait = k["timeout_ms"]
    def set_pmk(self, k):
        pass
    def _need(self):
        if not self._on:
            raise OSError(-12389, "ESP_ERR_ESPNOW_NOT_INIT")
    def add_peer(self, mac, *a, **k):
        self._need()
        mac = bytes(mac)
        if mac in self._p:
            raise OSError(-12395, "ESP_ERR_ESPNOW_EXIST")
        if len(self._p) >= 20:
            raise OSError(-12392, "ESP_ERR_ESPNOW_FULL")
        self._p[mac] = a
    def del_peer(self, mac):
        if self._p.pop(bytes(mac), None) is None:
            raise OSError(-12393, "ESP_ERR_ESPNOW_NOT_FOUND")
    def mod_peer(self, mac, *a, **k):
        self.get_peer(mac)
    def get_peer(self, mac):
        if bytes(mac) not in self._p:
            raise OSError(-12393, "ESP_ERR_ESPNOW_NOT_FOUND")
        return (bytes(mac), b"\\0" * 16, 0, 0, False)
    def get_peers(self):
        return tuple(self.get_peer(m) for m in self._p)
    def peer_count(self):
        return (len(self._p), 0)
    def send(self, mac, msg=None, sync=True):
        self._need()
        if msg is None:
            mac, msg = None, mac
        if len(msg) > 250:
            raise ValueError("invalid message length")
        ok = True
        for m in self._p if mac is None else (bytes(mac),):
            if m not in self._p:
                raise OSError(-12393, "ESP_ERR_ESPNOW_NOT_FOUND")
            self._sent += 1
            if _cl.call(2, m + bytes(msg, "utf-8") if isinstance(msg, str) else m + bytes(msg)) == b"\\1":
                self._ok += 1
            else:
                ok = False
        time.sleep_us(400 + 8 * len(msg))
        return ok or not sync
    def any(self):
        return bool(_cl.waiting() and _cl.call(4)[0])
    def recv(self, timeout_ms=None):
        self._need()
        t = time.ticks_ms()
        w = self._wait if timeout_ms is None else timeout_ms
        while True:
            r = _cl.waiting() and _cl.call(3)
            if r:
                self._got += 1
                m = bytes(r[:6])
                self.peers_table[m] = [-45, time.ticks_ms()]
                return [m, bytes(r[6:])]
            if w >= 0 and time.ticks_diff(time.ticks_ms(), t) >= w:
                return (None, None)
            time.sleep_ms(25)
    irecv = recv
    def recvinto(self, data, timeout_ms=None):
        m, d = self.recv(timeout_ms)
        if m is None:
            return 0
        data[0] = m
        data[1] = bytearray(d)
        return len(d)
    def stats(self):
        return (self._sent, self._ok, self._sent - self._ok, self._got, 0)
    def irq(self, cb, arg=None):
        self._cb = cb
        self._arg = self if arg is None else arg
        _cl.listen(self._mail)
    def _mail(self):
        if self._cb and self._on and self.any():
            self._cb(self._arg)
    def ioctl(self, req, arg):
        return ((1 if self.any() else 0) | 4) & arg if req == 3 else 0
    def __iter__(self):
        return self
    def __next__(self):
        return self.irecv()
`,
  bluetooth: `# Bluetooth LE between the simulated boards and modules: the same as the firmware's bluetooth.
import _cl, struct
FLAG_BROADCAST = 1
FLAG_READ = 2
FLAG_WRITE_NO_RESPONSE = 4
FLAG_WRITE = 8
FLAG_NOTIFY = 16
FLAG_INDICATE = 32
class UUID:
    def __init__(self, v):
        if isinstance(v, int):
            b = v.to_bytes(2, "little")
        elif isinstance(v, str):
            h = v.replace("-", "")
            b = bytes(int(h[i:i + 2], 16) for i in range(len(h) - 2, -1, -2))
        else:
            b = bytes(v)
        if len(b) not in (2, 4, 16):
            raise ValueError("invalid UUID")
        self.b = b
    def __bytes__(self):
        return self.b
    def __eq__(self, o):
        return isinstance(o, UUID) and o.b == self.b
    def __lt__(self, o):
        return self.b < o.b
    def __hash__(self):
        return hash(self.b)
    def __len__(self):
        return len(self.b)
    def __repr__(self):
        h = "".join("%02x" % x for x in reversed(self.b))
        return "UUID(0x%s)" % h if len(self.b) == 2 else "UUID('%s')" % "-".join((h[:8], h[8:12], h[12:16], h[16:20], h[20:]))
def _b(u):
    return bytes((len(u.b),)) + u.b
def _dec(r):
    o = []
    i = 1
    while i < len(r):
        t = r[i]
        i += 1
        if t == 1:
            o.append(r[i])
            i += 1
        elif t == 2:
            o.append(r[i] | r[i + 1] << 8)
            i += 2
        elif t == 3:
            o.append(r[i] - 256)
            i += 1
        else:
            n = r[i] | r[i + 1] << 8
            d = bytes(r[i + 2:i + 2 + n])
            o.append(UUID(d) if t == 5 else memoryview(d))
            i += 2 + n
    return tuple(o)
class BLE:
    _one = None
    def __new__(cls):
        if cls._one is None:
            cls._one = super().__new__(cls)
            cls._one._on = False
            cls._one._cb = None
            cls._one._cfg = {"mtu": 256, "gap_name": b"MPY ESP32", "rxbuf": 256}
            _cl.listen(cls._one._mail)
        return cls._one
    def __init__(self):
        pass
    def active(self, on=None):
        if on is not None:
            self._on = bool(on)
            _cl.call(16, b"\\1" if on else b"\\0")
        return self._on
    def config(self, *a, **k):
        if a:
            return (0, bytes(_cl.call(32))) if a[0] == "mac" else self._cfg.get(a[0], 0)
        self._cfg.update(k)
    def irq(self, h):
        self._cb = h
    def _mail(self):
        while True:
            r = _cl.call(31)
            if not r:
                return
            if self._cb:
                self._cb(r[0], _dec(r))
    def _go(self, op, d=b""):
        if not self._on:
            raise OSError(19)
        r = _cl.call(op, d)
        if r and r[0] == 255:
            raise OSError(r[1])
        return r[1:]
    def gap_advertise(self, interval_us, adv_data=None, *, resp_data=None, connectable=True):
        a = bytes(adv_data or b"")
        s = bytes(resp_data or b"")
        self._go(17, bytes((1 if interval_us else 0, 1 if connectable else 0, 0 if adv_data is None else 1, len(a))) + a + s)
    def gap_scan(self, duration_ms, interval_us=1280000, window_us=11250, active=False):
        self._go(22, struct.pack("<i", -1 if duration_ms is None else duration_ms))
    def gap_connect(self, addr_type, addr, scan_duration_ms=2000, *a):
        self._go(23, bytes(addr))
    def gap_disconnect(self, conn):
        return self._go(24, struct.pack("<H", conn))[0] == 1
    def gatts_register_services(self, services):
        d = b""
        for u, chars in services:
            d += b"s" + _b(u)
            for c in chars:
                d += b"c" + struct.pack("<H", c[1]) + _b(c[0])
                for q in c[2] if len(c) > 2 else ():
                    d += b"d" + struct.pack("<H", q[1]) + _b(q[0])
        r = self._go(18, d)
        h = iter(struct.unpack("<%dH" % (len(r) // 2), r))
        o = []
        for u, chars in services:
            l = []
            for c in chars:
                l.append(next(h))
                for q in c[2] if len(c) > 2 else ():
                    l.append(next(h))
            o.append(tuple(l))
        return tuple(o)
    def gatts_read(self, h):
        return bytes(self._go(19, struct.pack("<H", h)))
    def gatts_write(self, h, data, send_update=False):
        self._go(20, struct.pack("<HB", h, send_update) + (bytes(data, "utf-8") if isinstance(data, str) else bytes(data)))
    def _tell(self, conn, h, data, sure):
        d = b"" if data is None else bytes(data, "utf-8") if isinstance(data, str) else bytes(data)
        self._go(21, struct.pack("<HHBB", conn, h, sure, data is not None) + d)
    def gatts_notify(self, conn, h, data=None):
        self._tell(conn, h, data, 0)
    def gatts_indicate(self, conn, h, data=None):
        self._tell(conn, h, data, 1)
    def gatts_set_buffer(self, h, n, append=False):
        self._go(33, struct.pack("<HHB", h, n, append))
    def gattc_discover_services(self, conn, uuid=None):
        self._go(25, struct.pack("<H", conn) + (_b(uuid) if uuid else b"\\0"))
    def gattc_discover_characteristics(self, conn, a, z, uuid=None):
        self._go(26, struct.pack("<HHH", conn, a, z) + (_b(uuid) if uuid else b"\\0"))
    def gattc_discover_descriptors(self, conn, a, z):
        self._go(27, struct.pack("<HHH", conn, a, z))
    def gattc_read(self, conn, h):
        self._go(28, struct.pack("<HH", conn, h))
    def gattc_write(self, conn, h, data, mode=0):
        self._go(29, struct.pack("<HHB", conn, h, mode) + (bytes(data, "utf-8") if isinstance(data, str) else bytes(data)))
    def gattc_exchange_mtu(self, conn):
        self._go(30, struct.pack("<H", conn))
`,
  tls: `# From Circuit Lab: the simulated network needs no TLS. What a program sends goes on to the web page's own HTTPS.
PROTOCOL_TLS_CLIENT = 0
PROTOCOL_TLS_SERVER = 1
PROTOCOL_DTLS_CLIENT = 2
PROTOCOL_DTLS_SERVER = 3
CERT_NONE = 0
CERT_OPTIONAL = 1
CERT_REQUIRED = 2
class SSLContext:
    def __init__(self, protocol=0):
        self.verify_mode = 0
        self.check_hostname = False
    def load_cert_chain(self, *a, **k):
        pass
    load_verify_locations = set_ciphers = load_default_certs = load_cert_chain
    def get_ciphers(self):
        return []
    def wrap_socket(self, sock, **k):
        return sock
def create_default_context(*a, **k):
    return SSLContext()
def wrap_socket(sock, **k):
    return sock
`,
};
/** What a program's files need of those: { file: text }. */
function espExtras(files) {
  const all = files.filter((f) => /\.py$/.test(f[0])).map((f) => f[1]).join('\n'), use = (n) => new RegExp(`\\b(?:import|from)\\b[^\\n#]*\\b${n}\\b`).test(all), out = {}, mods = [];
  if (use('espnow|aioespnow')) mods.push(['espnow', '_cl_espnow']); if (use('bluetooth|ubluetooth|aioble')) mods.push(['bluetooth', '_cl_ble'], ['ubluetooth', '_cl_ble']);
  if (mods.length) out['_cl.py'] = ESP_PY._cl; if (mods.some((m) => m[0] === 'espnow')) out['_cl_espnow.py'] = ESP_PY.espnow; if (mods.length && mods.at(-1)[0] === 'ubluetooth') out['_cl_ble.py'] = ESP_PY.bluetooth;
  if (/https:|\b(ssl|tls|ussl|requests|urequests|umqtt|mip)\b/.test(all)) { out['_cl_tls.py'] = ESP_PY.tls; for (const m of ['tls', 'ssl', 'ussl']) mods.push([m, '_cl_tls']); }
  out['_cl_boot.py'] = '# From Circuit Lab: its stand-ins for what the simulated chip can’t do itself.\nimport sys\n' + mods.map(([a, b]) => `import ${b}\nsys.modules["${a}"] = ${b}\n`).join('');
  if (!mods.length) delete out['_cl_boot.py'];
  return out;
}

/* ---------- the chip's bus: protobuf, as much as is needed ---------- */
const Pb = {
  num(out, v) { while (v > 127) { out.push((v % 128) | 128); v = Math.floor(v / 128); } out.push(v); return out; },
  int: (no, v) => Pb.num(Pb.num([], no << 3), v), bytes: (no, b) => [...Pb.num([], (no << 3) | 2), ...Pb.num([], b.length), ...b], text: (no, s) => Pb.bytes(no, new TextEncoder().encode(s)),
  /** A mask of pins (up to 40 of them). */
  mask: (no, pins) => Pb.int(no, pins.reduce((s, p) => s + 2 ** p, 0)),
  /** { field: [values] }: numbers, and pieces of the bytes. */
  read(u, i = 0) { const o = {}, num = () => { let r = 0, m = 1; for (;;) { const x = u[i++]; r += (x & 127) * m; if (x < 128) return r; m *= 128; } }; while (i < u.length) { const t = num(), n = t >>> 3; let v; if ((t & 7) === 0) v = num(); else if ((t & 7) === 2) { const l = num(); v = u.subarray(i, i + l); i += l; } else { v = 0; i += (t & 7) === 5 ? 4 : 8; } (o[n] ||= []).push(v); } return o; },
};
const ESP_DOOR = [20, 6, 7, 8, 11, 37];

/** An ESP32 with this flash. on: { text(string), i2c(pads, address) → a device, serial(name, bytes), frame(packet), door(op, bytes) → bytes }. */
class EspChip {
  constructor(flash, { mac, ssid = '', pass = '', door = false, on = {} } = {}) {
    const e = this.e = new Esp.Emulator('esp32'); this.on = on; this.door = door; this.events = []; this.lvl = new Uint8Array(40).fill(1); this.en = 0; this.fed = new Int8Array(40).fill(-1); this.mv = new Float64Array(40).fill(-1); this.peers = new Set(); this.pc = 0; this.dac = [-1, -1]; this.seq = 0; this.resets = 0; this.base = 0; this.routes = 0; this.uart = null; this.live = 0; this.awake = true; this.regs = new Map(); this.mindAt = 0; this.setting = 0; this.lookAt = 0;
    if (mac) e.set_base_mac(Uint8Array.from(mac));
    if (ssid) { if (pass.length >= 8) e.set_wifi_auth(ssid, pass, 'wpa2-psk', 'both'); else e.set_wifi_config(ssid, ''); e.wifi_set_host_link(true); }
    e.cosim_attach(1000); e.load_default_rom(); e.load_firmware(flash);
    this.peer('board', [Pb.bytes(1, [...Pb.mask(1, ESP_PINS), ...Pb.mask(2, ESP_PINS.filter((p) => !ESP_INPUT.has(p)))]), ...[...ESP_ADC].map((p) => Pb.bytes(5, Pb.int(1, p)))]);
    if (door) { this.peer('door', [Pb.bytes(1, Pb.mask(1, ESP_DOOR))]); for (const p of ESP_DOOR) this.drive('door', p, 0); }
    this.clock();
  }
  free() { this.e?.free(); this.e = null; }
  push(who, no, body, ns = 0) { this.e.cosim_push_inbound(who, Uint8Array.from([...(ns ? Pb.int(1, Math.round(ns)) : []), ...Pb.bytes(no, body)])); }
  peer(name, claims) { this.peers.add(name); this.push(name, 4, [...Pb.int(1, 1), ...Pb.text(2, name), ...claims.flatMap((c) => Pb.bytes(3, c))]); this.e.cosim_service(); this.drain(); }
  unplug(name) { if (this.peers.delete(name)) this.e.cosim_unplug(name); }
  drive(who, pin, v) { this.push(who, 6, [...Pb.int(1, pin), ...(v ? Pb.int(2, 1) : [])]); }
  /** The chip's time since it was reset, in ns, and how it is counted. */
  clock() { const e = this.e; this.f = e.cycles_per_us(); this.c0 = e.cycles(); this.n0 = e.emulated_us() * 1000; this.now = this.n0; }
  word(u, i) { return (u[i] | (u[i + 1] << 8) | (u[i + 2] << 16) | (u[i + 3] << 24)) >>> 0; }
  /** What a level read from the circuit does: only a change is told. */
  feed(pin, v) { if (this.fed[pin] !== v) { this.fed[pin] = v; this.drive('board', pin, v); this.told = true; } }
  volts(pin, v, least = 1) { const mv = clamp(Math.round(v * 1000), 0, 3300); if (Math.abs(mv - this.mv[pin]) >= least) { this.mv[pin] = mv; this.push('board', 13, [...Pb.int(1, pin), ...Pb.int(2, mv)]); this.told = true; } }
  /** The messages the chip has sent. */
  drain() {
    for (let u; (u = this.e.cosim_take_outbound()) && u.length;) {
      const n = 2 + (u[0] | (u[1] << 8)), m = Pb.read(u, n), t = m[1]?.[0] || 0;
      if (m[3]) { const g = Pb.read(m[3][0]), p = g[1]?.[0] || 0; this.events.push([t, p, g[2]?.[0] || 0]); }
      else if (m[7]) this.bus(m[7][0]);
      else if (m[10]) { const q = Pb.read(m[10][0]); if (q[2]) this.on.serial?.(new TextDecoder().decode(u.subarray(3, n)), q[2][0]); }
      else if (m[5]) { const a = Pb.read(m[5][0]); if (!a[5]?.[0]) console.warn('ESP32:', new TextDecoder().decode(a[6]?.[0] || new Uint8Array(0))); }
    }
  }
  /** An I²C transaction: the chip stands still until it is answered. */
  bus(b) {
    const q = Pb.read(b), id = q[1]?.[0] || 0, op = q[2] ? 1 : q[3] ? 2 : 3, x = Pb.read((q[2] || q[3] || q[4])[0]); let ack = false, data = [];
    if (op === 1) {
      const addr = x[2]?.[0] || 0, w = x[3]?.[0], n = x[4]?.[0] || 0, dev = this.on.i2c?.(addr);
      if (dev) {
        ack = true;
        if (w?.length || !n) { dev.def.i2cStart?.(dev, true); for (const v of w || []) if (dev.def.i2cWrite(dev, v) === false) { ack = false; break; } }
        if (n && ack) { if (!this.more) dev.def.i2cStart?.(dev, false); for (let i = 0; i < n; i++) data.push(dev.def.i2cRead ? dev.def.i2cRead(dev) & 255 : 255); }
        this.more = !!x[5]?.[0]; if (!this.more) dev.def.i2cStop?.(dev);
      }
    } else if (!x[4] && op === 2 && !q[1]) return;
    this.push(this.asked || 'board', 8, [...Pb.int(1, id), ...(ack ? Pb.int(2, 1) : []), ...(data.length ? Pb.bytes(3, data) : []), ...Pb.int(4, op)]); this.e.cosim_service();
  }
  /** The registers: which pins are outputs, their pulls, the DACs. True when a pin is something else than before. */
  look(regs) {
    const g = this.e.gpio_state(), en = g[2] + (g[3] & 255) * 2 ** 32; let diff = en !== this.en; this.en = en;
    if (diff || (regs && (this.now >= this.lookAt || !this.rtc))) { this.lookAt = this.now + (this.now < 1.5e9 ? 2e5 : 2e6); const r = this.e.read_memory(0x3ff48484, 0x30), x = this.e.read_memory(0x3ff49000, 0x90); this.rtc = r; this.mux = x; this.od = this.e.read_memory(0x3ff44088, 160); }
    if (this.rtc) for (const k of [0, 1]) { const v = this.word(this.rtc, 4 * k), d = v & (1 << 18) && v & (1 << 10) ? (v >>> 19) & 255 : -1; if (d !== this.dac[k]) { this.dac[k] = d; diff = true; } }
    return diff;
  }
  /** The registers that say what the wired pins do besides their level (reading them costs: only those, and seldom once the program has set its pins up). */
  mind(pins) { this.regs = new Map([...new Set(pins.filter((p) => !ESP_INPUT.has(p)).map((p) => (ESP_RTC[p] ? 0x3ff48400 + ESP_RTC[p][0] : 0x3ff49000 + ESP_MUX[p])))].map((a) => [a, -1])); }
  other() { let diff = false; for (const [a, was] of this.regs) { const v = this.word(this.e.read_memory(a, 4), 0); if (v !== was) { this.regs.set(a, v); diff = true; } } return diff; }
  /** Which pins the program has put its serial port on: the bus is told, as soon as it has. */
  route() {
    const o = this.e.read_memory(0x3ff44530, 136), r = this.e.read_memory(0x3ff44174, 4), q = this.word(r, 0); let t = -1; for (const i of ESP_PINS) if (i < 34 && (this.word(o, 4 * i) & 0x1ff) === 17) t = i;
    const rx = q & 0x80 && (q & 63) < 40 ? q & 63 : -1, name = t >= 0 && rx >= 0 ? `uart:${t}:${rx}` : ''; if (name === (this.uart?.name || '')) return;
    if (this.uart) this.unplug(this.uart.name); this.uart = name ? { name, t, r: rx } : null; if (name) this.peer(name, [Pb.bytes(4, [...Pb.int(1, t), ...Pb.int(2, rx)])]);
  }
  /** Its speed, in bits a second. */
  get baud() { const d = this.word(this.e.read_memory(0x3ff50014, 4), 0), full = (d & 0xfffff) + ((d >>> 20) & 15) / 16; return full ? (this.word(this.e.read_memory(0x3ff50020, 4), 0) & 0x8000000 ? 80e6 : 1e6) / full : 0; }
  /** What a pin does: 0 low, 1 high, 3 pulled up, 4 pulled down, 2 nothing, 6 a voltage (a DAC). */
  mode(i) {
    if ((i === 25 || i === 26) && this.dac[i - 25] >= 0) return 6;
    if (Math.floor(this.en / 2 ** i) & 1) { if (!this.lvl[i]) return 0; if (!(this.od && this.od[4 * i] & 4)) return 1; }
    if (ESP_INPUT.has(i) || !this.rtc) return 2;
    const q = ESP_RTC[i], v = q ? this.word(this.rtc, q[0] - 0x84) : this.word(this.mux, ESP_MUX[i]); return v & (1 << (q ? q[1] : 8)) ? 3 : v & (1 << (q ? q[2] : 7)) ? 4 : 2;
  }
  /** On to a time (ns), or until the pins `wired` picks change: true then. */
  run(to, wired) {
    const e = this.e; if (this.told) { this.told = false; e.cosim_service(); }
    while (this.now < to) {
      const pc = e.hart_pc(1), idle = pc === this.pc, left = ((to - this.now) * this.f) / 1000; this.pc = pc;
      const s = e.run_until(Math.max(1, Math.min(idle ? 4800 : this.now < this.live ? 480 : 800, Math.ceil(left)))), had = this.events.length; if (s) this.on.text?.(s);
      this.drain(); if (!idle) this.awake = true; if (this.events.length > had) this.routes = this.live = this.now + 2e5; if (this.now < this.routes) this.route();
      if (e.needs_restart()) { this.reset(); return true; }
      if (e.faulted()) { this.dead = e.fault_report(); this.now = to; return false; }
      this.now = this.n0 + ((e.cycles() - this.c0) * 1000) / this.f; if (e.cycles_per_us() !== this.f) this.clock();
      if (this.door && !idle) this.ring();
      if (this.events.length && this.events.some((v) => wired(v[1]))) return true;
      if (this.events.length) this.take(Infinity);
      // (a pull or a DAC that was set: it counts at once, as a pin that changes does)
      if (!idle && this.regs.size && this.now >= this.mindAt) { const diff = this.other(); this.mindAt = this.now + (this.now < 1.5e9 || diff || this.now < this.setting ? 0 : 1e6); if (!diff) continue; this.setting = this.now + 5e6; this.lookAt = 0; this.look(true); this.routes = this.live = this.now + 2e5; return true; }
    }
    return false;
  }
  /** The changes up to a time come true. */
  take(ns) { while (this.events.length && this.events[0][0] <= ns) { const [, p, v] = this.events.shift(); this.lvl[p] = v; } this.look(false); }
  /** The chip starts again, by itself or by its EN pin; its flash stays. */
  reset() { this.base += this.now; this.e.restart(); this.events.length = 0; this.lvl.fill(1); this.en = 0; this.fed.fill(-1); this.mv.fill(-1); this.dac = [-1, -1]; this.rtc = null; this.pc = 0; this.routes = this.live = this.mindAt = this.setting = this.lookAt = 0; if (this.uart) this.unplug(this.uart.name); this.uart = null; this.resets++; this.clock(); if (this.door) for (const p of ESP_DOOR) this.drive('door', p, 0); this.on.reset?.(); }
  /** The side door: a message that waits, answered on the spot. */
  ring() {
    const q = this.word(this.e.read_memory(0x50001f0c, 4), 0); if (q >>> 16 !== 0xc1ab || q === this.seq) return;
    const b = this.e.read_memory(0x50001f00, 12); this.seq = q; const n = this.word(b, 4), data = n ? this.e.read_memory(this.word(b, 0), n) : new Uint8Array(0), r = this.on.door?.(this.word(b, 8), data) || [], out = [r.length & 255, r.length >> 8, ...r];
    for (let k = 0, guard = 0; k < out.length * 2 && guard < 400000; guard++) {
      if (this.word(this.e.read_memory(0x50001f10, 4), 0) === k) { const v = (out[k >> 1] >> (k & 1 ? 4 : 0)) & 15; for (let j = 0; j < 4; j++) if (this.nib === undefined || ((this.nib ^ v) >> j) & 1) this.drive('door', ESP_DOOR[1 + j], (v >> j) & 1); this.nib = v; this.drive('door', 20, (k + 1) & 1); this.e.cosim_service(); k++; }
      const s = this.e.run_until(160); if (s) this.on.text?.(s); this.drain();
    }
    this.now = this.n0 + ((this.e.cycles() - this.c0) * 1000) / this.f;
  }
  mail(on) { if (this.door && this.flag !== on) { this.flag = on; this.drive('door', 37, on ? 1 : 0); this.e.cosim_service(); } }
}

/* ---------- the emulator, the firmware, and a program's flash ---------- */

const Esp = {
  up: false, loading: null, failed: false, made: new Map(),
  base: () => new URL('js/vendor/esp-emu/', location.protocol === 'file:' ? APP_URL : document.baseURI).href,
  load() {
    if (this.up) return Promise.resolve(true);
    return this.loading ||= (async () => {
      const get = async (n) => { const r = await fetch(this.base() + n); if (!r.ok) throw new Error(n); const raw = new Uint8Array(await r.arrayBuffer()); return raw[0] === 0x1f && raw[1] === 0x8b ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) : raw; };
      try {
        const [m, wasm, fw] = await Promise.all([import(this.base() + 'esp_emu.js'), get('esp_emu_bg.wasm.gz'), get('firmware.bin.gz')]), say = console.log; console.log = (...a) => { if (!/esp_emu::/.test(String(a[0]))) say(...a); };          // (the emulator tells the console how it starts)
        await m.default({ module_or_path: wasm }); this.Emulator = m.WasmEmulator;
        const flash = new Uint8Array(0x400000).fill(255); flash.set(fw, 0x1000);
        // The first start makes the file system: that flash is where every program begins.
        const p = this.prompt(flash); p.end(); this.blank = p.chip.e.flash_state(); p.chip.free(); this.up = true; this.failed = false;
      } catch (e) { console.error(e); this.failed = true; }
      this.loading = null;
      return this.up;
    })();
  },
  /** A chip at MicroPython's raw prompt: exec(code) → what it says, [out, error]. */
  prompt(flash) {
    let buf = ''; const chip = new EspChip(flash, { on: { text: (s) => { buf += s; } } }), T = new TextEncoder();
    const until = (re, max = 8) => { const end = chip.now + max * 1e9; while (!re.test(buf) && chip.now < end && !chip.dead) chip.run(chip.now + 1e5, () => false); const m = buf.match(re); if (!m) throw new Error('The board didn’t answer.'); const r = buf.slice(0, m.index + m[0].length); buf = buf.slice(r.length); return r; }, type = (s) => chip.e.uart_input(typeof s === 'string' ? T.encode(s) : s);
    until(/>>> /, 20); type('\r\x03\x01'); until(/raw REPL; CTRL-B to exit\r\n>/);
    return {
      chip, end: () => { type('\x02'); until(/>>> /); chip.run(chip.now + 5e7, () => false); },
      exec(code) {                                                              // (its “raw paste” mode, which says how much it has room for)
        const u = T.encode(code); type('\x05A\x01'); until(/R\x01../s); let room = 128;
        for (let i = 0; i < u.length;) { if (!room) { until(/\x01/); room += 128; continue; } const n = Math.min(room, u.length - i, 64); type(u.slice(i, i + n)); chip.run(chip.now + 1e4, () => false); i += n; room -= n; while (buf.includes('\x01')) { buf = buf.replace('\x01', ''); room += 128; } }
        type('\x04'); until(/\x04/); const r = until(/^[\s\S]*?\x04[\s\S]*?\x04>/, 20).split('\x04'); return [r[0], r[1]];
      },
    };
  },
  filesOf: (prog) => Pico.filesOf(prog),
  /** The flash with these files in it: { files: the flash, errors }, or { error }. */
  image(files) {
    const key = JSON.stringify(files), was = this.made.get(key); if (was) return was;
    try {
      const p = this.prompt(this.blank), text = (s) => JSON.stringify(s).replace(/[\u007f-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')), errors = [], extra = espExtras(files), all = [...files];
      if (extra['_cl_boot.py']) { const b = all.findIndex((f) => f[0] === 'boot.py'); if (b >= 0) all[b] = ['boot.py', 'import _cl_boot; ' + all[b][1]]; else all.unshift(['boot.py', 'import _cl_boot\n']); for (const [n, t] of Object.entries(extra)) all.push([n, t]); }
      p.exec('def _w(n,l):\n f=open(n,"wb")\n for x in l: f.write(x if isinstance(x,bytes) else x.encode())\n f.close()');
      const one = !all.some((f) => /\bUART\(\s*(?:id\s*=\s*)?1\b/.test(f[1]));               // (the emulator's bus has only port 1: a program that uses port 2 alone gets that, on the same pins)
      for (const [name, was] of all) {
        const t = one && /\.py$/.test(name) ? was.replace(/\bUART\(\s*(?:id\s*=\s*)?2\b(\s*,?)([^()]*)/g, (_, comma, more) => `UART(1${/\btx\s*=/.test(more) ? comma + more : `${comma || ','}${more}${more.trim() ? ',' : ''}tx=17,rx=16`}`) : was;
        const u = [...t], bits = []; for (let i = 0; i < u.length; i += 1500) bits.push(u.slice(i, i + 1500).join(''));
        const e = p.exec(`f=open(${text(name)},"w")`)[1]; if (e) throw new Error(e);
        for (const b of bits) { const [, e2] = p.exec(`f.write(${pyText(b)})`); if (e2) throw new Error(/ENOSPC|28/.test(e2) ? 'The program doesn’t fit in the board’s memory.' : e2.trim()); }
        p.exec('f.close()');
        if (/\.py$/.test(name)) { const [, e3] = p.exec(`import gc\ngc.collect()\nf=open(${text(name)})\ntry:\n compile(f.read(),${text(name)},"exec")\nexcept MemoryError: pass\nfinally: f.close()`); if (e3) errors.push(e3.trim()); }
      }
      p.end(); const r = { files: p.chip.e.flash_state(), errors }; p.chip.free(); this.made.set(key, r); if (this.made.size > 6) this.made.delete(this.made.keys().next().value);
      return r;
    } catch (e) { return { error: String(e.message || e) }; }
  },
};
/** A text as Python writes it. */
const pyText = (s) => '"' + s.replace(/[\\"]/g, '\\$&').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, (c) => '\\x' + c.charCodeAt(0).toString(16).padStart(2, '0')).replace(/[\ud800-\udbff][\udc00-\udfff]/g, (c) => '\\U' + c.codePointAt(0).toString(16).padStart(8, '0')).replace(/[\u0080-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) + '"';

/* ---------- the radio of a board: js/net.js on one side, the chip on the other ---------- */

const espItems = (items) => items.flatMap((x) => (x instanceof Uint8Array ? [4, x.length & 255, x.length >> 8, ...x] : typeof x === 'object' ? (x.uuid ? [5, x.uuid.length, 0, ...x.uuid] : [2, x.u16 & 255, x.u16 >> 8]) : x < 0 ? [3, x + 256] : [1, x]));
function espRadio(el, chip, mac) {
  const id = el.id, letters = [], events = [], air = { id, mac: Uint8Array.from(mac), name: el.c.name || 'ESP32', now: null, ble: (code, ...items) => { events.push([code, ...espItems(items)]); chip.mail(true); } };
  const some = () => letters.length || events.length, fail = (n) => [255, n], h16 = (d, i) => d[i] | (d[i + 1] << 8), uuidAt = (d, i) => (d[i] ? d.slice(i + 1, i + 1 + d[i]) : null), same = (a, b) => !b || (a.length === b.length && a.every((x, i) => x === b[i]));
  const done = (v) => { if (!some()) chip.mail(false); return v; }, b = () => air.b, peer = (no) => Air.link(air, no), u2 = (v) => ({ u16: v });
  Air.join(air);
  const door = (op, d) => {
    switch (op) {
      case 1: air.now = d[0] ? (from, m) => { if (letters.length > 24) return false; letters.push([...from, ...m]); chip.mail(true); return true; } : null; letters.length = 0; return done([]);
      case 2: return [Air.now(air, d.subarray(0, 6), d.slice(6)) ? 1 : 0];
      case 3: { const r = letters.shift() || []; return done(r); }
      case 4: return [letters.length ? 1 : 0];
      case 16: if (!d[0]) { for (const no of [...b().conns.keys()]) Air.drop(air, no); b().adv = null; b().scan = false; } b().on = !!d[0]; return [];
      case 17: { if (!d[0]) { Air.advertise(air, null); return [0]; } const n = d[3], a = d[2] ? d.slice(4, 4 + n) : b().last || new Uint8Array(0), r = d[2] ? d.slice(4 + n) : b().lastResp || new Uint8Array(0); b().last = a; b().lastResp = r; Air.advertise(air, a, r, !!d[1]); return [0]; }
      case 18: {
        const A = [], out = []; let h = 16, svc = null;
        for (let i = 0; i < d.length;) {
          const k = String.fromCharCode(d[i]); if (k === 's') { if (svc) svc.end = h - 1; A.push(svc = { h: h++, kind: 's', uuid: uuidAt(d, i + 1), value: new Uint8Array(0) }); i += 2 + d[i + 1]; continue; }
          const flags = h16(d, i + 1), uuid = uuidAt(d, i + 3); i += 4 + d[i + 3];
          if (k === 'c') { h++; A.push({ h, kind: 'c', uuid, flags, value: new Uint8Array(0) }); out.push(h & 255, h >> 8); h++; if (flags & 0x30) A.push({ h: h++, kind: 'd', uuid: Uint8Array.from([2, 0x29]), flags: 10, value: Uint8Array.from([0, 0]) }); } else { A.push({ h, kind: 'd', uuid, flags, value: new Uint8Array(0) }); out.push(h & 255, h >> 8); h++; }
        }
        if (svc) svc.end = h - 1; b().atts = A; return [0, ...out];
      }
      case 19: { const a = Air.att(air, h16(d, 0)); if (!a) return fail(22); const v = a.value; if (a.append) a.value = new Uint8Array(0); return [0, ...v]; }
      case 20: { const a = Air.att(air, h16(d, 0)); if (!a) return fail(22); a.value = d.slice(3); if (d[2]) for (const no of b().conns.keys()) Air.notify(air, no, a.h, null, false); return [0]; }
      case 21: return Air.notify(air, h16(d, 0), h16(d, 2), d[5] ? d.slice(6) : null, !!d[4]) ? [0] : fail(107);
      case 22: { const ms = (d[0] | (d[1] << 8) | (d[2] << 16) | (d[3] << 24)); clearTimeout(air.tm); if (ms < 0) { Air.scan(air, false); air.ble(EV.scanned); } else { Air.scan(air, true); air.scanEnd = ms ? chip.base + chip.now + ms * 1e6 : Infinity; } return [0]; }
      case 23: if (!Air.connect(air, d)) air.ble(EV.peerOut, u2(65535), 0, d.slice(0, 6)); return [0];
      case 24: return [0, Air.drop(air, h16(d, 0)) ? 1 : 0];
      case 25: { const no = h16(d, 0), p = peer(no), u = uuidAt(d, 2); if (!p) return fail(107); for (const a of p.b.atts) if (a.kind === 's' && same(a.uuid, u)) air.ble(EV.service, u2(no), u2(a.h), u2(a.end), { uuid: a.uuid }); air.ble(EV.services, u2(no), 0); return [0]; }
      case 26: case 27: {
        const no = h16(d, 0), p = peer(no), z = h16(d, 4), from = h16(d, 2), u = op === 26 ? uuidAt(d, 6) : null; if (!p) return fail(107);
        const l = p.b.atts.filter((a) => a.h >= from && a.h <= z), ends = (a) => { const n = p.b.atts.find((q) => q.h > a.h && q.kind !== 'd'); return n ? n.h - (n.kind === 'c' ? 2 : 1) : p.b.atts.at(-1).h; };
        for (const a of l) if (op === 26 && a.kind === 'c' && same(a.uuid, u)) air.ble(EV.char, u2(no), u2(ends(a)), u2(a.h), a.flags, { uuid: a.uuid }); else if (op === 27 && a.kind === 'd') air.ble(EV.desc, u2(no), u2(a.h), { uuid: a.uuid });
        air.ble(op === 26 ? EV.chars : EV.descs, u2(no), 0); return [0];
      }
      case 28: { const no = h16(d, 0), h = h16(d, 2), p = peer(no), a = p && Air.att(p, h); if (!p) return fail(107); if (a) air.ble(EV.read, u2(no), u2(h), a.value); air.ble(EV.readDone, u2(no), u2(h), a ? 0 : 1); return [0]; }
      case 29: { const no = h16(d, 0), h = h16(d, 2); if (!peer(no)) return fail(107); const ok = Air.write(air, no, h, d.slice(5)); if (d[4]) air.ble(EV.writeDone, u2(no), u2(h), ok ? 0 : 1); return [0]; }
      case 30: { const no = h16(d, 0); if (!peer(no)) return fail(107); air.ble(EV.mtu, u2(no), u2(247)); return [0]; }
      case 31: { const e = events.shift() || []; return done(e); }
      case 32: return [...Air.addr(air)];
      case 33: { const a = Air.att(air, h16(d, 0)); if (a) a.append = !!d[4]; return [0]; }
      default: return [];
    }
  };
  return { door, tick() { if (air.scanEnd && b().scan && chip.base + chip.now >= air.scanEnd) { air.scanEnd = 0; Air.scan(air, false); air.ble(EV.scanned); } }, reset() { letters.length = events.length = 0; Air.leave(id); air.now = null; Air.join(air); chip.flag = undefined; } };
}

/* ---------- the board ---------- */

const ESP_LABEL = { IO1: 'TX', IO3: 'RX', IO36: '36', IO39: '39' };
const espMac = (el) => { const h = parseInt(hashText(el.id), 36) >>> 0; return [0x24, 0x6f, 0x28, (h >>> 16) & 255, (h >>> 8) & 255, h & 252]; };
def('esp32', {
  name: 'ESP32', cat: 'Microcontrollers', prefix: 'A', board: true, lang: 'python', chip: 'esp32',
  desc: 'An ESP32 DevKit board (two cores at 160 MHz, 3.3 V) that runs MicroPython, with Wi-Fi, Bluetooth LE, ESP-NOW and two analog outputs (25 and 26). Double-tap it to write its program; its GND is the circuit’s ground.',
  terms: [...ESP_LEFT.map((_, i) => [-6, i - 7]), ...ESP_RIGHT.map((_, i) => [6, i - 7])], termNames: ESP_NAMES,
  box: [-6, -11, 6, 9.6], labelOff: [0, -11.4],
  joins: () => [[espAt('GND'), ESP_NAMES.lastIndexOf('GND')]], earth: [espAt('GND'), ESP_NAMES.lastIndexOf('GND')],
  props: [{ key: 'files', hidden: true, label: 'files' }, { key: 'prog', hidden: true, label: 'prog', type: 'text' }, { key: 'progOf', hidden: true, label: 'progOf', type: 'text' }, { key: 'blocks', hidden: true, label: 'blocks', type: 'text' },
    { key: 'ssid', label: 'Wi-Fi name', type: 'text', def: 'CircuitLab' }, { key: 'pass', label: 'Wi-Fi password', type: 'text', def: 'circuitlab' }],
  label: () => '',
  grabs: (c, p) => Math.hypot(p[0] + 3.4, p[1] - 8.7) < 0.8,
  interact(c, phase) { if (phase === 'down') { c._rst = true; return true; } if (phase === 'up' && c._rst) { c._rst = false; c._kick = true; return true; } return false; },
  draw(g, c, el) {
    const f = g.fg, st = el?.st, m = st?.mcu, on = !!(el && st?.m);
    g.roundRect(-5, -8, 10, 17.4, 0.4, f, g.bg); g.roundRect(-3.6, -10.6, 7.2, 8.4, 0.3, f, g.bg); g.poly([[-2.8, -8.4], [-2.8, -10], [-1.8, -10], [-1.8, -8.8], [-0.8, -8.8], [-0.8, -10], [0.2, -10], [0.2, -8.8], [1.2, -8.8], [1.2, -10], [2.8, -10]], f, false); g.roundRect(-1.4, 7.8, 2.8, 1.8, 0.2, f, g.bg);
    ESP_NAMES.forEach((n, k) => { const l = k < 15, y = (k % 15) - 7, x = l ? -5 : 5; g.line(l ? -6 : 6, y, x, y, g.tc(k)); g.circle(l ? -4.65 : 4.65, y, 0.17, f, g.bg); if (Math.abs(x) - 0.8 > 3.6 || y > -2.2) g.text(n === '3V3' ? '3.3V' : ESP_LABEL[n] || n.replace('IO', ''), l ? -4.3 : 4.3, y, { size: 0.52, align: l ? 'left' : 'right', color: f, rotate: true }); });
    g.text('ESP32', 0, -5.6, { size: 1, weight: 700, color: g.muted, rotate: true });
    const lit = on && st.m[2] === 1; if (lit) g.glow(1.2, 0.2, 1, '64,140,255', 0.9); g.roundRect(0.9, 0, 0.64, 0.4, 0.08, f, lit ? 'rgb(64,140,255)' : g.bg); g.text('2', 0.6, 0.2, { size: 0.42, align: 'right', color: g.muted, rotate: true });
    if (on) g.glow(1.2, 1.2, 0.8, '255,80,70', 0.8); g.roundRect(0.9, 1, 0.64, 0.4, 0.08, f, on ? 'rgb(255,80,70)' : g.bg);
    g.roundRect(-4.1, 8, 1.4, 1.4, 0.2, f, g.bg); g.circle(-3.4, 8.7, 0.4, f, c._rst ? g.on : g.bg); g.text('EN', -2.2, 7.4, { size: 0.4, color: g.muted, rotate: true });
    if (st?.ip) g.text(st.ip, 0, 3.4, { size: 0.55, color: g.muted, rotate: true });
    if (!c.props.prog) g.text('no program', 0, 5, { size: 0.6, color: g.muted, rotate: true }); else if (on && !m && Esp.loading) g.text('loading…', 0, 5, { size: 0.6, color: g.muted, rotate: true });
  },
  paths: () => ESP_NAMES.map((_, k) => ({ pts: [[k < 15 ? -6 : 6, (k % 15) - 7], [k < 15 ? -5 : 5, (k % 15) - 7]], k })),
  mayRest: (k) => !['GND', '3V3'].includes(ESP_NAMES[k]),
  loneV(el, k) { const st = el.st, i = espIo[k], q = i < 0 ? 1 : st.m[i], v = st.vs?.[1] ?? 3.3; return i < 0 ? (ESP_NAMES[k] === 'VIN' ? 4.7 : v) : q === 1 || q === 3 ? v : q === 0 || q === 4 ? 0 : q === 6 ? st.dv[i - 25] : (st.drift ??= 0.9); },
  init(el) { const st = el.st; st.m = new Uint8Array(40).fill(2); st.lv = new Uint8Array(40); st.dv = [0, 0]; st.tx = []; st.rx = []; },
  /* The serial port is on whichever pins the program puts it: each pin may be a TX (0–39) or an RX (40–79). */
  serial: () => ESP_SERIAL,
  baud(el, k) { const c = el.st?.mcu; return c?.e && c.uart && (k < 40 ? c.uart.t === k : c.uart.r === k - 40) ? c.baud : 0; },
  heard(el, k) { const c = el.st.mcu, q = el.st.sin?.[k]; if (c?.e && c.uart && q?.length) { c.push(c.uart.name, 11, Pb.bytes(1, q)); c.told = true; } if (q) q.length = 0; },
  connect(el, net) {
    el.idle = el.pts.map((p) => !!p.lone); el.wired = Uint8Array.from({ length: 40 }, (_, i) => (espTerm[i] >= 0 && !el.idle[espTerm[i]] ? 1 : 0)); Wires.connect(el, net);
    const at = (n) => ESP_PINS.find((i) => el.wired[i] && el.n[espTerm[i]] === n) ?? -1; el.i2c = [];
    for (const e of net.elements) {
      const p = e.def.i2cPins?.(e.c); if (p) { const sda = at(e.n[p[0]]), scl = at(e.n[p[1]]); if (sda >= 0 && scl >= 0 && sda !== scl) el.i2c.push([sda, scl, e]); }
    }
    el.busPins = new Set(el.i2c.flatMap(([a, b]) => [a, b]));
    if (el.st.mcu?.e) this.plug(el);
    if (el.c.props.prog && !Esp.up && !Esp.failed) Esp.load();
  },
  /** The chip learns which devices are on its pins. */
  plug(el) {
    const c = el.st.mcu, want = new Map(); c.mind(ESP_PINS.filter((p) => el.wired[p]));
    for (const [sda, scl, e] of el.i2c) want.set(`i2c:${sda}:${scl}:${e.def.i2cAddress(e.c)}`, () => [Pb.bytes(2, [...Pb.int(1, e.def.i2cAddress(e.c)), ...Pb.int(2, scl), ...Pb.int(3, sda)])]);
    for (const p of [...c.peers]) if (/^i2c:/.test(p) && !want.has(p)) c.unplug(p);
    for (const [n, claims] of want) if (!c.peers.has(n)) c.peer(n, claims());
  },
  start(el, t) {
    const st = el.st, files = Esp.filesOf(el.c.props.prog), im = files ? Esp.image(files) : null; st.mcu?.free();
    if (!im?.files) { st.dead = el.c.props.prog; st.mcu = null; return null; }
    const T = new TextEncoder(), mac = espMac(el), door = files.some((f) => /\b(espnow|aioespnow|u?bluetooth|aioble)\b/.test(f[1])), ssid = String(el.c.props.ssid ?? 'CircuitLab').slice(0, 32); let radio = null, c = null;
    c = new EspChip(im.files, { mac, ssid, pass: String(el.c.props.pass ?? ''), door, on: {
      text: (s) => { for (const x of T.encode(s)) st.tx.push(x); if (st.tx.length > 60000) { st.tx.splice(0, 20000); st.txCut = (st.txCut || 0) + 20000; } },
      i2c: (addr) => { const hit = el.i2c.find(([, , e]) => e.def.i2cAddress(e.c) === addr && e.st?.on); if (hit) c.asked = `i2c:${hit[0]}:${hit[1]}:${addr}`; else { const any = el.i2c.find(([, , e]) => e.def.i2cAddress(e.c) === addr); if (any) c.asked = `i2c:${any[0]}:${any[1]}:${addr}`; } return hit?.[2] || null; },
      serial: (who, bytes) => { if (c.uart?.name === who) for (const b of bytes) Wires.send(el, c.uart.t, b); },
      door: (op, d) => radio?.door(op, d), reset: () => { radio?.reset(); st.ip = ''; Lan.leave(el.id); Lan.join(node); },
    } });
    const node = { id: el.id, mac: Uint8Array.from(mac), name: el.c.name || 'ESP32', push: (u) => { if (c.e) c.e.wifi_rx_push(u); }, get ip() { return st.ip; }, set ip(v) { st.ip = v; } };
    radio = door ? espRadio(el, c, mac) : null; if (!door) Air.leave(el.id); Lan.leave(el.id); if (ssid) Lan.join(node);
    st.mcu = Object.assign(c, { t0: t, src: el.c.props.prog, node, radio, pending: false, tp: 0, usart: {} }); st.ip = ''; st.m.fill(2); st.told = false; st.starts = (st.starts || 0) + 1; st.typed = 0; st.peek = 0;
    this.plug(el); this.sense(el, st.vs); return c;
  },
  get gone() { return null; },
  next(el, limit) {
    const st = el.st, prog = el.c.props.prog; if (st.held || !prog || !Esp.up || st.dead === prog) return Infinity;
    let c = st.mcu;
    if (el.c._again || !c?.e || c.src !== prog) { el.c._again = false; st.dead = null; st.tx.length = 0; st.txCut = 0; c = this.start(el, st.now || 0); if (!c) return Infinity; }
    if (el.c._kick || st.again) { el.c._kick = false; st.again = null; c.reset(); c.t0 = (st.now || 0) - c.base / 1e9; }
    if (c.pending) return c.tp;
    // (after a change, the circuit is worked out a moment later: what it does to the pins is read then, not only at the end of a whole step)
    if (st.peek > (st.now || 0)) { c.pending = true; c.peeking = true; return (c.tp = st.peek); }
    // (typed text goes in as slowly as the firmware can take it)
    if (st.rx.length && c.base + c.now > st.typed) { c.e.uart_input(Uint8Array.from(st.rx.splice(0, 24), (b) => (b === 10 ? 13 : b))); st.typed = c.base + c.now + 2e6; }
    c.radio?.tick();
    for (let u; (u = c.e.wifi_tx_drain()) && u.length;) for (let i = 0; i + 4 <= u.length;) { const n = u[i] | (u[i + 1] << 8) | (u[i + 2] << 16); Lan.from(c.node, u.slice(i + 4, i + 4 + n)); i += 4 + n; }
    if (c.awake) { c.awake = false; if (c.look(true)) this.modes(el, false); }
    const to = (limit - c.t0) * 1e9 - c.base, wired = (p) => !!el.wired[p] && !el.busPins.has(p);
    if (c.events.length ? c.events.some((v) => wired(v[1])) : c.run(to, wired)) {
      // the next change of a wired pin (those before it are of pins nobody sees); a new DAC value or a restart counts as one, now
      while (c.events.length && !wired(c.events[0][1])) c.take(c.events[0][0]);
      const ns = c.events.length ? c.events[0][0] : c.now; c.pending = true; return (c.tp = Math.max(c.t0 + (c.base + ns) / 1e9, st.now || 0));
    }
    if (c.dead) { st.dead = prog; for (const x of new TextEncoder().encode(`\r\n${c.dead}\r\n`)) st.tx.push(x); return Infinity; }
    this.modes(el, true);
    return Infinity;
  },
  fire(el) { const c = el.st.mcu; if (!c?.pending) return; c.pending = false; if (c.peeking) { c.peeking = false; el.st.peek = 0; return; } el.st.peek = c.tp + 1.5e-6; if (c.events.length) c.take(c.events[0][0]); this.modes(el, false); },
  /** What each pin does now. lone: only those with nothing on them. */
  modes(el, lone) { const st = el.st, c = st.mcu; for (const i of ESP_PINS) { if (lone && el.wired[i]) continue; const q = c.mode(i); st.m[i] = q; if (q === 6) st.dv[i - 25] = (c.dac[i - 25] / 255) * (st.vs?.[1] ?? 3.3); if (!el.wired[i]) { c.feed(i, q === 1 || q === 3 ? 1 : 0); if (ESP_ADC.has(i)) c.volts(i, this.loneV(el, espTerm[i]), 60); } } },
  /** The pins' voltages, for the program to read. vs: [VIN, 3.3 V, EN, 40 pins]. */
  sense(el, vs) {
    const st = el.st, c = st.mcu; if (!c?.e || !vs) return; const v3 = Math.max(vs[1], 0.5);
    for (const i of ESP_PINS) { if (!el.wired[i]) continue; const v = vs[3 + i]; if (ESP_ADC.has(i)) c.volts(i, v); if (!el.busPins.has(i)) { const hi = v > v3 * (st.lv[i] ? 0.42 : 0.54) ? 1 : 0; st.lv[i] = hi; c.feed(i, hi); } }
  },
  /* ---- the circuit ---- */
  stamp(el, S) {
    const n = el.n, m = el.st.m, idle = el.idle || [], G = (name) => n[espAt(name)], v3 = G('3V3');
    if (!idle[espAt('VIN')]) { S.G(G('VIN'), 0, 3); S.Isrc(0, G('VIN'), 14.1); }                            // (USB's 5 V, behind its Schottky diode)
    S.G(v3, 0, 5); S.Isrc(0, v3, 16.5); if (!idle[espAt('EN')]) S.G(G('EN'), v3, 1e-4);
    for (const i of ESP_PINS) {
      const k = espTerm[i]; if (idle[k]) continue; const q = el.busPins?.has(i) ? 3 : m[i];
      if (q === 6) { S.G(n[k], 0, 1 / ESP_DACR); S.Isrc(0, n[k], el.st.dv[i - 25] / ESP_DACR); continue; }
      S.G(n[k], v3, q === 1 ? 1 / ESP_R : q === 3 ? 1 / ESP_PULL : 1e-12); S.G(n[k], 0, q === 0 ? 1 / ESP_R : q === 4 ? 1 / ESP_PULL : 1e-10);
    }
  },
  accept(el, S) {
    const n = el.n, st = el.st, idle = el.idle || [], V = (name) => S.V(n[espAt(name)]), v3 = V('3V3'), ti = el.ti && el.ti.length === n.length ? el.ti.fill(0) : (el.ti = new Array(n.length).fill(0)), vs = st.vs ||= new Float64Array(43);
    let gnd = 0, reg = 0, over = false, high = false;
    for (const i of ESP_PINS) {
      const k = espTerm[i]; if (idle[k]) { vs[3 + i] = this.loneV(el, k); continue; }
      const v = S.V(n[k]), q = el.busPins?.has(i) ? 3 : st.m[i], i3 = q === 1 ? (v - v3) / ESP_R : q === 3 ? (v - v3) / ESP_PULL : 0, i0 = q === 0 ? v / ESP_R : q === 4 ? v / ESP_PULL : q === 6 ? (v - st.dv[i - 25]) / ESP_DACR : 0;
      vs[3 + i] = v; ti[k] = i3 + i0; reg -= i3; gnd -= i0; if (Math.abs(ti[k]) > ESP_IMAX * 1.02) over = true; if (v > ESP_VMAX + 0.2 || v < -0.5) high = true;
    }
    const vin = idle[espAt('VIN')] ? 0 : V('VIN') * 3 - 14.1, i3 = v3 * 5 - 16.5; ti[espAt('VIN')] = vin; ti[espAt('3V3')] = i3 + reg; ti[espAt('GND')] = gnd - vin - i3;
    st.out3 = -i3; st.high = high; st.hot = over || high || -i3 > 0.5; vs[0] = idle[espAt('VIN')] ? 4.7 : V('VIN'); vs[1] = v3; vs[2] = idle[espAt('EN')] ? v3 : V('EN');
    if (S.mode !== 'tran') return;
    st.now = S.t; st.drift = clamp((st.drift ?? 0.9) + (Math.random() - 0.5) * 0.04, 0.2, 1.6);
    if (vs[2] < 0.8 || el.c._rst) { if (!st.held) { st.held = true; st.m.fill(2); if (st.mcu) { st.mcu.pending = false; st.again = 'reset'; } } } else st.held = false;
    this.sense(el, vs);
  },
  over: (el) => !!el.st.hot,
  scopes: [],
  measure: (el, S) => ({ v: S.V(el.n[espAt('3V3')]), i: el.st?.out3 || 0 }),
  readout(el) {
    const st = el.st || {}, c = st.mcu;
    return [['Program', !el.c.props.prog ? 'none yet' : Esp.failed && !Esp.up ? 'couldn’t be loaded' : st.held ? 'held in reset' : st.dead ? 'stopped' : c ? 'running' : Esp.up ? 'ready' : 'loading'], ['Running for', c ? fmtTime(c.now / 1e9) : '—'], ['From 3.3 V', fmtSI(Math.max(0, st.out3 || 0), 'A')], ...(st.ip ? [['Wi-Fi address', st.ip]] : []), ...(st.high ? [['Over 3.3 V', 'a pin has too much voltage']] : [])];
  },
  inspect(app, host, c) { app.inspectBoard(host, c); },
  placed(app) { app.boardPace(); },
  openLabel: 'Code',
  open(app, c) { app.openBoard(c); },
});
const ESP_SERIAL = [...range(40, (i) => ({ tx: ESP_PINS.includes(i) && !ESP_INPUT.has(i) && i !== 1 && i !== 3 ? espTerm[i] : -1, rx: -1 })), ...range(40, (i) => ({ tx: -1, rx: ESP_PINS.includes(i) && i !== 1 && i !== 3 ? espTerm[i] : -1 }))];
