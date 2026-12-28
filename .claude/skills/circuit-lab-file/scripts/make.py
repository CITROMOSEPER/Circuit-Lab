#!/usr/bin/env python3
"""Make a Circuit Lab file (.crctlb) from a recipe, with the app itself.

  python make.py recipe.json [-o "My circuit.crctlb"]     make the file, try it out, take pictures of it
  python make.py --read circuit.crctlb [-o folder]        an existing file as a recipe, with pictures
                                                          (also a SPICE, LTspice or KiCad file)
  python make.py --part my.crctlbpart [other.crctlbpart…] a custom part tried out: what can't be read, its tests, a picture
                                                          (others: the custom parts it is made of; they are put into its file)
  python make.py --refs                                   write ../references again (when the app changes)

The recipe is described in ../SKILL.md. Files it names (programs, pictures, parts…) are looked for beside it.
Needs only Python and a Chromium browser (Chrome, Edge, Chromium, or Playwright's): the app is opened in it, unseen,
from a small web server on this computer. The compilers for the Arduino and the FPGA are taken from the app's folder,
or else fetched once from where the app is published; without them the file is still made, not compiled.
Exit code: 0 made and working, 1 made or not, but with errors to fix (listed), 2 it couldn't run.
"""
import argparse
import base64
import glob
import hashlib
import json
import mimetypes
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

HERE = Path(__file__).resolve().parent
SKILL = HERE.parent
PUBLISHED = 'https://citromoseper.github.io/Circuit-Lab/'
CACHE = Path(tempfile.gettempdir()) / 'circuit-lab-file'
TYPES = {'.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json'}


def app_folder():
    """The app: the copy that came with the skill, or the project the skill is in. (folder, its page)"""
    given = os.environ.get('CIRCUIT_LAB_APP')
    for d in ([Path(given)] if given else []) + [SKILL / 'engine', *SKILL.parents]:
        if (d / 'index.html').is_file() and ((d / 'js' / 'app.js').is_file() or d.name == 'engine'):
            return d
    sys.exit('The app was not found: set CIRCUIT_LAB_APP to its folder.')


def browser():
    names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome', 'msedge', 'microsoft-edge']
    env = os.environ
    places = [env.get('CHROME_PATH')] + [shutil.which(n) for n in names]
    for root in (env.get('PROGRAMFILES'), env.get('PROGRAMFILES(X86)'), env.get('LOCALAPPDATA')):
        if root:
            places += [f'{root}/Google/Chrome/Application/chrome.exe', f'{root}/Microsoft/Edge/Application/msedge.exe', f'{root}/Chromium/Application/chrome.exe']
    places += ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Chromium.app/Contents/MacOS/Chromium']
    for base in (env.get('PLAYWRIGHT_BROWSERS_PATH'), '~/.cache/ms-playwright', '~/Library/Caches/ms-playwright', f'{env.get("LOCALAPPDATA", "")}/ms-playwright', '/opt/pw-browsers', '/ms-playwright'):
        if base:
            for kind in ('chrome-linux*/chrome', 'chrome-win*/chrome.exe', 'chrome-mac*/Chromium.app/Contents/MacOS/Chromium', 'chrome-*/headless_shell*', 'chrome-headless-shell-*/chrome-headless-shell*'):
                places += sorted(glob.glob(os.path.expanduser(f'{base}/chromium*/{kind}')), reverse=True)
    return next((p for p in places if p and Path(p).is_file()), None)


class Site(BaseHTTPRequestHandler):
    app = job = page = None
    answer, done = {}, threading.Event()

    def log_message(self, *a):
        pass

    def reply(self, body, kind='application/octet-stream', code=200):
        try:
            self.send_response(code)
            self.send_header('Content-Type', kind)
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except OSError:
            pass                                             # (the browser didn't wait for it)

    def do_GET(self):
        path = unquote(urlsplit(self.path).path).lstrip('/')
        if path == '__job':
            return self.reply(Site.job, 'application/json')
        if path in ('', 'index.html'):
            return self.reply(Site.page, TYPES['.html'])
        f = (Site.app / path).resolve()
        if Site.app.resolve() not in f.parents:
            return self.reply(b'', code=404)
        if not f.is_file() and path.startswith('js/vendor/'):
            f = fetched(path)
        if not f or not f.is_file():
            return self.reply(b'', code=404)
        self.reply(f.read_bytes(), TYPES.get(f.suffix) or mimetypes.guess_type(f.name)[0] or 'application/octet-stream')

    def do_POST(self):
        Site.answer = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        self.reply(b'ok')
        Site.done.set()


def fetched(path):
    """A file of the app that isn't here (a compiler's): from where the app is published, kept for next time."""
    f = CACHE / path
    if not f.is_file():
        try:
            with urllib.request.urlopen(urllib.request.Request(PUBLISHED + path, headers={'User-Agent': 'circuit-lab-file'}), timeout=60) as r:
                data = r.read()
        except Exception:
            return None
        f.parent.mkdir(parents=True, exist_ok=True)
        part = f.with_name(f.name + hashlib.md5(os.urandom(8)).hexdigest())
        part.write_bytes(data)
        part.replace(f)
    return f


def in_app(job, wait):
    app = app_folder()
    exe = browser()
    if not exe:
        print('No Chrome, Edge or Chromium was found (CHROME_PATH can name one; "pip install playwright" and "playwright install chromium" get one).')
        print('Without it, write the file by hand: references/format.md.')
        sys.exit(2)
    engine = (HERE / 'engine.js').read_text(encoding='utf-8').replace('</script', '<\\/script')
    before = '<script>try { localStorage.setItem("circuitlab.settings", JSON.stringify({ lang: "en", theme: "light", scope: false, inspector: false })); } catch (e) {}</script>'
    page = (app / 'index.html').read_text(encoding='utf-8')
    page = page.replace('<head>', '<head>' + before, 1).replace('</body>', '<script>addEventListener("load", () => {\n' + engine + '\n});</script></body>', 1) if page.count('</body>') == 1 else re.sub(r'</body>(?![\s\S]*</body>)', lambda _: '<script>addEventListener("load", () => {\n' + engine + '\n});</script></body>', page.replace('<head>', '<head>' + before, 1))
    Site.app, Site.page, Site.job = app, page.encode('utf-8'), json.dumps(job).encode('utf-8')
    server = ThreadingHTTPServer(('127.0.0.1', 0), Site)
    server.request_queue_size = 128
    threading.Thread(target=server.serve_forever, daemon=True).start()
    profile = tempfile.mkdtemp(prefix='circuit-lab-')
    args = [exe, '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
            '--disable-background-timer-throttling', '--window-size=1400,900', f'--user-data-dir={profile}', *(['--no-sandbox'] if sys.platform.startswith('linux') else []), f'http://127.0.0.1:{server.server_port}/']
    p = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        if not Site.done.wait(wait):
            print(f'The app gave no answer in {wait} s ({exe}).')
            sys.exit(2)
    finally:
        p.terminate()
        try:
            p.wait(10)
        except subprocess.TimeoutExpired:
            p.kill()
        server.shutdown()
        shutil.rmtree(profile, ignore_errors=True)
    return Site.answer


# ---- the recipe's files -----------------------------------------------------------------------------------------------
def data_url(path):
    kind = mimetypes.guess_type(path.name)[0] or 'application/octet-stream'
    return {'name': path.name, 'data': f'data:{kind};base64,' + base64.b64encode(path.read_bytes()).decode()}


def base_of(f):
    """A circuit to start from: Circuit Lab's own, or another program's (with the sheets KiCad keeps in files beside it)."""
    if f.suffix.lower() == '.crctlb':
        return f.read_text(encoding='utf-8-sig')
    beside = [q for q in sorted(f.parent.rglob('*.kicad_sch'))[:60] if q.resolve() != f.resolve()] if f.suffix.lower() == '.kicad_sch' else []
    return {'name': f.name, 'files': [data_url(q) for q in [f, *beside]]}


def load(recipe, folder):
    """The recipe with the files it names put into it."""
    def find(name):
        f = Path(name).expanduser()
        f = f if f.is_absolute() else folder / f
        if not f.is_file():
            sys.exit(f'The recipe names a file that is not there: {f}')
        return f

    def text(x):
        if isinstance(x, dict) and 'file' not in x:
            return x
        f = find(x['file'] if isinstance(x, dict) else x)
        return {'name': (x.get('name') if isinstance(x, dict) else None) or f.name, 'text': f.read_text(encoding='utf-8-sig')}

    many = lambda x: x if isinstance(x, list) else [] if x is None else [x]
    r = dict(recipe)
    r['customParts'] = [text(x) for x in many(r.get('customParts'))]
    r['images'] = [{**(x if isinstance(x, dict) else {}), 'file': data_url(find(x['file'] if isinstance(x, dict) else x))} for x in many(r.get('images'))]
    r['sounds'] = {k: data_url(find(v)) for k, v in (r.get('sounds') or {}).items()}
    programs = {}
    for ref, p in (r.get('programs') or {}).items():
        p = {'files': many(p)} if isinstance(p, (str, list)) else dict(p)
        if 'files' in p:
            p['files'] = [text(x) for x in many(p['files'])]
        for k in ('blocks', 'schematic', 'ladder'):
            if isinstance(p.get(k), str):
                p[k] = json.loads(find(p[k]).read_text(encoding='utf-8-sig'))
        programs[ref] = p
    r['programs'] = programs
    return r, (base_of(find(r['base'])) if r.get('base') else None)


def safe(name):
    return re.sub(r'[\\/:*?"<>|\x00-\x1f]+', '-', name).strip(' .') or 'Circuit'


def pictures(images, stem):
    out = []
    for k, v in (images or {}).items():
        f = stem.with_name(stem.name + ('' if k == 'board' else f' - {safe(k)}') + '.png')
        f.write_bytes(base64.b64decode(v.split(',', 1)[1]))
        out.append(f)
    return out


def main():
    for s in (sys.stdout, sys.stderr):
        s.reconfigure(encoding='utf-8')
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('recipe', nargs='?')
    a.add_argument('-o', '--out', help='the file to write (or, with --read, the folder)')
    a.add_argument('--read', metavar='FILE')
    a.add_argument('--part', metavar='FILE', nargs='+')
    a.add_argument('--refs', action='store_true')
    a.add_argument('--wait', type=int, default=240, help='seconds to give it (default 240)')
    o = a.parse_args()

    if o.refs:
        r = in_app({'mode': 'refs'}, o.wait)
        if 'refs' not in r:
            print('\n'.join(r.get('errors', []))); sys.exit(2)
        (SKILL / 'references').mkdir(exist_ok=True)
        for name, body in r['refs'].items():
            head = (HERE / 'heads' / name).read_text(encoding='utf-8')
            (SKILL / 'references' / name).write_text(head.rstrip() + '\n\n' + body.strip() + '\n', encoding='utf-8', newline='\n')
            print('wrote references/' + name)
        return
    if o.part:
        f, *others = [Path(p) for p in o.part]
        text = f.read_text(encoding='utf-8-sig')
        r = in_app({'mode': 'part', 'text': text, 'with': [p.read_text(encoding='utf-8-sig') for p in others]}, o.wait)
        for p in pictures(r.get('images'), f.with_suffix('')):
            print('picture:', p)
        for e in r.get('errors', []):
            print('ERROR:', e)
        for w in r.get('warnings', []):
            print('warning:', w)
        t = (r.get('part') or {}).get('tests') or {'lines': [], 'failed': 0, 'passed': 0}
        for q in t['lines']:
            why = q.get('error') or '; '.join(f"expected {g['text']}, got {g['got']}" for g in q['got'] if not g['ok'])
            print(f"{'ok  ' if q['ok'] else 'FAIL'} line {q['n']}: {q['text']}" + (f'   <- {why}' if why else ''))
        if r.get('part'):
            print(f"{r['part']['name']}: pins {', '.join(r['part']['pins'])}; {t['passed']} tests pass, {t['failed']} fail" + ('' if t['lines'] else ' (it has none: write some)'))
            if others and r['part']['text'] != text and not r.get('errors'):
                f.write_text(r['part']['text'], encoding='utf-8', newline='\n')
                print(f'put the parts it is made of into {f}')
        sys.exit(1 if r.get('errors') or t['failed'] else 0)
    if o.read:
        f = Path(o.read)
        r = in_app({'mode': 'read', 'base': base_of(f)}, o.wait)
        folder = Path(o.out) if o.out else f.parent
        folder.mkdir(parents=True, exist_ok=True)
        if 'recipe' in r:
            j = folder / (f.stem + '.recipe.json')
            j.write_text(json.dumps({'title': r['title'], **r['recipe']}, ensure_ascii=False, indent=1), encoding='utf-8')
            print('recipe:', j)
        for p in pictures(r.get('images'), folder / f.stem):
            print('picture:', p)
        for w in r.get('warnings', []):
            print('warning:', w)
        for e in r.get('errors', []):
            print('ERROR:', e)
        sys.exit(1 if r.get('errors') else 0)
    if not o.recipe:
        a.error('a recipe, --read, --part or --refs')

    src = Path(o.recipe).resolve()
    try:
        recipe, base = load(json.loads(src.read_text(encoding='utf-8-sig')), src.parent)
    except json.JSONDecodeError as e:
        print(f'The recipe is not JSON: {e}'); sys.exit(2)
    r = in_app({'mode': 'make', 'recipe': recipe, 'base': base}, o.wait)
    errors, warnings = r.get('errors') or [], r.get('warnings') or []
    out = Path(o.out) if o.out else src.parent / (safe(r.get('title') or src.stem) + '.crctlb')
    if out.suffix.lower() != '.crctlb':
        out = out.with_name(out.name + '.crctlb')
    if r.get('file') and not errors:
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(r['file'], encoding='utf-8', newline='\n')
        print(f'MADE: {out}  ({out.stat().st_size // 1024 + 1} KB; {", ".join(f"{v} {k}" for k, v in r["counts"].items())})')
    elif r.get('file'):
        print('NOT WRITTEN: fix the errors below and run it again.')
    out.parent.mkdir(parents=True, exist_ok=True)
    for p in pictures(r.get('images'), out.with_suffix('')):
        print(f'picture: {p}')
    for e in errors:
        print('ERROR:', e)
    for w in warnings:
        print('warning:', w)
    for ref, p in (r.get('programs') or {}).items():
        if p:
            print(f'--- {ref}: ' + (f'{p["ladderLines"]} ladder lines, {p["blocks"]} blocks, {p["states"]} states' if 'ladderLines' in p else 'compiled' if p.get('compiled') else 'not compiled') + (f'\n{p["log"]}' if p.get('log') else ''))
            for k in ('sketch', 'verilog'):
                if p.get(k):
                    print(f'its {k} (made by the app):\n{p[k]}')
    t = r.get('trial')
    if t:
        print(f'--- simulated {t["simulated"]} s')
        for title, d in (('nets', t.get('nets')), ('parts', t.get('parts')), ('serial', t.get('serial')), ('lcd', t.get('lcd'))):
            for k, v in (d or {}).items():
                print(f'{title[:-1] if title.endswith("s") else title} {k}: {v}')
    for a in r.get('analysed') or []:
        print(f'--- {a["title"]}')
        print('\n'.join(a['lines']))
    sys.exit(1 if errors else 0)


if __name__ == '__main__':
    main()
