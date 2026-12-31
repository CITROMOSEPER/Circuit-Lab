# The parts

Written from the app (`python scripts/make.py --refs`). Each part: its type, its pins as `name@x,y` (where the pin is from the
part's middle, unturned, in grid steps; y grows downwards), its box (left top right bottom) and its values with their defaults.
Pins that depend on a value (inputs, bits, stages, wiring…) are shown for the defaults. Numbers take SI prefixes (`4.7k`, `100n`, `2M`).

## Basics

### `ground` Ground
Reference node (0 V).
- pins: 1@0,0
- box: -0.9 -0.2 0.9 1.8

### `resistor` Resistor

- pins: 1@-2,0  2@2,0
- box: -2 -0.6 2 0.6
- values: `r` Resistance [Ω] = 1k

### `pot` Potentiometer
Scroll over it, or press and hold then drag along it, to turn the wiper.
- pins: 1@-2,0  2@2,0  W@0,-2
- box: -2 -2 2 0.6
- values: `r` Resistance [Ω] = 10k; `pos` Wiper = 500m; `taper` Taper: linear / log / antilog = linear

### `dualpot` Dual Potentiometer
Two equal potentiometers turned by one knob, as in stereo volume controls and tunable filters. Scroll over it to turn the wipers.
- pins: A1@-5,0  A2@-1,0  AW@-3,-2  B1@1,0  B2@5,0  BW@3,-2
- box: -5 -2 5 0.6
- values: `r` Resistance [Ω] = 10k; `pos` Wiper = 500m; `taper` Taper: linear / log / antilog = linear

### `analogstick` Analog Joystick
Drag its knob: X and Y go from the voltage on GND to the one on VCC (halfway when let go). Hold its small button and SW is joined to GND, as when the knob of a real one is pressed: it needs a pull-up resistor.
- pins: VCC@0,-4  X@4,-2  Y@4,0  SW@4,2  GND@0,4
- box: -2.6 -4 4 4
- values: `r` Resistance [Ω] = 10k; `spring` Springs back = true; `square` Circle correction = false

### `capacitor` Capacitor

- pins: 1@-2,0  2@2,0
- box: -2 -1 2 1
- values: `c` Capacitance [F] = 10µ

### `inductor` Inductor

- pins: 1@-2,0  2@2,0
- box: -2 -0.6 2 0.4
- values: `l` Inductance [H] = 1m

### `transformer` Transformer

- pins: P1@-2,-2  P2@-2,2  S1@2,-2  S2@2,2
- box: -2 -2 2 2
- values: `l` Primary inductance [H] = 1; `ratio` Turns ratio (sec/pri) = 1; `k` Coupling = 999m

### `cttransformer` Center-Tapped Transformer
A transformer whose secondary has a tap; scroll over it, or press and hold then drag, to move the tap.
- pins: P1@-2,-2  P2@-2,2  S1@2,-2  CT@2,0  S2@2,2
- box: -2 -2 2 2
- values: `l` Primary inductance [H] = 1; `ratio` Turns ratio (sec/pri) = 1; `tap` Tap position = 500m; `k` Coupling = 999m

### `lamp` Lamp

- pins: 1@-2,0  2@2,0
- box: -2 -1 2 1
- values: `v` Rated voltage [V] = 12; `p` Rated power [W] = 5

### `insulator` Insulation sample
An insulator between two electrodes: its current falls for minutes, and with AC it has losses. Or a comb of tracks on its surface
- pins: 1@-2,0  2@2,0
- box: -2 -1 2 1
- values: `mat` Material: glass / pet / fr4 / epoxy / pi / cer1 / cer2 = glass; `how` Electrodes: plate / comb = plate; `d` Thickness [mm] = 1; `area` Electrode area [cm²] = 42.43; `sq` Squares in parallel = 130

## Sources

### `dc` DC Voltage
Ideal voltage source. Top terminal is positive.
- pins: +@0,-2  -@0,2
- box: -1 -2 1 2
- values: `v` Voltage [V] = 5

### `rail` Voltage Rail
Fixed voltage with respect to ground.
- pins: +@0,0
- box: -0.6 -1.8 0.6 0
- values: `v` Voltage [V] = 5

### `ac` Function Generator
Sine, square, triangle, sawtooth or pulse voltage source.
- pins: +@0,-2  -@0,2
- box: -1 -2 1 2
- values: `wave` Waveform: sine / square / triangle / sawtooth / pulse = sine; `amp` Amplitude [V] = 5; `f` Frequency [Hz] = 50; `offset` DC offset [V] = 0; `phase` Phase [°] = 0; `duty` Duty cycle = 500m

### `isrc` Current Source
Pushes current out of the top terminal.
- pins: out@0,-2  in@0,2
- box: -1 -2 1 2
- values: `i` Current [A] = 10m

### `iac` AC Current Source
Sine, square, triangle, sawtooth or pulse current source: while its current is positive, it comes out of the top terminal.
- pins: out@0,-2  in@0,2
- box: -1 -2 1 2
- values: `wave` Waveform: sine / square / triangle / sawtooth / pulse = sine; `amp` Amplitude [A] = 10m; `f` Frequency [Hz] = 50; `offset` DC offset [A] = 0; `phase` Phase [°] = 0; `duty` Duty cycle = 500m

### `vcvs` Voltage-Controlled Voltage Source
Its output follows the voltage between its control terminals (left, + at the top), times its gain.
- pins: +@2,-2  -@2,2  C+@-2,-2  C-@-2,2
- box: -2.5 -2 3.2 2
- values: `gain` Gain [V/V] = 10

### `vccs` Voltage-Controlled Current Source
Its output follows the voltage between its control terminals (left, + at the top), times its gain.
- pins: +@2,-2  -@2,2  C+@-2,-2  C-@-2,2
- box: -2.5 -2 3.2 2
- values: `gain` Transconductance [S] = 10m

### `ccvs` Current-Controlled Voltage Source
Its output follows the current through its control terminals (left, in at the top), times its gain.
- pins: +@2,-2  -@2,2  C+@-2,-2  C-@-2,2
- box: -2.5 -2 3.2 2
- values: `gain` Transresistance [Ω] = 1k

### `cccs` Current-Controlled Current Source
Its output follows the current through its control terminals (left, in at the top), times its gain.
- pins: +@2,-2  -@2,2  C+@-2,-2  C-@-2,2
- box: -2.5 -2 3.2 2
- values: `gain` Current gain [A/A] = 10

### `solar` Solar Panel
A panel of solar cells, from its data sheet: the current depends on the light, the voltage hardly. Its power has a peak at one voltage.
- pins: 1@0,-2  2@0,2
- box: -1.7 -2 1.7 2
- values: `g` Light [W/m²] = 1k; `voc` Open-circuit voltage [V] = 22; `isc` Short-circuit current [A] = 5.5; `temp` Cell temperature [°C] = 25

### `soundfile` Sound File
Plays a sound file you choose as a voltage: the sound times the amplitude, plus the offset.
- pins: +@0,-2  -@0,2
- box: -1 -2 1 2
- values: `amp` Amplitude [V] = 1; `offset` DC offset [V] = 0; `speed` Playback speed = 1; `reverse` Reverse = false; `loop` Loop = true; `channel` Channel: mix / left / right = mix; `start` Start at [s] = 0; `stop` Stop at (0: the end) [s] = 0

## Switches

### `switch` Switch
Click to toggle.
- pins: 1@-2,0  2@2,0
- box: -2 -1 2 0.4
- values: `closed` Closed = false

### `button` Push Button
Closed while held down. Held long enough, it stays down.
- pins: 1@-2,0  2@2,0
- box: -2 -1.3 2 0.4
- values: `nc` Normally closed = false; `latch` Stays down after [s] = 2

### `button_nc` Push Button (NC)
Opens while held down. Held long enough, it stays down.
- pins: 1@-2,0  2@2,0
- box: -2 -1 2 0.8
- values: `nc` Normally closed = true; `latch` Stays down after [s] = 2

### `spdt` Changeover Switch
SPDT. Click to flip between the two outputs.
- pins: COM@-2,0  A@2,-1  B@2,1
- box: -2 -1.4 2 1.4
- values: `pos` Position: A / B = A

### `rotary` Rotary Switch
Joins COM to one of its other pins. Click it for the next one, or scroll over it.
- pins: 1@-2,-3  2@-2,-1  3@-2,1  4@-2,3  COM@2,0
- box: -2 -4 2 4
- values: `n` Positions = 4; `pos` Position = 1

### `relay` Relay
A coil (left) that flips its changeover contacts together: each COM to its NC at rest, to its NO while energised.
- pins: A1@-2,-3  A2@-2,3  COM@2,3  NC@1,-3  NO@3,-3
- box: -2.8 -3 3.3 3
- values: `poles` Poles = 1; `r` Coil resistance [Ω] = 100; `l` Coil inductance [H] = 20m; `von` Pull-in voltage [V] = 3.75; `voff` Release voltage [V] = 1.5

## Semiconductors

### `diode` Diode
Silicon junction diode (Shockley model).
- pins: A@-2,0  K@2,0
- box: -2 -0.8 2 0.8
- values: `is` Saturation current [A] = 10f; `n` Ideality factor = 1; `cj` Junction capacitance [F] = 4p; `tt` Transit time [s] = 0

### `zener` Zener Diode

- pins: A@-2,0  K@2,0
- box: -2 -0.9 2 0.9
- values: `vz` Zener voltage @5 mA [V] = 5.6

### `led` LED
Light-emitting diode. Glows with current (full brightness at 20 mA).
- pins: A@-2,0  K@2,0
- box: -2 -1.5 2 0.8
- values: `color` Color: red / orange / yellow / green / blue / white / purple = red; `vf` Forward voltage @10 mA [V] = 2

### `npn` NPN Transistor
Bipolar junction transistor (Gummel–Poon, as in SPICE). Terminals: base (left), collector, emitter.
- pins: B@-2,0  C@1,-2  E@1,2
- box: -2 -2 1.6 2
- values: `beta` β (hFE) = 100; `is` Saturation current [A] = 10f; `vaf` Early voltage [V] = 100; `cje` B–E capacitance [F] = 5p; `cjc` B–C capacitance [F] = 4p; `tf` Transit time [s] = 300p

### `pnp` PNP Transistor
Bipolar junction transistor (Gummel–Poon, as in SPICE). Terminals: base (left), collector, emitter.
- pins: B@-2,0  C@1,-2  E@1,2
- box: -2 -2 1.6 2
- values: `beta` β (hFE) = 100; `is` Saturation current [A] = 10f; `vaf` Early voltage [V] = 100; `cje` B–E capacitance [F] = 5p; `cjc` B–C capacitance [F] = 4p; `tf` Transit time [s] = 300p

### `nmos` N-MOSFET
Enhancement-mode MOSFET (square-law). Terminals: gate (left), drain, source.
- pins: G@-2,0  D@1,-2  S@1,2
- box: -2 -2 1.4 2
- values: `vt` Threshold |V_th| [V] = 1.5; `k` Transconductance K [A/V²] = 20m; `lambda` Channel-length mod. λ [1/V] = 10m; `cgs` G–S capacitance [F] = 45p; `cgd` G–D capacitance [F] = 5p; `cds` D–S capacitance [F] = 20p

### `pmos` P-MOSFET
Enhancement-mode MOSFET (square-law). Terminals: gate (left), drain, source.
- pins: G@-2,0  D@1,-2  S@1,2
- box: -2 -2 1.4 2
- values: `vt` Threshold |V_th| [V] = 1.5; `k` Transconductance K [A/V²] = 20m; `lambda` Channel-length mod. λ [1/V] = 10m; `cgs` G–S capacitance [F] = 45p; `cgd` G–D capacitance [F] = 5p; `cds` D–S capacitance [F] = 20p

### `njf` N-JFET
Junction FET: conducts with its gate at the source, and shuts as the gate is reverse biased to the pinch-off voltage. Terminals: gate (left), drain, source.
- pins: G@-2,0  D@1,-2  S@1,2
- box: -2 -2 1.6 2
- values: `idss` Current at V_GS = 0 [A] = 10m; `vp` Pinch-off |V_P| [V] = 3; `lambda` Channel-length mod. λ [1/V] = 5m; `cgs` G–S capacitance [F] = 4p; `cgd` G–D capacitance [F] = 2p

### `pjf` P-JFET
Junction FET: conducts with its gate at the source, and shuts as the gate is reverse biased to the pinch-off voltage. Terminals: gate (left), drain, source.
- pins: G@-2,0  D@1,-2  S@1,2
- box: -2 -2 1.6 2
- values: `idss` Current at V_GS = 0 [A] = 10m; `vp` Pinch-off |V_P| [V] = 3; `lambda` Channel-length mod. λ [1/V] = 5m; `cgs` G–S capacitance [F] = 4p; `cgd` G–D capacitance [F] = 2p

### `opamp` Op-Amp
Op-amp with a real one’s limits: its gain falls with frequency, its output moves no faster than its slew rate and stays within its rails.
- pins: -@-3,-1  +@-3,1  out@3,0
- box: -3 -2 3 2
- values: `gain` Open-loop gain = 100k; `gbw` Gain-bandwidth (0: no limit) [Hz] = 1M; `sr` Slew rate (0: no limit) [V/s] = 500k; `supply` Supply pins = false; `vmax` Positive rail [V] = 15; `vmin` Negative rail [V] = -15; `iq` Supply current [A] = 1m

### `reg78` Positive Regulator (7805)
Makes a steady 5 V (or another voltage) out of a higher one. Its input has to be about 2 V above its output.
- pins: IN@-3,0  GND@0,3  OUT@3,0
- box: -3 -1.5 3 3
- values: `v` Output voltage [V]: 5 / 6 / 8 / 9 / 12 / 15 / 18 / 24 = 5

### `reg79` Negative Regulator (7905)
Makes a steady −5 V (or another voltage) out of a more negative one. Its input has to be about 2 V further from zero than its output.
- pins: IN@-3,0  GND@0,-3  OUT@3,0
- box: -3 -3 3 1.5
- values: `v` Output voltage [V]: 5 / 6 / 8 / 9 / 12 / 15 / 18 / 24 = 5

### `optocoupler` Optocoupler
An LED and a phototransistor in one closed box: current through the LED (left) lets the transistor (right, collector at the top) conduct, its current transfer ratio times as much. The two sides share no wire.
- pins: A@-3,-1  K@-3,1  C@3,-1  E@3,1
- box: -3 -2.2 3 2.2
- values: `vf` Forward voltage @10 mA [V] = 1.2; `ctr` Current transfer ratio = 1

### `vactrol` Vactrol
An LED and a light-dependent resistor in one closed box: the more current through the LED (left), the lower the resistance (right). It follows the light in a few milliseconds and lets go more slowly. The two sides share no wire.
- pins: A@-3,-1  K@-3,1  R1@3,-1  R2@3,1
- box: -3 -2.2 3 2.2
- values: `vf` Forward voltage @10 mA [V] = 1.2; `ron` Resistance at 10 mA [Ω] = 500; `roff` Dark resistance [Ω] = 10M

## Mixed-signal

### `timer555` 555 Timer
The classic timer: two comparators (at ⅓ and ⅔ of the supply, or of CTRL), a latch, an output stage and a discharge switch.
- pins: TRIG@-4,-2  THR@-4,0  DIS@-4,2  OUT@4,-2  CTRL@4,2  VCC@-1,-5  RESET@1,-5  GND@0,5
- box: -4 -5 4 5

### `delaytimer` Delay Timer
Its output follows its input after a set time: when it goes on (on delay), when it goes off (off delay), or both. A 1 at R clears it at once.
- pins: IN@-3,0  OUT@3,0  R@0,3
- box: -3 -1 3 3
- values: `mode` Delay: on delay / off delay / on-off delay = on delay; `ton` On delay [s] = 1; `toff` Off delay [s] = 1

### `adc` ADC
Analog to digital: on each rising clock (or all the time, with CLK not wired) VIN as a number, from REF− (0) to REF+ (all ones).
- pins: VIN@-4,-3  REF+@-4,-1  REF-@-4,1  CLK@-4,3  D@4,-1
- box: -4 -4 4 4
- values: `bits` Data bits = 4

### `dac` DAC
Digital to analog: VOUT from REF− (0) to REF+ (all ones would reach it), an ideal voltage source.
- pins: D@-4,-2  REF+@-4,0  REF-@-4,2  VOUT@4,0
- box: -4 -3 4 3
- values: `bits` Data bits = 4

## Synthesizer

### `keyboard` Keyboard
Keys to play, with several fingers too; the last one pressed sounds. With Shift, or another finger on it, a key stays down until it is pressed again. CV: 1 V an octave, 0 V at middle C; GATE: 5 V while a key is down. SEQ opens its sequencer.
- pins: CV@9,-1  GATE@9,1
- box: -10.2 -5.2 9 3.6
- values: `octs` Octaves = 2; `oct` Lowest octave = 2; `lock` A click doesn’t select it = false; `play` Plays by itself = false; `bpm` Tempo [BPM] = 110; `song` its melody, a sixteenth for each piece: a note (C4, F#3), _ holds the last one, . is a rest; with play=true

### `knob` Panel Knob
Drag it up or right for more, down or left for less, or scroll over it. It puts out a voltage, between any two you set, or a part of what comes in; or it is a switch, with a voltage for each position; or a potentiometer, single or double.
- pins: OUT@0,3
- box: -2 -3.1 2 3
- values: `label` Label; `kind` What it does: 0 to 5 V / −5 to 5 V / X to Y / part of IN / part of IN, + or − / switch / potentiometer / double potentiometer = 0 to 5 V; `lo` X (turned down) [V] = 0; `hi` Y (turned up) [V] = 10; `pos` Position = 500m; `r` Resistance [Ω] = 10k; `taper` Taper: linear / log / antilog = linear; `n` Positions = 2; `m1` Position 1; `m2` Position 2; `m3` Position 3; `m4` Position 4; `m5` Position 5; `m6` Position 6; `m7` Position 7; `m8` Position 8

### `vco` Oscillator (VCO)
Four waves at once, ±5 V, from slow to beyond hearing. Each volt that reaches CV through 100 kΩ makes it an octave higher; several can be added there. PW: the width of the pulse, 0 to 5 V. OUT: the wave that SEL chooses, 0 to 5 V. With digital control, CV, PW and SEL are buses: the frequency, the width, and a bit for each wave. SYNC OUT goes high as each cycle ends; SYNC IN going high starts the cycle anew.
- pins: CV@-4,-2  PW@-4,0  SEL@-4,2  SAW@4,-4  SQR@4,-2  TRI@4,0  SIN@4,2  OUT@4,4  SYNC_IN@0,-7  SYNC_OUT@0,7
- box: -4 -7 4 7
- values: `dig` Digital control = false; `f` Frequency at 0 V [Hz] = 261.6; `step` Each step of CV [Hz] = 1; `fbits` CV bits = 16; `pbits` PW bits = 8; `sync` Sync pins = true

### `vcf` Filter (VCF)
Low-pass, band-pass and high-pass at once. Signals come to IN through 100 kΩ each. Each volt that reaches CV through 100 kΩ opens it an octave. RES: resonance, 0 to 5 V. OUT: the one that SEL chooses, 0 to 5 V.
- pins: IN@-4,-3  CV@-4,-1  RES@-4,1  SEL@-4,3  LP@4,-3  BP@4,-1  HP@4,1  OUT@4,3
- box: -4 -4 4 4
- values: `f` Frequency at 0 V [Hz] = 1k

### `envgen` Envelope Generator
A voltage that rises when GATE goes high, falls to a level, stays, and dies away when it goes low. A, D, R: the times, 1 ms to 10 s; S: the level; all 0 to 5 V. INV high: upside down. −OUT: below 0 V.
- pins: GATE@-5,-4  A@-5,-2  D@-5,0  S@-5,2  R@-5,4  OUT@5,-2  -OUT@5,0  INV@0,7
- box: -5 -5 5 7

### `vca` Gain Cell (VCA)
Passes a current on, more or less of it: all at 0 V on CV, 1 dB less for each 33 mV. Put a resistor before IN, and an op-amp behind OUT.
- pins: IN@-3,0  OUT@3,0  CV@0,3
- box: -3 -1 3 3
- values: `max` Highest gain [dB] = 20

## Eurorack modules

### `eu_vco` VCO Module
An oscillator, where a sound begins. V/OCT takes the pitch, 1 V an octave; FM bends it, PWM changes the pulse’s width, SYNC starts the wave anew.
- pins: V/OCT@-8,-2  FM@-8,0  PWM@-8,2  SYNC@-8,4  SAW@8,-3  SQR@8,-1  TRI@8,1  SIN@8,3  SYNC_OUT@8,5
- box: -8 -8 8 8
- values: `tune` TUNE = 500m; `fine` FINE = 500m; `fm` FM = 500m; `pw` PULSE = 500m

### `eu_lfo` LFO Module
A slow oscillator that moves other things: pitch for vibrato, a filter for wah, loudness for tremolo. RESET starts its wave anew.
- pins: RATE@-6,0  RESET@-6,2  TRI@6,-2  SIN@6,0  SAW@6,2  SQR@6,4
- box: -6 -8 6 8
- values: `rate` RATE = 500m; `level` LEVEL = 1

### `eu_noise` Noise and Sample & Hold Module
White and pink noise. At each trigger, S&H takes the voltage at IN and holds it. With nothing at IN it takes the noise; with nothing at TRIG it goes by RATE.
- pins: IN@-6,0  TRIG@-6,2  WHITE@6,-1  PINK@6,1  S&H@6,3
- box: -6 -8 6 8
- values: `rate` RATE = 500m; `glide` GLIDE = 0

### `eu_mix` Mixer Module
Adds up to four signals, each as loud as its knob. Too much at once is rounded off softly; then the light is on.
- pins: 1@-8,-2  2@-8,0  3@-8,2  4@-8,4  OUT@8,1
- box: -8 -8 8 8
- values: `a` 1 = 700m; `b` 2 = 700m; `c` 3 = 700m; `d` 4 = 700m; `m` MASTER = 800m

### `eu_vcf` VCF Module
A ladder filter: LP keeps what is below CUTOFF, HP what is above, BP what is around it. RES makes it ring, and at the top whistle by itself. CV moves the cut-off.
- pins: IN@-8,-1  V/OCT@-8,1  CV@-8,3  LP@8,-1  BP@8,1  HP@8,3
- box: -8 -8 8 8
- values: `cut` CUTOFF = 500m; `res` RES = 300m; `cv` CV = 750m; `drive` DRIVE = 200m

### `eu_eg` Envelope Module (ADSR)
The shape of a note: it rises in ATTACK, falls in DECAY to SUSTAIN while GATE is high, then dies away in RELEASE. With LOOP it starts again by itself.
- pins: GATE@-8,0  RETRIG@-8,2  ENV@8,0  -ENV@8,2
- box: -8 -8 8 8
- values: `a` ATTACK = 100m; `d` DECAY = 550m; `s` SUSTAIN = 600m; `r` RELEASE = 550m; `loop` LOOP = false

### `eu_vca` Dual VCA Module
Two amplifiers whose loudness a voltage sets: 0 V at CV is silence, 5 V as much as LEVEL says. With nothing at CV, LEVEL alone counts.
- pins: IN1@-6,-2  CV1@-6,0  IN2@-6,2  CV2@-6,4  OUT1@6,-1  OUT2@6,1  MIX@6,3
- box: -6 -8 6 8
- values: `a` LEVEL 1 = 1; `b` LEVEL 2 = 1

### `eu_fold` Wavefolder Module
Folds the tops of a wave back down, again and again, which makes new overtones. Give it a sine or a triangle, and move FOLD with an envelope.
- pins: IN@-8,-1  FOLD@-8,1  SHAPE@-8,3  OUT@8,1
- box: -8 -8 8 8
- values: `fold` FOLD = 400m; `cv` FOLD CV = 700m; `sym` SHAPE = 500m

### `eu_bbd` Bucket Brigade Delay Module
An echo from 4096 capacitors in a row that pass the signal on like buckets of water. A longer TIME is a slower clock, and a darker sound. FEEDBACK repeats it.
- pins: IN@-8,0  TIME@-8,2  OUT@8,0  WET@8,2
- box: -8 -8 8 8
- values: `time` TIME = 750m; `fb` FEEDBACK = 400m; `mix` MIX = 400m

### `eu_verb` Reverb Module
A room around the sound. DECAY is how long it rings, SIZE how far the walls are, DAMP how much of the high notes they swallow.
- pins: IN@-8,1  OUT@8,0  WET@8,2
- box: -8 -8 8 8
- values: `decay` DECAY = 500m; `size` SIZE = 700m; `damp` DAMP = 400m; `mix` MIX = 350m

### `eu_kick` Kick Drum Module
A sine that falls in pitch as it dies away. PITCH is how far it falls, SWEEP how fast; DRIVE makes it growl, CLICK is the beater.
- pins: TRIG@-8,0  V/OCT@-8,2  OUT@8,1
- box: -8 -8 8 8
- values: `tune` TUNE = 400m; `decay` DECAY = 500m; `pitch` PITCH = 600m; `sweep` SWEEP = 400m; `drive` DRIVE = 200m; `click` CLICK = 300m

### `eu_snare` Snare Drum Module
A skin of two short tones, and the wires under it, a burst of noise. SNAP is how much of the wires is heard.
- pins: TRIG@-8,0  V/OCT@-8,2  OUT@8,1
- box: -8 -8 8 8
- values: `tune` TUNE = 500m; `decay` DECAY = 600m; `snap` SNAP = 600m; `tone` TONE = 500m

### `eu_hat` Hi-Hat Module
Six squares that don’t fit together, without their low notes: metal. CLOSED is short; OPEN rings on until CLOSED cuts it off.
- pins: CLOSED@-8,0  OPEN@-8,2  OUT@8,1
- box: -8 -8 8 8
- values: `tune` TUNE = 500m; `tone` TONE = 500m; `closed` CLOSED = 400m; `open` OPEN = 500m

### `eu_clap` Clap Module
Noise in three quick bursts and a tail, as hands never clap at quite the same moment. SPREAD is how far apart they are.
- pins: TRIG@-6,1  OUT@6,1
- box: -6 -8 6 8
- values: `tone` TONE = 400m; `spread` SPREAD = 400m; `decay` DECAY = 500m

### `eu_seq` Sequencer Module
Eight steps, each with a knob for its note and a field to switch it off. OCTAVE is the lowest note the knobs reach; they go two octaves up from there. A clock at CLOCK sets the pace; without one, TEMPO does.
- pins: CLOCK@-18,3  RESET@-18,5  CV@18,-1  GATE@18,1  CLOCK_OUT@18,3
- box: -18 -8 18 8
- values: `tempo` TEMPO = 400m; `steps` STEPS = 1; `low` OCTAVE = 500m; `len` GATE = 500m; `play` RUN = true; `n1` NOTE 1 = 0; `n2` NOTE 2 = 292m; `n3` NOTE 3 = 500m; `n4` NOTE 4 = 417m; `n5` NOTE 5 = 0; `n6` NOTE 6 = 292m; `n7` NOTE 7 = 625m; `n8` NOTE 8 = 500m; `on` which of the eight steps sound = 11111111

### `eu_trig` Drum Sequencer Module
Four rows of sixteen steps; each lit one sends a trigger. CLOCK and START keep other sequencers in step. SWING delays every second step.
- pins: CLOCK@-18,3  RESET@-18,5  1@18,-4  2@18,-2  3@18,0  4@18,2  CLOCK_OUT@18,4  START@18,6
- box: -18 -8 18 8
- values: `tempo` TEMPO = 400m; `steps` STEPS = 1; `swing` SWING = 0; `play` RUN = true; `t1` the sixteen steps of row 1, 1 where it plays = 1000100010001000; `t2` the sixteen steps of row 2, 1 where it plays = 0000100000001000; `t3` the sixteen steps of row 3, 1 where it plays = 1010101010101010; `t4` the sixteen steps of row 4, 1 where it plays = 0000000000000000

### `eu_notes` Melody Sequencer Module
A melody as long as you like, from C0 up to B8. Press its screen for the roll: there you put down notes, hold them and move them. CLOCK takes the pace from another sequencer.
- pins: CLOCK@-18,0  RESET@-18,2  CV@18,-2  GATE@18,0  CLOCK_OUT@18,2  START@18,4
- box: -18 -8 18 8
- values: `tempo` TEMPO = 400m; `swing` SWING = 0; `len` GATE = 500m; `play` RUN = true; `song` its melody, a sixteenth for each piece: a note (C2, F#3), _ holds the last one, . is a rest = C3;.;C4;.;G3;.;D#4;.;C3;.;C4;.;G3;.;A#3;.

### `eu_beats` Beat Sequencer Module
Eight drums, for as many bars as you like. Press its screen for the roll, and put down the beats there. A step sends a trigger to each drum that has a beat on it. CLOCK and START lead other sequencers.
- pins: CLOCK@-18,-4  RESET@-18,-2  1@18,-7  2@18,-5  3@18,-3  4@18,-1  5@18,1  6@18,3  7@18,5  8@18,7  CLOCK_OUT@-18,0  START@-18,2
- box: -18 -8 18 8
- values: `tempo` TEMPO = 400m; `swing` SWING = 0; `play` RUN = true; `names` what its eight rows are called = Kick;Snare;Closed_hat;Open_hat;Clap; `t1` row 1, a sixteenth for each figure, 1 where it plays, for as many bars as needed = 1000100010001; `t2` row 2, a sixteenth for each figure, 1 where it plays, for as many bars as needed = 0000100000001; `t3` row 3, a sixteenth for each figure, 1 where it plays, for as many bars as needed = 1010101010101; `t4` row 4, a sixteenth for each figure, 1 where it plays, for as many bars as needed = 000000000000001; `t5` row 5, a sixteenth for each figure, 1 where it plays, for as many bars as needed; `t6` row 6, a sixteenth for each figure, 1 where it plays, for as many bars as needed; `t7` row 7, a sixteenth for each figure, 1 where it plays, for as many bars as needed; `t8` row 8, a sixteenth for each figure, 1 where it plays, for as many bars as needed

### `eu_out` Output Module
Plays what comes in through your speakers. The lights show how loud it is; red is too much.
- pins: 1@-6,0  2@-6,2
- box: -6 -8 6 8
- values: `vol` VOLUME = 500m; `rlen` Render length [s] = 10

## Outputs

### `rgbled` RGB LED
Red, green and blue LEDs in one, with a common cathode or anode: their light mixes.
- pins: COM@-3,0  R@3,-2  G@3,0  B@3,2
- box: -3 -2.2 3 2.2
- values: `common` Common: cathode / anode = cathode; `vfr` Red forward voltage [V] = 2; `vfg` Green forward voltage [V] = 3; `vfb` Blue forward voltage [V] = 3

### `seg7` 7-Segment Display
Seven segments and a point, each an LED between its pin and the common pin (bottom): a common cathode or a common anode.
- pins: a@-4,-4  b@-4,-3  c@-4,-2  d@-4,-1  e@-4,0  f@-4,1  g@-4,2  dp@-4,3  CC@0,6
- box: -4 -5 3 6
- values: `common` Common: cathode / anode = cathode; `color` Color: red / orange / yellow / green / blue / white / purple = red; `vf` Forward voltage @10 mA [V] = 2

### `ledmatrix` LED Matrix
Rows (left) and columns (top) with an LED at every crossing: drive a row and a column to light it.
- pins: R1@-4,-2  R2@-4,-1  R3@-4,0  R4@-4,1  R5@-4,2  C1@-2,-4  C2@-1,-4  C3@0,-4  C4@1,-4  C5@2,-4
- box: -4 -4 2.7 2.7
- values: `rows` Rows = 5; `cols` Columns = 5; `dir` On the rows: anodes / cathodes = anodes; `color` Color: red / orange / yellow / green / blue / white / purple = red; `vf` Forward voltage @10 mA [V] = 2

### `buzzer` Active Buzzer
Plays its note while the voltage on it reaches its turn-on voltage.
- pins: +@-2,0  -@2,0
- box: -2 -2 2 0.6
- values: `r` Resistance [Ω] = 200; `note` Note: C3 / C#3 / D3 / D#3 / E3 / F3 / F#3 / G3 / G#3 / A3 / A#3 / B3 / … = A4; `von` Turn-on voltage [V] = 1.5; `vol` Volume = 500m

### `buzzer_a` Passive Buzzer
Sounds whatever it is driven with: its pitch follows the frequency of the signal on it.
- pins: 1@-2,0  2@2,0
- box: -2 -2 2 0.6
- values: `r` Resistance [Ω] = 200; `vol` Volume = 500m

### `speaker` Speaker
Plays the signal on it through your speakers, whatever its shape, while the circuit runs.
- pins: 1@-2,0  2@2,0
- box: -2 -2.2 2 0.6
- values: `r` Resistance [Ω] = 8; `vfs` Full-scale voltage [V] = 5; `vol` Volume = 500m; `rlen` Render length [s] = 10

### `motor` DC Motor
Permanent-magnet DC motor: winding resistance and inductance, a back-EMF that grows with its speed, its rotor’s inertia and friction.
- pins: +@-2,0  -@2,0
- box: -2 -1.2 2 1.2
- values: `r` Winding resistance [Ω] = 2; `l` Winding inductance [H] = 1m; `k` Motor constant [V·s/rad] = 10m; `j` Rotor inertia [kg·m²] = 1µ; `b` Friction [N·m·s] = 1µ; `load` Load torque [N·m] = 0

## Instruments

### `voltmeter` Voltmeter
Ideal voltmeter (infinite impedance). Left terminal is +.
- pins: +@-2,0  -@2,0
- box: -2 -1 2 1

### `ammeter` Ammeter
Ideal ammeter (zero resistance). Positive current flows left to right.
- pins: +@-2,0  -@2,0
- box: -2 -1 2 1

### `ohmmeter` Ohmmeter
Measures the resistance between its terminals (1 V behind 1 kΩ): use it on an unpowered circuit.
- pins: 1@-2,0  2@2,0
- box: -2 -1 2 1

### `dmm` Multimeter
Bench digital multimeter: volts, amps, ohms, continuity, diode, frequency. Double-tap it for its front panel.
- pins: V@2,4  COM@0,4  A@-2,4
- box: -2.7 -3.6 2.7 4

### `oscilloscope` Oscilloscope
Four-channel oscilloscope with external trigger, measurements, cursors and maths. Double-tap it for its front panel.
- pins: CH1@-5,4  CH2@-3,4  CH3@-1,4  CH4@1,4  EXT@3,4  GND@5,4
- box: -5.7 -4.6 5.7 4

### `awg` Waveform Generator
Two-channel arbitrary waveform generator with modulation, sweep, burst and sync. Double-tap it for its front panel.
- pins: CH1@-3,3  CH2@-1,3  SYNC@1,3  GND@3,3
- box: -3.8 -3.4 3.8 3

## Microcontrollers

### `uno` Arduino Uno
An ATmega328P board, powered by its USB plug. Double-tap it to write its program; its GND is the circuit’s ground.
- pins: IOREF@-9,-4  RESET@-9,-3  3V3@-9,-2  5V@-9,-1  GND@-9,0  GND@-9,1  VIN@-9,2  A0@-9,4  A1@-9,5  A2@-9,6  A3@-9,7  A4@-9,8  A5@-9,9  SCL@9,-9  SDA@9,-8  AREF@9,-7  GND@9,-6  D13@9,-5  D12@9,-4  D11@9,-3  D10@9,-2  D9@9,-1  D8@9,0  D7@9,2  D6@9,3  D5@9,4  D4@9,5  D3@9,6  D2@9,7  D1@9,8  D0@9,9
- box: -9 -11 9 10

### `nano` Arduino Nano
The Uno’s ATmega328P on a smaller board, with two more analog inputs. Double-tap it to write its program; its GND is the circuit’s ground.
- pins: D13@-5,-7  3V3@-5,-6  AREF@-5,-5  A0@-5,-4  A1@-5,-3  A2@-5,-2  A3@-5,-1  A4@-5,0  A5@-5,1  A6@-5,2  A7@-5,3  5V@-5,4  RESET@-5,5  GND@-5,6  VIN@-5,7  D12@5,-7  D11@5,-6  D10@5,-5  D9@5,-4  D8@5,-3  D7@5,-2  D6@5,-1  D5@5,0  D4@5,1  D3@5,2  D2@5,3  GND@5,4  RESET@5,5  D0@5,6  D1@5,7
- box: -5 -8.6 5 8

### `mega` Arduino Mega
An ATmega2560 board with 54 digital pins, 16 analog inputs, four serial ports and 256 KB for the program. Double-tap it to write it; its GND is the circuit’s ground.
- pins: IOREF@-13,-9  RESET@-13,-8  3V3@-13,-7  5V@-13,-6  GND@-13,-5  GND@-13,-4  VIN@-13,-3  A0@-13,-2  A1@-13,-1  A2@-13,0  A3@-13,1  A4@-13,2  A5@-13,3  A6@-13,4  A7@-13,5  A8@-13,6  A9@-13,7  A10@-13,8  A11@-13,9  A12@-13,10  A13@-13,11  A14@-13,12  A15@-13,13  SCL@13,-13  SDA@13,-12  AREF@13,-11  GND@13,-10  D13@13,-9  D12@13,-8  D11@13,-7  D10@13,-6  D9@13,-5  D8@13,-4  D7@13,-3  D6@13,-2  D5@13,-1  D4@13,0  D3@13,1  D2@13,2  D1@13,3  D0@13,4  D14@13,5  D15@13,6  D16@13,7  D17@13,8  D18@13,9  D19@13,10  D20@13,11  D21@13,12  5V@9,15  D23@8,15  D25@7,15  D27@6,15  D29@5,15  D31@4,15  D33@3,15  D35@2,15  D37@1,15  D39@0,15  D41@-1,15  D43@-2,15  D45@-3,15  D47@-4,15  D49@-5,15  D51@-6,15  D53@-7,15  GND@-8,15  5V@9,-15  D22@8,-15  D24@7,-15  D26@6,-15  D28@5,-15  D30@4,-15  D32@3,-15  D34@2,-15  D36@1,-15  D38@0,-15  D40@-1,-15  D42@-2,-15  D44@-3,-15  D46@-4,-15  D48@-5,-15  D50@-6,-15  D52@-7,-15  GND@-8,-15
- box: -13 -15 13 15

### `pico` Raspberry Pi Pico
An RP2040 board (ARM, 125 MHz, 3.3 V) that runs MicroPython, powered by its USB plug. Double-tap it to write its program; its GND is the circuit’s ground.
- pins: GP0@-6,-10  GP1@-6,-9  GND@-6,-8  GP2@-6,-7  GP3@-6,-6  GP4@-6,-5  GP5@-6,-4  GND@-6,-3  GP6@-6,-2  GP7@-6,-1  GP8@-6,0  GP9@-6,1  GND@-6,2  GP10@-6,3  GP11@-6,4  GP12@-6,5  GP13@-6,6  GND@-6,7  GP14@-6,8  GP15@-6,9  VBUS@6,-10  VSYS@6,-9  GND@6,-8  3V3_EN@6,-7  3V3@6,-6  VREF@6,-5  GP28@6,-4  GND@6,-3  GP27@6,-2  GP26@6,-1  RUN@6,0  GP22@6,1  GND@6,2  GP21@6,3  GP20@6,4  GP19@6,5  GP18@6,6  GND@6,7  GP17@6,8  GP16@6,9
- box: -6 -12 6 10

### `esp32` ESP32
An ESP32 DevKit board (two cores at 160 MHz, 3.3 V) that runs MicroPython, with Wi-Fi, Bluetooth LE, ESP-NOW and two analog outputs (25 and 26). Double-tap it to write its program; its GND is the circuit’s ground.
- pins: EN@-6,-7  IO36@-6,-6  IO39@-6,-5  IO34@-6,-4  IO35@-6,-3  IO32@-6,-2  IO33@-6,-1  IO25@-6,0  IO26@-6,1  IO27@-6,2  IO14@-6,3  IO12@-6,4  IO13@-6,5  GND@-6,6  VIN@-6,7  IO23@6,-7  IO22@6,-6  IO1@6,-5  IO3@6,-4  IO21@6,-3  IO19@6,-2  IO18@6,-1  IO5@6,0  IO17@6,1  IO16@6,2  IO4@6,3  IO2@6,4  IO15@6,5  GND@6,6  3V3@6,7
- box: -6 -11 6 9.6
- values: `ssid` Wi-Fi name = CircuitLab; `pass` Wi-Fi password = circuitlab

### `fpga` FPGA Board
A Lattice iCE40 HX1K with a 12 MHz clock, eight lights and two buttons, powered by its USB plug. Double-tap it to write its logic in Verilog; its GND is the circuit’s ground.
- pins: 5V@-7,-9  GND@-7,-8  IO0@-7,-7  IO1@-7,-6  IO2@-7,-5  IO3@-7,-4  IO4@-7,-3  IO5@-7,-2  IO6@-7,-1  IO7@-7,0  IO8@-7,1  IO9@-7,2  IO10@-7,3  IO11@-7,4  IO12@-7,5  IO13@-7,6  IO14@-7,7  IO15@-7,8  3V3@7,-9  GND@7,-8  IO16@7,-7  IO17@7,-6  IO18@7,-5  IO19@7,-4  IO20@7,-3  IO21@7,-2  IO22@7,-1  IO23@7,0  IO24@7,1  IO25@7,2  IO26@7,3  IO27@7,4  IO28@7,5  IO29@7,6  IO30@7,7  IO31@7,8
- box: -7 -10.6 7 9

## Board pins

### `fpgain` Input Pin
What comes in on a pin of the board: its clock, a button, or an IO pin. With more bits, from as many pins one after another.
- pins: Y@2,0
- box: -1.8 -0.8 2 0.8
- values: `pin` Pin: CLK / BTN0 / BTN1 / IO0 / IO1 / IO2 / IO3 / IO4 / IO5 / IO6 / IO7 / IO8 / … = CLK; `bits` Pins = 1; `std` I/O standard: 3.3-V LVCMOS / 3.3-V LVTTL / 2.5 V / 1.8 V = 3.3-V LVCMOS; `pull` Pull-up = false

### `fpgaout` Output Pin
Goes out on a pin of the board, or on a light. With more bits, on as many pins one after another.
- pins: A@-2,0
- box: -2 -0.8 2.2 0.8
- values: `pin` Pin: LED0 / LED1 / LED2 / LED3 / LED4 / LED5 / LED6 / LED7 / IO0 / IO1 / IO2 / IO3 / … = LED0; `bits` Pins = 1; `std` I/O standard: 3.3-V LVCMOS / 3.3-V LVTTL / 2.5 V / 1.8 V = 3.3-V LVCMOS

### `clkdiv` Clock Divider
A slower clock made from the board’s 12 MHz: wire CLK to its input and set the frequency.
- pins: CLK@-3,0  Y@3,0
- box: -3 -1.1 3 1.1
- values: `f` Frequency [Hz] = 1

## Modules

### `servo` Servo
A hobby servo: its arm turns to the angle its signal’s pulses ask for (544 µs for 0° to 2400 µs for 180°, 50 times a second).
- pins: SIG@-5,-1  5V@-5,0  GND@-5,1
- box: -5 -2.6 4.6 2.6
- values: `speed` Turning speed [°/s] = 500; `horn` Arm: single / double / cross = single

### `lcd` Character LCD
A 16 × 2 (or 20 × 4) character display, wired in parallel (LiquidCrystal) or through its I²C backpack (LiquidCrystal I2C, address 0x27).
- pins: VSS@-8,6  VDD@-7,6  V0@-6,6  RS@-5,6  RW@-4,6  E@-3,6  D0@-2,6  D1@-1,6  D2@0,6  D3@1,6  D4@2,6  D5@3,6  D6@4,6  D7@5,6  A@6,6  K@7,6
- box: -10 -3 10 6
- values: `size` Characters: 16 × 2 / 20 × 4 = 16 × 2; `wiring` Wiring: parallel (16 pins) / I²C (4 wires) = parallel (16 pins); `addr` I²C address: 0x27 / 0x3F = 0x27; `color` Backlight: green / blue = green

### `oled` OLED Display
A 128 × 64 screen with an SSD1306, on I²C (Adafruit SSD1306 or U8g2).
- pins: GND@-3,-7  VCC@-1,-7  SCL@1,-7  SDA@3,-7
- box: -7 -7 7 5
- values: `addr` I²C address: 0x3C / 0x3D = 0x3C; `color` Color: white / blue / yellow = white

### `neopixel` LED Strip (WS2812)
LEDs of any colour on one wire, each taking its own from the pulses and passing the rest on (Adafruit NeoPixel or FastLED).
- pins: DIN@0,0  5V@0,1  GND@0,2
- box: 0 -0.6 18.4 2.6
- values: `count` LEDs = 8

### `btmodule` Bluetooth Module (HM-10)
Bluetooth LE as a serial port: what is sent to its RXD comes out at the module (or ESP32) it is connected to. One of the two waits, the other connects to it by its name.
- pins: VCC@-3,4  GND@-1,4  TXD@1,4  RXD@3,4
- box: -4 -5 4 4
- values: `bt` Bluetooth name = HM-10; `role` Role: waits / connects = waits; `to` Connects to = HM-10; `baud` Baud rate: 9600 / 19200 / 38400 / 57600 / 115200 = 9600

### `wifimodule` Wi-Fi Module (ESP-01)
Wi-Fi for an Arduino: an ESP8266 with AT commands on its serial port, on an adapter for 5 V. The library WiFiEspAT speaks to it. Its network is in the app.
- pins: VCC@-3,4  GND@-1,4  TXD@1,4  RXD@3,4
- box: -4 -5 4 4
- values: `ssid` Wi-Fi name = CircuitLab; `pass` Wi-Fi password = circuitlab; `baud` Baud rate: 9600 / 19200 / 38400 / 57600 / 115200 = 9600

## Sensors

### `ultrasonic` Ultrasonic Sensor
HC-SR04: a 10 µs pulse on TRIG, and ECHO stays high for as long as the sound takes to the obstacle and back (58 µs for each cm).
- pins: VCC@-3,4  TRIG@-1,4  ECHO@1,4  GND@3,4
- box: -5 -3 5 4
- values: `dist` Distance = 50

### `dht` Temperature & Humidity Sensor
DHT22 or DHT11: temperature and humidity as 40 bits on one wire (DHT sensor library). Its module has the pull-up resistor.
- pins: VCC@-2,5  DATA@0,5  GND@2,5
- box: -3 -3 3 5
- values: `model` Type: DHT22 / DHT11 = DHT22; `temp` Temperature = 22; `hum` Humidity = 45

### `pir` Motion Sensor
HC-SR501: its output goes high when something warm moves, and stays so for a while. Click it to move in front of it.
- pins: VCC@-2,4  OUT@0,4  GND@2,4
- box: -3 -3 3 4
- values: `motion` Something moves = false; `hold` Stays on for [s] = 2

### `ldr` Photoresistor (LDR)
Its resistance falls as light grows: 10 kΩ at 10 lux, a few hundred ohms in daylight.
- pins: 1@-2,0  2@2,0
- box: -2 -1.9 2 1.2
- values: `light` Light = 50; `r10` Resistance at 10 lx [Ω] = 10k

### `ntc` Thermistor (NTC)
Its resistance falls as it warms up: 10 kΩ at 25 °C.
- pins: 1@-2,0  2@2,0
- box: -2 -1.2 2 1
- values: `temp` Temperature = 25; `r25` Resistance at 25 °C [Ω] = 10k; `beta` B value [K] = 3.95k

### `tmp36` Temperature Sensor (TMP36)
Its output is 0.5 V at 0 °C, and 10 mV more for each degree.
- pins: VCC@-2,4  OUT@0,4  GND@2,4
- box: -3 -3 3 4
- values: `temp` Temperature = 25

### `soil` Soil Moisture Sensor
A fork in the soil: the wetter it is, the higher its output, up to about 4 V.
- pins: VCC@-2,4  OUT@0,4  GND@2,4
- box: -3 -3 3 4
- values: `wet` Moisture = 40

### `imu` Accelerometer (MPU-6050)
MPU-6050 on I²C: acceleration, turning rate and temperature (Adafruit MPU6050). Tilt it in the side panel.
- pins: VCC@-3,4  GND@-1,4  SCL@1,4  SDA@3,4
- box: -4 -4 4 4
- values: `pitch` Tilt forward = 0; `roll` Tilt sideways = 0; `temp` Temperature = 25

## Digital I/O

### `logicin` Logic Input
Click to toggle between 0 and 1. With more bits, click a bit to toggle it.
- pins: Y@2,0
- box: -1.4 -0.8 2 0.8
- values: `high` High = false; `bits` Data bits = 1; `label` Label

### `clock` Clock
Square-wave logic clock.
- pins: Y@2,0
- box: -1.4 -0.8 2 0.8
- values: `f` Frequency [Hz] = 1

### `const` Constant
A fixed value: decimal, 0x… hexadecimal or 0b… binary.
- pins: Y@2,0
- box: -0.4 -0.8 2 0.8
- values: `bits` Data bits = 1; `value` Value = 1

### `slider` Slider
Drag its knob: puts out a number, from 0 to all ones.
- pins: Y@4,0
- box: -4 -1 4 1
- values: `bits` Data bits = 4; `value` Value = 0

### `joystick` Joystick
Drag its knob: puts out X and Y, from 0 to all ones (the middle when let go).
- pins: X@4,-1  Y@4,1
- box: -2.6 -2.6 4 2.6
- values: `bits` Data bits = 4; `spring` Springs back = true; `square` Circle correction = false

### `logicout` Logic Output
Lights up when its input is 1; X when it is undefined. With more bits, shows the value.
- pins: A@-2,0
- box: -2 -0.8 0.8 0.8
- values: `bits` Data bits = 1; `radix` Shown as: hex / decimal / signed / binary = hex; `label` Label

### `splitter` Splitter
Splits a bus into narrower ones, or joins them (both ways at once, as a wire does).
- pins: bus@0,0  0@2,1  1@2,2  2@2,3  3@2,4
- box: -0.2 -0.4 2.2 5.3
- values: `bits` Bus width = 4; `fan` Fan-out = 4; `split` Bits per branch; `gap` Spacing = 1

## Logic

### `buf` Buffer
Passes its input through (or makes an undefined one plain).
- pins: A@-3,0  Y@3,0
- box: -3 -1.3 3 1.3
- values: `bits` Data bits = 1

### `not` NOT Gate
Logic NOT gate, at the circuit’s logic levels.
- pins: A@-3,0  Y@3,0
- box: -3 -1.3 3 1.3
- values: `bits` Data bits = 1

### `and` AND Gate
Logic AND gate, at the circuit’s logic levels.
- pins: A@-3,-1  B@-3,1  Y@3,0
- box: -3 -1.6 3 1.6
- values: `inputs` Inputs = 2; `bits` Data bits = 1

### `nand` NAND Gate
Logic NAND gate, at the circuit’s logic levels.
- pins: A@-3,-1  B@-3,1  Y@3,0
- box: -3 -1.6 3 1.6
- values: `inputs` Inputs = 2; `bits` Data bits = 1

### `or` OR Gate
Logic OR gate, at the circuit’s logic levels.
- pins: A@-3,-1  B@-3,1  Y@3,0
- box: -3 -1.6 3 1.6
- values: `inputs` Inputs = 2; `bits` Data bits = 1

### `nor` NOR Gate
Logic NOR gate, at the circuit’s logic levels.
- pins: A@-3,-1  B@-3,1  Y@3,0
- box: -3 -1.6 3 1.6
- values: `inputs` Inputs = 2; `bits` Data bits = 1

### `xor` XOR Gate
Logic XOR gate, at the circuit’s logic levels.
- pins: A@-3,-1  B@-3,1  Y@3,0
- box: -3 -1.6 3 1.6
- values: `inputs` Inputs = 2; `bits` Data bits = 1

### `xnor` XNOR Gate
Logic XNOR gate, at the circuit’s logic levels.
- pins: A@-3,-1  B@-3,1  Y@3,0
- box: -3 -1.6 3 1.6
- values: `inputs` Inputs = 2; `bits` Data bits = 1

### `tribuf` Controlled Buffer
Passes its input while its control input is 1; otherwise its output floats.
- pins: A@-3,0  EN@0,2  Y@3,0
- box: -3 -1.3 3 2
- values: `bits` Data bits = 1

### `triinv` Controlled Inverter
Inverts while its control input is 1; otherwise its output floats.
- pins: A@-3,0  EN@0,2  Y@3,0
- box: -3 -1.3 3 2
- values: `bits` Data bits = 1

## Flip-flops

### `srlatchh` SR Latch
Set-reset latch without a clock, as two NOR gates make it: S sets, R resets; both: both outputs 0. CLR clears it at once.
- pins: S@-3,-1  R@-3,1  Q@3,-1  nQ@3,1  CLR@0,4
- box: -3 -2 3 4

### `srlatch` S̅R̅ Latch
Set-reset latch with active-low inputs, as two NAND gates make it. CLR clears it at once.
- pins: S@-3,-1  R@-3,1  Q@3,-1  nQ@3,1  CLR@0,4
- box: -3 -2 3 4

### `srff` SR Flip-Flop
On a rising clock: S sets, R resets; both: undefined. CLR clears it at once.
- pins: S@-3,-1  CLK@-3,0  R@-3,1  Q@3,-1  nQ@3,1  CLR@0,4
- box: -3 -2 3 4

### `dff` D Flip-Flop
Rising-edge triggered D flip-flop. CLR clears it at once.
- pins: D@-3,-1  CLK@-3,1  Q@3,-1  nQ@3,1  CLR@0,4
- box: -3 -2 3 4

### `jkff` JK Flip-Flop
On a rising clock: J sets, K resets, both toggle. CLR clears it at once.
- pins: J@-3,-1  CLK@-3,0  K@-3,1  Q@3,-1  nQ@3,1  CLR@0,4
- box: -3 -2 3 4

### `tff` T Flip-Flop
On a rising clock: toggles while T is 1. CLR clears it at once.
- pins: T@-3,-1  CLK@-3,1  Q@3,-1  nQ@3,1  CLR@0,4
- box: -3 -2 3 4

## Plexers

### `mux` Multiplexer
Passes the input its select value picks.
- pins: 0@-3,-1  1@-3,1  Y@3,0  S@0,3
- box: -3 -2 3 3
- values: `sel` Select bits = 1; `bits` Data bits = 1

### `demux` Demultiplexer
Sends its input to the output its select value picks; the others are 0.
- pins: A@-3,0  0@3,-1  1@3,1  S@0,3
- box: -3 -2 3 3
- values: `sel` Select bits = 1; `bits` Data bits = 1

### `decoder` Decoder
Sets the one output its input’s value picks.
- pins: A@-3,0  0@3,-1  1@3,1
- box: -3 -2 3 2
- values: `sel` Select bits = 1

### `encoder` Priority Encoder
The number of its highest input that is 1; V is 1 when any is.
- pins: 0@-3,-1  1@-3,1  Y@3,0  V@0,3
- box: -3 -2 3 3
- values: `sel` Select bits = 1

### `bitsel` Bit Selector
Picks one group of bits out of its input, by its select value.
- pins: A@-2,0  S@0,2  Y@2,0
- box: -2 -1.2 2 2
- values: `bits` Data bits = 8; `out` Output bits = 1

### `bin2bcd` Binary to BCD
Splits a binary number into decimal digits, 4 bits each (ones at the bottom).
- pins: A@-3,0  100@3,-2  10@3,0  1@3,2
- box: -3 -3 3 3
- values: `bits` Data bits = 8

### `bcd7` BCD to 7-Segment
Lights a 7-segment display’s segments for the digit on A–D (A is the lowest bit).
- pins: A@-3,-3  B@-3,-1  C@-3,1  D@-3,3  a@3,-3  b@3,-2  c@3,-1  d@3,0  e@3,1  f@3,2  g@3,3
- box: -3 -4 3 4
- values: `active` Outputs: high (common cathode) / low (common anode) = high (common cathode); `hex` Show A–F = false

## Arithmetic

### `adder` Adder
A + B + carry in.
- pins: A@-3,-1  B@-3,1  Cin@0,-4  S@3,-1  Cout@0,4
- box: -3 -4 3 4
- values: `bits` Data bits = 8

### `subtractor` Subtractor
A − B − borrow in.
- pins: A@-3,-1  B@-3,1  Bin@0,-4  D@3,-1  Bout@0,4
- box: -3 -4 3 4
- values: `bits` Data bits = 8

### `multiplier` Multiplier
A × B + carry in: the low bits, and the high bits as carry out.
- pins: A@-3,-1  B@-3,1  Cin@0,-4  P@3,-1  Cout@0,4
- box: -3 -4 3 4
- values: `bits` Data bits = 8

### `divider` Divider
(Upper : A) ÷ B: quotient and remainder.
- pins: A@-3,-1  B@-3,1  Upper@0,-4  Q@3,-1  R@3,1
- box: -3 -4 3 2
- values: `bits` Data bits = 8

### `negator` Negator
The two’s complement: −A.
- pins: A@-3,0  Y@3,0
- box: -3 -1 3 1
- values: `bits` Data bits = 8

### `comparator` Comparator
Compares A and B: greater, equal, less.
- pins: A@-3,-2  B@-3,0  >@3,-2  =@3,0  <@3,2
- box: -3 -3 3 3
- values: `bits` Data bits = 8; `signed` Numbers: unsigned / signed = unsigned

### `shifter` Shifter
Shifts or rotates A by S places.
- pins: A@-3,-1  S@-3,1  Y@3,-1
- box: -3 -2 3 2
- values: `bits` Data bits = 8; `mode` Shift: logical left / logical right / arithmetic right / rotate left / rotate right = logical left

### `bitadder` Bit Counter
How many of A’s bits are 1.
- pins: A@-3,0  N@3,0
- box: -3 -1 3 1
- values: `bits` Data bits = 8

### `fpu` FP Arithmetic
Floating-point (IEEE 754) arithmetic; E is 1 when the result is not a number.
- pins: A@-4,-1  B@-4,1  Y@4,-1  E@0,4
- box: -4 -2 4 4
- values: `op` Operation: add / subtract / multiply / divide / minimum / maximum / square root = add; `format` Format: double / single / half = single

### `fpcmp` FP Comparator
Compares two floating-point numbers (not-a-number: none of them).
- pins: A@-4,-2  B@-4,0  >@4,-2  =@4,0  <@4,2
- box: -4 -3 4 3
- values: `format` Format: double / single / half = single

### `int2fp` Integer to FP
Turns an integer into a floating-point number.
- pins: A@-4,0  Y@4,0
- box: -4 -1 4 1
- values: `bits` Integer bits = 8; `signed` Numbers: unsigned / signed = signed; `format` Format: double / single / half = single

### `fp2int` FP to Integer
Turns a floating-point number into an integer (rounded toward zero, clamped).
- pins: A@-4,0  Y@4,0
- box: -4 -1 4 1
- values: `bits` Integer bits = 8; `signed` Numbers: unsigned / signed = signed; `format` Format: double / single / half = single

## Memory

### `register` Register
Stores D on a rising clock while EN is 1 (or not wired); CLR clears it at once.
- pins: D@-4,-2  EN@-4,0  CLK@-4,2  Q@4,0  CLR@0,5
- box: -4 -3 4 5
- values: `bits` Data bits = 8

### `counter` Counter
Counts on each rising clock while EN is 1 (or not wired), down while DN is 1. LD loads D; CLR clears; C is 1 at the end of the count.
- pins: D@-4,-3  LD@-4,-1  EN@-4,1  CLK@-4,3  Q@4,-3  C@4,3  CLR@0,6  DN@2,6
- box: -4 -4 4 6
- values: `bits` Data bits = 4; `max` Maximum value = 0; `dir` Direction: up / down = up; `edge` Clock edges: rising edges / both edges = rising edges

### `shiftreg` Shift Register
On each rising clock (while SH is 1 or not wired) its stages move along by one, D coming in at Q0.
- pins: D@-4,-3  SH@-4,-1  CLK@-4,1  Q0@4,-3  Q1@4,-2  Q2@4,-1  Q3@4,0  Q4@4,1  Q5@4,2  Q6@4,3  Q7@4,4  CLR@0,7
- box: -4 -4 4 7
- values: `bits` Data bits = 1; `stages` Stages = 8

### `ram` RAM
Q is the word at address A while OE is 1 (or not wired; at 0 it floats); on a rising clock while WE is 1 it stores D there. CLR clears it. Contents… shows and edits its words.
- pins: A@-4,-4  D@-4,-2  WE@-4,0  OE@-4,2  CLK@-4,4  Q@4,0  CLR@0,7
- box: -4 -5 4 7
- values: `addr` Address bits = 4; `bits` Data bits = 8; `data` its words, in hex, from address 0

### `rom` ROM
Read-only memory: Q is the word at address A. Contents… shows and edits its words.
- pins: A@-4,0  Q@4,0
- box: -4 -1 4 1
- values: `addr` Address bits = 4; `bits` Data bits = 8; `data` its words, in hex, from address 0 = 00;01;02;03;04;05;06;07;08;09;0A;0B;0C;0D;0E;0F

## Signals

### `sigconst` Constant
A number that stays the same: a setpoint, a bias. Its slider changes it while it runs.
- pins: Out@3,0
- box: -2 -1.2 3 1.3
- values: `v` Value = 1

### `sigstep` Step
Jumps from one value to another at a moment you choose: the usual test of a control loop.
- pins: Out@3,0
- box: -2 -1.2 3 1.3
- values: `t` Time of the step [s] = 100m; `a` Before = 0; `b` After = 1

### `sigramp` Ramp
Rises steadily from a moment on, up to a limit if you set one.
- pins: Out@3,0
- box: -2 -1.2 3 1.3
- values: `t` From [s] = 100m; `k` Slope [1/s] = 1; `max` Stops at (0: never) = 0

### `siggen` Signal Generator
A sine, square, triangle, sawtooth or pulse, or a sweep of frequencies (a chirp).
- pins: Out@3,0
- box: -2 -1.2 3 1.3
- values: `wave` Waveform: sine / square / triangle / sawtooth / pulse / chirp = sine; `amp` Amplitude = 1; `f` Frequency [Hz] = 1; `offset` Offset = 0; `phase` Phase [°] = 0; `duty` Duty cycle = 500m; `f2` Sweep up to [Hz] = 20; `T` Sweep time [s] = 10

### `signoise` Noise
Random numbers around 0, a new one every so often: what a real sensor adds.
- pins: Out@3,0
- box: -2 -1.2 3 1.3
- values: `rms` RMS = 50m; `Ts` New one every [s] = 10m; `seed` Seed = 1

### `sigmeter` Signal Display
Shows a signal’s number.
- pins: In@-3,0
- box: -3 -1 2.6 1
- values: `unit` Unit

### `v2s` Voltage to Signal
Measures the voltage between its two terminals and gives it as a number. It takes no current.
- pins: +@-3,-1  -@-3,1  Out@3,0
- box: -3 -1.2 3 1.3
- values: `k` Gain [1/V] = 1; `b` Offset = 0

### `i2s` Current to Signal
Measures the current through it, from + to −, and gives it as a number. It is a wire to the circuit.
- pins: +@-3,-1  -@-3,1  Out@3,0
- box: -3 -1.2 3 1.3
- values: `k` Gain [1/A] = 1; `b` Offset = 0

### `s2v` Signal to Voltage
A voltage source set by a signal: the way from a controller out into the circuit.
- pins: In@-3,0  +@3,-1  -@3,1
- box: -3 -1.2 3 1.3
- values: `k` Gain [V] = 1; `r` Output resistance [Ω] = 0

### `s2i` Signal to Current
A current source set by a signal: it flows out of + and back into −.
- pins: In@-3,0  +@3,-1  -@3,1
- box: -3 -1.2 3 1.3
- values: `k` Gain [A] = 1

## Signal processing

### `sigsum` Sum
Adds its inputs, or takes them away: choose each one’s sign. For an error, setpoint minus measurement.
- pins: In1@-2,0  In2@0,2  Out@2,0
- box: -1.1 -1.1 1.1 1.1
- values: `s1` Left: + / − = +; `s2` Below: + / − = −; `s3` Above: + / − / none = none

### `siggain` Gain
Multiplies by a number.
- pins: In@-3,0  Out@3,0
- box: -3 -1.4 3 1.4
- values: `k` Gain = 2

### `sigmul` Product
Multiplies two signals, or divides the first by the second.
- pins: In1@-3,-1  In2@-3,1  Out@3,0
- box: -3 -1.2 3 1.3
- values: `op` Operation: multiply / divide = multiply

### `sigfn` Function
A function of its input: absolute value, square, root, sine (in radians) and others.
- pins: In@-3,0  Out@3,0
- box: -3 -1.2 3 1.3
- values: `fn` Function: abs / square / sqrt / sin / cos / exp / ln / reciprocal / sign = abs

### `sigint` Integrator
Adds up its input over time, from where it starts, within limits if you set them.
- pins: In@-3,0  Out@3,0
- box: -3 -1.2 3 1.3
- values: `k` Gain [1/s] = 1; `y0` Starts at = 0; `lim` Limited = false; `lo` Lower limit = -1; `hi` Upper limit = 1

### `sigder` Derivative
How fast its input changes, smoothed over a short time (a pure derivative would only show noise).
- pins: In@-3,0  Out@3,0
- box: -3 -1.2 3 1.3
- values: `k` Gain [s] = 1; `T` Smoothed over [s] = 10m

### `sigfilter` Filter
A second-order filter: low-pass, high-pass, band-pass or notch. A Q of 0.707 is the flattest (Butterworth).
- pins: In@-3,0  Out@3,0
- box: -3 -1.2 3 1.3
- values: `kind` Kind: low-pass / high-pass / band-pass / notch = low-pass; `f` Frequency [Hz] = 10; `q` Q = 707m

### `sigdelay` Delay
What comes in goes out unchanged, a set time later: a conveyor, a long pipe, a slow network.
- pins: In@-3,0  Out@3,0
- box: -3 -1.2 3 1.3
- values: `T` Delay [s] = 200m

### `sigswitch` Signal Switch
Passes A on while Select is at or above the threshold, otherwise B.
- pins: A@-3,-1  Select@-3,0  B@-3,1  Out@3,0
- box: -3 -1.2 3 1.3
- values: `th` Threshold = 500m

### `sigsat` Saturation
Passes its input on, but never above or below its limits: what every real actuator does.
- pins: In@-3,0  Out@3,0
- box: -3 -1.2 3 1.3
- values: `lo` Lower limit = -1; `hi` Upper limit = 1

### `sigdead` Dead Zone
Nothing comes out until the input is large enough: friction, play in a gear.
- pins: In@-3,0  Out@3,0
- box: -3 -1.2 3 1.3
- values: `w` Half its width = 200m

### `sigquant` Quantizer
Rounds to whole steps: what a converter with few bits does.
- pins: In@-3,0  Out@3,0
- box: -3 -1.2 3 1.3
- values: `q` Step = 100m

### `sigrate` Rate Limiter
Follows its input, but no faster than a set rate: a valve that takes its time.
- pins: In@-3,0  Out@3,0
- box: -3 -1.2 3 1.3
- values: `up` Rises at most [1/s] = 1; `down` Falls at most [1/s] = 1

## Control

### `sigpid` PID Controller
Drives an error to zero: in proportion to it, to its sum over time and to how fast it changes. Set a gain to 0 to leave that part out.
- pins: In@-3,0  Out@3,0
- box: -3 -1.2 3 1.3
- values: `kp` Kp = 2; `ki` Ki [1/s] = 1; `kd` Kd [s] = 0; `N` Derivative filter [rad/s] = 100; `lim` Output limited = false; `lo` Lower limit = 0; `hi` Upper limit = 10

### `sigrelay` On-Off Relay
On above one value, off below another, and in between it stays as it is: a thermostat.
- pins: In@-3,0  Out@3,0
- box: -3 -1.2 3 1.3
- values: `on` On above = 100m; `off` Off below = -100m; `y1` Output when on = 1; `y0` Output when off = 0

### `siglag` First-Order Lag
Follows its input with a delay: after one time constant it is 63 % of the way there. A heater, a tank, an RC filter.
- pins: In@-3,0  Out@3,0
- box: -3 -1.2 3 1.3
- values: `k` Gain = 1; `T` Time constant [s] = 500m

### `sigosc` Second-Order System
A mass on a spring, an RLC circuit: how fast it swings, and how damped it is (below 1 it overshoots).
- pins: In@-3,0  Out@3,0
- box: -3 -1.2 3 1.3
- values: `k` Gain = 1; `wn` Natural frequency [rad/s] = 5; `z` Damping ratio = 300m

### `sigtf` Transfer Function
Any transfer function: write the coefficients from the highest power of s down, like 1, 3, 2 for s² + 3s + 2.
- pins: In@-3,0  Out@3,0
- box: -3 -1.2 3 1.3
- values: `num` Numerator = 1; `den` Denominator = 1, 1, 1

### `sigzoh` Sampler (Hold)
Looks at its input at regular moments and holds what it saw until the next: how a computer sees the world.
- pins: In@-3,0  Out@3,0
- box: -3 -1.2 3 1.3
- values: `Ts` Sample time [s] = 100m

### `sigdtf` Discrete Transfer Function
A digital filter or controller: coefficients from the highest power of z down, worked out once every sample time.
- pins: In@-3,0  Out@3,0
- box: -3 -1.2 3 1.3
- values: `num` Numerator = 0.2, 0; `den` Denominator = 1, -0.8; `Ts` Sample time [s] = 100m

### `encmotor` Motor with Encoder
A DC motor that gives its speed (rad/s) and its angle (rad) as signals, and takes a load torque (N·m) as one.
- pins: +@-4,-1  -@-4,1  Loadtorque@0,3  Speed@4,-1  Angle@4,1
- box: -4 -2 4 3
- values: `r` Winding resistance [Ω] = 1; `l` Winding inductance [H] = 500µ; `k` Motor constant [V·s/rad] = 50m; `j` Rotor inertia [kg·m²] = 100µ; `b` Friction [N·m·s] = 100µ

## Automation

### `plc` PLC
A programmable controller at 24 V. Choose how many digital and analog (0 to 10 V) inputs and outputs it has, and which outputs are relay contacts. Double-tap it to write its program: as a ladder, as function blocks, or as states. It has a screen, four keys and a clock.
- pins: +24V@-11,-6  M@-9,-6  I0.0@-7,-6  I0.1@-5,-6  I0.2@-3,-6  I0.3@-1,-6  I0.4@1,-6  I0.5@3,-6  I0.6@5,-6  I0.7@7,-6  AI0@9,-6  AI1@11,-6  Q0.0@-9,6  Q0.1@-7,6  Q0.2@-5,6  Q0.3@-3,6  Q0.4@-1,6  Q0.5@1,6  Q0.6@3,6  Q0.7@5,6  AQ0@7,6  M@9,6
- box: -13 -6 13 6
- values: `di` Digital inputs = 8; `dq` Digital outputs = 8; `ai` Analog inputs = 2; `aq` Analog outputs = 1; `relay` Relay outputs; `scan` Scan time [s] = 10m; `panel` Screen and keys = true; `clock` Clock at the start; `fast` Clock speed [×] = 1; `dst` Summer time: off / EU / US = off

### `m_tank` Tank
A water tank with pumps that fill it and a valve that empties it, two float switches and a level sensor. It holds 100 litres. Joined from OUT to the next one’s IN, tanks pour into each other.
- pins: PUMP@-10,-5  VALVE@-10,5  LOW@10,2  HIGH@10,-4  LEVEL@10,-7  IN@0,-10  OUT@0,8
- box: -10 -10 10 8
- values: `level` Signals: 24 / 5 / 3.3 = 24; `pumps` Pumps = 1; `fill` Each pump [L/s] = 12; `drain` Valve [L/s] = 8; `use` Always used (leak) [L/s] = 0; `v0` At the start [L] = 20

### `m_belt` Conveyor
Red, black and silver boxes come in at the left. A light barrier (EYE) sees the red and the silver ones, a metal sensor (METAL) the black and the silver ones: a pair at the start, one at each pusher, which takes a box off the belt into its bin, and one at the end. Each bin tells when the set number of boxes is in it (BIN) and how full it is (LEVEL). Joined from OUT to the next one’s IN, conveyors pass on their boxes.
- pins: BELT@-21,4  PUSH1@-8,-7  PUSH2@0,-7  PUSH3@8,-7  EYEIN@-16,-7  METALIN@-13,-7  EYE1@-10,-7  METAL1@-6,-7  EYE2@-2,-7  METAL2@2,-7  EYE3@6,-7  METAL3@10,-7  EYEOUT@13,-7  METALOUT@16,-7  BIN1@-10,9  LEVEL1@-6,9  BIN2@-2,9  LEVEL2@2,9  BIN3@6,9  LEVEL3@10,9  IN@-21,1  OUT@21,1
- box: -21 -7 21 9
- values: `level` Signals: 24 / 5 / 3.3 = 24; `pushers` Pushers = 3; `name1` Bin 1 = red; `at1` Bin 1: signal from [boxes] = 5; `full1` Bin 1: full at [boxes] = 10; `name2` Bin 2 = black; `at2` Bin 2: signal from [boxes] = 5; `full2` Bin 2: full at [boxes] = 10; `name3` Bin 3 = silver; `at3` Bin 3: signal from [boxes] = 5; `full3` Bin 3: full at [boxes] = 10; `name4` Bin 4; `at4` Bin 4: signal from [boxes] = 5; `full4` Bin 4: full at [boxes] = 10; `name5` Bin 5; `at5` Bin 5: signal from [boxes] = 5; `full5` Bin 5: full at [boxes] = 10; `name6` Bin 6; `at6` Bin 6: signal from [boxes] = 5; `full6` Bin 6: full at [boxes] = 10; `range` Bin level output: supply / 10 = supply; `v` Belt speed [m/s] = 500m; `every` A box every [s] = 2.5; `share` Of metal = 400m; `red` Share of red boxes = 1; `black` Share of black boxes = 1; `silver` Share of silver boxes = 1

### `m_lift` Lift
A lift between as many floors as you like: a switch at each floor, a call button at each (tap it), a motor each way, and a door that OPEN and CLOSE move, and that can stop half way. OPENED and CLOSED tell where it is.
- pins: UP@-9,-10  DOWN@-9,-8  OPEN@-9,2  CLOSE@-9,4  F1@9,7  F2@9,1  F3@9,-5  B1@9,5  B2@9,-1  B3@9,-7  CLOSED@-9,8  OPENED@-9,6
- box: -9 -12 9 9
- values: `level` Signals: 24 / 5 / 3.3 = 24; `floors` Floors = 3; `v` Speed [floors/s] = 500m

### `m_cross` Crossing
A crossing with two sets of traffic lights: 1 for the main road (across), 2 for the side road. People cross each road at a light of their own (PR red, PG green), and ask for it with the button WALK (tap it). CAR1 and CAR2 are on while a car waits in that road.
- pins: R1@-8,11  Y1@-6,11  G1@-4,11  R2@12,4  Y2@12,6  G2@12,8  PR1@-12,-6  PG1@-12,-4  PR2@12,-6  PG2@12,-4  CAR2@2,11  WALK1@-12,-8  WALK2@12,-8  CAR1@-10,11
- box: -12 -10 12 11
- values: `level` Signals: 24 / 5 / 3.3 = 24; `q1` Main road: a car every [s] = 1.6; `q2` Side road: a car every [s] = 5

## MPS stations

### `mps1` MPS I: dispenser
The first of five stations. A pusher moves the lowest part out of the magazine, and an arm with a suction cup carries it to the next station. Put parts into the magazine with the buttons in the side panel.
- pins: PUSHEROUT@-19,11  ARMIN@4,11  ARMOUT@7,11  VACUUM@13,11  BLOWOFF@16,11  NOPARTS@-22,-2  PUSHERATIN@-16,11  PUSHERATOUT@-13,11  ARMATIN@1,11  ARMATOUT@10,11  VACUUMOK@19,11  OUT@22,1
- box: -22 -10 22 11
- values: `level` Signals: 24 / 5 / 3.3 = 24; `load` the parts in its magazine at the start = red;black_down;red;silver

### `mps2` MPS II: turnover
Two sensors tell whether a part is there and whether it lies the right way up. If not, a gripper takes it, a lift raises it, and it is turned over by 180°. The arm then carries it to the next station.
- pins: TURNLEFT@-19,-11  TURNRIGHT@-17,-11  GRIP@-10,-11  LIFTUP@-17,11  LIFTDOWN@-14,11  ARMIN@4,11  ARMOUT@7,11  VACUUMIN@13,11  VACUUMOUT@16,11  ATLEFT@-15,-11  ATRIGHT@-13,-11  CLOSED@-8,-11  OPEN@-6,-11  UP@-22,-3  DOWN@-22,1  PART@-6,11  RIGHTWAYUP@-4,11  ARMATIN@1,11  ARMATOUT@10,11  VACUUMOK@19,11  IN@-22,-7  OUT@22,1
- box: -22 -11 22 11
- values: `level` Signals: 24 / 5 / 3.3 = 24; `every` A part every [s] = 2; `red` Share of red parts = 1; `black` Share of black parts = 1; `silver` Share of silver parts = 1; `flip` Upside down = 500m

### `mps3` MPS III: drilling
A rotary table takes each part, 60° at a time, from place to place: 1 it comes in, 2 a probe tests whether its hole is on top, 3 it is clamped and drilled, 4 it is pushed out. Testing, drilling and pushing out can run at the same time.
- pins: TURNTABLE@-10,11  EJECT@-10,-11  TESTDOWN@1,-11  CLAMP@7,-11  DRILLLOWER@10,-11  DRILLRAISE@12,-11  DRILLON@15,-11  TABLEINPOSITION@-3,11  PARTAT1@-15,-11  PARTAT3@-7,-11  HOLEONTOP@4,-11  UP@22,-7  DOWN@22,-4  IN@-22,1  OUT@22,1
- box: -22 -11 22 11
- values: `level` Signals: 24 / 5 / 3.3 = 24; `every` A part every [s] = 2; `red` Share of red parts = 1; `black` Share of black parts = 1; `silver` Share of silver parts = 1; `flip` Upside down = 200m

### `mps4` MPS IV: handling
A gripper on an axis takes the parts and puts them on the slide, or hands them to the next station: the program decides which. A laser and a metal sensor in the gripper tell their colour, two sensors below tell which way up they lie and whether a hole is drilled in them.
- pins: TOPICKUP@-19,-11  TOOUT@-17,-11  GRIPPEROPEN@-10,-11  GRIPPERDOWN@-7,-11  ATPICKUP@-14,-11  ATUP@-5,-11  ATDOWN@-3,-11  LASER@-1,-11  METAL@1,-11  ATSLIDE@3,-11  ATOUT@15,-11  HOLE@-17,11  PART@-14,11  RIGHTWAYUP@-11,11  IN@-22,5  OUT@22,5
- box: -22 -11 22 11
- values: `level` Signals: 24 / 5 / 3.3 = 24; `every` A part every [s] = 2; `red` Share of red parts = 1; `black` Share of black parts = 1; `silver` Share of silver parts = 1; `flip` Upside down = 250m; `drilled` Drilled = 600m

### `mps5` MPS V: sorting
A belt carries the parts to a stopper, where two sensors tell what they are. Then a gate leads each onto its slide; what no gate takes goes on to the last one. A light barrier across the slides sees when one is full. Tap a slide to empty it.
- pins: STOPPERBACK@-8,-11  GATE1OUT@-3,-11  GATE2OUT@5,-11  BELTON@17,-11  PART@-17,-11  METAL@-13,-11  NOTBLACK@-11,-11  GATE1ATIN@-1,-11  GATE1ATOUT@1,-11  GATE2ATIN@7,-11  GATE2ATOUT@9,-11  SLIDEFULL@-5,11  IN@-22,-2
- box: -22 -11 22 11
- values: `level` Signals: 24 / 5 / 3.3 = 24; `every` A part every [s] = 2; `red` Share of red parts = 1; `black` Share of black parts = 1; `silver` Share of silver parts = 1; `flip` Upside down = 0; `v` Belt speed [m/s] = 400m; `clear` A full slide is emptied after [s] = 3

## Three-phase

### `src3` Three-Phase Source
Three sine voltages a third of a cycle apart, star-connected, behind a small impedance. The voltage is between two lines, RMS.
- pins: L1@4,-3  L2@4,-1  L3@4,1  N@4,3
- box: -3 -4 4 4
- values: `v` Line voltage (RMS) [V] = 400; `f` Frequency [Hz] = 50; `phase` Phase [°] = 0; `r` Resistance [Ω] = 20m; `l` Inductance [H] = 100µ

### `sm3` Synchronous Generator
A generator turned by a turbine, with a governor. Alone it sets the frequency; on a grid it keeps step, and its load angle grows with its power.
- pins: L1@4,-3  L2@4,-1  L3@4,1  N@4,3
- box: -3 -4 4 4
- values: `s` Rated power [VA] = 50k; `v` Line voltage (RMS) [V] = 400; `f` Frequency [Hz] = 50; `pm` Turbine power [W] = 30k; `ex` Excitation (%) = 110; `x` Synchronous reactance (%) = 60; `h` Inertia constant [s] = 1; `droop` Governor’s droop (%, 0: none) = 4; `d` Damping = 12

### `line3` Power Line
Three wires of a line or a cable, by its length: resistance and inductance of each wire.
- pins: L1in@-4,-3  L2in@-4,-1  L3in@-4,1  L1out@4,-3  L2out@4,-1  L3out@4,1
- box: -4 -4 4 2
- values: `km` Length (km) = 1; `r` Resistance per km [Ω] = 300m; `l` Inductance per km [H] = 1m

### `xfmr3` Three-Phase Transformer
A three-phase transformer from its nameplate: power, voltages, connection, and the short-circuit voltage.
- pins: 1U@-4,-3  1V@-4,-1  1W@-4,1  2U@4,-3  2V@4,-1  2W@4,1  2N@4,3
- box: -4 -4 4 4
- values: `group` Connection: Dy11 / Yy0 / Yd11 / Dd0 = Dy11; `s` Rated power [VA] = 100k; `v1` First side, between lines [V] = 10k; `v2` Second side, between lines [V] = 400; `uk` Short-circuit voltage (%) = 4; `pk` Copper loss (%) = 1.5; `i0` No-load current (%) = 1; `f` Frequency [Hz] = 50

### `load3` Three-Phase Load
Three equal impedances in star or in delta, from their power and power factor at the rated voltage.
- pins: L1@-4,-3  L2@-4,-1  L3@-4,1  N@-4,3
- box: -4 -4 3 4
- values: `conn` Connection: Star / Delta = Star; `p` Power [W] = 10k; `pf` Power factor = 800m; `v` Line voltage (RMS) [V] = 400; `f` Frequency [Hz] = 50

### `im3` Induction Motor
A squirrel-cage motor from its nameplate, with its start: the inrush current, the torque, and the slip. Swap two of its wires and it turns the other way.
- pins: U@-4,-3  V@-4,-1  W@-4,1
- box: -4 -4 4 2
- values: `p` Rated power [W] = 4k; `v` Line voltage (RMS) [V] = 400; `f` Frequency [Hz] = 50; `pairs` Pole pairs = 2; `n` Rated speed (rpm) = 1.44k; `j` Inertia [kg·m²] = 30m; `kind` Kind of load: Constant torque / Fan or pump = Fan or pump; `load` Load, of its rated torque = 1

### `break3` Three-Pole Breaker
Tap it to close or to open. It opens by itself at once on a short circuit, and after a while when overloaded; each pole breaks when its current passes zero.
- pins: L1in@-4,-3  L2in@-4,-1  L3in@-4,1  L1out@4,-3  L2out@4,-1  L3out@4,1
- box: -4 -4 4 2
- values: `closed` Closed = true; `at` Closes after [s] = 0; `auto` Protection = true; `in` Rated current (RMS) [A] = 32; `mag` Trips at once from (× rated) = 8

### `fault3` Fault
A short circuit between phases or to ground, from a moment on, for as long as it is set to last.
- pins: L1@-4,-3  L2@-4,-1  L3@-4,1
- box: -4 -4 2 2
- values: `kind` Kind of fault: Three phases / Two phases / One phase to ground / Two phases to ground / Three phases to ground = Three phases; `t` Begins at [s] = 100m; `len` Lasts (0: stays) [s] = 0; `r` Resistance [Ω] = 10m

### `meter3` Power Meter
Real, reactive and apparent power, power factor, and the RMS voltage and current of three lines, over whole cycles. With nothing on N it finds the middle of the three by itself.
- pins: L1in@-4,-3  L2in@-4,-1  L3in@-4,1  L1out@4,-3  L2out@4,-1  L3out@4,1  N@-4,3
- box: -4 -4 4 4
- values: `f` Frequency [Hz] = 50

## Annotation

### `netlabel` Net Label
Labels with the same name are connected together (on the same sheet).
- pins: 1@0,0
- box: -0.2 -0.6 2.8 0.6
- values: `name` Net name = N1; `shape` Shape: input / output / bidirectional / tri-state / passive = input

### `text` Text
A note on the schematic: several lines, justified as you like.
- pins: none
- box: -0.2 -0.8 2.5 0.9
- values: `text` Text = Note; `size` Size = 1; `halign` Justify: left / center / right = left; `valign` Vertical: top / middle / bottom = top

### `frame` Frame
A box with a title, to group parts. Hold it by its edge; selected, it has points to drag it to size.
- pins: none
- box: 0 0 20 12
- values: `label` Title = Frame; `w` Width = 20; `h` Height = 12
