"""A local web server for developing Circuit Lab: python serve.py [port]  (default 8765)

Like `python -m http.server`, but it tells the browser never to reuse a file without asking
(Cache-Control: no-cache). Without that, a browser may keep running some old scripts next to
new ones after a change, and the app then behaves in strange, half-updated ways.
"""
import http.server
import sys
from functools import partial
from pathlib import Path


class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache, must-revalidate")
        super().end_headers()


port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
handler = partial(NoCache, directory=str(Path(__file__).parent))
with http.server.ThreadingHTTPServer(("127.0.0.1", port), handler) as httpd:
    print(f"Circuit Lab: http://localhost:{port}")
    httpd.serve_forever()
