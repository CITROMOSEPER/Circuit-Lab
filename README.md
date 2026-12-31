# Circuit Lab

An interactive circuit simulator that runs entirely in the browser: analog and digital parts, Arduino boards that run
real sketches, and an FPGA programmed in Verilog, all in the same circuit.
No build step and nothing to install — plain scripts, so it opens straight from disk and can be served as-is by GitHub
Pages. The compilers for the boards run in the browser too: there is no server.

**[Open the app](https://citromoseper.github.io/Circuit-Lab/)** ·
**[Website, with tutorials](https://citromoseper.github.io/Circuit-Lab-site/)**

## Features

- **Real simulation, not animation** — modified nodal analysis with Newton–Raphson for non-linear parts and
  trapezoidal (or backward-Euler) transient integration. The step adapts: smaller wherever the error of a step
  would show, and exactly on a generator's edges.
- **Real limits**: op-amps with a gain-bandwidth and a slew rate, their supply pins shown and wired up if you like; bipolar transistors by SPICE's Gummel–Poon
  equations (Early effect, high-level injection, junction capacitances, transit time); MOSFETs, JFETs and diodes
  with their capacitances. So a Bode plot falls off where the real circuit's does.
- **SPICE and KiCad**: read any diode, transistor, MOSFET or JFET `.model` line (pasted, or from a `.lib` file), or
  pick a common part by name; export the circuit as a SPICE netlist (LTspice, ngspice) or a KiCad schematic. **Import** whole
  circuits: SPICE netlists (`.cir`, `.net`…), LTspice schematics (`.asc`) and KiCad schematics (`.kicad_sch`, with their sheets) and
  netlists. A schematic keeps its drawing, and its connections are checked against the file's. What Circuit Lab has nothing like is left
  out, and a window lists it.
- **Over 180 parts**, in the dock (in one line, under titles that fold, or by category) and the parts browser, with resistors and logic gates in US/ANSI or IEC symbols:
  - *Basics*: resistor, potentiometer (single and dual), analog joystick, capacitor, inductor, transformers, lamp, ground.
  - *Synthesizer*: keyboard (1 V an octave, with a sequencer), oscillator (VCO, with sync in and out: one oscillator can start another anew with each cycle), filter (VCF), envelope generator, gain cell (VCA), and knobs for a front panel, dragged up, down or sideways: a voltage between any two, a part of a signal, a switch, or a potentiometer, single or double.
  - *Eurorack modules*: VCO, LFO, noise and sample & hold, mixer, VCF, ADSR, dual VCA, wavefolder, bucket brigade delay, reverb, kick, snare, hi-hat, clap, four sequencers (eight steps, a drum pattern, and a melody or eight drums on a roll as long as you like) and an output, to be patched with wires; and examples of what is inside such modules.
  - *Sources*: DC, function generator (sine, square, triangle, sawtooth, pulse), voltage rail, current sources, the four
    controlled sources, and a sound file that plays into the circuit. *Switches*: switch, push buttons, changeover, relay.
  - *Semiconductors*: diode, Zener, LED, NPN/PNP, N/P-MOSFET, N/P-JFET, op-amp, voltage regulators (7805 and 7905, 5 to 24 V), optocoupler, vactrol.
  - *Outputs*: RGB LED, 7-segment display, LED matrix, buzzers, a speaker you can hear, DC motor.
  - *Insulation sample*: a real insulator between electrodes, with its volume and surface resistance, its slow charging, and its permittivity and losses.
  - *Boards*: Arduino Uno, Nano and Mega, Raspberry Pi Pico, ESP32, FPGA. *Modules and sensors*: see below.
  - *Mixed-signal*: 555 timer, delay timer (on, off or on-off delay), ADC, DAC.
  - *Digital*: gates and three-state buffers, latches and flip-flops, multiplexers, decoders, arithmetic (whole numbers and
    floating point), registers, counters, RAM and ROM with a memory editor; buses of up to 64 wires, with splitters.
  - *Instruments*: voltmeter, ammeter, ohmmeter, and the three below. Net labels (KiCad's shapes) and text notes.
- **Bench instruments**, each a part to wire up with a front panel of its own (double-tap it):
  a **multimeter** (DC/AC/AC+DC volts, DC/AC amps, ohms, continuity, diode, frequency, duty; auto range,
  4½–6½ digits, hold, relative, min/max/avg, dBV/dBm), a four-channel **oscilloscope** (external trigger,
  edge trigger with auto/normal/single and holdoff, Y–T/X–Y/roll, averaging, persistence, autoset,
  measurements, cursors, A±B, A×B and FFT) and a two-channel **waveform generator** (sine, square,
  triangle, ramp, pulse, noise, PRBS, DC and arbitrary formulas; AM/FM/PM/PWM, sweep, burst, 50 Ω or ideal
  output, sync out). The scope and the generator are earthed, as on a bench; the meter floats.
- **Your own parts**: any part (an IC, a sensor…) described in one readable Markdown file, a `.crctlbpart`:
  its parameters, pins (buses too), drawing and behaviour (logic with memories and delays, equations, or a netlist
  of built-in parts and other parts of yours), all simulated, and tests of what it should do. **More…** at the end of the dock opens the parts browser: every built-in part (copy one to change
  it), your own parts (kept and synced like the stickers), new parts and imports. In the part
  editor you fill in a form or write the text, drag the pins and draw the symbol, and try the part out on a bench of
  its own: levels, voltages and clocks on its pins, waves, and its tests, run as you type. **Make with AI…** writes
  the file from a datasheet (or changes the one you have) with your own AI key; the app tries out what it wrote and
  has it fix what doesn't work. For Claude
  Code there is a skill that does the same: `.claude/skills/circuit-lab-part/SKILL.md`.
- **Hierarchical sheets**: a block that holds a circuit of its own, on its own paper; its pins (named, kinds,
  on any side, anywhere along it) come inside as sheet pins that can't be deleted. Sheets nest, and the
  simulation runs through all of them.
- **Groups**, nested as deep as you like (G groups, Shift G takes the outermost group apart).
- **Nova**, the AI that knows your circuit (with your own key, Settings → AI): ask about the selected parts
  (Ask Nova in the selection bar) or the whole circuit (menu → Nova, Ctrl B). It sees the circuit and its live
  values, explains, finds faults, and builds or changes parts and wires for you (one undo step per answer).
  It only names the parts and what is joined to what: the app tries that out, sends back what would not work,
  and draws the schematic itself.
  Its chats are saved in the circuit's file.
- **Laser pointer** (L), as in Whiteboard: others on a live board see where you point.
- **Wiring by clicks**: click a terminal, click to put corners down, click a connection to finish; holding still
  puts a corner down too (Settings). With a finger, a drag on the board selects (two fingers move it), a long
  press opens the menu (or stops putting parts down), and a tap with another finger resting toggles selection.
- **The maths** (the play button's menu too): the matrix the simulator solves at every step, live, with the parts behind each number (tap one, or an equation, and they light up in the circuit); its equations written out; and the two triangles they are solved with. While
  the AC phasors are shown, all of it is in complex numbers, as amplitude and angle or as a + bj, colored by the angle.
- **Analyses** (the play button's menu): time domain, DC operating point and AC phasors (voltages, currents and
  their arrows on the circuit itself, and for phasors each part's complex impedance), DC sweep and AC sweep (Bode plot, also in straight lines as drawn by hand, small-signal around the operating
  point), plotting the oscilloscope's probes, which can be wires too. **Parameter sweep**: any of them again for each value of a
  part, as a family of curves. **Monte Carlo**: again for many circuits whose parts are as far off as their tolerances let them be, with
  a histogram, the average and spread, and how many are within your limits.
- **Wires that follow**: dragged parts keep their wires at right angles, routed clear of other nets. A box drawn
  left to right selects what is wholly inside it, right to left whatever it touches (as in KiCad).
- **Logic levels** per circuit (high level and threshold), and a list of what is wrong: outputs that fight over a wire,
  bus widths that don't match, parts over their limits (marked on the board).
- **Shake it**: shaking the phone or the board gives the circuit a second of noise (to start a ring oscillator).
- **14 languages**, Whiteboard's: Arabic (right to left), Chinese, English, French, German, Hindi, Hungarian,
  Italian, Japanese, Portuguese, Russian, Spanish, Turkish and Ukrainian (Settings → Language).
- **Visualisation**: voltage-colored wires, animated current flow, glowing LEDs and lamps, hover probes (on a board’s pin also what it can do, as on its pinout diagram),
  live readouts (V, I, P, transistor operating region), and an oscilloscope with multiple traces, against time or against each other (X–Y), their spectrum, and a frequency counter for each.
- **Built for touch, great with mouse and keyboard** (gestures from Whiteboard): one finger moves parts, draws
  wires from terminals or pans the board (with momentum); pinch to zoom; double-tap a part to edit it, the
  board to paste; press and hold for menus or box selection; tap a second finger while dragging to rotate;
  two-finger tap undoes, three-finger tap redoes; a resting palm is ignored while a stylus is down.
- **One look with Whiteboard**: the same stylesheet, colours, squircle corners, menu, shortcuts, windows,
  gallery and sync. Menu and circuit name top left, undo / redo / scale top right, the parameters on the
  left, the tools and parts in the dock along the bottom.
- **Boards**: New circuit… gives an infinite board or a sheet of a real paper size (ISO A/B, North American,
  screens) in either orientation, with drawing off the sheet optional; a sheet can be locked side to side.
  One grid step is 0.1 inch, so sheets print at their true size.
- **Stickers**: save any group of parts as a sticker and put it on any board; built-in stickers included.
- **Pictures and PDFs**: import PNG, JPEG, WebP, BMP, GIF and SVG pictures and PDF pages (drop, paste or
  menu); resize, fade or lock them to trace a schematic.
- **Arduino Uno, Nano and Mega**: a real ATmega328P or ATmega2560 (avr8js) in the circuit, running real sketches. Double-tap the board for its
  code: tabs for several `.ino`, `.h` and `.cpp` files, Arduino's own compiler running in the browser (no server, works
  offline and on tablets), errors marked at their lines, 40 libraries, a serial monitor. Pins change to the clock cycle.
- **Raspberry Pi Pico**: an RP2040 (rp2040js) in the circuit, running MicroPython: files in tabs, a live prompt, errors at their
  lines, drivers for the displays and sensors. PWM, ADC, PIO, timers, interrupts and I²C work with the circuit around it, at 3.3 V.
  (One core; the hardware SPI and UART don't drive pins, SoftSPI and PIO do.)
- **ESP32**: Espressif's own emulator (esp-emu) in the circuit, running MicroPython in the same way: pins, PWM, ADC, I²C, a serial port, and
  the two DACs as real voltages. Its Wi-Fi joins a network inside the app, on which boards reach each other and the app shows their web
  pages; if you allow it, they reach the internet too (HTTP and HTTPS where a site lets web pages read it, NTP, MQTT at three public
  brokers). ESP-NOW and Bluetooth LE work between the boards of a circuit, and with the HM-10 module. (Slower than real time when it
  computes a lot; no classic Bluetooth, touch pins or C++.)
- **FPGA**: a board with a Lattice iCE40 HX1K, its logic written in Verilog or SystemVerilog and compiled by Yosys in the
  browser. It runs with the circuit around it at its 12 MHz, clock cycle by clock cycle; pins and their I/O standards are chosen from
  a list or in a `.pcf` file, and it says how much of the chip the design takes. (Logic delays aren't simulated.)
- **Without writing code**: an Arduino, a Pico or an ESP32 can be programmed with blocks, as in Scratch (Blockly; over a
  hundred, with events, lists, sensors and displays, and blocks that take code), and an FPGA by drawing its
  inside as a schematic of gates, flip-flops, counters, memories and sheets, whose wires show their values while it runs.
  Both show the code made from them, and can be converted to it for good.
- **Signals and control**: blocks that carry numbers on one-way wires, in the same circuit as the electronics and solved together with it: sources,
  sums, gains, integrators, transfer functions, filters, PID with limits and anti-windup, delays, limiters, samplers and digital transfer
  functions, with converters to and from voltages and currents, and a motor with an encoder. **Loop analysis** cuts any loop, of blocks or of
  electronics, and shows its step response, Bode plot with margins, Nyquist curve, root locus and poles; the oscilloscope has a spectrum.
- **PLC**: a controller with as many digital (24 V) and analog inputs and outputs as wanted, each digital output a transistor or a relay contact, programmed as in Zelio Soft 2: in **ladder** (a sheet of contacts and coils, with eleven kinds of timers, counters,
  comparators, clocks and texts for its screen) and with over fifty **function blocks** (FBD: logic, time, counting, arithmetic, PID, steps as in SFC, macros), and as a **chart of states**, side by side, lit up where there is power while it runs. It has a screen, four keys and a clock. Machines to run with it: tanks
  that pour into each other, conveyors that sort red, black and silver boxes and pass them on, a lift with two to ten floors, and a crossing with lights for cars and people.
  And the five **MPS stations** schools teach PLCs with: a dispenser, a turnover, a drilling, a handling and a sorting station, alone or joined into a line
  that parts go down, each with its colour, which way up it lies, and whether it is drilled. (Microcontrollers can run them all too, at 5 V or 3.3 V.)
- **Three-phase power**: source, synchronous generator with a governor, line, transformer (Dy11, Yy0, Yd11, Dd0), load in star or delta, induction
  motor from its nameplate, breaker that trips, faults, power meter, solar panel; and a **phasor diagram**, from the middle or tip to tail, with
  real and reactive power.
- **Modules and sensors**: servo, 16 × 2 LCD (parallel or I²C), 128 × 64 OLED, WS2812 LEDs, ultrasonic, DHT11/22, motion,
  light, temperature, soil moisture, accelerometer, Bluetooth module, and a Wi-Fi module (ESP-01 with AT commands) that puts an Arduino on the app's network. What a sensor senses is set in the side panel.
- **Examples**: 172 circuits (one for each simulation type among them), from an LED and a switch to a Wien bridge, an analog synthesizer, modular patches with drums, and the exercises of a lab on insulators. Buck, boost and
  buck-boost converters keep their output while a knob takes the input over a whole range (3 to 9 V, 7 to 24 V, 5 to 24 V).
- **Only what you need**: categories of parts and examples can be hidden (Settings → Shown categories), by hand or by answering a few questions, which the app also asks when it is first opened. Hidden parts keep working in the circuits that have them.
- **Export** as PNG, JPEG, WebP, BMP, vector SVG or vector PDF (whole circuit, page, view or selection;
  as simulated or black & white). Every export carries its `.crctlb` file inside: opened, it is the circuit
  again; imported, its parts come onto the board as a group (so do `.crctlb` files).
- **Files**: circuits are `.crctlb` files (readable JSON). Save to gallery, Save as… and Open from… use the
  browser's file dialogs where it has them, as in Whiteboard.
- **Gallery** (Whiteboard's): folders, previews, rename / duplicate / move / delete, backup and restore, kept
  in a real folder you choose or in the browser. **Cloud sync** with Dropbox or Google Drive keeps the gallery
  and stickers the same on every device. The provider apps must list the site's address as a redirect URI
  (Dropbox) and an authorised JavaScript origin (Google).
- **Share links and live sessions**: the circuit travels inside the link (`#c=…`), so it opens even when the
  sharer is offline. Turn on a live session (`&r=ROOM`) and everyone who opens the link edits together,
  browser to browser over WebRTC (with a QR code to join from a phone). The link carries the circuit's sheets, code and custom parts too. Undo only undoes your own steps.
  As in Whiteboard: the Live badge by the name lists who is here (tap your own name to set it), what
  someone is dragging is theirs until they let go (framed in their colour), and only laser pointers show.
- Light/dark themes, responsive down to phones, honours reduced-motion / reduced-transparency / increased-contrast.

## Run locally

Just double-click `index.html` — it uses plain `<script>` files (not ES modules), so it works straight from disk
(reading PDFs, live sessions and cloud sync need it served over http(s); the boards' compilers and the block editor are
then loaded from the published app, so they need the internet the first time).
You can also serve it: `python serve.py` and open <http://localhost:8765>. (It is `python -m http.server`
that tells the browser not to reuse old copies of the files, so a change never runs half old, half new.)

## Build

`python build.py` makes `dist/Circuit Lab.html` (one self-contained file that works offline, with
`Circuit Lab.bat` to open it in an app window), `dist/web/` (the app as an installable website with
offline support, `sw.js`; about 40 MB, nearly all of it the two compilers, which are downloaded only when a board is
first programmed, and then kept) and `circuit-lab-part.zip` and `circuit-lab-file.zip` (the skills below).

## The skills for Claude

- [`circuit-lab-file`](.claude/skills/circuit-lab-file/) makes whole circuit files from a request in words: the schematic,
  Arduino programs in C++ or blocks, FPGA designs in Verilog or as a schematic, pictures you give it, sheets, notes and sounds. It
  also reads and changes existing files, brings SPICE, LTspice and KiCad files over, writes PLC programs (ladder, function blocks, states) with machines to run, and works out Bode plots, loop margins, phasors, sweeps and
  Monte Carlo runs, with pictures of the curves. It makes them with the app itself, opened unseen in Chrome, Edge or Chromium, so every file has been
  wired, compiled and simulated before you get it.
- [`circuit-lab-part`](.claude/skills/circuit-lab-part/) turns a component's datasheet into a Circuit Lab part file.

To use them:

- **claude.ai:** download [`circuit-lab-file.zip`](circuit-lab-file.zip) and [`circuit-lab-part.zip`](circuit-lab-part.zip) and add them
  under **Settings → Capabilities → Skills**.
- **Claude Code:** they are already here in `.claude/skills/`; for other folders, unpack the zips into `~/.claude/skills/`.

## Deploy to GitHub Pages

1. Push this folder to a GitHub repository (the files at the repository root).
2. Repository **Settings → Pages → Build and deployment → Source: Deploy from a branch**,
   pick `main` and `/ (root)`.
3. The site appears at `https://<user>.github.io/<repo>/`.

`.nojekyll` is included so Pages serves the files untouched.

## Project layout

| File | Purpose |
| --- | --- |
| `index.html` | App shell (scripts load in dependency order; they share one global scope) |
| `css/wb.css`, `css/style.css` | Whiteboard's own styles, unchanged; Circuit Lab's additions |
| `js/sim.js` | Netlist extraction (union-find over wires) and the MNA / Newton–Raphson solver |
| `js/components.js` | Every part: terminals, schematic symbol, and its device model (`stamp` / `accept`) |
| `js/files.js` | The `.crctlb` file format and the built-in stickers |
| `js/digital.js` | The digital parts: buses, gates, flip-flops, plexers, arithmetic, memory |
| `js/devices.js` | Relays, motors, displays, sound, controlled sources, timers, simple sensors, and the order parts are listed in |
| `js/route.js` | Routes wires: when parts are dragged, and for the circuits Nova lays out |
| `js/autobuild.js` | Circuits from a list of parts and nets (what Nova builds): read, checked by simulating them, and drawn as a schematic |
| `js/board.js` | Board sizes: paper catalogue, sheets, keeping parts on the sheet |
| `js/editor.js` | Canvas rendering, hit-testing, touch / pen / mouse gestures, export rendering |
| `js/scope.js` | Oscilloscope (the panel at the bottom) |
| `js/instruments.js` | Bench instruments: multimeter, oscilloscope, waveform generator, and their front panels |
| `js/analysis.js` | The analyses besides time domain: DC operating point, AC phasors, DC sweep, AC sweep, and what they show |
| `js/sweep.js` | Parameter sweep and Monte Carlo: the analyses run again and again, tolerances, statistics |
| `js/control.js` | Loop analysis: a circuit as equations of state, its loop cut open, margins, Nyquist, root locus, poles and step response |
| `js/synth.js`, `js/euro.js` | Synthesizer parts and front-panel knobs; the Eurorack modules |
| `js/maths.js` | The maths window: the solver's matrix, equations and triangles, for the next step or for the AC phasors |
| `js/topics.js` | Which categories of parts and examples are shown, and the questions about it |
| `js/signals.js` | Signals: the blocks, their one-way wires, and the converters to and from the circuit |
| `js/plc.js`, `js/plcfn.js`, `js/fbd.js` | The PLC and the machines it runs; its ladder, timers, counters and clock; its function blocks |
| `js/plcedit.js`, `js/fbdedit.js` | The PLC's window: ladder, states and names; the sheet of function blocks |
| `js/mps.js`, `js/steps.js` | The five MPS stations; a planned sequence written as a ladder, or as function blocks (for the examples) |
| `js/pininfo.js` | What each pin of a board, a PLC or a machine can do, shown on hover |
| `js/power.js` | Three-phase power, the solar panel, and the phasor diagram |
| `js/lang.js`, `js/lang-data.js` | The interface's languages: translates what the page shows, by its English text |
| `js/app.js` | Bars, dock, parameters, menus and windows, per-object undo, files, import / export, sharing |
| `js/io.js` | Export writers (raster, BMP, vector SVG and PDF via a recording canvas), picture import, embedded circuits |
| `js/store.js` | Autosave in the browser |
| `js/share.js`, `js/live.js` | Share links; live boards (versioned objects synced between browsers) |
| `js/gallery.js`, `js/sync.js`, `js/p2p.js`, `js/qr.js`, `js/pdf.js`, `js/i18n.js` | From Whiteboard: gallery and stickers, cloud sync, WebRTC rooms, QR codes, reading PDFs (pdf.js, Apache 2.0, in `js/vendor/pdfjs/`), its strings |
| `js/examples.js`, `js/labexamples.js` | Built-in example circuits; those on control, PLCs and power |
| `js/sheets.js` | Hierarchical sheets: the block, its pins, opening and leaving sheets |
| `js/parts.js` | Custom parts: the `.crctlbpart` format (`PART_SPEC`), its formula language, the library |
| `js/partbench.js` | A custom part on a bench of its own: what is on its pins, and its tests |
| `js/partedit.js` | The part editor: form, text, drawing, trying out, making parts with AI |
| `js/mcu.js` | Arduino boards: the processor in the circuit, its pins, time, I²C and serial port |
| `js/pico.js` | The Raspberry Pi Pico: its pins, time and what is on its I²C buses (the emulator: `js/vendor/rp2040/`) |
| `js/esp32.js` | The ESP32: its pins, DACs, serial port and what is on its I²C bus (the emulator: `js/vendor/esp-emu/`) |
| `js/net.js` | What is in the air: the app's Wi-Fi with its router, the way to the internet, web pages, ESP-NOW, Bluetooth LE |
| `js/wifi.js` | The Wi-Fi module for the Arduinos: its AT commands and its small TCP/IP |
| `js/modules.js` | Servo, displays, addressable LEDs, sensors and the Bluetooth module |
| `js/fpga.js` | The FPGA board: a design from Yosys made into a function that runs it, its pins and time |
| `js/fabric.js` | The FPGA's logic as a schematic: its pin parts, the Verilog made from it, what is on its wires |
| `js/blocks.js` | The boards' blocks (Blockly): what they are and the sketch they make |
| `js/pyblocks.js` | The Pico's and the ESP32's blocks: the MicroPython program they make |
| `js/code.js` | The code window: files, the compilers, the serial monitor, the FPGA's pins |
| `docs/` | Datasheets of the simulated components, and where every Arduino library comes from ([list](docs/README.md)) |
| `js/vendor/` | Third-party code: pdf.js, avr8js, Arduino's compiler, Yosys, Blockly, rp2040js, esp-emu and MicroPython, each with its licence |
| `js/example-programs.js` | The Arduino and FPGA examples' programs, compiled beforehand |
| `js/spice.js` | SPICE: reading `.model` lines into parts, the parts known by name, and the netlist export |
| `js/kicad.js` | The KiCad schematic export (one file, or a .zip with hierarchical sheets) |
| `js/import.js` | Whole circuits from SPICE, LTspice and KiCad: read, drawn, and checked against the file's connections |
| `js/ai.js`, `js/picker.js` | From Whiteboard: AI with your own key (Settings → AI); the colour picker |
| `js/richtext.js` | Nova's text: Markdown, and maths in LaTeX (typeset as in Whiteboard) |
| `js/nova.js` | Nova: the AI side panel, its chats, what it sees of the circuit and the changes it makes |
| `build.py`, `sw.js` | The build (single file, website, skill zip); offline support for the website |
| `icons/`, `manifest.webmanifest` | The app's icon and install manifest |

### Adding a part

Add a `def('mytype', { … })` entry in `js/components.js` with `terms` (grid-unit terminal positions),
`box`, `props`, `draw(g, c, el, S)` and the model hooks: `stamp(el, S)` writes into the MNA matrix
(`S.G`, `S.Isrc`, `S.VS`, `S.NL`, …) and `accept(el, S)` records terminal currents in `el.ti` after each step.
It shows up in the palette automatically. (Or, without code: write a `.crctlbpart` file, see `js/parts.js`.)

## About

Made by Nemes Dániel. The app is open source under the [MIT License](LICENSE). The third-party code it contains (pdf.js, avr8js, Yosys, Blockly, rp2040js, MicroPython, and Arduino's compiler, a separate program under the GPL) is credited in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Issues and suggestions are welcome on GitHub.

To pass the app on, press **Invite others** at the bottom of **Settings**: a big QR code to the app, to scan with another phone's camera, and the link to copy.
