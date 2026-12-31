---
name: circuit-lab-part
description: Make a Circuit Lab custom part file (.crctlbpart) from a component's datasheet (PDF, picture, text or a description). Use when asked to create, model or fix a part, IC or component for Circuit Lab, or when given a datasheet to turn into a part.
---

# Making a Circuit Lab part from a datasheet

Circuit Lab (this repository) reads custom parts from `.crctlbpart` files: one Markdown file holds the
part's name, parameters, pins, drawing and behaviour. The app parses it in `js/parts.js`
(`compilePart`) and tries its tests in `js/partbench.js`; the format below is the same text the app
shows under **Format** in the part editor and gives to the user's own AI model when they press
**Make with AI…** (`PART_SPEC` there, and `PART_AI_SYSTEM` in `js/partedit.js`). If they ever differ, `js/parts.js` is right: read `PART_SPEC` and update this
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
   Use a bus (`D[8]`) only where the part really has one connection for all of the bits: a chip's pins D0
   to D7 are eight pins, joined in formulas as `{D7, D6, D5, D4, D3, D2, D1, D0}`.
4. Write a `## Tests` section from the datasheet's function table and typical values: at least one line
   for each thing the part does.
5. Write the file (format below). Give it a fresh 8-character `id`. Save it as `<name>.crctlbpart`.
   The user imports it in the parts browser (**More…** at the end of the dock → **Import part…**), or
   pastes it into the part editor (**New part**).
6. Check it. With the `circuit-lab-file` skill at hand (beside this one in the project; also a skill of its own):

       python ../circuit-lab-file/scripts/make.py --part "74HC00.crctlbpart"

   It reads the part with the app itself, runs its tests, and prints every line that can't be used, every
   test that fails (with what came instead) and what looks forgotten, and writes a picture of the part to
   look at. Fix the part until nothing is left; change a test only when the datasheet says the test is wrong.
   Without it: the part editor shows the same under the part's picture, and **Try it** there puts the part
   on a bench.

## The format

````
# The Circuit Lab part format (.crctlbpart)

A part is one Markdown file: a header, then sections. Lines in other sections, and
text before the first section, are notes for people and are ignored; so is what follows
` // ` on a line. Coordinates are grid units (one grid step = 0.1 inch); y grows downwards.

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
(p n u µ m k M G). The key is used in formulas and the netlist. Limits go in
square brackets: `[0 to 100]`. A choice lists its options there, a switch is `on`
or `off`, a text is in quotes. In a formula a switch is 1 or 0, and a choice or a
text is compared with one in quotes: `mode == "fast"`. The name `t` is taken (time).

    - vcc: Supply voltage = 5 V
    - duty: Duty cycle = 50 % [0 to 100]
    - mode: Mode = fast [slow, fast]
    - inv: Inverted = off

## Pins

One per line: `- number name place [kind]`. The place is a side of the body
with a position along it in grid steps from its top or left corner (`left 2`,
`right 4`, `top 2`, `bottom 4`; keep pins 2 steps apart, at even positions;
leave the position out to take the next free one), or a point: `at x y`. A pin
on a side gets a 2-step lead outside the body; the body grows to fit its pins.
kind (drawing only): input, output, bidirectional, power, passive.
Pin names have no spaces; in formulas write odd names in backticks: `` `CS+` ``.
Pins with the same name (two GNDs) are joined inside the part. A bus is one pin
with its number of bits in square brackets: `D[8]` (2 to 64 bits; only for the
Logic section, and for the bus pins of logic parts in the Netlist).

    - 1 1A left 2 input
    - 2 1B left 4 input
    - 3 1Y right 2 output
    - 4 D[8] right 4 bidirectional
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

## Behaviour: any of the sections below, together

### Netlist — the part built from other parts (like a SPICE subcircuit)

One part per line: `type ref node node … key=value …`. Nodes are the part's pin
names, `0` for the circuit's ground, or any other name for a node inside the
part. Nodes are in the part's terminal order. Values are numbers with SI
prefixes, or a formula in braces using the parameters: `r={rout*2}`. The type is
a built-in one from the list, or the name of another custom part in quotes: its
nodes are then its pins, in the order of its file.

    resistor R1 VCC OUT r={rout}
    npn Q1 B C E beta=100
    opamp U1 INM INP OUT gain=1e5 vmax=15 vmin=-15
    nand G1 1A 1B 1Y
    "74HC00" U2 A B n1 GND VCC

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
    opamp       3 terminals (−, +, out); values: gain, gbw [Hz], sr [V/s], vmax [V], vmin [V]; with supply=1 it has 5
                terminals (−, +, out, V+, V−), its rails are what is on V+ and V−, and iq [A] is what it takes for itself
                (gbw 1 MHz and sr 0.5 V/µs unless set: give the datasheet's; 0 means no limit)
    motor       2 terminals; values: r [Ω], l [H], k [V·s/rad], j [kg·m²], b [N·m·s], load [N·m]
    rgbled      4 terminals (COM, R, G, B); values: vfr [V], vfg [V], vfb [V]
    seg7        9 terminals (a, b, c, d, e, f, g, dp, COM); values: vf [V]; common=cathode or common=anode
    buzzer      2 terminals (active: plays its note); values: r [Ω], von [V]
    buzzer_a    2 terminals (passive: sounds what drives it); values: r [Ω]
    speaker     2 terminals; values: r [Ω], vfs [V]
    reg78       3 terminals (IN, GND, OUT); values: v (5, 6, 8, 9, 12, 15, 18, 24)
    reg79       3 terminals (IN, GND, OUT); values: v (as reg78; its output is −v)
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

Lines `target = formula`, from the top down. A pin name read in a formula is true
when its voltage is above the threshold; a bus is a number. Assigning to a pin
drives it: true gives `high`, false gives `low`, `z` leaves it undriven
(tri-state). Any other name is a value the part remembers between steps (a
counter, a latch…). A target can also be one bit or some bits of a bus or a value
(`D[3]`, `D[7:4]`), a word of a memory (`ram[A]`), or several at once, the highest
bit first: `{Q3, Q2, Q1, Q0} = count`.

Special names, which may be set first (or be parameters): `high` (default: the
circuit's logic high level, 5 unless changed), `low` (default 0), `threshold`
(default: half way between `low` and `high` when `high` is set, else the circuit's
threshold), `rout` the output resistance (default 10 Ω), `delay` how much later
the output pins follow (s). With `high = V(VCC)` and `low = V(GND)`, just so, what
the outputs give and take flows through those supply pins.

    high = V(VCC)
    low = V(GND)
    delay = 10n
    1Y = !(1A & 1B)
    count = rising(CLK) ? (count + 1) % 16 : count
    {Q3, Q2, Q1, Q0} = count
    ram[A] = WE ? D : ram[A]
    D = OE & !WE ? ram[A] : z

### Memory — tables and memories for the formulas

One per line: `- name[words] = values from address 0` (decimal, 0x… or 0b…,
separated by spaces or commas, on as many lines as needed; the rest is 0). Read a
word with `name[address]`. Only the Logic section can write one.

    - font[16] = 0x3F 0x06 0x5B 0x4F 0x66 0x6D 0x7D 0x07
      0x7F 0x6F 0x77 0x7C 0x39 0x5E 0x79 0x71
    - ram[256]

### Equations — analog behaviour, solved with the circuit

`V(a, b) = formula`: an ideal voltage source from pin b to pin a (b may be left
out for ground). `I(a, b) = formula`: a current flowing into pin a, through the
part and out of pin b. A bare pin name in these formulas is its voltage.

    V(OUT, GND) = clamp(1e5 * (V(INP) - V(INM)), V(GND), V(VCC))
    I(VCC, GND) = 1m

## Formulas

Numbers (with SI prefixes, 0x… or 0b…), parameters, pins, remembered values,
`t` (time, s) and `pi`. Operators: `+ - * / %`, shifts `<< >>`, comparisons
`< <= > >= == !=`, `!` (not), `& | ^` and `~` (bit by bit on numbers), `&& ||`, and
`a ? b : c`. Bits: `x[3]`, `x[7:4]`, and `{a, b[3:0]}` puts bits together, the
highest first. In a part with a pin of more than 32 bits, whole numbers are exact
however long they get (a division that leaves something over is not a whole
number: write `(a - a % b) / b`). Functions: V(pin) V(pin, pin) bit(x, n) min max abs sign sqrt exp
log log10 pow sin cos tan asin acos atan atan2 tanh floor ceil round
clamp(x, lo, hi) if(c, a, b); only in Logic: rising(pin) falling(pin) and
after(time, x), what x was that long ago. A time shorter than the circuit's time
step can't be seen.

## Tests (optional, but do write them)

What the part should do, tried out by the app from the top down on a bench of its
own; the part keeps its state from one line to the next. Each line sets pins or
parameters, waits, then (after `->`) says what must come of it.

    - VCC=5V -> I(VCC)<1mA
    - 1A=1 1B=0 -> 1Y=1
    - 1A=1 1B=1 -> 1Y=0 1Y<0.2V
    - CLK=pulse -> Q=1
    - IN=2.5V OUT=1kΩ wait 5m -> OUT=5V±2%
    - D=0xA5 WE=1 -> D=0xA5

Set a pin to `0` or `1` (a logic level: the voltage on VCC is a 1), a number (a
bus), a voltage (with its V), a current pushed in (`10mA`), a resistor to ground
(`1kΩ`), `pulse` (up and down again), a clock (`1kHz`) or `open`. Each line waits
1 ms, or as long as it says (`wait 10m`). Expect a level, a number, a voltage
(±5 % unless it says how much), `z` (undriven), or a limit with `<` or `>`;
`I(pin)` is the current into a pin. Supply pins that no line sets are connected:
VCC, VDD and V+ to 5 V, GND and VSS to 0 V, the rest of the pins to nothing.
`step 1u` alone on a line sets the time step (10 µs otherwise).
````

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

## Tests

- `~1PRE`=1 `~1CLR`=0 -> 1Q=0 `~1Q`=1
- `~1CLR`=1 1D=1 -> 1Q=0
- 1CLK=pulse -> 1Q=1 `~1Q`=0
- 1D=0 1CLK=pulse -> 1Q=0
- `~1PRE`=0 -> 1Q=1
```
