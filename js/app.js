'use strict';
// Application shell, laid out and behaving like Whiteboard: the menu and the circuit's name top left,
// undo / redo / scale top right, the parameters on the left, the tools and parts in the dock.
// Also: per-object undo, persistence, the gallery and stickers (js/gallery.js, from Whiteboard),
// cloud sync (js/sync.js), import / export, share links and live boards.

const $ = (s) => document.querySelector(s);
const LS_SETTINGS = 'circuitlab.settings';
const NARROW = () => innerWidth < 900;
const APP_URL = 'https://citromoseper.github.io/Circuit-Lab/';   // (where GitHub Pages publishes the app: Invite others)
const UPRIGHT = (edge) => edge === 'left' || edge === 'right';
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const DEFAULT_SETTINGS = {
  voltColors: true, showCurrents: true, showValues: true, showNames: true, gridStyle: 'dots',
  iec: false, gates: 'ansi', tooltips: true, currentSpeed: Math.pow(10, 2.4),   // current dot speed: 60% on the slider (log scale, 10^(4·t))
  theme: 'system', canvas: 'theme', canvasCustom: '#f4f1e8',
  inspector: true, scope: false, scopeH: 230,
  wireDwell: 700,
  adjustHold: 400,                      // ms holding still on a potentiometer (or a tap) before a drag moves its wiper
  analysis: null,
  lang: '',                             // the interface's language ('' : as the device prefers; js/lang.js)                       // the play button's analysis and its settings (js/analysis.js)                       // ms holding still while drawing a wire puts a corner down (0: never)
  orient: 'landscape', offPage: false, zoomLock: false, hLock: false,
  dockEdge: 'bottom', simEdge: 'top', inspEdge: 'left',      // where the dock, the simulation bar and the parameters are docked
  nick: '', turnUrl: '', turnUser: '', turnPass: '',
  export: { format: 'png', area: 'circuit', style: 'live', scale: '2', bg: 'board', grid: false, pictures: true, embed: true },
};
/* What a file box asks for. On a computer only the plain extensions: a kind (image/*, audio/*, text/plain) is
   spelled out by the browser as every extension the system knows for it, and Windows' file window can hang on
   a list that long when its file types are opened. Phones need the kinds, to offer photos and music. */
const acceptFor = (list) => (IOS || /Android/.test(navigator.userAgent) ? list : list.split(',').filter((t) => !t.includes('/')).join(','));
const CIRCUIT_TYPES = [{ description: 'Circuit Lab circuit', accept: { 'application/json': ['.crctlb'] } }];
const OPEN_TYPES = [{ description: 'Circuit Lab', accept: { 'application/json': ['.crctlb', '.json'], 'image/png': ['.png'], 'image/svg+xml': ['.svg'], 'application/pdf': ['.pdf'], 'text/plain': ['.asc', '.cir', '.net', '.kicad_sch'] } }];

/* The simulation's speed: circuit time per second of real time (settings.rate). Circuits from before
   it had steps per frame (settings.speed), read as that at 60 frames a second; it is still written,
   for them. The slider's range is fixed, whatever the time step. */
const SIM_RATE_MIN = 1e-6, SIM_RATE_MAX = 10;
const simRate = (s) => clamp(Number.isFinite(s.rate) && s.rate > 0 ? s.rate : (s.speed || 10) * s.dt * 60, SIM_RATE_MIN, SIM_RATE_MAX);
function setSimRate(s, r) { s.rate = clamp(r, SIM_RATE_MIN, SIM_RATE_MAX); s.speed = Math.max(1, Math.round(s.rate / (60 * s.dt))); }
/** a speed rounded to 1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6 or 8 times a power of ten */
function roundRate(r) {
  const e = Math.floor(Math.log10(r)), m = r / 10 ** e;
  const steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
  const best = steps.reduce((a, b) => (Math.abs(Math.log(b / m)) < Math.abs(Math.log(a / m)) ? b : a));
  return +(best * 10 ** e).toPrecision(3);
}

class App {
  constructor() {
    const saved = (!pretending() && safeJSON(localStorage.getItem(LS_SETTINGS))) || {};
    if (saved.asked === undefined && Object.keys(saved).length) saved.asked = true;      // (here before there were questions for the first visit)
    this.settings = { ...DEFAULT_SETTINGS, ...saved };
    if (this.settings.theme === 'auto') this.settings.theme = 'system';
    if (saved.grid === false && !saved.gridStyle) this.settings.gridStyle = 'none';
    this.settings.export = { ...DEFAULT_SETTINGS.export, ...(saved.export || {}) };
    WB.l10n?.set(this.settings.lang || WB.systemLang());
    if (NARROW()) this.settings.inspector = false;
    delete this.settings.multiTap;
    if (!saved.orient2) { this.settings.orient = 'landscape'; this.settings.orient2 = true; }   // (landscape is the default now, also for settings saved before)
    SYMBOLS.iec = !!this.settings.iec; SYMBOLS.gates = this.settings.gates === 'iec' ? 'iec' : 'ansi';
    this.circuit = { components: [], wires: [], pictures: [], settings: { dt: 5e-6, speed: 10 }, board: { kind: 'infinite' } };
    this.root = this.circuit;           // the whole circuit; this.circuit is the sheet on screen (the same, unless a sheet is open)
    this.stack = [];                    // the sheets opened, outermost first (js/sheets.js)
    this.title = '';
    this.fileHandle = null;             // the device file this circuit was opened from or saved to
    this.saveTarget = 'gallery';        // where Ctrl S saves: 'file' or 'gallery' (whichever was used last)
    this.unsaved = false;
    this.images = new Map();            // key -> { src, img }
    SoundFiles.srcOf = (k) => this.images.get(k)?.src || null;      // (sound file parts: js/devices.js)
    SoundFiles.changed = () => { this.editor.dirty = true; if (this.liveRows) this.refreshInspector(true); };
    this.sim = new Simulator();
    this.net = null;
    this.elById = new Map();
    this.running = true;
    this.simActive = false;
    this.history = []; this.hIndex = -1; this.snap = new Map();
    this.clipboard = null;
    this.applyTheme();
    this.editor = new Editor($('#canvas'), this);
    this.scope = new Scope($('#scope-canvas'), this);
    $('#scope-canvas').__l10n = true;                       // (its texts are the app's: translated, js/lang.js)
    this.buildBars();
    this.buildMenus();
    this.buildDock();
    this.buildScope();
    this.buildSelBar();
    this.buildSheets();
    this.bindKeys();
    this.bindDrop();
    this.applyPanels();
    this.initPanels();
    this.initTips();
    this.initModules();
    this.initShake();
    this.initDeveloper();
    this.sim.each = (t) => this.scope.sample(t);
    this.loadPartsLibrary().catch((e) => console.warn('the parts library', e));
    this.load()
      .catch((e) => { window.__loadError = e; console.error('restoring the circuit', e); })
      .then(() => requestAnimationFrame((t) => { this.last = t; this.loop(t); requestAnimationFrame(() => { document.body.classList.add('ready'); this.firstVisit(); }); }));
  }

  /* ================= circuit model ================= */

  /** The canonical, plain form of one object ('c' part, 'w' wire, 'p' picture). */
  plain(k, o) {
    const g = o.g && o.g.length ? { g: [...o.g] } : {};          // the groups it is in, outermost first
    if (k === 'c') return { id: o.id, type: o.type, x: o.x, y: o.y, rot: o.rot || 0, ...(o.flip ? { flip: true } : {}), props: { ...o.props }, ...(o.name ? { name: o.name } : {}), ...g, ...(o.sheet ? { sheet: plainSheet(o.sheet, (kk, oo) => this.plain(kk, oo)) } : {}) };
    if (k === 'w') return { id: o.id, x1: o.x1, y1: o.y1, x2: o.x2, y2: o.y2, ...g };
    return { id: o.id, x: o.x, y: o.y, w: o.w, h: o.h, img: o.img, ...(o.opacity !== undefined && o.opacity !== 1 ? { opacity: o.opacity } : {}), ...(o.locked ? { locked: true } : {}), ...g };
  }
  /** Something from a file, a link or another browser -> a valid object, or null. */
  accept(k, r) {
    if (!r || typeof r !== 'object') return null;
    const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
    const id = typeof r.id === 'string' && r.id.length <= 64 ? r.id : uid();
    const o = this.acceptBare(k, r, num, id);
    if (!o) return null;
    if (Array.isArray(r.g)) { const g = r.g.filter((x) => typeof x === 'string' && x.length <= 64).slice(0, 32); if (g.length) o.g = g; }
    return o;
  }
  acceptBare(k, r, num, id) {
    if (k === 'c') {
      if (!TYPES[r.type]) return null;
      const c = { id, type: r.type, x: Math.round(num(r.x)), y: Math.round(num(r.y)), rot: num(r.rot) & 3, flip: !!r.flip, name: typeof r.name === 'string' ? r.name.slice(0, 40) : undefined, props: savedProps(r.type, r.props && typeof r.props === 'object' ? r.props : {}) };
      if (TYPES[r.type].hasSheet || (TYPES[r.type].fabric && r.sheet)) c.sheet = acceptSheet(r.sheet, (kk, rr) => this.accept(kk, rr));
      return c;
    }
    if (k === 'w') return { id, x1: Math.round(num(r.x1)), y1: Math.round(num(r.y1)), x2: Math.round(num(r.x2)), y2: Math.round(num(r.y2)) };
    if (k === 'p') {
      if (typeof r.img !== 'string') return null;
      return { id, x: num(r.x), y: num(r.y), w: Math.max(0.25, num(r.w, 10)), h: Math.max(0.25, num(r.h, 10)), img: r.img, opacity: clamp(num(r.opacity, 1), 0.05, 1), locked: !!r.locked };
    }
    return null;
  }

  /** The circuit as a file object. images: include the pictures' data. */
  serialize({ images = true, scope = true } = {}) {
    const c = this.root;
    const out = {
      v: 3, app: 'circuitlab', title: this.shownTitle(), created: new Date(c.created || Date.now()).toISOString(),
      board: isSheet(c.board) ? { kind: 'sheet', name: c.board.name, orient: c.board.orient, offPage: c.board.offPage, ...(c.board.name === 'Custom' ? { pw: c.board.pw, ph: c.board.ph } : {}) } : { kind: 'infinite' },
      components: c.components.map((o) => this.plain('c', o)),
      wires: c.wires.map((o) => this.plain('w', o)),
      pictures: c.pictures.map((o) => this.plain('p', o)),
      settings: { ...c.settings },
    };
    if (scope) out.scope = this.scope.serialize();
    // The pictures' data, and the sound files' (js/devices.js, soundfile), on every sheet.
    const keys = new Set();
    for (const q of allCircuits(c)) { for (const p of q.pictures) keys.add(p.img); for (const o of q.components) if (o.props?.sound) keys.add(o.props.sound); }
    if (images && keys.size) {
      out.images = {};
      for (const k of keys) { const im = this.images.get(k); if (im) out.images[k] = im.src; }
    }
    this.embedParts?.(out);
    const chats = this.novaAll ? this.novaChats : [];
    if (chats.length) out.nova = { chats: chats.map((c) => ({ id: c.id, title: c.title, board: { created: c.board.created, title: c.board.title }, created: c.created, updated: c.updated, msgs: c.msgs })) };   // Nova's chats travel with the circuit
    return out;
  }

  /* The document around the circuit: its name and where it is saved. Replacing the circuit is an
     undo step (as in Whiteboard), which brings these back too. */
  docState() { return { title: this.title, ref: WB.gallery.ref, fileHandle: this.fileHandle, saveTarget: this.saveTarget }; }
  setDocState(d) {
    this.title = d.title; WB.gallery.ref = d.ref; this.fileHandle = d.fileHandle; this.saveTarget = d.saveTarget;
    this.showTitle();
  }
  shownTitle() { return this.title && this.title.trim() ? this.title : 'Untitled'; }
  showTitle() {
    const el = $('#doc-title');
    if (document.activeElement !== el) el.value = this.shownTitle();
    document.title = `${this.shownTitle()} – Circuit Lab`;
    WB.sync?.renderCloud?.();
    this.renderCrumbs?.();
    this.syncNovaBoard?.();
  }

  /**
   * Replace the circuit. history: 'reset' (nothing to undo), 'step' (an undoable change), 'none'.
   * doc: the document state after it (title, gallery entry, file), restored by undo/redo.
   */
  setCircuit(data, { fit = true, history = 'reset', scope, doc } = {}) {
    if (this.codeOpen) this.codeSave(true);          // (what was just typed belongs to the circuit that is left)
    Lan.allowed = null; for (const id of [...Lan.nodes.keys()]) Lan.leave(id); for (const id of [...Air.nodes.keys()]) Air.leave(id); Lan.leases.clear(); Lan.log.length = 0;          // (another circuit: its boards ask again)
    const before = this.docState();
    this.adoptParts(data);                           // (the custom parts it carries, before its parts are read)
    if (data.images && typeof data.images === 'object') for (const [k, src] of Object.entries(data.images)) if (typeof src === 'string' && /^data:(image|audio)\//.test(src)) this.addImage(src, k);
    const comps = (data.components || []).map((r) => this.accept('c', r)).filter(Boolean);
    const wires = (data.wires || []).map((r) => this.accept('w', r)).filter(Boolean);
    const pics = (data.pictures || []).map((r) => this.accept('p', r)).filter(Boolean);
    const seen = new Set();
    for (const list of [comps, wires, pics]) for (const o of list) { if (seen.has(o.id)) o.id = uid(); seen.add(o.id); }
    this.stack = []; this.fabricBar();
    this.phasorF = 0; this.hideResults();
    this.circuit = this.root = { components: comps, wires, pictures: pics, settings: { dt: 5e-6, speed: 10, ...(data.settings || {}) }, board: normalizeBoard(data.board), created: Date.parse(data.created) || Date.now() };
    this.renderCrumbs();
    for (const c of comps) if (!c.name) c.name = this.nextName(c.type);
    if (doc) this.setDocState({ ...before, ...doc });
    else if (typeof data.title === 'string') this.title = data.title === 'Untitled' ? '' : data.title.slice(0, 80);
    this.editor.sel.clear();
    this.editor.placing = null;
    this.sim.states.clear();
    this.sim.t = 0;
    this.simActive = false;
    this.recompile();
    this.scope.load(scope ?? data.scope);
    if (this.scope.traces.length && !this.settings.scope && !NARROW()) this.toggleScope(true);
    this.scope.clear();
    this.renderScopeChips();
    if (history === 'reset') { this.history = []; this.hIndex = -1; this.snap = this.snapMap(); this.updateUndo(); }
    else if (history === 'step') this.commit(true, { before, after: this.docState() });
    else this.snap = this.snapMap();
    this.showTitle();
    this.followCode(); if (this.plc) this.plc.id = null; this.followPlc();
    this.loadNova(data);                             // (after the title: its chats belong to this circuit)
    this.updateSpeedTitle();
    this.refreshInspector(true);
    this.updateSelBar();
    this.autosave();
    if (fit) requestAnimationFrame(() => this.editor.fit(false));
  }

  nextName(type) {
    const pre = TYPES[type].prefix;
    if (!pre) return undefined;
    let n = 1;
    const used = new Set(this.circuit.components.map((c) => c.name));
    while (used.has(pre + n)) n++;
    return pre + n;
  }
  recompile() {
    setLogicLevels(this.root.settings);
    this.net = this.mainNet = buildNetlist(this.root);
    this.sim.dt = this.circuit.settings.dt;
    this.sim.trap = this.circuit.settings.method !== 'be';
    this.sim.adaptive = !this.circuit.settings.fixed;
    this.sim.setNetlist(this.net);
    this.elById = new Map(this.net.elements.map((e) => [e.id, e]));
    this.sheetLinks = sheetLinks(this.net);
    /* Inside an FPGA's schematic (js/fabric.js): what is on screen is no part of the circuit that is solved, but
       has a netlist of its own, and shows what the board's design has on its wires. */
    const inside = this.fabricBoard();
    this.fabric = null; this.fabricErrors = [];
    if (inside) {
      const gen = schematicVerilog(inside.sheet, this.idOfBoard(inside) + '/');
      this.fabric = new FabricView(this, inside, gen); this.net = gen.net; this.fabricErrors = gen.errors.filter((e) => !e.width);
      for (const e of gen.net.elements) this.elById.set(e.id, e);
    }
    if (this.codeOpen && this.codeBoard()?.sheet) { clearTimeout(this.genT); this.genT = setTimeout(() => { if (this.codeOpen) this.renderCode(); }, 250); }
    if (this.scope.sync()) this.renderScopeChips();
    this.valueErrors = this.net.elements.filter((e) => e.def.misfit && !e.internal).map((e) => {
      const m = e.def.misfit(e.c), [x, y] = termPos(e.c)[0] || [e.c.x, e.c.y];
      return m && { msg: `${e.c.name || e.def.name}: the value ${m.value} doesn’t fit in ${m.bits} bits`, places: [{ scope: e.scope, id: e.c.id, x, y }] };
    }).filter(Boolean);
    for (const e of this.net.elements) { const w = !e.internal && e.def.wrong?.(e.c, e); if (w) { const [x, y] = termPos(e.c)[0] || [e.c.x, e.c.y]; this.valueErrors.push({ msg: `${e.c.name || e.def.name}: ${WB.l10n ? WB.l10n.t(w) : w}`, places: [{ scope: e.scope, id: e.c.id, x, y }] }); } }
    this.clashes = new Map(); this.clashKey = '';
    this.renderErrors();
    if (this.results) { clearTimeout(this.resT); this.resT = setTimeout(() => this.showResults(), 120); }
    this.editor.dirty = true;
    this.refreshHLock?.();
  }
  /** The FPGA whose schematic is open (or a sheet in it), or null. */
  fabricBoard() { return (this.stack || []).find((e) => TYPES[e.comp.type].fabric)?.comp || null; }
  /** A board's id in the netlist. */
  idOfBoard(c) { let s = ''; for (const e of this.stack || []) { if (e.comp === c) break; s += e.comp.id + '/'; } return s + c.id; }
  /** What the screen shows the values of: the simulator, or an FPGA's design. */
  get eyes() { return { sim: this.fabric || this.sim }; }
  /** Can a part be put where one is drawing now? An FPGA's schematic takes logic, and has pins of its own. */
  partFits(d) { return this.fabricBoard() ? FABRIC_PARTS.has(d.type) : !d.inFabric; }
  /** Change made during a gesture or a toggle: re-solve, show it to others, no undo step. */
  live(save = false) {
    this.simErrors = [];                           // (the circuit changed: what failed may work now; recompile shows it)
    this.recompile();
    if (!this.running && this.simActive) this.settle();
    Live.changed(true);
    if (save) this.autosave();
  }
  snapMap() {
    const m = new Map();
    const c = this.circuit;
    for (const o of c.components) m.set(o.id, JSON.stringify({ k: 'c', o: this.plain('c', o) }));
    for (const o of c.wires) m.set(o.id, JSON.stringify({ k: 'w', o: this.plain('w', o) }));
    for (const o of c.pictures) m.set(o.id, JSON.stringify({ k: 'p', o: this.plain('p', o) }));
    m.set('_meta', JSON.stringify({ settings: c.settings, board: c.board }));
    return m;
  }

  /** Commit a finished edit as an undo step. doc: { before, after } when the document itself changed. */
  commit(force = false, doc = null) {
    this.recompile();
    if (!this.running && this.simActive) this.settle();
    const cur = this.snapMap(), changes = [];
    for (const [id, s] of cur) if (this.snap.get(id) !== s) changes.push({ id, before: this.snap.get(id) ?? null, after: s });
    for (const [id, s] of this.snap) if (!cur.has(id)) changes.push({ id, before: s, after: null });
    this.snap = cur;
    if (changes.length || doc) {
      if (this.simErrors?.length) { this.simErrors = []; this.renderErrors(); }     // (the circuit changed: what failed may work now)
      this.history = this.history.slice(0, this.hIndex + 1);
      this.history.push({ changes, doc });
      if (this.history.length > 300) this.history.shift();
      this.hIndex = this.history.length - 1;
    }
    if (!changes.length && !force) return;
    if (!doc) this.changed();
    Live.changed();
    this.autosave();
    this.refreshInspector();
    this.updateUndo();
    this.updateSelBar();
    this.renderCrumbs();
  }
  /** Something about the circuit changed: unsaved now (a gallery circuit saves itself shortly). */
  changed() {
    this.unsaved = true;
    WB.sync?.renderCloud?.();
    clearTimeout(this.galT);
    this.changedSince ||= Date.now();
    // Into its gallery file once nothing has changed for a while, or after a few minutes of steady work
    // (leaving the page saves it too, and so does a cloud sync).
    if (WB.gallery.ref && this.saveTarget === 'gallery') this.galT = setTimeout(() => this.quietSave(), Math.min(30000, Math.max(1500, this.changedSince + 180000 - Date.now())));
  }
  async quietSave() {
    if (!this.unsaved || !WB.gallery.ref || this.saveTarget !== 'gallery') return;
    if (this.editor.drag || document.activeElement === $('#doc-title')) { clearTimeout(this.galT); this.galT = setTimeout(() => this.quietSave(), 5000); return; }     // (not in the middle of a move, or of typing its name)
    try { if (await WB.gallery.quietSave()) this.markSaved(); } catch (e) { console.warn('saving to the gallery', e); }
  }
  markSaved() { this.unsaved = false; this.changedSince = 0; clearTimeout(this.galT); WB.sync?.renderCloud?.(); }
  commitSoon() { clearTimeout(this.commitT); this.commitT = setTimeout(() => this.commit(), 400); }

  undo() {
    if (this.hIndex < 0) return;
    const e = this.history[this.hIndex];
    const other = this.leavesCode(e);
    this.applyChanges(e.changes, 'before');
    if (e.doc) this.setDocState(e.doc.before);
    if (other) this.followCode(true);
    this.hIndex--;
    this.updateUndo();
  }
  redo() {
    if (this.hIndex >= this.history.length - 1) return;
    this.hIndex++;
    const e = this.history[this.hIndex];
    const other = this.leavesCode(e);
    this.applyChanges(e.changes, 'after');
    if (e.doc) this.setDocState(e.doc.after);
    if (other) this.followCode(true);
    this.updateUndo();
  }
  applyChanges(changes, side) {
    const c = this.circuit;
    for (const ch of [...changes].reverse()) {
      const v = ch[side];
      if (ch.id === '_meta') {
        if (v) { const m = JSON.parse(v); c.settings = { ...m.settings }; c.board = normalizeBoard(m.board); }
        continue;
      }
      this.removeObject(ch.id);
      if (v) {
        const { k, o } = JSON.parse(v);
        const obj = this.accept(k, o);
        if (obj) (k === 'c' ? c.components : k === 'w' ? c.wires : c.pictures).push(obj);
      }
    }
    const ids = new Set([...c.components, ...c.wires, ...c.pictures].map((o) => o.id));
    this.editor.sel = new Set([...this.editor.sel].filter((id) => ids.has(id)));
    this.editor.pinSel = null;
    this.recompile();
    this.snap = this.snapMap();
    this.updateSpeedTitle();
    this.changed();
    Live.changed();
    this.autosave();
    if (this.codeOpen) this.renderCode(); this.followPlc();
    this.refreshInspector(true);
    this.updateUndo();
    this.updateSelBar();
    this.renderCrumbs();
  }
  removeObject(id) {
    const c = this.circuit;
    c.components = c.components.filter((o) => o.id !== id);
    c.wires = c.wires.filter((o) => o.id !== id);
    c.pictures = c.pictures.filter((o) => o.id !== id);
  }
  updateUndo() {
    $('#btn-undo').disabled = this.hIndex < 0;
    $('#btn-redo').disabled = this.hIndex >= this.history.length - 1;
  }
  /** a few iterations so a paused circuit shows its new operating point */
  settle() {
    const t = this.sim.t;
    this.sim.lightTau = 0; this.sim.noise = 0;
    for (let i = 0; i < 3; i++) if (!this.sim.step()) break;
    this.sim.t = t;
    if (this.sheetLinks?.length) sheetCurrents(this.sheetLinks);
    this.sim.wireCurrents();
    this.checkOverloads();
  }
  createComponent(type, x, y, rot = 0, flip = false, props) {
    return { id: uid(), type, x, y, rot, flip, props: props ? { ...props } : defaultProps(type), name: this.nextName(type) };
  }
  placeFromGhost(keep) {
    const p = this.editor.placing;
    if (!p) return;
    if (p.sticker) {
      this.insertPieces(p.data, p.x - p.cx, p.y - p.cy, { group: !!p.sticker.group });
      if (!keep) this.editor.cancelPlacing();
      return;
    }
    const c = this.createComponent(p.type, p.x, p.y, p.rot, p.flip, p.props);
    this.circuit.components.push(c);
    TYPES[c.type].placed?.(this, c);
    keep = keep || p.sticky;
    this.editor.sel = keep ? new Set() : new Set([c.id]);
    if (!keep) this.editor.cancelPlacing();
    this.commit();
    this.selectionChanged();
    TYPES[c.type].afterPlace?.(this, c);
  }

  placingChanged() {
    const t = this.editor.placing?.type;
    if (!this.editor.placing && this.placeToast) { this.placeToast = false; this.hideToast(); }
    for (const el of document.querySelectorAll('.part, [data-place]')) el.setAttribute('aria-pressed', String(!!t && (el.dataset.type || el.dataset.place) === t));
    // Putting something down (a net label, a sheet, a part…) is the one thing going on: no tool is lit meanwhile.
    const tool = this.editor.placing ? null : this.editor.tool;
    for (const b of document.querySelectorAll('#dock .tool')) b.setAttribute('aria-pressed', String(b.dataset.tool === tool));
    this.updateSelBar();
  }

  /** Put copies of components/wires/pictures on the board, moved by (dx, dy), selected. */
  insertPieces(data, dx, dy, { group = false } = {}) {
    this.adoptParts(data);
    if (data.images && typeof data.images === 'object') for (const [k, src] of Object.entries(data.images)) if (typeof src === 'string' && /^data:(image|audio)\//.test(src)) this.addImage(src, k);
    const names = new Set(this.circuit.components.map((c) => c.name));
    const sel = new Set(), gmap = new Map(), outer = group ? 'g' + uid() : null;
    const regroup = (o, r) => {                     // copies are groups of their own, apart from the originals
      const g = (Array.isArray(r.g) ? r.g : []).map((x) => { if (!gmap.has(x)) gmap.set(x, 'g' + uid()); return gmap.get(x); });
      if (outer) g.unshift(outer);
      if (g.length) o.g = g; else delete o.g;
    };
    for (const r of data.components || []) {
      if (TYPES[r.type]?.fixed) continue;           // (a sheet's own pins are never copied)
      const c = this.accept('c', { ...r, id: uid(), x: r.x + dx, y: r.y + dy });
      if (!c) continue;
      if (!c.name || names.has(c.name)) c.name = this.nextName(c.type);     // (its own name, unless that is taken)
      names.add(c.name);
      regroup(c, r);
      this.circuit.components.push(c); sel.add(c.id);
    }
    for (const r of data.wires || []) {
      const w = this.accept('w', { id: uid(), x1: r.x1 + dx, y1: r.y1 + dy, x2: r.x2 + dx, y2: r.y2 + dy });
      regroup(w, r);
      this.circuit.wires.push(w); sel.add(w.id);
    }
    for (const r of data.pictures || []) {
      if (!this.images.has(r.img)) continue;
      const p = this.accept('p', { ...r, id: uid(), x: r.x + dx, y: r.y + dy });
      if (p) { regroup(p, r); this.circuit.pictures.push(p); sel.add(p.id); }
    }
    if (!sel.size) return;
    this.cleanupWires();
    this.editor.sel = sel;
    this.commit();
    this.selectionChanged();
  }
  addWires(segs) {
    const exists = (a) => this.circuit.wires.some((w) => (w.x1 === a[0] && w.y1 === a[1] && w.x2 === a[2] && w.y2 === a[3]) || (w.x1 === a[2] && w.y1 === a[3] && w.x2 === a[0] && w.y2 === a[1]));
    let added = 0;
    tidyWires(this.circuit, Live.heldByOther);               // (before: a run left in pieces would join a wire laid across it)
    for (const s of segs) {
      if (exists(s)) continue;
      this.circuit.wires.push({ id: uid(), x1: s[0], y1: s[1], x2: s[2], y2: s[3] });
      added++;
    }
    if (added) { this.cleanupWires(); this.commit(); }
  }
  cleanupWires() {
    const seen = new Set(), pre = this.scopePrefix;
    const shown = this.scope.traces.filter((t) => t.id.startsWith('w:' + pre)).map((t) => [t, this.circuit.wires.find((w) => 'w:' + pre + w.id === t.id)]).filter(([, w]) => w).map(([t, w]) => [t, wireSeg(w)]);
    this.circuit.wires = this.circuit.wires.filter((w) => {
      if (w.x1 === w.x2 && w.y1 === w.y2) return false;
      const k = [[w.x1, w.y1], [w.x2, w.y2]].map((p) => p.join(',')).sort().join('|');
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    tidyWires(this.circuit, Live.heldByOther);              // (one wire per straight run: js/route.js)
    const ids = new Set([...this.circuit.components, ...this.circuit.wires, ...this.circuit.pictures].map((o) => o.id));
    // A wire on the oscilloscope that became part of another: the trace is that one's.
    for (const [t, s] of shown) {
      if (ids.has(t.id.slice(2 + pre.length))) continue;
      const w = this.circuit.wires.find((q) => segHas(wireSeg(q), s[0], s[1]) && segHas(wireSeg(q), s[2], s[3]));
      if (w && !this.scope.has('w:' + pre + w.id, t.kind)) t.id = 'w:' + pre + w.id;
    }
    for (const id of [...this.editor.sel]) if (!ids.has(id)) this.editor.sel.delete(id);
  }

  /* ---------- pictures ---------- */

  /** A sound file part's file (js/devices.js): kept with the pictures, by key; the part decodes it. */
  chooseSoundFile(c) {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = acceptFor('audio/*,.mp3,.wav,.ogg,.oga,.flac,.m4a,.aac,.opus,.webm');
    inp.onchange = () => { const f = inp.files?.[0]; if (f) this.setSoundFile(c, f); };
    inp.click();
  }
  async setSoundFile(c, file) {
    try {
      let src = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(file); });
      const ext = (file.name.match(/\.(\w+)$/) || [])[1]?.toLowerCase();
      src = src.replace(/^data:[^;,]*/, 'data:' + (/^audio\//.test(file.type) ? file.type : 'audio/' + (ext === 'mp3' ? 'mpeg' : ext || 'mpeg')));
      const key = this.addImage(src);
      SoundFiles.cache.delete(key);
      c.props.sound = key; c.props.file = file.name;
      const st = this.elOf(c)?.st; if (st) { st.pos = null; st.ended = false; }
      SoundFiles.load(key);
      this.live(); this.commit();
      this.refreshInspector(true);
    } catch (e) { console.warn(e); this.toast(`Couldn’t import “${file.name}”`); }
  }

  addImage(src, key) {
    if (!key) { let h = 2166136261; for (let i = 0; i < src.length; i += Math.max(1, (src.length / 20000) | 0)) { h ^= src.charCodeAt(i); h = Math.imul(h, 16777619); } key = 'i' + (h >>> 0).toString(36) + src.length.toString(36); }
    if (!this.images.has(key)) this.images.set(key, { src, img: null });
    else if (!this.images.get(key).src) this.images.get(key).src = src;
    this.editor.dirty = true;
    return key;
  }
  imageEl(key) {
    const im = this.images.get(key);
    if (!im || !im.src) return null;
    if (!im.img) {
      im.img = new Image();
      im.img.onload = () => { im.ready = true; this.editor.dirty = true; };
      im.img.src = im.src;
    }
    return im.ready ? im.img : null;
  }
  /** Visible board area in grid units. */
  viewRect() {
    const ed = this.editor, ins = this.insets();
    const [x1, y1] = ed.toWorld(ins.left, ins.top), [x2, y2] = ed.toWorld(ed.W - ins.right, ed.H - ins.bottom);
    return { x: x1, y: y1, w: Math.max(1, x2 - x1), h: Math.max(1, y2 - y1) };
  }
  async importFiles(files, at) {
    let added = 0;
    // Circuits from SPICE, LTspice and KiCad (js/import.js); a KiCad schematic's sheets come with it.
    const { sets, rest } = await Import.gather(files); files = rest;
    for (const s of sets) { try { if (await this.importOther(s, at)) added++; } catch (e) { console.warn(e); this.toast(`Couldn’t import “${s.name}”`); } }
    for (const file of files) {
      try {
        const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
        // An export of a circuit: its parts come back, editable, as one group (as in Whiteboard).
        const inside = await IO.extractFile(file).catch(() => null);
        if (inside) { if (this.importCircuit(WB.parse(inside), at)) { added++; continue; } }
        if (IO.isPdf(head)) added += await this.importPdf(file, at);
        else if (/^image\//.test(file.type) || /\.(png|jpe?g|webp|bmp|gif|svg)$/i.test(file.name)) { await this.importPicture(file, at); added++; }
        else if (/\.(crctlb|json)$/i.test(file.name) || file.type === 'application/json') {     // another circuit's file: added to this one
          const d = WB.parse(await file.text());
          if (!d.title || d.title === 'Untitled') d.title = file.name.replace(/\.[^.]+$/, '');
          if (this.importCircuit(d, at)) added++; else this.toast(`“${file.name}” is empty`);
        } else if (/\.(lib|mod|mdl|model|bjt|dio|mos|jft|spice|sp|cir|net|txt)$/i.test(file.name)) {          // a part's SPICE model
          this.openSpice(null, await Spice.fileText(file)); added++;
        } else if (/^audio\//.test(file.type) || /\.(mp3|wav|ogg|oga|flac|m4a|aac|opus)$/i.test(file.name)) { await this.importSound(file, at); added++; }
        else this.toast(`“${file.name}” isn’t a circuit, a picture, a sound or a PDF`);
      } catch (e) { console.warn(e); this.toast(`Couldn’t import “${file.name}”`); }
    }
    return added;
  }
  /** Around everything among these pieces ({ components, wires, pictures }): [x1, y1, x2, y2], or null. */
  boxOfPieces(d) {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    const grow = (a, b, c, e) => { x1 = Math.min(x1, a); y1 = Math.min(y1, b); x2 = Math.max(x2, c); y2 = Math.max(y2, e); };
    for (const r of d.components || []) { const c = this.accept('c', r); if (c) grow(...worldBox(c)); }
    for (const w of d.wires || []) grow(Math.min(w.x1, w.x2), Math.min(w.y1, w.y2), Math.max(w.x1, w.x2), Math.max(w.y1, w.y2));
    for (const p of d.pictures || []) grow(p.x, p.y, p.x + p.w, p.y + p.h);
    return Number.isFinite(x1) ? [x1, y1, x2, y2] : null;
  }
  /** The parts of another circuit, put on this one as a group around `at` (or the middle of the view). */
  importCircuit(d, at) {
    if (!d || (!d.components?.length && !d.wires?.length)) return false;
    this.adoptParts(d);
    const box = this.boxOfPieces(d);
    if (!box) return false;
    const [x1, y1, x2, y2] = box;
    const v = this.viewRect(), c = at || [v.x + v.w / 2, v.y + v.h / 2];
    let dx = Math.round(c[0] - (x1 + x2) / 2), dy = Math.round(c[1] - (y1 + y2) / 2);
    [dx, dy] = clampMove(this.circuit.board, [x1, y1, x2, y2], dx, dy);
    this.insertPieces(d, dx, dy, { group: true });
    this.toast(`“${d.title || 'Circuit'}” added as a group`, 'Undo', () => this.undo(), 6000);
    return true;
  }
  pictureRect(pxW, pxH, at, maxFrac = 0.6) {
    const v = this.viewRect(), page = pageOf(this.circuit.board);
    let w = pxW / 9.6, h = pxH / 9.6;                         // true size at 96 dpi (0.1 in per grid unit)
    const lim = page && !this.circuit.board.offPage ? { w: page.w, h: page.h } : { w: v.w * maxFrac, h: v.h * maxFrac };
    const k = Math.min(1, lim.w / w, lim.h / h);
    w *= k; h *= k;
    const cx = at ? at[0] : v.x + v.w / 2, cy = at ? at[1] : v.y + v.h / 2;
    let x = Math.round((cx - w / 2) * 4) / 4, y = Math.round((cy - h / 2) * 4) / 4;
    if (confined(this.circuit.board)) { x = clamp(x, page.x, page.x + page.w - w); y = clamp(y, page.y, page.y + page.h - h); }
    return { x, y, w: Math.round(w * 4) / 4, h: Math.round(h * 4) / 4 };
  }
  async importPicture(file, at) {
    const pic = await IO.pictureFromFile(file);
    const key = this.addImage(pic.src);
    const r = this.pictureRect(pic.w, pic.h, at);
    const p = { id: uid(), ...r, img: key, opacity: 1, locked: false };
    this.circuit.pictures.push(p);
    this.editor.sel = new Set([p.id]);
    this.commit();
    this.selectionChanged();
    this.toast('Picture added — drag its corner to resize, or lock it in its parameters to trace over it');
  }
  /** A sound file dropped on the board: a sound file part that plays it, where it was dropped. */
  async importSound(file, at) {
    const v = this.viewRect(), [x, y] = at || [v.x + v.w / 2, v.y + v.h / 2];
    const c = this.createComponent('soundfile', Math.round(x), Math.round(y));
    this.circuit.components.push(c);
    this.editor.sel = new Set([c.id]);
    await this.setSoundFile(c, file);
    this.selectionChanged();
  }
  async importPdf(file, at) {
    this.toast('Reading the PDF…', null, null, 60000);
    let pages;
    try { pages = await WB.readPdf(await file.arrayBuffer(), (i, n) => this.toast(`Reading page ${i} of ${n}…`, null, null, 60000)); }
    catch (e) { console.warn(e); this.toast('That PDF couldn’t be read (pdf.js needs a web server or the internet)'); return 0; }
    const v = this.viewRect();
    let y = at ? at[1] : v.y + 2;
    const sel = new Set();
    for (const pg of pages) {
      const key = this.addImage(pg.src);
      const r = this.pictureRect(pg.w * 1, pg.h * 1, null, 0.9);
      const p = { id: uid(), x: at ? at[0] - r.w / 2 : r.x, y, w: r.w, h: r.h, img: key, opacity: 1, locked: false };
      y += r.h + 2;
      this.circuit.pictures.push(p); sel.add(p.id);
    }
    this.editor.sel = sel;
    this.commit();
    this.selectionChanged();
    this.toast(`${pages.length} page${pages.length === 1 ? '' : 's'} added as pictures`);
    return pages.length;
  }

  /* ================= selection operations ================= */

  selectedItems() {
    const s = this.editor.sel, c = this.circuit;
    return { comps: c.components.filter((o) => s.has(o.id)), wires: c.wires.filter((o) => s.has(o.id)), pics: c.pictures.filter((o) => s.has(o.id)) };
  }
  deleteSelection() {
    const s = this.editor.sel;
    if (!s.size) return;
    const c = this.circuit;
    const kept = c.components.filter((o) => s.has(o.id) && TYPES[o.type]?.fixed);      // a sheet's pins stay, whatever happens
    c.components = c.components.filter((o) => !s.has(o.id) || TYPES[o.type]?.fixed);
    c.wires = c.wires.filter((o) => !s.has(o.id));
    c.pictures = c.pictures.filter((o) => !s.has(o.id));
    s.clear();
    this.cleanupWires();                                   // (a run a branch had split becomes one wire again)
    if (kept.length) this.toast('A sheet’s pins can’t be deleted here: remove them on its block, outside');
    this.commit();
    this.selectionChanged();
  }
  rotateSelection(dir = 1) {
    const ed = this.editor;
    if (ed.placing && !ed.placing.sticker) { ed.placing.rot = (ed.placing.rot + dir + 4) & 3; ed.dirty = true; return; }
    if (ed.drag?.kind === 'move' && ed.drag.comps) { for (let i = dir > 0 ? 1 : 3; i > 0; i--) ed.rotateDuring(ed.drag); return; }      // (in the hand: its wires follow)
    const { comps, wires } = this.selectedItems();
    if (!comps.length && !wires.length) return;
    if (comps.length === 1 && !wires.length) {
      comps[0].rot = (comps[0].rot + dir + 4) & 3;
    } else {
      let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
      const add = (x, y) => { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y); };
      comps.forEach((c) => add(c.x, c.y)); wires.forEach((w) => { add(w.x1, w.y1); add(w.x2, w.y2); });
      const px = Math.round((x1 + x2) / 2), py = Math.round((y1 + y2) / 2);
      const r = (x, y) => (dir > 0 ? [px - (y - py), py + (x - px)] : [px + (y - py), py - (x - px)]);
      for (const c of comps) { [c.x, c.y] = r(c.x, c.y); c.rot = (c.rot + dir + 4) & 3; }
      for (const w of wires) { [w.x1, w.y1] = r(w.x1, w.y1); [w.x2, w.y2] = r(w.x2, w.y2); }
    }
    this.commit();
  }
  /** Mirror left to right (or upside down): each part, and a group's places, about its middle. */
  flipSelection(vertical = false) {
    const ed = this.editor;
    // A part mirrored on screen: left to right is (-rot, flipped), upside down (2 - rot, flipped).
    const turn = (rot) => (vertical ? 2 - rot : -rot) & 3;
    if (ed.placing && !ed.placing.sticker) { ed.placing.flip = !ed.placing.flip; ed.placing.rot = turn(ed.placing.rot); ed.dirty = true; return; }
    if (ed.drag?.kind === 'move' && ed.drag.moved) return;                 // (once it is put down)
    const { comps, wires } = this.selectedItems();
    if (!comps.length && !wires.length) return;
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    const add = (x, y) => { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y); };
    comps.forEach((c) => add(c.x, c.y)); wires.forEach((w) => { add(w.x1, w.y1); add(w.x2, w.y2); });
    const m = (x, y) => (vertical ? [x, y1 + y2 - y] : [x1 + x2 - x, y]);
    for (const c of comps) { [c.x, c.y] = m(c.x, c.y); c.flip = !c.flip; c.rot = turn(c.rot); }
    for (const w of wires) { [w.x1, w.y1] = m(w.x1, w.y1); [w.x2, w.y2] = m(w.x2, w.y2); }
    this.commit();
  }
  /* What is copied goes to the device's clipboard, as text (a small circuit file), so it can be pasted in
     another window, browser or device sharing the clipboard; and into this browser's storage, for the menus'
     Paste, which can't read the device's clipboard without asking. */
  copy(cut = false) {
    const { wires, pics } = this.selectedItems(), comps = this.selectedItems().comps.filter((o) => !TYPES[o.type].fixed);
    const n = comps.length + wires.length + pics.length;
    if (!n) return;
    this.clipboard = this.piecesText(comps, wires, pics);
    this.pasteCount = 0; this.pasteSpot = '';
    try { localStorage.setItem('circuitlab.clipboard', this.clipboard); }
    catch { try { localStorage.removeItem('circuitlab.clipboard'); } catch { /* ignore */ } }     // (too big to keep: this window still has it)
    this.toClipboard(this.clipboard);
    if (cut) this.deleteSelection();
    else this.toast(`Copied ${n} item${n > 1 ? 's' : ''} — double-tap the board to paste there`);
  }
  piecesText(comps, wires, pics) {
    const keys = new Set(pics.map((p) => p.img)), images = {};
    const walk = (list) => { for (const c of list) { if (c.props?.sound) keys.add(c.props.sound); if (c.sheet) { for (const p of c.sheet.pictures || []) keys.add(p.img); walk(c.sheet.components); } } };
    walk(comps);
    for (const k of keys) { const im = this.images.get(k); if (im?.src) images[k] = im.src; }
    return JSON.stringify({ app: 'circuitlab', clip: 1, components: comps.map((o) => this.plain('c', o)), wires: wires.map((o) => this.plain('w', o)), pictures: pics.map((o) => this.plain('p', o)), ...(Object.keys(images).length ? { images } : {}), ...this.partsOf(comps) });
  }
  /** Text onto the device's clipboard (within a key press or a click). */
  toClipboard(text) {
    const old = () => {                                      // (where the page may not write to it: by a copy event)
      const on = (e) => { e.preventDefault(); e.stopPropagation(); e.clipboardData.setData('text/plain', text); };
      document.addEventListener('copy', on, true);
      try { document.execCommand('copy'); } catch { /* ignore */ }
      document.removeEventListener('copy', on, true);
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).catch(old); else old();
  }
  /** What a text from the clipboard holds of a circuit: copied pieces, or a whole circuit file; or null. */
  clipOf(text) {
    if (typeof text !== 'string' || !/^\s*\{/.test(text) || !text.includes('"components"')) return null;
    const d = safeJSON(text);
    return d && d.app === 'circuitlab' && Array.isArray(d.components) ? d : null;
  }
  /** { parts: { type: file } } for the custom parts among these (and inside their sheets), or nothing. */
  partsOf(comps) {
    const out = {};
    const walk = (list) => { for (const c of list) { if (TYPES[c.type]?.custom) out[c.type] = TYPES[c.type].source; if (c.sheet) walk(c.sheet.components); } };
    walk(comps);
    return Object.keys(out).length ? { parts: out } : {};
  }
  /** The last thing copied, in this window or in another one of this browser. */
  clipText() {
    let kept = null;
    try { kept = localStorage.getItem('circuitlab.clipboard'); } catch { /* ignore */ }
    return kept || this.clipboard || null;
  }
  canPaste() { return !!this.clipText(); }
  /** Where Ctrl V pastes: under the mouse, when it is over the board (a second time there, a little further on). */
  pasteAtMouse(data) {
    const ed = this.editor, m = ed.mouse;
    if (!m.inside || !Number.isFinite(m.sx)) { this.paste({ data }); return; }
    const spot = Math.round(m.sx) + ',' + Math.round(m.sy), [x, y] = ed.toWorld(m.sx, m.sy);
    this.pasteAgain = spot === this.pasteSpot ? (this.pasteAgain || 0) + 1 : 0;
    this.pasteSpot = spot;
    this.paste({ data, at: [x + 2 * this.pasteAgain, y + 2 * this.pasteAgain] });
  }
  paste({ at, data = safeJSON(this.clipText()) } = {}) {
    if (!data) return;
    this.adoptParts(data);
    let dx, dy;
    if (at) {
      const box = this.boxOfPieces(data);
      if (!box) return;
      const [x1, y1, x2, y2] = box;
      dx = Math.round(at[0] - (x1 + x2) / 2); dy = Math.round(at[1] - (y1 + y2) / 2);
      [dx, dy] = clampMove(this.circuit.board, box, dx, dy);
    } else {
      this.pasteCount = (this.pasteCount || 0) + 1;
      dx = dy = 2 * this.pasteCount;
    }
    this.insertPieces(data, dx, dy);
  }
  duplicate() {
    const { wires, pics } = this.selectedItems(), comps = this.selectedItems().comps.filter((o) => !TYPES[o.type].fixed);
    if (!comps.length && !wires.length && !pics.length) return;
    this.insertPieces(JSON.parse(this.piecesText(comps, wires, pics)), 2, 2);
  }
  selectAll() {
    const c = this.circuit;
    this.editor.sel = new Set([...c.components.map((o) => o.id), ...c.wires.map((o) => o.id), ...c.pictures.filter((p) => !p.locked).map((o) => o.id)]);
    this.selectionChanged();
  }
  /* ---------- groups: nested, as deep as you like ----------
     Each object lists the groups it is in, outermost first (o.g). Selecting one selects everything in
     its outermost group; grouping wraps what is selected in a new outermost group; ungrouping takes
     the outermost one away, so the groups inside it come back as they were. */
  allObjects(c = this.circuit) { return [...c.components, ...c.wires, ...c.pictures]; }
  /** ids, grown to whole outermost groups. */
  withGroups(ids) {
    const top = new Set();
    for (const o of this.allObjects()) if (ids.has(o.id) && o.g?.length) top.add(o.g[0]);
    if (!top.size) return ids;
    const out = new Set(ids);
    for (const o of this.allObjects()) if (o.g?.length && top.has(o.g[0]) && !(o.locked && o.img)) out.add(o.id);
    return out;
  }
  selectedGroups() {
    const s = this.editor.sel, top = new Set();
    for (const o of this.allObjects()) if (s.has(o.id) && o.g?.length) top.add(o.g[0]);
    return top;
  }
  /** How many separate things are selected (a group counts once). */
  selectedUnits() {
    const s = this.editor.sel, seen = new Set();
    let n = 0;
    for (const o of this.allObjects()) {
      if (!s.has(o.id)) continue;
      if (o.g?.length) { if (!seen.has(o.g[0])) { seen.add(o.g[0]); n++; } } else n++;
    }
    return n;
  }
  groupSelection() {
    if (this.selectedUnits() < 2) return;
    const id = 'g' + uid(), s = this.editor.sel;
    for (const o of this.allObjects()) if (s.has(o.id)) o.g = [id, ...(o.g || [])];
    this.commit();
    this.selectionChanged();
    this.toast('Grouped');
  }
  ungroupSelection() {
    const top = this.selectedGroups();
    if (!top.size) return;
    for (const o of this.allObjects()) if (o.g?.length && top.has(o.g[0])) { o.g = o.g.slice(1); if (!o.g.length) delete o.g; }
    this.commit();
    this.selectionChanged();
    this.toast(top.size > 1 ? `${top.size} groups taken apart` : 'Ungrouped');
  }

  nudge(dx, dy) {
    const { comps, wires, pics } = this.selectedItems();
    if (!comps.length && !wires.length && !pics.length) return;
    for (const c of comps) { c.x += dx; c.y += dy; }
    for (const w of wires) { w.x1 += dx; w.x2 += dx; w.y1 += dy; w.y2 += dy; }
    for (const p of pics) { p.x += dx; p.y += dy; }
    this.commit();
  }

  /* Save the selected parts as a sticker: the sticker gallery opens to choose its folder (as in Whiteboard). */
  saveSelectionAsSticker() {
    const { comps, wires } = this.selectedItems();
    if (!comps.length && !wires.length) { this.toast('Select some parts first, then save them as a sticker'); return; }
    let x1 = Infinity, y1 = Infinity;
    for (const c of comps) { const b = worldBox(c); x1 = Math.min(x1, Math.floor(b[0])); y1 = Math.min(y1, Math.floor(b[1])); }
    for (const w of wires) { x1 = Math.min(x1, w.x1, w.x2); y1 = Math.min(y1, w.y1, w.y2); }
    const label = comps.length === 1 && !wires.length ? TYPES[comps[0].type].name : 'Sticker';
    const data = {
      title: label,
      components: comps.map((o) => ({ ...this.plain('c', o), x: o.x - x1, y: o.y - y1, name: undefined })),
      wires: wires.map((o) => ({ ...this.plain('w', o), x1: o.x1 - x1, y1: o.y1 - y1, x2: o.x2 - x1, y2: o.y2 - y1 })),
      ...this.partsOf(comps),
    };
    WB.stickers.save(WB.serialize(data), label);
  }
  /** A sticker chosen in the sticker gallery: it follows the pointer until a tap or click puts it down. */
  placeSticker(text, opt = {}) {
    let d;
    try { d = WB.parse(text); } catch (e) { this.toast(e.message); return; }
    this.adoptParts(d);
    this.editor.startPlacingSticker({ data: d, group: !!opt.group });
    if (!this.editor.placing) return;
    const v = this.viewRect();
    this.editor.ghostTo(v.x + v.w / 2, v.y + v.h / 2);
    this.editor.mouse.inside = true;
    this.updateSelBar();
    this.toast(`Tap or click where “${d.title}” goes · Esc cancels`, null, null, 5000);
  }

  /* ================= simulation loop ================= */

  loop(ts) {
    const dt = Math.min(0.05, Math.max(0, (ts - this.last) / 1000));
    this.last = ts;
    const t0 = performance.now(); this.simMs = 0;
    this.simTick();
    this.syncTicker();
    this.editor.frame(dt);
    if (this.settings.scope && this.scope.dirty) { this.scope.render(); this.scope.dirty = false; }
    this.scopeSheet?.step(dt);
    this.showHz(); if (Instruments.panels.size) Instruments.update();         // the instruments' front panels
    Sound.update(this);                                         // buzzers
    if (ts - (this.lastUi || 0) > 120) { this.lastUi = ts; this.updateLive(); }
    this.drawMs = (this.drawMs || 6) * 0.9 + 0.1 * Math.min(30, performance.now() - t0 - this.simMs);       // (what a frame takes besides)
    requestAnimationFrame((t) => this.loop(t));
  }
  /* One frame of running: as many steps as the speed asks for in the time the frame took (what is
     left of a step carries over). What the computer can't do in the frame's time is let go, not owed;
     how fast it really went shows on the speed slider when it falls behind. */
  /* Runs the circuit for the real time since it last ran (while a speaker plays, for more of a slow
     frame's: its player has a moment in hand). It never owes time: a circuit that fell behind goes on at
     the set speed, not faster. How fast it really ran, over the last half second, shows under the clock. */
  simTick() {
    const now = performance.now(), audio = !!Sound.streaming;
    const wall = Math.max(0, (now - (this.lastSim || now)) / 1000), dt = Math.min(audio ? 0.25 : 0.05, wall);
    this.lastSim = now;
    if (!this.running || this.sim.error) { this.meter = null; return; }
    const ran = this.runFrame(dt);
    const m = wall > 3 ? (this.meter = null) : (this.meter ||= { wall: 0, ran: 0, rate: 0 });     // (asleep meanwhile: measured anew)
    if (!m) return;
    m.wall += wall; m.ran += ran;
    if (m.wall < 0.5) return;
    const set = simRate(this.circuit.settings), got = m.ran / m.wall;
    m.rate = this.gotRate = Math.abs(got / set - 1) < 0.01 ? set : got;
    m.wall = m.ran = 0;
    const behind = got < set * 0.8;
    if (behind || this.behind) { this.behind = behind; this.updateSpeedTitle(); }
  }
  /** The speed it really runs at, under the clock: orange when that is less than the one set. */
  showRealSpeed() {
    const out = $('#real-speed'), r = this.running && !this.sim.error ? this.meter?.rate : 0;
    out.textContent = r > 0 ? `${fmtSI(r, 's', 2)}/s` : '—';
    out.classList.toggle('behind', r > 0 && r < simRate(this.circuit.settings) * 0.95);
  }
  /* A hidden page gets no frames: while a speaker plays, a worker's timer runs the circuit (and the
     sound) instead, so it goes on playing behind other windows. */
  syncTicker() {
    const want = this.running && !!Sound.streaming;
    if (want && !this.ticker) {
      try {
        const url = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 20);'], { type: 'text/javascript' }));
        this.ticker = new Worker(url); URL.revokeObjectURL(url);
        this.ticker.onmessage = () => { if (!document.hidden) return; this.simTick(); Sound.update(this); this.syncTicker(); };
      } catch { this.ticker = null; }
    } else if (!want && this.ticker) { this.ticker.terminate(); this.ticker = null; }
  }
  /** Returns the circuit time it ran (with the part of a step it carries over). */
  runFrame(dt) {
    this.sim.lightTau = 0.04 * simRate(this.circuit.settings);        // (the eye's 40 ms, in circuit time)
    this.sim.noise = performance.now() < (this.noiseUntil || 0) ? 0.5 : 0;
    const s = this.circuit.settings, had = this.stepAcc || 0, want = simRate(s) * dt / s.dt + had;
    const n = Math.floor(want);
    const done = n > 0 ? this.runSteps(n) : 0;
    this.stepAcc = done === n ? want - n : 0;
    return Math.max(0, done + this.stepAcc - had) * s.dt;
  }
  /* How long a frame may spend on the circuit (ms). Normally what leaves room for drawing at the screen's own
     pace. When that isn't enough, a little more would make the browser miss every other refresh and leave
     the computer idle half the time; so the circuit gets nearly all of two refreshes (three while sound
     plays, which matters more than how smoothly things move), less what drawing takes. Not while
     something is being dragged: then the hand comes first. */
  budget() {
    if ((this.tight || 0) < 3 || this.editor.drag || document.hidden) return 14;
    return clamp((Sound.streaming ? 48 : 32) - (this.drawMs || 6) - 1.5, 14, 42);
  }
  runSteps(n) {
    const t0 = performance.now(), most = this.budget();
    let i = 0;
    for (; i < n; i++) {
      if (!this.sim.step(true)) { this.failed(); break; }
      this.scope.sample(this.sim.t);
      if (((i & 7) === 7 || this.sim.took > 8) && performance.now() - t0 > most) { i++; break; }
    }
    const took = performance.now() - t0;
    this.tight = i < n ? Math.min(6, (this.tight || 0) + 1) : took < 9 ? 0 : this.tight;     // (frames running that it wasn't enough)
    this.simMs = took;
    this.simActive = true;
    this.sim.catchUp();
    if (this.sheetLinks?.length) sheetCurrents(this.sheetLinks);
    this.sim.wireCurrents();
    this.checkOverloads();
    return i;
  }
  /** Parts given more than they take are marked on the board and listed with the errors, while they are. */
  checkOverloads() {
    this.checkClashes();
    const ids = this.sim.overloaded(), key = [...ids].sort().join('|');
    if (key === (this.overKey || '')) return;
    this.overKey = key; this.overIds = ids;
    this.overErrors = [...ids].map((id) => this.elById?.get(id)).filter(Boolean).map((el) => {
      const [x, y] = termPos(el.c)[0] || [el.c.x, el.c.y];
      return { msg: `${el.c.name || TYPES[el.c.type].name} is overloaded: it would burn out`, places: [{ scope: el.scope, id: el.c.id, x, y }] };
    });
    this.renderErrors();
    this.editor.dirty = true;
  }
  /* Logic outputs that drive one wire or bus to different values: an error, shown until they have
     agreed for half a second (or, paused, at once). */
  checkClashes() {
    const now = performance.now(), m = (this.clashes ||= new Map());
    for (const els of this.sim.conflicts()) {
      const own = [...new Set(els.map((el) => (el.internal ? el.id.slice(0, el.id.indexOf('#')) : el.id)))].map((id) => this.elById?.get(id)).filter(Boolean);
      if (own.length > 1) m.set(own.map((e) => e.id).sort().join('|'), { own, t: now });
    }
    for (const [k, c] of m) if (now - c.t > (this.running ? 500 : 0)) m.delete(k);
    const key = [...m.keys()].join('/');
    if (key === (this.clashKey || '')) return;
    this.clashKey = key;
    this.renderErrors();
    this.editor.dirty = true;
  }
  clashErrors() {
    return [...(this.clashes?.values() || [])].map(({ own }) => ({
      msg: `${own[0].c.name || own[0].def.name} and ${own[1].c.name || own[1].def.name} drive the same wire to different values`,
      places: own.map((e) => { const [x, y] = termPos(e.c)[e.def.outPins ? e.def.outPins(e.c)[0] ?? 0 : 0] || [e.c.x, e.c.y]; return { scope: e.scope, id: e.c.id, x, y }; }),
    }));
  }
  /* The device or the board was shaken: a second of electrical noise on every node, the nudge a real
     circuit always has (an oscillator that sits on its balance point starts). */
  shaken() {
    const now = performance.now();
    if (!this.running || now < (this.noiseUntil || 0)) return;
    this.noiseUntil = now + 1000;
    this.toast('Shaken! The circuit gets a second of electrical noise');
    try { navigator.vibrate?.([15, 40, 15]); } catch { /* ignore */ }
  }
  /** Shaking the device: hard jerks that keep changing direction. (An iPhone or iPad asks first, on Run.) */
  initShake() {
    if (typeof DeviceMotionEvent === 'undefined') return;
    let hits = [], last = 0, sign = [0, 0, 0];
    const on = (e) => {
      const a = e.acceleration && e.acceleration.x !== null ? e.acceleration : null;
      if (!a) return;
      const v = [a.x || 0, a.y || 0, a.z || 0], k = v.reduce((m, x, i) => (Math.abs(x) > Math.abs(v[m]) ? i : m), 0), s = Math.sign(v[k]), now = performance.now();
      if (Math.abs(v[k]) < 12 || (sign[k] === s && now - last < 400)) return;
      sign = [0, 0, 0]; sign[k] = s; last = now;
      hits = hits.filter((t) => now - t < 1000); hits.push(now);
      if (hits.length >= 4) { hits = []; this.shaken(); }
    };
    const listen = () => { if (!this.shakeOn) { this.shakeOn = true; window.addEventListener('devicemotion', on); } };
    if (typeof DeviceMotionEvent.requestPermission !== 'function') { listen(); return; }
    this.askMotion = () => { this.askMotion = null; DeviceMotionEvent.requestPermission().then((r) => { if (r === 'granted') listen(); }, () => {}); };
  }
  failed() {
    this.setRunning(false);
    this.simErrors = [{ msg: this.sim.error || 'Simulation error', places: this.sim.errorPlaces(), sim: true }];
    this.renderErrors();
  }

  /** The analysis the play button runs, and its settings (remembered). */
  analysisCfg() {
    const a = this.settings.analysis && typeof this.settings.analysis === 'object' ? this.settings.analysis : (this.settings.analysis = {});
    if (!ANALYSES.some((x) => x.v === a.mode)) a.mode = 'tran';
    return a;
  }
  setAnalysis(mode) {
    const a = this.analysisCfg(); this.exampleMode = false;
    a.mode = mode; this.saveSettings();
    document.body.classList.toggle('an-mode', mode !== 'tran');
    if (!ON_BOARD(mode)) this.hideResults();
    if (ON_BOARD(mode)) { this.setRunning(false); Instruments.panels.get('__analysis')?.close(); this.showResults(); }
    else if (mode !== 'tran') { this.setRunning(false); this.openAnalysis(); }
    else { Instruments.panels.get('__analysis')?.close(); this.setRunning(this.running); }
    this.renderModeMenu();
    this.layoutPanels?.();
  }
  /** The operating point or the phasors, worked out and shown on the circuit (js/analysis.js, drawResults),
      with a bar for what they are; kept up to date as the circuit changes, until closed. */
  showResults() {
    const mode = this.analysisCfg().mode;
    clearTimeout(this.resT);
    try { this.results = Analysis.board(this, mode, this.phasorF); }
    catch (e) { console.error(e); this.results = { mode, error: `The analysis failed: ${e.message || e}` }; }
    this.results.for = this.net;

    this.renderResBar();
    this.editor.dirty = true;
  }
  hideResults() { clearTimeout(this.resT); if (!this.results) return; this.results = null; this.renderResBar(); this.editor.dirty = true; }
  renderResBar() {
    const bar = $('#res-bar'), r = this.results;
    bar.classList.toggle('on', !!r); document.body.classList.toggle('has-results', !!r);
    if (!r) return;
    $('#res-title').textContent = r.error || ANALYSES.find((a) => a.v === r.mode).label;
    bar.classList.toggle('bad', !!r.error);
    $('#res-f').hidden = r.mode !== 'phasor' || !!r.error;
    if (r.f && document.activeElement !== $('#res-freq')) $('#res-freq').value = fmtSI(r.f, 'Hz');
    $('#res-table').hidden = !!r.error; $('#res-table').textContent = r.mode === 'phasor' ? 'Diagram' : 'Table'; $('#res-table').title = r.mode === 'phasor' ? 'The phasor diagram, and all the results in a table' : 'All the results in a table';
    // Phasors as amplitude and angle, or as complex numbers: here for the circuit (the table has both).
    const form = $('#res-form');
    form.hidden = $('#res-f').hidden; form.textContent = '';
    form.appendChild(this.phasorSeg());
  }
  /** The switch between A∠φ and a+bj, which counts for the circuit and for the maths window. */
  phasorSeg() {
    return InstrPanel.prototype.seg([{ v: 'polar', label: 'A∠φ', title: 'Amplitude and angle' }, { v: 'complex', label: 'a+bj', title: 'Complex form' }], this.settings.phasorForm === 'complex' ? 'complex' : 'polar',
      (v) => { this.settings.phasorForm = v; this.saveSettings(); this.renderResBar(); this.editor.dirty = true; });
  }
  initResBar() {
    $('#res-close').innerHTML = ICONS.close;
    $('#res-close').onclick = () => this.hideResults();
    $('#res-table').onclick = () => { const pn = this.openAnalysis(); pn.run(); };
    const f = $('#res-freq');
    f.addEventListener('focus', () => f.select());
    f.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') f.blur(); e.stopPropagation(); });
    f.addEventListener('change', () => { const v = parseSI(f.value.replace(/hz\s*$/i, '')); if (v > 0) this.phasorF = v; this.showResults(); if (this.results?.f) f.value = fmtSI(this.results.f, 'Hz'); });
    f.addEventListener('blur', () => this.renderResBar());                 // (as it was taken: "2k" is 2 kHz)
  }
  /** What the board shows the voltages of: the results, while they are shown; else the running simulation. */
  get shown() { const r = this.fabric ? null : this.results; return r && !r.error && r.for === this.net && !this.editor.moving ? r : null; }
  /** The play button: run or pause in time; any other analysis, work it out (on the circuit, or in its window). */
  runPressed() {
    this.askMotion?.();
    if (ON_BOARD(this.analysisCfg().mode)) this.showResults();
    else if (this.analysisCfg().mode === 'tran') this.setRunning(!this.running);
    else { const pn = this.openAnalysis(); pn.run(); }
  }
  openAnalysis() {
    let pn = Instruments.panels.get('__analysis');
    if (!pn) { pn = new AnalysisPanel(this); Instruments.panels.set('__analysis', pn); }
    this.openSheet('#analysis');
    return pn;
  }
  renderModeMenu() {
    const m = $('#mode-menu'), cur = this.analysisCfg().mode;
    m.innerHTML = '';
    for (const a of ANALYSES) {
      const b = document.createElement('button');
      b.className = 'mi'; b.setAttribute('role', 'menuitemradio'); b.setAttribute('aria-checked', String(a.v === cur));
      b.innerHTML = `<span class="mi-ic">${ANALYSIS_ICONS[a.v]}</span><span class="mi-t"><b>${escapeHtml(a.label)}</b><small>${escapeHtml(a.sub)}</small></span><i class="tick"></i>`;
      b.onclick = () => { this.closeMenus(); this.setAnalysis(a.v); };
      m.appendChild(b);
    }
    // not an analysis, but what all of them are made of
    const s = document.createElement('hr'), b = document.createElement('button'); b.className = 'mi'; b.setAttribute('role', 'menuitem');
    b.innerHTML = '<span class="mi-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4H5v16h3M16 4h3v16h-3M9.5 9h.01M14.5 9h.01M9.5 15h.01M14.5 15h.01"/></svg></span><span class="mi-t"><b>The maths</b><small>The matrix and the equations, live</small></span>';
    b.onclick = () => { this.closeMenus(); this.openMaths(); }; m.append(s, b);
  }
  setRunning(on) {
    if (this.analysisCfg().mode !== 'tran') on = false;          // (another analysis is chosen: nothing runs in time)
    this.running = on;
    if (on && (this.sim.error || this.simErrors?.length)) { this.simErrors = []; this.recompile(); }
    const b = $('#btn-run');
    b.innerHTML = on ? ICONS.pause : ICONS.play;
    b.title = on ? 'Pause (Space)' : 'Run (Space)';
    b.setAttribute('aria-label', on ? 'Pause' : 'Run');
    b.setAttribute('aria-pressed', String(on));
    const mode = this.analysisCfg().mode;
    if (mode !== 'tran') {                                          // the analysis's own button
      const an = ANALYSES.find((x) => x.v === mode);
      b.innerHTML = ANALYSIS_ICONS[mode]; b.title = `${an.label}: work it out (Space)`; b.setAttribute('aria-label', an.label);
    }
    this.editor.dirty = true;
  }

  resetSim() {
    for (const el of this.net.elements) if (el.c._pressed || el.c._latched) { el.c._pressed = false; el.c._latched = false; }     // (buttons held down come up)
    for (const el of this.net.elements) el.def.letGo?.(el.c);
    this.noiseUntil = 0; this.sim.noise = 0;
    this.clashes = new Map(); this.clashKey = '';
    this.sim.reset();
    this.simActive = false;
    this.scope.clear();
    for (const e of this.net.edges) e.phase = 0;
    this.simErrors = [];
    this.overKey = ''; this.overIds = new Set(); this.overErrors = [];
    this.renderErrors();
    this.editor.dirty = true;
    this.updateLive();
  }
  stepOnce() {
    if (this.running) this.setRunning(false);
    this.sim.lightTau = 0; this.sim.noise = 0;
    this.runSteps(1);
    this.editor.dirty = true;
  }

  /* ================= bars and menus ================= */

  buildBars() {
    const ic = (id, name) => { const e = $(id); e.innerHTML = ICONS[name]; return e; };
    $('#btn-undo').onclick = () => this.undo();
    this.initToast();
    $('#btn-redo').onclick = () => this.redo();
    ic('#btn-step', 'step').onclick = () => this.stepOnce();
    ic('#btn-reset', 'reset').onclick = () => this.resetSim();
    ic('#btn-scope', 'scope').onclick = () => this.toggleScope();
    ic('#btn-inspector', 'inspector').onclick = () => this.togglePanel();
    $('#speed-icon').innerHTML = ICONS.gauge;
    $('#btn-run').onclick = () => this.runPressed();
    this.initResBar();
    this.renderModeMenu();
    document.body.classList.toggle('an-mode', this.analysisCfg().mode !== 'tran');
    $('#btn-mode').addEventListener('click', () => {
      const m = $('#mode-menu'), open = !m.classList.contains('open');
      this.closeMenus();
      if (!open) return;
      this.renderModeMenu();
      m.classList.add('open');
      $('#btn-mode').setAttribute('aria-expanded', 'true');
      const r = $('#bar-sim').getBoundingClientRect();
      this.besidePanel(m, r, this.edgeOf ? this.edgeOf(this.PANELS[1]) : 'top', 8);
    });
    this.setRunning(true);
    // The speed: circuit time per second, SIM_RATE_MIN to SIM_RATE_MAX on a logarithmic slider, in round steps.
    const span = Math.log10(SIM_RATE_MAX / SIM_RATE_MIN);
    this.slider($('#speed'), {
      get: () => Math.log10(simRate(this.circuit.settings) / SIM_RATE_MIN) / span,
      set: (t) => { setSimRate(this.circuit.settings, roundRate(SIM_RATE_MIN * Math.pow(10, t * span))); this.behind = false; this.gotRate = 0; this.meter = null; this.updateSpeedTitle(); },
      end: () => this.commit(),
    });
    this.initHLock();
    // The name: shown as "Untitled" until it has one; typing it renames the circuit (and its gallery file on the next save).
    const title = $('#doc-title');
    title.addEventListener('input', () => { const v = title.value.trim(); this.title = v && v !== 'Untitled' ? v.slice(0, 80) : ''; document.title = `${this.shownTitle()} – Circuit Lab`; this.autosave(); this.unsaved = true; Live.changed(true); });
    let named = '';
    title.addEventListener('focus', () => { named = this.title; });
    title.addEventListener('blur', () => { title.value = this.shownTitle(); if (this.title !== named) this.changed(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.quietSave(); });
    title.addEventListener('focus', () => title.select());
    title.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') title.blur(); e.stopPropagation(); });
    let wide = innerWidth;
    window.addEventListener('resize', () => {
      // (a phone's keyboard or address bar coming and going changes only the height: what is open stays)
      if (innerWidth !== wide || !matchMedia('(pointer: coarse)').matches) this.closeMenus();
      else if ($('#search-menu').classList.contains('open')) this.placeSearch();
      wide = innerWidth;
      this.applyPanels();
    });
  }

  updateSpeedTitle() {
    const s = this.circuit.settings, rate = simRate(s), sp = $('#speed');
    const behind = this.running && this.behind && this.gotRate > 0;
    sp.title = behind ? `This computer keeps up with ${fmtSI(this.gotRate, 's', 2)} of circuit time per second here — a longer time step runs faster`
      : `Simulation speed: ${fmtSI(rate, 's')} of circuit time per second`;
    sp.classList.toggle('behind', behind);
    $('#speed-label').textContent = `${fmtSI(rate, 's', 2)}/s`;
    sp.refresh?.();
  }
  viewChanged() {
    if (this.zoomRaf) return;
    this.zoomRaf = requestAnimationFrame(() => { this.zoomRaf = 0; $('#btn-zoom').textContent = `${Math.round(this.editor.zoom * 100)}%`; });
  }

  /* The menu and the zoom menu, as in Whiteboard: fixed menus that open under their buttons. */
  buildMenus() {
    const ed = this.editor;
    const mid = () => { const ins = this.insets(); return [ins.left + (ed.W - ins.left - ins.right) / 2, ins.top + (ed.H - ins.top - ins.bottom) / 2]; };
    this.ACTIONS = {
      new: () => this.openSheets('new'),
      examples: () => this.openExamples(),
      gallery: () => WB.gallery.open(),
      'save-gallery': () => this.saveDefault(),
      'save-to': () => this.saveAs(),
      open: () => this.openFrom(),
      stickers: () => WB.stickers.open(),
      copy: () => this.copy(),
      paste: () => this.paste(),
      export: () => this.openExport(),
      import: () => $('#import-input').click(),
      share: () => this.openShare(),
      'open-link': () => this.openSheet('#open-link', '#open-link-input'),
      settings: () => this.openSettings(),
      nova: () => this.toggleNova(),
      'zoom-in': () => ed.zoomAt(...mid(), 1.25),
      'zoom-out': () => ed.zoomAt(...mid(), 0.8),
      'zoom-100': () => { if (!this.settings.zoomLock) ed.zoomTo(100); },
      'zoom-fit': () => { if (!this.settings.zoomLock) ed.fit(true); },
      'zoom-lock': () => this.setZoomLock(!this.settings.zoomLock),
    };
    this.syncZoomLock();
    for (const b of document.querySelectorAll('#menu .mi, #zoom-menu .mi')) b.addEventListener('click', () => { this.closeMenus(); this.ACTIONS[b.dataset.act](); });
    $('#btn-menu').addEventListener('click', () => this.toggleMenu('#menu', '#btn-menu'));
    $('#btn-zoom').addEventListener('click', () => this.toggleMenu('#zoom-menu', '#btn-zoom'));
    $('#live-pill').addEventListener('click', () => { this.toggleMenu('#people-menu', '#live-pill'); if ($('#people-menu').classList.contains('open')) this.renderPeople(); });
    $('#people-share').addEventListener('click', () => { this.closeMenus(); this.openShare(); });
    document.addEventListener('pointerdown', (e) => {
      if (!e.target.closest('.menu, #btn-menu, #btn-zoom, #btn-search, #nav-path, #live-pill, #btn-mode, #lang-btn, .dd')) this.closeMenus();
    }, true);
  }
  toggleMenu(sel, btn) {
    const m = $(sel), open = !m.classList.contains('open');
    this.closeMenus();
    if (!open) return;
    if (sel === '#menu') {
      $('#mi-save-gallery span').textContent = this.fileHandle && this.saveTarget === 'file' ? `Save to “${this.fileHandle.name}”` : 'Save to gallery';
      this.squeezeMenu(m);
    }
    m.classList.add('open');
    $(btn).setAttribute('aria-expanded', 'true');
  }
  /* Where the menu doesn't fit the screen, items step aside in their data-squeeze order (as in Whiteboard). */
  squeezeMenu(menu) {
    const items = [...menu.querySelectorAll('[data-squeeze]')].sort((a, b) => a.dataset.squeeze - b.dataset.squeeze);
    items.forEach((b) => b.classList.remove('squeezed'));
    const room = innerHeight - menu.getBoundingClientRect().top - 12;
    for (const b of items) { if (menu.scrollHeight <= room) break; b.classList.add('squeezed'); }
    let prev = null;
    for (const el of menu.children) {
      if (el.tagName === 'HR') { el.classList.toggle('squeezed', !prev || prev.tagName === 'HR'); if (!el.classList.contains('squeezed')) prev = el; }
      else if (!el.classList.contains('squeezed')) prev = el;
    }
  }
  closeMenus() {
    for (const m of document.querySelectorAll('.menu.open')) if (m.id !== 'g-menu') m.classList.remove('open');
    this.pickAnchor?.setAttribute('aria-expanded', 'false');
    for (const b of document.querySelectorAll('#btn-menu, #btn-zoom, #btn-search, #nav-path, #live-pill, #btn-mode, #lang-btn, .dd, .err-more')) b.setAttribute('aria-expanded', 'false');
  }
  /* Zoom lock (the zoom menu, as in Whiteboard): the zoom stays where it is. Pinching only moves the
     board, and zoom in, zoom out, actual size and fit are off until it is unlocked. */
  setZoomLock(on) {
    this.settings.zoomLock = !!on; this.saveSettings(); this.syncZoomLock();
    this.toast(on ? 'Zoom locked' : 'Zoom unlocked');
  }
  syncZoomLock() {
    const on = !!this.settings.zoomLock;
    $('#btn-zoom').classList.toggle('locked', on);
    for (const m of document.querySelectorAll('#zoom-menu [data-act]')) {
      if (m.dataset.act === 'zoom-lock') m.setAttribute('aria-checked', String(on));
      else m.disabled = on;
    }
  }
  /* The sideways lock (beside undo, on a sheet, as in Whiteboard): the sheet stays centred left to
     right, and moving the board only scrolls it up and down. */
  hLocked() { return !!this.settings.hLock && isSheet(this.circuit.board); }
  initHLock() {
    $('#btn-hlock').addEventListener('click', () => {
      this.settings.hLock = !this.settings.hLock; this.saveSettings(); this.refreshHLock();
      this.toast(this.settings.hLock ? 'The sheet stays centred: moving scrolls it up and down' : 'The sheet moves freely again');
      if (this.settings.hLock) this.editor.viewAnim = null;
    });
  }
  refreshHLock() {
    const sheet = isSheet(this.circuit.board), b = $('#btn-hlock');
    if (b.hidden === sheet) { b.hidden = $('#hlock-sep').hidden = !sheet; }
    b.setAttribute('aria-pressed', String(this.hLocked()));
  }

  /** An example circuit, its notes, labels and name in the interface's language (they are the app's words). */
  exampleData(ex) {
    const d = ex.build(), t = (s) => (WB.l10n ? WB.l10n.t(s) : s);
    for (const c of d.components || []) {
      if (!c.props) continue;
      if (c.type === 'text' && typeof c.props.text === 'string') c.props.text = t(c.props.text);
      if (typeof c.props.label === 'string' && c.props.label) c.props.label = t(c.props.label);
    }
    d.title = t(ex.name);
    return d;
  }
  setCursor() { const t = this.editor.tool; this.editor.cv.style.cursor = t === 'wire' ? 'crosshair' : t === 'hand' ? 'grab' : t === 'laser' ? 'none' : 'default'; }
  setTool(t) {
    this.editor.tool = t;
    if (this.editor.placing) this.editor.cancelPlacing();
    if (this.editor.route) this.editor.endRoute();
    for (const b of document.querySelectorAll('#dock .tool')) b.setAttribute('aria-pressed', String(b.dataset.tool === t));
    this.setCursor();
    this.editor.cv.classList.toggle('t-laser', t === 'laser');
    if (t !== 'laser') this.editor.laserOff();
  }

  /* Theme and canvas colour, as in Whiteboard's settings. */
  applyTheme() {
    const s = this.settings, root = document.documentElement;
    const dark = s.theme === 'dark' || (s.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    root.dataset.theme = dark ? 'dark' : 'light';
    const c = s.canvas === 'light' ? '#ffffff' : s.canvas === 'dark' ? '#1c1c1e' : s.canvas === 'custom' ? s.canvasCustom : '';
    if (c) root.style.setProperty('--canvas', c); else root.style.removeProperty('--canvas');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = dark ? '#1c1c1e' : '#ffffff';
    if (!this.themeWatch) {
      this.themeWatch = matchMedia('(prefers-color-scheme: dark)');
      this.themeWatch.addEventListener('change', () => this.settings.theme === 'system' && this.applyTheme());
    }
    if (this.editor) { this.editor.readColors(); this.drawPaletteIcons(); this.scope.dirty = true; }
  }
  canvasColor() { return getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim() || '#ffffff'; }

  /* ================= panels ================= */

  togglePanel(force) {
    this.settings.inspector = force ?? !this.settings.inspector;
    this.applyPanels();
    this.saveSettings();
    if (this.settings.inspector) this.refreshInspector(true);
  }

  /* The oscilloscope runs across the free width above whatever lies at the bottom. A panel at the side
     makes it move over only if it reaches down into the oscilloscope's height: a short parameters
     panel leaves the oscilloscope its full width. */
  fitScopeSides() {
    const R = this.scopeRoom;
    if (!R) return;
    const root = document.documentElement, h = Math.round(this.scopeH || this.settings.scopeH) + 10;
    const top = R.off.bottom - h;
    let l = R.U.l, r = R.U.r;
    for (const { el, edge } of R.sides) {
      const b = el.getBoundingClientRect();
      if (!b.width || b.bottom + R.GAP <= top) continue;
      if (edge === 'left') l = Math.max(l, b.right + R.GAP); else r = Math.min(r, b.left - R.GAP);
    }
    root.style.setProperty('--scope-l', Math.round(l) + 'px');
    root.style.setProperty('--scope-r', Math.round(innerWidth - r) + 'px');
  }
  applyPanels() {
    document.body.classList.toggle('no-inspector', !this.settings.inspector);
    document.body.classList.toggle('scope-open', !!this.settings.scope);
    $('#btn-inspector').setAttribute('aria-pressed', String(!!this.settings.inspector));
    $('#btn-scope').setAttribute('aria-pressed', String(!!this.settings.scope));
    if (this.PANELS) this.layoutPanels();
  }

  /* ================= docked panels (Whiteboard's "Docked panels") =================
     The dock, the simulation bar and the parameters can be dragged by their body (anywhere that
     isn't a control; the parameters by their heading). Let go, a panel docks at the nearest edge of
     the screen: upright at the left or right, lying flat at the top or bottom (the parameters only
     at the left or right). At the top, a panel that fits between the title bar and the undo bar
     sits in that row; otherwise below them. Panels at the same edge stack, the dock nearest it. */
  initPanels() {
    const ALL = ['left', 'right', 'top', 'bottom'];
    this.PANELS = [
      { el: $('#dock'), key: 'dockEdge', def: 'bottom', edges: ALL },
      { el: $('#bar-sim'), key: 'simEdge', def: 'top', edges: ALL },
      { el: $('#inspector'), key: 'inspEdge', def: 'left', edges: ['left', 'right'] },
    ];
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;left:var(--pad);top:var(--top);right:var(--padr);bottom:var(--bottom)';
    document.body.appendChild(probe);
    this.insetProbe = probe;
    const CONTROLS = 'button, input, textarea, a, .fslider, [role="slider"], #parts, .menu';
    const nearest = (p, x, y) => {
      const d = { left: x, right: innerWidth - x, top: y, bottom: innerHeight - y };
      return p.edges.reduce((a, b) => (d[b] < d[a] ? b : a));
    };
    for (const p of this.PANELS) {
      const el = p.el;
      el.addEventListener('pointerdown', (e) => {
        if ((e.button !== 0 && e.pointerType === 'mouse') || e.target.closest(CONTROLS) || this.panelDrag) return;
        if (el.id === 'inspector' && !e.target.closest('.ihead')) return;      // (the rest of it scrolls)
        e.preventDefault();
        this.closeMenus();
        el.setPointerCapture(e.pointerId);
        const r = el.getBoundingClientRect();
        this.panelDrag = { p, id: e.pointerId, ox: e.clientX - r.left, oy: e.clientY - r.top, x0: e.clientX, y0: e.clientY, moved: false };
      });
      el.addEventListener('pointermove', (e) => {
        const d = this.panelDrag;
        if (!d || d.p !== p || e.pointerId !== d.id) return;
        if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 4) return;
        if (!d.moved) { d.moved = true; el.classList.remove('docked-snap'); el.classList.add('docked-drag'); }
        // Turning upright or flat near an edge of the other kind, keeping the same spot along it under the pointer.
        const edge = nearest(p, e.clientX, e.clientY), wasUp = el.classList.contains('vert');
        if (UPRIGHT(edge) !== wasUp && el.id !== 'inspector') {
          const t = wasUp ? d.oy / el.offsetHeight : d.ox / el.offsetWidth;
          this.orient(p, edge);
          el.style.maxWidth = el.style.maxHeight = '';
          if (wasUp) { d.ox = t * el.offsetWidth; d.oy = el.offsetHeight / 2; } else { d.oy = t * el.offsetHeight; d.ox = el.offsetWidth / 2; }
        }
        const w = el.offsetWidth, h = el.offsetHeight;
        el.style.left = clamp(e.clientX - d.ox, 4 - w / 2, innerWidth - w / 2 - 4) + 'px';
        el.style.top = clamp(e.clientY - d.oy, 4 - h / 2, innerHeight - h / 2 - 4) + 'px';
      });
      const end = (e) => {
        const d = this.panelDrag;
        if (!d || d.p !== p || e.pointerId !== d.id) return;
        this.panelDrag = null;
        if (!d.moved) return;
        if (e.type !== 'pointercancel') { this.settings[p.key] = nearest(p, e.clientX, e.clientY); this.saveSettings(); }
        for (const q of this.PANELS) q.el.classList.add('docked-snap');
        $('#scope').classList.add('docked-snap');
        this.layoutPanels();
        clearTimeout(this.snapT);
        this.snapT = setTimeout(() => { this.PANELS.forEach((q) => q.el.classList.remove('docked-snap')); $('#scope').classList.remove('docked-snap'); }, 380);
        el.classList.remove('docked-drag');
        this.editor.dirty = true;
      };
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
    }
    addEventListener('resize', () => this.layoutPanels());
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => { if (!this.panelDrag) this.layoutPanels(); });
      [...this.PANELS.map((p) => p.el), $('#bar-file'), $('#bar-view')].forEach((el) => ro.observe(el));
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => this.layoutPanels());
    this.layoutPanels();
  }
  edgeOf(p) { const e = this.settings[p.key]; return p.edges.includes(e) ? e : p.def; }
  orient(p, edge) {
    const up = UPRIGHT(edge);
    p.el.classList.toggle('vert', up); p.el.classList.toggle('horiz', !up);
    p.el.dataset.edge = edge;
  }
  layoutPanels() {
    if (!this.PANELS) return;
    const GAP = 8, root = document.documentElement;
    const r = this.insetProbe.getBoundingClientRect(), f = $('#bar-file').getBoundingClientRect(), v = $('#bar-view').getBoundingClientRect();
    /* The sheets' bar (as Whiteboard's): in the top row, left of the undo bar, when it fits there clear
       of the title and of the simulation bar in the middle; otherwise
       just under the undo bar. */
    const nb = $('#bar-nav');
    let n = null, navRow = false;
    if (!nb.hidden) {
      const w = nb.offsetWidth, left = v.left - GAP - w, sim = $('#bar-sim');
      const mid = this.edgeOf(this.PANELS[1]) === 'top' ? sim.offsetWidth : 0;      // (the selection bar moves under the row when it doesn't fit)
      navRow = left >= f.right + GAP * 2 && (innerWidth <= 600 || left >= innerWidth / 2 + mid / 2 + 16);
      nb.classList.toggle('in-row', navRow);
      nb.style.right = navRow ? Math.round(innerWidth - v.left + GAP) + 'px' : '';
      nb.style.top = navRow ? Math.round(v.top) + 'px' : '';
      n = nb.getBoundingClientRect();
    }
    const U = { l: r.left, r: r.right, t: r.top, b: r.bottom, below: Math.max(f.bottom, v.bottom, n && !navRow ? n.bottom : 0) + GAP,
      row: { l: f.right + GAP * 2, r: (navRow ? n.left : v.left) - GAP * 2, mid: (Math.min(f.top, v.top) + Math.max(f.bottom, v.bottom)) / 2 } };
    const off = { left: U.l, right: U.r, top: U.below, bottom: U.b };
    let rowFree = true, inRow = false;
    const sides = [];                                         // upright panels at the sides, for the oscilloscope
    const insp = $('#inspector'), overlay = NARROW();          // (on a phone the parameters lie over the board)
    // Flat panels first (they set the room top and bottom), then the upright ones between them.
    const flat = this.PANELS.filter((p) => !UPRIGHT(this.edgeOf(p))), up = this.PANELS.filter((p) => UPRIGHT(this.edgeOf(p)));
    // The row between the top bars goes to the simulation bar first (it fits there), then to the dock.
    let rowOwner = null;
    for (const p of [...flat].sort((a, b) => (a.el.id === 'bar-sim' ? -1 : b.el.id === 'bar-sim' ? 1 : 0))) {
      if (this.edgeOf(p) !== 'top' || (this.panelDrag && this.panelDrag.p === p && this.panelDrag.moved)) continue;
      this.orient(p, 'top');
      p.el.style.maxWidth = '';
      if (p.el.offsetWidth <= U.row.r - U.row.l) { rowOwner = p; break; }
    }
    for (const p of [...flat, ...up]) {
      const el = p.el, edge = this.edgeOf(p), upright = UPRIGHT(edge), shown = el !== insp || this.settings.inspector;
      if (this.panelDrag && this.panelDrag.p === p && this.panelDrag.moved) {   // still being dragged: it keeps its place in the stack
        if (!upright) { const h = el.offsetHeight; if (edge === 'top') off.top += h + GAP; else off.bottom -= h + GAP; }
        continue;
      }
      this.orient(p, edge);
      el.style.maxWidth = upright ? '' : Math.max(120, U.r - U.l) + 'px';
      el.style.maxHeight = upright ? Math.max(120, off.bottom - off.top) + 'px' : '';
      if (el.id === 'dock') this.fitDock(upright ? off.bottom - off.top : U.r - U.l);
      const w = el.offsetWidth, h = el.offsetHeight;
      let x, y;
      if (upright) {
        y = el === insp ? off.top : clamp((U.t + U.b) / 2 - h / 2, off.top, Math.max(off.top, off.bottom - h));
        x = edge === 'left' ? off.left : off.right - w;
        if (shown && !(el === insp && overlay)) { if (edge === 'left') off.left += w + GAP; else off.right -= w + GAP; }
        if (shown && !(el === insp && overlay)) sides.push({ el, edge });
      } else if (p === rowOwner) {
        // In the row of the top bars, level with them: centred on the screen if it fits there, else between the bars.
        inRow = true;
        x = clamp((U.l + U.r) / 2 - w / 2, U.row.l, U.row.r - w);
        y = Math.max(4, U.row.mid - h / 2);
        off.top = Math.max(off.top, y + h + GAP);
      } else {
        x = clamp((U.l + U.r) / 2 - w / 2, U.l, Math.max(U.l, U.r - w));
        y = edge === 'top' ? off.top : off.bottom - h;
        if (edge === 'top') { off.top += h + GAP; rowFree = false; } else off.bottom -= h + GAP;
      }
      el.style.left = Math.round(x) + 'px'; el.style.top = Math.round(y) + 'px';
      if (el === insp) el.style.setProperty('--hx', edge === 'left' ? '-12px' : '12px');
    }
    // Nova's panel, or a board's code: at the right, between what lies at the top and the bottom; the board makes room.
    const nv = this.codeOpen ? $('#code') : this.plcOpen ? $('#plc') : $('#nova'), side = this.codeOpen || this.plcOpen || this.novaOpen;
    if (side && nv) {
      const w = this.codeOpen ? ($('#code').dataset.mode === 'blocks' ? clamp(innerWidth * 0.5, 300, 760) : clamp(innerWidth * 0.42, 300, 560)) : this.plcOpen ? clamp(innerWidth * 0.5, 300, 760) : Math.min(360, Math.max(260, innerWidth - 40)), narrow = innerWidth <= 640;
      nv.style.width = (narrow ? innerWidth - 16 : w) + 'px';
      nv.style.left = Math.round(narrow ? 8 : off.right - w) + 'px';
      nv.style.top = Math.round(off.top) + 'px';
      nv.style.height = Math.max(200, Math.round(off.bottom - off.top)) + 'px';
      if (!narrow) { off.right -= w + GAP; sides.push({ el: nv, edge: 'right' }); }
      // The code window can take the whole screen, but for a little space around it.
      const big = !!((this.codeOpen && this.code.big) || (this.plcOpen && this.plc.big)), P = narrow ? 8 : 12;
      nv.classList.toggle('big', big);
      if (big) Object.assign(nv.style, { left: P + 'px', top: P + 'px', width: innerWidth - 2 * P + 'px', height: innerHeight - 2 * P + 'px' });
    }
    // With Nova open, the selection bar centres in the room left of it.
    if (side && innerWidth > 640) root.style.setProperty('--selbar-x', Math.round((U.l + off.right) / 2) + 'px');
    else root.style.removeProperty('--selbar-x');
    // The oscilloscope: across the free width, above whatever lies at the bottom.
    this.scopeRoom = { U, off, sides, GAP };
    this.fitScopeSides();
    root.style.setProperty('--scope-b', Math.round(innerHeight - off.bottom) + 'px');
    const scope = this.settings.scope ? Math.round(this.scopeH || this.settings.scopeH) + 10 : 0;
    root.style.setProperty('--toast-b', Math.round(innerHeight - off.bottom + scope + 14) + 'px');
    this.lay = { top: off.top, left: off.left, right: innerWidth - off.right, bottom: innerHeight - off.bottom + scope };
    this.selRow = inRow ? null : Math.round(U.below);
    this.selBelow = Math.round(inRow ? off.top : U.below);
    root.style.setProperty('--banner-top', Math.round(this.selBelow + (inRow ? 0 : 56)) + 'px');
    this.fitSelBar();
    this.editor.dirty = true;
  }
  /* Where the dock doesn't fit along its edge, the parts scroll; on a narrow screen lying flat, the
     parts take a row of their own above the tools. */
  fitDock(room) {
    const dock = $('#dock');
    dock.classList.toggle('two-rows', dock.classList.contains('horiz') && innerWidth <= 640);
    void room;
  }
  /* The selection bar: in the row of the top bars when it fits there (only its icons if need be, as
     in Whiteboard); otherwise just under them (or under a panel in that row). */
  fitSelBar() {
    this.fitSelBarRow();
    // Under the error banner when that is up, never over it (its list and the selection's Delete would meet).
    const bar = $('#sel-bar'), bn = $('#banner'), root = document.documentElement;
    if (!bar.classList.contains('on') || bn.hidden) return;
    const br = bn.getBoundingClientRect(), set = parseFloat(root.style.getPropertyValue('--selbar-top')), h = bar.offsetHeight;
    const top = Number.isFinite(set) ? set : bar.getBoundingClientRect().top;
    if (top < br.bottom + 6 && top + h > br.top - 6) root.style.setProperty('--selbar-top', Math.round(br.bottom + 8) + 'px');
  }
  fitSelBarRow() {
    const bar = $('#sel-bar'), root = document.documentElement;
    if (!bar.classList.contains('on') || this.selBelow === undefined) return;
    const hits = () => {
      const r = bar.getBoundingClientRect();
      return ['#bar-file', '#bar-view', '#bar-sim', '#dock', '#bar-nav', '#nova', '#code', ...(this.settings.inspector && !NARROW() ? ['#inspector'] : [])].some((s) => { const q = $(s).getBoundingClientRect(); return q.width && r.left < q.right + 8 && r.right > q.left - 8 && r.top < q.bottom && r.bottom > q.top; });
    };
    bar.classList.remove('compact', 'wrap'); bar.style.left = bar.style.maxWidth = '';
    if (this.selRow !== null) {
      root.style.removeProperty('--selbar-top');
      if (!hits()) return;
      bar.classList.add('compact');
      if (!hits()) return;
      bar.classList.remove('compact');
    }
    root.style.setProperty('--selbar-top', this.selBelow + 'px');
    // Between the panels at the sides, where they reach up to its row.
    let l = 0, r = innerWidth;
    for (const { el, edge } of this.scopeRoom?.sides || []) {
      const x = parseFloat(el.style.left), y = parseFloat(el.style.top);
      if (!(y < this.selBelow + bar.offsetHeight + 4)) continue;
      if (edge === 'left') l = Math.max(l, x + el.offsetWidth); else r = Math.min(r, x);
    }
    const room = r - l - 16;
    if (bar.offsetWidth > room) bar.classList.add('compact');
    if (bar.offsetWidth > room) { bar.classList.add('wrap'); bar.style.maxWidth = room + 'px'; }      // still too wide (a phone): two rows
    // In the middle of the screen, as the row above; moved aside only as far as a panel makes it.
    const half = bar.offsetWidth / 2 + 8;
    bar.style.left = Math.round(r - l < 2 * half ? (l + r) / 2 : clamp(innerWidth / 2, l + half, r - half)) + 'px';
  }
  /** Put a popover beside a docked panel, on the side away from its edge. */
  besidePanel(m, r, edge, gap) {
    const mw = m.offsetWidth, mh = m.offsetHeight;
    let x, y, o;
    if (edge === 'right') { x = r.left - gap - mw; y = r.top + r.height / 2 - mh / 2; o = `calc(100% + ${gap}px) 50%`; }
    else if (edge === 'top') { x = r.left + r.width / 2 - mw / 2; y = r.bottom + gap; o = `50% -${gap}px`; }
    else if (edge === 'bottom') { x = r.left + r.width / 2 - mw / 2; y = r.top - gap - mh; o = `50% calc(100% + ${gap}px)`; }
    else { x = r.right + gap; y = r.top + r.height / 2 - mh / 2; o = `-${gap}px 50%`; }
    m.style.left = clamp(x, 8, Math.max(8, innerWidth - mw - 8)) + 'px';
    m.style.top = clamp(y, 8, Math.max(8, innerHeight - mh - 8)) + 'px';
    m.style.transformOrigin = o;
  }

  /* ================= the app's own controls (no browser widgets anywhere) ================= */

  /** A dropdown: a button showing the choice, opening a menu of the choices (Whiteboard's menu look). */
  dropdown(options, value, onSet) {
    const b = document.createElement('button');
    b.className = 'dd'; b.type = 'button';
    b.setAttribute('aria-haspopup', 'listbox'); b.setAttribute('aria-expanded', 'false');
    const show = (v) => {
      value = v;
      const o = options.find((x) => String(x.value) === String(v));
      b.innerHTML = `<span>${escapeHtml(o ? o.label : String(v))}</span>${ICONS.chevDown}`;
    };
    show(value);
    b.addEventListener('click', (e) => { e.preventDefault(); this.pick(b, options, value, (v) => { show(v); onSet(v); }); });
    b.setValue = show;
    return b;
  }
  pick(anchor, options, value, onPick) {
    const m = $('#pick-menu');
    if (m.classList.contains('open') && this.pickAnchor === anchor) { this.closeMenus(); return; }
    this.closeMenus();
    this.pickAnchor = anchor;
    m.innerHTML = '';
    for (const o of options) {
      const it = document.createElement('button');
      it.className = 'mi'; it.setAttribute('role', 'option');
      it.setAttribute('aria-selected', String(String(o.value) === String(value)));
      it.innerHTML = `<span>${escapeHtml(o.label)}</span><i class="tick"></i>`;
      it.onclick = () => { this.closeMenus(); onPick(o.value); };
      m.appendChild(it);
    }
    const r = anchor.getBoundingClientRect();
    m.style.left = '0px';                                  // (measured where there is room: its lines aren't to break)
    m.style.minWidth = Math.max(160, r.width) + 'px';
    m.style.maxHeight = Math.max(140, Math.min(360, Math.max(innerHeight - r.bottom, r.top) - 20)) + 'px';
    m.classList.add('open');
    anchor.setAttribute('aria-expanded', 'true');
    const w = m.offsetWidth, h = m.offsetHeight, below = innerHeight - r.bottom - 12 >= h || r.top < innerHeight - r.bottom;
    m.style.left = clamp(r.left, 8, Math.max(8, innerWidth - w - 8)) + 'px';
    m.style.top = clamp(below ? r.bottom + 6 : r.top - 6 - h, 8, Math.max(8, innerHeight - h - 8)) + 'px';
    m.style.transformOrigin = `${Math.round(r.left + r.width / 2 - parseFloat(m.style.left))}px ${below ? -6 : h + 6}px`;
    m.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }

  /** A slider in Whiteboard's look (a filled squircle bar): drag or tap along it; arrows step it. */
  makeSlider(label) {
    const el = document.createElement('div');
    el.className = 'fslider wide'; el.tabIndex = 0;
    el.setAttribute('role', 'slider'); el.setAttribute('aria-label', label);
    el.innerHTML = '<div class="fslider-fill"></div><output></output>';
    return el;
  }
  slider(el, { get, set, end, text }) {
    let id = null;
    const vert = () => !!el.closest('#bar-sim.vert');
    const at = (e) => { const r = el.getBoundingClientRect(); return clamp(vert() ? (r.bottom - e.clientY) / r.height : (e.clientX - r.left) / r.width, 0, 1); };
    const show = () => {
      const t = clamp(get(), 0, 1);
      el.style.setProperty('--t', t.toFixed(4));
      el.setAttribute('aria-valuenow', String(Math.round(t * 100)));
      const out = el.querySelector(':scope > output');
      if (out && text) out.textContent = text();
    };
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault(); e.stopPropagation();
      el.setPointerCapture(e.pointerId); id = e.pointerId;
      el.classList.add('active');
      set(at(e)); show();
    });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === id) { set(at(e)); show(); } });
    const up = (e) => { if (e.pointerId !== id) return; id = null; el.classList.remove('active'); end?.(); };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('click', (e) => e.preventDefault());
    el.addEventListener('keydown', (e) => {
      const d = { ArrowUp: 0.02, ArrowRight: 0.02, ArrowDown: -0.02, ArrowLeft: -0.02 }[e.key];
      if (!d) return;
      e.preventDefault(); e.stopPropagation();
      set(clamp(get() + d, 0, 1)); show(); end?.();
    });
    el.refresh = show;
    show();
    return el;
  }

  /* Hover texts in the app's own look (never the browser's): every title="…" becomes one. A
     trailing "(key)" shows as a key; "Name — description" puts the description under the name. */
  initTips() {
    const tip = document.createElement('div');
    tip.id = 'tip'; tip.className = 'glass'; tip.setAttribute('role', 'tooltip');
    document.body.appendChild(tip);
    const take = (el) => { const t = el.getAttribute('title'); el.removeAttribute('title'); if (t) el.dataset.tip = t; else delete el.dataset.tip; if (el === target && tip.classList.contains('on')) show(el); };
    const sweep = (node) => { if (node.nodeType !== 1) return; if (node.hasAttribute('title')) take(node); for (const el of node.querySelectorAll('[title]')) take(el); };
    new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'attributes') { if (m.target.hasAttribute('title')) take(m.target); }
        else for (const n of m.addedNodes) sweep(n);
      }
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] });
    let target = null, timer = 0, lastHide = 0;
    sweep(document.body);
    const hide = () => { clearTimeout(timer); if (tip.classList.contains('on')) lastHide = performance.now(); tip.classList.remove('on'); };
    const show = (el) => {
      const raw = el.dataset.tip || '';
      if (!raw || !el.isConnected) return;
      const [head, ...rest] = raw.split(' — ');
      const m = head.match(/^(.*?)\s*\(([^()]{1,18})\)$/);
      tip.innerHTML = `<b>${escapeHtml(m ? m[1] : head)}</b>${m ? `<kbd>${escapeHtml(m[2])}</kbd>` : ''}${rest.length ? `<p>${escapeHtml(rest.join(' — '))}</p>` : ''}`;
      tip.classList.toggle('long', !!rest.length);
      const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, gap = 8;
      const edge = el.closest('[data-edge]')?.dataset.edge;
      let x = r.left + r.width / 2 - w / 2, y = r.bottom + gap;
      if (edge === 'left') { x = r.right + gap; y = r.top + r.height / 2 - h / 2; }
      else if (edge === 'right') { x = r.left - gap - w; y = r.top + r.height / 2 - h / 2; }
      else if (edge === 'bottom' || y + h > innerHeight - 8) y = r.top - gap - h;
      tip.style.left = clamp(x, 8, Math.max(8, innerWidth - w - 8)) + 'px';
      tip.style.top = clamp(y, 8, Math.max(8, innerHeight - h - 8)) + 'px';
      tip.classList.add('on');
    };
    document.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse') return;
      const el = e.target.closest('[data-tip]');
      if (el === target) return;
      hide(); target = el;
      if (!el || el.closest('.menu.open, .docked-drag') || document.body.classList.contains('dragging-part')) return;
      timer = setTimeout(() => show(el), performance.now() - lastHide < 600 ? 80 : 600);   // the next one comes quickly
    });
    document.addEventListener('pointerdown', () => { hide(); target = null; }, true);
    addEventListener('keydown', hide, true);
    addEventListener('wheel', hide, { passive: true, capture: true });
    addEventListener('blur', hide);
  }


  /** The board's free area, inside the docked panels (set by layoutPanels). */
  insets() { return this.lay || { top: 70, left: 0, right: 0, bottom: 80 }; }

  /* ================= the dock ================= */

  buildDock() {
    for (const b of document.querySelectorAll('#dock .tool')) b.addEventListener('click', () => this.setTool(b.dataset.tool));
    // Text and net labels: like any part, tapped to place (again and again) or dragged out onto the board.
    for (const b of document.querySelectorAll('#dock [data-place]')) this.bindPartDrag(b, b.dataset.place);
    $('#btn-sticker').addEventListener('click', () => WB.stickers.open());
    $('#btn-search').addEventListener('click', () => this.toggleSearch());
    const host = $('#parts');
    this.fillParts();
    // A mouse wheel scrolls the parts sideways.
    host.addEventListener('wheel', (e) => { if (!$('#dock').classList.contains('vert') && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { host.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    const search = $('#search');
    search.addEventListener('input', () => this.renderSearch());
    search.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const first = $('#search-results .part');
        if (first) { this.closeMenus(); search.blur(); this.startPlacing(first.dataset.type, true); }
      } else if (e.key === 'Escape') { this.closeMenus(); search.blur(); }
    });
    requestAnimationFrame(() => this.drawPaletteIcons());
  }
  /* The parts in the dock, by category (text, net labels and sheets have their own buttons at the
     left); then your own parts; at the very end, More… opens the parts browser. */
  fillParts() {
    const host = $('#parts');
    host.innerHTML = '';
    let first = true;
    const sep = (cat) => { if (!first) { const s = document.createElement('span'); s.className = 'psep'; s.title = cat; host.appendChild(s); } first = false; };
    const inDock = (d) => this.partFits(d) && d.type !== 'text' && d.type !== 'netlabel' && !d.dockTool && !d.hidden && this.showsPart(d);
    for (const cat of CATEGORIES) {
      const types = Object.values(TYPES).filter((d) => d.cat === cat && inDock(d) && !d.custom);
      if (!types.length) continue;
      sep(cat);
      for (const d of types) host.appendChild(this.partButton(d));
    }
    const mine = Object.values(TYPES).filter((d) => d.custom && inDock(d)).sort((a, b) => a.cat.localeCompare(b.cat) || a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (mine.length) { sep('Your parts'); for (const d of mine) host.appendChild(this.partButton(d)); }
    if (this.fabricBoard()) { requestAnimationFrame(() => this.drawPaletteIcons()); return; }
    const more = document.createElement('button');
    more.className = 'part more'; more.title = 'All parts — the parts browser: built-in parts and your own, to place, make, import or edit';
    more.innerHTML = '<span>More…</span>';
    more.onclick = () => this.openPartsBrowser();
    sep('More');
    host.appendChild(more);
    requestAnimationFrame(() => this.drawPaletteIcons());
  }

  partButton(d) {
    const it = document.createElement('button');
    it.className = 'part';
    it.dataset.type = d.type;
    it.title = d.desc ? `${d.name} — ${d.desc}` : d.name;
    it.setAttribute('aria-label', d.name);
    it.setAttribute('aria-pressed', 'false');
    it.innerHTML = `<canvas></canvas><span>${escapeHtml(d.name)}</span>`;
    this.bindPartDrag(it, d.type);
    return it;
  }

  /* The browser's graphics process can restart (the tab goes blank for a moment): what was drawn is gone then, and the
     browser says so when there is something to draw on again. */
  repaintAll() {
    clearTimeout(this.repaintT);
    this.repaintT = setTimeout(() => { this.editor.dirty = true; this.scope.dirty = true; this.drawPaletteIcons(); this.refreshInspector(true); }, 60);
  }
  drawPaletteIcons() {
    const colors = { ...this.editor.colors };
    for (const el of document.querySelectorAll('.part')) if (el.dataset.type && TYPES[el.dataset.type]) Editor.drawIcon(el.querySelector('canvas'), el.dataset.type, colors);
  }
  /* A part in the dock (or the search, or the parts browser): dragged out, it lands where it is let go
     and that is all; tapped or clicked, it is put down at every tap or click until cancelled (a tap
     on it again, the toast's Done, Esc, or a right click). With a finger, a drag along the dock (or up
     and down the search and the parts browser) scrolls it; one across it, or holding still first, picks
     the part up. The drag is followed on the whole window: what it began on may close under it. */
  bindPartDrag(el, type) {
    el.draggable = false;
    el.addEventListener('dragstart', (e) => e.preventDefault());
    el.addEventListener('contextmenu', (e) => { if (this.partHeld) e.preventDefault(); });
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const id = e.pointerId, sx = e.clientX, sy = e.clientY, touch = e.pointerType === 'touch', list = el.closest('#parts, #search-results, #pb-grid');
      const along = !list || (list.id === 'parts' && !el.closest('#dock')?.classList.contains('vert')) ? 'x' : 'y';
      let dragging = false, gone = false, at = [sx, sy];
      const pick = () => {
        dragging = true;
        clearTimeout(holdT);
        const browser = el.closest('#partsbrowser');
        this.startPlacing(type, false);
        this.closeMenus();
        if (browser) this.closeSheet('#partsbrowser');
        document.body.classList.add('dragging-part');
        this.editor.ghostAt(...at);
      };
      // (held still for a moment: picked up, whichever way it then goes)
      const holdT = touch && list ? setTimeout(() => { if (!gone && !dragging) { this.partHeld = true; try { navigator.vibrate?.(12); } catch { /* ignore */ } pick(); } }, 350) : 0;
      const move = (ev) => {
        if (gone || ev.pointerId !== id) return;
        at = [ev.clientX, ev.clientY];
        const dx = ev.clientX - sx, dy = ev.clientY - sy, a = Math.abs(along === 'x' ? dx : dy), b = Math.abs(along === 'x' ? dy : dx);
        if (!dragging) {
          if (touch && list && a > 10 && a > b * 1.4) { stop(); gone = true; return; }   // scrolling the list
          if (Math.hypot(dx, dy) > (touch ? 10 : 6)) pick();
        }
        if (dragging) { ev.preventDefault(); this.editor.ghostAt(ev.clientX, ev.clientY); }
      };
      const noScroll = (ev) => { if (dragging && ev.cancelable) ev.preventDefault(); };
      const stop = () => {
        clearTimeout(holdT);
        window.removeEventListener('pointermove', move, true);
        window.removeEventListener('pointerup', up, true);
        window.removeEventListener('pointercancel', up, true);
        el.removeEventListener('touchmove', noScroll);
        document.body.classList.remove('dragging-part');
        setTimeout(() => { this.partHeld = false; }, 50);
      };
      const up = (ev) => {
        if (ev.pointerId !== id) return;
        stop();
        if (gone) return;
        el.blur();                     // (the board's keys are the board's: R turns what was put down, without lighting this button up)
        if (dragging) {
          if (ev.type === 'pointerup' && this.editor.overBoard(ev.clientX, ev.clientY)) this.editor.dropAt(ev.clientX, ev.clientY);
          else this.editor.cancelPlacing();
        } else if (ev.type === 'pointerup') {
          if (this.editor.placing?.type === type) { this.editor.cancelPlacing(); return; }
          this.closeMenus();
          if (el.closest('#partsbrowser')) this.closeSheet('#partsbrowser');
          this.startPlacing(type, true);
        }
      };
      window.addEventListener('pointermove', move, true);
      window.addEventListener('pointerup', up, true);
      window.addEventListener('pointercancel', up, true);
      el.addEventListener('touchmove', noScroll, { passive: false });
    });
  }
  /** Start putting down parts of a type. sticky: one at every tap or click until cancelled. */
  startPlacing(type, sticky) {
    const d = TYPES[type];
    if (!d) return;
    if (d.single) sticky = false;                    // (one at a time: a hierarchical sheet asks for its paper when put down)
    this.editor.startPlacing(type);
    this.editor.placing.sticky = !!sticky;
    this.placingChanged();
    if (d.dockTool || type === 'netlabel') return;         // (the dock's own tools say nothing: their button is lit)
    // (Putting down one at every tap or click says nothing: the part's button in the dock stays lit; tap it again, Esc or a right click stops.)
    if (!sticky && d.single) this.toast(`${matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click'} the board to put down the ${d.name.toLowerCase()}`);
  }

  /** Finding a part: beside the dock, as big as there is room for beside the bars, up to a comfortable size. */
  placeSearch() {
    const m = $('#search-menu'), r = $('#dock').getBoundingClientRect(), edge = $('#dock').dataset.edge || 'bottom', side = edge === 'left' || edge === 'right', bars = this.insets();
    const w = Math.min(820, side ? innerWidth - r.width - 48 : innerWidth - 24, Math.max(440, innerWidth * 0.6));
    const top = Math.max(16, bars.top + 8);
    const room = edge === 'bottom' ? r.top - 10 - top : edge === 'top' ? innerHeight - r.bottom - 10 - 16 : innerHeight - top - 16;
    const small = Math.min(innerHeight * 0.46, 340) + 60;                       // (what it always was: on a phone the board stays in sight)
    const h = w < 560 ? small : clamp(room, Math.min(small, innerHeight - 32), 680);
    m.style.setProperty('--find-w', Math.round(w) + 'px'); m.style.setProperty('--find-h', Math.round(h) + 'px');
    m.classList.toggle('roomy', w >= 560);
    this.besidePanel(m, r, edge, 10);
  }
  toggleSearch() {
    const m = $('#search-menu');
    if (m.classList.contains('open')) { this.closeMenus(); return; }
    this.closeMenus();
    this.setTool('select');                                // (looking for a part ends what was going on: a wire under way, a part being put down, the laser)
    $('#search').value = '';
    this.renderSearch();
    m.classList.add('open');
    this.placeSearch();
    $('#search-results').scrollTop = this.findAt || 0;
    $('#btn-search').setAttribute('aria-expanded', 'true');
    if (!matchMedia('(pointer: coarse)').matches) setTimeout(() => $('#search').focus(), 50);
  }
  renderSearch() {
    const q = $('#search').value.trim().toLowerCase();
    const host = $('#search-results');
    if (this.findQ === '') this.findAt = host.scrollTop;   // (where the whole list was scrolled to is kept, also while something is searched for)
    this.findQ = q; host.innerHTML = ''; host.scrollTop = 0;
    // In the dock's order, under their categories' headings (as in the parts browser); your own parts last.
    const tr = (t) => (WB.l10n ? WB.l10n.t(t) : t);
    const hit = (d) => !d.hidden && this.partFits(d) && this.showsPart(d) && (!q || d.name.toLowerCase().includes(q) || d.cat.toLowerCase().includes(q) || (d.desc || '').toLowerCase().includes(q)
      || tr(d.name).toLowerCase().includes(q) || tr(d.cat).toLowerCase().includes(q));
    const groups = new Map();
    for (const cat of CATEGORIES) groups.set(cat, []);
    for (const d of Object.values(TYPES)) {
      if (!hit(d)) continue;
      const cat = d.custom ? d.cat || 'My parts' : d.cat;
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat).push(d);
    }
    for (const [cat, list] of groups) {
      if (!list.length) continue;
      const h = document.createElement('h3');
      h.className = 'g-cat'; h.textContent = cat;
      host.appendChild(h);
      for (const d of list) host.appendChild(this.partButton(d));
    }
    this.hiddenNote(host);
    if (!q) host.scrollTop = this.findAt || 0;
    requestAnimationFrame(() => { for (const el of host.querySelectorAll('.part')) Editor.drawIcon(el.querySelector('canvas'), el.dataset.type, this.editor.colors); });
  }

  /* ================= selection bar ================= */

  buildSelBar() {
    const set = (id, icon, label, fn) => { const b = $(id); b.innerHTML = ICONS[icon] + `<span>${label}</span>`; b.onclick = fn; };
    const icon = (id, name, fn) => { const b = $(id); b.innerHTML = ICONS[name]; b.onclick = fn; };
    icon('#sel-rotl', 'rotl', () => this.rotateSelection(-1));
    icon('#sel-rotate', 'rotate', () => this.rotateSelection(1));
    icon('#sel-flip', 'flip', () => this.flipSelection());
    icon('#sel-flipv', 'flipv', () => this.flipSelection(true));
    icon('#sel-ai', 'spark', () => { const { refs } = this.novaRefs(); this.openNova({ about: this.selectedItems().comps.map((c) => refs.get(c)) }); });
    set('#sel-group', 'group', 'Group', () => this.groupSelection());
    set('#sel-ungroup', 'ungroup', 'Ungroup', () => this.ungroupSelection());
    set('#sel-open', 'enter', 'Open', () => { const { comps } = this.selectedItems(); if (comps.length === 1 && TYPES[comps[0].type].hasSheet) this.enterSheet(comps[0]); });
    set('#sel-copy', 'copy', 'Copy', () => this.copy());
    set('#sel-duplicate', 'copy', 'Duplicate', () => this.duplicate());
    set('#sel-sticker', 'sticker', 'Save as sticker', () => this.saveSelectionAsSticker());
    set('#sel-rename', 'rename', 'Rename', () => { const q = this.editor.pinSel; if (q) this.renameSheetPin(q.comp, q.id); });
    $('#sel-delete').onclick = () => { const q = this.editor.pinSel; if (q) this.deleteSheetPin(q.comp, q.id); else this.deleteSelection(); };
  }
  updateSelBar() {
    const { comps, wires, pics } = this.selectedItems();
    const n = comps.length + wires.length + pics.length;
    const show = n > 0 && !this.editor.placing;
    $('#sel-bar').classList.toggle('on', show);
    if (!show) return;
    $('#sel-count').textContent = n === 1 ? (comps.length ? comps[0].name || TYPES[comps[0].type].name : wires.length ? '1 wire' : '1 picture') : `${n} selected`;
    $('#sel-rotate').hidden = $('#sel-rotl').hidden = !comps.length && !wires.length;
    $('#sel-flip').hidden = $('#sel-flipv').hidden = !comps.length && !wires.length;
    $('#sel-sticker').hidden = !comps.length && !wires.length;
    $('#sel-ai').hidden = !comps.length;
    $('#sel-group').hidden = this.selectedUnits() < 2;
    $('#sel-ungroup').hidden = !this.selectedGroups().size;
    $('#sel-open').hidden = !(comps.length === 1 && !wires.length && !pics.length && TYPES[comps[0].type].hasSheet);
    if (n > 1 && this.selectedUnits() === 1) $('#sel-count').textContent = 'Group';
    // A sheet block's pin, selected on its own: what can be done with it.
    const q = this.editor.pinSel, pin = q && q.comp.sheet && q.comp.sheet.pins.find((p) => p.id === q.id);
    $('#sel-rename').hidden = !pin;
    if (pin) {
      $('#sel-count').textContent = `Pin ${pin.name}`;
      for (const id of ['#sel-rotl', '#sel-rotate', '#sel-flip', '#sel-flipv', '#sel-ai', '#sel-group', '#sel-ungroup', '#sel-open', '#sel-copy', '#sel-duplicate', '#sel-sticker']) $(id).hidden = true;
    } else $('#sel-copy').hidden = $('#sel-duplicate').hidden = false;
    $('#sel-delete').title = pin ? 'Remove the pin (Del)' : 'Delete (Del)';
    this.fitSelBar();
  }

  /* ================= the parameters panel ================= */

  selectionChanged() {
    this.refreshInspector();
    this.updateSelBar();
    this.editor.dirty = true;
  }
  hasSelection() { const { comps, wires } = this.selectedItems(); return comps.length + wires.length > 0; }
  editComponent(c) {
    this.editor.sel = new Set([c.id]);
    this.selectionChanged();
    if (!this.settings.inspector) this.togglePanel(true);
    this.refreshInspector(true);
    // Its value, when it has one (a resistor's ohms, a constant's number…); else the first there is (its name).
    const d = TYPES[c.type], main = d.props.find((p) => !p.hidden && !(p.when && !p.when(c.props)) && (p.key === 'value' || (!p.type && !p.int)));
    requestAnimationFrame(() => { const f = (main && $(`#insp .irow[data-key="${main.key}"] input`)) || $('#insp input:not([type=checkbox]):not([type=range]), #insp select'); if (f && !matchMedia('(pointer: coarse)').matches) { f.focus(); f.select?.(); } });
  }
  refreshInspector(force = false) {
    const host = $('#insp');
    if (!host) return;
    if (!force && host.contains(document.activeElement) && document.activeElement.matches('input[type=text], textarea') && this.inspectorKey === this.selKey()) return;
    this.inspectorKey = this.selKey();
    this.liveRows = null; this.liveExtra = null;
    if (!this.settings.inspector) return;
    const { comps, wires, pics } = this.selectedItems();
    host.innerHTML = '';
    if (comps.length === 1 && !wires.length && !pics.length) this.inspectComponent(host, comps[0]);
    else if (pics.length === 1 && !comps.length && !wires.length) this.inspectPicture(host, pics[0]);
    else if (comps.length + wires.length + pics.length > 1) this.inspectMulti(host, comps, wires, pics);
    else if (wires.length === 1) this.inspectWire(host, wires[0]);
    else this.inspectCircuit(host);
  }
  selKey() { return [...this.editor.sel].sort().join(','); }
  section(host, title) {
    const s = document.createElement('div');
    s.className = 'isec';
    if (title) s.innerHTML = `<h4>${escapeHtml(title)}</h4>`;
    host.appendChild(s);
    return s;
  }
  header(host, title, sub, type) {
    const h = document.createElement('div');
    h.className = 'ihead';
    h.innerHTML = `${type ? '<canvas class="iicon"></canvas>' : ''}<div><div class="ititle">${escapeHtml(title)}</div>${sub ? `<div class="isub">${escapeHtml(sub)}</div>` : ''}</div><button class="iclose" title="Hide parameters (I)">${ICONS.close}</button>`;
    h.querySelector('.iclose').onclick = () => this.togglePanel(false);
    host.appendChild(h);
    if (type) requestAnimationFrame(() => Editor.drawIcon(h.querySelector('canvas'), type, this.editor.colors));
    return h;
  }
  row(sec, label, control) {
    const r = document.createElement('label');
    r.className = 'irow';
    r.innerHTML = `<span class="ilabel">${escapeHtml(label)}</span>`;
    r.appendChild(control);
    sec.appendChild(r);
    return r;
  }

  numberInput(value, unit, onSet, { min } = {}) {
    const wrap = document.createElement('div');
    wrap.className = 'inum';
    const inp = document.createElement('input');
    inp.type = 'text'; inp.inputMode = 'decimal'; inp.spellcheck = false;
    inp.value = fmtEdit(value);
    wrap.appendChild(inp);
    if (unit) { const u = document.createElement('span'); u.className = 'unit'; u.textContent = unit; wrap.appendChild(u); }
    const valid = () => { const v = parseSI(inp.value); return Number.isFinite(v) && (min === undefined || v >= min) ? v : null; };
    inp.oninput = () => wrap.classList.toggle('invalid', valid() === null);
    const apply = () => {
      const v = valid();
      if (v === null) { inp.value = fmtEdit(value); wrap.classList.remove('invalid'); wrap.classList.add('shake'); setTimeout(() => wrap.classList.remove('shake'), 400); return; }
      if (v !== value) { value = v; onSet(v); }
      inp.value = fmtEdit(v);
    };
    inp.onchange = apply;
    inp.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { inp.blur(); }
      else if (e.key === 'Escape') { inp.value = fmtEdit(value); inp.blur(); }
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        const v = valid() ?? value;
        const dec = Math.pow(10, Math.floor(Math.log10(Math.abs(v) || 1)));
        const nv = +(v + (e.key === 'ArrowUp' ? 1 : -1) * dec * (e.shiftKey ? 1 : 0.1)).toPrecision(6);
        if (min === undefined || nv >= min) { inp.value = fmtEdit(nv); apply(); }
      }
    };
    return wrap;
  }

  /** A switch, as in Whiteboard's settings. */
  toggle(value, onSet) {
    const t = document.createElement('button');
    t.className = 'switch'; t.setAttribute('role', 'switch'); t.setAttribute('aria-checked', String(!!value));
    t.onclick = (e) => { e.preventDefault(); const v = t.getAttribute('aria-checked') !== 'true'; t.setAttribute('aria-checked', String(v)); onSet(v); };
    return t;
  }

  propControl(c, p) {
    const set = (v, live) => { const put = () => { c.props[p.key] = v; }; if (p.pins) reshapePart(this.circuit, c, put); else put(); if (p.more) delete c.props.model; if (live) { this.live(true); this.editor.dirty = true; this.commit(); } else { this.commit(); } };
    const v = c.props[p.key];
    if (p.type === 'bool') return this.toggle(v, (x) => set(x, true));
    if (p.type === 'select') {
      const name = (o) => o[0].toUpperCase() + o.slice(1);
      return this.dropdown(p.options.map((o) => ({ value: o, label: p.names?.[o] ?? name(o) })), v, (x) => { set(x, true); this.refreshInspector(true); });
    }
    if (p.type === 'multiline') {
      // Several lines: Enter starts a new line; Ctrl Enter (or leaving it) is done.
      const t = document.createElement('textarea');
      t.value = v ?? ''; t.spellcheck = false; t.rows = Math.min(8, Math.max(2, String(v ?? '').split('\n').length));
      t.oninput = () => { c.props[p.key] = t.value; t.rows = Math.min(8, Math.max(2, t.value.split('\n').length)); this.live(); };
      t.onchange = () => this.commit();
      t.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) t.blur(); if (e.key === 'Escape') t.blur(); };
      return t;
    }
    if (p.type === 'text') {
      const i = document.createElement('input');
      i.type = 'text'; i.value = v ?? ''; i.spellcheck = false;
      i.oninput = () => { c.props[p.key] = i.value; this.live(); };
      i.onchange = () => this.commit();
      i.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') i.blur(); };
      return i;
    }
    if (p.type === 'range') {
      const fmt = (x) => (p.fmt ? p.fmt(x, c.props) : p.max <= 1 && p.min >= 0 && p.key !== 'k' ? `${Math.round(x * 100)}%` : `${+(+x).toPrecision(4)}`);
      const snap = (t) => { const x = p.min + t * (p.max - p.min); return +(Math.round(x / p.step) * p.step).toFixed(6); };
      return this.slider(this.makeSlider(p.label), {
        get: () => (c.props[p.key] - p.min) / (p.max - p.min),
        set: (t) => { c.props[p.key] = snap(t); this.live(); },
        text: () => fmt(c.props[p.key]),
        end: () => this.commit(),
      });
    }
    if (p.int || p.max !== undefined) {         // a whole number in a range (a width, a count): the part's pins may change with it
      return this.numberInput(v, p.unit, (x) => { set(clamp(p.int ? Math.round(x) : x, p.min ?? -Infinity, p.max ?? Infinity), true); this.refreshInspector(true); }, { min: p.min });
    }
    return this.numberInput(v, p.unit, (x) => set(x), { min: p.min });
  }

  actions(host, list) {
    const acts = document.createElement('div');
    acts.className = 'actions';
    for (const [icon, label, fn, cls] of list) {
      const b = document.createElement('button');
      b.className = `sel-btn ${cls || ''}`;
      b.innerHTML = `${ICONS[icon]}<span>${label}</span>`;
      b.onclick = fn;
      acts.appendChild(b);
    }
    this.section(host).appendChild(acts);
    return acts;
  }

  /* A sound file part's player (js/devices.js, soundfile): its file, a progress slider to move the
     playhead, and the transport — to the start, back 5 s, play or pause, on 5 s, to the end. They move
     the player's own state (a real player's: not an undo step); paused, the circuit settles at once. */
  /* A speaker's Render (js/devices.js, speaker): when the circuit can't run in real time, it is worked
     out from the start for the render length as fast as the computer can (the page stays usable; the
     button stops it), what the speaker gets is kept, and played, smoothly, or saved as a WAV file. */
  inspectSpeaker(host, c) {
    const sec = this.section(host, 'Render');
    const note = document.createElement('div');
    note.className = 'isub inote';
    note.textContent = 'Choppy live? Render works the circuit out from the start for the render length, as fast as it can, then plays it smoothly.';
    sec.appendChild(note);
    const job = this.rendering, r = this.renders?.get(c.id), mine = job && job.c === c;
    const list = [[mine ? 'pause' : 'play', mine ? `Stop rendering (${Math.floor((100 * job.done) / job.total)}%)` : 'Render', () => this.renderSound(c), 'wide']];
    if (r && !mine) {
      const on = this.renderVoice?.id === c.id;
      list.push([on ? 'pause' : 'play', on ? 'Stop' : `Play (${fmtSI(r.len, 's')})`, () => this.playRender(c), 'wide'], ['folder', 'Save as WAV…', () => this.saveRender(c), 'wide']);
    }
    const acts = this.actions(sec, list);
    this.renderBtn = mine ? acts.querySelector('.sel-btn span') : null;
  }
  async renderSound(c) {
    if (this.rendering) { this.rendering.cancel = true; return; }
    Sound.ctx();                                          // (the sound card's rate: the speaker samples at it)
    this.stopRender();
    this.setRunning(false);
    this.resetSim();
    const s = this.circuit.settings, el = this.elOf(c);
    if (!el) return;
    const sr = Sound.rate || 48000, total = Math.max(1, Math.ceil(clamp(+c.props.rlen || 10, 0.01, 3600) / s.dt));
    const job = this.rendering = { c, cancel: false, done: 0, total };
    const st = el.st;
    st.cap = new Float32Array(Math.min(sr * 8, Math.ceil(total * s.dt * sr) + 16)); st.capN = 0;
    this.refreshInspector(true);
    let ok = true, shown = 0;
    while (job.done < total && !job.cancel && ok) {
      const t0 = performance.now();
      while (job.done < total && performance.now() - t0 < 40) {
        for (let k = 0; k < 64 && job.done < total; k++, job.done++) {
          if (!this.sim.step(true)) { ok = false; break; }
          this.scope.sample(this.sim.t);
        }
        if (!ok) break;
      }
      const pct = Math.floor((100 * job.done) / total);
      if (this.renderBtn && pct !== shown) { shown = pct; this.renderBtn.textContent = `Stop rendering (${pct}%)`; }
      await new Promise((res) => setTimeout(res, 0));
    }
    this.rendering = null;
    const data = st.cap ? st.cap.slice(0, st.capN) : new Float32Array(0);
    st.cap = null;
    this.simActive = true;
    this.sim.catchUp();
    if (this.sheetLinks?.length) sheetCurrents(this.sheetLinks);
    this.sim.wireCurrents(); this.checkOverloads();
    this.editor.dirty = true;
    if (!ok) this.failed();
    (this.renders ||= new Map()).set(c.id, { data, sr, len: data.length / sr });
    if (ok && data.length) this.toast(job.cancel ? `Rendered ${fmtSI(data.length / sr, 's')} (stopped)` : `Rendered ${fmtSI(data.length / sr, 's')}`);
    this.refreshInspector(true);
  }
  playRender(c) {
    const was = this.renderVoice?.id;
    this.stopRender();
    if (was === c.id) { this.refreshInspector(true); return; }
    const r = this.renders?.get(c.id), ac = Sound.ctx();
    if (!r || !r.data.length || !ac) return;
    const b = ac.createBuffer(1, r.data.length, r.sr);
    b.copyToChannel(r.data, 0);
    const src = ac.createBufferSource(), g = ac.createGain(), vol = +c.props.vol;
    src.buffer = b; g.gain.value = 0.5 * vol * vol;
    src.connect(g).connect(ac.destination);
    src.onended = () => { if (this.renderVoice?.src === src) { this.renderVoice = null; this.refreshInspector(true); } };
    src.start();
    this.renderVoice = { id: c.id, src };
    this.refreshInspector(true);
  }
  stopRender() {
    const v = this.renderVoice;
    this.renderVoice = null;
    if (v) try { v.src.stop(); } catch { /* ignore */ }
  }
  /** the render as a WAV file: 16-bit, one channel, at the rate it was rendered */
  saveRender(c) {
    const r = this.renders?.get(c.id);
    if (!r) return;
    const n = r.data.length, buf = new ArrayBuffer(44 + n * 2), dv = new DataView(buf);
    let o = 0;
    const str = (t) => { for (const ch of t) dv.setUint8(o++, ch.charCodeAt(0)); }, u32 = (v) => { dv.setUint32(o, v, true); o += 4; }, u16 = (v) => { dv.setUint16(o, v, true); o += 2; };
    str('RIFF'); u32(36 + n * 2); str('WAVE'); str('fmt '); u32(16); u16(1); u16(1); u32(r.sr); u32(r.sr * 2); u16(2); u16(16); str('data'); u32(n * 2);
    for (let i = 0; i < n; i++) { dv.setInt16(o, Math.round(clamp(r.data[i], -1, 1) * 32767), true); o += 2; }
    const name = `${this.shownTitle()} – ${c.name || 'Speaker'}`.replace(/[\\/:*?"<>|]+/g, '-');
    this.saveBlob(new Blob([buf], { type: 'audio/wav' }), `${name}.wav`, 'WAV sound', 'wav');
  }

  inspectSoundFile(host, c) {
    const d = TYPES.soundfile;
    this.actions(host, [['folder', c.props.sound ? 'Choose another sound file…' : 'Choose a sound file…', () => this.chooseSoundFile(c)]]).classList.add('one');
    if (SoundFiles.state(c.props.sound) !== 'ready') return;
    const snd = () => SoundFiles.get(c.props.sound), st = () => this.elOf(c)?.st;
    const touched = () => { if (!this.running && this.simActive) this.settle(); this.editor.dirty = true; this.updateLive(); };
    const move = (f) => { const s = st(), sn = snd(); if (!s || !sn) return; s.pos = clamp(f(s.pos ?? d.span(c, sn)[0], sn), 0, sn.dur); s.ended = false; touched(); };
    const sec = this.section(host, 'Player');
    const seek = this.slider(this.makeSlider('Position'), {
      get: () => { const s = st(), sn = snd(); return sn && sn.dur ? (s?.pos ?? d.span(c, sn)[0]) / sn.dur : 0; },
      set: (t) => move((_, sn) => t * sn.dur),
      text: () => { const s = st(), sn = snd(); return sn ? `${fmtClock(s?.pos ?? d.span(c, sn)[0])} / ${fmtClock(sn.dur)}` : ''; },
    });
    sec.appendChild(seek);
    const bar = document.createElement('div');
    bar.className = 'actions transport';
    const btn = (icon, title, fn) => { const b = document.createElement('button'); b.className = 'sel-btn icon'; b.title = title; b.setAttribute('aria-label', title); b.innerHTML = ICONS[icon]; b.onclick = fn; bar.appendChild(b); return b; };
    btn('toStart', 'To the start', () => move((_, sn) => (c.props.reverse ? d.span(c, sn)[1] : d.span(c, sn)[0])));
    btn('back5', 'Back 5 s', () => move((p) => p - 5));
    const play = btn('play', 'Play', () => {
      // (what the button shows is what it does: playing — the circuit running, the player neither paused
      // nor at its end — it pauses; otherwise it plays, from the start once it has ended, and runs the circuit)
      const s = st();
      if (!s) return;
      if (this.running && !s.paused && !s.ended) s.paused = true;
      else {
        if (s.ended) { s.ended = false; s.pos = null; }
        s.paused = false;
        if (!this.running) this.setRunning(true);
      }
      touched(); showPlay();
    });
    btn('fwd5', 'Forward 5 s', () => move((p) => p + 5));
    btn('toEnd', 'To the end', () => move((_, sn) => (c.props.reverse ? d.span(c, sn)[0] : d.span(c, sn)[1])));
    const showPlay = () => {
      const s = st(), on = !!(this.running && s && !s.paused && !s.ended);
      if (play._on === on) return;                     // (remade while it is being pressed, it would miss the click)
      play._on = on;
      play.innerHTML = on ? ICONS.pause : ICONS.play;
      play.title = on ? 'Pause' : 'Play'; play.setAttribute('aria-label', play.title);
    };
    showPlay();
    sec.appendChild(bar);
    this.liveExtra = () => { seek.refresh(); showPlay(); };
  }

  inspectComponent(host, c) {
    const d = TYPES[c.type];
    this.liveExtra = null;
    this.header(host, d.name, d.desc, c.type);
    const s1 = this.section(host);
    if (d.prefix) {
      const i = document.createElement('input');
      i.type = 'text'; i.value = c.name || ''; i.spellcheck = false;
      i.onchange = () => { c.name = i.value.trim() || this.nextName(c.type); this.commit(); };
      i.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') i.blur(); };
      this.row(s1, 'Name', i);
    }
    const heard = d.props.filter((p) => p.sensed);           // (what a sensor senses: set here)
    if (heard.length) { const s = this.section(host, 'Sensed values'); for (const p of heard) this.row(s, p.label, this.propControl(c, p)).dataset.key = p.key; }
    for (const p of d.props) {
      if (p.hidden || p.own || p.more || p.sensed || (p.when && !p.when(c.props))) continue;
      const r = this.row(s1, p.label, this.propControl(c, p));
      r.dataset.key = p.key;
      if (p.type === 'multiline') r.classList.add('col');
    }
    d.inspect?.(this, host, c);                      // a part's own extra controls (a hierarchical sheet's size and pins)
    if (d.spice) this.inspectModel(host, c);         // (js/spice.js)
    // Live values and the scope, for parts that have something to measure (not texts).
    if (!d.readout || d.annotation) return;
    const s2 = this.section(host, 'Live values');
    const el = this.elOf(c);
    const rows = el ? d.readout(el, this.eyes.sim) : [];
    const list = document.createElement('div');
    list.className = 'readouts';
    s2.appendChild(list);
    this.liveRows = { c, list };
    this.renderReadouts(rows);
    const kinds = this.scopeKinds(c);
    if (kinds.length) {
      const acts = this.actions(host, kinds.map((k) => ['wave', kinds.length === 1 && d.signal ? (this.scope.has(this.pid(c.id), k) ? 'Remove from scope' : 'Show on scope') : this.scope.has(this.pid(c.id), k) ? `Remove ${k.toUpperCase()}` : `Scope ${k.toUpperCase()}`, () => this.scopeToggle(c, k), kinds.length === 1 ? 'wide' : '']));
      void acts;
    }
  }
  /* What of a part the scope can show: its voltage ('v') and its current ('i'), where they mean
     something. A part may say (def.scopes); a logic part's is its (1-bit) pin's voltage, nothing on a
     bus; any other part both. */
  scopeKinds(c) {
    const d = TYPES[c.type];
    if (!d || !d.measure || d.annotation || this.fabric) return [];
    if (d.scopes) return typeof d.scopes === 'function' ? d.scopes(c, this.elOf(c)) : d.scopes;
    if (d.digital) {
      const l = d.lay(c), k = l.outs[0] ?? 0, p = l.pins[k];
      return p && p.w === 1 && !p.a ? ['v'] : p && p.a ? ['v', 'i'] : [];
    }
    return ['v', 'i'];
  }
  renderReadouts(rows) {
    const list = this.liveRows?.list;
    if (!list) return;
    if (list.children.length !== rows.length) list.innerHTML = rows.map(() => '<div class="ro"><span></span><b></b></div>').join('');
    rows.forEach(([k, v], i) => {
      const r = list.children[i];
      if (r.firstChild.textContent !== k) r.firstChild.textContent = k;
      if (r.lastChild.textContent !== v) r.lastChild.textContent = v;
    });
  }
  inspectWire(host, w) {
    this.header(host, 'Wire', 'Drag to move · drag its ends to reshape');
    const s = this.section(host, 'Live values');
    const list = document.createElement('div');
    list.className = 'readouts';
    s.appendChild(list);
    this.liveRows = { wire: w, list };
    this.updateLive();
    const id = 'w:' + this.pid(w.id);
    if (this.fabric || this.ptAt(w.x1, w.y1)?.g) return;                  // (a bus: no voltage or current to show)
    if (this.ptAt(w.x1, w.y1)?.sig) { this.actions(host, [['wave', this.scope.has(id, 'v') ? 'Remove from scope' : 'Show on scope', () => this.scopeToggleWire(w, 'v'), 'wide']]); return; }
    this.actions(host, [
      ['wave', this.scope.has(id, 'v') ? 'Remove V' : 'Scope V', () => this.scopeToggleWire(w, 'v')],
      ['wave', this.scope.has(id, 'i') ? 'Remove I' : 'Scope I', () => this.scopeToggleWire(w, 'i')],
    ]);
  }
  /** A wire's voltage (its node's) or current on the oscilloscope. */
  scopeToggleWire(w, kind) { this.scopeToggle({ id: w.id }, kind, 'w:'); }
  inspectPicture(host, p) {
    this.header(host, 'Picture', 'Drag to move · drag its corner to resize (Shift: freely)');
    const s = this.section(host);
    this.row(s, 'Opacity', this.slider(this.makeSlider('Opacity'), {
      get: () => ((p.opacity ?? 1) - 0.05) / 0.95,
      set: (t) => { p.opacity = Math.round((0.05 + 0.95 * t) * 100) / 100; this.live(); },
      text: () => `${Math.round((p.opacity ?? 1) * 100)}%`,
      end: () => this.commit(),
    }));
    this.row(s, 'Width', this.numberInput(p.w * GRID_MM, 'mm', (v) => { const k = v / GRID_MM / p.w; p.w *= k; p.h *= k; this.commit(); this.refreshInspector(true); }, { min: 1 }));
    this.row(s, 'Locked', this.toggle(p.locked, (v) => { p.locked = v; if (v) { this.editor.sel.delete(p.id); this.selectionChanged(); } this.commit(); }));
    const tip = document.createElement('div');
    tip.className = 'itip';
    tip.textContent = 'A locked picture stays put beneath the circuit: handy for tracing a schematic. Press and hold it (or right-click) to unlock it.';
    s.appendChild(tip);
    const toFront = () => { const c = this.circuit; c.pictures = [...c.pictures.filter((q) => q !== p), p]; this.commit(); };
    const toBack = () => { const c = this.circuit; c.pictures = [p, ...c.pictures.filter((q) => q !== p)]; this.commit(); };
    this.actions(host, [['chevron', 'To front', toFront], ['back', 'To back', toBack]]);
  }
  inspectMulti(host, comps, wires, pics) {
    const n = comps.length + wires.length + pics.length;
    this.header(host, `${n} items selected`, [comps.length && `${comps.length} part${comps.length > 1 ? 's' : ''}`, wires.length && `${wires.length} wire${wires.length > 1 ? 's' : ''}`, pics.length && `${pics.length} picture${pics.length > 1 ? 's' : ''}`].filter(Boolean).join(' · '));
  }

  inspectCircuit(host) {
    const cs = this.circuit.settings;
    this.header(host, this.shownTitle(), `${this.circuit.components.length} parts · ${this.circuit.wires.length} wires · ${this.net ? this.net.nodeCount : 0} nodes`);
    const s0 = this.section(host, 'Board');
    const b = document.createElement('div');
    b.className = 'actions';
    const btn = document.createElement('button');
    btn.className = 'sel-btn wide';
    btn.textContent = boardLabel(this.circuit.board);
    btn.title = 'Change the board size';
    btn.onclick = () => this.openSheets('change');
    b.appendChild(btn);
    s0.appendChild(b);
    const fb = this.fabricBoard();
    if (fb) { this.actions(host, [['bolt', 'Upload', () => { this.openCode(fb); this.uploadCode(); }], ['code', 'Code', () => this.openCode(fb)]]); return; }
    const s1 = this.section(host, 'Simulation');
    this.row(s1, 'Time step', this.numberInput(cs.dt, 's', (v) => { const r = simRate(cs); cs.dt = v; setSimRate(cs, r); this.commit(); this.updateSpeedTitle(); }, { min: 1e-12 }));
    const ad = this.row(s1, 'Adaptive step', this.toggle(!cs.fixed, (v) => { if (v) delete cs.fixed; else cs.fixed = true; this.commit(); }));
    ad.title = 'Takes smaller steps where the waves change quickly; the time step is then the largest one';
    this.row(s1, 'Integration', this.dropdown([{ value: 'trap', label: 'Trapezoidal' }, { value: 'be', label: 'Backward Euler' }], cs.method === 'be' ? 'be' : 'trap', (v) => { if (v === 'be') cs.method = 'be'; else delete cs.method; this.commit(); }));
    // The logic levels of every digital part in this circuit: what a 1 is, and from where up an input reads as 1.
    const s2 = this.section(host, 'Logic'), lv = logicLevels(cs);
    this.row(s2, 'High level', this.numberInput(lv.high, 'V', (v) => {
      if (v === LOGIC_DEF.high) delete cs.vhigh; else cs.vhigh = v;
      if (cs.vth >= v) delete cs.vth;
      this.commit(); this.refreshInspector(true);
    }, { min: 0.1 }));
    this.row(s2, 'High from', this.numberInput(lv.th, 'V', (v) => {
      const hi = logicLevels(cs).high;
      if (v === hi / 2) delete cs.vth; else cs.vth = clamp(v, hi * 0.02, hi * 0.98);
      this.commit(); this.refreshInspector(true);
    }, { min: 0.001 }));
  }

  updateLive() {
    $('#clock').textContent = fmtTime(this.sim.t);
    this.showRealSpeed();
    this.liveCode();
    this.liveExtra?.();
    const lr = this.liveRows;
    if (!lr || !lr.list || !this.settings.inspector) return;
    if (lr.c) {
      const el = this.elOf(lr.c);
      if (el) this.renderReadouts(TYPES[lr.c.type].readout(el, this.eyes.sim));
    } else if (lr.wire) {
      const w = lr.wire;
      const p = this.ptAt(w.x1, w.y1);
      const e = this.net?.edges.find((q) => q.w === w);
      if (p?.g) this.renderReadouts([['Bus', `${p.g.length} bits`], ['Value', codesText(p.g.map((g) => this.eyes.sim.S.code(g)))]]);
      else if (this.fabric) this.renderReadouts([['Value', this.fabric.live && p ? (this.fabric.V(p.node) > 1 ? '1' : '0') : '—']]);
      else if (p?.sig) this.renderReadouts([['Signal', fmtNum(this.sim.V(p.node))]]);
      else this.renderReadouts([['Node voltage', p ? (p.node === 0 ? '0 V (ground)' : fmtSI(this.sim.V(p.node), 'V')) : '—'], ['Current', e ? fmtSI(Math.abs(e.I), 'A') : '—']]);
    }
  }

  /* ================= scope ================= */

  buildScope() {
    const opts = [1e-6, 2e-6, 5e-6, 1e-5, 2e-5, 5e-5, 1e-4, 2e-4, 5e-4, 1e-3, 2e-3, 5e-3, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 30, 60];
    const dd = this.dropdown(opts.map((o) => ({ value: o, label: `${fmtSI(o, 's')}/div` })), this.scope.timeDiv, (v) => { this.scope.timeDiv = +v; this.scope.clear(); this.autosave(); });
    dd.id = 'scope-tdiv'; dd.title = 'Time per division';
    $('#scope-tdiv').replaceWith(dd);
    // Scrolling over the screen steps the time per division (down: more time on screen).
    let wheelAcc = 0;
    $('#scope-canvas').addEventListener('wheel', (e) => {
      e.preventDefault();
      const dy = e.deltaMode ? e.deltaY * 16 : e.deltaY, coarse = e.deltaMode !== 0 || Math.abs(dy) >= 50;
      wheelAcc = coarse ? Math.sign(dy) : wheelAcc + dy / 60;
      if (Math.abs(wheelAcc) < 1) return;
      const step = Math.sign(wheelAcc); wheelAcc = 0;
      const i = opts.reduce((b, o, k) => (Math.abs(Math.log(o / this.scope.timeDiv)) < Math.abs(Math.log(opts[b] / this.scope.timeDiv)) ? k : b), 0);
      const v = opts[clamp(i + step, 0, opts.length - 1)];
      if (v === this.scope.timeDiv) return;
      this.scope.timeDiv = v; dd.setValue(v); this.scope.dirty = true; this.autosave();
    }, { passive: false });
    // Each trace in a band of its own, so they don't overlap.
    const spec = $('#scope-spec'); spec.innerHTML = ICONS.spectrum;
    const showSpec = () => { spec.setAttribute('aria-pressed', String(!!this.scope.spec)); };
    spec.onclick = () => { this.scope.spec = !this.scope.spec; this.scope.dirty = true; showSpec(); this.autosave(); };
    this.showScopeSpec = showSpec; showSpec();
    const count = $('#scope-count'); count.innerHTML = ICONS.counter;
    this.showScopeCount = () => { count.setAttribute('aria-pressed', String(!!this.scope.count)); $('#scope-traces').classList.toggle('count', !!this.scope.count); };
    count.onclick = () => { this.scope.count = !this.scope.count; for (const t of this.scope.traces) t.hz = null; this.showScopeCount(); this.showHz(true); this.autosave(); }; this.showScopeCount();
    const split = $('#scope-split');
    split.innerHTML = '<svg viewBox="0 0 24 24"><path d="M3 7.5c2-3 4-3 6 0s4 3 6 0 4-3 6 0M3 16.5c2-3 4-3 6 0s4 3 6 0 4-3 6 0"/><path d="M3 12h18" stroke-dasharray="2 2.5"/></svg>';
    const showSplit = () => split.setAttribute('aria-pressed', String(!!this.scope.split));
    split.onclick = () => { this.scope.split = !this.scope.split; showSplit(); this.scope.dirty = true; this.autosave(); };
    this.showScopeSplit = showSplit;
    showSplit();
    $('#scope-freeze').innerHTML = ICONS.pause;
    $('#scope-freeze').onclick = () => {
      this.scope.frozen = !this.scope.frozen;
      $('#scope-freeze').classList.toggle('on', this.scope.frozen);
      $('#scope-freeze').innerHTML = this.scope.frozen ? ICONS.play : ICONS.pause;
    };
    $('#scope-clear').innerHTML = ICONS.clear;
    $('#scope-clear').onclick = () => this.scope.clear();
    $('#scope-close').innerHTML = ICONS.close;
    $('#scope-close').onclick = () => this.toggleScope(false);

    // Resizable sheet: 1:1 drag with rubber-banding, spring settle with velocity hand-off
    const sheet = $('#scope');
    const spring = new Spring(this.settings.scopeH, { response: 0.35, damping: 0.85 });
    const MIN = 150, MAX = () => Math.max(220, innerHeight - 260);
    const apply = () => {
      this.scopeH = Math.round(spring.value);
      document.documentElement.style.setProperty('--scope-h', `${this.scopeH}px`);
      this.fitScopeSides();
      if (this.settings.scope && this.lay) {          // the board's free area and the messages make room for it
        const root = document.documentElement, base = parseFloat(root.style.getPropertyValue('--scope-b')) || 0;
        this.lay.bottom = base + this.scopeH + 10;
        root.style.setProperty('--toast-b', `${base + this.scopeH + 24}px`);
      }
      this.scope.dirty = true;
    };
    apply();
    let drag = null;
    this.scopeSheet = { step: (dt) => { if (!drag && spring.step(dt)) apply(); } };
    const grab = $('#scope-grab');
    grab.addEventListener('pointerdown', (e) => {
      grab.setPointerCapture(e.pointerId);
      drag = { y: e.clientY, h: spring.value, hist: [[e.clientY, e.timeStamp]] };
      sheet.classList.add('resizing');
    });
    grab.addEventListener('pointermove', (e) => {
      if (!drag) return;
      let h = drag.h + (drag.y - e.clientY);
      const mx = MAX();
      if (h > mx) h = mx + rubberband(h - mx, 200);
      if (h < MIN) h = MIN - rubberband(MIN - h, 200);
      spring.set(h); apply();
      drag.hist.push([e.clientY, e.timeStamp]);
      if (drag.hist.length > 6) drag.hist.shift();
    });
    const end = (e) => {
      if (!drag) return;
      const h0 = drag.hist[0], h1 = drag.hist[drag.hist.length - 1];
      const dt = (h1[1] - h0[1]) / 1000;
      const v = dt > 0 && e.timeStamp - h1[1] < 80 ? -(h1[0] - h0[0]) / dt : 0;
      drag = null;
      sheet.classList.remove('resizing');
      const projected = spring.value + (v / 1000) * 0.99 / (1 - 0.99);
      if (projected < MIN - 70) { this.toggleScope(false); spring.set(MIN); apply(); return; }
      const target = clamp(projected, MIN, MAX());
      spring.to(target, v);
      this.settings.scopeH = Math.round(target);
      this.saveSettings();
    };
    grab.addEventListener('pointerup', end);
    grab.addEventListener('pointercancel', end);
  }
  toggleScope(force) {
    this.settings.scope = force ?? !this.settings.scope;
    this.applyPanels();
    this.saveSettings();
    this.scope.dirty = true;
    this.renderScopeChips();
  }
  scopeToggle(c, kind, pre = '') {
    const id = pre + this.pid(c.id);
    const i = this.scope.traces.findIndex((t) => t.id === id && t.kind === kind);
    if (i >= 0) this.scope.remove(i);
    else { this.scope.add(id, kind); if (!this.settings.scope) this.toggleScope(true); }
    this.renderScopeChips();
    this.refreshInspector(true);
    this.autosave();
  }
  renderScopeChips() {
    const host = $('#scope-traces');
    host.innerHTML = '';
    this.scope.traces.forEach((t, i) => {
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.innerHTML = `<i style="background:${t.color}"></i>${escapeHtml(this.scope.labelOf(t))}<b class="hz" data-l10n="off">—</b><button title="Remove">${ICONS.close}</button>`;
      chip.querySelector('button').onclick = () => { this.scope.remove(i); this.renderScopeChips(); this.refreshInspector(true); this.autosave(); };
      host.appendChild(chip);
    });
    $('#scope-tdiv').setValue?.(this.scope.timeDiv); this.showHz(true);
  }
  /** The frequency counter's readings, on the traces' names. */
  showHz(now) {
    const s = this.scope; if (!s.count || !this.settings.scope) return; if (!now) { if (performance.now() - (this.hzAt || 0) < 240) return; this.hzAt = performance.now(); s.reckon(); }
    $('#scope-traces').querySelectorAll('.hz').forEach((b, i) => { const f = s.traces[i]?.hz?.f, t = f ? fmtSI(f, 'Hz', 5) : '— Hz'; if (b.textContent !== t) b.textContent = t; });
  }

  /* ================= context menu ================= */

  /** A menu at a point (a part's or the board's): items [{ label, key, sub, action, disabled, danger } | { sep }]. */
  menu(anchor, items, at) {
    const m = $('#ctx-menu');
    this.closeMenus();
    m.innerHTML = '';
    for (const it of items) {
      if (it.sep) { if (m.lastChild && m.lastChild.tagName !== 'HR') m.appendChild(document.createElement('hr')); continue; }
      const b = document.createElement('button');
      b.className = 'mi' + (it.danger ? ' danger' : '');
      b.setAttribute('role', 'menuitem');
      b.disabled = !!it.disabled;
      b.innerHTML = `<span class="ml">${escapeHtml(it.label)}${it.sub ? `<small>${escapeHtml(it.sub)}</small>` : ''}</span>${it.key ? `<kbd>${it.key}</kbd>` : ''}`;
      b.onclick = () => { this.closeMenus(); it.action(); };
      m.appendChild(b);
    }
    if (m.lastChild && m.lastChild.tagName === 'HR') m.lastChild.remove();
    let x, y;
    if (anchor) { const r = anchor.getBoundingClientRect(); x = r.left; y = r.bottom + 6; } else [x, y] = at;
    m.classList.add('open');
    const w = m.offsetWidth, h = m.offsetHeight;
    m.style.left = `${clamp(x, 8, innerWidth - w - 8)}px`;
    m.style.top = `${clamp(y + h > innerHeight - 8 ? y - h : y, 8, Math.max(8, innerHeight - h - 8))}px`;
  }

  contextMenu(x, y, hit, at) {
    const ed = this.editor;
    let target = null;
    if (hit?.kind === 'comp' || hit?.kind === 'term') target = hit.comp;
    if (target && !ed.sel.has(target.id)) { ed.sel = new Set([target.id]); this.selectionChanged(); }
    if (hit?.kind === 'wire' && !ed.sel.has(hit.wire.id)) { ed.sel = new Set([hit.wire.id]); this.selectionChanged(); }
    if (hit?.kind === 'pic' && !hit.pic.locked && !ed.sel.has(hit.pic.id)) { ed.sel = new Set([hit.pic.id]); this.selectionChanged(); }
    const where = at || (() => { const r = ed.cv.getBoundingClientRect(); return ed.toWorld(x - r.left, y - r.top); })();
    const has = ed.sel.size > 0;
    const items = [];
    // On a sheet block's pin: that pin.
    const sp = hitSheetPin(this.circuit.components, where[0], where[1], 0.5);
    if (sp) {
      ed.pinSel = { comp: sp.comp, id: sp.pin.id }; ed.sel = new Set([sp.comp.id]); this.selectionChanged();
      this.menu(null, [
        { label: `Rename pin ${sp.pin.name}…`, key: '↵', action: () => this.renameSheetPin(sp.comp, sp.pin.id) },
        { label: 'Remove pin', key: 'Del', danger: true, action: () => this.deleteSheetPin(sp.comp, sp.pin.id) },
      ], [x, y]);
      return;
    }
    const kinds = target && target.type ? this.scopeKinds(target) : [];
    if (kinds.includes('v')) items.push({ label: this.scope.has(this.pid(target.id), 'v') ? 'Remove voltage from scope' : 'Scope voltage', action: () => this.scopeToggle(target, 'v') });
    if (kinds.includes('i')) items.push({ label: this.scope.has(this.pid(target.id), 'i') ? 'Remove current from scope' : 'Scope current', action: () => this.scopeToggle(target, 'i') });
    if (kinds.length) items.push({ sep: true });
    if (hit?.kind === 'wire') {
      const wid = 'w:' + this.pid(hit.wire.id);
      items.push({ label: this.scope.has(wid, 'v') ? 'Remove voltage from scope' : 'Scope voltage', action: () => this.scopeToggleWire(hit.wire, 'v') });
      items.push({ label: this.scope.has(wid, 'i') ? 'Remove current from scope' : 'Scope current', action: () => this.scopeToggleWire(hit.wire, 'i') });
      items.push({ sep: true });
    }
    if (target && TYPES[target.type].open) items.push({ label: TYPES[target.type].openLabel || 'Open sheet', key: '↵', action: () => TYPES[target.type].open(this, target) });
    if (target && TYPES[target.type].props.some((p) => !p.hidden)) items.push({ label: 'Edit values…', action: () => this.editComponent(target) });
    if (hit?.kind === 'pic') items.push({ label: hit.pic.locked ? 'Unlock picture' : 'Lock picture', action: () => { hit.pic.locked = !hit.pic.locked; if (hit.pic.locked) ed.sel.delete(hit.pic.id); this.commit(); this.selectionChanged(); } });
    if (has) {
      items.push(
        { label: 'Rotate right', key: 'R', action: () => this.rotateSelection(1) },
        { label: 'Rotate left', key: '⇧ R', action: () => this.rotateSelection(-1) },
        { label: 'Mirror left to right', key: 'M', action: () => this.flipSelection() },
        { label: 'Mirror upside down', key: '⇧ M', action: () => this.flipSelection(true) },
        { sep: true },
        { label: 'Cut', key: 'Ctrl X', action: () => this.copy(true) },
        { label: 'Copy', key: 'Ctrl C', action: () => this.copy() },
        { label: 'Duplicate', key: 'Ctrl D', action: () => this.duplicate() },
        { label: 'Save as sticker', action: () => this.saveSelectionAsSticker() },
        { sep: true },
        ...(this.selectedUnits() > 1 ? [{ label: 'Group', key: 'G', action: () => this.groupSelection() }] : []),
        ...(this.selectedGroups().size ? [{ label: 'Ungroup', key: '⇧ G', action: () => this.ungroupSelection() }] : []),
        { sep: true },
        { label: 'Delete', key: 'Del', danger: true, action: () => this.deleteSelection() },
        { sep: true },
      );
    }
    items.push(
      { label: 'Paste here', key: 'Ctrl V', disabled: !this.canPaste(), action: () => this.paste({ at: where }) },
      { label: 'Select all', key: 'Ctrl A', action: () => this.selectAll() },
      { label: 'Import here…', action: () => { this.importAt = where; $('#import-input').click(); } },
      { label: 'Fit to content', key: 'Ctrl 1', disabled: !!this.settings.zoomLock, action: () => ed.fit() },
    );
    this.menu(null, items, [x, y]);
  }

  /* ================= sheets ================= */

  openSheet(sel, focus) {
    this.closeMenus();
    const el = $(sel);
    el.classList.add('open');
    this.sheetStack = (this.sheetStack || []).filter((s) => s !== sel).concat(sel);
    el.style.zIndex = Math.min(39, 29 + this.sheetStack.length);          // (the one opened last on top, wherever it is in the page)
    if (focus) setTimeout(() => $(focus)?.focus(), 60);
  }
  closeSheet(sel) {
    const was = $(sel).classList.contains('open');
    $(sel).classList.remove('open');
    if (was && sel === '#parteditor') this.peClosed();
    if (sel === '#analysis') Instruments.panels.get('__analysis')?.close();
    this.sheetStack = (this.sheetStack || []).filter((s) => s !== sel);
    if (sel === '#confirm' && this.confirmDone) this.confirmDone(null);
  }
  closeSheets() { for (const s of document.querySelectorAll('.scrim.open')) this.closeSheet('#' + s.id); }
  topSheet() { return (this.sheetStack || []).slice(-1)[0]; }
  sheetOpen() { return !!document.querySelector('.scrim.open'); }

  buildSheets() {
    for (const scrim of document.querySelectorAll('.scrim')) {
      scrim.addEventListener('pointerdown', (e) => { if (e.target === scrim) this.closeSheet('#' + scrim.id); });
      for (const b of scrim.querySelectorAll('[data-close]')) b.addEventListener('click', () => this.closeSheet('#' + scrim.id));
    }
    // Settings' links. Invite others (Whiteboard's): the app's address as a big QR code, and as a link to copy.
    $('#invite-link').addEventListener('click', (e) => {
      e.preventDefault();
      try { $('#invite-qr').innerHTML = WB.qrSvg(APP_URL, 8); } catch { $('#invite-qr').textContent = ''; }
      const a = $('#invite-url'); a.href = APP_URL; a.textContent = APP_URL.replace(/^https:\/\//, '').replace(/\/$/, '');
      this.openSheet('#invite');
    });
    $('#invite-copy').addEventListener('click', () => {
      const done = () => this.toast('Link copied'), fail = () => this.toast('This browser doesn\'t allow copying here');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(APP_URL).then(done, fail); else fail();
    });
    $('#apps-link').addEventListener('click', (e) => { e.preventDefault(); this.openSheet('#apps'); });
    // segmented controls: [data-seg] with [data-value] buttons
    this.segs = {};
    for (const seg of document.querySelectorAll('.seg[data-seg]')) {
      for (const b of seg.querySelectorAll('button')) {
        b.setAttribute('role', 'radio');
        b.onclick = () => { const f = this.segs[seg.dataset.seg]; if (f) f(b.dataset.value); };
      }
    }
    for (const i of document.querySelectorAll('input[type="file"][accept]')) i.accept = acceptFor(i.accept);
    $('#file-input').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) this.openFile(f); };
    $('#import-input').onchange = async (e) => { const fs = [...e.target.files]; e.target.value = ''; const at = this.importAt; this.importAt = null; if (fs.length) await this.importFiles(fs, at); };
    $('#confirm-ok').onclick = () => this.confirmDone?.(true);
    $('#confirm-alt').onclick = () => this.confirmDone?.('alt');
    $('#confirm-input').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') this.confirmDone?.(true); };
    this.buildSheetSizes();
    this.buildPartEditor();
    this.buildNav();
    this.buildNova();
    this.buildCode();
    this.buildPlc();
    this.buildExport();
    this.buildShare();
    this.buildSettings();
  }
  setSeg(name, value) {
    const seg = document.querySelector(`.seg[data-seg="${name}"]`);
    if (seg) for (const b of seg.querySelectorAll('button')) b.setAttribute('aria-checked', String(b.dataset.value === String(value)));
  }
  /** A question with OK / Cancel (and optionally a third choice, or a text field). */
  ask(text, { ok = 'OK', alt = null, input = null, danger = false } = {}) {
    return new Promise((res) => {
      $('#confirm-text').textContent = text;
      $('#confirm-ok').textContent = ok;
      $('#confirm-ok').classList.toggle('danger', danger);
      $('#confirm-alt').hidden = !alt;
      if (alt) $('#confirm-alt').textContent = alt;
      const inp = $('#confirm-input');
      inp.hidden = input === null;
      if (input !== null) inp.value = input;
      this.confirmDone = (v) => {
        this.confirmDone = null;
        $('#confirm').classList.remove('open');
        this.sheetStack = (this.sheetStack || []).filter((s) => s !== '#confirm');
        res(v === true && input !== null ? inp.value.trim() : v);
      };
      this.openSheet('#confirm', input !== null ? '#confirm-input' : null);
      if (input !== null) setTimeout(() => inp.select(), 80);
    });
  }
  async confirm(text, ok) { return (await this.ask(text, { ok, danger: /delete/i.test(ok) })) === true; }
  async prompt(text, value) { const v = await this.ask(text, { ok: 'Save', input: value || '' }); return typeof v === 'string' ? v : null; }

  /* ---------- new board, new sheet, board size ---------- */

  /** A new, empty circuit (as Whiteboard's "New board": Undo brings the old one back). */
  newBoard(board = { kind: 'infinite' }, message) {
    Live.stop();
    this.setCircuit({ components: [], wires: [], board }, { fit: false, history: 'step', doc: { title: '', ref: null, fileHandle: null, saveTarget: 'gallery' } });
    this.markSaved();
    const ed = this.editor;
    if (isSheet(board)) requestAnimationFrame(() => ed.fit(false, 'page'));
    else { ed.scale = 24; ed.ox = innerWidth / 2; ed.oy = innerHeight / 2; ed.dirty = true; this.viewChanged(); }
    this.toast(message || 'New circuit', 'Undo', () => this.undo(), 6000);
  }

  buildSheetSizes() {
    this.segs.orient = (v) => { this.settings.orient = v; this.saveSettings(); this.setSeg('orient', v); this.renderSizes(); };
    $('#sheet-off').onclick = () => { this.settings.offPage = !this.settings.offPage; this.saveSettings(); $('#sheet-off').setAttribute('aria-checked', String(this.settings.offPage)); };
    $('#sheet-infinite').onclick = () => this.chooseBoard({ kind: 'infinite' });
  }
  /** mode 'new': a new circuit (an endless board or a sheet); 'change': the open circuit's board. The same window. */
  openSheets(mode, block) {
    this.sheetMode = mode;
    this.sheetBlock = mode === 'subsheet' ? block : null;     // 'subsheet': the paper of a hierarchical sheet's own circuit
    const b = mode === 'subsheet' ? block.sheet.board : this.circuit.board;
    if (mode !== 'new' && isSheet(b)) { this.settings.orient = b.orient; this.settings.offPage = b.offPage; }
    $('#sheets-title').textContent = mode === 'new' ? 'New circuit' : mode === 'subsheet' ? 'The sheet’s paper' : 'Board size';
    $('#sheets-note').textContent = mode === 'new' ? 'An endless board, or a sheet of paper. Undo brings the current circuit back.'
      : mode === 'subsheet' ? `What “${block.props.title || 'Sheet'}” is drawn on inside: an endless board, or a sheet of paper.` : `Now: ${boardLabel(b)}. The circuit stays where it is.`;
    $('#sheet-infinite').textContent = 'Use';
    this.setSeg('orient', this.settings.orient);
    $('#sheet-off').setAttribute('aria-checked', String(!!this.settings.offPage));
    this.renderSizes();
    this.openSheet('#sheets');
  }
  renderSizes() {
    const list = $('#sz-list'), land = this.settings.orient === 'landscape', cur = this.sheetMode === 'subsheet' && this.sheetBlock ? this.sheetBlock.sheet.board : this.circuit.board;
    list.innerHTML = '';
    for (const [cat, unit, sizes] of PAPER) {
      const h3 = document.createElement('h3'); h3.textContent = cat; list.appendChild(h3);
      const grid = document.createElement('div'); grid.className = 'sz-grid'; list.appendChild(grid);
      for (const [name, a, b] of sizes) {
        const w = land ? b : a, h = land ? a : b;
        const btn = document.createElement('button'); btn.className = 'sz-tile';
        if (this.sheetMode !== 'new' && isSheet(cur) && cur.name === name && cur.orient === (land ? 'landscape' : 'portrait')) btn.classList.add('on');
        const shape = document.createElement('i'), k = 40 / Math.max(w, h);
        shape.style.width = Math.round(w * k) + 'px'; shape.style.height = Math.round(h * k) + 'px';
        shape.style.margin = `${Math.round((44 - h * k) / 2)}px 0 ${Math.round((44 - h * k) / 2) + 4}px`;   // centred in a 44 px box
        const label = document.createElement('b'); label.textContent = name;
        const dims = document.createElement('small'); dims.textContent = `${w} × ${h} ${unit}`;
        btn.append(shape, label, dims);
        btn.onclick = () => this.chooseBoard(makeSheet(name, land ? 'landscape' : 'portrait', this.settings.offPage));
        grid.appendChild(btn);
      }
    }
  }
  chooseBoard(board) {
    this.closeSheet('#sheets');
    if (this.sheetMode === 'subsheet') {
      const c = this.sheetBlock, sh = c && c.sheet;
      if (!sh) return;
      sh.board = normalizeBoard(board);
      // Nothing drawn inside yet: its pins come to the new paper's edges.
      if (sh.components.every((q) => q.type === 'sheetpin') && !sh.wires.length) { sh.components = []; syncSheetPorts(sh); }
      this.commit();
      this.refreshInspector(true);
      this.toast(`${c.props.title || 'Sheet'}: ${boardLabel(sh.board)} · double-click it to open it`);
      return;
    }
    if (this.sheetMode === 'new') { this.newBoard(board, isSheet(board) ? `New circuit on ${board.name}, ${board.orient}` : 'New circuit'); return; }
    this.circuit.board = normalizeBoard(board);
    this.commit();
    this.refreshInspector(true);
    this.editor.fit(true, isSheet(board) ? 'page' : 'circuit');
    const p = pageOf(this.circuit.board), b = this.editor.contentBounds();
    if (p && b && (b[0] < p.x || b[1] < p.y || b[2] > p.x + p.w || b[3] > p.y + p.h)) this.toast('Some of the circuit lies off the sheet', 'Undo', () => this.undo(), 6000);
    else this.toast(boardLabel(this.circuit.board));
  }
  /* ---------- examples: a window like the gallery ---------- */

  openExamples() {
    const host = $('#ex-grid');
    host.innerHTML = '';
    for (const [ex, first] of EXAMPLE_GROUPS.filter((g) => this.showsGroup(g)).flatMap((g) => EXAMPLES.filter((e) => e.group === g).map((e, i) => [e, !i && g]))) {
      if (first) { const h = document.createElement('h3'); h.textContent = first; host.appendChild(h); }
      const tile = document.createElement('div'); tile.className = 'g-tile';
      const icon = document.createElement('button'); icon.className = 'g-icon'; icon.setAttribute('aria-label', 'Open: ' + ex.name);
      icon.appendChild(this.previewCanvas(this.exampleData(ex)));
      const name = document.createElement('span'); name.className = 'g-name'; name.textContent = ex.name;
      const desc = document.createElement('span'); desc.className = 'g-desc'; desc.textContent = ex.desc || '';
      icon.onclick = () => { this.closeSheet('#examples'); this.loadExample(ex); };
      tile.append(icon, name, desc);
      host.appendChild(tile);
    }
    this.hiddenNote(host);
    this.openSheet('#examples');
  }
  loadExample(ex) {
    Live.stop();
    this.setCircuit(this.exampleData(ex), { fit: false, history: 'step', doc: { title: WB.l10n ? WB.l10n.t(ex.name) : ex.name, ref: null, fileHandle: null, saveTarget: 'gallery' } });
    this.markSaved();
    if (ex.sound) this.exampleSound(ex);
    // (one that shows an analysis sets it, and what it is worked out from; the next one runs in time again)
    if (ex.analysis) {
      const { mode, f, ...set } = ex.analysis, id = (n) => this.root.components.find((c) => c.name === n)?.id;
      for (const k of ['stepId', 'dcSrc']) if (set[k]) set[k] = id(set[k]);
      Object.assign(this.analysisCfg(), { mark: null, phPick: null, phChain: false, bodeLines: false }, JSON.parse(JSON.stringify(set))); if (f) this.phasorF = f;
      this.setAnalysis(mode); this.exampleMode = mode !== 'tran';
      const pn = Instruments.panels.get('__analysis'); if (pn && !ON_BOARD(mode) && mode !== 'tran') { pn.build(); pn.run(); }
    } else if (this.exampleMode) this.setAnalysis('tran');
    this.setRunning(true);
    requestAnimationFrame(() => this.editor.fit(true));
    if ($('#analysis').classList.contains('open')) this.hideToast(); else this.toast(ex.name, 'Undo', () => this.undo(), 6000);          // (not over the curves)
  }

  /** An example's music (js/media): fetched when it is opened, as it is too big to be in the app itself; then it is the circuit's own, like any sound file. */
  async exampleSound(ex) {
    const key = this.circuit.components.find((c) => c.type === 'soundfile').props.sound;
    try {
      if (!this.images.get(key)?.src) {
        const res = await fetch(new URL('js/media/' + ex.sound, location.protocol === 'file:' ? APP_URL : document.baseURI).href); if (!res.ok) throw new Error(res.status);
        const blob = await res.blob(), src = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
        this.addImage(src.replace(/^data:[^;,]*/, 'data:audio/mpeg'), key);
      }
      if (SoundFiles.state(key) !== 'ready') { SoundFiles.cache.delete(key); SoundFiles.load(key); }
      this.refreshInspector(true);
    } catch (e) { console.warn(e); this.toast('The example’s music couldn’t be fetched: choose a sound file of your own'); }
  }

  /* A preview of a circuit, drawn on the canvas colour (gallery tiles and examples). */
  previewCanvas(d, images) {
    const bg = this.canvasColor(), dark = isDarkColor(bg);
    const ink = dark ? { fg: '#f5f5f7', muted: '#a1a1a6', wire: '#a1a1a6' } : { fg: '#1d1d1f', muted: '#6e6e73', wire: '#6e6e73' };
    const c = Editor.thumbnail(d, { ...this.editor.colors, ...ink, bg, fill: bg }, 360, 270, images);
    c.style.background = bg;
    return c;
  }
  async previewOf(d) {
    const imgs = new Map();
    for (const p of d.pictures || []) {
      const src = d.images && d.images[p.img];
      if (src && !imgs.has(p.img)) { try { imgs.set(p.img, await IO.loadImage(src)); } catch { /* left out */ } }
    }
    return this.previewCanvas(d, (k) => imgs.get(k));
  }

  /* ---------- export ---------- */

  buildExport() {
    const x = this.settings.export;
    const set = (k) => (v) => { x[k] = v; this.saveSettings(); this.renderExport(); };
    for (const k of ['format', 'area', 'style', 'scale', 'bg']) this.segs[k] = set(k);
    this.buildSpice(); this.buildNet();
    for (const b of document.querySelectorAll('[data-xswitch]')) b.onclick = () => { const k = b.dataset.xswitch; x[k] = !x[k]; this.saveSettings(); this.renderExport(); };
    $('#btn-export').onclick = () => this.doExport();
  }

  openExport() { this.renderExport(); this.openSheet('#export'); }

  renderExport() {
    const x = this.settings.export;
    const page = isSheet(this.circuit.board), hasSel = this.editor.sel.size > 0;
    if (x.area === 'page' && !page) x.area = 'circuit';
    if (x.area === 'selection' && !hasSel) x.area = page ? 'page' : 'circuit';
    for (const k of ['format', 'area', 'style', 'scale', 'bg']) this.setSeg(k, x[k]);
    document.querySelector('.seg[data-seg="area"] [data-value="page"]').disabled = !page;
    document.querySelector('.seg[data-seg="area"] [data-value="selection"]').disabled = !hasSel;
    const vector = x.format === 'svg' || x.format === 'pdf', data = x.format === 'kicad' || x.format === 'spice';     // (data: the circuit for another program, not a picture of it)
    $('#picture-block').hidden = data;
    $('#scale-block').hidden = vector;
    const opaque = x.format === 'jpeg' || x.format === 'bmp' || x.format === 'pdf';
    document.querySelector('.seg[data-seg="bg"] [data-value="none"]').disabled = opaque;
    if (opaque && x.bg === 'none') { x.bg = 'board'; this.setSeg('bg', 'board'); }
    for (const b of document.querySelectorAll('[data-xswitch]')) b.setAttribute('aria-checked', String(!!x[b.dataset.xswitch]));
    const embeds = true;                          // (every format carries the circuit now)
    document.querySelector('[data-xswitch="embed"]').closest('.row').hidden = !embeds;
    $('#format-note').textContent = {
      png: 'Lossless picture, transparency allowed.', jpeg: 'Small photo-style picture, no transparency.', webp: 'Small modern picture format.',
      bmp: 'Uncompressed bitmap, for older programs.', svg: 'Vector drawing: sharp at any size, editable in Inkscape or Illustrator.',
      pdf: page ? `Vector PDF at the sheet’s real size (${this.circuit.board.name}).` : 'Vector PDF, 0.1 inch per grid step.',
      kicad: 'The whole circuit as a KiCad schematic (KiCad 7 or newer), its symbols inside.',
      spice: 'The whole circuit as a SPICE netlist, for LTspice or ngspice.',
    }[x.format];
    $('#exp-size').hidden = data;
    const r = this.exportRect();
    $('#exp-size').textContent = r ? (vector ? `${Math.round(r.w * GRID_MM)} × ${Math.round(r.h * GRID_MM)} mm` : (() => { const k = this.rasterScale(r); return `${Math.round(r.w * k)} × ${Math.round(r.h * k)} pixels`; })()) : 'Nothing to export yet.';
    $('#btn-export').disabled = data ? !this.root.components.length : !r;
  }
  exportRect() {
    const x = this.settings.export, ed = this.editor;
    if (x.area === 'page' && isSheet(this.circuit.board)) return pageOf(this.circuit.board);
    if (x.area === 'view') return this.viewRect();
    const items = x.area === 'selection' ? this.selectedItems() : { comps: this.circuit.components, wires: this.circuit.wires, pics: this.circuit.pictures };
    const b = Editor.prototype.contentBounds.call({ app: { circuit: { components: items.comps, wires: items.wires, pictures: x.pictures ? items.pics : [] } } });
    void ed;
    if (!b) return null;
    // (the names and values beside the parts too)
    if (this.settings.showValues) for (const { r } of placeLabels(items.comps, items.wires, { size: 0.5, names: this.settings.showNames, el: (c) => this.elOf(c) }).values()) { b[0] = Math.min(b[0], r[0] + 0.5); b[1] = Math.min(b[1], r[1] + 0.5); b[2] = Math.max(b[2], r[2] - 0.5); b[3] = Math.max(b[3], r[3] - 0.5); }
    const m = 1.5;
    return { x: b[0] - m, y: b[1] - m, w: b[2] - b[0] + 2 * m, h: b[3] - b[1] + 2 * m };
  }
  rasterScale(r) {
    let k = 16 * +this.settings.export.scale;
    const max = 16000;
    k = Math.min(k, max / r.w, max / r.h, Math.sqrt(100e6 / (r.w * r.h)));
    return k;
  }
  /** The circuit for another program: a KiCad schematic (with its sheets, a .zip of them) or a SPICE netlist. */
  async exportData(format) {
    const name = this.safeName();
    let blob, ext = 'cir', what = 'SPICE', left = [];
    if (format === 'kicad') {
      const { files } = KiCad.write(this.root, name);
      what = 'KiCad'; ext = files.length > 1 ? 'zip' : 'kicad_sch';
      blob = files.length > 1 ? KiCad.zip(files) : new Blob([files[0].text], { type: 'application/x-kicad-schematic' });
    } else {
      const s = Spice.write(this.root, { title: this.shownTitle(), tmax: this.scope.traces.length ? this.scope.timeDiv * 10 : 0 });
      left = s.left; blob = new Blob([s.text], { type: 'text/plain' });
    }
    this.closeSheet('#export');
    if (!(await this.saveBlob(blob, `${name}.${ext}`, `${what} file`, ext))) return;
    if (left.length) this.toast(`Exported ${what}, without what SPICE has no part for: ${left.slice(0, 8).join(', ')}${left.length > 8 ? '…' : ''}`, null, null, 9000);
    else this.toast(`Exported ${what}`);
  }
  async doExport() {
    const x = this.settings.export;
    if (x.format === 'kicad' || x.format === 'spice') {
      try { await this.exportData(x.format); } catch (e) { console.error(e); this.toast(`Export failed: ${e.message || e}`); }
      return;
    }
    const r = this.exportRect();
    if (!r) return;
    const btn = $('#btn-export');
    btn.disabled = true;
    try {
      const page = isSheet(this.circuit.board);
      const boardBg = page ? this.editor.colors.paper : this.editor.colors.bg;
      const bg = x.bg === 'none' && !['jpeg', 'bmp', 'pdf'].includes(x.format) ? null : x.bg === 'light' ? '#ffffff' : x.bg === 'dark' ? '#1c1c1e' : x.bg === 'none' ? '#ffffff' : boardBg;
      const dark = bg ? isDarkColor(bg) : document.documentElement.dataset.theme === 'dark';
      const opt = { x: r.x, y: r.y, w: r.w, h: r.h, style: x.style, bg, grid: x.grid, pictures: x.pictures, dark };
      const payload = x.embed ? await IO.filePayload(this.fileText()) : null;     // the .crctlb itself, pictures and all
      const name = this.safeName();
      let blob;
      if (x.format === 'svg' || x.format === 'pdf') {
        const v = new IO.VectorCtx();
        const k = 7.2;                          // points per grid step (0.1 in)
        this.editor.renderExport(v, { ...opt, scale: k });
        blob = x.format === 'svg'
          ? new Blob([IO.toSVG(v.ops, r.w * k, r.h * k, { payload, mm: [r.w * GRID_MM, r.h * GRID_MM] })], { type: 'image/svg+xml' })
          : await IO.toPDF(v.ops, r.w * k, r.h * k, { payload, title: this.shownTitle() });
      } else {
        const k = this.rasterScale(r);
        const cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.ceil(r.w * k)); cv.height = Math.max(1, Math.ceil(r.h * k));
        const ctx = cv.getContext('2d');
        this.editor.renderExport(ctx, { ...opt, scale: k });
        if (x.format === 'bmp') blob = IO.canvasToBMP(cv);
        else blob = await IO.canvasToBlob(cv, `image/${x.format}`, 0.92);
        if (payload) blob = await IO.embedPayload(blob, payload, cv.width, cv.height);
      }
      const ext = x.format === 'jpeg' ? 'jpg' : x.format;
      this.closeSheet('#export');
      if (await this.saveBlob(blob, `${name}.${ext}`, `${x.format.toUpperCase()} file`, ext)) this.toast(`Exported ${x.format.toUpperCase()}`);
    } catch (e) {
      console.error(e);
      this.toast(`Export failed: ${e.message || e}`);
    } finally { btn.disabled = false; }
  }

  /* ---------- share & live ---------- */

  buildShare() {
    $('#share-copy').onclick = async () => {
      const t = $('#share-link').value;
      try { await navigator.clipboard.writeText(t); }
      catch { const i = $('#share-link'); i.focus(); i.select(); try { document.execCommand('copy'); } catch { return; } }
      this.toast('Link copied');
    };
    $('#share-send').onclick = () => navigator.share?.({ title: this.shownTitle(), url: $('#share-link').value }).catch(() => {});
    $('#share-link').addEventListener('focus', (e) => e.target.select());
    $('#live-stop').onclick = () => { Live.stop(); this.toast('Live sharing stopped. The circuit stays here.'); this.renderShare(); };
    $('#open-link-go').onclick = () => this.openLinkText($('#open-link-input').value);
    $('#open-link-input').onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') this.openLinkText(e.target.value); };
  }
  /* Sharing makes the circuit live (as in Whiteboard, where the browser can): the same link both
     carries a copy of it and lets whoever opens it edit this one with you while it is open here. */
  async openShare() {
    if (WB.p2p?.supported && !Live.on()) this.startLive(null, { color: 0 });       // the one who starts it points in red
    else if (!WB.p2p?.supported) this.toast('This browser can’t share circuits live. The link opens a copy.');
    await this.renderShare();
    this.openSheet('#share');
  }
  async renderShare() {
    let code = '';
    try { code = await Share.encode(this.serialize({ images: false })); } catch (e) { console.warn(e); }
    const room = Live.code();
    const url = Share.link(code, room);
    $('#share-link').value = url;
    $('#share-stats').textContent = `${url.length.toLocaleString()} characters`;
    const warn = $('#share-warn');
    warn.innerHTML = '';
    const say = (t) => { const li = document.createElement('li'); li.textContent = t; warn.appendChild(li); };
    if (url.length > 8000) say('A link this long may not fit in some chat apps; a file (Save as…) works too.');
    if (this.circuit.pictures.length) say(room ? 'Pictures aren’t in the link itself; they reach the others over the live connection.' : 'Pictures aren’t included in links (they would make them far too long).');
    warn.hidden = !warn.children.length;
    $('#share-send').hidden = !navigator.share;
    this.refreshLive();
  }
  /* The live box in the share window and the Live badge by the name (Whiteboard's refreshLive). */
  refreshLive() {
    const st = Live.status(), pill = $('#live-pill'), on = st.on;
    pill.hidden = !on;
    $('#live-box').hidden = !on;
    if (!on) return;
    const text = st.peers ? `Live: ${st.peers} more here` : st.failed ? 'Couldn’t connect directly. Try another network, add a TURN server in Settings, or the link still opens a copy.'
      : st.connecting ? 'Connecting…' : !st.trackers ? 'Live: waiting for others to open the link' : 'Live: waiting for others to open the link';
    $('#live-state').textContent = text;
    pill.querySelector('span').textContent = st.peers ? String(st.peers + 1) : 'Live';
    const room = st.code;
    if (room && $('#live-code').textContent !== room) {
      // For phones: the address with only the room in it (a whole circuit may not fit in a QR code).
      const join = Share.link('', room);
      $('#live-code').textContent = room;
      try { $('#live-qr').innerHTML = /^https?:/.test(join) ? WB.qrSvg(join, 3) : ''; } catch { $('#live-qr').textContent = ''; }
      $('#live-qr').hidden = !$('#live-qr').innerHTML;
    }
    pill.classList.toggle('alone', !st.peers);
    $('#live-box').classList.toggle('alone', !st.peers);
    pill.title = text;
  }
  /* ---- Who is here (Whiteboard's people list) ----
     The Live badge by the circuit's name opens a list of everyone on it, each with their pointer
     colour and name. Tapping your own name lets you type a nickname, which the others see in the
     list and by your laser pointer. It is kept on this device (Settings → Live boards shows it too). */
  renderPeople() {
    const list = $('#people-list');
    list.textContent = '';
    for (const p of Live.people()) {
      const li = document.createElement('li');
      const dot = document.createElement('i'); dot.style.background = p.color;
      const name = document.createElement(p.me ? 'button' : 'span');
      name.className = 'pp-name';
      name.textContent = p.name || `Guest ${p.index + 1}`;
      li.append(dot, name);
      if (p.me) {
        const you = document.createElement('small'); you.textContent = 'you' + (p.name ? '' : ' · tap to set your name');
        li.append(you);
        li.classList.add('me');
        name.title = 'Set your name';
        name.addEventListener('click', () => this.editNickname(name));
      }
      list.appendChild(li);
    }
  }
  editNickname(name) {
    const input = document.createElement('input');
    input.className = 'field pp-edit'; input.maxLength = 24; input.value = Live.myName(); input.placeholder = 'Your name';
    input.spellcheck = false; input.autocomplete = 'off';
    name.replaceWith(input);
    input.focus();
    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      if (save) this.setNickname(input.value);
      this.renderPeople();
    };
    input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
    input.addEventListener('blur', () => finish(true));
  }
  /** My name on live circuits: set from the people list or in Settings; both show the same one. */
  setNickname(v) {
    const name = String(v).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 24);
    this.settings.nick = name; this.saveSettings();
    Live.setName(name);
    const f = $('#nick');
    if (f && document.activeElement !== f) f.value = name;
  }
  startLive(roomCode, opt) {
    if (!WB.p2p?.supported) { this.toast('This browser can’t share circuits live. The link opens a copy.'); return; }
    const room = roomCode || WB.p2p.newRoom();
    Live.start(room, opt).catch((e) => { console.warn(e); this.toast('Couldn’t start the live board'); });
  }
  liveStatus(st) {
    this.refreshLive();
    if ($('#share').classList.contains('open') && (st.code || '') !== this.sharedRoom) { this.sharedRoom = st.code || ''; this.renderShare(); }
    this.editor.dirty = true;
  }
  async openLinkText(text) {
    const p = Share.parseLink(text);
    if (!p) { this.toast('That isn’t a circuit link or a session code'); return; }
    this.closeSheet('#open-link');
    await this.openLinkParts(p, true);
  }

  async openLinkParts(p) {
    let data = null;
    if (p.c) {
      try { data = await Share.decode(p.c); }
      catch { this.toast('That link could not be read'); if (!p.r) return; }
    }
    Live.stop();
    if (data) this.setCircuit(data, { fit: true, history: 'step', doc: { title: data.title === 'Untitled' ? '' : data.title || '', ref: null, fileHandle: null, saveTarget: 'gallery' } });
    else if (p.r) this.setCircuit({ components: [], wires: [] }, { fit: false, history: 'step', doc: { title: '', ref: null, fileHandle: null, saveTarget: 'gallery' } });
    this.markSaved();
    if (p.r && WB.p2p?.supported) {
      const room = WB.p2p.roomOf(p.r);
      if (room) {
        this.startLive(room, { joining: !data });
        this.toast(data ? 'Opened the shared circuit · joining its live board…' : 'Joining the live board…', null, null, 4000);
      }
    } else if (data) this.toast('Opened the shared circuit', 'Undo', () => this.undo(), 6000);
  }

  /* ---------- settings (laid out like Whiteboard's) ---------- */

  buildSettings() {
    const s = this.settings;
    this.segs.theme = (v) => { s.theme = v; this.applyTheme(); this.saveSettings(); this.setSeg('theme', v); };
    const cc = $('#canvas-color');
    const mixCanvas = (toggle) => WB.picker[toggle ? 'toggle' : 'open']({ anchor: cc, color: s.canvasCustom,
      onChange: (c) => { s.canvasCustom = c; cc.style.setProperty('--c', c); this.saveSettings(); this.applyTheme(); } });
    this.segs.canvas = (v) => {
      s.canvas = v; this.applyTheme(); this.saveSettings(); this.setSeg('canvas', v); $('#canvas-custom').hidden = v !== 'custom';
      if (v === 'custom') mixCanvas(false); else WB.picker.close();     // straight to the colour mixer (as in Whiteboard)
    };
    cc.style.setProperty('--c', s.canvasCustom);
    cc.addEventListener('click', () => mixCanvas(true));
    $('#settings .sheet').addEventListener('scroll', () => { WB.picker.close(); this.closeAiModels(); }, { passive: true });
    WB.picker.snapshot = () => {                 // what the pipette samples: the board as shown
      const src = this.editor.cv, c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), bg = this.canvasColor();
      c.width = src.width; c.height = src.height;
      g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); g.drawImage(src, 0, 0);
      return { canvas: c, dpr: this.editor.dpr, background: bg };
    };
    this.segs.grid = (v) => { s.gridStyle = v; this.saveSettings(); this.setSeg('grid', v); this.editor.dirty = true; };
    // Symbols: used on the board, in the dock, in every preview and in exports.
    const symbols = () => {
      SYMBOLS.iec = !!s.iec; SYMBOLS.gates = s.gates === 'iec' ? 'iec' : 'ansi';
      this.saveSettings(); this.drawPaletteIcons(); this.editor.dirty = true; this.refreshInspector(true);
      if ($('#examples').classList.contains('open')) this.openExamples();
      this.setSeg('resistor', s.iec ? 'iec' : 'zigzag'); this.setSeg('gates', SYMBOLS.gates);
    };
    this.segs.resistor = (v) => { s.iec = v === 'iec'; symbols(); };
    this.segs.gates = (v) => { s.gates = v; symbols(); };
    const sw = (host, label, key, note, after) => {
      const r = document.createElement('div');
      r.className = 'row';
      r.innerHTML = `<div><span>${escapeHtml(label)}</span>${note ? `<p class="note">${escapeHtml(note)}</p>` : ''}</div>`;
      r.appendChild(this.toggle(s[key], (v) => { s[key] = v; this.saveSettings(); this.editor.dirty = true; after?.(); }));
      host.appendChild(r);
    };
    const disp = $('#set-display');
    sw(disp, 'Voltage colours', 'voltColors', 'Wires turn green for positive voltages and red for negative ones.');
    sw(disp, 'Current flow', 'showCurrents', 'Moving dots show conventional current.');
    sw(disp, 'Values', 'showValues', 'Each part’s value beside it.');
    sw(disp, 'Part names', 'showNames');
    sw(disp, 'Readouts on hover', 'tooltips', 'With a mouse or a hovering pen.');
    const out = $('#dot-speed-out');
    this.slider($('#dot-speed'), {
      get: () => Math.log10(s.currentSpeed) / 4,
      set: (t) => { s.currentSpeed = Math.pow(10, Math.max(0.0001, t) * 4); out.textContent = `${Math.round(t * 100)}%`; },
      end: () => this.saveSettings(),
    });
    out.textContent = `${Math.round((Math.log10(s.currentSpeed) / 4) * 100)}%`;
    // Drawing wires: holding still this long puts a corner down (all the way left: never).
    const dw = $('#dwell');
    dw.value = String((s.wireDwell || 0) / 1000);
    dw.onchange = () => { const v = parseFloat(String(dw.value).replace(',', '.')); s.wireDwell = Number.isFinite(v) ? Math.round(clamp(v, 0, 10) * 1000) : 700; dw.value = String(s.wireDwell / 1000); this.saveSettings(); };
    dw.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') dw.blur(); };
    // Adjusting a wiper: hold this long on the part, then drag.
    const ah = $('#adjust-hold');
    ah.value = String((s.adjustHold ?? 400) / 1000);
    ah.onchange = () => { const v = parseFloat(String(ah.value).replace(',', '.')); s.adjustHold = Number.isFinite(v) ? Math.round(clamp(v, 0, 10) * 1000) : 400; ah.value = String(s.adjustHold / 1000); this.saveSettings(); };
    ah.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') ah.blur(); };
    const field = (id, key) => { const i = $(id); i.value = s[key] || ''; i.oninput = () => { s[key] = i.value.trim(); this.saveSettings(); }; i.onkeydown = (e) => e.stopPropagation(); };
    field('#turn-url', 'turnUrl'); field('#turn-user', 'turnUser'); field('#turn-pass', 'turnPass');
    const nick = $('#nick');
    nick.value = s.nick || '';
    nick.onchange = () => this.setNickname(nick.value);
    nick.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') nick.blur(); };
    this.renderTopics();
    this.initAi();
    this.initLang();
  }
  /* Settings → Language (Whiteboard's): fourteen, each named in itself and in English; everything
     about language shown in the language chosen and in English. */
  initLang() {
    const menu = $('#lang-menu'), btn = $('#lang-btn');
    for (const [code, own, english] of WB.LANGS) {
      const b = document.createElement('button');
      b.className = 'mi'; b.dataset.lang = code; b.lang = code; b.setAttribute('role', 'menuitemradio');
      const name = document.createElement('span');
      name.textContent = own;
      if (code !== 'en') { const e = document.createElement('i'); e.lang = 'en'; e.textContent = english; name.appendChild(e); }
      b.appendChild(name);
      menu.appendChild(b);
    }
    menu.addEventListener('click', (e) => {
      const b = e.target.closest('[data-lang]');
      if (!b) return;
      this.settings.lang = b.dataset.lang; this.saveSettings();
      this.closeMenus();
      this.applyLang();
    });
    btn.addEventListener('click', () => {
      const open = !menu.classList.contains('open'), r = btn.getBoundingClientRect();
      this.closeMenus();
      if (!open) return;
      menu.classList.add('open');
      btn.setAttribute('aria-expanded', 'true');
      menu.style.left = clamp(r.right - menu.offsetWidth, 8, Math.max(8, innerWidth - menu.offsetWidth - 8)) + 'px';
      menu.style.top = clamp(r.bottom + 8, 8, Math.max(8, innerHeight - menu.offsetHeight - 12)) + 'px';
    });
    this.applyLang();
  }
  applyLang() {
    const code = WB.l10n.set(this.settings.lang || WB.systemLang()), cur = WB.LANGS.find((l) => l[0] === code) || WB.LANGS[2], en = code === 'en';
    const word = WB.l10n.t('Language');
    $('#lang-title').textContent = $('#lbl-lang').textContent = en ? 'Language' : `${word} · Language`;
    $('#lang-btn').textContent = en ? 'English' : `${cur[1]} · ${cur[2]}`;
    for (const b of document.querySelectorAll('#lang-menu .mi')) b.setAttribute('aria-checked', String(b.dataset.lang === code));
    if (this.editor) { this.drawPaletteIcons?.(); this.editor.dirty = true; }
    if (this.scope) this.scope.dirty = true;
    if (this.novaOpen) this.renderNova();                // (its welcome is translated as it is drawn)
  }
  openSettings() {
    const s = this.settings;
    this.setSeg('theme', s.theme); this.setSeg('canvas', s.canvas); this.setSeg('grid', s.gridStyle);
    this.setSeg('resistor', s.iec ? 'iec' : 'zigzag'); this.setSeg('gates', s.gates === 'iec' ? 'iec' : 'ansi');
    $('#canvas-custom').hidden = s.canvas !== 'custom';
    $('#dot-speed').refresh?.();
    this.syncAi?.();
    this.openSheet('#settings');
  }

  /* Settings → AI (as in Whiteboard): provider, key, model (and the server for an OpenAI-compatible one).
     The AI features themselves come later; js/ai.js keeps the key in this browser only. */
  initAi() {
    const ai = WB.ai, models = {};
    const modelList = () => models[ai.get().provider];
    const menu = $('#ai-model-menu'), input = $('#ai-model');
    let at = 0;
    const open = (filter) => {
      const list = modelList() || [], cur = input.value.trim();
      const q = (filter || '').toLowerCase(), shown = q && !list.includes(filter) ? list.filter((m) => m.toLowerCase().includes(q)) : list;
      menu.textContent = '';
      for (const m of shown) {
        const b = document.createElement('button');
        b.className = 'mi'; b.dataset.model = m; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', String(m === cur));
        const t = document.createElement('span'); t.textContent = m; b.appendChild(t);
        menu.appendChild(b);
      }
      if (!shown.length) return this.closeAiModels();
      const r = input.getBoundingClientRect();
      at = r.top;
      menu.style.minWidth = menu.style.width = r.width + 'px';
      menu.style.left = clamp(r.left, 8, Math.max(8, innerWidth - r.width - 8)) + 'px';
      const below = innerHeight - r.bottom - 16, above = r.top - 16, room = below >= 180 || below >= above ? below : above;
      menu.style.maxHeight = Math.max(120, Math.min(320, room)) + 'px';
      menu.classList.add('open');
      menu.style.top = (room === below ? r.bottom + 6 : r.top - 6 - menu.offsetHeight) + 'px';
      input.setAttribute('aria-expanded', 'true');
      menu.querySelector('.mi[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    };
    this.closeAiModels = () => { if (menu.classList.contains('open')) { menu.classList.remove('open'); input.setAttribute('aria-expanded', 'false'); } };
    const sync = this.syncAi = () => {
      const c = ai.get(), p = c.provider, P = ai.PROVIDERS[p];
      for (const b of document.querySelectorAll('#ai-provider [role="radio"]')) b.setAttribute('aria-checked', String(b.dataset.value === p));
      $('#ai-key').value = c.keys[p] || '';
      input.value = c.models[p] || '';
      input.placeholder = P.model || 'model name';
      $('#ai-base-row').hidden = p !== 'custom';
      $('#ai-base').value = c.baseUrl;
      const link = $('#ai-key-link');
      if (P.keyUrl) link.href = P.keyUrl; else link.removeAttribute('href');
      this.closeAiModels();
    };
    $('#ai-provider').addEventListener('click', (e) => { const b = e.target.closest('[data-value]'); if (b) { ai.set({ provider: b.dataset.value }); sync(); } });
    for (const id of ['#ai-key', '#ai-model', '#ai-base']) $(id).addEventListener('keydown', (e) => e.stopPropagation(), true);
    $('#ai-key').addEventListener('input', (e) => ai.setKey(ai.get().provider, e.target.value.trim()));
    input.addEventListener('input', (e) => { ai.setModel(ai.get().provider, e.target.value.trim()); if (modelList()) open(e.target.value.trim()); });
    input.addEventListener('focus', () => { if (modelList()) open(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' && menu.classList.contains('open')) { e.preventDefault(); menu.querySelector('.mi')?.focus(); }
      else if (e.key === 'Escape' && menu.classList.contains('open')) { e.preventDefault(); this.closeAiModels(); }
    });
    menu.addEventListener('keydown', (e) => {
      const items = [...menu.querySelectorAll('.mi')], i = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const j = i + (e.key === 'ArrowDown' ? 1 : -1); if (j < 0) input.focus(); else items[j]?.focus(); }
      else if (e.key === 'Escape') { e.stopPropagation(); this.closeAiModels(); input.focus(); }
    });
    menu.addEventListener('click', (e) => {
      const b = e.target.closest('[data-model]');
      if (!b) return;
      input.value = b.dataset.model; ai.setModel(ai.get().provider, b.dataset.model);
      this.closeAiModels();
    });
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#ai-model-menu, #ai-model, #ai-list')) this.closeAiModels(); }, true);
    $('#ai-base').addEventListener('input', (e) => ai.set({ baseUrl: e.target.value.trim() }));
    $('#ai-list').addEventListener('click', async () => {
      if (menu.classList.contains('open')) return this.closeAiModels();
      if (modelList()) return open();
      const btn = $('#ai-list'), p = ai.get().provider;
      btn.disabled = true; btn.textContent = '…';
      try {
        models[p] = await ai.listModels();
        if (ai.get().provider === p) open();
        if (!models[p].length) this.toast('0 models available');
      } catch (e) { this.toast(`The provider said: ${e.message || e}`, null, null, 6000); }
      finally { btn.disabled = false; btn.textContent = 'Show available'; }
    });
    $('#ai-forget').addEventListener('click', () => { ai.forget(); sync(); this.toast('API keys removed'); });
    sync();
  }

  /* ================= keyboard (Whiteboard's keys, plus the circuit's own) ================= */

  bindKeys() {
    document.addEventListener('contextrestored', () => this.repaintAll(), true);
    /* The menu shows its shortcuts only where there is a keyboard to press them (as Whiteboard): the device is worked with a mouse or a
       touchpad, or a key was pressed outside a text field (an on-screen keyboard only appears inside one, so that was a real one). */
    const sawKeyboard = () => document.documentElement.classList.add('has-kbd');
    if (matchMedia('(pointer: fine)').matches) sawKeyboard();
    window.addEventListener('keydown', (e) => {
      const t = e.target, field = t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && t.type !== 'range') || t?.isContentEditable;
      if (!field || e.ctrlKey || e.metaKey || e.altKey || e.key === 'Tab' || e.key?.startsWith('Arrow')) sawKeyboard();
    }, true);
    // The block editor has keys of its own (js/blocks.js). Seen before it acts: a block it deletes is gone from the page after.
    const forBlocks = new WeakSet();
    for (const kind of ['keydown', 'keyup', 'copy', 'cut', 'paste']) window.addEventListener(kind, (e) => { if (e.target.closest?.('#cd-blocks, .blocklyWidgetDiv, .blocklyDropDownDiv')) forBlocks.add(e); }, true);
    this.forBlocks = (e) => forBlocks.has(e);
    window.addEventListener('keydown', (e) => {
      if (this.forBlocks(e)) return;
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), ed = this.editor;
      const typing = (e.target instanceof HTMLInputElement && e.target.type !== 'range') || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT';
      if (e.key === 'Escape') {
        if (typing) { e.target.blur(); return; }
        const top = this.topSheet();
        if (top) { this.closeSheet(top); return; }
        if (document.querySelector('.menu.open')) { this.closeMenus(); return; }
        if (this.codeOpen && this.code.big) { this.codeFull(false); return; }
        if (ed.placing) ed.cancelPlacing();
        else if (ed.route) ed.endRoute();
        else if (ed.drag) ed.abandon();
        else if (ed.pinSel) { ed.pinSel = null; ed.dirty = true; }
        else if (ed.sel.size) { ed.sel.clear(); this.selectionChanged(); }
        else if (ed.tool !== 'select') this.setTool('select');
        else if (this.inSheet()) this.leaveSheet();
        return;
      }
      if (typing) return;
      const open = this.sheetOpen();
      if (mod) {
        if (k === 'a' && !open) { e.preventDefault(); this.selectAll(); return; }
        if (k === 'd' && this.editor.sel.size && !open) { e.preventDefault(); this.duplicate(); return; }
        if ((k === 'c' || k === 'x') && !e.shiftKey && this.editor.sel.size && !open && !String(window.getSelection())) { e.preventDefault(); this.copy(k === 'x'); return; }
        if (k === 'v' && !open) { clearTimeout(this.keyPasteT); this.keyPasteT = setTimeout(() => this.pasteAtMouse(), 80); return; }   // (the paste event, where there is one, decides: see 'paste')
        const act = e.shiftKey && 'milp'.includes(k) ? null : {
          z: e.shiftKey ? () => this.redo() : () => this.undo(), y: () => this.redo(), s: e.shiftKey ? () => this.saveAs() : () => this.saveDefault(), o: () => this.openFrom(),
          g: this.ACTIONS.gallery, b: this.ACTIONS.nova, e: this.ACTIONS.export, m: this.ACTIONS.stickers, i: this.ACTIONS.import, l: this.ACTIONS.share, p: this.ACTIONS.settings,
          0: this.ACTIONS['zoom-100'], 1: this.ACTIONS['zoom-fit'], '=': this.ACTIONS['zoom-in'], '+': this.ACTIONS['zoom-in'], '-': this.ACTIONS['zoom-out'],
        }[k];
        if (act) { e.preventDefault(); if (!open || k === 's') { this.closeMenus(); act(); } }
        return;
      }
      // Alt N (Whiteboard's new sheet) or Shift N: a new circuit (by the key's place: on a Mac, Option N types a character).
      if (e.altKey && !e.shiftKey && e.code === 'KeyN' && !open) { e.preventDefault(); this.closeMenus(); this.openSheets('new'); return; }
      if (e.altKey || open) return;
      if (e.shiftKey && (k === 'n' || k === 'l')) { e.preventDefault(); this.closeMenus(); if (k === 'n') this.openSheets('new'); else this.ACTIONS['open-link'](); return; }
      if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) { ed.spaceDown = true; this.spaceUsed = false; ed.cv.classList.add('panning'); } return; }
      switch (e.key) {
        case 'Delete': case 'Backspace':
          if (ed.pinSel) { e.preventDefault(); this.deleteSheetPin(ed.pinSel.comp, ed.pinSel.id); return; }
          if (ed.sel.size) { e.preventDefault(); this.deleteSelection(); }
          return;
        case 'F2': if (ed.pinSel) { e.preventDefault(); this.renameSheetPin(ed.pinSel.comp, ed.pinSel.id); } return;
        case 'ArrowLeft': e.preventDefault(); this.nudge(-1, 0); return;
        case 'ArrowRight': e.preventDefault(); this.nudge(1, 0); return;
        case 'ArrowUp': e.preventDefault(); this.nudge(0, -1); return;
        case 'ArrowDown': e.preventDefault(); this.nudge(0, 1); return;
        case '+': case '=': this.ACTIONS['zoom-in'](); return;
        case '-': case '_': this.ACTIONS['zoom-out'](); return;
        case '/': e.preventDefault(); this.toggleSearch(); return;
        case 'Enter': {
          if (ed.pinSel) { e.preventDefault(); this.renameSheetPin(ed.pinSel.comp, ed.pinSel.id); return; } const { comps } = this.selectedItems(); if (comps.length === 1 && TYPES[comps[0].type].open) { e.preventDefault(); TYPES[comps[0].type].open(this, comps[0]); } return; }
        case '.': this.stepOnce(); return;
      }
      const place = (type) => this.startPlacing(type, true);
      switch (k) {
        case 'v': this.setTool('select'); break;
        case 'w': this.setTool(ed.tool === 'wire' ? 'select' : 'wire'); break;
        case 'h': this.setTool(ed.tool === 'hand' ? 'select' : 'hand'); break;
        case 'l': this.setTool(ed.tool === 'laser' ? 'select' : 'laser'); break;
        case 't': e.preventDefault(); place('text'); break;
        case 'n': place('netlabel'); break;
        case 's': e.preventDefault(); this.closeMenus(); WB.stickers.open(); break;
        case 'r': this.rotateSelection(e.shiftKey ? -1 : 1); break;
        case 'g': if (e.shiftKey) this.ungroupSelection(); else this.groupSelection(); break;
        case 'm': this.flipSelection(e.shiftKey); break;
        case 'f': if (!this.settings.zoomLock) ed.fit(true, 'circuit'); break;
        case 'i': this.togglePanel(); break;
        case 'o': this.toggleScope(); break;
        default: return;
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code !== 'Space') return;
      const ed = this.editor;
      if (!ed.spaceDown) return;
      ed.spaceDown = false;
      ed.cv.classList.remove('panning');
      if (!this.spaceUsed && !this.sheetOpen()) this.runPressed();   // a tap of Space runs or pauses; held, it moves the board
    });
    window.addEventListener('blur', () => { this.editor.spaceDown = false; this.editor.cv.classList.remove('panning'); });
    // Pasting: parts copied here (or a whole circuit file's text) come back as parts, whatever window they were
    // copied in; a picture goes onto the board; with anything else in it, the last parts copied in this browser.
    document.addEventListener('paste', (e) => {
      if (this.forBlocks(e)) return;
      const tag = e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (this.sheetOpen()) return;
      clearTimeout(this.keyPasteT);
      e.preventDefault();
      const clip = this.clipOf(e.clipboardData?.getData('text/plain'));
      if (clip) { this.pasteAtMouse(clip); return; }
      const files = [...(e.clipboardData?.files || [])].filter((f) => /^image\//.test(f.type));
      if (files.length) { const m = this.editor.mouse; this.importFiles(files, m.inside ? this.editor.toWorld(m.sx, m.sy) : undefined); return; }
      this.pasteAtMouse();
    });
  }

  /* ================= files (as in Whiteboard: Save to gallery, Save as…, Open from…) ================= */

  bindDrop() {
    const zone = $('#drop-zone');
    let depth = 0;
    const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
    window.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; depth++; zone.classList.add('on'); e.preventDefault(); });
    window.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) zone.classList.remove('on'); });
    window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
    window.addEventListener('drop', async (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0; zone.classList.remove('on');
      const files = [...e.dataTransfer.files];
      const r = this.editor.cv.getBoundingClientRect();
      const at = this.editor.toWorld(e.clientX - r.left, e.clientY - r.top);
      const rest = [];
      for (const f of files) {
        if (/\.(json|circuit)$/i.test(f.name) || f.type === 'application/json') { await this.openFile(f); continue; }
        const payload = (await IO.extractFile(f).catch(() => null)) || (await IO.payloadOf(f).catch(() => null));
        if (payload) { await this.openFile(f); continue; }
        rest.push(f);
      }
      if (rest.length) this.importFiles(rest, at);
    });
  }

  safeName() { return String(this.shownTitle()).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Untitled'; }
  fileText() { return WB.serialize(this.serialize()); }

  /** Ctrl S: back into the device file it came from, or into the gallery, whichever was used last. */
  saveDefault() { return this.fileHandle && this.saveTarget === 'file' ? this.saveFile() : WB.gallery.save(); }

  async writeFileHandle(h) {
    const text = this.fileText();
    if (h.queryPermission && (await h.queryPermission({ mode: 'readwrite' })) !== 'granted' && (await h.requestPermission({ mode: 'readwrite' })) !== 'granted') {
      throw Object.assign(new Error('the browser did not allow changing the file'), { name: 'NotAllowedError' });
    }
    const w = await h.createWritable({ keepExistingData: false });
    await w.write(new Blob([text], { type: 'application/json' }));
    await w.close();
    const back = await (await h.getFile()).text();
    if (back !== text) throw new Error('the file on disk still holds different content');
  }
  fileSaved(h) {
    this.fileHandle = h; this.saveTarget = 'file'; this.markSaved();
    this.toast(`Saved “${h.name}”`);
  }
  async saveFile() {
    if (!this.fileHandle) return this.saveAs();
    try { await this.writeFileHandle(this.fileHandle); this.fileSaved(this.fileHandle); }
    catch (e) {
      if (e.name === 'AbortError' || e.name === 'NotAllowedError') return this.toast(`Couldn’t save into “${this.fileHandle.name}”`, 'Save as…', () => this.saveAs(), 9000);
      this.report('Could not save the file', e);
    }
  }
  /** "Save as…": the browser's save dialog, a .crctlb file (readable JSON). */
  async saveAs() {
    const name = this.safeName() + WB.EXT;
    if (!window.showSaveFilePicker || location.protocol === 'file:') {       // no save dialog here
      IO.download(new Blob([this.fileText()], { type: 'application/json' }), name);
      return this.toast('Saved to Downloads');
    }
    let h;
    try {
      const opts = { id: 'circuitlab-file', suggestedName: this.fileHandle ? this.fileHandle.name : name, types: CIRCUIT_TYPES };
      if (this.fileHandle) opts.startIn = this.fileHandle;
      h = await window.showSaveFilePicker(opts);
    } catch (e) {
      if (e.name !== 'AbortError') this.report('Could not save the file', e);
      return;
    }
    if (!this.title) { this.title = h.name.replace(/\.crctlb$/i, '') || ''; this.showTitle(); this.autosave(); }
    try { await this.writeFileHandle(h); this.fileSaved(h); }
    catch (e) { this.report('Could not save the file', e); }
  }
  /** "Open from…": the browser's open dialog (so Ctrl S can save back into the file), or the plain file chooser. */
  async openFrom() {
    if (!window.showOpenFilePicker || location.protocol === 'file:') return $('#file-input').click();
    let h;
    try { [h] = await window.showOpenFilePicker({ id: 'circuitlab-file', types: OPEN_TYPES, excludeAcceptAllOption: false }); }
    catch (e) { if (e.name !== 'AbortError') $('#file-input').click(); return; }
    this.openFile(await h.getFile(), /\.(crctlb|json)$/i.test(h.name) ? h : null);
  }
  /** Save a finished export: the save dialog where there is one, else Downloads. */
  async saveBlob(blob, name, description, ext) {
    if (window.showSaveFilePicker && location.protocol !== 'file:' && !IOS && !/Android/.test(navigator.userAgent)) {
      let h;
      try { h = await window.showSaveFilePicker({ id: 'circuitlab-export', suggestedName: name, types: [{ description, accept: { [blob.type || 'application/octet-stream']: ['.' + ext] } }] }); }
      catch (e) { if (e.name === 'AbortError') return false; h = null; }
      if (h) { const w = await h.createWritable(); await w.write(blob); await w.close(); return true; }
    }
    IO.download(blob, name);
    return true;
  }

  async openFile(file, handle = null) {
    try {
      const other = (await Import.gather([file])).sets[0];
      if (other) { await this.importOther(other, null, true); return; }
      let data = null;
      if (/\.(crctlb|json)$/i.test(file.name) || file.type === 'application/json') {
        const text = await file.text();
        const raw = safeJSON(text);
        if (raw && /GALLERY|STICKERS/.test(raw.format || '')) { this.toast('That’s a gallery backup: use Restore… in the gallery'); return; }
        data = WB.parse(text);
      } else {
        const inside = await IO.extractFile(file).catch(() => null);     // an export: the circuit file it carries
        const payload = inside ? null : await IO.payloadOf(file);
        if (inside) data = WB.parse(inside);
        else if (payload) data = await Share.decode(payload);
        else {
          if (await this.confirm(`“${file.name}” has no circuit inside. Put it on the board as a picture?`, 'Import')) this.importFiles([file]);
          return;
        }
      }
      Live.stop();
      const title = data.title && data.title !== 'Untitled' ? data.title : file.name.replace(/\.[^.]+$/, '');
      this.setCircuit(data, { history: 'step', doc: { title, ref: null, fileHandle: handle, saveTarget: handle ? 'file' : 'gallery' } });
      this.markSaved();
      this.toast(`Opened “${this.shownTitle()}”`, 'Undo', () => this.undo(), 6000);
    } catch (e) { console.warn(e); this.toast(e.message === 'eNewer' ? WB.t('eNewer') : 'That file isn’t a circuit this app can read'); }
  }

  /* ================= persistence ================= */

  saveSettings() { if (pretending()) return; try { localStorage.setItem(LS_SETTINGS, JSON.stringify(this.settings)); } catch { /* ignore */ } }

  autosave() {
    if (pretending()) return;
    clearTimeout(this.saveT);
    this.saveT = setTimeout(() => {
      Store.kv.set('autosave', { file: this.serialize(), refPath: WB.gallery.refPath ? WB.gallery.refPath() : null, unsaved: this.unsaved });
    }, 400);
  }

  async load() {
    const p = Share.parseHash(location.hash);
    if (p.c || p.r) {
      this.fromLink = true;
      history.replaceState(null, '', location.pathname + location.search);
      await this.openLinkParts(p);
      this.history = []; this.hIndex = -1; this.updateUndo();
      return;
    }
    let data = null, refPath = null;
    const saved = pretending() ? null : await Store.kv.get('autosave');
    if (saved && saved.file && Array.isArray(saved.file.components)) { data = saved.file; refPath = saved.refPath || null; this.unsaved = !!saved.unsaved; }
    if (!data) data = this.exampleData(EXAMPLES.find((e) => e.name === FIRST_EXAMPLE));
    this.setCircuit(data, { fit: false });
    if (refPath && WB.gallery.restoreRef) await WB.gallery.restoreRef(refPath);
    this.showTitle();
    requestAnimationFrame(() => this.editor.fit(false));
  }

  initModules() {
    Live.init({
      circuit: () => this.root,
      plain: (k, o) => this.plain(k, o),
      meta: () => ({ settings: this.root.settings, board: this.serialize({ images: false, scope: false }).board, title: this.title }),
      imageSrc: (k) => this.images.get(k)?.src || null,
      addImage: (k, src) => this.addImage(src, k),
      accept: (k, r) => this.accept(k, r),
      applyRemote: (changes) => this.applyRemote(changes),
      applyMeta: (m) => this.applyMeta(m),
      status: (st) => this.liveStatus(st),
      nickname: () => this.settings.nick || '',
      turn: () => ({ url: this.settings.turnUrl, user: this.settings.turnUser, pass: this.settings.turnPass }),
      redraw: () => { this.editor.dirty = true; },
      pointer: (id, p) => this.editor.remotePointer(id, p),
      peopleChanged: () => { this.refreshLive(); if ($('#people-menu').classList.contains('open')) this.renderPeople(); },
      /* Someone else took hold of these: they can't stay selected here. */
      unselect: (ids) => {
        let n = 0;
        for (const id of ids) if (this.editor.sel.delete(id)) n++;
        if (n) { this.selectionChanged(); this.refreshInspector(); }
      },
      /* Someone else got hold of what I was working on at the same moment: they keep it. */
      yieldHold: () => { this.editor.yieldHold(); this.toast('Someone else is working on that'); },
      joined: () => { this.editor.fit(true); this.toast('Joined: you’re editing together'); },
    });
    const toast = (t, a, f, ms) => this.toast(t, a, f, ms);
    const report = (what, step, e) => this.report(what, e, step);
    // The gallery and the sticker gallery (js/gallery.js, Whiteboard's).
    WB.gallery.init({
      serialize: () => this.fileText(),
      title: () => this.shownTitle(),
      load: (text, gref) => this.loadGalleryText(text, gref),
      retitle: (label) => { this.title = label; this.showTitle(); this.autosave(); Live.changed(); },
      commit: () => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); },
      placeSticker: (text, opt) => this.placeSticker(text, opt),
      saved: () => { this.saveTarget = 'gallery'; this.markSaved(); },
      filesCopy: () => false,
      canvasColor: () => this.canvasColor(),
      preview: (d) => this.previewOf(d),
      // the parts browser (the parts collection)
      partsChanged: () => this.partsChanged(),
      partWritten: (ref, text) => this.partWritten(ref, text),
      partPreview: (text) => this.partPreview(text),
      builtinPartPreview: (type) => this.builtinPartPreview(type),
      placePart: (text, type) => this.placePart(text, type),
      editPart: (text, ref) => this.editPart(text, ref),
      editBuiltinCopy: (type) => this.editBuiltinCopy(type),
      newPart: () => this.newPart(),
      importPart: () => this.importPart(),
      downloadPart: (text, name) => this.saveBlob(new Blob([text], { type: 'text/markdown' }), name, 'Circuit Lab part', 'crctlbpart'),
      emptyFile: () => WB.serialize({ title: 'Untitled', components: [], wires: [], board: { kind: 'infinite' } }),
      toast, report, openSheet: (s) => this.openSheet(s), closeSheets: () => this.closeSheets(),
    });
    // Cloud sync (js/sync.js, Whiteboard's): a circuit arriving from another device, for the one on screen.
    WB.sync.init({
      toast, report,
      reloadBoard: (text, gref) => {
        if (this.unsaved || Live.on()) return false;
        let d;
        try { d = WB.parse(text); } catch { return false; }
        this.setCircuit(d, { fit: false, history: 'step', doc: { title: d.title === 'Untitled' ? '' : d.title, ref: gref, fileHandle: null, saveTarget: 'gallery' } });
        this.markSaved();
        this.toast(WB.t('syncBoardUpdated'));
        return true;
      },
      loadBoard: (text, gref) => this.loadGalleryText(text, gref),
      unsaved: () => this.unsaved,
      offGallery: () => !!this.fileHandle && this.saveTarget === 'file',
      beforeSync: () => this.quietSave(),
    });
  }
  /** A circuit opened from the gallery. */
  loadGalleryText(text, gref) {
    let d;
    try { d = WB.parse(text); } catch (e) { this.toast(e.message === 'eNewer' ? WB.t('eNewer') : e.message); return; }
    Live.stop();
    this.setCircuit(d, { history: 'step', doc: { title: d.title === 'Untitled' ? '' : d.title, ref: gref || null, fileHandle: null, saveTarget: 'gallery' } });
    this.markSaved();
    this.toast(`Opened “${this.shownTitle()}”`, 'Undo', () => this.undo(), 6000);
  }

  /** Changes from others in a live session. */
  applyRemote(changes) {
    // Someone else's change: applied to the whole circuit, with any open sheet opened again after it.
    const path = this.stack.map((e) => e.comp.id);
    if (path.length) this.leaveTo(0, { quiet: true });
    try { this.applyRemoteHere(changes); } finally { this.reopenPath(path); }
  }
  reopenPath(path) {
    let circ = this.root;
    for (const id of path) {
      const c = circ.components.find((q) => q.id === id && q.sheet);
      if (!c) break;
      this.enterSheet(c, { quiet: true });
      circ = c.sheet;
    }
  }
  applyRemoteHere(changes) {
    const c = this.circuit;
    for (const ch of changes) {
      if (ch.dead) { this.removeObject(ch.id); this.editor.sel.delete(ch.id); this.snap.delete(ch.id); continue; }
      const list = ch.k === 'c' ? c.components : ch.k === 'w' ? c.wires : c.pictures;
      const i = list.findIndex((o) => o.id === ch.id);
      if (i >= 0) list[i] = ch.o; else list.push(ch.o);
      if (ch.k === 'c' && !ch.o.name) ch.o.name = this.nextName(ch.o.type);
      this.snap.set(ch.id, JSON.stringify({ k: ch.k, o: this.plain(ch.k, ch.o) }));
    }
    // something being dragged here that someone else changed: let go of it
    if (this.editor.drag?.kind === 'move' && changes.some((ch) => this.editor.moving?.comps.has(ch.id) || this.editor.moving?.wires.has(ch.id))) this.editor.abandon();
    this.recompile();
    this.refreshInspector();
    this.updateSelBar();
    this.autosave();
  }
  applyMeta(m) {
    const c = this.root;
    if (m.settings && typeof m.settings === 'object') {
      const s = m.settings;
      c.settings = { dt: Number.isFinite(s.dt) && s.dt > 0 ? s.dt : c.settings.dt, speed: Number.isFinite(s.speed) && s.speed >= 1 ? s.speed : c.settings.speed, ...(Number.isFinite(s.rate) && s.rate > 0 ? { rate: s.rate } : {}), ...(s.method === 'be' ? { method: 'be' } : {}), ...(s.fixed ? { fixed: true } : {}), ...(Number.isFinite(s.vhigh) && s.vhigh > 0 ? { vhigh: s.vhigh } : {}), ...(Number.isFinite(s.vth) && s.vth > 0 ? { vth: s.vth } : {}) };
    }
    if (m.board) c.board = normalizeBoard(m.board);
    if (typeof m.title === 'string' && document.activeElement !== $('#doc-title')) { this.title = m.title === 'Untitled' ? '' : m.title.slice(0, 80); this.showTitle(); }
    this.snap.set('_meta', JSON.stringify({ settings: c.settings, board: c.board }));
    this.updateSpeedTitle();
    this.recompile();
    this.refreshInspector();
    this.autosave();
  }
  /** My laser pointer on a live circuit (in grid units on the sheet shown here; null: put away). */
  livePointer(at) { if (Live.on()) Live.pointer(at && { x: at[0], y: at[1], sheet: this.sheetPath() }); }
  /** The sheet shown here, as a path of block ids ('' at the top). */
  sheetPath() { return this.stack.map((e) => e.comp.id).join('/'); }

  /* ================= feedback ================= */

  hideToast() { clearTimeout(this.toastT); $('#toast').classList.remove('on'); }
  toast(msg, action, fn, ms = 2800) {
    const t = $('#toast');
    this.placeToast = false;
    $('#toast-text').textContent = msg;
    t.classList.toggle('long', msg.length > 60);
    const a = $('#toast-action');
    a.hidden = !action;
    if (action) { a.textContent = action; a.onclick = (e) => { e.stopPropagation(); t.classList.remove('on'); fn(); }; }
    clearTimeout(this.toastGone); this.toastSwipe = null; t.style.transition = t.style.transform = t.style.opacity = '';
    t.classList.add('on');
    this.toastAway(ms);
  }
  /** The message goes away by itself, this much later. */
  toastAway(ms) { clearTimeout(this.toastT); this.toastT = setTimeout(() => $('#toast').classList.remove('on'), ms); }
  /* A message can be put away early, as in Whiteboard: tap it, or swipe it down (it follows the finger). Its button still works. */
  initToast() {
    const el = $('#toast');
    const away = (dy) => {
      clearTimeout(this.toastT);
      el.style.transition = 'transform 180ms ease-in, opacity 160ms ease';
      el.style.transform = `translate(-50%, ${Math.round(dy + 48)}px)`; el.style.opacity = '0';
      this.toastGone = setTimeout(() => { el.style.transition = 'none'; el.classList.remove('on'); el.style.transform = el.style.opacity = ''; void el.offsetWidth; el.style.transition = ''; }, 200);
    };
    el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('#toast-action') || !el.classList.contains('on') || (e.pointerType === 'mouse' && e.button !== 0)) return;
      this.toastSwipe = { id: e.pointerId, y0: e.clientY, x0: e.clientX, t0: performance.now(), dy: 0, moved: false };
      clearTimeout(this.toastT);                                       // (held: it waits)
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
    });
    el.addEventListener('pointermove', (e) => {
      const d = this.toastSwipe;
      if (!d || e.pointerId !== d.id) return;
      if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6) return;
      d.moved = true;
      const raw = e.clientY - d.y0;
      d.dy = raw > 0 ? raw : raw / 4;                                  // up only a little, with resistance
      el.style.transition = 'none';
      el.style.transform = `translate(-50%, ${d.dy}px)`;
      el.style.opacity = String(Math.max(0.2, 1 - Math.max(0, d.dy) / 120));
    });
    const end = (e) => {
      const d = this.toastSwipe;
      if (!d || e.pointerId !== d.id) return;
      this.toastSwipe = null;
      const sel = getSelection && String(getSelection()), fast = d.dy / Math.max(1, performance.now() - d.t0) > 0.35;
      if (e.type === 'pointerup' && (!d.moved ? !sel : d.dy > 36 || (fast && d.dy > 12))) return away(Math.max(0, d.dy));
      el.style.transition = ''; el.style.transform = el.style.opacity = '';  // back in place, and it goes away by itself as usual
      if (el.classList.contains('on')) this.toastAway(2500);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }
  /** Something went wrong: say what, and at which step, in the browser's own words. */
  report(what, e, step) {
    console.error(what, step || '', e);
    this.toast(`${what}${step ? ` (${step})` : ''}: ${e && e.message ? e.message : e}`, null, null, 8000);
  }

  showBanner(msg, reset = true) {
    const b = $('#banner');
    b.innerHTML = [].concat(msg).map((m) => `<span>${escapeHtml(m)}</span>`).join('<span> · </span>') + (reset ? '<button id="banner-reset">Reset simulation</button>' : '');
    b.hidden = false;
    if (reset) $('#banner-reset').onclick = () => { this.resetSim(); this.recompile(); this.setRunning(true); };
  }
  /* The errors: the simulation's (it stopped) and the widths that don't fit together (js/sim.js),
     in the banner at the top: the first one, and with more, a list of them all under it. Each one
     clicked goes to where it is. */
  errorText(e) {
    return e.kind === 'label' ? `Net label “${e.name}” joins nets of different widths (${e.wa}-bit and ${e.wb}-bit)`
      : e.kind === 'pin' ? `Sheet pin “${e.name}” has different widths outside and inside (${e.wa}-bit and ${e.wb}-bit)`
        : e.kind === 'signal' ? 'A signal and a voltage are joined: put a converter between them (Voltage to Signal, or Signal to Voltage)'
          : e.kind === 'driven' ? `Two outputs drive the same signal: ${e.name}`
            : 'Wires of different widths are joined (a bus with a 1-bit wire or an analog part)';
  }
  renderErrors() {
    const all = [...(this.simErrors || []), ...(this.net?.widthErrors || []).map((e) => ({ msg: this.errorText(e), places: e.places || [] })), ...(this.net !== this.mainNet ? (this.mainNet?.widthErrors || []).map((e) => ({ msg: this.errorText(e), places: e.places || [] })) : []), ...(this.fabricErrors || []), ...(this.valueErrors || []), ...this.clashErrors(), ...(this.overErrors || [])];
    const b = $('#banner'), menu = $('#err-menu');
    this.errorList = all;
    if (!all.length) { const was = !b.hidden; b.hidden = true; menu.classList.remove('open'); if (was) this.fitSelBar(); return; }
    b.textContent = '';
    const first = document.createElement('button');
    first.className = 'err-msg'; first.textContent = all[0].msg;
    if (all[0].places?.length) first.title = 'Show where it is';
    first.onclick = () => { this.closeMenus(); this.goToError(all[0]); };
    b.appendChild(first);
    if (all.length > 1) {
      const more = document.createElement('button');
      more.className = 'err-more'; more.setAttribute('aria-haspopup', 'menu');
      more.setAttribute('aria-expanded', String(menu.classList.contains('open')));
      more.innerHTML = `<span>${escapeHtml(`${all.length} errors`)}</span>${ICONS.chevDown}`;
      more.onclick = (e) => { e.stopPropagation(); this.toggleErrorList(); };
      b.appendChild(more);
    }
    if (this.simErrors?.length) {
      const r = document.createElement('button');
      r.id = 'banner-reset'; r.textContent = 'Reset simulation';
      r.onclick = () => { this.resetSim(); this.recompile(); this.setRunning(true); };
      b.appendChild(r);
    }
    b.hidden = false;
    this.fitSelBar();
    if (menu.classList.contains('open')) this.fillErrorList();
  }
  fillErrorList() {
    const m = $('#err-menu');
    m.textContent = '';
    for (const e of this.errorList || []) {
      const it = document.createElement('button');
      it.className = 'mi err-mi'; it.setAttribute('role', 'menuitem');
      const t = document.createElement('span'); t.textContent = e.msg; it.appendChild(t);
      it.disabled = !e.places?.length;
      it.onclick = () => { this.closeMenus(); this.goToError(e); };
      m.appendChild(it);
    }
    const r = $('#banner').getBoundingClientRect();
    m.style.top = Math.round(r.bottom + 8) + 'px';
    m.style.left = Math.round(clamp(r.left + r.width / 2 - m.offsetWidth / 2, 8, innerWidth - m.offsetWidth - 8)) + 'px';
  }
  toggleErrorList() {
    const m = $('#err-menu'), open = m.classList.contains('open');
    this.closeMenus();
    if (open) return;
    m.classList.add('open');
    this.fillErrorList();
    document.querySelector('#banner .err-more')?.setAttribute('aria-expanded', 'true');
  }
  /** Show where an error is: on the sheet on screen if it is there too, otherwise on its own sheet. */
  goToError(e) {
    const places = e.places || [];
    if (!places.length) return;
    const here = this.scopePrefix, pl = places.find((p) => p.scope === here) || places[0];
    if (pl.scope !== here) {
      const chain = [];
      let circ = this.root;
      for (const id of pl.scope.split('/').filter(Boolean)) {
        const c = circ.components.find((q) => q.id === id);
        if (!c || !c.sheet) return;
        chain.push(c); circ = c.sheet;
      }
      this.goToSheets(chain);
    }
    const comp = pl.id ? this.circuit.components.find((c) => c.id === pl.id) : null;
    if (comp) { this.editor.sel = this.withGroups(new Set([comp.id])); this.selectionChanged(); }
    const bx = comp ? worldBox(comp) : [pl.x, pl.y, pl.x, pl.y], mx = (bx[0] + bx[2]) / 2, my = (bx[1] + bx[3]) / 2;
    const ins = this.insets(), ed = this.editor, s = clamp(Math.max(ed.scale, 28), 2, 60);
    const cx = ins.left + (ed.W - ins.left - ins.right) / 2, cy = ins.top + (ed.H - ins.top - ins.bottom) / 2;
    ed.animateTo(s, cx - mx * s, cy - my * s);
    ed.errPulse = { x: pl.x, y: pl.y, t: performance.now() };
    ed.dirty = true;
  }
  hideBanner() { const b = $('#banner'); if (b) b.hidden = true; }
}

function safeJSON(s) { try { return s ? JSON.parse(s) : null; } catch { return null; } }
function isDarkColor(c) {
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.fillStyle = c;
  const v = ctx.fillStyle;
  if (v[0] !== '#') return false;
  const n = parseInt(v.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) < 128;
}

Object.defineProperties(App.prototype, Object.getOwnPropertyDescriptors(SheetMixin));
Object.defineProperties(App.prototype, Object.getOwnPropertyDescriptors(NovaMixin));
Object.defineProperties(App.prototype, Object.getOwnPropertyDescriptors(SpiceMixin));
Object.defineProperties(App.prototype, Object.getOwnPropertyDescriptors(ImportMixin));
Object.defineProperties(App.prototype, Object.getOwnPropertyDescriptors(NetMixin));
Object.defineProperties(App.prototype, Object.getOwnPropertyDescriptors(CodeMixin));
Object.defineProperties(App.prototype, Object.getOwnPropertyDescriptors(PlcMixin));
Object.defineProperties(App.prototype, Object.getOwnPropertyDescriptors(FbdMixin));
Object.defineProperties(App.prototype, Object.getOwnPropertyDescriptors(TopicsMixin));
Object.defineProperties(App.prototype, Object.getOwnPropertyDescriptors(DevMixin));
Object.defineProperties(App.prototype, Object.getOwnPropertyDescriptors(MathsMixin));
if (typeof PartsMixin !== 'undefined') Object.defineProperties(App.prototype, Object.getOwnPropertyDescriptors(PartsMixin));
window.app = new App();
if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
  navigator.serviceWorker.register('sw.js').catch(() => {});        // offline support (not while developing locally)
}
void xf; void termPos; void reducedMotion;
