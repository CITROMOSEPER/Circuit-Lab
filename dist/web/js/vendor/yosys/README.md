# Yosys, the Verilog compiler

Yosys 0.70+188 as WebAssembly, from the npm package `@yowasp/yosys` 0.71.188-dev.1267 (<https://github.com/YoWASP/yosys>),
taken on 22 December 2026. Circuit Lab runs it in a Web Worker on the designs its user writes.

## Changed for Circuit Lab

- `yosys.core.wasm` and the resource archive are gzipped (`*.gz`)
- the archive holds only what the iCE40 needs (`ice40/` and the general files)
- `worker.js` is Circuit Lab's: it unpacks those two as they are loaded; `bundle.js` is unchanged

## Licences

Yosys: ISC (`LICENSE`). ABC, inside it: `LICENSE-abc`. The smaller pieces inside both, and the WebAssembly runtime:
`LICENSES-parts.txt`.
