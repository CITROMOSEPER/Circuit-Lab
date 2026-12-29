'use strict';
// What the app shows: its parts and examples belong to a few large topics, and the ones switched off (settings.hide) are left out of the dock, Find a part and the
// examples. Everything stays what it is: circuits with such parts open and run, and the parts browser and the part editor list them all.
// How they are laid out is chosen too, for the dock and for the examples (ARRANGED): all in one line, under titles that fold, or one category at a time.
// The questions (#interests) set the switches; they come up by themselves on the first visit. A new category of parts or group of examples gets its topic here.

const TOPICS = [
  { id: 'basics', name: 'Electronics', note: 'Resistors, transistors, op-amps, sources, instruments and power supplies', goal: 'Learn how circuits work', cats: ['Basics', 'Sources', 'Switches', 'Semiconductors', 'Mixed-signal', 'Outputs', 'Instruments'],
    groups: ['Basics', 'Power', 'Power converters', 'Transistors', 'Op-amps', 'Oscillators', 'Filters', 'Simulation types', 'Lab exercises: insulators'] },
  { id: 'logic', name: 'Digital logic', note: 'Gates, flip-flops, counters, arithmetic and memory', goal: 'Build with logic gates', cats: ['Digital I/O', 'Logic', 'Flip-flops', 'Plexers', 'Arithmetic', 'Memory'], groups: ['Logic'] },
  { id: 'boards', name: 'Arduino, Pico and ESP32', note: 'Boards to program, with sensors, displays and motors', goal: 'Program an Arduino, a Pico or an ESP32', with: ['basics'], cats: ['Microcontrollers', 'Modules', 'Sensors'],
    groups: ['Arduino', 'Arduino in blocks', 'Arduino Mega', 'Mega in blocks', 'Raspberry Pi Pico', 'Pico in blocks', 'ESP32', 'ESP32 in blocks'] },
  { id: 'fpga', name: 'FPGA', note: 'Logic of your own, in Verilog or as a schematic', goal: 'Design logic for an FPGA', with: ['logic'], cats: ['Board pins'], types: ['fpga'], groups: ['FPGA as a schematic', 'FPGA'] },
  { id: 'synth', name: 'Synthesizers and sound', note: 'Synthesizer parts, Eurorack modules and effects', goal: 'Make music with synthesizers', with: ['basics'], cats: ['Synthesizer', 'Eurorack modules'], groups: ['Sound', 'Modular synth'] },
  { id: 'control', name: 'Signals and control', note: 'Block diagrams, PID controllers and stability', goal: 'Study control loops', cats: ['Signals', 'Signal processing', 'Control'], groups: ['Signals and control'] },
  { id: 'plc', name: 'PLC and automation', note: 'Programmable controllers, conveyors, lifts and MPS stations', goal: 'Run machines with a PLC', cats: ['Automation', 'MPS stations'], groups: ['PLC and automation', 'PLC in FBD', 'PLC in states and FBD', 'MPS stations', 'MPS stations in FBD'] },
  { id: 'power', name: 'Three-phase power', note: 'The grid, transformers, motors and generators', goal: 'Study the power grid', cats: ['Three-phase'], groups: ['Three-phase power'] },
];
const topicOfType = (d) => TOPICS.find((t) => t.types?.includes(d.type)) || TOPICS.find((t) => t.cats.includes(d.cat));

/* The three ways to arrange them, as told under the choice. */
const ARRANGED = {
  dockAs: { all: 'All parts in a single line.', titles: 'A single line with a title before each category. Tap a title to fold its parts away.', folders: 'First only the categories. Tap one to see its parts, and Back to return.' },
  examplesAs: { all: 'All examples in a single list.', titles: 'A single list. Tap a category’s title to fold its examples away.', folders: 'First only the categories. Tap one to see its examples, and Back to return.' },
};
const arrangedAs = (s, k) => (ARRANGED[k][s[k]] ? s[k] : 'titles');

const TopicsMixin = {
  /* ---------- the parts in the dock ----------
     By category (text, net labels and sheets have their own buttons at the left); then your own parts; at the very end, More… opens the parts browser. */
  dockGroups() {
    const inDock = (d) => this.partFits(d) && d.type !== 'text' && d.type !== 'netlabel' && !d.dockTool && !d.hidden && this.showsPart(d), all = Object.values(TYPES);
    const out = CATEGORIES.map((cat) => ({ cat, parts: all.filter((d) => d.cat === cat && inDock(d) && !d.custom) }));
    out.push({ cat: 'Your parts', parts: all.filter((d) => d.custom && inDock(d)).sort((a, b) => a.cat.localeCompare(b.cat) || a.name.localeCompare(b.name, undefined, { numeric: true })) });
    return out.filter((g) => g.parts.length);
  },
  fillParts() {
    const host = $('#parts'), how = arrangedAs(this.settings, 'dockAs'), groups = this.dockGroups(), into = how === 'folders' && groups.find((g) => g.cat === this.dockIn);
    if (!into) this.dockIn = null;
    host.innerHTML = ''; host.dataset.as = how;
    const sep = (cat) => { if (!host.children.length) return; const s = document.createElement('span'); s.className = 'psep'; s.title = cat; host.appendChild(s); };
    const button = (cls, name, icon) => { const b = document.createElement('button'); b.className = cls; b.innerHTML = `${icon}<span>${escapeHtml(name)}</span>`; host.appendChild(b); return b; };
    if (into) {
      const b = button('pcat back', 'Back', ICONS.back); b.onclick = (e) => this.enterDock(null, e.detail === 0);
      for (const d of into.parts) host.appendChild(this.partButton(d));
    } else for (const g of groups) {
      if (how === 'folders') { const b = button('pcat', g.cat, '<canvas></canvas>'); b.dataset.type = g.parts[0].type; b.onclick = (e) => this.enterDock(g.cat, e.detail === 0); continue; }
      sep(g.cat);
      if (how === 'all') { for (const d of g.parts) host.appendChild(this.partButton(d)); continue; }
      const t = button('pcat title', g.cat, ICONS.chevron), box = document.createElement('div'); box.className = 'pgroup'; box.append(...g.parts.map((d) => this.partButton(d))); host.appendChild(box);
      this.folding(t, box, 'dockShut', g.cat, () => { this.drawPaletteIcons(); this.layoutPanels(); });
    }
    if (!into && !this.fabricBoard()) {
      sep('More'); const more = button('part more', 'More…', ''); more.title = 'All parts — the parts browser: built-in parts and your own, to place, make, import or edit'; more.onclick = () => this.openPartsBrowser();
    }
    requestAnimationFrame(() => this.drawPaletteIcons());
  },
  /** Into a category in the dock (null: back out). byKey: the first button there takes the focus. */
  enterDock(cat, byKey = false) {
    const host = $('#parts'), side = $('#dock').classList.contains('vert') ? 'scrollTop' : 'scrollLeft', from = this.dockIn; if (!from) this.dockAt = host[side];
    this.dockIn = cat; this.fillParts(); this.layoutPanels(); host[side] = cat ? 0 : this.dockAt || 0; this.placingChanged();
    host.classList.remove('came', 'went'); void host.offsetWidth; host.classList.add(cat ? 'came' : 'went');
    if (byKey) (cat ? host.firstChild : [...host.querySelectorAll('.pcat')].find((b) => b.dataset.type === this.dockGroups().find((g) => g.cat === from)?.parts[0].type))?.focus();
  },
  /** A title that folds away what is under it, and is found again as it was left (key: the setting with the folded ones). */
  folding(title, box, key, name, opened) {
    const shut = () => (Array.isArray(this.settings[key]) ? this.settings[key] : []), show = () => { const off = shut().includes(name); title.setAttribute('aria-expanded', String(!off)); box.hidden = off; };
    title.onclick = () => { const l = shut(); this.settings[key] = l.includes(name) ? l.filter((n) => n !== name) : [...l, name]; this.saveSettings(); show(); opened(!box.hidden); }; show();
  },

  /* ---------- the examples: a window like the gallery ---------- */
  openExamples() {
    const host = $('#ex-grid'), how = arrangedAs(this.settings, 'examplesAs'), groups = EXAMPLE_GROUPS.filter((g) => this.showsGroup(g)).map((name) => ({ name, list: EXAMPLES.filter((e) => e.group === name) })).filter((g) => g.list.length);
    const into = how === 'folders' && groups.find((g) => g.name === this.examplesIn), top = $('#examples').classList.contains('open') ? host.scrollTop : 0; if (!into) this.examplesIn = null;
    host.innerHTML = ''; host.classList.toggle('cats', how === 'folders' && !into); $('#examples-title').textContent = into ? into.name : 'Examples';
    const tile = (name, desc, act, label, pic) => {
      const t = document.createElement('div'), icon = document.createElement('button'), n = document.createElement('span'), d = document.createElement('span');
      t.className = 'g-tile'; icon.className = 'g-icon'; icon.setAttribute('aria-label', label); icon.appendChild(pic); icon.onclick = act; n.className = 'g-name'; n.textContent = name; d.className = 'g-desc'; d.textContent = desc; t.append(icon, n, d); return t;
    };
    const of = (ex) => tile(ex.name, ex.desc || '', () => { this.closeSheet('#examples'); this.loadExample(ex); }, 'Open: ' + ex.name, this.previewCanvas(this.exampleData(ex)));
    if (into) {
      const i = document.createElement('i'); i.innerHTML = ICONS.back; const b = tile('Back', '', () => this.enterExamples(null), 'Back', i); b.classList.add('ex-back'); host.append(b, ...into.list.map(of));
    } else for (const g of groups) {
      if (how === 'folders') { const t = tile(g.name, `${g.list.length} examples`, () => this.enterExamples(g.name), g.name, this.previewCanvas(this.exampleData(g.list[0]))); t.classList.add('ex-folder'); host.appendChild(t); continue; }
      const h = document.createElement('h3'); host.appendChild(h); if (how === 'all') { h.textContent = g.name; host.append(...g.list.map(of)); continue; }
      // (what is folded away is only drawn when it is opened)
      const b = document.createElement('button'), box = document.createElement('div'), fill = () => { if (!box.hidden && !box.firstChild) box.append(...g.list.map(of)); }; b.className = 'ex-title'; b.innerHTML = `${ICONS.chevron}<span>${escapeHtml(g.name)}</span>`; box.className = 'pgroup'; h.appendChild(b); host.appendChild(box);
      this.folding(b, box, 'examplesShut', g.name, fill); fill();
    }
    if (!into) this.hiddenNote(host);
    if (!$('#examples').classList.contains('open')) this.openSheet('#examples'); host.scrollTop = top;
  },
  enterExamples(name) {
    const host = $('#ex-grid'); if (name) this.examplesAt = host.scrollTop; this.examplesIn = name; this.openExamples(); host.scrollTop = name ? 0 : this.examplesAt || 0;
    host.classList.remove('came', 'went'); void host.offsetWidth; host.classList.add(name ? 'came' : 'went');
  },
  /** The choices of how they are arranged, in the settings. */
  buildArranged() {
    const show = (k) => { const v = arrangedAs(this.settings, k); this.setSeg(k, v); for (const p of document.querySelectorAll(`[data-about="${k}"]`)) p.textContent = ARRANGED[k][v]; };
    for (const k of Object.keys(ARRANGED)) {
      this.segs[k] = (v) => { this.settings[k] = v; this.saveSettings(); show(k); if (k === 'dockAs') { this.dockIn = null; this.fillParts(); $('#parts').scrollLeft = $('#parts').scrollTop = 0; this.layoutPanels(); } else { this.examplesIn = null; if ($('#examples').classList.contains('open')) this.openExamples(); } };
      show(k);
    }
  },

  /* ---------- what is shown ---------- */
  hiddenTopics() { const h = this.settings.hide; return new Set(Array.isArray(h) ? h : []); },
  /** Is a part listed? Your own always are, and inside an FPGA's schematic all that fit there. */
  showsPart(d) { const h = this.settings.hide; return !h?.length || d.custom || !!this.fabricBoard() || !h.includes(topicOfType(d)?.id); },
  showsGroup(g) { const h = this.settings.hide; return !h?.length || !h.includes(TOPICS.find((t) => t.groups.includes(g))?.id); },
  setHidden(ids) {
    this.settings.hide = TOPICS.map((t) => t.id).filter((id) => ids.includes(id)); this.saveSettings();
    this.fillParts(); this.layoutPanels(); this.renderTopics(); this.findAt = 0; if ($('#examples').classList.contains('open')) this.openExamples();
  },
  /** At the end of a list that isn't whole: that there is more, and where to say so. */
  hiddenNote(host) {
    if (!this.hiddenTopics().size || this.fabricBoard()) return;
    const p = document.createElement('div'), t = document.createElement('span'), b = document.createElement('button'); p.className = 'more-hidden'; t.textContent = 'Some categories are hidden.';
    b.className = 'pill-btn quiet'; b.textContent = 'Choose what is shown…'; b.onclick = () => { this.closeMenus(); this.closeSheet('#examples'); this.openSettings(); $('#topics-title').scrollIntoView({ block: 'start' }); }; p.append(t, b); host.appendChild(p);
  },
  topicRow(host, title, note, on, set) {
    const r = document.createElement('div'); r.className = 'row'; r.innerHTML = `<div><span>${escapeHtml(title)}</span>${note ? `<p class="note">${escapeHtml(note)}</p>` : ''}</div>`;
    const t = this.toggle(on, set); t.setAttribute('aria-label', title); r.appendChild(t); host.appendChild(r); return t;
  },
  /** Settings → Shown categories. */
  renderTopics() {
    const host = $('#set-topics'); if (!host) return; const off = this.hiddenTopics(); host.textContent = '';
    this.topicRow(host, 'Show everything', '', !off.size, (v) => { if (v) this.setHidden([]); else { this.renderTopics(); this.askInterests(); } });
    for (const t of TOPICS) this.topicRow(host, t.name, t.note, !off.has(t.id), (v) => { const h = this.hiddenTopics(); if (v) h.delete(t.id); else h.add(t.id); this.setHidden([...h]); });
    const r = document.createElement('div'), b = document.createElement('button'); r.className = 'row'; r.innerHTML = '<div><p class="note">In the dock, in Find a part and in the examples. Circuits with hidden parts work as ever.</p></div>'; b.className = 'pill-btn quiet'; b.textContent = 'Help me choose…'; b.onclick = () => this.askInterests(); r.appendChild(b); host.appendChild(r);
  },
  /* The questions. first: on the first visit, when nothing is chosen yet, and they can be skipped; put away in any way, they count as skipped. */
  askInterests(first = false) {
    const host = $('#interest-list'), off = this.hiddenTopics(), want = new Set(first || !off.size ? [] : TOPICS.filter((t) => !off.has(t.id)).map((t) => t.id)), done = $('#interests-done'); host.textContent = '';
    const show = () => { done.disabled = !want.size; };
    for (const t of TOPICS) this.topicRow(host, t.goal, '', want.has(t.id), (v) => { if (v) want.add(t.id); else want.delete(t.id); show(); });
    show(); this.asked(); $('#interests-skip').textContent = first ? 'Skip, show everything' : 'Show everything';
    done.onclick = () => { const on = new Set(want); for (const t of TOPICS) if (want.has(t.id)) for (const w of t.with || []) on.add(w); this.closeSheet('#interests'); this.setHidden(TOPICS.map((t) => t.id).filter((id) => !on.has(id))); };
    $('#interests-skip').onclick = () => { this.closeSheet('#interests'); this.setHidden([]); };
    this.openSheet('#interests');
  },
  asked() { if (!this.settings.asked) { this.settings.asked = true; this.saveSettings(); } },
  /** The first visit: not over a circuit that someone sent, nor in a page that shows the app inside itself. */
  firstVisit() { if (!this.settings.asked && window.top === window && !this.fromLink) this.askInterests(true); },
};
