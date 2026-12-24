'use strict';
// The code window of an Arduino board (js/mcu.js) or the FPGA board (js/fpga.js): its files as tabs, the compiler's
// messages, and the serial monitor or the pins, in a panel at the right, so the circuit stays in sight while it runs.
//
// The compiler is the Arduino IDE's own (avr-gcc 7.3.0, its core and libraries) as WebAssembly, in
// js/vendor/avr-gcc: a separate program, loaded when a sketch is first compiled and run in a worker of its own.
// Nothing leaves the browser. The sketch (props.files: [{ name, text }], the main .ino first) and the program
// made from it (props.prog) are kept in the part, so a circuit runs as soon as it is opened.
// A Pico's Python needs no compiler: its own firmware checks the files and takes them (js/pico.js).
// For the FPGA it is Yosys, in js/vendor/yosys, the same way: files of Verilog, and pins.pcf says which port is which pin.

/* A compiler in a folder of its own, with a worker.js. */
const compilerIn = (dir) => ({
  worker: null, jobs: new Map(), n: 0, ready: false,
  /* Opened from disk (file:), a page can't load the compiler from beside it: then it is the published app's. */
  base: () => new URL(dir, location.protocol === 'file:' ? APP_URL : document.baseURI).href,
  start() {
    if (this.worker) return this.worker;
    const url = this.base() + 'worker.js', here = new URL(url).origin === location.origin && location.protocol !== 'file:';
    const w = this.worker = new Worker(here ? url : URL.createObjectURL(new Blob([`import ${JSON.stringify(url)}`], { type: 'text/javascript' })), { type: 'module' });
    w.onmessage = ({ data }) => { if (data.ready) { this.ready = true; return; } const j = this.jobs.get(data.id); this.jobs.delete(data.id); this.ready ||= !data.failed; j?.(data); };
    w.onerror = () => this.stop('load');
    return w;
  },
  stop(why) { this.worker?.terminate(); this.worker = null; for (const j of this.jobs.values()) j({ failed: why }); this.jobs.clear(); },
  /** What the worker answers, or { failed: why it couldn't run }. */
  ask(q) {
    return new Promise((done) => {
      let w;
      try { w = this.start(); } catch { done({ failed: 'load' }); return; }
      const id = ++this.n;
      this.jobs.set(id, done);
      w.postMessage({ ...q, id });
    });
  },
});
const Compiler = compilerIn('js/vendor/avr-gcc/'), Synth = compilerIn('js/vendor/yosys/');
/** { hex, log, libraries, ms }, or { error: the compiler's messages }, or { failed }. */
Compiler.compile = (board, files) => Compiler.ask({ board, main: files[0].name, files: files.map((f) => ({ name: f.name, content: f.text })) });
/** { net, stat, log, ms } (see js/vendor/yosys/worker.js), or { error }, or { failed }. */
Synth.compile = (files) => Synth.ask({ files });
/** What runs a board's Python: the Pico's loader or the ESP32's. */
const pyBoard = (c) => (c.type === 'esp32' ? Esp : Pico);
const isVerilog = (c) => TYPES[c.type].lang === 'verilog', isPython = (c) => TYPES[c.type].lang === 'python', compilerOf = (c) => (isVerilog(c) ? Synth : Compiler);

const NEW_SKETCH = `void setup() {
  // runs once, when the board starts
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  // runs over and over
  digitalWrite(LED_BUILTIN, HIGH);
  delay(500);
  digitalWrite(LED_BUILTIN, LOW);
  delay(500);
}
`;
const NEW_DESIGN = `// The board's own pins, by their names: CLK (12 MHz), BTN[1:0], LED[7:0] and IO[31:0].
// Other names get their pins under Pins, below.
module top (
  input        CLK,
  input  [1:0] BTN,
  output [7:0] LED
);
  reg [25:0] count = 0;

  always @(posedge CLK)
    if (!BTN[0]) count <= count + 1;   // stands still while the button is held

  assign LED = count[25:18];
endmodule
`;
const NEW_PYTHON = `from machine import Pin
import time

led = Pin(25, Pin.OUT)      # the green light on the board

while True:
    led.toggle()
    time.sleep(0.5)
`;
/** A board's first program: on an ESP32 the light is on another pin. */
const newPython = (c) => (c.type === 'esp32' ? NEW_PYTHON.replace('Pin(25, Pin.OUT)      # the green light', 'Pin(2, Pin.OUT)      # the blue light') : NEW_PYTHON);
/* Small drivers for the modules here, to put beside a Pico's program: [name, file, how it is used, its text]; or what the firmware has already. */
const PY_LIBRARIES = [
  ['SSD1306 screen (OLED)', 'ssd1306.py', 'from machine import Pin, I2C\nfrom ssd1306 import SSD1306\noled = SSD1306(I2C(0, sda=Pin(0), scl=Pin(1), freq=400000))\noled.text("Hello!", 0, 0)\noled.show()\n', `# A 128 x 64 (or 128 x 32) SSD1306 screen on I2C: draws as framebuf does, show() sends it.
import framebuf


class SSD1306(framebuf.FrameBuffer):
    def __init__(self, i2c, width=128, height=64, address=0x3C):
        self.i2c, self.address, self.width, self.height = i2c, address, width, height
        self.buffer = bytearray(1 + width * height // 8)
        self.buffer[0] = 0x40
        super().__init__(memoryview(self.buffer)[1:], width, height, framebuf.MONO_VLSB)
        for c in (0xAE, 0x20, 0, 0x40, 0xA1, 0xA8, height - 1, 0xC8, 0xD3, 0, 0xDA, 0x12 if height == 64 else 0x02,
                  0xD5, 0x80, 0xD9, 0xF1, 0xDB, 0x30, 0x81, 0xCF, 0xA4, 0xA6, 0x8D, 0x14, 0xAF):
            self.command(c)
        self.fill(0)
        self.show()

    def command(self, c):
        self.i2c.writeto(self.address, bytes((0x80, c)))

    def contrast(self, value):
        self.command(0x81)
        self.command(value)

    def show(self):
        for c in (0x21, 0, self.width - 1, 0x22, 0, self.height // 8 - 1):
            self.command(c)
        self.i2c.writeto(self.address, self.buffer)
`],
  ['Character LCD (I²C)', 'lcd_i2c.py', 'from machine import Pin, I2C\nfrom lcd_i2c import LCD\nlcd = LCD(I2C(0, sda=Pin(0), scl=Pin(1)))\nlcd.print("Hello!")\n', `# A character LCD (HD44780) with an I2C backpack (PCF8574).
import time


class LCD:
    def __init__(self, i2c, address=0x27, columns=16, rows=2):
        self.i2c, self.address, self.columns, self.rows, self.light = i2c, address, columns, rows, 8
        time.sleep_ms(50)
        for n in (3, 3, 3, 2):
            self._half(n << 4)
            time.sleep_ms(5)
        for c in (0x28, 0x0C, 0x06):
            self.command(c)
        self.clear()

    def _half(self, b):
        self.i2c.writeto(self.address, bytes((b | self.light | 4, b | self.light)))

    def _send(self, b, rs):
        self._half((b & 0xF0) | rs)
        self._half(((b << 4) & 0xF0) | rs)

    def command(self, c):
        self._send(c, 0)

    def clear(self):
        self.command(1)
        time.sleep_ms(2)

    def move(self, column, row):
        self.command(0x80 | (column + (0, 0x40, self.columns, 0x40 + self.columns)[row]))

    def print(self, text):
        for ch in str(text):
            self._send(0xDF if ch == "°" else ord(ch) & 255, 1)

    def backlight(self, on):
        self.light = 8 if on else 0
        self.i2c.writeto(self.address, bytes((self.light,)))

    def custom(self, place, rows):
        self.command(0x40 | (place & 7) << 3)
        for r in rows:
            self._send(r, 1)
        self.command(0x80)
`],
  ['Servo', 'servo.py', 'from servo import Servo\nservo = Servo(15)\nservo.angle(90)\n', `# A hobby servo: 544 us for 0 degrees to 2400 us for 180, 50 times a second.
from machine import Pin, PWM


class Servo:
    def __init__(self, pin):
        self.pwm = PWM(Pin(pin))
        self.pwm.freq(50)

    def angle(self, degrees):
        degrees = max(0, min(180, degrees))
        self.pwm.duty_ns(int(544000 + degrees * (2400000 - 544000) / 180))
`],
  ['Ultrasonic sensor (HC-SR04)', 'hcsr04.py', 'from hcsr04 import HCSR04\nsonar = HCSR04(trigger=14, echo=15)\nprint(sonar.distance(), "cm")\n', `# An HC-SR04. Its ECHO gives 5 V: put a divider (1 k and 2 k) between it and the Pico.
from machine import Pin, time_pulse_us
import time


class HCSR04:
    def __init__(self, trigger, echo):
        self.trigger, self.echo = Pin(trigger, Pin.OUT, value=0), Pin(echo, Pin.IN)

    # in cm, or None when nothing is near
    def distance(self):
        self.trigger.on()
        time.sleep_us(10)
        self.trigger.off()
        us = time_pulse_us(self.echo, 1, 30000)
        return us / 58 if us > 0 else None
`],
  ['Accelerometer (MPU-6050)', 'mpu6050.py', 'from machine import Pin, I2C\nfrom mpu6050 import MPU6050\nimu = MPU6050(I2C(0, sda=Pin(0), scl=Pin(1)))\nprint(imu.acceleration())\n', `# An MPU-6050 on I2C: acceleration in g, and its temperature.
import struct


class MPU6050:
    def __init__(self, i2c, address=0x68):
        self.i2c, self.address = i2c, address
        i2c.writeto_mem(address, 0x6B, b"\\x00")

    def acceleration(self):
        return tuple(v / 16384 for v in struct.unpack(">hhh", self.i2c.readfrom_mem(self.address, 0x3B, 6)))

    def temperature(self):
        return struct.unpack(">h", self.i2c.readfrom_mem(self.address, 0x41, 2))[0] / 340 + 36.53
`],
  ['LED strip (NeoPixel)', null, 'from machine import Pin\nfrom neopixel import NeoPixel\nstrip = NeoPixel(Pin(15), 8)\nstrip[0] = (40, 0, 0)\nstrip.write()\n'],
  ['DHT22, DHT11', null, 'from machine import Pin\nimport dht\nsensor = dht.DHT22(Pin(15))\nsensor.measure()\nprint(sensor.temperature(), sensor.humidity())\n'],
];
const HDL_FILE = /^[A-Za-z0-9_][\w\-.]{0,60}\.(v|sv|vh|svh|pcf|hex|mem)$/;
const codeFile = (c) => (isVerilog(c) ? HDL_FILE : isPython(c) ? PY_NAME : CODE_FILE);
const CODE_FILE = /^[A-Za-z0-9_][\w\-.]{0,60}\.(ino|h|hpp|cpp|c)$/;
/** A board's sketch, checked (it may come from a file or from someone else). */
/* How a board is programmed, chosen once: as text ('code'), a schematic (an FPGA: c.sheet) or blocks (an Arduino
   or a Pico: props.blocks, js/blocks.js). The last two make the text, which can only be looked at. 'choose': nothing is chosen yet. */
function modeOf(c) {
  if (c.sheet && TYPES[c.type].fabric) return 'schematic';
  if (typeof c.props.blocks === 'string' && c.props.blocks && !isVerilog(c)) return 'blocks';
  return (Array.isArray(c.props.files) && c.props.files.length) || c.props.prog ? 'code' : 'choose';
}
function sketchOf(c) {
  if (c.sheet && TYPES[c.type].fabric) return fabricFiles(c);
  const seen = new Set(), out = [], hdl = isVerilog(c), ok = codeFile(c);
  for (const f of Array.isArray(c.props.files) ? c.props.files.slice(0, 40) : []) {
    if (!f || typeof f.name !== 'string' || typeof f.text !== 'string' || !ok.test(f.name) || seen.has(f.name.toLowerCase())) continue;
    seen.add(f.name.toLowerCase()); out.push({ name: f.name, text: f.text.slice(0, 400000) });
  }
  const py = isPython(c), k = out.findIndex((f) => (hdl ? /\.s?v$/ : py ? /^main\.py$/ : /\.ino$/).test(f.name));
  if (k > 0) out.unshift(...out.splice(k, 1));
  if (py) return k < 0 ? [{ name: 'main.py', text: newPython(c) }, ...out] : out;
  if (hdl) return k < 0 ? [{ name: 'top.v', text: NEW_DESIGN }, ...out] : out;
  return k < 0 ? [{ name: 'sketch.ino', text: NEW_SKETCH }, ...out] : out;
}
const sketchKey = (type, files) => hashText(type + JSON.stringify(files.map((f) => [f.name, f.text])));

/* The libraries that come with it: [name, what including it adds]. */
const LIBRARIES = [
  ['Servo', '<Servo.h>'], ['LiquidCrystal', '<LiquidCrystal.h>'], ['LiquidCrystal I2C', '<LiquidCrystal_I2C.h>'], ['Adafruit SSD1306', '<Wire.h>', '<Adafruit_GFX.h>', '<Adafruit_SSD1306.h>'], ['U8g2', '<U8g2lib.h>'],
  ['Adafruit NeoPixel', '<Adafruit_NeoPixel.h>'], ['FastLED', '<FastLED.h>'], ['DHT sensor library', '<DHT.h>'], ['Adafruit MPU6050', '<Adafruit_MPU6050.h>', '<Adafruit_Sensor.h>', '<Wire.h>'],
  ['Wire (I²C)', '<Wire.h>'], ['SPI', '<SPI.h>'], ['EEPROM', '<EEPROM.h>'], ['SoftwareSerial', '<SoftwareSerial.h>'], ['WiFiEspAT', '<WiFiEspAT.h>'], ['Stepper', '<Stepper.h>'], ['AccelStepper', '<AccelStepper.h>'], ['Keypad', '<Keypad.h>'], ['Bounce2', '<Bounce2.h>'],
  ['OneWire', '<OneWire.h>'], ['DallasTemperature', '<OneWire.h>', '<DallasTemperature.h>'], ['IRremote', '<IRremote.hpp>'], ['TM1637', '<TM1637Display.h>'], ['HX711', '<HX711.h>'], ['RTClib', '<RTClib.h>'], ['ArduinoJson', '<ArduinoJson.h>'], ['Adafruit BME280', '<Adafruit_BME280.h>'], ['Adafruit BMP280', '<Adafruit_BMP280.h>'], ['MFRC522', '<MFRC522.h>'], ['SD', '<SD.h>'],
];

/* Colours for the code: comments, texts, #lines, numbers, words of the language, Arduino's own. */
const CODE_WORDS = new Set('if else for while do switch case default break continue return goto struct class enum union public private protected virtual override static const constexpr volatile extern inline typedef using namespace template typename new delete this sizeof operator friend true false nullptr auto register'.split(' '));
const CODE_TYPES = new Set('void bool boolean byte char int long short unsigned signed float double word String size_t int8_t int16_t int32_t int64_t uint8_t uint16_t uint32_t uint64_t'.split(' '));
const CODE_ARDUINO = new Set('setup loop pinMode digitalWrite digitalRead analogRead analogWrite analogReference tone noTone pulseIn pulseInLong shiftIn shiftOut delay delayMicroseconds millis micros min max abs constrain map pow sqrt sq sin cos tan random randomSeed bitRead bitWrite bitSet bitClear attachInterrupt detachInterrupt digitalPinToInterrupt interrupts noInterrupts Serial Wire SPI EEPROM HIGH LOW INPUT OUTPUT INPUT_PULLUP LED_BUILTIN A0 A1 A2 A3 A4 A5 A6 A7 F PROGMEM RISING FALLING CHANGE'.split(' '));
const HDL_WORDS = new Set('module endmodule input output inout begin end if else case casez casex endcase default for while repeat forever always always_ff always_comb always_latch initial assign posedge negedge or function endfunction task endtask generate endgenerate genvar parameter localparam package endpackage import typedef struct packed enum union unique priority return automatic interface endinterface modport'.split(' '));
const HDL_TYPES = new Set('wire reg logic integer signed unsigned bit byte int shortint longint tri supply0 supply1'.split(' '));
function colourHdl(text) {
  // (in pins.pcf, # starts a comment)
  const re = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|^[ \t]*#[ \t][^\n]*)|("(?:\\.|[^"\\\n])*"?)|(`\w+)|((?:\b\d[\d_]*)?\s?'[sS]?[bodhBODH]\s?[\da-fA-FxXzZ_?]+|'[01xz]\b|\b\d[\d_]*(?:\.\d+)?\b)|(\$?[A-Za-z_][\w$]*)/gm;
  let out = '', at = 0;
  for (const m of text.matchAll(re)) {
    const k = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'p' : m[4] ? 'n' : HDL_WORDS.has(m[5]) ? 'k' : HDL_TYPES.has(m[5]) ? 't' : m[5][0] === '$' || FPGA_PINS.includes(m[5]) || /^(LED|BTN|IO|set_io)$/.test(m[5]) ? 'a' : '';
    if (!k) continue;
    out += escapeHtml(text.slice(at, m.index)) + `<i class="${k}">${escapeHtml(m[0])}</i>`; at = m.index + m[0].length;
  }
  return out + escapeHtml(text.slice(at));
}
/** What Yosys says, a line each, as “file:line: error: …”, without its inner names. */
function hdlLog(text) {
  const out = [];
  for (let l of String(text || '').split('\n')) {
    l = l.trim();
    const m = l.match(/^(?:([\w\-.]+):(\d+)(?:\.\d+(?:-\d+\.\d+)?)?: ?)?(ERROR|Warning|error|warning): ?(.*)$/);
    if (!m) { if (l && out.length && !/^(-- |yosys)/.test(l)) out.push('  ' + l); continue; }
    let [, file, line, kind, say] = m;
    const at = !file && say.match(/\$([\w\-.]+):(\d+)\$/);
    if (at) [, file, line] = at;
    say = say.replace(/ from process .*$/, ' (a latch: give it a value in every case)').replace(/`\\?([^']+)'/g, (_, n) => `“${n.replace(/\\/g, '')}”`).replace(/\\(?=\w)/g, '');
    if (/^Yosys has only limited support for tri-state/.test(say)) continue;
    out.push(`${file ? `${file}:${line}: ` : ''}${kind.toLowerCase()}: ${say}`);
  }
  // (what is said as a warning first and as an error then: once)
  return [...new Set(out)].filter((l) => !out.includes(l.replace('warning: ', 'error: ')) || !l.includes('warning: ')).join('\n');
}
const PY_WORDS = new Set('and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield True False None self'.split(' '));
const PY_OWN = new Set('print range len int float str bytes bytearray list dict tuple set bool abs min max sum round sorted enumerate zip map open input hex bin ord chr super isinstance machine Pin PWM ADC I2C SoftI2C SPI SoftSPI UART Timer time utime sleep sleep_ms sleep_us ticks_ms ticks_us ticks_diff rp2 StateMachine PIO neopixel NeoPixel dht framebuf math random struct json os sys micropython const'.split(' '));
function colourPython(text) {
  const re = /(#[^\n]*)|((?:\b[rRbBfFuU]{1,2})?(?:"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?))|(^[ \t]*@[\w.]+)|(\b(?:0[xX][\da-fA-F_]+|0[bB][01_]+|\d[\d_]*\.?\d*(?:[eE][-+]?\d+)?)\b)|([A-Za-z_]\w*)/gm;
  let out = '', at = 0;
  for (const m of text.matchAll(re)) {
    const k = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'p' : m[4] ? 'n' : PY_WORDS.has(m[5]) ? 'k' : PY_OWN.has(m[5]) ? 'a' : '';
    if (!k) continue;
    out += escapeHtml(text.slice(at, m.index)) + `<i class="${k}">${escapeHtml(m[0])}</i>`; at = m.index + m[0].length;
  }
  return out + escapeHtml(text.slice(at));
}
/** What a terminal shows of what was sent: backspaces and the like done. */
function terminalText(s) {
  const out = [];
  for (const ch of s.replace(/\x1b\[[\d;?]*[A-Za-z]/g, '').replace(/\r\n?/g, '\n')) { if (ch === '\b') { if (out.length && out[out.length - 1] !== '\n') out.pop(); } else if (ch !== '\0' && ch !== '\x04') out.push(ch); }
  return out.join('');
}
function colourCode(text) {
  const re = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?)|(^[ \t]*#[^\n]*)|(\b(?:0[xX][\da-fA-F]+|0[bB][01]+|\d+\.?\d*(?:[eE][-+]?\d+)?)[uUlLfF]*\b)|([A-Za-z_]\w*)/gm;
  let out = '', at = 0;
  for (const m of text.matchAll(re)) {
    const k = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'p' : m[4] ? 'n' : CODE_WORDS.has(m[5]) ? 'k' : CODE_TYPES.has(m[5]) ? 't' : CODE_ARDUINO.has(m[5]) ? 'a' : '';
    if (!k) continue;
    out += escapeHtml(text.slice(at, m.index)) + `<i class="${k}">${escapeHtml(m[0])}</i>`; at = m.index + m[0].length;
  }
  return out + escapeHtml(text.slice(at));
}

/* ---------- folding ----------
   A folded block's lines are taken out of the text field, and one character of the private range stands for them at
   the end of the line above: so the text around it is edited as ever, and the browser's own undo brings blocks back
   and folds them again. HIDDEN has what each stands for (blocks in it may be folded themselves). */
const FOLD_RE = /[\uE000-\uF8FF]/g, HIDDEN = new Map();
/** The whole text, of one with folded blocks. */
const unfolded = (s) => { let out = s; for (let k = 0; k < 60 && /[\uE000-\uF8FF]/.test(out); k++) { const next = out.replace(FOLD_RE, (m) => HIDDEN.get(m) ?? m); if (next === out) break; out = next; } return out; };
/** A character that stands for these lines. */
function foldMark(hidden, text) {
  for (let c = 0xe000; c < 0xf8ff; c++) { const m = String.fromCharCode(c); if (!HIDDEN.has(m) && !text.includes(m)) { HIDDEN.set(m, hidden); return m; } }
  return null;
}
/** The blocks of a text: Map of line → its last line inside (both from 0). By braces; without one, by indentation. */
function foldsOf(text) {
  const lines = text.split('\n'), out = new Map();
  // comments and texts blanked out, so braces in them don't count
  // (an apostrophe is part of a number in Verilog: no text starts there)
  const bare = text.replace(/(\d)'(?=[sbodh])/gi, '$1 ').replace(/\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?/g, (m) => m.replace(/[^\n]/g, ' ')).split('\n');
  const open = [], braced = new Set();
  bare.forEach((l, i) => {
    for (const ch of l) {
      if (ch === '{') open.push(i);
      else if (ch === '}' && open.length) { const from = open.pop(); if (i - from > 1 && /\{\s*[\uE000-\uF8FF]?\s*$/.test(bare[from])) { out.set(from, i - 1); } if (i > from) braced.add(from); }
    }
  });
  const depth = (l) => l.match(/^[ \t]*/)[0].replace(/\t/g, '  ').length;
  for (let i = 0; i < lines.length - 1; i++) {
    if (out.has(i) || braced.has(i) || !lines[i].trim() || !lines[i + 1].trim() || depth(lines[i + 1]) <= depth(lines[i])) continue;
    let end = i + 1;
    for (let j = i + 1; j < lines.length; j++) { if (!lines[j].trim()) continue; if (depth(lines[j]) <= depth(lines[i])) break; end = j; }
    out.set(i, end);
  }
  return out;
}

/** What a design takes of the chip: [look-up tables, flip-flops, memory blocks]. */
function chipUse(stat) {
  const by = JSON.parse(stat).design.num_cells_by_type || {}, sum = (re) => Object.entries(by).reduce((s, [k, n]) => s + (re.test(k) ? n : 0), 0);
  return [Math.max(sum(/^SB_LUT4$/), sum(/^SB_CARRY$/)), sum(/^SB_DFF/), sum(/^SB_RAM40/)];
}

const CodeMixin = {
  buildCode() {
    const t = $('#cd-text');
    this.code = { id: null, tab: 0, view: 'output', log: '', marks: new Map(), busy: false, seen: 0 };
    t.addEventListener('input', () => this.codeTyped());
    t.addEventListener('scroll', () => this.codeScroll());
    t.addEventListener('keydown', (e) => this.codeKey(e));
    // What is copied is the code itself, folded or not.
    for (const kind of ['copy', 'cut']) t.addEventListener(kind, (e) => {
      const s = t.value.slice(t.selectionStart, t.selectionEnd), all = unfolded(s);
      if (all === s) return;
      e.preventDefault(); e.clipboardData.setData('text/plain', all);
      if (kind === 'cut') document.execCommand('delete');
    });
    t.addEventListener('click', (e) => {                      // (on the dots of a folded block: open it)
      for (const i of $('#cd-paint').querySelectorAll('i.fold')) { const r = i.getBoundingClientRect(); if (e.clientX >= r.left - 2 && e.clientX <= r.left + 32 && e.clientY >= r.top && e.clientY <= r.bottom) { this.foldCode(+i.dataset.row); return; } }
    });
    $('#cd-nums').addEventListener('pointerdown', (e) => e.preventDefault());      // (the caret stays where it is)
    $('#cd-nums').addEventListener('click', (e) => { const b = e.target.closest('b.can'); if (b) this.foldCode(+b.dataset.row); });
    // The messages' height: dragged by their upper edge (or by its arrow keys), and kept.
    const grip = $('#cd-grip'), low = grip.parentElement;
    const tall = (px) => { const room = $('#code').clientHeight; this.settings.codeLow = clamp(px / room, 0.12, 0.8); low.style.setProperty('--low', (this.settings.codeLow * 100).toFixed(2) + '%'); this.codeScroll(); };
    if (this.settings.codeLow > 0) low.style.setProperty('--low', this.settings.codeLow * 100 + '%');
    grip.addEventListener('pointerdown', (e) => {
      e.preventDefault(); grip.setPointerCapture(e.pointerId); grip.classList.add('on');
      const y0 = e.clientY, h0 = low.offsetHeight, move = (q) => tall(h0 + y0 - q.clientY);
      const up = () => { grip.removeEventListener('pointermove', move); grip.classList.remove('on'); this.saveSettings(); };
      grip.addEventListener('pointermove', move); grip.addEventListener('lostpointercapture', up, { once: true });
    });
    grip.addEventListener('dblclick', () => { delete this.settings.codeLow; low.style.removeProperty('--low'); this.saveSettings(); });
    grip.addEventListener('keydown', (e) => { const d = { ArrowUp: 24, ArrowDown: -24 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); tall(low.offsetHeight + d); this.saveSettings(); } });
    $('#cd-convert').onclick = () => this.codeToText();
    $('#cd-big').onclick = () => this.codeFull(!this.code.big);
    $('#cd-upload').onclick = () => this.uploadCode();
    $('#cd-verify').onclick = () => this.compileCode();
    $('#cd-close').onclick = () => this.closeCode();
    $('#cd-more').onclick = (e) => this.codeMenu(e.currentTarget);
    $('#cd-tabs').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.id === 'cd-add') this.addCodeFile();
      else if (+b.dataset.k < 0 && this.codeBoard()?.sheet) { const c = this.codeBoard(); if (!this.fabricBoard()) this.enterSheet(c); if (NARROW()) this.closeCode(); }
      else if (+b.dataset.k === this.code.tab) { if (modeOf(this.codeBoard()) === 'code') this.codeTabMenu(b); } else this.showCodeTab(+b.dataset.k);
    });
    this.segs.cdview = (v) => { this.code.view = v; this.renderCodeBottom(); };
    $('#cd-send').onsubmit = (e) => { e.preventDefault(); this.sendSerial(); };
    $('#cd-line').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.ctrlKey && e.key === 'c' && e.target.selectionStart === e.target.selectionEnd && isPython(this.codeBoard())) { e.preventDefault(); this.stopPython(); } });
    $('#cd-stop').onclick = () => this.stopPython();
    $('#cd-clear').onclick = () => { const c = this.codeBoard(), el = c && this.elOf(c); if (this.code.view === 'serial') { if (el?.st?.tx) { el.st.txCut = (el.st.txCut || 0) + el.st.tx.length; el.st.tx.length = 0; } } else this.code.log = ''; this.renderCodeBottom(); };
    $('#cd-out').addEventListener('click', (e) => { const b = e.target.closest('[data-line]'); if (b) this.goToCode(b.dataset.file, +b.dataset.line); });
    $('#code-input').onchange = async (e) => { const fs = [...e.target.files]; e.target.value = ''; await this.openCodeFiles(fs); };
  },
  codeBoard() { const id = this.code?.id, is = (c) => c.id === id && TYPES[c.type].board; return id ? this.circuit.components.find(is) || (this.stack || []).map((e) => e.comp).find(is) || null : null; },
  /** A double tap on a board: its schematic, or its code. */
  openBoard(c) {
    const m = modeOf(c);
    if (m !== 'schematic' || !NARROW()) this.openCode(c);          // (first: the schematic is then fitted beside it)
    if (m === 'schematic') this.enterSheet(c);
  },
  /** The window, for a board. view: 'output' or 'serial'. */
  openCode(c, view) {
    this.closeMenus();
    if (this.novaOpen) this.closeNova(); this.closePlc();
    const same = this.code.id === c.id;
    this.code.id = c.id;
    if (!same) Object.assign(this.code, { tab: modeOf(c) === 'blocks' ? -1 : 0, notes: [], done: null, log: '', marks: new Map(), views: {}, shown: null });
    if (view) this.code.view = view;
    this.codeOpen = true;
    $('#code').hidden = false;
    requestAnimationFrame(() => $('#code').classList.add('on'));
    this.renderCode();
    this.layoutPanels();
    if (isPython(c)) { pyBoard(c).load(); return; }
    try { const w = compilerOf(c).start(); if (!compilerOf(c).ready) w.postMessage({ preload: true }); } catch { /* said when it is compiled */ }
  },
  /** Another circuit is open: the window goes over to its board, or closes when it has none. */
  followCode(was = this.codeOpen) {
    if (!was) return;
    clearTimeout(this.code.t); this.code.t = 0; this.code.id = null; Blocks.of = null;
    const c = this.circuit.components.find((q) => TYPES[q.type].board);
    if (c) this.openCode(c); else this.closeCode();
  },
  /** Does this step of the undo history lead to another circuit, with the window open on this one's board? */
  leavesCode(e) { return !!(e.doc && this.codeOpen && e.changes.some((q) => q.id === this.code.id)); },
  closeCode() {
    if (!this.codeOpen) return;
    this.codeSave(true);
    this.codeOpen = false; this.codeFull(false);
    $('#code').classList.remove('on');
    setTimeout(() => { if (!this.codeOpen) $('#code').hidden = true; }, 220);
    this.layoutPanels();
  },
  /** Over the whole window, or beside the circuit again. */
  codeFull(on) {
    this.code.big = !!on;
    const b = $('#cd-big'), t = on ? 'Exit full screen' : 'Full screen';
    b.title = t; b.setAttribute('aria-label', t);
    if (this.codeOpen) this.layoutPanels();
  },
  /** All of it, from the part (which may have been changed by an undo, or by someone else). */
  renderCode() {
    const c = this.codeBoard();
    if (!c) { this.closeCode(); return; }
    const mode = modeOf(c), hdl = isVerilog(c), was = $('#code').dataset.mode, pins = hdl && mode === 'code';
    $('#code').dataset.mode = mode;
    if ((was === 'blocks') !== (mode === 'blocks')) this.layoutPanels();
    if (this.code.view === 'serial' && hdl) this.code.view = 'output';
    if (this.code.view === 'pins' && !pins) this.code.view = 'output';
    document.querySelector('.seg[data-seg="cdview"] [data-value="serial"]').hidden = hdl;
    document.querySelector('.seg[data-seg="cdview"] [data-value="pins"]').hidden = !pins;
    document.querySelector('.seg[data-seg="cdview"]').parentElement.classList.toggle('one', hdl && !pins);
    $('#cd-stop').hidden = !isPython(c);
    $('#code-input').accept = isPython(c) ? '.py,.txt,.json,.csv,text/plain' : hdl ? '.v,.sv,.vh,.svh,.pcf,.hex,.mem,text/plain' : '.ino,.h,.hpp,.cpp,.c,.hex,text/plain';
    if (mode === 'choose') { $('#cd-name').textContent = c.name || TYPES[c.type].name; $('#cd-sub').textContent = 'Choose how to program it'; this.renderChoose(c); return; }
    const files = sketchOf(c);
    this.code.tab = clamp(this.code.tab, mode === 'blocks' ? -1 : 0, files.length - 1);
    $('#cd-name').textContent = c.name || TYPES[c.type].name;
    const host = $('#cd-tabs');
    const LOCK = '<svg class="cd-lock" viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>', first = mode === 'code' ? '' : `<button role="tab" data-k="-1" aria-selected="${this.code.tab < 0}">${mode === 'blocks' ? 'Blocks' : 'Schematic'}</button>`;
    host.innerHTML = first + files.map((f, k) => `<button role="tab" ${mode === 'code' ? '' : 'title="Made for you: it can only be looked at" '}data-k="${k}" aria-selected="${k === this.code.tab}" data-l10n="off">${mode === 'code' ? '' : LOCK}${escapeHtml(f.name)}${[...this.code.marks.keys()].some((m) => m.startsWith(f.name + ':')) ? '<i></i>' : ''}</button>`).join('') + (mode !== 'code' ? '' : '<button id="cd-add" title="New file" aria-label="New file"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>');
    $('#cd-convert').hidden = mode === 'code';
    host.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const inBlocks = mode === 'blocks' && this.code.tab < 0;
    $('#cd-blocks').hidden = !inBlocks; document.querySelector('#code .cd-edit').hidden = inBlocks;
    if (inBlocks) { Blocks.show(this, c); this.renderCodeState(); this.renderCodeBottom(); return; }
    const t = $('#cd-text'), f = files[this.code.tab];
    t.readOnly = mode !== 'code';
    // (a file is shown as it was left, its folded blocks folded, unless its text has changed since)
    const views = this.code.views ||= {}, view = views[f.name];
    if (unfolded(t.value) !== f.text || this.code.shown !== f.name) t.value = view !== undefined && unfolded(view) === f.text ? view : f.text;
    this.code.shown = f.name;
    this.paintCode(); this.renderCodeState(); this.renderCodeBottom();
  },
  paintCode() {
    const t = $('#cd-text'), v = t.value, name = sketchOf(this.codeBoard())[this.code.tab].name, can = foldsOf(v), lines = v.split('\n');
    (this.code.views ||= {})[name] = v;
    const rowAt = (at) => { let n = 0; for (let i = v.indexOf('\n'); i >= 0 && i < at; i = v.indexOf('\n', i + 1)) n++; return n; }, rows = [...v.matchAll(FOLD_RE)].map((m) => rowAt(m.index));
    let k = 0;
    $('#cd-paint').innerHTML = (isVerilog(this.codeBoard()) ? colourHdl : isPython(this.codeBoard()) ? colourPython : colourCode)(v).replace(FOLD_RE, (m) => { const row = rows[k++]; return HIDDEN.has(m) ? `<i class="fold" data-row="${row}">${m}</i>` : m; }) + '\n';
    // The lines keep their numbers; a folded one shows what is marked inside it.
    let n = 1;
    $('#cd-nums').innerHTML = lines.map((l, row) => {
      const from = n, shut = [...l.matchAll(FOLD_RE)].some((m) => HIDDEN.has(m[0]));
      n += unfolded(l).split('\n').length;
      let mark = '';
      for (let q = from; q < n; q++) { const m = this.code.marks.get(`${name}:${q}`); if (m && mark !== 'error') mark = m; }
      return `<b data-row="${row}" class="${mark}${shut ? ' can shut' : can.has(row) ? ' can' : ''}">${from}</b>`;
    }).join('');
    this.codeScroll();
  },
  /** Put text in place of a part of what is shown (as typing does, so that undo takes it back). */
  putCode(from, to, text) {
    const t = $('#cd-text'), top = t.scrollTop, left = t.scrollLeft;
    if (matchMedia('(pointer: coarse)').matches && document.activeElement !== t) { t.setRangeText(text, from, to, 'preserve'); this.codeTyped(); }      // (no keyboard called up for it)
    else {
      t.focus({ preventScroll: true }); t.setSelectionRange(from, to);
      if (!document.execCommand('insertText', false, text)) { t.setRangeText(text, from, to, 'preserve'); this.codeTyped(); }
    }
    t.scrollTop = top; t.scrollLeft = left; this.codeScroll();
  },
  /** Fold the block a line shown opens, or unfold it. */
  foldCode(row, only) {
    const t = $('#cd-text'), v = t.value, lines = v.split('\n');
    if (lines[row] === undefined) return;
    const at = lines.slice(0, row).reduce((s, l) => s + l.length + 1, 0), end = at + lines[row].length, caret = t.selectionStart;
    const m = [...lines[row].matchAll(FOLD_RE)].find((q) => HIDDEN.has(q[0]));
    if (m) {
      if (only === 'fold') return;
      const h = HIDDEN.get(m[0]), p = at + m.index;
      this.putCode(p, p + 1, h);
      const c = caret > p ? caret - 1 + h.length : caret; t.setSelectionRange(c, c);
      return;
    }
    const last = foldsOf(v).get(row);
    if (last === undefined || only === 'unfold') return;
    const to = lines.slice(0, last + 1).reduce((s, l) => s + l.length + 1, 0) - 1, mark = foldMark(v.slice(end, to), unfolded(v) + v);
    if (!mark) return;
    this.putCode(end, to, mark);
    const c = caret <= end ? caret : caret < to ? end : caret - (to - end) + 1; t.setSelectionRange(c, c);
  },
  foldAll(on) {
    const t = $('#cd-text'), full = unfolded(t.value);
    let v = full;
    if (on) {
      const lines = full.split('\n'), can = foldsOf(full), out = [];
      for (let i = 0; i < lines.length; i++) { const last = can.get(i), mark = last !== undefined ? foldMark('\n' + lines.slice(i + 1, last + 1).join('\n'), full + out.join('')) : null; out.push(lines[i] + (mark || '')); if (mark) i = last; }
      v = out.join('\n');
    }
    if (v !== t.value) { this.putCode(0, t.value.length, v); t.setSelectionRange(0, 0); t.scrollTop = 0; this.codeScroll(); }
  },
  codeScroll() { const t = $('#cd-text'); $('#cd-paint').style.transform = `translate(${-t.scrollLeft}px, ${-t.scrollTop}px)`; $('#cd-nums').style.transform = `translateY(${-t.scrollTop}px)`; },
  renderCodeState() {
    const c = this.codeBoard(), s = $('#cd-sub');
    if (!c) return;
    const key = sketchKey(c.type, sketchOf(c));
    s.textContent = this.code.busy ? (compilerOf(c).ready ? 'Compiling…' : 'Loading the compiler…') : !c.props.prog ? 'Not on the board yet' : c.props.progOf === 'hex' ? 'Running a .hex file' : c.props.progOf === key ? 'On the board' : 'Changed since the last upload';
    $('#code').classList.toggle('busy', this.code.busy);
    $('#cd-upload').disabled = $('#cd-verify').disabled = this.code.busy;
  },
  /* ---------- typing ---------- */
  codeTyped() {
    const c = this.codeBoard();
    if (!c) return;
    if (modeOf(c) !== 'code') { this.paintCode(); return; }          // (only folded, or unfolded)
    const files = sketchOf(c), k = this.code.tab, text = unfolded($('#cd-text').value);
    if (text === files[k].text) { this.paintCode(); return; }          // (only folded, or unfolded)
    files[k] = { ...files[k], text };
    c.props.files = files;
    if (this.code.marks.size) this.code.marks.clear();
    this.paintCode(); this.renderCodeState(); this.codeSave();
  },
  /** Into the undo history and the autosave: a moment after the last key, or now. */
  codeSave(now) {
    clearTimeout(this.code.t);
    const go = () => { this.code.t = 0; this.code.saving = true; this.commit(); this.code.saving = false; };
    if (now) { if (this.code.t) go(); } else this.code.t = setTimeout(go, 700);
  },
  codeKey(e) {
    e.stopPropagation();
    const t = e.target, mod = e.ctrlKey || e.metaKey, put = (s) => document.execCommand('insertText', false, s);
    const from = t.value.lastIndexOf('\n', t.selectionStart - 1) + 1, line = t.value.slice(from, t.selectionStart), py = isPython(this.codeBoard()), IN = py ? '    ' : '  ';
    if (mod && (e.key === 'u' || e.key === 'Enter')) { e.preventDefault(); this.uploadCode(); }
    else if (mod && e.key === 'r') { e.preventDefault(); this.compileCode(); }
    else if (mod && e.key === 's') { e.preventDefault(); this.codeSave(true); this.saveDefault(); }
    else if (t.readOnly && e.key !== 'Escape' && !e.code.startsWith('Bracket')) return;
    else if (e.key === 'Tab' || (mod && e.key === '/')) {
      e.preventDefault();
      const many = t.value.slice(t.selectionStart, t.selectionEnd).includes('\n');
      if (e.key === 'Tab' && !many && !e.shiftKey) { put(IN.slice(line.length % IN.length)); return; }
      // whole lines: in, out, or as comments
      let end = t.value.indexOf('\n', Math.max(t.selectionStart, t.selectionEnd - (many ? 1 : 0))); if (end < 0) end = t.value.length;
      const ls = unfolded(t.value.slice(from, end)).split('\n'), mark = py ? '#' : '//', off = ls.every((l) => !l.trim() || l.trimStart().startsWith(mark));
      const out = ls.map((l) => (e.key === '/' ? (off ? l.replace(py ? /^(\s*)# ?/ : /^(\s*)\/\/ ?/, '$1') : l.trim() ? mark + ' ' + l : l) : e.shiftKey ? l.replace(py ? /^ {1,4}/ : /^ {1,2}/, '') : IN + l)).join('\n');
      t.setSelectionRange(from, end); put(out); t.setSelectionRange(from, from + out.length);
    } else if (e.key === 'Enter' && !mod) {
      e.preventDefault();
      const pad = line.match(/^\s*/)[0], opens = (isVerilog(this.codeBoard()) ? /(\bbegin(\s*:\s*\w+)?|\bcase[zx]?\s*\(.*\)|[({]|\bmodule\b.*\)\s*;|\belse|\balways\s*@.*\))\s*(\/\/.*)?$/ : py ? /[:([{]\s*(#.*)?$/ : /\{\s*$/).test(line), closes = t.value[t.selectionEnd] === '}', ends = py && /^\s+(return|break|continue|pass|raise)\b/.test(line);
      put('\n' + (ends ? pad.slice(IN.length) : pad) + (opens ? IN : ''));
      if (opens && closes) { const p = t.selectionStart; put('\n' + pad); t.setSelectionRange(p, p); }
    } else if (py && e.key === 'Backspace' && /^\s+$/.test(line) && t.selectionStart === t.selectionEnd) { e.preventDefault(); t.setSelectionRange(t.selectionStart - (((line.length - 1) % 4) + 1), t.selectionStart); document.execCommand('delete'); }
    else if (!py && e.key === '}' && /^\s+$/.test(line) && t.selectionStart === t.selectionEnd) { e.preventDefault(); t.setSelectionRange(Math.max(from, t.selectionStart - 2), t.selectionStart); put('}'); }
    else if (mod && e.shiftKey && (e.code === 'BracketLeft' || e.code === 'BracketRight')) {       // (as in other editors)
      e.preventDefault();
      const on = e.code === 'BracketLeft', can = foldsOf(t.value);
      let row = t.value.slice(0, t.selectionStart).split('\n').length - 1;
      if (on) while (row > 0 && !(can.has(row) && can.get(row) >= t.value.slice(0, t.selectionStart).split('\n').length - 1)) row--;
      this.foldCode(row, on ? 'fold' : 'unfold');
    } else if (e.key === 'Escape') { if (this.code.big) this.codeFull(false); else t.blur(); }
  },
  goToCode(file, line) {
    const c = this.codeBoard(), k = c ? sketchOf(c).findIndex((f) => f.name === file) : -1;
    if (k < 0) return;
    this.showCodeTab(k);
    const t = $('#cd-text');
    // The line shown that has it: unfolded, while it is inside a folded block.
    let row = 0;
    for (let tries = 0; tries < 60; tries++) {
      const shown = t.value.split('\n'); let n = 1; row = 0;
      while (row < shown.length - 1 && n + unfolded(shown[row]).split('\n').length <= line) n += unfolded(shown[row++]).split('\n').length;
      if (n === line || unfolded(shown[row]) === shown[row]) break;
      this.foldCode(row, 'unfold');
    }
    line = row + 1;
    const ls = t.value.split('\n'), at = ls.slice(0, line - 1).reduce((s, l) => s + l.length + 1, 0);
    t.focus(); t.setSelectionRange(at, at + (ls[line - 1] || '').length);
    t.scrollTop = Math.max(0, (line - 4) * parseFloat(getComputedStyle(t).lineHeight));
  },
  /* ---------- the files ---------- */
  showCodeTab(k) { this.codeSave(true); this.code.tab = k; $('#cd-text').scrollTop = 0; $('#cd-text').scrollLeft = 0; this.renderCode(); },
  setCodeFiles(files, tab = this.code.tab) { const c = this.codeBoard(); c.props.files = files; this.code.tab = tab; this.code.marks.clear(); this.commit(); this.renderCode(); },
  async askCodeName(text, was, files) {
    const n = await this.ask(text, { ok: 'Done', input: was });
    if (n === null || n === false || n === undefined) return null;
    let name = String(n).trim();
    const hdl = isVerilog(this.codeBoard()), py = isPython(this.codeBoard());
    if (name && !/\.\w+$/.test(name)) name += hdl ? '.v' : py ? '.py' : '.h';
    if (!codeFile(this.codeBoard()).test(name)) { this.toast(py ? 'A file’s name is letters, digits, - and _, ending in .py, .txt, .json or .csv' : hdl ? 'A file’s name is letters, digits, - and _, ending in .v, .sv, .vh, .pcf or .hex' : 'A file’s name is letters, digits, - and _, ending in .h, .cpp, .c or .ino'); return null; }
    if (files.some((f) => f.name.toLowerCase() === name.toLowerCase() && f.name !== was)) { this.toast(`There is already a “${name}”`); return null; }
    return name;
  },
  async addCodeFile() {
    this.codeSave(true);
    const hdl = isVerilog(this.codeBoard()), py = isPython(this.codeBoard()), files = sketchOf(this.codeBoard()), name = await this.askCodeName('Name of the new file:', hdl ? 'helper.v' : py ? 'helper.py' : 'helper.h', files);
    if (!name) return;
    const stem = name.replace(/\.\w+$/, ''), text = py ? '' : hdl ? (/\.s?v$/.test(name) ? `module ${stem.replace(/\W/g, '_')} (\n  input  CLK,\n  output q\n);\n\nendmodule\n` : /\.pcf$/.test(name) ? '# set_io  port  pin\n' : '') : /\.h(pp)?$/.test(name) ? '#pragma once\n\n' : /\.c(pp)?$/.test(name) ? (files.some((f) => f.name === stem + '.h') ? `#include "${stem}.h"\n\n` : '#include <Arduino.h>\n\n') : '';
    this.setCodeFiles([...files, { name, text }], files.length);
    $('#cd-text').focus();
  },
  codeTabMenu(b) {
    const k = this.code.tab, files = sketchOf(this.codeBoard()), f = files[k];
    const py = isPython(this.codeBoard()), list = [{ value: 'rename', label: 'Rename…' }, ...(k ? [{ value: 'delete', label: 'Delete' }] : [])];
    if (py && !k) { this.toast('main.py is what the board runs: it keeps its name'); return; }
    this.pick(b, list, null, async (v) => {
      if (v === 'rename') { const name = await this.askCodeName('Name of the file:', f.name, files); if (!name) return; if (!k && !isVerilog(this.codeBoard()) && !name.endsWith('.ino')) { this.toast('The first file is the sketch itself: its name ends in .ino'); return; } files[k] = { ...f, name }; this.setCodeFiles(files); }
      else if (await this.confirm(`Delete “${f.name}”?`, 'Delete')) this.setCodeFiles(files.filter((_, i) => i !== k), 0);
    });
  },
  codeMenu(b) {
    const c = this.codeBoard(), hdl = isVerilog(c), mode = modeOf(c), own = mode === 'code';
    if (mode === 'choose') return;
    this.pick(b, [...(this.code.tab < 0 ? [] : [{ value: 'fold', label: 'Fold all' }, { value: 'unfold', label: 'Unfold all' }]), ...(hdl || !own ? [] : [{ value: 'lib', label: 'Include a library…' }]), ...(own ? [{ value: 'open', label: 'Open files…' }] : []), { value: 'save', label: hdl || isPython(c) ? 'Save as a folder' : 'Save as an Arduino folder' }, ...(own ? [] : [{ value: 'text', label: 'Convert to text…' }]), { value: 'over', label: 'Start over…' }], null, (v) => {
      if (v === 'over') this.codeOver();
      else if (v === 'text') this.codeToText();
      else if (v === 'fold' || v === 'unfold') this.foldAll(v === 'fold');
      else if (v === 'open') $('#code-input').click();
      else if (v === 'lib') setTimeout(() => this.pick(b, (isPython(c) ? PY_LIBRARIES : LIBRARIES).map((l, i) => ({ value: i, label: l[0] })), null, (i) => (isPython(c) ? this.addPython(PY_LIBRARIES[+i]) : this.includeLibrary(LIBRARIES[+i]))), 60);
      else { const files = sketchOf(this.codeBoard()), dir = files[0].name.replace(/\.\w+$/, ''); this.saveBlob(KiCad.zip(files.map((f) => ({ name: `${dir}/${f.name}`, text: f.text }))), `${dir}.zip`, hdl ? 'Verilog design' : isPython(c) ? 'MicroPython program' : 'Arduino sketch', 'zip'); }
    });
  },
  /** The text made from blocks or a schematic becomes the program itself, to be written on. There is no way back. */
  async codeToText() {
    const c = this.codeBoard(), mode = c && modeOf(c);
    if (mode !== 'blocks' && mode !== 'schematic') return;
    if (mode === 'blocks' && Blocks.ws && Blocks.of === c.id) Blocks.write();
    if (mode === 'schematic' && fabricOf(c).errors.length) { this.toast('This schematic has mistakes: fix them first'); this.compileCode(); return; }
    const ask = mode === 'blocks' && isPython(c) ? 'Turn the blocks into MicroPython? The blocks are deleted, and text can’t be turned back into blocks. This can’t be undone.' : mode === 'blocks' ? 'Turn the blocks into Arduino code? The blocks are deleted, and text can’t be turned back into blocks. This can’t be undone.' : 'Turn the schematic into Verilog? The schematic is deleted, and text can’t be turned back into a schematic. This can’t be undone.';
    if (!await this.confirm(ask, 'Convert') || this.codeBoard() !== c || modeOf(c) !== mode) return;
    const was = sketchOf(c), same = c.props.progOf === sketchKey(c.type, was), files = was.map((q, i) => (i ? q : { ...q, text: q.text.replace(/^(?:\/\/|#) Made from the [^\n]*\n\n?/, '') }));
    const at = (this.stack || []).findIndex((e) => e.comp === c); if (at >= 0) this.leaveTo(at);
    delete c.sheet; delete c.props.blocks; c.props.files = files;
    if (same) c.props.progOf = sketchKey(c.type, files);            // (what runs is still what is written)
    Object.assign(this.code, { tab: 0, log: '', notes: [], done: null, views: {}, shown: null, ports: null, portsOf: null }); this.code.marks.clear();
    this.commit(); this.renderCode();
  },
  /** What is written is deleted, and the way to program the board can be chosen again. */
  async codeOver() {
    const c = this.codeBoard();
    if (!await this.confirm('Delete this program and choose again how to program the board?', 'Delete') || this.codeBoard() !== c) return;
    const at = (this.stack || []).findIndex((e) => e.comp === c); if (at >= 0) this.leaveTo(at);
    delete c.sheet; c.props.files = []; c.props.prog = c.props.progOf = ''; delete c.props.blocks;
    Object.assign(this.code, { tab: 0, log: '', notes: [], done: null, views: {}, shown: null, ports: null, portsOf: null }); this.code.marks.clear();
    this.commit(); this.renderCode();
  },
  /** Nothing is written yet: as text, or drawn? */
  renderChoose(c) {
    const host = $('#cd-choose'), hdl = isVerilog(c), py = isPython(c);
    host.innerHTML = '';
    const card = (icon, title, text, go) => { const b = document.createElement('button'); b.className = 'cd-way'; b.innerHTML = ICONS[icon]; const t = document.createElement('b'), s = document.createElement('span'); t.textContent = title; s.textContent = text; b.append(t, s); b.onclick = go; host.appendChild(b); };
    const start = (tab) => { Object.assign(this.code, { tab, views: {}, shown: null }); this.commit(); this.renderCode(); };
    if (hdl) card('chip', 'Schematic', 'Build its inside from gates, flip-flops, counters and other parts.', () => { c.sheet = newFabric(); start(0); this.enterSheet(c); if (NARROW()) this.closeCode(); });
    else card('blocks', 'Blocks', 'Put it together from blocks, like in Scratch.', () => { c.props.blocks = py ? PyBlocks.fresh(c).blocks : Blocks.EMPTY; c.props.files = py ? [{ name: 'main.py', text: PyBlocks.fresh(c).text }] : [{ name: 'sketch.ino', text: 'void setup() {\n}\n\nvoid loop() {\n}\n' }]; start(-1); });
    card('code', hdl ? 'Verilog' : py ? 'MicroPython' : 'Arduino code', hdl ? 'Describe its logic in text, as engineers do.' : py ? 'Write it as text, in Python.' : 'Write it as text, as in the Arduino IDE.', () => { c.props.files = sketchOf(c); start(0); });
    const p = document.createElement('p'); p.textContent = hdl ? 'A schematic also shows the Verilog made from it. To choose the other way later, start over from the ⋯ menu.' : 'Blocks also show the code made from them. To choose the other way later, start over from the ⋯ menu.'; host.appendChild(p);
  },
  /** A driver beside the program, and what using it looks like at the top of the program. */
  addPython([, file, uses, text]) {
    const use = this.codeBoard().type === 'esp32' ? uses.replace('sda=Pin(0), scl=Pin(1)', 'sda=Pin(21), scl=Pin(22)') : uses;
    const files = sketchOf(this.codeBoard()), have = !file || files.some((f) => f.name === file), k = files.findIndex((f) => f.name === 'main.py'), heads = use.split('\n').filter((l) => /^(from|import) /.test(l) && !files[k].text.includes(l));
    if (have && !heads.length) { this.toast('It is included already'); return; }
    // (the imports; then how it is used, as comments to take from)
    files[k] = { ...files[k], text: heads.map((l) => l + '\n').join('') + use.split('\n').filter((l) => l && !/^(from|import) /.test(l)).map((l) => `# ${l}\n`).join('') + '\n' + files[k].text };
    this.setCodeFiles(have ? files : [...files, { name: file, text }], k);
  },
  /** Ctrl C to the board: its program stops, and Python waits for lines typed in. */
  stopPython() { const st = this.elOf(this.codeBoard())?.st; if (st?.rx) st.rx.push(3); },
  includeLibrary([, ...heads]) {
    const files = sketchOf(this.codeBoard()), k = this.code.tab, add = heads.filter((h) => !files[k].text.includes(h)).map((h) => `#include ${h}\n`).join('');
    if (!add) { this.toast('It is included already'); return; }
    files[k] = { ...files[k], text: add + files[k].text }; this.setCodeFiles(files);
  },
  async openCodeFiles(fs) {
    const c = this.codeBoard();
    if (!c || !fs.length) return;
    const hdl = isVerilog(c), py = isPython(c), hex = !hdl && !py && fs.find((f) => /\.hex$/i.test(f.name));
    if (hex) {
      const u = hexBytes(await hex.text());
      if (!u.length || u.length > 32768) { this.toast('That .hex file isn’t a program for this board'); return; }
      c.props.prog = bytesB64(u); c.props.progOf = 'hex'; this.commit(); this.renderCodeState(); this.setRunning(true); return;
    }
    const got = [];
    for (const f of fs) if (codeFile(c).test(f.name)) got.push({ name: f.name, text: (await f.text()).replace(/\r\n?/g, '\n') });
    if (!got.length) { this.toast(py ? 'These aren’t files of a program (.py, .txt, .json or .csv)' : hdl ? 'These aren’t files of a design (.v, .sv, .vh, .pcf, .hex or .mem)' : 'These aren’t files of a sketch (.ino, .h, .cpp, .c or .hex)'); return; }
    // a sketch replaces what is there; other files join it
    if (py && got.length === 1 && /\.py$/.test(got[0].name) && got[0].name !== 'main.py' && sketchOf(c)[0].text === newPython(c)) got[0].name = 'main.py';      // (one program: it is the one to run)
    const ino = got.some((f) => f.name.endsWith('.ino')), old = sketchOf(c), names = new Set(got.map((f) => f.name));
    this.setCodeFiles(ino ? got.sort((a, b) => b.name.endsWith('.ino') - a.name.endsWith('.ino')) : [...old.filter((f) => !names.has(f.name)), ...got], ino ? 0 : old.length);
  },
  /* ---------- compiling ---------- */
  /** Compile the sketch: its program (base64), or null. */
  async compileCode() {
    const c = this.codeBoard();
    if (!c || this.code.busy) return null;
    this.codeSave(true);
    if (isVerilog(c)) return this.compileHdl(c);
    if (isPython(c)) return this.checkPython(c);
    const files = sketchOf(c), key = sketchKey(c.type, files);
    if (modeOf(c) === 'code') c.props.files = files;
    this.code.busy = true; this.code.marks.clear(); this.code.view = 'output'; this.code.log = ''; this.code.notes = [];
    this.renderCodeState(); this.renderCodeBottom();
    const r = await Compiler.compile(TYPES[c.type].compile, files);
    this.code.busy = false;
    let prog = null;
    const dir = files[0].name.replace(/\.ino$/, '') + '/';
    this.code.log = String(r.error || r.log || '').split('\n').map((l) => (l.startsWith(dir) ? l.slice(dir.length) : l.replace(` from ${dir}`, ' from '))).join('\n').trim();
    if (r.hex) {
      const u = hexBytes(r.hex);
      const room = c.type === 'mega' ? 253952 : 32256;                    // (what the bootloader leaves)
      if (u.length > room) this.code.log = `The program is too big: ${u.length} bytes, and the board has room for ${room}.`;
      else { prog = { data: bytesB64(u), key }; this.code.done = [`Compiled: ${u.length} bytes (${Math.round((100 * u.length) / room)}% of the board’s memory).`, r.libraries?.length ? `Libraries: ${r.libraries.join(', ')}` : '']; }
    } else if (!r.error) this.code.log = 'The compiler couldn’t be loaded. The first time, it needs the internet; after that it works offline.';
    if (!prog) this.code.done = null;
    for (const m of this.code.log.matchAll(/^([\w\-.]+):(\d+)(?::\d+)?: (?:fatal )?(error|warning)/gm)) { const id = `${m[1]}:${m[2]}`; if (this.code.marks.get(id) !== 'error') this.code.marks.set(id, m[3]); }
    if (this.codeOpen) this.renderCode();
    return prog;
  },
  /** For a Pico: its files, once the firmware has found no mistake in how they are written. */
  async checkPython(c) {
    const files = sketchOf(c), key = sketchKey(c.type, files), K = this.code;
    c.props.files = files;
    K.busy = true; K.marks.clear(); K.view = 'output'; K.log = ''; K.notes = []; K.done = null;
    this.renderCodeState(); this.renderCodeBottom();
    const B = pyBoard(c), up = await B.load();
    await new Promise((r) => setTimeout(r, 30));                   // (what is said gets on the screen first)
    const list = files.map((f) => [f.name, f.text]), im = up ? B.image(list) : null;
    K.busy = false;
    let prog = null;
    if (!im) K.notes = ['MicroPython couldn’t be loaded. The first time, it needs the internet; after that it works offline.'];
    else if (im.error) K.notes = [im.error];
    else if (im.errors.length) K.log = im.errors.map((e) => { const l = e.split('\n'), at = [...e.matchAll(/File "([\w\-.]+)", line (\d+)/g)].filter((m) => m[1] !== '<stdin>').pop(); return `${at ? `${at[1]}:${at[2]}: ` : ''}error: ${l[l.length - 1]}`; }).join('\n');
    else { prog = { data: JSON.stringify(list), key }; K.done = [`Ready: ${files.length > 1 ? `${files.length} files` : '1 file'}, ${fmtSI(list.reduce((s, f) => s + new Blob([f[1]]).size, 0), 'B', 3)}.`]; }
    for (const m of K.log.matchAll(/^([\w\-.]+):(\d+): (error)/gm)) K.marks.set(`${m[1]}:${m[2]}`, m[3]);
    if (this.codeOpen) this.renderCode();
    return prog;
  },
  /** The same for Verilog: the design, with what it takes of the chip. */
  async compileHdl(c) {
    const drawn = modeOf(c) === 'schematic', gen = drawn ? fabricOf(c) : null, files = sketchOf(c), key = sketchKey(c.type, files), K = this.code;
    if (!drawn) c.props.files = files;
    K.busy = true; K.marks.clear(); K.view = 'output'; K.log = ''; K.notes = []; K.done = null;
    if (gen?.errors.length) { K.busy = false; K.notes = gen.errors.map((e) => ({ error: true, msg: e.msg || this.errorText(e.width), places: this.fabricPlaces(c, e.places) })); this.renderCode(); return null; }
    this.renderCodeState(); this.renderCodeBottom();
    const r = await Synth.ask({ files, keep: drawn }), pcf = files.filter((f) => f.name.endsWith('.pcf')).map((f) => readPcf(f.text, f.name)), pins = new Map(pcf.flatMap((p) => [...p.map]));
    K.busy = false;
    let prog = null;
    K.log = hdlLog(r.error || r.log);
    if (drawn && !r.error) K.log = '';                                // (what it warns of is in the text it didn't come from by hand)
    if (r.net) {
      let p = null, use = null;
      try { p = packDesign(JSON.parse(r.net), { map: pins }, gen ? gen.wires.map((w) => w.name) : []); use = chipUse(r.stat); } catch (e) { p = { error: String(e.message || e) }; }
      const data = p.design && JSON.stringify(p.design), logic = data && logicOf(data);
      if (!logic) { if (p.error) K.log = [K.log, p.error].filter(Boolean).join('\n'); else K.notes = ['This design can’t be run here.']; }
      else if (use && (use[0] > 1280 || use[1] > 1280 || use[2] > 16)) K.notes = [`The design is too big for the chip: ${use[0]} of 1280 look-up tables, ${use[1]} of 1280 flip-flops, ${use[2]} of 16 memory blocks.`];
      else {
        prog = { data, key }; K.ports = p.design.ports; K.portsOf = c.id;
        K.notes = [...pcf.flatMap((q) => q.notes), ...p.notes, ...(gen ? gen.warnings.map((w) => ({ msg: w.msg, places: this.fabricPlaces(c, w.places) })) : [])];
        K.done = ['Compiled.', use ? `Look-up tables: ${use[0]} of 1280 · flip-flops: ${use[1]} of 1280 · memory blocks: ${use[2]} of 16` : ''];
      }
    } else if (!r.error) K.notes = [r.failed && r.failed !== 'load' && /exnref|CompileError|WebAssembly/i.test(r.failed) ? 'This browser is too old for the Verilog compiler: update it and try again.' : 'The compiler couldn’t be loaded. The first time, it needs the internet; after that it works offline.'];
    for (const m of [K.log, ...K.notes.filter((n) => typeof n === 'string')].join('\n').matchAll(/^([\w\-.]+):(\d+)(?::\d+)?: (error|warning)/gm)) { const id = `${m[1]}:${m[2]}`; if (K.marks.get(id) !== 'error') K.marks.set(id, m[3]); }
    if (this.codeOpen) this.renderCode();
    return prog;
  },
  async uploadCode() {
    const c = this.codeBoard(), p = await this.compileCode();
    if (!p || this.codeBoard() !== c) return;
    c.props.prog = p.data; c.props.progOf = p.key;
    if (isVerilog(c) || isPython(c)) c._again = true;
    const el = this.elOf(c); if (el?.st) el.st.mcu = null;          // (the same program again starts again too)
    if (el?.st?.tx) { el.st.tx.length = 0; el.st.txCut = 0; }
    this.boardPace(); this.commit(); if (this.inSheet()) this.autosave(); this.setRunning(true);
    if (isPython(c)) this.code.view = 'serial';
    else if (!isVerilog(c) && /\bSerial\s*\.\s*begin\b/.test(sketchOf(c).map((f) => f.text).join('\n'))) this.code.view = 'serial';
    this.renderCode();
  },
  /** Places in a board's schematic, as the whole circuit has them. */
  fabricPlaces(c, places) { const at = this.idOfBoard(c) + '/'; return (places || []).map((p) => ({ ...p, scope: at + p.scope })); },
  /* ---------- below: messages, serial monitor ---------- */
  renderCodeBottom() {
    const v = this.code.view, out = $('#cd-out');
    this.setSeg('cdview', v);
    $('#cd-send').hidden = v !== 'serial'; $('#cd-clear').hidden = v === 'pins';
    if (v === 'pins') { this.renderPins(); return; }
    if (v === 'serial') { this.code.seen = -1; out.className = 'serial'; out.dataset.l10n = 'off'; this.liveCode(); return; }
    const hdl = isVerilog(this.codeBoard());
    out.className = ''; delete out.dataset.l10n; out.innerHTML = '';
    const line = (t, cls, at) => { const d = document.createElement(at ? 'button' : 'div'); d.className = cls; d.textContent = t; if (at) { d.dataset.file = at[0]; d.dataset.line = at[1]; } out.appendChild(d); return d; };
    if (this.code.busy) line(isPython(this.codeBoard()) ? (pyBoard(this.codeBoard()).up ? 'Checking…' : this.codeBoard().type === 'esp32' ? 'Loading MicroPython and the ESP32 (about 4 MB, the first time only)…' : 'Loading MicroPython (about 0.7 MB, the first time only)…') : compilerOf(this.codeBoard()).ready ? 'Compiling…' : hdl ? 'Loading the compiler (about 16 MB, the first time only)…' : 'Loading the compiler (about 6 MB, the first time only)…', 'muted');
    for (const l of this.code.log ? this.code.log.split('\n') : []) { const m = l.match(/^([\w\-.]+):(\d+)(?::\d+)?: (?:fatal )?(error|warning|note)/); line(l, m ? m[3] : '', m && [m[1], m[2]]).dataset.l10n = 'off'; }
    if (!this.code.busy) for (const t of this.code.notes || []) { if (t.msg) { const b = line(t.msg, t.error ? 'error' : 'warning', t.places?.length ? ['', 0] : null); if (t.places?.length) { delete b.dataset.line; b.onclick = () => this.goToError(t); } continue; } const m = t.match(/^([\w\-.]+):(\d+): warning: /), p = t.match(/^(\S+): warning: /); line(m ? t : p ? `${p[1]}: ${t.slice(p[0].length)}` : t, 'warning', m && [m[1], m[2]]); }
    if (!this.code.busy && this.code.done) for (const l of this.code.done) if (l) line(l, 'good');
    if (!out.children.length) line(isPython(this.codeBoard()) ? 'Upload puts the program on the board and starts it.' : hdl ? 'Upload makes logic of the design and starts it on the board.' : 'Upload compiles the sketch and starts it on the board.', 'muted');
  },
  /** Which port of the design is which pin: each with a choice, kept in pins.pcf. */
  renderPins() {
    const out = $('#cd-out'), c = this.codeBoard(), K = this.code;
    out.className = 'pins'; delete out.dataset.l10n; out.innerHTML = '';
    if (K.portsOf !== c.id) { try { K.ports = JSON.parse(c.props.prog).ports; } catch { K.ports = null; } K.portsOf = c.id; }
    const ports = Array.isArray(K.ports) ? K.ports.slice(0, 500).filter((p) => Array.isArray(p) && typeof p[0] === 'string') : [];
    if (!ports.length) { const d = document.createElement('div'); d.className = 'muted'; d.textContent = 'Compile the design to see its ports here.'; out.appendChild(d); return; }
    const files = sketchOf(c), set = new Map(files.filter((f) => f.name.endsWith('.pcf')).flatMap((f) => [...readPcf(f.text).map])), taken = new Map();
    const now = ports.map(([port, dir, pin]) => { const s = set.get(port), own = FPGA_PINS.indexOf(port.toUpperCase().replace(/\[(\d+)\]$/, '$1')); return [port, dir, s ? s.pin : own >= 0 ? own : -1, !!s?.pull, own, s?.std || 0]; });
    for (const [port, , pin] of now) if (pin >= 0 && !taken.has(pin)) taken.set(pin, port);
    // one standard for all of them (a bus has many pins), or each its own
    const list = IO_STD.map((s, i) => ({ value: i, label: s.name })), io = now.filter((p) => p[2] >= 0 && p[2] < PIN_LED), stdOf = (v, all, set) => { const d = this.dropdown(all ? [{ value: '', label: '—' }, ...list] : list, v, (x) => { if (x !== '') set(+x); }); d.title = 'I/O standard'; d.dataset.l10n = 'off'; return d; };
    if (io.length > 1) {
      const row = document.createElement('div'), t = document.createElement('span'); row.className = 'cd-pin all'; t.textContent = 'I/O standard of all pins';
      row.append(t, stdOf(io.every((p) => p[5] === io[0][5]) ? io[0][5] : '', true, (std) => this.setPins(io.map(([port, , pin, pull]) => [port, pin, pull, std])))); out.appendChild(row);
    }
    for (const [port, dir, pin, pull, own, std] of now) {
      const row = document.createElement('div'); row.className = 'cd-pin';
      const name = document.createElement('b'); name.textContent = port; name.dataset.l10n = 'off';
      const kind = document.createElement('span'); kind.textContent = dir === 'output' ? 'Output' : dir === 'inout' ? 'Both ways' : 'Input';
      const may = FPGA_PINS.map((n, i) => i).filter((i) => (dir === 'output' ? i < PIN_BTN : dir === 'inout' ? i < PIN_LED : i < PIN_LED || i >= PIN_BTN));
      const dd = this.dropdown([...(own < 0 || pin < 0 ? [{ value: -1, label: '—' }] : []), ...may.map((i) => ({ value: i, label: FPGA_PINS[i] + (taken.has(i) && taken.get(i) !== port ? ` (${taken.get(i)})` : '') }))], pin, (v) => this.setPins([[port, +v, pull, std]]));
      dd.dataset.l10n = 'off';
      const who = document.createElement('div'); who.append(name, kind); row.append(who, dd);
      if (pin >= 0 && pin < PIN_LED) row.append(stdOf(std, false, (s) => this.setPins([[port, pin, pull, s]])));
      if (dir !== 'output' && pin >= 0 && pin < PIN_LED) {
        const p = document.createElement('div'), l = document.createElement('span'), t = document.createElement('button'); p.className = 'cd-pull'; l.textContent = 'Pull-up';
        t.className = 'switch'; t.setAttribute('role', 'switch'); t.setAttribute('aria-label', 'Pull-up'); t.setAttribute('aria-checked', String(pull)); t.onclick = () => this.setPins([[port, pin, !pull, std]]);
        p.append(l, t); row.append(p);
      }
      out.appendChild(row);
    }
  },
  /** Write what is chosen into pins.pcf. list: [[port, pin, pull-up, standard]] */
  setPins(list) {
    const files = sketchOf(this.codeBoard()); let k = files.findIndex((f) => f.name.endsWith('.pcf'));
    if (k < 0) { files.push({ name: 'pins.pcf', text: '# Which port is which pin of the board: set_io  port  pin\n' }); k = files.length - 1; }
    // its line, wherever it is, or a new one
    const ports = new Set(list.map((p) => p[0])), keep = files.map((f) => (f.name.endsWith('.pcf') ? { ...f, text: f.text.split('\n').filter((l) => !(/^\s*set_io\b/.test(l) && l.replace(/#.*/, '').trim().split(/\s+/).some((w) => ports.has(w)))).join('\n') } : f));
    let t = keep[k].text; if (t && !t.endsWith('\n')) t += '\n';
    for (const [port, pin, pull, std] of list) if (pin >= 0) { const io = pin < PIN_LED; t += `set_io ${io && pull ? '-pullup yes ' : ''}${io && std ? `-iostandard ${IO_STD[std].id} ` : ''}${port} ${FPGA_PINS[pin]}\n`; }
    keep[k].text = t;
    const top = $('#cd-out').scrollTop; this.setCodeFiles(keep); $('#cd-out').scrollTop = top;
  },
  /** What the program sends, as it comes. */
  liveCode() {
    if (!this.codeOpen) return;
    const c = this.codeBoard();
    if (!c) { this.closeCode(); return; }
    if (this.code.view !== 'serial') return;
    const st = this.elOf(c)?.st, tx = st?.tx || [], at = (st?.txCut || 0) + tx.length, sig = `${st?.starts || 0}:${at}`, out = $('#cd-out');
    const baud = st?.mcu?.usart?.txEnable ? st.mcu.usart.baudRate : 0, near = [300, 1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 250000, 500000, 1000000].find((b) => Math.abs(b - baud) < b * 0.04);
    $('#cd-baud').textContent = baud ? `${near || baud} baud` : '';
    if (sig === this.code.seen) return;
    this.code.seen = sig;
    const down = out.scrollHeight - out.scrollTop - out.clientHeight < 30, last = tx.slice(-12000);
    out.textContent = last.length ? terminalText(new TextDecoder().decode(Uint8Array.from(last))) : '';
    if (down) out.scrollTop = out.scrollHeight;
  },
  sendSerial() {
    const c = this.codeBoard(), st = c && this.elOf(c)?.st, i = $('#cd-line');
    if (!st?.rx) return;
    st.rx.push(...new TextEncoder().encode(i.value + '\n'));
    i.value = ''; i.focus();
  },
  /* A program is written for real time: a circuit that crawls (as a new one does) is brought up to it. */
  boardPace() {
    const s = this.circuit.settings;
    if (simRate(s) >= 0.05) return;
    if (s.dt < 1e-4) s.dt = 1e-4;
    setSimRate(s, 1); this.updateSpeedTitle();
  },
  /* In the side panel. */
  inspectBoard(host, c) {
    this.actions(host, modeOf(c) === 'schematic' ? [['chip', 'Schematic', () => this.enterSheet(c)], ['code', 'Code', () => this.openCode(c)]] : c.type === 'esp32' ? [['code', 'Code', () => this.openCode(c)], ['globe', 'Web page', () => this.openNet(c)]] : [['code', 'Code', () => this.openCode(c), 'wide']]);
  },
};
