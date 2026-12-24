# The Raspberry Pi Pico

What the Pico board runs on. All of it is loaded when a circuit first has a Pico in it.

| File | What | From |
| --- | --- | --- |
| `rp2040js.js` | rp2040js 1.4.4, the RP2040's emulator | the npm package `rp2040js` (<https://github.com/wokwi/rp2040js>), sha256 `da6786cb2e84a9e8006d611d048f77dc0212b40807e62b5b2f2a861aa2f64b3f` |
| `firmware.js` | MicroPython 1.28.0 (`RPI_PICO-20260406-v1.28.0.uf2`), gzipped, in base64 | <https://micropython.org/download/RPI_PICO/>, sha256 `00aedb8431ebea83b470ef909509f16432c5b1b43e8f6eaf015f6f9560bc8152` |
| `circuitlab.js` | Circuit Lab's own: a fast processor loop, the boot ROM's routines, the PIO in time, I²C bit by bit, putting files on the board | here |

Taken on 23 December 2026.

## Changed for Circuit Lab

- `rp2040js.js` is the package's `dist/cjs` as one script, without its debugger. The flash is 2 MB, and an I²C transfer that is
  broken off also sets TX_EMPTY.
- The firmware is unchanged.

## No boot ROM

The chip's own boot ROM isn't here: part of its floating-point library may only be used on the chip itself, or under the GPL.
`circuitlab.js` does what its routines are documented to do (RP2040 datasheet, 2.8.3) in JavaScript instead. Don't add the ROM.

## Licences

rp2040js: MIT (`LICENSE-rp2040js`). MicroPython: MIT, and its parts' own (`LICENSES-micropython.txt`).
