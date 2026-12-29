'use strict';
// What the app shows: its parts and examples belong to a few large topics, and the ones switched off (settings.hide) are left out of the dock, Find a part and the
// examples. Everything stays what it is: circuits with such parts open and run, and the parts browser and the part editor list them all.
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

const TopicsMixin = {
  hiddenTopics() { const h = this.settings.hide; return new Set(Array.isArray(h) ? h : []); },
  /** Is a part listed? Your own always are, and inside an FPGA's schematic all that fit there. */
  showsPart(d) { const h = this.settings.hide; return !h?.length || d.custom || !!this.fabricBoard() || !h.includes(topicOfType(d)?.id); },
  showsGroup(g) { const h = this.settings.hide; return !h?.length || !h.includes(TOPICS.find((t) => t.groups.includes(g))?.id); },
  setHidden(ids) {
    this.settings.hide = TOPICS.map((t) => t.id).filter((id) => ids.includes(id)); this.saveSettings();
    this.fillParts(); this.renderTopics(); this.findAt = 0; if ($('#examples').classList.contains('open')) this.openExamples();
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
