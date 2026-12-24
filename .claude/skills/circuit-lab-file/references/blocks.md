# The Arduino's blocks

Written from the app (`python scripts/make.py --refs`). How to write them is in ../SKILL.md. After each block: what its text says
(`?` and `…` stand for its inputs), then its fields and inputs. `NAME: a|b` is a choice (write one of them), `field` a value typed in,
`Number`, `Boolean`, `String`, `any` an input (a number, true/false, a text, `"$variable"`, or a block that gives it), `[blocks]` a list of blocks.

## Start

- `ard_setup` (starts a stack) — When the board starts
- `ard_loop` (starts a stack) — Again and again
- `ard_every` (starts a stack) — every 1000 ms
  { MS: field (1000) }
- `ard_onbutton` (starts a stack) — when the button on pin 2 is pressed
  { PIN: 2|3|4|5|6|7|8|9|10|11|12|13|0|1|A0|A1|A2|A3|A4|A5 }
- `ard_onpin` (starts a stack) — when pin 2 falls (interrupt)
  { PIN: 2|3, EDGE: FALLING|RISING|CHANGE }
- `ard_online` (starts a stack) — when a line arrives over serial

## Pins

- `ard_write` (does) — set pin 13 on
  { PIN: 13|2|3|4|5|6|7|8|9|10|11|12|0|1|A0|A1|A2|A3|A4|A5, V: HIGH|LOW }
- `ard_set` (does) — set pin 13 to …
  { PIN: 13|2|3|4|5|6|7|8|9|10|11|12|0|1|A0|A1|A2|A3|A4|A5, V: Boolean }
- `ard_toggle` (does) — switch pin 13 over
  { PIN: 13|2|3|4|5|6|7|8|9|10|11|12|0|1|A0|A1|A2|A3|A4|A5 }
- `ard_pwm` (does) — set pin ~3 to … of 255
  { PIN: 3|5|6|9|10|11, V: Number }
- `ard_read` (gives Boolean) — pin 2 is on
  { PIN: 2|3|4|5|6|7|8|9|10|11|12|13|0|1|A0|A1|A2|A3|A4|A5 }
- `ard_button` (gives Boolean) — button on pin 2 is pressed
  { PIN: 2|3|4|5|6|7|8|9|10|11|12|13|0|1|A0|A1|A2|A3|A4|A5 }
- `ard_analog` (gives Number) — analog pin A0
  { PIN: A0|A1|A2|A3|A4|A5 }
- `ard_mode` (does) — use pin 2 as output
  { PIN: 2|3|4|5|6|7|8|9|10|11|12|13|0|1|A0|A1|A2|A3|A4|A5, M: OUTPUT|INPUT|INPUT_PULLUP }
- `ard_writen` (does) — set pin number … on
  { N: Number, V: HIGH|LOW }
- `ard_readn` (gives Boolean) — pin number … is on
  { N: Number }
- `ard_analogn` (gives Number) — analog pin number …
  { N: Number }
- `ard_pulse` (gives Number) — length of a pulse on pin 2 that is on , in µs
  { PIN: 2|3|4|5|6|7|8|9|10|11|12|13|0|1|A0|A1|A2|A3|A4|A5, V: HIGH|LOW }
- `ard_shift` (does) — shift out … : data pin 11 , clock pin 13
  { V: Number, D: 11|2|3|4|5|6|7|8|9|10|12|13|0|1|A0|A1|A2|A3|A4|A5, C: 13|2|3|4|5|6|7|8|9|10|11|12|0|1|A0|A1|A2|A3|A4|A5 }

## Time

- `ard_wait` (does) — wait … seconds
  { S: Number }
- `ard_waitms` (does) — wait … ms
  { MS: Number }
- `ard_waitus` (does) — wait … µs
  { US: Number }
- `ard_waituntil` (does) — wait until …
  { C: Boolean }
- `ard_millis` (gives Number) — milliseconds since the start
- `ard_micros` (gives Number) — microseconds since the start

## Logic

- `controls_if` (does) — if … do …
  { IF0: Boolean, DO0: [blocks] }
- `logic_compare` (gives Boolean) — … = …
  { A: any, OP: EQ|NEQ|LT|LTE|GT|GTE, B: any }
- `logic_operation` (gives Boolean) — … and …
  { A: Boolean, OP: AND|OR, B: Boolean }
- `logic_negate` (gives Boolean) — not …
  { BOOL: Boolean }
- `logic_boolean` (gives Boolean) — true
  { BOOL: TRUE|FALSE }
- `logic_ternary` (gives any) — test … if true … if false …
  { IF: Boolean, THEN: any, ELSE: any }

## Loops

- `controls_repeat_ext` (does) — repeat … times do …
  { TIMES: Number, DO: [blocks] }
- `ard_forever` (does) — forever …
  { DO: [blocks] }
- `controls_whileUntil` (does) — repeat while … do …
  { MODE: WHILE|UNTIL, BOOL: Boolean, DO: [blocks] }
- `controls_for` (does) — count with i from … to … by … do …
  { VAR: a variable's name, FROM: Number, TO: Number, BY: Number, DO: [blocks] }
- `ard_each` (does) — for each item in the list list …
  { VAR: a variable's name, L: a variable's name, DO: [blocks] }
- `controls_flow_statements` (does) — break out of loop
  { FLOW: BREAK|CONTINUE }

## Numbers

- `math_number` (gives Number) — 0
  { NUM: field (0) }
- `math_arithmetic` (gives Number) — … + …
  { A: Number, OP: ADD|MINUS|MULTIPLY|DIVIDE|POWER, B: Number }
- `ard_map` (gives Number) — map … from … – … to … – …
  { V: Number, A: Number, B: Number, C: Number, D: Number }
- `math_constrain` (gives Number) — constrain … low … high …
  { VALUE: Number, LOW: Number, HIGH: Number }
- `math_random_int` (gives Number) — random integer from … to …
  { FROM: Number, TO: Number }
- `math_random_float` (gives Number) — random fraction
- `math_modulo` (gives Number) — remainder of … ÷ …
  { DIVIDEND: Number, DIVISOR: Number }
- `ard_minmax` (gives Number) — the smaller of … and …
  { OP: min|max, A: Number, B: Number }
- `math_round` (gives Number) — round …
  { OP: ROUND|ROUNDUP|ROUNDDOWN, NUM: Number }
- `ard_int` (gives Number) — … as a whole number
  { V: Number }
- `math_single` (gives Number) — square root …
  { OP: ROOT|ABS|NEG|LN|LOG10|EXP|POW10, NUM: Number }
- `math_trig` (gives Number) — sin …
  { OP: SIN|COS|TAN|ASIN|ACOS|ATAN, NUM: Number }
- `math_constant` (gives Number) — π
  { CONSTANT: PI|E|GOLDEN_RATIO|SQRT2|SQRT1_2|INFINITY }
- `math_number_property` (gives Boolean) — … is even
  { NUMBER_TO_CHECK: Number, PROPERTY: EVEN|ODD|PRIME|WHOLE|POSITIVE|NEGATIVE|DIVISIBLE_BY }
- `ard_bits` (gives Number) — … & …
  { A: Number, OP: &|||^|<<|>>, B: Number }
- `ard_bit` (gives Number) — bit … of …
  { N: Number, V: Number }
- `ard_hex` (gives Number) — hexadecimal FF
  { V: field ("FF") }

## Text

- `text` (gives String) — “ ”
  { TEXT: field ("") }
- `text_join` (gives String) — create text with … …
  { ADD0: any, ADD1: any }
- `text_append` (does) — to item append text …
  { VAR: a variable's name, TEXT: any }
- `text_length` (gives Number) — length of …
  { VALUE: String/Array }
- `text_isEmpty` (gives Boolean) — … is empty
  { VALUE: String/Array }
- `ard_contains` (gives Boolean) — … contains …
  { A: any, B: any }
- `text_indexOf` (gives Number) — in text … find first occurrence of text …
  { VALUE: String, END: FIRST|LAST, FIND: String }
- `text_charAt` (gives String) — in text … get letter # …
  { VALUE: String, WHERE: FROM_START|FROM_END|FIRST|LAST|RANDOM, AT: Number }
- `text_getSubstring` (gives String) — in text … get substring from letter # … to letter # …
  { STRING: String, WHERE1: FROM_START|FROM_END|FIRST, AT1: Number, WHERE2: FROM_START|FROM_END|LAST, AT2: Number }
- `text_changeCase` (gives String) — to UPPER CASE …
  { CASE: UPPERCASE|LOWERCASE|TITLECASE, TEXT: String }
- `text_trim` (gives String) — trim spaces from both sides of …
  { MODE: BOTH|LEFT|RIGHT, TEXT: String }
- `text_replace` (gives String) — replace … with … in …
  { FROM: String, TO: String, TEXT: String }
- `ard_tonum` (gives Number) — number from the text …
  { V: any }
- `ard_decimals` (gives String) — … with 2 decimals
  { V: Number, N: field (2) }
- `ard_chr` (gives String) — character with the code …
  { V: Number }
- `ard_ord` (gives Number) — code of the character …
  { V: any }

## Lists

- `ard_listof` (does) — list list of whole numbers : 1, 2, 3
  { L: a variable's name, K: long|float|String, V: field ("1, 2, 3") }
- `ard_list` (does) — list list : 10 places for whole numbers
  { L: a variable's name, N: field (10), K: long|float|String }
- `ard_put` (does) — set place … of list to …
  { I: Number, L: a variable's name, V: any }
- `ard_get` (gives any) — place … of list
  { I: Number, L: a variable's name }
- `ard_len` (gives Number) — number of places in list
  { L: a variable's name }

## Serial

- `ard_print` (does) — send … to the serial monitor
  { V: any }
- `ard_printmore` (does) — send … , staying on the line
  { V: any }
- `ard_available` (gives Boolean) — something has arrived over serial
- `ard_readline` (gives String) — read a line from serial
- `ard_readnum` (gives Number) — read a number from serial
- `ard_line` (gives String) — the line that arrived
- `ard_baud` (does) — serial speed 9600
  { V: 9600|19200|38400|57600|115200 }

## Sound

- `ard_tonefor` (does) — play … Hz on pin 8 for … ms
  { F: Number, PIN: 8|2|3|4|5|6|7|9|10|11|12|13|0|1|A0|A1|A2|A3|A4|A5, MS: Number }
- `ard_tone` (does) — play … Hz on pin 8
  { F: Number, PIN: 8|2|3|4|5|6|7|9|10|11|12|13|0|1|A0|A1|A2|A3|A4|A5 }
- `ard_notone` (does) — stop the sound on pin 8
  { PIN: 8|2|3|4|5|6|7|9|10|11|12|13|0|1|A0|A1|A2|A3|A4|A5 }

## Modules

- `ard_servo` (does) — turn the servo on pin 9 to … °
  { PIN: 9|2|3|4|5|6|7|8|10|11|12|13|0|1|A0|A1|A2|A3|A4|A5, V: Number }
- `ard_distance` (gives Number) — distance in cm (trigger 2 , echo 3)
  { TRIG: 2|3|4|5|6|7|8|9|10|11|12|13|0|1|A0|A1|A2|A3|A4|A5, ECHO: 3|2|4|5|6|7|8|9|10|11|12|13|0|1|A0|A1|A2|A3|A4|A5 }
- `ard_dht` (gives Number) — temperature from the DHT 22 on pin 2
  { WHAT: Temperature|Humidity, KIND: 22|11, PIN: 2|3|4|5|6|7|8|9|10|11|12|13|0|1|A0|A1|A2|A3|A4|A5 }
- `ard_mpu` (gives Number) — acceleration X from the MPU-6050
  { W: acceleration.x|acceleration.y|acceleration.z|gyro.x|gyro.y|gyro.z }
- `ard_lcd` (does) — LCD: write … in column 0 , row 0
  { V: any, X: field (0), Y: field (0) }
- `ard_lcdclear` (does) — LCD: clear
- `ard_lcdlight` (does) — LCD: backlight on
  { V: backlight|noBacklight }
- `ard_oled` (does) — OLED: write … in line 0 , size 1
  { V: any, Y: field (0), S: 1|2|3 }
- `ard_oleddot` (does) — OLED: dot at … , …
  { X: Number, Y: Number }
- `ard_oledline` (does) — OLED: line from … , … to … , …
  { X: Number, Y: Number, X2: Number, Y2: Number }
- `ard_oledrect` (does) — OLED: rectangle at … , … , width … , height … , outline
  { X: Number, Y: Number, W: Number, H: Number, F: draw|fill }
- `ard_oledcircle` (does) — OLED: circle at … , … , radius … , outline
  { X: Number, Y: Number, R: Number, F: draw|fill }
- `ard_oledshow` (does) — OLED: show
- `ard_oledclear` (does) — OLED: clear
- `ard_pixel` (does) — LED strip on pin 6 : LED … red … green … blue …
  { PIN: 6|2|3|4|5|7|8|9|10|11|12|13|0|1|A0|A1|A2|A3|A4|A5, N: Number, R: Number, G: Number, B: Number }
- `ard_pixelhue` (does) — LED strip on pin 6 : LED … in rainbow colour … (0–255)
  { PIN: 6|2|3|4|5|7|8|9|10|11|12|13|0|1|A0|A1|A2|A3|A4|A5, N: Number, H: Number }
- `ard_pixelshow` (does) — LED strip on pin 6 : show
  { PIN: 6|2|3|4|5|7|8|9|10|11|12|13|0|1|A0|A1|A2|A3|A4|A5 }
- `ard_pixelclear` (does) — LED strip on pin 6 : all off
  { PIN: 6|2|3|4|5|7|8|9|10|11|12|13|0|1|A0|A1|A2|A3|A4|A5 }

## Advanced

- `ard_code` (does) — code
  { T: field ("") }
- `ard_codev` (gives any) — code 0
  { T: field ("0") }
- `ard_codetop` (does) — code at the top
  { T: field ("") }
- `ard_store` (does) — remember … at address … (EEPROM)
  { V: Number, A: Number }
- `ard_recall` (gives Number) — number remembered at address … (EEPROM)
  { A: Number }
- `ard_i2cw` (does) — I²C: write … to register … of device …
  { V: Number, R: Number, A: Number }
- `ard_i2cr` (gives Number) — I²C: register … of device …
  { R: Number, A: Number }
- `ard_spi` (gives Number) — SPI: send … , what comes back
  { V: Number }

## Only on the Arduino Mega (and the ESP32)

- `ard_onlineon` (starts a stack) — when a line arrives over serial port 1
  { P: 1|2|3 }
- `ard_sendon` (does) — send … over serial port 1
  { V: any, P: 1|2|3 }

## Only on the Raspberry Pi Pico (and the ESP32)

- `ard_temp` (gives Number) — temperature of the board’s chip, in °C
- `ard_add` (does) — add … to the end of list
  { V: any, L: a variable's name }
- `ard_drop` (does) — remove place … of list
  { I: Number, L: a variable's name }
- `ard_i2cpins` (does) — I²C on pins SDA 0 , SCL 1
  { SDA: a pin, "13" or "A0", SCL: a pin, "13" or "A0" }

## Only on the ESP32

- `ard_onweb` (starts a stack) — when someone opens the page /
  { P: field ("/") }
- `ard_onnow` (starts a stack) — when an ESP-NOW message arrives
- `ard_dac` (does) — analog output on pin 25 : … of 255
  { PIN: 25|26, V: Number }
- `ard_wifi` (does) — connect to the Wi-Fi CircuitLab , password circuitlab
  { N: field ("CircuitLab"), P: field ("circuitlab") }
- `ard_wifiok` (gives Boolean) — Wi-Fi is connected
- `ard_ip` (gives String) — address on the network
- `ard_web` (gives String) — answer of the web address …
  { U: any }
- `ard_json` (gives any) — current.temperature_2m from the JSON …
  { K: field ("current.temperature_2m"), V: any }
- `ard_settime` (does) — set the clock from the internet, UTC 1 hours
  { H: field (1) }
- `ard_clock` (gives Number) — clock: hour
  { W: 3|4|5|2|1|0 }
- `ard_reply` (does) — answer with the page …
  { V: any }
- `ard_nowsend` (does) — ESP-NOW: send … to everyone
  { V: any }
- `ard_nowmsg` (gives String) — the message that arrived

## Variables and functions

- `variables_get` (gives any) — item
  { VAR: a variable's name }
- `variables_set` (does) — set item to …
  { VAR: a variable's name, VALUE: any }
- `math_change` (does) — change item by …
  { VAR: a variable's name, DELTA: Number }
- `procedures_defnoreturn` (starts a stack) — to unnamed …
  { NAME: field ("unnamed"), PARAMS: field (""), STACK: [blocks] }
- `procedures_defreturn` (starts a stack) — to unnamed … return …
  { NAME: field ("unnamed"), PARAMS: field (""), STACK: [blocks], RETURN: any }
- `procedures_callnoreturn` (does) — ???
  { NAME: field ("") }
- `procedures_callreturn` (gives any) — ???
  { NAME: field ("") }
- `procedures_ifreturn` (does) — if … return …
  { CONDITION: Boolean, VALUE: any }
