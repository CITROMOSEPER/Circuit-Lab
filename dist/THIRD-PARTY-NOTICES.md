# Third-party notices

Circuit Lab contains eight pieces of third-party code. Each is loaded only when it is first needed, except avr8js, which is
part of the app:

| What | For | Licence |
| --- | --- | --- |
| pdf.js | reading PDF files | Apache 2.0 |
| avr8js | the processor in the Arduino boards | MIT |
| Arduino's compiler (GCC, Binutils, ctags, the core and libraries) | compiling sketches; a separate program | GPL 3.0, and its parts' own |
| Yosys (with ABC) | compiling Verilog for the FPGA board | ISC, and its parts' own |
| Blockly | the block editor for the boards | Apache 2.0 |
| rp2040js | the processor in the Raspberry Pi Pico | MIT |
| esp-emu | the ESP32 | Apache 2.0, and its parts' own |
| MicroPython | what the Raspberry Pi Pico and the ESP32 run | MIT, and its parts' own |

Everything they do happens on your device. (A program on a simulated ESP32 can ask for something from the internet: the app asks first.)

## pdf.js (reading PDF files)

- Mozilla Foundation, *pdf.js*, version 4.10.38 (the `pdfjs-dist` package, legacy build),
  <https://github.com/mozilla/pdf.js>
- Included unmodified in `js/vendor/pdfjs/` (renamed from `.mjs` to `.js`), and loaded from
  <https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/> where that copy can't be used, together with
  pdf.js's standard font and character map files when a PDF needs them.
- Licence: **Apache License 2.0** — full text in `js/vendor/pdfjs/LICENSE`.

## avr8js (the ATmega328P and ATmega2560 in the Arduino boards)

- Uri Shaked and contributors, *avr8js*, version 0.21.1, <https://github.com/wokwi/avr8js>
- In `js/vendor/avr8js/`, as one script, with changes that make it faster (marked in the file).
- Licence: **MIT License** — full text in `js/vendor/avr8js/LICENSE`.

## The Arduino compiler (avr-gcc, its core and libraries)

- GCC 7.3.0, GNU Binutils 2.26 and ctags built as WebAssembly, with the Arduino AVR core, avr-libc and 39
  Arduino libraries, by edrys-labs: <https://github.com/edrys-labs/avr-gcc-wasm>
- In `js/vendor/avr-gcc/`, loaded when a sketch is first compiled, and run as a program of its own in a Web Worker.
- Licence: **GNU General Public License, version 3** — full text in `js/vendor/avr-gcc/LICENSE`. Its parts'
  licences, what was changed, and where its source is: `js/vendor/avr-gcc/README.md`. Circuit Lab's own code is not
  covered by it, nor are the programs it compiles.
- The Arduino libraries have licences of their own, which apply to the sketches that use them: they are listed, with
  their texts and sources, in `js/vendor/avr-gcc/LICENSES-libraries.txt`. (Two more, LiquidCrystal I2C and WiFiEspAT, are Circuit Lab's own.)

## Yosys (the Verilog compiler for the FPGA board)

- Claire Xenia Wolf and contributors, *Yosys*, 0.70+188, built as WebAssembly by YoWASP (`@yowasp/yosys`
  0.71.188-dev.1267): <https://github.com/YosysHQ/yosys>, <https://github.com/YoWASP/yosys>
- In `js/vendor/yosys/`, loaded when Verilog is first compiled. What was changed: `js/vendor/yosys/README.md`.
- Licence: **ISC License** — full text in `js/vendor/yosys/LICENSE`. It contains *ABC* (The Regents of the University
  of California), whose licence is in `js/vendor/yosys/LICENSE-abc`. Smaller pieces inside both (slang, {fmt}, Boost, cxxopts, toml++,
  SymFPU, json11, MiniSat, BigInteger, Glucose, CaDiCaL, Kissat, Satoko, CUDD, bzip2, zlib, wasi-libc and LLVM's
  libraries) and the YoWASP runtime, with their licences: `js/vendor/yosys/LICENSES-parts.txt`.

## Blockly (the block editor for the Arduino boards)

- Google LLC and the Raspberry Pi Foundation, *Blockly*, version 13.5.1, with its continuous toolbox and
  multiline field, <https://github.com/RaspberryPiFoundation/blockly>
- In `js/vendor/blockly/`, loaded when a board is first programmed with blocks.
- Licence: **Apache License 2.0** — full text in `js/vendor/blockly/LICENSE`.

## rp2040js (the RP2040 in the Raspberry Pi Pico)

- Uri Shaked and contributors, *rp2040js*, version 1.4.4, <https://github.com/wokwi/rp2040js>
- In `js/vendor/rp2040/`, as one script, with small changes listed in `js/vendor/rp2040/README.md`; loaded when a circuit first has a Pico.
- Licence: **MIT License** — full text in `js/vendor/rp2040/LICENSE-rp2040js`.

## MicroPython (the Raspberry Pi Pico's firmware)

- Damien P. George and contributors, *MicroPython*, version 1.28.0, <https://micropython.org>
- In `js/vendor/rp2040/firmware.js`, unmodified. It contains the Pico SDK, TinyUSB, littlefs, FatFs, uzlib, Berkeley DB and smaller
  pieces. This product includes software developed by the University of California, Berkeley and its contributors.
- Licence: **MIT License**, and its parts' own — full texts in `js/vendor/rp2040/LICENSES-micropython.txt`.

## esp-emu (the ESP32)

- Espressif Systems, *esp-emu*, version 1.6.0, <https://github.com/espressif/esp-emulator>
- In `js/vendor/esp-emu/`, unmodified, with the ESP32's ROM in it; loaded when a circuit first has an ESP32.
- Licence: **Apache License 2.0** — full text in `js/vendor/esp-emu/LICENSE`; its parts' in `js/vendor/esp-emu/LICENSES-parts.txt`.

## MicroPython (the ESP32's firmware)

- Damien P. George and contributors, *MicroPython*, version 1.28.0, <https://micropython.org>
- In `js/vendor/esp-emu/firmware.bin.gz`, unmodified. It contains Espressif's ESP-IDF, FreeRTOS, lwIP, Mbed TLS, NimBLE, wpa_supplicant,
  newlib, littlefs, FatFs, uzlib, Berkeley DB and smaller pieces. This product includes software developed by the University of California,
  Berkeley and its contributors.
- Licence: **MIT License**, and its parts' own — full texts in `js/vendor/esp-emu/LICENSES-parts.txt`.

## Adafruit GFX (the letters of the character LCD)

The letters of the character LCD are the 5 × 7 font of the Adafruit GFX library (BSD License, Copyright (c) 2012
Adafruit Industries; its text is in `js/vendor/avr-gcc/LICENSES-libraries.txt`).
