# The app's own examples, as recipes' parts

Written from the app (`python scripts/make.py --refs`). Circuits known to work, to copy from and adapt. Each is the `parts` of a recipe.

### Astable multivibrator (Oscillators)
Two transistors take turns blinking LEDs.
```
Q1 npn B=N1 C=N2 E=GND
Q2 npn B=N3 C=N4 E=GND
R1 resistor 1=VCC 2=N5 r=470
D1 led A=N5 K=N2
R2 resistor 1=VCC 2=N6 r=470
D2 led A=N6 K=N4 color=green
R3 resistor 1=VCC 2=N1 r=47k
R4 resistor 1=VCC 2=N3 r=47k
C1 capacitor 1=N2 2=N3 c=10µ
C2 capacitor 1=N1 2=N4 c=15µ
V1 rail +=VCC v=9
```
settings: dt 0.00005, rate 0.6

### LED and switch (Basics)
The hello-world of electronics.
```
V1 dc +=N1 -=GND v=9
S1 switch 1=N1 2=N2 closed=true
R1 resistor 1=N2 2=N3 r=470
D1 led A=N3 K=GND color=blue vf=3
```
settings: dt 0.000005, rate 0.003

### Voltage divider (Basics)
Two resistors split a voltage.
```
V1 dc +=N1 -=GND v=9
R1 resistor 1=N1 2=N2 r=1k
R2 resistor 1=N2 2=GND r=2k
VM1 voltmeter +=N2 -=GND
```
settings: dt 0.000005, rate 0.003

### Wheatstone bridge (Basics)
Turn the potentiometer until the meter reads zero.
```
V1 dc +=N1 -=GND v=5
R1 resistor 1=N1 2=N2 r=1k
R2 resistor 1=N2 2=GND r=2k
VM1 voltmeter +=N2 -=N3
RV1 pot 1=GND 2=N1 W=N3 r=3k
```
settings: dt 0.000005, rate 0.003

### RC charge & discharge (Basics)
Flip the switch and watch the capacitor charge.
```
V1 dc +=N1 -=GND v=5
S1 spdt COM=N2 A=N1 B=GND
R1 resistor 1=N2 2=N3 r=1k
C1 capacitor 1=N3 2=GND c=100µ
```
settings: dt 0.00005, rate 0.12

### RLC ringing (Basics)
A pulse excites a damped series resonance (~500 Hz).
```
V1 ac +=N1 -=GND wave=pulse f=100
R1 resistor 1=N1 2=N2 r=10
L1 inductor 1=N2 2=N3 l=10m
C1 capacitor 1=N3 2=GND c=10µ
```
settings: dt 0.000002, rate 0.0048

### Half-wave rectifier (Power)
A diode and a smoothing capacitor turn AC into DC.
```
V1 ac +=N1 -=GND amp=10
D1 diode A=N1 K=N2
C1 capacitor 1=N2 2=GND c=100µ
R1 resistor 1=N2 2=GND r=1k
```
settings: dt 0.00001, rate 0.012

### Bridge rectifier (Power)
Mains transformer and a full-wave diode bridge.
```
V1 ac +=N1 -=GND amp=325
T1 transformer P1=N1 P2=GND S1=N2 S2=N3 l=10 ratio=50m
D1 diode A=N2 K=N4
D2 diode A=N3 K=N4
D3 diode A=GND K=N2
D4 diode A=GND K=N3
C1 capacitor 1=N4 2=GND c=47µ
R1 resistor 1=N4 2=GND r=1k
```
settings: dt 0.00002, rate 0.03

### Zener regulator (Power)
The output stays at 5.6 V while the input swings.
```
V1 ac +=N1 -=GND amp=3 f=100 offset=12
R1 resistor 1=N1 2=N2 r=330
D1 zener A=GND K=N2 vz=5.6
R2 resistor 1=N2 2=GND r=1k
```
settings: dt 0.00001, rate 0.009

### Boost converter (Power)
A coil and a fast switch make 12 V out of 5 V.
```
V1 rail +=VCC v=5
L1 inductor 1=VCC 2=N1 l=1m
M1 nmos G=N2 D=N1 S=GND k=2
V2 ac +=N2 -=GND wave=pulse f=50k duty=600m
D1 diode A=N1 K=N3
C1 capacitor 1=N3 2=GND c=4.7µ
R1 resistor 1=N3 2=GND r=100
```
settings: dt 5e-7, rate 0.0006

### Relay driver (Power)
A small current through the button switches a 12 V lamp.
```
V1 rail +=VCC v=5
S1 button 1=VCC 2=N1
R1 resistor 1=N1 2=N2 r=1k
Q1 npn B=N2 C=N3 E=GND
K1 relay A1=VCC2 A2=N3 COM=VCC3 NO=N4
D1 diode A=N3 K=VCC2
V2 rail +=VCC2 v=5
LA1 lamp 1=N4 2=GND
V3 rail +=VCC3 v=12
```
settings: dt 0.00002, rate 0.12

### MOSFET switch (Transistors)
A clock drives an N-MOSFET that switches an LED.
```
CLK1 clock Y=N1 f=2
M1 nmos G=N1 D=N2 S=GND
D1 led A=N3 K=N2 color=yellow
R1 resistor 1=VCC 2=N3 r=220
V1 rail +=VCC v=5
```
settings: dt 0.0001, rate 0.48

### Common-emitter amplifier (Transistors)
One transistor amplifies 5 mV about 130 times.
```
V1 ac +=N1 -=GND amp=5m f=1k
C1 capacitor 1=N1 2=N2 c=1µ
R1 resistor 1=VCC 2=N2 r=47k
R2 resistor 1=N2 2=GND r=10k
Q1 npn B=N2 C=N3 E=N4
R3 resistor 1=VCC 2=N3 r=2.2k
R4 resistor 1=N4 2=GND r=470
C2 capacitor 1=N4 2=GND c=22µ
C3 capacitor 1=N3 2=N5 c=1µ
R5 resistor 1=N5 2=GND r=10k
V2 rail +=VCC v=12
```
settings: dt 0.00001, rate 0.012

### JFET amplifier (Transistors)
A JFET biases itself, and takes almost no current from its input.
```
V1 ac +=N1 -=GND amp=200m f=1k
C1 capacitor 1=N1 2=N2 c=10n
R1 resistor 1=N2 2=GND r=1M
J1 njf G=N2 D=N3 S=N4
R2 resistor 1=VCC 2=N3 r=1.5k
R3 resistor 1=N4 2=GND r=330
C2 capacitor 1=N4 2=GND c=22µ
C3 capacitor 1=N3 2=N5 c=100n
R4 resistor 1=N5 2=GND r=100k
V2 rail +=VCC v=15
```
settings: dt 0.00001, rate 0.012

### Differential pair (Transistors)
Amplifies the difference of its two inputs: the heart of an op-amp.
```
V1 ac +=N1 -=GND amp=20m f=1k
Q1 npn B=N1 C=N2 E=N3
Q2 npn B=GND C=N4 E=N3
R1 resistor 1=VCC 2=N2 r=10k
R2 resistor 1=VCC 2=N4 r=10k
R3 resistor 1=N3 2=VCC2 r=10k
V2 rail +=VCC v=12
V3 rail +=VCC2 v=-12
```
settings: dt 0.000005, rate 0.003

### Push-pull output stage (Transistors)
Near zero neither transistor conducts: that gap is crossover distortion.
```
V1 ac +=N1 -=GND amp=3 f=1k
Q1 npn B=N1 C=VCC E=N2
Q2 pnp B=N1 C=VCC2 E=N2
R1 resistor 1=N2 2=GND r=100
V2 rail +=VCC v=9
V3 rail +=VCC2 v=-9
```
settings: dt 0.000002, rate 0.003

### CMOS inverter (Transistors)
Two MOSFETs make a NOT gate. Click the input.
```
IN1 logicin Y=N1 label=A
M1 pmos G=N1 D=N2 S=VCC
M2 nmos G=N1 D=N2 S=GND
V1 rail +=VCC v=5
OUT1 logicout A=N2 label=Y
```
settings: dt 1e-7, rate 0.00006

### Inverting amplifier (Op-amps)
Op-amp with a gain of −4.7.
```
V1 ac +=N1 -=GND amp=1 f=1k
R1 resistor 1=N1 2=N2 r=1k
R2 resistor 1=N2 2=N3 r=4.7k
U1 opamp -=N2 +=GND out=N3
R3 resistor 1=N3 2=GND r=10k
```
settings: dt 0.000002, rate 0.0012

### Gain and bandwidth (Op-amps)
With a gain of 100, a 1 MHz op-amp is only good to 10 kHz. Try an AC sweep.
```
V1 ac +=N1 -=GND amp=50m f=10k
U1 opamp -=N2 +=N1 out=N3
R1 resistor 1=GND 2=N2 r=1k
R2 resistor 1=N2 2=N3 r=99k
R3 resistor 1=N3 2=GND r=10k
```
settings: dt 5e-7, rate 0.0003

### Slew rate (Op-amps)
An output that moves 0.5 V/µs turns a fast square wave into slopes.
```
V1 ac +=N1 -=GND wave=square f=20k
U1 opamp -=N2 +=N1 out=N2
R1 resistor 1=N2 2=GND r=10k
```
settings: dt 2e-7, rate 0.00012

### Integrator (Op-amps)
Adds up its input over time: a square wave becomes a triangle.
```
V1 ac +=N1 -=GND wave=square amp=1 f=1k
R1 resistor 1=N1 2=N2 r=10k
C1 capacitor 1=N2 2=N3 c=10n
R2 resistor 1=N2 2=N3 r=1M
U1 opamp -=N2 +=GND out=N3
```
settings: dt 0.000002, rate 0.0048

### Schmitt trigger (Op-amps)
Switches at one voltage going up and at another going down.
```
V1 ac +=N1 -=GND wave=triangle f=100
U1 opamp -=N1 +=N2 out=N3 vmax=10 vmin=-10
R1 resistor 1=N2 2=N3 r=10k
R2 resistor 1=N2 2=GND r=4.7k
```
settings: dt 0.00001, rate 0.012

### 555 oscillator (Oscillators)
The classic timer chip blinks an LED.
```
U1 timer555 TRIG=N1 THR=N1 DIS=N2 OUT=N3 CTRL=N4 VCC=VCC RESET=VCC GND=GND
C1 capacitor 1=N1 2=GND c=10µ
V1 rail +=VCC v=5
R1 resistor 1=VCC 2=N2 r=1k
R2 resistor 1=N2 2=N1 r=47k
C2 capacitor 1=N4 2=GND c=10n
R3 resistor 1=N3 2=N5 r=330
D1 led A=N5 K=GND color=orange
```
settings: dt 0.0001, rate 0.48

### Relaxation oscillator (Oscillators)
A capacitor charges until the op-amp flips, over and over.
```
C1 capacitor 1=N1 2=GND c=100n
U1 opamp -=N1 +=N2 out=N3
R1 resistor 1=N1 2=N3 r=10k
R2 resistor 1=N2 2=N3 r=10k
R3 resistor 1=N2 2=GND r=10k
```
settings: dt 0.000005, rate 0.006

### Wien bridge oscillator (Oscillators)
A sine wave grows out of almost nothing, at 1.6 kHz.
```
U1 opamp -=N1 +=N2 out=N3
R1 resistor 1=GND 2=N1 r=10k
R2 resistor 1=N1 2=N3 r=21k
R3 resistor 1=N2 2=N4 r=10k
C1 capacitor 1=N4 2=N3 c=10n
R4 resistor 1=N2 2=GND r=10k
C2 capacitor 1=N2 2=GND c=10n
```
settings: dt 0.00001, rate 0.012

### Sallen–Key low-pass (Filters)
Passes what is below 1.1 kHz. Try an AC sweep.
```
V1 ac +=N1 -=GND amp=1 f=1k
R1 resistor 1=N1 2=N2 r=10k
R2 resistor 1=N2 2=N3 r=10k
C1 capacitor 1=N3 2=GND c=10n
C2 capacitor 1=N2 2=N4 c=20n
U1 opamp -=N4 +=N3 out=N4
R3 resistor 1=N4 2=GND r=10k
```
settings: dt 0.000005, rate 0.003

### Twin-T notch (Filters)
Lets everything through but 159 Hz. Try an AC sweep.
```
V1 ac +=N1 -=GND amp=1 f=159
R1 resistor 1=N1 2=N2 r=10k
R2 resistor 1=N2 2=N3 r=10k
C1 capacitor 1=N2 2=GND c=200n
C2 capacitor 1=N1 2=N4 c=100n
C3 capacitor 1=N4 2=N3 c=100n
R3 resistor 1=N4 2=GND r=5k
R4 resistor 1=N3 2=GND r=1M
```
settings: dt 0.00002, rate 0.018

### Half adder (Logic)
XOR + AND add two bits. Click the inputs.
```
IN1 logicin Y=N1 label=A
IN2 logicin Y=N2 label=B
U1 xor A=N1 B=N2 Y=N3
U2 and A=N1 B=N2 Y=N4
OUT1 logicout A=N3 label=Sum
OUT2 logicout A=N4 label=Carry
```
settings: dt 0.00001, rate 0.006

### Full adder (Logic)
Adds two bits and the carry from the digit before.
```
IN1 logicin Y=N1 high=true label=A
IN2 logicin Y=N2 high=true label=B
IN3 logicin Y=N3 label=Carry in
U1 xor A=N1 B=N2 Y=N4
U2 xor A=N4 B=N3 Y=N5
U3 and A=N4 B=N3 Y=N6
U4 and A=N1 B=N2 Y=N7
U5 or A=N6 B=N7 Y=N8
OUT1 logicout A=N5 label=Sum
OUT2 logicout A=N8 label=Carry
```
settings: dt 0.00001, rate 0.006

### SR latch from NAND gates (Logic)
Two NAND gates remember which input was last at 0.
```
IN1 logicin Y=N1 high=true label=S
IN2 logicin Y=N2 high=true label=R
U1 nand A=N1 B=N3 Y=N4
U2 nand A=N4 B=N2 Y=N3
OUT1 logicout A=N4 label=Q
OUT2 logicout A=N3 label=Q̅
```
settings: dt 0.00001, rate 0.006

### Counter with display (Logic)
Counts from 0 to 9 on a 7-segment display.
```
CLK1 clock Y=N1 f=2
U1 counter CLK=N1 Q=N2 max=9
X1 splitter bus=N2 0=N3 1=N4 2=N5 3=N6
U2 bcd7 A=N3 B=N4 C=N5 D=N6 a=N7 b=N8 c=N9 d=N10 e=N11 f=N12 g=N13
DS1 seg7 a=N7 b=N8 c=N9 d=N10 e=N11 f=N12 g=N13 CC=N14
R1 resistor 1=N14 2=GND r=100
```
settings: dt 0.0001, rate 0.48

### Delay timers (Logic)
On delay, off delay and both, on one input. Click it.
```
IN1 logicin Y=N1 label=IN
KT1 delaytimer IN=N1 OUT=N2
OUT1 logicout A=N2
KT2 delaytimer IN=N1 OUT=N3 mode=off delay
OUT2 logicout A=N3
KT3 delaytimer IN=N1 OUT=N4 mode=on-off delay
OUT3 logicout A=N4
```
settings: dt 0.001, rate 0.96

### Staircase light (Logic)
Press the button: the lamp goes out by itself 3 seconds later.
```
V1 rail +=VCC v=5
S1 button 1=VCC 2=N1
R1 resistor 1=N1 2=GND r=10k
KT1 delaytimer IN=N1 OUT=N2 mode=off delay toff=3
M1 nmos G=N2 D=N3 S=GND k=2
LA1 lamp 1=VCC2 2=N3
V2 rail +=VCC2 v=12
```
settings: dt 0.001, rate 0.96

### Two tones beating (Simulation types)
Time domain: 1 kHz and 1.1 kHz in series grow and fade together, a hundred times a second.
```
V1 ac +=N1 -=GND amp=1 f=1k
V2 ac +=N2 -=N1 amp=1 f=1.1k
R1 resistor 1=N2 2=GND r=1k
```
settings: dt 0.000005, rate 0.003

### Bias point (Simulation types)
DC operating point: where a transistor amplifier rests without a signal. Every voltage and current is on the circuit.
```
R1 resistor 1=VCC 2=N1 r=47k
R2 resistor 1=N1 2=GND r=10k
Q1 npn B=N1 C=N2 E=N3
R3 resistor 1=VCC 2=N2 r=2.2k
R4 resistor 1=N3 2=GND r=470
V1 rail +=VCC v=12
```
settings: dt 0.00001, rate 0.012

### Phasors of a series circuit (Simulation types)
AC phasors: amplitude and angle at one frequency. At 1.59 kHz the coil and the capacitor cancel out: try it in the bar.
```
V1 ac +=N1 -=GND f=1k
R1 resistor 1=N1 2=N2 r=100
L1 inductor 1=N2 2=N3 l=10m
C1 capacitor 1=N3 2=GND c=1µ
```
settings: dt 0.000005, rate 0.003

### Zener curve (Simulation types)
DC sweep: the source goes from −3 to 12 V, and the Zener diode holds the output at 5.1 V.
```
V1 dc +=N1 -=GND v=9
R1 resistor 1=N1 2=N2 r=220
D1 zener A=GND K=N2 vz=5.1
```
settings: dt 0.00001, rate 0.012

### Band-pass curve (Simulation types)
AC sweep: a Bode plot of a series coil and capacitor, which let only what is near 1 kHz through.
```
V1 ac +=N1 -=GND amp=1 f=1k
L1 inductor 1=N1 2=N2 l=100m
C1 capacitor 1=N2 2=N3 c=253n
R1 resistor 1=N3 2=GND r=220
```
settings: dt 0.000005, rate 0.003

### Damping, step by step (Simulation types)
Parameter sweep: the same step with R1 from 20 to 400 Ω, from ringing to creeping.
```
V1 ac +=N1 -=GND wave=square amp=2.5 f=250 offset=2.5
R1 resistor 1=N1 2=N2 r=100
L1 inductor 1=N2 2=N3 l=10m
C1 capacitor 1=N3 2=GND c=1µ
```
settings: dt 0.000002, rate 0.0012

### Two hundred filters (Simulation types)
Monte Carlo: how far the cut-off of a low-pass is off with 5% resistors and 10% capacitors, and how many stay from 1.5 to 1.7 kHz.
```
V1 ac +=N1 -=GND amp=1 f=1k
R1 resistor 1=N1 2=N2 r=1k
C1 capacitor 1=N2 2=GND c=100n
```
settings: dt 0.000005, rate 0.003

### Insulation resistance (Lab exercises: insulators)
500 V on glass and on polyester for ten minutes. Read the currents after 1 and 10 minutes: their ratio is the polarization index.
```
V1 dc +=N1 -=GND v=500
S1 switch 1=N1 2=N2 closed=true
IS1 insulator 1=N2 2=N3 d=2.85
AM1 ammeter +=N3 -=GND
IS2 insulator 1=N2 2=N4 mat=pet d=1.45
AM2 ammeter +=N4 -=GND
```
settings: dt 0.02, rate 10

### Surface resistance (Lab exercises: insulators)
A comb of tracks is many squares in parallel: what is measured, times their number, is the resistance of one square.
```
V1 dc +=N1 -=GND v=100
IS1 insulator 1=N1 2=N2 mat=pi how=comb sq=630
AM1 ammeter +=N2 -=GND
V2 dc +=N3 -=GND v=100
IS2 insulator 1=N3 2=N4 mat=fr4 how=comb
AM2 ammeter +=N4 -=GND
```
settings: dt 0.0001, rate 0.06

### Permittivity and loss factor (Lab exercises: insulators)
Phasors at 100 kHz: the same head with a sample in it and with air. The ratio of the currents, less the head’s own capacitance, is the permittivity.
```
V1 ac +=N1 -=GND amp=1 f=100k
IS1 insulator 1=N1 2=N2 mat=fr4
C1 capacitor 1=N1 2=N2 c=21.5p
AM1 ammeter +=N2 -=GND
C2 capacitor 1=N1 2=N3 c=37.6p
C3 capacitor 1=N1 2=N3 c=21.5p
AM2 ammeter +=N3 -=GND
```
settings: dt 1e-7, rate 0.00006

### Ceramic capacitors by frequency (Lab exercises: insulators)
AC sweep from 100 Hz to 5 MHz against a perfect capacitor: type I stays, type II loses some capacitance in every decade.
```
V1 ac +=N1 -=GND amp=1 f=100k
IS1 insulator 1=N1 2=N2 mat=cer1 d=500m area=200m
C1 capacitor 1=N2 2=GND c=30p
R1 resistor 1=N2 2=GND r=1G
IS2 insulator 1=N1 2=N3 mat=cer2 d=500m area=100m
C2 capacitor 1=N3 2=GND c=354p
R2 resistor 1=N3 2=GND r=1G
```
settings: dt 1e-7, rate 0.00006

### Blink (Arduino, code)
The first program of every Arduino. Double-tap the board to change it.
```
A1 uno GND=GND GND=GND GND=GND D13=N1
R1 resistor 1=N1 2=N2 r=330
D1 led A=N2 K=GND
```
settings: dt 0.0001, rate 1

### Button and LED (Arduino, code)
Each press switches the LED. The serial monitor counts them.
```
A1 uno GND=GND GND=GND GND=GND D13=N1 D2=N2
R1 resistor 1=N1 2=N3 r=330
D1 led A=N3 K=GND color=green
S1 button 1=N2 2=GND
```
settings: dt 0.0001, rate 1

### Dimmer (Arduino, code)
analogRead and analogWrite: the knob sets the brightness by PWM.
```
A1 uno 5V=N1 GND=GND GND=GND A0=N2 GND=GND D9=N3
RV1 pot 1=GND 2=N1 W=N2 pos=600m
R1 resistor 1=N3 2=N4 r=330
D1 led A=N4 K=GND color=blue vf=3
```
settings: dt 0.0001, rate 1

### Servo and knob (Arduino, code)
The servo follows the potentiometer, with the Servo library.
```
A1 uno 5V=5V GND=GND GND=GND A0=N1 GND=GND D9=N2
RV1 pot 1=GND 2=5V W=N1 pos=700m
SV1 servo SIG=N2 5V=5V GND=GND
```
settings: dt 0.0001, rate 1

### Distance meter (Arduino, code)
An ultrasonic sensor and an LCD. Select the sensor to move the obstacle.
```
A1 uno 5V=5V GND=GND GND=GND A4=N1 A5=N2 SCL=N2 SDA=N1 GND=GND D7=N3 D6=N4
US1 ultrasonic VCC=5V TRIG=N3 ECHO=N4 GND=GND dist=42
LCD1 lcd GND=GND VCC=5V SDA=N1 SCL=N2 wiring=I²C (4 wires)
```
settings: dt 0.0001, rate 1

### Weather station (Arduino, code)
A Nano shows a DHT22’s temperature and humidity on an OLED.
```
A1 nano A4=N1 A5=N2 5V=5V RESET=N3 GND=GND D2=N4 GND=GND RESET=N3
DHT1 dht VCC=5V DATA=N4 GND=GND temp=21.5 hum=48
OLED1 oled GND=GND VCC=5V SCL=N2 SDA=N1
```
settings: dt 0.0001, rate 1

### Wi-Fi thermometer (Arduino, code)
An Uno with a web page: select the Wi-Fi module and choose Web page to read the temperature and switch the light.
```
A1 uno 5V=5V GND=GND GND=GND GND=GND D9=N1 D7=DATA D3=ESP RX D2=ESP TX
WF1 wifimodule VCC=5V GND=GND TXD=ESP TX RXD=ESP RX
R1 resistor 1=N1 2=N2 r=330
D1 led A=N2 K=GND color=yellow
DHT1 dht VCC=5V DATA=DATA GND=GND temp=21.5 hum=48
```
settings: dt 0.0001, rate 1

### Rainbow (Arduino, code)
Eight LEDs on one wire. The sketch has three files: see the tabs.
```
A1 nano 5V=5V RESET=N1 GND=GND D6=N2 GND=GND RESET=N1
PX1 neopixel DIN=N2 5V=5V GND=GND
```
settings: dt 0.0001, rate 1

### Motion alarm (Arduino, code)
Click the motion sensor to set off the siren.
```
A1 uno 5V=5V GND=GND GND=GND GND=GND D4=N1 D2=N2
PIR1 pir VCC=5V OUT=N2 GND=GND
BZ1 buzzer_a 1=N1 2=GND
```
settings: dt 0.0001, rate 1

### Night light (Arduino in blocks, blocks)
Double-tap the board to see its blocks. Make it dark on the light sensor.
```
A1 uno 5V=5V GND=GND GND=GND A0=N1 GND=GND D13=N2
R1 ldr 1=5V 2=N1
R2 resistor 1=N1 2=GND r=10k
R3 resistor 1=N2 2=N3 r=330
D1 led A=N3 K=GND color=yellow
```
settings: dt 0.0001, rate 1

### Servo sweep (Arduino in blocks, blocks)
A loop with a variable turns the servo there and back.
```
A1 uno 5V=5V GND=GND GND=GND GND=GND D9=N1
SV1 servo SIG=N1 5V=5V GND=GND
```
settings: dt 0.0001, rate 1

### Three things at once (Arduino in blocks, blocks)
Two lights blink, each at its own pace, and the button switches the third. Nothing waits for the others.
```
A1 uno GND=GND GND=GND GND=GND D13=N1 D10=N2 D7=N3 D2=N4
R1 resistor 1=N1 2=N5 r=220
D1 led A=N5 K=GND
R2 resistor 1=N2 2=N6 r=220
D2 led A=N6 K=GND color=green
R3 resistor 1=N3 2=N7 r=220
D3 led A=N7 K=GND color=blue
S1 button 1=N4 2=GND
```
settings: dt 0.0001, rate 1

### Melody from a list (Arduino in blocks, blocks)
The notes are the numbers of a list, played one after another. Turn your sound on.
```
A1 uno GND=GND GND=GND GND=GND D8=N1
R1 resistor 1=N1 2=N2 r=150
LS1 speaker 1=N2 2=GND vfs=250m
```
settings: dt 0.0001, rate 1

### Reaction game (Arduino in blocks, blocks)
Press the button as soon as the light goes on: the serial monitor says how fast you were.
```
A1 uno GND=GND GND=GND GND=GND D13=N1 D2=N2
R1 resistor 1=N1 2=N3 r=330
D1 led A=N3 K=GND color=green
S1 button 1=N2 2=GND
```
settings: dt 0.0001, rate 1

### Room thermometer (Arduino in blocks, blocks)
Temperature and humidity on an LCD, read every two seconds. Change them on the sensor.
```
A1 uno 5V=5V GND=GND GND=GND A4=N1 A5=N2 SCL=N2 SDA=N1 GND=GND D7=N3
DHT1 dht VCC=5V DATA=N3 GND=GND temp=22.5 hum=48
LCD1 lcd GND=GND VCC=5V SDA=N1 SCL=N2 wiring=I²C (4 wires)
```
settings: dt 0.0001, rate 1

### Scrolling text (Arduino Mega, code)
Sixteen pins drive 64 LEDs, a column at a time, each through a transistor: two whole ports are written at once. Change the text in the code.
```
A1 mega 5V=N1 GND=GND GND=GND GND=GND 5V=N1 D23=R2 D25=R4 D27=R6 D29=R8 D31=T7 D33=T5 D35=T3 D37=T1 GND=GND 5V=N1 D22=R1 D24=R3 D26=R5 D28=R7 D30=T8 D32=T6 D34=T4 D36=T2 GND=GND
DS1 ledmatrix R1=N2 R2=N3 R3=N4 R4=N5 R5=N6 R6=N7 R7=N8 R8=N9 C1=C1 C2=C2 C3=C3 C4=C4 C5=C5 C6=C6 C7=C7 C8=C8 rows=8 cols=8
M1 nmos G=T1 D=C1 S=GND
R1 resistor 1=R1 2=N2 r=100
M2 nmos G=T2 D=C2 S=GND
R2 resistor 1=R2 2=N3 r=100
M3 nmos G=T3 D=C3 S=GND
R3 resistor 1=R3 2=N4 r=100
M4 nmos G=T4 D=C4 S=GND
R4 resistor 1=R4 2=N5 r=100
M5 nmos G=T5 D=C5 S=GND
R5 resistor 1=R5 2=N6 r=100
M6 nmos G=T6 D=C6 S=GND
R6 resistor 1=R6 2=N7 r=100
M7 nmos G=T7 D=C7 S=GND
R7 resistor 1=R7 2=N8 r=100
M8 nmos G=T8 D=C8 S=GND
R8 resistor 1=R8 2=N9 r=100
```
settings: dt 0.001, rate 1

### Eight knobs, eight lights (Arduino Mega, code)
Eight analog inputs (A8 to A15) dim eight LEDs on eight PWM pins (2 to 9): more than an Uno has.
```
A1 mega 5V=5V GND=GND GND=GND A8=A8 A9=A9 A10=A10 A11=A11 A12=A12 A13=A13 A14=A14 A15=A15 GND=GND D9=D9 D8=D8 D7=D7 D6=D6 D5=D5 D4=D4 D3=D3 D2=D2 5V=5V GND=GND 5V=5V GND=GND
RV1 pot 1=GND 2=5V W=A8 pos=111m
R1 resistor 1=D2 2=N1 r=330
D1 led A=N1 K=GND
RV2 pot 1=GND 2=5V W=A9 pos=222m
R2 resistor 1=D3 2=N2 r=330
D2 led A=N2 K=GND color=orange
RV3 pot 1=GND 2=5V W=A10 pos=333m
R3 resistor 1=D4 2=N3 r=330
D3 led A=N3 K=GND color=yellow
RV4 pot 1=GND 2=5V W=A11 pos=444m
R4 resistor 1=D5 2=N4 r=330
D4 led A=N4 K=GND color=green
RV5 pot 1=GND 2=5V W=A12 pos=556m
R5 resistor 1=D6 2=N5 r=330
D5 led A=N5 K=GND color=blue
RV6 pot 1=GND 2=5V W=A13 pos=667m
R6 resistor 1=D7 2=N6 r=330
D6 led A=N6 K=GND color=white
RV7 pot 1=GND 2=5V W=A14 pos=778m
R7 resistor 1=D8 2=N7 r=330
D7 led A=N7 K=GND
RV8 pot 1=GND 2=5V W=A15 pos=889m
R8 resistor 1=D9 2=N8 r=330
D8 led A=N8 K=GND color=green
```
settings: dt 0.0001, rate 1

### Step sequencer (Arduino Mega, code)
Sixteen buttons and sixteen lights, each on a pin of its own. A button puts a note on its step or takes it away; the knobs set the tempo and the note. Turn your sound on.
```
A1 mega 5V=5V GND=GND GND=GND A0=A0 A1=A1 GND=GND D9=N1 5V=5V D23=23 D25=25 D27=27 D29=29 D31=31 D33=33 D35=35 D37=37 D39=39 D41=41 D43=43 D45=45 D47=47 D49=49 D51=51 D53=53 GND=GND 5V=5V D22=22 D24=24 D26=26 D28=28 D30=30 D32=32 D34=34 D36=36 D38=38 D40=40 D42=42 D44=44 D46=46 D48=48 D50=50 D52=52 GND=GND
R1 resistor 1=22 2=N2 r=330
D1 led A=N2 K=GND
S1 button 1=38 2=GND
R2 resistor 1=23 2=N3 r=330
D2 led A=N3 K=GND
S2 button 1=39 2=GND
R3 resistor 1=24 2=N4 r=330
D3 led A=N4 K=GND
S3 button 1=40 2=GND
R4 resistor 1=25 2=N5 r=330
D4 led A=N5 K=GND
S4 button 1=41 2=GND
R5 resistor 1=26 2=N6 r=330
D5 led A=N6 K=GND color=yellow
S5 button 1=42 2=GND
R6 resistor 1=27 2=N7 r=330
D6 led A=N7 K=GND color=yellow
S6 button 1=43 2=GND
R7 resistor 1=28 2=N8 r=330
D7 led A=N8 K=GND color=yellow
S7 button 1=44 2=GND
R8 resistor 1=29 2=N9 r=330
D8 led A=N9 K=GND color=yellow
S8 button 1=45 2=GND
R9 resistor 1=30 2=N10 r=330
D9 led A=N10 K=GND color=green
S9 button 1=46 2=GND
R10 resistor 1=31 2=N11 r=330
D10 led A=N11 K=GND color=green
S10 button 1=47 2=GND
R11 resistor 1=32 2=N12 r=330
D11 led A=N12 K=GND color=green
S11 button 1=48 2=GND
R12 resistor 1=33 2=N13 r=330
D12 led A=N13 K=GND color=green
S12 button 1=49 2=GND
R13 resistor 1=34 2=N14 r=330
D13 led A=N14 K=GND color=blue
S13 button 1=50 2=GND
R14 resistor 1=35 2=N15 r=330
D14 led A=N15 K=GND color=blue
S14 button 1=51 2=GND
R15 resistor 1=36 2=N16 r=330
D15 led A=N16 K=GND color=blue
S15 button 1=52 2=GND
R16 resistor 1=37 2=N17 r=330
D16 led A=N17 K=GND color=blue
S16 button 1=53 2=GND
RV1 pot 1=GND 2=5V W=A0 pos=600m
RV2 pot 1=GND 2=5V W=A1
BZ1 buzzer_a 1=N1 2=GND
```
settings: dt 0.001, rate 1

### Chasing lights (Mega in blocks, blocks)
Sixteen LEDs on pins 22 to 37: a loop with a variable is enough for all of them.
```
A1 mega 5V=N1 GND=GND GND=GND GND=GND 5V=N1 D23=23 D25=25 D27=27 D29=29 D31=31 D33=33 D35=35 D37=37 GND=GND 5V=N1 D22=22 D24=24 D26=26 D28=28 D30=30 D32=32 D34=34 D36=36 GND=GND
R1 resistor 1=22 2=N2 r=330
D1 led A=N2 K=GND
R2 resistor 1=23 2=N3 r=330
D2 led A=N3 K=GND
R3 resistor 1=24 2=N4 r=330
D3 led A=N4 K=GND
R4 resistor 1=25 2=N5 r=330
D4 led A=N5 K=GND
R5 resistor 1=26 2=N6 r=330
D5 led A=N6 K=GND color=yellow
R6 resistor 1=27 2=N7 r=330
D6 led A=N7 K=GND color=yellow
R7 resistor 1=28 2=N8 r=330
D7 led A=N8 K=GND color=yellow
R8 resistor 1=29 2=N9 r=330
D8 led A=N9 K=GND color=yellow
R9 resistor 1=30 2=N10 r=330
D9 led A=N10 K=GND color=green
R10 resistor 1=31 2=N11 r=330
D10 led A=N11 K=GND color=green
R11 resistor 1=32 2=N12 r=330
D11 led A=N12 K=GND color=green
R12 resistor 1=33 2=N13 r=330
D12 led A=N13 K=GND color=green
R13 resistor 1=34 2=N14 r=330
D13 led A=N14 K=GND color=blue
R14 resistor 1=35 2=N15 r=330
D14 led A=N15 K=GND color=blue
R15 resistor 1=36 2=N16 r=330
D15 led A=N16 K=GND color=blue
R16 resistor 1=37 2=N17 r=330
D16 led A=N17 K=GND color=blue
```
settings: dt 0.001, rate 1

### Crossroads (Mega in blocks, blocks)
Two roads and a crossing for people: eight lights, and a button that lets them walk.
```
A1 mega 5V=N1 GND=GND GND=GND GND=GND D2=N2 5V=N1 GND=GND 5V=N1 D30=30 D32=32 D34=34 D36=36 D38=38 D40=40 D42=42 D44=44 GND=GND
R1 resistor 1=30 2=N3 r=330
D1 led A=N3 K=GND
R2 resistor 1=32 2=N4 r=330
D2 led A=N4 K=GND color=yellow
R3 resistor 1=34 2=N5 r=330
D3 led A=N5 K=GND color=green
R4 resistor 1=36 2=N6 r=330
D4 led A=N6 K=GND
R5 resistor 1=38 2=N7 r=330
D5 led A=N7 K=GND color=yellow
R6 resistor 1=40 2=N8 r=330
D6 led A=N8 K=GND color=green
R7 resistor 1=42 2=N9 r=330
D7 led A=N9 K=GND
R8 resistor 1=44 2=N10 r=330
D8 led A=N10 K=GND color=green
S1 button 1=N2 2=GND
```
settings: dt 0.0001, rate 1

### Scoreboard (Mega in blocks, blocks)
Four digits without any other chip: 28 segments on 28 pins. Two buttons count for the two teams, the third starts again.
```
A1 mega 5V=N1 GND=GND GND=GND GND=GND D8=N2 D4=D4 D3=D3 D2=D2 5V=N1 D23=23 D25=25 D27=27 D29=29 D31=31 D33=33 D35=35 D37=37 D39=39 D41=41 D43=43 D45=45 D47=47 D49=49 GND=GND 5V=N1 D22=22 D24=24 D26=26 D28=28 D30=30 D32=32 D34=34 D36=36 D38=38 D40=40 D42=42 D44=44 D46=46 D48=48 GND=GND
DS1 seg7 a=N3 b=N4 c=N5 d=N6 e=N7 f=N8 g=N9 CC=GND
R1 resistor 1=22 2=N3 r=470
R2 resistor 1=23 2=N4 r=470
R3 resistor 1=24 2=N5 r=470
R4 resistor 1=25 2=N6 r=470
R5 resistor 1=26 2=N7 r=470
R6 resistor 1=27 2=N8 r=470
R7 resistor 1=28 2=N9 r=470
DS2 seg7 a=N10 b=N11 c=N12 d=N13 e=N14 f=N15 g=N16 CC=GND
R8 resistor 1=29 2=N10 r=470
R9 resistor 1=30 2=N11 r=470
R10 resistor 1=31 2=N12 r=470
R11 resistor 1=32 2=N13 r=470
R12 resistor 1=33 2=N14 r=470
R13 resistor 1=34 2=N15 r=470
R14 resistor 1=35 2=N16 r=470
DS3 seg7 a=N17 b=N18 c=N19 d=N20 e=N21 f=N22 g=N23 CC=GND color=yellow
R15 resistor 1=36 2=N17 r=470
R16 resistor 1=37 2=N18 r=470
R17 resistor 1=38 2=N19 r=470
R18 resistor 1=39 2=N20 r=470
R19 resistor 1=40 2=N21 r=470
R20 resistor 1=41 2=N22 r=470
R21 resistor 1=42 2=N23 r=470
DS4 seg7 a=N24 b=N25 c=N26 d=N27 e=N28 f=N29 g=N30 CC=GND color=yellow
R22 resistor 1=43 2=N24 r=470
R23 resistor 1=44 2=N25 r=470
R24 resistor 1=45 2=N26 r=470
R25 resistor 1=46 2=N27 r=470
R26 resistor 1=47 2=N28 r=470
R27 resistor 1=48 2=N29 r=470
R28 resistor 1=49 2=N30 r=470
S1 button 1=D4 2=GND
S2 button 1=D3 2=GND
S3 button 1=D2 2=GND
BZ1 buzzer_a 1=N2 2=GND
```
settings: dt 0.001, rate 1

### Pico dimmer (Raspberry Pi Pico, code)
A Pico in MicroPython: the knob dims the LED, and its own LED blinks.
```
A1 pico GND=GND GND=GND GND=GND GND=GND GP15=N1 GND=GND 3V3=N2 GND=GND GP26=N3 GND=GND GND=GND
R1 resistor 1=N4 2=N1 r=220
D1 led A=N4 K=GND color=green
RV1 pot 1=GND 2=N2 W=N3 pos=400m
```
settings: dt 0.0001, rate 1

### Pico weather station (Raspberry Pi Pico, code)
A Pico shows a DHT22’s temperature on an OLED, with its history as a curve.
```
A1 pico GP0=N1 GP1=N2 GND=GND GND=GND GND=GND GND=GND GND=GND 3V3=3V3 GND=GND GND=GND GND=GND GP16=N3
OLED1 oled GND=GND VCC=3V3 SCL=N2 SDA=N1
DHT1 dht VCC=3V3 DATA=N3 GND=GND temp=21.5 hum=48
```
settings: dt 0.0001, rate 1

### Pico rainbow (Raspberry Pi Pico, code)
Eight color LEDs driven by the Pico’s PIO; the button changes the pattern.
```
A1 pico GND=GND GND=GND GND=GND GND=GND GP14=N1 VBUS=5V GND=GND GND=GND GP22=N2 GND=GND GND=GND
PX1 neopixel DIN=N2 5V=5V GND=GND
S1 button 1=GND 2=N1
```
settings: dt 0.0001, rate 1

### Pico traffic light (Pico in blocks, blocks)
A function of your own sets three lights at once. Double-tap the board to see its blocks.
```
A1 pico GND=GND GND=GND GP7=N1 GND=GND GP10=N2 GP13=N3 GND=GND GND=GND GND=GND GND=GND GND=GND
R1 resistor 1=N4 2=N1 r=220
D1 led A=N4 K=GND
R2 resistor 1=N5 2=N2 r=220
D2 led A=N5 K=GND color=yellow
R3 resistor 1=N6 2=N3 r=220
D3 led A=N6 K=GND color=green
```
settings: dt 0.0001, rate 1

### Pico color knob (Pico in blocks, blocks)
The knob turns eight LEDs through the colors of the rainbow.
```
A1 pico GND=GND GND=GND GND=GND GND=GND VBUS=5V GND=GND 3V3=N1 GND=GND GP26=N2 GP22=N3 GND=GND GND=GND
RV1 pot 1=GND 2=N1 W=N2 pos=400m
PX1 neopixel DIN=N3 5V=5V GND=GND
```
settings: dt 0.0001, rate 1

### Pico parking sensor (Pico in blocks, blocks)
The nearer, the faster it beeps. Two resistors bring the sensor’s 5 V down to the Pico’s 3.3 V. Turn your sound on.
```
A1 pico GND=GND GND=GND GND=GND GND=GND GP14=N1 GP15=N2 VBUS=5V GND=GND GND=GND GND=GND GND=GND GP16=N3
US1 ultrasonic VCC=5V TRIG=N2 ECHO=N4 GND=GND dist=60
R1 resistor 1=N4 2=N1 r=1k
R2 resistor 1=N1 2=GND r=2k
R3 resistor 1=N3 2=N5 r=330
LS1 speaker 1=N5 2=GND vfs=120m
```
settings: dt 0.0001, rate 1

### Pico thermometer (Pico in blocks, blocks)
The temperature in big digits, and a list of the last ones as a curve. Change it on the sensor.
```
A1 pico GP0=N1 GP1=N2 GND=GND GND=GND GND=GND GND=GND GND=GND 3V3=3V3 GND=GND GND=GND GND=GND GP16=N3
OLED1 oled GND=GND VCC=3V3 SCL=N2 SDA=N1
DHT1 dht VCC=3V3 DATA=N3 GND=GND temp=21.5 hum=48
```
settings: dt 0.0001, rate 1

### ESP32 waveforms (ESP32, code)
The two analog outputs (DACs) on pins 25 and 26 draw a sine and a sawtooth, step by step.
```
A1 esp32 IO25=N1 IO26=N2 GND=GND GND=GND
R1 resistor 1=N1 2=GND r=10k
R2 resistor 1=N2 2=GND r=10k
```
settings: dt 0.00005, rate 0.1

### Internet weather clock (ESP32, code)
Over the app’s Wi-Fi: the time from an NTP server, and the weather at Greenwich from open-meteo.com. The app asks before it goes online.
```
A1 esp32 GND=GND IO22=SCL IO21=SDA GND=GND 3V3=3V3
OLED1 oled GND=GND VCC=3V3 SCL=SCL SDA=SDA
```
settings: dt 0.0001, rate 1

### ESP32 web switch (ESP32, code)
A web server on the board: select it and choose Web page in its parameters to switch the light and read the knob.
```
A1 esp32 IO34=N1 GND=GND IO4=N2 GND=GND 3V3=3V3
R1 resistor 1=N2 2=N3 r=220
D1 led A=N3 K=GND color=yellow
RV1 pot 1=GND 2=3V3 W=N1 pos=400m
```
settings: dt 0.0001, rate 1

### ESP-NOW remote (ESP32, code,code)
Two ESP32s without any network: the button on one switches the light on the other. Both run the same program.
```
A1 esp32 GND=GND IO4=N1 IO15=N2 GND=GND
R1 resistor 1=N1 2=N3 r=220
D1 led A=N3 K=GND color=green
S1 button 1=N2 2=GND
A2 esp32 GND=GND IO4=N4 IO15=N5 GND=GND
R2 resistor 1=N4 2=N6 r=220
D2 led A=N6 K=GND
S2 button 1=N5 2=GND
```
settings: dt 0.0001, rate 1

### Bluetooth dimmer (ESP32, code,code)
An Uno sends its knob through a Bluetooth module (HM-10); the ESP32 finds it, connects, and dims its light.
```
A1 uno 5V=5V GND=GND GND=GND A0=N1 GND=GND D1=RXD D0=TXD
RV1 pot 1=GND 2=5V W=N1 pos=700m
BT1 btmodule VCC=5V GND=GND TXD=TXD RXD=RXD bt=Knob
A2 esp32 GND=GND IO4=N2 GND=GND
R1 resistor 1=N2 2=N3 r=220
D1 led A=N3 K=GND color=blue
```
settings: dt 0.0001, rate 1

### Knob to voltage (ESP32 in blocks, blocks)
What the knob gives on an analog input comes out of an analog output, a real voltage and not pulses.
```
A1 esp32 IO34=N1 IO25=N2 GND=GND GND=GND 3V3=3V3
RV1 pot 1=GND 2=3V3 W=N1 pos=600m
R1 resistor 1=N2 2=GND r=10k
VM1 voltmeter +=N2 -=GND
```
settings: dt 0.0001, rate 1

### Web page in blocks (ESP32 in blocks, blocks)
A web server without a line of code: select the board and choose Web page to switch the light.
```
A1 esp32 GND=GND IO4=N1 GND=GND
R1 resistor 1=N1 2=N2 r=220
D1 led A=N2 K=GND color=yellow
```
settings: dt 0.0001, rate 1

### ESP-NOW doorbell (ESP32 in blocks, blocks,blocks)
The button on one ESP32 rings the bell of the other. Turn your sound on.
```
A1 esp32 GND=GND IO4=N1 GND=GND
S1 button 1=N1 2=GND
A2 esp32 GND=GND IO19=N2 GND=GND
R1 resistor 1=N2 2=N3 r=220
LS1 speaker 1=N3 2=GND vfs=150m
```
settings: dt 0.0001, rate 1

### Outdoor thermometer (ESP32 in blocks, blocks)
Blocks fetch the temperature at Greenwich from the internet and write it on the screen. The app asks before it goes online.
```
A1 esp32 GND=GND IO22=SCL IO21=SDA GND=GND 3V3=3V3
OLED1 oled GND=GND VCC=3V3 SCL=SCL SDA=SDA
```
settings: dt 0.0001, rate 1

### Running light (FPGA as a schematic, schematic)
A counter and a decoder: one light after another. Hold BTN0 and it runs the other way.
```
F1 fpga GND=N1 GND=N1
```
settings: dt 0.0001, rate 1

### Electronic dice (FPGA as a schematic, schematic)
While BTN0 is held it counts ten thousand times a second; let go, and it shows 1 to 6.
```
F1 fpga GND=GND GND=GND IO16=N1 IO17=N2 IO18=N3 IO19=N4 IO20=N5 IO21=N6 IO22=N7
DS1 seg7 a=N8 b=N9 c=N10 d=N11 e=N12 f=N13 g=N14 CC=GND
R1 resistor 1=N1 2=N8 r=68
R2 resistor 1=N2 2=N9 r=68
R3 resistor 1=N3 2=N10 r=68
R4 resistor 1=N4 2=N11 r=68
R5 resistor 1=N5 2=N12 r=68
R6 resistor 1=N6 2=N13 r=68
R7 resistor 1=N7 2=N14 r=68
```
settings: dt 0.0001, rate 1

### Two lights fading (FPGA as a schematic, schematic)
PWM drawn: a fast counter compared with a slow one. As LED0 grows brighter, LED7 fades.
```
F1 fpga GND=N1 GND=N1
```
settings: dt 0.0001, rate 1

### Adder from sheets (FPGA as a schematic, schematic)
A full adder is a sheet, used twice: open one. LED1–0 + LED3–2, the sum on LED6–4.
```
F1 fpga GND=N1 GND=N1
```
settings: dt 0.0001, rate 1

### Adder from gates (FPGA as a schematic, schematic)
Double-tap the board to go inside. BTN0 + BTN1 on the lights, in binary.
```
F1 fpga GND=N1 GND=N1
```
settings: dt 0.0001, rate 1

### Counting digit (FPGA as a schematic, schematic)
A slow clock, a counter to 9 and a decoder. BTN0 sets it to 0.
```
F1 fpga GND=GND GND=GND IO16=N1 IO17=N2 IO18=N3 IO19=N4 IO20=N5 IO21=N6 IO22=N7
DS1 seg7 a=N8 b=N9 c=N10 d=N11 e=N12 f=N13 g=N14 CC=GND
R1 resistor 1=N1 2=N8 r=68
R2 resistor 1=N2 2=N9 r=68
R3 resistor 1=N3 2=N10 r=68
R4 resistor 1=N4 2=N11 r=68
R5 resistor 1=N5 2=N12 r=68
R6 resistor 1=N6 2=N13 r=68
R7 resistor 1=N7 2=N14 r=68
```
settings: dt 0.0001, rate 1

### Binary counter (FPGA, code)
A 26-bit counter at 12 MHz, its top bits on the lights. Hold BTN0 to stop it, BTN1 to count down.
```
F1 fpga GND=GND GND=GND IO16=N1
R1 resistor 1=N1 2=N2 r=220
D1 led A=N2 K=GND color=green
```
settings: dt 0.0001, rate 1

### Breathing light (FPGA, code)
PWM made of a counter and a comparator: no processor, no program.
```
F1 fpga GND=GND GND=GND IO16=N1
R1 resistor 1=N1 2=N2 r=100
D1 led A=N2 K=GND color=blue vf=2.8
```
settings: dt 0.0001, rate 0.2

### Traffic light (FPGA, code)
A state machine. The button asks for green; pins.pcf says which port is which pin.
```
F1 fpga GND=GND IO0=N1 GND=GND IO16=N2 IO19=N3 IO22=N4
R1 resistor 1=N2 2=N5 r=220
D1 led A=N5 K=GND
R2 resistor 1=N3 2=N6 r=220
D2 led A=N6 K=GND color=yellow
R3 resistor 1=N4 2=N7 r=220
D3 led A=N7 K=GND color=green
S1 button 1=GND 2=N1
```
settings: dt 0.0001, rate 1

### Stopwatch (FPGA, code)
BTN0 starts and stops it, BTN1 sets it to 0. Three files, each a module.
```
F1 fpga GND=GND GND=GND IO16=N1 IO17=N2 IO18=N3 IO19=N4 IO20=N5 IO21=N6 IO22=N7 IO24=N8 IO25=N9 IO26=N10 IO27=N11 IO28=N12 IO29=N13 IO30=N14 IO31=N15
DS1 seg7 a=N16 b=N17 c=N18 d=N19 e=N20 f=N21 g=N22 dp=N23 CC=GND
R1 resistor 1=N8 2=N16 r=68
R2 resistor 1=N9 2=N17 r=68
R3 resistor 1=N10 2=N18 r=68
R4 resistor 1=N11 2=N19 r=68
R5 resistor 1=N12 2=N20 r=68
R6 resistor 1=N13 2=N21 r=68
R7 resistor 1=N14 2=N22 r=68
R8 resistor 1=N15 2=N23 r=68
DS2 seg7 a=N24 b=N25 c=N26 d=N27 e=N28 f=N29 g=N30 CC=GND
R9 resistor 1=N1 2=N24 r=68
R10 resistor 1=N2 2=N25 r=68
R11 resistor 1=N3 2=N26 r=68
R12 resistor 1=N4 2=N27 r=68
R13 resistor 1=N5 2=N28 r=68
R14 resistor 1=N6 2=N29 r=68
R15 resistor 1=N7 2=N30 r=68
```
settings: dt 0.0001, rate 1

### Parking sensor (FPGA, code)
It times the echo in clock cycles: 696 are 1 cm. Set the distance on the sensor.
```
F1 fpga 5V=5V GND=GND GND=GND IO16=N1 IO20=N2
US1 ultrasonic VCC=5V TRIG=N1 ECHO=N3 GND=GND dist=42
R1 resistor 1=N3 2=N2 r=1k
R2 resistor 1=N2 2=GND r=2k
```
settings: dt 0.0001, rate 1
