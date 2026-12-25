# The app's PLC examples, with their programs

Written from the app (`python scripts/make.py --refs`). Programs known to work, to copy from and adapt: the circuit's `parts`, and the PLC's entry in
`programs`. What the letters mean is in ../SKILL.md, under PLC.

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
    {"s":[{"c":"p","a":"Lower"},{"c":"cmp","e":"Setpoint > 10"}],"o":[{"q":"calc","e":"Setpoint := Setpoint - 10"}]},
    {"note":"10 V is 100 %","s":[{"c":"cmp","e":"Level * 10 < Setpoint - 1"}],"o":[{"q":"=","a":"Pump"}]},
    {"s":[{"c":"cmp","e":"Level * 10 > Setpoint + 1"}],"o":[{"q":"=","a":"Valve"}]},
    {"note":"The setpoint, on the analog output","s":[],"o":[{"q":"calc","e":"AQ0 := Setpoint / 10"}]}
  ]
} }
```

## Sort the metal boxes
A conveyor with a light barrier, a metal sensor and a pusher: metal goes into the bin, the rest to the end
```
PLC1 plc M=N1 I0.0=Eye I0.1=Metal I0.2=End Q0.0=Belt Q0.1=Push M=N1
CV1 m_belt BELT=Belt PUSH=Push EYE=Eye METAL=Metal END=End
```
```json
{ "ladder": {
  "tags": {"Eye":"I0.0","Metal":"I0.1","End":"I0.2","Belt":"Q0.0","Push":"Q0.1"},
  "rungs": [
    {"note":"A metal box in front of the pusher: push for 0.4 s","s":[{"c":"no","a":"Eye"},{"c":"no","a":"Metal"},{"c":"tp","a":"T0","pt":"400ms"}],"o":[{"q":"=","a":"Push"}]},
    {"note":"The belt waits until the pusher is back","s":[{"c":"no","a":"T0"},{"c":"tof","a":"T1","pt":"200ms"}],"o":[{"q":"=","a":"M0.0"}]},
    {"s":[{"c":"nc","a":"M0.0"}],"o":[{"q":"=","a":"Belt"}]},
    {"note":"Metal boxes counted","s":[{"c":"p","a":"Push"}],"o":[{"q":"calc","e":"MW0 := MW0 + 1"}]}
  ]
} }
```

## Five boxes at a time
States and a counter: the belt runs until five boxes have left, then waits three seconds for the next crate
```
PLC1 plc M=N1 I0.0=End Q0.0=Belt Q0.7=N2 M=N1
CV1 m_belt BELT=Belt END=End every=1.5 share=0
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

## Traffic lights
A chart of states drives a crossing. The side road gets its green only when a car waits there, or somebody presses WALK
```
PLC1 plc M=N1 I0.0=Car I0.1=Walk Q0.0=R1 Q0.1=Y1 Q0.2=G1 Q0.3=R2 Q0.4=Y2 Q0.5=G2 M=N1
TL1 m_cross R1=R1 Y1=Y1 G1=G1 R2=R2 Y2=Y2 G2=G2 CAR=Car WALK=Walk
```
```json
{ "ladder": {
  "tags": {"Car":"I0.0","Walk":"I0.1","R1":"Q0.0","Y1":"Q0.1","G1":"Q0.2","R2":"Q0.3","Y2":"Q0.4","G2":"Q0.5","Asked":"M0.0"},
  "rungs": [
    {"note":"Somebody waits: remembered until the side road has its green","s":[{"or":[[{"c":"no","a":"Car"}],[{"c":"no","a":"Walk"}]]},{"c":"nc","a":"G2"}],"o":[{"q":"S","a":"Asked"}]},
    {"s":[{"c":"no","a":"G2"}],"o":[{"q":"R","a":"Asked"}]}
  ],
  "steps": [
    {"n":1,"name":"Main road","x":0,"y":0,"first":true,"acts":["G1","R2"]},
    {"n":2,"name":"Main stops","x":280,"y":0,"acts":["Y1","R2"]},
    {"n":3,"name":"All red","x":280,"y":130,"acts":["R1","R2","Y2"]},
    {"n":4,"name":"Side road","x":280,"y":270,"acts":["R1","G2"]},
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

## Lift for three floors
Calls are remembered in ladder, the ride is a chart of states. Tap the call buttons at the floors
```
PLC1 plc M=N1 I0.0=F1 I0.1=F2 I0.2=F3 I0.3=B1 I0.4=B2 I0.5=B3 I0.6=Closed Q0.0=Up Q0.1=Down Q0.2=Open M=N1
LF1 m_lift UP=Up DOWN=Down OPEN=Open F1=F1 F2=F2 F3=F3 B1=B1 B2=B2 B3=B3 CLOSED=Closed
```
```json
{ "ladder": {
  "tags": {"Up":"Q0.0","Down":"Q0.1","Open":"Q0.2","Closed":"I0.6","Floor":"MW0","Above":"M1.0","Below":"M1.1","Here":"M1.2","F1":"I0.0","B1":"I0.3","Call1":"M0.1","F2":"I0.1","B2":"I0.4","Call2":"M0.2","F3":"I0.2","B3":"I0.5","Call3":"M0.3"},
  "rungs": [
    {"note":"Which floor it is at, or was last","s":[{"c":"no","a":"F1"}],"o":[{"q":"calc","e":"Floor := 1"}]},
    {"s":[{"c":"no","a":"F2"}],"o":[{"q":"calc","e":"Floor := 2"}]},
    {"s":[{"c":"no","a":"F3"}],"o":[{"q":"calc","e":"Floor := 3"}]},
    {"note":"A call is remembered until the door opens there","s":[{"c":"no","a":"B1"}],"o":[{"q":"S","a":"Call1"}]},
    {"s":[{"c":"no","a":"B2"}],"o":[{"q":"S","a":"Call2"}]},
    {"s":[{"c":"no","a":"B3"}],"o":[{"q":"S","a":"Call3"}]},
    {"s":[{"c":"no","a":"X4"},{"c":"no","a":"F1"}],"o":[{"q":"R","a":"Call1"}]},
    {"s":[{"c":"no","a":"X4"},{"c":"no","a":"F2"}],"o":[{"q":"R","a":"Call2"}]},
    {"s":[{"c":"no","a":"X4"},{"c":"no","a":"F3"}],"o":[{"q":"R","a":"Call3"}]},
    {"note":"Is there a call above, below, or here?","s":[{"or":[[{"c":"no","a":"Call2"},{"c":"cmp","e":"Floor < 2"}],[{"c":"no","a":"Call3"},{"c":"cmp","e":"Floor < 3"}]]},{"c":"no","a":"Closed"},{"c":"nc","a":"Here"}],"o":[{"q":"=","a":"Above"}]},
    {"s":[{"or":[[{"c":"no","a":"Call1"},{"c":"cmp","e":"Floor > 1"}],[{"c":"no","a":"Call2"},{"c":"cmp","e":"Floor > 2"}]]},{"c":"no","a":"Closed"},{"c":"nc","a":"Here"}],"o":[{"q":"=","a":"Below"}]},
    {"s":[{"or":[[{"c":"no","a":"F1"},{"c":"no","a":"Call1"}],[{"c":"no","a":"F2"},{"c":"no","a":"Call2"}],[{"c":"no","a":"F3"},{"c":"no","a":"Call3"}]]}],"o":[{"q":"=","a":"Here"}]}
  ],
  "steps": [
    {"n":1,"name":"Wait","x":0,"y":0,"first":true,"acts":[]},
    {"n":2,"name":"Going up","x":-210,"y":140,"acts":["Up"]},
    {"n":3,"name":"Going down","x":210,"y":140,"acts":["Down"]},
    {"n":4,"name":"Door open","x":0,"y":280,"acts":["Open"]}
  ],
  "trans": [
    {"from":1,"to":4,"when":"Here"},
    {"from":1,"to":2,"when":"Above"},
    {"from":1,"to":3,"when":"Below"},
    {"from":2,"to":4,"when":"Here"},
    {"from":3,"to":4,"when":"Here"},
    {"from":4,"to":1,"when":"X4.T >= 2.5s"}
  ]
} }
```
