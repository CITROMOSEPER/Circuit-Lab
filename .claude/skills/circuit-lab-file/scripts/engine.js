'use strict';
/* Runs inside Circuit Lab itself (opened by make.py in a browser nobody sees): makes a circuit file from a recipe with the
   app's own code, tries it out, and gives back the file, pictures of it and what was found. The recipe is described in
   ../SKILL.md. */
(() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const errors = [], warnings = [];
  const bad = (s) => { if (!errors.includes(s)) errors.push(s); }, warn = (s) => { if (!warnings.includes(s)) warnings.push(s); };
  const list = (x) => (x === undefined || x === null ? [] : Array.isArray(x) ? x : [x]);
  const fileOf = async (f) => new File([await (await fetch(f.data)).blob()], f.name, { type: (f.data.match(/^data:([^;,]*)/) || [])[1] || '' });
  const refOf = (circ, ref) => circ.components.find((c) => c.name === ref);

  /* ---------- parts and nets, drawn as a schematic ---------- */

  /** Everything on a board (a circuit, a sheet's inside, an FPGA's logic) from its recipe. */
  function build(circ, r, where) {
    const at = where ? where + ': ' : '', made = new Map(), added = [];
    const name = (ref, c) => { if (circ.components.some((q) => q !== c && q.name === ref)) bad(`${at}two parts are called ${ref}`); c.name = String(ref).slice(0, 40); };
    const put = (type, x, y, rot, flip, props) => ({ id: uid(), type, x, y, rot, flip, props });

    // Parts with a place of their own, and wires drawn by hand.
    for (const p of list(r.place)) {
      const t = p.type === 'sheet' ? 'subsheet' : typeByName(p.type);
      if (!t) { bad(`${at}there is no part type “${p.type}”`); continue; }
      const c = put(t, Math.round(p.at?.[0] ?? 0), Math.round(p.at?.[1] ?? 0), ((p.rot || 0) >= 90 ? Math.round(p.rot / 90) : p.rot || 0) & 3, !!p.flip, defaultProps(t));
      for (const [k, v] of Object.entries(p.props || {})) { const d = propByName(t, k), x = d && propValue(d, v); if (!d || x === undefined) bad(`${at}${p.ref || t}: “${k} = ${v}” makes no sense (its values: ${TYPES[t].props.filter((q) => !q.hidden).map((q) => q.key).join(' ')})`); else c.props[d.key] = x; }
      if (t === 'subsheet') sheet(c, p.ref, r, at);
      circ.components.push(c); if (TYPES[t].prefix) name(p.ref || nextIn(circ, t), c);
    }
    for (const w of list(r.wires)) {
      const q = (Array.isArray(w) ? w : String(w).trim().split(/\s+/).map((s) => s.split(',').map(Number)));
      if (q.length < 2 || q.some((p) => !Array.isArray(p) || p.length !== 2 || p.some((n) => !Number.isFinite(n)))) { bad(`${at}“${JSON.stringify(w)}” is no wire: write its points, "0,0 4,0 4,2"`); continue; }
      for (let i = 1; i < q.length; i++) circ.wires.push({ id: uid(), x1: q[i - 1][0], y1: q[i - 1][1], x2: q[i][0], y2: q[i][1] });
    }

    // Parts by what they are joined to. Blocks with a sheet inside are read here, the rest by the app (js/autobuild.js).
    const lines = [], blocks = [];
    for (const l of typeof r.parts === 'string' ? r.parts.split(/\r?\n/) : list(r.parts)) {
      const w = typeof l === 'string' ? l.trim().split(/\s+/) : [];
      if (/^(sheet|subsheet)$/i.test(w[1] || '')) blocks.push({ ref: w[0], sets: w.slice(2).map((s) => s.match(/^(.+?)=(.*)$/)?.slice(1)) }); else if (l) lines.push(l);
    }
    const plan = readBuild(lines), nets = new Map(), comps = [];
    plan.problems.forEach((p) => bad(at + p));
    const join = (n, c, k) => { if (n) { if (!nets.has(n)) nets.set(n, []); nets.get(n).push({ c, k }); } };
    for (const b of blocks) {
      const c = put('subsheet', 0, 0, 0, false, defaultProps('subsheet'));
      if (!sheet(c, b.ref, r, at)) continue;
      name(b.ref, c); circ.components.push(c); comps.push(c); made.set(b.ref, c);
      for (const s of b.sets) {
        if (!s) { bad(`${at}${b.ref}: write each pin as pin=net`); continue; }
        const k = c.sheet.pins.findIndex((p) => p.name === s[0]);
        if (k < 0) bad(`${at}${b.ref} has no pin “${s[0]}” (its pins: ${c.sheet.pins.map((p) => p.name).join(' ')})`); else join(netName(s[1]), c, k);
      }
    }
    for (const p of plan.parts) {
      const c = put(p.type, 0, 0, 0, false, { ...p.props });
      circ.components.push(c); comps.push(c); made.set(p.ref, c);
      if (TYPES[p.type].prefix) name(p.ref, c);
      p.nets.forEach((n, k) => join(n, c, k));
    }
    // Nets that are on the board already: a pin of a part that is there ("R1.2"), or a net label.
    const fresh = new Set(comps), old = buildNetlist({ components: circ.components.filter((c) => !fresh.has(c)), wires: circ.wires }), places = new Map();
    const nodeAt = (x, y) => { const n = old.points.get(x + ',' + y); return n ? [[x, y], ...[...old.points].filter(([, q]) => q.node === n.node && q !== n).map(([k]) => k.split(',').map(Number))] : [[x, y]]; };
    for (const n of nets.keys()) {
      const m = n.match(/^(.+)\.([^.]+)$/), c = m && !made.has(m[1]) && refOf(circ, m[1]);
      if (c) { const k = pinIndex(c, m[2]); if (k < 0) bad(`${at}${m[1]} has no pin “${m[2]}” (its pins: ${pinNames(c).join(' ')})`); else places.set(n, nodeAt(...termPos(c)[k])); }
      else if (m && !made.has(m[1]) && !/^\d/.test(n)) bad(`${at}there is no part ${m[1]} to join (${n})`);
      else { const l = circ.components.find((q) => !fresh.has(q) && q.type === 'netlabel' && q.props.name === n); if (l) places.set(n, nodeAt(l.x, l.y)); }
    }
    const checks = where !== 'logic' ? checkBuild(plan.parts, (n) => places.has(n) || (r.pins || []).includes(n) || (nets.get(n) || []).length > 1) : [];
    checks.forEach((p) => bad(at + p));
    const joins = [];
    if (comps.length) {
      const wanted = [...nets].filter(([n]) => !(r.pins || []).includes(n) || nets.get(n).length > 1);
      const d = arrange(circ, comps, wanted.map(([n, pins]) => ({ name: /\./.test(n) ? 'N' + n.replace(/\W+/g, '_') : n, pins, at: places.get(n) || [] })));
      added.push(...comps, ...d.added); joins.push(...d.joins);
    }
    // A sheet's pins: at its edges, beside what they go to.
    const ports = circ.components.filter((c) => c.type === 'sheetpin');
    if (ports.length && comps.length) {
      const bs = added.map((c) => worldBox(c)), L = Math.floor(Math.min(...bs.map((b) => b[0]))) - 4, R = Math.ceil(Math.max(...bs.map((b) => b[2]))) + 4, taken = { l: new Set(), r: new Set() };
      for (const c of ports) {
        const pin = r.block.pins.find((p) => p.id === c.props.pin), side = pin.side === 'r' || pin.side === 'b' ? 'r' : 'l', to = nets.get(pin.name) || [];
        const pos = to.map(({ c: q, k }) => termPos(q)[k]).sort((a, b) => (side === 'l' ? a[0] - b[0] : b[0] - a[0]))[0];
        let y = pos ? pos[1] : 0; while ([...taken[side]].some((v) => Math.abs(v - y) < 2)) y++;
        taken[side].add(y); c.x = side === 'l' ? L : R; c.y = y; c.rot = side === 'l' ? 2 : 0;
        if (!to.length) { warn(`${at}nothing inside is joined to its pin ${pin.name}`); continue; }
        const near = to.reduce((a, b) => { const d = ({ c: q, k }) => { const p = termPos(q)[k]; return Math.abs(p[0] - c.x) + Math.abs(p[1] - c.y); }; return d(b) < d(a) ? b : a; });
        joins.push([{ c, k: 0 }, near]);
      }
      added.push(...ports);
    }
    if (added.length) layOut(circ, added.filter((c) => circ.components.includes(c)), joins).forEach((p) => warn(at + p));
    // Is everything joined as it was asked to be, and nothing else?
    const now = buildNetlist({ components: circ.components, wires: circ.wires }), by = new Map(), pin = ({ c, k }) => `${c.name || c.type}.${pinNames(c)[k]}`;
    const node = (c, k) => { const [x, y] = termPos(c)[k], q = now.points.get(x + ',' + y); return !q || q.lone ? `alone ${c.id} ${k}` : q.g ? 'g' + q.g.join() : 'n' + q.node; };
    for (const [n, pins] of nets) { const ks = new Map(); for (const p of pins) { const q = node(p.c, p.k); if (!ks.has(q)) ks.set(q, p); } if (ks.size > 1) bad(`${at}net ${n} is drawn in pieces: ${[...ks.values()].map(pin).join(' and ')} aren’t joined. Place those parts yourself ("place"), or join them by net labels`); for (const q of ks.keys()) { if (by.has(q) && by.get(q) !== n && !places.has(n)) bad(`${at}nets ${by.get(q)} and ${n} got joined in the drawing. Place those parts yourself ("place")`); by.set(q, n); } }
    for (const c of comps) termPos(c).forEach((_, k) => { const q = node(c, k); const twin = (TYPES[c.type].joins?.(c) || []).filter((j) => j.includes(k)).flat(); if (by.has(q) && !nets.get(by.get(q)).some((p) => p.c === c && (p.k === k || twin.includes(p.k))) && !(q === 'n0' && /^GND$/.test(pinNames(c)[k]))) bad(`${at}${pin({ c, k })} got joined to net ${by.get(q)} in the drawing`); });
    return { made, nets };
  }
  const nextIn = (circ, t) => { const pre = TYPES[t].prefix, used = new Set(circ.components.map((c) => c.name)); let n = 1; while (used.has(pre + n)) n++; return pre + n; };
  /** The inside of a block, from the recipe's "sheets". */
  function sheet(c, ref, r, at) {
    const d = r.sheets?.[ref] || (r.up || []).map((s) => s[ref]).find(Boolean);
    if (!d) { bad(`${at}${ref} is a sheet, but "sheets" has no “${ref}”`); return false; }
    const from = typeof d === 'string' ? (r.sheets?.[d] || (r.up || []).map((s) => s[d]).find(Boolean)) : d;
    const pins = list(from.pins).map((p) => (typeof p === 'string' ? (([name, kind = 'passive', side]) => ({ name, kind, side }))(p.trim().split(/\s+/)) : p));
    const s = { w: 8, h: 6, pins: [], board: { kind: 'infinite' }, components: [], wires: [], pictures: [] }, n = { l: 0, r: 0, t: 0, b: 0 };
    for (const p of pins) { const side = String(p.side || (p.kind === 'output' ? 'r' : 'l'))[0]; s.pins.push({ id: 'p' + uid(), name: p.name, kind: PIN_KINDS.includes(p.kind) ? p.kind : 'passive', side, pos: (n[side] += 2) }); }
    s.h = Math.max(4, n.l + 2, n.r + 2); s.w = Math.max(6, n.t + 2, n.b + 2);
    c.props.title = String(from.title || ref); c.sheet = s; syncSheetPorts(s);
    build(s, { ...from, block: s, pins: pins.map((p) => p.name), up: [r.sheets, ...(r.up || [])].filter(Boolean) }, c.props.title);
    return true;
  }

  /* ---------- programs ---------- */

  /** Blocks written short ([["ard_loop"], ["ard_wait", { "S": 1 }]]) → Blockly's own form. */
  function blocksFrom(stacks, ref) {
    const ws = new Blockly.Workspace(), vars = new Map(), at = ref + ', blocks: ';
    const variable = (n, type = '') => { const k = type + ':' + n; if (!vars.has(k)) vars.set(k, { name: String(n), id: 'v' + vars.size + '_' + String(n).replace(/\W/g, ''), ...(type ? { type } : {}) }); return vars.get(k); };
    const lit = (v) => (typeof v === 'number' ? { type: 'math_number', fields: { NUM: v } } : typeof v === 'boolean' ? { type: 'logic_boolean', fields: { BOOL: v ? 'TRUE' : 'FALSE' } } : { type: 'ard_text', fields: { TEXT: String(v) } });
    const one = (b) => {
      const [type, args = {}] = typeof b === 'string' ? [b] : b, out = { type };
      if (typeof type !== 'string' || !Blockly.Blocks[type]) { bad(`${at}there is no block “${typeof type === 'string' ? type : JSON.stringify(type)}”`); return null; }
      const a = { ...args }, has = (re) => Object.keys(a).filter((k) => re.test(k)).map((k) => +k.replace(/\D/g, ''));
      if (type === 'controls_if') { const n = Math.max(0, ...has(/^(IF|DO)\d+$/)); if (n || 'ELSE' in a) out.extraState = { ...(n ? { elseIfCount: n } : {}), ...('ELSE' in a ? { hasElse: true } : {}) }; }
      if (type === 'text_join') { if (a.items) { a.items.forEach((v, i) => { a['ADD' + i] = v; }); delete a.items; } out.extraState = { itemCount: Math.max(-1, ...has(/^ADD\d+$/)) + 1 }; }
      if (/^procedures_def/.test(type)) { const ps = a.params || []; delete a.params; out.extraState = { ...(ps.length ? { params: ps.map((p) => ({ name: p, id: variable(p).id })) } : {}) }; }
      if (/^procedures_call/.test(type)) { const vs = a.args || [], ps = a.params || defs.get(a.NAME) || []; out.extraState = { name: a.NAME, ...(ps.length ? { params: ps } : {}) }; delete a.args; delete a.params; delete a.NAME; vs.forEach((v, i) => { a['ARG' + i] = v; }); }
      let probe; try { probe = Blockly.serialization.blocks.append({ type, ...(out.extraState ? { extraState: out.extraState } : {}) }, ws); } catch (e) { bad(`${at}${type}: ${e.message}`); return null; }
      for (const [k, v] of Object.entries(a)) {
        const field = probe.getField(k), input = probe.getInput(k);
        if (field) {
          const F = Blockly.FieldVariable;
          if (field instanceof F) { (out.fields ||= {})[k] = { id: variable(String(v).replace(/^\$/, ''), field.getDefaultType?.() === 'List' || field.defaultType === 'List' ? 'List' : '').id }; continue; }
          const opt = field.getOptions?.(false).map((o) => String(o[1]));
          if (opt && !opt.includes(String(v))) { bad(`${at}${type}: ${k} can be ${opt.join(', ')}, not “${v}”`); continue; }
          (out.fields ||= {})[k] = opt ? String(v) : v;
        } else if (input) {
          if (input.type === 3 || input.constructor.name === 'StatementInput' || input instanceof Blockly.inputs.StatementInput) { const s = stack(v); if (s) (out.inputs ||= {})[k] = { block: s }; }
          else if (Array.isArray(v)) { const q = one(v); if (q) (out.inputs ||= {})[k] = { block: q }; }
          else if (typeof v === 'string' && /^\$\w/.test(v)) (out.inputs ||= {})[k] = { block: { type: 'variables_get', fields: { VAR: { id: variable(v.slice(1)).id } } } };
          else (out.inputs ||= {})[k] = { shadow: lit(v) };
        } else bad(`${at}${type} has no “${k}” (it has: ${[...probe.inputList.flatMap((i) => [...i.fieldRow.map((f) => f.name), i.name])].filter(Boolean).join(' ')})`);
      }
      probe.dispose(); return out;
    };
    const stack = (bs) => { const all = list(bs).map(one).filter(Boolean); for (let i = all.length - 2; i >= 0; i--) all[i].next = { block: all[i + 1] }; return all[0] || null; };
    const defs = new Map(stacks.map((s) => s[0]).filter((b) => Array.isArray(b) && /^procedures_def/.test(b[0])).map((b) => [b[1]?.NAME, b[1]?.params || []]));
    const heads = stacks.map((s) => (Array.isArray(s[0]) ? s[0][0] : s[0])), top = [...stacks];
    if (!heads.includes('ard_setup')) top.unshift([['ard_setup']]);
    if (!heads.includes('ard_loop')) top.push([['ard_loop']]);
    let y = 30; const blocks = [];
    for (const s of top) { const b = stack(s); if (!b) continue; b.x = 30; b.y = y; if (b.type === 'ard_setup' || b.type === 'ard_loop') b.deletable = false; blocks.push(b); y += 90 + 60 * s.length; }
    ws.dispose();
    return JSON.stringify({ blocks: { languageVersion: 0, blocks }, ...(vars.size ? { variables: [...vars.values()] } : {}) });
  }

  async function program(ref, p, r) {
    const c = refOf(app.circuit, ref);
    if (c?.type === 'plc') {
      if (!p.ladder) { bad(`${ref}: a PLC's program is "ladder"`); return null; }
      c.props.prog = JSON.stringify(plcProgram(p.ladder)); const q = plcReady(c.props.prog); for (const e of q.errors) bad(`${ref}, at ${e.where}: ${e.msg}`);
      return { board: 'plc', rungs: q.d.rungs.length, states: q.d.steps.length };
    }
    if (!c || !['uno', 'nano', 'mega', 'pico', 'esp32', 'fpga'].includes(c.type)) { bad(`“programs” has ${ref}, but no Arduino, Pico, FPGA or PLC is called that`); return null; }
    const hdl = c.type === 'fpga', py = isPython(c), info = { board: c.type };
    for (const k of ['files', 'blocks', 'prog', 'progOf']) delete c.props[k];
    if (hdl) delete c.sheet;
    if (p.schematic) {
      if (!hdl) { bad(`${ref}: only an FPGA can be programmed with a schematic`); return null; }
      c.sheet = newFabric(); c.sheet.components = []; c.sheet.wires = [];
      const s = { sheets: r.sheets, ...p.schematic };
      build(c.sheet, s, 'logic');
      extras(c.sheet, s);
    } else if (p.blocks) {
      if (hdl) { bad(`${ref}: blocks are for the Arduinos and the Pico; an FPGA takes Verilog or a schematic`); return null; }
      await Blocks.load(Blocks.kindOf(c));
      c.props.blocks = Array.isArray(p.blocks) ? blocksFrom(p.blocks, ref) : JSON.stringify(p.blocks);
      c.props.files = [{ name: py ? 'main.py' : 'sketch.ino', text: '' }];
    } else if (p.files?.length) {
      const ok = codeFile(c);
      for (const f of p.files) if (!ok.test(f.name)) bad(`${ref}: “${f.name}” can't be one of its files (${hdl ? '.v .sv .vh .svh .pcf .hex .mem' : py ? '.py .txt .json .csv, the first of them main.py' : '.ino .h .hpp .cpp .c'}, plain names)`);
      c.props.files = p.files.map((f) => ({ name: f.name, text: f.text.replace(/\r\n?/g, '\n') }));
    } else { bad(`${ref}: a program is "files", "blocks"${hdl ? ' or "schematic"' : ''}`); return null; }
    if (errors.length) return info;
    app.openCode(c); await sleep(200);
    if (p.blocks) {
      for (let i = 0; i < 100 && (!Blocks.ws || Blocks.of !== c.id); i++) await sleep(100);
      await sleep(300); Blocks.ws.cleanUp(); Blocks.saved = null; Blocks.write(); await sleep(100);
      if (!Blocks.ws.getAllBlocks(false).length) bad(`${ref}: the blocks could not be read`);
      info.sketch = c.props.files[0].text;
    }
    if (p.compile !== false) {
      const before = Date.now(); await app.uploadCode();
      for (let i = 0; i < 1200 && app.code.busy; i++) await sleep(100);
      const notes = (app.code.notes || []).map((n) => (typeof n === 'string' ? n : n.msg)).filter(Boolean);
      const away = /couldn’t be loaded/.test([app.code.log, ...notes].join());
      info.compiled = !!c.props.prog; info.ms = Date.now() - before; info.log = [...(app.code.done || []), app.code.log, ...notes].filter(Boolean).join('\n');
      if (hdl && p.schematic) info.verilog = sketchOf(c)[0].text;
      if (away) { delete c.props.prog; warn(`${ref}: the compiler isn’t here, so its program hasn’t been compiled or checked: whoever opens the file presses Upload in the code window`); }
      else if (!info.compiled) bad(`${ref}: the program doesn’t compile:\n${info.log}`);
    }
    app.closeCode(); app.setRunning(false);
    return info;
  }

  /* ---------- texts and pictures ---------- */
  const around = (circ) => { const b = [Infinity, Infinity, -Infinity, -Infinity], g = (q) => { b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[2]); b[3] = Math.max(b[3], q[3]); }; circ.components.forEach((c) => g(worldBox(c))); circ.wires.forEach((w) => { g([w.x1, w.y1, w.x1, w.y1]); g([w.x2, w.y2, w.x2, w.y2]); }); circ.pictures.forEach((p) => g([p.x, p.y, p.x + p.w, p.y + p.h])); return Number.isFinite(b[0]) ? b : [0, 0, 0, 0]; };
  function extras(circ, r) {
    for (const t of list(r.texts)) {
      const q = typeof t === 'string' ? { text: t } : t, c = { id: uid(), type: 'text', x: 0, y: 0, rot: 0, flip: false, props: { ...defaultProps('text'), text: String(q.text), size: +q.size || 1, halign: q.align || 'left' } };
      const b = around(circ), n = worldBox(c), w = n[2] - n[0], h = n[3] - n[1];
      if (Array.isArray(q.at)) { c.x = Math.round(q.at[0]); c.y = Math.round(q.at[1]); }
      else { const s = q.at || 'above', x = s === 'left' ? b[0] - w - 2 : s === 'right' ? b[2] + 2 : b[0], y = s === 'below' ? b[3] + 1.5 : s === 'above' ? b[1] - h - 1.5 : b[1]; c.x = Math.round(x - n[0]); c.y = Math.round(y - n[1]); }
      circ.components.push(c);
    }
  }
  async function pictures(circ, r) {
    for (const p of list(r.images)) {
      let pic; try { pic = await IO.pictureFromFile(await fileOf(p.file)); } catch { bad(`the picture ${p.file.name} can’t be read`); continue; }
      const key = app.addImage(pic.src), w = +p.width || (p.height ? (p.height * pic.w) / pic.h : 24), h = +p.height || (w * pic.h) / pic.w, b = around(circ), at = p.at || 'right', g = +p.gap || 3;
      let [x, y] = Array.isArray(at) ? at : at === 'left' ? [b[0] - w - g, b[1]] : at === 'above' ? [b[0], b[1] - h - g] : at === 'below' ? [b[0], b[3] + g] : at === 'behind' ? [(b[0] + b[2] - w) / 2, (b[1] + b[3] - h) / 2] : [b[2] + g, b[1]];
      x = Math.round(x * 4) / 4; y = Math.round(y * 4) / 4;
      circ.pictures.push({ id: uid(), x, y, w: Math.round(w * 100) / 100, h: Math.round(h * 100) / 100, img: key, opacity: p.opacity ?? 1, locked: p.locked ?? at === 'behind' });
      if (p.caption) extras(circ, { texts: [{ text: p.caption, at: [x, y + h + 1], size: 0.9 }] });
    }
  }

  /* ---------- trying it ---------- */
  function trial(r, nets) {
    const s = app.sim, circ = app.circuit, run = Math.min(+r.run || 0.1, 60), out = { wanted: run }, w0 = performance.now(), limit = (r.patience || 25) * 1000;
    const termOf = (n) => { const m = String(n).match(/^(.+)\.([^.]+)$/), c = m && refOf(circ, m[1]); if (c) { const k = pinIndex(c, m[2]); return k < 0 ? null : [c, k]; } const e = nets.get(n)?.[0]; return e ? [e.c, e.k] : null; };
    const nodeOf = (n) => { const t = termOf(n); if (!t) return -1; const [x, y] = termPos(t[0])[t[1]], q = app.net.points.get(x + ',' + y); return q && !q.g ? q.node : -1; };
    const watch = (r.watch ? list(r.watch) : [...nets.keys()].filter((n) => !/^(GND)$/.test(n)).slice(0, 14)), W = watch.map((n) => ({ n, node: nodeOf(n), min: Infinity, max: -Infinity, sum: 0, ups: [], was: null }));
    const todo = list(r.steps).map((q) => ({ ...q })).sort((a, b) => a.at - b.at), events = [];
    const act = (q) => {
      for (const [ref, v] of Object.entries(q.set || {})) { const c = refOf(circ, ref); if (!c) { bad(`steps: there is no part ${ref}`); continue; } for (const [k, x] of Object.entries(v)) { const d = propByName(c.type, k), y = d && propValue(d, x); if (y === undefined) bad(`steps: ${ref} has no value ${k}`); else c.props[d.key] = y; } }
      for (const [list_, on] of [[q.press, true], [q.release, false]]) for (const ref of list(list_)) { const [a, b] = String(ref).split('.'), c = refOf(circ, a); if (!c) { bad(`steps: there is no part ${a}`); continue; } if (b) { const bit = 1 << +b.replace(/\D/g, ''); c._btn = on ? (c._btn || 0) | bit : (c._btn || 0) & ~bit; } else c._pressed = on; }
    };
    s.reset(); s.dt = circ.settings.dt; app.simActive = true;
    let n = 0, from = +r.settle || run * 0.25, clash = 0;
    while (s.t < run && !s.error && performance.now() - w0 < limit) {
      while (todo.length && todo[0].at <= s.t) { const q = todo.shift(); act(q); app.recompile(); W.forEach((x) => { x.node = nodeOf(x.n); }); }
      s.step(); n++;
      if (s.conflicts().length) clash++;
      if (s.t >= from) for (const x of W) { if (x.node < 0) continue; const v = s.V(x.node); if (v < x.min) x.min = v; if (v > x.max) x.max = v; x.sum += v; x.n_ = (x.n_ || 0) + 1; const mid = (x.min + x.max) / 2; if (x.was !== null && x.was <= mid && v > mid && x.max - x.min > 1e-3) x.ups.push(s.t); x.was = v; }
      for (const at of r.shots || []) if (!events.includes(at) && s.t >= at) { events.push(at); shots.push([`at ${at} s`, app.circuit]); shoot(`t${at}`); }
    }
    out.simulated = +s.t.toPrecision(4);
    if (s.t < run && !s.error) warn(`only ${fmtSI(s.t, 's')} of the ${fmtSI(run, 's')} asked for were simulated (it runs at ${fmtSI(s.t / (performance.now() - w0) * 1000, 's')} a second here)`);
    if (s.error) bad('the simulation stops: ' + s.error);
    if (clash > n * 0.2) bad('two logic outputs drive the same wire to different values');
    for (const id of s.overloaded()) { const c = circ.components.find((q) => q.id === id); bad(`${c?.name || id} takes more than it can: it would burn out (a missing series resistor, or it is across the supply?)`); }
    for (const e of app.net.widthErrors || []) bad(`wires of different widths are joined: ${app.errorText(e)}`);
    out.nets = Object.fromEntries(W.filter((x) => x.n_).map((x) => { const f = x.ups.length > 2 ? (x.ups.length - 1) / (x.ups.at(-1) - x.ups[0]) : 0, sw = x.max - x.min; return [x.n, sw < Math.max(2e-3, Math.abs(x.max) * 2e-3) ? fmtSI(x.sum / x.n_, 'V') : `${fmtSI(x.min, 'V')} to ${fmtSI(x.max, 'V')}, mean ${fmtSI(x.sum / x.n_, 'V')}${f ? `, about ${fmtSI(f, 'Hz')}` : ''}`]; }));
    out.parts = {};
    for (const c of circ.components) {
      const el = app.elOf(c), d = TYPES[c.type]; if (!el || d.annotation || !d.readout || (r.report ? !list(r.report).includes(c.name) : circ.components.length > 40 && !['Outputs', 'Modules', 'Sensors', 'Instruments', 'Microcontrollers'].includes(d.cat))) continue;
      try { const q = d.readout(el, s); if (q.length) out.parts[c.name || c.type] = q.slice(0, 6).map(([a, b]) => `${a} ${b}`).join(', '); } catch { /* none */ }
      if (el.st?.tx?.length) (out.serial ||= {})[c.name] = String.fromCharCode(...el.st.tx.slice(0, 3000));
      if (c.type === 'lcd' && el.st?.dd) { const [w] = c.props.size === '20 × 4' ? [20] : [16]; (out.lcd ||= {})[c.name] = [0, 0x40, ...(w === 20 ? [20, 0x54] : [])].map((a) => String.fromCharCode(...el.st.dd.slice(a, a + w)).replace(/[^\x20-\x7e]/g, '?')); }
    }
    return out;
  }

  /* ---------- pictures of it ---------- */
  const shots = [], images = {};
  function shoot(name, circ = app.circuit) {
    const save = app.circuit, b = (app.circuit = circ, around(circ)), pad = 1.5, w = b[2] - b[0] + 2 * pad + 4, h = b[3] - b[1] + 2 * pad, k = Math.max(4, Math.min(22, 1500 / w, 1500 / h)), cv = document.createElement('canvas');
    cv.width = Math.ceil(w * k); cv.height = Math.ceil(h * k);
    app.editor.renderExport(cv.getContext('2d'), { x: b[0] - pad - 1, y: b[1] - pad, w, h, scale: k, style: 'live', bg: '#ffffff', grid: false, pictures: true, dark: false });
    app.circuit = save; images[name] = cv.toDataURL('image/png');
  }
  /** Parts, names and wires on top of each other. */
  function tidy(circ, where) {
    const cs = circ.components.filter((c) => !['netlabel', 'ground', 'text', 'sheetpin'].includes(c.type)), bx = cs.map((c) => worldBox(c));
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) { const a = bx[i], b = bx[j]; if (Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 0.6 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 0.6) warn(`${where}${cs[i].name} and ${cs[j].name} lie on each other`); }
  }

  /* ---------- reading a file back as a recipe ---------- */
  function describe(circ, up = {}) {
    const out = { parts: listOf(circ, false) }, sheets = {};
    for (const c of circ.components) {
      if (c.type === 'subsheet') { const net = buildNetlist({ components: circ.components, wires: circ.wires }); sheets[c.name] = { title: c.props.title, pins: c.sheet.pins.map((p) => `${p.name} ${p.kind}`), ...describe(c.sheet) }; out.parts.push(`${c.name} sheet   (joined at: ${termPos(c).map((p, k) => `${c.sheet.pins[k].name}@${p}`).join(' ')})`); void net; }
      if (c.type === 'plc' && c.props.prog) (out.programs ||= {})[c.name] = { ladder: plcProgram(c.props.prog) };
      if (['uno', 'nano', 'mega', 'pico', 'esp32', 'fpga'].includes(c.type)) { const m = modeOf(c); (out.programs ||= {})[c.name] = m === 'schematic' ? { schematic: describe(c.sheet) } : m === 'blocks' ? { blocks: JSON.parse(c.props.blocks), sketch: c.props.files?.[0]?.text } : { files: sketchOf(c) }; }
      if (c.type === 'text') (out.texts ||= []).push({ text: c.props.text, at: [c.x, c.y], size: c.props.size });
    }
    if (Object.keys(sheets).length) out.sheets = sheets;
    if (circ.pictures.length) out.images = circ.pictures.map((p) => ({ at: [p.x, p.y], width: p.w, height: p.h, opacity: p.opacity }));
    return { ...out, ...up };
  }

  /* ---------- the reference lists (make.py --refs) ---------- */
  async function references() {
    await Blocks.load('uno');
    const cats = new Map(), opt = (p) => (p.options ? p.options.map((q) => (typeof q === 'object' ? q.value : q)) : null);
    for (const [k, d] of Object.entries(TYPES)) {
      if (d.hidden || d.custom || !d.cat || k === 'subsheet' || k === 'sheetpin') continue;
      const c = { type: k, x: 0, y: 0, rot: 0, flip: false, props: defaultProps(k) }, t = termsOf(c), ns = pinNames(c), b = worldBox(c).map((v) => Math.round(v * 10) / 10);
      const vals = d.props.filter((p) => !p.hidden).map((p) => { const o = opt(p); return `\`${p.key}\` ${p.label}${p.unit ? ` [${p.unit}]` : ''}${o ? `: ${(o.length > 14 ? [...o.slice(0, 12), '…'] : o).join(' / ')}` : ''}${p.def !== '' && p.def !== undefined && String(p.def).length < 30 ? ` = ${typeof p.def === 'number' ? fmtSI(p.def, '', 4, false) : p.def}` : ''}`; });
      if (!cats.has(d.cat)) cats.set(d.cat, []);
      cats.get(d.cat).push(`### \`${k}\` ${d.name}\n${d.desc || ''}\n- pins: ${t.length ? ns.map((n, i) => `${n}@${t[i]}`).join('  ') : 'none'}\n- box: ${b.join(' ')}${vals.length ? `\n- values: ${vals.join('; ')}` : ''}`);
    }
    const ws = new Blockly.Workspace(), seen = new Set(), lines = [];
    const box = Blocks.toolbox().contents;
    const show = (type, extra) => {
      const q = Blockly.serialization.blocks.append({ type, ...(extra ? { extraState: extra } : {}) }, ws), text = q.toString(200, '…').replace(/\s+/g, ' ');
      const bits = q.inputList.flatMap((i) => [...i.fieldRow.filter((f) => f.name).map((f) => { const o = f.getOptions?.(false); return f instanceof Blockly.FieldVariable ? `${f.name}: a variable's name` : o ? `${f.name}: ${o.length > 20 ? 'a pin, "13" or "A0"' : o.map((x) => `${x[1]}`).join('|')}` : `${f.name}: field (${JSON.stringify(f.getValue())})`; }), ...(i.connection ? [`${i.name}: ${i instanceof Blockly.inputs.StatementInput ? '[blocks]' : (i.connection.getCheck() || ['any']).join('/')}`] : [])]);
      const kind = q.outputConnection ? `gives ${(q.outputConnection.getCheck() || ['any']).join('/')}` : q.previousConnection ? 'does' : 'starts a stack';
      q.dispose(); return `- \`${type}\` (${kind}) — ${text}${bits.length ? `\n  { ${bits.join(', ')} }` : ''}`;
    };
    for (const c of box) { if (!c.contents) continue; lines.push(`\n## ${c.name}\n`); for (const b of c.contents) { if (b.kind !== 'block' || seen.has(b.type)) continue; seen.add(b.type); lines.push(show(b.type)); } }
    // What only the other boards have, each kind's under its own title.
    const plain = [...lines]; lines.length = 0;
    for (const [kind, title] of [['mega', 'the Arduino Mega'], ['pico', 'the Raspberry Pi Pico'], ['esp32', 'the ESP32']]) {
      await Blocks.load(kind); const more = [];
      for (const c of Blocks.toolbox().contents) for (const b of c.contents || []) if (b.kind === 'block' && !seen.has(b.type)) { seen.add(b.type); more.push(show(b.type)); }
      if (more.length) lines.push(`\n## Only on ${title}${kind === 'esp32' ? '' : ' (and the ESP32)'}\n`, ...more);
    }
    await Blocks.load('uno'); lines.unshift(...plain);
    lines.push('\n## Variables and functions\n');
    for (const t of ['variables_get', 'variables_set', 'math_change', 'procedures_defnoreturn', 'procedures_defreturn', 'procedures_callnoreturn', 'procedures_callreturn', 'procedures_ifreturn']) lines.push(show(t));
    const ex = EXAMPLES.map((e) => { const d = e.build(), code = d.components.filter((c) => ['uno', 'nano', 'mega', 'pico', 'esp32', 'fpga'].includes(c.type)).map((c) => (c.sheet ? 'schematic' : c.props.blocks ? 'blocks' : 'code')); return `### ${e.name} (${e.group}${code.length ? ', ' + code.join() : ''})\n${e.desc}\n\`\`\`\n${listOf(d, false).join('\n')}\n\`\`\`\nsettings: dt ${d.settings?.dt}, rate ${+simRate(d.settings || {}).toPrecision(3)}`; });
    return { 'parts.md': [...cats].map(([c, l]) => `## ${c}\n\n${l.join('\n\n')}`).join('\n\n'), 'blocks.md': lines.join('\n'), 'examples.md': ex.join('\n\n') };
  }

  /* ---------- all of it ---------- */
  async function run(job) {
    for (let i = 0; i < 200 && !(window.app && app.editor && document.body.classList.contains('ready')); i++) await sleep(50);
    app.setRunning(false); app.settings.scope = false; app.settings.values = true; app.settings.names = true;
    if (job.mode === 'refs') return { refs: await references() };
    if (job.mode === 'part') {
      for (const t of job.with || []) registerPart(t);                 // (the parts it is made of)
      const c = checkPart(job.text, 20000);
      if (!c.def) return { errors: c.errors };
      const { def } = registerPart(job.text);
      app.setCircuit({ title: def.name, components: [{ id: 'p', type: def.type, x: 0, y: 0, rot: 0, props: defaultProps(def.type), name: `${def.prefix}1` }], wires: [], pictures: [] });
      await sleep(200); app.setRunning(false); shoot('board');
      return { errors: c.errors, warnings: c.warnings, images, part: { name: def.name, pins: def.termNames, tests: c.tests, text: carryParts(job.text) } };
    }
    const r = job.recipe || {};
    for (const f of list(r.customParts)) { const q = registerPart(f.text); (q.errors || []).forEach((e) => bad(`${f.name}: ${e}`)); if (!q.def) { bad(`${f.name}: no part could be made of it`); continue; } PartTests.report(checkPart(f.text).tests).forEach((e) => warn(`${f.name}, a test of the part fails: ${e}`)); }
    if (job.base) { try { app.setCircuit(WB.parse(job.base)); } catch (e) { return { errors: [String(e.message || e)] }; } } else app.setCircuit({ title: String(r.title || 'Circuit').slice(0, 80), components: [], wires: [], pictures: [] });
    await sleep(100);
    const circ = app.circuit;
    if (job.mode === 'read') { app.recompile(); app.simActive = true; app.sim.step(); shoot('board'); for (const c of circ.components) if (c.sheet) shoot(c.name, c.sheet); return { errors, warnings, title: app.shownTitle(), recipe: describe(circ, { settings: circ.settings, board: circ.board }), images }; }
    if (r.title) app.title = String(r.title).slice(0, 80);
    if (r.board) circ.board = normalizeBoard(typeof r.board === 'string' ? (/^infinite$/i.test(r.board) ? { kind: 'infinite' } : { kind: 'sheet', name: r.board.replace(/\s+(portrait|landscape)$/i, ''), orient: /portrait$/i.test(r.board) ? 'portrait' : 'landscape' }) : r.board.mm ? { kind: 'sheet', name: 'Custom', pw: r.board.mm[0], ph: r.board.mm[1] } : r.board);
    if (r.board && circ.board.kind === 'infinite' && !/infinite/i.test(JSON.stringify(r.board))) bad(`there is no paper “${JSON.stringify(r.board)}”`);
    // Changes to what is there.
    if (r.delete) {
      const pins = () => new Set(circ.components.flatMap((c) => termPos(c).map((p) => p.join())));
      // (an end of a wire that nothing is at any more; those that were open before stay)
      const open = () => { const at = pins(); return circ.wires.filter((w) => [[w.x1, w.y1], [w.x2, w.y2]].some(([x, y]) => !at.has(x + ',' + y) && !circ.wires.some((v) => v !== w && segHas(wireSeg(v), x, y)))); };
      const was = new Set(open()), lone = () => circ.components.filter((c) => ['ground', 'netlabel'].includes(c.type) && (([x, y]) => !circ.wires.some((w) => segHas(wireSeg(w), x, y)) && !circ.components.some((q) => q !== c && termPos(q).some((p) => p[0] === x && p[1] === y)))(termPos(c)[0])), alone = new Set(lone());
      for (const ref of list(r.delete)) { const c = refOf(circ, ref); if (!c) bad(`delete: there is no part ${ref}`); else app.removeObject(c.id); }
      for (let i = 0; i < 50; i++) { const gone = [...open().filter((w) => !was.has(w)), ...lone().filter((c) => !alone.has(c))]; if (!gone.length) break; gone.forEach((o) => app.removeObject(o.id)); }
      app.cleanupWires?.();
    }
    for (const [ref, v] of Object.entries(r.set || {})) { const c = refOf(circ, ref); if (!c) { bad(`set: there is no part ${ref}`); continue; } for (const [k, x] of Object.entries(v)) { const d = propByName(c.type, k), y = d && propValue(d, x); if (y === undefined) bad(`set: ${ref} has no value ${k} (it has: ${TYPES[c.type].props.filter((q) => !q.hidden).map((q) => q.key).join(' ')})`); else c.props[d.key] = y; } }
    const s = r.settings || {}, boards = /\b(uno|nano|mega|arduino|pico|esp32|fpga)\b/i.test(JSON.stringify([r.parts, r.place])) || circ.components.some((c) => ['uno', 'nano', 'mega', 'pico', 'esp32', 'fpga'].includes(c.type));
    if (!job.base || r.settings) { circ.settings.dt = +s.dt || (boards ? 1e-4 : circ.settings.dt || 1e-5); setSimRate(circ.settings, +s.rate || (boards ? 1 : circ.settings.dt * 1200)); for (const [k, v] of Object.entries(s)) if (!['dt', 'rate'].includes(k)) circ.settings[k] = v; }
    const { nets } = build(circ, r, '');
    for (const [ref, f] of Object.entries(r.sounds || {})) { const c = refOf(circ, ref); if (c?.type !== 'soundfile') bad(`sounds: ${ref} is no Sound File part`); else await app.setSoundFile(c, await fileOf(f)); }
    extras(circ, r); await pictures(circ, r);
    app.recompile();
    const programs = {};
    if (!errors.length) for (const [ref, p] of Object.entries(r.programs || {})) programs[ref] = await program(ref, p, r);
    tidy(circ, ''); for (const c of circ.components) if (c.sheet) tidy(c.sheet, `${c.name}: `);
    // The oscilloscope: "C1", "C1 i", or a net.
    app.recompile();
    const traces = [];
    for (const t of list(r.scope?.traces || (Array.isArray(r.scope) || typeof r.scope === 'string' ? r.scope : []))) {
      const [n, kind = 'v'] = String(t).split(/\s+/), c = refOf(circ, n);
      if (c) { traces.push({ id: c.id, kind }); continue; }
      const e = nets.get(n)?.[0], p = e && termPos(e.c)[e.k], q = p && app.net.points.get(p.join()), w = q && circ.wires.find((x) => { const g = app.net.points.get(x.x1 + ',' + x.y1); return g && g.node === q.node; });
      if (w) traces.push({ id: 'w:' + w.id, kind }); else bad(`scope: there is no part or drawn net “${n}”`);
    }
    if (traces.length || r.scope) app.scope.load({ timeDiv: +r.scope?.timeDiv || +r.timeDiv || Math.max(1e-6, simRate(circ.settings) / 5), split: !!r.scope?.split, traces });
    for (const c of circ.components) { delete c._pressed; delete c._btn; delete c._latched; }
    if (r.title) app.title = String(r.title).slice(0, 80);
    const file = WB.serialize(app.serialize());
    // What was written, opened again as anybody would, and run.
    let trialOut = null;
    if (!errors.length) {
      const names = new Map([...nets].map(([n, l]) => [n, l.map(({ c, k }) => ({ id: c.id, k }))]));
      app.setCircuit(WB.parse(file)); app.setRunning(false); await sleep(400);
      const again = new Map([...names].map(([n, l]) => [n, l.map(({ id, k }) => ({ c: app.circuit.components.find((c) => c.id === id), k })).filter((e) => e.c)]));
      trialOut = trial(r, again);
    }
    await sleep(300); shoot('board');
    for (const c of app.circuit.components) if (c.sheet) { shoot(c.name, c.sheet); for (const d of c.sheet.components) if (d.sheet) shoot(c.name + '-' + d.name, d.sheet); }
    return { errors, warnings, title: app.shownTitle(), file, images, programs, trial: trialOut, counts: { parts: app.circuit.components.length, wires: app.circuit.wires.length, pictures: app.circuit.pictures.length } };
  }

  (async () => {
    let out;
    try { out = await run(await (await fetch('/__job')).json()); } catch (e) { out = { errors: [...errors, 'the engine failed: ' + (e.stack || e)], warnings }; }
    await fetch('/__done', { method: 'POST', body: JSON.stringify(out) });
  })();
})();
