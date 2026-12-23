"""A local web server for developing Circuit Lab: python serve.py [port] [folder]  (default 8765, this folder)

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


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128  # (the page asks for some fifty files at once; by default five may wait)


port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
handler = partial(NoCache, directory=str(Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else Path(__file__).parent))
with Server(("127.0.0.1", port), handler) as httpd:
    print(f"Circuit Lab: http://localhost:{port}")
    httpd.serve_forever()
