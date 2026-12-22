"""UI test of the mode "Höhen einstellen" of the view "Spatial" (since 0.45): the height of what stands in the plan.

    1  the round button opens the panel, the list names devices, groups and Objekte; nothing is chosen at first
    2  a small thing on a sideboard stands on it by itself; "Auf den Boden", the slider, "Auf das Möbel" and "Zurücksetzen"
       change it, a button that already applies is off
    3  "Abbrechen" and Escape drop the draft: nothing is sent, the old heights are back
    4  "Fertig" stores a lamp, a group and an Objekt – also 0, the floor – and only these; a reload shows them
    5  "Zurücksetzen" and "Alle zurücksetzen" take the field out of the plan again
       a switch of the dialog "Ansicht" is saved into the plan of the server, not over an edit made elsewhere meanwhile
       (since 0.46) "An die Decke", the vertical size and the way of the light – of a bar, and of one lamp of a group – are stored
       and reset with the rest
    6  the fish of an aquarium get the time of the frame, and none with the effects off or with less motion

    python tests/ui/ui_spatial.py [path-to-comfyos]

Browsers: desktop (Chromium, all sections), iPhone (WebKit, sections 1–3). Screenshots: tests/shots/spatial_*.png.
"""
import sys
import time
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent))        # tests/ – shared scaffolding (support)
from support import ui  # noqa: E402
from support import world_demo as demo  # noqa: E402
from support.world_demo import WEISS, MockHB, auth, httpx, install_homebase, main  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

server, PORT = ui.serve(main.app)
install_homebase(MockHB("https://qivicon", "", "x"))
token = auth.create_session("ui")
BASE = f"http://127.0.0.1:{PORT}"
api = httpx.Client(base_url=BASE, cookies={auth.COOKIE: token}, timeout=15)
demo.steady(api)
SHOTS = ui.shots_dir("spatial_")
problems = []

plan = api.get("/api/floorplan").json()
plan["loads"] = [{"id": "l1", "name": "Schrank", "kind": "appliance", "furniture": "sideboard", "size": 2, "x": 5, "y": 10},
                 {"id": "l2", "name": "Becken", "kind": "appliance", "furniture": "aquarium", "x": 5, "y": 10, "device_id": "dect:plug:pw"},
                 {"id": "l4", "name": "Leiste", "kind": "lamp", "furniture": "light-bar", "stretch": 0.1, "x": 5, "y": 5, "device_id": "dect:plug:pw"}]
saved = api.put("/api/floorplan", json=plan)
assert saved.status_code == 200, saved.text

LAMP, GROUP, TANK, BAR = f"devices|{WEISS}", "groups|g2", "loads|l2", "loads|l4"
DECK = 0.78      # the top of a sideboard in metres
# what the panel shows: height, note and the buttons that are off
PANEL = """() => { const q = s => document.querySelector('.sp-lg [data-sp-lg=' + s + ']'), off = s => q(s) ? q(s).disabled : null
  return { value: q('value') ? parseFloat(q('value').textContent.replace(',', '.')) : null, note: q('note') ? q('note').textContent : '',
    floor: off('floor'), deck: off('deck'), std: off('std'), all: off('all') } }"""
SLIDE = "([cm]) => { const r = document.querySelector('.sp-lg [data-sp-lg=range]'); r.value = cm; r.dispatchEvent(new Event('input', { bubbles: true })) }"
# notes the time every drawing of the things on the floor shown gets (`window.__now`)
WATCH = """() => { const T = HO.spatialThings, make = T.painter; window.__now = []
  T.painter = env => { const p = make(env), draw = p.draw; p.draw = (things, o) => { if (o.marks) window.__now.push(o.now); return draw(things, o) }; return p } }"""


def check(ok, text):
    """Check: on failure into the list of problems."""
    if not ok:
        problems.append(text)


def stored():
    """The heights in the plan on the server: {'devices|<id>': metres, …}."""
    p = api.get("/api/floorplan").json()
    rows = [(f"devices|{k}", v) for k, v in p["devices"].items()] + [(f"{part}|{e['id']}", e) for part in ("groups", "loads") for e in p.get(part, [])]
    return {key: e["height"] for key, e in rows if e.get("height") is not None}


def forms():
    """Vertical size and way of the light in the plan on the server: {'loads|<id>': {'tall': …, 'up': …}, …}."""
    p = api.get("/api/floorplan").json()
    return {f"{part}|{e['id']}": {k: e[k] for k in ("tall", "up") if k in e} for part in ("groups", "loads") for e in p.get(part, []) if "tall" in e or "up" in e}


def open_spatial(browser, name, **ctx_args):
    """Open the home page with the view "Spatial"; console errors are collected."""
    ctx = browser.new_context(**ctx_args)
    ctx.add_cookies([{"name": auth.COOKIE, "value": token, "url": BASE}])
    ctx.add_init_script("localStorage.setItem('ho.homeView', 'spatial')")
    page = ctx.new_page()
    page.on("console", lambda m: problems.append(f"{name} console: {m.text}") if m.type == "error" and "/api/scenes/image/" not in (m.location or {}).get("url", "") else None)
    page.on("pageerror", lambda e: problems.append(f"{name} page: {e}"))
    page.goto(BASE + "/")
    page.wait_for_selector(".sp-lg-btn")
    return page


def press(page, *whats):
    """Press buttons of the panel one after the other."""
    for what in whats:
        page.click(f".sp-lg [data-sp-lg={what}]")


def choose(page, key):
    """Choose something in the list; returns what the panel shows."""
    page.select_option(".sp-lg [data-sp-lg=pick]", key)
    page.wait_for_selector(".sp-lg [data-sp-lg=range]")
    return page.evaluate(PANEL)


def finish(page):
    """"Fertig": wait until the plan is stored and the panel is gone."""
    with page.expect_response(lambda r: r.url.endswith("/api/floorplan") and r.request.method == "PUT") as answer:
        press(page, "done")
    check(answer.value.status == 200, f"saving the heights fails: {answer.value.status}")
    page.wait_for_selector(".sp-lg-panel", state="detached")


def draft(page, name):
    """Sections 1–3: choose, change, drop."""
    puts = []
    page.on("request", lambda r: puts.append(r.url) if r.method == "PUT" else None)
    # 1
    press(page, "toggle")
    page.wait_for_selector(".sp-lg-panel")
    keys = page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('.sp-lg option'), o => o.value)")
    check(all(k in keys for k in (LAMP, GROUP, TANK, "loads|l1")) and page.evaluate(PANEL)["value"] is None, f"{name} 1 the list is not complete or something is chosen: {keys}")
    # 2
    now = choose(page, TANK)
    check(now["value"] == DECK and now["std"] and now["deck"] and not now["floor"], f"{name} 2 the aquarium does not stand on the sideboard by itself: {now}")
    press(page, "floor")
    now = page.evaluate(PANEL)
    check(now["value"] == 0 and now["floor"] and not now["deck"] and not now["std"] and not now["all"], f"{name} 2 \"Auf den Boden\": {now}")
    page.evaluate(SLIDE, [120])
    now = page.evaluate(PANEL)
    check(now["value"] == 1.2 and not now["floor"], f"{name} 2 the slider: {now}")
    page.screenshot(path=str(SHOTS / f"spatial_{name}.png"))
    press(page, "deck")
    now = page.evaluate(PANEL)
    check(now["value"] == DECK and now["deck"] and "Möbel" in now["note"], f"{name} 2 \"Auf das Möbel\": {now}")
    page.evaluate(SLIDE, [50])
    press(page, "std")
    now = page.evaluate(PANEL)
    check(now["value"] == DECK and now["std"] and now["all"], f"{name} 2 \"Zurücksetzen\": {now}")
    check(choose(page, "loads|l1")["deck"] is None, f"{name} 2 the sideboard itself offers \"Auf das Möbel\"")
    # 3
    before = choose(page, LAMP)["value"]
    page.evaluate(SLIDE, [120])
    check(page.evaluate(PANEL)["value"] == 1.2, f"{name} 3 the lamp does not take a height")
    choose(page, TANK)
    press(page, "floor", "cancel")
    page.wait_for_selector(".sp-lg-panel", state="detached")
    press(page, "toggle")
    check(choose(page, LAMP)["value"] == before and choose(page, TANK)["value"] == DECK, f"{name} 3 \"Abbrechen\" does not bring the old heights back")
    press(page, "floor")
    page.keyboard.press("Escape")
    page.wait_for_selector(".sp-lg-panel", state="detached")
    check(not puts and stored() == {}, f"{name} 3 a dropped draft was sent: {puts} {stored()}")


def store(page):
    """Sections 4 and 5: save and take back."""
    # 4
    press(page, "toggle")
    choose(page, LAMP)
    page.evaluate(SLIDE, [120])
    for key in (GROUP, TANK):
        choose(page, key)
        press(page, "floor")
    finish(page)
    check(stored() == {LAMP: 1.2, GROUP: 0, TANK: 0}, f"4 not stored as set: {stored()}")
    page.reload()
    page.wait_for_selector(".sp-lg-btn")
    press(page, "toggle")
    shown = [choose(page, key)["value"] for key in (LAMP, GROUP, TANK)]
    check(shown == [1.2, 0, 0], f"4 after a reload: {shown}")
    # 5
    press(page, "std")
    finish(page)
    check(stored() == {LAMP: 1.2, GROUP: 0}, f"5 \"Zurücksetzen\" does not take the field away: {stored()}")
    press(page, "toggle", "all")
    finish(page)
    check(stored() == {}, f"5 \"Alle zurücksetzen\" leaves heights: {stored()}")
    press(page, "toggle")
    choose(page, BAR)
    page.evaluate(SLIDE.replace("=range]", "=tall-range]"), [150])
    if not page.is_disabled(".sp-lg [data-sp-lg=ceil]"):      # a bar that grew into the ceiling has moved down by itself
        press(page, "ceil")
    now = page.evaluate(PANEL)
    check(now["value"] == 0.9 and now["note"].endswith("an der Decke") and page.is_disabled(".sp-lg [data-sp-lg=ceil]"), f"5 an upright bar at the ceiling: {now}")
    page.click(".sp-lg [data-sp-lg=beam][data-id=''][data-up='1']")
    page.screenshot(path=str(SHOTS / "spatial_upright.png"))
    choose(page, GROUP)
    page.click(".sp-lg-lamps > div:nth-child(2) [data-up='1']")
    pressed = page.evaluate("() => Array.prototype.map.call(document.querySelectorAll('.sp-lg [data-sp-lg=beam]'), b => b.getAttribute('aria-pressed') === 'true')")
    check(pressed == [False, False, True, False, False, True], f"5 one lamp of a group shines up: {pressed}")
    finish(page)
    members = next(g for g in api.get("/api/floorplan").json()["groups"] if g["id"] == "g2")["members"]
    now = forms()
    check(now.get(BAR) == {"tall": 1.5, "up": True} and len(now.get(GROUP, {}).get("up", [])) == 1 and now[GROUP]["up"][0] in members, f"5 vertical size and light not stored: {now}")
    press(page, "toggle", "all")
    finish(page)
    check(forms() == {} and stored() == {}, f"5 \"Alle zurücksetzen\" leaves a form: {forms()} {stored()}")
    other = api.get("/api/floorplan").json()
    api.put("/api/floorplan", json={**other, "loads": other["loads"] + [{"id": "l3", "name": "Anderswo", "kind": "lamp", "x": 8, "y": 8}]})
    page.evaluate("() => document.querySelector('[data-sp-fact=hub]').click()")
    page.click(".sheet [data-hub=view]")
    with page.expect_response(lambda r: r.url.endswith("/api/floorplan") and r.request.method == "PUT"):
        page.click(".sheet [data-layer=names]")
    now = api.get("/api/floorplan").json()
    check(now["show_names"] != other["show_names"] and any(e["id"] == "l3" for e in now["loads"]), "5 the switch \"Gerätenamen\" overwrites an edit made elsewhere")


def fish(browser):
    """Section 6: what lives in a tank moves with the frames – or not at all."""
    for name, motion, effects in (("moving", "no-preference", "1"), ("effects off", "no-preference", "0"), ("less motion", "reduce", "1")):
        page = open_spatial(browser, name, reduced_motion=motion, **ui.DESKTOP)
        page.evaluate("on => { localStorage.setItem('ho.fpEffects', on); location.hash = 'events' }", effects)
        page.wait_for_selector(".sp-lg-btn", state="detached")
        page.evaluate(WATCH)
        page.evaluate("() => { location.hash = 'home' }")
        page.wait_for_function("() => window.__now.length > 3")
        times = page.evaluate("() => window.__now")
        if name == "moving":
            check(all(t is not None for t in times) and times[-1] > times[0], f"6 the fish stand still: {times[:4]}")
        else:
            check(all(t is None for t in times), f"6 the fish swim ({name}): {times[:4]}")
        page.context.close()


with sync_playwright() as p:
    for engine, name, args in ui.runs(p):
        if name == "mobil":
            continue
        browser = getattr(p, engine).launch()
        page = open_spatial(browser, name, **args)
        draft(page, name)
        if name == "desktop":
            store(page)
            fish(browser)
        browser.close()
        print(f"{name}: done")

server.should_exit = True
time.sleep(0.2)
print("\n".join(problems) if problems else "UI OK – no problems, no console errors")
