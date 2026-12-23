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
reference lists again; after changing the format, programs or sheets, look at its `SKILL.md` and `references/format.md` too. `build.py` zips it with the app in it.

## Datasheets

`docs/README.md` lists the datasheet of every real component and the source of every library. A new real component or library gets its
line there, and its PDF in `docs/datasheets/`, which git leaves out: the PDFs may not be published.

## Arduino

- `js/vendor/avr8js/avr8js.js` is avr8js with changes for speed, marked "Circuit Lab" in it. They must not change what a
  program does: every pin edge falls on the same clock cycle as in the original.
- `js/vendor/avr-gcc/` is the compiler (GPL-3.0, see its README.md). When any of its files change, raise the number in
  `sw.js`'s `COMPILER`, or installed copies keep the old ones.
- An Arduino example keeps its compiled program in `js/example-programs.js`, with its sketch's key (`sketchKey`). When the
  sketch in `js/examples.js` changes, compile it again and replace its entry.

## FPGA

- `js/vendor/yosys/` is the Verilog compiler (see its README.md). When any of its files change, raise the number in `sw.js`'s
  `SYNTH`.
- `js/fpga.js` writes a function from the compiled design. A file holds only data, which `makeLogic` checks: nothing from a
  file may get into the function's text as it is. After a change there, compare it with a real simulator on random designs.
- FPGA examples keep their compiled designs in `js/example-programs.js` too, in the same way as the Arduino ones.

## Blocks and schematics

- How a board is programmed is chosen once (`modeOf` in `js/code.js`): the text made from blocks or a schematic is read-only
  until it is converted (`codeToText`), and there is no way back from text.
- `js/fabric.js` writes Verilog for each logic part. It must do what the part does on the board (`eval` in `js/digital.js`): when
  either changes, change the other, and compare them on random inputs. A new logic part goes into `FABRIC_BUILT` too.
- `js/vendor/blockly/` is unchanged Blockly (see its README.md). When it is replaced, raise the number in `sw.js`'s `BLOCKLY`.
  The blocks' texts are translated in `js/lang-data.js`; Blockly's own come with it (`msg/`).
- The examples in blocks keep their blocks and code in `js/example-programs.js` (third and fourth).
