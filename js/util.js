'use strict';
// Namespace shared with the modules ported from Whiteboard (p2p.js, qr.js, pdf.js).
window.WB = window.WB || {};
// Shared helpers: SI formatting/parsing, springs, ids.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

let idCounter = 0;
const uid = () =>
  Date.now().toString(36).slice(-4) + (idCounter++).toString(36) + Math.random().toString(36).slice(2, 6);

const rmQuery = matchMedia('(prefers-reduced-motion: reduce)');
const reducedMotion = { value: rmQuery.matches };
rmQuery.addEventListener?.('change', (e) => (reducedMotion.value = e.matches));

const PREFIX = [
  [1e12, 'T'], [1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''],
  [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f'],
];

/** Format a number with an SI prefix: 4700 -> "4.7 kΩ" */
function fmtSI(v, unit = '', digits = 3, space = true) {
  if (v === undefined || v === null || !Number.isFinite(v)) return '—';
  const sp = space ? ' ' : '';
  const a = Math.abs(v);
  if (a < 1e-15) return `0${sp}${unit}`;
  for (let i = 0; i < PREFIX.length; i++) {
    const [m, p] = PREFIX[i];
    if (a >= m * 0.99995 || i === PREFIX.length - 1) {
      let s = Number((v / m).toPrecision(digits));
      if (Math.abs(s) >= 1000 && i > 0) {
        s = Number((v / PREFIX[i - 1][0]).toPrecision(digits));
        return `${s}${sp}${PREFIX[i - 1][1]}${unit}`;
      }
      return `${s}${sp}${p}${unit}`;
    }
  }
  return String(v);
}

/** Compact editable form: 4700 -> "4.7k" */
const fmtEdit = (v) => fmtSI(v, '', 6, false);

const MULT = { T: 1e12, G: 1e9, M: 1e6, meg: 1e6, Meg: 1e6, MEG: 1e6, k: 1e3, K: 1e3, m: 1e-3, u: 1e-6, 'µ': 1e-6, 'μ': 1e-6, n: 1e-9, p: 1e-12, f: 1e-15 };

/** Parse "4.7k", "10u", "100n", "2.2Meg", "1e-3" */
function parseSI(s) {
  if (typeof s === 'number') return s;
  s = String(s).trim().replace(',', '.');
  const m = s.match(/^([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)\s*(meg|Meg|MEG|[TGMkKmuµμnpf])?/);
  if (!m) return NaN;
  let v = parseFloat(m[1]);
  if (m[2]) v *= MULT[m[2]];
  return v;
}

function fmtTime(t) {
  if (t < 1e-3) return fmtSI(t, 's');
  if (t < 60) return `${t.toFixed(t < 1 ? 3 : 2)} s`;
  const m = Math.floor(t / 60);
  return `${m}:${(t - m * 60).toFixed(1).padStart(4, '0')}`;
}

/**
 * Spring with Apple-style parameters (damping ratio + response in seconds).
 * Always animates from the current value and keeps velocity on retarget,
 * so it can be interrupted at any moment.
 */
class Spring {
  constructor(value = 0, { response = 0.35, damping = 1 } = {}) {
    this.value = value;
    this.target = value;
    this.velocity = 0;
    this.configure(response, damping);
  }
  configure(response, damping) {
    this.k = (2 * Math.PI / response) ** 2;
    this.c = (4 * Math.PI * damping) / response;
  }
  set(v) { this.value = this.target = v; this.velocity = 0; }
  to(target, velocity) {
    this.target = target;
    if (velocity !== undefined) this.velocity = velocity;
    if (reducedMotion.value) this.set(target);
  }
  get done() {
    return Math.abs(this.value - this.target) < 1e-3 && Math.abs(this.velocity) < 1e-2;
  }
  step(dt) {
    if (this.done) { this.value = this.target; this.velocity = 0; return false; }
    dt = Math.min(dt, 0.05);
    const n = Math.max(1, Math.ceil(dt / 0.004));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      const a = -this.k * (this.value - this.target) - this.c * this.velocity;
      this.velocity += a * h;
      this.value += this.velocity * h;
    }
    return true;
  }
}

/** Apple's momentum projection (decelerationRate per ms). */
const project = (v, d = 0.998) => (v / 1000) * d / (1 - d);

/** Rubber-band resistance past a boundary. */
const rubberband = (over, dim, c = 0.55) => (over * dim * c) / (dim + c * Math.abs(over));

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
