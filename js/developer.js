'use strict';
// Tools for whoever works on the app itself: a window that opens when its name is typed on the board. Its texts are English only.

const PRETEND = 'circuitlab.pretend';                  // (sessionStorage: this tab plays a first visit, and keeps nothing)
const pretending = () => { try { return sessionStorage.getItem(PRETEND) === '1'; } catch { return false; } };

const DevMixin = {
  /** Listens for the word. From its fifth letter on, the letters are kept from doing what they do on the board. */
  initDeveloper() {
    const word = 'developer'; let got = 0, last = 0;
    window.addEventListener('keydown', (e) => {
      const t = e.target; if (e.ctrlKey || e.metaKey || e.altKey || !/^[a-z]$/i.test(e.key || '') || (t instanceof HTMLInputElement && t.type !== 'range') || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable) { if (e.key !== 'Shift' && e.key !== 'CapsLock') got = 0; return; }
      if (e.repeat) return; const k = e.key.toLowerCase(), now = performance.now(); if (now - last > 2500) got = 0; last = now;
      got = k === word[got] ? got + 1 : k === word[0] ? 1 : 0;
      if (got > 4) { e.preventDefault(); e.stopImmediatePropagation(); } if (got === word.length) { got = 0; this.openDeveloper(); }
    }, true);
    if (pretending()) setTimeout(() => this.toast('Pretended first visit: nothing is kept in this tab. Type DEVELOPER to end it.', null, null, 7000), 1500);
  },
  buildDeveloper() {
    const s = document.createElement('div'); s.className = 'scrim'; s.id = 'developer'; s.dataset.l10n = 'off'; s.setAttribute('role', 'dialog'); s.setAttribute('aria-modal', 'true'); s.setAttribute('aria-labelledby', 'dev-title');
    s.innerHTML = '<div class="sheet"><div class="sheet-head"><h2 id="dev-title">For developers</h2><button class="pill-btn" data-close>Done</button></div><div id="dev-body"></div></div>'; $('#settings').after(s);
    s.addEventListener('pointerdown', (e) => { if (e.target === s) this.closeSheet('#developer'); }); s.querySelector('[data-close]').onclick = () => this.closeSheet('#developer');
    const mi = document.createElement('button'); mi.className = 'mi'; mi.setAttribute('role', 'menuitem'); mi.dataset.l10n = 'off'; mi.innerHTML = '<span>For developers…</span>'; mi.onclick = () => { this.closeMenus(); this.openDeveloper(); }; document.querySelector('#menu [data-act="settings"]').after(mi);
  },
  openDeveloper() {
    if (!$('#developer')) this.buildDeveloper(); const host = $('#dev-body'); host.textContent = '';
    const group = (title) => { const h = document.createElement('h3'), g = document.createElement('div'); h.textContent = title; g.className = 'group'; host.append(h, g); return g; };
    const row = (g, title, note, ...btns) => { const r = document.createElement('div'); r.className = 'row'; r.innerHTML = `<div><span>${escapeHtml(title)}</span>${note ? `<p class="note">${escapeHtml(note)}</p>` : ''}</div>`; const act = document.createElement('div'); act.className = 'dev-acts'; for (const [t, fn] of btns) { const b = document.createElement('button'); b.className = 'pill-btn quiet'; b.textContent = t; b.onclick = () => fn(b); act.appendChild(b); } r.appendChild(act); g.appendChild(r); return r; };
    const again = () => this.openDeveloper(), D = WB.gallery.dev;

    const first = group('First visit');
    row(first, 'The questions about interests', 'As they come up on the first visit.', ['Show', () => { this.closeSheet('#developer'); this.askInterests(true); }]);
    if (pretending()) row(first, 'This tab pretends to be a first visit', 'Nothing in it is kept.', ['End it', () => { sessionStorage.removeItem(PRETEND); location.reload(); }]);
    else row(first, 'Pretend a first visit', 'Loads this tab again with default settings, the first example and no gallery folders. Your own settings and circuits stay as they are; nothing done meanwhile is kept.', ['Start', () => { sessionStorage.setItem(PRETEND, '1'); location.reload(); }]);

    const gal = group('Galleries');
    for (const [m, name, lib] of [['boards', 'Circuits', 'gallery'], ['stickers', 'Stickers', 'stickers'], ['parts', 'Parts', 'partsLib']]) {
      const un = D.isUnset(m); row(gal, name, un ? 'Pretends that no folder is set. One chosen now counts only until the page is loaded again.' : '', ['Open', () => { this.closeSheet('#developer'); WB[lib].open(); }], un ? ['As it was', () => { D.unset(m, false); again(); }] : ['Folder not set', () => { D.unset(m, true); again(); }]);
    }

    const msgs = group('Windows and messages');
    row(msgs, 'Message', '', ['Short', () => this.toast('A message')], ['With a button', () => this.toast('A message with something to do about it, long enough for two lines', 'Undo', () => {}, 6000)]);
    row(msgs, 'Question', '', ['Ask', () => this.confirm('Is this a question?', 'Yes')]);
    row(msgs, 'Error', 'At the top of the board; running the simulation again takes it away.', ['Show', () => { this.closeSheet('#developer'); this.showBanner('An error for a test', false); }], ['Hide', () => this.hideBanner()]);
    row(msgs, 'Texts without a translation', 'What is on the page now and has none in the language chosen; into the console and the clipboard.', ['List', () => this.devUntranslated()]);

    const live = group('Right now'), pre = document.createElement('pre'); pre.className = 'dev-out'; live.appendChild(pre);
    row(live, 'The maths', 'The matrix and the equations of the circuit; also in the menu beside the play button.', ['Open', () => { this.closeSheet('#developer'); this.openMaths(); }]);
    row(live, 'Over the board', 'The same few numbers in a corner, while you work.', [this.devHud ? 'Hide' : 'Show', () => { this.devOverlay(!this.devHud); again(); }]);
    row(live, 'Everything as text', 'These numbers and the settings, without keys or names.', ['Copy', () => navigator.clipboard?.writeText([...this.devFacts(), ...(this.devMore || []), '', JSON.stringify({ ...this.settings, nick: undefined, turnUrl: undefined, turnUser: undefined, turnPass: undefined }, null, 1)].join('\n')).then(() => this.toast('Copied'), () => this.toast('This browser doesn\'t allow copying here'))]);

    const perf = group('Performance'), out = document.createElement('pre'); out.className = 'dev-out'; out.hidden = true;
    row(perf, 'Time this circuit', 'A copy of it, as fast as it goes, for a second.', ['Run', () => { out.hidden = false; const r = this.devTime(this.root, 1000); out.textContent = r.error || `${r.n} steps in ${Math.round(r.ms)} ms: ${(1000 * r.ms / r.n).toFixed(1)} µs a step\n${r.x.toPrecision(3)} s of circuit in a second (it is set to ${simRate(this.root.settings).toPrecision(3)})`; }]);
    row(perf, 'Check and time every example', 'Each for a moment, the slowest against its own speed first.', ['Run', async (b) => { if (this.devStop) { this.devStop = false; return; } this.devStop = true; b.textContent = 'Stop'; out.hidden = false; await this.devBench(out); this.devStop = false; b.textContent = 'Run'; }]); perf.appendChild(out);

    const sys = group('This browser');
    row(sys, 'Offline copy', 'Throws away what the app keeps for offline use, and loads it again.', ['Renew', async () => { for (const r of (await navigator.serviceWorker?.getRegistrations()) || []) await r.unregister(); for (const k of (await window.caches?.keys()) || []) if (k.startsWith('circuitlab-')) await caches.delete(k); location.reload(); }]);
    row(sys, 'Reload', '', ['Reload', () => location.reload()]);

    clearInterval(this.devT); this.devMore = null; const show = () => { if (!$('#developer').classList.contains('open')) { clearInterval(this.devT); return; } pre.textContent = [...this.devFacts(), ...(this.devMore || [])].join('\n'); };
    this.openSheet('#developer'); show(); this.devT = setInterval(show, 500); this.devSlow().then((l) => { this.devMore = l; show(); });
  },
  devFps() { if (this.devFrames) return; const f = this.devFrames = { n: 0, t: performance.now(), fps: 0 }, go = () => { if (!this.devHud && !$('#developer')?.classList.contains('open')) { this.devFrames = null; return; } f.n++; const now = performance.now(); if (now - f.t > 1000) { f.fps = (1000 * f.n) / (now - f.t); f.n = 0; f.t = now; } requestAnimationFrame(go); }; requestAnimationFrame(go); },
  /** What can be told at once. */
  devFacts() {
    this.devFps(); const s = this.sim, n = this.net, r = this.root, ms = (v) => `${(+v || 0).toFixed(1)} ms`, mem = performance.memory, W = innerWidth, l = (a, b) => `${a.padEnd(12)}${b}`;
    return [l('Version', $('#app-version').textContent.replace('version: ', '')), l('Frames', `${(this.devFrames?.fps || 0).toFixed(0)}/s, drawing ${ms(this.drawMs)}, simulating ${ms(this.simMs)} of ${ms(this.budget())}`),
      l('Speed', `${this.running ? (this.meter?.rate || 0).toPrecision(3) : 0} of ${simRate(this.circuit.settings).toPrecision(3)} s/s, step ${fmtSI(r.settings.dt, 's')}${s.adaptive ? `, in ${s.took || 1}` : ''}`),
      l('Circuit', `${r.components.length} parts, ${r.wires.length} wires, ${n?.elements?.length || 0} elements`), l('Matrix', `${s.size} rows (${s.nodeRows || 0} nodes), ${s.nonlinear ? 'not linear' : 'linear'}${s.lu?.nz ? `, ${s.lu.nz.length} places used` : ''}${s.error ? ', error: ' + s.error : ''}`),
      l('Undo', `${this.hIndex + 1} of ${this.history.length}`), l('Sound', Sound.streaming ? `playing, ${Sound.rate || '?'} Hz` : 'none'), l('Window', `${W} × ${innerHeight}, ${devicePixelRatio} px, ${matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse'}, ${WB.lang()}`), ...(mem ? [l('Memory', `${Math.round(mem.usedJSHeapSize / 1048576)} MB`)] : [])];
  },
  /** What has to be asked for. */
  async devSlow() {
    const l = (a, b) => `${a.padEnd(12)}${b}`, out = []; const go = async (f) => { try { out.push(await f()); } catch { /* (not in this browser) */ } };
    await go(async () => { const e = await navigator.storage.estimate(); return l('Storage', `${(e.usage / 1048576).toFixed(1)} MB used${(await navigator.storage.persisted()) ? ', lasting' : ''}`); });
    await go(async () => l('Caches', (await caches.keys()).filter((k) => k.startsWith('circuitlab-')).join(', ') || 'none')); await go(async () => l('Worker', (await navigator.serviceWorker.getRegistration())?.active?.state || 'none'));
    await go(async () => { const a = await Store.kv.get('autosave'); return l('Autosave', a ? `${Math.round(JSON.stringify(a.file).length / 1024)} KB` : 'none'); });
    for (const m of ['boards', 'stickers', 'parts']) await go(async () => l(m[0].toUpperCase() + m.slice(1), await WB.gallery.dev.state(m))); return out;
  },
  devOverlay(on) {
    clearInterval(this.devHudT); this.devHud?.remove(); this.devHud = null; if (!on) return; const d = this.devHud = document.createElement('pre'); d.className = 'dev-hud'; d.dataset.l10n = 'off'; document.body.appendChild(d);
    const show = () => { d.textContent = this.devFacts().slice(1, 5).join('\n'); }; show(); this.devHudT = setInterval(show, 500);
  },
  devUntranslated() {
    if (WB.lang() === 'en') { this.toast('Choose another language first'); return; } const all = new Set(), w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { const n = w.currentNode, t = (n.__en ?? n.nodeValue).trim(); if (t.length > 2 && /[a-z]{2}/i.test(t) && !n.parentElement.closest('[data-l10n="off"], script, style, code, pre, #nv-log') && n.nodeValue.trim() === t) all.add(t); }
    console.log([...all].join('\n')); navigator.clipboard?.writeText([...all].join('\n')).catch(() => {}); this.toast(`${all.size} texts`);
  },
  /** A copy of a circuit run for so many ms: { n steps, ms, x: circuit time for each second }. */
  devTime(d, most) {
    try {
      const c = JSON.parse(JSON.stringify({ components: d.components, wires: d.wires, settings: d.settings })), s = new Simulator(), dt = c.settings.dt; s.dt = dt; setLogicLevels(c.settings); if (c.settings.fixed) s.adaptive = false; s.setNetlist(buildNetlist(c));
      let n = 0; const t0 = performance.now(); while (performance.now() - t0 < most) for (let k = 0; k < 16; k++, n++) if (!s.step(true)) return { error: s.error || 'failed', n }; const ms = performance.now() - t0; return { n, ms, x: (n * dt * 1000) / ms };
    } catch (e) { return { error: String(e?.message || e) }; } finally { setLogicLevels(this.root.settings); }
  },
  async devBench(out) {
    const rows = [], was = this.running; this.setRunning(false);
    for (const [i, e] of EXAMPLES.entries()) { if (!this.devStop) break; const d = this.exampleData(e), r = this.devTime(d, 60); rows.push({ name: e.name, r, k: r.error ? -1 : r.x / simRate(d.settings) }); out.textContent = `${i + 1} of ${EXAMPLES.length}: ${e.name}`; await new Promise((f) => setTimeout(f, 0)); }
    rows.sort((a, b) => a.k - b.k); out.textContent = rows.map(({ name, r, k }) => `${r.error ? 'ERROR' : (k.toPrecision(2) + '×').padEnd(8)} ${name}${r.error ? ': ' + r.error : ''}`).join('\n'); this.devRows = rows; this.setRunning(was);
  },
};
