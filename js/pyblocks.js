'use strict';
// The blocks of the Raspberry Pi Pico and the ESP32: the same as the Arduino's (js/blocks.js), with their own pins, which make a MicroPython
// program: main.py, and the drivers it uses (PY_LIBRARIES in js/code.js) as files beside it. What a block does must be the same on both boards.

const PyBlocks = {
  EMPTY: JSON.stringify({ blocks: { languageVersion: 0, blocks: [
    { type: 'ard_setup', x: 30, y: 30, deletable: false },
    { type: 'ard_loop', x: 30, y: 150, deletable: false, next: { block: { type: 'ard_toggle', fields: { PIN: '25' }, next: { block: { type: 'ard_wait', inputs: { S: { shadow: { type: 'math_number', fields: { NUM: 0.5 } } } } } } } } },
  ] } }),
  FIRST: '# Made from the blocks: change those, not this.\n\nfrom machine import Pin\nimport time\n\npin25 = Pin(25, Pin.OUT)\n\nwhile True:\n    pin25.toggle()\n    time.sleep(0.5)\n',
  ESP_FIRST: '# Made from the blocks: change those, not this.\n\nfrom machine import Pin\nimport time\n\npin2 = Pin(2, Pin.OUT)\n\nwhile True:\n    pin2.value(not pin2.value())\n    time.sleep(0.5)\n',
  /** A new program: { blocks, text }. */
  fresh: (c) => (c.type === 'esp32' ? { blocks: PyBlocks.EMPTY.replace('"PIN":"25"', '"PIN":"2"'), text: PyBlocks.ESP_FIRST } : { blocks: PyBlocks.EMPTY, text: PyBlocks.FIRST }),
  pins: () => (Blocks.kind === 'esp32' ? [['2 (LED)', '2'], ...[4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39].map((i) => [String(i), String(i)])] : [['25 (LED)', '25'], ...range(23, (i) => [String(i), String(i)]), ...[26, 27, 28].map((i) => [String(i), String(i)])]),

  /* Functions the program takes along when a block needs them: [what they import, their text]. */
  HELP: {
    Button: ['', 'class Button:\n    # A button from a pin to ground. Its contacts have 10 ms to settle.\n    def __init__(self, pin):\n        self.pin, self.was = pin, False\n\n    def pressed(self):\n        now = not self.pin.value()\n        start = now and not self.was\n        if now != self.was:\n            time.sleep_ms(10)\n        self.was = now\n        return start'],
    waiting: ['sys select', '# Has something arrived over serial?\ndef waiting():\n    return bool(serial.poll(0))'],
    number: ['', '# The number a text starts with, or 0.\ndef number(text):\n    text = str(text).strip()\n    for end in range(len(text), 0, -1):\n        try:\n            return float(text[:end])\n        except ValueError:\n            pass\n    return 0'],
    mapped: ['', '# v from the range a to b, as a whole number in the range c to d.\ndef mapped(v, a, b, c, d):\n    return int((v - a) * (d - c) / (b - a) + c) if a != b else c'],
    count: ['', '# From a to z, both counted in, up or down.\ndef count(a, z, by):\n    by, up = abs(by) or 1, a <= z\n    while a <= z if up else a >= z:\n        yield a\n        a += by if up else -by'],
    letter: ['', '# One character of a text; counted from its end when at is negative.\ndef letter(text, at):\n    at = int(at) + (len(text) if at < 0 else 0)\n    return text[at:at + 1] if at >= 0 else ""'],
    part: ['', '# A part of a text, both ends counted in; from its end when a place is negative.\ndef part(text, a, z):\n    a, z = (int(p) + (len(text) if p < 0 else 0) for p in (a, z))\n    return text[max(a, 0):max(z + 1, 0)]'],
    is_prime: ['', 'def is_prime(n):\n    n = int(n)\n    return n > 1 and all(n % d for d in range(2, int(n ** 0.5) + 1))'],
    tone: ['', '# A sound of so many Hz on a pin; 0: silence.\ndef tone(pwm, hz):\n    if hz >= 8:\n        pwm.freq(int(hz))\n    pwm.duty_u16(32768 if hz >= 8 else 0)'],
    distance: ['', '# The distance to what is in front of an ultrasonic sensor, in cm (0: nothing near).\ndef distance(trigger, echo):\n    trigger.off()\n    time.sleep_us(2)\n    trigger.on()\n    time.sleep_us(10)\n    trigger.off()\n    return max(0, time_pulse_us(echo, 1, 30000)) / 58'],
    measured: ['', '# A DHT is read anew when its last reading is two seconds old.\nread_at = {}\n\ndef measured(sensor):\n    now = time.ticks_ms()\n    if id(sensor) not in read_at or time.ticks_diff(now, read_at[id(sensor)]) >= 2000:\n        read_at[id(sensor)] = now\n        try:\n            sensor.measure()\n        except OSError:\n            print("The DHT does not answer")\n    return sensor'],
    motion: ['struct', '# What an MPU-6050 measures: acceleration in m/s2 (register 0x3B), rotation in rad/s (0x43).\ndef motion(register, axis):\n    v = struct.unpack(">hhh", i2c.readfrom_mem(0x68, register, 6))[axis]\n    return v / 16384 * 9.80665 if register == 0x3B else v / 131 * math.pi / 180'],
    write: ['framebuf', '# A text on the OLED, in a line of 8 dots, one to three times as big.\ndef write(text, line, size):\n    text = str(text)\n    if not text:\n        return\n    w = 8 * len(text)\n    oled.fill_rect(0, 8 * line, w * size, 8 * size, 0)\n    if size == 1:\n        oled.text(text, 0, 8 * line)\n        return\n    small = framebuf.FrameBuffer(bytearray(w), w, 8, framebuf.MONO_VLSB)\n    small.text(text, 0, 0)\n    for x in range(w):\n        for y in range(8):\n            if small.pixel(x, y):\n                oled.fill_rect(x * size, 8 * line + y * size, size, size, 1)'],
    hue: ['', '# A colour of the rainbow, 0 to 255.\ndef hue(h):\n    h = int(h) % 256 * 6\n    up, down = h % 256 * 80 // 255, 80 - h % 256 * 80 // 255\n    return ((80, up, 0), (down, 80, 0), (0, 80, up), (0, down, 80), (up, 0, 80), (80, 0, down))[h // 256]'],
    shift_out: ['', '# A byte, bit by bit, the highest first.\ndef shift_out(data, clock, byte):\n    for i in range(7, -1, -1):\n        data.value(int(byte) >> i & 1)\n        clock.on()\n        clock.off()'],
    get: ['requests', '# What a web address answers, or "" when it does not.\ndef get(address):\n    try:\n        r = requests.get(address)\n        text = r.text\n        r.close()\n        return text\n    except OSError as e:\n        print("No answer:", e)\n        return ""'],
    inside: ['json', '# A value from a JSON text: names with dots between them lead inwards.\ndef inside(text, path):\n    try:\n        v = json.loads(text)\n        for name in path.split("."):\n            v = v[int(name)] if isinstance(v, list) else v[name]\n        return v\n    except (ValueError, KeyError, IndexError, TypeError):\n        return 0'],
    visitor: ['socket select', '# Who opens a page: (the page, the connection), or None.\ndef visitor():\n    if not visits.poll(0):\n        return None\n    c, _ = server.accept()\n    c.settimeout(2)\n    try:\n        page = c.recv(1024).decode().split()[1]\n    except (OSError, IndexError):\n        c.close()\n        return None\n    c.send("HTTP/1.0 200 OK\\r\\nContent-Type: text/html; charset=utf-8\\r\\n\\r\\n")\n    return page.split("?")[0], c'],
    kept: ['json', '# Numbers that stay in the flash without power too.\ndef kept():\n    try:\n        with open("kept.json") as f:\n            return json.load(f)\n    except (OSError, ValueError):\n        return {}\n\ndef keep(value, place):\n    numbers = kept()\n    numbers[str(place)] = value\n    with open("kept.json", "w") as f:\n        json.dump(numbers, f)'],
  },

  generator() {
    const G = this.gen = new Blockly.Generator('MicroPython'), F = G.forBlock, V = Blockly.Names.NameType.VARIABLE, P = Blockly.Names.NameType.PROCEDURE, B = Blocks;
    const O = this.O = { ATOM: 0, POW: 1, UNARY: 2, MUL: 3, ADD: 4, REL: 9, NOT: 10, AND: 11, OR: 12, COND: 13, NONE: 99 };
    G.INDENT = '    ';
    G.addReservedWords('False,None,True,and,as,assert,async,await,break,class,continue,def,del,elif,else,except,finally,for,from,global,if,import,in,is,lambda,nonlocal,not,or,pass,raise,return,try,while,with,yield,print,range,len,int,float,str,bool,bytes,bytearray,list,dict,tuple,set,abs,min,max,sum,round,sorted,enumerate,zip,open,input,hex,bin,ord,chr,id,all,any,Pin,PWM,ADC,I2C,SoftI2C,SoftSPI,NeoPixel,SSD1306,LCD,Servo,machine,time,time_pulse_us,math,random,sys,select,struct,framebuf,json,dht,serial,arrived,i2c,spi,oled,lcd,read_at,keep,DAC,wlan,network,requests,ntptime,socket,espnow,now,message,server,visits,visit,client,port2,line2,zone,'
      + Object.keys(this.HELP).join() + range(40, (i) => `,pin${i},pwm${i},adc${i},servo${i},strip${i},dht${i},dac${i}`).join('') + range(20, (i) => `,last${i},button${i}`).join(''));
    G.init = (ws) => { if (!G.nameDB_) { G.nameDB_ = new Blockly.Names(G.RESERVED_WORDS_); const safe = G.nameDB_.safeName.bind(G.nameDB_); G.nameDB_.safeName = (s) => safe(String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w ]+/g, '_').replace(/^_+$/, 'name')); } G.nameDB_.reset(); G.nameDB_.setVariableMap(ws.getVariableMap()); G.nameDB_.populateVariables(ws); G.nameDB_.populateProcedures(ws); };
    G.scrub_ = (b, code, only) => { const next = b.nextConnection?.targetBlock(), note = b.previousConnection && b.getCommentText?.(); if (note) code = note.trim().split('\n').map((l) => '# ' + l + '\n').join('') + code; return code + (next && !only ? G.blockToCode(next) : ''); };
    G.scrubNakedValue = (l) => l + '\n'; G.finish = (c) => c;
    const val = (b, n, o = O.NONE, d = '0') => (b.getInput(n) && G.valueToCode(b, n, o)) || d, body = (b, n) => G.statementToCode(b, n) || '    pass\n', name = (id) => G.nameDB_.getName(id, V), f = (b, n) => b.getFieldValue(n);
    const imp = (...m) => m.forEach((x) => this.need.import.add(x)), from = (m, ...names) => { const s = this.need.from; if (!s.has(m)) s.set(m, new Set()); names.forEach((x) => s.get(m).add(x)); }, object = (key, line) => this.need.object.set(key, line);
    const help = (k) => { const [mods] = this.HELP[k]; if (mods) imp(...mods.split(' ')); this.need.help.add(k); return k; };
    // (a number as the board's functions want it: whole)
    const whole = (b, n, d) => { const c = val(b, n, O.NONE, d), q = b.getInputTargetBlock(n); return /^-?\d+$/.test(c) || (q && !this.raw && q.type !== 'ard_codev' && B.typeOf(q) === 'long') ? c : `int(${c})`; };
    const str = (b, n) => { const q = b.getInputTargetBlock(n), c = val(b, n, O.NONE, '""'); return q && B.typeOf(q) === 'String' && q.type !== 'variables_get' && q.type !== 'ard_get' ? (/^[\w"(][^ ]*$|^"[^"]*"$/.test(c) ? c : `(${c})`) : `str(${c})`; };
    /* A pin of the program, as what: 'OUT', 'IN', 'UP' (with its pull-up). One that is dimmed or sounds stays a PWM, and is switched as one. */
    const pin = (p, m) => { from('machine', 'Pin'); if (this.need.pins.get(p) === undefined || m === 'OUT' || (m === 'UP' && this.need.pins.get(p) === 'IN')) this.need.pins.set(p, m); return 'pin' + p; };
    const pwm = (p) => { from('machine', 'Pin', 'PWM'); object('pwm' + p, `pwm${p} = PWM(Pin(${p}), freq=1000, duty_u16=0)`); return 'pwm' + p; };
    const esp = Blocks.kind === 'esp32', adc = (p) => { if (esp) { from('machine', 'ADC', 'Pin'); object('adc' + p, `adc${p} = ADC(Pin(${p}), atten=ADC.ATTN_11DB)`); } else { from('machine', 'ADC'); object('adc' + p, `adc${p} = ADC(${p})`); } return 'adc' + p; };
    const out = (p, on) => (this.pwms.has(p) ? `${pwm(p)}.duty_u16(${on === 'on' ? 65535 : on === 'off' ? 0 : `65535 if ${on} else 0`})` : on === 'on' || on === 'off' ? `${pin(p, 'OUT')}.${on}()` : `${pin(p, 'OUT')}.value(${on})`);
    const wires = () => { const [d, c] = this.i2c, id = esp ? 0 : (d >> 1) & 1, own = esp || (d % 2 === 0 && c % 2 === 1 && ((c >> 1) & 1) === id); from('machine', 'Pin', own ? 'I2C' : 'SoftI2C'); object('i2c', `i2c = ${own ? `I2C(${id}, ` : 'SoftI2C('}sda=Pin(${d}), scl=Pin(${c}), freq=400000)`); };
    const driver = (file, cls) => { from(file, cls); this.need.files.add(file + '.py'); };
    const oled = () => { wires(); driver('ssd1306', 'SSD1306'); object('oled', 'oled = SSD1306(i2c)'); return 'oled'; }, lcd = () => { wires(); driver('lcd_i2c', 'LCD'); object('lcd', 'lcd = LCD(i2c)'); return 'lcd'; };
    const strip = (p) => { from('machine', 'Pin'); from('neopixel', 'NeoPixel'); object('strip' + p, `strip${p} = NeoPixel(Pin(${p}), 24)`); return 'strip' + p; };
    const serial = () => { help('waiting'); object('serial', 'serial = select.poll()\nserial.register(sys.stdin, select.POLLIN)'); };
    const args = (b) => { const a = []; for (let i = 0; b.getInput('ARG' + i); i++) a.push(val(b, 'ARG' + i)); return a.join(', '); }, quote = (s) => '"' + String(s).replace(/[\\"]/g, '\\$&').replace(/\n/g, '\\n') + '"';
    const sleepMs = (b, n) => { imp('time'); return `time.sleep_ms(${whole(b, n)})`; }, on = (b) => (f(b, 'V') === 'HIGH' ? 'on' : 'off'), listed = (b) => name(f(b, 'L')), dots = (b, ...k) => k.map((x) => whole(b, x)).join(', '), fill = (b) => f(b, 'F') === 'fill';
    /* What goes into a list: what the list is for. */
    const item = (b) => { const kind = B.lists.get(f(b, 'L'))?.kind; return kind === 'String' ? str(b, 'V') : kind === 'long' ? whole(b, 'V') : val(b, 'V'); };
    const port = () => { from('machine', 'UART'); object('port2', 'port2 = UART(2, 9600, tx=17, rx=16)'); }, wlan = () => { imp('network'); object('wlan', 'wlan = network.WLAN(network.STA_IF)'); };
    const st = {
      ard_write: (b) => out(f(b, 'PIN'), on(b)), ard_set: (b) => out(f(b, 'PIN'), val(b, 'V', O.NONE, 'False')),
      ard_toggle: (b) => { const p = f(b, 'PIN'); return this.pwms.has(p) ? `${pwm(p)}.duty_u16(0 if pwm${p}.duty_u16() else 65535)` : esp ? `${pin(p, 'OUT')}.value(not pin${p}.value())` : `${pin(p, 'OUT')}.toggle()`; },
      ard_writen: (b) => { from('machine', 'Pin'); return `Pin(${whole(b, 'N')}, Pin.OUT).${on(b)}()`; }, ard_mode: (b) => { pin(f(b, 'PIN'), 'IN'); this.need.pins.set(f(b, 'PIN'), { OUTPUT: 'OUT', INPUT: 'IN', INPUT_PULLUP: 'UP' }[f(b, 'M')]); return ''; },
      ard_pwm: (b) => `${pwm(f(b, 'PIN'))}.duty_u16(max(0, min(255, ${whole(b, 'V')})) * 257)`, ard_shift: (b) => `${help('shift_out')}(${pin(f(b, 'D'), 'OUT')}, ${pin(f(b, 'C'), 'OUT')}, ${val(b, 'V')})`,
      ard_wait: (b) => { imp('time'); return `time.sleep(${val(b, 'S')})`; }, ard_waitms: (b) => sleepMs(b, 'MS'), ard_waitus: (b) => { imp('time'); return `time.sleep_us(${whole(b, 'US')})`; },
      ard_waituntil: (b) => { imp('time'); return `while not ${val(b, 'C', O.NOT, 'True')}:\n    time.sleep_ms(1)`; }, ard_forever: (b) => `while True:\n${body(b, 'DO')}`.trimEnd(), ard_each: (b) => `for ${name(f(b, 'VAR'))} in ${listed(b)}:\n${body(b, 'DO')}`.trimEnd(),
      ard_list: () => '', ard_listof: () => '', ard_put: (b) => `${listed(b)}[${whole(b, 'I')}] = ${item(b)}`, ard_add: (b) => `${listed(b)}.append(${item(b)})`, ard_drop: (b) => `del ${listed(b)}[${whole(b, 'I')}]`,
      ard_sendon: (b) => { port(); return `port2.write(${str(b, 'V')} + "\\n")`; }, ard_dac: (b) => { const p = f(b, 'PIN'); from('machine', 'DAC', 'Pin'); object('dac' + p, `dac${p} = DAC(Pin(${p}))`); return `dac${p}.write(max(0, min(255, ${whole(b, 'V')})))`; },
      ard_wifi: (b) => { wlan(); imp('time'); return `wlan.active(True)\nwlan.connect(${quote(f(b, 'N'))}, ${quote(f(b, 'P'))})\nwhile not wlan.isconnected():\n    time.sleep_ms(50)`; }, ard_settime: (b) => { imp('ntptime', 'time'); object('zone', `zone = ${Math.round(3600 * f(b, 'H'))}          # (seconds ahead of UTC)`); return 'ntptime.settime()'; },
      ard_reply: (b) => { this.need.web = true; return `client.send(${str(b, 'V')})`; }, ard_nowsend: (b) => { this.now(); return `now.send(b"\\xff" * 6, ${str(b, 'V')})`; },
      ard_baud: () => '', ard_i2cpins: () => { wires(); return ''; }, ard_store: (b) => { help('kept'); return `keep(${val(b, 'V')}, ${whole(b, 'A')})`; }, ard_i2cw: (b) => { wires(); return `i2c.writeto_mem(${whole(b, 'A')}, ${whole(b, 'R')}, bytes((${whole(b, 'V')} & 255,)))`; },
      ard_code: (b) => f(b, 'T').replace(/\t/g, '    ').replace(/^\n+|\s+$/g, ''), ard_codetop: (b) => { this.need.top.push(f(b, 'T').replace(/\t/g, '    ').replace(/^\n+|\s+$/g, '')); return ''; },
      ard_oled: (b) => { oled(); return `${help('write')}(${val(b, 'V', O.NONE, '""')}, ${f(b, 'Y')}, ${f(b, 'S')})`; }, ard_oledclear: () => `${oled()}.fill(0)`, ard_oledshow: () => `${oled()}.show()`, ard_oleddot: (b) => `${oled()}.pixel(${dots(b, 'X', 'Y')}, 1)`, ard_oledline: (b) => `${oled()}.line(${dots(b, 'X', 'Y', 'X2', 'Y2')}, 1)`,
      ard_oledrect: (b) => `${oled()}.${fill(b) ? 'fill_rect' : 'rect'}(${dots(b, 'X', 'Y', 'W', 'H')}, 1)`, ard_oledcircle: (b) => { const r = whole(b, 'R'); return `${oled()}.ellipse(${dots(b, 'X', 'Y')}, ${r}, ${r}, 1${fill(b) ? ', True' : ''})`; },
      ard_lcd: (b) => `${lcd()}.move(${f(b, 'X')}, ${f(b, 'Y')})\nlcd.print(${val(b, 'V', O.NONE, '""')})`, ard_lcdclear: () => `${lcd()}.clear()`, ard_lcdlight: (b) => `${lcd()}.backlight(${f(b, 'V') === 'backlight' ? 'True' : 'False'})`,
      ard_pixel: (b) => `${strip(f(b, 'PIN'))}[${whole(b, 'N')}] = (${dots(b, 'R', 'G', 'B')})`, ard_pixelhue: (b) => `${strip(f(b, 'PIN'))}[${whole(b, 'N')}] = ${help('hue')}(${val(b, 'H')})`, ard_pixelshow: (b) => `${strip(f(b, 'PIN'))}.write()`, ard_pixelclear: (b) => { const s = strip(f(b, 'PIN')); return `${s}.fill((0, 0, 0))\n${s}.write()`; },
      ard_tone: (b) => `${help('tone')}(${pwm(f(b, 'PIN'))}, ${val(b, 'F', O.NONE, '440')})`, ard_notone: (b) => `${help('tone')}(${pwm(f(b, 'PIN'))}, 0)`, ard_tonefor: (b) => { const p = pwm(f(b, 'PIN')); help('tone'); return `tone(${p}, ${val(b, 'F', O.NONE, '440')})\n${sleepMs(b, 'MS')}\ntone(${p}, 0)`; },
      ard_print: (b) => `print(${val(b, 'V', O.NONE, '""')})`, ard_printmore: (b) => `print(${val(b, 'V', O.NONE, '""')}, end="")`,
      ard_servo: (b) => { const p = f(b, 'PIN'); driver('servo', 'Servo'); object('servo' + p, `servo${p} = Servo(${p})`); return `servo${p}.angle(${val(b, 'V', O.NONE, '90')})`; },
      text_append: (b) => { const v = name(f(b, 'VAR')); return `${v} = str(${v}) + ${str(b, 'TEXT')}`; },
      controls_repeat_ext: (b) => `for ${G.nameDB_.getDistinctName('i', V)} in range(${whole(b, 'TIMES')}):\n${body(b, 'DO')}`.trimEnd(),
      controls_whileUntil: (b) => `while ${f(b, 'MODE') === 'UNTIL' ? `not ${val(b, 'BOOL', O.NOT, 'False')}` : val(b, 'BOOL', O.NONE, 'False')}:\n${body(b, 'DO')}`.trimEnd(),
      controls_for: (b) => { const v = name(f(b, 'VAR')), a = val(b, 'FROM'), z = val(b, 'TO'), s = val(b, 'BY', O.NONE, '1'), n = [a, z, s].map(Number), up = n[0] <= n[1], by = Math.abs(n[2]) || 1; return `for ${v} in ${n.every(Number.isInteger) ? `range(${a}, ${n[1] + (up ? 1 : -1)}${up && by === 1 ? '' : `, ${up ? by : -by}`})` : `${help('count')}(${a}, ${z}, ${s})`}:\n${body(b, 'DO')}`.trimEnd(); },
      controls_flow_statements: (b) => (f(b, 'FLOW') === 'BREAK' ? 'break' : 'continue'),
      controls_if: (b) => { let s = '', n = 0; do { s += `${n ? 'elif' : 'if'} ${val(b, 'IF' + n, O.NONE, 'False')}:\n${body(b, 'DO' + n)}`; n++; } while (b.getInput('IF' + n)); if (b.getInput('ELSE')) s += `else:\n${body(b, 'ELSE')}`; return s.trimEnd(); },
      variables_set: (b) => `${name(f(b, 'VAR'))} = ${val(b, 'VALUE')}`, math_change: (b) => `${name(f(b, 'VAR'))} += ${val(b, 'DELTA')}`,
      procedures_callnoreturn: (b) => `${G.nameDB_.getName(f(b, 'NAME'), P)}(${args(b)})`, procedures_ifreturn: (b) => `if ${val(b, 'CONDITION', O.NONE, 'False')}:\n    return${b.hasReturnValue_ ? ' ' + val(b, 'VALUE') : ''}`,
    };
    for (const [k, fn] of Object.entries(st)) F[k] = (b) => { const c = fn(b); return c ? c + '\n' : ''; };
    const math = (s) => { imp('math'); return 'math.' + s; }, dice = (s) => { imp('random'); return 'random.' + s; };
    Object.assign(F, {
      ard_setup: () => '', ard_loop: () => '', ard_every: () => '', ard_onbutton: () => '', ard_onpin: () => '', ard_online: () => '', ard_onlineon: () => '', ard_onweb: () => '', ard_onnow: () => '',
      ard_wifiok: () => { wlan(); return ['wlan.isconnected()', O.ATOM]; }, ard_ip: () => { wlan(); return ['wlan.ifconfig()[0]', O.ATOM]; }, ard_web: (b) => [`${help('get')}(${val(b, 'U', O.NONE, '""')})`, O.ATOM], ard_json: (b) => [`${help('inside')}(${val(b, 'V', O.NONE, '""')}, ${quote(f(b, 'K'))})`, O.ATOM], ard_nowmsg: () => { this.need.message = true; return ['message', O.ATOM]; },
      ard_clock: (b) => { imp('time'); if (!this.need.object.has('zone')) object('zone', 'zone = 0'); return [`time.localtime(time.time() + zone)[${f(b, 'W')}]`, O.ATOM]; },
      ard_read: (b) => [`${pin(f(b, 'PIN'), 'IN')}.value() == 1`, O.REL], ard_button: (b) => [`${pin(f(b, 'PIN'), 'UP')}.value() == 0`, O.REL], ard_readn: (b) => { from('machine', 'Pin'); return [`Pin(${whole(b, 'N')}, Pin.IN).value() == 1`, O.REL]; },
      ard_analog: (b) => (esp ? [`(${adc(f(b, 'PIN'))}.read_uv() * 65535 // 3300000)`, O.ATOM] : [`${adc(f(b, 'PIN'))}.read_u16()`, O.ATOM]), ard_analogn: (b) => { from('machine', 'ADC', ...(esp ? ['Pin'] : [])); return esp ? [`(ADC(Pin(${whole(b, 'N')}), atten=ADC.ATTN_11DB).read_uv() * 65535 // 3300000)`, O.ATOM] : [`ADC(${whole(b, 'N')}).read_u16()`, O.ATOM]; }, ard_temp: () => { adc(4); return ['(27 - (adc4.read_u16() * 3.3 / 65535 - 0.706) / 0.001721)', O.ATOM]; },
      ard_millis: () => { imp('time'); return ['time.ticks_ms()', O.ATOM]; }, ard_micros: () => { imp('time'); return ['time.ticks_us()', O.ATOM]; }, ard_pulse: (b) => { from('machine', 'time_pulse_us'); return [`max(0, time_pulse_us(${pin(f(b, 'PIN'), 'IN')}, ${f(b, 'V') === 'HIGH' ? 1 : 0}))`, O.ATOM]; },
      ard_bits: (b) => [`(${whole(b, 'A')} ${f(b, 'OP')} ${whole(b, 'B')})`, O.ATOM], ard_bit: (b) => [`(${whole(b, 'V')} >> ${whole(b, 'N')} & 1)`, O.ATOM], ard_int: (b) => [`int(${val(b, 'V')})`, O.ATOM], ard_hex: (b) => [`0x${f(b, 'V').replace(/^0x/i, '').replace(/[^\da-f]/gi, '').slice(0, 8) || '0'}`, O.ATOM], ard_minmax: (b) => [`${f(b, 'OP')}(${val(b, 'A')}, ${val(b, 'B')})`, O.ATOM],
      ard_tonum: (b) => [`${help('number')}(${val(b, 'V', O.NONE, '""')})`, O.ATOM], ard_decimals: (b) => [`"{:.${f(b, 'N')}f}".format(${val(b, 'V')})`, O.ATOM], ard_contains: (b) => [`${str(b, 'B')} in ${str(b, 'A')}`, O.REL], ard_chr: (b) => [`chr(${whole(b, 'V')})`, O.ATOM], ard_ord: (b) => [`ord((${str(b, 'V')} or "\\0")[0])`, O.ATOM],
      ard_get: (b) => [`${listed(b)}[${whole(b, 'I')}]`, O.ATOM], ard_len: (b) => [`len(${listed(b)})`, O.ATOM],
      ard_available: () => { serial(); return ['waiting()', O.ATOM]; }, ard_readline: () => { imp('sys'); return ['sys.stdin.readline().strip()', O.ATOM]; }, ard_readnum: () => { imp('sys'); return [`${help('number')}(sys.stdin.readline())`, O.ATOM]; }, ard_line: () => { this.need.line = true; return ['arrived', O.ATOM]; },
      ard_recall: (b) => [`${help('kept')}().get(str(${whole(b, 'A')}), 0)`, O.ATOM], ard_i2cr: (b) => { wires(); return [`i2c.readfrom_mem(${whole(b, 'A')}, ${whole(b, 'R')}, 1)[0]`, O.ATOM]; },
      ard_spi: (b) => { from('machine', 'Pin', 'SoftSPI'); object('spi', `spi = SoftSPI(baudrate=500000, sck=Pin(18), mosi=Pin(${esp ? 23 : 19}), miso=Pin(${esp ? 19 : 16}))`); this.need.help.add('exchange'); return [`exchange(${whole(b, 'V')})`, O.ATOM]; }, ard_codev: (b) => [`(${f(b, 'T').trim() || '0'})`, O.ATOM],
      ard_mpu: (b) => { wires(); imp('math'); object('mpu', 'i2c.writeto_mem(0x68, 0x6B, b"\\x00")          # (the MPU-6050 wakes up)'); const [k, x] = f(b, 'W').split('.'); return [`${help('motion')}(${k === 'gyro' ? '0x43' : '0x3B'}, ${'xyz'.indexOf(x)})`, O.ATOM]; },
      ard_dht: (b) => { const p = f(b, 'PIN'); from('machine', 'Pin'); imp('dht', 'time'); object('dht' + p, `dht${p} = dht.DHT${f(b, 'KIND')}(Pin(${p}))`); return [`${help('measured')}(dht${p}).${f(b, 'WHAT').toLowerCase()}()`, O.ATOM]; },
      ard_distance: (b) => { from('machine', 'time_pulse_us'); imp('time'); return [`${help('distance')}(${pin(f(b, 'TRIG'), 'OUT')}, ${pin(f(b, 'ECHO'), 'IN')})`, O.ATOM]; }, ard_map: (b) => [`${help('mapped')}(${['V', 'A', 'B', 'C', 'D'].map((k) => val(b, k)).join(', ')})`, O.ATOM],
      math_number: (b) => { const v = +f(b, 'NUM'); return [String(v), v < 0 ? O.UNARY : O.ATOM]; }, math_random_float: () => [dice('random()'), O.ATOM], math_random_int: (b) => [dice(`randint(${whole(b, 'FROM')}, ${whole(b, 'TO')})`), O.ATOM], math_constrain: (b) => [`max(${val(b, 'LOW')}, min(${val(b, 'HIGH')}, ${val(b, 'VALUE')}))`, O.ATOM], math_modulo: (b) => [`${whole(b, 'DIVIDEND').replace(/^(.*[^\w().].*)$/, '($1)')} % ${whole(b, 'DIVISOR', '1').replace(/^(.*[^\w().].*)$/, '($1)')}`, O.MUL],
      math_constant: (b) => { const k = f(b, 'CONSTANT'); return [k === 'PI' ? math('pi') : k === 'E' ? math('e') : { GOLDEN_RATIO: '1.618034', SQRT2: '1.414214', SQRT1_2: '0.7071068', INFINITY: 'float("inf")' }[k], O.ATOM]; },
      math_arithmetic: (b) => { const [s, o] = { ADD: ['+', O.ADD], MINUS: ['-', O.ADD], MULTIPLY: ['*', O.MUL], DIVIDE: ['/', O.MUL], POWER: ['**', O.POW] }[f(b, 'OP')]; return [`${val(b, 'A', o)} ${s} ${val(b, 'B', o, s === '/' ? '1' : '0')}`, o]; },
      math_round: (b) => { const v = val(b, 'NUM'), op = f(b, 'OP'); return [op === 'ROUND' ? `round(${v})` : math(`${op === 'ROUNDUP' ? 'ceil' : 'floor'}(${v})`), O.ATOM]; },
      math_single: (b) => { const v = val(b, 'NUM'), op = f(b, 'OP'); return op === 'NEG' ? [`-${val(b, 'NUM', O.UNARY)}`, O.UNARY] : op === 'POW10' ? [`10 ** ${val(b, 'NUM', O.POW)}`, O.POW] : [op === 'ABS' ? `abs(${v})` : math(`${{ ROOT: 'sqrt', LN: 'log', LOG10: 'log10', EXP: 'exp' }[op]}(${v})`), O.ATOM]; },
      math_trig: (b) => { const op = f(b, 'OP').toLowerCase(), v = val(b, 'NUM'); return [op[0] === 'a' ? math(`degrees(math.${op}(${v}))`) : math(`${op}(math.radians(${v}))`), O.ATOM]; },
      math_number_property: (b) => { const p = f(b, 'PROPERTY'), v = val(b, 'NUMBER_TO_CHECK', O.MUL); if (p === 'PRIME') return [`${help('is_prime')}(${val(b, 'NUMBER_TO_CHECK')})`, O.ATOM]; return [p === 'WHOLE' ? `${v} == int(${v})` : p === 'POSITIVE' ? `${v} > 0` : p === 'NEGATIVE' ? `${v} < 0` : `int(${v}) % ${p === 'DIVISIBLE_BY' ? whole(b, 'DIVISOR', '1').replace(/^(.*[^\w().].*)$/, '($1)') : 2} ${p === 'ODD' ? '!=' : '=='} 0`, O.REL]; },
      logic_compare: (b) => { const s = { EQ: '==', NEQ: '!=', LT: '<', LTE: '<=', GT: '>', GTE: '>=' }[f(b, 'OP')], text = ['A', 'B'].some((n) => B.typeOf(b.getInputTargetBlock(n)) === 'String'); return [text ? `${str(b, 'A')} ${s} ${str(b, 'B')}` : `${val(b, 'A', O.REL)} ${s} ${val(b, 'B', O.REL)}`, O.REL]; },
      logic_operation: (b) => { const [s, o] = f(b, 'OP') === 'AND' ? ['and', O.AND] : ['or', O.OR]; return [`${val(b, 'A', o, 'False')} ${s} ${val(b, 'B', o, 'False')}`, o]; }, logic_negate: (b) => [`not ${val(b, 'BOOL', O.NOT, 'True')}`, O.NOT], logic_boolean: (b) => [f(b, 'BOOL') === 'TRUE' ? 'True' : 'False', O.ATOM], logic_ternary: (b) => [`${val(b, 'THEN', O.COND)} if ${val(b, 'IF', O.COND, 'False')} else ${val(b, 'ELSE', O.COND)}`, O.COND],
      text: (b) => [quote(f(b, 'TEXT')), O.ATOM], ard_text: (b) => [quote(f(b, 'TEXT')), O.ATOM], text_join: (b) => { const n = b.itemCount_ || 0; return n ? [range(n, (i) => str(b, 'ADD' + i)).join(' + '), O.ADD] : ['""', O.ATOM]; },
      text_length: (b) => [`len(${str(b, 'VALUE')})`, O.ATOM], text_isEmpty: (b) => [`len(${str(b, 'VALUE')}) == 0`, O.REL], text_indexOf: (b) => [`${str(b, 'VALUE')}.${f(b, 'END') === 'FIRST' ? 'find' : 'rfind'}(${str(b, 'FIND')})`, O.ATOM],
      text_charAt: (b) => { const w = f(b, 'WHERE'), s = str(b, 'VALUE'); if (w === 'RANDOM') return [dice(`choice(${s})`), O.ATOM]; return [`${help('letter')}(${s}, ${w === 'FROM_START' ? val(b, 'AT') : w === 'FROM_END' ? `-1 - ${val(b, 'AT', O.ADD)}` : w === 'FIRST' ? 0 : -1})`, O.ATOM]; },
      text_getSubstring: (b) => { const p = (k, d) => (f(b, 'WHERE' + k) === 'FROM_START' ? val(b, 'AT' + k) : f(b, 'WHERE' + k) === 'FROM_END' ? `-1 - ${val(b, 'AT' + k, O.ADD)}` : d); return [`${help('part')}(${str(b, 'STRING')}, ${p(1, 0)}, ${p(2, -1)})`, O.ATOM]; },
      text_changeCase: (b) => { const c = f(b, 'CASE'), s = str(b, 'TEXT'); return [c === 'UPPERCASE' ? `${s}.upper()` : c === 'LOWERCASE' ? `${s}.lower()` : `(${s}[:1].upper() + ${s}[1:].lower())`, O.ATOM]; }, text_trim: (b) => [`${str(b, 'TEXT')}.strip()`, O.ATOM], text_replace: (b) => [`${str(b, 'TEXT')}.replace(${str(b, 'FROM')}, ${str(b, 'TO')})`, O.ATOM],
      variables_get: (b) => [name(f(b, 'VAR')), O.ATOM], procedures_callreturn: (b) => [`${G.nameDB_.getName(f(b, 'NAME'), P)}(${args(b)})`, O.ATOM],
    });
    F.procedures_defnoreturn = F.procedures_defreturn = (b) => {
      const own = b.getVarModels().map((v) => v.getId()), code = G.statementToCode(b, 'STACK') + (b.type === 'procedures_defreturn' ? `    return ${val(b, 'RETURN')}\n` : '');
      this.need.function.push(`def ${G.nameDB_.getName(f(b, 'NAME'), P)}(${own.map(name).join(', ')}):\n${this.global(b, own)}${code || '    pass\n'}`.trimEnd()); return null;
    };
  },
  /** ESP-NOW, ready to send to everyone and to hear. */
  now() { const N = this.need; N.import.add('network').add('espnow'); N.object.set('wlan', 'wlan = network.WLAN(network.STA_IF)'); N.object.set('now', 'wlan.active(True)\nnow = espnow.ESPNow()\nnow.active(True)\nnow.add_peer(b"\\xff" * 6)'); },
  /** The line that lets a function change the program's variables. */
  global(b, own = []) {
    const ids = new Set(b.getDescendants(false).filter((q) => ['variables_set', 'math_change', 'controls_for', 'ard_each', 'text_append'].includes(q.type)).map((q) => q.getFieldValue('VAR')).filter((id) => !own.includes(id)));
    return ids.size ? `    global ${[...ids].map((id) => this.gen.nameDB_.getName(id, Blockly.Names.NameType.VARIABLE)).join(', ')}\n` : '';
  },

  /** The program of what is in the window: its files. */
  files() {
    const { ws } = Blocks, G = this.gen, { tops, hats, all } = Blocks.study(), pad = (s) => s.split('\n').map((l) => (l ? '    ' + l : l)).join('\n'), f = (b, k) => b.getFieldValue(k), NAME = Blockly.Names.NameType.VARIABLE;
    const N = this.need = { import: new Set(), from: new Map(), files: new Set(), object: new Map(), pins: new Map(), help: new Set(), function: [], top: [], line: false }, from = (m, x) => { if (!N.from.has(m)) N.from.set(m, new Set()); N.from.get(m).add(x); };
    this.raw = all.some((b) => /^ard_code/.test(b.type));                     // (code of one's own may put anything into a variable)
    this.pwms = new Set(all.filter((b) => ['ard_pwm', 'ard_tone', 'ard_tonefor', 'ard_notone'].includes(b.type)).map((b) => f(b, 'PIN')));
    const w = all.find((b) => b.type === 'ard_i2cpins'); this.i2c = w ? [+f(w, 'SDA'), +f(w, 'SCL')] : Blocks.kind === 'esp32' ? [21, 22] : [0, 1];
    G.init(ws); G.isInitialized = true;
    for (const b of tops) if (/^procedures_def/.test(b.type)) G.blockToCode(b);
    const after = (b) => { const n = b.getNextBlock(); return n ? G.blockToCode(n) : ''; };
    let start = '', loop = '', events = '', irqs = '', webs = '', n = 0;
    for (const b of hats) {
      const code = after(b);
      if (b.type === 'ard_setup') start += code;
      else if (b.type === 'ard_loop') loop += code;
      else if (!code) continue;
      else if (b.type === 'ard_every') { const t = 'last' + ++n; N.import.add('time'); N.object.set(t, `${t} = time.ticks_ms()`); events += `if time.ticks_diff(time.ticks_ms(), ${t}) >= ${f(b, 'MS')}:\n    ${t} = time.ticks_add(${t}, ${f(b, 'MS')})\n${pad(code)}`; }
      else if (b.type === 'ard_onbutton') { const p = f(b, 'PIN'), k = 'button' + ++n; N.import.add('time'); from('machine', 'Pin'); N.pins.set(p, 'UP'); N.help.add('Button'); N.object.set(k, `${k} = Button(pin${p})`); events += `if ${k}.pressed():\n${pad(code)}`; }
      else if (b.type === 'ard_online') { N.line = true; N.help.add('waiting'); N.import.add('sys').add('select'); N.object.set('serial', 'serial = select.poll()\nserial.register(sys.stdin, select.POLLIN)'); events += `if waiting():\n    arrived = sys.stdin.readline().strip()\n${pad(code)}`; }
      else if (b.type === 'ard_onlineon') { N.line = true; from('machine', 'UART'); N.object.set('port2', 'port2 = UART(2, 9600, tx=17, rx=16)'); events += `if port2.any():\n    arrived = port2.readline().decode().strip()\n${pad(code)}`; }
      else if (b.type === 'ard_onnow') { this.now(); N.message = true; events += `while now.any():\n    message = now.recv(0)[1].decode()\n${pad(code)}`; }
      else if (b.type === 'ard_onweb') { N.web = true; webs += `${webs ? 'elif' : 'if'} visit[0] == ${JSON.stringify('/' + f(b, 'P').trim().replace(/^\/+/, ''))}:\n${pad(code)}`; }
      else if (b.type === 'ard_onpin') { const p = f(b, 'PIN'), h = `on_pin_${p}` + (N.function.some((x) => x.startsWith(`def on_pin_${p}(`)) ? '_' + ++n : ''), e = f(b, 'EDGE'); from('machine', 'Pin'); if (!N.pins.has(p)) N.pins.set(p, e === 'FALLING' ? 'UP' : 'IN'); N.function.push(`def ${h}(pin):\n${this.global(b)}${pad(code)}`.trimEnd()); irqs += `pin${p}.irq(${h}, ${e === 'CHANGE' ? 'Pin.IRQ_FALLING | Pin.IRQ_RISING' : 'Pin.IRQ_' + e})\n`; }
    }
    if (webs) {
      N.help.add('visitor'); N.import.add('socket').add('select'); N.object.set('server', 'server = socket.socket()\nserver.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)\nserver.bind(("", 80))\nserver.listen(2)\nvisits = select.poll()\nvisits.register(server, select.POLLIN)');
      events += `visit = visitor()\nif visit:\n    client = visit[1]\n${pad(webs)}    client.close()\n`;
    }
    // (going round without a rest, the board would do nothing but look: a millisecond is no loss; the ESP32 rests only for whole ticks of ten, and spins for what is left)
    if ((loop || events) && !/^time\.sleep/m.test(loop)) { loop += `time.sleep_ms(${Blocks.kind === 'esp32' ? 25 : 1})\n`; N.import.add('time'); }
    const HELP = { ...this.HELP, exchange: ['', '# A byte over SPI, and what comes back.\ndef exchange(byte):\n    answer = bytearray(1)\n    spi.write_readinto(bytes((byte & 255,)), answer)\n    return answer[0]'] };
    if ([...N.help].some((k) => /\btime\./.test(HELP[k][1]))) N.import.add('time');
    const params = new Set(all.filter((b) => /^procedures_def/.test(b.type)).flatMap((b) => b.getVarModels().map((v) => v.getId()))), used = new Set(all.flatMap((b) => (['variables_get', 'variables_set', 'math_change', 'controls_for', 'ard_each', 'text_append'].includes(b.type) ? [f(b, 'VAR')] : [])));
    const vars = [...used].filter((id) => !params.has(id)).map((id) => `${G.nameDB_.getName(id, NAME)} = ${{ String: '""', bool: 'False', float: '0.0' }[Blocks.kinds.get(id)] || '0'}`), lists = [...new Set(all.map((b) => f(b, 'L')).filter(Boolean))].map((id) => { const l = Blocks.lists.get(id), zero = { String: '""', float: '0.0' }[l?.kind] || '0'; return `${G.nameDB_.getName(id, NAME)} = ${!l ? '[0] * 10' : l.of ? `[${l.of.join(', ')}]` : +l.n ? `[${zero}] * ${l.n}` : '[]'}`; });
    const pins = [...N.pins].filter(([p]) => !this.pwms.has(p) || N.pins.get(p) !== 'OUT').map(([p, m]) => `pin${p} = Pin(${p}, ${{ OUT: 'Pin.OUT', IN: 'Pin.IN', UP: 'Pin.IN, Pin.PULL_UP' }[m]})`);
    const text = [this.FIRST.split('\n')[0], [...[...N.from].map(([m, s]) => `from ${m} import ${[...s].join(', ')}`), ...(N.import.size ? [`import ${[...N.import].join(', ')}`] : [])].join('\n'), N.top.filter(Boolean).join('\n'), ...[...N.help].map((k) => HELP[k][1]),
      [...pins, ...N.object.values()].join('\n'), [...vars, ...lists, ...(N.line ? ['arrived = ""'] : []), ...(N.message ? ['message = ""'] : [])].join('\n'), ...N.function, (irqs + start).trimEnd(), loop || events ? `while True:\n${pad(events + loop)}`.trimEnd() : ''].filter(Boolean).join('\n\n') + '\n';
    return [{ name: 'main.py', text }, ...[...N.files].map((file) => ({ name: file, text: PY_LIBRARIES.find((l) => l[1] === file)[3] }))];
  },
};
