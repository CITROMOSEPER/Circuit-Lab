'use strict';
// What a pin can do, as on a board's pinout diagram: shown under its name and voltage when the pointer rests on it (js/editor.js, drawTooltip).
// def.pinInfo(c, k, el) → [[name, value, tone]…]; a line without a value is a remark, and with tone 'warn' something to mind.
// The numbers are the datasheets' (docs/README.md): ATmega328P and ATmega2560, RP2040, ESP32, and Arduino's own pinout diagrams.

(function () {
  const warn = (t) => [t, '', 'warn'], say = (t) => [t, ''], row = (n, v) => (v ? [[n, v]] : []);
  const MODES = ['Output, low', 'Output, high', 'Input', 'Input, pull-up', 'Input, pull-down', '', 'Analog out'];
  const GROUND = [say('The circuit’s ground')], volts = (out, amps) => [['Supply out', out], ...row('Most current', amps)];

  /* ---------- Arduino ---------- */
  // timers' outputs, with the frequency analogWrite gives there
  const at = (t) => new Map(t.trim().split(/\s+/).map((s) => { const [d, v] = s.split(':'); return [+d, v]; }));
  const UNO = {
    pwm: at('3:OC2B 5:OC0B 6:OC0A 9:OC1A 10:OC1B 11:OC2A'), fast: [5, 6], int: at('2:INT0 3:INT1'), pc: (d) => (d < 8 ? 16 + d : d < 14 ? d - 8 : d < 20 ? d - 6 : -1), serial: at('0:RX 1:TX'), i2c: at('18:SDA 19:SCL'), spi: at('10:SS 11:MOSI 12:MISO 13:SCK'),
    also: at('4:T0 5:T1 6:AIN0 7:AIN1 8:ICP1'), a0: 14, ports: 'DBC',
  };
  const MEGA = {
    pwm: at('2:OC3B 3:OC3C 4:OC0B 5:OC3A 6:OC4A 7:OC4B 8:OC4C 9:OC2B 10:OC2A 11:OC1A 12:OC1B 13:OC0A 44:OC5C 45:OC5B 46:OC5A'), fast: [4, 13], int: at('21:INT0 20:INT1 19:INT2 18:INT3 2:INT4 3:INT5'),
    pc: (d) => ({ 53: 0, 52: 1, 51: 2, 50: 3, 10: 4, 11: 5, 12: 6, 13: 7, 0: 8, 15: 9, 14: 10 }[d] ?? (d >= 62 ? d - 46 : -1)), serial: at('0:RX0 1:TX0 19:RX1 18:TX1 17:RX2 16:TX2 15:RX3 14:TX3'), i2c: at('20:SDA 21:SCL'), spi: at('50:MISO 51:MOSI 52:SCK 53:SS'),
    also: at('5:AIN1 38:T0 47:T5 48:ICP5 49:ICP4 39:ALE 40:RD 41:WR 58:TCK 59:TMS 60:TDO 61:TDI ' + range(8, (i) => `${22 + i}:AD${i} ${37 - i}:A${8 + i}`).join(' ')), a0: 54, ports: 'ABCDEFGHJKL',
  };
  const avr = (def, T) => (c, k, el) => {
    const n = def.termNames[k], d = n === 'SDA' ? def.chip.sda : n === 'SCL' ? def.chip.scl : /^D\d/.test(n) ? +n.slice(1) : /^A\d/.test(n) ? T.a0 + +n.slice(1) : -1;
    if (n === 'GND') return GROUND; if (n === '5V') return volts('5 V', '500 mA'); if (n === '3V3') return volts('3.3 V', '50 mA'); if (n === 'VIN') return [['Supply in', '7–12 V']];
    if (n === 'RESET') return [say('Pulled low, it starts the board again')]; if (n === 'AREF') return [say('The top of the analog range, 5 V unless set')]; if (n === 'IOREF') return [say('Tells a shield the board’s voltage: 5 V')]; if (d < 0) return [];
    const p = def.chip.pins[d], a = d - T.a0; if (!p) return [['Analog in', `ADC${a}, 10 bit`], warn('Analog in only: it is no digital pin')];
    const pc = T.pc(d), m = el?.st?.m;
    return [...row('Chip’s pin', `P${T.ports[p[0]]}${p[1]}`), ...(m ? row('Set as', MODES[m[d]]) : []), ...row('PWM', T.pwm.has(d) ? `${T.pwm.get(d)}, ${T.fast.includes(d) ? 976 : 490} Hz` : ''), ...row('Analog in', a >= 0 && a < def.chip.analog ? `ADC${a}, 10 bit` : ''),
      ...row('Serial', T.serial.get(d)), ...row('I²C', T.i2c.get(d)), ...row('SPI', T.spi.get(d)), ...row('Interrupt', [T.int.get(d), pc >= 0 ? 'PCINT' + pc : ''].filter(Boolean).join(', ')), ...row('Also', [a >= 0 ? 'D' + d : '', T.also.get(d)].filter(Boolean).join(', ')), ['Most current', '20 mA'],
      ...(d < 2 ? [warn('Shared with the USB cable: better left free')] : []), ...(d === 13 ? [say('The board’s own LED is on it')] : [])];
  };
  TYPES.uno.pinInfo = avr(TYPES.uno, UNO); TYPES.nano.pinInfo = avr(TYPES.nano, UNO); TYPES.mega.pinInfo = avr(TYPES.mega, MEGA);

  /* ---------- Raspberry Pi Pico ---------- */
  const PICO = { GND: GROUND, VBUS: volts('5 V', '500 mA'), VSYS: [['Supply in', '1.8–5.5 V']], '3V3': volts('3.3 V', '300 mA'), '3V3_EN': [warn('Pulled low, it switches the 3.3 V off')], VREF: [say('The top of the analog range, 3.3 V')], RUN: [say('Pulled low, it starts the board again')] };
  TYPES.pico.pinInfo = (c, k, el) => {
    const i = picoGp[k], m = el?.st?.m; if (i < 0) return PICO[PICO_NAMES[k]] || []; const uart = ((i + 4) >> 3) & 1;
    return [...(m ? row('Set as', MODES[m[i]]) : []), ['PWM', `${(i >> 1) & 7}${i & 1 ? 'B' : 'A'}`], ...row('Analog in', i > 25 ? `ADC${i - 26}, 12 bit` : ''), ['Serial', `UART${uart} ${['TX', 'RX', 'CTS', 'RTS'][i & 3]}`], ['I²C', `I2C${(i >> 1) & 1} ${i & 1 ? 'SCL' : 'SDA'}`], ['SPI', `SPI${(i >> 3) & 1} ${['RX (MISO)', 'CS', 'SCK', 'TX (MOSI)'][i & 3]}`],
      ['Most current', '12 mA'], ['Most voltage', '3.3 V']];
  };

  /* ---------- ESP32 ---------- */
  const ADC = { ...Object.fromEntries([36, 37, 38, 39, 32, 33, 34, 35].map((p, i) => [p, `ADC1_CH${i}`])), ...Object.fromEntries([4, 0, 2, 15, 13, 12, 14, 27, 25, 26].map((p, i) => [p, `ADC2_CH${i}`])) }, TOUCH = [4, 0, 2, 15, 13, 12, 14, 27, 33, 32];
  const RTC = { 36: 0, 39: 3, 34: 4, 35: 5, 25: 6, 26: 7, 33: 8, 32: 9, 4: 10, 2: 12, 15: 13, 13: 14, 12: 15, 14: 16, 27: 17 }, E_SPI = at('23:VSPI_MOSI 19:VSPI_MISO 18:VSPI_SCK 5:VSPI_CS 13:HSPI_MOSI 12:HSPI_MISO 14:HSPI_SCK 15:HSPI_CS'), E_SER = at('1:UART0_TX 3:UART0_RX 17:UART2_TX 16:UART2_RX'), E_ALSO = at('12:TDI 13:TCK 14:TMS 15:TDO');
  const BOOT = { 2: 'Boot pin: low or free while a program is written', 5: 'Boot pin: leave it high while the board starts', 12: 'Boot pin: held high, the board won’t start', 15: 'Boot pin: held low, the board starts without messages' }, neat = (s) => s?.replace('_', ' ');
  const ESP = { GND: GROUND, '3V3': volts('3.3 V', '500 mA'), VIN: [['Supply in', '5 V']], EN: [say('Pulled low, it starts the board again')] };
  TYPES.esp32.pinInfo = (c, k, el) => {
    const i = espIo[k], m = el?.st?.m; if (i < 0) return ESP[ESP_NAMES[k]] || []; const input = ESP_INPUT.has(i), touch = TOUCH.indexOf(i);
    return [...(m ? row('Set as', MODES[m[i]]) : []), ...(input ? [] : [['PWM', 'LEDC']]), ...row('Analog in', ADC[i] && `${ADC[i]}, 12 bit`), ...row('Analog out', { 25: 'DAC1, 8 bit', 26: 'DAC2, 8 bit' }[i]), ...row('Touch', touch >= 0 ? 'T' + touch : ''), ...row('Serial', neat(E_SER.get(i))), ...row('I²C', { 21: 'SDA', 22: 'SCL' }[i]), ...row('SPI', neat(E_SPI.get(i))),
      ...row('Also', [i in RTC ? 'RTC' + RTC[i] : '', E_ALSO.get(i)].filter(Boolean).join(', ')), ...(input ? [] : [['Most current', '20 mA']]), ['Most voltage', '3.3 V'],
      ...(input ? [warn('Input only, without pull-ups')] : []), ...(ADC[i]?.startsWith('ADC2') ? [warn('No analog in while Wi-Fi is on')] : []), ...(BOOT[i] ? [warn(BOOT[i])] : []), ...([5, 14, 15].includes(i) ? [warn('Gives pulses while the board starts')] : []), ...(i === 1 ? [warn('Prints messages while the board starts')] : []), ...(i === 1 || i === 3 ? [warn('Shared with the USB cable: better left free')] : []), ...(i === 2 ? [say('The board’s own LED is on it')] : [])];
  };

  /* ---------- FPGA ---------- */
  TYPES.fpga.pinInfo = (c, k, el) => {
    const n = FPGA_SIDE[k][0], i = TYPES.fpga.io.indexOf(k), st = el?.st; if (i < 0) return { GND: GROUND, '5V': volts('5 V', '500 mA'), '3V3': volts('3.3 V', '500 mA') }[n] || [];
    const pcf = readPcf((c.props.files || []).find?.((f) => /\.pcf$/i.test(f.name))?.text).map, name = [...pcf].filter(([, v]) => v.pin === i).map(([s]) => s).join(', '), std = IO_STD[st?.std?.[i] || 0], out = st && (st.E[0] >>> i) & 1;
    return [...row('In the design', name), ...(st ? row('Set as', MODES[out ? (st.O[0] >>> i) & 1 : (st.pull >>> i) & 1 ? 3 : 2]) : []), ['Standard', std.name], ['Most current', '8 mA'], ['Most voltage', '3.3 V']];
  };

  /* ---------- PLC and machines ---------- */
  TYPES.plc.pinInfo = (c, k, el) => {
    const s = plcPins(c), n = s.names[k], m = el?.st?.m, i = s[n[0] === 'A' ? n.slice(0, 2) : n[0]]?.indexOf(k) ?? -1; if (n === 'M') return GROUND; if (n === '+24V') return volts('24 V', '2 A');
    const P = c.props.prog ? plcReady(c.props.prog).d.tags : {}, tag = row('Name', Object.entries(P).filter(([, a]) => a === n).map(([t]) => t).join(', ')), now = (v) => (m ? row('Now', v ? 'on' : 'off') : []);
    if (n[0] === 'I') return [...tag, ...now(m?.I[i]), ['Digital input', '24 V, 5 mA'], ['On above', '11 V'], ['Off below', '5 V']];
    if (n[0] === 'Q') return [...tag, ...now(m?.Q[i]), ...(s.relay[i] ? [['Relay contact', `${n} – ${s.names[s.L[i]]}`], ['Most current', '2 A']] : [['Digital output', '24 V'], ['Most current', '500 mA']])];
    if (n[0] === 'L') return [...now(m?.Q[i]), ['Relay contact', `${s.names[s.Q[i]]} – ${n}`], say('The contact’s other side: join what it switches')];
    return n[1] === 'I' ? [...tag, ['Analog in', '0–10 V, 100 kΩ']] : [...tag, ['Analog out', '0–10 V']];
  };
  for (const d of Object.values(TYPES)) if (d.machine && d.tells) d.pinInfo = (c, k, el) => {
    const s = d.shapeOf(c), n = s.names[k], text = d.tells[n] || d.tells[n.replace(/\d+$/, '')] || d.tells[n.replace(/\d/, '')], st = el?.st, V = M_LEVEL(c.props); if (k === s.in || k === s.out) return [say(text), ...(d.link === 'boxes' ? [['Red, black, silver', '60, 80, 100 %'], ['Upside down', '− 4 %'], ['Drilled', '− 8 %']] : [])];
    const input = k < s.L, analog = !input && s.outs[k - s.L][0] === '~'; return [...(text ? [say(text)] : []), ...(analog ? [['Analog out', `0–${d.topOf(c.props)} V`]] : [[input ? 'Digital input' : 'Digital output', `${V} V`]]), ...(st && !analog ? [['Now', (input ? st.u?.[k] : st.lit?.[k]) ? 'on' : 'off']] : [])];
  };
})();
