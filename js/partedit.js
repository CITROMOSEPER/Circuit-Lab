'use strict';
// The part editor: a part's file (js/parts.js) as a form or as text on the left, the part itself on the right,
// where it is drawn by hand or tried out on a bench (js/partbench.js), and what is wrong with it below. The
// file's text is the only thing edited: the form and the drawing change lines of it, and it is read again.

/** A number typed for a bus (null: it isn't one): exact, up to 64 bits. */
const busNumber = (t) => { t = String(t).trim(); if (INT_RE.test(t) || /^\d+$/.test(t)) return tidy(BigInt(t)); const v = t ? Number(t) : NaN; return v >= 0 && Number.isInteger(v) ? v : null; };
const PE_KINDS = ['input', 'output', 'bidirectional', 'power', 'passive'];
const PE_SIDES = ['left', 'right', 'top', 'bottom', 'at'];
const PE_TIMES = [1e-6, 1e-5, 1e-4, 1e-3, 1e-2, 0.1, 1, 10];
/* What can be put into each section, with a word on it. */
const PE_SNIPPETS = {
  logic: [['Gate', 'Y = !(A & B)'], ['Supply levels', 'high = V(VCC)\nlow = V(GND)'], ['Flip-flop', 'q = rising(CLK) ? D : q\nQ = q'], ['Counter', 'count = rising(CLK) ? (count + 1) % 16 : count\n{Q3, Q2, Q1, Q0} = count'],
    ['Shift register', 'reg = rising(CLK) ? (reg << 1 | DIN) % 256 : reg'], ['Three-state output', 'Y = OE ? A : z'], ['Delay of the outputs', 'delay = 10n'], ['Memory read and write', 'ram[A] = WE ? D : ram[A]\nD = OE & !WE ? ram[A] : z']],
  netlist: [['Resistor', 'resistor R1 A B r=1k'], ['Capacitor', 'capacitor C1 A B c=100n'], ['Diode', 'diode D1 A K'], ['NPN transistor', 'npn Q1 B C E beta=100'], ['Op-amp', 'opamp U1 INM INP OUT gain=1e5 vmax=15 vmin=-15'], ['NAND gate', 'nand G1 A B Y'], ['Another custom part', '"Name of the part" U1 A B']],
  equations: [['Voltage source', 'V(OUT, GND) = 5'], ['Amplifier', 'V(OUT, GND) = clamp(1e5 * (V(INP) - V(INM)), V(GND), V(VCC))'], ['Supply current', 'I(VCC, GND) = 1m'], ['Resistance', 'I(A, B) = V(A, B) / 1k']],
  memory: [['Table', '- table[8] = 0 1 2 3 4 5 6 7'], ['Memory', '- ram[256]']],
  tests: [['Levels', '- A=1 B=0 -> Y=1'], ['Voltage', '- IN=2.5V -> OUT=5V±5%'], ['Clock pulse', '- CLK=pulse -> Q=1'], ['Current', '- VCC=5V -> I(VCC)<10mA'], ['Wait', '- A=1 wait 10m -> Y=1']],
};
const PE_TOOLS = [
  ['select', 'Select', '<path d="M6 3.5l12.5 7.6-5.6 1.4-2.6 5.6z"/>'], ['pin', 'Pin', '<rect x="10" y="5" width="10" height="14" rx="1.5"/><path d="M3 12h7"/><circle cx="3.5" cy="12" r="1.2" fill="currentColor"/>'],
  ['line', 'Line', '<path d="M5 19 19 5"/>'], ['rect', 'Rectangle', '<rect x="4" y="6" width="16" height="12" rx="1"/>'], ['circle', 'Circle', '<circle cx="12" cy="12" r="7.5"/>'],
  ['arc', 'Arc', '<path d="M4 16a8.5 8.5 0 0 1 16 0"/>'], ['poly', 'Polygon', '<path d="M12 4 20 18H4z"/>'], ['text', 'Text', '<path d="M5 6.5V5h14v1.5M12 5v14M9.5 19h5"/>'],
];
const PE_SECTION_NAMES = { parameters: 'Parameters', pins: 'Pins', symbol: 'Symbol', netlist: 'Netlist', logic: 'Logic', memory: 'Memory', equations: 'Equations', tests: 'Tests' };
const r2 = (v) => +(+v).toFixed(2);

/* ---------- the lines of a part's file ---------- */
const PartText = {
  /** The lines of a section's body: [first, one past the last], from 0; or null. */
  range(text, sec) {
    const { heads } = splitPart(text), lines = text.split('\n'), at = heads[sec];
    if (!at) return null;
    let end = at;
    while (end < lines.length && !/^\s*#{1,4}\s/.test(lines[end])) end++;
    return [at, end];
  },
  body(text, sec) {
    const r = PartText.range(text, sec);
    return r ? text.split('\n').slice(r[0], r[1]).join('\n').replace(/^\n+|\s+$/g, '') : '';
  },
  setBody(text, sec, body) {
    const lines = text.split('\n');
    body = body.replace(/\s+$/, '');
    let r = PartText.range(text, sec);
    if (!r) {
      if (!body) return text;
      const { heads } = splitPart(text), after = PART_SECTIONS.slice(PART_SECTIONS.indexOf(sec) + 1).map((k) => heads[k]).filter(Boolean);
      const head = [`## ${PE_SECTION_NAMES[sec]}`, '', ...body.split('\n'), ''];
      if (after.length) lines.splice(Math.min(...after) - 1, 0, ...head);
      else { while (lines.length && !lines[lines.length - 1].trim()) lines.pop(); lines.push('', ...head); }
      return lines.join('\n');
    }
    if (!body) lines.splice(r[0] - 1, r[1] - r[0] + 1); else lines.splice(r[0], r[1] - r[0], '', ...body.split('\n'), ...(r[1] < lines.length ? [''] : []));
    return lines.join('\n').replace(/\s*$/, '\n');
  },
  /** One line more at the end of a section. Returns { text, line: its number }. */
  add(text, sec, s) {
    const body = PartText.body(text, sec), out = PartText.setBody(text, sec, body ? body + '\n' + s : s);
    const r = PartText.range(out, sec), lines = out.split('\n');
    let k = r[1] - 1;
    while (k > r[0] && !lines[k].trim()) k--;
    return { text: out, line: k + 1 };
  },
  /** Line n, keeping its comment. */
  set(text, n, s) { const lines = text.split('\n'), c = lines[n - 1].match(/\s+\/\/.*$/); lines[n - 1] = s + (c ? c[0] : ''); return lines.join('\n'); },
  drop(text, n) { const lines = text.split('\n'); lines.splice(n - 1, 1); return lines.join('\n'); },

  pin(p) { return `- ${p.num} ${/\s/.test(p.name) ? p.name.replace(/\s+/g, '_') : p.name}${p.w > 1 ? `[${p.w}]` : ''} ${p.side} ${p.side === 'at' ? `${Math.round(p.x)} ${Math.round(p.y)}` : p.pos}${p.kind && p.kind !== 'passive' ? ' ' + p.kind : ''}`; },
  param(p) {
    const head = `- ${p.key}: ${p.label} = `;
    if (p.type === 'text') return `${head}"${String(p.def).replace(/"/g, '')}"`;
    if (p.type === 'bool') return head + (p.def ? 'on' : 'off');
    if (p.type === 'select') return `${head}${p.def} [${p.options.join(', ')}]`;
    return `${head}${fmtSI(+p.def, '', 6, false)}${p.unit ? ' ' + p.unit : ''}${p.min !== undefined ? ` [${fmtSI(p.min, '', 6, false)} to ${fmtSI(p.max, '', 6, false)}]` : ''}`;
  },
  shape(c) {
    if (c.op === 'text') return `text "${c.s.replace(/"/g, '')}" ${r2(c.x)} ${r2(c.y)} ${r2(c.size)}${c.align === 'center' ? '' : ' ' + c.align}`;
    if (c.op === 'builtin') return `builtin ${c.type}`;
    return c.v ? `${c.op} ${c.v.map(r2).join(' ')}` : c.op;
  },
  /** The text with colours: headings, comments, numbers, texts. */
  paint(text) {
    const re = /(^---[ \t]*$|^\s*#{1,4}\s[^\n]*)|(\s\/\/[^\n]*|^\/\/[^\n]*)|("[^"\n]*")|(`[^`\n]*`)|(\b(?:0[xX][\da-fA-F]+|0[bB][01]+|\d+\.?\d*(?:e[-+]?\d+)?[pnuµmkMG]?)\b)|(->|→)|(\b[A-Za-z_]\w*(?=\())/gm;
    let out = '', at = 0;
    for (const m of text.matchAll(re)) {
      const k = m[1] !== undefined ? 'k' : m[2] ? 'c' : m[3] ? 's' : m[4] ? 't' : m[5] ? 'n' : m[6] ? 'k' : 'a';
      out += escapeHtml(text.slice(at, m.index)) + `<i class="${k}">${escapeHtml(m[0])}</i>`; at = m.index + m[0].length;
    }
    return out + escapeHtml(text.slice(at));
  },
};

/* What the AI is told about its job (the format follows). */
const PART_AI_SYSTEM = `You turn electronic component datasheets into part files for Circuit Lab, a circuit simulator.
Read the datasheet (or the user's description) and write ONE part file in the format below.
- Use the datasheet's part number as the name, its pin numbers and pin names, and a short description.
- Choose the clearest symbol: the IC box (just "box") for chips; a builtin drawing or simple lines for
  discrete parts. Put inputs on the left, outputs on the right, power on top, ground at the bottom.
- Model the behaviour as simply as the simulator allows while keeping what matters for a learner:
  Logic for digital chips (one line per output; flip-flops and counters with rising()), a Netlist of
  built-in parts for analog building blocks, Equations for anything else. Supply pins set high/low
  where they make sense (high = V(VCC), low = V(GND)).
- Use a bus (D[8]) only where the part really has one connection for all of the bits; a chip's pins D0 to D7
  are eight pins, joined in formulas as {D7, D6, D5, D4, D3, D2, D1, D0}.
- Parameters only for values a user may want to change (supply, gain, resistance, frequency…).
- Always write a Tests section, from the datasheet's function table and typical values: at least one line for
  each thing the part does. The app runs them, and shows you the ones that fail.
- Never invent pins. If something can't be modelled, leave it out and say so in a note line in the body.
Reply with the file only, starting with ---.`;
const AI_ROUNDS = 4;                 // (the first answer, and up to three times to put it right)

Object.defineProperties(PartsMixin, Object.getOwnPropertyDescriptors({
  /* ================= the window ================= */
  buildPartEditor() {
    const pe = this.pe = { text: '', carried: [], ref: null, undo: [], redo: [], sel: null, tool: 'select', left: 'form', right: 'draw', sec: 'logic', r: null, bench: null, running: true, span: 1e-2, drives: new Map() };
    const ta = $('#pe-text'), sheet = $('#parteditor');
    ta.addEventListener('input', () => this.peSet(ta.value, 'text', 'typing'));
    ta.addEventListener('scroll', () => this.peScroll());
    ta.addEventListener('keydown', (e) => { if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); document.execCommand('insertText', false, '  '); } });
    // (wherever the focus is: Ctrl Z here must never undo something on the board)
    document.addEventListener('keydown', (e) => {
      if (!sheet.classList.contains('open') || this.topSheet() !== '#parteditor') return;
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      // (Escape: a list that is open, else what one is doing in the drawing, before the window)
      if (e.key === 'Escape' && $('#pick-menu').classList.contains('open')) { e.preventDefault(); e.stopPropagation(); this.closeMenus(); return; }
      if (mod && k === 's') { e.preventDefault(); e.stopPropagation(); this.savePartEditor(); }
      else if (mod && (k === 'z' || k === 'y')) { e.preventDefault(); e.stopPropagation(); if (document.activeElement?.matches('input')) document.activeElement.blur(); this.peStep(k === 'y' || e.shiftKey ? 1 : -1); }
    }, true);
    sheet.addEventListener('keydown', (e) => { if (e.target.closest('input, textarea') && e.key !== 'Escape') e.stopPropagation(); });
    $('#pe-save').onclick = () => this.savePartEditor();
    $('#pe-undo').onclick = () => this.peStep(-1);
    $('#pe-redo').onclick = () => this.peStep(1);
    $('#pe-undo').innerHTML = ICONS.undo; $('#pe-redo').innerHTML = ICONS.redo;
    this.segs.peleft = (v) => { pe.left = v; this.peShow(); };
    this.segs.peright = (v) => { pe.right = v; this.peShow(); };
    this.segs.pesec = (v) => { pe.sec = v; this.peBehaviour(); };
    // Drawing
    const tools = $('#pe-tools');
    for (const [id, name, svg] of PE_TOOLS) {
      const b = document.createElement('button');
      b.className = 'ibtn'; b.dataset.tool = id; b.title = name; b.setAttribute('aria-label', name); b.innerHTML = `<svg viewBox="0 0 24 24">${svg}</svg>`;
      b.onclick = () => this.peTool(id);
      tools.appendChild(b);
    }
    const cv = $('#pe-canvas');
    cv.addEventListener('pointerdown', (e) => this.peDown(e));
    cv.addEventListener('pointermove', (e) => this.peMove(e));
    cv.addEventListener('pointerup', (e) => this.peUp(e));
    cv.addEventListener('pointercancel', () => { pe.drag = null; this.peDraw(); });
    cv.addEventListener('click', (e) => { if (pe.right === 'try') this.peTap(...this.peAt(e), (matchMedia('(pointer: coarse)').matches ? 10 : 3) / pe.view.s); });      // (not when it goes down: a field that opens would lose the keyboard again)
    cv.addEventListener('dblclick', () => this.peFinish());
    cv.addEventListener('keydown', (e) => this.peKey(e));
    new ResizeObserver(() => { if (sheet.classList.contains('open')) this.peDraw(); }).observe(cv);
    // Trying out
    $('#pe-run').onclick = () => { pe.running = !pe.running; this.peRunButton(); };
    $('#pe-reset').onclick = () => { pe.bench?.reset(); this.peClearWaves(); };
    $('#pe-run').innerHTML = ICONS.pause; $('#pe-reset').innerHTML = ICONS.reset;
    const dd = this.dropdown(PE_TIMES.map((t) => ({ value: t, label: fmtSI(t, 's') })), pe.span, (v) => { pe.span = +v; if (pe.bench) pe.bench.sim.dt = pe.span / 1000; this.peClearWaves(); });
    dd.id = 'pe-span'; dd.title = 'Time across the screen';
    $('#pe-span').replaceWith(dd);
    $('#pe-addtest').onclick = () => this.peAddTest();
    // The AI
    $('#pe-ai').onclick = () => this.openPartAi();
    $('#pe-ai-file').onclick = () => $('#pe-ai-input').click();
    $('#pe-ai-input').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; this.partAiFile = f || null; $('#pe-ai-name').textContent = f ? f.name : 'No datasheet chosen'; };
    $('#pe-ai-go').onclick = () => this.runPartAi();
    this.segs.peai = (v) => { pe.ai = v; this.setSeg('peai', v); this.peAiState(); };
  },
  /** Open the editor: on a file of the library (ref: where it is), a copy of a built-in part, or a new part. */
  editPart(text, ref = null) {
    this.closeSheets();
    const pe = this.pe, { text: own, inside } = uncarry(text);
    Object.assign(pe, { ref, carried: inside, undo: [], redo: [], sel: null, tool: 'select', drag: null, points: null, bench: null, drives: new Map(), group: null, view: null, saved: own });
    pe.text = own;
    $('#pe-ai-box').hidden = true; $('#pe-ai').setAttribute('aria-pressed', 'false');
    this.partAiFile = null; $('#pe-ai-name').textContent = 'No datasheet chosen'; $('#pe-ai-notes').value = '';
    $('#pe-text').value = own; $('#pe-text').scrollTop = 0;
    pe.formKey = null;
    this.peRead();
    pe.refId = pe.r.meta.id;
    const p = pe.r.def?.parts;
    pe.sec = !p || p.logic ? 'logic' : p.nets ? 'netlist' : p.eqs ? 'equations' : 'logic';
    this.openSheet('#parteditor');
    this.peShow();
  },
  newPart() { this.editPart(BLANK_PART()); },
  editBuiltinCopy(type) { this.editPart(partFromBuiltin(type)); },
  importPart() {
    const inp = $('#part-input');
    inp.onchange = async (e) => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      const text = await f.text();
      const r = compilePart(text);
      if (!r.def) { this.toast('That isn’t a part file'); return; }
      await WB.partsLib.write(text, null);
      this.toast(`“${r.def.name}” added to your parts`);
    };
    inp.click();
  },
  async savePartEditor() {
    document.activeElement?.blur?.();
    const pe = this.pe, text = carryParts(carryWith(pe.text, pe.carried)), r = this.peRead();
    if (!r.def) { this.toast('The part can’t be read yet: see the notes under its picture'); return; }
    try {
      const ok = await WB.partsLib.write(text, r.meta.id === pe.refId ? pe.ref : null);       // (another part now: a file of its own)
      if (ok) this.partWritten(ok, text);                                     // (else the parts window asks where they live, and says when it has written it)
    } catch (e) { this.report('Couldn’t save the part', e, 'saving a part'); }
  },

  /** The part's file is in the library: the editor is done with it. */
  partWritten(ref, text) {
    const pe = this.pe, { def, errors } = registerPart(text);
    if (!def) return;
    pe.ref = ref; pe.refId = pe.r?.meta.id; pe.saved = pe.text;
    this.rebuildParts();
    if (this.usedTypes().has(def.type)) this.recompile();                  // (it is on the board: as it is now)
    this.closeSheets();
    this.toast(`“${def.name}” saved to your parts${errors.length ? ' (with notes to look at)' : ''}`, 'Place it', () => { this.closeSheets(); this.startPlacing(def.type, true); }, 6000);
  },
  /** Closed without saving: what was changed can still be had back. */
  peClosed() {
    const pe = this.pe;
    this.partAbort?.abort();
    if (pe.text === pe.saved) return;
    this.toast('The changes to the part were not saved', 'Go back', () => { this.openSheet('#parteditor'); this.peShow(); }, 9000);
  },

  /* ================= the text, and what follows it ================= */
  /** The file is this now. from: who changed it ('text', 'form', 'draw'); group: changes of one kind in a row are one step to undo. */
  peSet(text, from, group = null) {
    const pe = this.pe, now = Date.now();
    if (text === pe.text) return;
    if (!(group && group === pe.group && now - pe.at < 900)) { pe.undo.push(pe.text); if (pe.undo.length > 200) pe.undo.shift(); }
    pe.group = group; pe.at = now; pe.redo = [];
    pe.text = text;
    this.peChanged(from);
  },
  peStep(d) {
    const pe = this.pe, a = d < 0 ? pe.undo : pe.redo, b = d < 0 ? pe.redo : pe.undo;
    if (!a.length) return;
    b.push(pe.text); pe.text = a.pop(); pe.group = null; pe.sel = null;
    this.peChanged('undo');
  },
  peChanged(from) {
    const pe = this.pe, ta = $('#pe-text');
    if (ta.value !== pe.text) { const at = ta.scrollTop; ta.value = pe.text; ta.scrollTop = at; }
    const key = pe.key;
    this.peRead();
    if (from !== 'form') this.peForm(); else this.peForm(true);
    if (from !== 'form-text') this.peBehaviour();
    this.pePaint();
    this.peProps();
    if (pe.right === 'try' && pe.key !== key) this.peBench();
    this.peDraw();
  },
  /** Read the file: what the part is, what is wrong with it, and (a little later) how its tests go. */
  peRead() {
    const pe = this.pe, r = pe.r = compilePart(carryWith(pe.text, pe.carried), { type: BENCH_TYPE });
    r.def.hidden = true;
    // (what the bench depends on: not the drawing, nor the words)
    pe.key = JSON.stringify([r.def.geo.pins.map((p) => [p.name, p.w]), ['parameters', 'netlist', 'logic', 'memory', 'equations'].map((s) => PartText.body(pe.text, s))]);
    $('#pe-undo').disabled = !pe.undo.length; $('#pe-redo').disabled = !pe.redo.length;
    $('#pe-title').textContent = r.def.name; $('#pe-title').dataset.l10n = 'off';
    this.peNotes();
    clearTimeout(pe.testT);
    pe.tests = null;
    pe.testT = setTimeout(() => { if (!$('#parteditor').classList.contains('open')) return; pe.tests = this.peTry(() => PartTests.run(pe.r.def, 1500)); this.peNotes(); }, 350);
    return r;
  },
  /** Run something that uses the bench's part type, and leave the types as they were. */
  peTry(f) {
    const was = TYPES[BENCH_TYPE];
    try { return f(); } finally { if (was) TYPES[BENCH_TYPE] = was; else delete TYPES[BENCH_TYPE]; }
  },
  peShow() {
    const pe = this.pe;
    this.setSeg('peleft', pe.left); this.setSeg('peright', pe.right);
    $('#pe-form').hidden = pe.left !== 'form'; $('#pe-code').hidden = pe.left !== 'text'; $('#pe-spec').hidden = pe.left !== 'help';
    $('#pe-tools').hidden = $('#pe-props').hidden = pe.right !== 'draw'; $('#pe-try').hidden = pe.right !== 'try';
    if (pe.left === 'help') $('#pe-spec').textContent = partSpec();
    this.peForm(); this.peBehaviour(); this.pePaint(); this.peProps(); this.peNotes();
    if (pe.right === 'try') this.peBench(); else { pe.bench = null; delete TYPES[BENCH_TYPE]; }
    this.peTool(pe.tool);
    requestAnimationFrame(() => { this.peDraw(); this.pePaint(); });
  },

  /* ---------- the text ---------- */
  pePaint() {
    const pe = this.pe;
    if (pe.left !== 'text') return;
    const marks = new Map();
    for (const n of [...pe.r.notes, ...(pe.tests?.lines || []).filter((l) => !l.ok).map((l) => ({ line: l.n }))]) if (n.line && marks.get(n.line) !== 'error') marks.set(n.line, n.warn ? 'warning' : 'error');
    $('#pe-paint').innerHTML = PartText.paint(pe.text) + '\n';
    $('#pe-nums').innerHTML = pe.text.split('\n').map((_, i) => `<b class="${marks.get(i + 1) || ''}">${i + 1}</b>`).join('');
    this.peScroll();
  },
  peScroll() { const t = $('#pe-text'); $('#pe-paint').style.transform = `translate(${-t.scrollLeft}px, ${-t.scrollTop}px)`; $('#pe-nums').style.transform = `translateY(${-t.scrollTop}px)`; },
  /** Show a line of the text. */
  peGoTo(n) {
    this.pe.left = 'text'; this.peShow();
    const t = $('#pe-text'), lines = t.value.split('\n'), at = lines.slice(0, n - 1).join('\n').length + (n > 1 ? 1 : 0);
    t.focus(); t.setSelectionRange(at, at + (lines[n - 1] || '').length);
    const h = parseFloat(getComputedStyle(t).lineHeight) || 20;
    t.scrollTop = Math.max(0, (n - 1) * h - t.clientHeight / 3); t.scrollLeft = 0;
    this.peScroll();
  },
  /** Under the picture: what is wrong, and how the tests went. */
  peNotes() {
    const pe = this.pe, host = $('#pe-msgs'), r = pe.r, t = pe.tests;
    const row = (cls, line, msg, sub) => {
      const b = document.createElement(line ? 'button' : 'div');
      b.className = 'pe-note ' + cls;
      const text = document.createElement('span');
      if (line) { const at = document.createElement('i'); at.textContent = `Line ${line}`; b.append(at); b.onclick = () => this.peGoTo(line); }
      if (typeof msg === 'string') text.textContent = msg; else text.append(...msg);
      if (sub) { const s = document.createElement('small'); s.textContent = sub; text.append(s); }
      b.append(text); host.append(b);
    };
    host.textContent = '';
    for (const n of r.notes.slice(0, 40)) row(n.warn ? 'warn' : 'bad', n.line, n.msg);
    const plain = (s, tag = 'span') => { const e = document.createElement(tag); e.dataset.l10n = 'off'; e.textContent = s; return e; };
    for (const l of t?.lines || []) {
      if (l.plain) continue;
      const bad = l.got.filter((g) => !g.ok);
      if (l.ok) { row('good', l.n, [plain(l.text)]); continue; }
      const parts = [plain(l.text)];
      if (l.error) { const e = document.createElement('small'); e.textContent = l.error; parts.push(e); }
      for (const g of bad) { const e = document.createElement('small'); e.textContent = `${g.text}: it is ${g.got}`; parts.push(e); }
      row('bad', l.n, parts);
    }
    const n = r.errors.length, ok = $('#pe-ok'), f = t?.failed || 0, total = t ? t.failed + t.passed : 0;
    ok.className = 'pe-ok ' + (n || f ? 'bad' : r.warnings.length ? 'warn' : 'good');
    ok.textContent = n ? (n === 1 ? '1 line can’t be used' : `${n} lines can’t be used`) : f ? `${f} of ${total} tests fail` : total ? (total === 1 ? 'The test passes' : `All ${total} tests pass`) : r.def.tests.length ? 'Trying it out…' : 'Ready to save. It has no tests yet.';
    this.pePaint();
  },

  /* ---------- the form ---------- */
  peForm(keep = false) {
    const pe = this.pe, host = $('#pe-form'), { def, meta } = pe.r;
    if (pe.left !== 'form') { pe.formKey = null; return; }
    const pins = def.geo.pins, sig = JSON.stringify([def.props.map((p) => p.type || ''), pins.map((p) => [p.side === 'at'])]);
    pe.fields ||= [];
    if (pe.formKey === sig && host.childElementCount) { for (const f of pe.fields) f(); return; }
    pe.formKey = sig; pe.fields = [];
    const at = host.scrollTop;
    host.textContent = '';
    const now = () => pe.r.def;
    const input = (get, put, { ph = '', cls = '', label = '' } = {}) => {
      const i = document.createElement('input');
      i.className = 'field ' + cls; i.type = 'text'; i.spellcheck = false; i.autocomplete = 'off'; i.placeholder = ph; i.setAttribute('aria-label', label || ph); i.title = label;
      const show = () => { const v = get(); if (document.activeElement !== i || !keep) i.value = v ?? ''; };
      i.value = get() ?? '';
      i.onchange = () => { put(i.value.trim()); show(); i.value = get() ?? ''; };
      i.onkeydown = (e) => { if (e.key === 'Enter') i.blur(); };
      pe.fields.push(() => { if (document.activeElement !== i) i.value = get() ?? ''; });
      return i;
    };
    const pick = (options, get, put, label) => { const d = this.dropdown(options, get(), put); d.title = label; d.setAttribute('aria-label', label); pe.fields.push(() => d.setValue(get())); return d; };
    const group = (title, add) => {
      const h = document.createElement('div'); h.className = 'pe-h';
      const t = document.createElement('h3'); t.textContent = title; h.append(t);
      if (add) { const b = document.createElement('button'); b.className = 'pill-btn quiet'; b.textContent = add[0]; b.onclick = add[1]; h.append(b); }
      const g = document.createElement('div'); g.className = 'group pe-group';
      host.append(h, g); return g;
    };
    const cross = (label, f) => { const b = document.createElement('button'); b.className = 'ibtn pe-x'; b.innerHTML = ICONS.close; b.title = label; b.setAttribute('aria-label', label); b.onclick = f; return b; };
    const heads = (cls, ...names) => { const r = document.createElement('div'); r.className = `pe-row pe-heads ${cls}`; for (const n of names) { const s = document.createElement('span'); s.textContent = n; r.append(s); } return r; };
    const line = (n, s) => this.peSet(PartText.set(pe.text, n, s), 'form');

    // What it is called
    const g1 = group('Part');
    for (const [key, name, ph] of [['name', 'Name', '74HC00'], ['description', 'Description', 'What this part is.'], ['category', 'Category', 'My parts'], ['prefix', 'Prefix', 'U'], ['label', 'Shown beside it', '{r}']]) {
      const r = document.createElement('label'); r.className = 'row';
      const s = document.createElement('span'); s.textContent = name;
      r.append(s, input(() => pe.r.meta[key], (v) => this.peSet(setPartMeta(pe.text, key, v), 'form'), { ph, label: name }));
      g1.append(r);
    }

    // Parameters
    const names = () => new Set([...now().props.map((p) => p.key), ...now().geo.pins.map((p) => p.name)]);
    const free = (stem, k = 1) => { const u = names(); while (u.has(stem + k)) k++; return stem + k; };
    const g2 = group('Parameters', ['Add', () => this.peSet(PartText.add(pe.text, 'parameters', `- ${free('p')}: Value = 1`).text, 'form')]);
    if (def.props.length) g2.append(heads('params', 'Name', 'Label', 'Kind', 'Default', 'Unit', 'Limits', ''));
    def.props.forEach((_, i) => {
      const P = () => now().props[i] || {}, put = (o) => { const p = { ...P(), ...o }; line(p.line, PartText.param(p)); };
      const r = document.createElement('div'); r.className = 'pe-row params';
      const kind = pick([['', 'Number'], ['select', 'Choice'], ['bool', 'Switch'], ['text', 'Text']].map(([value, label]) => ({ value, label })), () => P().type || '', (t) => {
        const p = P();
        put({ type: t || undefined, min: undefined, max: undefined, options: ['slow', 'fast'], unit: undefined, def: t === 'select' ? 'slow' : t === 'bool' ? !!paramValue(p.def) : t === 'text' ? String(p.def) : +paramValue(p.def) || 0 });
      }, 'Kind');
      const t = P().type;
      const value = t === 'bool' ? (() => { const s = this.toggle(P().def, (v) => put({ def: v })); s.title = 'Default'; pe.fields.push(() => s.setAttribute('aria-checked', String(!!P().def))); return s; })()
        : t === 'select' ? pick(P().options.map((o) => ({ value: o, label: o })), () => P().def, (v) => put({ def: v }), 'Default')
          : input(() => (t ? P().def : fmtSI(P().def, '', 6, false)), (v) => { if (t) put({ def: v }); else { const n = parseSI(v); if (Number.isFinite(n)) put({ def: n }); } }, { label: 'Default' });
      const limits = t === 'select' ? input(() => (P().options || []).join(', '), (v) => { const o = v.split(/[,|]/).map((x) => x.trim()).filter(Boolean); if (o.length > 1) { pe.formKey = null; put({ options: o, def: o.includes(P().def) ? P().def : o[0] }); } }, { label: 'Options', ph: 'slow, fast' })
        : !t ? input(() => (P().min !== undefined ? `${fmtSI(P().min, '', 6, false)} to ${fmtSI(P().max, '', 6, false)}` : ''), (v) => { const m = v.match(/^(\S+)\s*(?:to|…|\.\.|–|-)\s*(\S+)$/), a = m ? parseSI(m[1]) : NaN, b = m ? parseSI(m[2]) : NaN; if (!v) put({ min: undefined, max: undefined }); else if (a < b) put({ min: a, max: b }); }, { label: 'Limits', ph: '0 to 100' }) : document.createElement('span');
      const unit = t ? document.createElement('span') : input(() => P().unit, (v) => put({ unit: v.replace(/[[\]]/g, '') }), { label: 'Unit', ph: 'V' });
      r.append(input(() => P().key, (v) => { if (/^[A-Za-z_]\w*$/.test(v)) this.peRename(P(), v); }, { label: 'Name in formulas', cls: 'mono' }), input(() => P().label, (v) => put({ label: v.replace(/=/g, '') || P().key }), { label: 'Label' }), kind, value, unit, limits, cross('Delete', () => this.peSet(PartText.drop(pe.text, P().line), 'form')));
      g2.append(r);
    });
    if (!def.props.length) g2.append(this.peHint('Values one can change on the board: a resistance, a supply, a mode.'));

    // Pins
    const g3 = group('Pins', ['Add', () => this.peAddPin()]);
    if (pins.length) g3.append(heads('pins', 'No.', 'Name', 'Kind', 'Side', 'Place', 'Bits', ''));
    pins.forEach((_, i) => {
      const P = () => now().geo.pins[i] || {}, put = (o) => line(P().line, PartText.pin({ ...P(), ...o }));
      const r = document.createElement('div'); r.className = 'pe-row pins';
      r.append(
        input(() => P().num, (v) => { if (v) put({ num: v.replace(/\s+/g, '') }); }, { label: 'Number' }),
        input(() => P().name, (v) => { if (v && !/\s/.test(v)) this.peRename(P(), v); }, { label: 'Name', cls: 'mono' }),
        pick(PE_KINDS.map((k) => ({ value: k, label: k[0].toUpperCase() + k.slice(1) })), () => (PE_KINDS.includes(P().kind) ? P().kind : 'passive'), (v) => put({ kind: v }), 'Kind'),
        pick([['left', 'Left'], ['right', 'Right'], ['top', 'Top'], ['bottom', 'Bottom'], ['at', 'Anywhere']].map(([value, label]) => ({ value, label })), () => P().side, (v) => { pe.formKey = null; put({ side: v, pos: v === 'at' ? null : this.peFreePos(v, P().pos || 2, P()) }); }, 'Side'),
        input(() => (P().side === 'at' ? `${P().x} ${P().y}` : P().pos), (v) => { const n = v.split(/[\s,]+/).map(Number); if (P().side === 'at' ? n.length === 2 && n.every(Number.isFinite) : n[0] >= 0) put(P().side === 'at' ? { x: n[0], y: n[1] } : { pos: Math.round(n[0]) }); }, { label: 'Position' }),
        input(() => P().w, (v) => { const n = Math.round(+v); if (n >= 1 && n <= 32) put({ w: n }); }, { label: 'Bits' }),
        cross('Delete', () => this.peSet(PartText.drop(pe.text, P().line), 'form')));
      g3.append(r);
    });

    // Behaviour
    const h = document.createElement('div'); h.className = 'pe-h';
    const t = document.createElement('h3'); t.textContent = 'Behaviour';
    h.append(t); host.append(h, pe.behaviour ||= this.peBehaviourBox());
    host.scrollTop = at;
  },
  peHint(s) { const p = document.createElement('p'); p.className = 'note'; p.textContent = s; return p; },
  peBehaviourBox() {
    const box = document.createElement('div'); box.className = 'group pe-group pe-beh';
    const seg = document.createElement('div'); seg.className = 'seg'; seg.dataset.seg = 'pesec'; seg.setAttribute('role', 'radiogroup');
    for (const s of ['logic', 'netlist', 'equations', 'memory', 'tests']) { const b = document.createElement('button'); b.dataset.value = s; b.textContent = PE_SECTION_NAMES[s]; b.setAttribute('role', 'radio'); b.onclick = () => this.segs.pesec(s); seg.append(b); }
    const say = document.createElement('p'); say.className = 'note'; say.id = 'pe-sec-note';
    const ta = document.createElement('textarea'); ta.id = 'pe-sec'; ta.className = 'pe-area'; ta.spellcheck = false; ta.wrap = 'off'; ta.setAttribute('autocapitalize', 'off'); ta.setAttribute('aria-label', 'Behaviour');
    ta.oninput = () => { this.peSet(PartText.setBody(this.pe.text, this.pe.sec, ta.value), 'form-text', 'sec' + this.pe.sec); this.peAreaSize(ta); };
    const ins = document.createElement('button'); ins.className = 'pill-btn quiet'; ins.id = 'pe-insert'; ins.textContent = 'Insert…';
    ins.onclick = () => this.pick(ins, PE_SNIPPETS[this.pe.sec].map(([label, value]) => ({ label, value })), null, (v) => { const b = PartText.body(this.pe.text, this.pe.sec); this.peSet(PartText.setBody(this.pe.text, this.pe.sec, b ? b + '\n' + v : v), 'insert'); });
    box.append(seg, say, ta, ins);
    return box;
  },
  peAreaSize(ta) { ta.rows = Math.min(24, Math.max(5, ta.value.split('\n').length + 1)); },
  peBehaviour() {
    const pe = this.pe, ta = $('#pe-sec');
    if (!ta || pe.left !== 'form') return;
    this.setSeg('pesec', pe.sec);
    const body = PartText.body(pe.text, pe.sec);
    if (document.activeElement !== ta || ta.value.replace(/^\n+|\s+$/g, '') !== body) ta.value = body;
    this.peAreaSize(ta);
    $('#pe-sec-note').textContent = { logic: 'What each output pin is, worked out from the inputs: Y = !(A & B)', netlist: 'The part made of other parts: type, name, then what each of its terminals is connected to.', equations: 'Voltages and currents as formulas: V(OUT, GND) = 2 * V(IN)', memory: 'Tables of numbers, and memories the logic writes to.', tests: 'What must come of what: the app tries out every line.' }[pe.sec];
  },
  /** A pin or a parameter gets another name, wherever the file uses it. */
  peRename(p, name) {
    const pe = this.pe, was = p.name ?? p.key, isPin = p.name !== undefined;
    if (name === was) return;
    let text = PartText.set(pe.text, p.line, isPin ? PartText.pin({ ...p, name }) : PartText.param({ ...p, key: name }));
    const others = pe.r.def.geo.pins.filter((q) => q.name === was).length;
    if (!isPin || others === 1) {
      const quote = (n) => (/^~?\w+$/.test(n) && !/^\d+\.?\d*[pnuµmkMG]?$/.test(n) ? n : '`' + n + '`');
      const esc = was.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), re = new RegExp('`' + esc + '`|(?<![\\w`~."])' + esc + '(?![\\w`"])', 'g');
      for (const s of ['logic', 'netlist', 'equations', 'tests']) {
        const body = PartText.body(text, s);
        if (!body) continue;
        /* (in a netlist: the type and the part's name stay, and so do the names of the values set) */
        const swap = (x) => x.replace(re, () => (s === 'netlist' ? name : quote(name)));
        const out = body.split('\n').map((l) => (s !== 'netlist' ? swap(l) : l.replace(/^(\s*(?:[-*]\s+)?(?:"[^"]*"|\S+)\s+\S+)(.*)$/, (_, a, b) => a + (isPin ? b.replace(/(^|\s)([^\s={]+)(?=\s|$)/g, (m, sp, w) => sp + (unquote(w) === was ? name : w)) : b.replace(/\{[^}]*\}/g, swap))))).join('\n');
        if (out !== body) text = PartText.setBody(text, s, out);
      }
      if (!isPin && pe.r.meta.label) text = setPartMeta(text, 'label', pe.r.meta.label.replaceAll(`{${was}}`, `{${name}}`));
    }
    this.peSet(text, 'form');
  },
  /** The nearest free place on a side. */
  peFreePos(side, want, but = null) {
    const used = new Set(this.pe.r.def.geo.pins.filter((p) => p.side === side && p.line !== but?.line).map((p) => p.pos));
    if (!used.has(want)) return want;
    for (let d = 1; d < 200; d++) for (const n of [want + d, want - d]) if (n > 0 && !used.has(n)) return n;
    return want;
  },
  peAddPin(side = null, pos = null) {
    const pe = this.pe, pins = pe.r.def.geo.pins, nums = new Set(pins.map((p) => p.num)), names = new Set(pins.map((p) => p.name));
    let n = 1, k = 1;
    while (nums.has(String(n))) n++;
    while (names.has('P' + k)) k++;
    if (!side) { const c = (s) => pins.filter((p) => p.side === s).length; side = c('left') <= c('right') ? 'left' : 'right'; const l = pins.filter((p) => p.side === side).map((p) => p.pos); pos = l.length ? Math.max(...l) + 2 : 2; }
    const p = { num: n, name: 'P' + k, w: 1, side, pos: side === 'at' ? null : this.peFreePos(side, pos), kind: 'passive', x: 0, y: 0, ...(side === 'at' ? pos : {}) };
    const o = PartText.add(pe.text, 'pins', PartText.pin(p));
    pe.sel = o.line;
    this.peSet(o.text, 'draw');
  },

  /* ================= drawing ================= */
  peTool(id) {
    const pe = this.pe;
    pe.tool = id; pe.points = null;
    if (id !== 'select') pe.sel = null;
    for (const b of $('#pe-tools').children) b.setAttribute('aria-pressed', String(b.dataset.tool === id));
    $('#pe-canvas').style.cursor = pe.right === 'draw' && id !== 'select' ? 'crosshair' : 'default';
    this.peProps(); this.peDraw();
  },
  /** The thing selected: { pin } or { cmd }, by its line in the file. */
  peSelected() {
    const pe = this.pe, G = pe.r?.def.geo;
    if (!pe.sel || !G) return {};
    return { pin: G.pins.find((p) => p.line === pe.sel), cmd: G.cmds.find((c) => c.line === pe.sel) };
  },
  /** Where the part is on the canvas: kept still while something is dragged. */
  peView(W, H) {
    const pe = this.pe, G = pe.r.def.geo;
    if (pe.drag && pe.view) return pe.view;
    const b = pe.r.def.box, room = pe.right === 'try' ? 4.5 : 2.2, x1 = Math.min(b[0] + G.ox, -2) - room, y1 = Math.min(b[1] + G.oy, -2) - 1.6, x2 = Math.max(b[2] + G.ox, G.W + 2) + room, y2 = Math.max(b[3] + G.oy, G.H + 2) + 1.6;
    const s = Math.min(W / (x2 - x1), H / (y2 - y1), 34);
    return (pe.view = { s, x: W / 2 - ((x1 + x2) / 2) * s, y: H / 2 - ((y1 + y2) / 2) * s });
  },
  peDraw() {
    const pe = this.pe, cv = $('#pe-canvas');
    if (!pe.r?.def || !cv.clientWidth) return;
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const ctx = cv.getContext('2d'), { def } = pe.r, G = def.geo, v = this.peView(W, H), bg = this.canvasColor(), dark = isDarkColor(bg);
    const ink = dark ? { fg: '#f5f5f7', muted: '#a1a1a6', wire: '#a1a1a6' } : { fg: '#1d1d1f', muted: '#6e6e73', wire: '#6e6e73' }, accent = getComputedStyle(cv).getPropertyValue('--accent').trim() || '#0a84ff';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const live = pe.right === 'try' && pe.bench;
    if (!live) {
      ctx.fillStyle = dark ? 'rgba(235,235,245,0.22)' : 'rgba(60,60,67,0.25)';
      for (let x = Math.ceil(-v.x / v.s); x * v.s + v.x < W; x++) for (let y = Math.ceil(-v.y / v.s); y * v.s + v.y < H; y++) ctx.fillRect(x * v.s + v.x - 0.6, y * v.s + v.y - 0.6, 1.2, 1.2);
    }
    ctx.save();
    ctx.translate(v.x, v.y); ctx.scale(v.s, v.s); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (!live && !G.cmds.some((c) => c.op === 'box')) { ctx.setLineDash([0.3, 0.3]); ctx.strokeStyle = ink.muted; ctx.lineWidth = 1 / v.s; ctx.strokeRect(0, 0, G.W, G.H); ctx.setLineDash([]); }
    ctx.save();
    ctx.translate(G.ox, G.oy);
    const fake = Object.create(this.editor), sim = live ? pe.bench.sim : { V: () => 0 };
    fake.colors = { ...this.editor.colors, ...ink, bg }; fake.rgb = { ...this.editor.rgb, wire: hexToRgb(ink.wire) }; fake.print = false; fake.vr = 5;
    fake.app = { settings: { voltColors: !!live }, simActive: !!live, sim, shown: live ? { sim } : null, eyes: { sim } };
    const g = this.editor.makeG.call(fake, ctx), c = { id: 'pe', type: BENCH_TYPE, x: 0, y: 0, rot: 0, props: live ? pe.bench.comp.props : propsFrom(def) };
    g.lw = Math.max(0.1, 1.5 / v.s); g.c = c; g.el = live ? pe.bench.el : null; g.sel = false;
    if (!live) { g.tc = () => ink.fg; g.grad = () => ink.fg; }
    try { def.draw(g, c, g.el, live ? sim.S : null); } catch { /* as far as it goes */ }
    ctx.restore();
    if (live) this.peLive(ctx, v, ink, accent, dark);
    else this.peHandles(ctx, v, ink, accent, bg);
    ctx.restore();
  },
  peDot(ctx, v, x, y, r, fill, stroke) { ctx.beginPath(); ctx.arc(x, y, r / v.s, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.8 / v.s; ctx.stroke(); } },
  peHandles(ctx, v, ink, accent, bg) {
    const pe = this.pe, G = pe.r.def.geo, { pin, cmd } = this.peSelected();
    for (const p of G.pins) this.peDot(ctx, v, p.x, p.y, p === pin ? 6 : 3.6, p === pin ? accent : bg, p === pin ? null : ink.fg);
    if (cmd) {
      ctx.strokeStyle = accent; ctx.lineWidth = 2 / v.s;
      const a = cmd.v;
      if (cmd.op === 'box') ctx.strokeRect(0, 0, G.W, G.H);
      else if (cmd.op === 'text') { const b = this.peTextBox(cmd); ctx.strokeRect(b[0], b[1], b[2] - b[0], b[3] - b[1]); }
      else if (a) {
        ctx.beginPath();
        if (cmd.op === 'rect') ctx.rect(a[0], a[1], a[2] - a[0], a[3] - a[1]);
        else if (cmd.op === 'circle') ctx.arc(a[0], a[1], a[2], 0, Math.PI * 2);
        else if (cmd.op === 'arc') ctx.arc(a[0], a[1], a[2], (a[3] * Math.PI) / 180, (a[4] * Math.PI) / 180);
        else { for (let i = 0; i < a.length; i += 2) ctx.lineTo(a[i], a[i + 1]); if (cmd.op === 'poly') ctx.closePath(); }
        ctx.stroke();
      }
      for (const [x, y] of this.pePoints(cmd)) this.peDot(ctx, v, x, y, 5, bg, accent);
    }
    const q = pe.points;                                        // (a line or a polygon under way, or a shape being pulled)
    if (q) { ctx.strokeStyle = accent; ctx.lineWidth = 2 / v.s; ctx.beginPath(); for (const [x, y] of [...q, ...(pe.hover ? [pe.hover] : [])]) ctx.lineTo(x, y); ctx.stroke(); for (const [x, y] of q) this.peDot(ctx, v, x, y, 4, accent); }
    else if (pe.hover && ['line', 'poly'].includes(pe.tool)) this.peDot(ctx, v, ...pe.hover, 4, accent);
    if (pe.tool === 'pin' && pe.hoverPin) { const p = pe.hoverPin; ctx.strokeStyle = accent; ctx.lineWidth = 2 / v.s; ctx.beginPath(); ctx.moveTo(p.ex, p.ey); ctx.lineTo(p.x, p.y); ctx.stroke(); this.peDot(ctx, v, p.x, p.y, 5, accent); }
  },
  peTextBox(c) { const w = textW(c.s, c.size), x = c.align === 'left' ? c.x : c.align === 'right' ? c.x - w : c.x - w / 2; return [x - 0.15, c.y - c.size * 0.7, x + w + 0.15, c.y + c.size * 0.7]; },
  /** The points of a shape one can take hold of. */
  pePoints(c) {
    const a = c.v, G = this.pe.r.def.geo;
    if (c.op === 'box') return [[G.W, G.H]];
    if (c.op === 'rect') return [[a[0], a[1]], [a[2], a[1]], [a[2], a[3]], [a[0], a[3]]];
    if (c.op === 'circle') return [[a[0] + a[2], a[1]]];
    if (c.op === 'arc') return [3, 4].map((i) => [a[0] + a[2] * Math.cos((a[i] * Math.PI) / 180), a[1] + a[2] * Math.sin((a[i] * Math.PI) / 180)]);
    if (c.op === 'line' || c.op === 'poly') { const o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i], a[i + 1]]); return o; }
    return [];
  },
  /** A shape with its point k somewhere else. */
  pePull(c, k, x, y) {
    const a = c.v && [...c.v];
    if (c.op === 'rect') { if (k === 0 || k === 3) a[0] = x; else a[2] = x; if (k < 2) a[1] = y; else a[3] = y; }
    else if (c.op === 'circle') a[2] = Math.max(0.25, Math.round(Math.hypot(x - a[0], y - a[1]) * 4) / 4);
    else if (c.op === 'arc') { a[3 + k] = (Math.round((Math.atan2(y - a[1], x - a[0]) * 180) / Math.PI / 5) * 5 + 360) % 360; a[2] = Math.max(0.25, Math.round(Math.hypot(x - a[0], y - a[1]) * 4) / 4); }
    else { a[2 * k] = x; a[2 * k + 1] = y; }
    return { ...c, v: a };
  },
  peShift(c, dx, dy) {
    if (c.op === 'text') return { ...c, x: c.x + dx, y: c.y + dy };
    if (!c.v) return c;
    const n = c.op === 'circle' || c.op === 'arc' ? 2 : c.v.length;
    return { ...c, v: c.v.map((q, i) => (i < n ? q + (i % 2 ? dy : dx) : q)) };
  },
  peAt(e) { const r = $('#pe-canvas').getBoundingClientRect(), v = this.pe.view; return [(e.clientX - r.left - v.x) / v.s, (e.clientY - r.top - v.y) / v.s]; },
  /** Which shape is under a point: the one drawn last. */
  peHit(x, y, tol) {
    const G = this.pe.r.def.geo;
    const seg = (x1, y1, x2, y2) => { const L = (x2 - x1) ** 2 + (y2 - y1) ** 2, t = L ? clamp(((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / L, 0, 1) : 0; return Math.hypot(x - x1 - t * (x2 - x1), y - y1 - t * (y2 - y1)); };
    for (const c of [...G.cmds].reverse()) {
      const a = c.v;
      if (!c.line) continue;
      if (c.op === 'text') { const b = this.peTextBox(c); if (x > b[0] && x < b[2] && y > b[1] && y < b[3]) return c; continue; }
      if (c.op === 'rect' && x > Math.min(a[0], a[2]) - tol && x < Math.max(a[0], a[2]) + tol && y > Math.min(a[1], a[3]) - tol && y < Math.max(a[1], a[3]) + tol) return c;
      if (c.op === 'circle' && Math.hypot(x - a[0], y - a[1]) < a[2] + tol) return c;
      if (c.op === 'arc' && Math.abs(Math.hypot(x - a[0], y - a[1]) - a[2]) < tol) { const d = ((Math.atan2(y - a[1], x - a[0]) * 180) / Math.PI + 360) % 360, from = ((a[3] % 360) + 360) % 360, to = ((a[4] % 360) + 360) % 360; if (from < to ? d >= from - 8 && d <= to + 8 : d >= from - 8 || d <= to + 8) return c; }
      if (c.op === 'line' || c.op === 'poly') { const n = a.length, last = c.op === 'poly' ? n : n - 2; for (let i = 0; i < last; i += 2) if (seg(a[i], a[i + 1], a[(i + 2) % n], a[(i + 3) % n]) < tol) return c; if (c.op === 'poly') { let on = false; for (let i = 0, j = n - 2; i < n; j = i, i += 2) if (a[i + 1] > y !== a[j + 1] > y && x < ((a[j] - a[i]) * (y - a[i + 1])) / (a[j + 1] - a[i + 1]) + a[i]) on = !on; if (on) return c; } }
      if (c.op === 'box' && x > 0 && x < G.W && y > 0 && y < G.H) return c;
    }
    return null;
  },
  /** The place on the body's edge nearest to a point. */
  peSide(x, y, G) {
    const d = { left: Math.abs(x) + Math.max(0, -y, y - G.H), right: Math.abs(x - G.W) + Math.max(0, -y, y - G.H), top: Math.abs(y) + Math.max(0, -x, x - G.W), bottom: Math.abs(y - G.H) + Math.max(0, -x, x - G.W) };
    const side = Object.keys(d).reduce((a, b) => (d[b] < d[a] ? b : a)), up = side === 'left' || side === 'right', pos = Math.max(1, Math.round(up ? y : x));
    return { side, pos, x: side === 'left' ? -2 : side === 'right' ? G.W + 2 : pos, y: side === 'top' ? -2 : side === 'bottom' ? G.H + 2 : pos, ex: side === 'left' ? 0 : side === 'right' ? G.W : pos, ey: side === 'top' ? 0 : side === 'bottom' ? G.H : pos };
  },
  peDown(e) {
    const pe = this.pe, cv = $('#pe-canvas');
    if (e.button > 0 || !pe.view) return;
    cv.focus({ preventScroll: true });
    const [x, y] = this.peAt(e), G = pe.r.def.geo, tol = (e.pointerType === 'touch' ? 16 : 9) / pe.view.s, snap = (q) => Math.round(q * 2) / 2;
    if (pe.right === 'try') return;
    e.preventDefault();
    cv.setPointerCapture?.(e.pointerId);
    if (pe.tool === 'pin') { const p = this.peSide(x, y, G); this.peTool('select'); this.peAddPin(p.side, p.pos); return; }
    if (pe.tool === 'text') { this.peTool('select'); this.peAddShape({ op: 'text', s: 'Text', x: snap(x), y: snap(y), size: 0.8, align: 'center' }); $('#pe-props input')?.select(); return; }
    if (pe.tool === 'line' || pe.tool === 'poly') {
      const q = (pe.points ||= []), n = [snap(x), snap(y)], l = q[q.length - 1];
      if (l && l[0] === n[0] && l[1] === n[1]) { this.peFinish(); return; }
      if (pe.tool === 'poly' && q.length > 2 && q[0][0] === n[0] && q[0][1] === n[1]) { this.peFinish(); return; }
      q.push(n); pe.drag = { kind: 'points', from: n };
      this.peProps(); this.peDraw(); return;
    }
    if (pe.tool !== 'select') { pe.drag = { kind: 'new', op: pe.tool, from: [snap(x), snap(y)] }; pe.points = [[snap(x), snap(y)]]; return; }
    const sel = this.peSelected();
    if (sel.cmd) { const k = this.pePoints(sel.cmd).findIndex(([a, b]) => Math.hypot(a - x, b - y) < tol); if (k >= 0) { pe.drag = { kind: 'pull', k, cmd: sel.cmd }; return; } }
    let pin = null, best = tol * 1.3;
    for (const p of G.pins) { const d = Math.min(Math.hypot(p.x - x, p.y - y), p.side === 'at' ? Infinity : Math.hypot((p.x + p.ex) / 2 - x, (p.y + p.ey) / 2 - y)); if (d < best) { best = d; pin = p; } }
    if (pin) { pe.sel = pin.line; pe.drag = { kind: 'pin', pin, geo: G }; }
    else { const c = this.peHit(x, y, tol); pe.sel = c?.line || null; if (c && c.op !== 'box' && c.op !== 'builtin') pe.drag = { kind: 'move', cmd: c, from: [x, y] }; }
    this.peProps(); this.peDraw();
  },
  peMove(e) {
    const pe = this.pe, d = pe.drag;
    if (!pe.view) return;
    if (pe.right === 'try') { $('#pe-canvas').style.cursor = this.peChip(...this.peAt(e), 3 / pe.view.s) ? 'pointer' : 'default'; return; }
    const [x, y] = this.peAt(e), fine = e.altKey ? 20 : 2, snap = (q) => Math.round(q * fine) / fine, put = (s) => this.peSet(PartText.set(pe.text, pe.sel, s), 'draw', 'drag' + pe.sel);
    pe.hover = [snap(x), snap(y)]; pe.hoverPin = pe.tool === 'pin' ? this.peSide(x, y, pe.r.def.geo) : null;
    if (!d) { if (pe.tool !== 'select') this.peDraw(); return; }
    if (d.kind === 'pin') {
      if (d.pin.side === 'at') { put(PartText.pin({ ...d.pin, x, y })); return; }
      const to = this.peSide(x, y, d.geo), at = pe.r.def.geo.pins.some((p) => p.line !== d.pin.line && p.side === to.side && p.pos === to.pos);
      if (!at) put(PartText.pin({ ...d.pin, side: to.side, pos: to.pos }));
    } else if (d.kind === 'pull') {
      if (d.cmd.op === 'box') {
        const G = pe.r.def.geo, need = (a, b) => Math.max(2, ...G.pins.filter((p) => p.side === a || p.side === b).map((p) => p.pos + 1));
        this.peSet(setPartMeta(pe.text, 'size', `${Math.max(need('top', 'bottom'), Math.round(x))} x ${Math.max(need('left', 'right'), Math.round(y))}`), 'draw', 'size');
        pe.sel = this.pe.r.def.geo.cmds.find((c) => c.op === 'box')?.line || null;
      } else put(PartText.shape(this.pePull(d.cmd, d.k, snap(x), snap(y))));
    } else if (d.kind === 'move') put(PartText.shape(this.peShift(d.cmd, snap(x - d.from[0]), snap(y - d.from[1]))));
    else this.peDraw();
  },
  peUp() {
    const pe = this.pe, d = pe.drag, h = pe.hover;
    pe.drag = null;
    if (!d) return;
    if (d.kind === 'new') {
      const [a, b] = d.from, [x, y] = h || d.from, moved = Math.hypot(x - a, y - b) >= 0.5, r = Math.max(0.5, Math.round(Math.hypot(x - a, y - b) * 2) / 2);
      pe.points = null;
      this.peTool('select');
      this.peAddShape(d.op === 'rect' ? { op: 'rect', v: moved ? [Math.min(a, x), Math.min(b, y), Math.max(a, x), Math.max(b, y)] : [a, b, a + 2, b + 1] } : { op: d.op, v: d.op === 'arc' ? [a, b, moved ? r : 1, 180, 0] : [a, b, moved ? r : 1] });
      return;
    }
    if (d.kind === 'points') { if (h && Math.hypot(h[0] - d.from[0], h[1] - d.from[1]) >= 0.5) { pe.points.push(h); if (pe.tool === 'line' && pe.points.length === 2) { this.peFinish(); return; } } }      // (pulled in one go)
    this.peDraw();
  },
  /** The line or polygon under way is done. */
  peFinish() {
    const pe = this.pe, q = pe.points, op = pe.tool;
    if (!q || (op !== 'line' && op !== 'poly')) return;
    pe.points = null; pe.drag = null;
    if (q.length < (op === 'poly' ? 3 : 2)) { this.peDraw(); return; }
    this.peTool('select');
    this.peAddShape({ op, v: q.flat() });
  },
  peAddShape(c) {
    const pe = this.pe;
    let text = pe.text;
    if (!splitPart(text).heads.symbol) text = PartText.setBody(text, 'symbol', 'box');       // (it was only the box, unsaid)
    const o = PartText.add(text, 'symbol', PartText.shape(c));
    pe.sel = o.line;
    this.peSet(o.text, 'draw');
  },
  peDelete() {
    const pe = this.pe;
    if (!pe.sel) return;
    const n = pe.sel;
    pe.sel = null;
    this.peSet(PartText.drop(pe.text, n), 'draw');
  },
  peKey(e) {
    const pe = this.pe, step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], { pin, cmd } = this.peSelected();
    if (e.key === 'Escape' && (pe.points || pe.sel || pe.tool !== 'select')) { e.preventDefault(); e.stopPropagation(); pe.sel = null; pe.drag = null; this.peTool('select'); return; }
    if (e.key === 'Enter' && pe.points) { e.preventDefault(); this.peFinish(); return; }
    if (pe.right !== 'draw') return;
    e.stopPropagation();
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); this.peDelete(); }
    else if (step && (pin || cmd)) {
      e.preventDefault();
      if (pin) { const up = pin.side === 'left' || pin.side === 'right', d = step[up ? 1 : 0]; if (pin.side !== 'at' && !d) return; this.peSet(PartText.set(pe.text, pe.sel, PartText.pin(pin.side === 'at' ? { ...pin, x: pin.x + step[0], y: pin.y + step[1] } : { ...pin, pos: Math.max(1, pin.pos + d) })), 'draw', 'keys' + pe.sel); }
      else this.peSet(PartText.set(pe.text, pe.sel, PartText.shape(this.peShift(cmd, step[0] / 2, step[1] / 2))), 'draw', 'keys' + pe.sel);
    }
  },
  /** Under the drawing: what is selected, and its values. */
  peProps() {
    const pe = this.pe, host = $('#pe-props');
    if (pe.right !== 'draw' || !pe.r) return;
    const { pin, cmd } = this.peSelected(), sig = pe.sel && (pin || cmd) ? `${pe.sel}/${pin ? 'pin' + (pin.side === 'at') : cmd.op}` : 'none/' + pe.tool + !!pe.points;
    if (host.dataset.sig === sig && host.contains(document.activeElement)) return;
    host.dataset.sig = sig; host.textContent = '';
    const put = (s) => this.peSet(PartText.set(pe.text, pe.sel, s), 'draw'), cur = () => this.peSelected();
    const field = (label, value, f, w) => { const l = document.createElement('label'), s = document.createElement('span'), i = document.createElement('input'); s.textContent = label; i.type = 'text'; i.className = 'field'; i.value = value; i.spellcheck = false; if (w) i.style.width = w; i.onchange = () => { const v = i.value.trim(); i.blur(); f(v); }; i.onkeydown = (e) => { if (e.key === 'Enter') i.blur(); }; l.append(s, i); host.append(l); return i; };
    const button = (label, f, cls = '') => { const b = document.createElement('button'); b.className = 'pill-btn quiet ' + cls; b.textContent = label; b.onclick = f; host.append(b); };
    if (pin) {
      field('Number', pin.num, (v) => { if (v) put(PartText.pin({ ...cur().pin, num: v.replace(/\s+/g, '') })); }, '3.2rem');
      field('Name', pin.name, (v) => { if (v && !/\s/.test(v)) this.peRename(cur().pin, v); }, '6rem');
      field('Bits', pin.w, (v) => { const n = Math.round(+v); if (n >= 1 && n <= 32) put(PartText.pin({ ...cur().pin, w: n })); }, '3.2rem');
      const l = document.createElement('label'), s = document.createElement('span'); s.textContent = 'Kind';
      l.append(s, this.dropdown(PE_KINDS.map((k) => ({ value: k, label: k[0].toUpperCase() + k.slice(1) })), PE_KINDS.includes(pin.kind) ? pin.kind : 'passive', (v) => put(PartText.pin({ ...cur().pin, kind: v })))); host.append(l);
      button(pin.side === 'at' ? 'Put it on the edge' : 'Put it anywhere', () => { const p = cur().pin, G = pe.r.def.geo, t = this.peSide(p.x, p.y, G); put(PartText.pin(p.side === 'at' ? { ...p, side: t.side, pos: this.peFreePos(t.side, t.pos, p) } : { ...p, side: 'at' })); });
      button('Delete', () => this.peDelete(), 'danger');
    } else if (cmd) {
      if (cmd.op === 'text') {
        field('Text', cmd.s, (v) => { if (v) put(PartText.shape({ ...cur().cmd, s: v })); }, '9rem');
        field('Size', r2(cmd.size), (v) => { if (+v > 0) put(PartText.shape({ ...cur().cmd, size: +v })); }, '3.2rem');
        const l = document.createElement('label'), s = document.createElement('span'); s.textContent = 'Align';
        l.append(s, this.dropdown([['left', 'Left'], ['center', 'Center'], ['right', 'Right']].map(([value, label]) => ({ value, label })), cmd.align, (v) => put(PartText.shape({ ...cur().cmd, align: v })))); host.append(l);
      } else if (cmd.op === 'box') {
        const G = pe.r.def.geo;
        field('Width', G.W, (v) => { if (+v >= 1) this.peSet(setPartMeta(pe.text, 'size', `${Math.round(+v)} x ${pe.r.def.geo.H}`), 'draw'); }, '3.2rem');
        field('Height', G.H, (v) => { if (+v >= 1) this.peSet(setPartMeta(pe.text, 'size', `${pe.r.def.geo.W} x ${Math.round(+v)}`), 'draw'); }, '3.2rem');
        if (G.sized) button('Fit to its pins', () => this.peSet(setPartMeta(pe.text, 'size', ''), 'draw'));
      }
      if (cmd.v || cmd.op === 'text') button('Duplicate', () => this.peAddShape(this.peShift(cur().cmd, 1, 1)));
      button('Delete', () => this.peDelete(), 'danger');
    } else host.append(this.peHint(pe.points ? 'Tap to add points; tap the last one again (or press Enter) to finish.' : { select: 'Drag the pins and shapes. Tap one to change it.', pin: 'Tap where the pin goes.', text: 'Tap where the text goes.', line: 'Drag a line, or tap its points one after another.', poly: 'Tap its corners one after another; tap the last one again to finish.' }[pe.tool] || 'Drag to draw it.'));
  },

  /* ================= trying it out ================= */
  peBench() {
    const pe = this.pe, def = pe.r.def; pe.field?.done(false);
    for (const p of pe.bench?.pins || []) pe.drives.set(p.name, p.drive);
    const was = pe.bench?.comp.props;
    TYPES[BENCH_TYPE] = def;
    // (what was on the pins stays there; inputs of logic start as a 0)
    const drives = new Map();
    def.geo.pins.forEach((p, k) => {
      const kept = pe.drives.get(p.name), usual = PartBench.usual(p);
      drives.set(p.name, kept && (p.w > 1) === (kept.w > 1) ? kept : usual.kind === 'open' && def.digits.has(k) && !def.driven.has(k) ? { kind: 'logic', v: 0, w: p.w } : usual);
    });
    // (two pins and nothing said of them: 5 V across them)
    if (drives.size === 2 && !pe.drives.size && [...drives.values()].every((d) => d.kind === 'open')) { const [a, b] = drives.keys(); drives.set(a, { kind: 'volts', v: 5 }); drives.set(b, { kind: 'ground' }); }
    // (an output has what the part gives it: at most a resistor hangs on it)
    def.geo.pins.forEach((p, k) => { if (def.outs.has(k) && !['open', 'load'].includes(drives.get(p.name)?.kind)) drives.set(p.name, { kind: 'open' }); });
    try {
      pe.bench = new PartBench(def, { drives });
      pe.bench.sim.dt = pe.span / 1000;
      for (const p of def.props) if (was && typeof was[p.key] === typeof p.def && (p.type !== 'select' || p.options.includes(was[p.key]))) pe.bench.comp.props[p.key] = pe.propsSet?.has(p.key) ? was[p.key] : p.def;
      if (pe.propsSet?.size) pe.bench.build();
    } catch (e) { pe.bench = null; $('#pe-pins').replaceChildren(this.peHint(e.message || String(e))); return; }
    this.peClearWaves(); this.pePins(); this.peRunButton();
    if (!pe.loop) { pe.loop = true; requestAnimationFrame(() => this.peLoop()); }
  },
  peRunButton() { const b = $('#pe-run'), on = this.pe.running; b.innerHTML = on ? ICONS.pause : ICONS.play; b.title = on ? 'Pause' : 'Run'; b.setAttribute('aria-label', b.title); },
  peLoop() {
    const pe = this.pe;
    if (!pe.bench || pe.right !== 'try' || !$('#parteditor').classList.contains('open')) { pe.loop = false; if (!$('#parteditor').classList.contains('open')) { pe.bench = null; delete TYPES[BENCH_TYPE]; } return; }
    if (pe.running && !pe.bench.sim.error) {
      const until = performance.now() + 9;
      for (let i = 0; i < 6 && performance.now() < until; i++) { if (!pe.bench.step()) break; pe.bench.refresh(); this.peSample(); }
    }
    pe.frame = (pe.frame || 0) + 1;
    if (pe.frame % 2 === 0) { this.peDraw(); this.peWaves(); }
    if (pe.frame % 8 === 0) this.peRead2();
    requestAnimationFrame(() => this.peLoop());
  },
  /** The pins: what is on each, and what it reads. */
  pePins() {
    const pe = this.pe, host = $('#pe-pins'), B = pe.bench;
    host.textContent = ''; pe.reads = [];
    const set = (p, d) => { B.set(p.name, { ...d, w: p.w }); pe.drives.set(p.name, B.pin(p.name).drive); };
    for (const p of B.pins) {
      const r = document.createElement('div'); r.className = 'pe-row try';
      const n = document.createElement('b'); n.dataset.l10n = 'off'; n.textContent = p.name;
      const out = pe.r.def.outs.has(p.k), kinds = out ? [['open', 'Output'], ...(p.w > 1 ? [] : [['load', 'Resistor to ground'], ['pull', 'Resistor to 5 V']])] : p.w > 1 ? [['open', 'Not connected'], ['logic', 'Number']] : [['open', 'Not connected'], ['logic', 'Logic level'], ['volts', 'Voltage'], ['ground', 'Ground'], ['clock', 'Clock'], ['sine', 'Sine'], ['load', 'Resistor to ground'], ['pull', 'Resistor to 5 V'], ['amps', 'Current']];
      const d = p.drive, val = document.createElement('span'); val.className = 'pe-val';
      const num = (v, unit, f, o) => val.append(this.numberInput(v, unit, f, o));
      if (d.kind === 'logic' && p.w > 1) { const i = document.createElement('input'); i.className = 'field mono'; i.type = 'text'; i.value = '0x' + (d.v || 0).toString(16).toUpperCase(); i.setAttribute('aria-label', 'Number'); i.onchange = () => { const v = busNumber(i.value); if (v !== null) set(p, { ...p.drive, v: bitsExact(v, 0, p.w) }); i.value = '0x' + p.drive.v.toString(16).toUpperCase(); }; i.onkeydown = (e) => { if (e.key === 'Enter') i.blur(); }; val.append(i); }
      else if (d.kind === 'logic') val.append(this.toggle(d.v, (v) => set(p, { ...p.drive, v: +v })));
      else if (d.kind === 'volts') num(d.v, 'V', (v) => set(p, { ...p.drive, v }));
      else if (d.kind === 'amps') num(d.v, 'A', (v) => set(p, { ...p.drive, v }));
      else if (d.kind === 'load') num(d.r, 'Ω', (x) => set(p, { ...p.drive, r: x }), { min: 1e-3 });
      else if (d.kind === 'clock') num(d.f, 'Hz', (f) => set(p, { ...p.drive, f }), { min: 1e-6 });
      else if (d.kind === 'sine') { num(d.amp, 'V', (amp) => set(p, { ...p.drive, amp })); num(d.f, 'Hz', (f) => set(p, { ...p.drive, f }), { min: 1e-6 }); }
      const dd = this.dropdown(kinds.map(([value, label]) => ({ value, label })), d.kind === 'load' && d.to ? 'pull' : d.kind, (k) => {
        const f = +(5 / pe.span).toPrecision(1);
        set(p, { open: { kind: 'open' }, logic: { kind: 'logic', v: 0 }, volts: { kind: 'volts', v: 5 }, ground: { kind: 'ground' }, clock: { kind: 'clock', f }, sine: { kind: 'sine', f, amp: 1 }, load: { kind: 'load', r: 1000 }, pull: { kind: 'load', r: 1000, to: 5 }, amps: { kind: 'amps', v: 1e-3 } }[k]);
        this.pePins();
      });
      const read = document.createElement('output'); read.dataset.l10n = 'off';
      pe.reads.push(() => { const i = p.w > 1 ? null : B.I(p.name); read.textContent = B.text(p.name) + (i === null || Math.abs(i) < 1e-8 ? '' : ` · ${fmtSI(i, 'A')}`); });
      r.append(n, dd, val, read); host.append(r);
    }
    // The part's own values
    const ph = $('#pe-params'), props = pe.r.def.props;
    ph.textContent = ''; ph.hidden = !props.length;
    pe.propsSet ||= new Set();
    const put = (p, v) => { pe.propsSet.add(p.key); B.param(p.key, v); };
    for (const p of props) {
      const r = document.createElement('div'); r.className = 'pe-row try';
      const n = document.createElement('b'); n.dataset.l10n = 'off'; n.textContent = p.label;
      const v = B.comp.props[p.key], val = document.createElement('span'); val.className = 'pe-val';
      if (p.type === 'bool') val.append(this.toggle(v, (x) => put(p, x)));
      else if (p.type === 'select') val.append(this.dropdown(p.options.map((o) => ({ value: o, label: o })), v, (x) => put(p, x)));
      else if (p.type === 'text') { const i = document.createElement('input'); i.className = 'field'; i.type = 'text'; i.value = v; i.onchange = () => put(p, i.value); val.append(i); }
      else val.append(this.numberInput(v, p.unit, (x) => put(p, clamp(x, p.min ?? -Infinity, p.max ?? Infinity))));
      r.append(n, val); ph.append(r);
    }
    this.peRead2();
  },
  peRead2() {
    const pe = this.pe, B = pe.bench;
    for (const f of pe.reads || []) f();
    const e = $('#pe-try-error'); e.hidden = !B.sim.error; e.textContent = B.sim.error || '';
  },
  /** What a click on a pin's value does: 'turn' (a level: over), 'type' (another value is written), or nothing (an output: that is up to the part). */
  peAct(p) {
    const { def } = this.pe.r, d = p.drive; if (def.outs.has(p.k)) return null;
    if (p.w > 1) return 'type'; return d.kind === 'logic' || (d.kind === 'open' && def.digits.has(p.k)) ? 'turn' : 'type';
  },
  /** The value beside a pin that is at a place of the picture, if it can be changed: { p, x, y, w, h }. slack: how far beside it still counts. */
  peChip(x, y, slack = 0) {
    const away = (c) => Math.hypot(x - c.x - c.w / 2, y - c.y - c.h / 2);
    return (this.pe.chips || []).filter((c) => x > c.x - slack && x < c.x + c.w + slack && y > c.y - slack && y < c.y + c.h + slack && this.peAct(c.p)).sort((a, b) => away(a) - away(b))[0] || null;
  },
  /** A click on a pin's value: a level is turned over, anything else can be written there. */
  peTap(x, y, slack) {
    const pe = this.pe, B = pe.bench, c = B && this.peChip(x, y, slack); if (!c) return;
    if (this.peAct(c.p) === 'type') { this.peWrite(c); return; }
    this.pePut(c.p, { kind: 'logic', v: c.p.drive.kind === 'open' ? 1 : 1 - c.p.drive.v }); this.pePins();
  },
  pePut(p, d) { const { bench: B, drives } = this.pe; B.set(p.name, { ...d, w: p.w }); drives.set(p.name, B.pin(p.name).drive); },
  /** A field over a pin's value: of what is on it already, or a voltage where there is nothing yet. Enter keeps it, Escape doesn't. */
  peWrite(c) {
    const pe = this.pe, v = pe.view, p = c.p, d = p.drive, bus = p.w > 1, was = bus ? (d.kind === 'logic' ? '0x' + (d.v || 0).toString(16).toUpperCase() : '')
      : { volts: () => fmtSI(d.v, 'V', 6), amps: () => fmtSI(d.v, 'A', 6), load: () => fmtSI(d.r, 'Ω', 6), clock: () => fmtSI(d.f, 'Hz', 6), sine: () => fmtSI(d.amp, 'V', 6), ground: () => '0 V' }[d.kind]?.() ?? '';
    const f = pe.field = document.createElement('input'), stage = $('#pe-canvas').parentElement, W = Math.max(84, c.w * v.s + 20), H = Math.max(28, c.h * v.s);
    f.type = 'text'; f.className = 'seq-name pe-value'; f.value = was; f.spellcheck = false; f.autocomplete = 'off'; f.placeholder = bus ? '0x0' : '5 V'; f.setAttribute('aria-label', bus ? 'Number' : 'Value');
    Object.assign(f.style, { width: W + 'px', height: H + 'px', left: clamp(v.x + (c.x + c.w / 2) * v.s - W / 2, 4, Math.max(4, stage.clientWidth - W - 4)) + 'px', top: clamp(v.y + (c.y + c.h / 2) * v.s - H / 2, 4, Math.max(4, stage.clientHeight - H - 4)) + 'px' });
    const read = () => { const t = f.value.trim(); if (bus) return busNumber(t); const n = parseSI(t); return Number.isFinite(n) && !(d.kind === 'load' && n < 1e-3) && !(d.kind === 'clock' && n < 1e-6) ? n : null; };
    f.done = (keep) => {
      if (pe.field !== f) return; pe.field = null; const n = keep && f.value.trim() !== was ? read() : null; f.remove(); if (n === null || !pe.bench || pe.bench.pin(p.name) !== p) return;
      this.pePut(p, bus ? { kind: 'logic', v: bitsExact(n, 0, p.w) } : d.kind === 'amps' ? { ...d, v: n } : d.kind === 'load' ? { ...d, r: n } : d.kind === 'clock' ? { ...d, f: n } : d.kind === 'sine' ? { ...d, amp: n } : { kind: 'volts', v: n }); this.pePins();
    };
    f.oninput = () => f.classList.toggle('bad', !!f.value.trim() && read() === null);
    f.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); f.done(false); } else if (e.key === 'Enter') { if (f.value.trim() && read() === null) { f.classList.add('shake'); setTimeout(() => f.classList.remove('shake'), 400); } else f.done(true); } });
    f.addEventListener('blur', () => f.done(true)); stage.appendChild(f); f.focus(); f.select();
  },
  /** The levels beside the pins, in the picture. */
  peLive(ctx, v, ink, accent, dark) {
    const pe = this.pe, B = pe.bench; pe.chips = [];
    for (const q of pe.r.def.geo.pins) {
      const p = B.pin(q.name);
      const driven = p.drive.kind !== 'open', text = p.w > 1 ? B.text(p.name) : p.drive.kind === 'logic' ? String(p.drive.v) : fmtSI(Math.abs(B.V(p.name)) < 5e-4 ? 0 : B.V(p.name), 'V');
      const on = p.drive.kind === 'logic' && p.w === 1 && p.drive.v, w = Math.max(1.1, textW(text, 0.62, 600) + 0.6), h = 1.05;
      const side = q.side === 'at' ? (q.x < pe.r.def.geo.W / 2 ? 'left' : 'right') : q.side;
      const x = side === 'left' ? q.x - w - 0.35 : side === 'right' ? q.x + 0.35 : q.x - w / 2, y = side === 'top' ? q.y - h - 0.25 : side === 'bottom' ? q.y + 0.25 : q.y - h / 2;
      this.peDot(ctx, v, q.x, q.y, 3, ink.fg);
      pe.chips.push({ p, x, y, w, h }); ctx.beginPath(); ctx.roundRect(x, y + 0.04, w, h - 0.08, 0.32);
      ctx.fillStyle = on ? accent : driven ? (dark ? '#48484a' : '#e5e5ea') : 'transparent'; ctx.fill(); if (this.peAct(p)) { ctx.strokeStyle = on ? accent : ink.muted; ctx.lineWidth = 1 / v.s; ctx.stroke(); }      // (an edge: it can be clicked)
      ctx.font = `600 0.62px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = on ? '#fff' : ink.fg;
      ctx.fillText(text, x + w / 2, y + h / 2 + 0.03);
    }
  },
  /* ---------- the waves ---------- */
  peClearWaves() {
    const pe = this.pe;
    if (!pe.bench) return;
    const N = 1000, pins = pe.bench.pins.filter((p) => !(p.drive.kind === 'ground' || (p.w === 1 && (SUPPLY_RE.test(p.name) || EARTH_RE.test(p.name))))).slice(0, 10);
    pe.waves = { N, n: 0, at: 0, list: pins.map((p) => ({ name: p.name, w: p.w, y: p.w > 1 ? new Array(N).fill('') : new Float32Array(N) })) };
    $('#pe-waves').style.height = `${Math.max(1, pins.length) * 34 + 6}px`;
  },
  peSample() {
    const W = this.pe.waves, B = this.pe.bench;
    if (!W) return;
    for (const l of W.list) l.y[W.at] = l.w > 1 ? B.text(l.name) : B.V(l.name);
    W.at = (W.at + 1) % W.N; W.n = Math.min(W.N, W.n + 1);
  },
  peWaves() {
    const cv = $('#pe-waves'), W = this.pe.waves;
    if (!W || !cv.clientWidth) return;
    const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight, css = getComputedStyle(cv);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const ctx = cv.getContext('2d'), ink = css.getPropertyValue('--ink').trim(), ink2 = css.getPropertyValue('--ink-2').trim(), x0 = 58, x1 = w - 48, pw = x1 - x0;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    ctx.font = `600 11px ${FONT}`; ctx.textBaseline = 'middle';
    const ix = (i) => (W.at - W.n + i + 2 * W.N) % W.N, xOf = (i) => x0 + ((W.N - W.n + i) / W.N) * pw;
    W.list.forEach((l, k) => {
      const top = 6 + k * 34, ht = 24, col = PALETTE[k % PALETTE.length];
      ctx.fillStyle = ink; ctx.textAlign = 'left'; ctx.fillText(l.name.slice(0, 8), 6, top + ht / 2);
      ctx.strokeStyle = css.getPropertyValue('--hairline'); ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(x0, top + ht + 5); ctx.lineTo(w - 6, top + ht + 5); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.beginPath();
      if (l.w > 1) {
        ctx.moveTo(xOf(0), top + 3); ctx.lineTo(x1, top + 3); ctx.moveTo(xOf(0), top + ht - 3); ctx.lineTo(x1, top + ht - 3);
        let from = 0;
        ctx.textAlign = 'center'; ctx.fillStyle = ink;
        for (let i = 1; i <= W.n; i++) if (i === W.n || l.y[ix(i)] !== l.y[ix(from)]) { const a = xOf(from), b = xOf(i); if (i < W.n) { ctx.moveTo(b, top + 3); ctx.lineTo(b, top + ht - 3); } if (b - a > 26 && W.n) ctx.fillText(l.y[ix(from)], (a + b) / 2, top + ht / 2); from = i; }
        ctx.stroke(); return;
      }
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < W.n; i++) { const v = l.y[ix(i)]; if (v < lo) lo = v; if (v > hi) hi = v; }
      if (!(hi - lo > 1e-6)) { const m = Number.isFinite(lo) ? lo : 0; lo = Math.min(0, m); hi = Math.max(m, lo + 1); }
      for (let i = 0; i < W.n; i++) { const y = top + ht - ((l.y[ix(i)] - lo) / (hi - lo)) * ht; if (i) ctx.lineTo(xOf(i), y); else ctx.moveTo(xOf(i), y); }
      ctx.stroke();
      ctx.fillStyle = ink2; ctx.textAlign = 'right'; ctx.font = `500 9.5px ${FONT}`; ctx.fillText(fmtSI(Math.abs(hi) < 1e-9 ? 0 : hi, 'V'), w - 6, top + 4); ctx.fillText(fmtSI(Math.abs(lo) < 1e-9 ? 0 : lo, 'V'), w - 6, top + ht - 3); ctx.font = `600 11px ${FONT}`;
    });
  },
  /** What is on the bench now, and what comes of it, as a line of the Tests. */
  peAddTest() {
    const pe = this.pe, B = pe.bench, def = pe.r.def;
    if (!B || B.sim.error || !B.pins.some((p) => p.drive.kind !== 'open')) { this.toast('Put something on the pins first'); return; }
    const q = (n) => (/^~?\w+$/.test(n) ? n : '`' + n + '`'), si = (v, u) => fmtSI(v, '', 5, false) + u, set = [], want = [];
    // (what a line above has set stays set: said again where it is not so now)
    const before = new Set();
    for (const l of def.tests) try { for (const s of PartTests.read(l.s, def).set) before.add(s.param ? '=' + s.param : s.name); } catch { /* not read */ }
    const used = new Set(pe.r.notes.filter((n) => n.warn && n.where === 'Pins').map((n) => n.line));
    for (const p of def.props) if (B.comp.props[p.key] !== p.def || before.has('=' + p.key)) { const v = B.comp.props[p.key]; set.push(`${p.key}=${typeof v === 'number' ? si(v, '') : typeof v === 'boolean' ? (v ? 'on' : 'off') : /\s/.test(v) ? `"${v}"` : v}`); }
    for (const p of B.pins) {
      const d = p.drive, usual = PartBench.usual(p), out = def.driven.has(p.k);
      if (d.kind === 'logic') set.push(`${q(p.name)}=${p.w > 1 && d.v > 9 ? '0x' + d.v.toString(16).toUpperCase() : d.v || 0}`);
      else if (d.kind === 'volts') { if (usual.kind !== 'volts' || usual.v !== d.v || before.has(p.name)) set.push(`${q(p.name)}=${si(d.v, 'V')}`); }
      else if (d.kind === 'ground') { if (usual.kind !== 'ground' || before.has(p.name)) set.push(`${q(p.name)}=0V`); }
      else if (d.kind === 'amps') set.push(`${q(p.name)}=${si(d.v, 'A')}`);
      else if (d.kind === 'load' && !d.to) set.push(`${q(p.name)}=${si(d.r, 'Ω')}`);
      else if (d.kind !== 'open') { this.toast('A test can’t wait for a clock, a sine or a pull-up: set the pins to something steady'); return; }
      if (d.kind === 'open' && (usual.kind !== 'open' || before.has(p.name))) set.push(`${q(p.name)}=open`);
      if ((d.kind !== 'open' && d.kind !== 'load' && d.kind !== 'amps') || used.has(def.geo.pins[p.k].line)) continue;
      if (out && B.driven(p.name) === false) want.push(`${q(p.name)}=z`);
      else if (p.w > 1) { if (out) want.push(`${q(p.name)}=${B.text(p.name)}`); }
      else if (out && d.kind === 'open') { const [lo, hi] = B.levels(); want.push(`${q(p.name)}=${B.V(p.name) > (lo + hi) / 2 ? 1 : 0}`); }
      else if (out || p.kind === 'output' || !def.parts.logic) want.push(`${q(p.name)}=${si(Math.abs(B.V(p.name)) < 1e-3 ? 0 : B.V(p.name), 'V')}`);
    }
    if (!want.length) { const p = B.pins.find((x) => x.w === 1 && x.drive.kind !== 'open' && x.drive.kind !== 'ground'); if (p) want.push(`I(${q(p.name)})=${si(B.I(p.name), 'A')}`); }
    // (tried out at once: a counter, say, has a number here that the tests don't lead to)
    const add = (w) => PartText.add(pe.text, 'tests', `- ${[...set, ...(w.length ? ['->', ...w] : [])].join(' ')}`);
    const o = add(want), res = this.peTry(() => PartTests.run(compilePart(carryWith(o.text, pe.carried), { type: BENCH_TYPE }).def, 1500)).lines.find((l) => l.n === o.line);
    const good = want.filter((_, i) => res?.got[i]?.ok), lost = want.filter((w) => !good.includes(w));
    if (lost.length && !good.length) { this.toast('Not added: what comes out depends on what happened before', null, null, 6000); return; }
    this.peSet(add(good).text, 'draw');
    this.toast(lost.length ? `Added, without what depends on what happened before: ${lost.join(', ')}` : 'Added to the part’s tests', null, null, 6000);
  },

  /* ================= making a part with the AI of your choosing (Settings → AI) ================= */
  openPartAi() {
    const box = $('#pe-ai-box');
    box.hidden = !box.hidden;
    $('#pe-ai').setAttribute('aria-pressed', String(!box.hidden));
    this.segs.peai(this.pe.undo.length || this.pe.ref ? 'change' : 'new');
  },
  peAiState(text) {
    const ready = WB.ai.ready(), busy = !!this.partAbort, change = this.pe.ai === 'change';
    $('#pe-ai-state').textContent = text || (ready ? `Using ${WB.ai.PROVIDERS[WB.ai.get().provider].name} · ${WB.ai.model()}` : 'Add an AI key in Settings → AI first.');
    $('#pe-ai-notes').placeholder = change ? 'What to change or fix…' : 'Anything to add: which variant, which pins matter, how detailed the model should be…';
    $('#pe-ai-go').disabled = !ready;
    $('#pe-ai-go').textContent = busy ? 'Stop' : change ? 'Change the part' : 'Make the part';
  },
  /** What is wrong with a part's file, as the AI is told: every line that can't be used, every test that fails. */
  peProblems(text) {
    const c = checkPart(carryWith(text, this.pe.carried), 3000);
    const list = [...c.errors, ...PartTests.report(c.tests)];
    if (!c.def?.tests.length) list.push('It has no Tests section: write one.');
    return { list, warnings: c.warnings, tests: c.tests };
  },
  async runPartAi() {
    if (this.partAbort) { this.partAbort.abort(); return; }
    if (!WB.ai.ready()) { this.toast('Add an AI key in Settings → AI first'); return; }
    const pe = this.pe, file = this.partAiFile, change = pe.ai === 'change', before = pe.text, id = !change && pe.ref ? newPartId() : pe.r.meta.id;
    let notes = $('#pe-ai-notes').value.trim();
    if (change ? !notes && !file : !file && !notes) { this.toast(change ? 'Say what to change' : 'Choose a datasheet, or describe the part'); return; }
    const ctl = (this.partAbort = new AbortController());
    const say = (s) => this.peAiState(s);
    say('Reading the datasheet…');
    let best = null;
    try {
      let attach = null;
      if (file) {
        if (file.size > 30e6) throw new Error('the datasheet is larger than 30 MB');
        const data = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(file); });
        const mime = file.type || (/\.pdf$/i.test(file.name) ? 'application/pdf' : 'text/plain');
        if (/^text\//.test(mime)) notes += '\n\n' + (await file.text()).slice(0, 200000); else attach = { mime, data, name: file.name };
      }
      const system = PART_AI_SYSTEM + '\n\n' + partSpec();
      const task = change ? `Here is a Circuit Lab part file:\n\n${before}\n\nChange it as the user asks, and leave the rest as it is:\n${notes || 'Make it follow the datasheet.'}`
        : `Write the Circuit Lab part file (.crctlbpart) for this part.${notes ? '\n\nNotes from the user:\n' + notes : ''}`;
      let prompt = `${task}\n\nReply with the whole part file only.`;
      for (let round = 1; round <= AI_ROUNDS; round++) {
        say(round === 1 ? (file ? 'Reading the datasheet…' : 'Writing the part…') : `Putting it right (${round - 1} of ${AI_ROUNDS - 1})…`);
        const text = this.peAnswer(await WB.ai.generate(system, prompt, attach, ctl.signal), id);
        if (ctl.signal.aborted) break;
        const p = this.peProblems(text);
        // (the one with the least wrong with it is kept: a repair can make things worse)
        if (!best || p.list.length <= best.p.list.length) best = { text, p };
        if (!$('#parteditor').classList.contains('open')) return;
        this.peSet(best.text, 'ai', 'ai');
        pe.at = Date.now() + 1e9;                                              // (all of its tries are one step to undo)
        if (!best.p.list.length) break;
        prompt = `${task}\n\nYou wrote this:\n\n${best.text}\n\nThe app read it and tried its tests. This is wrong:\n${best.p.list.slice(0, 30).map((l) => '- ' + l).join('\n')}\n\nFix the part. Change a test only if the test itself is wrong by the ${file ? 'datasheet' : 'description'}. Reply with the whole corrected part file only.`;
      }
      const n = best?.p.list.length || 0;
      this.toast(n ? 'Here is the part, but some of it doesn’t work yet: see the notes' : 'Here is the part, and its tests pass. Check it against the datasheet, then save it.', null, null, 7000);
      $('#pe-ai-box').hidden = true; $('#pe-ai').setAttribute('aria-pressed', 'false');
    } catch (e) {
      if (e.name !== 'AbortError') this.toast('The AI couldn’t make the part: ' + (e.message || e), null, null, 8000);
    } finally { this.partAbort = null; pe.group = null; this.peAiState(); }
  },
  /** The part file in the AI's answer. It keeps the id of the part it was made in. */
  peAnswer(out, id) {
    let text = String(out).replace(/\r\n?/g, '\n').trim();
    const f = text.match(/^```[a-z]*\n([\s\S]*?)\n```\s*$/im);
    if (f && /^\s*---/.test(f[1])) text = f[1];
    const at = text.search(/^---\s*$/m);
    if (at < 0) throw new Error('the answer wasn’t a part file');
    text = uncarry(text.slice(at).replace(/\n```\s*$/, '')).text;
    return setPartMeta(text, 'id', id || newPartId()).replace(/\s*$/, '\n');
  },
}));
