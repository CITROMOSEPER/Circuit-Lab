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

  /* Built-in stickers: common pieces of circuits, under their headings. Each part is
     [type, x, y, rotation, values]; each wire the points it goes through ("0,0 4,0 4,2"), with a point
     wherever something joins it. */
  const sticker = (title, parts, wires = []) => () => WB.serialize({
    title,
    components: parts.map(([type, x, y, rot = 0, props = {}], i) => ({ id: 'p' + i, type, x, y, rot, flip: false, props: { ...defaultProps(type), ...props } })),
    wires: wires.flatMap((w, i) => {
      const q = w.split(' ').map((t) => t.split(',').map(Number));
      return q.slice(1).map((e, k) => ({ id: `w${i}_${k}`, x1: q[k][0], y1: q[k][1], x2: e[0], y2: e[1] }));
    }),
  });
  const r = (x, y, rot, v) => ['resistor', x, y, rot, { r: v }], c = (x, y, rot, v) => ['capacitor', x, y, rot, { c: v }], l = (x, y, rot, v) => ['inductor', x, y, rot, { l: v }];
  const gnd = (x, y) => ['ground', x, y], rail = (x, y, v) => ['rail', x, y, 0, { v }];
  const item = (key, title, parts, wires) => [key, title, sticker(title, parts, wires)];
  const TREE = [
    ['bBasics', [
      item('divider', 'Voltage divider', [r(0, 2, 1, 1e4), r(0, 6, 1, 1e4)], ['0,4 3,4']),
      item('led', 'LED with resistor', [r(2, 1, 0, 330), ['led', 8, 1]], ['4,1 6,1']),
      item('pullup', 'Button with pull-up', [rail(0, 0, 5), r(0, 2, 1, 1e4), ['button', 0, 6, 1], gnd(0, 8)], ['0,4 3,4']),
      item('lowside', 'Transistor switch', [r(2, 2, 0, 1e3), ['npn', 6, 2], gnd(7, 4)], ['7,0 7,-2']),
      item('relaydrv', 'Relay driver', [r(2, 2, 0, 1e3), ['npn', 6, 2], gnd(7, 4), ['relay', 9, -5], ['diode', 4, -5, 3], rail(7, -8, 5)], ['7,0 7,-2 4,-2 4,-3', '4,-7 4,-8 7,-8']),
    ]],
    ['bPower', [
      item('battery', 'Battery with ground', [['dc', 0, 2], gnd(0, 4)]),
      item('halfwave', 'Diode and smoothing capacitor', [['diode', 2, 0], c(4, 2, 1, 1e-4), gnd(4, 4)]),
      item('bridge', 'Bridge rectifier with capacitor', [['diode', 0, 2, 3], ['diode', 0, 6, 3], ['diode', 4, 2, 3], ['diode', 4, 6, 3], c(8, 4, 1, 1e-4), gnd(8, 8)],
        ['0,0 4,0 8,0 11,0', '8,0 8,2', '8,6 8,8', '0,8 4,8 8,8', '-3,4 0,4', '4,4 2,4 2,10 -3,10']),
      item('zenerreg', 'Zener regulator', [r(2, 0, 0, 330), ['zener', 5, 2, 3], gnd(5, 4)], ['4,0 5,0 8,0']),
      item('seriesreg', 'Series regulator', [r(2, 3, 0, 1e3), ['npn', 4, 1, 3], ['zener', 4, 5, 3], gnd(4, 7)], ['-2,0 0,0 2,0', '0,0 0,3', '6,0 9,0']),
      item('boost', 'Boost converter stage', [l(2, 0, 0, 1e-3), ['nmos', 4, 2], gnd(5, 4), ['diode', 8, 0], c(11, 2, 1, 1e-4), gnd(11, 4)], ['-2,0 0,0', '4,0 5,0 6,0', '0,2 2,2', '10,0 11,0 14,0']),
    ]],
    ['bFilters', [
      item('rc', 'RC low-pass', [r(2, 1, 0, 1e3), c(6, 3, 1, 1e-6), gnd(6, 5)], ['4,1 6,1 9,1']),
      item('rchp', 'RC high-pass', [c(2, 1, 0, 1e-6), r(6, 3, 1, 1e3), gnd(6, 5)], ['4,1 6,1 9,1']),
      item('rcbp', 'RC band-pass', [c(2, 0, 0, 1e-6), r(5, 2, 1, 1e3), gnd(5, 4), r(8, 0, 0, 1e4), c(11, 2, 1, 1e-8), gnd(11, 4)], ['4,0 5,0 6,0', '10,0 11,0 14,0']),
      item('lc', 'LC low-pass', [l(2, 0, 0, 1e-2), c(5, 2, 1, 1e-6), gnd(5, 4)], ['4,0 5,0 8,0']),
      item('rlcbp', 'RLC band-pass', [l(2, 0, 0, 1e-2), c(6, 0, 0, 1e-6), r(9, 2, 1, 100), gnd(9, 4)], ['8,0 9,0 12,0']),
      item('notch', 'Twin-T notch', [r(2, 0, 0, 1e4), r(8, 0, 0, 1e4), c(5, 2, 1, 2e-7), gnd(5, 4), c(2, 8, 0, 1e-7), c(8, 8, 0, 1e-7), r(5, 10, 1, 5e3), gnd(5, 12)],
        ['-3,0 0,0 0,8', '4,0 5,0 6,0', '4,8 5,8 6,8', '10,8 10,0 13,0']),
      item('sklp', 'Sallen–Key low-pass', [r(2, 1, 0, 1e4), r(8, 1, 0, 1e4), c(11, 3, 1, 1e-8), gnd(11, 5), c(9, -5, 0, 2e-8), ['opamp', 15, 0]],
        ['4,1 5,1 6,1', '10,1 11,1 12,1', '5,1 5,-5 7,-5', '11,-5 18,-5 18,-3 18,0 21,0', '12,-1 12,-3 18,-3']),
      item('skhp', 'Sallen–Key high-pass', [c(2, 1, 0, 1e-8), c(8, 1, 0, 1e-8), r(11, 3, 1, 2e4), gnd(11, 5), r(9, -5, 0, 1e4), ['opamp', 15, 0]],
        ['4,1 5,1 6,1', '10,1 11,1 12,1', '5,1 5,-5 7,-5', '11,-5 18,-5 18,-3 18,0 21,0', '12,-1 12,-3 18,-3']),
    ]],
    ['bOpamps', [
      item('follower', 'Voltage follower', [['opamp', 0, 0]], ['-6,1 -3,1', '-3,-1 -3,-3 3,-3 3,0 6,0']),
      item('inv', 'Inverting amplifier', [r(2, 0, 0, 1e4), r(9, -3, 0, 1e5), ['opamp', 9, 1], gnd(6, 2)], ['4,0 5,0 6,0', '5,0 5,-3 7,-3', '11,-3 12,-3 12,1 15,1']),
      item('noninv', 'Non-inverting amplifier', [r(2, 0, 0, 1e4), gnd(0, 0), r(9, -3, 0, 9e4), ['opamp', 9, 1]], ['3,2 6,2', '4,0 5,0 6,0', '5,0 5,-3 7,-3', '11,-3 12,-3 12,1 15,1']),
      item('summing', 'Summing amplifier', [r(2, 0, 0, 1e4), r(2, 5, 0, 1e4), r(9, -3, 0, 1e4), ['opamp', 9, 1], gnd(6, 2)], ['4,0 5,0 6,0', '4,5 5,5 5,0 5,-3 7,-3', '11,-3 12,-3 12,1 15,1']),
      item('diffamp', 'Difference amplifier', [r(2, 0, 0, 1e4), r(2, 2, 0, 1e4), r(5, 4, 1, 1e4), gnd(5, 6), r(9, -3, 0, 1e4), ['opamp', 9, 1]], ['4,0 5,0 6,0', '4,2 5,2 6,2', '5,0 5,-3 7,-3', '11,-3 12,-3 12,1 15,1']),
      item('integrator', 'Integrator', [r(2, 0, 0, 1e4), c(9, -3, 0, 1e-7), r(9, -6, 0, 1e6), ['opamp', 9, 1], gnd(6, 2)], ['4,0 5,0 6,0', '5,0 5,-3 7,-3', '5,-3 5,-6 7,-6', '11,-6 12,-6 12,-3', '11,-3 12,-3 12,1 15,1']),
      item('differentiator', 'Differentiator', [r(-2, 0, 0, 100), c(2, 0, 0, 1e-7), r(9, -3, 0, 1e4), ['opamp', 9, 1], gnd(6, 2)], ['4,0 5,0 6,0', '5,0 5,-3 7,-3', '11,-3 12,-3 12,1 15,1']),
      item('schmitt', 'Schmitt trigger', [['opamp', 9, -1], r(9, 3, 0, 1e4), r(5, 5, 1, 1e4), gnd(5, 7)], ['2,-2 6,-2', '6,0 5,0 5,3 7,3', '11,3 12,3 12,-1 15,-1']),
      item('relax', 'Relaxation oscillator', [['opamp', 9, -1], r(9, 3, 0, 1e4), r(5, 5, 1, 1e4), gnd(5, 7), r(9, -5, 0, 1e4), c(2, 0, 1, 1e-7), gnd(2, 2)],
        ['6,-2 2,-2 2,-5 7,-5', '11,-5 12,-5 12,-1', '6,0 5,0 5,3 7,3', '11,3 12,3 12,-1 15,-1']),
      item('precrect', 'Precision rectifier', [['opamp', 0, 0], ['diode', 6, 0], r(9, 2, 1, 1e4), gnd(9, 4)], ['-6,1 -3,1', '3,0 4,0', '8,0 9,0 12,0', '9,0 9,-3 -3,-3 -3,-1']),
    ]],
    ['bSignals', [
      item('ceamp', 'Common-emitter amplifier', [rail(5, -6, 12), r(3, -4, 1, 47e3), r(3, 2, 1, 1e4), gnd(3, 4), ['npn', 6, 0], r(7, -4, 1, 2200), r(7, 4, 1, 470), gnd(7, 6), c(10, 4, 1, 1e-4), gnd(10, 6), c(-1, 0, 0, 1e-5), c(10, -2, 0, 1e-5)],
        ['3,-6 5,-6 7,-6', '3,-2 3,0 4,0', '1,0 3,0', '7,2 10,2', '7,-2 8,-2']),
      item('astable555', '555 oscillator', [['timer555', 10, 0], rail(9, -7, 5), r(2, -5, 1, 1e3), r(2, 0, 1, 1e4), c(2, 4, 1, 1e-7), gnd(2, 6), gnd(10, 5), c(16, 4, 1, 1e-8), gnd(16, 6)],
        ['2,-7 9,-7 11,-7 11,-5', '9,-7 9,-5', '2,-3 2,-2', '2,-3 5,-3 5,2 6,2', '2,2 4,2 4,0 6,0', '4,0 4,-2 6,-2', '14,2 16,2', '14,-2 17,-2']),
    ]],
    ['bLogic', [
      item('nandlatch', 'SR latch from NAND gates', [['nand', 0, 0], ['nand', 0, 6]], ['-7,-1 -3,-1', '-7,7 -3,7', '3,0 5,0 7,0', '5,0 5,2 -4,2 -4,5 -3,5', '3,6 5,6 7,6', '5,6 5,4 -5,4 -5,1 -3,1']),
      item('halfadder', 'Half adder', [['xor', 0, 0], ['and', 0, 5]], ['-8,-1 -5,-1 -3,-1', '-5,-1 -5,4 -3,4', '-8,1 -6,1 -3,1', '-6,1 -6,6 -3,6', '3,0 6,0', '3,5 6,5']),
      item('fulladder', 'Full adder', [['xor', 0, 0], ['xor', 12, 1], ['and', 12, 6], ['and', 0, 11], ['or', 20, 8]],
        ['-8,-1 -5,-1 -3,-1', '-5,-1 -5,10 -3,10', '-8,1 -6,1 -3,1', '-6,1 -6,12 -3,12', '3,0 7,0 9,0', '7,0 7,5 9,5', '-8,4 6,4 6,2 9,2', '6,4 6,7 9,7', '15,1 24,1', '15,6 16,6 16,7 17,7', '3,11 16,11 16,9 17,9', '23,8 25,8']),
      item('div2', 'Divide by two', [['dff', 0, 0]], ['-6,1 -3,1', '3,1 4,1 4,-4 -4,-4 -4,-1 -3,-1', '3,-1 7,-1']),
      item('ringosc', 'Ring oscillator', [['not', 3, 0], ['not', 10, 0], ['not', 17, 0]], ['6,0 7,0', '13,0 14,0', '20,0 22,0 25,0', '22,0 22,3 -1,3 -1,0 0,0']),
    ]],
  ];
  WB.builtins = {
    inkFor: () => '',
    tree: () => TREE.map(([key, items]) => ({ key, items: items.map(([k, label, make]) => ({ key: k, label, make })) })),
  };
})();
