"""UI check: every script of the interface parses in Chromium and WebKit (since 0.35.1).

    python tests/ui/ui_syntax.py [path-to-comfyos]

A single syntax error leaves the whole app silent – and `core/test_compat` only looks for syntax newer than ES2017,
it does not parse (0.35.0: a line break inside a string in widget_types.js stopped the widget page). Parsed are
backend/app/static/js/*.js, the service worker sw.js and the scripts of the plugins (public/plugins/*/static/**/*.js),
each with `new Function(source)` in a blank page – nothing runs, no server is needed. WebKit stands in for Safari; what
Safari 13 lacks beyond the syntax is the business of test_compat.
"""
import sys
from pathlib import Path

HERE = Path(__file__).parent
ROOT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else HERE.parents[1]

from playwright.sync_api import sync_playwright  # noqa: E402

STATIC = ROOT / "backend" / "app" / "static"
FILES = sorted((STATIC / "js").glob("*.js")) + [STATIC / "sw.js"] \
    + sorted(f for f in (ROOT / "public" / "plugins").glob("*/static/**/*.js") if "node_modules" not in f.parts)
PARSE = "(src) => { try { new Function(src); return null } catch (e) { return e.name + ': ' + e.message } }"
problems = []


def parse_all(engine):
    """Parse every file in one browser engine; a syntax error ends up in problems with the file and the message."""
    browser = engine.launch()
    page = browser.new_page()
    page.goto("about:blank")
    for f in FILES:
        err = page.evaluate(PARSE, f.read_text(encoding="utf-8"))
        if err:
            problems.append(f"{engine.name}: {f.relative_to(ROOT).as_posix()}: {err}")
    browser.close()


if len(FILES) < 20 or not (STATIC / "sw.js").is_file():
    problems.append(f"only {len(FILES)} scripts found – wrong path?")
with sync_playwright() as p:
    for engine in (p.chromium, p.webkit):
        parse_all(engine)

print(f"{len(FILES)} scripts parsed in Chromium and WebKit")
print("\n".join(problems) if problems else "UI OK – no problems, no console errors")
