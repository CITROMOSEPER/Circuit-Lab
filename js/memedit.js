'use strict';
// The contents of a RAM or a ROM (js/digital.js), in a window like Logisim's hex editor: every word in
// a table, addresses down the side. Click a word and type its new value in hexadecimal (digits go in
// from the right, and once it is full the next word is taken), or use the value field (handy with a
// finger). Open… reads, and Save… writes, the memory image formats Logisim reads and writes; Clear…
// sets every word to 0, after asking. A RAM shows its words as the simulation has them, live.
//
// What is edited is kept in the part (its contents, saved with the circuit): a ROM's words, a RAM's
// words when the simulation starts or is reset.

const MEM_FORMATS = ['v3.0 hex words addressed', 'v3.0 hex words', 'v3.0 hex bytes addressed', 'v3.0 hex bytes', 'v2.0 raw', 'Intel HEX', 'binary (big-endian)', 'binary (little-endian)'];
const MEM_ROW_H = 24;

/* Memory image files: read (any of the formats, which the text says itself; raw bytes as the binary
   format chosen) and written. Words wider than a byte are split little-endian in the byte formats. */
const MemFile = {
  parse(bytes, w, n, fmt) {
    const B = Math.max(1, Math.ceil(w / 8)), big = w > 32, mask = wmask(w), out = memArray(n, w), fit = big ? (v) => BigInt(v) & mask : (v) => v % (mask + 1);
    const fromBytes = (arr, le) => {
      for (let i = 0; i < n && i * B < arr.length; i++) {
        let v = big ? 0n : 0;
        for (let k = 0; k < B; k++) { const b = arr[i * B + k] ?? 0; v = big ? (le ? v | (BigInt(b) << BigInt(8 * k)) : (v << 8n) | BigInt(b)) : le ? v + b * 2 ** (8 * k) : v * 256 + b; }
        out[i] = fit(v);
      }
      return out;
    };
    let text = true;
    for (let i = 0; i < bytes.length && i < 8192; i++) { const b = bytes[i]; if (b === 0 || (b < 9) || (b > 13 && b < 32) || b === 127) { text = false; break; } }
    if (!text || fmt.startsWith('binary')) return fromBytes(bytes, fmt === 'binary (little-endian)');
    const lines = new TextDecoder().decode(bytes).split(/\r?\n/).map((l) => l.replace(/#.*/, '').trim());
    const first = lines.findIndex((l) => l), head = first >= 0 ? lines[first] : '';
    const bad = () => { throw new Error('That isn’t a memory image Circuit Lab can read'); };
    const hex = (t) => { if (!/^[0-9a-fA-F]+$/.test(t)) bad(); return parseInt(t, 16); }, word = (t) => (big ? (hex(t), BigInt('0x' + t)) : hex(t));
    const words = (toks, at, put) => {
      for (const t of toks) {
        const m = t.match(/^(\d+)\*([0-9a-fA-F]+)$/);
        if (m) { const v = word(m[2]); for (let k = 0; k < +m[1] && at < n; k++) put(at++, v); }
        else put(at++, word(t));
      }
      return at;
    };
    const putWord = (i, v) => { if (i < n) out[i] = fit(v); };
    const toks = (l) => l.split(/[\s,;]+/).filter(Boolean);
    if (head.startsWith(':')) {                                 // Intel HEX
      const mem = [];
      let base = 0;
      for (const l of lines) {
        if (!l.startsWith(':')) continue;
        const b = (l.slice(1).match(/../g) || []).map((x) => hex(x)), len = b[0], addr = b[1] * 256 + b[2], type = b[3], data = b.slice(4, 4 + len);
        if (type === 0) data.forEach((v, k) => { mem[base + addr + k] = v; });
        else if (type === 2) base = (data[0] * 256 + data[1]) * 16;
        else if (type === 4) base = (data[0] * 256 + data[1]) * 65536;
        else if (type === 1) break;
      }
      return fromBytes(mem, true);
    }
    const body = /^v\d/i.test(head) ? lines.slice(first + 1) : lines;
    const m3 = head.match(/^v3\.0 hex (words|bytes)( addressed)?/i);
    if (m3 && m3[1].toLowerCase() === 'bytes') {
      const mem = [];
      let at = 0;
      for (const l of body) {
        if (!l) continue;
        let rest = l;
        if (m3[2]) { const k = l.indexOf(':'); if (k < 0) bad(); at = hex(l.slice(0, k).trim()); rest = l.slice(k + 1); }
        for (const t of toks(rest)) {
          const m = t.match(/^(\d+)\*([0-9a-fA-F]+)$/);
          if (m) { const v = hex(m[2]); for (let k = 0; k < +m[1]; k++) mem[at++] = v; } else mem[at++] = hex(t);
        }
      }
      return fromBytes(mem, true);
    }
    if (m3 && m3[2]) {
      for (const l of body) {
        if (!l) continue;
        const k = l.indexOf(':');
        if (k < 0) bad();
        words(toks(l.slice(k + 1)), hex(l.slice(0, k).trim()), putWord);
      }
      return out;
    }
    words(toks(body.join(' ')), 0, putWord);                    // v3.0 hex words, v2.0 raw, or just the words
    return out;
  },

  write(a, w, addrBits, fmt) {
    const d = Math.max(1, Math.ceil(w / 4)), B = Math.max(1, Math.ceil(w / 8)), ad = Math.max(1, Math.ceil(addrBits / 4));
    const hx = (v, k = d) => v.toString(16).padStart(k, '0');
    let end = a.length;
    while (end > 0 && !a[end - 1]) end--;
    const bytes = (count, le) => {
      const out = new Uint8Array(count * B);
      for (let i = 0; i < count; i++) for (let k = 0; k < B; k++) out[i * B + (le ? k : B - 1 - k)] = w > 32 ? Number((a[i] >> BigInt(8 * k)) & 255n) : Math.floor(a[i] / 2 ** (8 * k)) & 255;
      return out;
    };
    const rows = (vals, per, fn) => { const L = []; for (let i = 0; i < vals.length; i += per) { const r = vals.slice(i, i + per); if (fn) { const s = fn(r, i); if (s) L.push(s); } else L.push(r.join(' ')); } return L; };
    const text = (lines, ext = 'txt') => ({ data: lines.join('\n') + '\n', ext, mime: 'text/plain' });
    switch (fmt) {
      case 'v3.0 hex words addressed':
        return text(['v3.0 hex words addressed', ...rows([...a.subarray(0, end)], 16, (r, i) => (r.some((v) => v) ? `${hx(i, ad)}: ${r.map((v) => hx(v)).join(' ')}` : ''))]);
      case 'v3.0 hex words':
        return text(['v3.0 hex words', ...rows([...a.subarray(0, end)].map((v) => hx(v)), 16)]);
      case 'v3.0 hex bytes addressed': {
        const b = bytes(end, true), bd = Math.max(ad, Math.ceil(Math.log2(Math.max(2, a.length * B)) / 4));
        return text(['v3.0 hex bytes addressed', ...rows([...b], 16, (r, i) => (r.some((v) => v) ? `${hx(i, bd)}: ${r.map((v) => hx(v, 2)).join(' ')}` : ''))]);
      }
      case 'v3.0 hex bytes':
        return text(['v3.0 hex bytes', ...rows([...bytes(end, true)].map((v) => hx(v, 2)), 16)]);
      case 'v2.0 raw':
        return text(['v2.0 raw', ...memToText(a, w).toLowerCase().split('\n').filter(Boolean)]);
      case 'Intel HEX': {
        const b = bytes(end, true), L = [];
        const rec = (addr, type, data) => {
          const all = [data.length, (addr >> 8) & 255, addr & 255, type, ...data];
          L.push(':' + all.map((v) => hx(v, 2)).join('').toUpperCase() + hx((256 - (all.reduce((s, v) => s + v, 0) & 255)) & 255, 2).toUpperCase());
        };
        let page = 0;
        for (let i = 0; i < b.length; i += 16) {
          if (Math.floor(i / 65536) !== page) { page = Math.floor(i / 65536); rec(0, 4, [(page >> 8) & 255, page & 255]); }
          rec(i & 0xffff, 0, [...b.subarray(i, Math.min(i + 16, b.length))]);
        }
        rec(0, 1, []);
        return text(L, 'hex');
      }
      default:
        return { data: bytes(a.length, fmt === 'binary (little-endian)'), ext: 'bin', mime: 'application/octet-stream' };
    }
  },
};

const MemEdit = {
  app: null, c: null, sel: 0, typed: 0, timer: 0, built: false,

  open(app, c) {
    this.app = app; this.c = c; this.sel = 0; this.typed = 0;
    if (!this.built) this.build();
    const t = TYPES[c.type];
    $('#me-title').textContent = c.name ? `${c.name} · ${t.name}` : t.name;
    const size = 2n ** BigInt(addrBits(c));
    $('#me-sub').textContent = `${size} × ${this.w()} bits` + (size > this.n() ? ` · the first ${this.n()} are shown` : '');
    $('#me-rows').style.height = Math.ceil(this.n() / this.cols()) * MEM_ROW_H + 'px';
    $('#me-rows').style.width = '';
    $('#me-scroll').scrollTop = 0;
    app.openSheet('#memedit', '#me-scroll');
    this.render();
    clearInterval(this.timer);
    this.timer = setInterval(() => {                         // (a RAM's words change as it runs)
      if (!$('#memedit').classList.contains('open')) { clearInterval(this.timer); return; }
      if (this.c.type === 'ram' && this.app.running) this.render();
    }, 250);
  },
  n() { return memShown(this.c); },
  w() { return W8(this.c); },
  cols() { const w = this.w(); return w <= 8 ? 16 : w <= 16 ? 8 : 4; },
  digits() { return Math.max(1, Math.ceil(this.w() / 4)); },
  words() { return memWords(this.c, this.app.elOf(this.c)); },

  /** Put the words in the part (and in a running RAM), as one undo step a moment later. */
  store(a) {
    const el = this.app.elOf(this.c);
    if (this.c.type === 'ram' && el?.st && a !== el.st.mem) { const m = el.st.mem; if (!memFits(m, this.c)) { this.c.props.data = memToText(a, this.w()); el.st.mem = memFromText(this.c); } else if (m instanceof BigMem) m.put(a); else m.set(a); }
    this.c.props.data = memToText(a, this.w());
    this.app.commitSoon ? this.app.commitSoon() : this.app.commit();
    this.render();
  },
  setWord(i, v) {
    const a = this.words();
    a[i] = this.w() > 32 ? BigInt(v) & wmask(this.w()) : (v >>> 0) % (wmask(this.w()) + 1);
    this.store(a);
  },

  build() {
    this.built = true;
    const sc = $('#me-scroll');
    sc.addEventListener('scroll', () => { this.render(); this.flashBar(); });
    this.buildBar();
    $('#me-rows').addEventListener('pointerdown', (e) => {
      const cell = e.target.closest('[data-i]');
      if (!cell) return;
      this.select(+cell.dataset.i);
      sc.focus({ preventScroll: true });
    });
    sc.addEventListener('keydown', (e) => this.key(e));
    const val = $('#me-val');
    val.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { this.fromField(); this.select(this.sel + 1); val.select(); } if (e.key === 'Escape') val.blur(); };
    val.onchange = () => this.fromField();
    // The address field: type one (hexadecimal) and the table goes there, that word selected.
    const at = $('#me-at');
    const go = () => {
      const t = at.value.trim().replace(/^0x/i, '');
      if (/^[0-9a-fA-F]+$/.test(t)) this.select(parseInt(t, 16), true);
      else this.render();
    };
    at.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') { go(); at.select(); } if (e.key === 'Escape') at.blur(); };
    at.onchange = go;
    at.onfocus = () => at.select();
    $('#me-clear').onclick = async () => {
      const ok = await this.app.ask('Clear this memory? Every word becomes 0.', { ok: 'Clear', danger: true });
      if (ok !== true) return;
      const m = this.app.elOf(this.c)?.st?.mem;
      if (this.c.type === 'ram' && m instanceof BigMem) m.clear();             // (also what isn't shown)
      this.store(memArray(this.n(), this.w()));
      this.app.toast('Memory cleared', 'Undo', () => { this.app.undo(); this.render(); }, 5000);
    };
    const fmt = this.app.dropdown(MEM_FORMATS.map((f) => ({ value: f, label: f })), this.fmt(), (f) => { this.app.settings.memFormat = f; this.app.saveSettings(); });
    fmt.classList.add('me-fmt');
    $('#me-fmt-host').appendChild(fmt);
    $('#me-open').onclick = () => $('#me-file').click();
    $('#me-file').onchange = async (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      try {
        const a = MemFile.parse(new Uint8Array(await f.arrayBuffer()), this.w(), this.n(), this.fmt());
        this.store(a);
        this.app.toast(`Opened “${f.name}”`);
      } catch (err) { this.app.toast(err.message || String(err)); }
    };
    $('#me-save').onclick = async () => {
      const f = MemFile.write(this.words(), this.w(), Math.log2(this.n()), this.fmt());
      const name = `${this.c.name || this.c.type}.${f.ext}`;
      await this.app.saveBlob(new Blob([f.data], { type: f.mime }), name, 'Memory image', f.ext);
    };
  },
  /* The scroller: a slim thumb over the table, as on a Mac: shown while scrolling or pointing at the
     table, dragged to scroll, the track clicked for a page. */
  buildBar() {
    const sc = $('#me-scroll'), track = $('#me-track'), thumb = $('#me-thumb');
    thumb.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      thumb.setPointerCapture(e.pointerId);
      track.classList.add('drag');
      const y0 = e.clientY, s0 = sc.scrollTop, th = thumb.offsetHeight, room = Math.max(1, track.clientHeight - th), max = sc.scrollHeight - sc.clientHeight;
      const move = (ev) => { sc.scrollTop = s0 + ((ev.clientY - y0) / room) * max; };
      const up = () => { track.classList.remove('drag'); thumb.removeEventListener('pointermove', move); thumb.removeEventListener('pointerup', up); thumb.removeEventListener('pointercancel', up); };
      thumb.addEventListener('pointermove', move); thumb.addEventListener('pointerup', up); thumb.addEventListener('pointercancel', up);
    });
    track.addEventListener('pointerdown', (e) => {
      if (e.target !== track) return;
      const r = thumb.getBoundingClientRect();
      sc.scrollTop += (e.clientY < r.top ? -1 : 1) * sc.clientHeight * 0.9;
    });
    new ResizeObserver(() => this.placeBar()).observe(sc);
  },
  placeBar() {
    const sc = $('#me-scroll'), track = $('#me-track'), thumb = $('#me-thumb');
    const H = track.clientHeight, ratio = sc.clientHeight / Math.max(1, sc.scrollHeight);
    track.hidden = ratio >= 1;
    if (ratio >= 1) return;
    const th = Math.max(28, H * ratio), max = sc.scrollHeight - sc.clientHeight;
    thumb.style.height = th + 'px';
    thumb.style.top = ((H - th) * (max ? sc.scrollTop / max : 0)) + 'px';
  },
  flashBar() {
    const track = $('#me-track');
    track.classList.add('on');
    clearTimeout(this.barT);
    this.barT = setTimeout(() => track.classList.remove('on'), 900);
  },
  fmt() { return MEM_FORMATS.includes(this.app.settings.memFormat) ? this.app.settings.memFormat : MEM_FORMATS[0]; },
  fromField() {
    const t = $('#me-val').value.trim().replace(/^0x/i, '');
    if (!t) return;
    if (!/^[0-9a-fA-F]+$/.test(t)) { $('#me-val').value = this.hex(this.words()[this.sel]); return; }
    this.setWord(this.sel, this.w() > 32 ? BigInt('0x' + t) : parseInt(t, 16));
  },
  hex(v, k = this.digits()) { return (typeof v === 'bigint' ? v : v >>> 0).toString(16).toUpperCase().padStart(k, '0'); },

  select(i, centre = false) {
    this.sel = clamp(i, 0, this.n() - 1); this.typed = 0;
    // keep it in view (gone to from the address field: in the middle)
    const sc = $('#me-scroll'), row = Math.floor(this.sel / this.cols()), y = row * MEM_ROW_H;
    if (centre) sc.scrollTop = y - (sc.clientHeight - MEM_ROW_H) / 2;
    else if (y < sc.scrollTop) sc.scrollTop = y;
    else if (y + MEM_ROW_H > sc.scrollTop + sc.clientHeight) sc.scrollTop = y + MEM_ROW_H - sc.clientHeight;
    this.render();
  },
  key(e) {
    e.stopPropagation();                         // (the board's shortcuts stay out of it)
    const k = e.key, cols = this.cols();
    if (/^[0-9a-fA-F]$/.test(k) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const a = this.words(), d = parseInt(k, 16);
      const v = !this.typed ? d : this.w() > 32 ? a[this.sel] * 16n + BigInt(d) : a[this.sel] * 16 + d;
      this.typed++;
      const full = this.typed >= this.digits(), at = this.sel;
      this.setWord(at, v);
      if (full) this.select(at + 1);
      return;
    }
    const move = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols, Enter: 1, Tab: e.shiftKey ? -1 : 1, PageDown: cols * 16, PageUp: -cols * 16 }[k];
    if (move) { e.preventDefault(); this.select(this.sel + move); return; }
    if (k === 'Home') { e.preventDefault(); this.select(0); return; }
    if (k === 'End') { e.preventDefault(); this.select(this.n() - 1); return; }
    if (k === 'Backspace') { e.preventDefault(); const v = this.words()[this.sel]; this.setWord(this.sel, typeof v === 'bigint' ? v >> 4n : Math.floor(v / 16)); this.typed = Math.max(0, this.typed - 1); return; }
    if (k === 'Delete') { e.preventDefault(); this.setWord(this.sel, 0); this.typed = 0; return; }
    if (k === 'Escape') { e.preventDefault(); this.app.closeSheet('#memedit'); }
  },

  /** Only the rows in view are made (a memory may have 65 536 words). */
  render() {
    if (!this.c) return;
    const sc = $('#me-scroll'), host = $('#me-rows'), a = this.words(), cols = this.cols(), n = this.n();
    const ad = Math.max(2, Math.ceil(Math.log2(n) / 4));
    const r0 = Math.max(0, Math.floor(sc.scrollTop / MEM_ROW_H) - 4), r1 = Math.min(Math.ceil(n / cols), Math.ceil((sc.scrollTop + (sc.clientHeight || 400)) / MEM_ROW_H) + 4);
    let html = '';
    for (let r = r0; r < r1; r++) {
      html += `<div class="me-row" style="top:${r * MEM_ROW_H}px"><span class="me-addr">${this.hex(r * cols, ad)}</span>`;
      for (let j = 0; j < cols; j++) {
        const i = r * cols + j;
        if (i >= n) break;
        html += `<span data-i="${i}" class="me-w${i === this.sel ? ' sel' : ''}${a[i] ? '' : ' zero'}">${this.hex(a[i])}</span>`;
      }
      html += '</div>';
    }
    host.innerHTML = html;
    if (host.firstChild) host.style.width = host.firstChild.offsetWidth + 'px';     // (the rows are placed absolutely: the table's width, for centring it)
    this.placeBar();
    const at = $('#me-at');
    if (document.activeElement !== at) at.value = this.hex(this.sel, ad);
    const val = $('#me-val');
    if (document.activeElement !== val) val.value = this.hex(a[this.sel]);
  },
};
