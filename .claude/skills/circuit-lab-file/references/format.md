# The file itself (.crctlb), for when make.py can't be used

JSON. make.py needs a Chrome, Edge or Chromium browser; without one, a file can be written by hand like this. Say to the user that it hasn't been
tried out. Parts placed by hand are best joined by net labels: a `netlabel` with the same `name` at each pin of a net, and a `ground` at each pin
on ground, both exactly on the pin. Then no wires are needed, and nothing can be joined by accident as long as no two pins meet.

```json
{ "v": 3, "app": "circuitlab", "title": "LED", "board": { "kind": "infinite" },
  "components": [
    { "id": "c1", "type": "dc", "name": "V1", "x": 0, "y": 0, "rot": 0, "props": { "v": 9 } },
    { "id": "c2", "type": "resistor", "name": "R1", "x": 8, "y": -2, "rot": 0, "props": { "r": 470 } },
    { "id": "c3", "type": "led", "name": "D1", "x": 16, "y": -2, "rot": 0, "props": { "color": "red" } },
    { "id": "g1", "type": "ground", "x": 0, "y": 2, "rot": 0, "props": {} },
    { "id": "g2", "type": "ground", "x": 18, "y": -2, "rot": 0, "props": {} } ],
  "wires": [ { "id": "w1", "x1": 0, "y1": -2, "x2": 6, "y2": -2 }, { "id": "w2", "x1": 10, "y1": -2, "x2": 14, "y2": -2 } ],
  "pictures": [ { "id": "p1", "x": 24, "y": -8, "w": 20, "h": 15, "img": "photo" } ],
  "images": { "photo": "data:image/jpeg;base64,…" },
  "settings": { "dt": 1e-5, "speed": 20, "rate": 0.012 },
  "scope": { "timeDiv": 0.002, "traces": [ { "id": "c3", "kind": "i" } ] } }
```

- **Coordinates**: grid steps, whole numbers for parts and wires, y downwards. A part's pins are in parts.md, from its middle (`x`, `y`). `rot` is 0 to 3
  quarter turns clockwise: a pin at (a, b) is at (−b, a) after one, (−a, −b) after two, (b, −a) after three. `"flip": true` mirrors first (a → −a).
- **Wires** are straight pieces, across or down. They join where an end is on a pin, on an end, or on another wire.
- **`props`**: the values in parts.md, as plain numbers (4700, not "4.7k"). What is left out has its default.
- **Net label**: `{ "type": "netlabel", "x", "y", "rot", "props": { "name": "OUT", "shape": "passive" } }`, its wire end at (x, y).
- **Text**: `{ "type": "text", "props": { "text": "…", "size": 1 } }`.
- **Arduino**: `props.files`: `[{ "name": "main.ino", "text": "…" }]`. Without `prog` (the compiled program) it runs once the user presses Upload.
  With `dt` 1e-4, `speed` 167 and `rate` 1 it runs in real time. **FPGA** in Verilog: the same, with `.v` and `.pcf` files.
  **Raspberry Pi Pico** and **ESP32**: `main.py` and others; `prog` is the same files as JSON text, `[["main.py", "…"], …]`.
- **Modules and keyboards**: patterns are texts: `props.t1` to `t4` of `eu_trig` (`"1000100010001000"`), `on` of `eu_seq`, `t1` to `t8` of `eu_beats`, `song` of a `keyboard` or `eu_notes` (`"C4 _ E4 ."`). `settings.fixed: true` keeps the time step as it is.
- **PLC**: `props.prog` is its program as JSON text: `{"tags": {…}, "ld": {"lines": […], "fn": {…}}, "fbd": {"b": […], "l": […]}, "steps": […], "trans": […]}`, as under `ladder` in SKILL.md (`rungs` in place of `ld` is read too).
- **Sheet**: type `subsheet`, `props.title`, and `sheet`: `{ "w": 8, "h": 6, "pins": [{ "id": "p1", "name": "IN", "kind": "input", "side": "l", "pos": 2 }],
  "board": { "kind": "infinite" }, "components": […], "wires": […], "pictures": [] }`. Its pins are one step outside the block (whose corner is x, y): on the left at (−1, pos), on
  the right at (w + 1, pos). Inside, each has a part `{ "type": "sheetpin", "props": { "pin": "p1", "name": "IN", "kind": "input" } }`, joined at its x, y.
- **Custom parts**: `"parts": { "x:<id>": "<the .crctlbpart file's text>" }`, used as type `x:<id>`.
