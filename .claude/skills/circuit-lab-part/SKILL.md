---
name: circuit-lab-part
description: Make a Circuit Lab custom part file (.crctlbpart) from a component's datasheet (PDF, picture, text or a description). Use when asked to create, model or fix a part, IC or component for Circuit Lab, or when given a datasheet to turn into a part.
---

# Making a Circuit Lab part from a datasheet

Circuit Lab (this repository) reads custom parts from `.crctlbpart` files: one Markdown file holds the
part's name, parameters, pins, drawing and behaviour. The app parses it in `js/parts.js`
(`compilePart`); the format below is the same text the app shows under **Format** in the part editor
and gives to the user's own AI model when they press **Make with AI…** (`PART_SPEC` and
`PART_AI_SYSTEM` there). If they ever differ, `js/parts.js` is right: read `PART_SPEC` and update this
file.

## Steps

1. Read the datasheet: the part number, the pin table (numbers and names), the supply range, and what
   the part does (the function table or the typical application).
2. Choose the pins: every pin of the package, with the datasheet's numbers and names. Inputs on the
   left, outputs on the right, supplies on top, ground at the bottom, 2 grid steps apart (positions
   2, 4, 6…). Use `at x y` only for discrete parts drawn with a `builtin` or custom symbol.
3. Choose the behaviour, as simply as the simulator allows while keeping what matters to a learner:
   - digital chips: a `## Logic` section, one line per output; `high = V(VCC)` and `low = V(GND)`
     first; flip-flops, latches, counters and shift registers with `rising()` and remembered values;
   - analog building blocks (amplifiers, references, regulators, timers' comparators): a `## Netlist`
     of built-in parts, with internal node names where needed;
   - anything else: `## Equations` (`V(a, b) = …` sources, `I(a, b) = …` currents).
   Never invent pins or functions. What can't be modelled is left out, with a note line in the body.
4. Write the file (format below). Give it a fresh 8-character `id`. Save it as `<name>.crctlbpart`.
   The user imports it in the parts browser (**More…** at the end of the dock → **Import part…**), or
   pastes it into the part editor (**New part**).
5. Check it: open the app (`.claude/launch.json`, server "static"), open the part editor and paste the
   file: the editor lists every line it could not read under the part's picture. Then place the part
   and simulate it (for logic: drive the inputs with Logic Inputs and watch Logic Outputs).

## The format

```
# The Circuit Lab part format (.crctlbpart)

A part is one Markdown file: a header, then sections. Lines in other sections, and
text between sections, are notes for people and are ignored. Coordinates are grid
units (one grid step = 0.1 inch); y grows downwards.

## Header (between --- lines)

    ---
    id: 7f3a9c21            (made by the app; keep it, it ties placed parts to this file)
    name: 74HC00            (shown everywhere)
    category: Logic ICs     (the heading it is listed under)
    prefix: U               (names on the board: U1, U2, …)
    description: Quad 2-input NAND gate (CMOS, 2–6 V).
    size: 6 x 8             (optional: the body box, width x height)
    label: {r}              (optional: the value shown beside it, {param} filled in)
    ---

## Parameters

One per line: `- key: Label = default unit`. Numbers may use SI prefixes
(p n u µ m k M G). The key is used in formulas and the netlist.

    - vcc: Supply voltage = 5 V
    - rout: Output resistance = 25 Ω

## Pins

One per line: `- number name place [kind]`. The place is a side of the body
with a position along it in grid steps from its top or left corner (`left 2`,
`right 4`, `top 2`, `bottom 4`; keep pins 2 steps apart, at even positions;
leave the position out to take the next free one), or a point: `at x y`. A pin
on a side gets a 2-step lead outside the body; the body grows to fit its pins.
kind (drawing only): input, output, bidirectional, power, passive.
Pin names have no spaces; in formulas write odd names in backticks: `~CLR` in backticks.

    - 1 1A left 2 input
    - 2 1B left 4 input
    - 3 1Y right 2 output
    - 7 GND bottom 4 power
    - 14 VCC top 4 power

## Symbol (optional)

Drawing commands, one per line, in the body's frame (the body box runs from 0,0
to its width, height). Without this section the part is drawn as an IC box with
its pin names inside.

    box                          the IC box with pin names (and the part's name)
    rect x1 y1 x2 y2             a rectangle (filled with the paper colour)
    line x1 y1 x2 y2 …           a line through the points
    poly x1 y1 x2 y2 x3 y3 …     a closed shape (filled)
    circle x y r
    arc x y r from to            degrees, clockwise from the right
    text "words" x y [size] [left|center|right]
    builtin type                 a built-in part's own drawing (resistor, nand, opamp, …)

## Behaviour: any of the three sections below, together

### Netlist — the part built from built-in parts (like a SPICE subcircuit)

One part per line: `type ref node node … key=value …`. Nodes are the part's pin
names, `0` for the circuit's ground, or any other name for a node inside the
part. Nodes are in the built-in part's terminal order. Values are numbers with SI
prefixes, or a formula in braces using the parameters: `r={rout*2}`.

    resistor R1 VCC OUT r={rout}
    npn Q1 B C E beta=100
    opamp U1 INM INP OUT gain=1e5 vmax=15 vmin=-15
    nand G1 1A 1B 1Y

Built-in types and their terminals in order (the app's Format help lists the
current ones):
    ground      1 terminal
    resistor    2 terminals; values: r [Ω]
    pot         3 terminals; values: r [Ω], pos (0–1)
    capacitor   2 terminals; values: c [F]
    inductor    2 terminals; values: l [H]
    transformer 4 terminals; values: l [H], ratio
    cttransformer 5 terminals (P1, P2, S1, CT, S2); values: l [H], ratio, tap (0–1)
    lamp        2 terminals; values: v [V], p [W]
    dc          2 terminals; values: v [V]
    ac          2 terminals; values: amp [V], f [Hz], offset [V], phase [°]
    isrc        2 terminals; values: i [A]
    iac         2 terminals; values: amp [A], f [Hz], offset [A], phase [°]
    rail        1 terminal; values: v [V]
    vcvs vccs ccvs cccs   4 terminals (+, −, C+, C−); values: gain [V/V, S, Ω, A/A]
    switch      2 terminals
    button      2 terminals; values: latch [s]
    button_nc   2 terminals; values: latch [s]
    spdt        3 terminals
    relay       5 terminals (A1, A2, COM, NC, NO); values: r [Ω], l [H], von [V], voff [V]
    diode       2 terminals; values: is [A], n, cj [F], tt [s]
    zener       2 terminals; values: vz [V] (at 5 mA)
    led         2 terminals; values: vf [V]
    npn         3 terminals (B, C, E); values: beta, is [A], vaf [V], cje [F], cjc [F], tf [s]
    pnp         3 terminals (B, C, E); the same values
                (npn and pnp also take the rest of a SPICE model: nf nr br ise ne isc nc var ikf ikr rb rc re vje mje vjc mjc tr)
    nmos        3 terminals (G, D, S); values: vt [V], k [A/V²], lambda [1/V], cgs [F], cgd [F], cds [F]
    pmos        3 terminals (G, D, S); the same values (vt positive)
    njf pjf     3 terminals (G, D, S); values: idss [A], vp [V] (positive), lambda [1/V], cgs [F], cgd [F]
    opamp       3 terminals (−, +, out); values: gain, gbw [Hz], sr [V/s], vmax [V], vmin [V]
                (gbw 1 MHz and sr 0.5 V/µs unless set: give the datasheet's; 0 means no limit)
    motor       2 terminals; values: r [Ω], l [H], k [V·s/rad], j [kg·m²], b [N·m·s], load [N·m]
    rgbled      4 terminals (COM, R, G, B); values: vfr [V], vfg [V], vfb [V]
    seg7        9 terminals (a, b, c, d, e, f, g, dp, COM); values: vf [V]; common=cathode or common=anode
    buzzer      2 terminals (active: plays its note); values: r [Ω], von [V]
    buzzer_a    2 terminals (passive: sounds what drives it); values: r [Ω]
    speaker     2 terminals; values: r [Ω], vfs [V]
    optocoupler 4 terminals (A, K, C, E); values: vf [V], ctr
    vactrol     4 terminals (A, K, R1, R2); values: vf [V], ron [Ω], roff [Ω]
    timer555    8 terminals (TRIG, THR, DIS, OUT, CTRL, VCC, RESET, GND)
    delaytimer  3 terminals (IN, OUT, R)      R may be left out; values: ton [s], toff [s];
                mode=on, mode=off or mode=on-off
    not buf     2 terminals (A, Y)
    and nand or nor xor xnor   3 terminals (A, B, Y)
    tribuf triinv   3 terminals (A, EN, Y)
    dff         5 terminals (D, CLK, Q, Q̅, CLR)      CLR may be left out, in all of these
    srff        6 terminals (S, CLK, R, Q, Q̅, CLR)
    srlatchh    5 terminals (S, R, Q, Q̅, CLR)
    srlatch     5 terminals (S̅, R̅, Q, Q̅, CLR)
    tff         5 terminals (T, CLK, Q, Q̅, CLR)
    jkff        6 terminals (J, CLK, K, Q, Q̅, CLR)
    clock       1 terminal; values: f [Hz]
    voltmeter   2 terminals
    ammeter     2 terminals
    ohmmeter    2 terminals

### Logic — digital behaviour, worked out once per time step

Lines `target = formula`. A pin name read in a formula is true when its voltage
is above the threshold. Assigning to a pin drives it: true gives `high`, false
gives `low`, `z` leaves it undriven (tri-state). Any other name is a value the
part remembers between steps (a counter, a latch…). Special names, which may
be set first: `high` (default: the circuit's logic high level, 5 unless changed),
`low` (default 0), `threshold` (default: half way between `low` and `high` when
`high` is set, else the circuit's threshold), `rout` the output resistance
(default 10 Ω).

    high = V(VCC)
    low = V(GND)
    1Y = !(1A & 1B)
    count = rising(CLK) ? (count + 1) % 16 : count
    Q0 = bit(count, 0)

### Equations — analog behaviour, solved with the circuit

`V(a, b) = formula`: an ideal voltage source from pin b to pin a (b may be left
out for ground). `I(a, b) = formula`: a current flowing into pin a, through the
part and out of pin b. A bare pin name in these formulas is its voltage.

    V(OUT, GND) = clamp(1e5 * (V(INP) - V(INM)), V(GND), V(VCC))
    I(VCC, GND) = 1m

## Formulas

Numbers (with SI prefixes), parameters, pins, remembered values, `t` (time, s)
and `pi`. Operators: `+ - * / %`, comparisons `< <= > >= == !=`, logic
`! & | ^` (also `&& ||`), and `a ? b : c`. Functions: V(pin) V(pin, pin)
rising(pin) falling(pin) bit(x, n) min max abs sqrt exp log pow sin cos tan atan
tanh floor ceil round clamp(x, lo, hi) if(c, a, b).
```

## A complete example

```
---
id: k4n8q2xa
name: 74HC74
category: Logic ICs
prefix: U
description: Dual D flip-flop with set and reset (one half modelled), CMOS 2–6 V.
---

# 74HC74

Only flip-flop 1 is modelled; pins 8–13 are drawn but do nothing.

## Pins

- 2 1D left 2 input
- 3 1CLK left 4 input
- 4 ~1PRE top 2 input
- 1 ~1CLR bottom 2 input
- 5 1Q right 2 output
- 6 ~1Q right 4 output
- 14 VCC top 4 power
- 7 GND bottom 4 power

## Logic

high = V(VCC)
low = V(GND)
q = !`~1CLR` ? 0 : !`~1PRE` ? 1 : rising(1CLK) ? 1D : q
1Q = q
`~1Q` = !q
```
