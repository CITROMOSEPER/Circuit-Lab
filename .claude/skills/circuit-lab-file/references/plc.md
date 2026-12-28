# The app's PLC examples, with their programs

Written from the app (`python scripts/make.py --refs`). Programs known to work, to copy from and adapt: the circuit's `parts`, and the PLC's entry in
`programs`. What the letters mean is in ../SKILL.md, under PLC.

## Function blocks

**Inputs**
- `di() → 0:b {a}` A digital input, or any other bit: a memory bit, a timer, a state.
- `fdi() → 0:b {a, n}` A digital input that has to stay the same for some scans before it counts.
- `ai() → 0:i {a, s=1|255|1023}` An analog input as a whole number, or a memory word.
- `fai() → 0:i {a, s=1|255|1023, f}` An analog input through a low-pass filter.
- `k1() → 0:b` Always on.
- `k0() → 0:b` Always off.
- `num() → 0:i {v}` A number that stays the same.
- `key() → 0:b {k=1|2|3|4}` One of the four keys on the PLC. Tap it on the board.
- `blink() → 0:b` On and off every second.
- `summer() → 0:b` On in summer time.

**Functions**
- `bool(0:b, 1:b, 2:b, 3:b) → 0:b {tt, inv}` Any function of four bits, given by its truth table.
- `timac(0 CMD:b, 1 RST:b) → 0:b, 1 TIME:i {a="2s", c="2s"}` Comes on later than its input, goes off later than it, or both.
- `timbh(0 CMD:b, 1 RST:b) → 0:b, 1 TIME:i {k=B|H, a="2s"}` A pulse when its input comes on. B: always as long as set; H: it ends when the input goes off.
- `timbw(0:b) → 0:b {k=up|down|both}` A pulse of one scan when its input changes.
- `timli(0 CMD:b) → 0:b, 1 N:i {a="2s", b="2s", m=go|n|t, n, d="2s"}` Flashes while its input is on: for ever, some times, or for some time.
- `hours(0 CMD:b, 1 RST:b) → 0:b, 1 H:i, 2 MIN:i {h, min}` Adds up how long its input is on, and comes on at the time set.
- `timeprog() → 0:b {ev}` Switches at set times: on days of the week, each month, each year, or once.
- `count(0 UP:b, 1 DOWN:b, 2 INIT:b) → 0:b, 1 CNT:i, 2 SET:i {from=1|"", p, rep, w="2s"}` Counts up and down, and comes on at the preset, or at 0.
- `fast(0 EN:b, 1 INIT:b) → 0:b, 1 CNT:i, 2 SET:i {from=1|"", p, rep, w="2s"}` Counts pulses faster than a scan: up at I0.0, down at I0.1.
- `updown(0 UP:b, 1 DOWN:b, 2 RST:b, 3 LOAD:b, 4 PRE:i) → 0:b, 1 CNT:i` Counts from 0 or from the number at PRE, and is on from that number up.
- `sr(0 S:b, 1 R:b) → 0:b {pri=R|S}` Set switches it on, reset off; it stays so.
- `bistable(0 CMD:b, 1 RST:b) → 0:b` Each time its input comes on, it changes over.
- `cam(0 FWD:b, 1 BACK:b, 2 RST:b) → 0:b, 1:b, 2:b, 3:b, 4:b, 5:b, 6:b, 7:b, 8 POS:i {n, cam}` A drum of eight cams: each step sets eight outputs.
- `archive(0 STORE:b, 1 RST:b, 2 V1:i, 3 V2:i) → 0 VALID:b, 1 MIN:i, 2 H:i, 3 DAY:i, 4 MON:i, 5 YEAR:i, 6 A1:i, 7 A2:i` Keeps two numbers, with the time at which they were stored.
- `compare(0 EN:b, 1 V1:i, 2 V2:i) → 0:b {op=>|>=|=|<>|<=|<}` Compares two numbers.
- `zone(0 EN:b, 1 VAL:i, 2 MIN:i, 3 MAX:i) → 0:b {off}` Is a number between two others?
- `trigger(0 EN:b, 1 VAL:i, 2 →0:i, 3 →1:i) → 0:b` Comes on past one threshold and goes off past the other.
- `gain(0 EN:b, 1 IN:i) → 0:i {a, b, c, lo, hi}` A / B × the number + C, between two limits.
- `mux(0 CMD:b, 1 A:i, 2 B:i) → 0:i` Passes on A, or B while CMD is on.
- `addsub(0 ERR:b, 1 1:i, 2 2:i, 3 3:i) → 0:i, 1 ERR:b` 1 + 2 − 3. ERR tells that the result is too large.
- `muldiv(0 ERR:b, 1 1:i, 2 2:i, 3 3:i) → 0:i, 1 ERR:b` 1 × 2 ÷ 3. ERR tells that the result is too large, or 3 is 0.
- `cna(0:b, 1:b, 2:b, 3:b, 4:b, 5:b, 6:b, 7:b, 8:b, 9:b, 10:b, 11:b, 12:b, 13:b, 14:b, 15:b) → 0:i` Sixteen bits as one number.
- `can(0:i) → 0:b, 1:b, 2:b, 3:b, 4:b, 5:b, 6:b, 7:b, 8:b, 9:b, 10:b, 11:b, 12:b, 13:b, 14:b, 15:b` A number as its sixteen bits.
- `display(0 EN:b, 1 VAL:i) {r, c, w=text|time|date, s, d=0|1|2|3|4}` Shows a text, a number, the date or the time at one place of the screen.
- `text(0 SET:b, 1 RST:b, 2 1:i, 3 2:i, 4 3:i, 5 4:i) {s}` Fills the whole screen from SET to RST. The numbers at its inputs go where 1 to 4 stand in braces in its lines.
- `status() → 0 ALARM:b, 1 RUN:b, 2 COLD:b, 3 FLASH:b, 4 NUM:i` What the PLC itself does: a pulse at the start, a signal that changes each scan.
- `sunrise(0 EN:b, 1 LONG:i, 2 LAT:i, 3 ZONE:i) → 0 UP:b, 1 R h:i, 2 R min:i, 3 S h:i, 4 S min:i` When the sun rises and sets, at a place in hundredths of a degree and a time zone in minutes.
- `suntrack(0 EN:b, 1 LONG:i, 2 LAT:i, 3 ZONE:i) → 0 HIGH:i, 1 DIR:i` Where the sun stands: its height and its direction from north, in hundredths of a degree.

**Steps**
- `init(0:s, 1:s, 2 GO:b) → 0:b, 1:s` The first step of a chart: on from the start.
- `resinit(0:s, 1:s, 2 GO:b, 3 RST:b) → 0:b, 1:s` A first step to which its whole chart goes back while RST is on.
- `step(0:s, 1:s, 2 GO:b) → 0:b, 1:s` A step: on from when it gets the token until GO is on.
- `divand(0:s, 1:s) → 0:s, 1:s` Goes on to two steps at the same time.
- `convand(0:s, 1:s, 2:s, 3:s, 4 GO:b) → 0:b, 1:b, 2:s` Two steps that wait for each other, then go on as one.
- `divor(0:s, 1:s, 2 GO1:b, 3 GO2:b) → 0:b, 1 1:s, 2 2:s` A step that goes on to one of two others, or to both.
- `convor(0:s, 1:s, 2:s, 3:s) → 0:s` Goes on from any of four steps.

**Logic**
- `not(0:b) → 0:b` On while its input is off.
- `and(0:b, 1:b, 2:b, 3:b) → 0:b` On while all its inputs are on.
- `or(0:b, 1:b, 2:b, 3:b) → 0:b` On while one of its inputs is on, or more.
- `nand(0:b, 1:b, 2:b, 3:b) → 0:b` Off while all its inputs are on.
- `nor(0:b, 1:b, 2:b, 3:b) → 0:b` Off while one of its inputs is on, or more.
- `xor(0:b, 1:b) → 0:b` On while its two inputs are different.

**Outputs**
- `do(0:b) {a}` A digital output, or a memory bit.
- `ao(0:i) {a, s=1|255|1023}` An analog output from a whole number, or a memory word.
- `light(0:b)` Lights the screen while it is on.

**Control**
- `pid(0 EN:b, 1 MEAS:i, 2 SP:i, 3 USE:b) → 0 OUT:i, 1 PWM:b, 2 SET:i {rev=1|"", sp, kp, ti, td, ts, per}` Holds a measured number at a setpoint. Its output is 0 to 1023, and PWM the same as pulses.

**Macros**
- `minb() → 0:b {n}` A bit that comes into the macro.
- `mini() → 0:i {n}` A number that comes into the macro.
- `moutb(0:b) {n}` A bit that goes out of the macro.
- `mouti(0:i) {n}` A number that goes out of the macro.
- `macro() {n}` Blocks of your own as one. Double-tap it to look inside.
- `note() {s}` A text on the sheet.

## Start and stop
A PLC with two buttons and a lamp. Press Start and let go: the lamp stays on by its own contact. Double-tap the PLC to see its ladder
```
PLC1 plc +24V=N1 M=N2 I0.0=N3 I0.1=N4 Q0.0=N5 M=N2
S1 button 1=N1 2=N3
S2 button 1=N1 2=N4
LA1 lamp 1=N5 2=N2 v=24
```
```json
{ "ladder": {
  "tags": {"Start":"I0.0","Stop":"I0.1","Lamp":"Q0.0"},
  "rungs": [
    {"note":"Start puts it on, its own contact keeps it on, Stop breaks it","s":[{"or":[[{"c":"no","a":"Start"}],[{"c":"no","a":"Lamp"}]]},{"c":"nc","a":"Stop"}],"o":[{"q":"=","a":"Lamp"}]}
  ]
} }
```

## Stairway light
Each press lights the stairs for five more seconds: an off-delay timer
```
PLC1 plc +24V=N1 M=N2 I0.0=N3 Q0.0=N4 AQ0=N5 M=N2
S1 button 1=N1 2=N3
LA1 lamp 1=N4 2=N2 v=24 p=7
VM1 voltmeter +=N5 -=N2
```
```json
{ "ladder": {
  "tags": {"Button":"I0.0","Light":"Q0.0"},
  "rungs": [
    {"note":"Stays on for 5 s after the button is let go","s":[{"c":"no","a":"Button"},{"c":"tof","a":"T0","pt":"5s"}],"o":[{"q":"=","a":"Light"}]},
    {"note":"How long it has left, on the analog output (1 V for each second)","s":[],"o":[{"q":"calc","e":"AQ0 := T0 * (5 - T0.ET)"}]}
  ]
} }
```

## Opening hours
A ladder with a clock, a counter and a text on the screen. The light follows the opening hours, or the key Z1 on the PLC; the button counts visitors. Five minutes pass in a second
```
PLC1 plc +24V=N1 M=N2 I0.0=N3 Q0.0=N4 M=N2 clock=2026-12-2807:30 fast=300
S1 button 1=N1 2=N3
LA1 lamp 1=N4 2=N2 v=24 p=7
```
```json
{ "ladder": {
  "tags": {"Door":"I0.0","Light":"Q0.0","ByHand":"M0.0"},
  "ld": { "lines": [
    {"c":[{"c":"no","a":"Z1"},"-","-","-","-"],"o":{"q":"~","a":"ByHand"},"v":[],"note":"Key Z1 changes it over"},
    {"c":[{"c":"no","a":"H1"},"-","-","-","-"],"o":{"q":"=","a":"Light"},"v":[1],"note":"On in the opening hours, or by hand"},
    {"c":[{"c":"no","a":"ByHand"},null,null,null,null],"o":null,"v":[]},
    {"c":[{"c":"no","a":"Door"},"-","-","-","-"],"o":{"q":"CC","a":"C0"},"v":[],"note":"One more visitor"},
    {"c":[{"c":"p","a":"H1"},"-","-","-","-"],"o":{"q":"RC","a":"C0"},"v":[],"note":"A new day: from zero"},
    {"c":["-","-","-","-","-"],"o":{"q":"TX","a":"TX0"},"v":[],"note":"The text is always shown"},
    {"c":[{"c":"no","a":"Light"},"-","-","-","-"],"o":{"q":"TL"},"v":[],"note":"and lit while the light is on"}
  ], "fn": {"H1":{"r":[{"d":"12345","on":"08:00","off":"18:00"},{"d":"6","on":"09:00","off":"13:00"}]},"C0":{"p":100},"TX0":{"s":["{date} {time}","Visitors: {C0.CV}","","Z1: light by hand"]}} }
} }
```

## Keep a tank filled
Water is always taken from the tank. The pump starts at the low float and stops at the high one
```
PLC1 plc M=N1 I0.0=Low I0.1=High Q0.0=Pump M=N1
TK1 m_tank PUMP=Pump LOW=Low HIGH=High use=5 v0=35
```
```json
{ "ladder": {
  "tags": {"Low":"I0.0","High":"I0.1","Pump":"Q0.0"},
  "rungs": [
    {"note":"Below the low float: start","s":[{"c":"nc","a":"Low"}],"o":[{"q":"S","a":"Pump"}]},
    {"note":"At the high float: stop","s":[{"c":"no","a":"High"}],"o":[{"q":"R","a":"Pump"}]}
  ]
} }
```

## Tank level in volts
The level sensor gives 0 to 10 V. The program compares it with a setpoint in a memory word and opens the pump or the valve
```
PLC1 plc +24V=N1 M=N2 I0.0=N3 I0.1=N4 AI0=Level Q0.0=Pump Q0.1=Valve AQ0=Setpoint M=N2
S1 button 1=N1 2=N3
S2 button 1=N1 2=N4
TK1 m_tank PUMP=Pump VALVE=Valve LEVEL=Level v0=10
```
```json
{ "ladder": {
  "tags": {"Level":"AI0","Setpoint":"MW0","Pump":"Q0.0","Valve":"Q0.1","Lower":"I0.0","Higher":"I0.1"},
  "rungs": [
    {"note":"At the start: 50 %","s":[{"c":"cmp","e":"Setpoint = 0"}],"o":[{"q":"calc","e":"Setpoint := 50"}]},
    {"note":"Each press moves it by 10 %","s":[{"c":"p","a":"Higher"},{"c":"cmp","e":"Setpoint < 90"}],"o":[{"q":"calc","e":"Setpoint := Setpoint + 10"}]},
    {"note":"","s":[{"c":"p","a":"Lower"},{"c":"cmp","e":"Setpoint > 10"}],"o":[{"q":"calc","e":"Setpoint := Setpoint - 10"}]},
    {"note":"10 V is 100 %","s":[{"c":"cmp","e":"Level * 10 < Setpoint - 1"}],"o":[{"q":"=","a":"Pump"}]},
    {"note":"","s":[{"c":"cmp","e":"Level * 10 > Setpoint + 1"}],"o":[{"q":"=","a":"Valve"}]},
    {"note":"The setpoint, on the analog output","s":[],"o":[{"q":"calc","e":"AQ0 := Setpoint / 10"}]}
  ]
} }
```

## From tank to tank
Two pumps fill the upper tank; its valve lets the water run on into the lower one, from OUT to IN. The PLC keeps the lower one between its floats
```
PLC1 plc +24V=24V M=N1 I0.0=Low I0.1=High I0.2=LowUp I0.3=HighUp Q0.0=Pump1 L0.0=24V Q0.1=Pump2 L0.1=24V Q0.2=Valve M=N1 relay=Q0.0Q0.1
TK1 m_tank PUMP1=Pump1 PUMP2=Pump2 VALVE=Valve LOW=LowUp HIGH=HighUp OUT=N2 pumps=2 fill=6 drain=14 v0=60
TK2 m_tank LOW=Low HIGH=High IN=N2 use=6 v0=30
```
```json
{ "ladder": {
  "tags": {"Low":"I0.0","High":"I0.1","LowUp":"I0.2","HighUp":"I0.3","Pump1":"Q0.0","Pump2":"Q0.1","Valve":"Q0.2"},
  "rungs": [
    {"note":"The lower tank: open the valve at its low float, close it at the high one","s":[{"c":"nc","a":"Low"}],"o":[{"q":"S","a":"Valve"}]},
    {"note":"","s":[{"c":"no","a":"High"}],"o":[{"q":"R","a":"Valve"}]},
    {"note":"The upper tank: one pump until it is full","s":[{"c":"nc","a":"HighUp"}],"o":[{"q":"=","a":"Pump1"}]},
    {"note":"Both when it is nearly empty","s":[{"c":"nc","a":"LowUp"}],"o":[{"q":"S","a":"Pump2"}]},
    {"note":"","s":[{"c":"no","a":"HighUp"}],"o":[{"q":"R","a":"Pump2"}]}
  ]
} }
```

## Five boxes at a time
States and a counter: the belt runs until five boxes have left, then waits three seconds for the next crate
```
PLC1 plc M=N1 I0.0=End Q0.0=Belt Q0.7=N2 M=N1
CV1 m_belt BELT=Belt EYEOUT=End pushers=0 every=1.5 black=0 silver=0
LA1 lamp 1=N2 2=N1 v=24
```
```json
{ "ladder": {
  "tags": {"End":"I0.0","Belt":"Q0.0","Full":"Q0.7"},
  "rungs": [
    {"note":"Boxes that left, counted from zero for each crate","s":[{"c":"no","a":"End"},{"c":"ctu","a":"C0","pv":5,"r":"X2"}],"o":[{"q":"=","a":"M0.0"}]}
  ],
  "steps": [
    {"n":1,"name":"Fill","x":0,"y":0,"first":true,"acts":["Belt"]},
    {"n":2,"name":"Change crate","x":0,"y":160,"acts":["Full"]}
  ],
  "trans": [
    {"from":1,"to":2,"when":"C0"},
    {"from":2,"to":1,"when":"X2.T >= 3s"}
  ]
} }
```

## Red, black and silver boxes
The light barrier sees red and silver, the metal sensor black and silver: from the two together the PLC knows each box, and pushes it into its own bin
```
PLC1 plc M=N1 I0.0=Eye1 I0.1=Metal1 I0.2=Eye2 I0.3=Metal2 I0.4=Eye3 I0.5=Metal3 Q0.0=Belt Q0.1=Push1 Q0.2=Push2 Q0.3=Push3 M=N1
CV1 m_belt BELT=Belt PUSH1=Push1 PUSH2=Push2 PUSH3=Push3 EYE1=Eye1 METAL1=Metal1 EYE2=Eye2 METAL2=Metal2 EYE3=Eye3 METAL3=Metal3
```
```json
{ "ladder": {
  "tags": {"Belt":"Q0.0","Eye1":"I0.0","Metal1":"I0.1","Push1":"Q0.1","Eye2":"I0.2","Metal2":"I0.3","Push2":"Q0.2","Eye3":"I0.4","Metal3":"I0.5","Push3":"Q0.3"},
  "rungs": [
    {"note":"Red: only the light barrier sees it","s":[{"c":"no","a":"Eye1"},{"c":"nc","a":"Metal1"},{"c":"tp","a":"T0","pt":"400ms"}],"o":[{"q":"=","a":"Push1"}]},
    {"note":"Black: only the metal sensor does","s":[{"c":"nc","a":"Eye2"},{"c":"no","a":"Metal2"},{"c":"tp","a":"T1","pt":"400ms"}],"o":[{"q":"=","a":"Push2"}]},
    {"note":"Silver: both do","s":[{"c":"no","a":"Eye3"},{"c":"no","a":"Metal3"},{"c":"tp","a":"T2","pt":"400ms"}],"o":[{"q":"=","a":"Push3"}]},
    {"note":"The belt waits until the pushers are back","s":[{"or":[[{"c":"no","a":"T0"}],[{"c":"no","a":"T1"}],[{"c":"no","a":"T2"}]]},{"c":"tof","a":"T3","pt":"200ms"}],"o":[{"q":"=","a":"M0.0"}]},
    {"note":"","s":[{"c":"nc","a":"M0.0"}],"o":[{"q":"=","a":"Belt"}]}
  ]
} }
```

## Two conveyors in a row
The first conveyor pushes off what its metal sensor sees; the red boxes leave it by OUT and go on at the second one, which counts them
```
PLC1 plc M=N1 I0.0=Metal I0.1=End Q0.0=Belt Q0.1=Push Q0.2=Belt2 M=N1
CV1 m_belt BELT=Belt PUSH1=Push METAL1=Metal OUT=N2 pushers=1 name1=metal
CV2 m_belt BELT=Belt2 EYEOUT=End IN=N2 pushers=0
```
```json
{ "ladder": {
  "tags": {"Metal":"I0.0","End":"I0.1","Belt":"Q0.0","Push":"Q0.1","Belt2":"Q0.2"},
  "rungs": [
    {"note":"A metal box in front of the pusher: push for 0.4 s","s":[{"c":"no","a":"Metal"},{"c":"tp","a":"T0","pt":"400ms"}],"o":[{"q":"=","a":"Push"}]},
    {"note":"The belt waits until the pusher is back","s":[{"c":"no","a":"T0"},{"c":"tof","a":"T1","pt":"200ms"}],"o":[{"q":"=","a":"M0.0"}]},
    {"note":"","s":[{"c":"nc","a":"M0.0"}],"o":[{"q":"=","a":"Belt"}]},
    {"note":"The second belt always runs","s":[],"o":[{"q":"=","a":"Belt2"}]},
    {"note":"Red boxes counted at its end","s":[{"c":"p","a":"End"}],"o":[{"q":"calc","e":"MW0 := MW0 + 1"}]}
  ]
} }
```

## Lift for three floors
Calls are remembered in ladder, the ride is a chart of states. Tap the call buttons at the floors
```
PLC1 plc M=N1 I0.0=F1 I0.1=F2 I0.2=F3 I0.3=B1 I0.4=B2 I0.5=B3 I0.6=Closed I0.7=Opened Q0.0=Up Q0.1=Down Q0.2=Open Q0.3=Close M=N1
LF1 m_lift UP=Up DOWN=Down OPEN=Open CLOSE=Close F1=F1 F2=F2 F3=F3 B1=B1 B2=B2 B3=B3 CLOSED=Closed OPENED=Opened
```
```json
{ "ladder": {
  "tags": {"Up":"Q0.0","Down":"Q0.1","Open":"Q0.2","Close":"Q0.3","Closed":"I0.6","Opened":"I0.7","Floor":"MW0","Above":"M1.0","Below":"M1.1","Here":"M1.2","F1":"I0.0","B1":"I0.3","Call1":"M0.1","F2":"I0.1","B2":"I0.4","Call2":"M0.2","F3":"I0.2","B3":"I0.5","Call3":"M0.3"},
  "rungs": [
    {"note":"Which floor it is at, or was last","s":[{"c":"no","a":"F1"}],"o":[{"q":"calc","e":"Floor := 1"}]},
    {"note":"","s":[{"c":"no","a":"F2"}],"o":[{"q":"calc","e":"Floor := 2"}]},
    {"note":"","s":[{"c":"no","a":"F3"}],"o":[{"q":"calc","e":"Floor := 3"}]},
    {"note":"A call is remembered until the door opens there","s":[{"c":"no","a":"B1"}],"o":[{"q":"S","a":"Call1"}]},
    {"note":"","s":[{"c":"no","a":"B2"}],"o":[{"q":"S","a":"Call2"}]},
    {"note":"","s":[{"c":"no","a":"B3"}],"o":[{"q":"S","a":"Call3"}]},
    {"note":"","s":[{"c":"no","a":"X4"},{"c":"no","a":"F1"}],"o":[{"q":"R","a":"Call1"}]},
    {"note":"","s":[{"c":"no","a":"X4"},{"c":"no","a":"F2"}],"o":[{"q":"R","a":"Call2"}]},
    {"note":"","s":[{"c":"no","a":"X4"},{"c":"no","a":"F3"}],"o":[{"q":"R","a":"Call3"}]},
    {"note":"Is there a call above, below, or here?","s":[{"or":[[{"c":"no","a":"Call2"},{"c":"cmp","e":"Floor < 2"}],[{"c":"no","a":"Call3"},{"c":"cmp","e":"Floor < 3"}]]},{"c":"no","a":"Closed"},{"c":"nc","a":"Here"}],"o":[{"q":"=","a":"Above"}]},
    {"note":"","s":[{"or":[[{"c":"no","a":"Call1"},{"c":"cmp","e":"Floor > 1"}],[{"c":"no","a":"Call2"},{"c":"cmp","e":"Floor > 2"}]]},{"c":"no","a":"Closed"},{"c":"nc","a":"Here"}],"o":[{"q":"=","a":"Below"}]},
    {"note":"","s":[{"or":[[{"c":"no","a":"F1"},{"c":"no","a":"Call1"}],[{"c":"no","a":"F2"},{"c":"no","a":"Call2"}],[{"c":"no","a":"F3"},{"c":"no","a":"Call3"}]]}],"o":[{"q":"=","a":"Here"}]}
  ],
  "steps": [
    {"n":1,"name":"Wait","x":0,"y":0,"acts":[],"first":true},
    {"n":2,"name":"Going up","x":-210,"y":140,"acts":["Up"]},
    {"n":3,"name":"Going down","x":210,"y":140,"acts":["Down"]},
    {"n":4,"name":"Door opens","x":0,"y":280,"acts":["Open"]},
    {"n":5,"name":"Door is open","x":0,"y":410,"acts":[]},
    {"n":6,"name":"Door closes","x":280,"y":410,"acts":["Close"]}
  ],
  "trans": [
    {"from":1,"to":4,"when":"Here"},
    {"from":1,"to":2,"when":"Above"},
    {"from":1,"to":3,"when":"Below"},
    {"from":2,"to":4,"when":"Here"},
    {"from":3,"to":4,"when":"Here"},
    {"from":4,"to":5,"when":"Opened"},
    {"from":5,"to":6,"when":"X5.T >= 2s"},
    {"from":6,"to":4,"when":"Here"},
    {"from":6,"to":1,"when":"Closed"}
  ]
} }
```

## Traffic lights
A chart of states drives a crossing. The side road gets its green only when a car waits there, or somebody presses WALK 1 to cross the main road
```
PLC1 plc M=N1 I0.0=Car I0.1=Walk Q0.0=R1 Q0.1=Y1 Q0.2=G1 Q0.3=R2 Q0.4=Y2 Q0.5=G2 Q0.6=PR1 Q0.7=PG1 Q1.0=PR2 Q1.1=PG2 M=N1 dq=10
TL1 m_cross R1=R1 Y1=Y1 G1=G1 R2=R2 Y2=Y2 G2=G2 PR1=PR1 PG1=PG1 PR2=PR2 PG2=PG2 CAR2=Car WALK1=Walk
```
```json
{ "ladder": {
  "tags": {"Car":"I0.0","Walk":"I0.1","R1":"Q0.0","Y1":"Q0.1","G1":"Q0.2","R2":"Q0.3","Y2":"Q0.4","G2":"Q0.5","PR1":"Q0.6","PG1":"Q0.7","PR2":"Q1.0","PG2":"Q1.1","Asked":"M0.0"},
  "rungs": [
    {"note":"Somebody waits: remembered until the side road has its green","s":[{"or":[[{"c":"no","a":"Car"}],[{"c":"no","a":"Walk"}]]},{"c":"nc","a":"G2"}],"o":[{"q":"S","a":"Asked"}]},
    {"note":"","s":[{"c":"no","a":"G2"}],"o":[{"q":"R","a":"Asked"}]},
    {"note":"Red for people whenever they have no green","s":[{"c":"nc","a":"PG1"}],"o":[{"q":"=","a":"PR1"}]},
    {"note":"","s":[{"c":"nc","a":"PG2"}],"o":[{"q":"=","a":"PR2"}]}
  ],
  "steps": [
    {"n":1,"name":"Main road","x":0,"y":0,"acts":["G1","R2","PG2"],"first":true},
    {"n":2,"name":"Main stops","x":280,"y":0,"acts":["Y1","R2"]},
    {"n":3,"name":"All red","x":280,"y":130,"acts":["R1","R2","Y2"]},
    {"n":4,"name":"Side road","x":280,"y":270,"acts":["R1","G2","PG1"]},
    {"n":5,"name":"Side stops","x":0,"y":270,"acts":["R1","Y2"]},
    {"n":6,"name":"All red again","x":0,"y":130,"acts":["R1","Y1","R2"]}
  ],
  "trans": [
    {"from":1,"to":2,"when":"X1.T >= 5s AND Asked"},
    {"from":2,"to":3,"when":"X2.T >= 1.5s"},
    {"from":3,"to":4,"when":"X3.T >= 1s"},
    {"from":4,"to":5,"when":"X4.T >= 4s"},
    {"from":5,"to":6,"when":"X5.T >= 1.5s"},
    {"from":6,"to":1,"when":"X6.T >= 1s"}
  ]
} }
```

## Start and stop, in FBD
The same with function blocks: SET/RESET remembers which button came last. The lamp comes on a second later, and the screen says so
```
PLC1 plc +24V=N1 M=N2 I0.0=N3 I0.1=N4 Q0.0=N5 M=N2
S1 button 1=N1 2=N3
S2 button 1=N1 2=N4
LA1 lamp 1=N5 2=N2 v=24
```
```json
{ "ladder": {
  "tags": {"Start":"I0.0","Stop":"I0.1","Lamp":"Q0.0"},
  "fbd": { "b": [
    {"id":"B00","t":"di","x":0,"y":40,"p":{"a":"Start"}},
    {"id":"B01","t":"di","x":0,"y":110,"p":{"a":"Stop"}},
    {"id":"B02","t":"sr","x":180,"y":60,"p":{},"note":"which came last"},
    {"id":"B03","t":"timac","x":350,"y":60,"p":{"a":"1s","c":"0s"}},
    {"id":"B04","t":"do","x":0,"y":70,"p":{"a":"Lamp"}},
    {"id":"B05","t":"display","x":520,"y":160,"p":{"r":2,"c":5,"s":"LAMP ON"}}
  ], "l": [["B00",0,"B02",0],["B01",0,"B02",1],["B02",0,"B03",0],["B03",0,"B04",0],["B03",0,"B05",0]] }
} }
```

## Stairway light, in FBD
The same as “Stairway light”, programmed with function blocks
```
PLC1 plc +24V=N1 M=N2 I0.0=N3 Q0.0=N4 AQ0=N5 M=N2
S1 button 1=N1 2=N3
LA1 lamp 1=N4 2=N2 v=24 p=7
VM1 voltmeter +=N5 -=N2
```
```json
{ "ladder": {
  "tags": {"Button":"I0.0","Light":"Q0.0"},
  "fbd": { "b": [
    {"id":"B00","t":"di","x":0,"y":60,"p":{"a":"Button"}},
    {"id":"B01","t":"timac","x":170,"y":50,"p":{"a":"0s","c":"5s"},"note":"goes off 5 s later"},
    {"id":"B02","t":"do","x":0,"y":50,"p":{"a":"Light"}},
    {"id":"B03","t":"gain","x":330,"y":140,"p":{"a":-1023,"b":100,"c":512},"note":"time left, 1 V a second"},
    {"id":"B04","t":"mux","x":480,"y":120,"p":{}},
    {"id":"B05","t":"ao","x":0,"y":140,"p":{"a":"AQ0","s":"1023"}}
  ], "l": [["B00",0,"B01",0],["B01",0,"B02",0],["B01",1,"B03",1],["B01",0,"B04",0],["B03",0,"B04",2],["B04",0,"B05",0]] }
} }
```

## Keep a tank filled, in FBD
The same as “Keep a tank filled”, programmed with function blocks
```
PLC1 plc M=N1 I0.0=Low I0.1=High Q0.0=Pump M=N1
TK1 m_tank PUMP=Pump LOW=Low HIGH=High use=5 v0=35
```
```json
{ "ladder": {
  "tags": {"Low":"I0.0","High":"I0.1","Pump":"Q0.0"},
  "fbd": { "b": [
    {"id":"B00","t":"sr","x":280,"y":70,"p":{}},
    {"id":"B01","t":"not","x":150,"y":70,"p":{}},
    {"id":"B02","t":"do","x":0,"y":80,"p":{"a":"Pump"}},
    {"id":"B03","t":"di","x":0,"y":40,"p":{"a":"Low"}},
    {"id":"B04","t":"di","x":0,"y":90,"p":{"a":"High"}}
  ], "l": [["B01",0,"B00",0],["B00",0,"B02",0],["B03",0,"B01",0,"Low"],["B04",0,"B00",1,"High"]] }
} }
```

## Tank level in volts, in FBD
The same as “Tank level in volts”, programmed with function blocks
```
PLC1 plc +24V=N1 M=N2 I0.0=N3 I0.1=N4 AI0=Level Q0.0=Pump Q0.1=Valve AQ0=Setpoint M=N2
S1 button 1=N1 2=N3
S2 button 1=N1 2=N4
TK1 m_tank PUMP=Pump VALVE=Valve LEVEL=Level v0=10
```
```json
{ "ladder": {
  "tags": {"Level":"AI0","Pump":"Q0.0","Valve":"Q0.1","Lower":"I0.0","Higher":"I0.1"},
  "fbd": { "b": [
    {"id":"B00","t":"di","x":0,"y":40,"p":{"a":"Higher"}},
    {"id":"B01","t":"di","x":0,"y":110,"p":{"a":"Lower"}},
    {"id":"B02","t":"ai","x":0,"y":330,"p":{"a":"Level"}},
    {"id":"B03","t":"and","x":260,"y":20,"p":{}},
    {"id":"B04","t":"and","x":260,"y":120,"p":{}},
    {"id":"B05","t":"status","x":260,"y":210,"p":{}},
    {"id":"B06","t":"num","x":260,"y":330,"p":{"v":5},"note":"at first 50 %"},
    {"id":"B07","t":"updown","x":400,"y":70,"p":{},"note":"the setpoint, 10 % a step"},
    {"id":"B08","t":"num","x":400,"y":-50,"p":{"v":9}},
    {"id":"B09","t":"compare","x":610,"y":20,"p":{"op":"<"},"note":"not above 90 %"},
    {"id":"B10","t":"num","x":400,"y":240,"p":{"v":1}},
    {"id":"B11","t":"compare","x":610,"y":130,"p":{"op":">"},"note":"not below 10 %"},
    {"id":"B12","t":"gain","x":610,"y":240,"p":{"a":255,"b":10,"c":0},"note":"100 % is 255"},
    {"id":"B13","t":"gain","x":610,"y":340,"p":{"a":1023,"b":10,"c":0}},
    {"id":"B14","t":"num","x":610,"y":440,"p":{"v":2}},
    {"id":"B15","t":"addsub","x":840,"y":180,"p":{}},
    {"id":"B16","t":"addsub","x":840,"y":310,"p":{}},
    {"id":"B17","t":"compare","x":1040,"y":170,"p":{"op":"<"},"note":"too low"},
    {"id":"B18","t":"compare","x":1040,"y":300,"p":{"op":">"},"note":"too high"},
    {"id":"B19","t":"do","x":0,"y":180,"p":{"a":"Pump"}},
    {"id":"B20","t":"do","x":0,"y":310,"p":{"a":"Valve"}},
    {"id":"B21","t":"ao","x":0,"y":420,"p":{"a":"AQ0","s":"1023"}},
    {"id":"B22","t":"gain","x":840,"y":20,"p":{"a":10,"b":1,"c":0}},
    {"id":"B23","t":"display","x":1040,"y":30,"p":{"r":2,"c":12,"s":""}},
    {"id":"B24","t":"display","x":1040,"y":420,"p":{"r":2,"c":1,"s":"Setpoint %"}}
  ], "l": [["B00",0,"B03",0],["B09",0,"B03",1,"<90"],["B01",0,"B04",0],["B11",0,"B04",1,">10"],["B03",0,"B07",0],["B04",0,"B07",1],["B05",2,"B07",3],["B06",0,"B07",4],["B07",1,"B09",1,"steps"],["B08",0,"B09",2],["B07",1,"B11",1,"steps"],["B10",0,"B11",2],["B07",1,"B12",1,"steps"],["B07",1,"B13",1,"steps"],["B12",0,"B15",1,"want"],["B14",0,"B15",3,"margin"],["B12",0,"B16",1,"want"],["B14",0,"B16",2,"margin"],["B02",0,"B17",1,"level"],["B15",0,"B17",2],["B02",0,"B18",1,"level"],["B16",0,"B18",2],["B17",0,"B19",0],["B18",0,"B20",0],["B13",0,"B21",0,"volts"],["B07",1,"B22",1,"steps"],["B22",0,"B23",1]] }
} }
```

## Greenhouse window
Function blocks with numbers and the time of day: by day the window opens when it is warm, at noon already above 10 °C, at night never. Turn the knob for the temperature. A day takes 48 seconds
```
PLC1 plc M=GND AI0=N1 Q0.0=N2 M=GND clock=2026-12-2805:00 fast=1.8k
V1 rail +=VCC v=10
RV1 pot 1=VCC 2=GND W=N1
LA1 lamp 1=N2 2=GND v=24
```
```json
{ "ladder": {
  "tags": {"Temp":"AI0","Window":"Q0.0"},
  "fbd": { "b": [
    {"id":"B00","t":"ai","x":0,"y":40,"p":{"a":"Temp"}},
    {"id":"B01","t":"gain","x":150,"y":30,"p":{"a":50,"b":255,"c":-10},"note":"0–10 V is −10 to 40 °C"},
    {"id":"B02","t":"num","x":170,"y":130,"p":{"v":20}},
    {"id":"B03","t":"num","x":170,"y":180,"p":{"v":25}},
    {"id":"B04","t":"trigger","x":320,"y":100,"p":{},"note":"open above 25, closed below 20"},
    {"id":"B05","t":"timeprog","x":320,"y":220,"p":{"ev":[{"on":1,"h":"07:00","mode":"week","d":"1234567"},{"on":0,"h":"21:00","mode":"week","d":"1234567"}]},"note":"day"},
    {"id":"B06","t":"num","x":170,"y":330,"p":{"v":10}},
    {"id":"B07","t":"compare","x":320,"y":290,"p":{"op":">"}},
    {"id":"B08","t":"timeprog","x":320,"y":400,"p":{"ev":[{"on":1,"h":"12:00","mode":"week","d":"1234567"},{"on":0,"h":"15:00","mode":"week","d":"1234567"}]},"note":"noon"},
    {"id":"B09","t":"and","x":500,"y":170,"p":{}},
    {"id":"B10","t":"and","x":500,"y":340,"p":{}},
    {"id":"B11","t":"or","x":620,"y":240,"p":{}},
    {"id":"B12","t":"do","x":0,"y":270,"p":{"a":"Window"}},
    {"id":"B13","t":"display","x":500,"y":20,"p":{"r":1,"c":1,"s":""},"note":"temperature"},
    {"id":"B14","t":"display","x":640,"y":20,"p":{"r":1,"c":10,"w":"time"}},
    {"id":"B15","t":"display","x":640,"y":390,"p":{"r":3,"c":1,"s":"Window open"}}
  ], "l": [["B00",0,"B01",1],["B01",0,"B13",1],["B01",0,"B04",1],["B02",0,"B04",2],["B03",0,"B04",3],["B01",0,"B07",1],["B06",0,"B07",2],["B04",0,"B09",0],["B05",0,"B09",1],["B07",0,"B10",0],["B08",0,"B10",1],["B09",0,"B11",0],["B10",0,"B11",1],["B11",0,"B12",0],["B11",0,"B15",0]] }
} }
```

## A tank in steps
A chart of steps among the function blocks, as Zelio’s SFC: fill, let it settle for three seconds, empty, and again. Press Start once
```
PLC1 plc +24V=N1 M=N2 I0.0=Low I0.1=High I0.2=N3 Q0.0=Pump Q0.1=Valve M=N2
S1 button 1=N1 2=N3
TK1 m_tank PUMP=Pump VALVE=Valve LOW=Low HIGH=High v0=10
```
```json
{ "ladder": {
  "tags": {"Low":"I0.0","High":"I0.1","Start":"I0.2","Pump":"Q0.0","Valve":"Q0.1"},
  "fbd": { "b": [
    {"id":"B00","t":"di","x":0,"y":40,"p":{"a":"Start"}},
    {"id":"B01","t":"di","x":0,"y":150,"p":{"a":"High"}},
    {"id":"B02","t":"di","x":0,"y":380,"p":{"a":"Low"}},
    {"id":"B03","t":"init","x":220,"y":30,"p":{},"note":"waits"},
    {"id":"B04","t":"step","x":220,"y":130,"p":{},"note":"fills"},
    {"id":"B05","t":"step","x":220,"y":240,"p":{},"note":"settles"},
    {"id":"B06","t":"timac","x":380,"y":230,"p":{"a":"3s","c":"0s"}},
    {"id":"B07","t":"not","x":130,"y":370,"p":{}},
    {"id":"B08","t":"step","x":220,"y":350,"p":{},"note":"empties"},
    {"id":"B09","t":"do","x":0,"y":130,"p":{"a":"Pump"}},
    {"id":"B10","t":"do","x":0,"y":350,"p":{"a":"Valve"}}
  ], "l": [["B00",0,"B03",2],["B03",1,"B04",0],["B01",0,"B04",2],["B04",1,"B05",0],["B05",0,"B06",0],["B06",0,"B05",2],["B05",1,"B08",0],["B02",0,"B07",0],["B07",0,"B08",2],["B08",1,"B04",1],["B04",0,"B09",0],["B08",0,"B10",0]] }
} }
```

## Five boxes at a time, in FBD
The same as “Five boxes at a time”, programmed with function blocks
```
PLC1 plc M=N1 I0.0=End Q0.0=Belt Q0.7=N2 M=N1
CV1 m_belt BELT=Belt EYEOUT=End pushers=0 every=1.5 black=0 silver=0
LA1 lamp 1=N2 2=N1 v=24
```
```json
{ "ladder": {
  "tags": {"End":"I0.0","Belt":"Q0.0","Full":"Q0.7"},
  "fbd": { "b": [
    {"id":"B00","t":"init","x":300,"y":30,"p":{},"note":"1 Fill"},
    {"id":"B01","t":"step","x":300,"y":150,"p":{},"note":"2 Change crate"},
    {"id":"B02","t":"count","x":650,"y":60,"p":{"p":5}},
    {"id":"B03","t":"do","x":0,"y":160,"p":{"a":"Belt"}},
    {"id":"B04","t":"do","x":0,"y":230,"p":{"a":"Full"}},
    {"id":"B05","t":"di","x":0,"y":40,"p":{"a":"End"}},
    {"id":"B06","t":"timac","x":460,"y":140,"p":{"a":"3s","c":"0s"}}
  ], "l": [["B00",1,"B01",0],["B01",1,"B00",0,"→ 1"],["B02",0,"B00",2,"C0"],["B01",0,"B06",0,"S2"],["B06",0,"B01",2,"3s"],["B05",0,"B02",0,"End"],["B01",0,"B02",2,"S2"],["B00",0,"B03",0,"S1"],["B01",0,"B04",0,"S2"]] }
} }
```

## Red, black and silver boxes, in FBD
The same as “Red, black and silver boxes”, programmed with function blocks
```
PLC1 plc M=N1 I0.0=Eye1 I0.1=Metal1 I0.2=Eye2 I0.3=Metal2 I0.4=Eye3 I0.5=Metal3 Q0.0=Belt Q0.1=Push1 Q0.2=Push2 Q0.3=Push3 M=N1
CV1 m_belt BELT=Belt PUSH1=Push1 PUSH2=Push2 PUSH3=Push3 EYE1=Eye1 METAL1=Metal1 EYE2=Eye2 METAL2=Metal2 EYE3=Eye3 METAL3=Metal3
```
```json
{ "ladder": {
  "tags": {"Belt":"Q0.0","Eye1":"I0.0","Metal1":"I0.1","Push1":"Q0.1","Eye2":"I0.2","Metal2":"I0.3","Push2":"Q0.2","Eye3":"I0.4","Metal3":"I0.5","Push3":"Q0.3"},
  "fbd": { "b": [
    {"id":"B00","t":"timbh","x":410,"y":70,"p":{"k":"B","a":"400ms"}},
    {"id":"B01","t":"and","x":280,"y":60,"p":{}},
    {"id":"B02","t":"not","x":150,"y":100,"p":{}},
    {"id":"B03","t":"do","x":0,"y":190,"p":{"a":"Push1"}},
    {"id":"B04","t":"timbh","x":410,"y":270,"p":{"k":"B","a":"400ms"}},
    {"id":"B05","t":"and","x":280,"y":260,"p":{}},
    {"id":"B06","t":"not","x":150,"y":270,"p":{}},
    {"id":"B07","t":"do","x":0,"y":390,"p":{"a":"Push2"}},
    {"id":"B08","t":"timbh","x":410,"y":480,"p":{"k":"B","a":"400ms"}},
    {"id":"B09","t":"and","x":280,"y":470,"p":{}},
    {"id":"B10","t":"do","x":0,"y":590,"p":{"a":"Push3"}},
    {"id":"B11","t":"timac","x":410,"y":680,"p":{"a":"0s","c":"200ms"}},
    {"id":"B12","t":"or","x":280,"y":670,"p":{}},
    {"id":"B13","t":"not","x":410,"y":800,"p":{}},
    {"id":"B14","t":"do","x":0,"y":800,"p":{"a":"Belt"}},
    {"id":"B15","t":"di","x":0,"y":40,"p":{"a":"Eye1"}},
    {"id":"B16","t":"di","x":0,"y":90,"p":{"a":"Metal1"}},
    {"id":"B17","t":"di","x":0,"y":150,"p":{"a":"Eye2"}},
    {"id":"B18","t":"di","x":0,"y":200,"p":{"a":"Metal2"}},
    {"id":"B19","t":"di","x":0,"y":260,"p":{"a":"Eye3"}},
    {"id":"B20","t":"di","x":0,"y":310,"p":{"a":"Metal3"}}
  ], "l": [["B02",0,"B01",1],["B01",0,"B00",0],["B06",0,"B05",0],["B05",0,"B04",0],["B09",0,"B08",0],["B12",0,"B11",0],["B13",0,"B14",0],["B15",0,"B01",0,"Eye1"],["B16",0,"B02",0,"Metal1"],["B00",0,"B03",0,"T0"],["B17",0,"B06",0,"Eye2"],["B18",0,"B05",1,"Metal2"],["B04",0,"B07",0,"T1"],["B19",0,"B09",0,"Eye3"],["B20",0,"B09",1,"Metal3"],["B08",0,"B10",0,"T2"],["B00",0,"B12",0,"T0"],["B04",0,"B12",1,"T1"],["B08",0,"B12",2,"T2"],["B11",0,"B13",0,"M0.0"]] }
} }
```

## Traffic lights, in FBD
The same as “Traffic lights”, programmed with function blocks
```
PLC1 plc M=N1 I0.0=Car I0.1=Walk Q0.0=R1 Q0.1=Y1 Q0.2=G1 Q0.3=R2 Q0.4=Y2 Q0.5=G2 Q0.6=PR1 Q0.7=PG1 Q1.0=PR2 Q1.1=PG2 M=N1 dq=10
TL1 m_cross R1=R1 Y1=Y1 G1=G1 R2=R2 Y2=Y2 G2=G2 PR1=PR1 PG1=PG1 PR2=PR2 PG2=PG2 CAR2=Car WALK1=Walk
```
```json
{ "ladder": {
  "tags": {"Car":"I0.0","Walk":"I0.1","R1":"Q0.0","Y1":"Q0.1","G1":"Q0.2","R2":"Q0.3","Y2":"Q0.4","G2":"Q0.5","PR1":"Q0.6","PG1":"Q0.7","PR2":"Q1.0","PG2":"Q1.1"},
  "fbd": { "b": [
    {"id":"B00","t":"init","x":300,"y":30,"p":{},"note":"1 Main road"},
    {"id":"B01","t":"and","x":190,"y":50,"p":{}},
    {"id":"B02","t":"step","x":300,"y":190,"p":{},"note":"2 Main stops"},
    {"id":"B03","t":"step","x":300,"y":310,"p":{},"note":"3 All red"},
    {"id":"B04","t":"step","x":300,"y":430,"p":{},"note":"4 Side road"},
    {"id":"B05","t":"step","x":300,"y":550,"p":{},"note":"5 Side stops"},
    {"id":"B06","t":"step","x":300,"y":670,"p":{},"note":"6 All red again"},
    {"id":"B07","t":"sr","x":1020,"y":130,"p":{}},
    {"id":"B08","t":"and","x":890,"y":100,"p":{}},
    {"id":"B09","t":"or","x":760,"y":60,"p":{}},
    {"id":"B10","t":"not","x":760,"y":180,"p":{}},
    {"id":"B11","t":"not","x":1020,"y":310,"p":{}},
    {"id":"B12","t":"do","x":0,"y":310,"p":{"a":"PR1"}},
    {"id":"B13","t":"not","x":1020,"y":410,"p":{}},
    {"id":"B14","t":"do","x":0,"y":410,"p":{"a":"PR2"}},
    {"id":"B15","t":"do","x":0,"y":490,"p":{"a":"G1"}},
    {"id":"B16","t":"or","x":1020,"y":570,"p":{}},
    {"id":"B17","t":"do","x":0,"y":590,"p":{"a":"R2"}},
    {"id":"B18","t":"do","x":0,"y":690,"p":{"a":"PG2"}},
    {"id":"B19","t":"or","x":1020,"y":770,"p":{}},
    {"id":"B20","t":"do","x":0,"y":800,"p":{"a":"Y1"}},
    {"id":"B21","t":"or","x":1020,"y":900,"p":{}},
    {"id":"B22","t":"do","x":0,"y":920,"p":{"a":"R1"}},
    {"id":"B23","t":"or","x":1020,"y":1020,"p":{}},
    {"id":"B24","t":"do","x":0,"y":1050,"p":{"a":"Y2"}},
    {"id":"B25","t":"do","x":0,"y":1150,"p":{"a":"G2"}},
    {"id":"B26","t":"do","x":0,"y":1220,"p":{"a":"PG1"}},
    {"id":"B27","t":"di","x":0,"y":40,"p":{"a":"Car"}},
    {"id":"B28","t":"di","x":0,"y":90,"p":{"a":"Walk"}},
    {"id":"B29","t":"timac","x":460,"y":20,"p":{"a":"5s","c":"0s"}},
    {"id":"B30","t":"timac","x":460,"y":180,"p":{"a":"1.5s","c":"0s"}},
    {"id":"B31","t":"timac","x":460,"y":300,"p":{"a":"1s","c":"0s"}},
    {"id":"B32","t":"timac","x":460,"y":420,"p":{"a":"4s","c":"0s"}},
    {"id":"B33","t":"timac","x":460,"y":540,"p":{"a":"1.5s","c":"0s"}},
    {"id":"B34","t":"timac","x":460,"y":660,"p":{"a":"1s","c":"0s"}}
  ], "l": [["B01",0,"B00",2],["B00",1,"B02",0],["B02",1,"B03",0],["B03",1,"B04",0],["B04",1,"B05",0],["B05",1,"B06",0],["B06",1,"B00",0,"→ 1"],["B09",0,"B08",0],["B10",0,"B08",1],["B08",0,"B07",0],["B11",0,"B12",0],["B13",0,"B14",0],["B16",0,"B17",0],["B19",0,"B20",0],["B21",0,"B22",0],["B23",0,"B24",0],["B00",0,"B29",0,"S1"],["B29",0,"B01",0,"5s"],["B07",0,"B01",1,"Asked"],["B02",0,"B30",0,"S2"],["B30",0,"B02",2,"1.5s"],["B03",0,"B31",0,"S3"],["B31",0,"B03",2,"1s"],["B04",0,"B32",0,"S4"],["B32",0,"B04",2,"4s"],["B05",0,"B33",0,"S5"],["B33",0,"B05",2,"1.5s"],["B06",0,"B34",0,"S6"],["B34",0,"B06",2,"1s"],["B27",0,"B09",0,"Car"],["B28",0,"B09",1,"Walk"],["B04",0,"B10",0,"G2"],["B04",0,"B07",1,"G2"],["B04",0,"B11",0,"PG1"],["B00",0,"B13",0,"PG2"],["B00",0,"B15",0,"S1"],["B00",0,"B16",0,"S1"],["B02",0,"B16",1,"S2"],["B03",0,"B16",2,"S3"],["B06",0,"B16",3,"S6"],["B00",0,"B18",0,"S1"],["B02",0,"B19",0,"S2"],["B06",0,"B19",1,"S6"],["B03",0,"B21",0,"S3"],["B04",0,"B21",1,"S4"],["B05",0,"B21",2,"S5"],["B06",0,"B21",3,"S6"],["B03",0,"B23",0,"S3"],["B05",0,"B23",1,"S5"],["B04",0,"B25",0,"S4"],["B04",0,"B26",0,"S4"]] }
} }
```

## Water in batches
The chart says what comes after what: fill, settle, empty. The blocks beside it switch the plant on, compare the level, and count the batches. Three batches, then it stops: Start begins again
```
PLC1 plc +24V=N1 M=GND I0.0=N2 I0.1=N3 AI0=Level Q0.0=Pump Q0.1=Valve Q0.2=Lamp M=GND
S1 button 1=N1 2=N2
S2 button 1=N1 2=N3
TK1 m_tank PUMP=Pump VALVE=Valve LEVEL=Level fill=20 drain=20 v0=10
LA1 lamp 1=Lamp 2=GND v=24
```
```json
{ "ladder": {
  "tags": {"Start":"I0.0","Stop":"I0.1","Level":"AI0","Pump":"Q0.0","Valve":"Q0.1","Lamp":"Q0.2","On":"M0.0","Full":"M0.1","Empty":"M0.2"},
  "fbd": { "b": [
    {"id":"B00","t":"di","x":0,"y":40,"p":{"a":"Start"}},
    {"id":"B01","t":"di","x":0,"y":110,"p":{"a":"Stop"}},
    {"id":"B02","t":"di","x":0,"y":220,"p":{"a":"X4"},"note":"state 4: a batch leaves"},
    {"id":"B03","t":"ai","x":0,"y":370,"p":{"a":"Level"}},
    {"id":"B04","t":"count","x":200,"y":200,"p":{"p":3},"note":"three batches"},
    {"id":"B05","t":"or","x":370,"y":100,"p":{}},
    {"id":"B06","t":"sr","x":510,"y":40,"p":{},"note":"the plant is on"},
    {"id":"B07","t":"do","x":0,"y":40,"p":{"a":"On"}},
    {"id":"B08","t":"num","x":200,"y":330,"p":{"v":204},"note":"80 % of 255"},
    {"id":"B09","t":"num","x":200,"y":460,"p":{"v":51},"note":"20 % of 255"},
    {"id":"B10","t":"compare","x":510,"y":320,"p":{"op":">="}},
    {"id":"B11","t":"compare","x":510,"y":430,"p":{"op":"<="}},
    {"id":"B12","t":"do","x":0,"y":330,"p":{"a":"Full"}},
    {"id":"B13","t":"do","x":0,"y":440,"p":{"a":"Empty"}},
    {"id":"B14","t":"do","x":0,"y":110,"p":{"a":"Lamp"}},
    {"id":"B15","t":"display","x":510,"y":180,"p":{"r":2,"c":10,"s":""}},
    {"id":"B16","t":"display","x":660,"y":180,"p":{"r":2,"c":1,"s":"Batches"}}
  ], "l": [["B00",0,"B06",0],["B00",0,"B04",2],["B01",0,"B05",0],["B02",0,"B04",0],["B04",0,"B05",1],["B05",0,"B06",1],["B06",0,"B07",0],["B06",0,"B14",0],["B04",1,"B15",1],["B03",0,"B10",1],["B08",0,"B10",2],["B03",0,"B11",1],["B09",0,"B11",2],["B10",0,"B12",0],["B11",0,"B13",0]] },
  "steps": [
    {"n":1,"name":"Wait","x":0,"y":0,"acts":[],"first":true},
    {"n":2,"name":"Fill","x":280,"y":0,"acts":["Pump"]},
    {"n":3,"name":"Settle","x":280,"y":150,"acts":[]},
    {"n":4,"name":"Empty it","x":0,"y":150,"acts":["Valve"]}
  ],
  "trans": [
    {"from":1,"to":2,"when":"On"},
    {"from":2,"to":3,"when":"Full"},
    {"from":3,"to":4,"when":"X3.T >= 2s"},
    {"from":4,"to":1,"when":"Empty"}
  ]
} }
```

## Five boxes at a time, in states and FBD
The same as “Five boxes at a time”: the order of things is a chart of states, the logic beside it function blocks
```
PLC1 plc M=N1 I0.0=End Q0.0=Belt Q0.7=N2 M=N1
CV1 m_belt BELT=Belt EYEOUT=End pushers=0 every=1.5 black=0 silver=0
LA1 lamp 1=N2 2=N1 v=24
```
```json
{ "ladder": {
  "tags": {"End":"I0.0","Belt":"Q0.0","Full":"Q0.7","C0on":"M6.0"},
  "fbd": { "b": [
    {"id":"B00","t":"count","x":310,"y":60,"p":{"p":5}},
    {"id":"B01","t":"do","x":0,"y":70,"p":{"a":"C0on"}},
    {"id":"B02","t":"di","x":0,"y":40,"p":{"a":"End"}},
    {"id":"B03","t":"di","x":0,"y":110,"p":{"a":"X2"},"note":"state"}
  ], "l": [["B00",0,"B01",0],["B02",0,"B00",0,"End"],["B03",0,"B00",2,"S2"]] },
  "steps": [
    {"n":1,"name":"Fill","x":0,"y":0,"first":true,"acts":["Belt"]},
    {"n":2,"name":"Change crate","x":0,"y":160,"acts":["Full"]}
  ],
  "trans": [
    {"from":1,"to":2,"when":"C0on"},
    {"from":2,"to":1,"when":"X2.T >= 3s"}
  ]
} }
```

## Traffic lights, in states and FBD
The same as “Traffic lights”: the order of things is a chart of states, the logic beside it function blocks
```
PLC1 plc M=N1 I0.0=Car I0.1=Walk Q0.0=R1 Q0.1=Y1 Q0.2=G1 Q0.3=R2 Q0.4=Y2 Q0.5=G2 Q0.6=PR1 Q0.7=PG1 Q1.0=PR2 Q1.1=PG2 M=N1 dq=10
TL1 m_cross R1=R1 Y1=Y1 G1=G1 R2=R2 Y2=Y2 G2=G2 PR1=PR1 PG1=PG1 PR2=PR2 PG2=PG2 CAR2=Car WALK1=Walk
```
```json
{ "ladder": {
  "tags": {"Car":"I0.0","Walk":"I0.1","R1":"Q0.0","Y1":"Q0.1","G1":"Q0.2","R2":"Q0.3","Y2":"Q0.4","G2":"Q0.5","PR1":"Q0.6","PG1":"Q0.7","PR2":"Q1.0","PG2":"Q1.1","Asked":"M0.0"},
  "fbd": { "b": [
    {"id":"B00","t":"sr","x":570,"y":130,"p":{}},
    {"id":"B01","t":"and","x":440,"y":100,"p":{}},
    {"id":"B02","t":"or","x":310,"y":60,"p":{}},
    {"id":"B03","t":"not","x":310,"y":180,"p":{}},
    {"id":"B04","t":"do","x":0,"y":140,"p":{"a":"Asked"}},
    {"id":"B05","t":"not","x":570,"y":310,"p":{}},
    {"id":"B06","t":"do","x":0,"y":310,"p":{"a":"PR1"}},
    {"id":"B07","t":"not","x":570,"y":410,"p":{}},
    {"id":"B08","t":"do","x":0,"y":410,"p":{"a":"PR2"}},
    {"id":"B09","t":"di","x":0,"y":40,"p":{"a":"Car"}},
    {"id":"B10","t":"di","x":0,"y":90,"p":{"a":"Walk"}},
    {"id":"B11","t":"di","x":0,"y":150,"p":{"a":"G2"}},
    {"id":"B12","t":"di","x":0,"y":200,"p":{"a":"PG1"}},
    {"id":"B13","t":"di","x":0,"y":260,"p":{"a":"PG2"}}
  ], "l": [["B02",0,"B01",0],["B03",0,"B01",1],["B01",0,"B00",0],["B00",0,"B04",0],["B05",0,"B06",0],["B07",0,"B08",0],["B09",0,"B02",0,"Car"],["B10",0,"B02",1,"Walk"],["B11",0,"B03",0,"G2"],["B11",0,"B00",1,"G2"],["B12",0,"B05",0,"PG1"],["B13",0,"B07",0,"PG2"]] },
  "steps": [
    {"n":1,"name":"Main road","x":0,"y":0,"acts":["G1","R2","PG2"],"first":true},
    {"n":2,"name":"Main stops","x":280,"y":0,"acts":["Y1","R2"]},
    {"n":3,"name":"All red","x":280,"y":130,"acts":["R1","R2","Y2"]},
    {"n":4,"name":"Side road","x":280,"y":270,"acts":["R1","G2","PG1"]},
    {"n":5,"name":"Side stops","x":0,"y":270,"acts":["R1","Y2"]},
    {"n":6,"name":"All red again","x":0,"y":130,"acts":["R1","Y1","R2"]}
  ],
  "trans": [
    {"from":1,"to":2,"when":"X1.T >= 5s AND Asked"},
    {"from":2,"to":3,"when":"X2.T >= 1.5s"},
    {"from":3,"to":4,"when":"X3.T >= 1s"},
    {"from":4,"to":5,"when":"X4.T >= 4s"},
    {"from":5,"to":6,"when":"X5.T >= 1.5s"},
    {"from":6,"to":1,"when":"X6.T >= 1s"}
  ]
} }
```

## Lift for three floors, in states and FBD
The same as “Lift for three floors”: the order of things is a chart of states, the logic beside it function blocks
```
PLC1 plc M=N1 I0.0=F1 I0.1=F2 I0.2=F3 I0.3=B1 I0.4=B2 I0.5=B3 I0.6=Closed I0.7=Opened Q0.0=Up Q0.1=Down Q0.2=Open Q0.3=Close M=N1
LF1 m_lift UP=Up DOWN=Down OPEN=Open CLOSE=Close F1=F1 F2=F2 F3=F3 B1=B1 B2=B2 B3=B3 CLOSED=Closed OPENED=Opened
```
```json
{ "ladder": {
  "tags": {"Up":"Q0.0","Down":"Q0.1","Open":"Q0.2","Close":"Q0.3","Closed":"I0.6","Opened":"I0.7","Above":"M1.0","Below":"M1.1","Here":"M1.2","F1":"I0.0","B1":"I0.3","F2":"I0.1","B2":"I0.4","F3":"I0.2","B3":"I0.5"},
  "fbd": { "b": [
    {"id":"B01","t":"di","x":0,"y":30,"p":{"a":"B1"}},
    {"id":"B11","t":"di","x":0,"y":90,"p":{"a":"F1"}},
    {"id":"B21","t":"and","x":190,"y":70,"p":{},"note":"the door opens there"},
    {"id":"B31","t":"sr","x":330,"y":30,"p":{},"note":"call for floor 1"},
    {"id":"B41","t":"and","x":490,"y":40,"p":{}},
    {"id":"B02","t":"di","x":0,"y":170,"p":{"a":"B2"}},
    {"id":"B12","t":"di","x":0,"y":230,"p":{"a":"F2"}},
    {"id":"B22","t":"and","x":190,"y":210,"p":{}},
    {"id":"B32","t":"sr","x":330,"y":170,"p":{},"note":"call for floor 2"},
    {"id":"B42","t":"and","x":490,"y":180,"p":{}},
    {"id":"B03","t":"di","x":0,"y":310,"p":{"a":"B3"}},
    {"id":"B13","t":"di","x":0,"y":370,"p":{"a":"F3"}},
    {"id":"B23","t":"and","x":190,"y":350,"p":{}},
    {"id":"B33","t":"sr","x":330,"y":310,"p":{},"note":"call for floor 3"},
    {"id":"B43","t":"and","x":490,"y":320,"p":{}},
    {"id":"B07","t":"di","x":0,"y":450,"p":{"a":"X4"},"note":"state 4"},
    {"id":"B08","t":"di","x":0,"y":600,"p":{"a":"Closed"}},
    {"id":"B50","t":"or","x":640,"y":150,"p":{},"note":"a call where it stands"},
    {"id":"B51","t":"do","x":0,"y":170,"p":{"a":"Here"}},
    {"id":"B52","t":"not","x":640,"y":460,"p":{}},
    {"id":"B60","t":"sr","x":190,"y":480,"p":{},"note":"was last at floor 1"},
    {"id":"B61","t":"sr","x":190,"y":580,"p":{},"note":"was last at floor 3"},
    {"id":"B62","t":"or","x":190,"y":670,"p":{}},
    {"id":"B63","t":"or","x":330,"y":680,"p":{}},
    {"id":"B64","t":"not","x":330,"y":510,"p":{}},
    {"id":"B65","t":"not","x":330,"y":600,"p":{}},
    {"id":"B70","t":"and","x":490,"y":450,"p":{}},
    {"id":"B71","t":"and","x":490,"y":560,"p":{}},
    {"id":"B72","t":"and","x":490,"y":670,"p":{}},
    {"id":"B73","t":"and","x":490,"y":780,"p":{}},
    {"id":"B74","t":"or","x":640,"y":530,"p":{}},
    {"id":"B75","t":"or","x":640,"y":710,"p":{}},
    {"id":"B76","t":"and","x":780,"y":520,"p":{}},
    {"id":"B77","t":"and","x":780,"y":700,"p":{}},
    {"id":"B78","t":"do","x":0,"y":540,"p":{"a":"Above"}},
    {"id":"B79","t":"do","x":0,"y":720,"p":{"a":"Below"}}
  ], "l": [["B01",0,"B31",0],["B11",0,"B21",0],["B07",0,"B21",1,"X4"],["B21",0,"B31",1],["B31",0,"B41",0],["B11",0,"B41",1,"F1"],["B41",0,"B50",0],["B02",0,"B32",0],["B12",0,"B22",0],["B07",0,"B22",1,"X4"],["B22",0,"B32",1],["B32",0,"B42",0],["B12",0,"B42",1,"F2"],["B42",0,"B50",1],["B03",0,"B33",0],["B13",0,"B23",0],["B07",0,"B23",1,"X4"],["B23",0,"B33",1],["B33",0,"B43",0],["B13",0,"B43",1,"F3"],["B43",0,"B50",2],["B50",0,"B51",0],["B50",0,"B52",0,"here"],["B11",0,"B60",0,"F1"],["B12",0,"B62",0,"F2"],["B13",0,"B62",1,"F3"],["B62",0,"B60",1],["B13",0,"B61",0,"F3"],["B11",0,"B63",0,"F1"],["B12",0,"B63",1,"F2"],["B63",0,"B61",1],["B60",0,"B64",0],["B61",0,"B65",0],["B32",0,"B70",0,"call2"],["B60",0,"B70",1],["B33",0,"B71",0,"call3"],["B65",0,"B71",1],["B31",0,"B72",0,"call1"],["B64",0,"B72",1],["B32",0,"B73",0,"call2"],["B61",0,"B73",1,"top"],["B70",0,"B74",0],["B71",0,"B74",1],["B72",0,"B75",0],["B73",0,"B75",1],["B74",0,"B76",0],["B08",0,"B76",1,"closed"],["B52",0,"B76",2],["B75",0,"B77",0],["B08",0,"B77",1,"closed"],["B52",0,"B77",2],["B76",0,"B78",0],["B77",0,"B79",0]] },
  "steps": [
    {"n":1,"name":"Wait","x":0,"y":0,"acts":[],"first":true},
    {"n":2,"name":"Going up","x":-210,"y":140,"acts":["Up"]},
    {"n":3,"name":"Going down","x":210,"y":140,"acts":["Down"]},
    {"n":4,"name":"Door opens","x":0,"y":280,"acts":["Open"]},
    {"n":5,"name":"Door is open","x":0,"y":410,"acts":[]},
    {"n":6,"name":"Door closes","x":280,"y":410,"acts":["Close"]}
  ],
  "trans": [
    {"from":1,"to":4,"when":"Here"},
    {"from":1,"to":2,"when":"Above"},
    {"from":1,"to":3,"when":"Below"},
    {"from":2,"to":4,"when":"Here"},
    {"from":3,"to":4,"when":"Here"},
    {"from":4,"to":5,"when":"Opened"},
    {"from":5,"to":6,"when":"X5.T >= 2s"},
    {"from":6,"to":4,"when":"Here"},
    {"from":6,"to":1,"when":"Closed"}
  ]
} }
```

## MPS I: dispenser
The first of five stations as in a school’s automation lab. A pusher takes parts out of a magazine, and an arm with a suction cup hands them on. Select the station to put parts into its magazine
```
PLC1 plc M=N1 I0.0=NoParts I0.1=PusherIn I0.2=PusherOut I0.3=AtPickup I0.4=AtNext I0.5=Sucked Q0.0=Push Q0.1=ToPickup Q0.2=ToNext Q0.3=Vacuum Q0.4=BlowOff M=N1 ai=0 aq=0
MPS1 mps1 PUSHEROUT=Push ARMIN=ToPickup ARMOUT=ToNext VACUUM=Vacuum BLOWOFF=BlowOff NOPARTS=NoParts PUSHERATIN=PusherIn PUSHERATOUT=PusherOut ARMATIN=AtPickup ARMATOUT=AtNext VACUUMOK=Sucked
```
```json
{ "ladder": {
  "tags": {"NoParts":"I0.0","PusherIn":"I0.1","PusherOut":"I0.2","AtPickup":"I0.3","AtNext":"I0.4","Sucked":"I0.5","Push":"Q0.0","ToPickup":"Q0.1","ToNext":"Q0.2","Vacuum":"Q0.3","BlowOff":"Q0.4","S1":"M8.0","S2":"M8.1","S3":"M8.2","S4":"M8.3","S5":"M8.4","S6":"M8.5","Begun":"M7.7"},
  "rungs": [
    {"note":"At the start: step 1. The steps go on from the last to the first, so that only one changes in a scan","s":[{"c":"nc","a":"Begun"}],"o":[{"q":"S","a":"S1"},{"q":"S","a":"Begun"}]},
    {"note":"6 → 1: Arm out of the way","s":[{"c":"no","a":"S6"},{"c":"ton","a":"T10","pt":"300ms"}],"o":[{"q":"S","a":"S1"},{"q":"R","a":"S6"}]},
    {"note":"5 → 6: Let go","s":[{"c":"no","a":"S5"},{"c":"no","a":"AtNext"}],"o":[{"q":"S","a":"S6"},{"q":"R","a":"S5"}]},
    {"note":"4 → 5: Carry","s":[{"c":"no","a":"S4"},{"c":"no","a":"Sucked"}],"o":[{"q":"S","a":"S5"},{"q":"R","a":"S4"}]},
    {"note":"4 → 1: Arm out of the way","s":[{"c":"no","a":"S4"},{"c":"ton","a":"T11","pt":"2s"},{"c":"nc","a":"Sucked"}],"o":[{"q":"S","a":"S1"},{"q":"R","a":"S4"}]},
    {"note":"3 → 4: Suck","s":[{"c":"no","a":"S3"},{"c":"no","a":"AtPickup"},{"c":"no","a":"PusherIn"}],"o":[{"q":"S","a":"S4"},{"q":"R","a":"S3"}]},
    {"note":"2 → 3: Arm to the part","s":[{"c":"no","a":"S2"},{"c":"no","a":"PusherOut"}],"o":[{"q":"S","a":"S3"},{"q":"R","a":"S2"}]},
    {"note":"1 → 2: Push a part out","s":[{"c":"no","a":"S1"},{"c":"no","a":"AtNext"},{"c":"no","a":"PusherIn"},{"c":"nc","a":"NoParts"}],"o":[{"q":"S","a":"S2"},{"q":"R","a":"S1"}]},
    {"note":"On in steps 1, 5","s":[{"or":[[{"c":"no","a":"S1"}],[{"c":"no","a":"S5"}]]}],"o":[{"q":"=","a":"ToNext"}]},
    {"note":"On in step 2","s":[{"c":"no","a":"S2"}],"o":[{"q":"=","a":"Push"}]},
    {"note":"On in step 3","s":[{"c":"no","a":"S3"}],"o":[{"q":"=","a":"ToPickup"}]},
    {"note":"On in steps 4, 5","s":[{"or":[[{"c":"no","a":"S4"}],[{"c":"no","a":"S5"}]]}],"o":[{"q":"=","a":"Vacuum"}]},
    {"note":"On in step 6","s":[{"c":"no","a":"S6"}],"o":[{"q":"=","a":"BlowOff"}]}
  ]
} }
```

## MPS II: turnover
Some parts come in upside down. The gripper lifts those and turns them over, and the arm hands all of them on the right way up
```
PLC1 plc M=N1 I0.0=AtLeft I0.1=AtRight I0.2=Closed I0.3=Open I0.4=Up I0.5=Down I0.6=Part I0.7=RightWayUp I1.0=AtPickup I1.1=AtNext I1.2=Sucked Q0.0=TurnLeft Q0.1=TurnRight Q0.2=Grip Q0.3=LiftUp Q0.4=LiftDown Q0.5=ToPickup Q0.6=ToNext Q0.7=Vacuum Q1.0=BlowOff M=N1 di=11 dq=9 ai=0 aq=0
MPS1 mps2 TURNLEFT=TurnLeft TURNRIGHT=TurnRight GRIP=Grip LIFTUP=LiftUp LIFTDOWN=LiftDown ARMIN=ToPickup ARMOUT=ToNext VACUUMIN=Vacuum VACUUMOUT=BlowOff ATLEFT=AtLeft ATRIGHT=AtRight CLOSED=Closed OPEN=Open UP=Up DOWN=Down PART=Part RIGHTWAYUP=RightWayUp ARMATIN=AtPickup ARMATOUT=AtNext VACUUMOK=Sucked
```
```json
{ "ladder": {
  "tags": {"AtLeft":"I0.0","AtRight":"I0.1","Closed":"I0.2","Open":"I0.3","Up":"I0.4","Down":"I0.5","Part":"I0.6","RightWayUp":"I0.7","AtPickup":"I1.0","AtNext":"I1.1","Sucked":"I1.2","TurnLeft":"Q0.0","TurnRight":"Q0.1","Grip":"Q0.2","LiftUp":"Q0.3","LiftDown":"Q0.4","ToPickup":"Q0.5","ToNext":"Q0.6","Vacuum":"Q0.7","BlowOff":"Q1.0","S1":"M8.0","S2":"M8.1","S3":"M8.2","S4":"M8.3","S5":"M8.4","S6":"M8.5","S7":"M8.6","S8":"M8.7","S9":"M9.0","S10":"M9.1","S11":"M9.2","Begun":"M7.7"},
  "rungs": [
    {"note":"At the start: step 1. The steps go on from the last to the first, so that only one changes in a scan","s":[{"c":"nc","a":"Begun"}],"o":[{"q":"S","a":"S1"},{"q":"S","a":"Begun"}]},
    {"note":"11 → 1: Wait for a part","s":[{"c":"no","a":"S11"},{"c":"ton","a":"T10","pt":"300ms"}],"o":[{"q":"S","a":"S1"},{"q":"R","a":"S11"}]},
    {"note":"10 → 11: Blow off","s":[{"c":"no","a":"S10"},{"c":"no","a":"AtNext"}],"o":[{"q":"S","a":"S11"},{"q":"R","a":"S10"}]},
    {"note":"9 → 10: Carry","s":[{"c":"no","a":"S9"},{"c":"no","a":"Sucked"}],"o":[{"q":"S","a":"S10"},{"q":"R","a":"S9"}]},
    {"note":"8 → 9: Suck","s":[{"c":"no","a":"S8"},{"c":"no","a":"AtPickup"}],"o":[{"q":"S","a":"S9"},{"q":"R","a":"S8"}]},
    {"note":"7 → 8: Arm to the part","s":[{"c":"no","a":"S7"},{"c":"no","a":"Open"}],"o":[{"q":"S","a":"S8"},{"q":"R","a":"S7"}]},
    {"note":"6 → 7: Let go","s":[{"c":"no","a":"S6"},{"c":"no","a":"Down"}],"o":[{"q":"S","a":"S7"},{"q":"R","a":"S6"}]},
    {"note":"5 → 6: Lower","s":[{"c":"no","a":"S5"},{"c":"no","a":"AtLeft"}],"o":[{"q":"S","a":"S6"},{"q":"R","a":"S5"}]},
    {"note":"4 → 6: Lower","s":[{"c":"no","a":"S4"},{"c":"no","a":"AtRight"}],"o":[{"q":"S","a":"S6"},{"q":"R","a":"S4"}]},
    {"note":"3 → 4: Turn to the right","s":[{"c":"no","a":"S3"},{"c":"no","a":"Up"},{"c":"no","a":"AtLeft"}],"o":[{"q":"S","a":"S4"},{"q":"R","a":"S3"}]},
    {"note":"3 → 5: Turn to the left","s":[{"c":"no","a":"S3"},{"c":"no","a":"Up"},{"c":"no","a":"AtRight"}],"o":[{"q":"S","a":"S5"},{"q":"R","a":"S3"}]},
    {"note":"2 → 3: Lift","s":[{"c":"no","a":"S2"},{"c":"no","a":"Closed"}],"o":[{"q":"S","a":"S3"},{"q":"R","a":"S2"}]},
    {"note":"1 → 2: Grip","s":[{"c":"no","a":"S1"},{"c":"no","a":"AtNext"},{"c":"no","a":"Down"},{"c":"no","a":"Part"},{"c":"nc","a":"RightWayUp"}],"o":[{"q":"S","a":"S2"},{"q":"R","a":"S1"}]},
    {"note":"1 → 8: Arm to the part","s":[{"c":"no","a":"S1"},{"c":"no","a":"AtNext"},{"c":"no","a":"Part"},{"c":"no","a":"RightWayUp"}],"o":[{"q":"S","a":"S8"},{"q":"R","a":"S1"}]},
    {"note":"On in steps 1, 10","s":[{"or":[[{"c":"no","a":"S1"}],[{"c":"no","a":"S10"}]]}],"o":[{"q":"=","a":"ToNext"}]},
    {"note":"On in steps 1, 6","s":[{"or":[[{"c":"no","a":"S1"}],[{"c":"no","a":"S6"}]]}],"o":[{"q":"=","a":"LiftDown"}]},
    {"note":"On in steps 2, 3, 4, 5, 6","s":[{"or":[[{"c":"no","a":"S2"}],[{"c":"no","a":"S3"}],[{"c":"no","a":"S4"}],[{"c":"no","a":"S5"}],[{"c":"no","a":"S6"}]]}],"o":[{"q":"=","a":"Grip"}]},
    {"note":"On in step 3","s":[{"c":"no","a":"S3"}],"o":[{"q":"=","a":"LiftUp"}]},
    {"note":"On in step 4","s":[{"c":"no","a":"S4"}],"o":[{"q":"=","a":"TurnRight"}]},
    {"note":"On in step 5","s":[{"c":"no","a":"S5"}],"o":[{"q":"=","a":"TurnLeft"}]},
    {"note":"On in step 8","s":[{"c":"no","a":"S8"}],"o":[{"q":"=","a":"ToPickup"}]},
    {"note":"On in steps 9, 10","s":[{"or":[[{"c":"no","a":"S9"}],[{"c":"no","a":"S10"}]]}],"o":[{"q":"=","a":"Vacuum"}]},
    {"note":"On in step 11","s":[{"c":"no","a":"S11"}],"o":[{"q":"=","a":"BlowOff"}]}
  ]
} }
```

## MPS III: drilling
A rotary table with four places at work at the same time. The program remembers what the probe found, and drills only the parts whose hole is on top
```
PLC1 plc M=N1 I0.0=InPosition I0.1=PartAt1 I0.2=PartAt3 I0.3=HoleOnTop I0.4=Up I0.5=Down Q0.0=Turn Q0.1=Eject Q0.2=Test Q0.3=Clamp Q0.4=Lower Q0.5=Raise Q0.6=Drill M=N1 ai=0 aq=0
MPS1 mps3 TURNTABLE=Turn EJECT=Eject TESTDOWN=Test CLAMP=Clamp DRILLLOWER=Lower DRILLRAISE=Raise DRILLON=Drill TABLEINPOSITION=InPosition PARTAT1=PartAt1 PARTAT3=PartAt3 HOLEONTOP=HoleOnTop UP=Up DOWN=Down
```
```json
{ "ladder": {
  "tags": {"InPosition":"I0.0","PartAt1":"I0.1","PartAt3":"I0.2","HoleOnTop":"I0.3","Up":"I0.4","Down":"I0.5","Turn":"Q0.0","Eject":"Q0.1","Test":"Q0.2","Clamp":"Q0.3","Lower":"Q0.4","Raise":"Q0.5","Drill":"Q0.6","At2":"M0.0","At4":"M0.1","Good2":"M0.2","Good3":"M0.3","Drilled":"M0.4","DrillIt":"M0.5","Ejecting":"M0.6","S1":"M8.0","S2":"M8.1","S3":"M8.2","Begun":"M7.7"},
  "rungs": [
    {"note":"At the start: step 1. The steps go on from the last to the first, so that only one changes in a scan","s":[{"c":"nc","a":"Begun"}],"o":[{"q":"S","a":"S1"},{"q":"S","a":"Begun"}]},
    {"note":"3 → 1: Wait for a part","s":[{"c":"no","a":"S3"},{"c":"ton","a":"T10","pt":"1s"},{"c":"no","a":"Up"},{"c":"nc","a":"DrillIt"},{"c":"nc","a":"At4"}],"o":[{"q":"S","a":"S1"},{"q":"R","a":"S3"}]},
    {"note":"2 → 3: Test, drill, push out","s":[{"c":"no","a":"S2"},{"c":"ton","a":"T11","pt":"400ms"},{"c":"no","a":"InPosition"}],"o":[{"q":"S","a":"S3"},{"q":"R","a":"S2"}]},
    {"note":"1 → 2: Turn by 60°","s":[{"c":"no","a":"S1"},{"c":"ton","a":"T12","pt":"300ms"},{"c":"no","a":"Up"},{"or":[[{"c":"no","a":"PartAt1"}],[{"c":"no","a":"At2"}],[{"c":"no","a":"PartAt3"}]]}],"o":[{"q":"S","a":"S2"},{"q":"R","a":"S1"}]},
    {"note":"Step 2 begins: At4 is kept","s":[{"c":"p","a":"S2"},{"c":"no","a":"PartAt3"}],"o":[{"q":"S","a":"At4"}]},
    {"note":"","s":[{"c":"p","a":"S2"},{"c":"nc","a":"PartAt3"}],"o":[{"q":"R","a":"At4"}]},
    {"note":"Step 2 begins: Good3 is kept","s":[{"c":"p","a":"S2"},{"c":"no","a":"Good2"}],"o":[{"q":"S","a":"Good3"}]},
    {"note":"","s":[{"c":"p","a":"S2"},{"c":"nc","a":"Good2"}],"o":[{"q":"R","a":"Good3"}]},
    {"note":"Step 2 begins: At2 is kept","s":[{"c":"p","a":"S2"},{"c":"no","a":"PartAt1"}],"o":[{"q":"S","a":"At2"}]},
    {"note":"","s":[{"c":"p","a":"S2"},{"c":"nc","a":"PartAt1"}],"o":[{"q":"R","a":"At2"}]},
    {"note":"Step 3 begins","s":[{"c":"p","a":"S3"}],"o":[{"q":"R","a":"Good2"}]},
    {"note":"Step 3 begins","s":[{"c":"p","a":"S3"}],"o":[{"q":"R","a":"Drilled"}]},
    {"note":"Place 2: is the hole on top? Remembered for the next step","s":[{"c":"no","a":"S3"},{"c":"tp","a":"T2","pt":"700ms"},{"c":"no","a":"At2"}],"o":[{"q":"=","a":"Test"}]},
    {"note":"","s":[{"c":"no","a":"Test"},{"c":"no","a":"HoleOnTop"}],"o":[{"q":"S","a":"Good2"}]},
    {"note":"Place 3: only what lay the right way up is drilled","s":[{"c":"no","a":"S3"},{"c":"no","a":"PartAt3"},{"c":"no","a":"Good3"},{"c":"nc","a":"Drilled"}],"o":[{"q":"=","a":"DrillIt"}]},
    {"note":"","s":[{"or":[[{"c":"no","a":"DrillIt"}],[{"c":"no","a":"S3"},{"c":"nc","a":"Up"}]]}],"o":[{"q":"=","a":"Clamp"}]},
    {"note":"","s":[{"c":"no","a":"Clamp"}],"o":[{"q":"=","a":"Drill"}]},
    {"note":"Once the clamp holds it: down, and up again","s":[{"c":"no","a":"DrillIt"},{"c":"ton","a":"T0","pt":"400ms"}],"o":[{"q":"=","a":"Lower"}]},
    {"note":"","s":[{"c":"no","a":"Lower"},{"c":"no","a":"Down"}],"o":[{"q":"S","a":"Drilled"}]},
    {"note":"","s":[{"c":"nc","a":"Lower"}],"o":[{"q":"=","a":"Raise"}]},
    {"note":"Place 4: out with it, for half a second","s":[{"c":"no","a":"S3"},{"c":"no","a":"At4"}],"o":[{"q":"S","a":"Ejecting"}]},
    {"note":"","s":[{"c":"no","a":"Ejecting"}],"o":[{"q":"=","a":"Eject"}]},
    {"note":"","s":[{"c":"no","a":"Eject"},{"c":"ton","a":"T1","pt":"500ms"}],"o":[{"q":"R","a":"At4"},{"q":"R","a":"Ejecting"}]},
    {"note":"On in step 2","s":[{"c":"no","a":"S2"}],"o":[{"q":"=","a":"Turn"}]}
  ]
} }
```

## MPS IV: handling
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
```json
{ "ladder": {
  "tags": {"AtPickup":"I0.0","AtSlide":"I0.1","AtNext":"I0.2","Up":"I0.3","Down":"I0.4","Laser":"I0.5","Metal":"I0.6","RightWayUp":"I0.7","Hole":"I1.0","Part":"I1.1","ToPickup":"Q0.0","ToNext":"Q0.1","OpenIt":"Q0.2","Lower":"Q0.3","Red":"I1.2","Black":"I1.3","Silver":"I1.4","UpsideDown":"I1.5","NoHole":"I1.6","Out":"M0.0","IsRed":"M0.1","IsBlack":"M0.2","IsSilver":"M0.3","S1":"M8.0","S2":"M8.1","S3":"M8.2","S4":"M8.3","S5":"M8.4","S6":"M8.5","S7":"M8.6","S8":"M8.7","S9":"M9.0","S10":"M9.1","S11":"M9.2","Begun":"M7.7"},
  "rungs": [
    {"note":"At the start: step 1. The steps go on from the last to the first, so that only one changes in a scan","s":[{"c":"nc","a":"Begun"}],"o":[{"q":"S","a":"S1"},{"q":"S","a":"Begun"}]},
    {"note":"11 → 1: To the pickup","s":[{"c":"no","a":"S11"},{"c":"no","a":"Up"}],"o":[{"q":"S","a":"S1"},{"q":"R","a":"S11"}]},
    {"note":"10 → 11: Up again","s":[{"c":"no","a":"S10"},{"c":"ton","a":"T10","pt":"300ms"}],"o":[{"q":"S","a":"S11"},{"q":"R","a":"S10"}]},
    {"note":"9 → 10: Let go","s":[{"c":"no","a":"S9"},{"c":"no","a":"Down"}],"o":[{"q":"S","a":"S10"},{"q":"R","a":"S9"}]},
    {"note":"8 → 9: Lower","s":[{"c":"no","a":"S8"},{"c":"no","a":"AtNext"}],"o":[{"q":"S","a":"S9"},{"q":"R","a":"S8"}]},
    {"note":"7 → 1: To the pickup","s":[{"c":"no","a":"S7"},{"c":"ton","a":"T11","pt":"300ms"}],"o":[{"q":"S","a":"S1"},{"q":"R","a":"S7"}]},
    {"note":"6 → 7: Drop","s":[{"c":"no","a":"S6"},{"c":"no","a":"AtSlide"}],"o":[{"q":"S","a":"S7"},{"q":"R","a":"S6"}]},
    {"note":"5 → 6: To the slide","s":[{"c":"no","a":"S5"},{"c":"no","a":"Up"},{"c":"no","a":"Out"}],"o":[{"q":"S","a":"S6"},{"q":"R","a":"S5"}]},
    {"note":"5 → 8: To the next station","s":[{"c":"no","a":"S5"},{"c":"no","a":"Up"},{"c":"nc","a":"Out"}],"o":[{"q":"S","a":"S8"},{"q":"R","a":"S5"}]},
    {"note":"4 → 5: Up","s":[{"c":"no","a":"S4"},{"c":"ton","a":"T12","pt":"400ms"}],"o":[{"q":"S","a":"S5"},{"q":"R","a":"S4"}]},
    {"note":"3 → 4: Grip","s":[{"c":"no","a":"S3"},{"c":"ton","a":"T13","pt":"200ms"}],"o":[{"q":"S","a":"S4"},{"q":"R","a":"S3"}]},
    {"note":"2 → 3: Look at it","s":[{"c":"no","a":"S2"},{"c":"no","a":"Down"}],"o":[{"q":"S","a":"S3"},{"q":"R","a":"S2"}]},
    {"note":"1 → 2: Down","s":[{"c":"no","a":"S1"},{"c":"no","a":"AtPickup"},{"c":"no","a":"Up"},{"c":"no","a":"Part"}],"o":[{"q":"S","a":"S2"},{"q":"R","a":"S1"}]},
    {"note":"Which colour is it? A black part gives no light back, only a silver one is metal","s":[{"c":"no","a":"Laser"},{"c":"nc","a":"Metal"}],"o":[{"q":"=","a":"IsRed"}]},
    {"note":"","s":[{"c":"no","a":"Laser"},{"c":"no","a":"Metal"}],"o":[{"q":"=","a":"IsSilver"}]},
    {"note":"","s":[{"c":"nc","a":"Laser"}],"o":[{"q":"=","a":"IsBlack"}]},
    {"note":"Does a switch say that such a part goes onto the slide? Looked at before it is lifted","s":[{"c":"no","a":"S3"},{"or":[[{"c":"no","a":"IsRed"},{"c":"no","a":"Red"}],[{"c":"no","a":"IsBlack"},{"c":"no","a":"Black"}],[{"c":"no","a":"IsSilver"},{"c":"no","a":"Silver"}],[{"c":"nc","a":"RightWayUp"},{"c":"no","a":"UpsideDown"}],[{"c":"nc","a":"Hole"},{"c":"no","a":"NoHole"}]]},{"c":"no","a":"Part"}],"o":[{"q":"S","a":"Out"}]},
    {"note":"Forgotten when the next one is fetched","s":[{"c":"no","a":"S1"}],"o":[{"q":"R","a":"Out"}]},
    {"note":"On in step 1","s":[{"c":"no","a":"S1"}],"o":[{"q":"=","a":"ToPickup"}]},
    {"note":"On in steps 1, 2, 3, 7, 10, 11","s":[{"or":[[{"c":"no","a":"S1"}],[{"c":"no","a":"S2"}],[{"c":"no","a":"S3"}],[{"c":"no","a":"S7"}],[{"c":"no","a":"S10"}],[{"c":"no","a":"S11"}]]}],"o":[{"q":"=","a":"OpenIt"}]},
    {"note":"On in steps 2, 3, 4, 9, 10","s":[{"or":[[{"c":"no","a":"S2"}],[{"c":"no","a":"S3"}],[{"c":"no","a":"S4"}],[{"c":"no","a":"S9"}],[{"c":"no","a":"S10"}]]}],"o":[{"q":"=","a":"Lower"}]},
    {"note":"On in steps 6, 8","s":[{"or":[[{"c":"no","a":"S6"}],[{"c":"no","a":"S8"}]]}],"o":[{"q":"=","a":"ToNext"}]}
  ]
} }
```

## MPS V: sorting
A stopper, two sensors and two gates: red, silver and black parts each onto their own slide. Tap a slide to empty it
```
PLC1 plc M=N1 I0.0=Part I0.1=Metal I0.2=NotBlack I0.3=Gate1In I0.4=Gate1Out I0.5=Gate2In I0.6=Gate2Out I0.7=Full Q0.0=StopBack Q0.1=Gate1 Q0.2=Gate2 Q0.3=Belt M=N1 ai=0 aq=0
MPS1 mps5 STOPPERBACK=StopBack GATE1OUT=Gate1 GATE2OUT=Gate2 BELTON=Belt PART=Part METAL=Metal NOTBLACK=NotBlack GATE1ATIN=Gate1In GATE1ATOUT=Gate1Out GATE2ATIN=Gate2In GATE2ATOUT=Gate2Out SLIDEFULL=Full
```
```json
{ "ladder": {
  "tags": {"Part":"I0.0","Metal":"I0.1","NotBlack":"I0.2","Gate1In":"I0.3","Gate1Out":"I0.4","Gate2In":"I0.5","Gate2Out":"I0.6","Full":"I0.7","StopBack":"Q0.0","Gate1":"Q0.1","Gate2":"Q0.2","Belt":"Q0.3","Red":"M0.0","Silver":"M0.1","Waiting":"MW0","S1":"M8.0","S2":"M8.1","S3":"M8.2","S4":"M8.3","S5":"M8.4","Begun":"M7.7"},
  "rungs": [
    {"note":"At the start: step 1. The steps go on from the last to the first, so that only one changes in a scan","s":[{"c":"nc","a":"Begun"}],"o":[{"q":"S","a":"S1"},{"q":"S","a":"Begun"}]},
    {"note":"5 → 1: Wait for a part","s":[{"c":"no","a":"S5"},{"c":"ton","a":"T10","pt":"3.2s"}],"o":[{"q":"S","a":"S1"},{"q":"R","a":"S5"}]},
    {"note":"4 → 5: On its way","s":[{"c":"no","a":"S4"},{"c":"ton","a":"T11","pt":"250ms"}],"o":[{"q":"S","a":"S5"},{"q":"R","a":"S4"}]},
    {"note":"3 → 4: Let it through","s":[{"c":"no","a":"S3"},{"or":[[{"c":"no","a":"Gate1Out"}],[{"c":"no","a":"Gate1In"},{"c":"nc","a":"Red"}]]},{"or":[[{"c":"no","a":"Gate2Out"}],[{"c":"no","a":"Gate2In"},{"c":"nc","a":"Silver"}]]},{"c":"nc","a":"Full"}],"o":[{"q":"S","a":"S4"},{"q":"R","a":"S3"}]},
    {"note":"2 → 3: Which is it?","s":[{"c":"no","a":"S2"},{"c":"ton","a":"T12","pt":"1.2s"}],"o":[{"q":"S","a":"S3"},{"q":"R","a":"S2"}]},
    {"note":"1 → 2: To the stopper","s":[{"c":"no","a":"S1"},{"c":"cmp","e":"Waiting > 0"}],"o":[{"q":"S","a":"S2"},{"q":"R","a":"S1"}]},
    {"note":"Step 3 begins: Silver is kept","s":[{"c":"p","a":"S3"},{"c":"no","a":"Metal"}],"o":[{"q":"S","a":"Silver"}]},
    {"note":"","s":[{"c":"p","a":"S3"},{"c":"nc","a":"Metal"}],"o":[{"q":"R","a":"Silver"}]},
    {"note":"Step 3 begins: Red is kept","s":[{"c":"p","a":"S3"},{"c":"no","a":"NotBlack"},{"c":"nc","a":"Metal"}],"o":[{"q":"S","a":"Red"}]},
    {"note":"","s":[{"c":"p","a":"S3"},{"or":[[{"c":"nc","a":"NotBlack"}],[{"c":"no","a":"Metal"}]]}],"o":[{"q":"R","a":"Red"}]},
    {"note":"Step 4 begins","s":[{"c":"p","a":"S4"}],"o":[{"q":"calc","e":"Waiting := Waiting - 1"}]},
    {"note":"The belt always runs","s":[],"o":[{"q":"=","a":"Belt"}]},
    {"note":"Parts that came in, and are not sorted yet","s":[{"c":"p","a":"Part"}],"o":[{"q":"calc","e":"Waiting := Waiting + 1"}]},
    {"note":"Gate 1 takes the red ones, gate 2 the silver ones; the black ones go on to the end","s":[{"c":"no","a":"Red"}],"o":[{"q":"=","a":"Gate1"}]},
    {"note":"","s":[{"c":"no","a":"Silver"}],"o":[{"q":"=","a":"Gate2"}]},
    {"note":"On in step 4","s":[{"c":"no","a":"S4"}],"o":[{"q":"=","a":"StopBack"}]}
  ]
} }
```
