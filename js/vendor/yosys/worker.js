// Circuit Lab: Yosys in a worker of its own. In: { id, files: [{ name, text }], keep (its named wires, to look at) } or { preload: true }.
// Out: { id, net (the design, word by word, as JSON), stat (what it takes of an iCE40), log, ms } or { id, error }.

// Its two large files are kept gzipped: unpacked as they come.
const plain = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (url, opts) => {
  const s = String(url), big = /yosys\.core\.wasm$|\.tar$/.test(s);
  const res = await plain(big ? s + '.gz' : url, opts);
  if (!big) return res;
  if (!res.ok) throw new Error(`${s}: ${res.status}`);
  return new Response(res.body.pipeThrough(new DecompressionStream('gzip')), { headers: { 'Content-Type': s.endsWith('.wasm') ? 'application/wasm' : 'application/x-tar' } });
};
const loaded = import('./bundle.js');
const bare = (s) => s.replace(/\x1b\[[\d;]*m/g, '');       // (its colours)

/** Run a script; { files, log } or throws { log }. */
async function yosys(script, files) {
  const { runYosys } = await loaded, dec = new TextDecoder();
  let log = '';
  const take = (b) => { if (b) log += dec.decode(b, { stream: true }); };
  try { return { files: await runYosys(['-q', '-s', 'run.ys'], { ...files, 'run.ys': script }, { stdout: take, stderr: take, fetchProgress: () => {} }), log }; }
  catch (e) { throw Object.assign(new Error(String(e?.message || e)), { log, code: e?.code }); }
}

onmessage = async ({ data: q }) => {
  if (q.preload) { yosys('help help\n', {}).then(() => postMessage({ ready: true }), () => {}); return; }
  const t = performance.now(), text = (v) => (typeof v === 'string' ? v : v ? new TextDecoder().decode(v) : '');
  try {
    const src = {}, names = [];
    for (const f of q.files) { src[f.name] = f.text; if (/\.s?v$/.test(f.name)) names.push(f.name); }
    const read = names.map((n) => `read_verilog ${n.endsWith('.sv') ? '-sv ' : ''}${n}`).join('\n'), top = /\bmodule\s+top\b/.test(names.map((n) => src[n]).join('\n')) ? '-top top' : '-auto-top';
    // The design as it is run: whole words, its memories kept, every register's clock and reset spelled out.
    const a = await yosys(`${read}\nhierarchy -check ${top}\n${q.keep ? 'setattr -set keep 1 w:* w:$* %d\n' : ''}proc\nflatten\ntribuf -logic\nopt_expr\nopt_clean\ncheck\nopt -nodffe -nosdff\nwreduce\npeepopt\nopt_clean\nopt\nmemory_collect\nopt_clean\ndelete t:$print t:$check t:$assert t:$assume t:$cover t:$scopeinfo\nopt_clean\nwrite_json net.json\n`, src);
    // And as an iCE40 has it: what the chip can't do is an error here too, and how much of the chip it takes.
    const b = await yosys(`${read}\nsynth_ice40 ${top}\ntee -q -o stat.json stat -json\n`, src).catch((e) => { e.log = a.log + '\n' + e.log; throw e; });
    postMessage({ id: q.id, net: text(a.files['net.json']), stat: text(b.files['stat.json']), log: bare(a.log + '\n' + b.log), ms: Math.round(performance.now() - t) });
  } catch (e) {
    const own = e.code !== undefined;
    postMessage({ id: q.id, error: own ? bare(e.log || e.message) : null, failed: own ? null : String(e?.message || e) });
  }
};
