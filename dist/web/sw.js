/* Offline support (as in Whiteboard). Network first, so an online visit always gets the newest
   version; when the network is missing or too slow, the last copy saved on this device is used. */
const CACHE = 'circuitlab-v38';
/* The Arduino compiler (js/vendor/avr-gcc) is large and changes only when it is replaced: kept through the app's
   updates, once it was fetched. Raise the number when its files change. */
const COMPILER = 'circuitlab-avr-gcc-2';
/* The same for Yosys, the Verilog compiler (js/vendor/yosys). */
const SYNTH = 'circuitlab-yosys-1';
/* And for the block editor (js/vendor/blockly). */
const BLOCKLY = 'circuitlab-blockly-1';
/* And for the Raspberry Pi Pico (js/vendor/rp2040). */
const PICO = 'circuitlab-rp2040-1';
/* And for the ESP32 (js/vendor/esp-emu). */
const ESP = 'circuitlab-esp-emu-1';
const CORE = [
  './', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  // Present only in the multi-file (development) layout; missing files are skipped.
  'css/wb.css', 'css/style.css', 'js/util.js', 'js/i18n.js', 'js/lang-data.js', 'js/lang.js', 'js/components.js', 'js/instruments.js', 'js/digital.js', 'js/vendor/avr8js/avr8js.js', 'js/mcu.js', 'js/pico.js', 'js/net.js', 'js/esp32.js', 'js/modules.js', 'js/wifi.js', 'js/fpga.js', 'js/fabric.js', 'js/signals.js', 'js/plc.js', 'js/plcfn.js', 'js/fbd.js', 'js/mps.js', 'js/power.js', 'js/synth.js', 'js/euro.js', 'js/devices.js', 'js/memedit.js', 'js/analysis.js', 'js/sweep.js', 'js/control.js', 'js/files.js', 'js/sim.js', 'js/route.js', 'js/autobuild.js', 'js/board.js', 'js/editor.js', 'js/scope.js', 'js/icons.js', 'js/example-programs.js', 'js/examples.js', 'js/steps.js', 'js/labexamples.js', 'js/topics.js', 'js/maths.js', 'js/developer.js', 'js/store.js', 'js/io.js', 'js/pdf.js', 'js/qr.js', 'js/p2p.js', 'js/share.js', 'js/live.js', 'js/gallery.js', 'js/sync.js', 'js/ai.js', 'js/picker.js', 'js/sheets.js', 'js/parts.js', 'js/partbench.js', 'js/partedit.js', 'js/spice.js', 'js/kicad.js', 'js/import.js', 'js/code.js', 'js/plcedit.js', 'js/fbdedit.js', 'js/pininfo.js', 'js/blocks.js', 'js/pyblocks.js', 'js/richtext.js', 'js/nova.js', 'js/app.js',
  // pdf.js, for opening PDFs offline too.
  'js/vendor/pdfjs/pdf.min.js', 'js/vendor/pdfjs/pdf.worker.min.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(CORE.map((u) => c.add(u).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()                                          // (only this app's own: its sister apps, at the same address, keep theirs)
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('circuitlab-') && k !== CACHE && k !== COMPILER && k !== SYNTH && k !== BLOCKLY && k !== PICO && k !== ESP).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  const tool = new URL(req.url).pathname.match(/\/js\/vendor\/(avr-gcc|yosys|blockly|rp2040|esp-emu)\//);
  if (tool) {
    e.respondWith((async () => {
      const cache = await caches.open({ yosys: SYNTH, blockly: BLOCKLY, rp2040: PICO, 'esp-emu': ESP }[tool[1]] || COMPILER), saved = await cache.match(req, { ignoreSearch: true });
      if (saved) return saved;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    })());
    return;
  }
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = (await cache.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? await cache.match('./') : undefined);
    // 'no-cache' asks the server every time (an unchanged file costs only a "not modified" reply).
    // Without it the browser may hand back a stylesheet or script from its own short-term cache
    // while the page itself is already the new version, so a release shows half old, half new.
    const fresh = fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    });
    if (!saved) return fresh;
    // Give the network a moment; fall back to the saved copy if it is down or slow.
    const timeout = new Promise((resolve) => setTimeout(() => resolve(saved), 2500));
    return Promise.race([fresh.catch(() => saved), timeout]);
  })());
});
