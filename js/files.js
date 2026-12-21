'use strict';
// The circuit file format (.crctlb: readable JSON), in the shape the gallery and cloud sync expect
// (WB.parse / WB.serialize, as in Whiteboard), and the built-in stickers.
//
//   { "v": 3, "app": "circuitlab", "title": "…", "board": {…}, "components": […], "wires": […],
//     "pictures": […], "settings": {…}, "scope": {…}, "images": { key: dataURL } }

(function () {
  const WB = (window.WB = window.WB || {});
  WB.FORMAT = 3;
  WB.EXT = '.crctlb';

  WB.parse = function (text) {
    let d;
    try { d = typeof text === 'string' ? JSON.parse(text) : text; } catch { throw new Error('That file isn’t a circuit this app can read'); }
    if (!d || !Array.isArray(d.components)) throw new Error('That file isn’t a circuit this app can read');
    if (d.v > WB.FORMAT) throw new Error('eNewer');
    if (typeof d.title !== 'string' || !d.title.trim()) d.title = 'Untitled';
    d.wires ||= []; d.pictures ||= [];
    if (typeof upgradeComp === 'function') d.components.forEach(upgradeComp);     // (parts that became others: js/devices.js)
    return d;
  };
  WB.serialize = (d) => JSON.stringify({ ...d, v: WB.FORMAT, app: 'circuitlab' }, null, 1);

  /* Built-in stickers: common pieces of circuits, under their headings. */
  const R = (id, x, y, rot, props) => ({ id, type: 'resistor', x, y, rot, flip: false, props: { ...defaultProps('resistor'), ...props } });
  const C = (id, type, x, y, rot = 0, props = {}) => ({ id, type, x, y, rot, flip: false, props: { ...defaultProps(type), ...props } });
  const W = (id, x1, y1, x2, y2) => ({ id, x1, y1, x2, y2 });
  const sticker = (title, components, wires) => () => WB.serialize({ title, components, wires: wires || [] });
  const TREE = [
    ['bBasics', [
      ['divider', 'Voltage divider', sticker('Voltage divider', [R('a', 0, 2, 1, { r: 10000 }), R('b', 0, 6, 1, { r: 10000 })], [W('w', 0, 4, 3, 4)])],
      ['led', 'LED with resistor', sticker('LED with resistor', [R('a', 2, 1, 0, { r: 330 }), C('b', 'led', 8, 1)], [W('w', 4, 1, 6, 1)])],
      ['rc', 'RC low-pass', sticker('RC low-pass', [R('a', 2, 1, 0, { r: 1000 }), C('b', 'capacitor', 6, 3, 1), C('c', 'ground', 6, 5)], [W('w1', 4, 1, 6, 1), W('w2', 6, 1, 9, 1)])],
    ]],
    ['bPower', [
      ['battery', 'Battery with ground', sticker('Battery with ground', [C('a', 'dc', 0, 2), C('b', 'ground', 0, 4)])],
      ['halfwave', 'Diode and smoothing capacitor', sticker('Diode and smoothing capacitor', [C('a', 'diode', 2, 0), C('b', 'capacitor', 4, 2, 1), C('c', 'ground', 4, 4)])],
    ]],
  ];
  WB.builtins = {
    inkFor: () => '',
    tree: () => TREE.map(([key, items]) => ({ key, items: items.map(([k, label, make]) => ({ key: k, label, make })) })),
  };
})();
