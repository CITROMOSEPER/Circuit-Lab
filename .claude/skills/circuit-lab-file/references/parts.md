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

### `soundfile` Sound File
Plays a sound file you choose as a voltage: the sound times the amplitude, plus the offset.
- pins: +@0,-2  -@0,2
- box: -1 -2 1 2
- values: `amp` Amplitude [V] = 1; `offset` DC offset [V] = 0; `speed` Playback speed = 1; `reverse` Reverse = false; `loop` Loop = true; `channel` Channel: mix / left / right = mix; `start` Start at [s] = 0; `stop` Stop at (0: the end) [s] = 0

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
- values: `gain` Open-loop gain = 100k; `gbw` Gain-bandwidth (0: no limit) [Hz] = 1M; `sr` Slew rate (0: no limit) [V/s] = 500k; `vmax` Positive rail [V] = 15; `vmin` Negative rail [V] = -15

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
- pins: IOREF@-13,-9  RESET@-13,-8  3V3@-13,-7  5V@-13,-6  GND@-13,-5  GND@-13,-4  VIN@-13,-3  A0@-13,-2  A1@-13,-1  A2@-13,0  A3@-13,1  A4@-13,2  A5@-13,3  A6@-13,4  A7@-13,5  A8@-13,6  A9@-13,7  A10@-13,8  A11@-13,9  A12@-13,10  A13@-13,11  A14@-13,12  A15@-13,13  SCL@13,-13  SDA@13,-12  AREF@13,-11  GND@13,-10  D13@13,-9  D12@13,-8  D11@13,-7  D10@13,-6  D9@13,-5  D8@13,-4  D7@13,-3  D6@13,-2  D5@13,-1  D4@13,0  D3@13,1  D2@13,2  D1@13,3  D0@13,4  D14@13,5  D15@13,6  D16@13,7  D17@13,8  D18@13,9  D19@13,10  D20@13,11  D21@13,12  5V@-8,-15  D23@-7,-15  D25@-6,-15  D27@-5,-15  D29@-4,-15  D31@-3,-15  D33@-2,-15  D35@-1,-15  D37@0,-15  D39@1,-15  D41@2,-15  D43@3,-15  D45@4,-15  D47@5,-15  D49@6,-15  D51@7,-15  D53@8,-15  GND@9,-15  5V@-8,15  D22@-7,15  D24@-6,15  D26@-5,15  D28@-4,15  D30@-3,15  D32@-2,15  D34@-1,15  D36@0,15  D38@1,15  D40@2,15  D42@3,15  D44@4,15  D46@5,15  D48@6,15  D50@7,15  D52@8,15  GND@9,15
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
- values: `bits` Bus width = 4; `fan` Fan-out = 4; `split` Bits per branch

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
- values: `op` Operation: add / subtract / multiply / divide / minimum / maximum / square root = add; `format` Format: single / half = single

### `fpcmp` FP Comparator
Compares two floating-point numbers (not-a-number: none of them).
- pins: A@-4,-2  B@-4,0  >@4,-2  =@4,0  <@4,2
- box: -4 -3 4 3
- values: `format` Format: single / half = single

### `int2fp` Integer to FP
Turns an integer into a floating-point number.
- pins: A@-4,0  Y@4,0
- box: -4 -1 4 1
- values: `bits` Integer bits = 8; `signed` Numbers: unsigned / signed = signed; `format` Format: single / half = single

### `fp2int` FP to Integer
Turns a floating-point number into an integer (rounded toward zero, clamped).
- pins: A@-4,0  Y@4,0
- box: -4 -1 4 1
- values: `bits` Integer bits = 8; `signed` Numbers: unsigned / signed = signed; `format` Format: single / half = single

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
- values: `bits` Data bits = 4; `max` Maximum value = 0; `dir` Direction: up / down = up

### `shiftreg` Shift Register
On each rising clock (while SH is 1 or not wired) its stages move along by one, D coming in at Q0.
- pins: D@-4,-3  SH@-4,-1  CLK@-4,1  Q0@4,-3  Q1@4,-2  Q2@4,-1  Q3@4,0  Q4@4,1  Q5@4,2  Q6@4,3  Q7@4,4  CLR@0,7
- box: -4 -4 4 7
- values: `bits` Data bits = 1; `stages` Stages = 8

### `ram` RAM
Q is the word at address A while OE is 1 (or not wired; at 0 it floats); on a rising clock while WE is 1 it stores D there. CLR clears it. Contents… shows and edits its words.
- pins: A@-4,-4  D@-4,-2  WE@-4,0  OE@-4,2  CLK@-4,4  Q@4,0  CLR@0,7
- box: -4 -5 4 7
- values: `addr` Address bits = 4; `bits` Data bits = 8

### `rom` ROM
Read-only memory: Q is the word at address A. Contents… shows and edits its words.
- pins: A@-4,0  Q@4,0
- box: -4 -1 4 1
- values: `addr` Address bits = 4; `bits` Data bits = 8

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
