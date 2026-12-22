"""UI test of the floor plan camera (since 0.20): pan, zoom and reset smoothly – in the view and in full screen.

    1  view (home page, without full screen): + zooms in, Ctrl+mouse wheel zooms around the pointer, the mouse wheel alone
       scrolls the page, dragging pans, "Ansicht zurücksetzen" restores the overall view
    2  panning does not repaint: during the gesture the viewBox stays, the image moves along by a transform
       (since 0.30.3: afterwards neither the plan nor the effect canvas keeps one)
    3  tapping in the zoomed plan still opens the device; dragging opens nothing
    4  full screen: the mouse wheel zooms around the pointer, dragging pans, "Ganzen Grundriss zeigen" resets
    5  two fingers zoom in the view (touch); one finger on the plan that is not zoomed does not change it
    6  when idle the floor plan is not rebuilt although fresh data keeps arriving
    7  toolbar on the phone: one line, can be pushed sideways – the tile does not get higher
    8  editor (since 0.45): a group drawn as a plan symbol has frame and handles like a device; its size, rotation and
       stretch survive load, edit, save, reload and a turned plan; an aquarium lies above its sideboard and shines
    9  effect lab of the editor (since 0.45): nothing of it under Basic and Pro; under the owner licence a preset, a slider
       and the time lapse change the picture, nothing is sent or saved, and closing or leaving brings the plan back
   10  names of the devices (since 0.45): none crosses another; pointing and selecting bring a hidden one

    python tests/ui/ui_camera.py [path-to-comfyos]

Runs in Chromium (two-finger gestures go through the DevTools protocol there) on the desktop and as a touch device.
"""
import sys
import time
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent))        # tests/ – shared scaffolding (support)
from support import ui  # noqa: E402
from support import world_demo as demo  # noqa: E402
from support.world_demo import MockHB, auth, httpx, install_homebase, main  # noqa: E402
from app import entitlements  # noqa: E402  (after the test world, which sets the paths)
from playwright.sync_api import sync_playwright  # noqa: E402

server, PORT = ui.serve(main.app)
install_homebase(MockHB("https://qivicon", "", "x"))
token = auth.create_session("ui")
BASE = f"http://127.0.0.1:{PORT}"
api = httpx.Client(base_url=BASE, cookies={auth.COOKIE: token}, timeout=15)
demo.steady(api)
problems = []

BOX = "sel => (document.querySelector(sel).getAttribute('viewBox') || '').split(' ').map(Number)"
# count changes to the viewBox and rebuilds of the SVG
WATCH = """sel => {
  const svg = document.querySelector(sel)
  window.__cam = { boxes: 0, builds: 0 }
  new MutationObserver(list => list.forEach(m => {
    if (m.type === 'attributes') window.__cam.boxes++
    else window.__cam.builds++
  })).observe(svg, { attributes: true, attributeFilter: ['viewBox'], childList: true })
}"""
COUNTS = "() => Object.assign({}, window.__cam)"


def check(ok, text):
    """Check: on failure into the list of problems."""
    if not ok:
        problems.append(text)


def open_page(browser, **ctx_args):
    """Open the home page in a new context; console errors are collected."""
    ctx = browser.new_context(**ctx_args)
    ui.detail_view(ctx)
    ctx.add_cookies([{"name": auth.COOKIE, "value": token, "url": BASE}])
    page = ctx.new_page()
    errs = []
    page.on("console", lambda m: errs.append(m.text) if m.type == "error" and "/api/scenes/image/" not in (m.location or {}).get("url", "") else None)
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto(BASE + "/")
    page.wait_for_selector("#fpHost .fp-svg")
    page.wait_for_timeout(1200)
    return ctx, page, errs


def drag(page, box, dx, dy, steps=24):
    """Drag with the mouse held; returns the measurements from the middle of the gesture."""
    x, y = box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.5
    page.mouse.move(x, y)
    page.mouse.down()
    mid = None
    for i in range(1, steps + 1):
        page.mouse.move(x + dx * i / steps, y + dy * i / steps)
        page.wait_for_timeout(10)
        if i == steps // 2:
            mid = page.evaluate("""() => ({ moving: !!document.querySelector('.fp-wrap.fp-moving'),
              transform: getComputedStyle(document.querySelector('.fp-wrap.fp-moving .fp-svg') || document.body).transform })""")
    page.mouse.up()
    page.wait_for_timeout(350)
    return mid


def desktop(p):
    """Sections 1 to 4 and 6 with the mouse."""
    browser = p.chromium.launch()
    ctx, page, errs = open_page(browser, viewport={"width": 1366, "height": 900})
    plan = "#fpHost .fp-svg"
    page.locator(plan).scroll_into_view_if_needed()
    home = page.evaluate(BOX, plan)

    # (first let the colours arrive that the lamps of the bridge report a moment after loading)
    page.wait_for_timeout(2500)
    # 6) idle: three seconds with fresh data (a lamp does not switch) – no rebuild, no new viewBox
    page.evaluate(WATCH, plan)
    page.wait_for_timeout(3200)
    idle = page.evaluate(COUNTS)
    check(idle["builds"] == 0 and idle["boxes"] == 0, f"6 the floor plan rebuilds itself when idle: {idle}")

    # 1) zoom in, pan, reset
    check(page.locator('[data-act="fpFit"]').is_visible(), "1 the button 'Ansicht zurücksetzen' is missing above the floor plan")
    for _ in range(3):
        page.click('[data-act="fpZoomIn"]')
        page.wait_for_timeout(120)
    zoomed = page.evaluate(BOX, plan)
    check(zoomed[2] < home[2] * 0.65, f"1 + does not zoom in: {home} -> {zoomed}")
    page.evaluate(WATCH, plan)
    mid = drag(page, page.locator(plan).bounding_box(), -160, -90)
    moved, counts = page.evaluate(BOX, plan), page.evaluate(COUNTS)
    check(moved[0] > zoomed[0] + 0.5 and moved[1] > zoomed[1] + 0.2 and abs(moved[2] - zoomed[2]) < 0.01,
          f"1 dragging does not pan the section: {zoomed} -> {moved}")
    # 2) during the gesture: transform instead of viewBox; at the end at most two writes, no rebuild
    check(mid and mid["moving"] and mid["transform"] not in ("none", ""), f"2 no transform while dragging: {mid}")
    check(counts["boxes"] <= 2 and counts["builds"] == 0, f"2 panning repaints: {counts}")
    check(page.locator(".fp-wrap.fp-moving").count() == 0 and page.evaluate("s => document.querySelector(s).style.transform", plan) == "",
          "2 the transform stays after the gesture")
    # since 0.30.3 the effect canvas is held on the plan by a transform between two of its frames (weather_fx.js
    # `track`) – at rest it must not carry one either, or the effects would lie beside the plan
    check(page.evaluate("() => { const c = document.querySelector('#fpHost canvas.fp-fx'); return c ? c.style.transform : '' }") == "",
          "2 the effect canvas keeps a transform after the gesture")

    # 3) tapping in the zoomed plan opens the device; dragging has opened nothing
    check(page.locator(".sheet-bg").count() == 0, "3 dragging opened a dialog")
    page.click('[data-act="fpFit"]')
    page.wait_for_timeout(250)
    back = page.evaluate(BOX, plan)
    check(all(abs(a - b) < 0.01 for a, b in zip(back, home)), f"1 'Ansicht zurücksetzen' does not restore the overall view: {home} / {back}")
    # 1) the mouse wheel alone scrolls the page and leaves the plan alone; with Ctrl it zooms around the pointer
    spot = page.locator(plan).bounding_box()
    page.mouse.move(spot["x"] + spot["width"] * 0.5, spot["y"] + spot["height"] * 0.5)
    y0 = page.evaluate("() => scrollY")
    page.mouse.wheel(0, 120)
    page.wait_for_timeout(300)
    check(page.evaluate("() => scrollY") > y0 and all(abs(a - b) < 0.01 for a, b in zip(page.evaluate(BOX, plan), home)),
          "1 the mouse wheel alone no longer scrolls the page or changes the plan")
    page.mouse.wheel(0, -120)
    page.wait_for_timeout(300)
    spot = page.locator(plan).bounding_box()
    page.mouse.move(spot["x"] + spot["width"] * 0.5, spot["y"] + spot["height"] * 0.5)
    page.keyboard.down("Control")
    page.mouse.wheel(0, -60)
    page.wait_for_timeout(50)
    page.mouse.wheel(0, -60)
    page.keyboard.up("Control")
    page.wait_for_timeout(450)
    ctrl = page.evaluate(BOX, plan)
    check(ctrl[2] < home[2] * 0.85, f"1 Ctrl+mouse wheel does not zoom in the view: {home} -> {ctrl}")
    page.click('[data-act="fpFit"]')
    page.wait_for_timeout(250)
    page.click('[data-act="fpZoomIn"]')
    page.wait_for_timeout(250)
    dev = page.locator('#fpHost .fp-dev[data-kind="dev"]:not(.docked)').first
    dev.click()
    try:
        page.wait_for_selector(".sheet-bg .sheet", timeout=3000)
    except Exception:
        problems.append("3 tapping a device in the zoomed plan opens nothing")
    if page.locator(".sheet-bg").count():
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        if page.locator(".sheet-bg").count():
            page.mouse.click(5, 5)
            page.wait_for_timeout(300)

    # 4) Vollbild
    page.evaluate("() => { location.hash = '#plan' }")
    page.wait_for_selector(".pv .fp-svg")
    page.wait_for_timeout(1000)
    full = ".pv .fp-svg"
    box = page.locator(".pv .fp-wrap").bounding_box()
    start = page.evaluate(BOX, full)
    page.mouse.move(box["x"] + box["width"] * 0.3, box["y"] + box["height"] * 0.4)
    page.mouse.wheel(0, -400)
    page.wait_for_timeout(500)
    wheeled = page.evaluate(BOX, full)
    check(wheeled[2] < start[2] * 0.75, f"4 the mouse wheel does not zoom: {start} -> {wheeled}")
    # the point under the pointer stays (30 % / 40 % of the surface)
    under = lambda b: (b[0] + b[2] * 0.3, b[1] + b[3] * 0.4)   # noqa: E731
    check(abs(under(start)[0] - under(wheeled)[0]) < 0.15 and abs(under(start)[1] - under(wheeled)[1]) < 0.15,
          f"4 zooming with the mouse wheel does not keep the point under the pointer: {under(start)} / {under(wheeled)}")
    page.evaluate(WATCH, full)
    mid = drag(page, box, 220, 120, steps=30)
    panned, counts = page.evaluate(BOX, full), page.evaluate(COUNTS)
    check(panned[0] < wheeled[0] - 0.5 and abs(panned[2] - wheeled[2]) < 0.01, f"4 dragging does not pan in full screen: {wheeled} -> {panned}")
    check(mid and mid["moving"] and counts["boxes"] <= 2 and counts["builds"] == 0, f"4 panning in full screen repaints: {mid} {counts}")
    page.click('[data-act="pvFit"]')
    page.wait_for_timeout(300)
    fitted = page.evaluate(BOX, full)
    check(all(abs(a - b) < 0.05 for a, b in zip(fitted, start)), f"4 'Ganzen Grundriss zeigen' does not reset: {start} / {fitted}")
    problems.extend(f"desktop Konsole: {e}" for e in errs)
    print(f"desktop: view {home[2]:.1f} -> {zoomed[2]:.1f} units wide, full screen {start[2]:.1f} -> {wheeled[2]:.1f};"
          f"writes while dragging: {counts['boxes']}, console errors: {len(errs)}")
    browser.close()


def touch(p):
    """Sections 5 and 7 as a touch device (phone size)."""
    browser = p.chromium.launch()
    ctx, page, errs = open_page(browser, viewport={"width": 390, "height": 760}, device_scale_factor=2, has_touch=True, is_mobile=True)
    plan = "#fpHost .fp-svg"
    # 7) toolbar: one line, and what does not fit can be reached sideways
    tools = page.evaluate("""() => { const t = document.querySelector('.card-head .fp-tools'), last = t.lastElementChild
      const before = last.getBoundingClientRect().right > t.getBoundingClientRect().right + 1
      t.scrollLeft = t.scrollWidth
      const after = last.getBoundingClientRect().right <= t.getBoundingClientRect().right + 1
      t.scrollLeft = 0
      const tops = new Set([...t.children].filter(c => c.offsetParent).map(c => Math.round(c.getBoundingClientRect().top)))
      return { height: Math.round(t.getBoundingClientRect().height), rows: tops.size, wider: t.scrollWidth > t.clientWidth, before, after,
               count: [...t.children].filter(c => c.offsetParent).length } }""")
    check(tools["rows"] == 1 and tools["height"] <= 40, f"7 the toolbar wraps: {tools}")
    check(not tools["wider"] or tools["after"], f"7 tools at the end of the bar cannot be reached: {tools}")
    page.locator(plan).scroll_into_view_if_needed()
    page.wait_for_timeout(300)
    box = page.locator(plan).bounding_box()
    cx, cy = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    home = page.evaluate(BOX, plan)
    cdp = ctx.new_cdp_session(page)

    def fingers(kind, points):
        cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [{"x": x, "y": y, "id": i} for i, (x, y) in enumerate(points)]})

    # 5) one finger, short horizontal movement on the plan that is not zoomed: the plan stays as it is
    fingers("touchStart", [(cx, cy)])
    for i in range(1, 6):
        fingers("touchMove", [(cx + i * 6, cy)])
        page.wait_for_timeout(16)
    fingers("touchEnd", [])
    page.wait_for_timeout(300)
    still = page.evaluate(BOX, plan)
    check(all(abs(a - b) < 0.01 for a, b in zip(still, home)), f"5 one finger changes the plan that is not zoomed: {home} -> {still}")
    check(page.locator(".sheet-bg").count() == 0, "5 swiping over the plan opens a dialog")
    # spreading two fingers: zooms in, and the page does not scroll meanwhile
    scroll_before = page.evaluate("() => scrollY")
    fingers("touchStart", [(cx - 30, cy), (cx + 30, cy)])
    for i in range(1, 13):
        fingers("touchMove", [(cx - 30 - i * 6, cy - i), (cx + 30 + i * 6, cy + i)])
        page.wait_for_timeout(16)
    during = page.evaluate("() => !!document.querySelector('.fp-wrap.fp-moving')")
    fingers("touchEnd", [])
    page.wait_for_timeout(400)
    pinched = page.evaluate(BOX, plan)
    check(pinched[2] < home[2] * 0.7, f"5 two fingers do not zoom: {home} -> {pinched} (gesture recognised: {during})")
    check(abs(page.evaluate("() => scrollY") - scroll_before) < 4, "5 the page scrolls during the two-finger gesture")
    check(page.locator(".fp-wrap.fp-moving").count() == 0, "5 the plan stays in motion after the two-finger gesture")
    # now one finger pans the zoomed plan
    fingers("touchStart", [(cx, cy)])
    for i in range(1, 11):
        fingers("touchMove", [(cx - i * 8, cy - i * 3)])
        page.wait_for_timeout(16)
    fingers("touchEnd", [])
    page.wait_for_timeout(400)
    panned = page.evaluate(BOX, plan)
    check(panned[0] > pinched[0] + 0.3, f"5 one finger does not pan the zoomed plan: {pinched} -> {panned}")
    page.evaluate("() => document.querySelector('[data-act=fpFit]').click()")
    page.wait_for_timeout(300)
    check(all(abs(a - b) < 0.01 for a, b in zip(page.evaluate(BOX, plan), home)), "5 resetting after the two-finger gesture does not restore the overall view")
    problems.extend(f"touch Konsole: {e}" for e in errs)
    print(f"touch: bar with {tools['count']} tools in {tools['rows']} line, can be pushed: {tools['wider']};"
          f"two fingers {home[2]:.1f} -> {pinched[2]:.1f} units wide, console errors: {len(errs)}")
    browser.close()


def group_symbol(p):
    """Section 8: a group with a plan symbol in the editor, from the stored plan and back."""
    stored = api.get("/api/floorplan").json()
    shape = {"icon": "spot-3", "size": 0.9, "stretch": 1.6}
    group = lambda: {k: v for k, v in api.get("/api/floorplan").json()["groups"][0].items() if k in ("icon", "size", "rot", "stretch")}  # noqa: E731
    res = api.put("/api/floorplan", json={**stored, "groups": [{**stored["groups"][0], **shape}],
        # an aquarium listed before the sideboard it stands on; its plug is on
        "loads": [{"id": "tank", "x": 9, "y": 4, "kind": "appliance", "furniture": "aquarium", "device_id": "dect:plug:pw"},
                  {"id": "board", "x": 9, "y": 4, "kind": "appliance", "furniture": "sideboard", "size": 2}]})
    check(res.status_code == 200 and group() == shape, f"8 the group symbol is not stored: {res.status_code} {group()}")
    browser = p.chromium.launch()
    ctx, page, errs = open_page(browser, viewport={"width": 1366, "height": 900})
    spun = page.evaluate("""() => fetch('/api/floorplan').then(r => r.json()).then(plan => {
      const one = HO.floorplan.turnPlan(plan, 1), back = HO.floorplan.turnPlan(one, -1)
      return { rot: one.groups[0].rot, size: one.groups[0].size, back: back.groups[0].rot || 0, stretch: back.groups[0].stretch } })""")
    check(spun == {"rot": 90, "size": 0.9, "back": 0, "stretch": 1.6}, f"8 a turned plan loses the group symbol: {spun}")
    heights = page.evaluate("""() => fetch('/api/floorplan').then(r => r.json()).then(plan => {
      const id = Object.keys(plan.devices)[0]
      plan.groups[0].height = plan.devices[id].height = 0
      plan.loads = [{ id: 'lh', x: 3, y: 3, kind: 'lamp', height: 0 }]
      const back = JSON.parse(JSON.stringify(HO.floorplan.turnPlan(HO.floorplan.turnPlan(plan, 1), -1)))
      return [back.groups[0].height, back.devices[id].height, back.loads[0].height] })""")
    check(heights == [0, 0, 0], f"8 the height above the floor is lost: {heights}")
    # keys this version does not know, also names every object has: drawn as a bubble, and nothing of them gets lost
    odd = page.evaluate("""() => fetch('/api/floorplan').then(r => r.json()).then(plan => {
      Object.assign(plan.groups[0], { icon: 'constructor', size: 1.4, stretch: 2 })
      plan.loads = [{ id: 'lh', x: 3, y: 3, kind: 'appliance', furniture: 'toString' }]
      const box = document.body.appendChild(document.createElement('div')), fp = HO.floorplan.mount(box, { plan, devices: HO.state.overview.devices })
      const back = HO.floorplan.turnPlan(plan, 0), out = [!!box.querySelector('.fp-load:not(.symbol)'), back.groups[0].size, back.groups[0].stretch]
      fp.destroy(); box.remove(); return out })""")
    check(odd == [True, 1.4, 2], f"8 a plan with unknown symbols: {odd}")
    # what is portable lies above its furniture and is tapped first; a tank shines without being a lamp
    tank = page.evaluate("""() => { const g = document.querySelector('#fpHost .fp-load[data-id="tank"]'), r = g.querySelector('.fp-sym').getBoundingClientRect()
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      return { top: ((hit && hit.closest('[data-id]')) || { dataset: {} }).dataset.id, lit: !!g.querySelector('.fp-bulbs .halo'), lamp: !!g.querySelector('.lamp'), dot: !!g.querySelector('.fp-dot') } }""")
    check(tank == {"top": "tank", "lit": True, "lamp": False, "dot": True}, f"8 the aquarium on the sideboard: {tank}")
    page.goto(BASE + "/#settings?tab=plan")
    page.wait_for_selector("#planEditor .fp-svg .fp-group")
    page.evaluate("() => document.querySelector('#planEditor .fp-svg').scrollIntoView({ block: 'center' })")
    page.wait_for_timeout(500)
    shift = page.evaluate("""() => { const at = s => document.querySelector('#planEditor .fp-wrap ' + s).getScreenCTM(), a = at('.fp-svg'), b = at('.fp-base')
      return Math.max(Math.abs(a.e - b.e), Math.abs(a.f - b.f)) }""")
    check(shift < 0.1, f"8 floor and walls of the editor do not lie on each other: {shift} px")
    page.locator("#planEditor .fp-group").first.click(force=True)
    page.wait_for_selector("#planEditor .fp-mhandle.rot")
    # the corner outwards: larger; the knob to the right: turned by 90 degrees
    centre = page.evaluate("""() => { const g = document.querySelector('#planEditor .fp-group').getScreenCTM(); return [g.e, g.f] }""")
    for sel, to in ((".fp-mhandle.corner", None), (".fp-mhandle.rot", (centre[0] + 90, centre[1]))):
        box = page.locator("#planEditor " + sel).first.bounding_box()
        x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        tx, ty = to or (centre[0] + (x - centre[0]) * 1.5, centre[1] + (y - centre[1]) * 1.5)
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move((x + tx) / 2, (y + ty) / 2, steps=4)
        page.mouse.move(tx, ty, steps=4)
        page.mouse.up()
        page.wait_for_timeout(200)
    page.wait_for_timeout(1500)
    saved = group()
    check(saved.get("icon") == "spot-3" and 1.2 < saved.get("size", 0) < 1.5 and saved.get("rot") == 90 and abs(saved.get("stretch", 0) - 1.6) < 0.01,
          f"8 size, rotation or stretch of the group did not reach the server: {saved}")
    page.reload()
    page.wait_for_selector("#planEditor .fp-svg .fp-group")
    page.locator("#planEditor .fp-group").first.click(force=True)
    page.wait_for_selector("#planEditor .fp-mhandle.rot")
    check(group() == saved, f"8 the group symbol changed on reloading: {saved} -> {group()}")
    problems.extend(f"editor Konsole: {e}" for e in errs)
    api.put("/api/floorplan", json=stored)
    print(f"editor: group symbol {shape} -> {saved}, console errors: {len(errs)}")
    browser.close()


# What the plan of the editor shows: is there an effect image, how much is painted in it, and the sign of a test scene.
LOOK = """() => { const c = document.querySelector('#planEditor .fp-wrap canvas'), out = { canvas: !!c, sign: !!document.querySelector('#planEditor .fp-labsign'), sum: 0 }
  if (c && c.width) { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) out.sum += d[i] }
  return out }"""


# The names shown on a plan: how many of all, and how many pairs of them cross (measured, not estimated).
NAMES = """sel => { const all = Array.from(document.querySelectorAll(sel + ' .fp-device-name')), on = all.filter(t => !t.classList.contains('quiet')).map(t => t.getBoundingClientRect())
  let cross = 0
  on.forEach((a, i) => on.slice(i + 1).forEach(b => { if (a.left < b.right - 1 && b.left < a.right - 1 && a.top + 3 < b.bottom && b.top + 3 < a.bottom) cross++ }))
  return { all: all.length, on: on.length, cross } }"""


def names(p):
    """Section 10: names of the devices show only where there is room; zooming in, choosing and pointing bring them."""
    stored = api.get("/api/floorplan").json()
    spots = [{"id": f"n{i}", "name": f"Leuchte Nummer {i}", "x": 6 + (i % 4) * 1.1, "y": 4 + (i // 4) * 1.1, "kind": "lamp"} for i in range(12)]
    res = api.put("/api/floorplan", json={**stored, "loads": spots, "show_names": True})
    check(res.status_code == 200, f"10 the plan with many lamps is refused: {res.status_code}")
    browser = p.chromium.launch()
    ctx, page, errs = open_page(browser, viewport={"width": 1366, "height": 900})
    far = page.evaluate(NAMES, "#fpHost")
    check(0 < far["on"] < far["all"] and not far["cross"], f"10 names cross: {far}")
    page.evaluate("() => { const n = document.querySelector('#fpHost .fp-device-name.quiet').parentNode; n.id = 'quietOne' }")
    page.locator("#quietOne .hit").hover(force=True)
    check(page.evaluate("() => !document.querySelector('#quietOne .fp-device-name').classList.contains('quiet')"), "10 pointing at a device does not show its name")
    check(page.evaluate(NAMES, "#fpHost")["cross"] == 0, "10 the name pointed at crosses another")
    page.goto(BASE + "/#settings?tab=plan")
    page.wait_for_selector("#planEditor .fp-svg .fp-load")
    page.evaluate("() => { document.querySelector('#planEditor .fp-svg').scrollIntoView({ block: 'center' }) }")
    page.wait_for_timeout(400)
    key = page.evaluate("() => document.querySelector('#planEditor .fp-load .fp-device-name.quiet').parentNode.dataset.id")
    page.locator(f'#planEditor .fp-load[data-id="{key}"] .hit').click(force=True)
    page.mouse.move(2, 2)
    page.wait_for_timeout(300)
    check(page.evaluate("id => !document.querySelector(`#planEditor .fp-load.sel[data-id=${id}] .fp-device-name`).classList.contains('quiet')", key), "10 the selected object hides its name")
    problems.extend(f"names Konsole: {e}" for e in errs)
    api.put("/api/floorplan", json=stored)
    print(f"names: {far['on']} of {far['all']} have room")
    browser.close()


def differ(a, b):
    """Is clearly more or less painted in one picture (LOOK) than in the other?"""
    return abs(a["sum"] - b["sum"]) > 0.04 * max(a["sum"], b["sum"], 1)


def effect_lab(p):
    """Section 9: the effect lab of the editor – only under the owner licence, a pure preview, gone without a trace."""
    stored, before = api.get("/api/floorplan").json(), entitlements.current_plan()
    button, panel = '#planEditor [data-act="fxlab"]', "#planEditor .fp-lab"
    shots = ui.shots_dir("camera_lab")
    browser = p.chromium.launch()
    try:
        for plan in ("basic", "pro"):
            entitlements.use_plan(plan)
            ctx, page, errs = open_page(browser, viewport={"width": 1366, "height": 900})
            page.goto(BASE + "/#settings?tab=plan")
            page.wait_for_selector("#planEditor .fp-svg .fp-room")
            check(page.locator(button).count() == 0 and "Effekte testen" not in page.content(), f"9 the effect lab shows under {plan}")
            check(page.evaluate("() => !HO.fxLab && !document.querySelector('script[src*=fxlab]')"), f"9 its script is loaded under {plan}")
            ctx.close()
        entitlements.use_plan("owner")
        for name, size in (("desktop", {"width": 1366, "height": 900}), ("phone", {"width": 390, "height": 844})):
            ctx, page, errs = open_page(browser, viewport=size)
            page.goto(BASE + "/#settings?tab=plan")
            page.wait_for_selector("#planEditor .fp-svg .fp-room")
            page.wait_for_timeout(1500)
            first = page.evaluate(LOOK)
            sent = []
            page.on("request", lambda r: sent.append(f"{r.method} {r.url}") if r.method != "GET" else None)
            page.locator(button).click()
            page.wait_for_selector(panel)
            check(page.locator(button).get_attribute("aria-pressed") == "true", f"9 {name}: the button is not pressed")
            page.locator(panel + ' [data-lab="minute"]').fill("720")
            page.locator(panel + ' [data-lab-kind="clear"]').click()
            page.wait_for_function("() => { const c = document.querySelector('#planEditor .fp-wrap canvas'); return !!c && c.width > 0 }")
            page.wait_for_timeout(2500)
            clear = page.evaluate(LOOK)
            page.locator(panel + ' [data-lab-kind="rain"]').click()
            page.wait_for_timeout(2500)
            rain = page.evaluate(LOOK)
            check(rain["sign"] and differ(rain, clear), f"9 {name}: rain does not show: {clear} -> {rain}")
            check(page.locator(panel + " .chip.active").inner_text() == "Regen", f"9 {name}: the chosen weather is not marked")
            page.locator(panel + " summary").first.click()
            page.locator(panel + ' [data-lab="fog"]').fill("100")
            check(page.locator(panel + " .chip.active").count() == 0, f"9 {name}: a changed slider leaves the weather marked")
            page.locator(panel + ' [data-lab="minute"]').fill("0")
            page.wait_for_timeout(2500)
            check(differ(page.evaluate(LOOK), rain), f"9 {name}: midnight looks like noon")
            page.locator(panel + ' [data-lab-act="lapse"]').click()
            clock = page.locator(panel + ' [data-lab-val="minute"]')
            start = clock.inner_text()
            page.wait_for_timeout(1500)
            check(clock.inner_text() != start, f"9 {name}: the time lapse stands still")
            box = page.evaluate("""() => { const r = s => document.querySelector('#planEditor ' + s).getBoundingClientRect(), a = r('.fp-wrap'), b = r('.fp-lab')
              return { beside: b.left >= a.right, below: b.top >= a.bottom, wide: document.documentElement.scrollWidth - innerWidth } }""")
            check(box["beside" if name == "desktop" else "below"] and box["wide"] <= 0, f"9 {name}: the panel lies wrong: {box}")
            page.screenshot(path=str(shots / f"camera_lab_{name}.png"))
            page.locator(panel + " .btn", has_text="Zurück zum echten Wetter").click()
            check(page.evaluate("s => document.activeElement.matches(s)", button), f"9 {name}: the focus is lost on closing")
            page.wait_for_timeout(1500)
            last = page.evaluate(LOOK)
            check(page.locator(panel).count() == 0 and not last["sign"] and last["canvas"] == first["canvas"] and not differ(last, first), f"9 {name}: the test scene stays: {first} -> {last}")
            check(not sent, f"9 {name}: the lab sent something: {sent}")
            # leaving the editor with the lab open, then the licence going away under it
            page.locator(button).click()
            page.wait_for_selector(panel)
            page.evaluate("() => { location.hash = 'home' }")
            page.wait_for_selector("#planEditor", state="detached")
            check(page.locator(".fp-lab, .fp-labsign").count() == 0, f"9 {name}: the lab outlives the editor")
            denied = page.evaluate("() => { HO.ents.plan = 'pro'; return HO.fxLab.open({}) }")
            check(denied is None, f"9 {name}: the lab opens without the owner licence")
            problems.extend(f"lab {name} Konsole: {e}" for e in errs)
            ctx.close()
        check(api.get("/api/floorplan").json() == stored, "9 the effect lab changed the stored plan")
        print("effect lab: hidden under Basic and Pro, a pure preview for the owner")
    finally:
        entitlements.use_plan(before)
        browser.close()


with sync_playwright() as p:
    desktop(p)
    touch(p)
    group_symbol(p)
    effect_lab(p)
    names(p)

server.should_exit = True
time.sleep(0.2)
print("\n".join(problems) if problems else "UI OK – no problems, no console errors")
