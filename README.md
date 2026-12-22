# Circuit Lab

An interactive analog + digital circuit simulator that runs entirely in the browser.
No build step, no dependencies — plain scripts, so it opens straight from disk and can be served as-is by GitHub Pages.

## Features

- **Real simulation, not animation** — modified nodal analysis with Newton–Raphson for non-linear parts and
  trapezoidal (or backward-Euler) transient integration. The step adapts: smaller wherever the error of a step
  would show, and exactly on a generator's edges.
- **Real limits**: op-amps with a gain-bandwidth and a slew rate; bipolar transistors by SPICE's Gummel–Poon
  equations (Early effect, high-level injection, junction capacitances, transit time); MOSFETs, JFETs and diodes
  with their capacitances. So a Bode plot falls off where the real circuit's does.
- **SPICE and KiCad**: read any diode, transistor, MOSFET or JFET `.model` line (pasted, or from a `.lib` file), or
  pick a common part by name; export the circuit as a SPICE netlist (LTspice, ngspice) or a KiCad schematic.
- **Parts**: resistor, potentiometer, capacitor, inductor, transformer, lamp · DC / function generator
  (sine, square, triangle, sawtooth, pulse) / current source / AC current source / voltage rail · switch, push button, changeover
  switch · diode, Zener, LED, NPN/PNP, N/P-MOSFET, N/P-JFET, op-amp · 555 timer, delay timer (on, off or on-off delay) ·
  NOT/AND/NAND/OR/NOR/XOR/XNOR, D flip-flop, clock, logic input/output · voltmeter, ammeter · net labels (KiCad's
  shapes), text notes. Resistors and logic gates in US/ANSI or IEC symbols (Settings).
- **Bench instruments**, each a part to wire up with a front panel of its own (double-tap it):
  a **multimeter** (DC/AC/AC+DC volts, DC/AC amps, ohms, continuity, diode, frequency, duty; auto range,
  4½–6½ digits, hold, relative, min/max/avg, dBV/dBm), a four-channel **oscilloscope** (external trigger,
  edge trigger with auto/normal/single and holdoff, Y–T/X–Y/roll, averaging, persistence, autoset,
  measurements, cursors, A±B, A×B and FFT) and a two-channel **waveform generator** (sine, square,
  triangle, ramp, pulse, noise, PRBS, DC and arbitrary formulas; AM/FM/PM/PWM, sweep, burst, 50 Ω or ideal
  output, sync out). The scope and the generator are earthed, as on a bench; the meter floats.
- **Your own parts**: any part (an IC, a sensor…) described in one readable Markdown file, a `.crctlbpart`:
  its parameters, pins, drawing and behaviour (logic, equations, or a netlist of built-in parts), all
  simulated. **More…** at the end of the dock opens the parts browser: every built-in part (copy one to change
  it), your own parts (kept and synced like the stickers), new parts and imports. The part editor shows the
  part as you type, and **Make with AI…** writes the file from a datasheet with your own AI key. For Claude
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
- **Analyses** (the play button's menu): time domain, DC operating point and AC phasors (voltages, currents and
  their arrows on the circuit itself, and for phasors each part's complex impedance), DC sweep and AC sweep (Bode plot, small-signal around the operating
  point), plotting the oscilloscope's probes, which can be wires too.
- **Wires that follow**: dragged parts keep their wires at right angles, routed clear of other nets. A box drawn
  left to right selects what is wholly inside it, right to left whatever it touches (as in KiCad).
- **Logic levels** per circuit (high level and threshold); an error when two outputs fight over a wire.
- **Shake it**: shaking the phone or the board gives the circuit a second of noise (to start a ring oscillator).
- **14 languages**, Whiteboard's: Arabic (right to left), Chinese, English, French, German, Hindi, Hungarian,
  Italian, Japanese, Portuguese, Russian, Spanish, Turkish and Ukrainian (Settings → Language).
- **Visualisation**: voltage-colored wires, animated current flow, glowing LEDs and lamps, hover probes,
  live readouts (V, I, P, transistor operating region), and an oscilloscope with multiple traces.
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
- **Examples**: 33 circuits, from an LED and a switch to a boost converter and a Wien bridge.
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
  browser to browser over WebRTC (with a QR code to join from a phone). Undo only undoes your own steps.
  As in Whiteboard: the Live badge by the name lists who is here (tap your own name to set it), what
  someone is dragging is theirs until they let go (framed in their colour), and only laser pointers show.
- Light/dark themes, responsive down to phones, honours reduced-motion / reduced-transparency / increased-contrast.

## Run locally

Just double-click `index.html` — it uses plain `<script>` files (not ES modules), so it works straight from disk
(reading PDFs, live sessions and cloud sync need it served over http(s)).
You can also serve it: `python serve.py` and open <http://localhost:8765>. (It is `python -m http.server`
that tells the browser not to reuse old copies of the files, so a change never runs half old, half new.)

## Build

`python build.py` makes `dist/Circuit Lab.html` (one self-contained file that works offline, with
`Circuit Lab.bat` to open it in an app window), `dist/web/` (the app as a small installable website with
offline support, `sw.js`) and `circuit-lab-part.zip` (the skill below).

## The part-making skill for Claude

[`circuit-lab-part`](.claude/skills/circuit-lab-part/) is a skill that turns a component's datasheet into a
Circuit Lab part file.

- **claude.ai:** download [`circuit-lab-part.zip`](circuit-lab-part.zip) and add it under
  **Settings → Capabilities → Skills**.
- **Claude Code:** it is already here in `.claude/skills/`; elsewhere, copy the folder into `~/.claude/skills/`.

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
| `js/route.js` | Routes wires: when parts are dragged, and for the circuits Nova lays out |
| `js/autobuild.js` | Circuits from a list of parts and nets (what Nova builds): read, checked by simulating them, and drawn as a schematic |
| `js/board.js` | Board sizes: paper catalogue, sheets, keeping parts on the sheet |
| `js/editor.js` | Canvas rendering, hit-testing, touch / pen / mouse gestures, export rendering |
| `js/scope.js` | Oscilloscope (the panel at the bottom) |
| `js/instruments.js` | Bench instruments: multimeter, oscilloscope, waveform generator, and their front panels |
| `js/analysis.js` | The analyses besides time domain: DC operating point, AC phasors, DC sweep, AC sweep, and what they show |
| `js/lang.js`, `js/lang-data.js` | The interface's languages: translates what the page shows, by its English text |
| `js/app.js` | Bars, dock, parameters, menus and windows, per-object undo, files, import / export, sharing |
| `js/io.js` | Export writers (raster, BMP, vector SVG and PDF via a recording canvas), picture import, embedded circuits |
| `js/store.js` | Autosave in the browser |
| `js/share.js`, `js/live.js` | Share links; live boards (versioned objects synced between browsers) |
| `js/gallery.js`, `js/sync.js`, `js/p2p.js`, `js/qr.js`, `js/pdf.js`, `js/i18n.js` | From Whiteboard: gallery and stickers, cloud sync, WebRTC rooms, QR codes, reading PDFs (pdf.js, Apache 2.0, in `js/vendor/pdfjs/`), its strings |
| `js/examples.js` | Built-in example circuits |
| `js/sheets.js` | Hierarchical sheets: the block, its pins, opening and leaving sheets |
| `js/parts.js` | Custom parts: the `.crctlbpart` format (`PART_SPEC`), its formula language, the part editor, making parts with AI |
| `js/spice.js` | SPICE: reading `.model` lines into parts, the parts known by name, and the netlist export |
| `js/kicad.js` | The KiCad schematic export (one file, or a .zip with hierarchical sheets) |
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

Made by Nemes Dániel. The app is open source under the [MIT License](LICENSE). The one piece of third-party code it contains, pdf.js (for reading PDFs), is credited in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Issues and suggestions are welcome on GitHub.

To pass the app on, press **Invite others** at the bottom of **Settings**: a big QR code to the app, to scan with another phone's camera, and the link to copy.
