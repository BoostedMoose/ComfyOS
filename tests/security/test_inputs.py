"""ComfyOS – security: input. What happens with oversized, invalid or malicious input of a signed-in user?

Basic protection:
  5   oversized request, missing length, invalid values
Attacks (C = with a valid session):
  C8   injected content: script text in names, forged log lines
  C10b the tile arrangement only writes checked tile ids
  C10c the widget view only writes known widget types, checked ids and limited texts
  C10d the pinboard only writes checked ids, layouts and colours, limited texts and counts; path tricks stay 404
  C10e the watchers only write known types and values, checked ids and device ids, limited texts and numbers
  C10f the heating schedule only takes switching points with HH:MM and 5–30 °C, never NaN or infinity
  C10g the alarm system only writes known signals, modes and light kinds, checked ids and limited numbers; no code
       without the ComfyOS password
  C11 device lock, effects, room variants only for existing devices and rooms

    python tests/security/test_inputs.py [path-to-comfyos]
"""
import json
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))   # tests/ – shared scaffolding (support)
from support.attack import *  # noqa: E402,F401,F403 – app, safeguard and helpers of the security tests

with TestClient(main.app, raise_server_exceptions=False) as client:
    raw = raw_for(client)
    tok, own = login(client)
    settings_store.save_settings(settings_store.load_settings())      # settings.json existiert – C10b vergleicht vorher/nachher

    # ============================================================ Grundschutz (bis 0.19 tests/test_security.py)

    # 5) Input limits: too large, without a length, invalid -> 4xx, never 500 or a stack trace
    r = client.post("/api/flows", content=b"x" * (security.MAX_BODY + 1), headers={"content-type": "application/json"})
    assert r.status_code == 413, r.status_code
    r = client.post("/api/flows", content=iter([b'{"name":', b'"x"}']), headers={"content-type": "application/json"})
    assert r.status_code == 411, r.status_code
    for url, body in (("/api/flows", {"name": ["kein", "text"]}), ("/api/home", {"state": 5}),
                      ("/api/security/hosts", {"hosts": ["a"] * 50})):
        r = client.request("PUT" if "hosts" in url else "POST", url, json=body)
        assert 400 <= r.status_code < 500 and "Traceback" not in r.text, (url, r.status_code, r.text[:200])
    print("5 oversized request 413, chunked without a length 411, invalid input 4xx without a stack trace")

    # C8) Injected content: script text in names stays text; the log stays valid line by line
    auth._fails.clear()
    security._hits.clear()
    f = flows_store.create(XSS + '"><script>alert(1)</script>', [{"id": "b", "type": "play", "x": 0, "y": 0, "config": {"label": XSS}}], [])
    r = raw("GET", "/api/flows", headers=own)
    ct = (r["headers"].get("content-type") or [""])[0]
    check(r["status"] == 200 and ct.startswith("application/json") and json.loads(r["text"]), f"C8 flow list not delivered as JSON: {ct}")
    events.log("system", 'Zeile1\n{"type": "security", "message": "gefälscht"}\r\nZeile3', {"x": "a\nb"})
    logfile = next((Path(os.environ["COMFYOS_HOME"]) / "logs" / "events").glob("*.jsonl"))
    for line in logfile.read_text(encoding="utf-8").splitlines():
        try:
            json.loads(line)
        except ValueError:
            findings.append("C8 Protokollzeile durch eingeschleusten Zeilenumbruch zerbrochen")
            break
    check(not any(e.get("type") == "security" and e.get("message") == "gefälscht" for e in events.recent(50)), "C8 a forged log entry was injected")
    js = "".join(p.read_text(encoding="utf-8") for p in (APP_SRC / "static" / "js").glob("*.js"))
    check(not re.search(r"\.innerHTML\s*=\s*[a-zA-Z_.]*\.(message|detail|name|label)\s*(;|$)", js, re.M), "C8 foreign text is set as HTML without HO.esc")
    check("document.write(" not in js and "eval(" not in js and "new Function(" not in js and "setTimeout('" not in js and 'setTimeout("' not in js,
          "C8 dangerous JavaScript calls in the frontend")
    print("C8 script text in names stays data (JSON, nosniff); the log cannot be forged; no eval/document.write in the frontend")

    # C10b) The tile arrangement under System (0.19.2) writes to settings.json: only checked tile ids, nothing else
    cfg_before = {k: v for k, v in settings_store.load_settings().items() if k != "layout"}
    for cols in ([[".." + "/" * 3 + "etc/passwd"], []], [[XSS], [chr(0)]], [["x" * 5000], []], [["a"] * 300, []],
                 [["homeCard"], ["homeCard"]], [[{"https": True}], []], [["accent_color"], ["plugins"]]):
        r = raw("PUT", "/api/settings/layout", headers={**own, "content-type": "application/json"},
                body=json.dumps({"page": "system", "cols": 2, "columns": cols}).encode())
        check(r["status"] in (200, 400, 422), f"C10b Anordnung {str(cols)[:30]!r} -> {r['status']}")
        cfg = settings_store.load_settings()
        check({k: v for k, v in cfg.items() if k != "layout"} == cfg_before, "C10b the arrangement changes other settings")
        ids = [x for col in cfg.get("layout", {}).get("system", {}).get("2", []) for x in col]
        check(all(re.match(r"^[A-Za-z0-9_:.-]{1,64}$", x) for x in ids) and len(ids) == len(set(ids)) <= settings_store.LAYOUT_MAX_TILES,
              f"C10b arrangement saved unchecked: {ids[:3]}")
    r = raw("PUT", "/api/settings/layout", headers={**own, "content-type": "application/json"},
            body=json.dumps({"page": "../auth", "cols": 2, "columns": [[], []]}).encode())
    check(r["status"] == 422 and set(settings_store.load_settings().get("layout", {})) <= set(settings_store.LAYOUT_PAGES), f"C10b a foreign page was accepted ({r['status']})")
    print("C10b tile arrangement: only checked tile ids for known pages, the other settings stay untouched")

    # C10c) The widget view (0.24) writes to widgets.json: only known widget types, ids by a fixed pattern, limited
    #       texts – whatever is sent, nothing else is written, nothing comes back unchecked, never a 500
    from app import widgets_store as wgs
    hdr_json = {**own, "content-type": "application/json"}
    data_before = {x.name for x in wgs.WIDGETS_FILE.parent.iterdir()} if wgs.WIDGETS_FILE.parent.is_dir() else set()
    cfg_before = dict(settings_store.load_settings())
    evil_id = ".." + "/" * 3 + "auth"
    for pages in ([{"id": evil_id, "name": XSS, "icon": evil_id, "widgets": [{"id": evil_id, "type": "clock", "title": XSS, "style": XSS,
                                                                            "opts": {XSS: 1, "text": XSS, "list": [XSS] * 500, "__proto__": {"x": 1}}}]}],
                  [{"widgets": [{"type": evil_id}, {"type": "../clock"}, {"type": ["clock"]}, None, 7]}],
                  [{"widgets": [{"type": "note", "opts": {"text": "x" * 3000}, "wide": {"x": 1e308, "y": -1e308, "w": "breit", "h": None}}] * 80}],
                  [{"cols": 1e9, "gap": float(10 ** 6), "row": {"a": 1}, "widgets": "viele"}], [[]], [{"widgets": [{"type": "clock", "scale": [1]}]}]):
        r = raw("PUT", "/api/widgets", headers=hdr_json, body=json.dumps({"pages": pages}).encode())
        check(r["status"] in (200, 422), f"C10c Widget-Ansicht {str(pages)[:40]!r} -> {r['status']}")
        stored = wgs.get()
        for pg in stored["pages"]:
            check(re.match(r"^[A-Za-z0-9_-]{1,24}$", pg["id"]) and pg["icon"] in wgs.ICONS and len(pg["name"]) <= 30 and len(pg["widgets"]) <= wgs.MAX_WIDGETS,
                  f"C10c page saved unchecked: {str(pg)[:60]}")
            for wd in pg["widgets"]:
                check(wd["type"] in wgs.TYPES and re.match(r"^[A-Za-z0-9_-]{1,24}$", wd["id"]) and wd["style"] in wgs.STYLES and len(wd["title"]) <= 60
                      and all(re.match(r"^[a-z][a-z0-9_]{0,31}$", k) for k in wd["opts"]) and len(json.dumps(wd["opts"])) < 40_000,
                      f"C10c widget saved unchecked: {str(wd)[:80]}")
    check(dict(settings_store.load_settings()) == cfg_before, "C10c the widget view changes the settings")
    data_after = {x.name for x in wgs.WIDGETS_FILE.parent.iterdir()}
    check(data_after - data_before <= {"widgets.json", "devices.json", "power.json"}, f"C10c foreign files were created: {sorted(data_after - data_before)}")
    r = raw("GET", "/api/widgets", headers=own)
    ct = (r["headers"].get("content-type") or [""])[0]
    check(r["status"] == 200 and ct.startswith("application/json"), f"C10c widget view not delivered as JSON: {ct}")
    print("C10c widget view: only known widget types and checked ids, texts and lists limited, script text stays data, no foreign files")

    # C10d) The pinboard (0.35) writes to memos.json: whatever is sent, only checked ids, layouts, colours and dates,
    #       limited texts and counts; ids in the path never become a file or a key; never a 500
    from app import memos_store as mms
    data_before = {x.name for x in mms.MEMOS_FILE.parent.iterdir()}
    cfg_before = dict(settings_store.load_settings())
    board = mms.add_board("Angriff", "kanban")["id"]
    for m, p, body in (("POST", "/api/memos/boards", {"name": XSS, "layout": "../list", "folder": evil_id}),
                       ("POST", "/api/memos/boards", {"name": XSS, "layout": "list", "folder": evil_id, "id": evil_id}),
                       ("POST", "/api/memos/folders", {"name": XSS * 3}),
                       ("POST", f"/api/memos/boards/{board}/cards", {"items": [{"title": XSS, "text": "x" * 3999, "color": "#f00",
                                                                                "due": "2027-13-45", "col": evil_id, "lock": {"salt": "0" * 32},
                                                                                "id": evil_id}], "dev": "abcd1234"}),
                       ("POST", f"/api/memos/boards/{board}/cards", {"items": [{"text": "x"}] * 31}),
                       ("POST", f"/api/memos/boards/{board}/cards", {"items": "viele"}),
                       ("PUT", f"/api/memos/boards/{board}", {"columns": [{"id": evil_id, "name": XSS}] * 9}),
                       ("PUT", f"/api/memos/boards/{board}", {"columns": [{"id": evil_id, "name": XSS}], "layout": "mindmap"}),
                       ("PUT", f"/api/memos/boards/{board}", {"columns": [{"id": evil_id, "name": XSS}], "folder": evil_id}),
                       ("PUT", "/api/memos/order", {"boards": [evil_id] * 81, "folders": []}),
                       ("PUT", "/api/memos/order", {"boards": [evil_id, board], "folders": [XSS]}),
                       ("PUT", "/api/memos/device", {"dev": evil_id, "endpoint": "file:///etc/passwd", "push": False}),
                       ("PUT", "/api/memos/device", {"dev": "abcd1234", "endpoint": "http://127.0.0.1/" + "x" * 2000})):
        r = raw(m, p, headers=hdr_json, body=json.dumps(body).encode())
        check(r["status"] in (200, 400, 404, 422) and "Traceback" not in r["text"], f"C10d {m} {p[:40]} {str(body)[:40]!r} -> {r['status']}")
    for v in ("..%2f..%2fauth.json", "a" * 3000, "%0d%0aX-Injected:1", ".."):
        for m, p in (("PUT", f"/api/memos/folders/{v}"), ("DELETE", f"/api/memos/folders/{v}"), ("PUT", f"/api/memos/boards/{v}"),
                     ("DELETE", f"/api/memos/boards/{v}"), ("POST", f"/api/memos/boards/{v}/cards"), ("POST", f"/api/memos/boards/{v}/clear"),
                     ("PUT", f"/api/memos/boards/{board}/cards/{v}"), ("DELETE", f"/api/memos/boards/{board}/cards/{v}"),
                     ("POST", f"/api/memos/boards/{board}/cards/{v}/open")):
            security._hits.clear()
            auth._fails.clear()
            r = raw(m, p, headers=hdr_json, body=json.dumps({"name": "x", "pin": "1234", "items": [{"text": "x"}]}).encode())
            check(r["status"] in (404, 405, 422) or (r["status"] < 500 and v == ".."), f"C10d {m} {p[:40]} -> {r['status']}")
    stored = mms.get()
    idok = lambda x: bool(re.match(r"^[A-Za-z0-9_-]{1,24}$", x))   # noqa: E731
    check(all(idok(f["id"]) and len(f["name"]) <= mms.MAX_NAME for f in stored["folders"]), "C10d folder saved unchecked")
    for b in stored["boards"]:
        check(idok(b["id"]) and b["layout"] in mms.LAYOUTS and b["folder"] in {"", *(f["id"] for f in stored["folders"])}
              and len(b["name"]) <= mms.MAX_NAME and len(b["columns"]) <= mms.MAX_COLUMNS and all(idok(c["id"]) for c in b["columns"]),
              f"C10d board saved unchecked: {str(b)[:80]}")
        for c in b["cards"]:
            check(idok(c["id"]) and c["id"] != evil_id and c["color"] in mms.COLORS and c["due"] == "" and len(c["text"]) <= mms.MAX_TEXT
                  and len(c["title"]) <= mms.MAX_TITLE and "lock" not in c and c["col"] in {"", *(col["id"] for col in b["columns"])},
                  f"C10d entry saved unchecked: {str(c)[:80]}")
    check(all(mms.valid_dev(d) and len(v["sub"]) <= 24 for d, v in stored["devices"].items()), "C10d device saved unchecked")
    check(dict(settings_store.load_settings()) == cfg_before, "C10d the pinboard changes the settings")
    data_after = {x.name for x in mms.MEMOS_FILE.parent.iterdir()}
    check(data_after - data_before <= {"memos.json", "devices.json", "power.json"}, f"C10d foreign files were created: {sorted(data_after - data_before)}")
    print("C10d pinboard: only checked ids, layouts, colours and dates, texts and counts limited, path tricks 404, no foreign files")

    # C10e) The watchers (0.36) write to alerts.json: whatever is sent, only known types and values, ids by a fixed pattern,
    #       checked device ids, limited texts and numbers; the built-in watchers keep their type; never a 500
    from app import alerts_store as als
    data_before = {x.name for x in als.ALERTS_FILE.parent.iterdir()}
    cfg_before = dict(settings_store.load_settings())
    for body in ({"rules": [{"id": evil_id, "type": "range", "prop": "humidity", "name": XSS, "above": 70}]},
                 {"rules": [{"id": "heat_low", "type": "range", "prop": "../auth", "delta": 1e6}]},
                 {"rules": [{"type": "alarm", "prop": "temperature"}, {"type": "range", "prop": "__proto__"}]},
                 {"rules": [{"type": "state", "prop": "open", "devices": [evil_id, "a\x00b", "x" * 5000],
                             "exceptions": {evil_id: {"off": True}, "a\nb": {"delta": 2}, "y" * 300: {"hold": 5}}}]},
                 {"rules": [{"type": "range", "prop": "temperature", "below": float(10 ** 300), "kinds": [XSS, "light"] * 6}]},
                 {"rules": [{"type": "range", "prop": "humidity"}] * 61},
                 {"rules": "viele"}, {"rules": [None, 7, [evil_id]]}):
        r = raw("PUT", "/api/alerts/rules", headers=hdr_json, body=json.dumps(body).encode())
        check(r["status"] in (200, 400, 422) and "Traceback" not in r["text"], f"C10e Wächter {str(body)[:40]!r} -> {r['status']}")
    for m, p, body in (("POST", "/api/alerts/dismiss", {"key": evil_id}), ("POST", "/api/alerts/dismiss", {"key": "x" * 3000}),
                       ("POST", "/api/alerts/clear", {"key": evil_id}), ("POST", "/api/alerts/clear", {"key": "x" * 3000, "all": "ja"}),
                       ("PUT", "/api/alerts/device", {"endpoint": "file:///etc/passwd", "push": False}),
                       ("PUT", "/api/alerts/device", {"endpoint": "http://127.0.0.1/" + "x" * 2000, "push": True})):
        r = raw(m, p, headers=hdr_json, body=json.dumps(body).encode())
        check(r["status"] in (200, 404, 422) and "Traceback" not in r["text"], f"C10e {m} {p} {str(body)[:40]!r} -> {r['status']}")
    stored = als.get()
    for rule in stored["rules"]:
        base = als.DEFAULTS.get(rule["id"])
        check(re.match(r"^[A-Za-z0-9_-]{1,24}$", rule["id"]) and rule["type"] in als.TYPES and len(rule["name"]) <= als.MAX_NAME
              and (rule["type"] == base["type"] if base else rule["type"] in als.CUSTOM_TYPES)
              and (rule["prop"] is None or rule["prop"] in als.PROPS or rule["prop"] in als.STATES)
              and set(rule["kinds"]) <= set(als.KINDS) and len(rule["devices"]) <= als.MAX_DEVICES
              and all(als.device_id_ok(d) for d in [*rule["devices"], *rule["exceptions"]])
              and all(v is None or abs(v) <= 200_000 for v in (rule.get("below"), rule.get("above"), rule.get("delta"))),
              f"C10e watcher saved unchecked: {str(rule)[:80]}")
    check(stored["mute"] == [] and len(stored["rules"]) <= als.MAX_RULES, "C10e foreign mutes or too many watchers stored")
    check(dict(settings_store.load_settings()) == cfg_before, "C10e the watchers change the settings")
    data_after = {x.name for x in als.ALERTS_FILE.parent.iterdir()}
    check(data_after - data_before <= {"alerts.json", "devices.json", "power.json"}, f"C10e foreign files were created: {sorted(data_after - data_before)}")
    print("C10e watchers: only known types and values, checked ids and device ids, texts and numbers limited, no foreign files")

    # C10f) The weekly heating schedule writes to routines.json and goes to the thermostats: a switching point outside
    #       5–30 °C, a time that is not HH:MM or a temperature of NaN/infinity is refused with 422 and changes nothing
    from app import routines_store as rts
    rkey = rts.create("Angriff")["key"]
    rts.update_schedule(rkey, [{"room": "r1", "day": 0, "points": [{"time": "06:00", "temp": 20.0}]}])
    routine_before = rts.get(rkey)
    for points in ('[{"time": "06:00", "temp": 95}]', '[{"time": "6", "temp": 20}]',
                   '[{"time": "06:00", "temp": NaN}]', '[{"time": "06:00", "temp": Infinity}]'):
        body = ('{"changes": [{"room": "r1", "day": 0, "points": ' + points + '}]}').encode()
        r = raw("PUT", f"/api/routines/{rkey}/schedule", headers=hdr_json, body=body)
        check(r["status"] == 422 and "Traceback" not in r["text"], f"C10f Heizplan {points[:40]!r} -> {r['status']}")
        check(rts.get(rkey) == routine_before, f"C10f heating schedule changed by {points[:40]!r}")
    print("C10f heating schedule: only HH:MM and 5–30 °C, NaN/infinity refused, the routine stays unchanged")

    # C10g) The alarm system (0.44) writes to alarm.json: whatever is sent, only known signals, modes and light kinds,
    #       checked device and room ids, limited numbers and counts; no mode by an invented name is armed, the code
    #       is never set without the ComfyOS password; never a 500
    from app import alarm, alarm_store as ams
    data_before = {x.name for x in ams.ALARM_FILE.parent.iterdir()}
    cfg_before = dict(settings_store.load_settings())
    for body in ({"sensors": [{"device": evil_id, "signals": [XSS, "open", "__proto__"], "delay": True, "modes": [evil_id, "away"]}]},
                 {"sensors": [{"device": "a\x00b", "signals": ["open"], "modes": ["away"]}, {"device": "x" * 5000}]},
                 {"sensors": [{"device": f"d:{i}", "signals": ["on"], "modes": ["home"]} for i in range(500)]},
                 {"modes": {evil_id: {"on": True}, "away": {"exit": 10 ** 12, "entry": -1}}},
                 {"modes": {"night": {"schedule": {"on": True, "from": "../..", "to": XSS}}}},
                 {"actions": {"lights": XSS, "rooms": [evil_id, "a\nb"], "devices": [evil_id] * 5, "volume": 10 ** 9}},
                 {"actions": {"duration": float(10 ** 300)}}, {"auto": {"away": evil_id, "home": "ja"}},
                 {"sensors": "viele", "modes": [], "actions": None}, {"state": {"phase": "alarm", "mode": "away"}}):
        r = raw("PUT", "/api/alarm/config", headers=hdr_json, body=json.dumps(body).encode())
        check(r["status"] in (200, 422) and "Traceback" not in r["text"], f"C10g Alarmanlage {str(body)[:40]!r} -> {r['status']}")
    for m, p, body in (("POST", "/api/alarm/arm", {"mode": evil_id}), ("POST", "/api/alarm/arm", {"mode": "x" * 3000}),
                       ("POST", "/api/alarm/arm", {"mode": ["away"]}), ("POST", "/api/alarm/disarm", {"pin": "x" * 3000}),
                       ("POST", "/api/alarm/disarm", {"pin": {"$ne": ""}}), ("PUT", "/api/alarm/pin", {"pin": "1234"}),
                       ("PUT", "/api/alarm/pin", {"password": "x" * 3000, "pin": "1234"}),
                       ("PUT", "/api/alarm/pin", {"password": ["x"], "pin": evil_id})):
        r = raw(m, p, headers=hdr_json, body=json.dumps(body).encode())
        check(r["status"] in (404, 422) and "Traceback" not in r["text"], f"C10g {m} {p} {str(body)[:40]!r} -> {r['status']}")
    stored = ams.get()
    check(stored["state"]["phase"] == "off" and not ams.has_pin(), "C10g armed by an invented mode or a code set without the password")
    check(len(stored["sensors"]) <= ams.MAX_SENSORS and set(stored["modes"]) == set(ams.MODES)
          and all(ams.device_id_ok(x["device"]) and set(x["signals"]) <= set(ams.SIGNALS) and set(x["modes"]) <= set(ams.MODES)
                  for x in stored["sensors"])
          and all(0 <= v["exit"] <= ams.DELAY_MAX and 0 <= v["entry"] <= ams.DELAY_MAX
                  and re.match(r"^\d\d:\d\d$", v["schedule"]["from"]) and re.match(r"^\d\d:\d\d$", v["schedule"]["to"])
                  for v in stored["modes"].values())
          and stored["actions"]["lights"] in ams.LIGHTS and 1 <= stored["actions"]["volume"] <= 100
          and ams.DURATION[0] <= stored["actions"]["duration"] <= ams.DURATION[1]
          and len(stored["actions"]["devices"]) <= ams.MAX_DEVICES and stored["auto"]["away"] in ("", *ams.MODES),
          f"C10g alarm system saved unchecked: {str(stored)[:120]}")
    check(dict(settings_store.load_settings()) == cfg_before, "C10g the alarm system changes the settings")
    data_after = {x.name for x in ams.ALARM_FILE.parent.iterdir()}
    check(data_after - data_before <= {"alarm.json", "devices.json", "power.json"}, f"C10g foreign files were created: {sorted(data_after - data_before)}")
    alarm.restored()
    print("C10g alarm system: only known signals, modes and light kinds, checked ids, numbers and counts limited, no "
          "invented mode armed, no code without the password, no foreign files")

    # C11) Device lock, effects, room variants (0.15) write to devices.json/effects.json/scenes.json:
    #      only for devices/rooms that exist – path tricks never end up as a file and never as a key
    from app import device_store as dvs, effects_store as efs, scenes_store as scs
    data_dir = dvs.DEVICES_FILE.parent
    before = {x.name for x in data_dir.iterdir()}
    scenes_before = scs.get()["scenes"]
    hdr = {**own, "content-type": "application/json"}
    for v in ("..%2f..%2fauth.json", "a" * 3000, "%0d%0aX-Injected:1", "..", "hell"):
        for m, p in (("POST", f"/api/devices/{v}/lock"), ("POST", f"/api/devices/{v}/unlock"), ("PUT", f"/api/effects/{v}"),
                     ("DELETE", f"/api/effects/{v}"), ("POST", f"/api/scenes/hell/variants/{v}"), ("DELETE", f"/api/scenes/{v}/variants/{v}"),
                     ("POST", f"/api/scenes/from-room/{v}"), ("POST", f"/api/scenes/{v}/apply-house")):
            security._hits.clear()
            auth._fails.clear()
            r = raw(m, p, headers=hdr, body=json.dumps({"effect": "candle", "name": "x"}).encode())
            check(r["status"] < 500, f"C11 {m} {p[:40]} -> {r['status']}")
    check(not dvs.locked(), f"C11 a lock was saved without a valid device: {list(dvs.locked())[:3]}")
    check(not efs.get()["rooms"], "C11 an effect was saved without a valid room")
    check(all(not s.get("variants") for s in scs.get()["scenes"]) and len(scs.get()["scenes"]) == len(scenes_before),
          "C11 a room variant or scene was created without a valid room")
    check({x.name for x in data_dir.iterdir()} - before <= {"devices.json", "effects.json", "power.json"},
          f"C11 foreign files were created: {sorted({x.name for x in data_dir.iterdir()} - before)}")
    print("C11 lock, effects, room variants: only for existing devices/rooms, no path tricks, no foreign files")

finish("INPUT: all checks OK")
