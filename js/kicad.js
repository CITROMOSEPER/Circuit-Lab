'use strict';
// The circuit as a KiCad schematic (.kicad_sch, KiCad 7 and newer). A grid step here is KiCad's own (0.1
// inch), so everything keeps its place. Each part takes its drawing along as a symbol inside the file, with
// its pins where they are here; wires, junctions, net labels, grounds, rails and texts become KiCad's own.
// Hierarchical sheets are files of their own in KiCad: then it is all of them, in a .zip.

const KiCad = (() => {
  const MM = 2.54;
  const f = (v) => { const r = Math.round(v * 1e4) / 1e4; return Object.is(r, -0) ? '0' : String(r); };
  const q = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\n')}"`;
  const over = (s) => String(s).replace(/(.)[\u0304\u0305]/g, '~{$1}');          // (a letter with a bar over it)
  const uuid = () => {
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    return [...b].map((x, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + x.toString(16).padStart(2, '0')).join('');
  };
  const font = (mm, more = '') => `(effects (font (size ${f(mm)} ${f(mm)}))${more})`;
  const PAPERS = [['A4', 297, 210], ['A3', 420, 297], ['A2', 594, 420], ['A1', 841, 594], ['A0', 1189, 841]];
  const SHAPE = { input: 'input', output: 'output', bidirectional: 'bidirectional', 'tri-state': 'tri_state', passive: 'passive' };

  /* ---------- a part's symbol, from its own drawing ---------- */

  const INK = '#000000', PAPER = '#ffffff';
  /** What a part draws, unturned, as KiCad's lines, shapes and texts (y up, in mm). */
  function drawing(c) {
    const v = new IO.VectorCtx(), colors = { fg: INK, bg: PAPER, muted: INK, accent: INK, wire: INK };
    const g = Editor.prototype.makeG.call({ colors, print: true, app: { settings: {}, sim: { V: () => 0 } }, vcol: () => INK }, v);
    v.setTransform(MM, 0, 0, MM, 0, 0);
    g.c = { ...c, rot: 0, flip: false }; g.tc = g.grad = () => INK;
    TYPES[c.type].draw(g, { ...c, rot: 0, flip: false }, null, null);
    const lines = (d) => {                                    // a path's pieces, its curves in short straight ones
      const out = []; let cur = null, at = [0, 0], start = [0, 0];
      for (const [op, ...a] of d) {
        if (op === 'M') { cur = [[a[0], a[1]]]; out.push(cur); at = start = [a[0], a[1]]; }
        else if (op === 'L') { cur.push([a[0], a[1]]); at = [a[0], a[1]]; }
        else if (op === 'C') {
          const [x0, y0] = at, [x1, y1, x2, y2, x3, y3] = a;
          for (let k = 1; k <= 6; k++) { const t = k / 6, u = 1 - t; cur.push([u ** 3 * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * x3, u ** 3 * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y3]); }
          at = [x3, y3];
        } else if (op === 'Z' && cur) { cur.push([...start]); at = start; }
      }
      return out.filter((p) => p.length > 1);
    };
    const shape = (pts, fill) => `(polyline (pts ${pts.map(([x, y]) => `(xy ${f(x)} ${f(-y)})`).join(' ')}) (stroke (width 0) (type default)) (fill (type ${fill})))`;
    const out = [];
    v.ops.forEach((o, i) => {
      if (o.t === 'text') {
        if (!o.text.trim()) return;
        const mm = o.size * 0.72, side = o.align === 'left' || o.align === 'start' ? ' (justify left)' : o.align === 'right' ? ' (justify right)' : '';
        out.push(`(text ${q(over(o.text))} (at ${f(o.x)} ${f(-o.y)} 0) ${font(mm, side)})`);
      } else if (o.t === 'stroke') {
        // a filled shape and its outline are one in KiCad
        const was = v.ops[i - 1], same = was && was.t === 'fill' && JSON.stringify(was.d) === JSON.stringify(o.d);
        const fill = !same ? 'none' : was.style === INK ? 'outline' : was.style === PAPER ? 'background' : 'none';
        for (const p of lines(o.d)) out.push(shape(p, fill));
      }
    });
    return out;
  }

  /* ---------- the schematic ---------- */

  /** A part as it is here, for reading the file back (js/import.js): its type and its values, but for long ones (programs, sounds). */
  const kept = (c) => JSON.stringify({ type: c.type, props: Object.fromEntries(Object.entries(c.props || {}).filter(([, v]) => JSON.stringify(v ?? null).length < 400)) });

  /** { files: [{ name, text }] }, the first the circuit itself. title: its name; showNames, values as the board has them. */
  function write(root, title) {
    const base = title.replace(/[^\w\- ]+/g, '_').trim() || 'circuit', files = [], rootId = uuid(), refs = new Set(), syms = new Map(), symNames = new Set();
    let page = 1, power = 0;

    /** The symbol of a part, one for all that look alike: { id, text }. */
    const symbolOf = (c) => {
      const d = TYPES[c.type], pw = c.type === 'ground' ? 'GND' : c.type === 'rail' ? railName(c) : null, terms = termsOf(c), gfx = drawing(c);
      const key = JSON.stringify([d.name, pw, terms, gfx]);
      let s = syms.get(key);
      if (s) return s;
      const nice = (pw || d.name).replace(/[^\w+\-.]+/g, '_');
      let n = nice, i = 2;
      while (symNames.has(n)) n = `${nice}_${i++}`;
      symNames.add(n);
      const pins = terms.map(([x, y], k) => `(pin ${pw ? 'power_in' : 'passive'} line (at ${f(x * MM)} ${f(-y * MM)} 0) (length 0) (name ${q(pw || over(termName(c, k) || '~'))} ${font(1.27)}) (number "${k + 1}" ${font(1.27)}))`);
      s = {
        id: `CircuitLab:${n}`,
        text: `(symbol "CircuitLab:${n}" ${pw ? '(power) ' : ''}(pin_numbers hide) (pin_names (offset 0) hide) (in_bom yes) (on_board yes)
      (property "Reference" ${q(pw ? '#PWR' : d.prefix || 'U')} (at 0 0 0) ${font(1.27, pw ? ' hide' : '')})
      (property "Value" ${q(pw || d.name)} (at 0 0 0) ${font(1.27)})
      (property "Footprint" "" (at 0 0 0) ${font(1.27, ' hide')})
      (property "Datasheet" "" (at 0 0 0) ${font(1.27, ' hide')})
      (symbol "${n}_0_1"\n        ${gfx.join('\n        ')})
      (symbol "${n}_1_1"\n        ${pins.join('\n        ')}))`,
      };
      syms.set(key, s);
      return s;
    };
    const railName = (c) => (c.props.v > 0 ? '+' : '') + fmtSI(+c.props.v, 'V', 3, false);
    /** A name no other part has (KiCad's names are the whole design's, and end in a number). */
    const refOf = (name) => {
      let r = String(name || 'U').replace(/\s+/g, '_');
      if (!/\d$/.test(r)) r += '1';
      if (refs.has(r)) { const stem = r.replace(/\d+$/, ''); let n = 1; while (refs.has(stem + n)) n++; r = stem + n; }
      refs.add(r);
      return r;
    };

    function sheet(circ, path, name) {
      const slot = files.length, mine = new Map();
      files.push(null);
      const net = buildNetlist({ components: circ.components, wires: circ.wires }), own = net.list.filter((p) => p.scope === '' && !p.internal);
      // In the middle of the smallest paper it fits, on the grid.
      let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
      const grow = (a, b, c, d) => { x1 = Math.min(x1, a); y1 = Math.min(y1, b); x2 = Math.max(x2, c); y2 = Math.max(y2, d); };
      for (const c of circ.components) grow(...worldBox(c));
      for (const w of circ.wires) grow(Math.min(w.x1, w.x2), Math.min(w.y1, w.y2), Math.max(w.x1, w.x2), Math.max(w.y1, w.y2));
      if (!Number.isFinite(x1)) x1 = y1 = x2 = y2 = 0;
      const W = (x2 - x1 + 8) * MM, H = (y2 - y1 + 8) * MM, paper = PAPERS.find(([, w, h]) => w >= W && h >= H + 30);
      const [pn, pw, ph] = paper || ['User', Math.ceil(W + 40), Math.ceil(H + 60)];
      const ox = Math.round(pw / MM / 2 - (x1 + x2) / 2), oy = Math.round((ph - 20) / MM / 2 - (y1 + y2) / 2);
      const at = (x, y) => `${f((x + ox) * MM)} ${f((y + oy) * MM)}`;
      const out = [];

      for (const e of net.edges) if (e.a !== e.b) out.push(`(wire (pts (xy ${at(e.a.x, e.a.y)}) (xy ${at(e.b.x, e.b.y)})) (stroke (width 0) (type default)) (uuid ${uuid()}))`);
      for (const p of own) if (p.deg >= 3 && net.adj[p.i].length) out.push(`(junction (at ${at(p.x, p.y)}) (diameter 0) (color 0 0 0 0) (uuid ${uuid()}))`);

      const spots = placeLabels(circ.components, circ.wires, { size: 0.55, names: true });
      // A board's GND is the circuit's ground here without a wire (js/mcu.js); KiCad has to be told: a ground on it.
      const earths = circ.components.filter((c) => TYPES[c.type]?.earth).map((c) => { const k = TYPES[c.type].earth[0], [x, y] = termPos(c)[k], out = xf(c, termsOf(c)[k][0] + Math.sign(termsOf(c)[k][0]), termsOf(c)[k][1]); return { id: c.id + '_gnd', type: 'ground', x, y, rot: out[0] < x ? 1 : out[0] > x ? 3 : out[1] < y ? 2 : 0, flip: false, props: {} }; });
      for (const c of [...circ.components, ...earths]) {
        const d = TYPES[c.type];
        if (!d) continue;
        if (c.type === 'text') {
          const L = textLayout(c), just = [c.props.halign === 'right' ? 'right' : c.props.halign === 'center' ? '' : 'left', { middle: '', bottom: 'bottom' }[c.props.valign] ?? 'top'].filter(Boolean).join(' ');
          out.push(`(text ${q(c.props.text)} (at ${at(c.x, c.y + (just.includes('top') ? -0.5 * L.size : 0))} ${c.rot & 1 ? 90 : 0}) ${font(1.8 * L.size, just ? ` (justify ${just})` : '')} (uuid ${uuid()}))`);
          continue;
        }
        if (c.type === 'netlabel' || c.type === 'sheetpin') {
          const [bx, by] = xf(c, 1, 0), dx = bx - c.x, dy = by - c.y, a = dx > 0 ? 0 : dx < 0 ? 180 : dy < 0 ? 90 : 270, just = ` (justify ${a === 180 || a === 270 ? 'right' : 'left'}`;
          if (c.type === 'netlabel') out.push(`(label ${q(over(c.props.name))} (at ${at(c.x, c.y)} ${a}) ${font(1.27, just + ' bottom)')} (uuid ${uuid()}))`);
          else out.push(`(hierarchical_label ${q(over(c.props.name))} (shape ${SHAPE[c.props.kind] || 'passive'}) (at ${at(c.x, c.y)} ${a}) ${font(1.27, just + ')')} (uuid ${uuid()}))`);
          continue;
        }
        if (d.hasSheet) {
          const s = sheetOf(c), id = uuid(), file = `${base}-${refOf(c.name || 'SH')}.kicad_sch`, title2 = String(c.props.title || 'Sheet');
          // (a block can lie turned: its rectangle as it lies, its pins at the ends of their leads joined to it by wires)
          const a = xf(c, 0, 0), b = xf(c, s.w, s.h), X = Math.min(a[0], b[0]), Y = Math.min(a[1], b[1]), w = Math.abs(a[0] - b[0]), h = Math.abs(a[1] - b[1]);
          const pins = s.pins.map((p) => {
            const e = xf(c, ...pinEdge(s, p)), t = xf(c, ...pinTerm(s, p)), ang = t[0] < e[0] ? 180 : t[0] > e[0] ? 0 : t[1] < e[1] ? 90 : 270;
            out.push(`(wire (pts (xy ${at(...t)}) (xy ${at(...e)})) (stroke (width 0) (type default)) (uuid ${uuid()}))`);
            return `(pin ${q(over(p.name))} ${SHAPE[p.kind] || 'passive'} (at ${at(...e)} ${ang}) ${font(1.27, ` (justify ${ang === 180 || ang === 270 ? 'left' : 'right'})`)} (uuid ${uuid()}))`;
          });
          const pg = ++page;
          out.push(`(sheet (at ${at(X, Y)}) (size ${f(w * MM)} ${f(h * MM)}) (stroke (width 0) (type solid)) (fill (color 0 0 0 0)) (uuid ${id})
    (property "Sheetname" ${q(title2 + ' ' + (c.name || ''))} (at ${at(X, Y - 0.3)} 0) ${font(1.27, ' (justify left bottom)')})
    (property "Sheetfile" ${q(file)} (at ${at(X, Y + h + 0.3)} 0) ${font(1.27, ' (justify left top) hide')})
    ${pins.join('\n    ')}
    (instances (project ${q(base)} (path "${path}" (page "${pg}")))))`);
          sheet(s, `${path}/${id}`, file);
          continue;
        }
        const sym = symbolOf(c), pwr = c.type === 'ground' || c.type === 'rail', ref = pwr ? `#PWR${String(++power).padStart(2, '0')}` : refOf(c.name || (d.prefix || 'X') + '1');
        mine.set(sym.id, sym.text);
        // KiCad turns the other way round, and mirrors after turning where here it is before.
        const turn = ((c.flip ? 90 : 270) * (c.rot & 3)) % 360, fa = c.rot & 1 ? 90 : 0, b = worldBox(c), mid = (b[0] + b[2]) / 2, sp = spots.get(c.id);
        let val = pwr ? (c.type === 'ground' ? 'GND' : railName(c)) : d.liveLabel ? '' : d.label?.(c) || '';
        const shown = !!val; val ||= d.name;
        const [p1, p2] = sp ? sp.middles() : [[mid, b[1] - 1.1], [mid, b[1] - 0.4]];
        const pos = pwr ? (c.type === 'ground' ? [c.x, c.y + 2.4] : [mid, b[1] - 0.5]) : p2;
        out.push(`(symbol (lib_id ${q(sym.id)}) (at ${at(c.x, c.y)} ${turn})${c.flip ? ' (mirror y)' : ''} (unit 1) (in_bom yes) (on_board yes) (dnp no) (uuid ${uuid()})
    (property "Reference" ${q(ref)} (at ${at(...p1)} ${fa}) ${font(1.27, pwr ? ' hide' : '')})
    (property "Value" ${q(val)} (at ${at(...pos)} ${fa}) ${font(1.27, shown || pwr ? '' : ' hide')})
    (property "Footprint" "" (at ${at(c.x, c.y)} 0) ${font(1.27, ' hide')})
    (property "Datasheet" "" (at ${at(c.x, c.y)} 0) ${font(1.27, ' hide')})${pwr ? '' : `
    (property "CircuitLab" ${q(kept(c))} (at ${at(c.x, c.y)} 0) ${font(1.27, ' hide')})`}
    ${termsOf(c).map((_, k) => `(pin "${k + 1}" (uuid ${uuid()}))`).join(' ')}
    (instances (project ${q(base)} (path "${path}" (reference ${q(ref)}) (unit 1)))))`);
      }
      files[slot] = {
        name,
        text: `(kicad_sch (version 20230121) (generator circuitlab)
  (uuid ${slot ? uuid() : rootId})
  (paper ${q(pn)}${pn === 'User' ? ` ${pw} ${ph}` : ''})
  (title_block (title ${q(title)}))
  (lib_symbols
    ${[...mine.values()].join('\n    ')})
  ${out.join('\n  ')}
  ${slot ? '' : '(sheet_instances (path "/" (page "1")))'})\n`,
      };
    }
    sheet(root, '/' + rootId, base + '.kicad_sch');
    return { files };
  }

  /** Files as one .zip (stored as they are). */
  function zip(files) {
    const te = new TextEncoder(), parts = [], dir = [];
    let at = 0;
    const rec = (n, fields) => { const b = new Uint8Array(n), v = new DataView(b.buffer); let o = 0; for (const [size, x] of fields) { if (size === 4) v.setUint32(o, x, true); else v.setUint16(o, x, true); o += size; } return b; };
    for (const { name, text } of files) {
      const nm = te.encode(name), data = te.encode(text), crc = IO.crc32(data);
      const same = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x21], [4, crc], [4, data.length], [4, data.length], [2, nm.length], [2, 0]];
      parts.push(rec(30, [[4, 0x04034b50], ...same]), nm, data);
      dir.push(rec(46, [[4, 0x02014b50], [2, 20], ...same, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]]), nm);
      at += 30 + nm.length + data.length;
    }
    const size = dir.reduce((s, p) => s + p.length, 0);
    return new Blob([...parts, ...dir, rec(22, [[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, at], [2, 0]])], { type: 'application/zip' });
  }

  return { write, zip };
})();
