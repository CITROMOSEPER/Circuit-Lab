# Circuit Lab

## Version stamp (bump it with every release)

The version is shown at the bottom of the Settings window, in `index.html`:

```html
<p id="app-version">version: 2026.12.19.01.</p>
```

Keep the text exactly in that shape: `version: YYYY.MM.DD.NN.` (lowercase "version:", one space, trailing dot).
- `YYYY.MM.DD` is the date of the release.
- `NN` is that day's release count, two digits, starting at `01`.

How to bump it, every time changes are pushed to GitHub (each push to `main` is a release, since GitHub Pages deploys it):
- If the current stamp's date is today, add 1 to `NN` (`2026.12.19.01` → `2026.12.19.02`).
- If it is an earlier date, use today's date and `01` (`2026.12.19.03` → `2026.12.20.01`).

Bump it in the same commit as the changes. With it, raise the number in `sw.js`'s `CACHE` (`circuitlab-vN`),
so installed copies take the new version, and run `python build.py` so `dist/` and the skills' zips
match the release. A new script file also goes into `sw.js`'s `CORE` list. The line above it reads "Nemes Dániel © 2026-now", literally. Don't change it.

## One look with Whiteboard

Circuit Lab is a sibling of the Whiteboard app and must look and behave like it.
- `css/wb.css` is Whiteboard's own `styles.css` (minus the parts Circuit Lab doesn't use). Refresh it from
  Whiteboard instead of editing it; Circuit Lab's own styles go in `css/style.css`, using the same tokens and
  squircle corners (`calc(Npx * var(--sq))` with `corner-shape: squircle` on rectangles, never on pills).
- `js/gallery.js`, `js/sync.js`, `js/p2p.js`, `js/qr.js` and `js/pdf.js` are ported from Whiteboard with as few
  changes as possible. Their strings are in `js/i18n.js`, in Whiteboard's words.
- New windows, menus and controls reuse Whiteboard's markup and classes (`.sheet`, `.group`, `.row`, `.seg`,
  `.switch`, `.pill-btn`, `.menu`/`.mi`, `.ibtn`).

## Languages

The interface is written in English; `js/lang.js` translates what the page shows, by the English text, using
`js/lang-data.js` (`keys`: the English texts; one array per language, in the same order). A new or changed
interface string gets its translations in all thirteen languages there, in the same words Whiteboard uses for
the same things. Texts with something in them are written with `{0}`, `{1}`… as the code builds them.

## Files

Circuits are `.crctlb` files: readable JSON (see `js/files.js`). A circuit carries the custom parts it uses
(`parts`, their files' text) and its hierarchical sheets (inside each block's `sheet`).

Custom parts are `.crctlbpart` files: Markdown, described by `PART_SPEC` in `js/parts.js`. When the format
changes, change `PART_SPEC` and `.claude/skills/circuit-lab-part/SKILL.md` together. `js/partbench.js` tries a part out (its
tests, and the editor's bench), `js/partedit.js` is the part editor. Nothing in a part file may ever run as code. What an
older file does must not change; a part made of other custom parts carries them in its own file (`carryParts`).

The skill `.claude/skills/circuit-lab-file` makes whole files with the app itself (`scripts/engine.js` runs inside it and calls its functions). After
changing parts, their values, the blocks or the examples, run `python .claude/skills/circuit-lab-file/scripts/make.py --refs`, which writes its
reference lists again (parts, blocks, examples, PLC programs); after changing an analysis, try the recipe's `analyses` (`analyse` in `engine.js` uses the app's windows); after changing the format, programs or sheets, look at its `SKILL.md` and `references/format.md` too. `build.py` zips it with the app in it.

## Datasheets

`docs/README.md` lists the datasheet of every real component and the source of every library. A new real component or library gets its
line there, and its PDF in `docs/datasheets/`, which git leaves out: the PDFs may not be published.

## Arduino

- `js/vendor/avr8js/avr8js.js` is avr8js with changes for speed, marked "Circuit Lab" in it. They must not change what a
  program does: every pin edge falls on the same clock cycle as in the original.
- `js/vendor/avr-gcc/` is the compiler (GPL-3.0, see its README.md). When any of its files change, raise the number in
  `sw.js`'s `COMPILER`, or installed copies keep the old ones.
- The Mega is the same part with another chip (`CHIPS` in `js/mcu.js`), and has its own core and libraries for the compiler
  (`sysroot-mega.bin.gz`, `libs/*.mega.bin.gz`): a library that is added or changed needs both.
- A serial line between parts is carried byte by byte (`Wires` in `js/mcu.js`), also where a sketch makes it itself with SoftwareSerial (`softEdge`,
  `softIn`). The library `WiFiEspAT` is Circuit Lab's own (`WiFiEspAT.h`), and speaks to the Wi-Fi module of `js/wifi.js`: its commands are those of
  Espressif's AT firmware 1.7, so sketches run on real ones too. When the header changes, pack it again (as `LiquidCrystal_I2C.h`: README there).
- An Arduino example keeps its compiled program in `js/example-programs.js`, with its sketch's key (`sketchKey`). When the
  sketch in `js/examples.js` changes, compile it again and replace its entry.

## Raspberry Pi Pico

- `js/vendor/rp2040/` is the emulator and MicroPython (see its README.md). When any of its files change, raise the number in `sw.js`'s
  `PICO`. The chip's boot ROM may not be added: its licence doesn't allow it, `circuitlab.js` does its work.
- `circuitlab.js`'s fast processor loop must do exactly what rp2040js's own does. After a change there, run both side by side and
  compare registers and memory.
- `js/pyblocks.js` writes MicroPython from the blocks of `js/blocks.js` (`Blocks.py`: whose blocks are shown). A new block goes into both,
  and does the same on both boards. After a change, run a program that prints known answers on the simulated Pico.
- A Pico's program is its files themselves (`prog`), so its examples need nothing in `js/example-programs.js`.

## ESP32

- `js/vendor/esp-emu/` is Espressif's emulator and MicroPython (see its README.md). When any of its files change, raise the number in
  `sw.js`'s `ESP`.
- `js/esp32.js` reads and drives the pins, and reads the DACs from the chip's registers. The emulator is a black box: what it doesn't do
  (ESP-NOW, Bluetooth, TLS) is done by the modules in `ESP_PY`, which talk to the app over a side door in the RTC memory.
- `js/net.js`: a simulated board may reach the internet only after the user allowed it for this circuit (`Lan.ask`), never the user's own
  network (private addresses are refused), and without cookies or referrer. A board's web page is shown in a sandboxed frame. Keep it so.

## Import from other programs

- `js/import.js` reads SPICE, LTspice and KiCad files. The connections must always be the file's: `build` compares them and falls back to
  net labels. After a change, compare with KiCad's own netlists (`kicad-cli sch export netlist`) and LTspice's (`LTspice -netlist`).
- What Circuit Lab has nothing like is left out and listed, with the reason; what is only taken roughly is a note.
- `js/kicad.js` writes each part's type and values into a hidden `CircuitLab` property, so a circuit exported from here comes back the same.
- Examples to try it on: `.env/import examples/` (not in git).

## FPGA

- `js/vendor/yosys/` is the Verilog compiler (see its README.md). When any of its files change, raise the number in `sw.js`'s
  `SYNTH`.
- `js/fpga.js` writes a function from the compiled design. A file holds only data, which `makeLogic` checks: nothing from a
  file may get into the function's text as it is. After a change there, compare it with a real simulator on random designs.
- FPGA examples keep their compiled designs in `js/example-programs.js` too, in the same way as the Arduino ones.

## Signals and control

- A signal wire (`js/signals.js`) is a node like any other whose "voltage" is its number; every output sets it by a row of its own, so loops
  without a delay are solved exactly. `checkSignals` keeps signals and voltages apart. A new block needs `stamp`, `now` or `tf`, and for the
  frequency analyses `acAt` when it isn't R + jωL.
- `js/control.js` works from the same matrices. After a change, compare the margins and poles with textbook loops.

## PLC

- A program is data only (`plcProgram` reads it, only known things of the right kind and size): expressions are read by `plcExpr`, never run
  as code. What an older program does must not change. Its form is described at the top of `js/plc.js`, `js/plcfn.js` (the ladder) and `js/fbd.js` (the blocks), in `js/nova.js` (Nova writes programs) and in the
  skill's `SKILL.md`: change them together. Both languages follow Zelio Soft 2 (its guide is in `docs/datasheets/`).
- The ladder is a sheet of lines. Rungs, as programs had before and as they are still written by hand, are turned into one when they are read (`ldFromRungs`), and must do exactly the same: after a change there, or in
  `plcTimer`, run random rungs on the last release's engine (`git show`, or `dist/` in a frame) and on this one, and compare every bit, timer and counter after each scan.
- The MPS examples, and some of the others, have one plan each (a chart of states with rungs beside it, `js/labexamples.js`), which `js/steps.js` writes as a ladder (`asLadder`), as blocks (`asBlocks`), and as the chart with blocks beside it (`asChart`). After a change to a plan or to
  `js/steps.js`, run both and compare what the machines did.
- A new function block is one entry in `js/fbd.js`: its pins, settings and `run`. Its description is translated; its name and pins are not. What it keeps goes into its state `s`, by the block's id.
- How many pins a PLC has, and which outputs are relays, is in its values: `plcPins(c)` says what is where.
- Machines are made with `machine()`: their signals are 24 V, or 5 or 3.3 V for a microcontroller. Their pins depend on their values (`io`); what they carry goes from OUT to
  another one's IN: water as a voltage (0.1 V for each L/s), boxes handed over directly, with a pulse to be seen. None may get lost.
- A box is one number k (`js/plc.js`: `colourOf`, `isDown`, `isDrilled`; its pulse is `boxLevel`), carried by the conveyor and by the MPS stations of `js/mps.js` alike. Plain ones keep the pulses they always had (0.6, 0.8, 1). A
  station’s mistakes go through `fault`, parts that fall through `lose`: none may vanish otherwise. After a change, run “The whole MPS line” for a few minutes: every part has to be in the order it was dispensed, and nothing at fault.
- Examples are listed in the order of `EXAMPLE_ORDER` (`js/labexamples.js`), as the parts are: a new one gets its place there.

## The solver, and what it may leave out

- Speed must not cost accuracy: what is reused is reused only where it is the same to the last bit. `junctionOf` (diodes, LEDs, `js/components.js`) keeps the last look in `el.mem`, which `setNetlist` forgets; the same for transistors made amplifiers 4 to 8 % slower. SPICE's
  bypass (reuse when “nearly the same”) is not wanted. After a change, run all the examples on the last release's engine and on this one: every voltage has to be the same bits.
- A bus has up to 64 bits (`BUS_MAX`, `js/digital.js`). On one of 32 or fewer the parts work with numbers, as always; beyond, with BigInts (`D.v` gives one), and the two never mix. What a part keeps in the file is a number, or text when that isn't exact
  (`keepWhole`; read it with `wholeOf`, and mark such a value `whole`). Custom parts are exact only if they have a pin of more than 32 bits (`exact` in `js/parts.js`). After a change, compare with BigInt arithmetic on random inputs at 32, 33, 53, 54 and 64 bits,
  and the Verilog of `js/fabric.js` with the board. A memory with more than 16 address bits keeps only the pages that were written (`BigMem`).
- `SparseLU` keeps 6 elimination orders. No example needs more than 4, so more of them bring nothing (measured).
- An op-amp's rails are `RP` and `RN`, set by `rails()` before `f` or `after` is called: its values, or with `supply` what is on its pins V+ and V−. Then its output's current comes from those pins (`feed`): its currents have to add up to
  zero, and with supply pins on ideal rails it has to do what one without does.
- The adaptive step doesn't watch an op-amp's output over the last 1 % before a rail (`WATCH.opamp` in `js/sim.js`): watched there, one resting on a 0 V rail held the step at its smallest and stayed 69 mV off.
- The digital and the analog joystick share their knob (`Stick` in `js/digital.js`).
- X–Y on the oscilloscope at the bottom keeps points of its own (`keepXY`): each is one moment, while a trace's `data` are the lowest and highest of a while.

## Values and pins that came later

- A value added to a part that existed says in `old` what a part saved before it has (`savedProps`, `upgradeComp`): old files keep their pins and what they do. `rev` is such a one: the Mega's double row, and the machines, whose pins lie where
  what they do is drawn since rev 2 (an older one has the pins and the drawing it had, until it is renewed).
- A value that changes a part's pins has `pins: true`: it is set through `reshapePart` (`js/route.js`), which keeps every wire at the pin of the same name (`pinKey`).
- What a pin can do is shown on hover: `pinInfo` in `js/pininfo.js`, from the datasheets. A new board gets its own.

## Three-phase power

- Parts of `js/power.js` are sets of coupled branches (`windings`). After a change, check ratios and angles of the transformer groups, the motor at
  its nameplate and the generator's droop against theory. In a row, their lines lie at y = −3, −1 and 1, and the neutral at 3.
- A source with phasors of its own has `phasors`, `freq` and `inject`; a part with three phases says in `three` what the phasor diagram can show.

## Regulators and converters

- The 78xx and 79xx (`regulator` in `js/devices.js`) work out their output voltage from their current, never the other way round, or Newton leaps. After a change, check them
  unloaded, at 1 A, short-circuited, with too low an input, and in “Linear ±5 V supply”.
- The buck, boost and buck-boost examples share their input, output and controller (`converterInput`, `converterOutput`, `converterControl` in `js/examples.js`). After a change, turn the knob over its whole range: the output has to
  stay within 3 %, with nothing overloaded. Without the snubber and the capacitor over the current sensor the solver gets stuck in tiny steps; so it does with an op-amp with a
  gain-bandwidth as the comparator, once the output overshoots. Try them from the start too, not only while they run.
- “Wall adapter” sets its logic levels itself (12 V, threshold 1 V: the sense resistor's voltage ends each pulse). It has to give 5 V from both mains.

## Blocks and schematics

- How a board is programmed is chosen once (`modeOf` in `js/code.js`): the text made from blocks or a schematic is read-only
  until it is converted (`codeToText`), and there is no way back from text.
- `js/fabric.js` writes Verilog for each logic part. It must do what the part does on the board (`eval` in `js/digital.js`): when
  either changes, change the other, and compare them on random inputs. A new logic part goes into `FABRIC_BUILT` too.
- `js/vendor/blockly/` is unchanged Blockly (see its README.md). When it is replaced, raise the number in `sw.js`'s `BLOCKLY`.
  The blocks' texts are translated in `js/lang-data.js`; Blockly's own come with it (`msg/`).
- The examples in blocks keep their blocks and code in `js/example-programs.js` (third and fourth; a Pico's drivers fifth).
- An example with `analysis` (`js/examples.js`, “Simulation types”) opens in that analysis. A new kind of analysis gets one too.
- An example with `sound` fetches its music from `js/media/` when it is opened (`exampleSound` in `js/app.js`), as it is too big to be in the app. “Music through effects” and “Analog synthesizer” have to keep up with real time:
  after a change to the solver or the logic (`SparseLU`, `newton`, `js/digital.js`), run all the examples on the last release's engine and on this one and compare every voltage, and time that one in a real
  browser (not in the app's own pane, which is many times slower). `right` of a part says whether a pass of the solver was good enough.
- Several fingers can press parts at once (`pokes` in `js/editor.js`): `grabs` says where, `interact` gets which finger (`o.id`) and whether Shift is held; `shifts` keeps Shift for the part, `shy` says where a press
  doesn't select it.
- The parts of `js/synth.js` are sources whose controls count from the next step on, so that they need no second pass of the solver. `SAME` in `js/sim.js` lists parts whose stamp is kept from step to
  step: when one's value is changed without `setNetlist`, set the simulator's `base` to null.
- A part may work in another way with some of its values: `as(c)` gives the definition that takes its place in the simulation (the oscillator with digital control, `VCO_DIG`). Its pins stay where they are. Its sync has to stay exact within a step: after a change, two synced
  oscillators' phases must differ by the same time at every step (2.5 steps), at any two frequencies.
- A Eurorack module is one entry in `js/euro.js` (jacks, controls in rows, `run`). It reads its jacks at the end of a step and answers in the next, and its matrix never changes: keep it so, or a rack no longer keeps up with
  real time. After a change check the numbers: the VCO's pitch, the filter 12 dB down at its cut-off, the delay's time, the reverb's decay, and notes and gates of the sequencers on one clock. What is on a panel is not translated.
- The rolls without an end are `SeqPanel` (the keyboard, `eu_notes`) and `BeatPanel` (`eu_beats`) in `js/synth.js`; the part's `roll` says what is on them. Sequencers of different lengths have to stay together: START goes out only at the first step after a start.

## The maths window

- `js/maths.js` shows the solver's matrix, equations and triangles. It works the next step out once more (`mathsOf`) and puts everything back: a run with the window open must give exactly the same voltages as one without.
  While the AC phasors are shown, it shows theirs (`mathsOfPhasors`, from what `Analysis.board` leaves in `maths`), written as `phasorForm` says. After a change, A·x − b and L·U − A (its rows and columns in the order `pr`, `pc`) have to be zero. What is tapped (`pick`: an equation, an unknown) lights up on the board (`lit`), also inside sheets.

## What is shown

- `TOPICS` in `js/topics.js` says which categories of parts and groups of examples belong together, to be hidden in the settings. A new category or group gets its topic there. Hidden parts are only left out of the dock, Find a part and
  the examples (how these are arranged, `ARRANGED` there, is a setting for each): circuits with them open and run, and the parts browser, the part editor, Nova and the skill know them all.
