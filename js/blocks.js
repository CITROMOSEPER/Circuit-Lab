'use strict';
// Programming an Arduino with blocks, as in Scratch: Blockly (js/vendor/blockly, loaded when it is first needed) in the
// code window, with blocks for the board's pins, for time, sound, the serial port, and for the modules and sensors of
// js/modules.js. The blocks (props.blocks, as Blockly saves them) make an Arduino sketch (props.files), which goes the
// same way as one written by hand and can be looked at beside them.

const Blocks = {
  ws: null, app: null, of: null, saved: null, loading: null, gen: null, lang: null, kind: 'uno',      // (kind: whose blocks they are: 'uno' (the Nano's too), 'mega', 'pico' or 'esp32')
  get py() { return this.kind === 'pico' || this.kind === 'esp32'; },                  // (those of the last two make MicroPython: js/pyblocks.js)
  kindOf: (c) => (c.type === 'nano' ? 'uno' : c.type),
  base: () => new URL('js/vendor/blockly/', location.protocol === 'file:' ? APP_URL : document.baseURI).href,
  /* A new program: what happens once and what happens again and again. */
  EMPTY: JSON.stringify({ blocks: { languageVersion: 0, blocks: [
    { type: 'ard_setup', x: 30, y: 30, deletable: false },
    { type: 'ard_loop', x: 30, y: 150, deletable: false, next: { block: { type: 'ard_write', fields: { PIN: '13', V: 'HIGH' }, next: { block: { type: 'ard_wait', inputs: { S: { shadow: { type: 'math_number', fields: { NUM: 0.5 } } } }, next: { block: { type: 'ard_write', fields: { PIN: '13', V: 'LOW' }, next: { block: { type: 'ard_wait', inputs: { S: { shadow: { type: 'math_number', fields: { NUM: 0.5 } } } } } } } } } } } } },
  ] } }),
  t: (s) => (WB.l10n ? WB.l10n.t(s) || s : s),
  /** Blockly, with its texts in the app's language and the Arduino's blocks. */
  async load(kind = this.kind) {
    if (this.lang && kind !== this.kind && this.lang === (WB.lang?.() || 'en')) { this.kind = kind; this.define(); return; }
    this.kind = kind;
    const lang = WB.lang?.() || 'en', add = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = this.base() + src; s.onload = ok; s.onerror = () => { s.remove(); no(new Error(src)); }; document.head.append(s); });
    if (this.lang === lang) return;
    if (!window.Blockly) { await add('blockly_compressed.js'); await add('blocks_compressed.js'); await add('continuous-toolbox.js'); await add('field-multilineinput.js'); this.once(); }
    await add('msg/en.js'); if (lang !== 'en') await add(`msg/${lang}.js`);
    this.lang = lang; this.define();
  },
  /** The blocks of a board, in the window. */
  show(app, c) {
    this.app = app; const host = $('#cd-blocks');
    const kind = this.kindOf(c);
    if (this.ws && this.lang === (WB.lang?.() || 'en') && window.Blockly) {
      if (kind !== this.kind) { this.kind = kind; this.define(); this.inject(); this.of = null; }          // (another kind of board: its pins, and its palette)
      if (this.of !== c.id || this.saved !== c.props.blocks) this.read(c);
      this.paint(); requestAnimationFrame(() => this.ws && Blockly.svgResize(this.ws)); return;
    }
    if (this.loading) return;
    host.innerHTML = '<p class="cd-wait"></p>'; host.firstChild.textContent = this.t('Loading the blocks…');
    this.loading = this.load(kind).then(() => { this.loading = null; this.inject(); const b = app.codeBoard(); if (b && this.kindOf(b) !== this.kind) { app.renderCode(); return; } if (b && modeOf(b) === 'blocks') { this.read(b); app.renderCode(); } })
      .catch((e) => { console.error(e); this.loading = null; if (host.firstChild) host.firstChild.textContent = this.t('The blocks couldn’t be loaded. The first time, they need the internet; after that they work offline.'); });
  },
  /** What Blockly is told but once: its two additions, the palette's size, the menus' entries. */
  once() {
    registerContinuousToolbox(); registerFieldMultilineInput();
    // The palette: all its blocks in one list, of one width (a longer block is cut off there, as in Scratch).
    const Flyout = Blockly.registry.getClass(Blockly.registry.Type.FLYOUTS_VERTICAL_TOOLBOX, 'ContinuousFlyout');
    class Palette extends Flyout {
      scrollAnimationFraction = 0.5;
      getFlyoutScale() { return 0.72; }
      // Its width is this, whatever Blockly makes of its longest block: were it cut afterwards, Blockly would have measured
      // the place where blocks are thrown away (below) by the uncut one, far into the workspace.
      get width_() { return clamp(Math.round(($('#cd-blocks')?.offsetWidth || 700) * 0.36), 190, 290); }
      set width_(w) { /* as above */ }
      /* Where a block let go of is thrown away: over the palette, but for a little at its edge. */
      getClientRect() {
        if (this.autoClose || !this.isVisible()) return null;
        const r = this.svgGroup_?.getBoundingClientRect(), w = this.width_ - 28, far = 1e9;
        return !r ? null : this.targetWorkspace.RTL ? new Blockly.utils.Rect(-far, far, r.right - w, far) : new Blockly.utils.Rect(-far, far, -far, r.left + w);
      }
    }
    Blockly.registry.register(Blockly.registry.Type.FLYOUTS_VERTICAL_TOOLBOX, 'Palette', Palette, true);
    const menu = Blockly.ContextMenuRegistry.registry;
    for (const id of ['blockHelp', 'blockInline']) if (menu.getItem(id)) menu.unregister(id);
    Blockly.ContextMenuItems.registerCommentOptions?.();
    Blockly.Scrollbar.scrollbarThickness = 9;
    Blockly.config.snapRadius = 48; Blockly.config.connectingSnapRadius = 68;        // (as near as in Scratch)
  },
  inject() {
    const host = $('#cd-blocks');
    this.watch?.disconnect(); this.ws?.dispose(); host.innerHTML = '<div class="cd-ws"></div>';
    // Beside a wide workspace the palette stays open; in a narrow one it opens over it, and closes when a block is taken.
    this.wide = host.offsetWidth >= 600;
    const rtl = document.documentElement.dir === 'rtl' || this.lang === 'ar';
    this.ws = Blockly.inject(host.firstChild, { toolbox: { kind: 'categoryToolbox', contents: this.toolbox().contents.slice(0, 1) }, renderer: 'zelos', theme: this.theme(), media: this.base() + 'media/', sounds: false, trashcan: false, oneBasedIndex: false, comments: true, collapse: true, disable: true, rtl,
      ...(this.wide ? { plugins: { flyoutsVerticalToolbox: 'Palette', metricsManager: 'ContinuousMetrics', toolbox: 'ContinuousToolbox' } } : { plugins: { flyoutsVerticalToolbox: Blockly.VerticalFlyout, metricsManager: Blockly.MetricsManager, toolbox: Blockly.Toolbox } }),
      grid: { spacing: 28, length: 2, colour: this.dark() ? '#48484c' : '#d4d4da', snap: false }, zoom: { controls: false, wheel: true, pinch: true, startScale: 0.75, minScale: 0.3, maxScale: 2, scaleSpeed: 1.15 }, move: { scrollbars: true, drag: true, wheel: true } });
    this.ws.registerToolboxCategoryCallback('CL_VARIABLES', (ws) => this.dyn(ws, 'V')); this.ws.registerToolboxCategoryCallback('CL_FUNCTIONS', (ws) => this.dyn(ws, 'F'));
    this.ws.updateToolbox(this.toolbox());               // (whole only now: it asks for the variables and functions at once)
    this.ws.registerButtonCallback('MAKE_LIST', (b) => Blockly.Variables.createVariableButtonHandler(b.getTargetWorkspace(), null, 'List'));
    // (kept when the block is let go of, not while it is on its way; and the places to drop it are measured as they are now)
    const keep = () => { if (!this.ws) return; if (this.ws.isDragging()) { this.tm = setTimeout(keep, 120); return; } this.write(); };
    this.ws.addChangeListener((e) => { if (e.type === Blockly.Events.BLOCK_DRAG && e.isStart) this.ws.recordDragTargets(); if (e.isUiEvent || this.reading) return; clearTimeout(this.tm); this.tm = setTimeout(keep, 60); });
    this.watch = new ResizeObserver(() => {
      if (!this.ws || !host.offsetWidth) return;
      if ((host.offsetWidth >= 600) !== this.wide) { clearTimeout(this.tr); this.tr = setTimeout(() => { const c = this.app.codeBoard(); if (!host.offsetWidth || !c || modeOf(c) !== 'blocks') return; this.write(); this.inject(); this.read(c); }, 80); return; }
      Blockly.svgResize(this.ws);
    });
    this.watch.observe(host);
    // A menu that wouldn't fit where it is opened moves up, or aside.
    const w = Blockly.WidgetDiv.getDiv();
    if (w && !w.fits) new MutationObserver(() => requestAnimationFrame(() => {             // (once Blockly has put it in its place)
      const m = w.querySelector('.blocklyMenu');
      if (!m) return;
      const h = host.getBoundingClientRect(); m.style.maxHeight = Math.max(120, h.height - 16) + 'px'; w.style.height = 'auto';
      const r = m.getBoundingClientRect(), down = r.bottom - (h.bottom - 8), out = r.right - (h.right - 8);
      if (down > 0) w.style.top = parseFloat(w.style.top) - Math.min(down, r.top - h.top - 8) + 'px';
      if (out > 0) w.style.left = parseFloat(w.style.left) - Math.min(out, r.left - h.left - 8) + 'px';
    })).observe(w, { childList: true });
    if (w) w.fits = true;
    this.buttons(host);
    // its questions, in the app's own windows
    Blockly.dialog.setPrompt((m, d, cb) => { this.app.ask(m, { ok: 'Done', input: d }).then((v) => cb(typeof v === 'string' ? v : null)); });
    Blockly.dialog.setConfirm((m, cb) => { this.app.confirm(m, 'OK').then((v) => cb(!!v)); });
    Blockly.dialog.setAlert((m, cb) => { this.app.toast(m); cb?.(); });
  },
  /** In the corner of the workspace: undo, redo, and its size. */
  buttons(host) {
    const bar = document.createElement('div'); bar.className = 'cd-zoom';
    const zoom = (k) => { const m = this.ws.getMetricsManager().getViewMetrics(); this.ws.zoom(m.width / 2, m.height / 2, k); };
    for (const [title, path, go] of [['Undo', '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>', () => this.ws.undo(false)], ['Redo', '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>', () => this.ws.undo(true)], ['Zoom out', '<path d="M5 12h14"/>', () => zoom(-2)], ['Zoom in', '<path d="M12 5v14M5 12h14"/>', () => zoom(2)], ['Fit to content', '<path d="M4 9V5.5C4 4.7 4.7 4 5.5 4H9M15 4h3.5c.8 0 1.5.7 1.5 1.5V9M20 15v3.5c0 .8-.7 1.5-1.5 1.5H15M9 20H5.5C4.7 20 4 19.3 4 18.5V15"/>', () => { this.ws.zoomToFit(); if (this.ws.scale > 1) { this.ws.setScale(1); this.ws.scrollCenter(); } }]]) {
      const b = document.createElement('button'); b.className = 'ibtn'; b.title = this.t(title); b.setAttribute('aria-label', b.title); b.innerHTML = `<svg viewBox="0 0 24 24">${path}</svg>`; b.onclick = go; bar.appendChild(b);
    }
    host.appendChild(bar);
  },
  dark: () => document.documentElement.dataset.theme === 'dark',
  theme() {
    const css = getComputedStyle(document.documentElement), v = (n, d) => css.getPropertyValue(n).trim() || d, dark = this.dark();
    const hues = { start: '#e0a000', list: '#d0561f', code: '#6e6e73', net: '#0e9aa7', ard: '#0a84ff', logic: '#5b80e5', loop: '#30a14e', math: '#4c97a8', text: '#c0652a', variable: '#d9822b', procedure: '#a55bd6', time: '#c98a00', serial: '#7d6ee7', module: '#d6456a' };
    const blockStyles = Object.fromEntries(Object.entries(hues).map(([k, c]) => [k + '_blocks', { colourPrimary: c }])); blockStyles.colour_blocks = blockStyles.math_blocks; blockStyles.hat_blocks = { colourPrimary: hues.start, hat: 'cap' };
    const name = dark ? 'cl-dark' : 'cl-light';
    return Blockly.Theme.defineTheme(name, { name, base: Blockly.Themes.Zelos, blockStyles, categoryStyles: Object.fromEntries(Object.entries(hues).map(([k, c]) => [k + '_cat', { colour: c }])), fontStyle: { family: 'inherit', weight: '600', size: 12 },
      componentStyles: { workspaceBackgroundColour: dark ? '#1f1f21' : '#fbfbfd', toolboxBackgroundColour: dark ? '#2a2a2c' : '#f2f2f7', toolboxForegroundColour: v('--ink', dark ? '#fff' : '#111'), flyoutBackgroundColour: dark ? '#29292b' : '#f2f2f7', flyoutForegroundColour: v('--ink', '#888'), flyoutOpacity: 1, scrollbarColour: dark ? '#8e8e93' : '#aeaeb2', scrollbarOpacity: 0.5, insertionMarkerColour: dark ? '#fff' : '#000', insertionMarkerOpacity: 0.3 } });
  },
  paint() { const d = this.dark(); if (this.wasDark !== d) { this.wasDark = d; this.ws.setTheme(this.theme()); } },
  /** From the part into the window. */
  read(c) {
    this.of = c.id; this.saved = c.props.blocks; this.reading = true;
    // (the texts to type in had quotes once)
    try { Blockly.serialization.workspaces.load(JSON.parse(c.props.blocks.replace(/"shadow":\{"type":"text"/g, '"shadow":{"type":"ard_text"')), this.ws); } catch { this.ws.clear(); this.app.toast('These blocks can’t be read'); }
    this.ws.clearUndo();
    setTimeout(() => { this.reading = false; }, 0);
  },
  /** And back: the blocks, and the sketch they make. */
  write() {
    const c = this.app?.codeBoard();
    if (!c || c.id !== this.of || modeOf(c) !== 'blocks') return;
    let files; try { files = this.py ? PyBlocks.files() : [{ name: 'sketch.ino', text: this.sketch() }]; } catch (e) { console.error(e); return; }
    const b = JSON.stringify(Blockly.serialization.workspaces.save(this.ws));
    if (b === c.props.blocks && JSON.stringify(c.props.files) === JSON.stringify(files)) return;
    this.saved = c.props.blocks = b; c.props.files = files;
    this.app.code.marks.clear(); this.app.renderCodeState(); this.app.codeSave();
  },

  /* ---------- the blocks ---------- */
  define() {
    const B = Blockly, T = this.t, py = this.py, mega = this.kind === 'mega', esp = this.kind === 'esp32', by = (uno, pico, own = pico) => (esp ? own : py ? pico : uno), dig = py ? PyBlocks.pins() : mega ? [...range(52, (i) => i + 2), 0, 1].map((n) => [String(n), String(n)]).concat(range(16, (i) => ['A' + i, 'A' + i])) : [...range(12, (i) => i + 2), 0, 1].map((n) => [String(n), String(n)]).concat(range(6, (i) => ['A' + i, 'A' + i])), ana = esp ? ['34', '35', '36', '39', '32', '33'].map((n) => [n, n]) : py ? ['26', '27', '28'].map((n) => [n, n]) : range(mega ? 16 : 6, (i) => ['A' + i, 'A' + i]), pwm = py ? dig : mega ? [...range(12, (i) => i + 2), 44, 45, 46].map((n) => ['~' + n, String(n)]) : [3, 5, 6, 9, 10, 11].map((n) => ['~' + n, String(n)]);
    /* [type, text ({0}… its fields and inputs), what they are, more]. A field: a list of choices or a number; an input: 'Number', 'Boolean', 'Any'. */
    const PICO = esp ? { 13: '2', 2: '4', 3: '16', 9: '18', 8: '19', 6: '5', 11: '23', 10: '18', 16: '15', 0: '21', 1: '22' } : { 13: '25', 2: '14', 3: '15', 9: '15', 8: '15', 6: '22', 11: '11' }, pin = (d = '13', at = d) => (d = py ? PICO[at] || at : d) && ({ type: 'field_dropdown', options: [...dig].sort((a, b) => (b[1] === d) - (a[1] === d)) }), num = 'Number';
    const say = (o) => o.map(([a, b]) => [T(a), b]), list = { type: 'field_variable', variable: 'list', variableTypes: ['List'], defaultType: 'List' }, kinds = { type: 'field_dropdown', options: say([['whole numbers', 'long'], ['decimals', 'float'], ['texts', 'String']]) }, fill = { type: 'field_dropdown', options: say([['outline', 'draw'], ['filled', 'fill']]) };
    const defs = [
      ['ard_setup', 'When the board starts', {}, { hat: 1 }], ['ard_loop', 'Again and again', {}, { hat: 1 }],
      ['ard_every', 'every {0} ms', { MS: { type: 'field_number', value: 1000, min: 1, precision: 1 } }, { hat: 1, tip: 'Runs beside the rest, on time as long as nothing else is waiting.' }],
      ['ard_onbutton', 'when the button on pin {0} is pressed', { PIN: pin('2') }, { hat: 1, tip: 'A button from the pin to ground: the board’s own pull-up is used.' }],
      ['ard_onpin', 'when pin {0} {1} (interrupt)', { PIN: py ? pin('2') : { type: 'field_dropdown', options: (mega ? ['2', '3', '18', '19', '20', '21'] : ['2', '3']).map((n) => [n, n]) }, EDGE: { type: 'field_dropdown', options: say([['falls', 'FALLING'], ['rises', 'RISING'], ['changes', 'CHANGE']]) } }, { hat: 1, tip: 'At once, even while the rest is waiting. Keep it short.' }],
      ['ard_online', 'when a line arrives over serial', {}, { hat: 1 }], ['ard_line', 'the line that arrived', {}, { out: 'String', style: 'serial' }],
      ['ard_write', 'set pin {0} {1}', { PIN: pin(), V: { type: 'field_dropdown', options: say([['on', 'HIGH'], ['off', 'LOW']]) } }],
      ['ard_set', 'set pin {0} to {1}', { PIN: pin(), V: 'Boolean' }],
      ['ard_writen', 'set pin number {0} {1}', { N: num, V: { type: 'field_dropdown', options: say([['on', 'HIGH'], ['off', 'LOW']]) } }], ['ard_readn', 'pin number {0} is on', { N: num }, { out: 'Boolean' }], ['ard_analogn', 'analog pin number {0}', { N: num }, { out: num }],
      ['ard_mode', 'use pin {0} as {1}', { PIN: pin('2'), M: { type: 'field_dropdown', options: say([['output', 'OUTPUT'], ['input', 'INPUT'], ['input with pull-up', 'INPUT_PULLUP']]) } }],
      ['ard_pulse', 'length of a pulse on pin {0} that is {1}, in µs', { PIN: pin('2'), V: { type: 'field_dropdown', options: say([['on', 'HIGH'], ['off', 'LOW']]) } }, { out: num }],
      ['ard_shift', 'shift out {0}: data pin {1}, clock pin {2}', { V: num, D: pin('11'), C: pin('13', '10') }],
      ['ard_waitus', 'wait {0} µs', { US: num }, { style: 'time' }], ['ard_waituntil', 'wait until {0}', { C: 'Boolean' }, { style: 'time' }], ['ard_micros', 'microseconds since the start', {}, { out: num, style: 'time' }],
      ['ard_forever', 'forever {0}', { DO: 'do' }, { style: 'loop', end: 1 }], ['ard_each', 'for each {0} in the list {1} {2}', { VAR: { type: 'field_variable', variable: 'item' }, L: list, DO: 'do' }, { style: 'loop' }],
      ['ard_bits', '{0} {1} {2}', { A: num, OP: { type: 'field_dropdown', options: ['&', '|', '^', '<<', '>>'].map((x) => [x, x]) }, B: num }, { out: num, style: 'math' }], ['ard_bit', 'bit {0} of {1}', { N: num, V: num }, { out: num, style: 'math' }],
      ['ard_int', '{0} as a whole number', { V: num }, { out: num, style: 'math' }], ['ard_hex', 'hexadecimal {0}', { V: { type: 'field_input', text: 'FF' } }, { out: num, style: 'math' }],
      ['ard_minmax', '{0} of {1} and {2}', { OP: { type: 'field_dropdown', options: say([['the smaller', 'min'], ['the larger', 'max']]) }, A: num, B: num }, { out: num, style: 'math' }],
      ['ard_tonum', 'number from the text {0}', { V: 'Any' }, { out: num, style: 'text' }], ['ard_decimals', '{0} with {1} decimals', { V: num, N: { type: 'field_number', value: 2, min: 0, max: 7, precision: 1 } }, { out: 'String', style: 'text' }],
      ['ard_contains', '{0} contains {1}', { A: 'Any', B: 'Any' }, { out: 'Boolean', style: 'text' }], ['ard_chr', 'character with the code {0}', { V: num }, { out: 'String', style: 'text' }], ['ard_ord', 'code of the character {0}', { V: 'Any' }, { out: num, style: 'text' }],
      ['ard_list', 'list {0}: {1} places for {2}', { L: list, N: { type: 'field_number', value: 10, min: by(1, 0), max: 1000, precision: 1 }, K: kinds }, { style: 'list', tip: 'The places count from 0.' }], ['ard_listof', 'list {0} of {1}: {2}', { L: list, K: kinds, V: { type: 'field_input', text: '1, 2, 3' } }, { style: 'list', tip: 'The places count from 0.' }],
      ['ard_put', 'set place {0} of {1} to {2}', { I: num, L: list, V: 'Any' }, { style: 'list', tip: 'The places count from 0.' }], ['ard_get', 'place {0} of {1}', { I: num, L: list }, { out: null, style: 'list', tip: 'The places count from 0.' }], ['ard_len', 'number of places in {0}', { L: list }, { out: num, style: 'list' }],
      ['ard_baud', 'serial speed {0}', { V: { type: 'field_dropdown', options: ['9600', '19200', '38400', '57600', '115200'].map((x) => [x, x]) } }, { style: 'serial' }], ['ard_available', 'something has arrived over serial', {}, { out: 'Boolean', style: 'serial' }], ['ard_readline', 'read a line from serial', {}, { out: 'String', style: 'serial' }], ['ard_readnum', 'read a number from serial', {}, { out: num, style: 'serial' }],
      ['ard_store', by('remember {0} at address {1} (EEPROM)', 'remember {0} at place {1} (flash)'), { V: num, A: num }, { style: 'code', tip: by('It stays there without power too. A number takes 4 addresses.', 'It stays there when the board is reset.') }], ['ard_recall', by('number remembered at address {0} (EEPROM)', 'number remembered at place {0} (flash)'), { A: num }, { out: num, style: 'code' }],
      ['ard_i2cw', 'I²C: write {0} to register {1} of device {2}', { V: num, R: num, A: num }, { style: 'code' }], ['ard_i2cr', 'I²C: register {0} of device {1}', { R: num, A: num }, { out: num, style: 'code' }], ['ard_spi', 'SPI: send {0}, what comes back', { V: num }, { out: num, style: 'code', ...(py ? { tip: by('', 'Clock on pin 18, out on 19, in on 16.', 'Clock on pin 18, out on 23, in on 19.') } : {}) }],
      ['ard_code', 'code {0}', { T: { type: 'field_multilinetext', text: '' } }, { style: 'code', tip: by('Goes into the sketch as it is.', 'Goes into the program as it is.') }], ['ard_codev', 'code {0}', { T: { type: 'field_input', text: '0' } }, { out: null, style: 'code', tip: by('Goes into the sketch as it is.', 'Goes into the program as it is.') }], ['ard_codetop', 'code at the top {0}', { T: { type: 'field_multilinetext', text: '' } }, { style: 'code', tip: 'Before everything else: libraries, objects and functions of your own.' }],
      ['ard_oleddot', 'OLED: dot at {0}, {1}', { X: num, Y: num }, { style: 'module' }], ['ard_oledline', 'OLED: line from {0}, {1} to {2}, {3}', { X: num, Y: num, X2: num, Y2: num }, { style: 'module' }], ['ard_oledrect', 'OLED: rectangle at {0}, {1}, width {2}, height {3}, {4}', { X: num, Y: num, W: num, H: num, F: fill }, { style: 'module' }], ['ard_oledcircle', 'OLED: circle at {0}, {1}, radius {2}, {3}', { X: num, Y: num, R: num, F: fill }, { style: 'module' }],
      ['ard_lcdlight', 'LCD: backlight {0}', { V: { type: 'field_dropdown', options: say([['on', 'backlight'], ['off', 'noBacklight']]) } }, { style: 'module' }],
      ['ard_pixelhue', 'LED strip on pin {0}: LED {1} in rainbow colour {2} (0–255)', { PIN: pin('6'), N: num, H: num }, { style: 'module' }],
      ['ard_mpu', '{0} from the MPU-6050', { W: { type: 'field_dropdown', options: [['acceleration', 'acceleration'], ['rotation', 'gyro']].flatMap(([t, k]) => ['x', 'y', 'z'].map((x) => [T(t) + ' ' + x.toUpperCase(), k + '.' + x])) } }, { out: num, style: 'module' }],
      ['ard_text', '{0}', { TEXT: { type: 'field_input', text: '' } }, { out: 'String', style: 'text' }],
      ['ard_toggle', 'switch pin {0} over', { PIN: pin() }],
      ['ard_pwm', 'set pin {0} to {1} of 255', { PIN: py ? pin('9') : { type: 'field_dropdown', options: pwm }, V: num }],
      ['ard_read', 'pin {0} is on', { PIN: pin('2') }, { out: 'Boolean' }],
      ['ard_button', 'button on pin {0} is pressed', { PIN: pin('2') }, { out: 'Boolean', tip: 'A button from the pin to ground: the board’s own pull-up is used.' }],
      ['ard_analog', 'analog pin {0}', { PIN: { type: 'field_dropdown', options: ana } }, { out: num, tip: by('From 0 (0 V) to 1023 (5 V).', 'From 0 (0 V) to 65535 (3.3 V).') }],
      ['ard_wait', 'wait {0} seconds', { S: num }, { style: 'time' }], ['ard_waitms', 'wait {0} ms', { MS: num }, { style: 'time' }],
      ['ard_millis', 'milliseconds since the start', {}, { out: num, style: 'time' }],
      ['ard_tone', 'play {0} Hz on pin {1}', { F: num, PIN: pin('8') }], ['ard_tonefor', 'play {0} Hz on pin {1} for {2} ms', { F: num, PIN: pin('8'), MS: num }], ['ard_notone', 'stop the sound on pin {0}', { PIN: pin('8') }],
      ['ard_print', 'send {0} to the serial monitor', { V: 'Any' }, { style: 'serial' }], ['ard_printmore', 'send {0}, staying on the line', { V: 'Any' }, { style: 'serial' }],
      ['ard_map', 'map {0} from {1} – {2} to {3} – {4}', { V: num, A: num, B: num, C: num, D: num }, { out: num, style: 'math' }],
      ['ard_servo', 'turn the servo on pin {0} to {1}°', { PIN: pin('9'), V: num }, { style: 'module' }],
      ['ard_distance', 'distance in cm (trigger {0}, echo {1})', { TRIG: pin('2'), ECHO: pin('3') }, { out: num, style: 'module', ...(py ? { tip: 'The sensor’s echo gives 5 V: put a divider between it and the board.' } : {}) }],
      ['ard_dht', '{0} from the DHT{1} on pin {2}', { WHAT: { type: 'field_dropdown', options: say([['temperature', 'Temperature'], ['humidity', 'Humidity']]) }, KIND: { type: 'field_dropdown', options: [['22', '22'], ['11', '11']] }, PIN: pin('2', '16') }, { out: num, style: 'module' }],
      ['ard_lcd', 'LCD: write {0} in column {1}, row {2}', { V: 'Any', X: { type: 'field_number', value: 0, min: 0, max: 15, precision: 1 }, Y: { type: 'field_number', value: 0, min: 0, max: 1, precision: 1 } }, { style: 'module', tip: mega ? 'The character LCD with I²C wiring, on SDA and SCL.' : by('The character LCD with I²C wiring: SDA to A4, SCL to A5.', 'The character LCD with I²C wiring: SDA to pin 0, SCL to pin 1, or as “I²C on” says.', 'The character LCD with I²C wiring: SDA to pin 21, SCL to pin 22, or as “I²C on” says.') }], ['ard_lcdclear', 'LCD: clear', {}, { style: 'module' }],
      ['ard_oled', 'OLED: write {0} in line {1}, size {2}', { V: 'Any', Y: { type: 'field_number', value: 0, min: 0, max: 7, precision: 1 }, S: { type: 'field_dropdown', options: [['1', '1'], ['2', '2'], ['3', '3']] } }, { style: 'module', tip: mega ? 'The OLED screen, on SDA and SCL. What is written shows with “OLED: show”.' : by('The OLED screen: SDA to A4, SCL to A5. What is written shows with “OLED: show”.', 'The OLED screen: SDA to pin 0, SCL to pin 1, or as “I²C on” says. What is written shows with “OLED: show”.', 'The OLED screen: SDA to pin 21, SCL to pin 22, or as “I²C on” says. What is written shows with “OLED: show”.') }], ['ard_oledclear', 'OLED: clear', {}, { style: 'module' }], ['ard_oledshow', 'OLED: show', {}, { style: 'module' }],
      ['ard_pixel', 'LED strip on pin {0}: LED {1} red {2} green {3} blue {4}', { PIN: pin('6'), N: num, R: num, G: num, B: num }, { style: 'module', tip: 'The LEDs count from 0, the colours from 0 to 255. They change with “LED strip: show”.' }], ['ard_pixelclear', 'LED strip on pin {0}: all off', { PIN: pin('6') }, { style: 'module' }], ['ard_pixelshow', 'LED strip on pin {0}: show', { PIN: pin('6') }, { style: 'module' }],
      // more serial ports: the Mega's three, the ESP32's one
      ...(mega || esp ? [['ard_sendon', 'send {0} over serial port {1}', { V: 'Any', P: { type: 'field_dropdown', options: (mega ? ['1', '2', '3'] : ['2']).map((n) => [n, n]) } }, { style: 'serial', tip: mega ? 'Port 1: TX 18, RX 19. Port 2: TX 16, RX 17. Port 3: TX 14, RX 15. At 9600.' : 'TX is pin 17, RX is pin 16. At 9600.' }], ['ard_onlineon', 'when a line arrives over serial port {0}', { P: { type: 'field_dropdown', options: (mega ? ['1', '2', '3'] : ['2']).map((n) => [n, n]) } }, { hat: 1, tip: mega ? 'Port 1: TX 18, RX 19. Port 2: TX 16, RX 17. Port 3: TX 14, RX 15. At 9600.' : 'TX is pin 17, RX is pin 16. At 9600.' }]] : []),
      // the ESP32's own
      ...(esp ? [['ard_dac', 'analog output on pin {0}: {1} of 255', { PIN: { type: 'field_dropdown', options: [['25', '25'], ['26', '26']] }, V: num }, { tip: 'A steady voltage, from 0 to 3.3 V.' }],
        ['ard_wifi', 'connect to the Wi-Fi {0}, password {1}', { N: { type: 'field_input', text: 'CircuitLab' }, P: { type: 'field_input', text: 'circuitlab' } }, { style: 'net', tip: 'Waits until it is connected. The network is in the app; its name is set in the board’s parameters.' }], ['ard_wifiok', 'Wi-Fi is connected', {}, { out: 'Boolean', style: 'net' }], ['ard_ip', 'address on the network', {}, { out: 'String', style: 'net' }],
        ['ard_web', 'answer of the web address {0}', { U: 'Any' }, { out: 'String', style: 'net', tip: 'Only sites that let web pages read them answer.' }], ['ard_json', '{0} from the JSON {1}', { K: { type: 'field_input', text: 'current.temperature_2m' }, V: 'Any' }, { out: null, style: 'net', tip: 'Names with dots between them lead inwards.' }],
        ['ard_settime', 'set the clock from the internet, UTC {0} hours', { H: { type: 'field_number', value: 1, min: -12, max: 14, precision: 0.25 } }, { style: 'net' }], ['ard_clock', 'clock: {0}', { W: { type: 'field_dropdown', options: say([['hour', '3'], ['minute', '4'], ['second', '5'], ['day', '2'], ['month', '1'], ['year', '0']]) } }, { out: num, style: 'net' }],
        ['ard_onweb', 'when someone opens the page {0}', { P: { type: 'field_input', text: '/' } }, { hat: 1, tip: 'A web server on port 80. See it with Web page in the board’s parameters.' }], ['ard_reply', 'answer with the page {0}', { V: 'Any' }, { style: 'net' }],
        ['ard_nowsend', 'ESP-NOW: send {0} to everyone', { V: 'Any' }, { style: 'net' }], ['ard_onnow', 'when an ESP-NOW message arrives', {}, { hat: 1 }], ['ard_nowmsg', 'the message that arrived', {}, { out: 'String', style: 'net' }]] : []),
      // MicroPython's own
      ...(py ? [['ard_add', 'add {0} to the end of {1}', { V: 'Any', L: list }, { style: 'list' }], ['ard_drop', 'remove place {0} of {1}', { I: num, L: list }, { style: 'list', tip: 'The places count from 0.' }], ...(esp ? [] : [['ard_temp', 'temperature of the board’s chip, in °C', {}, { out: num }]]), ['ard_i2cpins', 'I²C on pins SDA {0}, SCL {1}', { SDA: pin('0', '0'), SCL: pin('1', '1') }, { style: 'module', tip: 'For every I²C module of the program.' }]] : []),
    ];
    for (const [type] of defs) delete B.Blocks[type];
    B.defineBlocksWithJsonArray(defs.map(([type, text, parts, o = {}]) => ({
      type, message0: T(text).replace(/\{(\d)\}/g, (_, n) => '%' + (+n + 1)), args0: Object.entries(parts).map(([name, p]) => (p === 'do' ? { type: 'input_statement', name } : typeof p === 'string' ? { type: 'input_value', name, ...(p === 'Any' ? {} : { check: p }) } : { name, ...p })),
      inputsInline: true, tooltip: o.tip ? T(o.tip) : '', style: o.hat ? 'hat_blocks' : (o.style || 'ard') + '_blocks',
      ...('out' in o ? { output: o.out } : o.hat ? { nextStatement: null } : { previousStatement: null, ...(o.end ? {} : { nextStatement: null }) }),
    })));
    if (py) PyBlocks.generator(); else this.generator();
  },
  toolbox() {
    const T = this.t, py = this.py, esp = this.kind === 'esp32', mega = this.kind === 'mega', n = (v) => ({ shadow: { type: 'math_number', fields: { NUM: v } } }), s = (v) => ({ shadow: { type: 'ard_text', fields: { TEXT: v } } }), b = (type, inputs, fields) => ({ kind: 'block', type, ...(inputs ? { inputs } : {}), ...(fields ? { fields } : {}) }), yes = { shadow: { type: 'logic_boolean', fields: { BOOL: 'TRUE' } } }, cat = (name, style, contents) => ({ kind: 'category', name: T(name), categorystyle: style + '_cat', contents });
    const v = (name, style, custom) => ({ kind: 'category', name: T(name), categorystyle: style + '_cat', custom });
    this.dyn = (ws, kind) => (kind === 'V' ? Blockly.Variables : Blockly.Procedures).flyoutCategory(ws, false);
    return { kind: 'categoryToolbox', contents: [
      cat('Start', 'start', [b('ard_setup'), b('ard_loop'), b('ard_every'), b('ard_onbutton'), b('ard_onpin'), b('ard_online'), ...(mega || esp ? [b('ard_onlineon')] : []), ...(esp ? [b('ard_onweb'), b('ard_onnow')] : [])]),
      cat('Pins', 'ard', [b('ard_write'), b('ard_set', { V: yes }), b('ard_toggle'), b('ard_pwm', { V: n(128) }), b('ard_read'), b('ard_button'), b('ard_analog'), b('ard_mode'), b('ard_writen', { N: n(esp ? 2 : py ? 25 : 13) }), b('ard_readn', { N: n(esp ? 4 : py ? 14 : 2) }), b('ard_analogn', { N: n(esp ? 34 : py ? 26 : 0) }), ...(esp ? [b('ard_dac', { V: n(128) })] : py ? [b('ard_temp')] : []), b('ard_pulse'), b('ard_shift', { V: n(255) })]),
      cat('Time', 'time', [b('ard_wait', { S: n(1) }), b('ard_waitms', { MS: n(100) }), b('ard_waitus', { US: n(10) }), b('ard_waituntil'), b('ard_millis'), b('ard_micros')]),
      cat('Logic', 'logic', [b('controls_if'), { ...b('controls_if'), extraState: { hasElse: true } }, { ...b('controls_if'), extraState: { elseIfCount: 1, hasElse: true } }, b('logic_compare', { A: n(1), B: n(1) }), b('logic_operation'), b('logic_negate'), b('logic_boolean'), b('logic_ternary')]),
      cat('Loops', 'loop', [b('controls_repeat_ext', { TIMES: n(10) }), b('ard_forever'), b('controls_whileUntil'), b('controls_for', { FROM: n(1), TO: n(10), BY: n(1) }), b('ard_each'), b('controls_flow_statements')]),
      cat('Numbers', 'math', [b('math_number'), b('math_arithmetic', { A: n(1), B: n(1) }), b('ard_map', { V: n(py ? 32768 : 512), A: n(0), B: n(py ? 65535 : 1023), C: n(0), D: n(180) }), b('math_constrain', { VALUE: n(50), LOW: n(0), HIGH: n(100) }), b('math_random_int', { FROM: n(1), TO: n(6) }), b('math_random_float'), b('math_modulo', { DIVIDEND: n(64), DIVISOR: n(10) }), b('ard_minmax', { A: n(1), B: n(2) }), b('math_round', { NUM: n(3.1) }), b('ard_int', { V: n(3.7) }), b('math_single', { NUM: n(9) }), b('math_trig', { NUM: n(45) }), b('math_constant'), b('math_number_property', { NUMBER_TO_CHECK: n(0) }), b('ard_bits', { A: n(5), B: n(3) }), b('ard_bit', { N: n(0), V: n(5) }), b('ard_hex')]),
      cat('Text', 'text', [b('text'), b('text_join'), b('text_append', { TEXT: s('') }), b('text_length', { VALUE: s('abc') }), b('text_isEmpty', { VALUE: s('') }), b('ard_contains', { A: s('hello'), B: s('ell') }), b('text_indexOf', { VALUE: s('hello'), FIND: s('l') }), b('text_charAt', { VALUE: s('hello'), AT: n(0) }), b('text_getSubstring', { STRING: s('hello'), AT1: n(0), AT2: n(2) }), b('text_changeCase', { TEXT: s('abc') }), b('text_trim', { TEXT: s(' abc ') }), b('text_replace', { FROM: s('l'), TO: s('L'), TEXT: s('hello') }), b('ard_tonum', { V: s('12.5') }), b('ard_decimals', { V: n(3.14159) }), b('ard_chr', { V: n(65) }), b('ard_ord', { V: s('A') })]),
      v('Variables', 'variable', 'CL_VARIABLES'),
      cat('Lists', 'list', [{ kind: 'button', text: T('Make a list…'), callbackKey: 'MAKE_LIST' }, b('ard_listof'), b('ard_list'), b('ard_put', { I: n(0), V: n(5) }), b('ard_get', { I: n(0) }), b('ard_len'), ...(py ? [b('ard_add', { V: n(5) }), b('ard_drop', { I: n(0) })] : [])]),
      v('Functions', 'procedure', 'CL_FUNCTIONS'),
      cat('Serial', 'serial', [b('ard_print', { V: s('Hello') }), b('ard_printmore', { V: s('Hello ') }), b('ard_available'), b('ard_readline'), b('ard_readnum'), b('ard_line'), ...(mega || esp ? [b('ard_sendon', { V: s('Hello') })] : []), ...(py ? [] : [b('ard_baud')])]),
      ...(esp ? [cat('Network', 'net', [b('ard_wifi'), b('ard_wifiok'), b('ard_ip'), b('ard_web', { U: s('https://api.open-meteo.com/v1/forecast?latitude=51.48&longitude=0&current=temperature_2m') }), b('ard_json'), b('ard_settime'), b('ard_clock'), b('ard_reply', { V: s('<h1>Hello</h1>') }), b('ard_nowsend', { V: s('Hello') }), b('ard_nowmsg')])] : []),
      cat('Sound', 'ard', [b('ard_tonefor', { F: n(440), MS: n(200) }), b('ard_tone', { F: n(440) }), b('ard_notone')]),
      cat('Modules', 'module', [b('ard_servo', { V: n(90) }), b('ard_distance'), b('ard_dht'), ...(py ? [b('ard_i2cpins')] : []), b('ard_mpu'), b('ard_lcd', { V: s('Hello') }), b('ard_lcdclear'), b('ard_lcdlight'), b('ard_oled', { V: s('Hello') }), b('ard_oleddot', { X: n(64), Y: n(32) }), b('ard_oledline', { X: n(0), Y: n(0), X2: n(127), Y2: n(63) }), b('ard_oledrect', { X: n(10), Y: n(10), W: n(40), H: n(20) }), b('ard_oledcircle', { X: n(64), Y: n(32), R: n(15) }), b('ard_oledshow'), b('ard_oledclear'), b('ard_pixel', { N: n(0), R: n(80), G: n(0), B: n(0) }), b('ard_pixelhue', { N: n(0), H: n(0) }), b('ard_pixelshow'), b('ard_pixelclear')]),
      cat('Advanced', 'code', [b('ard_code'), b('ard_codev'), b('ard_codetop'), b('ard_store', { V: n(1), A: n(0) }), b('ard_recall', { A: n(0) }), b('ard_i2cw', { V: n(0), R: n(0), A: n(104) }), b('ard_i2cr', { R: n(0), A: n(104) }), b('ard_spi', { V: n(0) })]),
    ] };
  },

  /* ---------- their sketch ---------- */
  generator() {
    const G = this.gen = new Blockly.Generator('Arduino'), F = G.forBlock, V = Blockly.Names.NameType.VARIABLE, P = Blockly.Names.NameType.PROCEDURE;
    // how tightly what stands in an expression binds: 0 tightest
    const O = this.O = { ATOM: 0, UNARY: 3, MUL: 5, ADD: 6, REL: 8, EQ: 9, AND: 13, OR: 14, COND: 15, NONE: 99 };
    G.INDENT = '  ';
    G.addReservedWords('setup,loop,if,else,for,switch,case,while,do,break,continue,return,goto,HIGH,LOW,INPUT,OUTPUT,INPUT_PULLUP,true,false,integer,constants,floating,point,void,boolean,bool,char,unsigned,byte,int,word,long,float,double,string,String,array,static,volatile,const,sizeof,pinMode,digitalWrite,digitalRead,analogRead,analogWrite,tone,noTone,delay,millis,micros,min,max,abs,constrain,map,pow,sqrt,sin,cos,tan,random,round,Serial,Wire,SPI,EEPROM,mpu,pressed,arrived,recall,motion,letter,part,inCase,trimmed,replaced,isPrime,readRegister,Servo,DHT,lcd,oled,distance,strip,class,public,private,new,delete,this,register,signed,struct,union,enum,typedef,auto,short,template,operator,A0,A1,A2,A3,A4,A5,A6,A7,A8,A9,A10,A11,A12,A13,A14,A15,Serial1,Serial2,Serial3');
    G.init = (ws) => { if (!G.nameDB_) { G.nameDB_ = new Blockly.Names(G.RESERVED_WORDS_); const safe = G.nameDB_.safeName.bind(G.nameDB_); G.nameDB_.safeName = (s) => safe(String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w ]+/g, '_').replace(/^_+$/, 'name')); } G.nameDB_.reset(); G.nameDB_.setVariableMap(ws.getVariableMap()); G.nameDB_.populateVariables(ws); G.nameDB_.populateProcedures(ws); };
    G.scrub_ = (b, code, only) => { const next = b.nextConnection?.targetBlock(), note = b.previousConnection && b.getCommentText?.(); if (note) code = note.trim().split('\n').map((l) => '// ' + l + '\n').join('') + code; return code + (next && !only ? G.blockToCode(next) : ''); };
    G.scrubNakedValue = (l) => l + ';\n'; G.finish = (c) => c;
    const val = (b, n, o = O.NONE, d = '0') => (b.getInput(n) && G.valueToCode(b, n, o)) || d, body = (b, n) => G.statementToCode(b, n), name = (id) => G.nameDB_.getName(id, V), f = (b, n) => b.getFieldValue(n);
    const args = (b) => { const a = []; for (let i = 0; b.getInput('ARG' + i); i++) a.push(val(b, 'ARG' + i)); return a.join(', '); };
    const need = (kind, key, line) => { this.need[kind].set(key, line); }, mode = (p, m) => { if (this.need.pins.get(p) !== 'OUTPUT') this.need.pins.set(p, m); }, quote = (s) => '"' + String(s).replace(/[\\"]/g, '\\$&').replace(/\n/g, '\\n') + '"';
    /* A value as an Arduino String, to ask something of. */
    const str = (b, n) => { const q = b.getInputTargetBlock(n), c = val(b, n, O.NONE, '""'); return q && this.typeOf(q) === 'String' && /^\w+$/.test(c) ? c : `String(${c})`; };
    const help = (key, code) => need('function', key, code), baud = () => { if (!this.need.setup.has('serial')) need('setup', 'serial', 'Serial.begin(9600);'); }, wire = () => { need('include', 'wire', '#include <Wire.h>'); need('setup', 'wire', 'Wire.begin();'); };
    const listName = (b) => { const id = f(b, 'L'); this.lists.has(id) || this.lists.set(id, { kind: 'long', n: 10 }); return name(id); }, size = (l) => `(int)(sizeof(${l}) / sizeof(${l}[0]))`;
    const st = {
      ard_set: (b) => { mode(f(b, 'PIN'), 'OUTPUT'); return `digitalWrite(${f(b, 'PIN')}, ${val(b, 'V', O.NONE, 'LOW')});`; }, ard_writen: (b) => { const n = val(b, 'N'); return `pinMode(${n}, OUTPUT);\ndigitalWrite(${n}, ${f(b, 'V')});`; }, ard_mode: (b) => { this.need.pins.set(f(b, 'PIN'), f(b, 'M')); return ''; },
      ard_shift: (b) => { mode(f(b, 'D'), 'OUTPUT'); mode(f(b, 'C'), 'OUTPUT'); return `shiftOut(${f(b, 'D')}, ${f(b, 'C')}, MSBFIRST, ${val(b, 'V')});`; },
      ard_waitus: (b) => `delayMicroseconds(${val(b, 'US')});`, ard_waituntil: (b) => `while (!(${val(b, 'C', O.NONE, 'true')})) {\n}`,
      ard_forever: (b) => `while (true) {\n${body(b, 'DO')}}`, ard_each: (b) => { const i = G.nameDB_.getDistinctName('i', V), l = listName(b); return `for (int ${i} = 0; ${i} < ${size(l)}; ${i}++) {\n  ${name(f(b, 'VAR'))} = ${l}[${i}];\n${body(b, 'DO')}}`; },
      ard_list: () => '', ard_listof: () => '', ard_put: (b) => `${listName(b)}[${val(b, 'I')}] = ${val(b, 'V')};`,
      ard_baud: (b) => { need('setup', 'serial', `Serial.begin(${f(b, 'V')});`); return ''; },
      ard_store: (b) => { need('include', 'eeprom', '#include <EEPROM.h>'); return `EEPROM.put(${val(b, 'A')}, (float)${val(b, 'V', O.UNARY)});`; },
      ard_i2cw: (b) => { wire(); return `Wire.beginTransmission(${val(b, 'A')});\nWire.write((byte)${val(b, 'R', O.UNARY)});\nWire.write((byte)${val(b, 'V', O.UNARY)});\nWire.endTransmission();`; },
      ard_code: (b) => { const t = f(b, 'T').trim(); return !t || /[;{}]$/.test(t) || /\n|^#|^\/\//.test(t) ? t : t + ';'; }, ard_codetop: (b) => { need('top', b.id, f(b, 'T').trim()); return ''; },
      ard_oleddot: (b) => { this.oled(need); return `oled.drawPixel(${val(b, 'X')}, ${val(b, 'Y')}, SSD1306_WHITE);`; }, ard_oledline: (b) => { this.oled(need); return `oled.drawLine(${['X', 'Y', 'X2', 'Y2'].map((k) => val(b, k)).join(', ')}, SSD1306_WHITE);`; },
      ard_oledrect: (b) => { this.oled(need); return `oled.${f(b, 'F')}Rect(${['X', 'Y', 'W', 'H'].map((k) => val(b, k)).join(', ')}, SSD1306_WHITE);`; }, ard_oledcircle: (b) => { this.oled(need); return `oled.${f(b, 'F')}Circle(${['X', 'Y', 'R'].map((k) => val(b, k)).join(', ')}, SSD1306_WHITE);`; },
      ard_lcdlight: (b) => { this.lcd(need); return `lcd.${f(b, 'V')}();`; }, ard_pixelhue: (b) => { const s = this.strip(need, f(b, 'PIN')); return `${s}.setPixelColor(${val(b, 'N')}, ${s}.ColorHSV(${val(b, 'H', O.MUL)} * 256L, 255, 80));`; },
      text_append: (b) => `${name(f(b, 'VAR'))} += ${val(b, 'TEXT', O.NONE, '""')};`,
      ard_write: (b) => { mode(f(b, 'PIN'), 'OUTPUT'); return `digitalWrite(${f(b, 'PIN')}, ${f(b, 'V')});`; },
      ard_toggle: (b) => { const p = f(b, 'PIN'); mode(p, 'OUTPUT'); return `digitalWrite(${p}, !digitalRead(${p}));`; },
      ard_pwm: (b) => { mode(f(b, 'PIN'), 'OUTPUT'); return `analogWrite(${f(b, 'PIN')}, constrain(${val(b, 'V')}, 0, 255));`; },
      ard_wait: (b) => { const v = val(b, 'S'); return /^\d*\.?\d+$/.test(v) ? `delay(${Math.round(v * 1000)});` : `delay((${v}) * 1000L);`; }, ard_waitms: (b) => `delay(${val(b, 'MS')});`,
      ard_tone: (b) => `tone(${f(b, 'PIN')}, ${val(b, 'F', O.NONE, '440')});`, ard_notone: (b) => `noTone(${f(b, 'PIN')});`,
      ard_tonefor: (b) => { const m = val(b, 'MS', O.NONE, '200'); return `tone(${f(b, 'PIN')}, ${val(b, 'F', O.NONE, '440')}, ${m});\ndelay(${m});`; },
      ard_print: (b) => { baud(); return `Serial.println(${val(b, 'V', O.NONE, '""')});`; }, ard_printmore: (b) => { baud(); return `Serial.print(${val(b, 'V', O.NONE, '""')});`; },
      ard_sendon: (b) => { const k = f(b, 'P'); need('setup', 'serial' + k, `Serial${k}.begin(9600);`); return `Serial${k}.println(${val(b, 'V', O.NONE, '""')});`; },
      ard_servo: (b) => { const p = f(b, 'PIN'); need('include', 'Servo', '#include <Servo.h>'); need('object', 'servo' + p, `Servo servo${p};`); need('setup', 'servo' + p, `servo${p}.attach(${p});`); return `servo${p}.write(${val(b, 'V', O.NONE, '90')});`; },
      ard_lcd: (b) => { this.lcd(need); return `lcd.setCursor(${f(b, 'X')}, ${f(b, 'Y')});\nlcd.print(${val(b, 'V', O.NONE, '""')});`; }, ard_lcdclear: () => { this.lcd(need); return 'lcd.clear();'; },
      ard_oled: (b) => { this.oled(need); return `oled.setTextSize(${f(b, 'S')});\noled.setCursor(0, ${f(b, 'Y') * 8});\noled.print(${val(b, 'V', O.NONE, '""')});`; }, ard_oledclear: () => { this.oled(need); return 'oled.clearDisplay();'; }, ard_oledshow: () => { this.oled(need); return 'oled.display();'; },
      ard_pixel: (b) => { const s = this.strip(need, f(b, 'PIN')); return `${s}.setPixelColor(${val(b, 'N')}, ${val(b, 'R')}, ${val(b, 'G')}, ${val(b, 'B')});`; }, ard_pixelclear: (b) => { const s = this.strip(need, f(b, 'PIN')); return `${s}.clear();\n${s}.show();`; }, ard_pixelshow: (b) => `${this.strip(need, f(b, 'PIN'))}.show();`,
      controls_repeat_ext: (b) => { const i = G.nameDB_.getDistinctName('i', V); return `for (int ${i} = 0; ${i} < ${val(b, 'TIMES', O.REL)}; ${i}++) {\n${body(b, 'DO')}}`; },
      controls_whileUntil: (b) => `while (${f(b, 'MODE') === 'UNTIL' ? `!(${val(b, 'BOOL', O.NONE, 'false')})` : val(b, 'BOOL', O.NONE, 'false')}) {\n${body(b, 'DO')}}`,
      controls_for: (b) => { const v = name(f(b, 'VAR')), a = val(b, 'FROM', O.ADD), z = val(b, 'TO', O.REL), s = val(b, 'BY', O.ADD, '1'), n = (x) => /^\(?-?[\d.]+\)?$/.test(x), num = (x) => +x.replace(/[()]/g, ''); if (n(a) && n(z) && n(s)) { const up = num(a) <= num(z), k = Math.abs(num(s)) || 1; return `for (${v} = ${a}; ${v} ${up ? '<=' : '>='} ${z}; ${v} ${up ? '+' : '-'}= ${k}) {\n${body(b, 'DO')}}`; } return `for (${v} = ${a}; ${a} <= ${z} ? ${v} <= ${z} : ${v} >= ${z}; ${v} += ${a} <= ${z} ? ${s} : -(${s})) {\n${body(b, 'DO')}}`; },
      controls_flow_statements: (b) => (f(b, 'FLOW') === 'BREAK' ? 'break;' : 'continue;'),
      controls_if: (b) => { let s = '', n = 0; do { s += `${n ? ' else ' : ''}if (${val(b, 'IF' + n, O.NONE, 'false')}) {\n${body(b, 'DO' + n)}}`; n++; } while (b.getInput('IF' + n)); if (b.getInput('ELSE')) s += ` else {\n${body(b, 'ELSE')}}`; return s; },
      variables_set: (b) => `${name(f(b, 'VAR'))} = ${val(b, 'VALUE')};`, math_change: (b) => `${name(f(b, 'VAR'))} += ${val(b, 'DELTA')};`,
      procedures_callnoreturn: (b) => `${G.nameDB_.getName(f(b, 'NAME'), P)}(${args(b)});`,
      procedures_ifreturn: (b) => `if (${val(b, 'CONDITION', O.NONE, 'false')}) return${b.hasReturnValue_ ? ' ' + val(b, 'VALUE') : ''};`,
    };
    for (const [k, fn] of Object.entries(st)) F[k] = (b) => { const c = fn(b); return c ? c + '\n' : ''; };
    const bin = { ADD: ['+', O.ADD], MINUS: ['-', O.ADD], MULTIPLY: ['*', O.MUL] };
    Object.assign(F, {
      ard_setup: () => '', ard_loop: () => '', ard_every: () => '', ard_onbutton: () => '', ard_onpin: () => '', ard_online: () => '', ard_onlineon: () => '',
      ard_readn: (b) => [`digitalRead(${val(b, 'N')}) == HIGH`, O.EQ], ard_analogn: (b) => [`analogRead(${val(b, 'N')})`, O.ATOM], ard_micros: () => ['micros()', O.ATOM], ard_pulse: (b) => { mode(f(b, 'PIN'), 'INPUT'); return [`pulseIn(${f(b, 'PIN')}, ${f(b, 'V')})`, O.ATOM]; },
      ard_bits: (b) => { const op = f(b, 'OP'); return [`(${val(b, 'A', O.UNARY)} ${op} ${val(b, 'B', O.UNARY)})`.replace(/^\(/, op === '<<' ? '((long)' : '('), O.ATOM]; }, ard_bit: (b) => [`bitRead(${val(b, 'V')}, ${val(b, 'N')})`, O.ATOM], ard_int: (b) => [`(long)${val(b, 'V', O.UNARY)}`, O.UNARY], ard_hex: (b) => [`0x${f(b, 'V').replace(/^0x/i, '').replace(/[^\da-f]/gi, '').slice(0, 8) || '0'}`, O.ATOM], ard_minmax: (b) => [`${f(b, 'OP')}(${val(b, 'A')}, ${val(b, 'B')})`, O.ATOM],
      ard_tonum: (b) => [`${str(b, 'V')}.toFloat()`, O.ATOM], ard_decimals: (b) => [`String((float)${val(b, 'V', O.UNARY)}, ${f(b, 'N')})`, O.ATOM], ard_contains: (b) => [`${str(b, 'A')}.indexOf(${str(b, 'B')}) >= 0`, O.REL], ard_chr: (b) => [`String((char)${val(b, 'V', O.UNARY)})`, O.ATOM], ard_ord: (b) => [`(int)${str(b, 'V')}.charAt(0)`, O.UNARY],
      ard_get: (b) => [`${listName(b)}[${val(b, 'I')}]`, O.ATOM], ard_len: (b) => [size(listName(b)), O.UNARY],
      ard_available: () => { baud(); return ['Serial.available() > 0', O.REL]; }, ard_readline: () => { baud(); return ["Serial.readStringUntil('\\n')", O.ATOM]; }, ard_readnum: () => { baud(); return ['Serial.parseFloat()', O.ATOM]; }, ard_line: () => { need('object', 'arrived', 'String arrived;'); return ['arrived', O.ATOM]; },
      ard_recall: (b) => { need('include', 'eeprom', '#include <EEPROM.h>'); help('recall', '// A number kept in the EEPROM.\nfloat recall(int address) {\n  float v;\n  EEPROM.get(address, v);\n  return isnan(v) ? 0 : v;\n}'); return [`recall(${val(b, 'A')})`, O.ATOM]; },
      ard_i2cr: (b) => { wire(); help('readRegister', '// One register of an I2C device.\nint readRegister(byte device, byte reg) {\n  Wire.beginTransmission(device);\n  Wire.write(reg);\n  Wire.endTransmission(false);\n  Wire.requestFrom(device, (byte)1);\n  return Wire.read();\n}'); return [`readRegister(${val(b, 'A')}, ${val(b, 'R')})`, O.ATOM]; },
      ard_spi: (b) => { need('include', 'spi', '#include <SPI.h>'); need('setup', 'spi', 'SPI.begin();'); return [`SPI.transfer(${val(b, 'V')})`, O.ATOM]; }, ard_codev: (b) => [`(${f(b, 'T').trim() || '0'})`, O.ATOM],
      ard_mpu: (b) => { need('include', 'mpu', '#include <Adafruit_MPU6050.h>\n#include <Adafruit_Sensor.h>\n#include <Wire.h>'); need('object', 'mpu', 'Adafruit_MPU6050 mpu;'); need('setup', 'mpu', 'mpu.begin();'); help('motion', '// What the MPU-6050 measures now.\nsensors_event_t motion(bool rotation) {\n  sensors_event_t a, g, t;\n  mpu.getEvent(&a, &g, &t);\n  return rotation ? g : a;\n}'); const w = f(b, 'W'); return [`motion(${w.startsWith('gyro')}).${w}`, O.ATOM]; },
      logic_ternary: (b) => [`${val(b, 'IF', O.OR, 'false')} ? ${val(b, 'THEN', O.COND)} : ${val(b, 'ELSE', O.COND)}`, O.COND],
      math_random_float: () => ['(random(10000) / 10000.0)', O.ATOM], math_constant: (b) => [{ PI: 'PI', E: 'EULER', GOLDEN_RATIO: '1.618034', SQRT2: 'sqrt(2)', SQRT1_2: 'sqrt(0.5)', INFINITY: 'INFINITY' }[f(b, 'CONSTANT')], O.ATOM],
      math_trig: (b) => { const op = f(b, 'OP'), v = val(b, 'NUM', O.MUL), a = { ASIN: 'asin', ACOS: 'acos', ATAN: 'atan' }[op]; return a ? [`${a}(${val(b, 'NUM')}) * 180 / PI`, O.MUL] : [`${op.toLowerCase()}(${v} * PI / 180)`, O.ATOM]; },
      math_number_property: (b) => { const p = f(b, 'PROPERTY'), v = val(b, 'NUMBER_TO_CHECK', O.UNARY); if (p === 'PRIME') { help('isPrime', 'bool isPrime(long n) {\n  if (n < 2) return false;\n  for (long d = 2; d * d <= n; d++) if (n % d == 0) return false;\n  return true;\n}'); return [`isPrime(${v})`, O.ATOM]; } if (p === 'WHOLE') return [`${v} == (long)${v}`, O.EQ]; if (p === 'POSITIVE') return [`${v} > 0`, O.REL]; if (p === 'NEGATIVE') return [`${v} < 0`, O.REL]; return [`(long)${v} % ${p === 'DIVISIBLE_BY' ? `(long)${val(b, 'DIVISOR', O.UNARY, '1')}` : 2} ${p === 'ODD' ? '!=' : '=='} 0`, O.EQ]; },
      text_length: (b) => [`${str(b, 'VALUE')}.length()`, O.ATOM], text_isEmpty: (b) => [`${str(b, 'VALUE')}.length() == 0`, O.EQ], text_indexOf: (b) => [`${str(b, 'VALUE')}.${f(b, 'END') === 'FIRST' ? 'indexOf' : 'lastIndexOf'}(${str(b, 'FIND')})`, O.ATOM],
      text_charAt: (b) => { const w = f(b, 'WHERE'), at = val(b, 'AT', O.ADD); help('letter', '// One character of a text; counted from its end when from is negative.\nString letter(String s, long from) {\n  if (from < 0) from += s.length();\n  return s.substring(from, from + 1);\n}'); const s = str(b, 'VALUE'); return [`letter(${s}, ${w === 'FROM_START' ? val(b, 'AT') : w === 'FROM_END' ? `-1 - ${val(b, 'AT', O.UNARY)}` : w === 'FIRST' ? 0 : w === 'LAST' ? -1 : `random(${s}.length())`})`, O.ATOM]; },
      text_getSubstring: (b) => { help('part', '// A part of a text, both ends counted in; from its end when a place is negative.\nString part(String s, long from, long to) {\n  if (from < 0) from += s.length();\n  if (to < 0) to += s.length();\n  return s.substring(from, to + 1);\n}'); const p = (k, d) => ({ FROM_START: val(b, 'AT' + k), FROM_END: `-1 - ${val(b, 'AT' + k, O.UNARY)}` }[f(b, 'WHERE' + k)] ?? d); return [`part(${str(b, 'STRING')}, ${p(1, 0)}, ${p(2, -1)})`, O.ATOM]; },
      text_changeCase: (b) => { const c = f(b, 'CASE'); help('inCase', '// A text in capitals (1), in small letters (0), or with a capital first (2).\nString inCase(String s, int how) {\n  if (how == 1) s.toUpperCase(); else s.toLowerCase();\n  if (how == 2 && s.length()) s.setCharAt(0, toupper(s.charAt(0)));\n  return s;\n}'); return [`inCase(${str(b, 'TEXT')}, ${{ UPPERCASE: 1, LOWERCASE: 0 }[c] ?? 2})`, O.ATOM]; },
      text_trim: (b) => { help('trimmed', 'String trimmed(String s) {\n  s.trim();\n  return s;\n}'); return [`trimmed(${str(b, 'TEXT')})`, O.ATOM]; }, text_replace: (b) => { help('replaced', 'String replaced(String s, String from, String to) {\n  s.replace(from, to);\n  return s;\n}'); return [`replaced(${str(b, 'TEXT')}, ${str(b, 'FROM')}, ${str(b, 'TO')})`, O.ATOM]; },
      ard_read: (b) => { mode(f(b, 'PIN'), 'INPUT'); return [`digitalRead(${f(b, 'PIN')}) == HIGH`, O.EQ]; }, ard_button: (b) => { this.need.pins.set(f(b, 'PIN'), 'INPUT_PULLUP'); return [`digitalRead(${f(b, 'PIN')}) == LOW`, O.EQ]; },
      ard_analog: (b) => [`analogRead(${f(b, 'PIN')})`, O.ATOM], ard_millis: () => ['millis()', O.ATOM],
      ard_map: (b) => [`map(${['V', 'A', 'B', 'C', 'D'].map((k) => val(b, k)).join(', ')})`, O.ATOM],
      ard_distance: (b) => { need('function', 'distance', '// The distance to what is in front of an ultrasonic sensor, in cm.\nfloat distance(int trig, int echo) {\n  digitalWrite(trig, LOW);\n  delayMicroseconds(2);\n  digitalWrite(trig, HIGH);\n  delayMicroseconds(10);\n  digitalWrite(trig, LOW);\n  return pulseIn(echo, HIGH, 30000) / 58.0;\n}'); mode(f(b, 'TRIG'), 'OUTPUT'); mode(f(b, 'ECHO'), 'INPUT'); return [`distance(${f(b, 'TRIG')}, ${f(b, 'ECHO')})`, O.ATOM]; },
      ard_dht: (b) => { const p = f(b, 'PIN'); need('include', 'DHT', '#include <DHT.h>'); need('object', 'dht' + p, `DHT dht${p}(${p}, DHT${f(b, 'KIND')});`); need('setup', 'dht' + p, `dht${p}.begin();`); return [`dht${p}.read${f(b, 'WHAT')}()`, O.ATOM]; },
      math_number: (b) => { const v = +f(b, 'NUM'); return [String(v), v < 0 ? O.UNARY : O.ATOM]; },
      math_arithmetic: (b) => { const op = f(b, 'OP'); if (op === 'POWER') return [`pow(${val(b, 'A')}, ${val(b, 'B')})`, O.ATOM]; if (op === 'DIVIDE') return [`(float)${val(b, 'A', O.UNARY)} / ${val(b, 'B', O.UNARY, '1')}`, O.MUL]; const [s, o] = bin[op], a = b.getInputTargetBlock('A'); if (op === 'MULTIPLY' && this.typeOf(a) === 'long' && a?.type !== 'variables_get') return [`(long)${val(b, 'A', O.UNARY)} * ${val(b, 'B', O.MUL)}`, O.MUL];      // (an int of the board's ends at 32767)
        return [`${val(b, 'A', o)} ${s} ${val(b, 'B', op === 'MINUS' ? o - 1 : o)}`, o]; },
      math_modulo: (b) => [`(long)${val(b, 'DIVIDEND', O.UNARY)} % (long)${val(b, 'DIVISOR', O.UNARY, '1')}`, O.MUL], math_random_int: (b) => [`random(${val(b, 'FROM')}, ${val(b, 'TO', O.ADD)} + 1)`, O.ATOM], math_constrain: (b) => [`constrain(${val(b, 'VALUE')}, ${val(b, 'LOW')}, ${val(b, 'HIGH')})`, O.ATOM],
      math_round: (b) => [`${{ ROUND: 'round', ROUNDUP: 'ceil', ROUNDDOWN: 'floor' }[f(b, 'OP')]}(${val(b, 'NUM')})`, O.ATOM],
      math_single: (b) => { const v = val(b, 'NUM'), op = f(b, 'OP'); return op === 'NEG' ? [`-${val(b, 'NUM', O.UNARY - 1)}`, O.UNARY] : [{ ROOT: `sqrt(${v})`, ABS: `abs(${v})`, LN: `log(${v})`, LOG10: `log10(${v})`, EXP: `exp(${v})`, POW10: `pow(10, ${v})` }[op], O.ATOM]; },
      logic_compare: (b) => { const [s, o] = { EQ: ['==', O.EQ], NEQ: ['!=', O.EQ], LT: ['<', O.REL], LTE: ['<=', O.REL], GT: ['>', O.REL], GTE: ['>=', O.REL] }[f(b, 'OP')], text = ['A', 'B'].some((n) => this.typeOf(b.getInputTargetBlock(n)) === 'String'); return [text ? `${str(b, 'A')} ${s} ${str(b, 'B')}` : `${val(b, 'A', o)} ${s} ${val(b, 'B', o)}`, o]; },
      logic_operation: (b) => { const [s, o] = f(b, 'OP') === 'AND' ? ['&&', O.AND] : ['||', O.OR]; return [`${val(b, 'A', o, 'false')} ${s} ${val(b, 'B', o, 'false')}`, o]; },
      logic_negate: (b) => [`!${val(b, 'BOOL', O.ATOM, 'true')}`, O.UNARY], logic_boolean: (b) => [f(b, 'BOOL') === 'TRUE' ? 'true' : 'false', O.ATOM],
      text: (b) => [quote(f(b, 'TEXT')), O.ATOM], ard_text: (b) => [quote(f(b, 'TEXT')), O.ATOM], text_join: (b) => { const n = b.itemCount_ || 0; if (!n) return ['""', O.ATOM]; return [range(n, (i) => { const q = b.getInputTargetBlock('ADD' + i), c = val(b, 'ADD' + i, O.ADD, '""'); return q && this.typeOf(q) === 'String' && c[0] !== '"' ? c : `String(${c})`; }).join(' + '), O.ADD]; },
      variables_get: (b) => [name(f(b, 'VAR')), O.ATOM],
      procedures_callreturn: (b) => [`${G.nameDB_.getName(f(b, 'NAME'), P)}(${args(b)})`, O.ATOM],
    });
    const fn = (b) => {
      const n = G.nameDB_.getName(f(b, 'NAME'), P), ret = b.type === 'procedures_defreturn', r = ret ? val(b, 'RETURN') : '', args = b.getVarModels().map((v) => `${this.kinds.get(v.getId()) || 'long'} ${name(v.getId())}`);
      need('function', 'f:' + n, `${ret ? this.typeOf(b.getInputTargetBlock('RETURN')) : 'void'} ${n}(${args.join(', ')}) {\n${body(b, 'STACK')}${ret ? `  return ${r};\n` : ''}}`); return null;
    };
    F.procedures_defnoreturn = F.procedures_defreturn = fn;
  },
  lcd(need) { need('include', 'lcd', '#include <LiquidCrystal_I2C.h>'); need('object', 'lcd', 'LiquidCrystal_I2C lcd(0x27, 16, 2);'); need('setup', 'lcd', 'lcd.init();\nlcd.backlight();'); },
  oled(need) { need('include', 'oled', '#include <Wire.h>\n#include <Adafruit_GFX.h>\n#include <Adafruit_SSD1306.h>'); need('object', 'oled', 'Adafruit_SSD1306 oled(128, 64, &Wire, -1);'); need('setup', 'oled', 'oled.begin(SSD1306_SWITCHCAPVCC, 0x3C);\noled.clearDisplay();\noled.setTextColor(SSD1306_WHITE, SSD1306_BLACK);'); },
  strip(need, p) { need('include', 'strip', '#include <Adafruit_NeoPixel.h>'); need('object', 'strip' + p, `Adafruit_NeoPixel strip${p}(24, ${p}, NEO_GRB + NEO_KHZ800);`); need('setup', 'strip' + p, `strip${p}.begin();`); return 'strip' + p; },
  /** What a value is: long, float, bool or String. */
  typeOf(b) {
    if (!b) return 'long';
    const of = (n) => this.typeOf(b.getInputTargetBlock(n)), f = (n) => b.getFieldValue(n), any = (...n) => (n.some((x) => of(x) === 'float') ? 'float' : 'long');
    switch (b.type) {
      case 'math_number': return Number.isInteger(+f('NUM')) ? 'long' : 'float';
      case 'math_arithmetic': return ['DIVIDE', 'POWER'].includes(f('OP')) ? 'float' : any('A', 'B');
      case 'math_single': return ['NEG', 'ABS'].includes(f('OP')) ? any('NUM') : 'float';
      case 'math_constrain': return any('VALUE', 'LOW', 'HIGH');
      case 'ard_distance': case 'ard_dht': return 'float';
      case 'variables_get': return this.kinds.get(f('VAR')) || 'long';
      case 'text': case 'ard_text': case 'text_join': case 'text_charAt': case 'text_getSubstring': case 'text_changeCase': case 'text_trim': case 'text_replace': case 'ard_decimals': case 'ard_chr': case 'ard_readline': case 'ard_line': case 'ard_ip': case 'ard_web': case 'ard_nowmsg': return 'String';
      case 'math_trig': case 'math_random_float': case 'math_constant': case 'ard_tonum': case 'ard_readnum': case 'ard_recall': case 'ard_mpu': case 'ard_temp': case 'ard_json': return 'float';
      case 'ard_minmax': return any('A', 'B');
      case 'ard_get': return this.lists?.get(f('L'))?.kind || 'long';
      case 'logic_ternary': { const a = of('THEN'), z = of('ELSE'), r = { bool: 0, long: 1, float: 2, String: 3 }; return r[a] > r[z] ? a : z; }
      case 'logic_compare': case 'logic_operation': case 'logic_negate': case 'logic_boolean': case 'ard_read': case 'ard_button': case 'ard_readn': case 'ard_contains': case 'ard_available': case 'ard_wifiok': case 'math_number_property': case 'text_isEmpty': return 'bool';
      case 'procedures_callreturn': { const d = Blockly.Procedures.getDefinition(f('NAME'), this.ws); return d && !this.deep ? (this.deep = true, (() => { try { return this.typeOf(d.getInputTargetBlock('RETURN')); } finally { this.deep = false; } })()) : 'long'; }
      default: return 'long';
    }
  },
  /** What is in the window: its stacks, those that start something, all their blocks; and what its variables and lists hold (kinds, lists). */
  study() {
    const { ws } = this;
    // the variables' types, by what is put into them (one put into another may change it: until nothing does)
    const HATS = /^ard_(setup|loop|every|onbutton|onpin|online|onlineon|onweb|onnow)$/, tops = ws.getTopBlocks(true).filter((b) => b.isEnabled()), hats = tops.filter((b) => HATS.test(b.type));
    // (only what hangs from a hat, and the functions; what lies loose is left out)
    const all = tops.filter((b) => HATS.test(b.type) || /^procedures_def/.test(b.type)).flatMap((b) => b.getDescendants(true)).filter((b) => b.isEnabled());
    this.lists = new Map();
    for (const b of all) if (b.type === 'ard_list' || b.type === 'ard_listof') { const kind = b.getFieldValue('K'); this.lists.set(b.getFieldValue('L'), { kind, n: b.getFieldValue('N'), of: b.type === 'ard_listof' ? b.getFieldValue('V').split(',').map((x) => x.trim()).filter(Boolean).map((x) => (kind === 'String' ? JSON.stringify(x) : String(kind === 'long' ? Math.round(+x) || 0 : +x || 0))) : null }); }
    const kinds = this.kinds = new Map(), rank = { bool: 0, long: 1, float: 2, String: 3 };
    for (let again = true, k = 0; again && k < 20; k++) {
      again = false;
      const put = (id, t) => { const w = kinds.get(id); if (w === undefined || rank[t] > rank[w]) { kinds.set(id, t); again = true; } };
      for (const b of all) {
        if (b.type === 'variables_set') put(b.getFieldValue('VAR'), this.typeOf(b.getInputTargetBlock('VALUE')));
        else if (b.type === 'text_append') put(b.getFieldValue('VAR'), 'String');
        else if (b.type === 'ard_each') put(b.getFieldValue('VAR'), this.lists.get(b.getFieldValue('L'))?.kind || 'long');
        else if (b.type === 'math_change') put(b.getFieldValue('VAR'), this.typeOf(b.getInputTargetBlock('DELTA')) === 'float' ? 'float' : 'long');
        else if (b.type === 'controls_for') put(b.getFieldValue('VAR'), ['FROM', 'TO', 'BY'].some((n) => this.typeOf(b.getInputTargetBlock(n)) === 'float') ? 'float' : 'long');
        else if (/^procedures_call/.test(b.type)) { const d = Blockly.Procedures.getDefinition(b.getFieldValue('NAME'), ws); d?.getVarModels().forEach((v, i) => put(v.getId(), this.typeOf(b.getInputTargetBlock('ARG' + i)))); }
      }
    }
    return { tops, hats, all };
  },
  /** The sketch of what is in the window. */
  sketch() {
    const { ws, gen: G } = this, { tops, hats, all } = this.study(), { kinds } = this;
    this.need = { top: new Map(), include: new Map(), object: new Map(), setup: new Map(), pins: new Map(), function: new Map() };
    G.init(ws); G.isInitialized = true;
    const after = (b) => { const n = b.getNextBlock(); return n ? G.blockToCode(n) : ''; }, pad = (s) => s.split('\n').map((l) => (l ? '  ' + l : l)).join('\n'), N = this.need, NAME = Blockly.Names.NameType.VARIABLE;
    for (const b of tops) if (/^procedures_def/.test(b.type)) G.blockToCode(b);
    let start = '', loop = '', events = ''; const quick = new Set(); let n = 0;
    for (const b of hats) {
      const code = after(b), f = (k) => b.getFieldValue(k);
      if (b.type === 'ard_setup') start += code;
      else if (b.type === 'ard_loop') loop += code;
      else if (!code) continue;
      else if (b.type === 'ard_every') { const t = 'last' + ++n; N.object.set(t, `unsigned long ${t} = 0;`); events += `if (millis() - ${t} >= ${f('MS')}) {\n  ${t} += ${f('MS')};\n${pad(code)}}\n`; }
      else if (b.type === 'ard_onbutton') { const w = 'was' + ++n; N.object.set(w, `bool ${w} = false;`); N.pins.set(f('PIN'), 'INPUT_PULLUP'); N.function.set('pressed', '// Has a button (to ground) just been pressed? Its contacts have 10 ms to settle.\nbool pressed(int pin, bool &was) {\n  bool now = digitalRead(pin) == LOW, start = now && !was;\n  if (now != was) delay(10);\n  was = now;\n  return start;\n}'); events += `if (pressed(${f('PIN')}, ${w})) {\n${pad(code)}}\n`; }
      else if (b.type === 'ard_online') { N.object.set('arrived', 'String arrived;'); if (!N.setup.has('serial')) N.setup.set('serial', 'Serial.begin(9600);'); events += `if (Serial.available() > 0) {\n  arrived = Serial.readStringUntil('\\n');\n  arrived.trim();\n${pad(code)}}\n`; }
      else if (b.type === 'ard_onlineon') { const k = f('P'); N.object.set('arrived', 'String arrived;'); if (!N.setup.has('serial' + k)) N.setup.set('serial' + k, `Serial${k}.begin(9600);`); events += `if (Serial${k}.available() > 0) {\n  arrived = Serial${k}.readStringUntil('\\n');\n  arrived.trim();\n${pad(code)}}\n`; }
      else if (b.type === 'ard_onpin') { const p = f('PIN'), h = `onPin${p}` + (N.function.has('onPin' + p) ? '_' + ++n : ''); N.function.set(h, `void ${h}() {\n${pad(code)}}`); N.setup.set(h, `attachInterrupt(digitalPinToInterrupt(${p}), ${h}, ${f('EDGE')});`); if (!N.pins.has(p)) N.pins.set(p, f('EDGE') === 'FALLING' ? 'INPUT_PULLUP' : 'INPUT'); for (const d of b.getDescendants(false)) if (d.getFieldValue('VAR')) quick.add(d.getFieldValue('VAR')); }
    }
    const params = new Set(all.filter((b) => /^procedures_def/.test(b.type)).flatMap((b) => b.getVarModels().map((v) => v.getId()))), used = new Set(all.flatMap((b) => (['variables_get', 'variables_set', 'math_change', 'controls_for', 'ard_each', 'text_append'].includes(b.type) ? [b.getFieldValue('VAR')] : [])));
    // (a variable that an interrupt changes too is volatile: read afresh each time)
    const vars = [...used].filter((id) => !params.has(id)).map((id) => { const t = kinds.get(id) || 'long'; return `${quick.has(id) && t !== 'String' ? 'volatile ' : ''}${t} ${G.nameDB_.getName(id, NAME)}${t === 'String' ? '' : t === 'bool' ? ' = false' : ' = 0'};`; });
    const lists = [...this.lists].map(([id, l]) => `${l.kind} ${G.nameDB_.getName(id, NAME)}[${l.of ? '' : l.n}]${l.of ? ` = {${(l.of.length ? l.of : ['0']).join(', ')}}` : ''};`);
    const pins = [...N.pins].map(([p, m]) => `pinMode(${p}, ${m});`), parts = ['// Made from the blocks: change those, not this.', [...N.include.values()].join('\n'), [...N.top.values()].filter(Boolean).join('\n'), [...N.object.values()].join('\n'), [...vars, ...lists].join('\n'), [...N.function.values()].join('\n\n'),
      `void setup() {\n${pad([...pins, ...N.setup.values()].join('\n') + (pins.length + N.setup.size ? '\n' : ''))}${pad(start)}}`, `void loop() {\n${pad(events)}${pad(loop)}}`];
    return parts.filter(Boolean).join('\n\n') + '\n';
  },
};
