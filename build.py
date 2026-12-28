"""Bundle Circuit Lab for shipping (as Whiteboard's build.py does).

Run:  python build.py

Produces:
  dist/Circuit Lab.html     One self-contained file. No server or internet needed; open it by
                            double-clicking (or with Circuit Lab.bat for an app-style window).
  dist/web/                 The same app as a small website: upload this folder's contents to any
                            https host. Browsers then offer "Install", and it works offline after
                            the first visit.
  circuit-lab-part.zip      The Claude skill that makes parts from datasheets
                            (.claude/skills/circuit-lab-part), ready to add on claude.ai.
  circuit-lab-file.zip      The Claude skill that makes whole circuit files, with the app in it
                            (.claude/skills/circuit-lab-file).
"""
import base64
import re
import shutil
import zipfile
from pathlib import Path

root = Path(__file__).parent
dist = root / "dist"
html = (root / "index.html").read_text(encoding="utf-8")


def inline_css(m):
    return "<style>\n" + (root / m.group(1)).read_text(encoding="utf-8") + "\n</style>"


# The scripts are deferred in index.html (they run after the page is read): inlined, they go to the
# end of the body, in the same order, so they still find the whole page there.
scripts = []


def take_js(m):
    code = (root / m.group(1)).read_text(encoding="utf-8")
    scripts.append("<script>\n" + code.replace("</script", "<\\/script") + "\n</script>")
    return ""


html, n_css = re.subn(r'<link rel="stylesheet" href="([^"]+)">', inline_css, html)
html, n_js = re.subn(r'<script defer src="([^"]+)"></script>\n?', take_js, html)
html = html.replace("</body>", "\n".join(scripts) + "\n</body>")

# --- Website (installable, offline-capable) ---
web = dist / "web"
if web.exists():
    shutil.rmtree(web)
(web / "icons").mkdir(parents=True)
(web / "index.html").write_text(html, encoding="utf-8", newline="\n")
for name in ("manifest.webmanifest", "sw.js", ".nojekyll"):
    shutil.copy(root / name, web / name)
for icon in (root / "icons").iterdir():
    shutil.copy(icon, web / "icons" / icon.name)
# The notices for third-party code travel with the built app.
shutil.copy(root / "THIRD-PARTY-NOTICES.md", web / "THIRD-PARTY-NOTICES.md")
shutil.copy(root / "THIRD-PARTY-NOTICES.md", dist / "THIRD-PARTY-NOTICES.md")
# pdf.js is loaded only when a PDF is opened, and the Arduino and Verilog compilers when they are first needed, from js/vendor/
# next to the page (too big to inline).
shutil.copytree(root / "js" / "vendor", web / "js" / "vendor")
# The examples' music is fetched when one of them is opened.
shutil.copytree(root / "js" / "media", web / "js" / "media")

# --- Single file (opened from disk: no manifest or separate icon files there) ---
icon_uri = "data:image/svg+xml;base64," + base64.b64encode((root / "icons" / "icon.svg").read_bytes()).decode()
single = re.sub(r'<link rel="manifest"[^>]*>\n?', "", html)
single = re.sub(r'<link rel="apple-touch-icon"[^>]*>\n?', "", single)
single = single.replace('href="icons/icon.svg"', f'href="{icon_uri}"')
out = dist / "Circuit Lab.html"
out.write_text(single, encoding="utf-8", newline="\n")
(dist / "Circuit Lab.bat").write_text(
    "@echo off\r\n"
    "rem Opens Circuit Lab.html (in this same folder) in its own app window, without browser tabs or address bar.\r\n"
    "rem Uses Edge, which every Windows PC has; falls back to Chrome.\r\n"
    'set "PAGE=%~dp0Circuit Lab.html"\r\n'
    'set "URL=file:///%PAGE:\\=/%"\r\n'
    'start "" msedge --app="%URL%" || start "" chrome --app="%URL%"\r\n',
    encoding="utf-8", newline="")

# --- The skills, zipped as claude.ai takes them (a folder with its SKILL.md) ---
def zip_skill(name, more=()):
    skill = root / ".claude" / "skills" / name
    with zipfile.ZipFile(root / f"{name}.zip", "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(skill.rglob("*")):
            if f.is_file() and "__pycache__" not in f.parts:
                z.write(f, f"{name}/" + f.relative_to(skill).as_posix())
        for f, at in more:
            z.write(f, f"{name}/{at}")


zip_skill("circuit-lab-part")
# The one that makes files carries the app, which it makes them with, and the block editor (not the compilers: too big, fetched when needed).
blockly = root / "js" / "vendor" / "blockly"
zip_skill("circuit-lab-file", [(web / "index.html", "engine/index.html"), (root / "THIRD-PARTY-NOTICES.md", "engine/THIRD-PARTY-NOTICES.md"), *(
    (f, "engine/js/vendor/blockly/" + f.relative_to(blockly).as_posix()) for f in sorted(blockly.rglob("*")) if f.is_file() and (f.parent.name != "msg" or f.name == "en.js"))])

print(f"{n_css} stylesheets and {n_js} scripts inlined")
print(f"Single file: {out} ({out.stat().st_size // 1024} KB)")
print(f"Website:     {web}  ({', '.join(sorted(p.name for p in web.iterdir()))})")
for name in ("circuit-lab-part", "circuit-lab-file"):
    print(f"Skill:       {root / name}.zip ({(root / f'{name}.zip').stat().st_size // 1024} KB)")
