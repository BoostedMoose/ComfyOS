"""ComfyOS – watchers "Wächter" (alerts_store.py, alerts.py, api/alerts.py, since 0.36).

    1  store: every built-in watcher once (cannot be deleted, keeps type and value), own watchers only as range or state
       with a known value; values, durations, device types, devices, own values per device and mutes checked and
       limited; notices of a watcher that is off go; cleaning twice gives the same; another version counts as outdated
    2  conditions "obwohl sonst alles passt": below/above the target only without an open window in the room, with a
       target from 10 °C, with an open valve or a cold day; window open while heating; ranges and states; away;
       no contact (not while the whole plugin is gone); plugins; the heating sync (since 0.41.0, only while one is set
       up, never the plugin's error text); own values and "off" per device
    3  timers: a notice only after the condition held `hold` minutes without a break, a new target starts anew; it ends
       after END_MINUTES without the condition (an alarm at once); a watcher that no longer looks at it ends it – not
       while the device list is incomplete (a notice of a plugin or of the heating sync does not wait for it)
    4  a round: notice stored, logged, sent once as push (not to browsers that switched the watchers off), the pages
       hear it without the plugins; nothing twice, also not after a restart; several at once as one message; ended
       notices logged as "Behoben"; a broken heating sync raises its notice without push and ends with the sync
    5  routes: only signed in; watchers, notices, hiding, push per browser; limits answered with 4xx; the home page
       carries the notices
    6  backup and demo: alerts.json is a backup file; the demo writes its own, never sends a push and never asks the
       heating sync; the loop runs under supervision

    python tests/core/test_alerts.py [path-to-comfyos]
"""
import asyncio
import base64
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))   # tests/ – shared scaffolding (support)
from support import boot  # noqa: E402

ROOT, tmp = boot.isolate("alerts")

from app import (alerts, alerts_store as als, auth, backup_store, core, demo, events, heating_sync,  # noqa: E402
                 home_store, main, push, weather)
from app.paths import ensure_dirs  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

ensure_dirs()


def code(r, expected=200):
    """Check the status of an answer and return its JSON."""
    assert r.status_code == expected, (r.request.method, r.request.url.path, r.status_code, r.text[:300])
    return r.json() if r.content else None


def rules_by_id(data=None) -> dict:
    """The stored watchers by id."""
    return {r["id"]: r for r in (data or als.get())["rules"]}


# ------------------------------------------------------------------ 1) store
data = als.clean({})
assert [r["id"] for r in data["rules"]] == list(als.DEFAULTS), "the built-in watchers are missing or out of order"
assert data["mute"] == [] and data["active"] == {}
raw = {"version": 1, "rules": [
    {"id": "heat_low", "type": "range", "prop": "power_w", "delta": 99, "hold": 10 ** 9, "kinds": ["thermostat", "rakete"],
     "exceptions": {"heiz:bad": {"delta": 0.1, "hold": -5}, "heiz:keller": {"off": True}, "": {"off": True},
                    "heiz:leer": {"quatsch": 1}, "x" * 200: {"off": True}}},
    {"id": "plugin", "kinds": ["light"], "devices": ["a:b"], "exceptions": {"a:b": {"off": True}}},
    {"id": "c1", "type": "alarm", "name": "nicht erlaubt"},
    {"id": "c2", "type": "range", "prop": "druck", "name": "unbekannter Wert"},
    {"id": "../etc", "type": "range", "prop": "humidity", "name": "  Bad   feucht  " + "x" * 100, "above": 1000,
     "below": float("nan"), "devices": ["a:1", "a:1", 7, "\x00böse"] + [f"a:{i}" for i in range(als.MAX_DEVICES + 5)]},
    {"id": "c3", "type": "state", "prop": "open", "value": "ja", "on": "nein", "push": 1},
    {"id": "c3", "type": "state", "prop": "on", "name": "doppelt"},
    "kein objekt"],
    "mute": ["abc", "../x", 5, "abc"] + [f"s{i}" for i in range(30)],
    "active": {"heat_low|heiz:bad": {"rule": "heat_low", "device": "heiz:bad", "since": "gestern", "level": "rot",
                                      "title": "x" * 500},
               "humid_low|a:1": {"rule": "humid_low", "device": "a:1"},           # humid_low is off by default
               "fremd|a:1": {"rule": "fremd"}, "ohne-trenner": {"rule": "heat_low"}}}
data = als.clean(raw)
by = rules_by_id(data)
low = by["heat_low"]
assert low["type"] == "below_target" and low["prop"] is None and low["delta"] == als.DELTA[1] and low["hold"] == als.HOLD_MAX
assert low["kinds"] == ["thermostat"] and low["exceptions"] == {"heiz:bad": {"delta": als.DELTA[0], "hold": 0},
                                                                "heiz:keller": {"off": True}}, low["exceptions"]
assert by["plugin"]["kinds"] == [] and by["plugin"]["devices"] == [] and by["plugin"]["exceptions"] == {}
own = [r for r in data["rules"] if r["id"] not in als.DEFAULTS]
assert [r["prop"] for r in own] == ["humidity", "open"], "an own watcher of a wrong type or value was kept"
hum = own[0]
assert hum["id"] != "../etc" and als._ID.match(hum["id"]) and hum["name"] == ("Bad feucht " + "x" * 100)[:als.MAX_NAME]
assert hum["above"] == 100.0 and hum["below"] is None and len(hum["devices"]) == als.MAX_DEVICES and hum["devices"][0] == "a:1"
assert "\x00böse" not in hum["devices"] and 7 not in hum["devices"]
assert own[1]["value"] is True and own[1]["on"] is True and own[1]["push"] is False, own[1]
assert data["mute"][0] == "abc" and len(data["mute"]) == als.MAX_MUTE and "../x" not in data["mute"]
assert list(data["active"]) == ["heat_low|heiz:bad"] and data["active"]["heat_low|heiz:bad"]["since"] == 0.0
assert data["active"]["heat_low|heiz:bad"]["level"] == "warn" and len(data["active"]["heat_low|heiz:bad"]["title"]) == als.MAX_NAME
assert als.clean(json.loads(json.dumps(data))) == data, "cleaning twice gives something else"
assert als.clean(None) == als.clean([]) == als.clean({})

als.ALERTS_FILE.write_text(json.dumps({"version": 99, "rules": [{"id": "heat_low", "on": False}]}), encoding="utf-8")
assert als.outdated() and rules_by_id()["heat_low"]["on"] is True, "an outdated file was read"
als.save_rules([])                                       # every built-in watcher comes back, the file is replaced
assert not als.outdated() and list(rules_by_id()) == list(als.DEFAULTS)
try:
    als.save_rules([{"type": "range", "prop": "humidity", "above": 70}] * (als.MAX_RULES - len(als.DEFAULTS) + 1))
    raise AssertionError("too many own watchers were stored")
except als.AlertError:
    pass
print("1 store: built-in watchers once and fixed, own ones only as range/state, everything checked and limited, "
      "stable; an outdated file is not read and replaced by the next change")

# ------------------------------------------------------------------ 2) conditions
def thermo(did, room, t, target, valve=None, online=True, plugin="heiz"):
    """A thermostat row as core.effective returns it."""
    return {"id": did, "name": did.split(":")[1].capitalize(), "room": room.capitalize(), "room_id": room, "kind": "thermostat",
            "online": online, "temperature": t, "target": target, "valve": valve, "plugin": plugin}


def contact(did, room, is_open, online=True):
    """A window contact row."""
    return {"id": did, "name": "Fenster", "room": room.capitalize(), "room_id": room, "kind": "contact", "online": online,
            "open": is_open, "plugin": "heiz"}


def check(rows, rule_id, away=False, outdoor=None, plugins=(), rules=None):
    """{device id: cond} of one watcher for the rows."""
    rules = rules or als.clean({})["rules"]
    rule = next(r for r in rules if r["id"] == rule_id)
    rule["on"] = True
    ctx = alerts.context(rows, away, outdoor, list(plugins))
    return {f["device"] or f["place"]: f["cond"] for f in alerts.findings(rows, [rule], ctx).values()}


rows = [thermo("heiz:bad", "bad", 18.0, 21.0), thermo("heiz:wohnen", "wohnen", 18.0, 21.0),
        contact("heiz:fenster", "wohnen", True), thermo("heiz:keller", "keller", 5.0, 8.0),
        thermo("heiz:weg", "flur", 18.0, 21.0, online=False)]
assert check(rows, "heat_low") == {"heiz:bad": True, "heiz:wohnen": False, "heiz:keller": False, "heiz:weg": None}, \
    "below the target: open window in the room, target below 10 °C or no contact must not count"
warm = [thermo("heiz:a", "a", 24.0, 20.0, valve=40), thermo("heiz:b", "b", 24.0, 20.0, valve=0),
        thermo("heiz:c", "c", 24.0, 20.0), thermo("heiz:d", "d", 21.0, 20.0, valve=50)]
assert check(warm, "heat_high") == {"heiz:a": True, "heiz:b": False, "heiz:c": False, "heiz:d": False}, \
    "above the target: only with an open valve or – without a valve value – on a cold day"
assert check(warm, "heat_high", outdoor=4.0)["heiz:c"] is True and check(warm, "heat_high", outdoor=22.0)["heiz:c"] is False
win = [thermo("heiz:wohnen", "wohnen", 19.0, 21.0), contact("heiz:fenster", "wohnen", True), contact("heiz:f2", "garage", True)]
assert check(win, "window_heat", outdoor=5.0) == {"heiz:fenster": True, "heiz:f2": False}
assert check(win, "window_heat", outdoor=18.0)["heiz:fenster"] is False, "a warm day is no waste"
sensors = [{"id": "s:bad", "name": "Klima", "room": "Bad", "kind": "sensor", "online": True, "humidity": 71.0},
           {"id": "s:wohnen", "name": "Klima", "kind": "sensor", "online": True, "humidity": 50.0},
           {"id": "l:lampe", "name": "Lampe", "kind": "light", "online": True, "on": True}]
assert check(sensors, "humid_high") == {"s:bad": True, "s:wohnen": False}, "a device without the value is not watched"
rules = als.clean({"rules": [{"id": "humid_high", "exceptions": {"s:bad": {"above": 80}, "s:wohnen": {"off": True}}}]})["rules"]
assert check(sensors, "humid_high", rules=rules) == {"s:bad": False}, "own values and off per device"
assert check(sensors, "away_on", away=True) == {"l:lampe": True} and check(sensors, "away_on") == {"l:lampe": False}
assert check(win, "away_open", away=True) == {"heiz:fenster": True, "heiz:f2": True}
gone = [thermo("heiz:a", "a", 20, 20, online=False), thermo("mqtt:b", "b", 20, 20, online=False, plugin="mqtt")]
plist = [{"id": "heiz", "name": "Heiz", "connected": False}, {"id": "mqtt", "name": "MQTT", "connected": True},
         {"id": "neu", "name": "Neu", "connected": False, "connecting": True}]
assert check(gone, "offline", plugins=plist) == {"heiz:a": None, "mqtt:b": True}, "no contact while the whole plugin is gone"
assert check([], "plugin", plugins=plist) == {"Heiz": True, "MQTT": False, "Neu": None}
# since 0.41.0 the heating sync (before: "Magenta-Sync gestört" in the key figure "Geräte online")
sync_rule = next(r for r in als.clean({})["rules"] if r["id"] == "sync")
assert sync_rule["type"] == "sync" and sync_rule["on"] and not sync_rule["push"] and sync_rule["kinds"] == []


def sync_found(st):
    """{key: finding} of the sync watcher for the state `st` of heating_sync.public_status()."""
    return alerts.findings([], [sync_rule], alerts.context([], False, None, [], sync=st))


assert sync_found(None) == {} and sync_found({"configured": False, "ok": False}) == {}, "a sync that is not set up is watched"
assert {k: f["cond"] for k, f in sync_found({"configured": True, "ok": True}).items()} == {"sync|sync:heating": False}
assert sync_found({"configured": True, "ok": None})["sync|sync:heating"]["cond"] is None, "a sync without a result yet must count as unknown"
f = sync_found({"configured": True, "ok": False, "name": "Magenta", "last_error": "Text aus dem Plugin"})["sync|sync:heating"]
assert f["cond"] is True and f["place"] == "Magenta" and f["detail"] == "Abgleich gestört" and f["device"] == "", f
assert "Text aus dem Plugin" not in json.dumps(f), "the plugin's error text went into the notice"
own =als.clean({"rules": [{"id": "cfrost", "type": "range", "prop": "temperature", "above": -12, "devices": ["s:gefrier"]},
                           {"id": "ctuer", "type": "state", "prop": "open", "value": True, "kinds": ["contact"]}]})["rules"]
freezer = [{"id": "s:gefrier", "name": "Gefrier", "kind": "sensor", "online": True, "temperature": -9.5},
           {"id": "s:other", "name": "Draußen", "kind": "sensor", "online": True, "temperature": 5.0}]
assert check(freezer, "cfrost", rules=own) == {"s:gefrier": True}, "chosen devices only"
assert check(win, "ctuer", rules=own) == {"heiz:fenster": True, "heiz:f2": True}
f = alerts.findings(freezer, [next(r for r in own if r["id"] == "cfrost")], alerts.context(freezer, False, None, []))
assert f["cfrost|s:gefrier"]["detail"] == "Temperatur -9,5 °C (über -12 °C)" and f["cfrost|s:gefrier"]["place"] == "Gefrier"
assert alerts.duration(20) == "20 min" and alerts.duration(150) == "2 h 30 min" and alerts.duration(2880) == "2 Tage"
print("2 conditions: deviations from the target only when nothing explains them, window while heating, ranges, states, "
      "away, no contact, plugins, heating sync, own values and off per device")

# ------------------------------------------------------------------ 3) timers
K = "heat_low|heiz:bad"


def found(cond, sig=21.0, hold=120, level="warn", key=K):
    """One finding for _step."""
    return {key: {"rule": key.split("|")[0], "device": key.split("|")[1], "cond": cond, "sig": sig, "hold": hold,
                  "title": "T", "place": "P", "detail": "D", "level": level}}


alerts._pending[False].clear()
alerts._clearing[False].clear()
active = {}
step = alerts._step
assert step(False, found(True), active, 0) == ([], [])
assert step(False, found(True), active, 119 * 60) == ([], []), "raised before the time was up"
assert step(False, found(None), active, 119.5 * 60) == ([], []), "an unknown state broke the wait"
assert step(False, found(True, sig=22.0), active, 121 * 60) == ([], []), "a new target did not start the wait anew"
assert step(False, found(True, sig=22.0), active, 241 * 60) == ([K], [])
active[K] = {}
assert step(False, found(True, sig=22.0), active, 300 * 60) == ([], []), "raised twice"
assert step(False, found(False), active, 301 * 60) == ([], [])
assert step(False, found(True), active, 305 * 60) == ([], []), "a short return of the condition ended nothing"
assert step(False, found(False), active, 306 * 60) == ([], [])
assert step(False, found(False), active, (306 + alerts.END_MINUTES) * 60) == ([], [K])
A = "smoke|r:1"
assert step(False, found(True, hold=0, level="bad", key=A), {}, 0) == ([A], []), "an alarm waits"
assert step(False, found(False, level="bad", key=A), {A: {}}, 1) == ([], [A]), "an alarm ends at once"
assert step(False, {}, {K: {}}, 0, complete=False) == ([], []), "ended while the device list was incomplete"
assert step(False, {}, {K: {}}, 0) == ([], [K])
assert step(False, {}, {"sync|sync:heating": {}}, 0, complete=False) == ([], ["sync|sync:heating"]), \
    "the notice of a sync that is no longer set up waited for the device list"
assert not alerts._pending[False] and not alerts._clearing[False], "timers of vanished findings are kept"
print("3 timers: hold without a break, a new target starts anew, end after a quiet time (an alarm at once), "
      "nothing while the device list is incomplete")

# ------------------------------------------------------------------ 4) a round
ROWS = {r["id"]: r for r in [thermo("heiz:bad", "bad", 18.0, 21.0),
                             {"id": "s:bad", "name": "Klima", "room": "Bad", "room_id": "bad", "kind": "sensor",
                              "online": True, "humidity": 71.0, "plugin": "heiz"}]}


async def fake_merged(max_age=None, prune=False):
    """The device list of this test (copies)."""
    return [dict(r) for r in ROWS.values()]


heard, sent = [], []
real_publish = core.publish
core.merged_devices = fake_merged
core.effective = lambda rows: rows
core.last_merge = lambda: None
core.integrations = lambda: []
core.publish = lambda msg, to_plugins=True: heard.append((msg, to_plugins))
weather.outdoor_temperature = lambda: 3.0
SYNC, SYNC_ASKED = {"configured": False, "ok": None}, []
heating_sync.public_status = lambda: SYNC_ASKED.append(1) or dict(SYNC)


def b64(n: int) -> str:
    """Random base64url of n bytes (a key as a browser sends it)."""
    return base64.urlsafe_b64encode(os.urandom(n)).rstrip(b"=").decode()


push.available = lambda: True
push.sender = lambda s, payload, pem: sent.append((s["endpoint"].rsplit("/", 1)[1], json.loads(payload))) or 201
EPS = {name: f"https://fcm.googleapis.com/fcm/send/{name}" for name in ("handy", "tablet")}
for name, ep in EPS.items():
    push.subscribe({"endpoint": ep, "keys": {"p256dh": b64(65), "auth": b64(16)}}, name)
als.set_mute(push.id_for(EPS["tablet"]), False)
als.save_rules([{"id": "heat_low", "hold": 0}, {"id": "humid_high", "hold": 0}, {"id": "offline", "on": False},
                {"id": "battery", "on": False}])
alerts._pending[False].clear()


async def rounds() -> None:
    """Section 4 – one event loop, like the running ComfyOS."""
    assert await alerts.tick() == {"raised": 2, "ended": 0}
    act = als.get()["active"]
    assert set(act) == {"heat_low|heiz:bad", "humid_high|s:bad"}, act
    assert act["heat_low|heiz:bad"]["detail"] == "18 °C bei Soll 21 °C" and act["heat_low|heiz:bad"]["place"] == "Bad · Bad"
    msgs = [m for m, to_plugins in heard if m.get("type") == "alerts"]
    assert msgs and all(not tp for m, tp in heard if m.get("type") == "alerts") and len(msgs[-1]["active"]) == 2
    log = [e["message"] for e in events.recent(10) if e["type"] == "alert"]
    assert any(m.startswith("Raum wird nicht warm: Bad · Bad") for m in log), log
    assert [who for who, _ in sent] == ["handy"], f"push went to {sent} (the tablet switched the watchers off)"
    assert sent[0][1]["title"] == "2 neue Hinweise" and sent[0][1]["url"] == "/#home", sent
    sent.clear()
    heard.clear()
    assert await alerts.tick() == {"raised": 0, "ended": 0} and not sent and not heard, "something came twice"
    alerts._pending[False].clear()                                   # a restart: only memory is lost
    alerts._clearing[False].clear()
    assert await alerts.tick() == {"raised": 0, "ended": 0} and not sent, "a restart sent the push again"
    ROWS["heiz:bad"]["temperature"] = 20.5
    keep_end = alerts.END_MINUTES
    alerts.END_MINUTES = 0
    try:
        assert await alerts.tick() == {"raised": 0, "ended": 1}
    finally:
        alerts.END_MINUTES = keep_end
    assert any(e["message"] == "Behoben – Raum wird nicht warm: Bad · Bad" for e in events.recent(10)), events.recent(5)
    als.save_rules([{"id": "humid_high", "hold": 0, "push": False}])
    ROWS["s:bad"]["humidity"] = 50.0
    alerts.END_MINUTES = 0
    try:
        await alerts.tick()
    finally:
        alerts.END_MINUTES = keep_end
    ROWS["s:bad"]["humidity"] = 80.0
    await alerts.tick()
    assert "humid_high|s:bad" in als.get()["active"] and not sent, "a watcher without push sent one"
    # one notice alone: its title and how long it held
    als.save_rules([{"id": "heat_low", "hold": 30}])
    ROWS["heiz:bad"]["temperature"] = 18.0
    alerts._pending[False]["heat_low|heiz:bad"] = (0.0, 21.0)
    await alerts.tick()
    assert sent and sent[0][1]["title"] == "Raum wird nicht warm" and sent[0][1]["body"].endswith("– seit 30 min."), sent
    sent.clear()
    # a device with its own waiting time: the push names that one, not the watcher's
    alerts.forget(als.remove("heat_low|heiz:bad"))
    als.save_rules([{"id": "heat_low", "hold": 30, "exceptions": {"heiz:bad": {"hold": 45}}}])
    alerts._pending[False]["heat_low|heiz:bad"] = (0.0, 21.0)
    await alerts.tick()
    assert sent and sent[0][1]["body"].endswith("– seit 45 min."), sent
    sent.clear()
    # two at once do not trip over each other (a second one while a round runs asks for one more round instead)
    first, second = await asyncio.gather(alerts.tick(), alerts.tick())
    assert first == second == {"raised": 0, "ended": 0}
    # since 0.41.0: a broken heating sync raises its notice – without push by default – and it ends with the sync
    assert SYNC_ASKED, "the round did not ask the heating sync"
    SYNC.update(configured=True, ok=False, name="Magenta")
    als.save_rules([{"id": "sync", "hold": 0}])
    await alerts.tick()
    got = als.get()["active"].get("sync|sync:heating")
    assert got and got["place"] == "Magenta" and got["title"] == "Heizungsabgleich gestört" and got["device"] == "", got
    assert not sent, "the sync watcher sent a push although it has none by default"
    SYNC.update(configured=False, ok=None)
    await alerts.tick()
    assert "sync|sync:heating" not in als.get()["active"], "the notice stayed after the sync was taken away"
    als.save_rules([{"id": "sync", "on": False}])
    SYNC_ASKED.clear()
    await alerts.tick()
    assert not SYNC_ASKED, "the heating sync was asked although its watcher is off"


asyncio.run(rounds())
print("4 a round: stored, logged, one push (not to browsers that switched it off), pages without plugins; nothing twice, "
      "also not after a restart; ended ones logged as fixed; without push no message; the heating sync comes and goes")

# mutes of subscriptions that are gone do not keep a browser from switching the watchers' push off
keep_mute = als.get()["mute"]
als.change(lambda d: d.update(mute=[f"alt{i}" for i in range(als.MAX_MUTE)]))
handy = push.id_for(EPS["handy"])
assert als.set_mute(handy, False) is False and als.muted() == {handy}, als.muted()
als.change(lambda d: d.update(mute=keep_mute))
print("4b mutes of gone push subscriptions free their place")

# ------------------------------------------------------------------ 5) routes
ROUTES = [("GET", "/api/alerts"), ("PUT", "/api/alerts/rules"), ("POST", "/api/alerts/dismiss"), ("POST", "/api/alerts/clear"),
          ("PUT", "/api/alerts/device")]
core.publish = real_publish
with TestClient(main.app) as client:
    for method, url in ROUTES:
        assert client.request(method, url, json={}).status_code == 401, f"{method} {url} reachable without login"
    client.cookies.set(auth.COOKIE, auth.create_session("test"))
    d = code(client.get("/api/alerts"))
    assert d["outdated"] is False and d["limits"]["own"] == als.MAX_RULES - len(als.DEFAULTS)
    assert {r["id"] for r in d["rules"] if r["builtin"]} == set(als.DEFAULTS) and all(r["defaults"] for r in d["rules"] if r["builtin"])
    assert "mute" not in d and "humidity" in d["props"] and "open" in d["states"]
    body = [{"id": "frost", "below": 5, "hold": 15},
            {"type": "range", "name": "Gefrierschrank", "prop": "temperature", "above": -12, "devices": ["s:gefrier"]}]
    d = code(client.put("/api/alerts/rules", json={"rules": body}))
    by = {r["id"]: r for r in d["rules"]}
    assert by["frost"]["below"] == 5.0 and by["frost"]["hold"] == 15 and len(by) == len(als.DEFAULTS) + 1
    code(client.put("/api/alerts/rules", json={"rules": [{"name": "x" * 61}]}), 422)
    code(client.put("/api/alerts/rules", json={"rules": [{"hold": als.HOLD_MAX + 1}]}), 422)
    code(client.put("/api/alerts/rules", json={"rules": [{}] * (als.MAX_RULES + 1)}), 422)
    key = next(iter(als.get()["active"]))
    code(client.post("/api/alerts/dismiss", json={"key": "gibt|es-nicht"}), 404)
    code(client.post("/api/alerts/dismiss", json={"key": key}))
    assert als.get()["active"][key]["dismissed"] is True
    ov = code(client.get("/api/overview"))
    assert any(a["key"] == key and a["dismissed"] for a in ov["alerts"]), "the home page does not carry the notices"
    assert code(client.put("/api/alerts/device", json={"endpoint": "https://fcm.googleapis.com/fcm/send/fremd"})) == \
        {"linked": False, "push": False}
    assert code(client.put("/api/alerts/device", json={"endpoint": EPS["tablet"]})) == {"linked": True, "push": False}
    assert code(client.put("/api/alerts/device", json={"endpoint": EPS["tablet"], "push": True})) == {"linked": True, "push": True}
    assert push.id_for(EPS["tablet"]) not in als.muted()
    code(client.put("/api/alerts/device", json={"endpoint": "kurz"}), 422)
    # since 0.38.0 "Löschen": one or all notices go – logged – and their watchers start from nothing
    code(client.post("/api/alerts/clear", json={}), 400)
    code(client.post("/api/alerts/clear", json={"key": "gibt|es-nicht"}), 404)
    left = len(als.get()["active"]) - 1
    assert code(client.post("/api/alerts/clear", json={"key": key}))["removed"] == 1 and key not in als.get()["active"]
    assert any(e["message"].startswith("Gelöscht – ") for e in events.recent(20)), "deleting is not logged"
    assert code(client.post("/api/alerts/clear", json={"all": True}))["removed"] == left and not als.get()["active"]
    assert code(client.post("/api/alerts/clear", json={"all": True}))["removed"] == 0
# a deleted notice comes again: its timers are gone, a condition that still holds raises it anew after its waiting time
alerts._pending[False]["r|d"], alerts._clearing[False]["r|d"] = (1.0, 1), 1.0
alerts.forget([{"key": "r|d", "title": "Frostgefahr", "place": "Keller"}])
assert "r|d" not in alerts._pending[False] and "r|d" not in alerts._clearing[False]
held = {"r|d": {"cond": True, "sig": 1, "hold": 5, "level": "warn"}}
assert alerts._step(False, held, {}, 1000.0) == ([], []) and alerts._step(False, held, {}, 1000.0 + 5 * 60) == (["r|d"], [])
alerts._pending[False].clear()
print("5 routes: only signed in; watchers, notices, hiding, deleting (one or all; they come again while the condition holds) "
      "and push per browser; limits answered with 422; the home page carries the notices")

# ------------------------------------------------------------------ 6) backup, demo, supervision
assert "alerts.json" in backup_store._DATA_FILES
assert all(demo.allowed(m, u) for m, u in ROUTES if u != "/api/alerts/device"), "the demo cannot use the watchers"
assert not demo.allowed("PUT", "/api/alerts/device"), "the demo may change push"
real = als.ALERTS_FILE.read_bytes()
calls = []
keep_send = push.send_all


async def no_push(*a, **k):
    """Record a push the demo must not send."""
    calls.append(a)
    return {}

push.send_all = no_push
demo.reset()
mark = demo.enter()
try:
    alerts._pending[True].clear()
    als.save_rules([{"id": "humid_high", "hold": 0, "push": True}, {"id": "sync", "hold": 0}])
    ROWS["s:bad"]["humidity"] = 90.0
    SYNC.update(configured=True, ok=False)
    SYNC_ASKED.clear()
    assert asyncio.run(alerts.tick())["raised"] >= 1
    assert (demo.DEMO_DIR / "alerts.json").is_file() and als.get()["active"], "the demo did not watch its home"
    assert calls == [], "the demo sent a push"
    assert not SYNC_ASKED and "sync|sync:heating" not in als.get()["active"], "the demo asked the real heating sync"
finally:
    demo.leave(mark)
    push.send_all = keep_send
assert als.ALERTS_FILE.read_bytes() == real, "the demo touched the real watchers"
src = (ROOT / "backend" / "app" / "core.py").read_text(encoding="utf-8")
assert "tasks.spawn(alerts.TASK, alerts.loop)" in src and "await alerts.tick()" in src
print("6 backup file; the demo writes its own alerts.json, sends no push and leaves the heating sync alone; the loop runs "
      "under supervision, the demo runs it in its live comparison")

print("ALL WATCHER TESTS OK")
