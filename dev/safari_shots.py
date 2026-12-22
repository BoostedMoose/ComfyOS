"""Pictures of "Spatial" on an iPhone-sized screen in WebKit (the engine of Safari) and, for comparison, in Chromium.

    <python-of-the-test-environment> dev/safari_shots.py [path-to-comfyos]

Needs Playwright with WebKit, so it runs on Windows with the Python of the fixed test environment (path: CLAUDE.md and
dev/README.md, section Testing) – never on the Pi. Shown is the demo home (tests/support/world_demo.py) with every lamp
on; sample data only, no internet. The pictures land in tests/shots/safari/ (gitignored, cleared first):

  <engine>-1-spatial.png   the view "Spatial" of the home page (satellites on the ring of the day)
  <engine>-2-widgets.png   the widget view with the widget "Spatial" of the demo
  <engine>-3-widget.png    that widget alone

Besides the pictures it prints, per engine, every satellite with its place on the screen (satellites that share a place
cover each other) and the errors of the browser console. No test: nothing is checked, the pictures are for looking at
(since 0.47, report of the operator: white areas in "Spatial" on the iPhone, the AI assistant missing there).
"""
from __future__ import annotations

import shutil
import sys
import threading
import time
from pathlib import Path

ROOT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent
sys.argv = [sys.argv[0], str(ROOT)]                     # the test world reads the root from the first argument
sys.path.insert(0, str(ROOT / "tests"))                 # shared scaffolding of the tests (support)

from support import ui  # noqa: E402
from support.world_demo import auth, httpx, main  # noqa: E402

import uvicorn  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

PORT = 8773
BASE = f"http://127.0.0.1:{PORT}"
OUT = ui.SHOTS / "safari"
IPHONE = {"width": 402, "height": 874}                  # iPhone 16 Pro in CSS pixels, three device pixels each
SATS_JS = """() => Array.prototype.map.call(document.querySelectorAll('.sp-sat'), b => {
  const r = b.getBoundingClientRect()
  return [b.getAttribute('aria-label') || '', Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]
})"""


def lamps_on(api: httpx.Client) -> None:
    """Switch every lamp of the demo on, so that every kind of light is in the picture (the demo session only)."""
    for device in api.get("/api/devices").json():
        if device.get("kind") == "light" and device.get("id"):
            api.post(f"/api/devices/{device['id']}/command", json={"state": {"on": True}})


def pictures(engine, name: str, token: str) -> None:
    """Photograph the view "Spatial" and the widget view with one engine; print the satellites and console errors."""
    browser = engine.launch()
    errors: list[str] = []
    for view, file in (("spatial", "1-spatial"), ("widgets", "2-widgets")):
        ctx = browser.new_context(viewport=IPHONE, device_scale_factor=3, is_mobile=True, has_touch=True)
        ctx.add_init_script(f"localStorage.setItem('ho.homeView', '{view}'); localStorage.setItem('ho.fpEffects', '1')")
        ctx.add_cookies([{"name": auth.COOKIE, "value": token, "url": BASE}])
        page = ctx.new_page()
        page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(BASE + "/#home")
        page.wait_for_selector(".sp-canvas", timeout=30000)
        if view == "spatial":
            page.wait_for_selector(".sp-sat", timeout=15000)
        page.wait_for_timeout(6000)                     # the light has eased in, the satellites have moved on a little
        page.evaluate("() => document.querySelectorAll('.toast').forEach(t => t.remove())")
        page.screenshot(path=str(OUT / f"{name}-{file}.png"))
        if view == "spatial":
            print(f"{name}: satellites (label, x, y) on a screen of {IPHONE['width']} x {IPHONE['height']}:")
            for label, x, y in page.evaluate(SATS_JS):
                print(f"    {x:4d} {y:4d}  {label}")
        else:
            tile = page.locator(".sp-canvas").first
            tile.scroll_into_view_if_needed()
            page.wait_for_timeout(1500)
            tile.screenshot(path=str(OUT / f"{name}-3-widget.png"))
        ctx.close()
    browser.close()
    print(f"{name}: {len(errors)} console errors" + "".join(f"\n    {text[:200]}" for text in errors[:10]))


shutil.rmtree(OUT, ignore_errors=True)
OUT.mkdir(parents=True)
server = uvicorn.Server(uvicorn.Config(main.app, host="127.0.0.1", port=PORT, log_level="warning"))
threading.Thread(target=server.run, daemon=True).start()
while not server.started:
    time.sleep(0.1)
demo_token = auth.create_session("safari-demo")
demo_api = httpx.Client(base_url=BASE, cookies={auth.COOKIE: demo_token}, timeout=15)
started = demo_api.post("/api/demo/start")
assert started.status_code == 200 and started.json().get("active"), started.text
lamps_on(demo_api)

with sync_playwright() as p:
    for engine, name in ((p.webkit, "safari"), (p.chromium, "chrome")):
        pictures(engine, name, demo_token)
print(f"Pictures in {OUT}")
