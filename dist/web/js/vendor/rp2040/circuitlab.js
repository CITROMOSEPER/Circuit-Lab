'use strict';
/* Circuit Lab's part of the Raspberry Pi Pico: a fast processor loop, the boot ROM's routines, the programmable I/O in time, I²C, and
   putting a program on it. It runs rp2040js.js with the firmware in firmware.js. MIT, as Circuit Lab. */

/* ---------- Circuit Lab: the processor, fast ----------
   The same instructions and the same cycles as CortexM0Core.executeInstruction, about six times as fast: a switch on the
   instruction's upper byte, the flags and the program counter in local variables, memory read straight from its arrays.
   What is rare (and whatever isn't here) is still done by executeInstruction itself. */
class PicoClock {
  constructor() { this.t = new Float64Array(1); this.nextAlarm = null; }
  get nanos() { return this.t[0]; }
  get micros() { return this.t[0] / 1000; }
  createAlarm(callback) {
    const clock = this;
    return { next: null, nanos: 0, scheduled: false, callback, schedule(d) { if (this.scheduled) this.cancel(); clock.link(d, this); }, cancel() { clock.unlink(this); this.scheduled = false; } };
  }
  link(d, alarm) {
    alarm.nanos = this.t[0] + d; alarm.scheduled = true;
    let a = this.nextAlarm, last = null;
    while (a && a.nanos <= alarm.nanos) { last = a; a = a.next; }
    alarm.next = a; if (last) last.next = alarm; else this.nextAlarm = alarm;
  }
  unlink(alarm) {
    for (let a = this.nextAlarm, last = null; a; last = a, a = a.next) if (a === alarm) { if (last) last.next = a.next; else this.nextAlarm = a.next; return; }
  }
  /** On to a time: the alarms before it go off, each at its own. */
  to(nanos) {
    for (let a; (a = this.nextAlarm) && a.nanos <= nanos;) { this.nextAlarm = a.next; a.scheduled = false; if (a.nanos > this.t[0]) this.t[0] = a.nanos; a.callback(); }
    if (nanos > this.t[0]) this.t[0] = nanos;
  }
  tick(d) { this.to(this.t[0] + d); }
}

/** What a memory access takes more than one cycle, by its address. */
const picoIo = (a, write) => { const k = a >>> 28; return k === 13 ? 0 : k === 4 ? (write ? 4 : 3) : 1; };
/** Runs to the time `end` (ns), or until a pin changed (rp.look): true when it did. */
function picoRun(rp, end) {
  const core = rp.core, clock = rp.clock, t = clock.t;
  while (t[0] < end && !rp.look) {
    if (core.interruptsUpdated && core.checkForInterrupts()) core.waiting = false;
    if (core.waiting) { const a = clock.nextAlarm; clock.to(a && a.nanos < end ? a.nanos : end); continue; }
    picoSteps(rp, end);
  }
  return rp.look;
}
/* A stretch of instructions: to the time, to the next alarm, or to an instruction that touched anything but memory. Everything here is in
   local variables that no other function sees: that is what makes it fast. */
function picoSteps(rp, end) {
  const core = rp.core, clock = rp.clock, t = clock.t, U = core.registers, R = rp.regs ||= new Int32Array(U.buffer), ram8 = rp.sram, flash8 = rp.flash;
  const ram16 = rp.ram16 ||= new Uint16Array(ram8.buffer), ram32 = rp.ram32 ||= new Int32Array(ram8.buffer), flash16 = rp.flash16, flash32 = rp.flash32 ||= new Int32Array(flash8.buffer);
  const RAM = ram8.length, FLASH = flash8.length, t0 = t[0], hz = rp.clkSys, ns = 1e9 / hz, al = clock.nextAlarm;
  let stop = Math.min(1e9, Math.max(1, Math.ceil(((al && al.nanos < end ? al.nanos : end) - t0) / ns - 1e-9))) | 0;
  let pc = U[15] & ~1, nf = core.N ? -1 : 0, zf = core.Z ? 0 : 1, cf = core.C ? 1 : 0, vf = core.V ? 1 : 0, cyc = 0, rare = false, exc = 0, op = 0;
  while (cyc < stop) {
      let i = (pc - 0x10000000) >>> 0;
      if (i < FLASH) op = flash16[i >>> 1];
      else if ((i = (pc - 0x20000000) >>> 0) < RAM) op = ram16[i >>> 1];
      else { rare = true; break; }
      pc = (pc + 2) | 0;
      switch (op >>> 8) {
        case 0x00: case 0x01: case 0x02: case 0x03: case 0x04: case 0x05: case 0x06: case 0x07: { const n = (op >>> 6) & 31, x = R[(op >>> 3) & 7] | 0; if (n) cf = (x >>> (32 - n)) & 1; R[op & 7] = nf = zf = x << n; cyc++; break; }
        case 0x08: case 0x09: case 0x0a: case 0x0b: case 0x0c: case 0x0d: case 0x0e: case 0x0f: { const n = (op >>> 6) & 31, x = R[(op >>> 3) & 7] | 0; cf = (x >>> (n ? n - 1 : 31)) & 1; R[op & 7] = nf = zf = n ? (x >>> n) | 0 : 0; cyc++; break; }
        case 0x10: case 0x11: case 0x12: case 0x13: case 0x14: case 0x15: case 0x16: case 0x17: { const n = (op >>> 6) & 31, x = R[(op >>> 3) & 7] | 0; cf = (x >>> (n ? n - 1 : 31)) & 1; R[op & 7] = nf = zf = x >> (n || 31); cyc++; break; }
        case 0x18: case 0x19: { const a = R[(op >>> 3) & 7] | 0, b = R[(op >>> 6) & 7] | 0, r = (a + b) | 0; cf = (r >>> 0) < (a >>> 0) ? 1 : 0; vf = ((a ^ r) & (b ^ r)) < 0 ? 1 : 0; R[op & 7] = nf = zf = r; cyc++; break; }
        case 0x1a: case 0x1b: { const a = R[(op >>> 3) & 7] | 0, b = R[(op >>> 6) & 7] | 0, r = (a - b) | 0; cf = (a >>> 0) >= (b >>> 0) ? 1 : 0; vf = ((a ^ b) & (a ^ r)) < 0 ? 1 : 0; R[op & 7] = nf = zf = r; cyc++; break; }
        case 0x1c: case 0x1d: { const a = R[(op >>> 3) & 7] | 0, b = (op >>> 6) & 7, r = (a + b) | 0; cf = (r >>> 0) < (a >>> 0) ? 1 : 0; vf = ((a ^ r) & (b ^ r)) < 0 ? 1 : 0; R[op & 7] = nf = zf = r; cyc++; break; }
        case 0x1e: case 0x1f: { const a = R[(op >>> 3) & 7] | 0, b = (op >>> 6) & 7, r = (a - b) | 0; cf = (a >>> 0) >= b ? 1 : 0; vf = ((a ^ b) & (a ^ r)) < 0 ? 1 : 0; R[op & 7] = nf = zf = r; cyc++; break; }
        case 0x20: case 0x21: case 0x22: case 0x23: case 0x24: case 0x25: case 0x26: case 0x27: R[(op >>> 8) & 7] = nf = zf = op & 255; cyc++; break;
        case 0x28: case 0x29: case 0x2a: case 0x2b: case 0x2c: case 0x2d: case 0x2e: case 0x2f: { const a = R[(op >>> 8) & 7] | 0, b = op & 255, r = (a - b) | 0; cf = (a >>> 0) >= b ? 1 : 0; vf = ((a ^ b) & (a ^ r)) < 0 ? 1 : 0; nf = zf = r; cyc++; break; }
        case 0x30: case 0x31: case 0x32: case 0x33: case 0x34: case 0x35: case 0x36: case 0x37: { const d = (op >>> 8) & 7, a = R[d] | 0, b = op & 255, r = (a + b) | 0; cf = (r >>> 0) < (a >>> 0) ? 1 : 0; vf = ((a ^ r) & (b ^ r)) < 0 ? 1 : 0; R[d] = nf = zf = r; cyc++; break; }
        case 0x38: case 0x39: case 0x3a: case 0x3b: case 0x3c: case 0x3d: case 0x3e: case 0x3f: { const d = (op >>> 8) & 7, a = R[d] | 0, b = op & 255, r = (a - b) | 0; cf = (a >>> 0) >= b ? 1 : 0; vf = ((a ^ b) & (a ^ r)) < 0 ? 1 : 0; R[d] = nf = zf = r; cyc++; break; }
        case 0x40: case 0x41: case 0x42: case 0x43: {
          const d = op & 7, a = R[d] | 0, b = R[(op >>> 3) & 7] | 0; cyc++;
          switch ((op >>> 6) & 15) {
            case 0: R[d] = nf = zf = a & b; break;
            case 1: R[d] = nf = zf = a ^ b; break;
            case 2: { const n = b & 255; if (n) cf = n <= 32 ? (n === 32 ? a & 1 : (a >>> (32 - n)) & 1) : 0; R[d] = nf = zf = n >= 32 ? 0 : a << n; break; }
            case 3: { const n = b & 255; if (n) cf = n <= 32 ? (a >>> (n - 1)) & 1 : 0; R[d] = nf = zf = n >= 32 ? 0 : (a >>> n) | 0; break; }
            case 4: { const n = Math.min(b & 255, 32); if (n) cf = (a >>> (n - 1)) & 1; R[d] = nf = zf = n >= 32 ? a >> 31 : a >> n; break; }
            case 5: { const s = (a >>> 0) + (b >>> 0) + cf, r = s | 0; vf = ((a ^ r) & (b ^ r)) < 0 ? 1 : 0; cf = s > 4294967295 ? 1 : 0; R[d] = nf = zf = r; break; }
            case 6: { const s = (a >>> 0) - (b >>> 0) - (1 - cf), r = s | 0; vf = ((a ^ b) & (a ^ r)) < 0 ? 1 : 0; cf = s >= 0 ? 1 : 0; R[d] = nf = zf = r; break; }
            case 7: { const n = b & 255, k = n & 31, r = k ? (a >>> k) | (a << (32 - k)) : a; if (n) cf = r < 0 ? 1 : 0; R[d] = nf = zf = r; break; }
            case 8: nf = zf = a & b; break;
            case 9: { const r = -b | 0; cf = b === 0 ? 1 : 0; vf = (b & r) < 0 ? 1 : 0; R[d] = nf = zf = r; break; }
            case 10: { const r = (a - b) | 0; cf = (a >>> 0) >= (b >>> 0) ? 1 : 0; vf = ((a ^ b) & (a ^ r)) < 0 ? 1 : 0; nf = zf = r; break; }
            case 11: { const r = (a + b) | 0; cf = (r >>> 0) < (a >>> 0) ? 1 : 0; vf = ((a ^ r) & (b ^ r)) < 0 ? 1 : 0; nf = zf = r; break; }
            case 12: R[d] = nf = zf = a | b; break;
            case 13: R[d] = nf = zf = Math.imul(a, b); break;
            case 14: R[d] = nf = zf = a & ~b; break;
            default: R[d] = nf = zf = ~b;
          }
          break;
        }
        case 0x44: { const m = (op >>> 3) & 15, d = ((op >>> 4) & 8) | (op & 7), b = m === 15 ? pc + 2 : R[m]; cyc++; if (d === 15) { pc = (pc + 2 + b) & ~1; cyc++; } else R[d] = d === 13 ? (R[13] + b) & ~3 : R[d] + b; break; }
        case 0x45: { const a = R[((op >>> 4) & 8) | (op & 7)] | 0, m = (op >>> 3) & 15, b = (m === 15 ? pc + 2 : R[m]) | 0, r = (a - b) | 0; cf = (a >>> 0) >= (b >>> 0) ? 1 : 0; vf = ((a ^ b) & (a ^ r)) < 0 ? 1 : 0; nf = zf = r; cyc++; break; }
        case 0x46: { const m = (op >>> 3) & 15, d = ((op >>> 4) & 8) | (op & 7), b = m === 15 ? pc + 2 : R[m]; cyc++; if (d === 15) { pc = b & ~1; cyc++; } else R[d] = d === 13 ? b & ~3 : b; break; }
        case 0x47: {
          const b = R[(op >>> 3) & 15];
          if (op & 128) { R[14] = pc | 1; pc = b & ~1; cyc += 2; break; }
          if ((b >>> 28) === 15) { cyc += 2; exc = b; stop = 0; break; }
          pc = b & ~1; cyc += 2; break;
        }
        case 0x48: case 0x49: case 0x4a: case 0x4b: case 0x4c: case 0x4d: case 0x4e: case 0x4f: { const a = ((((pc + 2) & ~3)) + ((op & 255) << 2)) | 0; let i = (a - 0x20000000) >>> 0; if (i < RAM) { R[(op >>> 8) & 7] = ram32[i >>> 2]; cyc += 2; } else if ((i = (a - 0x10000000) >>> 0) < FLASH) { R[(op >>> 8) & 7] = flash32[i >>> 2]; cyc += 2; } else { t[0] = t0 + cyc * ns; U[15] = pc; stop = 0; R[(op >>> 8) & 7] = rp.readUint32(a >>> 0); cyc += 1 + picoIo(a, false); } break; }
        case 0x50: case 0x51: { const a = ((R[(op >>> 3) & 7] + R[(op >>> 6) & 7])) | 0, i = (a - 0x20000000) >>> 0; if (i < RAM) { ram32[i >>> 2] = R[op & 7]; cyc += 2; } else { t[0] = t0 + cyc * ns; U[15] = pc; stop = 0; rp.writeUint32(a >>> 0, R[op & 7] >>> 0); cyc += 1 + picoIo(a, true); } break; }
        case 0x52: case 0x53: { const a = ((R[(op >>> 3) & 7] + R[(op >>> 6) & 7])) | 0, i = (a - 0x20000000) >>> 0; if (i < RAM) { ram16[i >>> 1] = R[op & 7]; cyc += 2; } else { t[0] = t0 + cyc * ns; U[15] = pc; stop = 0; rp.writeUint16(a >>> 0, R[op & 7] >>> 0); cyc += 1 + picoIo(a, true); } break; }
        case 0x54: case 0x55: { const a = ((R[(op >>> 3) & 7] + R[(op >>> 6) & 7])) | 0, i = (a - 0x20000000) >>> 0; if (i < RAM) { ram8[i] = R[op & 7]; cyc += 2; } else { t[0] = t0 + cyc * ns; U[15] = pc; stop = 0; rp.writeUint8(a >>> 0, R[op & 7] >>> 0); cyc += 1 + picoIo(a, true); } break; }
        case 0x56: case 0x57: { const a = ((R[(op >>> 3) & 7] + R[(op >>> 6) & 7])) | 0; let i = (a - 0x20000000) >>> 0; if (i < RAM) { R[op & 7] = (ram8[i] << 24) >> 24; cyc += 2; } else if ((i = (a - 0x10000000) >>> 0) < FLASH) { R[op & 7] = (flash8[i] << 24) >> 24; cyc += 2; } else { t[0] = t0 + cyc * ns; U[15] = pc; stop = 0; R[op & 7] = (rp.readUint8(a >>> 0) << 24) >> 24; cyc += 1 + picoIo(a, false); } break; }
        case 0x58: case 0x59: { const a = ((R[(op >>> 3) & 7] + R[(op >>> 6) & 7])) | 0; let i = (a - 0x20000000) >>> 0; if (i < RAM) { R[op & 7] = ram32[i >>> 2]; cyc += 2; } else if ((i = (a - 0x10000000) >>> 0) < FLASH) { R[op & 7] = flash32[i >>> 2]; cyc += 2; } else { t[0] = t0 + cyc * ns; U[15] = pc; stop = 0; R[op & 7] = rp.readUint32(a >>> 0); cyc += 1 + picoIo(a, false); } break; }
        case 0x5a: case 0x5b: { const a = ((R[(op >>> 3) & 7] + R[(op >>> 6) & 7])) | 0; let i = (a - 0x20000000) >>> 0; if (i < RAM) { R[op & 7] = ram16[i >>> 1]; cyc += 2; } else if ((i = (a - 0x10000000) >>> 0) < FLASH) { R[op & 7] = flash16[i >>> 1]; cyc += 2; } else { t[0] = t0 + cyc * ns; U[15] = pc; stop = 0; R[op & 7] = rp.readUint16(a >>> 0); cyc += 1 + picoIo(a, false); } break; }
        case 0x5c: case 0x5d: { const a = ((R[(op >>> 3) & 7] + R[(op >>> 6) & 7])) | 0; let i = (a - 0x20000000) >>> 0; if (i < RAM) { R[op & 7] = ram8[i]; cyc += 2; } else if ((i = (a - 0x10000000) >>> 0) < FLASH) { R[op & 7] = flash8[i]; cyc += 2; } else { t[0] = t0 + cyc * ns; U[15] = pc; stop = 0; R[op & 7] = rp.readUint8(a >>> 0); cyc += 1 + picoIo(a, false); } break; }
        case 0x5e: case 0x5f: { const a = ((R[(op >>> 3) & 7] + R[(op >>> 6) & 7])) | 0; let i = (a - 0x20000000) >>> 0; if (i < RAM) { R[op & 7] = (ram16[i >>> 1] << 16) >> 16; cyc += 2; } else if ((i = (a - 0x10000000) >>> 0) < FLASH) { R[op & 7] = (flash16[i >>> 1] << 16) >> 16; cyc += 2; } else { t[0] = t0 + cyc * ns; U[15] = pc; stop = 0; R[op & 7] = (rp.readUint16(a >>> 0) << 16) >> 16; cyc += 1 + picoIo(a, false); } break; }
        case 0x60: case 0x61: case 0x62: case 0x63: case 0x64: case 0x65: case 0x66: case 0x67: { const a = (R[(op >>> 3) & 7] + ((op >>> 4) & 124)) | 0, i = (a - 0x20000000) >>> 0; if (i < RAM) { ram32[i >>> 2] = R[op & 7]; cyc += 2; } else { t[0] = t0 + cyc * ns; U[15] = pc; stop = 0; rp.writeUint32(a >>> 0, R[op & 7] >>> 0); cyc += 1 + picoIo(a, true); } break; }
        case 0x68: case 0x69: case 0x6a: case 0x6b: case 0x6c: case 0x6d: case 0x6e: case 0x6f: { const a = (R[(op >>> 3) & 7] + ((op >>> 4) & 124)) | 0; let i = (a - 0x20000000) >>> 0; if (i < RAM) { R[op & 7] = ram32[i >>> 2]; cyc += 2; } else if ((i = (a - 0x10000000) >>> 0) < FLASH) { R[op & 7] = flash32[i >>> 2]; cyc += 2; } else { t[0] = t0 + cyc * ns; U[15] = pc; stop = 0; R[op & 7] = rp.readUint32(a >>> 0); cyc += 1 + picoIo(a, false); } break; }
        case 0x70: case 0x71: case 0x72: case 0x73: case 0x74: case 0x75: case 0x76: case 0x77: { const a = (R[(op >>> 3) & 7] + ((op >>> 6) & 31)) | 0, i = (a - 0x20000000) >>> 0; if (i < RAM) { ram8[i] = R[op & 7]; cyc += 2; } else { t[0] = t0 + cyc * ns; U[15] = pc; stop = 0; rp.writeUint8(a >>> 0, R[op & 7] >>> 0); cyc += 1 + picoIo(a, true); } break; }
        case 0x78: case 0x79: case 0x7a: case 0x7b: case 0x7c: case 0x7d: case 0x7e: case 0x7f: { const a = (R[(op >>> 3) & 7] + ((op >>> 6) & 31)) | 0; let i = (a - 0x20000000) >>> 0; if (i < RAM) { R[op & 7] = ram8[i]; cyc += 2; } else if ((i = (a - 0x10000000) >>> 0) < FLASH) { R[op & 7] = flash8[i]; cyc += 2; } else { t[0] = t0 + cyc * ns; U[15] = pc; stop = 0; R[op & 7] = rp.readUint8(a >>> 0); cyc += 1 + picoIo(a, false); } break; }
        case 0x80: case 0x81: case 0x82: case 0x83: case 0x84: case 0x85: case 0x86: case 0x87: { const a = (R[(op >>> 3) & 7] + ((op >>> 5) & 62)) | 0, i = (a - 0x20000000) >>> 0; if (i < RAM) { ram16[i >>> 1] = R[op & 7]; cyc += 2; } else { t[0] = t0 + cyc * ns; U[15] = pc; stop = 0; rp.writeUint16(a >>> 0, R[op & 7] >>> 0); cyc += 1 + picoIo(a, true); } break; }
        case 0x88: case 0x89: case 0x8a: case 0x8b: case 0x8c: case 0x8d: case 0x8e: case 0x8f: { const a = (R[(op >>> 3) & 7] + ((op >>> 5) & 62)) | 0; let i = (a - 0x20000000) >>> 0; if (i < RAM) { R[op & 7] = ram16[i >>> 1]; cyc += 2; } else if ((i = (a - 0x10000000) >>> 0) < FLASH) { R[op & 7] = flash16[i >>> 1]; cyc += 2; } else { t[0] = t0 + cyc * ns; U[15] = pc; stop = 0; R[op & 7] = rp.readUint16(a >>> 0); cyc += 1 + picoIo(a, false); } break; }
        case 0x90: case 0x91: case 0x92: case 0x93: case 0x94: case 0x95: case 0x96: case 0x97: { const a = (R[13] + ((op & 255) << 2)) | 0, i = (a - 0x20000000) >>> 0; if (i < RAM) { ram32[i >>> 2] = R[(op >>> 8) & 7]; cyc += 2; } else { t[0] = t0 + cyc * ns; U[15] = pc; stop = 0; rp.writeUint32(a >>> 0, R[(op >>> 8) & 7] >>> 0); cyc += 1 + picoIo(a, true); } break; }
        case 0x98: case 0x99: case 0x9a: case 0x9b: case 0x9c: case 0x9d: case 0x9e: case 0x9f: { const a = (R[13] + ((op & 255) << 2)) | 0; let i = (a - 0x20000000) >>> 0; if (i < RAM) { R[(op >>> 8) & 7] = ram32[i >>> 2]; cyc += 2; } else if ((i = (a - 0x10000000) >>> 0) < FLASH) { R[(op >>> 8) & 7] = flash32[i >>> 2]; cyc += 2; } else { t[0] = t0 + cyc * ns; U[15] = pc; stop = 0; R[(op >>> 8) & 7] = rp.readUint32(a >>> 0); cyc += 1 + picoIo(a, false); } break; }
        case 0xa0: case 0xa1: case 0xa2: case 0xa3: case 0xa4: case 0xa5: case 0xa6: case 0xa7: R[(op >>> 8) & 7] = ((pc + 2) & ~3) + ((op & 255) << 2); cyc++; break;
        case 0xa8: case 0xa9: case 0xaa: case 0xab: case 0xac: case 0xad: case 0xae: case 0xaf: R[(op >>> 8) & 7] = R[13] + ((op & 255) << 2); cyc++; break;
        case 0xb0: R[13] = op & 128 ? R[13] - ((op & 127) << 2) : R[13] + ((op & 127) << 2); cyc++; break;
        case 0xb2: { const x = R[(op >>> 3) & 7], k = (op >>> 6) & 3; R[op & 7] = k === 0 ? (x << 16) >> 16 : k === 1 ? (x << 24) >> 24 : k === 2 ? x & 65535 : x & 255; cyc++; break; }
        case 0xb4: case 0xb5: {
          let k = 0; for (let m = op & 511; m; m &= m - 1) k++;
          const a = (R[13] - 4 * k) | 0; let i = (a - 0x20000000) >>> 0;
          if (i + 4 * k > RAM) { pc -= 2; rare = true; stop = 0; break; }
          R[13] = a; i >>>= 2; cyc++;
          for (let m = op & 255, r = 0; m; m >>>= 1, r++) if (m & 1) { ram32[i++] = R[r]; cyc++; }
          if (op & 256) ram32[i] = R[14];
          break;
        }
        case 0xbc: case 0xbd: {
          let i = (R[13] - 0x20000000) >>> 0;
          if (i + 36 > RAM) { pc -= 2; rare = true; stop = 0; break; }
          i >>>= 2; const i0 = i; cyc++;
          for (let m = op & 255, r = 0; m; m >>>= 1, r++) if (m & 1) { R[r] = ram32[i++]; cyc++; }
          if (op & 256) { const b = ram32[i++]; R[13] += (i - i0) * 4; cyc += 2; if ((b >>> 28) === 15) { exc = b; stop = 0; } else pc = b & ~1; } else R[13] += (i - i0) * 4;
          break;
        }
        case 0xc0: case 0xc1: case 0xc2: case 0xc3: case 0xc4: case 0xc5: case 0xc6: case 0xc7: {
          const n = (op >>> 8) & 7; let i = (R[n] - 0x20000000) >>> 0;
          if (i + 32 > RAM) { pc -= 2; rare = true; stop = 0; break; }
          i >>>= 2; const i0 = i; cyc++;
          for (let m = op & 255, r = 0; m; m >>>= 1, r++) if (m & 1) { ram32[i++] = R[r]; cyc++; }
          if (!((op >>> n) & 1)) R[n] += (i - i0) * 4;
          break;
        }
        case 0xc8: case 0xc9: case 0xca: case 0xcb: case 0xcc: case 0xcd: case 0xce: case 0xcf: {
          const n = (op >>> 8) & 7, a = R[n]; let mem = ram32, i = (a - 0x20000000) >>> 0;
          if (i + 32 > RAM) { mem = flash32; i = (a - 0x10000000) >>> 0; if (i + 32 > FLASH) { pc -= 2; rare = true; stop = 0; break; } }
          i >>>= 2; const i0 = i; cyc++;
          for (let m = op & 255, r = 0; m; m >>>= 1, r++) if (m & 1) { R[r] = mem[i++]; cyc++; }
          if (!((op >>> n) & 1)) R[n] = a + (i - i0) * 4;
          break;
        }
        case 0xd0: cyc++; if (zf === 0) { pc += ((op << 24) >> 23) + 2; cyc++; } break;
        case 0xd1: cyc++; if (zf !== 0) { pc += ((op << 24) >> 23) + 2; cyc++; } break;
        case 0xd2: cyc++; if (cf === 1) { pc += ((op << 24) >> 23) + 2; cyc++; } break;
        case 0xd3: cyc++; if (cf === 0) { pc += ((op << 24) >> 23) + 2; cyc++; } break;
        case 0xd4: cyc++; if (nf < 0) { pc += ((op << 24) >> 23) + 2; cyc++; } break;
        case 0xd5: cyc++; if (nf >= 0) { pc += ((op << 24) >> 23) + 2; cyc++; } break;
        case 0xd6: cyc++; if (vf === 1) { pc += ((op << 24) >> 23) + 2; cyc++; } break;
        case 0xd7: cyc++; if (vf === 0) { pc += ((op << 24) >> 23) + 2; cyc++; } break;
        case 0xd8: cyc++; if (cf === 1 && zf !== 0) { pc += ((op << 24) >> 23) + 2; cyc++; } break;
        case 0xd9: cyc++; if (cf === 0 || zf === 0) { pc += ((op << 24) >> 23) + 2; cyc++; } break;
        case 0xda: cyc++; if ((nf < 0) === (vf === 1)) { pc += ((op << 24) >> 23) + 2; cyc++; } break;
        case 0xdb: cyc++; if ((nf < 0) !== (vf === 1)) { pc += ((op << 24) >> 23) + 2; cyc++; } break;
        case 0xdc: cyc++; if (zf !== 0 && (nf < 0) === (vf === 1)) { pc += ((op << 24) >> 23) + 2; cyc++; } break;
        case 0xdd: cyc++; if (zf === 0 || (nf < 0) !== (vf === 1)) { pc += ((op << 24) >> 23) + 2; cyc++; } break;
        case 0xe0: case 0xe1: case 0xe2: case 0xe3: case 0xe4: case 0xe5: case 0xe6: case 0xe7: pc += ((op << 21) >> 20) + 2; cyc += 2; break;
        case 0xf0: case 0xf1: case 0xf2: case 0xf3: case 0xf4: case 0xf5: case 0xf6: case 0xf7: {
          const p2 = (pc - 0x10000000) >>> 0, op2 = p2 < FLASH ? flash16[p2 >>> 1] : ram16[(pc - 0x20000000) >>> 1];
          if ((op2 & 0xd000) === 0xd000) {
            const s = (op >>> 10) & 1, i1 = 1 ^ s ^ ((op2 >>> 13) & 1), i2 = 1 ^ s ^ ((op2 >>> 11) & 1);
            R[14] = (pc + 2) | 1; pc = (pc + 2 + ((s ? -16777216 : 0) | (i1 << 23) | (i2 << 22) | ((op & 1023) << 12) | ((op2 & 2047) << 1))) | 0; cyc += 3; break;
          }
        }
        // falls through
        default: pc = (pc - 2) | 0; rare = true; stop = 0;
      }
  }
  U[15] = pc; core.N = nf < 0; core.Z = zf === 0; core.C = cf === 1; core.V = vf === 1;
  if (rare) {
    t[0] = t0 + cyc * ns;
    if (pc >= 0 && pc < 0x4000 && rp.rom) { cyc += rp.rom(pc); U[15] = U[14] & ~1; }          // (one of the ROM's routines: done in JavaScript, and back)
    else cyc += core.executeInstruction();
  } else if (exc) core.BXWritePC(exc >>> 0);
  // (the program changed the clock: that instruction's own time is by the new one)
  clock.to(rp.clkSys === hz ? t0 + cyc * ns : t[0] + (cyc - Math.round((t[0] - t0) / ns)) * (1e9 / rp.clkSys));
}

/* ---------- Circuit Lab: the boot ROM's place ----------
   Not Raspberry Pi's ROM (parts of it may only be used on their chip): a table of the same routines, by the names and the
   meanings the RP2040's datasheet gives them (2.8.3), each done here in JavaScript. No start-up code: the program starts at once. */
const PICO_ROM = (() => {
  const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer), f64 = new Float64Array(1), w64 = new Uint32Array(f64.buffer);
  const F = (u) => { u32[0] = u; return f32[0]; }, U = (f) => { f32[0] = f; return u32[0]; };
  const sat = (x, lo, hi) => (x !== x ? 0 : x < lo ? lo : x > hi ? hi : x);
  const ctz = (x) => (x ? 31 - Math.clz32(x & -x) : 32), pop = (x) => { x -= (x >>> 1) & 0x55555555; x = (x & 0x33333333) + ((x >>> 2) & 0x33333333); return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; };
  const rev = (x) => { let r = 0; for (let i = 0; i < 32; i++) { r = (r << 1) | (x & 1); x >>>= 1; } return r; };
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const copy = (rp, R) => { const [d, s, n] = R; const di = d - 0x20000000, si = s - 0x20000000; if (di >= 0 && di + n <= rp.sram.length && si >= 0 && si + n <= rp.sram.length) rp.sram.copyWithin(di, si, si + n); else for (let i = 0; i < n; i++) rp.writeUint8(d + i, rp.readUint8(s + i)); return 10 + n; };
  const fill = (rp, R) => { const [d, v, n] = R, i = d - 0x20000000; if (i >= 0 && i + n <= rp.sram.length) rp.sram.fill(v & 255, i, i + n); else for (let k = 0; k < n; k++) rp.writeUint8(d + k, v & 255); return 10 + n; };
  const none = () => 10, big = (R, k) => (BigInt(R[k + 1]) << 32n) | BigInt(R[k]);
  const put64 = (R, v) => { R[0] = Number(BigInt.asUintN(32, v)); R[1] = Number(BigInt.asUintN(32, v >> 32n)); };
  const D = (R, k) => { w64[0] = R[k]; w64[1] = R[k + 1]; return f64[0]; }, putD = (R, v) => { f64[0] = v; R[0] = w64[0]; R[1] = w64[1]; };
  const flags = (rp, a, b) => { const c = rp.core; c.Z = a === b; c.C = a >= b; c.N = a < b; c.V = false; };
  /* What each takes from the registers and leaves there; gives its cycles (about the datasheet's). */
  const named = {
    P3: (rp, R) => { R[0] = pop(R[0]); return 18; }, R3: (rp, R) => { R[0] = rev(R[0]); return 21; }, L3: (rp, R) => { R[0] = Math.clz32(R[0]); return 13; }, T3: (rp, R) => { R[0] = ctz(R[0]); return 12; },
    MS: fill, S4: fill, MC: copy, C4: copy,
    IF: none, EX: none, FC: none, CX: none, DT: none, DE: none,
    RE: (rp, R) => { const a = R[0] & 0xffffff; rp.flash.fill(255, a, Math.min(rp.flash.length, a + R[1])); rp.flashChanged = true; return (R[1] / 4096) * 5e6; },
    RP: (rp, R) => { const a = R[0] & 0xffffff; for (let i = 0; i < R[2]; i++) if (a + i < rp.flash.length) rp.flash[a + i] &= rp.readUint8(R[1] + i); rp.flashChanged = true; return (R[2] / 256) * 5e4; },
    UB: (rp) => { rp.reboot = rp.look = 1; return 10; }, WV: (rp) => { rp.core.waiting = true; return 10; }, EC: none,
  };
  // The arithmetic, in the order of its table: whole numbers round towards −∞, n: bits after the point.
  const fl = [
    (rp, R) => { R[0] = U(F(R[0]) + F(R[1])); return 71; }, (rp, R) => { R[0] = U(F(R[0]) - F(R[1])); return 74; }, (rp, R) => { R[0] = U(F(R[0]) * F(R[1])); return 69; }, (rp, R) => { R[0] = U(F(R[0]) / F(R[1])); return 71; },
    (rp, R) => { R[0] = cmp(F(R[0]), F(R[1])); return 25; }, (rp, R) => { flags(rp, F(R[0]), F(R[1])); return 25; }, (rp, R) => { R[0] = U(Math.sqrt(F(R[0]))); return 63; },
    (rp, R) => { R[0] = sat(Math.floor(F(R[0])), -2147483648, 2147483647); return 37; }, (rp, R) => { R[0] = sat(Math.floor(F(R[0]) * 2 ** (R[1] | 0)), -2147483648, 2147483647); return 36; },
    (rp, R) => { R[0] = sat(Math.floor(F(R[0])), 0, 4294967295); return 38; }, (rp, R) => { R[0] = sat(Math.floor(F(R[0]) * 2 ** (R[1] | 0)), 0, 4294967295); return 38; },
    (rp, R) => { R[0] = U(R[0] | 0); return 55; }, (rp, R) => { R[0] = U((R[0] | 0) * 2 ** -(R[1] | 0)); return 53; }, (rp, R) => { R[0] = U(R[0]); return 55; }, (rp, R) => { R[0] = U(R[0] * 2 ** -(R[1] | 0)); return 53; },
    (rp, R) => { R[0] = U(Math.cos(F(R[0]))); return 603; }, (rp, R) => { R[0] = U(Math.sin(F(R[0]))); return 593; }, (rp, R) => { R[0] = U(Math.tan(F(R[0]))); return 669; },
    (rp, R) => { const x = F(R[0]); R[0] = U(Math.sin(x)); R[1] = U(Math.cos(x)); return 620; }, (rp, R) => { R[0] = U(Math.exp(F(R[0]))); return 542; }, (rp, R) => { R[0] = U(Math.log(F(R[0]))); return 524; },
    (rp, R) => { R[0] = cmp(F(R[0]), F(R[1])); return 39; }, (rp, R) => { R[0] = U(Math.atan2(F(R[0]), F(R[1]))); return 599; },
    (rp, R) => { R[0] = U(Number(BigInt.asIntN(64, big(R, 0)))); return 62; }, (rp, R) => { R[0] = U(Number(BigInt.asIntN(64, big(R, 0))) * 2 ** -(R[2] | 0)); return 60; }, (rp, R) => { R[0] = U(Number(big(R, 0))); return 60; }, (rp, R) => { R[0] = U(Number(big(R, 0)) * 2 ** -(R[2] | 0)); return 58; },
    ...[[true, false], [true, true], [false, false], [false, true]].map(([sg, fix]) => (rp, R) => { const x = Math.floor(F(R[0]) * (fix ? 2 ** (R[1] | 0) : 1)), v = sat(x, sg ? -9223372036854775808 : 0, sg ? 9223372036854775000 : 18446744073709550000); put64(R, BigInt(v)); return 55; }),
    (rp, R) => { putD(R, F(R[0])); return 23; },
  ];
  const db = [
    (rp, R) => { putD(R, D(R, 0) + D(R, 2)); return 91; }, (rp, R) => { putD(R, D(R, 0) - D(R, 2)); return 95; }, (rp, R) => { putD(R, D(R, 0) * D(R, 2)); return 155; }, (rp, R) => { putD(R, D(R, 0) / D(R, 2)); return 183; },
    (rp, R) => { R[0] = cmp(D(R, 0), D(R, 2)); return 39; }, (rp, R) => { flags(rp, D(R, 0), D(R, 2)); return 39; }, (rp, R) => { putD(R, Math.sqrt(D(R, 0))); return 169; },
    (rp, R) => { R[0] = sat(Math.floor(D(R, 0)), -2147483648, 2147483647); return 75; }, (rp, R) => { R[0] = sat(Math.floor(D(R, 0) * 2 ** (R[2] | 0)), -2147483648, 2147483647); return 74; }, (rp, R) => { R[0] = sat(Math.floor(D(R, 0)), 0, 4294967295); return 63; }, (rp, R) => { R[0] = sat(Math.floor(D(R, 0) * 2 ** (R[2] | 0)), 0, 4294967295); return 62; },
    (rp, R) => { putD(R, R[0] | 0); return 69; }, (rp, R) => { putD(R, (R[0] | 0) * 2 ** -(R[1] | 0)); return 68; }, (rp, R) => { putD(R, R[0]); return 64; }, (rp, R) => { putD(R, R[0] * 2 ** -(R[1] | 0)); return 62; },
    (rp, R) => { putD(R, Math.cos(D(R, 0))); return 1617; }, (rp, R) => { putD(R, Math.sin(D(R, 0))); return 1618; }, (rp, R) => { putD(R, Math.tan(D(R, 0))); return 1891; },
    (rp, R) => { const x = D(R, 0); putD(R, Math.cos(x)); R[2] = R[0]; R[3] = R[1]; putD(R, Math.sin(x)); return 1700; }, (rp, R) => { putD(R, Math.exp(D(R, 0))); return 804; }, (rp, R) => { putD(R, Math.log(D(R, 0))); return 428; },
    (rp, R) => { R[0] = cmp(D(R, 0), D(R, 2)); return 39; }, (rp, R) => { putD(R, Math.atan2(D(R, 0), D(R, 2))); return 2168; },
    (rp, R) => { putD(R, Number(BigInt.asIntN(64, big(R, 0)))); return 55; }, (rp, R) => { putD(R, Number(BigInt.asIntN(64, big(R, 0))) * 2 ** -(R[2] | 0)); return 56; }, (rp, R) => { putD(R, Number(big(R, 0))); return 42; }, (rp, R) => { putD(R, Number(big(R, 0)) * 2 ** -(R[2] | 0)); return 41; },
    ...[[true, false], [true, true], [false, false], [false, true]].map(([sg, fix]) => (rp, R) => { const x = Math.floor(D(R, 0) * (fix ? 2 ** (R[2] | 0) : 1)), v = sat(x, sg ? -9223372036854775808 : 0, sg ? 9223372036854775000 : 18446744073709550000); put64(R, BigInt(v)); return 55; }),
    (rp, R) => { R[0] = U(D(R, 0)); return 23; },
  ];
  const mem = new Uint8Array(16384), v = new DataView(mem.buffer), calls = [];
  let at = 0x400;
  const routine = (fn) => { calls[at >> 2] = fn; v.setUint16(at, 0xbe00, true); at += 4; return (at - 4) | 1; };      // (an instruction the processor stops at: picoRun has the routine done)
  const code = (s) => s.charCodeAt(0) | (s.charCodeAt(1) << 8);
  v.setUint32(0, 0x20042000, true); v.setUint32(4, 0x10000001, true);
  mem.set([0x4d, 0x75, 1, 2], 0x10);                        // (“Mu”, and the version)
  v.setUint16(0x14, 0x100, true); v.setUint16(0x16, 0x200, true);
  v.setUint16(0x18, routine((rp, R) => { let p = R[0]; for (; ; p += 4) { const c = rp.readUint16(p); if (!c || c === (R[1] & 65535)) { R[0] = c ? rp.readUint16(p + 2) : 0; return 30; } } }), true);
  Object.entries(named).forEach(([n, fn], i) => { v.setUint16(0x100 + 4 * i, code(n), true); v.setUint16(0x102 + 4 * i, routine(fn), true); });
  fl.forEach((fn, i) => v.setUint32(0x300 + 4 * i, routine(fn), true)); db.forEach((fn, i) => v.setUint32(0x380 + 4 * i, routine(fn), true));
  [['SF', 0x300], ['SD', 0x380], ['GR', 0x240], ['CR', 0x244], ['FS', 0x248], ['FE', 0x248], ['DS', 0x248], ['DE', 0x248], ['FZ', 0x24c]].forEach(([n, a], i) => { v.setUint16(0x200 + 4 * i, code(n), true); v.setUint16(0x202 + 4 * i, a, true); });
  return { words: new Uint32Array(mem.buffer), call: (rp, pc) => (calls[pc >> 2] || none)(rp, rp.core.registers) };
})();

/* The programmable I/O (PIO) in time: each state machine by its own clock divider and the delays in its program. (rp2040js steps them all in a
   timer of the browser's.) One that waits is woken by what it waits for. */
function picoPio(rp) {
  for (const pio of rp.pio) {
    const alarm = rp.clock.createAlarm(() => tick());
    const plan = () => { let t = Infinity; for (const m of pio.machines) if (m.enabled && !m.waiting && m.due < t) t = m.due; if (t < Infinity) alarm.schedule(Math.max(0, t - rp.clock.nanos)); else if (alarm.scheduled) alarm.cancel(); };
    const after = (m, c0) => { m.due = Math.max(m.due, rp.clock.nanos - 1e-3) + ((Math.max(1, m.cycles - c0) * ((m.clockDivInt || 65536) + m.clockDivFrac / 256)) * 1e9) / rp.clkSys; };
    let busy = false;
    const tick = () => {
      busy = true;
      const now = rp.clock.nanos + 1e-3;
      for (const m of pio.machines) if (m.enabled && !m.waiting && m.due <= now) { const c0 = m.cycles; m.step(); after(m, c0); }
      pio.checkChangedPins();
      busy = false; plan();
    };
    for (const m of pio.machines) {
      m.due = 0;
      const check = m.checkWait.bind(m);
      m.checkWait = () => { const was = m.waiting, c0 = m.cycles; check(); if (was && !m.waiting && !busy) { m.due = rp.clock.nanos; after(m, c0); pio.checkChangedPins(); plan(); } };
    }
    pio.run = () => {};
    const write = pio.writeUint32.bind(pio);
    pio.writeUint32 = (offset, value) => {
      const on = pio.machines.map((m) => m.enabled);
      write(offset, value);
      if (offset === 0) { pio.machines.forEach((m, i) => { if (m.enabled && !on[i]) m.due = rp.clock.nanos; }); plan(); }
      if (!busy) pio.checkChangedPins();
    };
  }
}

/* ---------- Circuit Lab: a Pico ---------- */

/* I²C as it is on its two wires, for what the program does bit by bit (SoftI2C, and scan() on the hardware too). The wires rest high; the
   devices are Circuit Lab's modules (i2cAddress, i2cStart, i2cWrite, i2cRead, i2cStop). bus: { sda, scl, devs }. */
function picoWire(rp, bus) {
  const low = (i) => rp.gpio[i].value === 0;
  Object.assign(bus, { c: 1, d: 1, hold: false, mode: 'idle', bits: 0, byte: 0, dev: null, reading: false });
  const set = () => { const c = low(bus.scl) ? 0 : 1, d = low(bus.sda) || bus.hold ? 0 : 1; return [c, d]; };
  const tell = () => { const [c, d] = set(); for (const [i, v] of [[bus.scl, c], [bus.sda, d]]) if (rp.gpio[i].rawInputValue !== !!v) rp.gpio[i].setInputValue(!!v); };
  const out = () => { bus.hold = !((bus.byte >> (7 - bus.bits)) & 1); };      // (a device puts its next bit on SDA)
  const end = () => { bus.dev?.def.i2cStop?.(bus.dev); bus.dev = null; bus.hold = false; };
  bus.look = () => {
    const [c, d] = set(), was = [bus.c, bus.d];
    bus.c = c; bus.d = d;
    if (c && was[0]) {                                          // (SDA moves while SCL is high: a start or a stop)
      if (was[1] && !d) { end(); bus.mode = 'address'; bus.bits = bus.byte = 0; } else if (!was[1] && d) { end(); bus.mode = 'idle'; }
    } else if (c && !was[0]) {                                  // SCL rises: a bit is there
      if (bus.mode === 'address' || bus.mode === 'write') { bus.byte = ((bus.byte << 1) | d) & 255; bus.bits++; } else if (bus.mode === 'heard') bus.more = !d; else if (bus.mode === 'read') bus.bits++;
    } else if (!c && was[0]) {                                  // SCL falls: whoever sends changes SDA
      if ((bus.mode === 'address' || bus.mode === 'write') && bus.bits === 8) {
        let ok;
        if (bus.mode === 'address') { bus.reading = !!(bus.byte & 1); bus.dev = bus.devs.find((e) => e.def.i2cAddress(e.c) === bus.byte >> 1 && e.st?.on) || null; ok = !!bus.dev; if (ok) bus.dev.def.i2cStart?.(bus.dev, !bus.reading); } else ok = bus.dev.def.i2cWrite(bus.dev, bus.byte) !== false;
        bus.hold = ok; bus.mode = ok ? 'answered' : 'idle';
      } else if (bus.mode === 'answered' || (bus.mode === 'heard' && bus.more)) {
        bus.hold = false; bus.bits = bus.byte = 0;
        if (bus.reading) { bus.mode = 'read'; bus.byte = bus.dev.def.i2cRead ? bus.dev.def.i2cRead(bus.dev) & 255 : 255; out(); } else bus.mode = 'write';
      } else if (bus.mode === 'heard') { bus.mode = 'idle'; bus.hold = false; } else if (bus.mode === 'read') { if (bus.bits === 8) { bus.mode = 'heard'; bus.hold = false; } else out(); }
    }
    tell();
  };
  tell();
}

const PICO_ENGINE = (() => {
  const FS_AT = 0xa0000;                                        // (where MicroPython keeps its files, in 4 KB blocks to the end of the flash)
  let firmware = null;
  /** The firmware (PICO_FIRMWARE: the .uf2's contents, gzipped, in base64), unpacked once. */
  async function ready() {
    if (firmware) return;
    const u = Uint8Array.from(atob(PICO_FIRMWARE), (c) => c.charCodeAt(0));
    firmware = new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  }
  /** A Pico just switched on. files: what its flash keeps (see image), or another's whole flash. */
  function make({ files = [], flash = null, onText = () => {}, buses = [] } = {}) {
    const rp = new RP2040JS.RP2040(new PicoClock()), quiet = () => {};
    rp.logger = { error: quiet, warn: quiet, info: quiet, debug: quiet };
    rp.look = 0; rp.changed = 0;
    rp.loadBootrom(PICO_ROM.words); rp.rom = (pc) => PICO_ROM.call(rp, pc);
    picoPio(rp);
    if (flash) rp.flash.set(flash); else { rp.flash.set(firmware); for (const [at, block] of files) rp.flash.set(block, at); }
    rp.core.PC = 0x10000000;
    rp.adc.channelValues[3] = 1940; rp.adc.channelValues[4] = 876;       // (VSYS ÷ 3, and the chip at 27 °C)
    rp.peripherals[0x40058].onWatchdogTrigger = () => { rp.reboot = rp.look = 1; };
    const wires = new Map();
    for (const b of buses) { picoWire(rp, b); wires.set(b.sda, b); wires.set(b.scl, b); }
    rp.gpio.forEach((g, i) => g.addListener(() => { const b = wires.get(i); if (b) { b.look(); return; } rp.changed |= 1 << i; rp.look = 1; }));
    rp.gpio[24].setInputValue(true);                            // (the USB plug is in)
    // The I²C controllers, a byte at a time, each taking its nine bits' time.
    rp.i2c.forEach((q, k) => {
      let dev = null;
      const freq = () => { const n = q.sclHighPeriod + q.sclLowPeriod; return n > 20 ? rp.clkSys / n : 4e5; };
      const later = (f, bits = 9) => { const a = rp.clock.createAlarm(f); a.schedule((bits * 1e9) / freq()); };
      const stop = () => { dev?.def.i2cStop?.(dev); dev = null; };
      q.onStart = () => later(() => q.completeStart(), 1);
      q.onStop = () => { stop(); later(() => q.completeStop(), 1); };
      q.onConnect = (address, mode) => {
        stop();
        const on = buses.find((b) => ((b.sda >> 1) & 1) === k && rp.gpio[b.sda].functionSelect === 3 && rp.gpio[b.scl].functionSelect === 3 && b.devs.some((e) => e.def.i2cAddress(e.c) === address && e.st?.on));
        dev = on?.devs.find((e) => e.def.i2cAddress(e.c) === address && e.st?.on) || null;
        dev?.def.i2cStart?.(dev, mode === 0);
        later(() => q.completeConnect(!!dev));
      };
      q.onWriteByte = (b) => { const ok = dev ? dev.def.i2cWrite(dev, b) !== false : false; later(() => q.completeWrite(ok)); };
      q.onReadByte = () => { const b = dev?.def.i2cRead ? dev.def.i2cRead(dev) & 255 : 255; later(() => q.completeRead(b)); };
    });
    const cdc = new RP2040JS.USBCDC(rp.usbCtrl);
    cdc.onSerialData = onText;
    return {
      rp,
      /** Seconds since it was switched on. */
      get time() { return rp.clock.t[0] / 1e9; },
      /** On to a time (s), or until a pin changes: true when one did (rp.changed: which). */
      run(to) { rp.look = 0; return !!picoRun(rp, to * 1e9); },
      send(bytes) { let n = 0; while (n < bytes.length && cdc.txFIFO.itemCount < 500) cdc.sendSerialByte(bytes[n++]); return n; },
    };
  }

  /* ---- putting a program on it ----
     As a computer does over the USB cable: the firmware itself makes its file system, checks each file and writes it. */
  let blank = null;
  const images = new Map();
  function image(files) {
    const key = JSON.stringify(files);
    if (images.has(key)) return images.get(key);
    let out = '';
    const p = make({ files: blank || [], onText: (b) => { out += String.fromCharCode(...b); } }), enc = new TextEncoder();
    const until = (re, s) => { const end = p.time + s; while (!re.test(out)) { if (p.time > end) throw new Error('The board didn’t answer.'); p.run(p.time + 0.0005); } };
    const send = (t) => { let u = enc.encode(t); while (u.length) { u = u.subarray(p.send(u)); p.run(p.time + 0.0005); } };
    const blocks = () => { const f = p.rp.flash, l = []; for (let at = FS_AT; at < f.length; at += 4096) if (f.subarray(at, at + 4096).some((v) => v !== 255)) l.push([at, f.slice(at, at + 4096)]); return l; };
    const until0 = p.time + 0.4; while (p.time < until0) p.run(until0);
    send('\r\x03\x01'); until(/raw REPL[^]*>$/, 2);
    const ask = (code, s = 60) => { out = ''; send(code + '\x04'); until(/^OK[^]*\x04[^]*\x04>$/, s); return out.slice(2, -2).split('\x04')[1].replace(/\r/g, ''); };
    if (!blank) blank = blocks();
    const text = (s) => `b"${[...enc.encode(s)].map((c) => (c === 34 || c === 92 || c < 32 || c > 126 ? '\\x' + c.toString(16).padStart(2, '0') : String.fromCharCode(c))).join('')}"`;
    const errors = [];
    for (const [name, body] of files) {
      ask(`import gc;gc.collect();_f=open(${JSON.stringify(name)},"wb")`);
      const u = [...body];
      for (let i = 0; i < u.length; i += 700) { const e = ask(`_f.write(${text(u.slice(i, i + 700).join(''))})`); if (e) throw new Error(/ENOSPC|28/.test(e) ? 'The program doesn’t fit in the board’s memory.' : e.trim().split('\n').pop()); }
      ask('_f.close()');
      if (/\.py$/.test(name)) { const e = ask(`_f=open(${JSON.stringify(name)});compile(_f.read(),${JSON.stringify(name)},"exec")`); if (e) errors.push(e.trim()); ask('_f.close();del _f'); }
    }
    const r = { files: blocks(), errors };
    images.set(key, r); if (images.size > 12) images.delete(images.keys().next().value);
    return r;
  }
  return { ready, make, image };
})();
