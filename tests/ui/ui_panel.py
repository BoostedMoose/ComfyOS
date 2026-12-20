"""UI test of the view "Grundriss" of the home page (since 0.31): the floor plan as a control panel.

    1  phone, upright: the third button of the view switch opens the panel, the head of the page is gone (greeting,
       connection dot and "Aktualisieren" stand on the surface); the wide plan of the test world stands
       turned by a quarter (auto turn), the stage reaches from edge to edge, the capsule shows what matters right now;
       the wind stands in the line of the weather, tapping the weather opens its dialog (since 0.35.2)
    2  the plan stored on the server stays as drawn although the view shows it turned
    3  "Automatisch drehen" (Schaltzentrale → Ansicht) puts the plan back as drawn and turns it again
    4  a figure of the capsule opens its list; the sheet can be pulled down by its head and closes
       (since 0.33.3 also in section 6: the dialog of the wide screen shows the grip and the mouse pulls it away);
       since 0.33.4 the capsule carries the switches of the plan (heat map, effects, weather) and they switch
    5  feedback at once: a tapped control that sends a command (home/away in the dialog "Schaltzentrale") carries the
       mark `tap-busy` until it is through
    6  wide screen: the plan stands as drawn (it fits better that way) in the middle of the stage that fills the
       window below the head, the capsule below it

    7  as in map apps: click twice and drag down with the button held zooms in around that place; click twice without
       dragging shows the whole plan again
    8  (since 0.32.2, any page) the bottom navigation stands on the lower edge of the visible area: if that grows
       below the layout viewport (Safari folds its bar away and leaves fixed elements behind) the bar moves down by
       the difference; an open keyboard (visible area much smaller) does not lift it

    python tests/ui/ui_panel.py [path-to-comfyos]

Screenshots: tests/shots/panel_phone.png, panel_phone_heat.png, panel_phone_bar.png, panel_phone_sheet.png, panel_phone_hub.png, panel_wide.png, panel_wide_sheet.png.
"""
import sys
import time
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent))        # tests/ – shared scaffolding (support)
from support import ui  # noqa: E402
from support import world_demo as demo  # noqa: E402
from support.world_demo import MockHB, auth, httpx, install_homebase, main  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

server, PORT = ui.serve(main.app)
install_homebase(MockHB("https://qivicon", "", "x"))
token = auth.create_session("ui")
BASE = f"http://127.0.0.1:{PORT}"
api = httpx.Client(base_url=BASE, cookies={auth.COOKIE: token}, timeout=15)
demo.steady(api)
SHOTS = ui.shots_dir("panel_")
problems = []

TURNED = "() => document.getElementById('cp').classList.contains('turned')"
# width and height of the drawn plan in the window (the sheet of the plan, `.fp-plane`)
PLANE = "() => { const r = document.querySelector('#cpStage .fp-plane').getBoundingClientRect(); return [r.width, r.height] }"
# pull the open sheet down by its head with a finger: `dy` pixels in ten steps of 20 ms (slow enough not to be a flick)
PULL = """async dy => {
  const head = document.querySelector('.sheet-bg .sheet-head'), r = head.getBoundingClientRect()
  const fire = (type, y) => head.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', clientX: r.left + 40, clientY: y, bubbles: true }))
  fire('pointerdown', r.top + 8)
  for (let i = 1; i <= 10; i++) { await new Promise(done => setTimeout(done, 20)); fire('pointermove', r.top + 8 + dy * i / 10) }
  fire('pointerup', r.top + 8 + dy)
}"""


def check(ok, text):
    """Check: on failure into the list of problems."""
    if not ok:
        problems.append(text)


def open_panel(browser, **ctx_args):
    """Open the home page in a new context and switch to the view "Grundriss"; console errors are collected."""
    ctx = browser.new_context(**ctx_args)
    ctx.add_cookies([{"name": auth.COOKIE, "value": token, "url": BASE}])
    page = ctx.new_page()
    errs = []
    page.on("console", lambda m: errs.append(m.text) if m.type == "error" and "/api/scenes/image/" not in (m.location or {}).get("url", "") else None)
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto(BASE + "/")
    page.wait_for_selector("#viewBar [data-homeview=classic].active")   # nothing chosen: "Klassisch" in its full screen
    page.wait_for_selector("#cpStage .fp-svg")
    page.wait_for_selector("#cpFacts [data-fact]")
    page.wait_for_timeout(800)
    return ctx, page, errs


def switch_turn(page):
    """Flip "Automatisch drehen" through the dialogs "Schaltzentrale" → "Ansicht" and close them again."""
    page.click("#cpFacts .cp-glyph-more")
    page.click(".sheet [data-hub=view]")
    page.click(".sheet [data-layer=turn]")
    page.click(".sheet [data-close]")
    page.wait_for_selector(".sheet-bg", state="detached")


def phone(p):
    """Sections 1–5 on an upright phone with a finger."""
    browser = p.chromium.launch()
    ctx, page, errs = open_panel(browser, viewport={"width": 390, "height": 760}, device_scale_factor=2, has_touch=True, is_mobile=True)
    # 1
    check(page.evaluate("() => document.body.classList.contains('cp-on')"), "1 the page does not carry cp-on")
    head = page.evaluate("""() => ({ bar: document.querySelector('.topbar').offsetHeight, top: document.querySelector('.cp-stage').getBoundingClientRect().top,
      greet: document.querySelector('.cp-greet').textContent, dot: getComputedStyle(document.querySelector('.cp-live')).backgroundColor,
      ok: getComputedStyle(document.documentElement).getPropertyValue('--ok').trim(), conn: document.body.getAttribute('data-conn'),
      reload: !!document.querySelector('#viewBar [data-act=cpRefresh]') })""")
    check(head["bar"] == 0 and head["top"] <= 1, f"1 the head of the page still shows or leaves a gap: {head}")
    check(len(head["greet"]) > 5 and head["reload"] and head["conn"] in ("ok", "wait", "bad", "none"), f"1 greeting, connection dot or refresh button missing: {head}")
    views = page.evaluate("""() => ({ order: Array.prototype.map.call(document.querySelectorAll('#viewBar [data-homeview]'), b => b.dataset.homeview),
      now: document.querySelector('#viewBar [data-homeview].active').dataset.homeview, stored: localStorage.getItem('ho.homeView') })""")
    check(views == {"order": ["spatial", "classic", "widgets"], "now": "classic", "stored": None},
          f"1 not the three views, or a fresh device does not open with the full screen of \"Klassisch\": {views}")
    # since 0.40: "Vollbild verlassen" leads to the classic page, its button "Vollbild" back – and the switch remembers the form
    page.evaluate("() => document.querySelector('#viewBar [data-act=cpLeave]').click()")
    page.wait_for_selector("#fpHost .fp-svg")
    left = page.evaluate("""() => ({ on: document.body.classList.contains('cp-on'), view: localStorage.getItem('ho.homeView'),
      form: localStorage.getItem('ho.homeClassic'), edit: document.querySelectorAll('[data-act=fpEdit]').length })""")
    check(left == {"on": False, "view": "classic", "form": "classic", "edit": 0}, f"1 \"Vollbild verlassen\" does not lead to the classic page: {left}")
    page.evaluate("() => document.querySelector('[data-act=fpFull]').click()")
    page.wait_for_selector("#cpStage .fp-svg")
    page.wait_for_selector("#cpFacts [data-fact]")
    check(page.evaluate("() => localStorage.getItem('ho.homeView') + '/' + localStorage.getItem('ho.homeClassic')") == "plan/plan",
          "1 \"Vollbild\" of the classic page does not open its full screen")
    page.wait_for_timeout(600)
    line = page.evaluate("""() => { const mid = el => { const r = el.getBoundingClientRect(); return r.top + r.height / 2 }
      const q = s => document.querySelector(s), chips = document.querySelectorAll('#pvWx .pv-chip')
      return { greet: mid(q('.cp-greet')), tabs: mid(q('#viewBar .view-seg')), date: mid(q('#cpDate')), text: q('#cpDate').textContent,
        clear: q('.cp-greet').getBoundingClientRect().right < q('#viewBar .view-switch').getBoundingClientRect().left,
        chips: Array.prototype.map.call(chips, mid) } }""")
    check(abs(line["greet"] - line["tabs"]) <= 3 and line["clear"], f"1 the greeting does not stand beside the view switch at its height: {line}")
    check(len(line["text"]) > 5 and line["date"] > line["greet"] + 20 and all(abs(c - line["date"]) <= 3 for c in line["chips"]),
          f"1 date, weather and warnings do not share the line below the greeting: {line}")
    # since 0.35.2: the wind (with weather effects) stands in the same line as arrow and km/h, and tapping the weather
    # opens the dialog "Wetter" – the line stays where it is
    wind = page.evaluate("""() => { const w = document.querySelector('#cpWind:not(.hidden)'), d = document.querySelector('#cpDate')
      if (!w) return null
      const r = w.getBoundingClientRect(), b = d.getBoundingClientRect(), svg = w.querySelector('svg')
      return { off: Math.abs((r.top + r.height / 2) - (b.top + b.height / 2)), text: w.textContent, turned: !!svg && svg.style.transform.indexOf('rotate') >= 0 } }""")
    check(wind is None or (wind["off"] <= 3 and "km/h" in wind["text"] and wind["turned"]), f"1 the wind does not stand in the line of the weather: {wind}")
    if page.locator("#pvWx .pv-chip:not(.warn)").count():
        top = page.evaluate("() => Math.round(document.querySelector('#cpDate').getBoundingClientRect().top)")
        page.click("#pvWx .pv-chip:not(.warn)")
        page.wait_for_selector(".sheet-bg .sheet")
        moved = page.evaluate("() => Math.round(document.querySelector('#cpDate').getBoundingClientRect().top)") - top
        check(moved == 0 and page.locator("#pvWx .wx-facts, #pvWx .wx-hour").count() == 0, f"1 the weather opens in the line instead of the dialog (moved {moved} px)")
        page.click(".sheet-bg [data-close]")
        page.wait_for_selector(".sheet-bg", state="detached")
    check(page.evaluate(TURNED), "1 the wide plan is not turned on the upright phone")
    w, h = page.evaluate(PLANE)
    check(h > w, f"1 the turned plan is not upright: {w:.0f} x {h:.0f}")
    over = page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
    check(over <= 0, f"1 the page reaches {over} px over the right edge")
    facts = page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('#cpFacts [data-fact]'), b => b.dataset.fact)")
    # since 0.41.0 no warning figure "Probleme" – the watchers warn; "Geräte online" stands only in the Schaltzentrale
    check("lights" in facts and "issues" not in facts and "devices" not in facts and "climate" not in facts, f"1 the capsule does not show what matters: {facts}")
    clutter = page.evaluate("() => Array.prototype.filter.call(document.querySelectorAll('.cp .fp-title, .cp .fp-wind, .cp .fp-legend'), el => el.offsetWidth).length")
    check(clutter == 0, f"1 {clutter} pills of the floor plan show on the panel")
    stage = page.evaluate("() => { const r = document.querySelector('.cp-stage').getBoundingClientRect(); return [r.width, r.height, r.bottom, window.innerHeight] }")
    check(stage[0] >= 388 and stage[1] > 380 and abs(stage[2] - (stage[3] - 64)) <= 2, f"1 the stage does not reach from edge to edge down to the navigation: {stage}")
    # since 0.33.1: the window does not scroll under the plan (on the iPhone the page could be pushed under the status bar)
    page.evaluate("() => window.scrollTo(0, 300)")
    still = page.evaluate("""() => ({ y: window.pageYOffset, flow: getComputedStyle(document.documentElement).overflowY,
      fixed: getComputedStyle(document.querySelector('#cp')).position, top: document.querySelector('.cp-stage').getBoundingClientRect().top })""")
    check(still == {"y": 0, "flow": "hidden", "fixed": "fixed", "top": 0}, f"1 the page scrolls under the plan: {still}")
    # since 0.33.1: the image of the effects covers the frame and what the camera can reach around it (since 0.33.3 at
    # most four times its area)
    fx = page.evaluate("""() => { const c = document.querySelector('#cpStage canvas.fp-fx'); if (!c) return null
      const r = c.getBoundingClientRect(), s = document.querySelector('#cpStage').getBoundingClientRect()
      return { covers: r.left <= s.left + 1 && r.top <= s.top + 1 && r.right >= s.right - 1 && r.bottom >= s.bottom - 1,
        wide: r.width / s.width, high: r.height / s.height } }""")
    check(fx is None or (fx["covers"] and 1.2 < fx["wide"] * fx["high"] <= 4.05), f"1 the image of the effects does not reach around the frame: {fx}")
    outside = page.evaluate("""() => Array.prototype.filter.call(document.querySelectorAll('.cp-top > *, #cpTools > *, #cpFacts'), el => {
      const r = el.getBoundingClientRect(), s = document.querySelector('.cp-stage').getBoundingClientRect()
      return r.width && (r.left < s.left - 1 || r.right > s.right + 1 || r.top < s.top - 1 || r.bottom > s.bottom + 1) }).length""")
    check(outside == 0, f"1 {outside} controls reach out of the stage")
    page.screenshot(path=str(SHOTS / "panel_phone.png"))
    # 2
    stored = api.get("/api/overview").json()["floorplan"]
    check(stored["width"] > stored["height"] and stored.get("north", 0) == 0, f"2 the stored plan changed: {stored['width']} x {stored['height']}, north {stored.get('north')}")
    # 3
    switch_turn(page)
    page.wait_for_function("() => !document.getElementById('cp').classList.contains('turned')")
    w2, h2 = page.evaluate(PLANE)
    check(w2 > h2, f"3 without auto turn the plan is not as drawn: {w2:.0f} x {h2:.0f}")
    check(h > h2 * 1.2, f"3 turning does not make the plan larger: {h:.0f} against {h2:.0f}")
    switch_turn(page)
    page.wait_for_function(TURNED)
    # 4
    page.click("#cpFacts [data-fact=lights]")
    page.wait_for_selector(".sheet-bg .sheet")
    page.wait_for_timeout(400)
    page.screenshot(path=str(SHOTS / "panel_phone_sheet.png"))
    page.evaluate(PULL, 30)
    page.wait_for_timeout(400)
    check(page.query_selector(".sheet-bg") is not None, "4 a short pull closes the sheet")
    page.evaluate(PULL, 260)
    page.wait_for_selector(".sheet-bg", state="detached", timeout=3000)
    # since 0.33.4: the capsule switches what the plan shows – heat map, effects of the devices, weather
    layers = page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('#cpFacts [data-act=cpLayer]'), b => b.dataset.layer)")
    check(layers == ["heat", "effects", "fx"], f"4 the capsule does not carry the switches of the plan: {layers}")
    for name in ("heat", "effects"):
        was = page.get_attribute(f"#cpFacts [data-layer={name}]", "aria-pressed")
        page.click(f"#cpFacts [data-layer={name}]")
        page.wait_for_function("([n, was]) => document.querySelector('#cpFacts [data-layer=' + n + ']').getAttribute('aria-pressed') !== was", arg=[name, was], timeout=3000)
        if name == "heat":
            check(page.evaluate("() => !!document.querySelector('#cpStage .fp-heat')") == (was == "false"), "4 the switch of the capsule does not show or hide the heat map")
            page.screenshot(path=str(SHOTS / "panel_phone_heat.png"))
        page.click(f"#cpFacts [data-layer={name}]")
        page.wait_for_function("([n, was]) => document.querySelector('#cpFacts [data-layer=' + n + ']').getAttribute('aria-pressed') === was", arg=[name, was], timeout=3000)
    # … and a capsule that is wider than the screen fades out on the side that holds more
    bar = page.evaluate("""async () => { const b = document.querySelector('#cpFacts'), over = b.scrollWidth - b.clientWidth
      const at = async x => { b.scrollLeft = x; await new Promise(done => setTimeout(done, 120)); return [b.classList.contains('more-l'), b.classList.contains('more-r')] }
      return { over, start: await at(0), end: await at(over), back: await at(0) } }""")
    want = {"start": [False, True], "end": [True, False], "back": [False, True]} if bar["over"] > 2 else {"start": [False, False], "end": [False, False], "back": [False, False]}
    check({k: bar[k] for k in want} == want, f"4 the capsule does not fade out where it holds more: {bar}")
    page.wait_for_function("() => !document.querySelector('#toasts > *')", timeout=9000)   # the messages of the switches lie over the capsule
    page.screenshot(path=str(SHOTS / "panel_phone_bar.png"))
    # 5
    page.click("#cpFacts .cp-glyph-home")
    page.wait_for_selector(".sheet .cp-facts .cp-fact")
    hub = page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('.sheet .cp-facts [data-fact]'), b => b.dataset.fact)")
    check("devices" in hub and "issues" not in hub, f"5 the Schaltzentrale still shows the warning figure or lacks \"Geräte online\": {hub}")
    page.wait_for_timeout(400)
    page.screenshot(path=str(SHOTS / "panel_phone_hub.png"))
    page.click(".sheet [data-home=AWAY]")
    try:
        page.wait_for_selector(".tap-busy", state="attached", timeout=2000)
    except Exception:  # noqa: BLE001 – the check below names the problem
        check(False, "5 the tapped control shows no mark while its command runs")
    page.wait_for_function("() => !document.querySelector('.tap-busy')", timeout=8000)
    page.wait_for_selector("#cpFacts .cp-glyph-home.away")
    page.click(".sheet [data-close]")
    problems.extend(f"phone console: {e}" for e in errs)
    print(f"phone: plan {w:.0f} x {h:.0f} turned ({w2:.0f} x {h2:.0f} as drawn), {len(facts)} figures in the capsule, console errors: {len(errs)}")
    browser.close()


def wide(p):
    """Section 6 on a wide screen with a mouse."""
    browser = p.chromium.launch()
    ctx, page, errs = open_panel(browser, viewport={"width": 1440, "height": 900})
    check(not page.evaluate(TURNED), "6 the plan is turned on the wide screen")
    box = page.evaluate("""() => { const s = document.querySelector('.cp-stage').getBoundingClientRect(), f = document.querySelector('#cpFacts').getBoundingClientRect()
      const plane = document.querySelector('#cpStage .fp-plane').getBoundingClientRect()
      return [plane.right, f.top, s.bottom, window.innerHeight, document.documentElement.scrollHeight, s.right, window.innerWidth, plane.bottom, plane.left, s.left] }""")
    check(box[1] >= box[7] - 1 and abs((box[8] + box[0]) / 2 - (box[9] + box[5]) / 2) < 40, f"6 the plan is not centred above the capsule: {box}")
    check(abs(box[2] - box[3]) <= 1 and abs(box[5] - box[6]) <= 1 and box[4] <= box[3] + 1, f"6 the stage does not fill the window: {box}")
    page.screenshot(path=str(SHOTS / "panel_wide.png"))
    # since 0.33.3: every popup carries the grip and can be pulled away, with the mouse too
    page.click("#cpFacts [data-fact=lights]")
    page.wait_for_selector(".sheet-bg .sheet")
    page.wait_for_timeout(300)
    grip = page.evaluate("""() => { const h = document.querySelector('.sheet-bg .sheet-head'), g = getComputedStyle(h, '::before'), r = h.getBoundingClientRect()
      return { shown: g.display !== 'none' && parseFloat(g.width) >= 30, x: r.left + 60, y: r.top + 10 } }""")
    check(grip["shown"], "6 the dialog of the wide screen shows no grip")
    page.screenshot(path=str(SHOTS / "panel_wide_sheet.png"))
    for far, closes in ((30, False), (260, True)):
        page.mouse.move(grip["x"], grip["y"])
        page.mouse.down()
        for i in range(1, 11):
            page.mouse.move(grip["x"], grip["y"] + far * i / 10)
            page.wait_for_timeout(20)
        page.mouse.up()
        page.wait_for_timeout(500)
        check((page.query_selector(".sheet-bg") is None) == closes, f"6 pulling the dialog {far} px down with the mouse: closed is not {closes}")
    # 7
    fitted = page.evaluate(PLANE)
    spot = page.evaluate("() => { const r = document.querySelector('#cpStage .fp-plane').getBoundingClientRect(); return [r.left + r.width * 0.52, r.top + r.height * 0.3] }")
    page.mouse.move(*spot)
    page.mouse.down()
    page.mouse.up()
    page.wait_for_timeout(80)
    page.mouse.down()
    for i in range(1, 12):
        page.mouse.move(spot[0], spot[1] + i * 10)
        page.wait_for_timeout(16)
    page.mouse.up()
    page.wait_for_timeout(500)
    zoomed = page.evaluate(PLANE)
    check(1.7 < zoomed[0] / fitted[0] < 2.4, f"7 double click and drag does not zoom in: {fitted[0]:.0f} -> {zoomed[0]:.0f} px")
    page.mouse.move(*spot)
    for _ in range(2):
        page.mouse.down()
        page.mouse.up()
        page.wait_for_timeout(80)
    page.wait_for_timeout(500)
    again = page.evaluate(PLANE)
    check(abs(again[0] - fitted[0]) < 2, f"7 a double click does not show the whole plan again: {fitted[0]:.0f} -> {again[0]:.0f} px")
    # … and so does the round button beside "Aktualisieren"
    page.mouse.move(*spot)
    page.mouse.wheel(0, -400)
    page.wait_for_timeout(500)
    wheel = page.evaluate(PLANE)
    page.click("#viewBar [data-act=fpFit]")
    page.wait_for_timeout(500)
    again = page.evaluate(PLANE)
    check(wheel[0] > fitted[0] * 1.2 and abs(again[0] - fitted[0]) < 2, f"7 the button does not show the whole plan: {fitted[0]:.0f} -> {wheel[0]:.0f} -> {again[0]:.0f} px")
    problems.extend(f"wide console: {e}" for e in errs)
    print(f"wide: plan {box[8]:.0f}–{box[0]:.0f} px ({zoomed[0]:.0f} px wide after double click and drag), capsule from {box[1]:.0f} px down, console errors: {len(errs)}")
    browser.close()


# a visual viewport the test can set: `extra` pixels taller (or shorter) than the layout viewport
FAKE_VIEWPORT = """() => { const fake = new EventTarget(); fake.scale = 1; fake.offsetTop = 0; fake.extra = 0
  Object.defineProperty(fake, 'height', { get: () => window.innerHeight + fake.extra })
  Object.defineProperty(window, 'visualViewport', { value: fake, configurable: true }); window.__vv = fake }"""
NAV_AT = """async extra => { window.__vv.extra = extra; window.__vv.dispatchEvent(new Event('resize'))
  await new Promise(done => setTimeout(done, 400))   // since 0.39 the bar is placed once the page has been still for a moment
  return Math.round(document.querySelector('.bottomnav').getBoundingClientRect().bottom - window.innerHeight) }"""


def navigation(p):
    """Section 8: the bottom navigation follows the lower edge of the visible area."""
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 390, "height": 760}, device_scale_factor=2, has_touch=True, is_mobile=True)
    ctx.add_cookies([{"name": auth.COOKIE, "value": token, "url": BASE}])
    ctx.add_init_script(f"({FAKE_VIEWPORT})()")
    page = ctx.new_page()
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto(BASE + "/#events")
    page.wait_for_selector(".bottomnav button")
    page.wait_for_timeout(500)
    at = [page.evaluate(NAV_AT, extra) for extra in (0, 50, -300, 50, 0)]
    check(at == [0, 50, 0, 50, 0], f"8 the navigation does not follow the visible area (same, 50 px taller, keyboard, taller, same): {at}")
    problems.extend(f"navigation console: {e}" for e in errs)
    print(f"navigation: offsets {at}")
    browser.close()


with sync_playwright() as p:
    phone(p)
    wide(p)
    navigation(p)

server.should_exit = True
time.sleep(0.2)
print("\n".join(problems) if problems else "UI OK – no problems, no console errors")
