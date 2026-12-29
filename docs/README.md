# Datasheets and documentation

The documents of the real components Circuit Lab simulates, and the sources of the software it is built with.

The PDFs are in `datasheets/`, on this computer only: they belong to their makers, who mostly don't let others publish them, so
git leaves them out (`.gitignore`). In a fresh copy of the project, the links in the last column get them again. All were
fetched on 23 December 2026.

## Arduino boards

Online: [Uno](https://docs.arduino.cc/hardware/uno-rev3/), [Nano](https://docs.arduino.cc/hardware/nano/), [Mega](https://docs.arduino.cc/hardware/mega-2560/), [the language](https://docs.arduino.cc/language-reference/), [avr-libc](https://avrdudes.github.io/avr-libc/avr-libc-user-manual/).

| In Circuit Lab | Document | From |
| --- | --- | --- |
| Arduino Uno | [Arduino Uno R3 - datasheet](datasheets/Arduino%20Uno%20R3%20-%20datasheet.pdf) (13 p.) | [docs.arduino.cc](https://docs.arduino.cc/resources/datasheets/A000066-datasheet.pdf) |
| Arduino Uno | [Arduino Uno R3 - schematic](datasheets/Arduino%20Uno%20R3%20-%20schematic.pdf) (2 p.) | [docs.arduino.cc](https://docs.arduino.cc/resources/schematics/A000066-schematics.pdf) |
| Arduino Uno | [Arduino Uno R3 - pinout](datasheets/Arduino%20Uno%20R3%20-%20pinout.pdf) (5 p.) | [docs.arduino.cc](https://docs.arduino.cc/resources/pinouts/A000066-full-pinout.pdf) |
| Arduino Nano | [Arduino Nano - datasheet](datasheets/Arduino%20Nano%20-%20datasheet.pdf) (13 p.) | [docs.arduino.cc](https://docs.arduino.cc/resources/datasheets/A000005-datasheet.pdf) |
| Arduino Nano | [Arduino Nano - schematic](datasheets/Arduino%20Nano%20-%20schematic.pdf) (2 p.) | [docs.arduino.cc](https://docs.arduino.cc/resources/schematics/A000005-schematics.pdf) |
| Arduino Nano | [Arduino Nano - pinout](datasheets/Arduino%20Nano%20-%20pinout.pdf) (3 p.) | [docs.arduino.cc](https://docs.arduino.cc/resources/pinouts/A000005-full-pinout.pdf) |
| Arduino Mega | [Arduino Mega 2560 Rev3 - datasheet](datasheets/Arduino%20Mega%202560%20Rev3%20-%20datasheet.pdf) (16 p.) | [docs.arduino.cc](https://docs.arduino.cc/resources/datasheets/A000067-datasheet.pdf) |
| Arduino Mega | [Arduino Mega 2560 Rev3 - pinout](datasheets/Arduino%20Mega%202560%20Rev3%20-%20pinout.pdf) (4 p.) | [docs.arduino.cc](https://docs.arduino.cc/resources/pinouts/A000067-full-pinout.pdf) |
| the Uno's and the Nano's processor | [ATmega328P - datasheet](datasheets/ATmega328P%20-%20datasheet.pdf) (294 p.) | [ww1.microchip.com](https://ww1.microchip.com/downloads/en/DeviceDoc/Atmel-7810-Automotive-Microcontrollers-ATmega328P_Datasheet.pdf) |
| the Mega's processor | [ATmega2560 - datasheet](datasheets/ATmega2560%20-%20datasheet.pdf) (436 p.) | [ww1.microchip.com](https://ww1.microchip.com/downloads/en/DeviceDoc/ATmega640-1280-1281-2560-2561-Datasheet-DS40002211A.pdf) |
| all three processors | [AVR instruction set manual](datasheets/AVR%20instruction%20set%20manual.pdf) (166 p.) | [ww1.microchip.com](https://ww1.microchip.com/downloads/en/DeviceDoc/AVR-InstructionSet-Manual-DS40002198.pdf) |

## Raspberry Pi Pico

Online: [the Pico](https://www.raspberrypi.com/documentation/microcontrollers/pico-series.html), [MicroPython on the RP2](https://docs.micropython.org/en/latest/rp2/quickref.html).

| In Circuit Lab | Document | From |
| --- | --- | --- |
| Raspberry Pi Pico | [Raspberry Pi Pico - datasheet](datasheets/Raspberry%20Pi%20Pico%20-%20datasheet.pdf) (31 p.) | [datasheets.raspberrypi.com](https://datasheets.raspberrypi.com/pico/pico-datasheet.pdf) |
| its processor | [RP2040 - datasheet](datasheets/RP2040%20-%20datasheet.pdf) (615 p.) | [datasheets.raspberrypi.com](https://datasheets.raspberrypi.com/rp2040/rp2040-datasheet.pdf) |

## ESP32

Online: [the ESP32](https://www.espressif.com/en/products/socs/esp32), [MicroPython on the ESP32](https://docs.micropython.org/en/latest/esp32/quickref.html).

| In Circuit Lab | Document | From |
| --- | --- | --- |
| ESP32 (its module) | [ESP32-WROOM-32 - datasheet](datasheets/ESP32-WROOM-32%20-%20datasheet.pdf) (46 p.) | [espressif.com](https://www.espressif.com/sites/default/files/documentation/esp32-wroom-32_datasheet_en.pdf) |
| its processor | [ESP32 - datasheet](datasheets/ESP32%20-%20datasheet.pdf) (78 p.) | [espressif.com](https://www.espressif.com/sites/default/files/documentation/esp32_datasheet_en.pdf) |
| its processor | [ESP32 - technical reference manual](datasheets/ESP32%20-%20technical%20reference%20manual.pdf) (791 p.) | [espressif.com](https://www.espressif.com/sites/default/files/documentation/esp32_technical_reference_manual_en.pdf) |

The Wi-Fi module is an ESP-01 with an ESP8266 and AT firmware 1.7: [ESP8266 - datasheet](datasheets/ESP8266%20-%20datasheet.pdf) (31 p., [espressif.com](https://documentation.espressif.com/0a-esp8266ex_datasheet_en.pdf)), [ESP8266 - AT instruction set](datasheets/ESP8266%20-%20AT%20instruction%20set.pdf) (version 0.30, 59 p., [cdn.sparkfun.com](https://cdn.sparkfun.com/assets/learn_tutorials/4/0/3/4A-ESP8266__AT_Instruction_Set__EN_v0.30.pdf)).

The Bluetooth module is an HM-10 as its maker (JNHuaMao) describes it; no PDF of it could be fetched.

## FPGA board

The board itself is Circuit Lab's own, so it has no datasheet: its FPGA is real, its eight lights, two buttons and 32 pins are not those of a
board one can buy. The iCEstick is the nearest real one. Online: [iCE40](https://www.latticesemi.com/iCE40), [iCEstick](https://www.latticesemi.com/iCEstick).

| In Circuit Lab | Document | From |
| --- | --- | --- |
| the FPGA (iCE40 HX1K) | [iCE40 LP-HX family - datasheet](datasheets/iCE40%20LP-HX%20family%20-%20datasheet.pdf) (55 p.) | [latticesemi.com](https://www.latticesemi.com/view_document?document_id=49312) |
| a real board with the same FPGA | [iCEstick - user guide](datasheets/iCEstick%20-%20user%20guide.pdf) (21 p.) | [latticesemi.com](https://www.latticesemi.com/view_document?document_id=50701) |

## Modules

| In Circuit Lab | Document | From |
| --- | --- | --- |
| Servo (a typical one) | [SG90 servo - datasheet](datasheets/SG90%20servo%20-%20datasheet.pdf) (7 p.) | [friendlywire.com](https://www.friendlywire.com/projects/ne555-servo-safe/SG90-datasheet.pdf) |
| Character LCD | [HD44780U character LCD controller - datasheet](datasheets/HD44780U%20character%20LCD%20controller%20-%20datasheet.pdf) (60 p.) | [cdn.sparkfun.com](https://cdn.sparkfun.com/assets/9/5/f/7/b/HD44780.pdf) |
| Character LCD, on I²C | [PCF8574 IO expander (LCD backpack) - datasheet](datasheets/PCF8574%20IO%20expander%20%28LCD%20backpack%29%20-%20datasheet.pdf) (39 p.) | [ti.com](https://www.ti.com/lit/ds/symlink/pcf8574.pdf) |
| OLED Display | [SSD1306 OLED controller - datasheet](datasheets/SSD1306%20OLED%20controller%20-%20datasheet.pdf) (65 p.) | [cdn-shop.adafruit.com](https://cdn-shop.adafruit.com/datasheets/SSD1306.pdf) |
| LED Strip (WS2812) | [WS2812B LED - datasheet](datasheets/WS2812B%20LED%20-%20datasheet.pdf) (5 p.) | [cdn-shop.adafruit.com](https://cdn-shop.adafruit.com/datasheets/WS2812B.pdf) |

## Sensors

The soil sensor has no datasheet, only its schematic and [SparkFun's guide](https://learn.sparkfun.com/tutorials/soil-moisture-sensor-hookup-guide).

| In Circuit Lab | Document | From |
| --- | --- | --- |
| Ultrasonic Sensor | [HC-SR04 ultrasonic sensor - datasheet](datasheets/HC-SR04%20ultrasonic%20sensor%20-%20datasheet.pdf) (3 p.) | [cdn.sparkfun.com](https://cdn.sparkfun.com/datasheets/Sensors/Proximity/HCSR04.pdf) |
| Temperature & Humidity Sensor | [DHT22 (AM2302) - datasheet](datasheets/DHT22%20%28AM2302%29%20-%20datasheet.pdf) (5 p.) | [cdn-shop.adafruit.com](https://cdn-shop.adafruit.com/datasheets/Digital+humidity+and+temperature+sensor+AM2302.pdf) |
| Temperature & Humidity Sensor | [DHT11 - datasheet](datasheets/DHT11%20-%20datasheet.pdf) (9 p.) | [components101.com](https://components101.com/sites/default/files/component_datasheet/DHT11-Temperature-Sensor.pdf) |
| Motion Sensor | [HC-SR501 motion sensor - datasheet](datasheets/HC-SR501%20motion%20sensor%20-%20datasheet.pdf) (3 p.) | [makerguides.com](https://www.makerguides.com/wp-content/uploads/2019/07/HC-SR501-Datasheet.pdf) |
| Photoresistor (a typical one) | [GL55 photoresistor - datasheet](datasheets/GL55%20photoresistor%20-%20datasheet.pdf) (1 p.) | [cdn.sparkfun.com](https://cdn.sparkfun.com/datasheets/Sensors/LightImaging/SEN-09088.pdf) |
| Thermistor (a typical one) | [NTC thermistor 10k (Vishay NTCLE100E3) - datasheet](datasheets/NTC%20thermistor%2010k%20%28Vishay%20NTCLE100E3%29%20-%20datasheet.pdf) (17 p.) | [vishay.com](https://www.vishay.com/docs/29049/ntcle100.pdf) |
| Temperature Sensor (TMP36) | [TMP36 - datasheet](datasheets/TMP36%20-%20datasheet.pdf) (20 p.) | [cdn.sparkfun.com](https://cdn.sparkfun.com/datasheets/Sensors/Temp/TMP35_36_37.pdf) |
| Soil Moisture Sensor (a typical one) | [Soil moisture sensor (SparkFun) - schematic](datasheets/Soil%20moisture%20sensor%20%28SparkFun%29%20-%20schematic.pdf) (1 p.) | [cdn.sparkfun.com](https://cdn.sparkfun.com/datasheets/Sensors/Biometric/SparkFun_Soil_Moisture_Sensor.pdf) |
| Accelerometer (MPU-6050) | [MPU-6050 - datasheet](datasheets/MPU-6050%20-%20datasheet.pdf) (57 p.) | [cdn.sparkfun.com](https://cdn.sparkfun.com/datasheets/Components/General%20IC/PS-MPU-6000A.pdf) |
| Accelerometer (MPU-6050) | [MPU-6050 - register map](datasheets/MPU-6050%20-%20register%20map.pdf) (47 p.) | [cdn.sparkfun.com](https://cdn.sparkfun.com/datasheets/Sensors/Accelerometers/RM-MPU-6000A.pdf) |

## Semiconductors

The timer, and the real parts that can be picked by name in a diode's or a transistor's **Model**.

| In Circuit Lab | Document | From |
| --- | --- | --- |
| 555 Timer | [NE555 timer - datasheet](datasheets/NE555%20timer%20-%20datasheet.pdf) (39 p.) | [ti.com](https://www.ti.com/lit/ds/symlink/ne555.pdf) |
| 1N4148 diode | [1N4148 diode - datasheet](datasheets/1N4148%20diode%20-%20datasheet.pdf) (4 p.) | [vishay.com](https://www.vishay.com/docs/81857/1n4148.pdf) |
| 1N4007 diode | [1N4007 diode - datasheet](datasheets/1N4007%20diode%20-%20datasheet.pdf) (5 p.) | [vishay.com](https://www.vishay.com/docs/88503/1n4001.pdf) |
| 1N5819 Schottky diode | [1N5819 Schottky diode - datasheet](datasheets/1N5819%20Schottky%20diode%20-%20datasheet.pdf) (4 p.) | [vishay.com](https://www.vishay.com/docs/88525/1n5817.pdf) |
| negative regulators (7905 and its kin) | [LM7905 regulator - datasheet](datasheets/LM7905%20regulator%20-%20datasheet.pdf) (Fairchild) | [mouser.com](https://mouser.com/datasheet/2/149/fairchild%20semiconductor_lm7905-549206.pdf) |
| positive regulators (7805 and its kin) | Fairchild LM7805, its table of electrical characteristics (no PDF fetched yet) | [datasheetq.com](https://datasheetq.com/pdf-html/30076-2013/Fairchild/3page/7805.html) |
| 2N3904 transistor | [2N3904 transistor - datasheet](datasheets/2N3904%20transistor%20-%20datasheet.pdf) (9 p.) | [onsemi.com](https://www.onsemi.com/pdf/datasheet/2n3903-d.pdf) |
| 2N3906 transistor | [2N3906 transistor - datasheet](datasheets/2N3906%20transistor%20-%20datasheet.pdf) (9 p.) | [onsemi.com](https://www.onsemi.com/pdf/datasheet/2n3906-d.pdf) |
| 2N2222 transistor | [2N2222 transistor - datasheet](datasheets/2N2222%20transistor%20-%20datasheet.pdf) (8 p.) | [onsemi.com](https://www.onsemi.com/pdf/datasheet/p2n2222a-d.pdf) |
| 2N7000 MOSFET | [2N7000 MOSFET - datasheet](datasheets/2N7000%20MOSFET%20-%20datasheet.pdf) (10 p.) | [onsemi.com](https://www.onsemi.com/pdf/datasheet/nds7002a-d.pdf) |
| 2N3819 JFET | [2N3819 JFET - datasheet](datasheets/2N3819%20JFET%20-%20datasheet.pdf) (4 p.) | [centralsemi.com](https://www.centralsemi.com/get_document.php?cmp=1&mergetype=pd&mergepath=pd&pdf_id=2N3819.PDF) |
| 2N5457 JFET | [2N5457 JFET - datasheet](datasheets/2N5457%20JFET%20-%20datasheet.pdf) (8 p.) | [onsemi.com](https://www.onsemi.com/pdf/datasheet/2n5457-d.pdf) |

## Arduino libraries

Every library the compiler comes with, at the version it has. Their licences are in
[`LICENSES-libraries.txt`](../js/vendor/avr-gcc/LICENSES-libraries.txt).

| Library | Licence | Source |
| --- | --- | --- |
| AccelStepper 1.64 | GPL-3.0 | <https://github.com/waspinator/AccelStepper> |
| Adafruit BME280 Library 2.3.0 | BSD-3-Clause | <https://github.com/adafruit/Adafruit_BME280_Library> |
| Adafruit BMP280 Library 3.0.0 | MIT | <https://github.com/adafruit/Adafruit_BMP280_Library> |
| Adafruit BusIO 1.17.4 | MIT | <https://github.com/adafruit/Adafruit_BusIO> |
| Adafruit Circuit Playground 1.12.0 | MIT and BSD | <https://github.com/adafruit/Adafruit_CircuitPlayground> |
| Adafruit GFX Library 1.13.0 | BSD-2-Clause | <https://github.com/adafruit/Adafruit-GFX-Library> |
| Adafruit ILI9341 1.7.0 | BSD (MIT in its README) | <https://github.com/adafruit/Adafruit_ILI9341> |
| Adafruit MPU6050 2.2.9 | BSD-3-Clause | <https://github.com/adafruit/Adafruit_MPU6050> |
| Adafruit NeoPixel 1.15.5 | LGPL-3.0 | <https://github.com/adafruit/Adafruit_NeoPixel> |
| Adafruit SH110X 2.1.15 | BSD-3-Clause | <https://github.com/adafruit/Adafruit_SH110x> |
| Adafruit SSD1306 2.5.17 | BSD-3-Clause | <https://github.com/adafruit/Adafruit_SSD1306> |
| Adafruit STMPE610 1.1.6 | MIT | <https://github.com/adafruit/Adafruit_STMPE610> |
| Adafruit TouchScreen 1.1.6 | BSD-3-Clause | <https://github.com/adafruit/Adafruit_TouchScreen> |
| Adafruit TSC2007 1.1.2 | BSD-3-Clause | <https://github.com/adafruit/Adafruit_TSC2007> |
| Adafruit Unified Sensor 1.1.15 | Apache-2.0 | <https://github.com/adafruit/Adafruit_Sensor> |
| ArduinoJson 7.4.3 | MIT | <https://github.com/bblanchon/ArduinoJson> |
| Bounce2 2.71 | MIT | <https://github.com/thomasfredericks/Bounce2> |
| DallasTemperature 4.0.6 | MIT | <https://github.com/milesburton/Arduino-Temperature-Control-Library> |
| DHT sensor library 1.4.7 | MIT | <https://github.com/adafruit/DHT-sensor-library> |
| EEPROM, HID, SPI, SoftwareSerial, Wire 1.8.6 | LGPL-2.1 (SPI: GPL-2.0 or LGPL-2.1) | <https://github.com/arduino/ArduinoCore-avr> |
| FastLED 3.10.9 | MIT | <https://github.com/FastLED/FastLED> |
| Firmata 2.5.9 | LGPL-2.1 | <https://github.com/firmata/arduino> |
| HX711 0.6.6 | MIT | <https://github.com/RobTillaart/HX711> |
| IRremote 4.7.1 | MIT | <https://github.com/Arduino-IRremote/Arduino-IRremote> |
| Keypad 3.1.1 | GPL-3.0 | <https://github.com/Chris--A/Keypad> |
| LiquidCrystal 1.0.7 | LGPL-2.1 | <https://github.com/arduino-libraries/LiquidCrystal> |
| WiFiEspAT | MIT | Circuit Lab's own: [`WiFiEspAT.h`](../js/vendor/avr-gcc/WiFiEspAT.h). It is used like <https://github.com/JAndrassy/WiFiEspAT> |
| LiquidCrystal I2C | MIT | Circuit Lab's own: [`LiquidCrystal_I2C.h`](../js/vendor/avr-gcc/LiquidCrystal_I2C.h). It is used like <https://github.com/johnrickman/LiquidCrystal_I2C> |
| LiquidCrystal_PCF8574 2.3.0 | BSD-3-Clause | <https://github.com/mathertel/LiquidCrystal_PCF8574> |
| MFRC522 1.4.12 | Unlicense (public domain) | <https://github.com/miguelbalboa/rfid> |
| OneWire 2.3.8 | MIT-style | <https://github.com/PaulStoffregen/OneWire> |
| RTClib 2.1.4 | MIT | <https://github.com/adafruit/RTClib> |
| SD 1.3.0 | GPL-3.0 | <https://github.com/arduino-libraries/SD> |
| Servo 1.3.0 | LGPL-2.1 | <https://github.com/arduino-libraries/Servo> |
| Stepper 1.1.3 | LGPL-2.1 | <https://github.com/arduino-libraries/Stepper> |
| TM1637 1.2.0 | LGPL-3.0 | <https://github.com/avishorp/TM1637> |
| U8g2 2.36.19 | BSD-2-Clause (its fonts: their own, see its text) | <https://github.com/olikraus/U8g2_Arduino> |

## Software inside the app

What each is for, and its licence: [`THIRD-PARTY-NOTICES.md`](../THIRD-PARTY-NOTICES.md).

| What | Source | Documentation |
| --- | --- | --- |
| avr8js (the ATmega328P and ATmega2560) | <https://github.com/wokwi/avr8js> | in its repository |
| The Arduino compiler | <https://github.com/edrys-labs/avr-gcc-wasm> | [avr-libc's manual](https://avrdudes.github.io/avr-libc/avr-libc-user-manual/) |
| Yosys (Verilog) | <https://github.com/YosysHQ/yosys>, <https://github.com/YoWASP/yosys> | [its manual](https://yosyshq.readthedocs.io/projects/yosys/en/latest/) |
| Blockly (blocks) | <https://github.com/RaspberryPiFoundation/blockly> | <https://docs.blockly.com/> |
| rp2040js (the RP2040) | <https://github.com/wokwi/rp2040js> | in its repository |
| esp-emu (the ESP32) | <https://github.com/espressif/esp-emulator> | in its repository |
| MicroPython (the Pico's and the ESP32's firmware) | <https://github.com/micropython/micropython> | <https://docs.micropython.org/> |
| pdf.js | <https://github.com/mozilla/pdf.js> | in its repository |

## PLC

The PLC is no model of a real one: its inputs and outputs are addressed as a Siemens S7's. Its ladder and function blocks do what those of Schneider Electric's Zelio Soft 2 do.

| In Circuit Lab | Document | From |
| --- | --- | --- |
| the PLC's ladder and function blocks | [Zelio Logic - programming guide](datasheets/Zelio%20Logic%20-%20programming%20guide.pdf) (374 p., EIO0000002612.02) | [www.se.com](https://www.se.com/) (search for EIO0000002612) |

## Insulators

The insulation sample's materials (resistivity, polarization index, loss factor, surface resistance) are as measured in a student lab;
the permittivities are worked out again from its capacitances (glass 7.8, polyester 2.9, circuit board 4.8, epoxy 6.7), polyimide and
the ceramics have usual textbook values. How it behaves in between (a current that falls as 1/t, a loss factor that is the same at every frequency) is the common model of a
row of RC branches, one for every decade.

## Music

`js/media/evening-loop.mp3`, which the example “Music through effects” plays, was written and synthesized for Circuit Lab by [music/evening_loop.py](music/evening_loop.py):
no samples, and nobody else's music. The script makes the WAV file; it was packed as an MP3 (mono, 96 kbit/s) with Windows' own encoder.

## Synthesizer parts

The oscillator, the filter, the envelope generator and the gain cell (`js/synth.js`) are no models of real ones. They work the way the chips of analog synthesizers do: 1 V an octave through
100 kΩ into a node that stays at ground, an envelope whose times voltages set, and a current passed on, 1 dB less for each 33 mV.

The Eurorack modules (`js/euro.js`) are modelled on no product either, and their panels are Circuit Lab's own. What there is, and that each does one thing that can be understood, was inspired by the do-it-yourself
kits for teaching by Moritz Klein and Erica Synths (mki x es.EDU). The examples “Inside a VCO”, “Inside a wavefolder” and “Inside a kick drum” are Circuit Lab's own circuits, of well-known kinds: a relaxation oscillator with an
exponential current sink, a diode folder, and a bridged-T resonator.
