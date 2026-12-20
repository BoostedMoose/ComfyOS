"""UI check of the pinboard "Pinnwand" with Playwright (test world world_hue), since 0.35.

    python tests/ui/ui_memos.py [path-to-comfyos]

Checks per browser (desktop/Chromium, iPhone/Chromium, iPhone/WebKit): the empty pinboard offers a shopping list; it
is created in one go and takes several items in one line, in their order; ticking off moves an item to "Erledigt",
removing the done ones offers it again under "Zuletzt"; script text stays text; what another browser writes shows as a
number on the button in the top bar and on the tile, and is seen once the board is open; a notes board takes a note
that becomes private with a PIN (a wrong PIN is refused, the right one shows the text) and the file holds no plain
text; a Kanban board shows its columns without the page growing sideways, without a scrollbar and fading where they are
cut off; in the floor plan a passive symbol stays passive and the fridge carrying the shopping list counts what is new
and opens the list in the large dialog; in the editor boards on no Objekt wait under "Nicht verknüpft", one is dragged
(desktop) or tapped and the Objekt tapped (phone) onto the washing machine – which is marked while dragging –,
"Trennen" gives it back, and one put on empty space brings a new Objekt along (since 0.35.1). Since 0.37: the tooltip
of the fridge lists the open entries (desktop), the key figure "Pinnwand" of the home page opens the pinboard, the
button of the top bar is pressed there and leads back, and a board is hung on an Objekt from its own dialog.
Screenshots in tests/shots/.
"""
import sys
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent))        # tests/ – shared scaffolding (support)
from support import ui, world_hue as world  # noqa: E402

ROOT = world.ROOT
g = vars(world)        # mocks, app and helpers of the test world – the same as in tests/plugins/test_hue.py
main, auth = g["main"], g["auth"]

from app import core, floorplan_store, memos_store  # noqa: E402

from playwright.sync_api import sync_playwright  # noqa: E402

server, PORT = ui.serve(main.app)
mock = g["MockHB"]("https://qivicon", "", "x")
mock.room_names_provider = core.room_names
g["install_homebase"](mock)
token = auth.create_session("ui")
BASE = f"http://127.0.0.1:{PORT}"
SHOTS = ui.shots_dir("memos-")
PIN = "Kiwi" + "-42"                  # put together at run time (tools/check_secrets.py)
problems = []

WIDE_JS = "() => document.documentElement.scrollWidth > window.innerWidth + 1"
LABELS_JS = "() => [...document.querySelectorAll('#memoBoard .memo-body > .memo-list .memo-label')].map(e => e.textContent)"


def post_as_other(page, bid, text):
    """Write an entry as another browser would (another mark) – through the API of the page itself."""
    page.evaluate("([bid, text]) => HO.api('memos/boards/' + bid + '/cards', { method: 'POST', body: { items: [{ text }], dev: 'anderes1' } })",
                  [bid, text])


def plan_with_fridge(board_id):
    """A small plan: two rooms, a fridge carrying the board and a washing machine that is only a symbol."""
    floorplan_store.save({"width": 24, "height": 14, "weather": False,
                          "walls": [{"id": "w1", "pts": [[7, 3], [17, 3], [17, 11], [7, 11], [7, 3]]},
                                    {"id": "w2", "pts": [[12, 3], [12, 11]]}],
                          "rooms": [{"id": "r1", "name": "Küche", "room_id": "kueche", "x": 9.5, "y": 7},
                                    {"id": "r2", "name": "Wohnzimmer", "room_id": "wohnen", "x": 14.5, "y": 7}],
                          "openings": [], "devices": {},
                          "loads": [{"id": "l1", "x": 9, "y": 5, "kind": "appliance", "name": "Kühlschrank", "board": board_id},
                                    {"id": "l2", "x": 10.5, "y": 9.5, "kind": "appliance", "name": "Waschmaschine"}]})


def loads_now():
    """The loads of all floors as stored right now, by id."""
    return {ld["id"]: ld for f in floorplan_store.floors(floorplan_store.get()) for ld in f.get("loads", [])}


def wait_store(page, check, seconds=4.0):
    """Poll the stored plan until check(loads) holds – the editor saves a moment after the gesture."""
    for _ in range(int(seconds * 10)):
        if check(loads_now()):
            return True
        page.wait_for_timeout(100)
    return False


def run(p, engine, name, **ctx_args):
    """One pass of the pinboard in one browser; deviations end up in problems."""
    memos_store.MEMOS_FILE.unlink(missing_ok=True)
    browser = getattr(p, engine).launch()
    ctx = browser.new_context(**ctx_args)
    ui.detail_view(ctx)
    ctx.add_cookies([{"name": auth.COOKIE, "value": token, "url": BASE}])
    page = ctx.new_page()
    errs = []
    page.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto(BASE + "/#memos")

    # empty: one way to start – the shopping list
    page.wait_for_selector('.empty [data-m="shopping"]', timeout=20000)
    if page.locator("#memoBtn .memo-count").is_visible():
        problems.append(f"{name}: the count in the top bar shows without anything new")
    page.screenshot(path=str(SHOTS / f"memos-{name}-1-leer.png"))
    page.click('.empty [data-m="shopping"]')
    page.wait_for_selector(".sheet #mbName")
    if page.input_value(".sheet #mbName") != "Einkauf" or page.get_attribute('.sheet [data-layout="shopping"]', "aria-pressed") != "true":
        problems.append(f"{name}: the shopping list does not start with its name and layout")
    page.click(".sheet .sheet-foot .btn.primary")
    page.wait_for_function("() => location.hash.indexOf('#memos?board=') === 0")
    page.wait_for_selector("#memoBoard .memo-input")
    shop = memos_store.get()["boards"][0]["id"]

    # several items in one line, in their order; script text stays text
    page.fill("#memoBoard .memo-input", "Milch, Eier; Brot")
    page.press("#memoBoard .memo-input", "Enter")
    page.wait_for_function("() => document.querySelectorAll('#memoBoard .memo-row').length === 3")
    if page.evaluate(LABELS_JS) != ["Milch", "Eier", "Brot"]:
        problems.append(f"{name}: items of one line not in their order: {page.evaluate(LABELS_JS)}")
    page.fill("#memoBoard .memo-input", '<img src=x onerror="window.hacked=1">Kekse')
    page.press("#memoBoard .memo-input", "Enter")
    page.wait_for_function("() => document.querySelectorAll('#memoBoard .memo-row').length === 4")
    if page.locator("#memoBoard img").count() or page.evaluate("() => !!window.hacked"):
        problems.append(f"{name}: the text of an entry is interpreted as HTML")
    # tick off, remove the done ones, put it back from "Zuletzt"
    page.click('#memoBoard .memo-row:has-text("Eier") .memo-check')
    spinning = page.evaluate("() => new Promise(r => requestAnimationFrame(() => r(document.querySelectorAll('#memoBoard .memo-check.tap-busy').length)))")
    if spinning > 1:
        problems.append(f"{name}: ticking off one item shows the busy ring on {spinning} items")
    page.wait_for_selector("#memoBoard details.memo-done")
    for _ in range(40):                          # the tick shows at once, the server saves a moment later
        if any(c["done"] for c in memos_store.board_of(memos_store.get(), shop)["cards"] if c["text"] == "Eier"):
            break
        page.wait_for_timeout(100)
    else:
        problems.append(f"{name}: ticking off is not saved")
    page.click("#memoBoard details.memo-done summary")
    page.click('#memoBoard [data-m="clear"]')
    page.wait_for_selector("#memoBoard details.memo-done", state="detached")
    page.wait_for_selector('#memoBoard .memo-recent [data-text="Eier"]')
    page.screenshot(path=str(SHOTS / f"memos-{name}-2-einkauf.png"), full_page=True)
    page.click('#memoBoard .memo-recent [data-text="Eier"]')
    page.wait_for_selector('#memoBoard .memo-row:has-text("Eier")')
    if page.evaluate(WIDE_JS):
        problems.append(f"{name}: the shopping list is wider than the screen")

    # what another browser writes: a number in the top bar and on the tile – seen once the board is open
    page.click('[data-m="back"]')
    page.wait_for_selector(f'.memo-tile[data-open="{shop}"]')
    post_as_other(page, shop, "Butter")
    try:
        page.wait_for_function("() => { const c = document.querySelector('#memoBtn .memo-count'); return c && !c.hidden && c.textContent === '1' }",
                               timeout=8000)
    except Exception:
        problems.append(f"{name}: what another browser wrote is not counted in the top bar (live message?)")
    if "1 neu" not in (page.text_content(f'.memo-tile[data-open="{shop}"]') or ""):
        problems.append(f"{name}: the tile does not count what is new")
    if "1 neu" not in (page.get_attribute("#memoBtn", "aria-label") or ""):
        problems.append(f"{name}: the button in the top bar does not say what is new")
    page.screenshot(path=str(SHOTS / f"memos-{name}-3-neu.png"))
    page.click(f'.memo-tile[data-open="{shop}"]')
    page.wait_for_selector('#memoBoard .memo-row:has-text("Butter") .badge')
    page.wait_for_function("() => document.querySelector('#memoBtn .memo-count').hidden")

    # a notes board: a note that becomes private with a PIN
    page.click('[data-m="back"]')
    page.click('[data-m="new"]')
    page.wait_for_selector(".sheet #mbName")
    page.fill(".sheet #mbName", "Familie")
    page.click('.sheet [data-layout="notes"]')
    page.wait_for_selector('.sheet [data-layout="notes"][aria-pressed="true"]')
    page.click(".sheet .sheet-foot .btn.primary")
    page.wait_for_function("() => location.hash.indexOf('#memos?board=') === 0 && document.querySelector('.memo-title') && document.querySelector('.memo-title').textContent === 'Familie'")
    page.fill("#memoBoard .memo-input", "Schlüssel liegt beim Nachbarn")
    page.press("#memoBoard .memo-input", "Enter")
    page.wait_for_selector("#memoBoard .memo-note")
    page.click("#memoBoard .memo-note")
    page.wait_for_selector(".sheet #mPriv")
    page.check(".sheet #mPriv")
    page.fill(".sheet #mPin1", PIN)
    page.fill(".sheet #mPin2", PIN)
    page.click(".sheet .sheet-foot .btn.primary")
    page.wait_for_selector(".sheet", state="detached")
    page.wait_for_selector('#memoBoard .memo-note:has-text("Private Notiz")')
    raw = memos_store.MEMOS_FILE.read_text(encoding="utf-8")
    if "Nachbarn" in raw or PIN in raw:
        problems.append(f"{name}: the private note or its PIN stands in plain text in the file")
    page.click("#memoBoard .memo-note")
    page.wait_for_selector(".sheet #mPin")
    page.fill(".sheet #mPin", "falsch")
    before = len(errs)
    page.click(".sheet .sheet-foot .btn.primary")
    page.wait_for_function("() => document.querySelector('.sheet #mErr').textContent.indexOf('PIN') >= 0")
    page.wait_for_timeout(200)
    # the wrong PIN is answered with 403 on purpose – the browser reports that one request, nothing else is dropped
    wrong = [e for e in errs[before:] if "403" in e]
    if len(wrong) > 1:
        problems.append(f"{name}: one wrong PIN gave {len(wrong)} refused requests")
    for e in wrong[:1]:
        errs.remove(e)
    page.fill(".sheet #mPin", PIN)
    page.click(".sheet .sheet-foot .btn.primary")
    page.wait_for_selector(".sheet #mPin", state="detached")
    page.wait_for_selector(".sheet #mText")
    if page.input_value(".sheet #mText") != "Schlüssel liegt beim Nachbarn":
        problems.append(f"{name}: the right PIN does not show the text of the private note")
    page.locator(".sheet").screenshot(path=str(SHOTS / f"memos-{name}-4-privat.png"))
    page.click(".sheet .sheet-foot .btn.ghost:not(.danger)")
    page.wait_for_selector(".sheet", state="detached")

    # a Kanban board: three columns, the page does not grow sideways (the columns scroll)
    page.evaluate("""async () => {
      const b = await HO.api('memos/boards', { method: 'POST', body: { name: 'Haushalt', layout: 'kanban' } })
      await HO.api('memos/boards/' + b.id + '/cards', { method: 'POST', body: { items: [{ text: 'Fenster putzen' }, { text: 'Keller aufräumen' }] } })
      await HO.memos.load()
      location.hash = 'memos?board=' + b.id
    }""")
    page.wait_for_selector("#memoBoard .memo-col .memo-note")
    if page.locator("#memoBoard .memo-col").count() != 3:
        problems.append(f"{name}: the Kanban board does not show its three columns")
    if page.evaluate(WIDE_JS):
        problems.append(f"{name}: the Kanban board makes the page wider than the screen")
    cols = page.evaluate("""() => { const c = document.querySelector('#memoBoard .memo-cols')
      return { bar: c.offsetHeight - c.clientHeight, over: c.scrollWidth - c.clientWidth > 2, r: c.classList.contains('more-r') } }""")
    if cols["bar"] > 0:
        problems.append(f"{name}: the Kanban columns show a scrollbar")
    if cols["over"] != cols["r"]:
        problems.append(f"{name}: the Kanban columns do not fade where they are cut off ({cols})")
    page.screenshot(path=str(SHOTS / f"memos-{name}-5-kanban.png"), full_page=True)

    # floor plan: the washing machine is only a symbol, the fridge carries the shopping list and counts what is new
    plan_with_fridge(shop)
    page.goto(BASE + "/#home")
    page.wait_for_selector('#fpHost .fp-load[data-id="l1"]', timeout=20000)
    if "passive" not in (page.get_attribute('#fpHost .fp-load[data-id="l2"]', "class") or ""):
        problems.append(f"{name}: a load without a device is not drawn as a passive symbol")
    if "memo" not in (page.get_attribute('#fpHost .fp-load[data-id="l1"]', "class") or ""):
        problems.append(f"{name}: the fridge with the shopping list is not drawn as carrying a board")
    post_as_other(page, shop, "Joghurt")
    try:
        page.wait_for_selector('#fpHost .fp-load[data-id="l1"] .fp-badge.count', timeout=8000)
    except Exception:
        problems.append(f"{name}: the fridge does not count what is new on its list")
    page.screenshot(path=str(SHOTS / f"memos-{name}-6-grundriss.png"))
    page.click('#fpHost .fp-load[data-id="l1"]')
    try:
        page.wait_for_selector('.sheet .memo-board.in-sheet .memo-row:has-text("Joghurt")', timeout=8000)
        size = page.evaluate("""() => { const s = document.querySelector('.sheet')
          return { xl: s.classList.contains('xl'), w: s.getBoundingClientRect().width, vw: innerWidth } }""")
        if not size["xl"] or size["w"] > size["vw"] + 1 or (size["vw"] >= 1100 and size["w"] < 900):
            problems.append(f"{name}: the board opened from the plan is not the large dialog ({size})")
        page.locator(".sheet").screenshot(path=str(SHOTS / f"memos-{name}-7-liste-im-grundriss.png"))
        page.click(".sheet .sheet-foot .btn.primary")
        page.wait_for_selector(".sheet", state="detached")
    except Exception:
        problems.append(f"{name}: a tap on the fridge does not open its shopping list")
    if name == "desktop":   # the tooltip is for the mouse: it lists what is still open on the board (since 0.37)
        page.hover('#fpHost .fp-load[data-id="l1"]')
        try:
            page.wait_for_selector("#fpHost .fp-tip:not(.hidden)", timeout=4000)
            tip = page.text_content("#fpHost .fp-tip") or ""
            if "offen" not in tip or "Joghurt" not in tip or "weitere" not in tip:
                problems.append(f"{name}: the tooltip of the fridge does not list the open entries ({tip!r})")
            page.screenshot(path=str(SHOTS / f"memos-{name}-7b-tooltip.png"))
        except Exception:
            problems.append(f"{name}: no tooltip over the fridge")
        page.mouse.move(2, 2)

    # editor: boards on no Objekt wait under "Nicht verknüpft"; one is dragged (mouse) or tapped and the Objekt tapped
    # (phone) onto the washing machine, "Trennen" gives it back, put on empty space it brings a new Objekt along
    ids = {b["name"]: b["id"] for b in memos_store.get()["boards"]}
    page.evaluate("() => { location.hash = 'settings?tab=plan' }")   # since 0.40 the editor is a tab of the system page
    page.wait_for_selector(".fp-tray [data-arm-board]")
    page.evaluate("() => document.querySelector('#planEditor').scrollIntoView({ block: 'start' })")
    head = page.locator('.fp-tray h4:has-text("Nicht verknüpft")').text_content() or ""
    if "(2)" not in head or page.locator(f'.fp-tray [data-arm-board="{ids["Einkauf"]}"]').count():
        problems.append(f"{name}: \"Nicht verknüpft\" does not list exactly the two boards on no Objekt ({head})")
    to_screen = lambda x, y: page.evaluate("""([x, y]) => { const m = document.querySelector('#planEditor svg.fp-svg').getScreenCTM()
        return [m.a * x + m.e, m.d * y + m.f] }""", [x, y])  # noqa: E731

    def put(bid, sel=None, at=None, shot=None):
        """Put a board of the tray onto an Objekt (sel) or a place of the plan (at): dragged with the mouse on the
        desktop, tapped and then the target tapped on the phone."""
        chip = f'.fp-tray [data-arm-board="{bid}"]'
        if name == "desktop":
            # plan and bar in view (a click on "Trennen" before scrolled the page to the panel; since 0.40 the bar
            # stands below the hint line – its lower edge decides)
            page.evaluate("() => document.querySelector('#planEditor .fp-tray').scrollIntoView({ block: 'end' })")
            a = page.locator(chip).bounding_box()
            if sel:
                b = page.locator(sel).bounding_box()
                tx, ty = b["x"] + b["width"] / 2, b["y"] + b["height"] / 2
            else:
                tx, ty = to_screen(*at)
            page.mouse.move(a["x"] + a["width"] / 2, a["y"] + a["height"] / 2)
            page.mouse.down()
            page.mouse.move(tx, ty + 40, steps=8)
            page.mouse.move(tx + 4, ty + 4, steps=4)
            if sel and not page.locator(sel + ".merge").count():
                problems.append(f"{name}: dragging a board does not mark the Objekt it snaps onto")
            if shot:
                page.screenshot(path=str(SHOTS / f"memos-{name}-{shot}.png"))
            page.mouse.up()
        else:
            page.click(chip)
            page.wait_for_selector(chip + ".armed")
            if sel:
                page.click(sel)
            else:
                page.evaluate("() => document.querySelector('#planEditor svg.fp-svg').scrollIntoView({ block: 'center' })")
                page.mouse.click(*to_screen(*at))

    washer = '#planEditor .fp-load[data-id="l2"]'
    put(ids["Haushalt"], sel=washer, shot="8-ziehen")
    if not wait_store(page, lambda loads: loads.get("l2", {}).get("board") == ids["Haushalt"]):
        problems.append(f"{name}: the board does not hang on the washing machine after putting it there")
    try:
        page.wait_for_selector('.fp-panel [data-act="unlinkBoard"]', timeout=5000)
        if "(1)" not in (page.locator('.fp-tray h4:has-text("Nicht verknüpft")').text_content() or ""):
            problems.append(f"{name}: a linked board stays in \"Nicht verknüpft\"")
        page.screenshot(path=str(SHOTS / f"memos-{name}-9-verknuepft.png"))
        page.click('.fp-panel [data-act="unlinkBoard"]')
        if not wait_store(page, lambda loads: "board" not in loads.get("l2", {"board": 1})):
            problems.append(f"{name}: \"Trennen\" does not take the board off the Objekt")
        page.wait_for_selector('.fp-tray h4:has-text("Nicht verknüpft (2)")', timeout=5000)
    except Exception:
        problems.append(f"{name}: the panel of the Objekt offers no \"Trennen\" for its board, or the tray does not follow")
    put(ids["Familie"], at=(20, 12))
    if not wait_store(page, lambda loads: any(ld.get("board") == ids["Familie"] and ld["id"] not in ("l1", "l2")
                                            and ld.get("name") == "Familie" for ld in loads.values())):
        problems.append(f"{name}: a board put on empty space brings no new Objekt along")
    page.evaluate("() => { location.hash = 'home' }")
    page.wait_for_selector("#fpHost .fp-svg")

    # since 0.37: the key figure "Pinnwand" on the home page opens the pinboard; the button of the top bar is pressed
    # there and leads back to the page before; a board is hung on an Objekt from its own dialog
    try:
        page.wait_for_selector('#infoBox .stat-memo[data-act="memos"]', timeout=5000)
        if "offen" not in (page.text_content("#infoBox .stat-memo") or ""):
            problems.append(f"{name}: the key figure of the pinboard does not say what is open")
        page.locator("#infoBox .hero-info").screenshot(path=str(SHOTS / f"memos-{name}-10-kennzahl.png"))
        page.click("#infoBox .stat-memo")
        page.wait_for_function("() => location.hash === '#memos'", timeout=5000)
    except Exception:
        problems.append(f"{name}: no key figure of the pinboard on the home page, or a tap does not open it")
        page.evaluate("() => { location.hash = 'memos' }")
    page.wait_for_selector('#memoBtn[aria-pressed="true"]')
    page.evaluate("id => { location.hash = 'memos?board=' + id }", ids["Haushalt"])
    page.wait_for_selector('[data-m="menu"]')
    page.click('[data-m="menu"]')
    page.click('.menu-list button:has-text("Bearbeiten")')
    try:
        page.wait_for_selector('.sheet #mbLoad option[value="load:l2"]', state="attached", timeout=6000)
        page.select_option(".sheet #mbLoad", "load:l2")
        page.locator(".sheet").screenshot(path=str(SHOTS / f"memos-{name}-11-im-grundriss.png"))
        page.click(".sheet .sheet-foot .btn.primary")
        page.wait_for_selector(".sheet", state="detached")
        if not wait_store(page, lambda loads: loads.get("l2", {}).get("board") == ids["Haushalt"]):
            problems.append(f"{name}: choosing the washing machine in the board dialog does not hang the board on it")
    except Exception:
        problems.append(f"{name}: the board dialog offers no Objekt of the floor plan")
        if page.locator(".sheet").count():
            page.locator(".sheet").screenshot(path=str(SHOTS / f"memos-{name}-11-fehler.png"))
            page.click('.sheet .sheet-foot button:has-text("Abbrechen")')
            page.wait_for_selector(".sheet", state="detached")
    page.click("#memoBtn")
    try:
        page.wait_for_function("() => location.hash === '#home'", timeout=5000)
        page.wait_for_selector('#memoBtn[aria-pressed="false"]')
    except Exception:
        problems.append(f"{name}: the button of the pinboard does not lead back to the page before")

    print(f"{name}: console errors: {len(errs)}")
    problems.extend(f"{name} Konsole: {e}" for e in errs)
    browser.close()


with sync_playwright() as p:
    for engine, name, args in ui.runs(p):
        run(p, engine, name, **args)

server.should_exit = True
print("\n".join(problems) if problems else "UI OK – no problems, no console errors")
