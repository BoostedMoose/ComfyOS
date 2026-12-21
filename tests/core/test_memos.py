"""ComfyOS – pinboard "Pinnwand" (memos_store.py, api/memos.py, since 0.35).

    1  store: checked and limited (ids, layouts, colours, dates, lengths, counts); cleaning twice gives the same
    2  routes: only signed in; folders, boards of every layout, entries, order, ticking off, clearing; errors 4xx;
       a change goes to the open pages without content and never to plugins
    3  shopping list: several items at once, in their order on top, suggestions without doubles
    4  Kanban: new entries in the first column, moving, a removed column hands its entries to the first
    5  private notes: no text and no PIN in the file, the answers or the log; the PIN reads, changes and unlocks;
       wrong PINs are slowed down per note and logged as a security event
    6  outdated format: not converted, shown as outdated, replaced by the next change
    7  push (Pro): a browser learns its subscription; switching on needs Pro, switching off never; one bundled message,
       not to the writer, not to browsers that switched it off, never the text of a private note; nothing from a board
       without push or in Basic
    8  backup, demo, floor plan: memos.json is a backup file; the demo writes its own and sends no push; a load of the
       floor plan keeps a board with a checked id – since 0.35.1 also next to a device

    python tests/core/test_memos.py [path-to-comfyos]
"""
import base64
import json
import os
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))   # tests/ – shared scaffolding (support)
from support import boot  # noqa: E402

ROOT, tmp = boot.isolate("memos")

from app import (auth, backup_store, core, demo, entitlements as ents, events, floorplan_store as fps,  # noqa: E402
                 main, memos_store as ms, push)
from app.paths import ensure_dirs  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

ensure_dirs()
PIN = "Lampe" + "-7Q"                 # put together at run time (tools/check_secrets.py); no digits a time stamp could hold
SECRET_TEXT = "Code vom Fahrradschloss: " + "9" * 4


def code(r, expected=200):
    """Check the status of an answer and return its JSON."""
    assert r.status_code == expected, (r.request.method, r.request.url.path, r.status_code, r.text[:300])
    return r.json() if r.content else None


# 1) Store: everything checked and limited
raw = {"version": 1, "rev": "x", "folders": [{"id": "../etc", "name": "  A   B  "}, {"id": "f1", "name": ""}, "kein objekt"],
       "boards": [{"id": "b1", "name": "x" * 500, "layout": "mindmap", "folder": "f-unbekannt",
                   "cards": [{"id": "n1", "text": "a\r\n\r\n\r\n\r\nb", "color": "#ff0000", "due": "2027-02-30", "done": "ja",
                              "dev": "<script>", "lock": {"salt": "zz", "nonce": "1", "data": "x"}, "created": float("nan")},
                             {"id": "n1", "title": "doppelt"}] + [{"text": f"t{i}"} for i in range(ms.MAX_CARDS + 5)]},
                  {"id": "b2", "layout": "kanban", "columns": [{"id": "c1"}] * (ms.MAX_COLUMNS + 3)}],
       "devices": {"BAD!": {"sub": "x"}, "abcd1234": {"sub": "s" * 99, "push": 0}}}
data = ms.clean(raw)
f0, f1 = data["folders"]
assert ms.valid_id(f0["id"]) and f0["id"] != "../etc" and f0["name"] == "A B" and f1 == {"id": "f1", "name": "Ordner"}
b1, b2 = data["boards"]
assert b1["layout"] == "list" and len(b1["name"]) == ms.MAX_NAME and b1["folder"] == "" and len(b1["cards"]) == ms.MAX_CARDS
c1, c2 = b1["cards"][:2]
assert c1["text"] == "a\n\nb" and c1["color"] == "" and c1["due"] == "" and c1["done"] is False and c1["dev"] == "" \
    and "lock" not in c1 and c1["created"] == 0.0
assert c2["id"] != "n1" and ms.valid_id(c2["id"]), "two entries with the same id"
assert len(b2["columns"]) == ms.MAX_COLUMNS and len({c["id"] for c in b2["columns"]}) == ms.MAX_COLUMNS
assert data["devices"] == {"abcd1234": {"sub": "s" * 24, "push": True}} and data["rev"] == 0
assert ms.clean(json.loads(json.dumps(data))) == data, "cleaning twice gives something else"
assert ms.clean(None) == ms.clean([]) == {"version": 1, "rev": 0, "folders": [], "boards": [], "devices": {}}
print("1 store: ids, layouts, colours, dates, texts, columns, devices and counts checked and limited; cleaning is stable")

# 2) Routes: signed in only, folders, boards, entries, order, ticking off; live message without content, not to plugins
heard = []
real_publish = core.publish


def listen(msg, to_plugins=True):
    """Record what goes to the open pages (and whether plugins would hear it)."""
    heard.append((msg, to_plugins))
    return real_publish(msg, to_plugins=to_plugins)


core.publish = listen
ROUTES = [("GET", "/api/memos"), ("POST", "/api/memos/folders"), ("PUT", "/api/memos/folders/f1"),
          ("DELETE", "/api/memos/folders/f1"), ("PUT", "/api/memos/order"), ("POST", "/api/memos/boards"),
          ("PUT", "/api/memos/boards/b1"), ("DELETE", "/api/memos/boards/b1"), ("POST", "/api/memos/boards/b1/cards"),
          ("PUT", "/api/memos/boards/b1/cards/n1"), ("DELETE", "/api/memos/boards/b1/cards/n1"),
          ("POST", "/api/memos/boards/b1/clear"), ("POST", "/api/memos/boards/b1/cards/n1/open"), ("PUT", "/api/memos/device")]
ms.MEMOS_FILE.unlink(missing_ok=True)
ms.BUNDLE_SECONDS = 1.0             # long enough for three requests (one of them derives a key from a PIN)

with TestClient(main.app) as client:
    for method, url in ROUTES:
        assert client.request(method, url, json={}).status_code == 401, f"{method} {url} reachable without login"
    assert not ms.MEMOS_FILE.exists()
    client.cookies.set(auth.COOKIE, auth.create_session("test"))

    d = code(client.get("/api/memos?dev=abcd1234"))
    assert d["boards"] == [] and d["folders"] == [] and d["outdated"] is False and d["me"] == {"push": True, "linked": False}
    fam = code(client.post("/api/memos/folders", json={"name": "Familie"}))
    code(client.put(f"/api/memos/folders/{fam['id']}", json={"name": "Wir"}))
    code(client.put("/api/memos/folders/gibtsnicht", json={"name": "x"}), 404)
    code(client.post("/api/memos/folders", json={"name": ""}), 422)
    code(client.post("/api/memos/folders", json={"name": "x" * 81}), 422)
    boards = {}
    for name, layout, folder in (("Einkauf", "shopping", ""), ("Nachrichten", "notes", fam["id"]),
                                 ("Haushalt", "kanban", fam["id"]), ("Ideen", "list", "")):
        heard.clear()
        b = code(client.post("/api/memos/boards", json={"name": name, "layout": layout, "folder": folder}))
        assert b["layout"] == layout and b["folder"] == folder and b["notify"] is True
        assert heard == [({"type": "memos", "board": b["id"], "dev": ""}, False)], heard
        boards[layout] = b
    assert [c["name"] for c in boards["kanban"]["columns"]] == list(ms.KANBAN_START)
    code(client.post("/api/memos/boards", json={"name": "x", "layout": "mindmap"}), 422)

    note = boards["notes"]["id"]
    heard.clear()
    made = code(client.post(f"/api/memos/boards/{note}/cards", json={"items": [{"title": "Handwerker", "text": "Kommt Dienstag",
                                                                               "color": "s3", "due": "2027-01-12"}], "dev": "abcd1234"}))
    card = made["cards"][0]
    assert card["title"] == "Handwerker" and card["color"] == "s3" and card["due"] == "2027-01-12" and card["dev"] == "abcd1234"
    assert heard == [({"type": "memos", "board": note, "dev": "abcd1234"}, False)], "the live message carries content or reaches plugins"
    code(client.post(f"/api/memos/boards/{note}/cards", json={"items": [{"text": "   "}]}), 400)
    code(client.post(f"/api/memos/boards/{note}/cards", json={"items": []}), 422)
    code(client.post(f"/api/memos/boards/{note}/cards", json={"items": [{"text": "x" * 4001}]}), 422)
    code(client.post("/api/memos/boards/gibtsnicht/cards", json={"items": [{"text": "x"}]}), 404)
    code(client.post(f"/api/memos/boards/{note}/cards", json={"items": [{"text": "x"}], "dev": "<b>" * 9}), 422)
    upd = code(client.put(f"/api/memos/boards/{note}/cards/{card['id']}", json={"pinned": True, "done": True, "color": "zz"}))
    assert upd["pinned"] is True and upd["done"] is True and upd["color"] == "s3"
    code(client.put(f"/api/memos/boards/{note}/cards/{card['id']}", json={"title": "", "text": ""}), 400)
    code(client.put(f"/api/memos/boards/{note}/cards/gibtsnicht", json={"done": True}), 404)
    second = code(client.post(f"/api/memos/boards/{note}/cards", json={"items": [{"text": "Zweite"}]}))["cards"][0]
    code(client.put(f"/api/memos/boards/{note}/cards/{card['id']}", json={"before": second["id"]}))
    assert [c["id"] for c in ms.board_of(ms.get(), note)["cards"]] == [card["id"], second["id"]]
    code(client.put(f"/api/memos/boards/{note}/cards/{card['id']}", json={"before": ""}))
    assert [c["id"] for c in ms.board_of(ms.get(), note)["cards"]] == [second["id"], card["id"]]
    assert code(client.post(f"/api/memos/boards/{note}/clear"))["removed"] == 1
    code(client.delete(f"/api/memos/boards/{note}/cards/{second['id']}"))
    assert ms.board_of(ms.get(), note)["cards"] == []

    ids = [b["id"] for b in boards.values()]
    code(client.put("/api/memos/order", json={"boards": list(reversed(ids)) + ["unbekannt"], "folders": []}))
    assert [b["id"] for b in ms.get()["boards"]] == list(reversed(ids))
    code(client.put(f"/api/memos/boards/{boards['list']['id']}", json={"name": "Neu", "folder": fam["id"], "notify": False}))
    code(client.delete(f"/api/memos/folders/{fam['id']}"))
    assert all(b["folder"] == "" for b in ms.get()["boards"]), "a deleted folder took its boards along"
    rev = ms.get()["rev"]
    code(client.delete(f"/api/memos/boards/{boards['list']['id']}"))
    code(client.delete(f"/api/memos/boards/{boards['list']['id']}"), 404)
    assert ms.get()["rev"] == rev + 1, "a refused change was saved"
    print("2 routes: only signed in; folders, boards of every layout, entries, order, ticking off, clearing; "
          "errors 4xx; live message without content and never to plugins")

    # 3) Shopping list: several at once, in their order on top, suggestions without doubles
    shop = boards["shopping"]["id"]
    code(client.post(f"/api/memos/boards/{shop}/cards", json={"items": [{"text": t} for t in ("Milch", "Eier")]}))
    code(client.post(f"/api/memos/boards/{shop}/cards", json={"items": [{"text": t} for t in ("Brot", "milch", "Butter")]}))
    b = ms.board_of(ms.get(), shop)
    assert [c["text"] for c in b["cards"]] == ["Brot", "milch", "Butter", "Milch", "Eier"]
    assert b["recent"] == ["Brot", "milch", "Butter", "Eier"], b["recent"]
    big = code(client.post(f"/api/memos/boards/{shop}/cards", json={"items": [{"text": f"Ding {i}"} for i in range(ms.MAX_ADD)]}))
    assert len(big["cards"]) == ms.MAX_ADD and len(ms.board_of(ms.get(), shop)["recent"]) == ms.MAX_RECENT
    code(client.post(f"/api/memos/boards/{shop}/cards", json={"items": [{"text": "x"}] * (ms.MAX_ADD + 1)}), 422)
    print("3 shopping list: several items in one go, in their order on top, suggestions without doubles and limited")

    # 4) Kanban: first column, moving, removing a column
    kb = boards["kanban"]
    open_, doing, done_ = (c["id"] for c in kb["columns"])
    a = code(client.post(f"/api/memos/boards/{kb['id']}/cards", json={"items": [{"text": "Fenster"}]}))["cards"][0]
    assert a["col"] == open_
    code(client.put(f"/api/memos/boards/{kb['id']}/cards/{a['id']}", json={"col": doing}))
    code(client.put(f"/api/memos/boards/{kb['id']}/cards/{a['id']}", json={"col": "gibtsnicht"}))
    assert ms.card_of(ms.board_of(ms.get(), kb["id"]), a["id"])["col"] == doing
    out = code(client.put(f"/api/memos/boards/{kb['id']}", json={"columns": [{"id": open_, "name": "Offen"},
                                                                             {"id": done_, "name": "Fertig"}, {"name": "Neu"}]}))
    assert [c["name"] for c in out["columns"]] == ["Offen", "Fertig", "Neu"] and out["cards"][0]["col"] == ""
    code(client.put(f"/api/memos/boards/{kb['id']}", json={"columns": []}), 400)
    code(client.put(f"/api/memos/boards/{kb['id']}", json={"columns": [{"name": "x"}] * (ms.MAX_COLUMNS + 1)}), 422)
    print("4 Kanban: new entries in the first column, moving checked, a removed column hands its entries to the first")

    # 5) Private notes
    note = boards["notes"]["id"]
    priv = code(client.post(f"/api/memos/boards/{note}/cards", json={"items": [{"title": "Tresor", "text": SECRET_TEXT, "pin": PIN}]}))["cards"][0]
    assert priv["locked"] is True and priv["text"] == "" and "lock" not in priv
    stored = ms.MEMOS_FILE.read_text(encoding="utf-8")
    listing = client.get("/api/memos").text
    for where, text in (("file", stored), ("list", listing)):
        assert SECRET_TEXT not in text and "Fahrradschloss" not in text and PIN not in text, f"private text or PIN in the {where}"
    assert "Tresor" in listing, "the title of a private note stays readable"
    url = f"/api/memos/boards/{note}/cards/{priv['id']}"
    assert code(client.post(url + "/open", json={"pin": PIN}))["text"] == SECRET_TEXT
    code(client.post(url + "/open", json={"pin": ""}), 422)
    code(client.put(url, json={"text": "ohne PIN"}), 403)
    code(client.put(url, json={"text": "Neuer Code", "pin": PIN}))
    assert code(client.post(url + "/open", json={"pin": PIN}))["text"] == "Neuer Code"
    code(client.put(url, json={"pinned": True}))          # what is not content needs no PIN
    for _ in range(ms.FAILS_PER_LOCK - 1):
        code(client.post(url + "/open", json={"pin": "0000"}), 403)
    assert code(client.post(url + "/open", json={"pin": PIN}))["text"] == "Neuer Code", "four wrong PINs block already"
    for _ in range(ms.FAILS_PER_LOCK):
        client.post(url + "/open", json={"pin": "0000"})
    blocked = client.post(url + "/open", json={"pin": PIN})
    assert blocked.status_code == 429 and ms.locked_for(priv["id"]) > 0, blocked.text
    assert any(e["type"] == "security" and "Pinnwand" in e["message"] for e in events.recent(50)), "no security event"
    ms._fails.clear()
    plain = code(client.post(f"/api/memos/boards/{note}/cards", json={"items": [{"text": "Bald privat"}]}))["cards"][0]
    code(client.put(f"/api/memos/boards/{note}/cards/{plain['id']}", json={"lock": True, "pin": "12"}), 400)
    assert code(client.put(f"/api/memos/boards/{note}/cards/{plain['id']}", json={"lock": True, "pin": PIN}))["locked"] is True
    code(client.put(f"/api/memos/boards/{note}/cards/{plain['id']}", json={"lock": False, "pin": "0000"}), 403)
    back = code(client.put(f"/api/memos/boards/{note}/cards/{plain['id']}", json={"lock": False, "pin": PIN}))
    assert back["text"] == "Bald privat" and not back.get("locked")
    code(client.delete(url))                              # a forgotten PIN: deleting is the way out
    log = json.dumps(events.recent(200), ensure_ascii=False)
    assert PIN not in log and "Neuer Code" not in log and SECRET_TEXT not in log, "PIN or private text in the event log"
    print("5 private notes: no text and no PIN in file, list and log; the PIN reads, changes and unlocks; "
          "wrong PINs blocked per note and logged")

    # 6) Outdated format: not converted, shown, replaced by the next change
    keep = ms.MEMOS_FILE.read_bytes()
    ms.MEMOS_FILE.write_text(json.dumps({"version": 99, "boards": [{"id": "alt", "name": "Alt"}]}), encoding="utf-8")
    d = code(client.get("/api/memos"))
    assert d["outdated"] is True and d["boards"] == []
    code(client.post("/api/memos/boards", json={"name": "Frisch"}))
    d = code(client.get("/api/memos"))
    assert d["outdated"] is False and [b["name"] for b in d["boards"]] == ["Frisch"]
    ms.MEMOS_FILE.write_bytes(keep)
    print("6 outdated format: not converted, shown as outdated, replaced by the next change")

    # 7) Push (Pro)
    sent = []

    def b64(n: int) -> str:
        """Random base64url of n bytes (a key as a browser sends it)."""
        return base64.urlsafe_b64encode(os.urandom(n)).rstrip(b"=").decode()

    push.available = lambda: True
    push.sender = lambda s, payload, pem: sent.append((s["endpoint"], json.loads(payload))) or 201
    eps = {name: f"https://fcm.googleapis.com/fcm/send/{name}" for name in ("writer", "reader", "quiet", "other")}
    for name, ep in eps.items():
        push.subscribe({"endpoint": ep, "keys": {"p256dh": b64(65), "auth": b64(16)}}, name)
    devs = {"writer": "aaaa1111", "reader": "bbbb2222", "quiet": "cccc3333"}

    ents.use_plan("basic", enforce=True)
    for name, dev in devs.items():                      # linking works in Basic: it switches nothing on
        assert code(client.put("/api/memos/device", json={"dev": dev, "endpoint": eps[name]}))["linked"] is True
    code(client.put("/api/memos/device", json={"dev": devs["reader"], "push": True}), 402)
    assert code(client.put("/api/memos/device", json={"dev": devs["quiet"], "push": False}))["push"] is False
    code(client.put("/api/memos/device", json={"dev": "x"}), 422)
    assert code(client.put("/api/memos/device", json={"dev": "dddd4444", "endpoint": "https://fcm.googleapis.com/fcm/send/fremd"}))["linked"] is False
    note = boards["notes"]["id"]
    code(client.post(f"/api/memos/boards/{note}/cards", json={"items": [{"text": "In Basic"}], "dev": devs["writer"]}))
    time.sleep(ms.BUNDLE_SECONDS + 0.4)
    assert sent == [] and not ms._pending, "Basic sent a push message of the pinboard"

    ents.use_plan("pro")
    code(client.put("/api/memos/device", json={"dev": devs["reader"], "push": True}))
    for text in ("Müll raus", "Paket abholen"):
        code(client.post(f"/api/memos/boards/{note}/cards", json={"items": [{"text": text}], "dev": devs["writer"]}))
    code(client.post(f"/api/memos/boards/{note}/cards", json={"items": [{"title": "Geheim", "text": SECRET_TEXT, "pin": PIN}],
                                                              "dev": devs["writer"]}))
    for _ in range(100):
        if sent:
            break
        time.sleep(0.05)
    time.sleep(0.2)
    got = {ep.rsplit("/", 1)[1]: msg for ep, msg in sent}
    assert set(got) == {"reader", "other"}, f"push went to {sorted(got)} (not to the writer, not to the quiet one)"
    msg = got["reader"]
    assert msg["title"] == "Nachrichten" and msg["url"] == f"/#memos?board={note}", msg
    assert "Müll raus" in msg["body"] and "Paket abholen" in msg["body"] and "Neue private Notiz" in msg["body"]
    assert SECRET_TEXT not in json.dumps(sent, ensure_ascii=False) and "Geheim" not in msg["body"]
    sent.clear()
    code(client.put(f"/api/memos/boards/{note}", json={"notify": False}))
    code(client.post(f"/api/memos/boards/{note}/cards", json={"items": [{"text": "Leise"}], "dev": devs["writer"]}))
    time.sleep(ms.BUNDLE_SECONDS + 0.4)
    assert sent == [], "a board without push sent a message"
    ents.use_plan("basic")
    print("7 push: subscription linked per browser; on only with Pro, off always; one bundled message, not to the writer, "
          "not to browsers that switched it off, no private text; nothing from a quiet board or in Basic")

# 8) Backup, demo, floor plan
assert "memos.json" in backup_store._DATA_FILES
assert all(demo.allowed(m, u) for m, u in ROUTES), "the demo cannot use the pinboard"
real = ms.MEMOS_FILE.read_bytes()
demo.reset()
mark = demo.enter()
try:
    seeded = ms.get()["boards"]
    assert {"Einkauf", "Familie", "Haushalt"} <= {b["name"] for b in seeded} and ms.board_of(ms.get(), "bdemoeinkauf")["layout"] == "shopping"
    ms.add_cards("bdemoeinkauf", [{"text": "Demo-Kaffee"}], "demo1234")
    calls = []
    from app import tasks  # noqa: E402
    keep_fire = tasks.fire
    tasks.fire = lambda *a, **k: calls.append(a)
    try:
        ms.notify(ms.board_of(ms.get(), "bdemoeinkauf"), [{"text": "Demo-Kaffee", "title": ""}], "demo1234")
    finally:
        tasks.fire = keep_fire
    assert calls == [], "the demo started a push message"
    assert (demo.DEMO_DIR / "memos.json").is_file()
    plan = fps.get()
    fridge = [ld for ld in plan.get("loads", []) if ld.get("board") == "bdemoeinkauf"]
    assert fridge and "device_id" not in fridge[0], "the sample home has no fridge with the shopping list"
    # since 0.42 the notes of the family hang on the desk (the view "Spatial" shows the note on it)
    desk = [ld for ld in plan.get("loads", []) if ld.get("board") == "bdemofamilie"]
    assert desk and desk[0].get("furniture") == "desk" and ms.board_of(ms.get(), "bdemofamilie")["name"] == "Familie", \
        "the sample home has no desk with the board of the family"
    # since 0.42 the chores hang on the washing machine in the cellar – another floor – and one is due today (the
    # pinboard on the ring of the day and its lines to another floor in the view "Spatial")
    cellar = [ld for f in plan.get("floors", []) for ld in f.get("loads", []) if ld.get("board") == "bdemohaushalt"]
    chores = ms.board_of(ms.get(), "bdemohaushalt")
    assert cellar and chores["name"] == "Haushalt" and any(c["due"] == time.strftime("%Y-%m-%d") for c in chores["cards"]), \
        "the sample home has no board on another floor with an entry due today"
finally:
    demo.leave(mark)
assert ms.MEMOS_FILE.read_bytes() == real, "the demo touched the real pinboard"
clean = fps.clean({"width": 10, "height": 8, "loads": [
    {"id": "l1", "x": 1, "y": 1, "kind": "appliance", "board": "b0000000001"},
    {"id": "l2", "x": 2, "y": 2, "kind": "appliance", "board": "../../etc"},
    {"id": "l3", "x": 3, "y": 3, "kind": "appliance", "device_id": "dect:plug:1", "board": "b0000000002"},
    {"id": "l4", "x": 4, "y": 4, "kind": "appliance"}]})
by = {ld["id"]: ld for ld in clean["loads"]}
assert by["l1"]["board"] == "b0000000001" and "board" not in by["l2"] and by["l3"]["board"] == "b0000000002" \
    and by["l3"]["device_id"] == "dect:plug:1" and "board" not in by["l4"] and "device_id" not in by["l4"]
print("8 backup file; the demo writes its own memos.json, seeds a shopping list on the fridge and the family board on the desk and sends no push; "
      "a load keeps a board with a checked id, also next to a device (since 0.35.1)")

print("OK test_memos")
