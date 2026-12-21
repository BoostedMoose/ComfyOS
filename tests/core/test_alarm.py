"""ComfyOS – alarm system "Alarmanlage" (alarm_store.py, alarm.py, api/alarm.py, since 0.44).

    1  store: detectors each device once with known signals and modes, the three modes always there, delays, duration,
       volume and lists limited, an unknown phase means disarmed; cleaning twice gives the same; another version
       counts as outdated; the settings change only while disarmed
    2  detectors: every device with a signal can be one (a lamp, a socket, a button, a speaker, a blind); a new one
       starts with the signal of its kind
    3  hits are changes: the first look only remembers; a contact that opens, a lamp switched either way, power that
       rises above its lowest level, a blind that moves; nothing without contact; what ComfyOS switched itself is no hit
    4  phases: exit delay, armed, entry delay, alarm, armed again after the duration, off after disarming; a window
       open while arming is named and does not count until it closed; further detectors are listed once; what a
       plugin reports by itself counts at once; tamper; silent mode; alarm by a flow; test alarm
    5  an alarm: one push, lamps and chosen devices on through the switching path of core with the source of the
       alarm, everything back afterwards; blinking stops with the alarm
    6  automatic: at home/away, the daily times, the flow hook, a restored backup is disarmed
    7  the code: 4–8 digits, only as salted hash in the secret store, the fifth wrong one blocks the keypad
    8  routes: only signed in; settings, arming, disarming with code (403, 429, logged), test alarm, the code only
       with the ComfyOS password; limits answered with 4xx; the pages hear the state without the plugins
    9  backup and demo: alarm.json is a backup file; the demo is seeded ready to arm, writes its own file, has no
       code and sends no push; the loop runs under supervision

    python tests/core/test_alarm.py [path-to-comfyos]
"""
import asyncio
import json
import sys
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))   # tests/ – shared scaffolding (support)
from support import boot  # noqa: E402

ROOT, tmp = boot.isolate("alarm")

from app import (alarm, alarm_store as als, auth, backup_store, core, demo, events, main, push,  # noqa: E402
                 settings_store)
from app.paths import ensure_dirs  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

ensure_dirs()
PASSWORD = "comfyos" + "-test"
PIN = "47" + "11"


def code(r, expected=200):
    """Check the status of an answer and return its JSON."""
    assert r.status_code == expected, (r.request.method, r.request.url.path, r.status_code, r.text[:300])
    return r.json() if r.content else None


def refused(fn, status=400) -> str:
    """Run `fn`, expect an AlarmError with this status and return its text."""
    try:
        fn()
    except als.AlarmError as exc:
        assert exc.status == status, (exc.status, str(exc))
        return str(exc)
    raise AssertionError("no AlarmError")


def state() -> dict:
    """The stored state."""
    return als.get()["state"]


def log(n=12) -> list[str]:
    """The newest lines of the alarm system in the event log."""
    return [e["message"] for e in events.recent(n) if e["type"] == "alarm"]


# ------------------------------------------------------------------ 1) store
data = als.clean({})
assert data["version"] == 1 and data["sensors"] == [] and set(data["modes"]) == set(als.MODES)
assert data["modes"]["away"] == {"on": True, "exit": 60, "entry": 30, "silent": False,
                                 "schedule": {"on": False, "from": "23:00", "to": "06:00"}}
assert data["actions"] == als.DEFAULT_ACTIONS and data["auto"] == {"away": "", "home": False}
assert data["state"] == als.idle_state()
raw = {"version": 1,
       "sensors": [{"device": "c:tuer", "signals": ["open", "rakete", "open", "motion"], "delay": "ja", "modes": ["night", "urlaub", "away"]},
                   {"device": "c:tuer", "signals": ["alarm"]}, {"device": "a\x00b", "signals": ["open"]},
                   {"device": "x" * 161}, {"device": "l:leer"}, "kein objekt", {"signals": ["open"]}]
                  + [{"device": f"d:{i}", "signals": ["on"], "modes": ["home"]} for i in range(als.MAX_SENSORS + 20)],
       "modes": {"away": {"on": "nein", "exit": 10 ** 9, "entry": -5, "silent": 1,
                          "schedule": {"on": True, "from": "25:00", "to": "7:5"}},
                 "home": "kaputt", "urlaub": {"on": True}, "night": {"on": False, "exit": float("nan"), "entry": 12.4,
                                                                    "schedule": {"on": True, "from": "22:30", "to": "05:45"}}},
       "actions": {"push": "ja", "lights": "disco", "rooms": ["flur", "flur", 7, "\x00"] + [f"r{i}" for i in range(60)],
                   "devices": ["s:sirene", "s:sirene"] + [f"s:{i}" for i in range(40)], "volume": 1000, "duration": 0,
                   "tamper": "ja"},
       "auto": {"away": "urlaub", "home": 1},
       "state": {"phase": "alarm", "mode": "away", "by": "einbrecher", "since": "gestern", "until": float("inf"), "test": 1,
                 "open": ["  Flur ·   Haustür ", "", 5] + ["x"] * 30,
                 "triggers": [{"device": "c:tuer", "name": "x" * 500, "signal": "open", "text": "t", "at": 5},
                              {"signal": "rakete"}, "nix"] + [{"signal": "motion", "at": i} for i in range(40)],
                 "last": {"at": -4, "mode": "urlaub", "name": "n" * 500, "text": 7}}}
data = als.clean(raw)
assert data["sensors"][0] == {"device": "c:tuer", "signals": ["open", "motion"], "delay": False, "modes": ["away", "night"]}
assert data["sensors"][1] == {"device": "l:leer", "signals": [], "delay": False, "modes": []}, "a detector without a signal is kept"
assert len(data["sensors"]) == als.MAX_SENSORS and len({s["device"] for s in data["sensors"]}) == als.MAX_SENSORS
assert data["modes"]["away"] == {"on": True, "exit": als.DELAY_MAX, "entry": 0, "silent": False,
                                 "schedule": {"on": True, "from": "23:00", "to": "06:00"}}, data["modes"]["away"]
assert data["modes"]["home"] == als.clean({})["modes"]["home"] and "urlaub" not in data["modes"]
assert data["modes"]["night"]["on"] is False and data["modes"]["night"]["exit"] == 0 and data["modes"]["night"]["entry"] == 12
assert data["modes"]["night"]["schedule"] == {"on": True, "from": "22:30", "to": "05:45"}
acts = data["actions"]
assert acts["push"] is True and acts["lights"] == "on" and acts["volume"] == 100 and acts["duration"] == als.DURATION[0]
assert acts["tamper"] is False and acts["rooms"][0] == "flur" and len(acts["rooms"]) == als.MAX_ROOMS
assert len(acts["devices"]) == als.MAX_DEVICES and acts["devices"][:2] == ["s:sirene", "s:0"]
assert data["auto"] == {"away": "", "home": False}
st = data["state"]
assert st["phase"] == "alarm" and st["by"] == "user" and st["since"] == 0.0 and st["until"] == 0.0 and st["test"] is False
assert st["open"][0] == "Flur · Haustür" and len(st["open"]) <= als.MAX_OPEN
assert len(st["triggers"]) == als.MAX_TRIGGERS and all(t["signal"] in als.SIGNALS for t in st["triggers"])
assert st["last"] == {"at": 0.0, "mode": "", "name": "n" * als.MAX_TEXT, "text": "7"}
assert als.clean(json.loads(json.dumps(data))) == data, "cleaning twice gives something else"
assert als.clean(None) == als.clean([]) == als.clean({})
for phase, mode in (("fliegt", "away"), ("armed", "urlaub"), ("exit", ""), ("off", "away")):
    assert als.clean({"state": {"phase": phase, "mode": mode}})["state"]["phase"] == "off", (phase, mode)
assert als.clean({"state": {"phase": "alarm", "mode": ""}})["state"]["phase"] == "alarm", "an alarm may run without a mode"

als.ALARM_FILE.write_text(json.dumps({"version": 99, "sensors": [{"device": "c:tuer", "signals": ["open"], "modes": ["away"]}],
                                      "state": {"phase": "armed", "mode": "away"}}), encoding="utf-8")
assert als.outdated() and als.get()["sensors"] == [] and state()["phase"] == "off", "an outdated file was read"
assert als.view()["outdated"] is True
als.save_config({"sensors": [{"device": "c:tuer", "signals": ["open"], "modes": ["away"]}]})
assert not als.outdated() and len(als.get()["sensors"]) == 1
als.change(lambda d: d["state"].update(phase="armed", mode="away"))
assert "erst unscharf" in refused(lambda: als.save_config({"sensors": []}), 409) and len(als.get()["sensors"]) == 1
als.change(lambda d: d.update(state=als.idle_state()))
print("1 store: detectors once with known signals and modes, three modes, everything checked and limited, stable; an "
      "outdated file is not read and replaced by the next change; settings only while disarmed")

# ------------------------------------------------------------------ 2) detectors


def row(did, kind, name, room="flur", **values):
    """A device row as core.effective returns it."""
    return {"id": did, "name": name, "room": room.capitalize(), "room_id": room, "kind": kind, "online": True,
            "plugin": "p", "control": {"plugin": "p"}, "control_item": "x", **values}


def world() -> dict:
    """The home of this test: contacts, motion, lamps, sockets, a button, a blind and a speaker."""
    return {d["id"]: d for d in (
        row("c:tuer", "contact", "Haustür", open=False),
        row("c:fenster", "contact", "Fenster", "bad", open=True),
        row("m:flur", "motion", "Bewegung", motion=False),
        row("l:flur", "light", "Flurlicht", on=False, brightness=40, light="color"),
        row("l:wohnen", "light", "Deckenlicht", "wohnen", on=True, brightness=30, light="white"),
        row("s:tv", "switch", "Stecker TV", "wohnen", on=True, power_w=5.0),
        row("t:taster", "button", "Taster", buttons=[{"id": "1", "name": "An"}]),
        row("r:rollo", "cover", "Rollladen", "wohnen", position=0.0),
        row("s:sirene", "switch", "Sirene", on=False),
        row("a:box", "media", "Lautsprecher", "wohnen", playing=False, volume=20))}


ROWS = world()
assert alarm.signals(ROWS["c:tuer"]) == ["open"] and alarm.signals(ROWS["m:flur"]) == ["motion"]
assert alarm.signals(ROWS["s:tv"]) == ["on", "power"] and alarm.default_signals(ROWS["s:tv"]) == ["on"], "power only when chosen"
assert alarm.signals(ROWS["t:taster"]) == ["button"] and alarm.signals(ROWS["a:box"]) == ["playing"]
assert alarm.signals(ROWS["r:rollo"]) == ["position"] and alarm.signals(ROWS["l:flur"]) == ["on"]
assert alarm.signals({"id": "x:klima", "kind": "sensor", "online": True, "temperature": 20.0}) == [], "a value that is no signal"
assert alarm.signals({**ROWS["c:tuer"], "online": False, "open": None}) == ["open"], "an offline contact can still be chosen"
cands = alarm.candidates(list(ROWS.values()) + [{"id": "x:klima", "kind": "sensor", "online": True, "temperature": 20.0},
                                                {**ROWS["c:tuer"], "id": "c:weg", "link_missing": True}])
assert [c["id"] for c in cands] == list(ROWS) and cands[0] == {"id": "c:tuer", "name": "Haustür", "room": "Flur", "room_id": "flur",
                                                               "kind": "contact", "signals": ["open"], "default": ["open"]}
print("2 detectors: contacts, motion, lamps, sockets (switched or power), buttons, speakers and blinds; devices without "
      "a signal and ones whose plugin is gone are not offered")

# ------------------------------------------------------------------ 3) hits are changes
CLOCK = [1_800_000_000.0]
alarm.time = SimpleNamespace(time=lambda: CLOCK[0])      # alarm.py only asks time.time()


def feed(did, signals, **values):
    """Hand new values of a device to the comparison and return the signals of its hits."""
    ROWS[did].update(values)
    sensor = {"device": did, "signals": signals, "delay": False}
    return [h["signal"] for h in alarm._feed(False, sensor, ROWS[did], alarm._values(ROWS[did]), CLOCK[0])]


alarm._seen[False].clear()
assert feed("c:fenster", ["open"]) == [], "the first look must only remember (the window is open)"
assert feed("c:fenster", ["open"]) == [] and feed("c:fenster", ["open"], open=False) == []
assert feed("c:fenster", ["open"], open=True) == ["open"] and feed("c:fenster", ["open"]) == [], "a hit is the change, once"
assert feed("l:flur", ["on"]) == [] and feed("l:flur", ["on"], on=True) == ["on"] and feed("l:flur", ["on"], on=False) == ["on"]
assert feed("s:tv", ["power"]) == [] and feed("s:tv", ["power"], power_w=12.0) == [] and feed("s:tv", ["power"], power_w=2.0) == []
assert feed("s:tv", ["power"], power_w=11.0) == [] and feed("s:tv", ["power"], power_w=12.5) == ["power"], \
    "power counts from its lowest level since arming"
assert feed("s:tv", ["power"], on=False) == [], "a signal that was not chosen is no hit"
assert feed("r:rollo", ["position"]) == [] and feed("r:rollo", ["position"], position=3.0) == []
assert feed("r:rollo", ["position"], position=6.0) == ["position"], "small steps add up"
assert feed("m:flur", ["motion"]) == [] and feed("m:flur", ["motion"], online=False, motion=True) == [], "no contact, no hit"
assert feed("m:flur", ["motion"], online=True) == ["motion"]
alarm.commanded("l:flur")
assert feed("l:flur", ["on"], on=True) == [], "what ComfyOS switched itself counted as a hit"
CLOCK[0] += alarm.QUIET + 1
assert feed("l:flur", ["on"], on=False) == ["on"], "the quiet time does not end"
alarm.commanded("c:tuer")
assert feed("c:tuer", ["open"]) == [] and feed("c:tuer", ["open"], open=True) == ["open"], "a contact always counts"
hit = alarm._hit({"delay": True}, ROWS["c:tuer"], "open", CLOCK[0])
assert hit == {"device": "c:tuer", "name": "Flur · Haustür", "signal": "open", "text": "wurde geöffnet", "at": CLOCK[0], "delay": True}
print("3 hits: the first look remembers, then only changes; power from its lowest level, small moves add up, nothing "
      "without contact; a device ComfyOS just switched is quiet – a contact never is")

# ------------------------------------------------------------------ 4/5) phases and what an alarm does
SWITCHED, PUSHED, HEARD, DOWN = [], [], [], []


async def fake_merged(max_age=None, prune=False):
    """The device list of this test."""
    return list(ROWS.values())


async def fake_apply(d, values, source):
    """The switching path of core: record, mark the device like control.py does and set the values."""
    SWITCHED.append((d["id"], dict(values), source))
    alarm.commanded(d["id"])
    ROWS[d["id"]].update(values)


async def fake_push(title, body, url="/#flow", skip=None):
    """Record a push instead of sending it."""
    PUSHED.append((title, body, url))
    return {}


core.merged_devices = core.all_devices = fake_merged
core.effective = lambda rows: rows
core.last_merge = lambda: SimpleNamespace(rows=list(ROWS.values()), complete=True)
core.integrations = lambda: [{"id": "p", "connected": not DOWN}]
core.apply_device = fake_apply
core.publish = lambda msg, to_plugins=True: HEARD.append((msg, to_plugins))
push.send_all = fake_push
alarm.kick = lambda: None        # the rounds of this test are called by hand
ALL = list(als.MODES)
CONFIG = {"sensors": [{"device": "c:tuer", "signals": ["open"], "delay": True, "modes": ALL},
                      {"device": "c:fenster", "signals": ["open"], "delay": False, "modes": ["away", "night"]},
                      {"device": "m:flur", "signals": ["motion"], "delay": False, "modes": ["away"]},
                      {"device": "l:flur", "signals": ["on"], "delay": False, "modes": ["away"]},
                      {"device": "s:tv", "signals": ["power"], "delay": False, "modes": ["away"]},
                      {"device": "t:taster", "signals": ["button"], "delay": False, "modes": ["away"]},
                      {"device": "r:rollo", "signals": ["position"], "delay": False, "modes": ["away"]}],
          "actions": {"devices": ["s:sirene", "a:box"]}}


def fresh(**change) -> None:
    """Disarmed, the home as at the start, nothing recorded; `change` replaces parts of the settings."""
    if state()["phase"] != "off":
        alarm.disarm()
    als.change(lambda d: d.update(state=als.idle_state()))       # also the last alarm goes
    ROWS.clear()
    ROWS.update(world())
    als.save_config({**CONFIG, **change})
    for memory in (alarm._seen, alarm._quiet, alarm._before):
        memory[False].clear()
    SWITCHED.clear()
    PUSHED.clear()
    HEARD.clear()
    del DOWN[:]


async def settle(seconds=0.0) -> None:
    """Let the background work of an alarm run."""
    for _ in range(30):
        await asyncio.sleep(0)
    if seconds:
        await asyncio.sleep(seconds)


async def phases() -> None:
    """Sections 4 and 5 – one event loop, like the running ComfyOS."""
    fresh()
    refused(lambda: alarm.arm("urlaub"), 404)
    als.save_config({**CONFIG, "modes": {"night": {"on": False}}})
    refused(lambda: alarm.arm("night"), 404)
    als.save_config({"sensors": CONFIG["sensors"][2:]})
    assert "noch kein Melder" in refused(lambda: alarm.arm("night"))
    fresh()
    st = alarm.arm("away")["state"]
    assert st["phase"] == "exit" and st["until"] - st["since"] == 60 and st["by"] == "user" and st["open"] == ["Bad · Fenster"], st
    assert log(3)[0] == "Scharf geschaltet: Abwesend – offen: Bad · Fenster", log(3)
    assert HEARD[-1] == ({"type": "alarm", "state": HEARD[-1][0]["state"]}, False) and HEARD[-1][0]["state"]["mode_name"] == "Abwesend"
    refused(lambda: alarm.arm("home"), 409)
    ROWS["c:tuer"]["open"] = True                    # leaving the home
    await alarm.tick()
    ROWS["c:tuer"]["open"] = False
    assert state()["phase"] == "exit" and state()["triggers"] == [], "a detector counted during the exit delay"
    CLOCK[0] += 61
    await alarm.tick()
    assert state()["phase"] == "armed" and log(2)[0] == "Scharf: Abwesend", log(2)
    ROWS["c:fenster"]["open"] = False
    await alarm.tick()
    assert state()["phase"] == "armed", "the window that was open while arming counted"
    ROWS["c:tuer"]["open"] = True
    await alarm.tick()
    st = state()
    assert st["phase"] == "entry" and st["until"] - st["since"] == 30 and len(st["triggers"]) == 1, st
    assert log(2)[0] == "Eingangsverzögerung läuft – Flur · Haustür wurde geöffnet" and not PUSHED and not SWITCHED
    ROWS["m:flur"]["motion"] = True                  # a detector without delay ends the entry delay
    await alarm.tick()
    await settle()
    st = state()
    assert st["phase"] == "alarm" and st["until"] - st["since"] == 5 * 60 and len(st["triggers"]) == 2, st
    assert st["last"] == {"at": CLOCK[0], "mode": "away", "name": "Flur · Bewegung", "text": "meldet Bewegung"}, st["last"]
    assert log(2)[0] == "Alarm – Flur · Bewegung meldet Bewegung"
    assert PUSHED == [("Alarm", "Flur · Bewegung meldet Bewegung (Abwesend)", "/#home")], PUSHED
    assert sorted(SWITCHED, key=lambda s: s[0]) == [
        ("a:box", {"playing": True, "volume": 60}, "alarm"), ("l:flur", {"on": True, "brightness": 100}, "alarm"),
        ("l:wohnen", {"on": True, "brightness": 100}, "alarm"), ("s:sirene", {"on": True}, "alarm")], SWITCHED
    assert core.source_tag(alarm.SOURCE) == " (Alarmanlage)"
    await alarm.tick()
    assert len(state()["triggers"]) == 2, "the lamp the alarm switched on counted as a detector"
    ROWS["s:tv"]["power_w"] = 60.0
    await alarm.tick()
    alarm.pressed("t:taster")
    alarm.pressed("t:taster")
    ROWS["r:rollo"]["position"] = 40.0
    await alarm.tick()
    st = state()
    assert [t["signal"] for t in st["triggers"]] == ["open", "motion", "power", "button", "position"], st["triggers"]
    assert st["phase"] == "alarm" and len(PUSHED) == 1 and any(m.startswith("Weiterer Melder – Flur · Taster") for m in log())
    del SWITCHED[:]
    CLOCK[0] += 5 * 60 + 1
    await alarm.tick()
    await settle()
    assert state()["phase"] == "armed" and state()["mode"] == "away" and log(2)[0] == "Alarm beendet – weiter scharf"
    assert sorted(SWITCHED, key=lambda s: s[0]) == [
        ("a:box", {"playing": False, "volume": 20}, "alarm"), ("l:flur", {"on": False}, "alarm"),
        ("l:wohnen", {"on": True, "brightness": 30}, "alarm"), ("s:sirene", {"on": False}, "alarm")], SWITCHED
    await alarm.tick()
    assert state()["phase"] == "armed", "setting the lamps back counted as a detector"
    CLOCK[0] += alarm.QUIET + alarm.REPEAT
    ROWS["l:flur"]["on"] = True                      # somebody switches the lamp by hand
    await alarm.tick()
    await settle()
    assert state()["phase"] == "alarm" and state()["last"]["text"] == "wurde geschaltet" and len(PUSHED) == 2
    last = state()["last"]
    assert alarm.disarm()["state"] == als.idle_state(last) and log(2)[0] == "Unscharf geschaltet – Alarm beendet"
    await settle()
    assert ROWS["s:sirene"]["on"] is False and ROWS["l:flur"]["on"] is True, "the lamp switched by hand did not stay on"
    print("4a away: exit delay, armed, a window open while arming named and ignored, entry delay by the door, alarm by "
          "motion, further detectors listed once, armed again after the duration, off with the last alarm kept")
    print("5a an alarm: one push, lamps and chosen devices on with the source of the alarm, never a hit of its own, "
          "everything back afterwards")

    # what a plugin reports by itself counts at once; a detector of another mode does not; the entry delay runs out
    fresh()
    st = alarm.arm("home")["state"]
    assert st["phase"] == "armed" and st["until"] == 0.0 and st["open"] == [], st
    await alarm.tick()
    alarm.pressed("t:taster")
    alarm.pushed("m:flur", {"motion": True})
    alarm.pushed("c:tuer", {"temperature": 20.0})
    assert state()["phase"] == "armed", "a detector of another mode or a value that is no signal counted"
    alarm.pushed("c:tuer", {"open": True})
    assert state()["phase"] == "entry", "a door reported by the plugin did not count at once"
    CLOCK[0] += 31
    await alarm.tick()
    await settle()
    assert state()["phase"] == "alarm" and log(2)[0] == "Alarm – Flur · Haustür wurde geöffnet (nicht rechtzeitig unscharf geschaltet)"
    alarm.disarm()
    await settle()
    # tamper: a detector that loses contact – not while its whole plugin is gone
    fresh(actions={"tamper": True, "lights": "none"})
    ROWS["c:fenster"]["open"] = False
    alarm.arm("night")
    await alarm.tick()
    DOWN.append(1)
    ROWS["c:fenster"]["online"] = False
    await alarm.tick()
    assert state()["phase"] == "armed", "a plugin that is gone counted as tamper"
    del DOWN[:]
    ROWS["c:fenster"]["online"] = True
    await alarm.tick()
    ROWS["c:fenster"]["online"] = False
    await alarm.tick()
    await settle()
    st = state()
    assert st["phase"] == "alarm" and st["triggers"][-1]["signal"] == als.TAMPER and st["last"]["text"] == als.TAMPER_TEXT, st
    assert not SWITCHED, "lamps were switched although the alarm switches none"
    fresh()
    await settle()
    ROWS["c:fenster"].update(open=False)
    alarm.arm("night")
    await alarm.tick()
    ROWS["c:fenster"]["online"] = False
    await alarm.tick()
    assert state()["phase"] == "armed", "tamper counted although it is switched off"
    # silent mode: only the push; an alarm raised by a flow keeps an armed system armed
    fresh(modes={"home": {"silent": True}})
    alarm.arm("home")
    assert alarm.raise_alarm("Flow „Panik“")["state"]["phase"] == "alarm"
    await settle()
    assert PUSHED == [("Alarm", "Flow „Panik“ hat den Alarm ausgelöst (Zuhause)", "/#home")] and not SWITCHED, (PUSHED, SWITCHED)
    alarm.raise_alarm("Flow „Panik“")
    assert len(state()["triggers"]) == 1 and len(PUSHED) == 1, "a second alarm began while one runs"
    CLOCK[0] += 5 * 60 + 1
    await alarm.tick()
    assert state()["phase"] == "armed" and state()["mode"] == "home"
    # an alarm by a flow while disarmed: everything an alarm does, off again afterwards
    fresh(actions={"devices": ["s:sirene"], "push": False, "rooms": ["wohnen"]})
    st = alarm.raise_alarm("Flow „Panik“")["state"]
    assert st["phase"] == "alarm" and st["mode"] == "" and st["by"] == "flow"
    await settle()
    assert not PUSHED and sorted(s[0] for s in SWITCHED) == ["l:wohnen", "s:sirene"], "push off or lamps of other rooms"
    refused(lambda: als.save_config(CONFIG), 409)
    CLOCK[0] += 5 * 60 + 1
    await alarm.tick()
    await settle()
    assert state()["phase"] == "off" and log(2)[0] == "Alarm beendet" and ROWS["s:sirene"]["on"] is False
    # test alarm: a few seconds of everything, detectors do not count, off again
    fresh()
    st = alarm.run_test()["state"]
    assert st["phase"] == "alarm" and st["test"] is True and st["by"] == "test" and st["until"] - st["since"] == alarm.TEST_SECONDS
    await settle()
    assert PUSHED == [("Probealarm", "Probealarm", "/#home")] and ROWS["s:sirene"]["on"] is True
    refused(alarm.run_test, 409)
    refused(lambda: alarm.arm("away"), 409)
    ROWS["c:tuer"]["open"] = True
    await alarm.tick()
    assert state()["triggers"] == [] and state()["last"] is None, "a test alarm listed a detector or counts as the last alarm"
    CLOCK[0] += alarm.TEST_SECONDS + 1
    await alarm.tick()
    await settle()
    assert state()["phase"] == "off" and log(2)[0] == "Probealarm beendet" and ROWS["s:sirene"]["on"] is False
    print("4b what a plugin reports counts at once, the entry delay runs out into the alarm, tamper only with contact "
          "to the plugin and only if chosen, a silent mode only sends the push, an alarm by a flow and the test alarm end by themselves")
    # blinking lamps stop with the alarm
    fresh(actions={"lights": "blink", "rooms": ["flur"]})
    keep, alarm.BLINK = alarm.BLINK, 0.01
    try:
        alarm.raise_alarm("Flow „Panik“")
        await settle(0.2)
        turns = [s[1].get("on") for s in SWITCHED if s[0] == "l:flur"]
        assert turns[:3] == [True, False, True] and {s[0] for s in SWITCHED} == {"l:flur"}, SWITCHED
        alarm.disarm()
        await settle(0.05)
        count = len(SWITCHED)
        await settle(0.05)
        assert len(SWITCHED) == count and ROWS["l:flur"]["on"] is False and SWITCHED[-1][1] == {"on": False}, SWITCHED[-3:]
    finally:
        alarm.BLINK = keep
    print("5b blinking lamps stop with the alarm and go back to what they were")

    # -------------------------------------------------------------- 6) automatic
    fresh(auto={"away": "night", "home": True})
    alarm.home_changed("PRESENT")
    assert state()["phase"] == "off"
    alarm.home_changed("AWAY")
    assert state()["phase"] == "armed" and state()["mode"] == "night" and state()["by"] == "home"
    assert log(2)[0].startswith("Scharf geschaltet: Nacht (Zuhause/Abwesend)")
    alarm.home_changed("AWAY")
    alarm.home_changed("PRESENT")
    assert state()["phase"] == "off" and log(2)[0] == "Unscharf geschaltet (Zuhause/Abwesend)"
    fresh(auto={"away": "night"}, sensors=CONFIG["sensors"][2:])
    alarm.home_changed("AWAY")                       # no detector in that mode: said in the log, never an error
    assert state()["phase"] == "off" and log(2)[0].startswith("Nicht scharf geschaltet: Im Modus „Nacht“")
    fresh(auto={"away": "", "home": False})
    alarm.arm("home")
    alarm.home_changed("PRESENT")
    alarm.home_changed("AWAY")
    assert state()["phase"] == "armed" and state()["mode"] == "home", "at home/away switched although nothing is chosen"

    def at(hour, minute) -> float:
        """A point in time of the local day."""
        return datetime(2027, 1, 10, hour, minute, 20).timestamp()
    fresh(modes={"night": {"schedule": {"on": True, "from": "23:00", "to": "06:00"}},
                 "home": {"schedule": {"on": True, "from": "12:00", "to": "12:00"}}})
    alarm._minute[False] = ""
    alarm._schedule(False, als.get(), at(23, 0))
    assert state()["phase"] == "off", "the minute of the start armed (a restart would arm twice)"
    alarm._schedule(False, als.get(), at(12, 0))
    assert state()["phase"] == "off", "a schedule without a span armed"
    alarm._schedule(False, als.get(), at(23, 0))
    alarm._schedule(False, als.get(), at(23, 0))
    assert state()["phase"] == "armed" and state()["mode"] == "night" and state()["by"] == "schedule"
    assert log(2)[0].startswith("Scharf geschaltet: Nacht (Zeitplan)")
    alarm._schedule(False, als.get(), at(6, 0))
    assert state()["phase"] == "off" and log(2)[0] == "Unscharf geschaltet (Zeitplan)"
    alarm.arm("night")                               # armed by hand: the schedule does not disarm it
    alarm._schedule(False, als.get(), at(5, 59))
    alarm._schedule(False, als.get(), at(6, 0))
    assert state()["phase"] == "armed"
    alarm.disarm()
    await core.flow_alarm("away", "Test")
    assert state()["phase"] == "exit" and state()["by"] == "flow"
    await core.flow_alarm("disarm", "Test")
    assert state()["phase"] == "off" and log(2)[0] == "Unscharf geschaltet (Flow)"
    await core.flow_alarm("trigger", "Test")
    await settle()
    assert state()["phase"] == "alarm" and state()["last"]["name"] == "Flow „Test“"
    alarm.restored()
    assert state()["phase"] == "off" and state()["last"]["name"] == "Flow „Test“" and alarm._watching[False] is False
    await alarm._undo()
    print("6 automatic: armed with away and disarmed with at home only if chosen, the daily times arm and disarm what "
          "they armed themselves, the flow hook arms, disarms and raises an alarm, a restored backup is disarmed")


asyncio.run(phases())

# ------------------------------------------------------------------ 7) the code
fresh()
assert not als.has_pin() and als.check_pin("") and als.check_pin("0000"), "without a code everything passes"
for bad in ("123", "123456789", "12ab", "", 1234):
    refused(lambda bad=bad: als.set_pin(bad))
als.set_pin(PIN)
stored = settings_store.get_secret(als.PIN_SECRET)
assert als.has_pin() and PIN not in stored and "$" in stored and len(stored) > 80, "the code is not kept as a salted hash"
assert PIN not in als.ALARM_FILE.read_text(encoding="utf-8") and "pin" not in als.get()
assert als.check_pin(PIN) and not als.check_pin("4712") and not als.check_pin(None) and not als.check_pin(PIN + "0")
assert als.check_pin(PIN) and als.pin_blocked() == 0
for _ in range(als.FAILS_PER_LOCK - 1):
    assert not als.check_pin("0000") and als.pin_blocked() == 0
assert not als.check_pin("0000") and 0 < als.pin_blocked() <= als.LOCK_SECONDS, "the fifth wrong code does not block"
als._fails[1] = 0.0
for _ in range(als.FAILS_PER_LOCK):
    als.check_pin("0000")
assert als.LOCK_SECONDS < als.pin_blocked() <= 2 * als.LOCK_SECONDS, "the block does not grow"
als._fails[:] = [0, 0.0, 0]
settings_store.set_secret(als.PIN_SECRET, "kaputt")
assert not als.check_pin(PIN), "an unreadable entry opened"
als.set_pin(None)
assert not als.has_pin() and settings_store.get_secret(als.PIN_SECRET) in (None, "")
print("7 code: 4–8 digits, kept only as salted hash in the secret store, the fifth wrong one in a row blocks – longer "
      "each time; an unreadable entry never opens")

# ------------------------------------------------------------------ 8) routes
ROUTES = [("GET", "/api/alarm"), ("GET", "/api/alarm/devices"), ("PUT", "/api/alarm/config"), ("POST", "/api/alarm/arm"),
          ("POST", "/api/alarm/disarm"), ("POST", "/api/alarm/test"), ("PUT", "/api/alarm/pin")]
auth.set_password(PASSWORD)
fresh()
with TestClient(main.app) as client:
    for method, url in ROUTES:
        assert client.request(method, url, json={}).status_code == 401, f"{method} {url} reachable without login"
    client.cookies.set(auth.COOKIE, auth.create_session("test"))
    d = code(client.get("/api/alarm"))
    assert d["state"]["phase"] == "off" and d["state"]["ready"] is True and d["pin"] is False and d["outdated"] is False
    assert d["limits"] == {"sensors": als.MAX_SENSORS, "devices": als.MAX_DEVICES, "delay": als.DELAY_MAX,
                           "duration": list(als.DURATION), "pin": list(als.PIN_LENGTH)}
    assert d["mode_names"] == als.MODE_NAMES and d["signals"]["open"] == "wurde geöffnet" and len(d["sensors"]) == 7
    assert [c["id"] for c in code(client.get("/api/alarm/devices"))["devices"]] == list(ROWS)
    body = {"sensors": [{"device": "c:tuer", "signals": ["open", "rakete"], "delay": True, "modes": ["home", "away"]}],
            "modes": {"home": {"on": True, "exit": 0, "entry": 45, "schedule": {"on": True, "from": "22:00", "to": "06:30"}},
                      "night": {"on": False}},
            "actions": {"lights": "none", "duration": 2, "devices": ["s:sirene"]}, "auto": {"away": "away", "home": True}}
    d = code(client.put("/api/alarm/config", json=body))
    assert d["sensors"] == [{"device": "c:tuer", "signals": ["open"], "delay": True, "modes": ["away", "home"]}]
    assert d["modes"]["home"]["entry"] == 45 and d["modes"]["home"]["schedule"] == {"on": True, "from": "22:00", "to": "06:30"}
    assert d["modes"]["night"]["on"] is False and d["actions"]["duration"] == 2 and d["auto"] == {"away": "away", "home": True}
    assert HEARD and HEARD[-1][0]["type"] == "alarm" and HEARD[-1][1] is False, "the pages did not hear the change"
    for wrong in ({"sensors": [{"device": "c:tuer"}] * (als.MAX_SENSORS + 1)}, {"sensors": [{"device": "x" * 161}]},
                  {"modes": {"home": {"exit": als.DELAY_MAX + 1}}}, {"actions": {"duration": 61}}, {"actions": {"volume": 0}},
                  {"actions": {"devices": ["s"] * (als.MAX_DEVICES + 1)}}, {"sensors": "viele"}):
        code(client.put("/api/alarm/config", json=wrong), 422)
    code(client.post("/api/alarm/arm", json={"mode": "night"}), 404)
    code(client.post("/api/alarm/arm", json={"mode": "x" * 11}), 422)
    code(client.post("/api/alarm/arm", json={}), 422)
    d = code(client.post("/api/alarm/arm", json={"mode": "home"}))
    assert d["state"]["phase"] == "armed" and d["state"]["mode_name"] == "Zuhause" and d["state"]["now"] > 0
    code(client.post("/api/alarm/arm", json={"mode": "home"}), 409)
    code(client.put("/api/alarm/config", json=body), 409)
    code(client.post("/api/alarm/test", json={}), 409)
    # the code: only with the ComfyOS password; then disarming needs it
    code(client.put("/api/alarm/pin", json={"password": "falsch", "pin": PIN}), 401)
    code(client.put("/api/alarm/pin", json={"pin": PIN}), 422)
    code(client.put("/api/alarm/pin", json={"password": PASSWORD, "pin": "12ab"}), 400)
    code(client.put("/api/alarm/pin", json={"password": PASSWORD, "pin": "1" * 9}), 422)
    assert not als.has_pin()
    assert code(client.put("/api/alarm/pin", json={"password": PASSWORD, "pin": PIN})) == {"ok": True, "pin": True}
    seen = client.get("/api/alarm")
    assert seen.json()["pin"] is True and seen.json()["state"]["pin"] is True and PIN not in seen.text
    assert any(e["type"] == "security" and e["message"] == "Alarmanlage: Code gesetzt" for e in events.recent(10))
    assert all(PIN not in e["message"] for e in events.recent(50)), "the code is in the event log"
    code(client.post("/api/alarm/disarm", json={}), 403)
    code(client.post("/api/alarm/disarm", json={"pin": "x" * 9}), 422)
    for _ in range(als.FAILS_PER_LOCK - 1):
        code(client.post("/api/alarm/disarm", json={"pin": "0000"}), 403)
    assert state()["phase"] == "armed"
    assert any(e["type"] == "security" and e["message"].startswith("Alarmanlage: Code-Eingabe von ") for e in events.recent(10))
    assert "warten" in code(client.post("/api/alarm/disarm", json={"pin": PIN}), 429)["detail"]
    assert state()["phase"] == "armed", "a blocked keypad disarmed"
    als._fails[:] = [0, 0.0, 0]
    d = code(client.post("/api/alarm/disarm", json={"pin": PIN}))
    assert d["state"]["phase"] == "off"
    code(client.post("/api/alarm/disarm", json={}))                  # disarmed already: nothing to protect
    d = code(client.post("/api/alarm/test", json={}))
    assert d["state"]["phase"] == "alarm" and d["state"]["test"] is True
    assert code(client.post("/api/alarm/disarm", json={}))["state"]["phase"] == "off", "a test alarm asked for the code"
    assert code(client.put("/api/alarm/pin", json={"password": PASSWORD, "pin": None})) == {"ok": True, "pin": False}
print("8 routes: only signed in; settings checked, limits 422, arming 404/409, the code only with the ComfyOS password "
      "and never in an answer or the log, a wrong code 403, the keypad blocked 429 and logged, a test alarm ends without")

# ------------------------------------------------------------------ 9) backup, demo, supervision
assert "alarm.json" in backup_store._DATA_FILES
assert all(demo.allowed(m, u) for m, u in ROUTES if u != "/api/alarm/pin"), "the demo cannot use the alarm system"
assert not demo.allowed("PUT", "/api/alarm/pin"), "the demo may set a code"
fresh()
als.set_pin(PIN)
real = als.ALARM_FILE.read_bytes()
del PUSHED[:]
demo.reset()
mark = demo.enter()
try:
    seeded = als.get()
    assert len(seeded["sensors"]) >= 10 and seeded["sensors"][0]["delay"] is True and seeded["state"]["phase"] == "off"
    assert all(s["device"].startswith("demo:") and s["signals"] and s["modes"] for s in seeded["sensors"]), seeded["sensors"]
    assert not als.has_pin() and als.check_pin(""), "the demo reads the real code"
    refused(lambda: als.set_pin("1234"), 403)
    assert alarm.arm("home")["state"]["phase"] == "armed"
    assert (demo.DEMO_DIR / "alarm.json").is_file() and alarm._watching[True] and not alarm._watching[False]
    asyncio.run(alarm._react("Demo"))
    assert PUSHED == [], "the demo sent a push"
    alarm.disarm()
finally:
    demo.leave(mark)
assert als.ALARM_FILE.read_bytes() == real and als.has_pin(), "the demo touched the real alarm system"
als.set_pin(None)
src = (ROOT / "backend" / "app" / "core.py").read_text(encoding="utf-8")
assert "tasks.spawn(alarm.TASK, alarm.loop)" in src and "await alarm.tick()" in src
ctl = (ROOT / "backend" / "app" / "control.py").read_text(encoding="utf-8")
assert ctl.count("alarm.commanded(") >= 2, "a switching path does not tell the alarm system what ComfyOS switched"
print("9 backup file; the demo is seeded ready to arm, writes its own alarm.json, has no code and sends no push; the "
      "loop runs under supervision, the demo runs it in its live comparison; the switching paths mark their devices")

print("ALL ALARM TESTS OK")
