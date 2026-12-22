"""UI check of the widget view of the home page with Playwright (test world world_hue), since 0.24.

    python tests/ui/ui_widgets.py [path-to-comfyos]

Checks per browser (desktop/Chromium, iPhone/Chromium, iPhone/WebKit): the home page starts classic; the switch leads to
the widget view and the device remembers it across a reload; "Mit Vorschlag starten" fills the grid without overlaps
and without sticking out over the screen; the editor adds a widget from the catalogue, its settings apply at once; on
the desktop a widget is dragged to another cell and resized with the keys and the sidebar can be hidden; everything is saved on the server; a widget
switches a lamp through the handlers of the home page; the widget "Spatial" (since 0.45) draws, takes a tap, leaves the
page scrollable and nothing behind, and gives way to a hint without its feature; the phone uses its own narrow grid; back to classic the floor
plan is there again. Screenshots in tests/shots/.
"""
import sys
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent))        # tests/ – shared scaffolding (support)
from support import ui, world_hue as world  # noqa: E402

ROOT = world.ROOT
g = vars(world)        # mocks, app and helpers of the test world – the same as in tests/plugins/test_hue.py
main, auth = g["main"], g["auth"]

from app import core, floorplan_store, widgets_store  # noqa: E402

floorplan_store.save({"width": 24, "height": 14, "weather": False,
                      "walls": [{"id": "w1", "pts": [[7, 3], [17, 3], [17, 11], [7, 11], [7, 3]]},
                                {"id": "w2", "pts": [[12, 3], [12, 11]]}],
                      "rooms": [{"id": "r1", "name": "Küche", "room_id": "kueche", "x": 9.5, "y": 7},
                                {"id": "r2", "name": "Wohnzimmer", "room_id": "wohnen", "x": 14.5, "y": 7}],
                      "openings": [], "devices": {}})

from playwright.sync_api import TimeoutError as PlaywrightTimeout, sync_playwright  # noqa: E402

server, PORT = ui.serve(main.app)
mock = g["MockHB"]("https://qivicon", "", "x")
mock.room_names_provider = core.room_names
g["install_homebase"](mock)
token = auth.create_session("ui")
BASE = f"http://127.0.0.1:{PORT}"
SHOTS = ui.shots_dir("widgets-")
problems = []

# rectangles of all widgets, overlaps between them and whether anything sticks out over the screen
LAYOUT_JS = """() => {
  const rects = [...document.querySelectorAll('#wgHost .wg')].map(e => e.getBoundingClientRect())
  const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
  let overlaps = 0
  rects.forEach((a, i) => rects.slice(i + 1).forEach(b => { if (hit(a, b)) overlaps++ }))
  const host = document.querySelector('#wgHost').getBoundingClientRect()
  return { count: rects.length, overlaps, outside: rects.filter(r => r.left < host.left - 1 || r.right > host.right + 1).length,
    wide: document.documentElement.scrollWidth > window.innerWidth + 1, tiny: rects.filter(r => r.width < 60 || r.height < 40).length,
    empty: [...document.querySelectorAll('#wgHost .wg .wg-body')].filter(b => !b.innerHTML.trim()).length }
}"""
# has the scene of the widget Spatial drawn anything?
PAINTED_JS = """() => {
  const c = document.querySelector('#wgHost .wg-type-spatial canvas')
  if (!c || !c.width || !c.height) return false
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
  let n = 0
  for (let i = 3; i < d.length; i += 4) if (d[i] > 20) n++
  return n > 500
}"""
# the frame of both plan widgets (title, buttons, legend) and what of it lies on the floor of the home in Spatial
FRAME_JS = """(type) => {
  const el = document.querySelector('#wgHost .wg-type-' + type), q = s => el.querySelector(s), shown = s => { const n = q(s); return !!n && !n.classList.contains('hidden') }
  return { title: q('.fp-title b').textContent, mean: q('.fp-title span').textContent, room: q('.fp-title').classList.contains('room'), nav: shown('.fp-floornav'),
    legend: shown('.fp-legend'), effects: q('.fp-fxbtn').getAttribute('aria-pressed') }
}"""
# both plan widgets in a tile of 275 x 212 px: do buttons, title or legend cover the home?
SMALL_JS = """async () => {
  const out = {}, ov = HO.state.overview
  for (const kind of ['mountPlan', 'mountSpace']) {
    const box = document.createElement('div')
    box.style.cssText = 'position:fixed;left:0;top:0;width:275px;height:212px;z-index:99'
    box.innerHTML = '<div class="wg-plan"></div>'
    document.body.appendChild(box)
    const ctl = HO.home[kind](box.firstChild, { still: true, heat: true, floorNav: true, weather: null })
    await new Promise(done => setTimeout(done, 700))
    const root = box.getBoundingClientRect(), rects = [...box.querySelectorAll('.fp-title, .fp-floornav, .fp-fxbtn, .fp-legend')].filter(n => !n.classList.contains('hidden')).map(n => n.getBoundingClientRect())
    const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
    let covered = 0
    const parts = kind === 'mountPlan' ? [...box.querySelectorAll('.fp-room')].map(n => n.getBoundingClientRect()) : [...box.querySelectorAll('.sp-lb b')].map(n => n.getBoundingClientRect())
    for (const r of rects) for (const p of parts) if (hit(r, p)) covered++
    for (let i = 0; i < rects.length; i++) for (let k = 0; k < i; k++) if (hit(rects[i], rects[k])) covered++
    out[kind] = { parts: parts.length > 0, frame: rects.length, covered, inside: rects.every(r => r.left >= root.left && r.right <= root.right && r.top >= root.top && r.bottom <= root.bottom) }
    ctl.destroy(); box.remove()
  }
  return out
}"""
# the widget Spatial without a floor plan, in Basic with one, and taken out of the page: canvases in it each time
GATE_JS = """() => {
  const box = document.createElement('div'), can = HO.can, none = { ov: Object.assign({}, HO.state.overview, { floorplan: null }), home: HO.home }, ctx = { ov: HO.state.overview, home: HO.home }, w = { opts: {} }
  box.style.cssText = 'position:relative;width:300px;height:300px'
  document.body.appendChild(box)
  const count = () => box.querySelectorAll('canvas').length, out = {}
  HO.can = () => false
  const ctl = HO.widgets.get('spatial').mount(box, w, none)
  out.empty = [count(), box.textContent.includes('Pro')]
  ctl.update(w, ctx)
  out.open = count() ? 1 : 0
  HO.can = can
  ctl.destroy()
  out.gone = count()
  box.remove()
  return out
}"""
STORED_JS = "async () => (await HO.api('widgets')).pages"


def stored_when(page, ready, what, name):
    """The pages stored on the server as soon as `ready(pages)` holds (saving runs a moment after a change)."""
    pages = []
    for _ in range(40):
        pages = page.evaluate(STORED_JS)
        if ready(pages):
            return pages
        page.wait_for_timeout(150)
    problems.append(f"{name}: not saved on the server: {what}")
    return pages


def run(p, engine, name, **ctx_args):
    """One pass of the widget view in one browser; deviations end up in problems."""
    widgets_store.save({"pages": []})
    browser = getattr(p, engine).launch()
    ctx = browser.new_context(**ctx_args)
    ui.detail_view(ctx)
    ctx.add_cookies([{"name": auth.COOKIE, "value": token, "url": BASE}])
    page = ctx.new_page()
    errs = []
    page.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto(BASE + "/#home")
    # classic is the default; the switch is there and the classic view marked
    page.wait_for_selector("#fpHost .fp-wrap svg .fp-room", timeout=20000)
    if page.get_attribute('#viewBar [data-homeview="classic"]', "aria-selected") != "true" or page.locator("#wgHost").count():
        problems.append(f"{name}: the home page does not start in the classic view")
    page.click('#viewBar [data-homeview="widgets"]')
    page.wait_for_selector("#wgHost .wg-empty", timeout=8000)
    if page.evaluate("() => localStorage.getItem('ho.homeView')") != "widgets" or page.locator("#fpHost").count():
        problems.append(f"{name}: the widget view is not remembered or the classic view stays")
    page.screenshot(path=str(SHOTS / f"widgets-{name}-1-leer.png"))
    # suggestion: widgets that fit the home, on the grid without overlaps, nothing outside the screen
    page.click('#wgHost [data-wg-bar="starter"]')
    page.wait_for_selector("#wgHost.editing .wg .wg-edit", timeout=8000)
    page.wait_for_selector("#wgHost .wg-type-floorplan .fp-room", timeout=10000)
    lay = page.evaluate(LAYOUT_JS)
    if lay["count"] < 6 or lay["overlaps"] or lay["outside"] or lay["wide"] or lay["tiny"] or lay["empty"]:
        problems.append(f"{name}: suggestion laid out wrong: {lay}")
    narrow = page.evaluate("() => window.innerWidth < 700")
    mode = page.evaluate("() => document.querySelector('#wgHost .wg-grid').clientWidth < 700 ? 'narrow' : 'wide'")
    if (mode == "narrow") != narrow:
        problems.append(f"{name}: wrong grid for this width: {mode}")
    made = stored_when(page, lambda pages: len(pages) == 1 and len(pages[0]["widgets"]) == lay["count"], "the suggestion", name)
    page.screenshot(path=str(SHOTS / f"widgets-{name}-2-editor.png"), full_page=True)
    # add a note from the catalogue: its settings open at once and apply while typing
    page.click('#wgBar [data-wg-bar="add"]')
    page.wait_for_selector(".sheet .wg-cat-grid")
    groups = page.locator(".sheet .wg-cat-head").count()
    types = page.locator(".sheet .wg-cat").count()
    if groups != 4 or types != len(widgets_store.TYPES):
        problems.append(f"{name}: catalogue incomplete: {groups} groups, {types} widgets")
    page.locator(".sheet").screenshot(path=str(SHOTS / f"widgets-{name}-3-katalog.png"))
    page.click('.sheet .wg-cat[data-type="note"]')
    page.wait_for_selector('.sheet [data-f="text"]')
    page.fill('.sheet [data-f="text"]', "Müll: Dienstag <b>früh</b>")
    page.wait_for_function("() => [...document.querySelectorAll('#wgHost .wg-note')].some(n => n.textContent.includes('Dienstag <b>früh</b>'))")
    if page.locator("#wgHost .wg-note b").count():
        problems.append(f"{name}: text of a note is interpreted as HTML")
    page.select_option('.sheet [data-g="style"]', "glass")
    page.click('.sheet [data-tint="s3"]')
    page.wait_for_selector("#wgHost .wg-type-note.wg-s-glass.wg-t-s3")
    page.locator(".sheet").screenshot(path=str(SHOTS / f"widgets-{name}-4-einstellungen.png"))
    page.click(".sheet .sheet-foot .btn.primary")
    page.wait_for_selector(".sheet", state="detached")
    after = stored_when(page, lambda pages: any(w["type"] == "note" and w["opts"].get("text", "").startswith("Müll") and w["style"] == "glass"
                                                 and w["tint"] == "s3" for w in pages[0]["widgets"]), "the note with its settings", name)
    lay = page.evaluate(LAYOUT_JS)
    if lay["overlaps"] or lay["outside"] or lay["wide"]:
        problems.append(f"{name}: layout broken after adding a widget: {lay}")
    if not narrow:
        # desktop: drag the first widget three cells to the right – it snaps to the grid, the others make room
        first = made[0]["widgets"][0]["id"]
        page.evaluate("() => window.scrollTo(0, 0)")      # adding the note scrolled down to it
        page.wait_for_function("() => window.pageYOffset === 0")
        box = page.locator(f'#wgHost .wg[data-wg="{first}"]').bounding_box()
        pitch = page.evaluate("() => { const g = document.querySelector('#wgHost .wg-grid'); return (g.clientWidth + 12) / 12 }")
        page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        page.mouse.down()
        page.mouse.move(box["x"] + box["width"] / 2 + pitch * 3, box["y"] + box["height"] / 2, steps=8)
        page.mouse.up()
        moved = stored_when(page, lambda pages: next(w for w in pages[0]["widgets"] if w["id"] == first)["wide"]["x"] == 3, "the dragged widget", name)
        lay = page.evaluate(LAYOUT_JS)
        if lay["overlaps"] or lay["outside"]:
            problems.append(f"{name}: widgets overlap after dragging: {lay}")
        # keys: Shift+arrow makes the selected widget one cell wider
        width = next(w for w in moved[0]["widgets"] if w["id"] == first)["wide"]["w"]
        page.keyboard.press("Shift+ArrowRight")
        stored_when(page, lambda pages: next(w for w in pages[0]["widgets"] if w["id"] == first)["wide"]["w"] == width + 1, "the widened widget", name)
        page.keyboard.press("Escape")
        # the sidebar can be hidden in the widget view; the grid takes the room, and the device remembers it
        wide_before = page.evaluate("() => document.querySelector('#wgHost .wg-grid').clientWidth")
        page.click("#viewBar .nav-toggle")
        page.wait_for_function("() => getComputedStyle(document.querySelector('.sidebar')).display === 'none'")
        page.wait_for_function("(w) => document.querySelector('#wgHost .wg-grid').clientWidth > w", arg=wide_before)
        lay = page.evaluate(LAYOUT_JS)
        if lay["overlaps"] or lay["outside"] or page.evaluate("() => localStorage.getItem('ho.navHidden')") != "1":
            problems.append(f"{name}: hiding the sidebar breaks the layout or is not remembered: {lay}")
        page.click("#viewBar .nav-toggle")
        page.wait_for_function("() => getComputedStyle(document.querySelector('.sidebar')).display !== 'none'")
    else:
        if page.locator("#viewBar .nav-toggle").is_visible():
            problems.append(f"{name}: the button for the sidebar is shown on the phone")
        # phone: the wide arrangement is untouched by the automatic phone arrangement
        if any(w["narrow"] is not None for w in after[0]["widgets"] if w["type"] != "note"):
            problems.append(f"{name}: the phone arrangement was written down although nothing was moved there")
        if page.locator("#wgBar .wg-tool .lbl").first.is_visible():
            problems.append(f"{name}: the buttons of the editor carry labels on the phone")
    page.click('#wgBar [data-wg-bar="done"]')
    page.wait_for_selector("#wgHost:not(.editing)")
    if page.locator("#wgHost .wg-edit").count():
        problems.append(f"{name}: surfaces of the editor stay after „Fertig“")
    # effects switch in the frame of the floor plan widget (since 0.30): same preference as the classic button
    fxbtn = page.locator("#wgHost .wg-type-floorplan .fp-fxbtn")
    if fxbtn.count() != 1 or fxbtn.get_attribute("aria-pressed") != "true":
        problems.append(f"{name}: the effects switch of the floor plan widget is missing or wrong ({fxbtn.count()})")
    else:
        fxbtn.click()
        page.wait_for_timeout(150)
        if page.evaluate("() => localStorage.getItem('ho.fpEffects')") != "0" or fxbtn.get_attribute("aria-pressed") != "false":
            problems.append(f"{name}: the effects switch of the floor plan widget does not switch off")
        fxbtn.click()
        page.wait_for_timeout(150)
        if page.evaluate("() => localStorage.getItem('ho.fpEffects')") != "1":
            problems.append(f"{name}: the effects switch of the floor plan widget does not switch on again")
    # a widget switches through the handlers of the home page: all lights off and on again
    button = page.locator("#wgHost .wg-type-lights .wg-power")
    if button.count() == 1:
        state = button.get_attribute("aria-pressed")
        button.click()
        page.wait_for_function("(was) => { const b = document.querySelector('#wgHost .wg-type-lights .wg-power'); return b && b.getAttribute('aria-pressed') !== was }",
                               arg=state, timeout=8000)
    else:
        problems.append(f"{name}: the widget „Licht“ is missing in the suggestion ({button.count()})")
    page.screenshot(path=str(SHOTS / f"widgets-{name}-5-ansicht.png"), full_page=True)
    # the view survives a reload (remembered on this device) and comes back from the server
    page.reload()
    page.wait_for_selector("#wgHost .wg .wg-body", timeout=20000)
    count = page.locator("#wgHost .wg").count()
    if count != len(after[0]["widgets"]) or page.locator("#fpHost").count():
        problems.append(f"{name}: after a reload {count} widgets instead of {len(after[0]['widgets'])} (or the classic view)")
    # the widget "Spatial" (since 0.45): from the catalogue, stored, its scene drawn beside the floor plan widget
    page.click('#wgBar [data-wg-bar="edit"]')
    page.click('#wgBar [data-wg-bar="add"]')
    page.click('.sheet .wg-cat[data-type="spatial"]')
    page.wait_for_selector("#wgHost .wg-type-spatial canvas", timeout=8000)
    stored_when(page, lambda pages: any(w["type"] == "spatial" for w in pages[0]["widgets"]), "the widget Spatial", name)
    page.click('#wgBar [data-wg-bar="done"]')
    page.wait_for_selector("#wgHost:not(.editing) .wg-type-spatial canvas")
    page.locator("#wgHost .wg-type-spatial").scroll_into_view_if_needed()
    try:
        page.wait_for_function(PAINTED_JS, timeout=8000)
    except PlaywrightTimeout:
        problems.append(f"{name}: the scene of the widget Spatial stays empty")
    lay = page.evaluate(LAYOUT_JS)
    if lay["overlaps"] or lay["outside"] or lay["wide"]:
        problems.append(f"{name}: layout broken with the widget Spatial: {lay}")
    page.locator("#wgHost .wg-type-spatial").screenshot(path=str(SHOTS / f"widgets-{name}-6-spatial.png"))
    # the same frame as the floor plan widget: title, floor buttons, effects switch – and one switch for both
    plan, space = page.evaluate(FRAME_JS, "floorplan"), page.evaluate(FRAME_JS, "spatial")
    if space["mean"] != plan["mean"] or not space["mean"] or space["nav"] != plan["nav"] or space["effects"] != "true" or space["room"]:
        problems.append(f"{name}: the frame of the widget Spatial differs from the floor plan: {space} / {plan}")
    for state in ("false", "true"):
        page.locator("#wgHost .wg-type-spatial .fp-fxbtn").click()
        got = [page.evaluate(FRAME_JS, kind)["effects"] for kind in ("floorplan", "spatial")]
        if got != [state, state]:
            problems.append(f"{name}: the effects switch of the widget Spatial does not reach both widgets: {got}")
    small = page.evaluate(SMALL_JS)
    if any(not s["parts"] or s["frame"] < 3 or s["covered"] or not s["inside"] for s in small.values()):
        problems.append(f"{name}: the frame covers the home in a small tile: {small}")
    # still: the wheel and the finger belong to the page; a tap on a room opens its dialog at once
    if page.evaluate("() => getComputedStyle(document.querySelector('#wgHost .wg-type-spatial canvas')).touchAction") == "none":
        problems.append(f"{name}: the still widget Spatial keeps the finger from scrolling the page")
    page.locator("#wgHost .wg-type-spatial [data-sp-room]").first.click()
    page.wait_for_selector(".sheet", timeout=5000)
    page.keyboard.press("Escape")
    page.wait_for_selector(".sheet", state="detached")
    if not page.evaluate(FRAME_JS, "spatial")["room"]:
        problems.append(f"{name}: the tapped room does not stand in the title of the widget Spatial")
    # without the feature a hint, with it the scene again; taken out, nothing stays
    gate = page.evaluate(GATE_JS)
    if gate != {"empty": [0, False], "open": 1, "gone": 0}:
        problems.append(f"{name}: the widget Spatial without a plan and in Basic: {gate}")
    # back to classic: the floor plan is there again, the choice is remembered
    page.click('#viewBar [data-homeview="classic"]')
    page.wait_for_selector("#fpHost .fp-wrap svg .fp-room", timeout=10000)
    if page.evaluate("() => localStorage.getItem('ho.homeView')") != "classic" or page.locator("#wgHost").count():
        problems.append(f"{name}: back to the classic view does not work")
    print(f"{name}: {count} widgets, console errors: {len(errs)}")
    problems.extend(f"{name} Konsole: {e}" for e in errs)
    browser.close()


with sync_playwright() as p:
    for engine, name, args in ui.runs(p):
        run(p, engine, name, **args)

server.should_exit = True
print("\n".join(problems) if problems else "UI OK – no problems, no console errors")
