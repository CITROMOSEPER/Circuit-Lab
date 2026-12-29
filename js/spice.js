'use strict';
// SPICE: real parts from their makers' .model lines, and the circuit as a netlist.
//
// Reading: a .model line (typed or pasted in, or from a .lib, .mod or .txt file) becomes the values of a
// diode, a bipolar transistor, a MOSFET or a JFET here. The parts work by the same equations as SPICE's own
// (js/components.js), so the numbers mean the same; those they have no use for are named, not hidden.
//
// Writing: every part of the circuit, sheets and custom parts taken apart, as a netlist for LTspice or
// ngspice. What SPICE has no part for (an op-amp, a logic gate) is written as a small subcircuit doing the
// same; what can't be written stands in the file as a comment, and is told.

const Spice = (() => {
  /* ---------- reading ---------- */

  const UNIT = { t: 1e12, g: 1e9, meg: 1e6, mil: 25.4e-6, k: 1e3, m: 1e-3, u: 1e-6, 'µ': 1e-6, 'μ': 1e-6, n: 1e-9, p: 1e-12, f: 1e-15 };
  /** A number as SPICE writes it: M is milli, MEG mega, and letters after that are only a unit (10pF). */
  function number(s) {
    const m = String(s).trim().match(/^([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*(meg|mil|[tgkmunpfµμ])?/i);
    return m ? parseFloat(m[1]) * (m[2] ? UNIT[m[2].toLowerCase()] : 1) : NaN;
  }

  const KINDS = { D: 'diode', NPN: 'npn', PNP: 'pnp', NMOS: 'nmos', PMOS: 'pmos', NJF: 'njf', PJF: 'pjf' };
  /** The .model lines in a text: [{ name, kind, type (of part here), p: { KEY: number } }], and what couldn't be read. */
  function read(text) {
    const lines = [], models = [], bad = [];
    for (let l of String(text).replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)) {
      l = l.replace(/;.*$/, '').replace(/\s\$\s.*$/, '').trim();
      if (!l || l[0] === '*') continue;
      if (l[0] === '+' && lines.length) lines[lines.length - 1] += ' ' + l.slice(1); else lines.push(l);
    }
    for (const l of lines) {
      const m = l.match(/^\.model\s+(\S+)\s+(ako\s*:\s*\S+\s+)?([a-z]+)\s*(.*)$/i);
      if (!m) continue;
      const name = m[1], p = {}, rest = m[4].replace(/[(),]/g, ' '), words = rest.replace(/[\w.]+\s*=\s*\S+/g, ' ').toLowerCase();
      let kind = m[3].toUpperCase();
      for (const q of rest.matchAll(/([a-z_][\w.]*)\s*=\s*(\S+)/gi)) { const v = number(q[2]); if (Number.isFinite(v)) p[q[1].toUpperCase()] = v; }
      const v = kind === 'VDMOS';
      if (v) kind = /\bpchan\b/.test(words) ? 'PMOS' : 'NMOS';
      if (m[2] || !KINDS[kind] || (kind.endsWith('MOS') && p.LEVEL > 3)) { bad.push(name); continue; }
      models.push({ name, kind, type: KINDS[kind], vdmos: v, p });
    }
    return { models, bad };
  }

  /* What of a model has no part in the equations here, but is no loss at room temperature: not worth telling. */
  const QUIET = new Set('EG XTI XTB TNOM T_MEASURED TREF KF AF LEVEL MFG TYPE VCEO ICRATING IAVE VPK IPK IRMS IBV RON QG VDS NBV IBVL NBVL TBV1 TBV2 TIKF TRS1 TRS2 TT1 TT2 TM1 TM2 FC BETATCE VTOTC W L TOX UO CGSO CGDO CGBO'.split(' '));
  /** A model as the values of a part here: { type, props, left: names of the numbers it has no use for }. */
  function propsOf(m) {
    const p = m.p, used = new Set();
    const g = (keys, d) => { for (const k of keys.split(' ')) { used.add(k); } for (const k of keys.split(' ')) if (p[k] !== undefined) return p[k]; return d; };
    let o;
    if (m.type === 'diode') {
      o = { is: g('IS JS', 1e-14), n: g('N', 1), rs: Math.max(g('RS', 0), 1e-3), cj: g('CJO CJ0 CJ', 0), tt: g('TT', 0), vj: g('VJ PB', 1), m: g('M MJ', 0.5), bv: Math.abs(g('BV VB', 0)) };
    } else if (m.type === 'npn' || m.type === 'pnp') {
      const is = g('IS', 1e-16);
      o = {
        beta: g('BF', 100), is, vaf: Math.abs(g('VAF VA', 0)), cje: g('CJE', 0), cjc: g('CJC', 0), tf: g('TF', 0),
        nf: g('NF', 1), nr: g('NR', 1), br: g('BR', 1), ise: g('ISE', 0) || g('C2', 0) * is, ne: g('NE', 1.5), isc: g('ISC', 0) || g('C4', 0) * is, nc: g('NC', 2),
        var: Math.abs(g('VAR VB', 0)), ikf: g('IKF IK', 0), ikr: g('IKR', 0), rb: g('RB', 0), rc: g('RC', 0), re: g('RE', 0),
        vje: g('VJE PE', 0.75), mje: g('MJE ME', 0.33), vjc: g('VJC PC', 0.75), mjc: g('MJC MC', 0.33), tr: g('TR', 0),
      };
    } else if (m.type === 'njf' || m.type === 'pjf') {
      const vp = Math.max(0.01, Math.abs(g('VTO VT0', -2)));
      o = { vp, idss: g('BETA', 1e-4) * vp * vp, lambda: g('LAMBDA', 0), cgs: g('CGS', 0), cgd: g('CGD', 0), is: g('IS', 1e-14), pb: g('PB', 1), m: g('M', 0.5) };
    } else {
      const s = m.type === 'pmos' ? -1 : 1, vt = s * g('VTO VT0 VTH0', 0), lambda = g('LAMBDA', 0);
      if (m.vdmos) o = { vt, k: g('KP', 1), lambda, cgs: g('CGS', 0), cgd: Math.sqrt(g('CGDMAX', 0) * g('CGDMIN', 0)), cds: g('CJO', 0) };      // (its gate–drain capacitance swings between the two: the middle)
      else {
        const W = p.W ?? 1e-4, L = p.L ?? 1e-4, cox = p.TOX > 0 ? 3.45e-11 / p.TOX : 0;
        o = { vt, k: (g('KP', cox ? (p.UO ?? 600) * 1e-4 * cox : 2e-5) * W) / L, lambda, cgs: (p.CGSO ?? 0) * W + (2 / 3) * cox * W * L, cgd: (p.CGDO ?? 0) * W, cds: g('CBD', 0) };
      }
    }
    o.model = m.name;
    return { type: m.type, props: o, left: Object.keys(p).filter((k) => !used.has(k) && !QUIET.has(k) && p[k] !== 0) };
  }

  const n6 = (v) => String(+(+v).toPrecision(6));
  /** A part's values as a .model line. */
  function modelText(type, p, name) {
    const kind = Object.keys(KINDS).find((k) => KINDS[k] === type), w = [];
    const put = (key, v) => { if (Number.isFinite(v) && v !== 0) w.push(`${key}=${n6(v)}`); };
    if (type === 'diode') { put('IS', p.is); put('N', p.n); put('RS', p.rs ?? DIODE_RS); put('CJO', p.cj); put('VJ', p.vj ?? 0.75); put('M', p.m ?? 0.33); put('TT', p.tt); if (p.bv) { put('BV', p.bv); put('IBV', p.ibv ?? 1e-3); } }
    else if (type === 'npn' || type === 'pnp') {
      put('IS', p.is); put('BF', p.beta); put('VAF', p.vaf); put('IKF', p.ikf); put('ISE', p.ise); if (p.ise) put('NE', p.ne ?? 1.5); put('NF', p.nf);
      put('BR', p.br || 1); put('NR', p.nr); put('VAR', p.var); put('IKR', p.ikr); put('ISC', p.isc); if (p.isc) put('NC', p.nc ?? 2);
      put('RB', p.rb); put('RC', p.rc); put('RE', p.re); put('CJE', p.cje); put('VJE', p.vje ?? 0.75); put('MJE', p.mje ?? 0.33); put('CJC', p.cjc); put('VJC', p.vjc ?? 0.75); put('MJC', p.mjc ?? 0.33); put('TF', p.tf); put('TR', p.tr);
    } else if (type === 'njf' || type === 'pjf') { put('VTO', -p.vp); put('BETA', p.idss / (p.vp * p.vp)); put('LAMBDA', p.lambda); put('IS', p.is || 1e-14); put('CGS', p.cgs); put('CGD', p.cgd); put('PB', p.pb || 1); put('M', p.m); }
    else { w.push('LEVEL=1'); put('VTO', type === 'pmos' ? -p.vt : p.vt); put('KP', p.k); put('LAMBDA', p.lambda); put('CGSO', p.cgs / 1e-4); put('CGDO', p.cgd / 1e-4); put('CBD', p.cds); }      // (for a channel of 100 µ by 100 µ)
    return `.model ${name} ${kind}(${w.join(' ')})`;
  }

  /* Common parts, by the models their makers give out. */
  const KNOWN = `
.model 1N4148 D(IS=2.52n RS=.568 N=1.752 CJO=4p M=.4 TT=20n BV=100)
.model 1N4007 D(IS=7.02767n RS=.0341512 N=1.80803 CJO=10p VJ=.7 M=.5 TT=100n BV=1000)
.model 1N5819 D(IS=31.7u RS=.051 N=1.373 CJO=110p M=.35 BV=40)
.model 2N3904 NPN(IS=6.734f VAF=74.03 BF=416.4 NE=1.259 ISE=6.734f IKF=66.78m BR=.7371 NC=2 RC=1 CJC=3.638p MJC=.3085 VJC=.75 CJE=4.493p MJE=.2593 VJE=.75 TR=239.5n TF=301.2p RB=10)
.model 2N2222 NPN(IS=14.34f VAF=74.03 BF=255.9 NE=1.307 ISE=14.34f IKF=.2847 BR=6.092 NC=2 RC=1 CJC=7.306p MJC=.3416 VJC=.75 CJE=22.01p MJE=.377 VJE=.75 TR=46.91n TF=411.1p RB=10)
.model 2N3906 PNP(IS=1.41f VAF=18.7 BF=180.7 NE=1.5 IKF=80m BR=4.977 NC=2 RC=2.5 CJC=9.728p MJC=.5776 VJC=.75 CJE=8.063p MJE=.3677 VJE=.75 TR=33.42n TF=179.3p RB=10)
.model 2N7000 VDMOS(VTO=1.6 KP=.17 CGS=50p CGDMAX=80p CGDMIN=12p CJO=50p)
.model 2N3819 NJF(BETA=1.304m LAMBDA=2.25m VTO=-3 IS=33.57f CGD=1.6p CGS=2.414p PB=1 M=.3622)
.model 2N5457 NJF(BETA=1.125m LAMBDA=2.3m VTO=-1.372 IS=181.3f CGD=2.8p CGS=2.916p PB=1 M=.3622)
`;
  let known = null;
  /** The parts known by name, for a type of part here. */
  const knownFor = (type) => (known ||= read(KNOWN).models).filter((m) => m.type === type);

  /** The text of a model file (LTspice keeps some of its own in UTF-16). */
  async function fileText(file) {
    const u = new Uint8Array(await file.arrayBuffer());
    if ((u[0] === 0xff && u[1] === 0xfe) || (u.length > 3 && !u[1] && !u[3])) return new TextDecoder('utf-16le').decode(u);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u); } catch { return new TextDecoder('windows-1252').decode(u); }
  }

  /* ---------- writing ---------- */

  const QUIETLY = new Set(['ground', 'netlabel', 'sheetpin', 'subsheet', 'text', 'logicout', 'voltmeter', 'dmm', 'oscilloscope', 'splitter']);      // (nothing of these in a netlist)
  const GATES = { not: ['buf', 1], buf: ['buf', 0], and: ['and', 0], nand: ['and', 1], or: ['or', 0], nor: ['or', 1], xor: ['xor', 0], xnor: ['xor', 1] };
  /** The circuit as a SPICE netlist: { text, left: names of the parts that aren't in it }. root: the whole circuit; o: { title, tmax }. */
  function write(root, o = {}) {
    const net = buildNetlist(root), out = [], models = new Map(), subs = new Map(), left = [], names = new Set(), ties = [];
    // Nodes by their labels' names, where they have one.
    const node = new Map([[0, '0']]), taken = new Set(['0', 'gnd']);
    const clean = (s) => String(s).normalize('NFKD').replace(/[^\w]+/g, '_').replace(/^_+|_+$/g, '');
    for (const e of net.elements) {
      if (e.type !== 'netlabel' || e.scope || node.has(e.n[0])) continue;
      const n = clean(e.c.props.name);
      if (n && !taken.has(n.toLowerCase())) { node.set(e.n[0], n); taken.add(n.toLowerCase()); }
    }
    let nn = 0;
    const N = (k) => { if (!node.has(k)) { let n; do n = 'N' + String(++nn).padStart(3, '0'); while (taken.has(n.toLowerCase())); node.set(k, n); } return node.get(k); };
    const used = new Set();
    /** A line of its own for a part: its letter first in its name, as SPICE tells parts apart. */
    const card = (letter, name, nodes, rest, tie = true) => {
      let id = clean(name) || 'X';
      if (id[0].toUpperCase() !== letter) id = letter + '_' + id;
      let k = id, i = 2;
      while (names.has(k.toLowerCase())) k = `${id}_${i++}`;
      names.add(k.toLowerCase());
      const ns = nodes.map((q) => (typeof q === 'number' ? N(q) : q));
      ns.forEach((q) => used.add(q));
      if (tie) for (let j = 1; j < ns.length; j++) ties.push([ns[0], ns[j]]);
      out.push(`${k} ${ns.join(' ')} ${rest}`);
      return k;
    };
    const model = (type, p, name) => {
      const body = modelText(type, p, '#');
      if (!models.has(body)) { let k = clean(p.model || name) || 'M', i = 2; const base = /^\d/.test(k) && !p.model ? 'M' + k : k; k = base; while ([...models.values()].includes(k)) k = `${base}_${i++}`; models.set(body, k); }
      return models.get(body);
    };
    /** A subcircuit written once for all that are alike. */
    const sub = (key, pins, lines) => { if (!subs.has(key)) subs.set(key, { name: key, text: `.subckt ${key} ${pins}\n${lines.join('\n')}\n.ends ${key}` }); return key; };
    const wave = (p) => {
      const off = +p.offset || 0, A = +p.amp || 0, T = 1 / p.f, ph = (((+p.phase || 0) / 360) % 1 + 1) % 1, e = T / 1000, d = p.duty ?? 0.5, dc = `DC ${n6(off)} AC ${n6(A)}${+p.phase ? ' ' + n6(p.phase) : ''}`;
      const pulse = (lo, hi, rise, fall, on) => `${dc} PULSE(${[lo, hi, ph ? (1 - ph) * T : 0, rise, fall, on, T].map(n6).join(' ')})`;      // (one that starts part-way through waits for its next period)
      if (p.wave === 'square') return pulse(off - A, off + A, e, e, d * T - e);
      if (p.wave === 'pulse') return pulse(off, off + A, e, e, d * T - e);
      if (p.wave === 'triangle') return pulse(off - A, off + A, T / 2 - e / 2, T / 2 - e / 2, e / 2);
      if (p.wave === 'sawtooth') return pulse(off - A, off + A, T - 2 * e, e, e / 2);
      return `${dc} SIN(${n6(off)} ${n6(A)} ${n6(p.f)} 0 0 ${n6(p.phase || 0)})`;
    };
    const ON = '1m', H = LOGIC_HIGH, TH = LOGIC_TH, dt = root.settings?.dt || 5e-6;
    const inner = (name, s) => `${clean(name)}_${s}`;
    const led = (vf) => ({ is: ledIs(vf), n: 2, rs: LED_RS, cj: 0, tt: 0 });

    const put = {
      resistor: (n, p, id) => card('R', id, n, n6(p.r)),
      analogstick: (n, p, id, c) => TYPES.analogstick.parts({ c }).forEach(([a, b, g], k) => card('R', `${id}_${k + 1}`, [n[a], n[b]], n6(1 / g))),
      pot: (n, p, id) => { const f = potPart(p); card('R', id + '_a', [n[0], n[2]], n6(Math.max(p.r * f, 1e-3))); card('R', id + '_b', [n[2], n[1]], n6(Math.max(p.r * (1 - f), 1e-3))); },
      dualpot: (n, p, id) => [0, 3].forEach((k) => put.pot(n.slice(k, k + 3), p, id + (k ? '_B' : '_A'))),
      ldr: (n, p, id, c) => card('R', id, n, n6(TYPES.ldr.ohms(c))), ntc: (n, p, id, c) => card('R', id, n, n6(TYPES.ntc.ohms(c))),
      lamp: (n, p, id) => card('R', id, n, n6((p.v * p.v) / p.p)),
      speaker: (n, p, id) => card('R', id, n, n6(p.r)), buzzer: (n, p, id) => card('R', id, n, n6(p.r)), buzzer_a: (n, p, id) => card('R', id, n, n6(p.r)),
      insulator: (n, p, id) => { const q = insulatorOf(p); card('R', id + '_leak', n, n6(1 / q.g)); if (q.c) card('C', id + '_c', n, n6(q.c), false); q.br.forEach(([C, tau], k) => { const m = inner(id, 'b' + k); card('C', `${id}_c${k}`, [n[0], m], n6(C), false); card('R', `${id}_r${k}`, [m, n[1]], n6(tau / C)); }); },
      ohmmeter: (n, p, id) => { const m = inner(id, 'm'); card('V', id, [m, n[1]], 'DC 1'); card('R', id, [n[0], m], '1k'); },
      capacitor: (n, p, id) => card('C', id, n, n6(p.c), false),
      inductor: (n, p, id) => card('L', id, n, n6(p.l)),
      transformer: (n, p, id) => { const a = card('L', id + '_p', [n[0], n[1]], n6(p.l)), b = card('L', id + '_s', [n[2], n[3]], n6(p.l * p.ratio * p.ratio)); out.push(`K_${clean(id)} ${a} ${b} ${n6(p.k)}`); },
      cttransformer: (n, p, id) => {
        const L = ctL(p), l = [[0, 1], [2, 3], [3, 4]].map(([a, b], k) => card('L', `${id}_${k + 1}`, [n[a], n[b]], n6(L[k][k])));
        [[0, 1], [0, 2], [1, 2]].forEach(([a, b], k) => out.push(`K_${clean(id)}_${k + 1} ${l[a]} ${l[b]} ${n6(p.k)}`));
      },
      dc: (n, p, id) => card('V', id, n, `DC ${n6(p.v)}`),
      rail: (n, p, id) => card('V', id, [n[0], 0], `DC ${n6(p.v)}`),
      ac: (n, p, id) => card('V', id, n, wave(p)),
      isrc: (n, p, id) => card('I', id, [n[1], n[0]], `DC ${n6(p.i)}`, false),
      iac: (n, p, id) => card('I', id, [n[1], n[0]], wave(p), false),
      vcvs: (n, p, id) => { card('E', id, [n[0], n[1]], `${N(n[2])} ${N(n[3])} ${n6(p.gain)}`); used.add(N(n[2])); used.add(N(n[3])); },
      vccs: (n, p, id) => { card('G', id, [n[1], n[0]], `${N(n[2])} ${N(n[3])} ${n6(p.gain)}`, false); used.add(N(n[2])); used.add(N(n[3])); },
      ccvs: (n, p, id) => { const v = card('V', id + '_c', [n[2], n[3]], 'DC 0'); card('H', id, [n[0], n[1]], `${v} ${n6(p.gain)}`); },
      cccs: (n, p, id) => { const v = card('V', id + '_c', [n[2], n[3]], 'DC 0'); card('F', id, [n[1], n[0]], `${v} ${n6(p.gain)}`, false); },
      switch: (n, p, id) => card('R', id, n, p.closed ? ON : '1G'),
      button: (n, p, id, c) => card('R', id, n, !!c._pressed !== !!p.nc ? ON : '1G'),
      spdt: (n, p, id) => { card('R', id + '_a', [n[0], n[1]], p.pos === 'B' ? '1G' : ON); card('R', id + '_b', [n[0], n[2]], p.pos === 'B' ? ON : '1G'); },
      ammeter: (n, p, id) => card('V', id, n, 'DC 0'),
      diode: (n, p, id) => card('D', id, n, model('diode', p, 'D' + id)),
      zener: (n, p, id) => card('D', id, n, model('diode', { is: 1e-14, n: 1, bv: p.vz, ibv: 5e-3 }, 'Z' + id)),
      led: (n, p, id) => card('D', id, n, model('diode', led(+p.vf), 'LED_' + p.color)),
      npn: (n, p, id, c) => card('Q', id, [n[1], n[0], n[2]], model(c.type, p, 'Q' + id)),
      nmos: (n, p, id, c) => { card('M', id, [n[1], n[0], n[2], n[2]], `${model(c.type, p, 'M' + id)} W=100u L=100u`, false); ties.push([N(n[1]), N(n[2])]); },
      njf: (n, p, id, c) => card('J', id, [n[1], n[0], n[2]], model(c.type, p, 'J' + id)),
      opamp: (n, p, id) => {
        if (p.supply) {                                       // (its rails are its pins, and what its output gives and takes comes from them)
          const key = 'OPAMPS_' + clean([p.gain, p.gbw, p.sr, p.iq].map(n6).join('_').replace(/-/g, 'm').replace(/\./g, 'p').replace(/\+/g, '')), G = 2 * Math.PI * p.gbw, lim = (x) => `max(V(vn),min(V(vp),${x}))`;
          sub(key, 'inn inp out vp vn', [...(p.gbw > 0 ? [
            `B1 0 x I=1n*${p.sr > 0 ? `${n6(p.sr)}*tanh(${n6(G / p.sr)}*V(inp,inn))` : `${n6(G)}*V(inp,inn)`}`, 'C1 x 0 1n IC=1u', `R1 x 0 ${n6(p.gain / (G * 1e-9))}`,
            'D1 x hi RAIL', 'D2 lo x RAIL', 'B5 hi 0 V=V(vp)', 'B6 lo 0 V=V(vn)', '.model RAIL D(IS=1e-14 N=0.05)', `B2 out 0 V=${lim('V(x)')}`,
          ] : [`B2 out 0 V=${lim(`${n6(p.gain)}*V(inp,inn)`)}`]), `B3 vp 0 I=max(0,-I(B2))+${n6(p.iq)}*tanh(V(vp,vn))`, `B4 vn 0 I=min(0,-I(B2))-${n6(p.iq)}*tanh(V(vp,vn))`]);
          card('X', id, n, key, false); ties.push([N(n[2]), '0']); return;
        }
        const key = 'OPAMP_' + clean([p.gain, p.gbw, p.sr, p.vmax, p.vmin].map(n6).join('_').replace(/-/g, 'm').replace(/\./g, 'p').replace(/\+/g, ''));
        const G = 2 * Math.PI * p.gbw, lim = (x) => `max(${n6(p.vmin)},min(${n6(p.vmax)},${x}))`;
        sub(key, 'inn inp out', p.gbw > 0 ? [
          '* one pole (gain-bandwidth), the slew rate, and the rails',
          `B1 0 x I=1n*${p.sr > 0 ? `${n6(p.sr)}*tanh(${n6(G / p.sr)}*V(inp,inn))` : `${n6(G)}*V(inp,inn)`}`, 'C1 x 0 1n IC=1u', `R1 x 0 ${n6(p.gain / (G * 1e-9))}`,
          `D1 x hi RAIL`, `D2 lo x RAIL`, `V1 hi 0 ${n6(p.vmax)}`, `V2 lo 0 ${n6(p.vmin)}`, '.model RAIL D(IS=1e-14 N=0.05)', `B2 out 0 V=${lim('V(x)')}`,
        ] : [`B1 out 0 V=${lim(`${n6(p.gain)}*V(inp,inn)`)}`]);
        card('X', id, n, key, false); ties.push([N(n[2]), '0']);
      },
      reg78: (n, p, id, c) => {                               // (the current limit as it is with little voltage across it)
        const neg = c.type === 'reg79', V = (a) => (neg ? `V(gnd,${a})` : `V(${a},gnd)`), key = `REG${neg ? 79 : 78}_${p.v}`, [a, b] = neg ? ['out', 'in'] : ['in', 'out'];
        sub(key, 'in gnd out', [`B1 ${a} ${b} I=max(0,min(2.2,min((${n6(+p.v)}-${V('out')})/0.007,(${V('in')}-1.6-${V('out')})/0.4)))`, `B2 ${neg ? 'gnd in' : 'in gnd'} I=${neg ? '3m' : '5m'}*tanh(${V('in')}/2)`]);
        card('X', id, n, key, false);
      },
      timer555: (n, p, id, c, e) => {                          // (its latch is a capacitor, filled when set, emptied when reset)
        const wired = e.pts[6].deg > 1, on = (x) => `(0.5+0.5*tanh(1000*(${x})))`, set = on('V(ctrl,gnd)/2-V(trig,gnd)'), clr = on('V(thr,ctrl)');
        const r = wired ? on('0.7-V(reset,gnd)') : '0', out = '(0.5+0.5*tanh(100*(V(q)-0.5)))';
        const key = sub(wired ? 'NE555' : 'NE555_NR', 'trig thr dis out ctrl vcc reset gnd', [
          'R1 vcc ctrl 5k', 'R2 ctrl gnd 10k', 'C1 q 0 1n',
          'B4 0 q I=1m*(0.5+0.5*tanh(20*(V(q)-0.5))-V(q))',      // (holds where it is)
          `B1 0 q I=10m*((1-${r})*${set}*(1-V(q))-(1-(1-${r})*(1-(1-${set})*${clr}))*(1-(1-${r})*${set})*V(q))`,
          `B2 o gnd V=V(vcc,gnd)*${out}`, 'R3 o out 10', 'B3 dis gnd I=0.1*V(dis,gnd)*(0.5-0.5*tanh(100*(V(q)-0.5)))', 'R4 reset gnd 1G', 'R5 trig gnd 1G', 'R6 thr gnd 1G',
        ]);
        card('X', id, n, key);
      },
      optocoupler: (n, p, id) => { const m = inner(id, 'k'); card('D', id, [n[0], m], model('diode', led(+p.vf), 'OPTO')); const v = card('V', id, [m, n[1]], 'DC 0'); card('B', id, [n[2], n[3]], `I=${n6(p.ctr)}*I(${v})*tanh(V(${N(n[2])},${N(n[3])})/${OPTO_VS})`, false); },
      relay: (n, p, id, c) => {                               // (its contacts as they are at rest)
        const m = inner(id, 'l'); card('R', id, [n[0], m], n6(p.r)); card('L', id, [m, n[1]], n6(Math.max(p.l, 1e-9)));
        for (let k = 2; k + 2 < n.length; k += 3) { card('R', `${id}_nc${k}`, [n[k], n[k + 1]], ON); card('R', `${id}_no${k}`, [n[k], n[k + 2]], '1G'); }
        out.push(`* ${clean(id)}: the relay's contacts are written as they are at rest`);
      },
      motor: (n, p, id) => {                                  // (its speed is the voltage of a node: inertia a capacitor, friction a resistor)
        const a = inner(id, 'a'), b = inner(id, 'b'), k = inner(id, 'c'), w = inner(id, 'speed');
        card('R', id, [n[0], a], n6(p.r)); card('L', id, [a, b], n6(Math.max(p.l, 1e-9))); card('E', id, [b, k], `${w} 0 ${n6(p.k)}`);
        const v = card('V', id, [k, n[1]], 'DC 0');
        card('F', id, ['0', w], `${v} ${n6(p.k)}`, false); card('C', id, [w, '0'], n6(p.j), false); card('R', id + '_f', [w, '0'], n6(1 / Math.max(p.b, 1e-12)));
      },
      rgbled: (n, p, id, c, e) => ['vfr', 'vfg', 'vfb'].forEach((q, j) => card('D', `${id}_${'RGB'[j]}`, e.def.ends(e, j), model('diode', led(+p[q]), 'LED_' + 'RGB'[j]))),
      seg7: (n, p, id, c, e) => 'abcdefgh'.split('').forEach((q, j) => card('D', `${id}_${q}`, e.def.ends(e, j), model('diode', led(+p.vf), 'LED_' + p.color))),
      logicin: (n, p, id) => { const m = inner(id, 'v'); card('V', id, [m, '0'], `DC ${p.high ? n6(H) : 0}`); card('R', id, [m, n[0]], '10'); },
      clock: (n, p, id) => { const m = inner(id, 'v'); card('V', id, [m, '0'], wave({ wave: 'pulse', amp: H, f: p.f })); card('R', id, [m, n[0]], '10'); },
    };
    Object.assign(put, { button_nc: put.button, reg79: put.reg78, pnp: put.npn, pmos: put.nmos, pjf: put.njf });
    for (const [t, [fn, inv]] of Object.entries(GATES)) put[t] = (n, p, id) => {
      const k = n.length - 1, ins = Array.from({ length: k }, (_, i) => `(0.5+0.5*tanh(${n6(40 / H)}*(V(i${i + 1})-${n6(TH)})))`), key = `${t.toUpperCase()}${k > 1 ? k : ''}`;
      let x = fn === 'or' ? `1-${ins.map((a) => `(1-${a})`).join('*')}` : fn === 'xor' ? ins.reduce((a, b) => `abs(${a}-${b})`) : ins.join('*');
      if (inv) x = `1-(${x})`;
      sub(key, `${ins.map((_, i) => 'i' + (i + 1)).join(' ')} y`, [`B1 x 0 V=${x}`, 'R1 x d 1k', `C1 d 0 ${n6(dt / 1000)}`, `B2 z 0 V=${n6(H / 2)}*(1+tanh(10*(V(d)-0.5)))`, 'R2 z y 10']);
      card('X', id, n, key, false); ties.push([N(n[k]), '0']);
    };

    for (const e of net.elements) {
      const c = e.c, d = e.def, id = e.internal ? e.id.replace(/^(.*\/)?([^/#]+)#/, (m, s, q) => ((net.elements.find((x) => x.id === (s || '') + q)?.c.name) || q) + '_') : (c.name || d.name) + (e.scope ? '_' + e.scope.replace(/\/$/, '') : '');
      if (QUIETLY.has(e.type) || d.annotation) continue;
      if (d.custom && !d.stamp) continue;                      // (made of built-in parts: those are here, one by one)
      if (!put[e.type] || (d.digital && e.w.some((w) => w > 1))) { left.push(c.name || d.name); out.push(`* ${c.name || d.name} (${d.name}) can't be written in SPICE: left out`); continue; }
      put[e.type](e.n, { ...defaultProps(e.type), ...c.props }, id, c, e);
    }
    // SPICE wants a way to ground from every node (a coupling capacitor isn't one): a gigaohm where there is none.
    const up = new Map(), find = (a) => { while (up.has(a) && up.get(a) !== a) a = up.get(a); return a; };
    for (const [a, b] of ties) { const x = find(a), y = find(b); if (x !== y) up.set(x === '0' ? y : x, x === '0' ? x : y); }
    const lone = new Set([...used].map(find).filter((x) => x !== '0'));
    let g = 0;
    for (const x of lone) out.push(`R_float${++g} ${x} 0 1G`);
    // (it starts from nothing, as here, where there is something to fill)
    const rests = !net.elements.some((e) => ['capacitor', 'inductor', 'opamp', 'timer555', 'relay', 'motor'].includes(e.type) || GATES[e.type]);
    const text = [
      `* ${String(o.title || 'Circuit').replace(/\s+/g, ' ')} (Circuit Lab)`, '', ...out, '',
      ...[...models].map(([body, k]) => body.replace('.model #', `.model ${k}`)), ...(models.size ? [''] : []), ...[...subs.values()].map((s) => s.text + '\n'),
      `.tran ${n6(dt)} ${n6(o.tmax || dt * 2000)} 0 ${n6(dt)}${rests ? '' : ' uic'}`, '* .ac dec 20 10 100meg', '.end', '',
    ].join('\n');
    return { text, left };
  }

  return { read, number, propsOf, modelText, knownFor, fileText, write };
})();

/* The SPICE model window, and the models in the side panel. */
const SpiceMixin = {
  buildSpice() {
    const t = $('#sp-text');
    t.addEventListener('input', () => this.renderSpice());
    t.addEventListener('keydown', (e) => e.stopPropagation());
    $('#sp-find').addEventListener('input', () => this.renderSpice());
    $('#sp-find').addEventListener('keydown', (e) => e.stopPropagation());
    $('#sp-file').onclick = () => $('#spice-input').click();
    $('#spice-input').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) this.showSpiceText(await Spice.fileText(f)); };
  },
  /** The window, for a part (its model goes there) or for none (a model is put on the board as a part). */
  openSpice(c = null, text = null) {
    this.spiceFor = c;
    this.showSpiceText(text ?? (c ? Spice.modelText(c.type, { ...defaultProps(c.type), ...c.props }, String(c.props.model || c.name || c.type).replace(/\s+/g, '_')) : ''));
    this.openSheet('#spice');
  },
  showSpiceText(text) { $('#sp-text').value = text; $('#sp-find').value = ''; this.renderSpice(); },
  renderSpice() {
    const { models, bad } = Spice.read($('#sp-text').value), c = this.spiceFor, host = $('#sp-list');
    const pair = c && TYPES[c.type].spice, fits = pair ? models.filter((m) => pair.includes(m.kind)) : models;
    const q = $('#sp-find').value.trim().toLowerCase(), hits = q ? fits.filter((m) => m.name.toLowerCase().includes(q)) : fits;
    $('#sp-find').hidden = fits.length < 9;
    host.innerHTML = ''; host.hidden = !hits.length;
    for (const m of hits.slice(0, 60)) {
      const { left } = Spice.propsOf(m), r = document.createElement('div'), t = document.createElement('div'), b = document.createElement('button');
      r.className = 'row';
      const name = document.createElement('span'), sub = document.createElement('p');
      name.textContent = m.name; name.dataset.l10n = 'off'; sub.className = 'note';
      sub.textContent = TYPES[m.type].name;
      t.append(name, sub);
      if (left.length) { const l = document.createElement('p'); l.className = 'note'; l.textContent = `Not used here: ${left.join(', ')}`; t.append(l); }
      b.className = 'pill-btn'; b.textContent = c ? 'Use' : 'Put on the board';
      b.onclick = () => this.useSpice(m);
      r.append(t, b); host.appendChild(r);
    }
    const say = [];
    if (!models.length && !bad.length) say.push('No .model line here yet.');
    if (models.length && !fits.length) say.push('No model here is for this kind of part.');
    if (hits.length > 60) say.push(`${hits.length - 60} more: search to find them`);
    if (bad.length) say.push(`These can’t be read: ${bad.slice(0, 12).join(', ')}`);
    $('#sp-note').replaceChildren(...say.map((t) => Object.assign(document.createElement('div'), { textContent: t })));
    $('#sp-note').hidden = !say.length;
  },
  useSpice(m) {
    const { type, props } = Spice.propsOf(m), c = this.spiceFor && this.circuit.components.find((q) => q.id === this.spiceFor.id);
    this.closeSheet('#spice');
    if (!c) { this.startPlacing(type, false); if (this.editor.placing) this.editor.placing.props = { ...defaultProps(type), ...props }; return; }
    this.setModel(c, type, props);
    this.toast(`${c.name || TYPES[type].name} is now a ${m.name}`, 'Undo', () => this.undo(), 6000);
  },
  /** Make a part this model (an NPN may become a PNP); none of what it was before stays. */
  setModel(c, type, props) {
    c.type = type; c.props = { ...defaultProps(type), ...props };
    this.commit(); this.refreshInspector(true); this.editor.dirty = true;
  },
  /* In the side panel: the part's model by name, its main numbers, and the window for the rest. */
  inspectModel(host, c) {
    const d = TYPES[c.type], sec = this.section(host, 'Model'), list = Spice.knownFor(c.type), own = c.props.model;
    const opts = [{ value: '', label: 'Generic' }, ...list.map((m) => ({ value: m.name, label: m.name }))];
    if (own && !list.some((m) => m.name === own)) opts.push({ value: own, label: own });
    this.row(sec, 'Part', this.dropdown(opts, own || '', (v) => { const m = list.find((q) => q.name === v); if (m) this.setModel(c, c.type, Spice.propsOf(m).props); else if (!v) this.setModel(c, c.type, {}); }));
    for (const p of d.props) if (p.more) this.row(sec, p.label, this.propControl(c, p)).dataset.key = p.key;
    this.actions(host, [['chip', 'SPICE model…', () => this.openSpice(c), 'wide']]);
  },
};
