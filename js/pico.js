'use strict';
// The Raspberry Pi Pico: an RP2040 (two-core ARM Cortex-M0+ at 125 MHz, one of them simulated) running the real MicroPython
// firmware, programmed in Python (js/code.js). The chip is rp2040js with a faster processor loop of Circuit Lab's, in js/vendor/rp2040,
// loaded when a Pico is first used.
//
// The program is the board's files as text (props.prog: [[name, text], …] in JSON; props.files: as they are being written). They are put into
// the flash as over a USB cable, by the firmware itself (PICO_ENGINE.image), and main.py runs when the board is switched on.
//
// In time it works as the Arduino does (js/mcu.js): the processor runs ahead to the instruction that changes a wired pin, and the solver's
// step ends there. Pins are as the chip's, at 3.3 V: an output has about 40 Ω, a pull-up or pull-down 60 kΩ, the ADC (GP26–28) 12 bits. I²C goes
// to the modules inside the processor, by bytes or bit by bit; UART and SPI blocks don't drive the pins (SoftSPI and PIO do).

const PICO_R = 40, PICO_PULL = 60e3, PICO_IMAX = 0.016, PICO_VMAX = 3.63;
const PICO_LEFT = ['GP0', 'GP1', 'GND', 'GP2', 'GP3', 'GP4', 'GP5', 'GND', 'GP6', 'GP7', 'GP8', 'GP9', 'GND', 'GP10', 'GP11', 'GP12', 'GP13', 'GND', 'GP14', 'GP15'];
const PICO_RIGHT = ['VBUS', 'VSYS', 'GND', '3V3_EN', '3V3', 'VREF', 'GP28', 'GND', 'GP27', 'GP26', 'RUN', 'GP22', 'GND', 'GP21', 'GP20', 'GP19', 'GP18', 'GND', 'GP17', 'GP16'];
const PICO_NAMES = [...PICO_LEFT, ...PICO_RIGHT], picoAt = (n) => PICO_NAMES.indexOf(n);
const picoGp = PICO_NAMES.map((n) => (/^GP\d/.test(n) ? +n.slice(2) : -1)), picoTerm = range(30, (i) => picoAt('GP' + i));      // (a pin's number, and its place on the board)
const PY_NAME = /^[A-Za-z0-9_][\w\-.]{0,60}\.(py|txt|json|csv|bin)$/;
/* What is printed before the computer has found the board on USB would wait there, unseen, until something else is printed. */
const PICO_BOOT = '# From Circuit Lab: waits for the USB cable, so nothing that is printed is lost.\nimport time\ntime.sleep_ms(15)\n';

const Pico = {
  up: false, loading: null, failed: false,
  base: () => new URL('js/vendor/rp2040/', location.protocol === 'file:' ? APP_URL : document.baseURI).href,
  /** The emulator and the firmware, fetched once: true when they are there. */
  load() {
    if (this.up) return Promise.resolve(true);
    return this.loading ||= (async () => {
      const add = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = this.base() + src; s.onload = ok; s.onerror = () => { s.remove(); no(new Error(src)); }; document.head.appendChild(s); });
      try { for (const f of ['rp2040js.js', 'circuitlab.js', 'firmware.js']) if (!(this.got ||= new Set()).has(f)) { await add(f); this.got.add(f); } await PICO_ENGINE.ready(); this.up = true; this.failed = false; } catch { this.failed = true; }
      this.loading = null;
      return this.up;
    })();
  },
  /** The files a program is made of, checked: [[name, text], …], or null. */
  filesOf(prog) {
    let l; try { l = JSON.parse(prog); } catch { return null; }
    if (!Array.isArray(l)) return null;
    const seen = new Set(), out = l.slice(0, 40).filter((f) => Array.isArray(f) && typeof f[0] === 'string' && typeof f[1] === 'string' && PY_NAME.test(f[0]) && !seen.has(f[0]) && seen.add(f[0])).map((f) => [f[0], f[1].slice(0, 400000)]);
    return out.length ? out : null;
  },
  /** The flash with these files in it: { files, errors }, or { error }. */
  image(files) {
    const all = files.some((f) => f[0] === 'boot.py') ? files : [['boot.py', PICO_BOOT], ...files];
    try { return PICO_ENGINE.image(all); } catch (e) { return { error: String(e.message || e) }; }
  },
};

def('pico', {
  name: 'Raspberry Pi Pico', cat: 'Microcontrollers', prefix: 'A', board: true, lang: 'python',
  desc: 'An RP2040 board (ARM, 125 MHz, 3.3 V) that runs MicroPython, powered by its USB plug. Double-tap it to write its program; its GND is the circuit’s ground.',
  terms: [...PICO_LEFT.map((_, i) => [-6, i - 10]), ...PICO_RIGHT.map((_, i) => [6, i - 10])], termNames: PICO_NAMES,
  box: [-6, -12, 6, 10], labelOff: [0, -12.4],
  joins: () => { const g = PICO_NAMES.map((n, k) => (n === 'GND' ? k : -1)).filter((k) => k >= 0); return g.slice(1).map((k) => [g[0], k]); },
  earth: PICO_NAMES.map((n, k) => (n === 'GND' ? k : -1)).filter((k) => k >= 0),
  props: [{ key: 'files', hidden: true, label: 'files' }, { key: 'prog', hidden: true, label: 'prog', type: 'text' }, { key: 'progOf', hidden: true, label: 'progOf', type: 'text' }, { key: 'blocks', hidden: true, label: 'blocks', type: 'text' }],
  label: () => '',
  draw(g, c, el) {
    const f = g.fg, st = el?.st, m = st?.mcu, on = !!(el && st?.m);
    g.roundRect(-5, -11, 10, 21, 0.4, f, g.bg); g.roundRect(-1.5, -12, 3, 2.6, 0.2, f, g.bg);
    PICO_NAMES.forEach((n, k) => {
      const l = k < 20, y = (k % 20) - 10, x = l ? -5 : 5;
      g.line(l ? -6 : 6, y, x, y, g.tc(k)); g.circle(l ? -4.65 : 4.65, y, 0.17, f, g.bg);
      g.text(n === '3V3' ? '3.3V' : n === '3V3_EN' ? 'EN' : n.replace(/^GP/, ''), l ? -4.2 : 4.2, y, { size: 0.55, align: l ? 'left' : 'right', color: f, rotate: true });
    });
    g.roundRect(-1.7, -2.2, 3.4, 3.4, 0.2, f, g.bg); g.text('RP2040', 0, -0.5, { size: 0.6, color: g.muted, rotate: true });
    const lit = on && st.m[25] === 1;
    if (lit) g.glow(-1.9, -8.2, 1, '52,199,89', 0.9);
    g.roundRect(-2.2, -8.4, 0.64, 0.4, 0.08, f, lit ? 'rgb(52,199,89)' : g.bg); g.text('LED', -1.3, -8.2, { size: 0.42, align: 'left', color: g.muted, rotate: true });
    g.text('Pico', 0, 4, { size: 1.5, weight: 700, color: g.muted, rotate: true });
    if (!c.props.prog) g.text('no program', 0, 6, { size: 0.6, color: g.muted, rotate: true }); else if (on && !m && Pico.loading) g.text('loading…', 0, 6, { size: 0.6, color: g.muted, rotate: true });
  },
  paths: () => PICO_NAMES.map((_, k) => ({ pts: [[k < 20 ? -6 : 6, (k % 20) - 10], [k < 20 ? -5 : 5, (k % 20) - 10]], k })),
  mayRest: (k) => PICO_NAMES[k] !== 'GND' && PICO_NAMES[k] !== '3V3' && PICO_NAMES[k] !== 'VBUS',
  loneV(el, k) { const st = el.st, i = picoGp[k], q = i < 0 ? 1 : st.m[i], v = st.vs?.[1] ?? 3.3; return i < 0 ? (PICO_NAMES[k] === 'VSYS' ? 4.7 : v) : q === 1 || q === 3 ? v : q === 0 || q === 4 ? 0 : (st.drift ??= 0.9); },
  init(el) { const st = el.st; st.m = new Uint8Array(30).fill(4); st.lv = new Uint8Array(30); st.tx = []; st.rx = []; },
  /** Which I²C devices are on which pair of pins, and which pins go anywhere. */
  connect(el, net) {
    el.wired = 0; el.idle = el.pts.map((p) => !!p.lone);
    const buses = new Map();
    for (const e of net.elements) {
      const p = e.def.i2cPins?.(e.c);
      if (!p) continue;
      const sda = range(29, (i) => i).filter((i) => picoTerm[i] >= 0 && el.n[picoTerm[i]] === e.n[p[0]]), scl = range(29, (i) => i).filter((i) => picoTerm[i] >= 0 && el.n[picoTerm[i]] === e.n[p[1]]);
      if (!sda.length || !scl.length || !e.n[p[0]] || !e.n[p[1]] || sda[0] === scl[0]) continue;
      const key = sda[0] + ',' + scl[0]; if (!buses.has(key)) buses.set(key, { sda: sda[0], scl: scl[0], devs: [] }); buses.get(key).devs.push(e);
    }
    el.buses = [...buses.values()]; el.busPins = new Set(el.buses.flatMap((b) => [b.sda, b.scl]));
    for (let i = 0; i < 29; i++) if (picoTerm[i] >= 0 && !el.idle[picoTerm[i]] && !el.busPins.has(i)) el.wired |= 1 << i;
    // (the devices are found anew at every change of the circuit: what is on the same wires goes on as it was)
    const old = el.st.mcu?.buses, same = old && old.length === el.buses.length && old.every((b, i) => b.sda === el.buses[i].sda && b.scl === el.buses[i].scl);
    if (same) old.forEach((b, i) => { b.devs = el.buses[i].devs; if (b.dev) b.dev = b.devs.find((e) => e.id === b.dev.id) || null; }); else if (old) el.st.again = 'power';
    if (el.c.props.prog && !Pico.up && !Pico.failed) Pico.load();
  },
  /** Switched on at a time, with its program; keep: what is in its flash stays as it is (it was only reset). */
  start(el, t, keep) {
    const st = el.st, files = Pico.filesOf(el.c.props.prog), im = keep || !files ? null : Pico.image(files);
    if (!keep && !im?.files) { st.dead = el.c.props.prog; return null; }
    const text = (b) => { for (const x of b) st.tx.push(x); if (st.tx.length > 60000) { st.tx.splice(0, 20000); st.txCut = (st.txCut || 0) + 20000; } };
    const p = PICO_ENGINE.make({ files: im?.files, flash: keep, onText: text, buses: el.buses || [] });
    st.mcu = Object.assign(p, { t0: t, src: el.c.props.prog, buses: el.buses || [], pending: false, tp: 0, usart: {} });
    st.nm = null; st.m.fill(4); st.told = false; st.heard = []; st.starts = (st.starts || 0) + 1;
    this.sense(el, st.vs);
    return st.mcu;
  },
  next(el, limit) {
    const st = el.st, prog = el.c.props.prog;
    if (st.held || !prog || !Pico.up || st.dead === prog) return Infinity;
    let m = st.mcu;
    if (el.c._again || !m || m.src !== prog || st.again) { const keep = !el.c._again && m && m.src === prog && st.again !== 'power' ? m.rp.flash : null; el.c._again = false; st.again = null; if (!keep) { st.tx.length = 0; st.txCut = 0; } m = this.start(el, st.now || 0, keep); if (!m) return Infinity; }
    if (m.pending) return m.tp;
    if (st.rx.length) st.rx.splice(0, m.send(st.rx.map((b) => (b === 10 ? 13 : b))));       // (Enter is a carriage return, as a terminal sends it)
    const to = limit - m.t0;
    while (m.time < to) {
      if (!m.run(to)) break;
      if (m.rp.reboot) { st.again = 'reset'; this.start(el, m.t0 + m.time, m.rp.flash); st.again = null; return this.next(el, limit); }
      const ch = m.rp.changed, nm = st.nm ||= Uint8Array.from(st.m); m.rp.changed = 0;
      for (let i = 0; i < 30; i++) if ((ch >> i) & 1) nm[i] = m.rp.gpio[i].value;
      if (ch & el.wired) { m.pending = true; return (m.tp = Math.max(m.t0 + m.time, st.now || 0)); }
      for (let i = 0; i < 30; i++) if ((ch >> i) & 1) { st.m[i] = nm[i]; if (!el.busPins?.has(i) && i !== 24) this.feed(el, i, this.loneLevel(st, i)); }
    }
    return Infinity;
  },
  fire(el) { const st = el.st; if (!st.mcu?.pending) return; st.mcu.pending = false; st.m.set(st.nm); },
  /** What a pin nothing is wired to reads: what it puts out itself, or its pull. */
  loneLevel: (st, i) => { const q = st.m[i]; return q === 1 || q === 3 ? 1 : q === 5 ? st.lv[i] : 0; },
  feed(el, i, v) { const st = el.st; if (st.lv[i] !== v || !st.told) { st.lv[i] = v; st.mcu.rp.gpio[i].setInputValue(!!v); } },
  /** The pins' voltages, for the program to read. vs: [5 V, 3.3 V, reference, run, enable, 30 pins]. */
  sense(el, vs) {
    const st = el.st, m = st.mcu;
    if (!m) return;
    const v3 = vs ? Math.max(vs[1], 0.5) : 3.3;
    for (let i = 0; i < 30; i++) {
      if (i === 24 || el.busPins?.has(i)) continue;
      const k = picoTerm[i];
      if (!vs || k < 0 || el.idle?.[k]) { this.feed(el, i, this.loneLevel(st, i)); if (k >= 0 && i >= 26) m.rp.adc.channelValues[i - 26] = vs ? this.count(vs[5 + i], vs[2]) : 0; continue; }
      const v = vs[5 + i];
      if (i >= 26) m.rp.adc.channelValues[i - 26] = this.count(v, vs[2]);
      this.feed(el, i, v > v3 * (st.lv[i] ? 0.42 : 0.54) ? 1 : 0);
    }
    st.told = true;
  },
  count: (v, ref) => clamp(Math.round((v / Math.max(ref, 0.5)) * 4095 + (Math.random() - 0.5) * 3), 0, 4095),       // (its last bits are never quite still)
  /* ---- the circuit ---- */
  stamp(el, S) {
    const n = el.n, m = el.st.m, idle = el.idle || [], G = (name) => n[picoAt(name)], v3 = G('3V3'), off = el.st.off;
    S.G(G('VBUS'), 0, 20); S.Isrc(0, G('VBUS'), 100);                        // (USB: 5 V behind 50 mΩ)
    if (!idle[picoAt('VSYS')]) { S.G(G('VSYS'), 0, 3); S.Isrc(0, G('VSYS'), 14.1); }       // (behind its Schottky diode)
    S.G(v3, 0, off ? 1e-3 : 5); S.Isrc(0, v3, off ? 0 : 16.5);                // (its regulator)
    if (!idle[picoAt('VREF')]) S.G(G('VREF'), v3, 1 / 200);
    if (!idle[picoAt('RUN')]) S.G(G('RUN'), v3, 1 / 5e4);
    if (!idle[picoAt('3V3_EN')]) { S.G(G('3V3_EN'), 0, 1e-5); S.Isrc(0, G('3V3_EN'), 4.7e-5); }
    for (let i = 0; i < 29; i++) {
      const k = picoTerm[i];
      if (k < 0 || idle[k]) continue;
      const q = el.busPins?.has(i) ? 3 : m[i];
      S.G(n[k], v3, q === 1 ? 1 / PICO_R : q === 3 || q === 5 ? 1 / PICO_PULL : 1e-12);
      S.G(n[k], 0, q === 0 ? 1 / PICO_R : q === 4 ? 1 / PICO_PULL : 1e-10);
    }
  },
  accept(el, S) {
    const n = el.n, st = el.st, idle = el.idle || [], V = (name) => S.V(n[picoAt(name)]), v3 = V('3V3'), ti = el.ti && el.ti.length === n.length ? el.ti.fill(0) : (el.ti = new Array(n.length).fill(0)), vs = st.vs ||= new Float64Array(35);
    let gnd = 0, reg = 0, over = false, high = false;
    for (let i = 0; i < 30; i++) {
      const k = picoTerm[i];
      if (k < 0) continue;
      if (idle[k]) { vs[5 + i] = this.loneV(el, k); continue; }
      const v = S.V(n[k]), q = el.busPins?.has(i) ? 3 : st.m[i], i3 = q === 1 ? (v - v3) / PICO_R : q === 3 || q === 5 ? (v - v3) / PICO_PULL : 0, i0 = q === 0 ? v / PICO_R : q === 4 ? v / PICO_PULL : 0;
      vs[5 + i] = v; ti[k] = i3 + i0; reg -= i3; gnd -= i0;
      if (Math.abs(ti[k]) > PICO_IMAX) over = true;
      if (v > PICO_VMAX + 0.2 || v < -0.5) high = true;
    }
    const usb = (V('VBUS') - 5) * 20, sys = idle[picoAt('VSYS')] ? 0 : V('VSYS') * 3 - 14.1, i3 = st.off ? v3 * 1e-3 : v3 * 5 - 16.5;
    ti[picoAt('VBUS')] = usb; ti[picoAt('VSYS')] = sys; ti[picoAt('3V3')] = i3 + reg; ti[picoAt('GND')] = gnd - usb - sys - i3;
    st.out3 = -i3; st.high = high; st.hot = over || high || -usb > 0.5 || -i3 > 0.35;
    vs[0] = V('VBUS'); vs[1] = v3; vs[2] = idle[picoAt('VREF')] ? v3 : V('VREF'); vs[3] = idle[picoAt('RUN')] ? v3 : V('RUN'); vs[4] = idle[picoAt('3V3_EN')] ? 4.7 : V('3V3_EN');
    if (S.mode !== 'tran') return;
    st.now = S.t; st.drift = clamp((st.drift ?? 0.9) + (Math.random() - 0.5) * 0.04, 0.2, 1.6); st.off = vs[4] < 1;
    if (vs[3] < 0.8 || st.off) { if (!st.held) { st.held = true; st.m.fill(4); st.nm = null; if (st.mcu) { st.mcu.pending = false; st.again = 'reset'; } } } else st.held = false;
    this.sense(el, vs);
  },
  over: (el) => !!el.st.hot,
  scopes: [],
  measure: (el, S) => ({ v: S.V(el.n[picoAt('3V3')]), i: el.st?.out3 || 0 }),
  readout(el) {
    const st = el.st || {}, m = st.mcu;
    return [['Program', !el.c.props.prog ? 'none yet' : Pico.failed && !Pico.up ? 'couldn’t be loaded' : st.held ? 'held in reset' : m ? 'running' : st.dead ? 'it doesn’t fit' : Pico.up ? 'ready' : 'loading'], ['Running for', m ? fmtTime(m.time) : '—'], ['From 3.3 V', fmtSI(Math.max(0, st.out3 || 0), 'A')], ...(st.high ? [['Over 3.3 V', 'a pin has too much voltage']] : [])];
  },
  inspect(app, host, c) { app.inspectBoard(host, c); },
  placed(app) { app.boardPace(); },
  openLabel: 'Code',
  open(app, c) { app.openBoard(c); },
});
