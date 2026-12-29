'use strict';
// Whole circuits from other programs: SPICE netlists (.cir, .net, .sp…), LTspice schematics (.asc), KiCad schematics (.kicad_sch, with their sheets)
// and KiCad netlists (.net).
//
// Each is read into the same: { parts: [{ ref, type, props, nets: [a net's name for each terminal, or null], pins: [where the file has them, in
// grid steps, or null] }], wires: [[x1, y1, x2, y2]], labels: [[name, x, y, turn]], texts, out: [[name, why it is left out]], notes, title, tran }.
// A part there is nothing like here is left out and told; what was only taken roughly is told too (notes).
//
// Then it is drawn (build): where the file has places, each part as near to them as its shape allows, its ends led to the file's wires, and the
// connections of what came of it compared with the file's. What isn't the same is joined by net labels instead: the drawing may be plainer
// than the original, its connections never differ. A netlist has no places: it is drawn as Nova's circuits are (js/autobuild.js).

/** A fixed regulator's name (LM7805, L79M12…): which part it is, and its voltage. */
const regOf = (name) => { const m = String(name || '').match(/^(?:LM|L|MC|UA|µA|KA|NJM|TS)?7([89])(?:L|M)?(05|06|08|09|12|15|18|24)/i); return m && [m[1] === '8' ? 'reg78' : 'reg79', String(+m[2])]; };
const Import = (() => {
  const num = (s) => Spice.number(s), GND = 'GND';
  const isGnd = (n) => /^(0|gnd|gnd!|ground|agnd|dgnd|pgnd|gnda|gndd|gndref|gndpwr|earth|earth_clean|earth_protective)$/i.test(n);
  /** A value as people write it on a schematic: 4k7, 10uF, 2M2, 100n, 0R47. unit: only for what M means (a resistor's mega). */
  function value(s, milli = false) {
    s = String(s ?? '').trim().replace(/\s+/g, '').replace(/,/g, '.').replace(/Ω|Ohms?|ohms?/g, 'R');
    let m = s.match(/^([-+]?\d+)(R|k|K|M|m|u|µ|μ|n|p|V|F|H)(\d+)/);
    if (m) s = `${m[1]}.${m[3]}${/[RVFH]/.test(m[2]) ? '' : m[2]}`;
    m = s.match(/^([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)(meg|MEG|Meg|T|G|k|K|M|m|u|U|µ|μ|n|N|p|P|f)?/);
    if (!m) return NaN;
    const x = { meg: 1e6, MEG: 1e6, Meg: 1e6, T: 1e12, G: 1e9, k: 1e3, K: 1e3, M: milli ? 1e-3 : 1e6, m: 1e-3, u: 1e-6, U: 1e-6, 'µ': 1e-6, 'μ': 1e-6, n: 1e-9, N: 1e-9, p: 1e-12, P: 1e-12, f: 1e-15 }[m[2]] || 1;
    return +m[1] * x;
  }
  const OPAMP = /(op-?amp|^op\d|opa\d|^[ln]m(324|358|2902|2904|741|318|386|6\d\d\d|7\d\d\d|8\d\d\d)|ua?741|tl0?[678]\d|tl97\d|ne55(32|34)|njm|mcp6\d|ad(8\d|7\d\d|6\d\d|5\d\d)|lt(1|6)\d\d\d|ltc(1|2|6)\d\d\d|rc4558|mc3(3|4|5)|ca3\d\d\d|lf35\d|max4\d|tlv\d|tlc\d|lmv\d|lmc\d)/i;
  const COMPARATOR = /(lm(311|339|393|2903|2901)|tlc37|lt101[1-7]|tlv(3|7)\d|comparator)/i;
  const blank = () => ({ parts: [], wires: [], labels: [], texts: [], out: [], notes: [], title: '', tran: null });
  const props = (type, p) => { const o = defaultProps(type); for (const [k, v] of Object.entries(p)) if (v !== undefined && !(typeof v === 'number' && !Number.isFinite(v))) o[k] = v; return o; };

  /* ================= SPICE ================= */

  /** What an expression in a netlist comes to: numbers, names (vars), + − * / ** ( ) and a few functions. NaN: not that simple. */
  function calc(text, vars) {
    const s = String(text).trim().replace(/^[{'"]|[}'"]$/g, '').replace(/^=/, ''); let i = 0;
    const ws = () => { while (/\s/.test(s[i])) i++; }, FN = { sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp, ln: Math.log, log: Math.log, log10: Math.log10, mc: (x) => x, gauss: () => 0, flat: () => 0, rand: () => 0, u: (x) => +(x > 0), uramp: (x) => Math.max(x, 0), buf: (x) => +(x > 0.5), inv: (x) => +!(x > 0.5), if: (c, a, b) => (c > 0.5 ? a : b), limit: (x, a, b) => clamp(x, Math.min(a, b), Math.max(a, b)), sin: Math.sin, cos: Math.cos, tan: Math.tan, pow: Math.pow, min: Math.min, max: Math.max, int: Math.trunc, floor: Math.floor, ceil: Math.ceil, table: null };
    const atom = () => {
      ws();
      if (s[i] === '-') { i++; return -power(); } if (s[i] === '+') { i++; return power(); }
      if (s[i] === '(') { i++; const v = sum(); ws(); if (s[i] !== ')') return NaN; i++; return v; }
      let m = s.slice(i).match(/^(\d+\.?\d*|\.\d+)(e[-+]?\d+)?\s*([a-zµμ]*)/i);
      if (m) { i += m[0].length; return num(m[0].replace(/\s+/g, '')); }
      m = s.slice(i).match(/^[a-z_][\w.]*/i);
      if (!m) return NaN;
      i += m[0].length; ws(); const n = m[0].toLowerCase();
      if (s[i] === '(') { i++; const a = []; do { a.push(sum()); ws(); } while (s[i] === ',' && ++i); if (s[i] !== ')') return NaN; i++; return FN[n] ? FN[n](...a) : NaN; }
      return n === 'pi' ? Math.PI : n in vars ? vars[n] : NaN;
    };
    const power = () => { let a = atom(); ws(); if (s.startsWith('**', i) || s[i] === '^') { i += s[i] === '^' ? 1 : 2; a = a ** power(); } return a; };
    const mul = () => { let a = power(); for (;;) { ws(); if (s[i] === '*' && s[i + 1] !== '*') { i++; a *= power(); } else if (s[i] === '/') { i++; a /= power(); } else return a; } };
    const sum = () => { let a = mul(); for (;;) { ws(); if (s[i] === '+') { i++; a += mul(); } else if (s[i] === '-') { i++; a -= mul(); } else return a; } };
    const v = sum(); ws();
    return i < s.length ? NaN : v;
  }
  /** A line as its words: what is in braces or brackets stays together, “a = b” becomes one word, SIN(…) too. */
  function words(line) {
    const out = []; let w = '', d = 0;
    for (const ch of line.replace(/\s*=\s*/g, '=').replace(/\b(pulse|sine?|exp|pwl|sffm|poly|value|table)\s*\(/gi, '$1(').replace(/(\w)\s+\(/g, '$1 (')) {
      if (/[({]/.test(ch)) d++; else if (/[)}]/.test(ch)) d--;
      if (/\s/.test(ch) && d <= 0) { if (w) out.push(w); w = ''; } else w += ch;
    }
    if (w) out.push(w);
    return out;
  }
  const lines = (text) => {
    const out = [];
    for (let l of String(text).replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)) { l = l.replace(/;.*$/, '').replace(/\s\$\s.*$/, '').trimEnd(); if (!l.trim() || l[0] === '*') continue; if (/^\s*\+/.test(l) && out.length) out[out.length - 1] += ' ' + l.trim().slice(1); else out.push(l.trim()); }
    return out;
  };
  /** Is this text a circuit (and not only a part maker's models)? */
  function isNetlist(text) {
    let n = 0, deep = 0;
    for (const l of lines(text)) { if (/^\.subckt/i.test(l)) deep++; else if (/^\.ends/i.test(l)) deep--; else if (!deep && /^[rclvidqmjxegfhbks]\S*\s+\S+\s+\S+/i.test(l) && words(l).length >= 4) n++; }
    return n >= 2;
  }

  /** The state of reading one deck: its models, subcircuits, parameters, and what came of it. */
  function deck(res) {
    const models = new Map(), subs = new Map(), vars = {}, coils = new Map(), sources = new Map(), pairs = [], ctrl = [], lib = [];
    const leave = (name, why) => { if (!res.out.some((o) => o[0] === name)) res.out.push([name, why]); }, note = (t) => { if (!res.notes.includes(t)) res.notes.push(t); };
    const node = (n, scope) => (isGnd(n) ? GND : scope.map?.has(n.toLowerCase()) ? scope.map.get(n.toLowerCase()) : scope.name ? `${n}.${scope.name}` : n);
    /** order: for each terminal of the part, which of the line's nodes it is on (−1: none). */
    const put = (type, ref, nodes, order, p, at) => { const part = { ref, type, props: props(type, p), nets: order.map((i) => (i < 0 ? null : nodes[i])), pins: at ? order.map((i) => (i < 0 ? null : at[i] || null)) : null }; res.parts.push(part); return part; };
    const modelOf = (name) => {
      const m = models.get(String(name).toLowerCase());
      if (m) return m;
      const bare = String(name).toUpperCase().replace(/[-_ ].*$/, '');
      for (const t of ['diode', 'npn', 'pnp', 'nmos', 'njf']) { const k = Spice.knownFor(t).find((q) => bare === q.name || bare.replace(/[A-Z]{1,2}$/, '') === q.name); if (k) return k; }
      return null;
    };
    const setsOf = (ws, scope) => { const o = {}; for (const w of ws) { const m = w.match(/^([a-z_][\w.]*)=(.+)$/i); if (m) o[m[1].toLowerCase()] = calc(m[2], scope.vars); } return o; };
    /** A source's wave: { wave… } for a function generator, or { v } at rest. */
    const waveOf = (rest, scope, ref) => {
      const t = rest.join(' '), arg = (s) => s.replace(/[(),]/g, ' ').trim().split(/\s+(?![^{]*})/).filter(Boolean).map((x) => calc(x, scope.vars));
      const dc = t.match(/(?:^|\s)DC[\s=]*({[^}]*}|\S+)/i), plain = t.match(/^\s*({[^}]*}|[-+]?[\d.]\S*)/), rest0 = dc ? calc(dc[1], scope.vars) : plain ? calc(plain[1], scope.vars) : NaN, v = Number.isFinite(rest0) ? rest0 : 0;
      const ac = t.match(/(?:^|\s)AC[\s=]*({[^}]*}|[-+\d.]\S*)?/i);
      let m = t.match(/\bSINE?\s*\(([^)]*)\)/i);
      if (m) { const [off = 0, amp = 0, f = res.tran ? 1 / res.tran : 1e3, , , ph = 0] = arg(m[1]); return f > 0 ? { wave: 'sine', offset: off || 0, amp: amp || 0, f, phase: ph || 0 } : { v: off || 0 }; }
      m = t.match(/\bPULSE\s*\(([^)]*)\)/i);
      if (m) {
        let [a = 0, b = 0, td = 0, tr = 0, tf = 0, on = 0, T = 0] = arg(m[1]).map((x) => (Number.isFinite(x) ? x : 0));
        if (!(T > 0)) { note(`${ref} makes only one pulse in the file: here it is steady at ${fmtSI(b, 'V')}.`); return { v: b }; }
        const phase = (((-td / T) % 1) + 1) % 1 * 360;
        if (tr + tf > 0.8 * T) { const saw = tr > 0.8 * T || tf > 0.8 * T; if (tf > 0.8 * T) [a, b] = [b, a]; return { wave: saw ? 'sawtooth' : 'triangle', offset: (a + b) / 2, amp: (b - a) / 2, f: 1 / T, phase }; }
        const duty = clamp((on + (tr + tf) / 2) / T, 0.001, 0.999);
        if (tr + tf > 0.05 * T) note(`${ref}: the slopes of its pulses are taken as steep.`);
        if (b < a) return { wave: 'pulse', offset: b, amp: a - b, f: 1 / T, duty: 1 - duty, phase: (phase + (1 - duty) * 360) % 360 };
        return Math.abs(a + b) < 1e-9 * Math.abs(b) ? { wave: 'square', offset: 0, amp: b, f: 1 / T, duty, phase } : { wave: 'pulse', offset: a, amp: b - a, f: 1 / T, duty, phase };
      }
      m = t.match(/\b(PWL|EXP|SFFM)\b\s*\(?([^)]*)/i);
      if (m) { const q = arg(m[2]), x = m[1].toUpperCase() === 'PWL' ? q[1] : q[0]; note(`${ref}: its wave (${m[1].toUpperCase()}) isn’t known here: it is steady at ${fmtSI(x || 0, 'V')}.`); return { v: x || 0 }; }
      if (ac && !dc && !plain) { const x = ac[1] ? calc(ac[1], scope.vars) : 1; return { wave: 'sine', offset: 0, amp: Number.isFinite(x) ? x : 1, f: 1000 }; }
      if (!Number.isFinite(rest0) && (dc || (plain && plain[1])) ) note(`${ref}: its value couldn’t be worked out: it is 0.`);
      return { v };
    };
    /** One line of a deck. scope: { name, map (a subcircuit's nodes), vars, depth }; at: where its nodes are, for a schematic. */
    function element(line, scope, at) {
      const w = words(line), id = w[0], L = id[0].toUpperCase(), own = id.replace(/^.[§\uFFFD]/, ''), ref = scope.name ? `${own}_${scope.name}` : own, N = (k) => w.slice(1, 1 + k).map((n) => node(n, scope)), rest = (k) => w.slice(1 + k);
      const val = (s) => { const x = calc(String(s ?? '').replace(/^[rcl]=/i, ''), scope.vars); return x; }, noval = (type) => { note(`${ref}: its value couldn’t be worked out: it is the usual one.`); return undefined; };
      if (w.length < 3) return;
      switch (L) {
        case 'R': { const v = val(rest(2)[0]); put('resistor', ref, N(2), [0, 1], { r: Number.isFinite(v) ? Math.max(v, 1e-6) : noval('resistor') }, at); return; }
        case 'C': { if (setsOf(rest(2), scope).lser > 0) { leave(ref, 'It’s a crystal'); return; } const v = val(rest(2)[0]); put('capacitor', ref, N(2), [0, 1], { c: v > 0 ? v : noval('capacitor') }, at); return; }
        case 'L': { const v = val(rest(2)[0]); coils.set(ref.toLowerCase(), put('inductor', ref, N(2), [0, 1], { l: v > 0 ? v : noval('inductor') }, at)); return; }
        case 'K': { const k = val(w[w.length - 1]); pairs.push({ ref, ls: w.slice(1, -1).map((n) => (scope.name ? `${n}_${scope.name}` : n).toLowerCase()), k: Number.isFinite(k) ? clamp(Math.abs(k), 0.01, 0.99999) : 0.999 }); return; }
        case 'V': case 'I': {
          const q = waveOf(rest(2), scope, ref), n = N(2), V = L === 'V';
          if (V) sources.set(ref.toLowerCase(), q.wave ? put('ac', ref, n, [0, 1], q, at) : put('dc', ref, n, [0, 1], { v: q.v }, at));
          else if (q.wave) put('iac', ref, n, [1, 0], q, at); else put('isrc', ref, n, [1, 0], { i: q.v }, at);
          const rs = setsOf(rest(2), scope).rser; if (rs > 0) note(`${ref}: its series resistance (${fmtSI(rs, 'Ω')}) is left out.`);
          return;
        }
        case 'D': {
          const m = modelOf(w[3]), name = String(w[3] || ''), n = N(2);
          if (/led/i.test(name) && !/schottky/i.test(name)) { const p = m ? Spice.propsOf(m).props : null, vf = p ? clamp(p.n * VT * Math.log(0.01 / p.is) + 0.01 * p.rs, 1.2, 4) : 2; put('led', ref, n, [0, 1], { vf: +vf.toFixed(2), color: vf > 2.7 ? 'blue' : vf > 2.05 ? 'green' : 'red' }, at); return; }
          const o = m && m.type === 'diode' ? Spice.propsOf(m).props : null;
          if (!m) note(`The model ${name || '?'} isn’t in the file: ${ref} is an ordinary diode.`);
          if (o?.bv > 0 && o.bv < 200 && /zener|^1n(4[67]|5[29]|59)|^bz|^mmsz/i.test(name)) put('zener', ref, n, [0, 1], { vz: o.bv }, at); else put('diode', ref, n, [0, 1], o || {}, at);
          return;
        }
        case 'Q': case 'J': case 'M': {
          let k = w.findIndex((x, i) => i > 3 && (models.has(x.toLowerCase()) || modelOf(x))); if (k < 0) k = L === 'M' ? (w.length > 5 && !w[5].includes('=') ? 5 : 4) : 4;
          const name = w[k] || '', m = modelOf(name), n = N(k - 1), kind = L === 'Q' ? ['npn', 'pnp'] : L === 'J' ? ['njf', 'pjf'] : ['nmos', 'pmos'];
          if (!m) note(`The model ${name || '?'} isn’t in the file: ${ref} is an ordinary transistor.`);
          let type = m && kind.includes(m.type) ? m.type : /pnp|pmos|pjf|pch|^p|p$/i.test(name) && !/npn|nmos|njf/i.test(name) ? kind[1] : kind[0], p = {};
          if (m && kind.includes(m.type)) { const s = setsOf(w.slice(k + 1), scope), own = { ...m, p: { ...m.p, ...(s.w > 0 ? { W: s.w } : {}), ...(s.l > 0 ? { L: s.l } : {}) } }; p = Spice.propsOf(own).props; type = m.type; }
          if (L === 'M' && k === 5 && n[3] !== n[2] && n[3] !== GND && n[3]) note(`${ref}: its body isn’t on its source: here it is.`);
          put(type, ref, n, [1, 0, 2], p, at); return;       // (drain or collector, gate or base, source or emitter → ours)
        }
        case 'E': case 'G': {
          if (/value|poly|table|laplace|=/i.test(rest(2).join(' ')) || w.length < 6) { leave(ref, 'A source given by a formula'); return; }
          const v = val(w[5]), n = N(4); if (L === 'E') put('vcvs', ref, n, [0, 1, 2, 3], { gain: v }, at); else put('vccs', ref, n, [1, 0, 2, 3], { gain: v }, at); return;
        }
        case 'F': case 'H': { if (/value|poly/i.test(line) || w.length < 5) { leave(ref, 'A source given by a formula'); return; } const n = N(2); ctrl.push({ v: (scope.name ? `${w[3]}_${scope.name}` : w[3]).toLowerCase(), part: L === 'H' ? put('ccvs', ref, [...n, null, null], [0, 1, 2, 3], { gain: val(w[4]) }, at) : put('cccs', ref, [...n, null, null], [1, 0, 2, 3], { gain: val(w[4]) }, at) }); return; }
        case 'S': {                                             // (a switch closed by a voltage: a relay whose coil takes next to nothing)
          const m = models.get(String(w[5] || '').toLowerCase()), p = m?.sw || {}, vt = p.vt ?? p.von ?? 0.5, vh = Math.abs(p.vh ?? 0);
          note(`${ref}: the switch closed by a voltage is a relay here (it closes above ${fmtSI(vt + vh, 'V')}).`);
          put('relay', ref, N(4), [2, 3, 0, -1, 1], { r: 1e6, l: 1e-6, von: vt + vh, voff: Math.min(vt - vh, (vt + vh) * 0.999) }, at); return;
        }
        case 'A': {                                             // (LTspice's logic: five inputs, Q̅, Q, common)
          const kind = String(w[9] || '').toUpperCase(), n = N(8), com = n[7], ins = [0, 1, 2, 3, 4].filter((i) => n[i] !== com && w[1 + i] !== '0' && n[i] !== GND), inv = n[5] !== com && n[5] !== GND, q = inv ? 5 : 6;
          const t = { AND: ['and', 'nand'], OR: ['or', 'nor'], XOR: ['xor', 'xnor'], BUF: ['buf', 'not'], INV: ['not', 'buf'], SCHMITT: ['buf', 'not'] }[kind];
          if (t && ins.length) { const one = t[0] === 'buf' || t[0] === 'not', use = one ? ins.slice(0, 1) : ins.length < 2 ? [ins[0], ins[0]] : ins; put(t[inv ? 1 : 0], ref, n, [...use, q], one ? {} : { inputs: use.length }, at); if (inv && n[6] !== com && n[6] !== GND) note(`${ref}: only its inverted output is used.`); if (kind === 'SCHMITT') note(`${ref}: a gate without hysteresis here.`); return; }
          if (kind === 'DFLOP') { put('dff', ref, n, [0, 2, 6, 5, -1], {}, at); note(`${ref}: its preset and clear inputs are left out.`); return; }
          leave(ref, `LTspice’s own part “${kind || w[9]}”`); return;
        }
        case 'X': {
          let k = w.findIndex((x, i) => i && (x.includes('=') || /^params:$/i.test(x))); if (k < 0) k = w.length;
          const name = w[k - 1], n = w.slice(1, k - 1).map((q) => node(q, scope)), sub = subs.get(name.toLowerCase()), set = setsOf(w.slice(k), scope);
          let m = name.match(/^OPAMP_([\w]+)$/);
          const q = sub && name.match(/^OPAMPS_([\w]+)$/);        // (ours, with its supply pins)
          if (q) { const [gain, gbw, sr, iq] = q[1].split('_').map((x) => +x.replace(/m(?=\d)/g, '-').replace(/p/g, '.').replace(/e(?=\d)/, 'e+')); put('opamp', ref, n, [0, 1, 2, 3, 4], { gain, gbw, sr, supply: true, iq }, at); return; }
          if (m && sub) { const [gain, gbw, sr, vmax, vmin] = m[1].split('_').map((x) => +x.replace(/m(?=\d)/g, '-').replace(/p/g, '.').replace(/e(?=\d)/, 'e+')); put('opamp', ref, n, [0, 1, 2], { gain, gbw, sr, vmax, vmin }, at); return; }
          m = name.match(/^(AND|NAND|OR|NOR|XOR|XNOR|NOT|BUF)(\d?)$/);
          if (m && n.length >= 2 && (!sub || /tanh/.test(sub.body.join()))) { const c = n.length - 1; put(m[1].toLowerCase(), ref, n, range(c + 1, (i) => i), c > 1 ? { inputs: c } : {}, at); return; }
          { const m = regOf(name); if (m && n.length === 3) { put(m[0], ref, n, [0, 1, 2], { v: m[1] }, at); if (!sub) note(`${ref}: its pins are taken as input, ground, output.`); return; } }
          if (/^(NE|LM|TLC|ICM|SE)?-?555/i.test(name) && n.length === 8) { put('timer555', ref, n, sub && /trig/i.test(sub.pins[0]) ? range(8, (i) => i) : [1, 5, 6, 2, 4, 7, 3, 0], {}, at); return; }
          const amp = !COMPARATOR.test(name) && (OPAMP.test(name) || /^level\d/i.test(name)), cmp = COMPARATOR.test(name);
          if ((amp || cmp) && (n.length === 5 || n.length === 3)) {
            const part = put('opamp', ref, n, n.length === 5 ? [1, 0, 4] : [0, 1, 2], { gain: set.avol ?? set.aol, gbw: set.gbw, sr: set.slew, ...(cmp ? { gbw: 1e7, sr: 5e7 } : {}) }, at);
            if (n.length === 5) part.supply = [n[2], n[3]]; note(cmp ? `${ref} (${name}): a comparator is a general op-amp here, so its output isn’t an open collector.` : `${ref} (${name}) is a general op-amp here.`); return;
          }
          if (!sub) { leave(ref, `The file doesn’t say what “${name}” is`); return; }
          if (scope.depth > 7) { leave(ref, 'It is made of itself'); return; }
          const map = new Map(sub.pins.map((p, i) => [p.toLowerCase(), n[i] ?? null])), full = scope.name ? `${id}.${scope.name}` : id, inner = { name: full, map, vars: { ...vars, ...Object.fromEntries(Object.entries(sub.sets).map(([a, b]) => [a, calc(b, vars)])), ...set }, depth: scope.depth + 1 }, was = res.parts.length;
          for (const l of sub.body) if (/^[a-z]/i.test(l)) element(l, inner, null);
          if (at) { let j = 0; for (const p of res.parts.slice(was)) p.beside = [at.find(Boolean), j++]; }
          note(`${ref} (${name}) is taken apart into the ${res.parts.length - was} parts it is made of.`); return;
        }
        default: leave(ref, { B: 'A source given by a formula', T: 'A transmission line', O: 'A transmission line', U: 'One of SPICE’s own digital or line models', W: 'A switch closed by a current', Z: 'A MESFET or an IGBT', P: 'A transmission line' }[L] || 'Not a part that is known here');
      }
    }
    /** A line that starts with a dot, or takes a subcircuit. ls: all lines; gives the elements left. */
    function read(ls) {
      const el = [];
      for (let i = 0; i < ls.length; i++) {
        const l = ls[i];
        if (/^\.subckt/i.test(l)) { const w = words(l), k = w.findIndex((x, j) => j > 1 && (x.includes('=') || /^params:/i.test(x))), sets = {}; for (const x of k < 0 ? [] : w.slice(k)) { const m = x.match(/^([a-z_]\w*)=(.+)$/i); if (m) sets[m[1].toLowerCase()] = m[2]; } const body = []; let d = 1; while (++i < ls.length) { if (/^\.subckt/i.test(ls[i])) d++; if (/^\.ends/i.test(ls[i]) && !--d) break; body.push(ls[i]); } subs.set(w[1].toLowerCase(), { pins: w.slice(2, k < 0 ? undefined : k), sets, body }); read(body.filter((x) => x[0] === '.' && !/^\.param/i.test(x))); continue; }
        if (/^\.model/i.test(l)) {
          const r = Spice.read(l.replace(/^(\.model\s+\S+\s+)LPNP\b/i, '$1PNP')); for (const m of r.models) models.set(m.name.toLowerCase(), m);
          const s = l.match(/^\.model\s+(\S+)\s+v?sw(?:itch)?\b\s*(.*)$/i); if (s) { const sw = {}; for (const q of s[2].replace(/[(),]/g, ' ').matchAll(/([a-z]+)\s*=\s*(\S+)/gi)) sw[q[1].toLowerCase()] = num(q[2]); models.set(s[1].toLowerCase(), { name: s[1], sw }); }
          continue;
        }
        if (/^\.params?\b/i.test(l)) { for (const q of l.replace(/^\.params?\s*/i, '').matchAll(/([a-z_]\w*)\s*=\s*({[^}]*}|'[^']*'|[^\s,]+)/gi)) vars[q[1].toLowerCase()] = calc(q[2], vars); continue; }
        if (/^\.tran/i.test(l)) { const v = l.split(/\s+/).slice(1).map(num).filter(Number.isFinite); res.tran = (v.length > 1 && v[1] > 0 ? v[1] : v[0]) || null; continue; }
        if (/^\.(lib|include|inc)\b/i.test(l)) { const f = l.replace(/^\.\w+\s*/, '').replace(/["']/g, '').split(/[\\/]/).pop(); if (f) lib.push(f); continue; }
        if (/^\.step/i.test(l)) { note('The file repeats the run with other values (.step): choose Parameter sweep beside the play button for that.'); continue; }
        if (/^\.ic/i.test(l)) { note('The file sets voltages to start from (.ic): here a circuit starts from nothing.'); continue; }
        if (l[0] !== '.') el.push(l);
      }
      return el;
    }
    /** After the last line: coupled coils, and sources led by another's current. */
    function finish() {
      const gone = new Set();
      for (const { ref, ls, k } of pairs) {
        const l = ls.map((n) => coils.get(n)).filter(Boolean);
        if (l.length !== ls.length || l.some((q) => gone.has(q))) { note(`${ref}: these coils aren’t coupled here.`); continue; }
        if (l.length === 2) { gone.add(l[0]); gone.add(l[1]); res.parts.push({ ref: `T_${ref}`, type: 'transformer', props: props('transformer', { l: l[0].props.l, ratio: Math.sqrt(l[1].props.l / l[0].props.l), k }), nets: [...l[0].nets, ...l[1].nets], pins: l[0].pins && l[1].pins ? [...l[0].pins, ...l[1].pins] : null }); continue; }
        if (l.length === 3) {
          const [a, b, c] = l, s = [[b, c], [c, b]].find(([x, y]) => x.nets[1] === y.nets[0]);
          if (s) { const [x, y] = s, tx = Math.sqrt(x.props.l / a.props.l), ty = Math.sqrt(y.props.l / a.props.l); l.forEach((q) => gone.add(q)); res.parts.push({ ref: `T_${ref}`, type: 'cttransformer', props: props('cttransformer', { l: a.props.l, ratio: tx + ty, tap: clamp(tx / (tx + ty), 0.02, 0.98), k }), nets: [...a.nets, x.nets[0], x.nets[1], y.nets[1]], pins: a.pins && x.pins && y.pins ? [...a.pins, x.pins[0], x.pins[1], y.pins[1]] : null }); continue; }
        }
        note(`${ref}: ${l.length} coils on one core aren’t coupled here.`);
      }
      if (gone.size) res.parts = res.parts.filter((p) => !gone.has(p));
      let q = 0;
      for (const { v, part } of ctrl) {
        const s = sources.get(v);
        if (!s) { res.parts = res.parts.filter((p) => p !== part); leave(part.ref, 'The source whose current controls it isn’t there'); continue; }
        if (s.type === 'dc' && !s.props.v && !s.led) { part.nets[2] = s.nets[0]; part.nets[3] = s.nets[1]; if (s.pins && part.pins) { part.pins[2] = s.pins[0]; part.pins[3] = s.pins[1]; } s.led = true; res.parts = res.parts.filter((p) => p !== s); }       // (a source of 0 V only measures: the part does that itself)
        else { const n = `led_${++q}`; part.nets[2] = s.nets[0]; part.nets[3] = n; s.nets[0] = n; if (s.pins) s.pins[0] = null; }
      }
      // An op-amp's rails: what its supply pins are on.
      const at = new Map([[GND, 0]]); for (let r = 0; r < 4; r++) for (const p of res.parts) if (p.type === 'dc') { const [a, b] = p.nets; if (at.has(b) && !at.has(a)) at.set(a, at.get(b) + p.props.v); else if (at.has(a) && !at.has(b)) at.set(b, at.get(a) - p.props.v); }
      for (const p of res.parts) if (p.supply) { const [a, b] = p.supply.map((n) => at.get(n)); if (a > (b ?? 0)) { p.props.vmax = a; p.props.vmin = b ?? 0; } }
      const need = lib.filter((f) => !/^(standard\.|ltc\.lib|universal)/i.test(f)); if (need.length) note(`Models from ${need.join(', ')} aren’t in the file itself.`);
      if (!res.parts.some((p) => p.nets.includes(GND)) && res.parts.length) { const s = res.parts.find((p) => ['dc', 'ac'].includes(p.type)); const g = s?.nets[1]; if (g) for (const p of res.parts) p.nets = p.nets.map((n) => (n === g ? GND : n)); }
    }
    return { element, read, finish, note, leave, top: { name: '', map: null, vars, depth: 0 } };
  }

  function fromSpice(text, name) {
    const res = blank(), raw = String(text).replace(/^\uFEFF/, '').split(/\r\n|\r|\n/), first = (raw[0] || '').trim();
    let ls = lines(text);
    // The first line is a title, always, in SPICE; programs that leave it out are forgiven.
    const w = words(first);
    if (first && first[0] !== '*' && first[0] !== '.' && !(/^[rclvidqmjxegfhbks]/i.test(first) && w.length >= 4 && (/^[dqmjx]/i.test(first) ? w.length <= 9 && !/[.!?]$/.test(first) : Number.isFinite(calc(w[/^[eg]/i.test(first) ? 5 : 3] ?? '', {})) || /^[vi]/i.test(first) && /^(dc|ac|sin|pulse)/i.test(w[3])))) { ls = ls.slice(1); res.title = first; }
    if (!res.title) { const t = raw.find((l) => /^\*\s*\w/.test(l)); res.title = t && !/[\\/]/.test(t) ? t.replace(/^\*\s*/, '').replace(/\s*\(Circuit Lab\)\s*$/, '') : name; }
    const d = deck(res);
    for (const l of d.read(ls)) { if (/^r_float\d+\s+\S+\s+0\s+1g$/i.test(l)) continue; d.element(l, d.top, null); }
    d.finish();
    return res;
  }

  /* ================= LTspice schematics ================= */

  /* Where each symbol's pins are, in the order of its nodes in a netlist. */
  const PAIR = [[0, 16], [0, 96]], TWO_16 = [[16, 0], [16, 64]], RES = [[16, 16], [16, 96]], ONE80 = [[0, 0], [0, 80]], BJT = [[64, 0], [0, 48], [64, 96]], MOS = [[48, 0], [0, 80], [48, 96]], JF = [[48, 0], [0, 64], [48, 96]], AMP = [[-32, 80], [-32, 48], [0, 32], [0, 96], [32, 64]], UAMP = [[-32, 16], [-32, -16], [0, -32], [0, 32], [32, 0]];
  const LT = {
    res: ['R', RES], res2: ['R', TWO_16], europeanresistor: ['R', RES], cap: ['C', TWO_16], polcap: ['C', TWO_16], europeancap: ['C', TWO_16], europeanpolcap: ['C', TWO_16], ind: ['L', RES], ind2: ['L', RES],
    voltage: ['V', PAIR], battery: ['V', PAIR], cell: ['V', [[0, 0], [0, 64]]], signal: ['V', PAIR, 'SINE(0 1 1K)'], current: ['I', ONE80], load: ['I', TWO_16], load2: ['I', ONE80],
    diode: ['D', TWO_16, 'D'], zener: ['D', TWO_16, 'D'], schottky: ['D', TWO_16, 'D'], led: ['D', TWO_16, 'LED'], tvsdiode: ['D', TWO_16, 'D'], varactor: ['D', TWO_16, 'D'],
    npn: ['Q', BJT, 'NPN'], npn2: ['Q', BJT, 'NPN'], npn3: ['Q', BJT, 'NPN'], npn4: ['Q', [...BJT, [64, 48]], 'NPN'], pnp: ['Q', BJT, 'PNP'], pnp2: ['Q', BJT, 'PNP'], pnp4: ['Q', [...BJT, [64, 48]], 'PNP'], lpnp: ['Q', [...BJT, [64, 48]], 'PNP'],
    nmos: ['M', MOS, 'NMOS'], nmos4: ['M', [...MOS, [48, 48]], 'NMOS'], pmos: ['M', MOS, 'PMOS'], pmos4: ['M', [...MOS, [48, 48]], 'PMOS'], njf: ['J', JF, 'NJF'], pjf: ['J', JF, 'PJF'],
    e: ['E', [...PAIR, [-48, 32], [-48, 80]]], e2: ['E', [...PAIR, [-48, 80], [-48, 32]]], g: ['G', [[0, 96], [0, 16], [-48, 32], [-48, 80]]], g2: ['G', [[0, 96], [0, 16], [-48, 80], [-48, 32]]], h: ['H', PAIR], f: ['F', ONE80],
    sw: ['S', [...PAIR, [-48, 80], [-48, 32]], 'SW'], bv: ['B', PAIR], bi: ['B', ONE80], bi2: ['B', [[0, 80], [0, 0]]], tline: ['T', [[-48, -16], [-48, 16], [48, -16], [48, 16]]], ltline: ['O', [[-48, -16], [-48, 16], [48, -16], [48, 16]]], csw: ['W', ONE80],
    opamp: ['X', [[-32, 48], [-32, 80], [32, 64]], 'opamp'], opamp2: ['X', AMP, 'opamp2'], universalopamp: ['X', UAMP, 'UniversalOpamp'], universalopamp2: ['X', UAMP, 'UniversalOpamp'],
    ne555: ['X', [[-112, -96], [-112, -32], [-112, 32], [-112, 96], [112, 96], [112, 32], [112, -32], [112, -96]], 'NE555'],
    and: ['A', [[-32, 32], [-32, 48], [-32, 64], [-32, 80], [-32, 96], [32, 80], [32, 48], [-16, 96]], 'AND'], or: ['A', [[-32, 32], [-32, 48], [-32, 64], [-32, 80], [-32, 96], [32, 80], [32, 48], [-16, 96]], 'OR'], xor: ['A', [[-48, 32], [-48, 48], [-48, 64], [-48, 80], [-48, 96], [32, 80], [16, 48], [-16, 96]], 'XOR'],
    inv: ['A', [[0, 64], null, null, null, null, [64, 64], null, [0, 80]], 'BUF'], buf: ['A', [[0, 64], null, null, null, null, [64, 80], [64, 48], [0, 96]], 'BUF'], buf1: ['A', [[0, 64], null, null, null, null, null, [64, 64], [0, 80]], 'BUF'], schmitt: ['A', [[0, 64], null, null, null, null, [64, 80], [64, 48], [0, 96]], 'SCHMITT'], schmtinv: ['A', [[0, 64], null, null, null, null, [64, 64], null, [0, 80]], 'SCHMITT'], schmtbuf: ['A', [[0, 64], null, null, null, null, null, [64, 64], [0, 80]], 'SCHMITT'],
    dflop: ['A', [[-80, 48], null, [-80, 96], [0, 0], [0, 144], [96, 96], [80, 48], [-80, 144]], 'DFLOP'],
  };
  /** Which points are one net: join(a, b); of(x, y) → the net's key. */
  const joiner = () => { const up = new Map(), k = (p) => p[0] + ',' + p[1], find = (a) => { if (!up.has(a)) up.set(a, a); while (up.get(a) !== a) { up.set(a, up.get(up.get(a))); a = up.get(a); } return a; }; return { join: (p, q) => { const a = find(k(p)), b = find(k(q)); if (a !== b) up.set(a, b); }, of: (p) => find(k(p)), has: (p) => up.has(k(p)) }; };
  const onSeg = ([x1, y1, x2, y2], [x, y]) => (x2 - x1) * (y - y1) === (y2 - y1) * (x - x1) && x >= Math.min(x1, x2) && x <= Math.max(x1, x2) && y >= Math.min(y1, y2) && y <= Math.max(y1, y2);

  function fromLtspice(text, name) {
    const res = blank(), syms = [], flags = [], wires = [], cmds = [];
    let s = null;
    for (const l of String(text).split(/\r\n|\r|\n/)) {
      let m;
      if ((m = l.match(/^WIRE (-?\d+) (-?\d+) (-?\d+) (-?\d+)/))) wires.push(m.slice(1).map(Number));
      else if ((m = l.match(/^FLAG (-?\d+) (-?\d+) (.*)$/))) flags.push([m[3].trim(), +m[1], +m[2]]);
      else if ((m = l.match(/^SYMBOL (.+?) (-?\d+) (-?\d+) ([RM])(\d+)/))) syms.push(s = { name: m[1].replace(/\\+/g, '/'), x: +m[2], y: +m[3], flip: m[4] === 'M', a: +m[5] / 90, at: {} });
      else if ((m = l.match(/^SYMATTR (\w+) (.*)$/)) && s) s.at[m[1]] = m[2].trim();
      else if ((m = l.match(/^TEXT (-?\d+) (-?\d+) (\w+) (\d+) ([!;])(.*)$/))) { const t = m[6].replace(/\\n/g, '\n'); if (m[5] === '!') cmds.push(...t.split('\n')); else res.texts.push([t, +m[1] / 16, +m[2] / 16]); }
    }
    res.title = name;
    // (turned clockwise, then mirrored left to right)
    const turn = (q, [x, y]) => { for (let i = 0; i < q.a; i++) [x, y] = [-y, x]; if (q.flip) x = -x; return [q.x + x, q.y + y]; };
    const J = joiner(), drawn = wires.length;
    for (const w of wires) J.join([w[0], w[1]], [w[2], w[3]]);
    const ends = [...wires.flatMap((w) => [[w[0], w[1]], [w[2], w[3]]]), ...flags.map((f) => [f[1], f[2]])];
    const d = deck(res), body = d.read(lines(cmds.filter((c) => !/^\s*[;*]/.test(c)).join('\n'))), todo = [];
    for (const q of syms) {
      const key = q.name.split('/').pop().toLowerCase().replace(/^(universalopamp)\w*$/, '$1'), dirs = /opamps\//i.test(q.name), t = LT[key] || (dirs && OPAMP.test(key) ? ['X', AMP, q.name.split('/').pop()] : null), ref = q.at.InstName || q.name;
      if (key === 'jumper') { const [a, b] = [turn(q, [-32, 64]), turn(q, [32, 64])]; J.join(a, b); wires.push([...a, ...b]); continue; }
      if (!t) { d.leave(ref, `There is nothing like “${q.name.split('/').pop()}” here`); continue; }
      const pins = t[1].map((p) => p && turn(q, p)); ends.push(...pins.filter(Boolean)); todo.push([q, t, ref, pins]);
    }
    for (const p of ends) for (const w of wires) if (onSeg(w, p)) J.join(p, [w[0], w[1]]);
    // Each net by its flag, or a number.
    const by = new Map(), names = new Map(); let n = 0;
    for (const [f, x, y] of flags) { const r = J.of([x, y]); if (isGnd(f)) by.set(r, '0'); else if (!by.has(r)) by.set(r, f.replace(/\s+/g, '_')); else if (by.get(r) !== '0') names.set(f.replace(/\s+/g, '_'), by.get(r)); }
    const load = new Map(); for (const p of ends.slice(2 * drawn)) { const r = J.of(p); load.set(r, (load.get(r) || 0) + 1); }
    const net = (p, L) => { if (p && L === 'A' && load.get(J.of(p)) < 2) return '0';                  // (a gate's pin that is on nothing isn't used)
       if (!p) return '0'; const r = J.of(p); if (!by.has(r)) by.set(r, `N${String(++n).padStart(3, '0')}`); let v = by.get(r); while (names.has(v)) v = names.get(v); return v; };
    for (const [q, t, ref, pins] of todo) {
      const L = t[0], A = q.at, own = [A.Value && !/^[A-Z]$/i.test(A.Value) ? A.Value : A.Value && t[2] === undefined ? A.Value : '', A.Value2, A.SpiceLine, A.SpiceLine2].filter(Boolean).join(' '), amp = L === 'X' && /universal/i.test(t[2]);
      const v = amp ? `UniversalOpamp ${[A.Value2, A.SpiceLine, A.SpiceLine2].filter((x) => x && x.includes('=')).join(' ')}` : L === 'X' ? `${t[2]} ${[A.Value, A.Value2, A.SpiceLine].filter((x) => x && x.includes('=')).join(' ')}` : L === 'A' ? `${t[2]} ${own.replace(/^(and|or|xor|buf|inv|dflop|schmitt)\b/i, '')}` : own || t[2] || '';
      const id = ref[0].toUpperCase() === L ? ref : `${L}§${ref}`;
      d.element(`${id.replace(/\s+/g, '_')} ${pins.map((p) => net(p, L)).join(' ')} ${v}`, d.top, pins.map((p) => p && [p[0] / 16, p[1] / 16]));
    }
    for (const l of body) d.element(l, d.top, null);
    d.finish();
    const used = new Set(todo.flatMap((q) => q[3].filter(Boolean).map((p) => J.of(p))));
    res.wires = wires.filter((w) => used.has(J.of([w[0], w[1]]))).map((w) => w.map((x) => x / 16));
    res.labels = flags.filter((f) => used.has(J.of([f[1], f[2]]))).map(([f, x, y]) => [isGnd(f) ? GND : f.replace(/\s+/g, '_'), x / 16, y / 16]);
    return res;
  }

  /* ================= KiCad ================= */

  /** An S-expression as nested lists of texts. */
  function sexp(t) {
    const out = [], up = []; let cur = out;
    for (const m of t.matchAll(/"((?:\\.|[^"\\])*)"|([()])|([^\s()"]+)/g)) {
      if (m[2] === '(') { const l = []; cur.push(l); up.push(cur); cur = l; } else if (m[2]) { cur = up.pop() || out; } else cur.push(m[1] !== undefined ? m[1].replace(/\\(.)/g, (_, c) => (c === 'n' ? '\n' : c)) : m[3]);
    }
    return out[0] || [];
  }
  const all = (l, k) => l.filter((x) => Array.isArray(x) && x[0] === k), one = (l, k) => l.find((x) => Array.isArray(x) && x[0] === k), txt = (l, k) => one(l, k)?.[1];
  const plain = (s) => String(s ?? '').replace(/~\{([^}]*)\}/g, '/$1');

  /* The 74 and 4000 families: [what, [[inputs…, output]…]] by the numbers of a DIP's pins. */
  const G2 = [[1, 2, 3], [4, 5, 6], [9, 10, 8], [12, 13, 11]], G2N = [[2, 3, 1], [5, 6, 4], [8, 9, 10], [11, 12, 13]], C2 = [[1, 2, 3], [5, 6, 4], [8, 9, 10], [12, 13, 11]], INV6 = [[1, 2], [3, 4], [5, 6], [9, 8], [11, 10], [13, 12]], G3 = [[1, 2, 13, 12], [3, 4, 5, 6], [9, 10, 11, 8]], G4 = [[1, 2, 4, 5, 6], [9, 10, 12, 13, 8]], C4 = [[3, 2], [5, 4], [7, 6], [9, 10], [11, 12], [14, 15]];
  const CHIPS = { '00': ['nand', G2], '01': ['nand', G2N], '02': ['nor', G2N], '03': ['nand', G2], '04': ['not', INV6], '05': ['not', INV6], '06': ['not', INV6], '07': ['buf', INV6], '08': ['and', G2], '09': ['and', G2], 10: ['nand', G3], 11: ['and', G3], 13: ['nand', G4], 14: ['not', INV6], 20: ['nand', G4], 21: ['and', G4], 27: ['nor', G3], 32: ['or', G2], 86: ['xor', G2], 132: ['nand', G2], 266: ['xnor', G2N], 4001: ['nor', C2], 4011: ['nand', C2], 4030: ['xor', C2], 4049: ['not', C4], 4050: ['buf', C4], 4069: ['not', INV6], 4070: ['xor', C2], 4071: ['or', C2], 4077: ['xnor', C2], 4081: ['and', C2], 4093: ['nand', C2], 40106: ['not', INV6], 74: ['dff', [[2, 3, 5, 6], [12, 11, 9, 8]]], 4013: ['dff', [[5, 3, 1, 2], [9, 11, 13, 12]]] };
  const chipOf = (s) => { let m = String(s).match(/(?:^|[^\d])(?:SN|MC|CD|HEF|DM|M)?7[45](?:[A-Z]{0,4})(\d{2,3})(?!\d)/i); if (m && CHIPS[m[1]]) return CHIPS[m[1]]; m = String(s).match(/(?:^|[^\d])(4\d{3,4})(?!\d)/); return m && CHIPS[m[1]] ? CHIPS[m[1]] : null; };

  /** What a KiCad symbol is here: a list of { type, props, pins: [KiCad's number of the pin for each terminal, or null], sub }, or a text: why there is nothing. */
  function kicadPart(q, note) {
    const lib = q.lib, name = lib.split(':').pop(), dir = lib.includes(':') ? lib.split(':')[0] : '', V = q.value, about = `${q.desc} ${q.keys}`, P = q.pins, sim = q.sim;
    const nOf = (...names) => { for (const n of names) { const p = P.find((x) => plain(x.name).toLowerCase() === n.toLowerCase()); if (p) return p.num; } return null; }, nums = P.map((p) => p.num);
    const make = (type, p, pins, sub = '') => [{ type, props: props(type, p), pins, sub }], two = [nOf('+', 'A', 'anode') ?? nums[0], nOf('-', 'K', 'cathode') ?? nums[1]], anode = nOf('A', 'anode'), kath = nOf('K', 'C', 'cathode');
    if (dir === 'CircuitLab' && q.own) { try { const o = JSON.parse(q.own); if (TYPES[o.type] && !TYPES[o.type].hidden) { const c = { type: o.type, x: 0, y: 0, rot: 0, flip: false, props: savedProps(o.type, o.props) }; return [{ type: o.type, props: c.props, pins: termsOf(c).map((_, i) => String(i + 1)), sub: '' }]; } } catch { /* as any other */ } }
    const r = (d) => { const x = value(V); return Number.isFinite(x) ? Math.max(x, 1e-6) : (note(`${q.ref}: “${V}” is no resistance: it is ${fmtSI(d, 'Ω')}.`), d); };
    const small = (d, unit) => { const x = value(V, true); return x > 0 ? x : (note(`${q.ref}: “${V}” is no value: it is ${fmtSI(d, unit)}.`), d); };
    // What KiCad's own simulator is told.
    const dev = String(sim.Device || '').toUpperCase(), SP = Object.fromEntries([...String(sim.Params || '').matchAll(/([a-z]\w*)\s*=\s*"?([^\s"]+)/gi)].map((m) => [m[1].toLowerCase(), num(m[2])])), prim = String(sim.Primitive || q.spicePrim || '').toUpperCase();
    if (/^(BATTERY|BATTERY_CELL)$/i.test(name)) return make('dc', { v: Number.isFinite(value(V)) ? value(V) : 9 }, two);
    if (((dev === 'V' || dev === 'I') || prim === 'V' || prim === 'I' || /^(VDC|VSIN|VPULSE|VPWL|VEXP|IDC|ISIN|IPULSE|IPWL|IBATTERY|VOLTAGE_DC|CURRENT)$/i.test(name)) && P.length >= 2) {
      const cur = dev === 'I' || prim === 'I' || /^I/i.test(name), kind = String(sim.Type || name).toUpperCase(), a = nOf('+', 'E1', 'p') ?? nums[0], b = nOf('-', 'E2', 'n') ?? nums[1], model = `${sim.Model || q.spiceModel || ''} ${V}`;
      let w = null;
      if (/SIN/.test(kind) && (SP.f || SP.ampl)) w = { wave: 'sine', offset: SP.dc || 0, amp: SP.ampl ?? 1, f: SP.f || 1000, phase: SP.phase || 0 };
      else if (/PULSE/.test(kind) && SP.per > 0) w = { wave: 'pulse', offset: Math.min(SP.y1 || 0, SP.y2 || 0), amp: Math.abs((SP.y2 || 0) - (SP.y1 || 0)), f: 1 / SP.per, duty: clamp(((SP.tw || 0) + ((SP.tr || 0) + (SP.tf || 0)) / 2) / SP.per, 0.001, 0.999), phase: (((-(SP.td || 0) / SP.per) % 1) + 1) % 1 * 360 };
      else if (/\b(sin|pulse|dc|ac|exp|pwl)\b/i.test(model)) return [{ spice: `${cur ? 'I' : 'V'} a b ${model.replace(/"/g, '')}`, cur, pins: [a, b], sub: '' }];
      if (!w && !/SIN|PULSE|DC/.test(kind)) note(`${q.ref}: its wave (${kind}) isn’t known here: it is steady.`);
      const dcv = SP.dc ?? value(V);
      if (cur) return w ? make('iac', w, [b, a]) : make('isrc', { i: Number.isFinite(dcv) ? dcv : 0.01 }, [b, a]);
      return w ? make('ac', w, [a, b]) : make('dc', { v: Number.isFinite(dcv) ? dcv : 5 }, [a, b]);
    }
    if (/potentiometer|^pot\b|^trim|_trim/i.test(name) && P.length === 3) return make('pot', { r: r(1e4) }, ['1', '3', '2'].map((n) => (nums.includes(n) ? n : null)));
    if (/potentiometer_dual/i.test(name) && P.length === 6) return make('dualpot', { r: r(1e4) }, ['1', '3', '2', '4', '6', '5']);
    if (/^R([-_]|$|\d)|resistor/i.test(name) && !/pack|network|array|varistor/i.test(name) && P.length === 2) return make('resistor', { r: /photo|ldr/i.test(name + about) ? 1e4 : r(1e3) }, nums);
    if (/^(LDR|R_Photo)/i.test(name)) return make('ldr', {}, nums); if (/^Thermistor/i.test(name)) return make('ntc', { r25: r(1e4) }, nums);
    if (/^C(P?\d*)?([-_]|$)|^cap/i.test(name) && P.length === 2) return make('capacitor', { c: small(1e-7, 'F') }, two); if (/^L([-_]|$)|^ind/i.test(name) && P.length === 2) return make('inductor', { l: small(1e-3, 'H') }, nums);
    if (/^LED/i.test(name) && P.length === 2) { const col = (V.match(/red|green|blue|yellow|orange|white/i) || ['red'])[0].toLowerCase(); return make('led', { color: LED_COLORS[col] ? col : 'red' }, [anode, kath]); }
    if (anode && kath && P.length === 2 && (dir === 'Diode' || /^D([-_]|$|IODE)|^1N|^BZ|diode/i.test(name) || dev === 'D' || prim === 'D')) {
      const t = `${name} ${V}`, vz = V.match(/(\d+)V(\d*)/i), known = Spice.knownFor('diode').find((m) => t.toUpperCase().includes(m.name)), fam = /1N400[1-6]/i.test(t) ? Spice.knownFor('diode').find((m) => m.name === '1N4007') : null;
      if (/zener|^bz|1n(47|52|53)/i.test(t)) return make('zener', { vz: vz ? +`${vz[1]}.${vz[2] || 0}` : value(V) > 0 && value(V) < 300 ? value(V) : 5.1 }, [anode, kath]);
      return make('diode', known || fam ? Spice.propsOf(known || fam).props : /schottky|MBR|SS\d|BAT/i.test(t + about) ? Spice.propsOf(Spice.knownFor('diode').find((m) => m.name === '1N5819')).props : {}, [anode, kath]);
    }
    const B = nOf('B', 'base'), C = nOf('C', 'collector'), E = nOf('E', 'emitter'), Gt = nOf('G', 'gate'), D = nOf('D', 'drain'), S = nOf('S', 'source'), who = `${name} ${V}`.toUpperCase();
    if (B && C && E) { if (/darlington|igbt/i.test(about + name)) return 'A Darlington pair or an IGBT'; const pnp = /pnp/i.test(name + ' ' + about + ' ' + String(sim.Type || '')) && !/npn/i.test(name), type = pnp ? 'pnp' : 'npn', k = Spice.knownFor(type).find((m) => who.includes(m.name)); return make(type, k ? Spice.propsOf(k).props : {}, [B, C, E]); }
    if (Gt && D && S) { const pch = /pmos|pjf|p-?ch/i.test(name + ' ' + about + ' ' + String(sim.Type || '')), jf = /jfet|njf|pjf/i.test(name + about), type = jf ? (pch ? 'pjf' : 'njf') : pch ? 'pmos' : 'nmos', k = Spice.knownFor(type).find((m) => who.includes(m.name)); return make(type, k ? Spice.propsOf(k).props : {}, [Gt, D, S]); }
    const chip = chipOf(name) || (dir.startsWith('74') || dir.startsWith('4') || /logic/i.test(dir + about) ? chipOf(V) : null);
    if (chip) { const l = chip[1].filter((g) => g.every((n) => nums.includes(String(n)))); if (chip[0] === 'dff') note(`${q.ref}: its set and reset inputs are left out.`); if (/13$|14|132|4093|40106/.test(name)) note(`${q.ref}: gates without hysteresis here.`); return l.map((g, i) => { const n = chip[0] === 'dff' ? 0 : g.length - 1; return { type: chip[0], props: props(chip[0], n > 1 ? { inputs: n } : {}), pins: chip[0] === 'dff' ? [...g.map(String), null] : g.map(String), sub: l.length > 1 ? 'ABCDEF'[i] : '' }; }); }
    const inp = nOf('+', 'in+', '+in', 'IN+', 'noninv'), inn = nOf('-', 'in-', '-in', 'IN-', 'inv'), pout = nOf('out', 'output', 'vout') ?? P.find((p) => ['', '~'].includes(p.name) && !['', '~'].includes('x') && p.kind === 'output')?.num ?? P.find((p) => p.kind === 'output')?.num;
    if (inp && inn && pout && (/op-?amp|amplifier|comparator|buffer/i.test(name + dir + about) || OPAMP.test(name) || OPAMP.test(V) || dir === 'Simulation_SPICE')) { if (/comparator/i.test(dir + about) || COMPARATOR.test(name)) note(`${q.ref} (${V}): a comparator is a general op-amp here, so its output isn’t an open collector.`); return [{ ...make('opamp', {}, [inn, inp, pout])[0], supply: [nOf('V+', 'VCC', 'VDD', 'VS+', 'VSS+'), nOf('V-', 'VEE', 'VSS', 'VS-', 'GND')] }]; }
    if (P.every((p) => p.kind === 'power_in') && /op-?amp|amplifier|74|4\d{3}|logic|gate/i.test(name + dir + about)) return [];      // (the unit with a chip's supply pins)
    { const m = regOf(name) || regOf(V), I = nOf('VI', 'IN', 'VIN', 'INPUT'), O = nOf('VO', 'OUT', 'VOUT', 'OUTPUT'), G = nOf('GND', 'ADJ/GND'); if (m && I && O && G) return make(m[0], { v: m[1] }, [I, G, O]); }
    if (/555/.test(name + V) && P.length === 8) return make('timer555', {}, ['2', '6', '7', '3', '5', '8', '4', '1']);
    if (/^SW_(Push|MEC)/i.test(name) || /push.?button/i.test(name + about)) { const u = [...new Set(nums)]; if (u.length >= 2) return make(/open|_NC/i.test(name) && /NC|open/i.test(name) ? 'button_nc' : 'button', {}, [nums.includes('1') ? '1' : u[0], nums.includes('2') ? '2' : u[1]]); }
    if (/^SW_SPST/i.test(name)) return make('switch', {}, nums.slice(0, 2)); if (/^SW_SPDT/i.test(name) && P.length >= 3) return make('spdt', {}, ['2', '1', '3']);
    if (/^SW_D(P|ual_)ST/i.test(name) && P.length === 4) return [[1, 2], [3, 4]].map((g, i) => ({ type: 'switch', props: props('switch', {}), pins: g.map(String), sub: 'AB'[i] }));
    { const m = name.match(/^SW_DIP_x(\d+)$/i); if (m && P.length === 2 * m[1]) return range(+m[1], (i) => ({ type: 'switch', props: props('switch', {}), pins: [String(i + 1), String(2 * m[1] - i)], sub: `_${i + 1}` })); }
    if (/^G6K-2/i.test(name) && P.length === 8) { const v = +(V.match(/([\d.]+)\s*VDC/i)?.[1] || 5); return make('relay', { poles: 2, von: v * 0.75, voff: v * 0.1 }, ['1', '8', '3', '2', '4', '6', '7', '5']); }
    if (dir === 'Relay' && nOf('A1') === null && nums.includes('A1') && nums.includes('11')) { const k = nums.includes('21') ? 2 : 1; return make('relay', { poles: k, von: 3.75 }, ['A1', 'A2', ...range(k, (i) => [`${i + 1}1`, `${i + 1}2`, `${i + 1}4`]).flat().map((n) => (nums.includes(n) ? n : null))]); }
    if (/^(Lamp|Bulb)/i.test(name)) return make('lamp', {}, nums); if (/^Speaker/i.test(name)) return make('speaker', {}, nums); if (/^Buzzer/i.test(name)) return make('buzzer', {}, nums); if (/^Motor(_DC|_Servo)?$|^Motor_DC/i.test(name) && P.length === 2) return make('motor', {}, two);
    if (/^Voltmeter/i.test(name)) return make('voltmeter', {}, two); if (/^Ammeter/i.test(name)) return make('ammeter', {}, two);
    // A board or module of the same name, its pins by their names.
    const board = /arduino.*uno/i.test(name) ? 'uno' : /arduino.*nano/i.test(name) ? 'nano' : /arduino.*mega/i.test(name) ? 'mega' : /raspberry.*pico|^pico|rp_pico/i.test(name) ? 'pico' : /tmp36/i.test(name + V) ? 'tmp36' : /dht(11|22)|am2302/i.test(name + V) ? 'dht' : /hc-?sr04/i.test(name + V) ? 'ultrasonic' : /mpu-?6050/i.test(name + V) && P.length < 12 ? 'imu' : /oled|ssd1306/i.test(name + V) && P.length < 9 ? 'oled' : null;
    if (board) {
      const c = { type: board, x: 0, y: 0, rot: 0, flip: false, props: defaultProps(board) }, clean = (s) => plain(s).toUpperCase().replace(/^GPIO/, 'GP').replace(/[^\w+/]/g, ''), left = P.map((p) => ({ ...p, n: clean(p.name).split('/') })), used = new Set();
      const pins = termsOf(c).map((_, k) => { const t = termName(c, k).toUpperCase(), alt = { '5V': ['+5V', 'VCC', '5V'], '3V3': ['3V3', '+3V3', '3.3V', '3V3OUT'], RESET: ['RESET', 'RST', 'NRESET'], VCC: ['VCC', 'VDD', 'V+', '+VS'], OUT: ['VOUT', 'OUT'], DATA: ['DATA', 'IO', 'SDA'], TRIG: ['TRIG', 'TRIGGER'], ECHO: ['ECHO'], VREF: ['ADC_VREF', 'VREF'] }[t] || [t]; const f = left.find((p) => !used.has(p.num) && p.n.some((n) => alt.includes(n) || n === t || alt.includes(n.replace(/^_/, '')))); if (f) used.add(f.num); return f ? f.num : null; });
      if (pins.filter(Boolean).length >= Math.min(3, pins.length)) { if (TYPES[board].board) note(`${q.ref}: the board has no program yet: double-tap it to write one.`); return make(board, {}, pins); }
    }
    return /^(Conn|Screw|Test|Mounting|Fiducial|Jack|USB|Barrel|DIN)/i.test(name) || /connector|mechanical|testpoint/i.test(dir) ? 'A connector' : `There is nothing like “${name}” here`;
  }
  const RAIL = (s) => { const m = String(s).match(/^([+-]?)(\d+)(?:[.,V](\d+))?\s*V?[A-Z]*\d*$/i); return m && /\d/.test(s) && /^[+-]|V/i.test(s) ? (m[1] === '-' ? -1 : 1) * +`${m[2]}.${m[3] || 0}` : null; };

  /** files: Map of name → text, for the sheets inside. */
  function fromKicad(text, name, files) {
    const res = blank(), rows = [], links = [], J = joiner(), nets = new Map(), missing = new Set();
    const note = (t) => { if (!res.notes.includes(t)) res.notes.push(t); };
    res.title = name;
    // One step here is 1.27 mm, but 2.54 in files from here (js/kicad.js).
    const U = (mm) => Math.round(+mm * 1e4), places = [];
    function sheet(root, scope, dy, path, depth) {
      const wires = all(root, 'wire').map((w) => all(one(w, 'pts'), 'xy').map((p) => [U(p[1]), U(p[2]) + dy])).filter((w) => w.length > 1).flatMap((p) => p.slice(1).map((q, i) => [...p[i], ...q])), cuts = all(root, 'junction').map((j) => { const a = one(j, 'at'); return [U(a[1]), U(a[2]) + dy]; });
      const libs = new Map(all(one(root, 'lib_symbols') || [], 'symbol').map((l) => [l[1], l])), points = [], marks = [];
      for (const w of wires) J.join([w[0], w[1]], [w[2], w[3]]);
      const pt = (x, y) => { const p = [U(x), U(y) + dy]; points.push(p); J.of(p); return p; };
      const tag = (key, p) => { if (nets.has(key)) J.join(nets.get(key), p); else nets.set(key, p); };
      for (const [kind, global] of [['label', false], ['global_label', true], ['hierarchical_label', false]]) for (const l of all(root, kind)) {
        const a = one(l, 'at'), p = pt(a[1], a[2]), n = plain(l[1]); marks.push(p); tag(global ? `g:${n}` : `${scope}:${n}`, p); if (kind === 'hierarchical_label') tag(`h:${scope}:${n}`, p);
        res.labels.push([scope && !global ? `${n}.${scope}` : n, ...p, { 0: 0, 90: 3, 180: 2, 270: 1 }[+a[3]] ?? 0]);
      }
      for (const t of all(root, 'text')) { const a = one(t, 'at'); if (a) res.texts.push([t[1], U(a[1]), U(a[2]) + dy]); }
      for (const s of all(root, 'symbol')) {
        const a = one(s, 'at'), P = Object.fromEntries(all(s, 'property').map((p) => [p[1], p[2]])), lib = libs.get(txt(s, 'lib_name')) || libs.get(txt(s, 'lib_id')), unit = +(txt(s, 'unit') || 1), mir = txt(s, 'mirror'), rot = (((+a[3] || 0) / 90) | 0) & 3;
        if (!lib) continue;
        const body = one(lib, 'extends') ? libs.get([...libs.keys()].find((k) => k.split(':').pop() === one(lib, 'extends')[1])) || lib : lib, LP = Object.fromEntries(all(lib, 'property').map((p) => [p[1], p[2]])), style = +(txt(s, 'body_style') || txt(s, 'convert') || 1);
        const where = (px, py) => { let x = +px, y = -py; for (let i = 0; i < rot; i++) [x, y] = [y, -x]; if (mir === 'x') y = -y; if (mir === 'y') x = -x; return pt(+a[1] + x, +a[2] + y); };
        const pins = all(body, 'symbol').filter((u) => { const m = u[1].match(/_(\d+)_(\d+)$/); return m && (+m[1] === unit || +m[1] === 0) && (+m[2] === style || +m[2] === 0); }).flatMap((u) => all(u, 'pin')).map((p) => ({ kind: p[1], num: String(txt(p, 'number')), name: String(txt(p, 'name') ?? ''), at: where(one(p, 'at')[1], one(p, 'at')[2]), hidden: p.includes('hide') || txt(p, 'hide') === 'yes' }));
        const inst = all(one(s, 'instances') || [], 'project').flatMap((p) => all(p, 'path')).find((p) => p[1] === path), ref = txt(inst || [], 'reference') || P.Reference || '?';
        const id = txt(s, 'lib_id'), val = P.Value ?? LP.Value ?? '';
        if (one(lib, 'power') || /^#/.test(ref)) { if (!/PWR_FLAG/i.test(id + val)) for (const p of pins) { tag(isGnd(val) ? 'g:' + GND : `g:${val}`, p.at); res.labels.push([isGnd(val) ? GND : val, ...p.at, null, true]); } continue; }
        if (unit > 0) for (const p of pins) if (p.kind === 'power_in' && p.hidden && p.name) tag(isGnd(p.name) ? 'g:' + GND : `g:${p.name}`, p.at);
        rows.push({ ref: scope && rows.some((o) => o.ref === ref && o.unit === unit) ? `${ref}.${scope}` : ref, lib: id, value: String(val), desc: LP.ki_description || LP.Description || P.Description || '', keys: LP.ki_keywords || '', unit, units: new Set(all(body, 'symbol').map((u) => +(u[1].match(/_(\d+)_\d+$/)?.[1] || 0)).filter(Boolean)).size, pins, own: P.CircuitLab, spicePrim: P.Spice_Primitive, spiceModel: P.Spice_Model, sim: Object.fromEntries(Object.entries(P).filter(([k]) => /^Sim\./.test(k)).map(([k, v]) => [k.slice(4), v])), dnp: txt(s, 'dnp') === 'yes' });
      }
      for (const h of all(root, 'sheet')) {
        const P = Object.fromEntries(all(h, 'property').map((p) => [p[1], p[2]])), file = P.Sheetfile || P['Sheet file'] || '', nm = (P.Sheetname || P['Sheet name'] || file).replace(/\s+/g, '_'), child = `${scope ? scope + '.' : ''}${nm}`, inner = files?.get(file.split(/[\\/]/).pop().toLowerCase());
        for (const p of all(h, 'pin')) { const at = one(p, 'at'), q = pt(at[1], at[2]); tag(`h:${child}:${plain(p[1])}`, q); res.labels.push([`${plain(p[1])}.${nm}`, ...q, null]); }
        if (!inner || depth > 6) { if (!inner) missing.add(file); continue; }
        links.push([sexp(inner), child, `${path}/${txt(h, 'uuid')}`, depth + 1]);
      }
      // A label or a junction anywhere on a wire joins it; a pin or another wire's end only at its ends, or where there is a junction.
      for (const p of [...marks, ...cuts]) for (const w of wires) if (onSeg(w, p)) J.join(p, [w[0], w[1]]);
      for (const w of wires) places.push([w, cuts.filter((c) => onSeg(w, c))]);
    }
    const root = sexp(text);
    if (root[0] !== 'kicad_sch') throw new Error('not a KiCad schematic');
    res.title = txt(one(root, 'title_block') || [], 'title') || name;
    sheet(root, '', 0, `/${txt(root, 'uuid')}`, 0);
    for (let low = 0; links.length;) { const [r, scope, path, depth] = links.shift(); for (const q of rows) for (const p of q.pins) low = Math.max(low, p.at[1]); for (const [w] of places) low = Math.max(low, w[1], w[3]); 
      const top = Math.min(...all(r, 'symbol').map((s) => U(one(s, 'at')[2])), ...all(r, 'wire').flatMap((w) => all(one(w, 'pts'), 'xy').map((p) => U(p[2]))));
      sheet(r, scope, Number.isFinite(top) ? Math.ceil((low + 381000 - top) / 25400) * 25400 : 0, path, depth); }
    for (const f of missing) res.out.push([f || 'A sheet', 'The sheet’s file wasn’t chosen: choose it together with the main one']);
    // Names for the nets.
    const by = new Map(); let n = 0;
    for (const [k, p] of nets) { const r = J.of(p), nm = k.replace(/^(g|h:[^:]*|[^:]*):/, ''), g = nm === GND || isGnd(nm); if (g) by.set(r, GND); else if (!by.has(r) || (k.startsWith('g:') && by.get(r) !== GND)) by.set(r, k.startsWith('g:') || !k.split(':')[0] ? nm : `${nm}.${k.split(':')[0] === 'h' ? k.split(':')[1] : k.split(':')[0]}`); }
    const netOf = (p) => { const r = J.of(p); if (!by.has(r)) by.set(r, `N${String(++n).padStart(3, '0')}`); return by.get(r); };
    const grid = rows.some((q) => q.lib.startsWith('CircuitLab:')) ? 25400 : 12700, g = (v) => Math.round((v / grid) * 1000) / 1000;
    // Two nets of one name that aren't joined: told apart.
    const taken = new Map(); for (const [r, nm] of by) { if (nm !== GND && taken.has(nm) && taken.get(nm) !== r) { let i = 2; while (taken.has(`${nm}_${i}`)) i++; by.set(r, `${nm}_${i}`); taken.set(`${nm}_${i}`, r); } else taken.set(nm, r); }
    const kept = [];
    for (const q of rows) {
      const l = q.dnp ? 'It is marked as not fitted' : kicadPart(q, note), ref = q.units > 1 && !/^CircuitLab/.test(q.lib) ? `${q.ref}${String.fromCharCode(64 + q.unit)}` : q.ref;
      if (typeof l === 'string') { if (!res.out.some((o) => o[0] === q.ref || o[0].startsWith(q.ref + ' ('))) res.out.push([q.value && q.value !== '~' ? `${q.ref} (${q.value})` : q.ref, l]); continue; }
      for (const o of l) {
        const at = (num) => q.pins.find((p) => p.num === num)?.at || null;
        if (o.spice) { const t = deck(res), was = res.parts.length; t.element(o.spice.replace(/^(\w) a b/, `$1${ref.replace(/^[VI]/i, '')} a b`), t.top, null); for (const p of res.parts.slice(was)) { const ps = o.pins.map(at), ord = o.cur ? [1, 0] : [0, 1]; p.ref = ref; p.nets = ord.map((i) => ps[i] && netOf(ps[i])); p.pins = ord.map((i) => ps[i] && ps[i].map(g)); kept.push(...ps.filter(Boolean)); } continue; }
        const ps = o.pins.map((x) => (x === null ? null : at(x))), part = { ref: ref + (o.sub ? (/[A-Z]$/.test(ref) ? '' : '') + o.sub : ''), type: o.type, props: o.props, nets: ps.map((p) => (p ? netOf(p) : null)), pins: ps.map((p) => p && p.map(g)) };
        if (o.supply) part.supply = o.supply.map((x) => (x && at(x) ? netOf(at(x)) : null));
        // (two pins of one part on one net only by being unwired is no matter; a pin nothing else is on is no net)
        res.parts.push(part); for (const p of ps) if (p) kept.push(p);
      }
    }
    // The supplies: a power symbol's net nothing drives gets a rail of its voltage.
    const vs = new Map();
    for (const p of res.parts) if (['dc', 'ac', 'rail'].includes(p.type)) p.nets.forEach((x) => vs.set(x, true));
    const rails = new Map(); let unknown = [];
    for (const l of res.labels) { if (!l[4] || l[0] === GND || vs.has(l[0]) || rails.has(l[0]) || !res.parts.some((p) => p.nets.includes(l[0]))) continue; let v = RAIL(l[0]); if (v === null) { v = /^V(CC|DD|BUS|USB|S)?$|^VCC|^VDD/i.test(l[0]) ? 5 : /^V(EE|SS)/i.test(l[0]) ? 0 : null; unknown.push(l[0]); } if (v !== null) rails.set(l[0], v); }
    unknown = [...new Set(unknown)].filter((x) => rails.has(x)); if (unknown.length) note(`${unknown.join(', ')}: the file doesn’t say how many volts: taken as ${unknown.map((x) => fmtSI(rails.get(x), 'V')).join(', ')}.`);
    res.rails = rails;
    const volts = (x) => (x === GND ? 0 : rails.get(x) ?? res.parts.find((p) => p.type === 'dc' && p.nets[0] === x && p.nets[1] === GND)?.props.v ?? (res.parts.find((p) => p.type === 'dc' && p.nets[1] === x && p.nets[0] === GND) ? -res.parts.find((p) => p.type === 'dc' && p.nets[1] === x && p.nets[0] === GND).props.v : undefined));
    // (an op-amp's supplies may be on the unit of its own that has only them)
    const sup = new Map(); for (const q of rows) { const a = q.pins.find((p) => /^(V\+|VCC|VDD)$/i.test(p.name)), b = q.pins.find((p) => /^(V-|VEE|VSS|GND)$/i.test(p.name)); if (a && b) sup.set(q.ref, [netOf(a.at), netOf(b.at)]); }
    for (const p of res.parts) if (p.type === 'opamp') { const s = p.supply?.every(Boolean) ? p.supply : sup.get(p.ref) || sup.get(p.ref.replace(/[A-F]$/, '')); if (s) { const a = volts(s[0]), b = volts(s[1]); if (a > (b ?? 0)) { p.props.vmax = a; p.props.vmin = b ?? 0; } } }
    const W = joiner(); for (const [w] of places) W.join([w[0], w[1]], [w[2], w[3]]);
    for (const p of [...res.labels.map((l) => [l[1], l[2]]), ...places.flatMap(([, c]) => c)]) for (const [w] of places) if (onSeg(w, p)) W.join(p, [w[0], w[1]]);
    const held = new Set(kept.map((p) => W.of(p)));                                    // (what is drawn: joined by wires to a part that came along)
    for (const [w, cuts] of places) { if (!held.has(W.of([w[0], w[1]]))) continue; const pts = [[w[0], w[1]], ...cuts, [w[2], w[3]]].sort((a, b) => Math.hypot(a[0] - w[0], a[1] - w[1]) - Math.hypot(b[0] - w[0], b[1] - w[1])); for (let i = 1; i < pts.length; i++) if (pts[i][0] !== pts[i - 1][0] || pts[i][1] !== pts[i - 1][1]) res.wires.push([...pts[i - 1], ...pts[i]].map(g)); }
    res.labels = res.labels.filter((l) => held.has(W.of([l[1], l[2]]))).map(([, x, y, t, pw]) => [netOf([x, y]), g(x), g(y), t, pw]);
    res.texts = res.texts.map(([t, x, y]) => [t, g(x), g(y)]);
    if (!res.parts.some((p) => p.nets.includes(GND)) && res.parts.length) note('The file has no ground: one is put on the negative end of a source.');
    return res;
  }

  /** KiCad's own netlist: parts and nets, without places. */
  function fromKicadNet(text, name) {
    const root = sexp(text), res = blank(), note = (t) => { if (!res.notes.includes(t)) res.notes.push(t); }, on = new Map(), lib = new Map();
    res.title = name;
    for (const l of all(one(root, 'libparts') || [], 'libpart')) lib.set(`${txt(l, 'lib')}:${txt(l, 'part')}`, { pins: all(one(l, 'pins') || [], 'pin').map((p) => ({ num: String(txt(p, 'num')), name: String(txt(p, 'name') ?? ''), kind: String(txt(p, 'type') ?? '') })), desc: txt(l, 'description') || '' });
    for (const n of all(one(root, 'nets') || [], 'net')) { const nm = plain(txt(n, 'name')).replace(/^\//, ''); for (const q of all(n, 'node')) on.set(`${txt(q, 'ref')}:${txt(q, 'pin')}`, isGnd(nm) ? GND : nm); }
    for (const c of all(one(root, 'components') || [], 'comp')) {
      const ref = txt(c, 'ref'), src = one(c, 'libsource') || [], id = `${txt(src, 'lib') || ''}:${txt(src, 'part') || ''}`, L = lib.get(id), F = Object.fromEntries(all(c, 'property').map((p) => [txt(p, 'name'), txt(p, 'value')]));
      // (a chip of several units, such as four op-amps: each with its own pins)
      const units = all(one(c, 'units') || [], 'unit').map((u) => [String(txt(u, 'name') || ''), new Set(all(one(u, 'pins') || [], 'pin').map((p) => String(Array.isArray(p[1]) ? p[1][1] : p[1])))]);
      for (const [letter, own] of units.length > 1 ? units : [['', null]]) {
      const l = kicadPart({ ref, lib: id, value: String(txt(c, 'value') || ''), desc: txt(src, 'description') || L?.desc || '', keys: '', pins: (L?.pins || []).filter((p) => !own || own.has(p.num)), sim: Object.fromEntries(Object.entries(F).filter(([k]) => /^Sim\./.test(k)).map(([k, v]) => [k.slice(4), v])) }, note);
      if (typeof l === 'string') { if (!res.out.some((o) => o[0] === ref)) res.out.push([ref, l]); continue; }
      l.forEach((o) => { if (!o.spice) res.parts.push({ ref: ref + letter + (o.sub || ''), type: o.type, props: o.props, nets: o.pins.map((x) => (x === null ? null : on.get(`${ref}:${x}`) || null)), pins: null }); });
      }
    }
    const rails = res.rails = new Map(); for (const n of new Set(on.values())) if (n !== GND && RAIL(n) !== null && !res.parts.some((p) => p.type === 'dc' && p.nets.includes(n))) rails.set(n, RAIL(n));
    return res;
  }

  /* ================= drawing it ================= */

  const part = (type, x, y, rot, flip, p) => ({ id: uid(), type, x, y, rot, flip, props: { ...defaultProps(type), ...p } });
  /** Which terminals are one net in a drawing: for each part of the file, its terminals' nodes. */
  function nodesOf(d, made) {
    const net = buildNetlist({ components: d.components, wires: d.wires }), by = new Map(net.elements.map((e) => [e.id, e]));
    return made.map(([p, c]) => { const e = by.get(c.id); return p.nets.map((_, k) => e.pts[k]); }).map((pts) => pts.map((q) => q));
  }
  /** Are the connections the file's? Gives the names of the nets that aren't. */
  function differs(d, made) {
    const net = buildNetlist({ components: d.components, wires: d.wires }), by = new Map(net.elements.map((e) => [e.id, e])), a = new Map(), b = new Map(), bad = new Set(), up = new Map(), ground = d.components.some((c) => c.type === 'ground' || TYPES[c.type].earth), one_ = (n) => { while (up.has(n)) n = up.get(n); return n; };
    // (pins that are one inside a part make one net of two, here as in the file)
    for (const [p, c] of made) { const name = (k) => one_(p.nets[k] ?? `·${p.ref}.${k}`), join = (a, b) => { if (a !== b) { if (a === GND) up.set(b, a); else up.set(a, b); } }; for (const [i, j] of TYPES[c.type].joins ? TYPES[c.type].joins(c) : []) join(name(i), name(j)); for (const k of TYPES[c.type].earth || []) join(name(k), GND); }
    for (const [p, c] of made) {
      const e = by.get(c.id);
      p.nets.forEach((n, k) => {
        const r = e.pts[k].root, node = r < 0 && ground ? 'gnd' : 'n' + r;
        n = one_(n ?? `·${p.ref}.${k}`);
        if ((n === GND) !== (node === 'gnd')) bad.add(n);
        if (a.has(n) && a.get(n) !== node) bad.add(n); else a.set(n, node);
        if (b.has(node) && b.get(node) !== n) { bad.add(n); bad.add(b.get(node)); } else b.set(node, n);
      });
    }
    return bad;
  }
  /** How a part lies nearest to where the file has its pins: { x, y, rot, flip, off (how far its ends are from them) }. */
  function fit(p) {
    const have = p.pins.map((q, k) => [q, k]).filter(([q]) => q);
    if (!have.length) return null;
    let best = null;
    for (const flip of [false, true]) for (let rot = 0; rot < 4; rot++) {
      const T = termPos({ type: p.type, x: 0, y: 0, rot, flip, props: p.props });
      const mx = have.reduce((s, [q, k]) => s + q[0] - T[k][0], 0) / have.length, my = have.reduce((s, [q, k]) => s + q[1] - T[k][1], 0) / have.length;
      for (const x of new Set([Math.floor(mx), Math.ceil(mx)])) for (const y of new Set([Math.floor(my), Math.ceil(my)])) {
        const off = have.reduce((s, [q, k]) => s + (Math.abs(q[0] - T[k][0] - x) + Math.abs(q[1] - T[k][1] - y)) ** 1.5 + (q[0] !== T[k][0] + x && q[1] !== T[k][1] + y ? 1.5 : 0), 0) + (flip ? 0.1 : 0) + rot * 0.01;
        if (!best || off < best.off) best = { x, y, rot, flip, off };
      }
    }
    return best;
  }
  const dirAt = (c, k) => { const [x, y] = termPos(c)[k], b = worldBox(c), d = [[x - b[0], 2], [b[2] - x, 0], [y - b[1], 3], [b[3] - y, 1]].sort((p, q) => p[0] - q[0])[0]; return d[1]; };      // (0 right, 1 down, 2 left, 3 up)
  /** A net's name at a place, its body away from what is there; ground and supplies as their own symbols. */
  function nameAt(d, n, x, y, dir, rails) {
    if (d.components.some((c) => (c.type === 'ground' ? n === GND : c.type === 'netlabel' && c.props.name === n.slice(0, 40)) && c.x === x && c.y === y)) return;
    const v = rails?.get(n);
    if (n === GND) d.components.push(part('ground', x, y, dir === 0 ? 3 : dir === 2 ? 1 : dir === 3 ? 2 : 0, false, {}));
    else { d.components.push(part('netlabel', x, y, dir, false, { name: n.slice(0, 40), shape: 'passive' })); void v; }
  }
  /** One drawing: how bold: 0 the file's wires, parts led to them; 1 those that differ by labels; 2 every pin by a label, no wires. */
  function draw(res, bold, shy) {
    const d = { components: [], wires: [], pictures: [] }, made = [], placed = res.parts.filter((p) => p.pins?.some(Boolean) || p.beside), loose = res.parts.filter((p) => !placed.includes(p)), whole = (q) => q.map((v) => Math.round(v));
    const segs = bold < 2 ? res.wires.map(whole).filter((w) => w[0] !== w[2] || w[1] !== w[3]) : [], add = (w) => { if (w[0] !== w[2] || w[1] !== w[3]) d.wires.push({ id: uid(), x1: w[0], y1: w[1], x2: w[2], y2: w[3] }); };
    const netAt = new Map(); for (const p of res.parts) p.pins?.forEach((q, k) => { if (q && p.nets[k]) netAt.set(whole(q).join(), p.nets[k]); }); for (const l of res.labels) netAt.set(whole([l[1], l[2]]).join(), l[0]);
    // (each wire's net, by what is on it)
    const J = joiner(), pts = [...netAt.keys()].map((k) => k.split(',').map(Number)); for (const w of segs) J.join([w[0], w[1]], [w[2], w[3]]); for (const p of [...pts, ...segs.flatMap((w) => [[w[0], w[1]], [w[2], w[3]]])]) for (const w of segs) if (onSeg(w, p)) J.join(p, [w[0], w[1]]);
    const wireNet = new Map(); for (const p of pts) wireNet.set(J.of(p), netAt.get(p.join())); const ofWire = (w) => wireNet.get(J.of([w[0], w[1]]));
    const cut = (n) => bold === 1 && shy.has(n), lines_ = segs.filter((w) => !cut(ofWire(w))); lines_.forEach(add);
    const boxes = [], busy = new Set();
    for (const p of placed) {
      let f = p.pins?.some(Boolean) ? fit(p) : { x: Math.round(p.beside[0][0]) + (p.beside[1] % 6) * 9, y: Math.round(p.beside[0][1]) + 6 + Math.floor(p.beside[1] / 6) * 8, rot: 0, flip: false };
      const c = part(p.type, f.x, f.y, f.rot, f.flip, p.props); c.name = p.ref.slice(0, 40);
      // (nothing lies on another part)
      const hit = () => { const b = worldBox(c); return !(f.off < 0.2) && boxes.some((q) => b[0] < q[2] - 0.2 && b[2] > q[0] + 0.2 && b[1] < q[3] - 0.2 && b[3] > q[1] + 0.2) || termPos(c).some((t) => busy.has(t.join())); };
      if (hit()) { const { x, y } = c; out: for (let r = 1; r < 60; r++) for (const [a, b] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, r], [r, -r], [-r, -r]]) { c.x = x + a; c.y = y + b; if (!hit()) break out; } }
      boxes.push(worldBox(c)); termPos(c).forEach((t) => busy.add(t.join())); d.components.push(c); made.push([p, c]);
    }
    const allNets = new Map(); for (const [p, c] of made) termPos(c).forEach((t, k) => allNets.set(t.join(), p.nets[k] ?? `·${p.ref}.${k}`));
    const mine = [...lines_.map((w) => [w, ofWire(w)])];
    const clear = (path, n, from) => path.every(([a, b, x, y]) => {
      for (const [w, m] of mine) if (m !== n && (onSeg(w, [a, b]) || onSeg(w, [x, y]) || onSeg([a, b, x, y], [w[0], w[1]]) || onSeg([a, b, x, y], [w[2], w[3]]))) return false;
      for (const [q, m] of allNets) if (m !== n && onSeg([a, b, x, y], q.split(',').map(Number))) return false;
      for (const [q, m] of netAt) if (m !== n && onSeg([a, b, x, y], q.split(',').map(Number))) return false;
      return from || true;
    });
    // Every end to where the file has it.
    for (const [p, c] of made) termPos(c).forEach((t, k) => {
      const n = p.nets[k], q = p.pins?.[k] && whole(p.pins[k]);
      if (!n) return;
      const label = () => { const dir = dirAt(c, k); nameAt(d, n, t[0], t[1], dir, res.rails); };
      const used = res.parts.reduce((s, x) => s + x.nets.filter((m) => m === n).length, 0);
      if (used < 2 && !res.labels.some((l) => l[0] === n) && n !== GND) return;                         // (nothing else is on it)
      if (bold === 2 || cut(n) || !q) { label(); return; }
      if (q[0] === t[0] && q[1] === t[1]) return;
      const paths = q[0] === t[0] || q[1] === t[1] ? [[[...t, ...q]]] : [[[t[0], t[1], q[0], t[1]], [q[0], t[1], q[0], q[1]]], [[t[0], t[1], t[0], q[1]], [t[0], q[1], q[0], q[1]]]];
      const way = paths.find((w) => clear(w, n)) ;
      if (way && Math.abs(q[0] - t[0]) + Math.abs(q[1] - t[1]) < 24) for (const w of way) { add(w); mine.push([w, n]); } else { label(); if (!cut(n) && (allNets.get(q.join()) ?? n) === n && !res.labels.some((l) => l[1] === q[0] && l[2] === q[1])) nameAt(d, n, q[0], q[1], (dirAt(c, k) + 2) & 3, res.rails); }
    });
    if (bold < 2) for (const [n, x, y, t] of res.labels) { if (cut(n)) continue; const [a, b] = whole([x, y]), there = allNets.get(`${a},${b}`); if (there !== undefined && there !== n) continue; nameAt(d, n, a, b, t ?? (n === GND ? 1 : freeSide(d, a, b)), res.rails); }
    // What has no place: in rows below, by labels.
    let box = [0, 0, 0, 0]; if (boxes.length || d.wires.length) box = [...boxes, ...d.wires.map((w) => [Math.min(w.x1, w.x2), Math.min(w.y1, w.y2), Math.max(w.x1, w.x2), Math.max(w.y1, w.y2)])].reduce((s, q) => [Math.min(s[0], q[0]), Math.min(s[1], q[1]), Math.max(s[2], q[2]), Math.max(s[3], q[3])]);
    let x = Math.round(box[0]), y = Math.round(box[3]) + 8, tall = 0; const wide = Math.max(60, box[2] - box[0], Math.sqrt(loose.length) * 22);
    for (const [n, v] of res.rails || []) loose.push({ ref: '', type: 'rail', props: props('rail', { v }), nets: [n] });
    for (const p of loose) {
      const c = part(p.type, 0, 0, 0, false, p.props); if (p.ref) c.name = p.ref.slice(0, 40);
      const b = worldBox(c), pad = p.type === 'rail' ? 3 : 7; c.x = Math.round(x - b[0] + pad); c.y = Math.round(y - b[1] + 3);
      d.components.push(c); made.push([p, c]); termPos(c).forEach((t, k) => { if (p.nets[k]) nameAt(d, p.nets[k], t[0], t[1], p.type === 'rail' ? 1 : dirAt(c, k), res.rails); });
      x += Math.ceil(b[2] - b[0]) + 2 * pad; tall = Math.max(tall, b[3] - b[1]); if (x - box[0] > wide) { x = Math.round(box[0]); y += Math.ceil(tall) + 8; tall = 0; }
    }
    return { d, made };
  }
  /** Which side of a place no wire leaves it on. */
  function freeSide(d, x, y) {
    const on = [false, false, false, false];
    for (const w of d.wires) { const P = [[w.x1, w.y1, w.x2, w.y2], [w.x2, w.y2, w.x1, w.y1]]; for (const [a, b, c, e] of P) if (a === x && b === y) { if (c > x) on[0] = true; if (e > y) on[1] = true; if (c < x) on[2] = true; if (e < y) on[3] = true; } if (onSeg(P[0], [x, y]) && !(w.x1 === x && w.y1 === y) && !(w.x2 === x && w.y2 === y)) { if (w.y1 === w.y2) on[0] = on[2] = true; else on[1] = on[3] = true; } }
    return [0, 3, 1, 2].find((k) => !on[k]) ?? 0;
  }
  /** A netlist's parts as a schematic of wires, as Nova's are (up to a few dozen), or null. */
  function arranged(res) {
    const all_ = [...res.parts, ...[...(res.rails || [])].map(([n, v]) => ({ ref: '', type: 'rail', props: props('rail', { v }), nets: [n] }))];
    if (all_.length > 40) return null;
    const circ = { components: [], wires: [], pictures: [], board: { kind: 'infinite' } }, nets = new Map(), made = [];
    for (const p of all_) { const c = part(p.type, 0, 0, 0, false, p.props); if (p.ref) c.name = p.ref.slice(0, 40); circ.components.push(c); made.push([p, c]); p.nets.forEach((n, k) => { if (n) { if (!nets.has(n)) nets.set(n, []); nets.get(n).push({ c, k }); } }); }
    for (const [n, l] of [...nets]) if (l.length < 2 && n !== GND) nets.delete(n);
    try { const r = arrange(circ, made.map((m) => m[1]), [...nets].map(([n, pins]) => ({ name: n, pins, at: [] }))); layOut(circ, r.added.filter((c) => circ.components.includes(c)), r.joins); } catch (e) { console.warn(e); return null; }
    return { d: { components: circ.components, wires: circ.wires, pictures: [] }, made };
  }
  /** A circuit from what was read: { components, wires, settings, scope…, title }, and how it was drawn. */
  function build(res) {
    let r = null, how = 'wires';
    if (res.parts.some((p) => p.pins?.some(Boolean))) {
      r = draw(res, 0, new Set()); let bad = differs(r.d, r.made);
      for (let i = 0, shy = new Set(); bad.size && i < 6; i++) { for (const n of bad) shy.add(n); r = draw(res, 1, shy); bad = differs(r.d, r.made); how = `labels for ${shy.size}`; }
      if (bad.size) { r = draw(res, 2); how = 'labels'; bad = differs(r.d, r.made); if (bad.size) how = `differs: ${[...bad].slice(0, 6).join(', ')}`; }
      for (const [t, x, y] of res.texts) if (String(t).trim()) r.d.components.push(part('text', Math.round(x), Math.round(y), 0, false, { text: String(t).slice(0, 2000), size: 1 }));
    } else {
      r = arranged(res); if (r && differs(r.d, r.made).size) r = null;
      if (!r) { r = draw(res, 2); how = 'labels'; const bad = differs(r.d, r.made); if (bad.size) how = `differs: ${[...bad].slice(0, 6).join(', ')}`; }
    }
    const d = r.d; d.title = res.title; d.how = how;
    if (res.tran > 0) { d.settings = { dt: +clamp(res.tran / 2000, 1e-11, 2e-5).toPrecision(2) }; setSimRate(d.settings, res.tran / 5); d.scope = { timeDiv: res.tran / 10, traces: [] }; }
    return d;
  }

  /** What a file is, by its name and what is in it: 'spice', 'asc', 'kicad', 'kinet', or null. */
  function kindOf(name, text) {
    const head = text.slice(0, 400);
    if (/^\s*\(\s*kicad_sch\b/.test(head)) return 'kicad'; if (/^\s*\(\s*export\b/.test(head)) return 'kinet';
    if (/^Version\s+[\d.]+/i.test(head) && /^SHEET\b/m.test(text)) return 'asc';
    if (/\.(cir|net|sp|spi|spice|ckt|cki|txt|lib|sub|mod)$/i.test(name) && isNetlist(text)) return 'spice';
    return null;
  }
  function read(kind, text, name, files) { return kind === 'asc' ? fromLtspice(text, name) : kind === 'kicad' ? fromKicad(text, name, files) : kind === 'kinet' ? fromKicadNet(text, name) : fromSpice(text, name); }
  const NAMES = /\.(cir|net|sp|spi|spice|ckt|cki|txt|asc|kicad_sch|sch|lib|mod|sub)$/i;
  /** Which of these files are circuits of other programs: { sets: [{ kind, name, text, files }], rest: the others }. A KiCad schematic's sheets go with the one they are in. */
  async function gather(files) {
    const sets = [], rest = [];
    for (const f of files) {
      const text = NAMES.test(f.name) && f.size < 5e7 ? await Spice.fileText(f) : '', kind = text && kindOf(f.name, text);
      if (/\.sch$/i.test(f.name) && /^EESchema/.test(text)) sets.push({ kind: 'old', name: f.name });
      else if (kind) sets.push({ kind, name: f.name, text }); else rest.push(f);
    }
    const sheets = sets.filter((s) => s.kind === 'kicad'), by = new Map(sheets.map((s) => [s.name.toLowerCase(), s.text])), inside = new Set();
    for (const s of sheets) for (const m of s.text.matchAll(/\(property\s+"Sheet ?file"\s+"([^"]+)"/g)) { const n = m[1].split(/[\\/]/).pop().toLowerCase(); if (n !== s.name.toLowerCase()) inside.add(n); }
    return { sets: sets.filter((s) => s.kind !== 'kicad' || !inside.has(s.name.toLowerCase())).map((s) => ({ ...s, files: by })), rest };
  }
  return { kindOf, read, build, gather, value, calc, differs };
})();

/* The app's side: a circuit from another program put on the board, and the window that tells what didn't come along. */
const ImportMixin = {
  /** fresh: as a circuit of its own (Open from…), else on this board: on an empty one as it is, else as a group. Gives whether anything came. */
  async importOther(set, at, fresh = false) {
    const name = set.name.replace(/\.[^.]+$/, '');
    if (set.kind === 'old') { this.toast(`“${set.name}” is from KiCad 5 or older: save it in a newer KiCad, then import that`, null, null, 9000); return false; }
    this.toast(`Reading “${set.name}”…`, null, null, 60000); await new Promise((r) => setTimeout(r, 30));
    const res = Import.read(set.kind, set.text, name, set.files);
    if (!res.parts.length) { this.toast(`Nothing in “${set.name}” could be brought over`); if (res.out.length) { this.hideToast(); this.showImported(res, set.name); } return false; }
    const d = Import.build(res), title = String(res.title || name).slice(0, 80), empty = !this.circuit.components.length && !this.circuit.wires.length && !this.circuit.pictures.length;
    d.title = title;
    if (fresh) { Live.stop(); this.setCircuit({ components: d.components, wires: d.wires, pictures: [], settings: d.settings }, { history: 'step', doc: { title, ref: null, fileHandle: null, saveTarget: 'gallery' } }); this.editor.fit(); }
    else if (empty) { this.insertPieces(d, 0, 0); if (d.settings && this.circuit === this.root) { Object.assign(this.root.settings, d.settings); this.updateSpeedTitle(); } if (!this.title) { this.title = title; this.showTitle(); } this.editor.sel = new Set(); this.selectionChanged(); this.editor.fit(); this.autosave(); }
    else {
      // (beside what is there, not on it: wires that touch would join)
      const a = this.boxOfPieces(this.circuit), b = this.boxOfPieces(d);
      this.importCircuit(d, at || [Math.ceil(a[2] + 8 + (b[2] - b[0]) / 2), Math.round((a[1] + a[3]) / 2)]);
      if (!at) this.editor.fit();
    }
    if (res.out.length || res.notes.length) { this.hideToast(); this.showImported(res, set.name); }
    else this.toast(`${res.parts.length} parts brought over from “${set.name}”`, 'Undo', () => this.undo(), 6000);
    return true;
  },
  showImported(res, file) {
    $('#im-sum').textContent = res.out.length ? `${res.parts.length} parts were brought over from “${file}”, ${res.out.length} were left out.` : `${res.parts.length} parts were brought over from “${file}”.`;
    // (those left out for the same reason, together)
    const why = new Map(); for (const [n, w] of res.out) { if (!why.has(w)) why.set(w, []); why.get(w).push(n); }
    const fill = (id, rows) => { const h = $(id); h.innerHTML = ''; h.hidden = $(id + '-h').hidden = !rows.length; for (const [a, b] of rows) { const r = document.createElement('div'); r.className = 'row im-row'; if (b) { const s = document.createElement('b'); s.dataset.l10n = 'off'; s.textContent = b; r.append(s); } const p = document.createElement('small'); p.textContent = a; r.append(p); h.append(r); } };
    fill('#im-out', [...why].map(([w, n]) => [w, n.join(', ')])); fill('#im-notes', res.notes.map((n) => [n]));
    this.openSheet('#imported');
  },
};
