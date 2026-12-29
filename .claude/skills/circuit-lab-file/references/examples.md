# The app's own examples, as recipes' parts

Written from the app (`python scripts/make.py --refs`). Circuits known to work, to copy from and adapt. Each is the `parts` of a recipe.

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

### A circle from two sines (Basics)
Two sine waves 90° apart, one across and one up on the oscilloscope (X–Y), draw a circle.
```
V1 ac +=N1 -=GND f=100
R1 resistor 1=N1 2=GND r=1k
V2 ac +=N2 -=GND f=100 phase=90
R2 resistor 1=N2 2=GND r=1k
```
settings: dt 0.00002, rate 0.05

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

### Linear ±5 V supply (Power converters)
Mains, a transformer, a bridge and two regulators: a 7805 for +5 V and a 7905 for −5 V. The ripple of the capacitors stays before them.
```
V1 ac +=N1 -=GND amp=325
T1 cttransformer P1=N1 P2=GND S1=N2 CT=GND S2=N3 l=10 ratio=80m k=990m
D1 diode A=N2 K=N4
D2 diode A=N5 K=N2
D3 diode A=N3 K=N4
D4 diode A=N5 K=N3
C1 capacitor 1=N4 2=GND c=1m
C2 capacitor 1=GND 2=N5 c=1m
U1 reg78 IN=N4 GND=GND OUT=N6
U2 reg79 IN=N5 GND=GND OUT=N7
C3 capacitor 1=N6 2=GND c=1µ
C4 capacitor 1=GND 2=N7 c=1µ
R1 resistor 1=N6 2=GND r=20
R2 resistor 1=GND 2=N7 r=20
```
settings: dt 0.00002, rate 0.03

### Buck converter (Power converters)
5 V out of anything from 7 to 24 V, with little loss. Drag the knob: the input changes, the output stays.
```
X1 knob OUT=N1 label=Input kind=XtoY lo=7 hi=24 pos=294m
E1 vcvs +=N2 -=GND C+=N1 C-=GND gain=1
VM1 voltmeter +=N2 -=GND
R1 resistor 1=N2 2=N3 r=300m
C1 capacitor 1=N2 2=N3 c=10n
Q1 pnp B=N4 C=LIMIT E=N2
R2 resistor 1=N4 2=N3 r=1k
M1 pmos G=N5 D=N6 S=N3 k=2
C2 capacitor 1=N6 2=GND c=1n
R3 resistor 1=N5 2=N3 r=1k
R4 resistor 1=N5 2=N7 r=220
M2 nmos G=DRIVE D=N7 S=GND k=200m
D1 diode A=GND K=N6 is=31.7µ n=1.37 cj=110p
L1 inductor 1=N6 2=N8 l=47µ
C3 capacitor 1=N8 2=GND c=150µ
R5 resistor 1=N8 2=GND r=10
VM2 voltmeter +=N8 -=GND
R6 resistor 1=N8 2=FEEDBACK r=10k
R7 resistor 1=FEEDBACK 2=GND r=10k
U1 opamp -=FEEDBACK +=VCC out=N9 gain=2k gbw=0 sr=0 vmax=5 vmin=0
V1 rail +=VCC v=2.5
U2 dff D=N9 CLK=N10 Q=DRIVE CLR=LIMIT
CLK1 clock Y=N10 f=100k
R8 resistor 1=LIMIT 2=GND r=1k
D2 diode A=LIMIT K=VCC5
V2 rail +=VCC5 v=5
```
settings: dt 2e-7, rate 0.0005

### Boost converter (Power converters)
12 V out of anything from 3 to 9 V, as from batteries that run down. Drag the knob: the input changes, the output stays.
```
X1 knob OUT=N1 label=Input kind=XtoY lo=3 hi=9 pos=333m
E1 vcvs +=N2 -=GND C+=N1 C-=GND gain=1
VM1 voltmeter +=N2 -=GND
R1 resistor 1=N2 2=N3 r=300m
C1 capacitor 1=N2 2=N3 c=10n
Q1 pnp B=N4 C=LIMIT E=N2
R2 resistor 1=N4 2=N3 r=1k
L1 inductor 1=N3 2=N5 l=47µ
M1 nmos G=DRIVE D=N5 S=GND k=2
C2 capacitor 1=N5 2=GND c=1n
D1 diode A=N5 K=N6 is=31.7µ n=1.37 cj=110p
C3 capacitor 1=N6 2=GND c=68µ
R3 resistor 1=N6 2=GND r=100
VM2 voltmeter +=N6 -=GND
R4 resistor 1=N6 2=FEEDBACK r=38k
R5 resistor 1=FEEDBACK 2=GND r=10k
U1 opamp -=FEEDBACK +=VCC out=N7 gain=2k gbw=0 sr=0 vmax=5 vmin=0
V1 rail +=VCC v=2.5
U2 dff D=N7 CLK=N8 Q=DRIVE CLR=LIMIT
CLK1 clock Y=N8 f=100k
R6 resistor 1=LIMIT 2=GND r=1k
D2 diode A=LIMIT K=VCC5
V2 rail +=VCC5 v=5
```
settings: dt 2e-7, rate 0.0005

### Buck-boost converter (Power converters)
−12 V out of anything from 5 to 24 V: the input may be lower or higher than the output. Drag the knob: the input changes, the output stays.
```
X1 knob OUT=N1 label=Input kind=XtoY lo=5 hi=24 pos=368m
E1 vcvs +=N2 -=GND C+=N1 C-=GND gain=1
VM1 voltmeter +=N2 -=GND
R1 resistor 1=N2 2=N3 r=300m
C1 capacitor 1=N2 2=N3 c=10n
Q1 pnp B=N4 C=LIMIT E=N2
R2 resistor 1=N4 2=N3 r=1k
M1 pmos G=N5 D=N6 S=N3 k=2
C2 capacitor 1=N6 2=GND c=1n
R3 resistor 1=N5 2=N3 r=1k
R4 resistor 1=N5 2=N7 r=220
M2 nmos G=DRIVE D=N7 S=GND k=200m
L1 inductor 1=N6 2=GND l=47µ
D1 diode A=N8 K=N6 is=31.7µ n=1.37 cj=110p
C3 capacitor 1=N8 2=GND c=150µ
R5 resistor 1=N8 2=GND r=47
VM2 voltmeter +=N8 -=GND
R6 resistor 1=N8 2=FEEDBACK r=48k
R7 resistor 1=FEEDBACK 2=VCC r=10k
V1 rail +=VCC v=2.5
U1 opamp -=GND +=FEEDBACK out=N9 gain=2k gbw=0 sr=0 vmax=5 vmin=0
U2 dff D=N9 CLK=N10 Q=DRIVE CLR=LIMIT
CLK1 clock Y=N10 f=100k
R8 resistor 1=LIMIT 2=GND r=1k
D2 diode A=LIMIT K=VCC5
V2 rail +=VCC5 v=5
```
settings: dt 2e-7, rate 0.0005

### Wall adapter (Power converters)
As in a phone charger: 5 V out of any mains, 120 V 60 Hz or 230 V 50 Hz. Tap the switch to change it. A flyback converter, its output watched through an optocoupler.
```
V1 ac +=N1 -=N2 amp=170 f=60
V2 ac +=N3 -=N2 amp=325
S1 spdt COM=N4 A=N1 B=N3
R1 resistor 1=N4 2=N5 r=10
D1 diode A=N5 K=N6
D2 diode A=GND K=N5
D3 diode A=N2 K=N6
D4 diode A=GND K=N2
C1 capacitor 1=N6 2=GND c=22µ
T1 transformer P1=N6 P2=N7 S1=N8 S2=N9 l=1.2m ratio=60m
M1 nmos G=DRIVE D=N7 S=SENSE k=500m
R2 resistor 1=SENSE 2=GND r=2.7
D5 diode A=N7 K=N10
R3 resistor 1=N6 2=N10 r=100k
C2 capacitor 1=N6 2=N10 c=2.2n
D6 diode A=N9 K=N11 is=31.7µ n=1.37 cj=110p
C3 capacitor 1=N11 2=N8 c=470µ
R4 resistor 1=N11 2=N8 r=10
R5 resistor 1=N11 2=N12 r=100
D7 zener A=N13 K=N12 vz=3.9
U1 optocoupler A=N13 K=N8 C=FEEDBACK E=GND
C4 capacitor 1=GND 2=N8 c=1n
U2 dff D=FEEDBACK CLK=N14 Q=DRIVE CLR=SENSE
R6 resistor 1=VCC 2=FEEDBACK r=10k
V3 rail +=VCC v=12
CLK1 clock Y=N14 f=50k
```
settings: dt 2e-7, rate 0.00101

### Relay driver (Transistors)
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

### Music through effects (Sound)
Music through a high-pass, an overdrive, a bit crusher and a low-pass, all played live. Turn your sound on, then the knobs: scroll over them. A slower computer may stutter.
```
V1 soundfile +=N1 -=GND amp=1.1 start=150m stop=80.2
C1 capacitor 1=N1 2=N2 c=10n
C2 capacitor 1=N2 2=N3 c=10n
U1 opamp -=N4 +=N3 out=N5 gbw=10M sr=13M
R1 resistor 1=N2 2=N6 r=10k
RV1 dualpot A1=N6 A2=N5 AW=N6 B1=N7 B2=BIAS BW=N7 r=820k pos=0 taper=antilog
R2 resistor 1=N7 2=N3 r=10k
R3 resistor 1=N4 2=N5 r=5.86k
R4 resistor 1=N4 2=BIAS r=10k
U2 opamp -=N8 +=N5 out=N9 gbw=10M sr=13M
RV2 pot 1=N8 2=N9 W=N9 pos=0 taper=log
R5 resistor 1=N8 2=N10 r=1k
C3 capacitor 1=N10 2=GND c=470n
R6 resistor 1=N9 2=DRIVEN r=3.3k
D1 led A=DRIVEN K=BIAS
D2 led A=BIAS K=DRIVEN
V2 rail +=BIAS v=2.5
U3 adc VIN=DRIVEN REF+=VCC REF-=GND D=N11 bits=16
V3 rail +=VCC v=5
U4 and A=N11 B=N12 Y=N13 bits=16
K1 const Y=N14 bits=16 value=65.5k
U5 shifter A=N14 S=N15 Y=N12 bits=16
SL1 slider Y=N15
U6 mux 0=N16 1=N13 Y=N16 S=N17 bits=16
U7 counter D=N18 LD=N17 CLK=N19 C=N17 CLR=GND bits=5 dir=down edge=bothedges
SL2 slider Y=N18 bits=5
V4 ac +=N19 -=GND wave=square amp=2.5 f=24k offset=2.5 phase=90
U8 dac D=N16 REF+=VCC4 REF-=GND VOUT=N20 bits=16
V5 rail +=VCC4 v=5
R7 resistor 1=N20 2=N21 r=3.9k
RV3 dualpot A1=N21 A2=N22 AW=N21 B1=N22 B2=N23 BW=N22 r=640k pos=1 taper=antilog
R8 resistor 1=N23 2=N24 r=3.9k
U9 opamp -=N25 +=N24 out=N25 gbw=10M sr=13M
C4 capacitor 1=N24 2=GND c=750p
C5 capacitor 1=N22 2=N25 c=1.5n
LS1 speaker 1=N25 2=GND r=1k vfs=2.2
```
settings: dt 0.000020833333333333333, rate 1

### Analog synthesizer (Sound)
Two oscillators, a filter with resonance, two envelopes and an LFO that can move all of it. With sync on, oscillator 2 starts anew with each cycle of oscillator 1: Detune then changes its tone, not its pitch. Turn your sound on, drag the knobs, play the keys; SEQ opens the sequencer.
```
X1 knob OUT=RATE label=Rate kind=−5to5V pos=400m
X2 knob OUT=WAVE3 label=Waveform kind=switch pos=1 n=4 m1=SAW m2=SQR m3=TRI m4=SIN
X3 knob IN=LFO OUT=VIB1 label=Pitch1 kind=partofIN pos=10m
X4 knob IN=LFO OUT=VIB2 label=Pitch2 kind=partofIN pos=10m
X5 knob IN=LFO OUT=PWM label=Pulsewidth kind=partofIN pos=300m
X6 knob IN=LFO OUT=SWEEP label=Cut-off kind=partofIN pos=200m
X7 knob IN=LFO OUT=WAH label=Resonance kind=partofIN pos=0
X8 knob IN=LFO OUT=TREM label=Volume kind=partofIN pos=0
X9 knob OUT=WAVE1 label=Wave1 kind=switch pos=0 n=4 m1=SAW m2=SQR m3=TRI m4=SIN
X10 knob OUT=WIDTH label=Pulsewidth pos=800m
X11 knob IN=OSC1 OUT=LVL1 label=Level1 kind=partofIN pos=800m
X12 knob OUT=WAVE2 label=Wave2 kind=switch pos=333m n=4 m1=SAW m2=SQR m3=TRI m4=SIN
X13 knob OUT=DET label=Detune kind=−5to5V pos=790m
X14 knob IN=OSC2 OUT=LVL2 label=Level2 kind=partofIN pos=600m
S1 switch 1=SYNC2 2=SYNC1 closed=true
X15 knob OUT=CUT label=Cut-off kind=−5to5V pos=420m
X16 knob OUT=RES label=Resonance pos=550m
X17 knob IN=ENV OUT=SHAPE label=Envelope kind=partofIN;+or− pos=800m
X18 knob OUT=MODE label=Mode kind=switch pos=0 n=3 m1=LP m2=BP m3=HP
X19 knob OUT=F·A label=Attack pos=100m
X20 knob OUT=F·D label=Decay pos=550m
X21 knob OUT=F·S label=Sustain pos=200m
X22 knob OUT=F·R label=Release pos=450m
X23 knob OUT=V·A label=Attack pos=50m
X24 knob OUT=V·D label=Decay
X25 knob OUT=V·S label=Sustain pos=800m
X26 knob OUT=V·R label=Release pos=350m
X27 knob IN=VCF OUT=VOL label=Volume kind=partofIN pos=700m
X28 knob OUT=INV label=Envelope kind=switch pos=1 m1=INV m2=NORM
KB1 keyboard CV=CV GATE=GATE octs=5 oct=1 play=true bpm=108 song=A2;.;A3;A2;.;C3;.;A2;E3;.;D3;_;C3;.;G2;B2;F2;.;F3;F2;.;A2;.;C3;G2;.;G3;_;E3;D3;B2;G2
U1 vco CV=N1 PW=PW SEL=WAVE1 OUT=OSC1 SYNC_OUT=SYNC1
R1 resistor 1=VIB1 2=N1 r=500k
R2 resistor 1=CV 2=N1 r=100k
U2 vco CV=N2 PW=PW SEL=WAVE2 OUT=OSC2 SYNC_IN=SYNC2
R3 resistor 1=VIB2 2=N2 r=500k
R4 resistor 1=CV 2=N2 r=100k
R5 resistor 1=DET 2=N2 r=500k
U3 vco CV=N3 SEL=WAVE3 OUT=LFO f=1.5 sync=false
R6 resistor 1=RATE 2=N3 r=100k
R7 resistor 1=WIDTH 2=PW r=47k
R8 resistor 1=PWM 2=PW r=47k
U4 vcf IN=N4 CV=N5 RES=N6 SEL=MODE OUT=VCF f=700
R9 resistor 1=LVL1 2=N4 r=220k
R10 resistor 1=LVL2 2=N4 r=220k
R11 resistor 1=CUT 2=N5 r=100k
R12 resistor 1=SHAPE 2=N5 r=100k
R13 resistor 1=SWEEP 2=N5 r=200k
R14 resistor 1=RES 2=N6 r=10k
R15 resistor 1=WAH 2=N6 r=47k
U5 envgen GATE=GATE A=F·A D=F·D S=F·S R=F·R OUT=ENV
U6 envgen GATE=GATE A=V·A D=V·D S=V·S R=V·R OUT=AMP INV=INV
R16 resistor 1=VOL 2=N7 r=30k
U7 vca IN=N7 OUT=N8 CV=N9 max=0
U8 opamp -=N8 +=GND out=N10 gbw=10M sr=13M
R17 resistor 1=N8 2=N10 r=30k
LS1 speaker 1=N10 2=GND r=1k vfs=2.5
R18 resistor 1=N9 2=AMP r=16k
R19 resistor 1=N9 2=TREM r=100k
R20 resistor 1=N9 2=GND r=33k
```
settings: dt 0.000020833333333333333, rate 1

### A first patch (Modular synth)
VCO, VCF, VCA and an envelope: what most synthesizers begin with. Turn your sound on, play the keys and turn the knobs.
```
EM1 eu_vco V/OCT=N1 SAW=N2 tune=333m
EM2 eu_vcf IN=N2 CV=N3 LP=N4 cut=280m res=450m cv=850m
EM3 eu_eg GATE=N5 ENV=N3 a=50m d=620m s=250m r=600m
EM4 eu_vca IN1=N4 CV1=N3 OUT1=N6 a=800m
EM5 eu_out 1=N6
KB1 keyboard CV=N1 GATE=N5 octs=4 play=true bpm=100 song=A2;.;A3;.;E3;.;C3;.;G2;.;G3;.;D3;.;B2;.;F2;.;F3;.;C3;.;A2;.;E2;.;E3;_;B2;D3;G#2;.
```
settings: dt 0.000020833333333333333, rate 1

### Four drums and a bass (Modular synth)
A drum sequencer leads a kick, a snare, a hi-hat, a clap and a bass line. Turn your sound on, and press the steps to make your own beat.
```
EM1 eu_trig 1=KICK 2=SNARE 3=HAT 4=CLAP CLOCK_OUT=CLOCK START=START tempo=420m swing=150m t1=1001001000100100 t3=0010001000100011 t4=0000000000001000
EM2 eu_kick TRIG=KICK OUT=BD drive=350m
EM3 eu_snare TRIG=SNARE OUT=SD
EM4 eu_hat CLOSED=HAT OUT=HH closed=450m
EM5 eu_clap TRIG=CLAP OUT=CP
EM6 eu_mix 1=BD 2=SD 3=HH 4=CP OUT=DRUMS a=900m b=500m c=400m d=500m
EM7 eu_seq CLOCK=CLOCK RESET=START CV=NOTE GATE=GATE len=450m on=10110110
EM8 eu_vco V/OCT=NOTE SAW=N1 tune=333m
EM9 eu_vcf IN=N1 CV=ENV LP=BASS cut=300m res=600m drive=400m
EM10 eu_eg GATE=GATE ENV=ENV a=0 d=500m s=100m r=400m
EM11 eu_vca IN1=BASS CV1=ENV OUT1=N2 a=600m
EM12 eu_mix 1=N2 2=DRUMS OUT=N3 a=900m b=800m
EM13 eu_verb IN=N3 OUT=N4 decay=300m mix=120m
EM14 eu_out 1=N4
```
settings: dt 0.000020833333333333333, rate 1

### Four bars and a fill (Modular synth)
Two melody sequencers, a bass and a lead, and a beat sequencer that leads them, four bars long. Turn your sound on, and press a sequencer’s screen to change what it plays.
```
EM1 eu_beats 1=KICK 2=SNARE 3=HAT 4=OPEN CLOCK_OUT=CLOCK START=START tempo=350m t1=1000100010001000100010001000100010001000100010001000100010000000 t2=0000100000001000000010000000100000001000000010000000100000101011 t3=0010001000100010001000100010001000100010001000100010001000000000 t4=000000000000000100000000000000010000000000000001
EM2 eu_kick TRIG=KICK OUT=BD drive=300m
EM3 eu_snare TRIG=SNARE OUT=SD
EM4 eu_hat CLOSED=HAT OPEN=OPEN OUT=HH closed=350m open=400m
EM5 eu_mix 1=BD 2=SD 3=HH OUT=DRUMS a=900m b=500m c=350m
EM6 eu_notes CLOCK=CLOCK RESET=START CV=NOTE GATE=GATE len=700m song=A1;.;.;A1;.;.;A1;.;.;A1;.;.;A2;.;G1;.;F1;.;.;F1;.;.;F1;.;.;F1;.;.;F2;.;F1;.;C2;.;.;C2;.;.;C2;.;.;C2;.;.;C3;.;B1;.;G1;.;.;G1;.;.;G1;.;.;G1;.;.;G2;.;G#1;.
EM7 eu_vco V/OCT=NOTE SAW=N1
EM8 eu_vcf IN=N1 CV=ENV LP=BASS cut=300m res=400m cv=700m
EM9 eu_eg GATE=GATE ENV=ENV a=0 d=500m s=200m r=300m
EM10 eu_vca IN1=BASS CV1=ENV IN2=LEAD CV2=ENV2 MIX=SYNTHS a=700m b=500m
EM11 eu_mix 1=SYNTHS 2=DRUMS OUT=N2 a=900m
EM12 eu_verb IN=N2 OUT=N3 decay=400m mix=200m
EM13 eu_out 1=N3
EM14 eu_notes CLOCK=CLOCK RESET=START CV=NOTE2 GATE=GATE2 len=800m song=E4;_;_;.;A4;_;.;C5;_;_;B4;_;A4;_;.;.;C5;_;_;.;A4;_;.;F4;_;_;G4;_;A4;_;_;.;G4;_;_;.;E4;_;.;G4;_;_;C5;_;E5;_;.;.;D5;_;_;.;B4;_;.;G4;_;_;_;_;.;.;G#4;_
EM15 eu_vco V/OCT=NOTE2 TRI=LEAD
EM16 eu_eg GATE=GATE2 ENV=ENV2 a=150m d=600m r=450m
```
settings: dt 0.000020833333333333333, rate 1

### Wavefolder in a cave (Modular synth)
A plain sine, folded by an envelope and a slow LFO, then echo and a long reverb. Turn your sound on, and move FOLD.
```
EM1 eu_seq CV=NOTE GATE=GATE tempo=100m len=700m n2=292m n3=417m n4=583m n5=500m n6=125m n7=417m n8=292m on=10011010
EM2 eu_vco V/OCT=NOTE SIN=SINE tune=417m
EM3 eu_lfo TRI=SLOW rate=120m level=350m
EM4 eu_eg GATE=GATE ENV=ENV a=400m d=750m s=200m r=800m
EM5 eu_fold IN=SINE FOLD=ENV SHAPE=SLOW OUT=N1 fold=250m cv=750m
EM6 eu_vca IN1=N1 CV1=ENV OUT1=N2 a=600m
EM7 eu_bbd IN=N2 OUT=N3 time=850m fb=500m mix=350m
EM8 eu_verb IN=N3 OUT=N4 decay=720m size=1 damp=300m mix=450m
EM9 eu_out 1=N4
```
settings: dt 0.000020833333333333333, rate 1

### Dice for a melody (Modular synth)
Sample & Hold throws a random voltage at every clock, which sets the filter: no two bars are alike. Turn your sound on.
```
EM1 eu_seq CV=NOTE GATE=GATE CLOCK_OUT=CLOCK tempo=450m len=300m n2=500m n3=292m n4=0 n5=625m n6=500m n7=0 n8=792m on=11101101
EM2 eu_noise TRIG=CLOCK S&H=DICE glide=150m
EM3 eu_vco V/OCT=NOTE SQR=ONE tune=417m pw=300m
EM4 eu_vco V/OCT=NOTE SIN=TWO tune=700m fm=0
EM5 eu_mix 1=ONE 2=TWO OUT=N1 a=600m b=250m c=50m
EM6 eu_vcf IN=N1 CV=DICE LP=VOICE res=720m cv=620m
EM7 eu_eg GATE=GATE ENV=N2 a=20m d=450m s=150m r=500m
EM8 eu_vca IN1=VOICE CV1=N2 OUT1=N3 a=700m
EM9 eu_bbd IN=N3 OUT=N4 time=780m fb=450m mix=300m
EM10 eu_out 1=N4
```
settings: dt 0.000020833333333333333, rate 1

### Inside a VCO (Modular synth)
A capacitor is filled in a moment and emptied slowly by a transistor. 18 mV more at its base doubles the current, and the pitch: 1 V an octave. Play the keys.
```
KB1 keyboard CV=N1 oct=3
R1 resistor 1=N1 2=N2 r=100k
V1 rail +=VCC v=12
R2 resistor 1=VCC 2=N2 r=40.1k
R3 resistor 1=N2 2=GND r=1.91k
Q1 npn B=N2 C=N3 E=GND
C1 capacitor 1=N3 2=GND c=10n
U1 opamp -=N3 +=N4 out=N5 gbw=10M sr=13M vmax=12 vmin=0
R4 resistor 1=N4 2=N5 r=100k
R5 resistor 1=N4 2=GND r=100k
R6 resistor 1=N4 2=VCC2 r=100k
V2 rail +=VCC2 v=12
R7 resistor 1=N6 2=N5 r=220
D1 diode A=N6 K=N3
U2 opamp -=N7 +=N3 out=N7 gbw=10M sr=13M vmax=12 vmin=0
LS1 speaker 1=N7 2=GND r=1k vfs=8 vol=400m
```
settings: dt 0.000020833333333333333, rate 1

### Inside a wavefolder (Modular synth)
Above 0.6 V the diodes hold one input of the op-amp, and its output turns back. A second stage folds the folds. Turn the potentiometer and watch the scope.
```
V1 ac +=N1 -=GND f=110
RV1 pot 1=GND 2=N1 W=N2 r=1k pos=800m
R1 resistor 1=N2 2=N3 r=10k
R2 resistor 1=N2 2=N4 r=10k
D1 diode A=N4 K=GND
D2 diode A=GND K=N4
U1 opamp -=N3 +=N4 out=N5 gbw=10M sr=13M
R3 resistor 1=N3 2=N5 r=10k
R4 resistor 1=N5 2=N6 r=10k
R5 resistor 1=N5 2=N7 r=10k
D3 diode A=N7 K=GND
D4 diode A=GND K=N7
U2 opamp -=N6 +=N7 out=N8 gbw=10M sr=13M
R6 resistor 1=N6 2=N8 r=10k
LS1 speaker 1=N8 2=GND r=1k vfs=4 vol=400m
```
settings: dt 0.000020833333333333333, rate 1

### Inside a kick drum (Modular synth)
An op-amp circuit that rings at 62 Hz when it is struck, like a bell. A larger R3 lets it ring longer; a smaller R2 makes it higher.
```
V1 ac +=N1 -=GND wave=square amp=2.5 f=2 offset=2.5
C1 capacitor 1=N1 2=N2 c=10n
R1 resistor 1=N2 2=N3 r=47k
C2 capacitor 1=N3 2=N4 c=22n
U1 opamp -=N4 +=GND out=N5
R2 resistor 1=N3 2=GND r=2.9k
C3 capacitor 1=N3 2=N5 c=22n
R3 resistor 1=N4 2=N5 r=4.7M
LS1 speaker 1=N5 2=GND r=1k vfs=8 vol=600m
```
settings: dt 0.000020833333333333333, rate 1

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

### Margins of a loop (Simulation types)
Loop analysis: the Bode plot of a loop with three lags, in straight lines as drawn by hand, and how far it is from swinging
```
S1 sigstep Out=N1 t=200m
A1 sigsum In1=N1 In2=N2 Out=N3
G1 siggain In=N3 Out=N4 k=20
P1 siglag In=N4 Out=N5 T=1
P2 siglag In=N5 Out=N6 T=100m
P3 siglag In=N6 Out=N2 T=10m
Y1 sigmeter In=N2
```
settings: dt 0.001, rate 1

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
IN3 logicin Y=N3 label=Carryin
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
KT2 delaytimer IN=N1 OUT=N3 mode=offdelay
OUT2 logicout A=N3
KT3 delaytimer IN=N1 OUT=N4 mode=on-offdelay
OUT3 logicout A=N4
```
settings: dt 0.001, rate 0.96

### Staircase light (Logic)
Press the button: the lamp goes out by itself 3 seconds later.
```
V1 rail +=VCC v=5
S1 button 1=VCC 2=N1
R1 resistor 1=N1 2=GND r=10k
KT1 delaytimer IN=N1 OUT=N2 mode=offdelay toff=3
M1 nmos G=N2 D=N3 S=GND k=2
LA1 lamp 1=VCC2 2=N3
V2 rail +=VCC2 v=12
```
settings: dt 0.001, rate 0.96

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

### Rainbow (Arduino, code)
Eight LEDs on one wire. The sketch has three files: see the tabs.
```
A1 nano 5V=5V RESET=N1 GND=GND D6=N2 GND=GND RESET=N1
PX1 neopixel DIN=N2 5V=5V GND=GND
```
settings: dt 0.0001, rate 1

### Distance meter (Arduino, code)
An ultrasonic sensor and an LCD. Select the sensor to move the obstacle.
```
A1 uno 5V=5V GND=GND GND=GND A4=N1 A5=N2 SCL=N2 SDA=N1 GND=GND D7=N3 D6=N4
US1 ultrasonic VCC=5V TRIG=N3 ECHO=N4 GND=GND dist=42
LCD1 lcd GND=GND VCC=5V SDA=N1 SCL=N2 wiring=I²C(4wires)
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

### Room thermometer (Arduino in blocks, blocks)
Temperature and humidity on an LCD, read every two seconds. Change them on the sensor.
```
A1 uno 5V=5V GND=GND GND=GND A4=N1 A5=N2 SCL=N2 SDA=N1 GND=GND D7=N3
DHT1 dht VCC=5V DATA=N3 GND=GND temp=22.5 hum=48
LCD1 lcd GND=GND VCC=5V SDA=N1 SCL=N2 wiring=I²C(4wires)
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

### Pico rainbow (Raspberry Pi Pico, code)
Eight color LEDs driven by the Pico’s PIO; the button changes the pattern.
```
A1 pico GND=GND GND=GND GND=GND GND=GND GP14=N1 VBUS=5V GND=GND GND=GND GP22=N2 GND=GND GND=GND
PX1 neopixel DIN=N2 5V=5V GND=GND
S1 button 1=GND 2=N1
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

### ESP32 draws figures (ESP32, code)
Its two DACs draw on the oscilloscope (X–Y): circle, ellipses, Lissajous figures, cardioid, rose. The button brings the next one, the knob changes it, and the screen shows what it should look like.
```
A1 esp32 IO34=N1 IO25=N2 IO26=N3 GND=GND IO22=SCL IO21=SDA IO18=N4 GND=GND 3V3=3V3
RV1 pot 1=GND 2=3V3 W=N1
R1 resistor 1=X 2=N2 r=1k
C1 capacitor 1=X 2=GND c=22n
R2 resistor 1=Y 2=N3 r=1k
C2 capacitor 1=Y 2=GND c=22n
OLED1 oled GND=GND VCC=3V3 SCL=SCL SDA=SDA
S1 button 1=N4 2=GND latch=0
```
settings: dt 0.00005, rate 0.1

### ESP32 web switch (ESP32, code)
A web server on the board: select it and choose Web page in its parameters to switch the light and read the knob.
```
A1 esp32 IO34=N1 GND=GND IO4=N2 GND=GND 3V3=3V3
R1 resistor 1=N2 2=N3 r=220
D1 led A=N3 K=GND color=yellow
RV1 pot 1=GND 2=3V3 W=N1 pos=400m
```
settings: dt 0.0001, rate 1

### Internet weather clock (ESP32, code)
Over the app’s Wi-Fi: the time from an NTP server, and the weather at Greenwich from open-meteo.com. The app asks before it goes online.
```
A1 esp32 GND=GND IO22=SCL IO21=SDA GND=GND 3V3=3V3
OLED1 oled GND=GND VCC=3V3 SCL=SCL SDA=SDA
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

### Adder from gates (FPGA as a schematic, schematic)
Double-tap the board to go inside. BTN0 + BTN1 on the lights, in binary.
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

### Running light (FPGA as a schematic, schematic)
A counter and a decoder: one light after another. Hold BTN0 and it runs the other way.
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

### Two lights fading (FPGA as a schematic, schematic)
PWM drawn: a fast counter compared with a slow one. As LED0 grows brighter, LED7 fades.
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

### Spectrum of a noisy signal (Signals and control)
Two sines hidden in noise: hard to see in time, two clear lines in the spectrum
```
S1 siggen Out=N1 f=50
S2 siggen Out=N2 amp=400m f=120
S3 signoise Out=N3 rms=800m Ts=500µ
A1 sigsum In1=N2 In2=N3 Out=N4 In3=N1 s2=+ s3=+
P1 sigfilter In=N4 f=80
```
settings: dt 0.0001, rate 0.1

### Electronics and its block diagram (Signals and control)
An RLC circuit, and the transfer function that describes it: one curve lies on the other
```
S1 siggen Out=N1 wave=square amp=500m f=20 offset=500m
X1 s2v In=N1 +=N2 -=GND
R1 resistor 1=N2 2=N3 r=20
L1 inductor 1=N3 2=N4 l=10m
C1 capacitor 1=N4 2=GND c=10µ
X2 v2s +=N4 -=GND
P1 sigtf In=N1 den=1e-7;2e-4;1
```
settings: dt 0.00001, rate 0.02

### Thermostat (Signals and control)
On below, off above: a relay with two thresholds never comes to rest, and doesn’t need to
```
K1 sigconst Out=N1 v=21
A1 sigsum In1=N1 In2=N2 Out=N3
N1 sigrelay In=N3 Out=N4 on=500m off=-500m
G1 siggain In=N4 Out=N5 k=20
A2 sigsum In1=N5 In2=N6 Out=N7 s2=+
K2 sigconst Out=N6 v=8
P1 siglag In=N7 Out=N2 T=20
Y1 sigmeter In=N2 unit=°C
```
settings: dt 0.01, rate 10

### PID control loop (Signals and control)
The controller brings a slow, swinging system to its setpoint. Change Kp, Ki and Kd while it runs
```
S1 sigstep Out=N1 t=500m
A1 sigsum In1=N1 In2=N2 Out=N3
C1 sigpid In=N3 Out=N4 kp=3 ki=2.5 kd=1 N=60
P1 sigosc In=N4 Out=N2 wn=2 z=250m
Y1 sigmeter In=N2
```
settings: dt 0.001, rate 1

### P, PI and PID side by side (Signals and control)
The same plant with three controllers: what is left over, what overshoots, what is quick
```
S1 sigstep Out=N1 t=200m
A1 sigsum In1=N1 In2=N2 Out=N3
C1 sigpid In=N3 Out=N4 kp=3 ki=0
P1 sigtf In=N4 Out=N2 den=0.4;1.4;1
A2 sigsum In1=N1 In2=N5 Out=N6
C2 sigpid In=N6 Out=N7 kp=3 ki=2.4
P2 sigtf In=N7 Out=N5 den=0.4;1.4;1
A3 sigsum In1=N1 In2=N8 Out=N9
C3 sigpid In=N9 Out=N10 kp=6 ki=5 kd=1.4 N=80
P3 sigtf In=N10 Out=N8 den=0.4;1.4;1
```
settings: dt 0.001, rate 1

### Wind-up (Signals and control)
Both controllers can give at most 3. The upper one is told so; the lower one goes on adding, and overshoots
```
S1 sigstep Out=N1 t=200m b=2
A1 sigsum In1=N1 In2=N2 Out=N3
C1 sigpid In=N3 Out=N4 ki=3 lim=true lo=-3 hi=3
N1 sigsat In=N4 Out=N5 lo=-3 hi=3
P1 siglag In=N5 Out=N2 T=1.5
A2 sigsum In1=N1 In2=N6 Out=N7
C2 sigpid In=N7 Out=N8 ki=3 lo=-3 hi=3
N2 sigsat In=N8 Out=N9 lo=-3 hi=3
P2 siglag In=N9 Out=N6 T=1.5
```
settings: dt 0.001, rate 1

### Motor speed control (Signals and control)
A real motor in the loop: signals set its voltage, its encoder gives the speed back, and a load comes on at 2 s
```
S1 sigstep Out=N1 t=200m b=100
A1 sigsum In1=N1 In2=N2 Out=N3
C1 sigpid In=N3 Out=N4 kp=120m ki=1.6 lim=true hi=24
X1 s2v In=N4 +=N5 -=GND
M1 encmotor +=N5 -=GND Loadtorque=N6 Speed=N2
S2 sigstep Out=N6 t=2 b=150m
Y1 sigmeter In=N2 unit=rad/s
```
settings: dt 0.001, rate 1

### How far from swinging (Signals and control)
A loop with three lags. Its gain margin says how much more gain it can take: try the gain at 8
```
S1 sigstep Out=N1 t=200m
A1 sigsum In1=N1 In2=N2 Out=N3
G1 siggain In=N3 Out=N4 k=3
P1 sigtf In=N4 Out=N2 den=1;3;3;1
Y1 sigmeter In=N2
```
settings: dt 0.001, rate 1

### Nyquist and a delay (Signals and control)
A delay in the loop turns the curve round the middle, closer and closer to −1
```
S1 sigstep Out=N1
A1 sigsum In1=N1 In2=N2 Out=N3
C1 sigpid In=N3 Out=N4 kp=1.2 ki=900m
P1 siglag In=N4 Out=N5 T=1
P2 sigdelay In=N5 Out=N2 T=600m
Y1 sigmeter In=N2
```
settings: dt 0.001, rate 1

### Root locus (Signals and control)
Where the poles go as the gain grows: at first quicker, then swinging, in the end unstable
```
S1 sigstep Out=N1
A1 sigsum In1=N1 In2=N2 Out=N3
G1 siggain In=N3 Out=N4
P1 sigtf In=N4 Out=N2 num=1;3 den=1;7;14;8;0
Y1 sigmeter In=N2
```
settings: dt 0.001, rate 1

### Digital controller (Signals and control)
The same controller worked out ten times a second: it looks, thinks, and holds its answer
```
S1 sigstep Out=N1 t=500m
A1 sigsum In1=N1 In2=N2 Out=N3
Z1 sigzoh In=N3 Out=N4
Z2 sigdtf In=N4 Out=N5 num=2.2;-2 den=1;-1
P1 siglag In=N5 Out=N2 T=1
Y1 sigmeter In=N2
```
settings: dt 0.001, rate 1

### Start and stop (PLC and automation)
A PLC with two buttons and a lamp. Press Start and let go: the lamp stays on by its own contact. Double-tap the PLC to see its ladder
```
PLC1 plc +24V=N1 M=N2 I0.0=N3 I0.1=N4 Q0.0=N5 M=N2
S1 button 1=N1 2=N3
S2 button 1=N1 2=N4
LA1 lamp 1=N5 2=N2 v=24
```
settings: dt 0.001, rate 1

### Stairway light (PLC and automation)
Each press lights the stairs for five more seconds: an off-delay timer
```
PLC1 plc +24V=N1 M=N2 I0.0=N3 Q0.0=N4 AQ0=N5 M=N2
S1 button 1=N1 2=N3
LA1 lamp 1=N4 2=N2 v=24 p=7
VM1 voltmeter +=N5 -=N2
```
settings: dt 0.001, rate 1

### Opening hours (PLC and automation)
A ladder with a clock, a counter and a text on the screen. The light follows the opening hours, or the key Z1 on the PLC; the button counts visitors. Five minutes pass in a second
```
PLC1 plc +24V=N1 M=N2 I0.0=N3 Q0.0=N4 M=N2 clock=2026-12-2807:30 fast=300
S1 button 1=N1 2=N3
LA1 lamp 1=N4 2=N2 v=24 p=7
```
settings: dt 0.001, rate 1

### Keep a tank filled (PLC and automation)
Water is always taken from the tank. The pump starts at the low float and stops at the high one
```
PLC1 plc M=N1 I0.0=Low I0.1=High Q0.0=Pump M=N1
TK1 m_tank PUMP=Pump LOW=Low HIGH=High use=5 v0=35
```
settings: dt 0.001, rate 1

### Tank level in volts (PLC and automation)
The level sensor gives 0 to 10 V. The program compares it with a setpoint in a memory word and opens the pump or the valve
```
PLC1 plc +24V=N1 M=N2 I0.0=N3 I0.1=N4 AI0=Level Q0.0=Pump Q0.1=Valve AQ0=Setpoint M=N2
S1 button 1=N1 2=N3
S2 button 1=N1 2=N4
TK1 m_tank PUMP=Pump VALVE=Valve LEVEL=Level v0=10
```
settings: dt 0.001, rate 1

### From tank to tank (PLC and automation)
Two pumps fill the upper tank; its valve lets the water run on into the lower one, from OUT to IN. The PLC keeps the lower one between its floats
```
PLC1 plc +24V=24V M=N1 I0.0=Low I0.1=High I0.2=LowUp I0.3=HighUp Q0.0=Pump1 L0.0=24V Q0.1=Pump2 L0.1=24V Q0.2=Valve M=N1 relay=Q0.0Q0.1
TK1 m_tank PUMP1=Pump1 PUMP2=Pump2 VALVE=Valve LOW=LowUp HIGH=HighUp OUT=N2 pumps=2 fill=6 drain=14 v0=60
TK2 m_tank LOW=Low HIGH=High IN=N2 use=6 v0=30
```
settings: dt 0.001, rate 1

### Five boxes at a time (PLC and automation)
States and a counter: the belt runs until five boxes have left, then waits three seconds for the next crate
```
PLC1 plc M=N1 I0.0=End Q0.0=Belt Q0.7=N2 M=N1
CV1 m_belt BELT=Belt EYEOUT=End pushers=0 every=1.5 black=0 silver=0
LA1 lamp 1=N2 2=N1 v=24
```
settings: dt 0.001, rate 1

### Red, black and silver boxes (PLC and automation)
The light barrier sees red and silver, the metal sensor black and silver: from the two together the PLC knows each box, and pushes it into its own bin
```
PLC1 plc M=N1 I0.0=Eye1 I0.1=Metal1 I0.2=Eye2 I0.3=Metal2 I0.4=Eye3 I0.5=Metal3 Q0.0=Belt Q0.1=Push1 Q0.2=Push2 Q0.3=Push3 M=N1
CV1 m_belt BELT=Belt PUSH1=Push1 PUSH2=Push2 PUSH3=Push3 EYE1=Eye1 METAL1=Metal1 EYE2=Eye2 METAL2=Metal2 EYE3=Eye3 METAL3=Metal3
```
settings: dt 0.001, rate 1

### Two conveyors in a row (PLC and automation)
The first conveyor pushes off what its metal sensor sees; the red boxes leave it by OUT and go on at the second one, which counts them
```
PLC1 plc M=N1 I0.0=Metal I0.1=End Q0.0=Belt Q0.1=Push Q0.2=Belt2 M=N1
CV1 m_belt BELT=Belt PUSH1=Push METAL1=Metal OUT=N2 pushers=1 name1=metal
CV2 m_belt BELT=Belt2 EYEOUT=End IN=N2 pushers=0
```
settings: dt 0.001, rate 1

### Lift for three floors (PLC and automation)
Calls are remembered in ladder, the ride is a chart of states. Tap the call buttons at the floors
```
PLC1 plc M=N1 I0.0=F1 I0.1=F2 I0.2=F3 I0.3=B1 I0.4=B2 I0.5=B3 I0.6=Closed I0.7=Opened Q0.0=Up Q0.1=Down Q0.2=Open Q0.3=Close M=N1
LF1 m_lift UP=Up DOWN=Down OPEN=Open CLOSE=Close F1=F1 F2=F2 F3=F3 B1=B1 B2=B2 B3=B3 CLOSED=Closed OPENED=Opened
```
settings: dt 0.001, rate 1

### Traffic lights (PLC and automation)
A chart of states drives a crossing. The side road gets its green only when a car waits there, or somebody presses WALK 1 to cross the main road
```
PLC1 plc M=N1 I0.0=Car I0.1=Walk Q0.0=R1 Q0.1=Y1 Q0.2=G1 Q0.3=R2 Q0.4=Y2 Q0.5=G2 Q0.6=PR1 Q0.7=PG1 Q1.0=PR2 Q1.1=PG2 M=N1 dq=10
TL1 m_cross R1=R1 Y1=Y1 G1=G1 R2=R2 Y2=Y2 G2=G2 PR1=PR1 PG1=PG1 PR2=PR2 PG2=PG2 CAR2=Car WALK1=Walk
```
settings: dt 0.001, rate 1

### Start and stop, in FBD (PLC in FBD)
The same with function blocks: SET/RESET remembers which button came last. The lamp comes on a second later, and the screen says so
```
PLC1 plc +24V=N1 M=N2 I0.0=N3 I0.1=N4 Q0.0=N5 M=N2
S1 button 1=N1 2=N3
S2 button 1=N1 2=N4
LA1 lamp 1=N5 2=N2 v=24
```
settings: dt 0.001, rate 1

### Stairway light, in FBD (PLC in FBD)
The same as “Stairway light”, programmed with function blocks
```
PLC1 plc +24V=N1 M=N2 I0.0=N3 Q0.0=N4 AQ0=N5 M=N2
S1 button 1=N1 2=N3
LA1 lamp 1=N4 2=N2 v=24 p=7
VM1 voltmeter +=N5 -=N2
```
settings: dt 0.001, rate 1

### Keep a tank filled, in FBD (PLC in FBD)
The same as “Keep a tank filled”, programmed with function blocks
```
PLC1 plc M=N1 I0.0=Low I0.1=High Q0.0=Pump M=N1
TK1 m_tank PUMP=Pump LOW=Low HIGH=High use=5 v0=35
```
settings: dt 0.001, rate 1

### Tank level in volts, in FBD (PLC in FBD)
The same as “Tank level in volts”, programmed with function blocks
```
PLC1 plc +24V=N1 M=N2 I0.0=N3 I0.1=N4 AI0=Level Q0.0=Pump Q0.1=Valve AQ0=Setpoint M=N2
S1 button 1=N1 2=N3
S2 button 1=N1 2=N4
TK1 m_tank PUMP=Pump VALVE=Valve LEVEL=Level v0=10
```
settings: dt 0.001, rate 1

### Greenhouse window (PLC in FBD)
Function blocks with numbers and the time of day: by day the window opens when it is warm, at noon already above 10 °C, at night never. Turn the knob for the temperature. A day takes 48 seconds
```
PLC1 plc M=GND AI0=N1 Q0.0=N2 M=GND clock=2026-12-2805:00 fast=1.8k
V1 rail +=VCC v=10
RV1 pot 1=VCC 2=GND W=N1
LA1 lamp 1=N2 2=GND v=24
```
settings: dt 0.001, rate 1

### A tank in steps (PLC in FBD)
A chart of steps among the function blocks, as Zelio’s SFC: fill, let it settle for three seconds, empty, and again. Press Start once
```
PLC1 plc +24V=N1 M=N2 I0.0=Low I0.1=High I0.2=N3 Q0.0=Pump Q0.1=Valve M=N2
S1 button 1=N1 2=N3
TK1 m_tank PUMP=Pump VALVE=Valve LOW=Low HIGH=High v0=10
```
settings: dt 0.001, rate 1

### Five boxes at a time, in FBD (PLC in FBD)
The same as “Five boxes at a time”, programmed with function blocks
```
PLC1 plc M=N1 I0.0=End Q0.0=Belt Q0.7=N2 M=N1
CV1 m_belt BELT=Belt EYEOUT=End pushers=0 every=1.5 black=0 silver=0
LA1 lamp 1=N2 2=N1 v=24
```
settings: dt 0.001, rate 1

### Red, black and silver boxes, in FBD (PLC in FBD)
The same as “Red, black and silver boxes”, programmed with function blocks
```
PLC1 plc M=N1 I0.0=Eye1 I0.1=Metal1 I0.2=Eye2 I0.3=Metal2 I0.4=Eye3 I0.5=Metal3 Q0.0=Belt Q0.1=Push1 Q0.2=Push2 Q0.3=Push3 M=N1
CV1 m_belt BELT=Belt PUSH1=Push1 PUSH2=Push2 PUSH3=Push3 EYE1=Eye1 METAL1=Metal1 EYE2=Eye2 METAL2=Metal2 EYE3=Eye3 METAL3=Metal3
```
settings: dt 0.001, rate 1

### Traffic lights, in FBD (PLC in FBD)
The same as “Traffic lights”, programmed with function blocks
```
PLC1 plc M=N1 I0.0=Car I0.1=Walk Q0.0=R1 Q0.1=Y1 Q0.2=G1 Q0.3=R2 Q0.4=Y2 Q0.5=G2 Q0.6=PR1 Q0.7=PG1 Q1.0=PR2 Q1.1=PG2 M=N1 dq=10
TL1 m_cross R1=R1 Y1=Y1 G1=G1 R2=R2 Y2=Y2 G2=G2 PR1=PR1 PG1=PG1 PR2=PR2 PG2=PG2 CAR2=Car WALK1=Walk
```
settings: dt 0.001, rate 1

### Water in batches (PLC in states and FBD)
The chart says what comes after what: fill, settle, empty. The blocks beside it switch the plant on, compare the level, and count the batches. Three batches, then it stops: Start begins again
```
PLC1 plc +24V=N1 M=GND I0.0=N2 I0.1=N3 AI0=Level Q0.0=Pump Q0.1=Valve Q0.2=Lamp M=GND
S1 button 1=N1 2=N2
S2 button 1=N1 2=N3
TK1 m_tank PUMP=Pump VALVE=Valve LEVEL=Level fill=20 drain=20 v0=10
LA1 lamp 1=Lamp 2=GND v=24
```
settings: dt 0.001, rate 1

### Five boxes at a time, in states and FBD (PLC in states and FBD)
The same as “Five boxes at a time”: the order of things is a chart of states, the logic beside it function blocks
```
PLC1 plc M=N1 I0.0=End Q0.0=Belt Q0.7=N2 M=N1
CV1 m_belt BELT=Belt EYEOUT=End pushers=0 every=1.5 black=0 silver=0
LA1 lamp 1=N2 2=N1 v=24
```
settings: dt 0.001, rate 1

### Traffic lights, in states and FBD (PLC in states and FBD)
The same as “Traffic lights”: the order of things is a chart of states, the logic beside it function blocks
```
PLC1 plc M=N1 I0.0=Car I0.1=Walk Q0.0=R1 Q0.1=Y1 Q0.2=G1 Q0.3=R2 Q0.4=Y2 Q0.5=G2 Q0.6=PR1 Q0.7=PG1 Q1.0=PR2 Q1.1=PG2 M=N1 dq=10
TL1 m_cross R1=R1 Y1=Y1 G1=G1 R2=R2 Y2=Y2 G2=G2 PR1=PR1 PG1=PG1 PR2=PR2 PG2=PG2 CAR2=Car WALK1=Walk
```
settings: dt 0.001, rate 1

### Lift for three floors, in states and FBD (PLC in states and FBD)
The same as “Lift for three floors”: the order of things is a chart of states, the logic beside it function blocks
```
PLC1 plc M=N1 I0.0=F1 I0.1=F2 I0.2=F3 I0.3=B1 I0.4=B2 I0.5=B3 I0.6=Closed I0.7=Opened Q0.0=Up Q0.1=Down Q0.2=Open Q0.3=Close M=N1
LF1 m_lift UP=Up DOWN=Down OPEN=Open CLOSE=Close F1=F1 F2=F2 F3=F3 B1=B1 B2=B2 B3=B3 CLOSED=Closed OPENED=Opened
```
settings: dt 0.001, rate 1

### MPS I: dispenser, in states and FBD (PLC in states and FBD)
The same as “MPS I: dispenser”: the order of things is a chart of states, the logic beside it function blocks
```
PLC1 plc M=N1 I0.0=NoParts I0.1=PusherIn I0.2=PusherOut I0.3=AtPickup I0.4=AtNext I0.5=Sucked Q0.0=Push Q0.1=ToPickup Q0.2=ToNext Q0.3=Vacuum Q0.4=BlowOff M=N1 ai=0 aq=0
MPS1 mps1 PUSHEROUT=Push ARMIN=ToPickup ARMOUT=ToNext VACUUM=Vacuum BLOWOFF=BlowOff NOPARTS=NoParts PUSHERATIN=PusherIn PUSHERATOUT=PusherOut ARMATIN=AtPickup ARMATOUT=AtNext VACUUMOK=Sucked
```
settings: dt 0.001, rate 1

### MPS II: turnover, in states and FBD (PLC in states and FBD)
The same as “MPS II: turnover”: the order of things is a chart of states, the logic beside it function blocks
```
PLC1 plc M=N1 I0.0=AtLeft I0.1=AtRight I0.2=Closed I0.3=Open I0.4=Up I0.5=Down I0.6=Part I0.7=RightWayUp I1.0=AtPickup I1.1=AtNext I1.2=Sucked Q0.0=TurnLeft Q0.1=TurnRight Q0.2=Grip Q0.3=LiftUp Q0.4=LiftDown Q0.5=ToPickup Q0.6=ToNext Q0.7=Vacuum Q1.0=BlowOff M=N1 di=11 dq=9 ai=0 aq=0
MPS1 mps2 TURNLEFT=TurnLeft TURNRIGHT=TurnRight GRIP=Grip LIFTUP=LiftUp LIFTDOWN=LiftDown ARMIN=ToPickup ARMOUT=ToNext VACUUMIN=Vacuum VACUUMOUT=BlowOff ATLEFT=AtLeft ATRIGHT=AtRight CLOSED=Closed OPEN=Open UP=Up DOWN=Down PART=Part RIGHTWAYUP=RightWayUp ARMATIN=AtPickup ARMATOUT=AtNext VACUUMOK=Sucked
```
settings: dt 0.001, rate 1

### MPS III: drilling, in states and FBD (PLC in states and FBD)
The same as “MPS III: drilling”: the order of things is a chart of states, the logic beside it function blocks
```
PLC1 plc M=N1 I0.0=InPosition I0.1=PartAt1 I0.2=PartAt3 I0.3=HoleOnTop I0.4=Up I0.5=Down Q0.0=Turn Q0.1=Eject Q0.2=Test Q0.3=Clamp Q0.4=Lower Q0.5=Raise Q0.6=Drill M=N1 ai=0 aq=0
MPS1 mps3 TURNTABLE=Turn EJECT=Eject TESTDOWN=Test CLAMP=Clamp DRILLLOWER=Lower DRILLRAISE=Raise DRILLON=Drill TABLEINPOSITION=InPosition PARTAT1=PartAt1 PARTAT3=PartAt3 HOLEONTOP=HoleOnTop UP=Up DOWN=Down
```
settings: dt 0.001, rate 1

### MPS IV: handling, in states and FBD (PLC in states and FBD)
The same as “MPS IV: handling”: the order of things is a chart of states, the logic beside it function blocks
```
PLC1 plc +24V=24V M=N1 I0.0=AtPickup I0.1=AtSlide I0.2=AtNext I0.3=Up I0.4=Down I0.5=Laser I0.6=Metal I0.7=RightWayUp I1.0=Hole I1.1=Part I1.2=Red I1.3=Black I1.4=Silver I1.5=UpsideDown I1.6=NoHole Q0.0=ToPickup Q0.1=ToNext Q0.2=OpenIt Q0.3=Lower M=N1 di=15 ai=0 aq=0
MPS1 mps4 TOPICKUP=ToPickup TOOUT=ToNext GRIPPEROPEN=OpenIt GRIPPERDOWN=Lower ATPICKUP=AtPickup ATUP=Up ATDOWN=Down LASER=Laser METAL=Metal ATSLIDE=AtSlide ATOUT=AtNext HOLE=Hole PART=Part RIGHTWAYUP=RightWayUp
S1 switch 1=24V 2=Red
S2 switch 1=24V 2=Black closed=true
S3 switch 1=24V 2=Silver
S4 switch 1=24V 2=UpsideDown
S5 switch 1=24V 2=NoHole
```
settings: dt 0.001, rate 1

### MPS V: sorting, in states and FBD (PLC in states and FBD)
The same as “MPS V: sorting”: the order of things is a chart of states, the logic beside it function blocks
```
PLC1 plc M=N1 I0.0=Part I0.1=Metal I0.2=NotBlack I0.3=Gate1In I0.4=Gate1Out I0.5=Gate2In I0.6=Gate2Out I0.7=Full Q0.0=StopBack Q0.1=Gate1 Q0.2=Gate2 Q0.3=Belt M=N1 ai=0 aq=0
MPS1 mps5 STOPPERBACK=StopBack GATE1OUT=Gate1 GATE2OUT=Gate2 BELTON=Belt PART=Part METAL=Metal NOTBLACK=NotBlack GATE1ATIN=Gate1In GATE1ATOUT=Gate1Out GATE2ATIN=Gate2In GATE2ATOUT=Gate2Out SLIDEFULL=Full
```
settings: dt 0.001, rate 1

### The whole MPS line, in states and FBD (PLC in states and FBD)
The same as “The whole MPS line”: the order of things is a chart of states, the logic beside it function blocks
```
PLC1 plc M=N1 I0.0=1.NoParts I0.1=1.PusherIn I0.2=1.PusherOut I0.3=1.AtPickup I0.4=1.AtNext I0.5=1.Sucked I0.6=2.Ready Q0.0=1.Push Q0.1=1.ToPickup Q0.2=1.ToNext Q0.3=1.Vacuum Q0.4=1.BlowOff M=N1 ai=0 aq=0
MPS1 mps1 PUSHEROUT=1.Push ARMIN=1.ToPickup ARMOUT=1.ToNext VACUUM=1.Vacuum BLOWOFF=1.BlowOff NOPARTS=1.NoParts PUSHERATIN=1.PusherIn PUSHERATOUT=1.PusherOut ARMATIN=1.AtPickup ARMATOUT=1.AtNext VACUUMOK=1.Sucked OUT=N2
PLC2 plc M=N1 I0.0=2.AtLeft I0.1=2.AtRight I0.2=2.Closed I0.3=2.Open I0.4=2.Up I0.5=2.Down I0.6=2.Part I0.7=2.RightWayUp I1.0=2.AtPickup I1.1=2.AtNext I1.2=2.Sucked I1.3=3.Ready Q0.0=2.TurnLeft Q0.1=2.TurnRight Q0.2=2.Grip Q0.3=2.LiftUp Q0.4=2.LiftDown Q0.5=2.ToPickup Q0.6=2.ToNext Q0.7=2.Vacuum Q1.0=2.BlowOff Q1.1=2.Ready M=N1 di=12 dq=10 ai=0 aq=0
MPS2 mps2 TURNLEFT=2.TurnLeft TURNRIGHT=2.TurnRight GRIP=2.Grip LIFTUP=2.LiftUp LIFTDOWN=2.LiftDown ARMIN=2.ToPickup ARMOUT=2.ToNext VACUUMIN=2.Vacuum VACUUMOUT=2.BlowOff ATLEFT=2.AtLeft ATRIGHT=2.AtRight CLOSED=2.Closed OPEN=2.Open UP=2.Up DOWN=2.Down PART=2.Part RIGHTWAYUP=2.RightWayUp ARMATIN=2.AtPickup ARMATOUT=2.AtNext VACUUMOK=2.Sucked IN=N2 OUT=N3
PLC3 plc M=N1 I0.0=3.InPosition I0.1=3.PartAt1 I0.2=3.PartAt3 I0.3=3.HoleOnTop I0.4=3.Up I0.5=3.Down I0.6=4.Ready Q0.0=3.Turn Q0.1=3.Eject Q0.2=3.Test Q0.3=3.Clamp Q0.4=3.Lower Q0.5=3.Raise Q0.6=3.Drill Q0.7=3.Ready M=N1 ai=0 aq=0
MPS3 mps3 TURNTABLE=3.Turn EJECT=3.Eject TESTDOWN=3.Test CLAMP=3.Clamp DRILLLOWER=3.Lower DRILLRAISE=3.Raise DRILLON=3.Drill TABLEINPOSITION=3.InPosition PARTAT1=3.PartAt1 PARTAT3=3.PartAt3 HOLEONTOP=3.HoleOnTop UP=3.Up DOWN=3.Down IN=N3 OUT=N4
PLC4 plc +24V=4.24V M=N1 I0.0=4.AtPickup I0.1=4.AtSlide I0.2=4.AtNext I0.3=4.Up I0.4=4.Down I0.5=4.Laser I0.6=4.Metal I0.7=4.RightWayUp I1.0=4.Hole I1.1=4.Part I1.2=5.Ready I1.3=4.Red I1.4=4.Black I1.5=4.Silver I1.6=4.UpsideDown I1.7=4.NoHole Q0.0=4.ToPickup Q0.1=4.ToNext Q0.2=4.OpenIt Q0.3=4.Lower Q0.4=4.Ready M=N1 di=16 ai=0 aq=0
MPS4 mps4 TOPICKUP=4.ToPickup TOOUT=4.ToNext GRIPPEROPEN=4.OpenIt GRIPPERDOWN=4.Lower ATPICKUP=4.AtPickup ATUP=4.Up ATDOWN=4.Down LASER=4.Laser METAL=4.Metal ATSLIDE=4.AtSlide ATOUT=4.AtNext HOLE=4.Hole PART=4.Part RIGHTWAYUP=4.RightWayUp IN=N4 OUT=N5
S1 switch 1=4.24V 2=4.Red
S2 switch 1=4.24V 2=4.Black closed=true
S3 switch 1=4.24V 2=4.Silver
S4 switch 1=4.24V 2=4.UpsideDown
S5 switch 1=4.24V 2=4.NoHole
PLC5 plc M=N1 I0.0=5.Part I0.1=5.Metal I0.2=5.NotBlack I0.3=5.Gate1In I0.4=5.Gate1Out I0.5=5.Gate2In I0.6=5.Gate2Out I0.7=5.Full Q0.0=5.StopBack Q0.1=5.Gate1 Q0.2=5.Gate2 Q0.3=5.Belt Q0.4=5.Ready M=N1 ai=0 aq=0
MPS5 mps5 STOPPERBACK=5.StopBack GATE1OUT=5.Gate1 GATE2OUT=5.Gate2 BELTON=5.Belt PART=5.Part METAL=5.Metal NOTBLACK=5.NotBlack GATE1ATIN=5.Gate1In GATE1ATOUT=5.Gate1Out GATE2ATIN=5.Gate2In GATE2ATOUT=5.Gate2Out SLIDEFULL=5.Full IN=N5
```
settings: dt 0.002, rate 1

### MPS I: dispenser (MPS stations)
The first of five stations as in a school’s automation lab. A pusher takes parts out of a magazine, and an arm with a suction cup hands them on. Select the station to put parts into its magazine
```
PLC1 plc M=N1 I0.0=NoParts I0.1=PusherIn I0.2=PusherOut I0.3=AtPickup I0.4=AtNext I0.5=Sucked Q0.0=Push Q0.1=ToPickup Q0.2=ToNext Q0.3=Vacuum Q0.4=BlowOff M=N1 ai=0 aq=0
MPS1 mps1 PUSHEROUT=Push ARMIN=ToPickup ARMOUT=ToNext VACUUM=Vacuum BLOWOFF=BlowOff NOPARTS=NoParts PUSHERATIN=PusherIn PUSHERATOUT=PusherOut ARMATIN=AtPickup ARMATOUT=AtNext VACUUMOK=Sucked
```
settings: dt 0.001, rate 1

### MPS II: turnover (MPS stations)
Some parts come in upside down. The gripper lifts those and turns them over, and the arm hands all of them on the right way up
```
PLC1 plc M=N1 I0.0=AtLeft I0.1=AtRight I0.2=Closed I0.3=Open I0.4=Up I0.5=Down I0.6=Part I0.7=RightWayUp I1.0=AtPickup I1.1=AtNext I1.2=Sucked Q0.0=TurnLeft Q0.1=TurnRight Q0.2=Grip Q0.3=LiftUp Q0.4=LiftDown Q0.5=ToPickup Q0.6=ToNext Q0.7=Vacuum Q1.0=BlowOff M=N1 di=11 dq=9 ai=0 aq=0
MPS1 mps2 TURNLEFT=TurnLeft TURNRIGHT=TurnRight GRIP=Grip LIFTUP=LiftUp LIFTDOWN=LiftDown ARMIN=ToPickup ARMOUT=ToNext VACUUMIN=Vacuum VACUUMOUT=BlowOff ATLEFT=AtLeft ATRIGHT=AtRight CLOSED=Closed OPEN=Open UP=Up DOWN=Down PART=Part RIGHTWAYUP=RightWayUp ARMATIN=AtPickup ARMATOUT=AtNext VACUUMOK=Sucked
```
settings: dt 0.001, rate 1

### MPS III: drilling (MPS stations)
A rotary table with four places at work at the same time. The program remembers what the probe found, and drills only the parts whose hole is on top
```
PLC1 plc M=N1 I0.0=InPosition I0.1=PartAt1 I0.2=PartAt3 I0.3=HoleOnTop I0.4=Up I0.5=Down Q0.0=Turn Q0.1=Eject Q0.2=Test Q0.3=Clamp Q0.4=Lower Q0.5=Raise Q0.6=Drill M=N1 ai=0 aq=0
MPS1 mps3 TURNTABLE=Turn EJECT=Eject TESTDOWN=Test CLAMP=Clamp DRILLLOWER=Lower DRILLRAISE=Raise DRILLON=Drill TABLEINPOSITION=InPosition PARTAT1=PartAt1 PARTAT3=PartAt3 HOLEONTOP=HoleOnTop UP=Up DOWN=Down
```
settings: dt 0.001, rate 1

### MPS IV: handling (MPS stations)
A gripper on an axis tells the parts apart by their colour, by which way up they lie and by their hole. Five switches choose which go onto the slide
```
PLC1 plc +24V=24V M=N1 I0.0=AtPickup I0.1=AtSlide I0.2=AtNext I0.3=Up I0.4=Down I0.5=Laser I0.6=Metal I0.7=RightWayUp I1.0=Hole I1.1=Part I1.2=Red I1.3=Black I1.4=Silver I1.5=UpsideDown I1.6=NoHole Q0.0=ToPickup Q0.1=ToNext Q0.2=OpenIt Q0.3=Lower M=N1 di=15 ai=0 aq=0
MPS1 mps4 TOPICKUP=ToPickup TOOUT=ToNext GRIPPEROPEN=OpenIt GRIPPERDOWN=Lower ATPICKUP=AtPickup ATUP=Up ATDOWN=Down LASER=Laser METAL=Metal ATSLIDE=AtSlide ATOUT=AtNext HOLE=Hole PART=Part RIGHTWAYUP=RightWayUp
S1 switch 1=24V 2=Red
S2 switch 1=24V 2=Black closed=true
S3 switch 1=24V 2=Silver
S4 switch 1=24V 2=UpsideDown
S5 switch 1=24V 2=NoHole
```
settings: dt 0.001, rate 1

### MPS V: sorting (MPS stations)
A stopper, two sensors and two gates: red, silver and black parts each onto their own slide. Tap a slide to empty it
```
PLC1 plc M=N1 I0.0=Part I0.1=Metal I0.2=NotBlack I0.3=Gate1In I0.4=Gate1Out I0.5=Gate2In I0.6=Gate2Out I0.7=Full Q0.0=StopBack Q0.1=Gate1 Q0.2=Gate2 Q0.3=Belt M=N1 ai=0 aq=0
MPS1 mps5 STOPPERBACK=StopBack GATE1OUT=Gate1 GATE2OUT=Gate2 BELTON=Belt PART=Part METAL=Metal NOTBLACK=NotBlack GATE1ATIN=Gate1In GATE1ATOUT=Gate1Out GATE2ATIN=Gate2In GATE2ATOUT=Gate2Out SLIDEFULL=Full
```
settings: dt 0.001, rate 1

### The whole MPS line (MPS stations)
All five stations, each with a PLC of its own. The parts go from OUT to IN: dispensed, turned the right way up, drilled, the black ones taken out, and the rest sorted. Each tells the one before it when it is ready for the next part
```
PLC1 plc M=N1 I0.0=1.NoParts I0.1=1.PusherIn I0.2=1.PusherOut I0.3=1.AtPickup I0.4=1.AtNext I0.5=1.Sucked I0.6=2.Ready Q0.0=1.Push Q0.1=1.ToPickup Q0.2=1.ToNext Q0.3=1.Vacuum Q0.4=1.BlowOff M=N1 ai=0 aq=0
MPS1 mps1 PUSHEROUT=1.Push ARMIN=1.ToPickup ARMOUT=1.ToNext VACUUM=1.Vacuum BLOWOFF=1.BlowOff NOPARTS=1.NoParts PUSHERATIN=1.PusherIn PUSHERATOUT=1.PusherOut ARMATIN=1.AtPickup ARMATOUT=1.AtNext VACUUMOK=1.Sucked OUT=N2
PLC2 plc M=N1 I0.0=2.AtLeft I0.1=2.AtRight I0.2=2.Closed I0.3=2.Open I0.4=2.Up I0.5=2.Down I0.6=2.Part I0.7=2.RightWayUp I1.0=2.AtPickup I1.1=2.AtNext I1.2=2.Sucked I1.3=3.Ready Q0.0=2.TurnLeft Q0.1=2.TurnRight Q0.2=2.Grip Q0.3=2.LiftUp Q0.4=2.LiftDown Q0.5=2.ToPickup Q0.6=2.ToNext Q0.7=2.Vacuum Q1.0=2.BlowOff Q1.1=2.Ready M=N1 di=12 dq=10 ai=0 aq=0
MPS2 mps2 TURNLEFT=2.TurnLeft TURNRIGHT=2.TurnRight GRIP=2.Grip LIFTUP=2.LiftUp LIFTDOWN=2.LiftDown ARMIN=2.ToPickup ARMOUT=2.ToNext VACUUMIN=2.Vacuum VACUUMOUT=2.BlowOff ATLEFT=2.AtLeft ATRIGHT=2.AtRight CLOSED=2.Closed OPEN=2.Open UP=2.Up DOWN=2.Down PART=2.Part RIGHTWAYUP=2.RightWayUp ARMATIN=2.AtPickup ARMATOUT=2.AtNext VACUUMOK=2.Sucked IN=N2 OUT=N3
PLC3 plc M=N1 I0.0=3.InPosition I0.1=3.PartAt1 I0.2=3.PartAt3 I0.3=3.HoleOnTop I0.4=3.Up I0.5=3.Down I0.6=4.Ready Q0.0=3.Turn Q0.1=3.Eject Q0.2=3.Test Q0.3=3.Clamp Q0.4=3.Lower Q0.5=3.Raise Q0.6=3.Drill Q0.7=3.Ready M=N1 ai=0 aq=0
MPS3 mps3 TURNTABLE=3.Turn EJECT=3.Eject TESTDOWN=3.Test CLAMP=3.Clamp DRILLLOWER=3.Lower DRILLRAISE=3.Raise DRILLON=3.Drill TABLEINPOSITION=3.InPosition PARTAT1=3.PartAt1 PARTAT3=3.PartAt3 HOLEONTOP=3.HoleOnTop UP=3.Up DOWN=3.Down IN=N3 OUT=N4
PLC4 plc +24V=4.24V M=N1 I0.0=4.AtPickup I0.1=4.AtSlide I0.2=4.AtNext I0.3=4.Up I0.4=4.Down I0.5=4.Laser I0.6=4.Metal I0.7=4.RightWayUp I1.0=4.Hole I1.1=4.Part I1.2=5.Ready I1.3=4.Red I1.4=4.Black I1.5=4.Silver I1.6=4.UpsideDown I1.7=4.NoHole Q0.0=4.ToPickup Q0.1=4.ToNext Q0.2=4.OpenIt Q0.3=4.Lower Q0.4=4.Ready M=N1 di=16 ai=0 aq=0
MPS4 mps4 TOPICKUP=4.ToPickup TOOUT=4.ToNext GRIPPEROPEN=4.OpenIt GRIPPERDOWN=4.Lower ATPICKUP=4.AtPickup ATUP=4.Up ATDOWN=4.Down LASER=4.Laser METAL=4.Metal ATSLIDE=4.AtSlide ATOUT=4.AtNext HOLE=4.Hole PART=4.Part RIGHTWAYUP=4.RightWayUp IN=N4 OUT=N5
S1 switch 1=4.24V 2=4.Red
S2 switch 1=4.24V 2=4.Black closed=true
S3 switch 1=4.24V 2=4.Silver
S4 switch 1=4.24V 2=4.UpsideDown
S5 switch 1=4.24V 2=4.NoHole
PLC5 plc M=N1 I0.0=5.Part I0.1=5.Metal I0.2=5.NotBlack I0.3=5.Gate1In I0.4=5.Gate1Out I0.5=5.Gate2In I0.6=5.Gate2Out I0.7=5.Full Q0.0=5.StopBack Q0.1=5.Gate1 Q0.2=5.Gate2 Q0.3=5.Belt Q0.4=5.Ready M=N1 ai=0 aq=0
MPS5 mps5 STOPPERBACK=5.StopBack GATE1OUT=5.Gate1 GATE2OUT=5.Gate2 BELTON=5.Belt PART=5.Part METAL=5.Metal NOTBLACK=5.NotBlack GATE1ATIN=5.Gate1In GATE1ATOUT=5.Gate1Out GATE2ATIN=5.Gate2In GATE2ATOUT=5.Gate2Out SLIDEFULL=5.Full IN=N5
```
settings: dt 0.002, rate 1

### MPS I: dispenser, in FBD (MPS stations in FBD)
The same as “MPS I: dispenser”, programmed with function blocks
```
PLC1 plc M=N1 I0.0=NoParts I0.1=PusherIn I0.2=PusherOut I0.3=AtPickup I0.4=AtNext I0.5=Sucked Q0.0=Push Q0.1=ToPickup Q0.2=ToNext Q0.3=Vacuum Q0.4=BlowOff M=N1 ai=0 aq=0
MPS1 mps1 PUSHEROUT=Push ARMIN=ToPickup ARMOUT=ToNext VACUUM=Vacuum BLOWOFF=BlowOff NOPARTS=NoParts PUSHERATIN=PusherIn PUSHERATOUT=PusherOut ARMATIN=AtPickup ARMATOUT=AtNext VACUUMOK=Sucked
```
settings: dt 0.001, rate 1

### MPS II: turnover, in FBD (MPS stations in FBD)
The same as “MPS II: turnover”, programmed with function blocks
```
PLC1 plc M=N1 I0.0=AtLeft I0.1=AtRight I0.2=Closed I0.3=Open I0.4=Up I0.5=Down I0.6=Part I0.7=RightWayUp I1.0=AtPickup I1.1=AtNext I1.2=Sucked Q0.0=TurnLeft Q0.1=TurnRight Q0.2=Grip Q0.3=LiftUp Q0.4=LiftDown Q0.5=ToPickup Q0.6=ToNext Q0.7=Vacuum Q1.0=BlowOff M=N1 di=11 dq=9 ai=0 aq=0
MPS1 mps2 TURNLEFT=TurnLeft TURNRIGHT=TurnRight GRIP=Grip LIFTUP=LiftUp LIFTDOWN=LiftDown ARMIN=ToPickup ARMOUT=ToNext VACUUMIN=Vacuum VACUUMOUT=BlowOff ATLEFT=AtLeft ATRIGHT=AtRight CLOSED=Closed OPEN=Open UP=Up DOWN=Down PART=Part RIGHTWAYUP=RightWayUp ARMATIN=AtPickup ARMATOUT=AtNext VACUUMOK=Sucked
```
settings: dt 0.001, rate 1

### MPS III: drilling, in FBD (MPS stations in FBD)
The same as “MPS III: drilling”, programmed with function blocks
```
PLC1 plc M=N1 I0.0=InPosition I0.1=PartAt1 I0.2=PartAt3 I0.3=HoleOnTop I0.4=Up I0.5=Down Q0.0=Turn Q0.1=Eject Q0.2=Test Q0.3=Clamp Q0.4=Lower Q0.5=Raise Q0.6=Drill M=N1 ai=0 aq=0
MPS1 mps3 TURNTABLE=Turn EJECT=Eject TESTDOWN=Test CLAMP=Clamp DRILLLOWER=Lower DRILLRAISE=Raise DRILLON=Drill TABLEINPOSITION=InPosition PARTAT1=PartAt1 PARTAT3=PartAt3 HOLEONTOP=HoleOnTop UP=Up DOWN=Down
```
settings: dt 0.001, rate 1

### MPS IV: handling, in FBD (MPS stations in FBD)
The same as “MPS IV: handling”, programmed with function blocks
```
PLC1 plc +24V=24V M=N1 I0.0=AtPickup I0.1=AtSlide I0.2=AtNext I0.3=Up I0.4=Down I0.5=Laser I0.6=Metal I0.7=RightWayUp I1.0=Hole I1.1=Part I1.2=Red I1.3=Black I1.4=Silver I1.5=UpsideDown I1.6=NoHole Q0.0=ToPickup Q0.1=ToNext Q0.2=OpenIt Q0.3=Lower M=N1 di=15 ai=0 aq=0
MPS1 mps4 TOPICKUP=ToPickup TOOUT=ToNext GRIPPEROPEN=OpenIt GRIPPERDOWN=Lower ATPICKUP=AtPickup ATUP=Up ATDOWN=Down LASER=Laser METAL=Metal ATSLIDE=AtSlide ATOUT=AtNext HOLE=Hole PART=Part RIGHTWAYUP=RightWayUp
S1 switch 1=24V 2=Red
S2 switch 1=24V 2=Black closed=true
S3 switch 1=24V 2=Silver
S4 switch 1=24V 2=UpsideDown
S5 switch 1=24V 2=NoHole
```
settings: dt 0.001, rate 1

### MPS V: sorting, in FBD (MPS stations in FBD)
The same as “MPS V: sorting”, programmed with function blocks
```
PLC1 plc M=N1 I0.0=Part I0.1=Metal I0.2=NotBlack I0.3=Gate1In I0.4=Gate1Out I0.5=Gate2In I0.6=Gate2Out I0.7=Full Q0.0=StopBack Q0.1=Gate1 Q0.2=Gate2 Q0.3=Belt M=N1 ai=0 aq=0
MPS1 mps5 STOPPERBACK=StopBack GATE1OUT=Gate1 GATE2OUT=Gate2 BELTON=Belt PART=Part METAL=Metal NOTBLACK=NotBlack GATE1ATIN=Gate1In GATE1ATOUT=Gate1Out GATE2ATIN=Gate2In GATE2ATOUT=Gate2Out SLIDEFULL=Full
```
settings: dt 0.001, rate 1

### The whole MPS line, in FBD (MPS stations in FBD)
The same as “The whole MPS line”, programmed with function blocks
```
PLC1 plc M=N1 I0.0=1.NoParts I0.1=1.PusherIn I0.2=1.PusherOut I0.3=1.AtPickup I0.4=1.AtNext I0.5=1.Sucked I0.6=2.Ready Q0.0=1.Push Q0.1=1.ToPickup Q0.2=1.ToNext Q0.3=1.Vacuum Q0.4=1.BlowOff M=N1 ai=0 aq=0
MPS1 mps1 PUSHEROUT=1.Push ARMIN=1.ToPickup ARMOUT=1.ToNext VACUUM=1.Vacuum BLOWOFF=1.BlowOff NOPARTS=1.NoParts PUSHERATIN=1.PusherIn PUSHERATOUT=1.PusherOut ARMATIN=1.AtPickup ARMATOUT=1.AtNext VACUUMOK=1.Sucked OUT=N2
PLC2 plc M=N1 I0.0=2.AtLeft I0.1=2.AtRight I0.2=2.Closed I0.3=2.Open I0.4=2.Up I0.5=2.Down I0.6=2.Part I0.7=2.RightWayUp I1.0=2.AtPickup I1.1=2.AtNext I1.2=2.Sucked I1.3=3.Ready Q0.0=2.TurnLeft Q0.1=2.TurnRight Q0.2=2.Grip Q0.3=2.LiftUp Q0.4=2.LiftDown Q0.5=2.ToPickup Q0.6=2.ToNext Q0.7=2.Vacuum Q1.0=2.BlowOff Q1.1=2.Ready M=N1 di=12 dq=10 ai=0 aq=0
MPS2 mps2 TURNLEFT=2.TurnLeft TURNRIGHT=2.TurnRight GRIP=2.Grip LIFTUP=2.LiftUp LIFTDOWN=2.LiftDown ARMIN=2.ToPickup ARMOUT=2.ToNext VACUUMIN=2.Vacuum VACUUMOUT=2.BlowOff ATLEFT=2.AtLeft ATRIGHT=2.AtRight CLOSED=2.Closed OPEN=2.Open UP=2.Up DOWN=2.Down PART=2.Part RIGHTWAYUP=2.RightWayUp ARMATIN=2.AtPickup ARMATOUT=2.AtNext VACUUMOK=2.Sucked IN=N2 OUT=N3
PLC3 plc M=N1 I0.0=3.InPosition I0.1=3.PartAt1 I0.2=3.PartAt3 I0.3=3.HoleOnTop I0.4=3.Up I0.5=3.Down I0.6=4.Ready Q0.0=3.Turn Q0.1=3.Eject Q0.2=3.Test Q0.3=3.Clamp Q0.4=3.Lower Q0.5=3.Raise Q0.6=3.Drill Q0.7=3.Ready M=N1 ai=0 aq=0
MPS3 mps3 TURNTABLE=3.Turn EJECT=3.Eject TESTDOWN=3.Test CLAMP=3.Clamp DRILLLOWER=3.Lower DRILLRAISE=3.Raise DRILLON=3.Drill TABLEINPOSITION=3.InPosition PARTAT1=3.PartAt1 PARTAT3=3.PartAt3 HOLEONTOP=3.HoleOnTop UP=3.Up DOWN=3.Down IN=N3 OUT=N4
PLC4 plc +24V=4.24V M=N1 I0.0=4.AtPickup I0.1=4.AtSlide I0.2=4.AtNext I0.3=4.Up I0.4=4.Down I0.5=4.Laser I0.6=4.Metal I0.7=4.RightWayUp I1.0=4.Hole I1.1=4.Part I1.2=5.Ready I1.3=4.Red I1.4=4.Black I1.5=4.Silver I1.6=4.UpsideDown I1.7=4.NoHole Q0.0=4.ToPickup Q0.1=4.ToNext Q0.2=4.OpenIt Q0.3=4.Lower Q0.4=4.Ready M=N1 di=16 ai=0 aq=0
MPS4 mps4 TOPICKUP=4.ToPickup TOOUT=4.ToNext GRIPPEROPEN=4.OpenIt GRIPPERDOWN=4.Lower ATPICKUP=4.AtPickup ATUP=4.Up ATDOWN=4.Down LASER=4.Laser METAL=4.Metal ATSLIDE=4.AtSlide ATOUT=4.AtNext HOLE=4.Hole PART=4.Part RIGHTWAYUP=4.RightWayUp IN=N4 OUT=N5
S1 switch 1=4.24V 2=4.Red
S2 switch 1=4.24V 2=4.Black closed=true
S3 switch 1=4.24V 2=4.Silver
S4 switch 1=4.24V 2=4.UpsideDown
S5 switch 1=4.24V 2=4.NoHole
PLC5 plc M=N1 I0.0=5.Part I0.1=5.Metal I0.2=5.NotBlack I0.3=5.Gate1In I0.4=5.Gate1Out I0.5=5.Gate2In I0.6=5.Gate2Out I0.7=5.Full Q0.0=5.StopBack Q0.1=5.Gate1 Q0.2=5.Gate2 Q0.3=5.Belt Q0.4=5.Ready M=N1 ai=0 aq=0
MPS5 mps5 STOPPERBACK=5.StopBack GATE1OUT=5.Gate1 GATE2OUT=5.Gate2 BELTON=5.Belt PART=5.Part METAL=5.Metal NOTBLACK=5.NotBlack GATE1ATIN=5.Gate1In GATE1ATOUT=5.Gate1Out GATE2ATIN=5.Gate2In GATE2ATOUT=5.Gate2Out SLIDEFULL=5.Full IN=N5
```
settings: dt 0.002, rate 1

### Three phases (Three-phase power)
Three voltages a third of a cycle apart, a load in star, and a power meter. The three currents add up to nothing: no current flows in the neutral
```
G1 src3 L1=L1 L2=L2 L3=L3 N=GND r=50m l=200µ
PM1 meter3 L1in=L1 L2in=L2 L3in=L3 L1out=N1 L2out=N2 L3out=N3 N=GND
Z1 load3 L1=N1 L2=N2 L3=N3 N=GND
```
settings: dt 0.0001, rate 0.02

### Phasors of a three-phase load (Three-phase power)
The same as arrows: voltages 120° apart, and each current behind its voltage by the load’s angle
```
G1 src3 L1=N1 L2=N2 L3=N3 N=GND r=50m l=200µ
Z1 load3 L1=N1 L2=N2 L3=N3 N=GND
```
settings: dt 0.0001, rate 0.02

### Star and delta (Three-phase power)
The same three resistors take three times the power in delta: each has the whole line voltage across it
```
G1 src3 L1=N1 L2=N2 L3=N3 N=GND r=50m l=200µ
PM1 meter3 L1in=N1 L2in=N2 L3in=N3 L1out=N4 L2out=N5 L3out=N6
PM2 meter3 L1in=N1 L2in=N2 L3in=N3 L1out=N7 L2out=N8 L3out=N9
Z1 load3 L1=N4 L2=N5 L3=N6 p=2k pf=1
Z2 load3 L1=N7 L2=N8 L3=N9 conn=Delta p=6k pf=1
```
settings: dt 0.0001, rate 0.05

### Power factor correction (Three-phase power)
Three capacitors give the reactive power the load needs, so the grid doesn’t have to: close the breaker and watch the current fall
```
G1 src3 L1=N1 L2=N2 L3=N3 N=GND r=50m l=200µ
PM1 meter3 L1in=N1 L2in=N2 L3in=N3 L1out=N4 L2out=N5 L3out=N6
Z1 load3 L1=N4 L2=N5 L3=N6 pf=700m
Q1 break3 L1in=N4 L2in=N5 L3in=N6 L1out=N7 L2out=N8 L3out=N9 closed=false auto=false
C1 capacitor 1=N7 2=N10 c=203µ
C2 capacitor 1=N8 2=N10 c=203µ
C3 capacitor 1=N9 2=N10 c=203µ
```
settings: dt 0.0001, rate 0.05

### From 10 kV to a house (Three-phase power)
A transformer in Dy11, a kilometre of cable and a load. In the phasors: the 30° between its sides, and what the cable takes
```
G1 src3 L1=N1 L2=N2 L3=N3 N=GND v=10k r=500m l=5m
T1 xfmr3 1U=N1 1V=N2 1W=N3 2U=N4 2V=N5 2W=N6 2N=GND
W1 line3 L1in=N4 L2in=N5 L3in=N6 L1out=N7 L2out=N8 L3out=N9 km=500m r=200m l=300µ
Z1 load3 L1=N7 L2=N8 L3=N9 N=GND p=40k pf=900m
```
settings: dt 0.0001, rate 0.02

### Starting a motor (Three-phase power)
An induction motor straight on the grid: some seven times its current until it is up to speed. The breaker has to put up with that
```
G1 src3 L1=N1 L2=N2 L3=N3 N=GND r=50m l=200µ
Q1 break3 L1in=N1 L2in=N2 L3in=N3 L1out=N4 L2out=N5 L3out=N6 at=50m in=10 mag=12
PM1 meter3 L1in=N4 L2in=N5 L3in=N6 L1out=N7 L2out=N8 L3out=N9
M1 im3 U=N7 V=N8 W=N9 j=50m
```
settings: dt 0.0001, rate 0.1

### A short circuit (Three-phase power)
After 60 ms the cable is short-circuited. The breaker trips, and each pole breaks as its current passes zero. Tap it twice to close it again
```
G1 src3 L1=N1 L2=N2 L3=N3 N=GND r=50m l=200µ
Q1 break3 L1in=N1 L2in=N2 L3in=N3 L1out=N4 L2out=N5 L3out=N6
W1 line3 L1in=N4 L2in=N5 L3in=N6 L1out=N7 L2out=N8 L3out=N9 km=100m
Z1 load3 L1=N7 L2=N8 L3=N9
K1 fault3 L1=N7 L2=N8 L3=N9 t=60m
```
settings: dt 0.0001, rate 0.02

### One phase to ground (Three-phase power)
The commonest fault. In a grid with its neutral grounded, that phase’s current is large and its voltage gone
```
G1 src3 L1=N1 L2=N2 L3=N3 N=GND r=50m l=200µ
W1 line3 L1in=N1 L2in=N2 L3in=N3 L1out=N4 L2out=N5 L3out=N6 km=300m
Z1 load3 L1=N4 L2=N5 L3=N6
K1 fault3 L1=N4 L2=N5 L3=N6 kind=Onephasetoground t=50m r=50m
```
settings: dt 0.0001, rate 0.02

### A generator alone (Three-phase power)
After a second a second load comes on. The frequency falls, and the governor holds it a little lower than before
```
G1 sm3 L1=N1 L2=N2 L3=N3 N=GND pm=20k h=600m
Z1 load3 L1=N1 L2=N2 L3=N3 p=15k pf=950m
Q1 break3 L1in=N1 L2in=N2 L3in=N3 L1out=N4 L2out=N5 L3out=N6 at=1 auto=false
Z2 load3 L1=N4 L2=N5 L3=N6 p=15k pf=950m
```
settings: dt 0.0001, rate 0.2

### A generator on the grid (Three-phase power)
The turbine pushes its rotor ahead of the grid until it gives what it gets. It swings to its place: change the turbine’s power, or its excitation
```
G1 sm3 L1=N1 L2=N2 L3=N3 N=GND
PM1 meter3 L1in=N1 L2in=N2 L3in=N3 L1out=N4 L2out=N5 L3out=N6
G2 src3 L1=N4 L2=N5 L3=N6 N=GND r=50m l=200µ
```
settings: dt 0.0001, rate 0.2

### Six-pulse rectifier (Three-phase power)
Three phases and six diodes: hardly any ripple even without a capacitor
```
G1 src3 L1=N1 L2=N2 L3=N3 v=24 r=50m l=10µ
D1 diode A=N1 K=N4
D2 diode A=GND K=N1
D3 diode A=N2 K=N4
D4 diode A=GND K=N2
D5 diode A=N3 K=N4
D6 diode A=GND K=N3
R1 resistor 1=N4 2=GND r=330
```
settings: dt 0.00005, rate 0.02

### The peak of a solar panel (Three-phase power)
A sweep of the voltage across the panel. Its current hardly changes until near the end; the power, worked out by signals, has a peak: the point its electronics have to find
```
PV1 solar 1=N1 2=GND
X1 i2s +=N1 -=N2 Out=N3
V1 dc +=N2 -=GND v=18
X2 v2s +=N2 -=GND Out=N4
A1 sigmul In1=N3 In2=N4
```
settings: dt 0.001, rate 0.1
