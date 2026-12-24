# The Arduino compiler

Arduino's own compiler for the ATmega328P (Uno and Nano) and the ATmega2560 (Mega), as WebAssembly: avr-gcc 7.3.0 with Atmel's and
Arduino's patches, GNU Binutils 2.26, ctags 5.8-arduino11, the Arduino AVR core 1.8.6, avr-libc and 40 libraries.
Circuit Lab runs it as a separate program, in a Web Worker of its own, on the sketches its user writes.

It comes from <https://github.com/edrys-labs/avr-gcc-wasm> (commit 8b3c08ab4cffdf85782027c8d545841fbd39e847, taken
from its published build <https://edrys-labs.github.io/avr-gcc-wasm/v1/> on 22 and 23 December 2026). That repository has
the scripts that build all of it, and its `fetch.sh` names every source archive with its checksum: that is the
source of these files.

## Changed for Circuit Lab

- only what the Uno, the Nano and the Mega need is kept. The first two share `sysroot.bin.gz` and `libs/<name>.bin.gz`; the Mega's are
  `sysroot-mega.bin.gz` and `libs/<name>.mega.bin.gz`, loaded when a sketch is first compiled for one
- the tools are gzipped (`*.wasm.gz`), and their loaders are named `.js` instead of `.mjs`
- its NewPing library is left out: its licence doesn't let it be passed on
- its LiquidCrystal I2C library, which states no licence, is replaced by Circuit Lab's own (`LiquidCrystal_I2C.h`, MIT), written from the
  chips' datasheets. `libs/LiquidCrystal_I2C.bin.gz` is that file packed: gzipped, the length of an index (4 bytes, low first),
  the index in JSON ({ path: [start, length] }), then the file. When it changes, pack it again and recompile the examples that use it
- the library WiFiEspAT is Circuit Lab's own too (`WiFiEspAT.h`, MIT), written from Espressif's description of the AT commands; packed in the same way
- `compiler.js`: to match, and only these three boards; `worker.js` is Circuit Lab's

## Licences

| Part | Licence |
| --- | --- |
| `cc1plus`, `cc1`, `as`, `ld`, `objcopy` (GCC, GNU Binutils) | GPL-3.0 (`LICENSE`) |
| GMP, MPFR and MPC, inside `cc1` and `cc1plus` | LGPL-3.0 (`LICENSE-LGPL-3.0`) |
| `ctags` | GPL-2.0 (`LICENSE-GPL-2.0`) |
| `compiler.js`, `preprocess.js`, `worker.js` | GPL-3.0 |
| avr-libc, in `sysroot.bin.gz` | BSD-style (`LICENSE-avr-libc`) |
| libgcc, in `sysroot.bin.gz` | GPL-3.0 with the GCC Runtime Library Exception (`LICENSE-GCC-exception`) |
| the Arduino core, in `sysroot.bin.gz` | LGPL-2.1 (`LICENSE-LGPL-2.1`) |
| `libs/` | each library's own: which, its text and its source are in `LICENSES-libraries.txt` |

Programs compiled with it are not covered by the compiler's licence.
