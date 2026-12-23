// Circuit Lab: the compiler in a worker of its own. In: { id, board, files, main } or { preload: true }.
// Out: { id, hex, log, libraries, ms } or { id, error }.
import { compile, preload, CompileError } from './compiler.js'

onmessage = async ({ data: q }) => {
  if (q.preload) { preload().then(() => postMessage({ ready: true }), () => {}); return }
  const t = performance.now()
  try {
    const r = await compile(q.board, { files: q.files, main: q.main })
    postMessage({ id: q.id, hex: r.hex, log: r.log, libraries: r.libraries, ms: Math.round(performance.now() - t) })
  } catch (e) {
    postMessage({ id: q.id, error: e instanceof CompileError ? e.log : null, failed: e instanceof CompileError ? null : String(e?.message || e) })
  }
}
