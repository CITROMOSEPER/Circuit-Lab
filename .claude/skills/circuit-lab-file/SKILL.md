---
name: circuit-lab-file
description: Make, change or read a Circuit Lab circuit file (.crctlb), complete and tried out. Any circuit (analog, digital, control loops and signal blocks, three-phase power, synthesizers and Eurorack modules, sheets), its analyses (Bode, loop margins, phasors, sweeps, Monte Carlo, spectrum, the matrix equations behind it), PLC programs in ladder, function blocks (FBD) or states, with machines and MPS stations to run, Arduino Uno, Nano or Mega programs in C++ or in blocks, Raspberry Pi Pico and ESP32 programs in MicroPython or in blocks, FPGA designs in Verilog or as a schematic, pictures the user gave, sounds, notes, custom parts (also tries out a .crctlbpart file). Also brings SPICE, LTspice and KiCad files over. Use when asked for a circuit, schematic, simulation or project for Circuit Lab, or when given a .crctlb file to change, explain or fix.
---

# Making a Circuit Lab file

Circuit Lab is a circuit simulator that runs in the browser (https://citromoseper.github.io/Circuit-Lab/). Its files are
`.crctlb`: JSON with parts, wires, pictures, programs and settings. Don't write that JSON yourself. Write a **recipe** that says
which parts there are and what is joined to what, and run `scripts/make.py`: it opens the app itself, unseen, which draws the
schematic, compiles the programs, simulates the circuit, and gives the file, pictures of it and a report.

## Steps

1. Work out what the user wants, and design the circuit: real values, current-limiting resistors, pull-ups, decoupling where it
   matters. Ask only if the answer changes the circuit; otherwise choose and say what you chose.
2. Look up the parts you use in `references/parts.md` (types, pins, values). `references/examples.md` has 172 working circuits to
   start from; `references/plc.md` PLC programs; `references/blocks.md` the boards' blocks. Search these files rather than reading them whole.
3. Write the recipe (`recipe.json`) in a working folder, with the programs as files beside it.
4. `python <this skill>/scripts/make.py recipe.json -o "<where the user wants it>/Name.crctlb"`
5. Every `ERROR` must be fixed (the file isn't written until there is none). Read the warnings.
6. **Look at the picture** it made: is it readable, is everything there, are the displays showing what they should? And check the
   report against what the circuit should do: voltages, frequencies, serial output, and for a filter, an amplifier, a control loop or a power circuit
   the analysis that shows it (see Analyses). A file that is made is wired as you asked; only
   you can tell whether you asked for the right thing.
7. Give the user the file, and tell them in a few words how the circuit works, what to try in it, and anything you couldn't check.
   They open it in the app with **Menu → Open from…**, or by dropping it on the board.

If it says that a program hasn't been compiled (the compiler couldn't be reached), tell the user to double-tap the board and press
**Upload**. If there is no browser for make.py to use, see `references/format.md`.

## The recipe

```json
{
  "title": "Night light",
  "parts": [
    "U1 uno 5V=5V GND=GND A0=SENSE D9=LAMP",
    "R1 ldr 1=5V 2=SENSE",
    "R2 resistor 1=SENSE 2=GND r=10k",
    "R3 resistor 1=LAMP 2=A r=330",
    "D1 led A=A K=GND color=yellow"
  ],
  "programs": { "U1": ["night.ino"] },
  "texts": [{ "text": "Move the light on R1", "at": "above", "size": 1.4 }],
  "images": [{ "file": "photo.jpg", "at": "right", "width": 30, "caption": "On the breadboard" }],
  "scope": ["SENSE", "LAMP"],
  "run": 2,
  "steps": [{ "at": 1, "set": { "R1": { "light": 2 } } }]
}
```

- **`parts`**: one line each: `NAME type pin=net … value=…`. Pins on nets with the same name are joined. `GND` is ground (its
  symbols are drawn for you). Leave out pins that aren't used. A value with a space can't be written in a line: use enough of it
  to be told apart (`wiring=I²C`), leave the spaces out as the lists in `references` do (`kind=XtoY`), or use `place`. Values made of several pieces take a semicolon between them:
  a ROM's or RAM's contents `data=0A;1B;2C`, a keyboard's `song=C4;_;E4`. The app places and wires these; the result is a proper schematic up to about 40 parts.
  For more, use sheets.
- **`place`** and **`wires`**, when something has to be in a certain place: `{ "ref": "R1", "type": "resistor", "at": [4, 0],
  "rot": 90, "flip": false, "props": { "r": "1k" } }` and `"0,0 4,0 4,2"` (the points a wire goes through; wires join where one ends
  on another or on a pin; crossing ones don't). The unit is a grid step, 0.1 inch; all pins are on whole steps. Both ways can be mixed:
  in `parts`, a net called `R1.2` joins that pin of a part placed so. `"nets": { "I0.0": "LOW", "M": "GND" }` in a placed part puts a net label (or a ground) at
  those pins, and whatever else is on that net joins there: the tidy way for large parts such as a PLC and its machine, or a board with many wires.
- **`title`**, **`board`**: `"infinite"` (default), `"A4 landscape"`, `"Letter portrait"`, `{ "mm": [200, 100] }`.
- **`texts`**: `at` is `"above"`, `"below"`, `"left"`, `"right"` or `[x, y]`; `size` 0.5 to 4; `\n` starts a line.
- **`images`**: a picture the user gave or you made (PNG, JPEG, WebP, GIF, SVG, BMP). `at` as for texts, or `"behind"` (under the
  circuit, locked, to trace over; with `"opacity": 0.4`); `width` or `height` in grid steps. For a PDF, turn the page into a picture first.
- **`sounds`**: `{ "V1": "song.mp3" }` for a `soundfile` part.
- **`customParts`**: `["lm35.crctlbpart"]`, then used by the name in the file. Making one: the circuit-lab-part skill;
  `make.py --part lm35.crctlbpart` tries it out by itself (what can't be read, its tests, a picture).
- **`scope`**: what the oscilloscope shows: parts (`"C1"`, `"R2 i"` for its current) or nets; or `{ "traces": […], "timeDiv": 0.001,
  "split": true }`; with `"xy": true` the first trace goes across and the others up (X–Y). A net can only be shown if it is drawn with a wire.
- **`settings`**: `dt` the time step (default 10 µs, 100 µs with a board: take a hundredth of the fastest period, the app makes it
  smaller where it is needed), `rate` how many seconds of the circuit pass in one real second (1 with a board; slow down fast circuits
  so that they can be watched: 0.001 for 1 kHz waves); `vhigh` the logic level (5 V).
- **Changing a file**: `"base": "old.crctlb"`, then `"set": { "R1": { "r": "22k" } }`, `"delete": ["R3"]`, and new `parts` that join
  pins there (`1=U1.out`). `base` can also be another program's file: a SPICE netlist (`.cir`, `.net`…), LTspice's `.asc`, or KiCad's `.kicad_sch`
  (with its sheets beside it) or netlist. What couldn't be brought over is a warning: tell the user. `make.py --read old.crctlb` writes the file as a recipe, with its programs, and pictures of every sheet:
  use it to explain a file, find what is wrong with it, or see what its parts are called.

### Trying it out (nothing of this gets into the file)

`run`: seconds to simulate (default 0.1; take a few periods, or as long as the program needs to show something). `steps`: things done
on the way: `{ "at": 0.5, "set": {…}, "press": ["S1", "F1.BTN0"], "release": ["S1"] }`. `watch`: nets to report on (default: the
first 14); lowest, highest and mean are taken over the last three quarters of the run, or from `settle` (seconds) on. `shots`: `[0.2, 0.9]` takes pictures at those times. `report`: only these parts.

### Analyses: more than running it in time

`"analyses": [ … ]` works these out after the run, as the app's own windows do: figures in the report, and a picture of each curve. Numbers may
be written `"10k"`. `of`: the nets or parts to look at (`"OUT"`, `"R1 i"`).

```json
"analyses": [
  { "kind": "op" },
  { "kind": "ac", "from": 10, "to": "1M", "of": ["OUT"], "at": ["1k"] },
  { "kind": "dc", "source": "V1", "from": 0, "to": 5, "of": ["OUT"] },
  { "kind": "phasor", "f": 50, "of": ["Z1"], "diagram": ["Z1 · U1", "Z1 · I1"] },
  { "kind": "loop", "after": "C1", "step": "ST1", "output": "P1", "show": ["step", "bode", "nyquist", "locus", "poles"] },
  { "kind": "sweep", "part": "R1", "value": "r", "from": "1k", "to": "10k", "steps": 5, "log": true, "run": "ac", "of": ["OUT"] },
  { "kind": "montecarlo", "run": "ac", "of": ["OUT"], "circuits": 200, "tolerances": { "r": 1, "c": 5, "R3": 0.1 }, "figure": "f3", "limits": ["1.5k", "1.7k"] },
  { "kind": "spectrum", "of": ["OUT"] },
  { "kind": "maths", "f": "1k" }
]
```

- `op`: voltages and currents at rest. `ac`: gain and phase (a Bode plot), the −3 dB frequencies, and the values `at` some; every `ac` source counts as 1 V. `dc`: what
  comes of a source going from one value to another.
- `"lines": true` in `ac`, or in `loop` with `bode`, draws the Bode plot in straight lines as by hand, over the real curve, and lists the corners with how far the curve is
  off there (3 dB at a single pole). In the app it is the switch **Straight-line approximation**.
- `phasor`: amplitude (peak) and angle of everything at one frequency, impedances, real and reactive power. `diagram` chooses the arrows (the report lists what
  there is), `"chain": true` puts the voltages tip to tail.
- `loop`: for feedback, of signal blocks or op-amps. `after` is the block whose output the loop is cut at (best the controller), `step` the source that jumps,
  `output` the block looked at. It gives rise time, overshoot, settling, gain and phase margin, poles. It is linear: limits and relays only show in a run.
- `sweep` and `montecarlo` do another one again and again: `run` is `tran` (for `time` seconds), `op`, `ac` (`fromF`, `toF`) or `dc` (`source`, `fromV`, `toV`). `figure`:
  `max`, `min`, `mean`, `f3` (−3 dB) or `at` (with `"at": 1000`). `tolerances` in %, by kind (`r c l s v`: resistors, capacitors, inductors, semiconductors,
  sources) or part; these are kept in the file.
- `spectrum`: the lines in the last three quarters of the `run`, and the harmonics: let it take at least ten periods.
- `maths`: the equations the simulator solves (A · x = b), one line for each unknown, with its value and the parts in it. Without `f`, those of the next time step, in which capacitors and coils are
  a resistor and a source; with `f`, those of the phasors at that frequency, in complex numbers (`"form": "polar"` for A∠φ). For explaining nodal analysis or checking a
  calculation by hand; `"lines": 10` is enough of a large circuit. In the app: **The maths**, last in the menu beside the play button, live, with the matrix and its triangles; a click on
  a number or an equation there lights up its nodes and parts in the circuit.

A file doesn't remember an analysis: tell the user to choose it in the menu beside the play button (**Loop analysis**, **AC sweep**…) to see it there; the scope's
traces are what the sweeps draw, so put those nets in `scope`. The scope's own spectrum is a button on it, and so is a frequency counter, which shows each trace's frequency beside its name.

### Sheets: a circuit in a block

`"SH1 sheet IN=A OUT=B GND=GND"` in `parts`, and what is in it under `sheets`. Inside, a net with the name of a pin is that pin. Sheets
can have sheets (`"sheets"` inside). A name instead of a description uses the same again.

```json
"sheets": {
  "SH1": { "title": "Low-pass", "pins": ["IN input", "OUT output", "GND passive"],
           "parts": ["R1 resistor 1=IN 2=OUT r=1k", "C1 capacitor 1=OUT 2=GND c=100n"] },
  "SH2": "SH1"
}
```

Pins are `name kind side`: input, output, bidirectional or passive; left, right, top or bottom (default: outputs right, the rest left).
`GND` as a pin's name is that pin inside only if it is listed; otherwise it is ground there too.

## Programs

`programs` has an entry for each board. How a board is programmed is chosen once: a user who wants to go on in blocks must get blocks.

**Arduino in C++**: a list of files, `["main.ino", "helper.h", "helper.cpp"]` (or `{ "name", "text" }`). The first `.ino` is the sketch.
Arduino's own compiler, for the ATmega328P (32 KB, 2 KB of memory) or the Mega's ATmega2560 (248 KB, 8 KB). Its libraries: Servo, LiquidCrystal, LiquidCrystal_I2C, Wire, SPI,
EEPROM, SoftwareSerial, SD, Stepper, AccelStepper, Adafruit_GFX, _SSD1306, _NeoPixel, _MPU6050, _BME280, _BMP280, _ILI9341, FastLED, U8g2,
DHT, OneWire, DallasTemperature, IRremote, TM1637, HX711, RTClib, ArduinoJson, MFRC522, Keypad, Bounce2, Firmata, WiFiEspAT. (Being there, a library
compiles; a circuit also needs a part it talks to: see Modules and Sensors in parts.md.) Pins are `D0`…`D13`, `A0`…`A7` in `parts`. The board
runs from its USB plug, so it needs no supply; its `5V` pin supplies the rest. I²C is A4 (SDA) and A5 (SCL); the LCD is at 0x27, the
OLED at 0x3C. The Mega (`mega`) has `D0`…`D53` and `A0`…`A15`; its I²C is D20 (SDA) and D21 (SCL), its Serial1 D18 (TX) and D19 (RX), Serial2 D16
and D17, Serial3 D14 and D15. Wi-Fi: the module `wifimodule` (`VCC GND TXD RXD`, 9600 baud) with `WiFiEspAT.h`: `WiFi.init(port)`,
`WiFi.begin("CircuitLab", "circuitlab")`, then `WiFiServer` and `WiFiClient`; on an Uno on `SoftwareSerial`, on a Mega on `Serial1`. The example "Wi-Fi thermometer" shows it.

**Raspberry Pi Pico** (`pico`) in MicroPython 1.28: a list of files, the first of them `main.py`: `["main.py", "helper.py"]`. Its pins are `GP0`…`GP22`,
`GP26`…`GP28` (ADC 0 to 2), `3V3`, `VBUS` (5 V), `GND`, `RUN`; its own LED is pin 25. Its levels are 3.3 V, and more than that on a pin is a mistake.
`machine` (Pin, PWM, ADC, I2C, SoftI2C, SoftSPI, Timer), `rp2` (PIO), `neopixel`, `dht`, `framebuf` are there; the hardware SPI and UART don't
drive pins. A screen needs its driver as a file (write a short one: the OLED is an SSD1306 at 0x3C, the LCD a PCF8574 at 0x27). A loop that
never sleeps simulates slowly: put a `time.sleep_ms` in it. In blocks: as the Arduino's below, but the pins are `"0"`…`"22"`, `"25"` (its LED), `"26"`…`"28"`,
`ard_analog` gives 0 to 65535, and there are also `ard_add`, `ard_drop` (lists), `ard_temp` and `ard_i2cpins` (I²C is on 0 and 1 without it).

**ESP32** (`esp32`) in MicroPython 1.28, written as for the Pico: `main.py` first, drivers as files, sleep in every loop. Levels are 3.3 V. Its pins are in
parts.md; 34, 35, 36 (VP) and 39 (VN) are inputs only, `DAC` is on 25 and 26, `ADC` best on 32 to 39 (`atten=ADC.ATTN_11DB`), I²C usually `I2C(0, sda=Pin(21), scl=Pin(22))`.
One UART drives pins. Wi-Fi: the network is in the app, `CircuitLab` with the password `circuitlab` (the board's `ssid` and `pass`); a web server on port 80 is
seen with **Web page** in the board's parameters. The internet (`requests`, `ntptime`) needs the user's yes in the app, and only answers from sites that let web pages read them (CORS),
as api.open-meteo.com does: a trial run here may not get it, so say so. `espnow` and `bluetooth` (LE) work between the boards of a circuit; the HM-10 module
(`btmodule`, 9600 baud, service 0xFFE0, characteristic 0xFFE1) joins an Arduino to an ESP32 or to another one. No touch pins, classic Bluetooth or C++.
It is slower than reality: keep `run` short. In blocks: as the Pico's, with `ard_dac`, and for the network `ard_wifi`, `ard_web`, `ard_json`, `ard_settime`, `ard_clock`, `ard_onweb`,
`ard_reply`, `ard_nowsend`, `ard_onnow`, `ard_nowmsg`.

**Arduino in blocks** (like Scratch): `{ "blocks": [stack, stack, …] }`. A stack is a list of blocks, from the top; its first block says
when it runs (`ard_setup`, `ard_loop`, `ard_every`, `ard_onbutton`…). A block is `["type", { NAME: value }]`, or just `["type"]`:

```json
"programs": { "U1": { "blocks": [
  [["ard_setup"], ["variables_set", { "VAR": "count", "VALUE": 0 }]],
  [["ard_loop"],
    ["controls_if", {
      "IF0": ["logic_compare", { "OP": "LT", "A": ["ard_analog", { "PIN": "A0" }], "B": 400 }],
      "DO0": [["ard_write", { "PIN": "9", "V": "HIGH" }], ["math_change", { "VAR": "count", "DELTA": 1 }]],
      "ELSE": [["ard_write", { "PIN": "9", "V": "LOW" }]] }],
    ["ard_print", { "V": ["text_join", { "items": ["seen ", "$count"] }] }],
    ["ard_wait", { "S": 0.5 }]],
  [["ard_onbutton", { "PIN": "2" }], ["procedures_callnoreturn", { "NAME": "flash", "args": [3] }]],
  [["procedures_defnoreturn", { "NAME": "flash", "params": ["times"], "STACK": [
    ["controls_repeat_ext", { "TIMES": "$times", "DO": [["ard_toggle", { "PIN": "13" }], ["ard_waitms", { "MS": 50 }]] }]] }]]
] } }
```

What goes into an input: a number, `true`/`false`, a text, `"$name"` for a variable, or a block that gives a value. Variables are made
by using them. `controls_if` takes `IF0 DO0 IF1 DO1 … ELSE`. Lists: `ard_listof` once in `ard_setup`, then `ard_get`, `ard_put`, `ard_len` with
`"L": "name"`. What has no block goes into `ard_code`. The report shows the C++ the blocks make: check it.

**FPGA in Verilog**: `["top.v", "pins.pcf"]`: SystemVerilog too, compiled by Yosys. A Lattice iCE40 HX1K: 1280 look-up tables and
flip-flops, 16 memory blocks, a 12 MHz clock. The top module is `top`. Ports called `CLK`, `BTN[1:0]` (1 while pressed), `LED[7:0]`
and `IO[31:0]` (or `IO5`) are the board's pins; others need a line in a `.pcf` file: `set_io red IO16`, with options
`-pullup yes`. In `parts` the pins are `IO0`…`IO31`; the board needs no supply, its outputs are 3.3 V.

**FPGA as a schematic**: `{ "schematic": { "parts": […], "sheets": {…} } }`, written like any circuit, from logic parts only: gates, flip-flops,
plexers, arithmetic, registers, counters, memories, `const`, `splitter`, sheets, and for the board's pins `fpgain` (`pin=CLK`, `BTN0`, `IO3`),
`fpgaout` (`pin=LED0`, `bits=4` for four pins in a row) and `clkdiv` (`f=4`: a slower clock from `CLK`).

```json
"programs": { "F1": { "schematic": { "parts": [
  "PI1 fpgain Y=CK pin=CLK", "U1 clkdiv CLK=CK Y=SLOW f=4", "U2 counter CLK=SLOW Q=N bits=4", "PO1 fpgaout A=N pin=LED0 bits=4"
] } } }
```

**PLC** (`plc`; whole programs and all function blocks in `references/plc.md`): `{ "ladder": { "tags": …, "rungs": […], "fbd": {…}, "steps": […], "trans": […] } }`, each only if used. It has inputs I0.0–I0.7 (24 V; its own supply is the pin
`+24V`, its ground `M`), outputs Q0.0–Q0.7, analog inputs AI0, AI1 and output AQ0 (0 to 10 V). Others by its values: `di`, `dq` (up to 32: I1.0, Q1.0 and on), `ai`, `aq` (up to 8).
Outputs give 24 V, 0.5 A; with `relay=all` or `relay=Q0.0;Q0.3` they are contacts between `Q0.0` and `L0.0` (2 A), joined to nothing else. Machines for it, drawn moving:
- `m_tank`: `pumps=2` gives PUMP1, PUMP2 (one: PUMP); VALVE; floats LOW, HIGH; LEVEL. From `OUT` to another tank's `IN` its water runs on.
- `m_belt`: boxes are red (only EYE sees them), black (only METAL) or silver (both); shares `red=1 black=1 silver=1`. `pushers=3` (0 to 6) gives PUSH1, EYE1, METAL1 and on, all on top;
  EYEIN, METALIN look at the start, EYEOUT, METALOUT at the end; `name1=red` names the first bin. BELT runs it. Below each bin: BIN1 is on from
  `at1=5` boxes, LEVEL1 is analog, at its top with `full1=10` boxes (the signals' voltage: 24 V; for a PLC's AI set `range=10`). From `OUT` to another one's `IN` its boxes go on.
- `m_lift`: `floors=2` to `10`: F1…, B1…, UP, DOWN; the door moves only while OPEN or CLOSE is on, and tells OPENED, CLOSED.
- `mps1` to `mps5`, the MPS stations (44 × 22 steps; pins in parts.md, programs that run them in plc.md): dispenser, turnover, drilling, handling, sorting. The dispenser has only the parts put into it: `load=red;black_down;silver` at the start (up to 12),
  and buttons in its side panel. From `OUT` to `IN` they pass on parts, to
  each other and to and from `m_belt`; with nothing at `IN` a station gets parts of its own (`every`, `red`, `black`, `silver`, `flip`: the share upside down; `mps4` also `drilled`). A pulse at `IN` or `OUT` is 60 % of the level
  for a red part, 80 % black, 100 % silver, 4 % less upside down, 8 % less drilled. Pairs such as ARMIN and ARMOUT, LIFTUP and LIFTDOWN move while one is on and stay where they are without; GRIP, PUSHEROUT, CLAMP and the
  like go back by themselves. What goes wrong (drilling without the clamp, a part in the way) is under Problem in the readout. One PLC for each station: a chart of states is one sequence.
- `m_cross`: R1 Y1 G1 (main road, pins below), R2 Y2 G2 (side road), PR1 PG1 PR2 PG2 for people crossing road 1 and 2, buttons WALK1, WALK2, car sensors CAR1, CAR2. It takes a PLC with `dq=10`.

Their signals are 24 V; `level=5` for an Arduino, `level=3.3` for a Pico or an ESP32. Never join a machine's OUT to its own IN: it is an error. Their pins need no
ground. Buttons go from `+24V` to an input, and `M` to GND. Give the PLC and the machine a `place` with `nets`, the machine some 30 steps to the right. Its lamp or motor must be one for 24 V (`lamp v=24`).

```json
"programs": { "PLC1": { "ladder": {
  "tags": { "Start": "I0.0", "Stop": "I0.1", "Motor": "Q0.0" },
  "rungs": [{ "note": "Start holds itself", "s": [{ "or": [[{ "c": "no", "a": "Start" }], [{ "c": "no", "a": "Motor" }]] }, { "c": "nc", "a": "Stop" }], "o": [{ "q": "=", "a": "Motor" }] }],
  "steps": [{ "n": 1, "name": "Wait", "x": 0, "y": 0, "first": true, "acts": [] }, { "n": 2, "name": "Fill", "x": 0, "y": 150, "acts": ["Q0.1"] }],
  "trans": [{ "from": 1, "to": 2, "when": "Start" }, { "from": 2, "to": 1, "when": "X2.T >= 2s" }]
} } }
```

- `s`, items in series: contacts `no`, `nc`, `p` (rising edge), `n` (falling edge) with `a`; `{ "c": "cmp", "e": "MW0 >= 5" }`; timers `ton`, `tof`, `tp`
  with `a` (T0–T31) and `pt` (`"2s"`, `"500ms"`); counters `ctu`, `ctd` with `a` (C0–C31), `pv` and `r` (what resets it); `{ "or": [[…], […]] }` branches.
- `o`, outputs: `q` is `=`, `/` (inverted), `S` (set) or `R` (reset) with `a`; or `{ "q": "calc", "e": "MW0 := MW0 + 1" }`.
- Addresses beyond the PLC's inputs and outputs are an error: set `di`, `dq`, `ai`, `aq`. Other addresses: bits M0.0–M15.7, numbers MW0–MW63, `T0.ET`, `C0.CV`, `X1` (state 1 is on), `X1.T`. Words: AND, OR, XOR, NOT, MOD.
- The app shows `rungs` as a ladder sheet like Zelio Soft's: lines of five contacts, a coil and a comment, with timers and counters driven by coils. What rungs can't say is written as such a sheet, `ld` in place of `rungs`:
  `{ "lines": [{ "c": [cell × 5], "o": coil, "v": [2], "note": "…" }], "fn": { "T0": {…} } }`. A cell is `null`, `"-"` (a wire) or a contact as in `s`; `v`: after which places the line is joined to the next one. Coils `=`, `/`, `~` (impulse:
  each rise turns it over), `S`, `R`, `calc`; `TT`/`RT` command and reset of a timer, `CC`/`RC`/`DC` count, reset, downwards, `TX`/`RX` show and hide a text, `TK`/`RK` the fast counter, `TL` the screen's light. `fn`: `T0: {k, t, t2}` with k one of
  A C AC (delays) B W (pulses) D L (flashing) T (adds up) a PD l (started by a pulse); `C0: {p, from}`; `A0: {x: "AI0", op, r}` and `V0: {x: "C0", op, y: "C1"}` comparators, `H1: {r: [{d: "12345", on: "08:00", off: "18:00"}]}` a clock: all contacts;
  `TX0: {s: [four lines of 18]}` with `{C0.CV}`, `{time}`, `{date}`. The keys on the PLC are `Z1`–`Z4`. Its clock starts at `clock=2026-12-28 08:00` and runs `fast=60` times as fast.
- `fbd`, function blocks: `{ "b": [{ "id": "B00", "t": "and", "x": 260, "y": 40, "p": {settings}, "note": "…" }], "l": [["B00", 0, "B01", 0]] }`. A connection is `[from, output, to, input]`, both counted from 0 as in plc.md's list; a fifth
  entry, a short name, shows it as that name at both ends instead of a line: use it for whatever goes far or to many places. Inputs (`di`, `ai`) and outputs (`do`, `ao`) stand at the sides: only their `y` counts, some 60 apart; the others some 150
  apart in x and 100 in y, left to right as the signal goes.
  - Pins carry a bit (`b`), a whole number from −32768 to 32767 (`i`) or a step's token (`s`), and only the same kinds join. An input takes one connection, an output gives any number. Open inputs of `and`, `or` and `EN` do no harm.
  - `ai` gives 0 to 255 for 0 to 10 V (`s="1023"`: finer; `s="1"`: as it is, for a memory word), `ao` takes 0 to 1023 unless `s` says otherwise. There are no fractions: scale with `gain` (`a`/`b`·x + `c`).
  - Any bit can be a `di`: `M0.0`, `T0`, `X2`. Two outputs may not set the same bit.
  - A sequence in blocks alone: `init` and `step`, joined by their tokens, each step's bit to what is on in it; `divor` for a choice, `divand` and `convand` for parts side by side. The examples "A tank in steps" and "Traffic lights, in FBD" show it.
- **States and function blocks together** (often the clearest: "Water in batches"): the chart holds the order of things and what is on in each state; the blocks hold what has to be remembered, counted, timed or compared. They meet in bits:
  a `do` to a tagged memory bit (`Full`: `M0.1`) that a transition waits for (`"when": "Full"`), and a `di` with `a="X4"` where a block has to know that state 4 is on. In each scan the states come first, then the ladder, then the blocks.
- Which one: what the user asks for; otherwise ladder for a few conditions, blocks for numbers and logic, states for anything that goes step by step. After every step that waits for a sensor, think of what happens when it never comes (nothing was picked up,
  the magazine ran dry), and give it a way on with a time: `"X4.T >= 2s AND NOT Sucked"`.
- A state's `acts`: an output that is on while the state is, `"S Q0.1"`, `"R Q0.1"`, or a calculation done on entering. Never write an output in two of
  ladder, blocks and states. The first transition whose condition is true is taken.

## Signals and control

Blocks that carry numbers, not volts, solved together with the electronics. Most have the pins `In` and `Out`; their values are in parts.md.

```json
{ "title": "PID loop", "settings": { "dt": 0.001, "rate": 1 }, "run": 10, "scope": ["REF", "Y"],
  "parts": ["ST1 sigstep Out=REF b=1", "SU1 sigsum In1=REF In2=Y Out=E", "C1 sigpid In=E Out=U kp=4 ki=3",
            "P1 sigtf In=U Out=Y num=1 den=1;3;2"],
  "analyses": [{ "kind": "loop", "after": "C1", "step": "ST1", "output": "P1" }] }
```

- `sigsum`: `In1` is at its left, `In2` below (taken away unless `s2=+`), `In3` above (once `s3` is + or −). Two outputs may not be joined.
- Only `v2s`, `i2s`, `s2v`, `s2i` and `encmotor` (a motor whose speed and angle are signals) join signals to a circuit. The electronics' side needs its ground.
- Coefficients, from the highest power, without spaces: `num=1;3 den=1;2;1`. Digital ones: `sigzoh`, `sigdtf` with a sample time `Ts`.
- A real actuator has limits: `lim=true lo=0 hi=10` in the PID (it then doesn't wind up), or `sigsat`.
- Take `dt` a hundredth of the fastest time constant or sample time, `rate` 1 if it settles in seconds.

## Three-phase power

- A `src3` (or a generator `sm3`) with `N` on GND, then line, breaker, meter, transformer, load or motor, each with three pins in and three out (`L1in`, `L1out`…). In a
  row, their lines meet. Voltages are between lines, RMS; phasors are peak values, to the neutral (`U1`) or between lines (`U12`).
- `dt` 1e-4, `rate` 0.02 to 0.2 so that the waves can be seen; `run` some periods, 0.5 to 1 s for a motor's start, several seconds for a generator's swing.
- `fault3` makes a short circuit at a moment, `break3` trips by itself (`in` its rated current: choose it for the load, some 1.5 times), `meter3` gives power and power factor.
- Single-phase circuits at one frequency: `ac` source, `amp` is the peak (325 for 230 V), and `phasor`.

## Synthesizers and Eurorack modules

Two kinds of parts. **Modules** (`eu_…`: whole panels with knobs and jacks, as in a rack) for making music; **parts** (`vco`, `vcf`, `envgen`, `vca`, `keyboard`, `knob`) for building
an instrument's electronics, with resistors and op-amps between them. To show what is inside a module, start from "Inside a VCO", "Inside a wavefolder" or "Inside a kick drum".

```json
{ "title": "Small rack", "settings": { "dt": 2.0833e-5, "rate": 1, "fixed": true }, "run": 2, "settle": 0.5, "scope": ["P1"], "watch": ["NOTE", "KICK", "MIX"],
  "place": [
    { "ref": "T1", "type": "eu_trig", "at": [18, 0], "props": { "t1": "1000100010001000", "t2": "0000100000001000" }, "nets": { "1": "KICK", "CLOCK_OUT": "CLK", "START": "START" } },
    { "ref": "K1", "type": "eu_kick", "at": [54, 0], "nets": { "TRIG": "KICK", "OUT": "BD" } },
    { "ref": "Q1", "type": "eu_seq", "at": [18, 22], "props": { "on": "10110110", "n1": 0, "n2": 0.5 }, "nets": { "CV": "NOTE", "CLOCK": "CLK", "RESET": "START" } },
    { "ref": "O1", "type": "eu_vco", "at": [54, 22], "nets": { "V/OCT": "NOTE", "SAW": "SAW" } },
    { "ref": "M1", "type": "eu_mix", "at": [18, 44], "nets": { "1": "BD", "2": "SAW", "OUT": "MIX" } },
    { "ref": "P1", "type": "eu_out", "at": [42, 44], "nets": { "1": "MIX" } } ] }
```

- Give every module a `place` with `nets`: rows 22 apart, and in a row some 10 steps between their boxes (parts.md has them), for the labels. Modules placed for you get wires across their panels.
- `dt` 1/48000 s, `rate` 1 and `fixed: true`, so that it plays live. Modules are quick; a patch of plain parts with diodes and op-amps may be too slow for that, and is then rendered: tell the user.
- An `eu_out` (or a `speaker`) is what is heard. You can't listen to it: check the notes, the gates and the level (`MIX` some 2 to 6 V; more is distorted), look at its `spectrum`, and say that you haven't heard it.
- All knobs go from 0 to 1. Voltages are ±5 V for sounds, 1 V an octave for pitch, 5 V for gates and triggers. `eu_vco` is at C4 (261.6 Hz) with `tune=0.5` and 0 V, and an octave is 1/6 of the knob (`tune=0.333`: C3); the report gives its Frequency.
- `eu_seq`: eight steps, notes `n1` to `n8` (a semitone is 1/24, up from the lowest note, which `low` sets: 0.5 is C4, an octave 1/6, 0 is C1), `on` which of them sound. `eu_trig`: rows `t1` to `t4`, sixteen steps each. `tempo` is (BPM − 40) / 200. To keep them together, the
  drum sequencer's `CLOCK_OUT` and `START` go to the other's `CLOCK` and `RESET`.
- For anything longer than a bar: `eu_notes` with `song=C2;_;G2;.` (C0 to B8, a sixteenth for each piece, as many bars as needed), and `eu_beats` with eight rows `t1` to `t8` of any length (`names=Kick;Closed_hat`: name the rows after what their outputs `1` to `8` drive).
  They go round after the last bar with something in it. Let one lead: its `CLOCK_OUT` to every other one's `CLOCK`, its `START` to their `RESET`; different lengths stay in step. See the example "Four bars and a fill".
  In the app, a click on their screens opens the roll: notes and beats are put down there, and a drum's name is changed by clicking it while paused, or by holding it. Tell the user so.
- A voice: V/OCT → `eu_vco` → `eu_vcf` → `eu_vca` → `eu_mix` → `eu_out`, and the gate → `eu_eg`, whose `ENV` goes to the `CV` of filter and amplifier. An amplifier with nothing at CV is always open.
- `keyboard` plays by itself with `play=true bpm=110 song=C4;_;E4;.;G4`: a sixteenth for each piece, `_` holds a note, `.` is a rest. Or the user plays it.
- `vco`: its `SYNC_OUT` to another one's `SYNC_IN` makes that one start anew with each cycle; its frequency then changes the tone, not the pitch.
- `knob`, for any circuit: `kind=XtoY lo=3 hi=9 pos=0.5` puts out a voltage between the two (1 Ω, so follow it with a `vcvs` of gain 1 where a current is needed), others are a part of IN, a switch with names for its positions
  (`n=3 m1=Saw`…), or a potentiometer, single or double.

## Power converters

- Start from "Buck converter", "Boost converter" or "Buck-boost converter": a knob sets the input voltage over a whole range (`lo`, `hi`), and a controller (as an MC34063) keeps the output, whose voltage the two resistors at FEEDBACK set.
  They run in slow motion (`dt` 2e-7, `rate` 5e-4), with `vth` 1.5: keep these settings, and `run` 6 to 12 ms to get past the start.
- Keep the small capacitor at the switch (the snubber) and the one over the current sensor, and as comparator an op-amp with `gbw=0 sr=0`: without them the simulation gets very slow.

## What goes wrong

- Buses: parts with `bits` have pins that are several wires wide, up to 64 (a memory's `addr` too: 24 for 16 million words; its contents set at most the first 1 048 576). Write a value beyond 2^53 as text: `"0xFFFFFFFFFFFFFFFF"`. Both ends must have the same width; a `splitter` (`bus`, `0`, `1`, …; set
  `bits` and `fan`; `gap=2` spreads its branches, a grid step each is the default) takes a bus apart. Pins that depend on a value (`inputs=3`, `bits=8`, `sel=2`) exist once the value is in the same line.
- An input nothing is joined to floats, and reads anything: give buttons a pull-up (`INPUT_PULLUP`, `-pullup yes`) and tie unused logic inputs.
- LEDs need a resistor. The simulator reports parts that would burn out.
- Logic parts work at 5 V (high from 2.5 V); an FPGA's 3.3 V outputs drive them.
- Oscillators start by themselves only when something isn't symmetrical (give two capacitors different values).
- "a wire runs through U1": it looks joined and isn't. Place that part, with `nets` at its pins.
- "drawn in pieces" or "got joined in the drawing" means the app couldn't draw that net well: put one of its parts somewhere with `place`,
  or move a piece of the circuit into a sheet.
- A long `run` with a board takes about as long as in reality. `only … were simulated` is no error if what mattered happened by then.
- Never use the picture or the report of an earlier run: run it again after each change.
