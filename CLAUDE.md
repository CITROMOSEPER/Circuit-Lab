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
so installed copies take the new version, and run `python build.py` so `dist/` and `circuit-lab-part.zip`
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
changes, change `PART_SPEC` and `.claude/skills/circuit-lab-part/SKILL.md` together.
