# The ESP32

What the ESP32 board runs on. All of it is loaded when a circuit first has an ESP32 in it.

| File | What | From |
| --- | --- | --- |
| `esp_emu.js`, `esp_emu_bg.wasm.gz` | esp-emu 1.6.0, Espressif's emulator (with the chip's ROM in it), as WebAssembly | the wasm release at <https://github.com/espressif/esp-emulator>, sha256 `781d255ed43d25341c14ee420b4c8ee2d0d80e7c4a7a2287e4abdbd0567e568b` |
| `firmware.bin.gz` | MicroPython 1.28.0 (`ESP32_GENERIC-20260406-v1.28.0.bin`) | <https://micropython.org/download/ESP32_GENERIC/>, sha256 `cd7820d02c35d34dd403b44263129c6a511b350aea8446c229890753fe240784` |

Taken on 23 December 2026.

## Changed for Circuit Lab

- The WebAssembly and the firmware are gzipped, and otherwise unchanged. `esp_emu.js` is the release's loader, run as a script.
- What joins it to the circuit is in `js/esp32.js` (pins, DACs, serial port, I²C) and `js/net.js` (its Wi-Fi, the internet, ESP-NOW,
  Bluetooth LE). The emulator has no radio of its own for ESP-NOW and Bluetooth: small Python modules of the same names, put on the board
  with the program (`ESP_PY`), hand the messages over instead.

## Licences

esp-emu and the ROM: Apache License 2.0 (`LICENSE`). MicroPython: MIT. The parts of both: `LICENSES-parts.txt`.
