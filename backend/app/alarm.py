"""Alarm system at work (since 0.44): arm and disarm, watch the detectors of alarm_store, run the delays and do what
an alarm does.

The phases (`state.phase`):

    off ──arm──▶ exit ──time to leave is up──▶ armed ──hit──▶ entry ──time to disarm is up──▶ alarm
                                                 ▲   └──────hit of a detector without delay──────▶ │
                                                 └────────── the alarm lasted `duration` ──────────┘
    `disarm` leads back to off from everywhere and undoes what the alarm switched.

**Hits are changes, never states.** `_feed` compares what a detector reports with what it reported before; the
first look after arming only remembers. A window that is open while the home is armed therefore does not count until
it was closed once (`state.open` names it), and a restart of ComfyOS starts from what it finds – what happened
while it was down is not caught up.

**Where the values come from:** a round of the loop (`tick`, every TICK seconds while armed – it asks the plugins
like an open page does) and, at once, what a plugin reports by itself (`pushed`, `pressed` – called by core.py for
the real home).

**What ComfyOS switched itself never counts:** every switching path marks its device (`commanded`, called by
control.py); for QUIET seconds a change of "on", power, playback or position at that device is no hit – an app
user, a flow, the heating plan, a scene, the alarm itself. Contacts, motion and alarm signals always count.

**An alarm** (`_react`): a push to every browser with push, the lamps on or blinking, chosen sockets and speakers on –
all through the switching paths of core (device lock, event log with "(Alarmanlage)"). What was on before is
remembered and set back when the alarm ends or is disarmed (`_undo`). A mode with `silent` only sends the push.

The demo home has its own memory (`_seen`, `_quiet`, … per home), runs `tick` in `core.demo_live_loop`, writes
data/demo/alarm.json, has no code and never sends a push.
"""
from __future__ import annotations

import asyncio
import time
from datetime import datetime
from typing import Any

from fastapi import HTTPException

from . import alarm_store as store, core, demo, events, plugins, push, tasks

TICK = 3.0               # s – how often the detectors are compared while the system is armed
IDLE = 10.0              # s – how often the loop looks at the schedule while it is disarmed
TASK = "alarmanlage"     # name of the background task and of its reports
SOURCE = "alarm"         # switching source of what an alarm switches (core.source_tag: "(Alarmanlage)")
QUIET = 15.0             # s – this long after a command a change at that device is ComfyOS' own doing
REPEAT = 30.0            # s – the same hit of the same detector is listed once in this time
POWER_STEP = 10.0        # W – a rise by this much counts as "somebody switched something on"
POSITION_STEP = 5.0      # % – a blind moved by this much
BLINK = 3.0              # s – between two turns of blinking lamps
TEST_SECONDS = 20        # a test alarm lasts this long
COMMANDED = ("on", "power", "playing", "position")   # signals ComfyOS can cause itself
# device row key -> signal it feeds
KEYS = {"open": "open", "motion": "motion", "alarm": "alarm", "on": "on", "power_w": "power", "playing": "playing",
        "position": "position"}
# what a device of this kind can report even while it reports nothing (offline, no value yet)
KIND_SIGNALS = {"contact": ("open",), "motion": ("motion",), "smoke": ("alarm",), "light": ("on",), "switch": ("on",),
                "media": ("playing",), "cover": ("position",), "button": ("button",)}

# per home (False = real, True = demo)
_seen: dict[bool, dict[str, dict[str, Any]]] = {False: {}, True: {}}      # device -> signal -> value seen last
_quiet: dict[bool, dict[str, float]] = {False: {}, True: {}}              # device -> ComfyOS switched it, quiet until
_before: dict[bool, dict[str, dict[str, Any]]] = {False: {}, True: {}}    # device -> its state before the alarm
_reacting: dict[bool, asyncio.Task | None] = {False: None, True: None}    # the running reaction of an alarm
_watching: dict[bool, bool] = {False: False, True: False}                 # phase of WATCHING (cheap test for `pushed`)
_minute: dict[bool, str] = {False: "", True: ""}                          # the minute the schedule looked at last
_running: set[bool] = set()
_again: set[bool] = set()


# ---------------------------------------------------------------- what a device can report
def _values(d: dict[str, Any]) -> dict[str, Any]:
    """The values of a device that can be a signal right now: signal -> value. Nothing for a device without contact –
    unknown changes nothing."""
    if d.get("online") is not True:
        return {}
    out: dict[str, Any] = {}
    for key in ("open", "motion", "alarm", "playing"):
        if isinstance(d.get(key), bool):
            out[key] = d[key]
    if d.get("kind") in ("light", "switch") and isinstance(d.get("on"), bool):
        out["on"] = d["on"]
    for key, signal in (("power_w", "power"), ("position", "position")):
        v = d.get(key)
        if isinstance(v, (int, float)) and not isinstance(v, bool) and (key == "power_w" or d.get("kind") == "cover"):
            out[signal] = float(v)
    return out


def signals(d: dict[str, Any]) -> list[str]:
    """The signals a device offers as a detector, in the order of the store: what it reports right now, what its
    kind reports and "button" for a device with buttons."""
    have = set(_values(d)) | set(KIND_SIGNALS.get(str(d.get("kind")), ()))
    if d.get("buttons"):
        have.add("button")
    return [s for s in store.SIGNALS if s in have]


def default_signals(d: dict[str, Any]) -> list[str]:
    """The signals a new detector starts with: the one its kind stands for – power only when chosen."""
    offered = signals(d)
    first = [s for s in KIND_SIGNALS.get(str(d.get("kind")), ()) if s in offered]
    return first or [s for s in offered if s != "power"][:1]


def _place(d: dict[str, Any]) -> str:
    """Room and name of a device, e.g. "Flur · Haustür"."""
    name = str(d.get("name") or d.get("id") or "Gerät")
    return (f"{d['room']} · {name}" if d.get("room") else name)[:store.MAX_TEXT]


def candidates(devices: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Every device that can be a detector, for the interface: id, name, room, kind, the signals it offers and the
    ones it would start with. Lamps, sockets and speakers are among them – the dialog "Im Alarm" picks from the same
    list."""
    out = []
    for d in devices:
        offered = signals(d) if d.get("id") and not d.get("link_missing") else []
        if offered:
            out.append({"id": d["id"], "name": d.get("name"), "room": d.get("room"), "room_id": d.get("room_id"),
                        "kind": d.get("kind"),
                        "signals": offered, "default": default_signals(d)})
    return out


# ---------------------------------------------------------------- hits
def commanded(device_id: Any) -> None:
    """ComfyOS is about to switch this device (control.py, every switching path): what changes there in the next
    QUIET seconds is its own doing and no hit."""
    quiet = _quiet[demo.active()]
    quiet[str(device_id)] = time.time() + QUIET
    if len(quiet) > 500:      # keep memory small
        now = time.time()
        for key in [k for k, until in quiet.items() if until < now]:
            quiet.pop(key, None)


def _feed(home: bool, sensor: dict[str, Any], d: dict[str, Any], vals: dict[str, Any], now: float) -> list[dict[str, Any]]:
    """Compare the values of one detector with what it reported last and remember them. Returns its hits: a contact
    that opened, motion or an alarm signal that began, a lamp or socket that was switched either way, power that rose
    by POWER_STEP above its lowest level, playback that began, a blind that moved. The first value of a signal only
    remembers; a signal ComfyOS can cause itself is no hit while the device is quiet (`commanded`)."""
    did = str(d["id"])
    mem = _seen[home].setdefault(did, {})
    quiet = now < _quiet[home].get(did, 0.0)
    hits = []
    for signal in sensor["signals"]:
        if signal not in vals:
            continue
        v, old = vals[signal], mem.get(signal)
        mem[signal] = v
        if old is None:
            continue
        if signal == "on":
            fired = v != old
        elif signal == "power":
            fired = v >= old + POWER_STEP
            if not fired:
                mem[signal] = min(old, v)     # the lowest level since arming is what a rise is measured against
        elif signal == "position":
            fired = abs(v - old) >= POSITION_STEP
            if not fired:
                mem[signal] = old             # small steps add up instead of sliding the reference along
        else:
            fired = v is True and old is False
        if fired and not (quiet and signal in COMMANDED):
            hits.append(_hit(sensor, d, signal, now))
    return hits


def _hit(sensor: dict[str, Any], d: dict[str, Any], signal: str, now: float) -> dict[str, Any]:
    """One hit as the state keeps it – plus `delay`, which decides between entry delay and alarm and is not stored."""
    text = store.TAMPER_TEXT if signal == store.TAMPER else store.SIGNALS[signal]
    return {"device": str(d["id"]), "name": _place(d), "signal": signal, "text": text, "at": now,
            "delay": bool(sensor.get("delay"))}


def _scan(home: bool, data: dict[str, Any], devices: list[dict[str, Any]], now: float, complete: bool,
          down: set[str]) -> list[dict[str, Any]]:
    """One comparison of all detectors of the armed mode with the device list. With `actions.tamper` a detector that
    had contact and lost it is a hit too – unless the device list is incomplete or its whole plugin is gone (the
    watchers report that)."""
    mode = data["state"]["mode"]
    sensors = {s["device"]: s for s in data["sensors"] if mode in s["modes"]}
    hits = []
    for d in devices:
        sensor = sensors.get(d.get("id"))
        if sensor is None or d.get("link_missing"):
            continue
        hits += _feed(home, sensor, d, _values(d), now)
        mem = _seen[home].setdefault(str(d["id"]), {})
        online = d.get("online")
        if isinstance(online, bool):
            if data["actions"]["tamper"] and mem.get("online") is True and not online and complete \
                    and d.get("plugin") not in down:
                hits.append(_hit(sensor, d, store.TAMPER, now))
            if online or complete:
                mem["online"] = online
    return hits


def _row(device_id: str) -> dict[str, Any] | None:
    """The row of a device from the last merged state (with its effective room), None if it is not known there."""
    merge = core.last_merge()
    rows = core.effective(merge.rows) if merge else []
    return next((d for d in rows if d.get("id") == device_id), None)


def _sensor_of(data: dict[str, Any], device_id: str) -> dict[str, Any] | None:
    """The detector entry of a device in the armed mode, None if it is none."""
    mode = data["state"]["mode"]
    return next((s for s in data["sensors"] if s["device"] == device_id and mode in s["modes"]), None)


def pushed(device_id: str, changes: dict[str, Any]) -> None:
    """A plugin reported new values of a device by itself (core._plugin_device_changed, real home): look at them at
    once instead of with the next round – a short motion or a door that opens and shuts again is not missed."""
    home = demo.active()
    if not _watching[home] or not any(k in KEYS for k in changes):
        return
    data = store.get()
    sensor = _sensor_of(data, device_id) if data["state"]["phase"] in store.WATCHING else None
    d = _row(device_id) if sensor else None
    if d is None:
        return
    vals = _values({**d, **changes})
    now = time.time()
    for hit in _feed(home, sensor, d, {s: v for s, v in vals.items() if any(KEYS.get(k) == s for k in changes)}, now):
        _trigger(hit)


def pressed(device_id: str) -> None:
    """A button of a device was pressed (core._plugin_button_pressed, real home): a hit if the device is a detector
    with the signal "button"."""
    home = demo.active()
    if not _watching[home]:
        return
    data = store.get()
    sensor = _sensor_of(data, device_id) if data["state"]["phase"] in store.WATCHING else None
    d = _row(device_id) if sensor and "button" in sensor["signals"] else None
    if d is not None:
        _trigger(_hit(sensor, d, "button", time.time()))


# ---------------------------------------------------------------- state
def publish(data: dict[str, Any] | None = None) -> None:
    """Tell the open pages the state (never the plugins – nothing changed at a device)."""
    core.publish({"type": "alarm", "state": store.state_view(data)}, to_plugins=False)


def _note(data: dict[str, Any]) -> None:
    """After every change of the state: remember whether detectors are watched and tell the pages."""
    _watching[demo.active()] = data["state"]["phase"] in store.WATCHING
    publish(data)


def _to_alarm(st: dict[str, Any], data: dict[str, Any], now: float, name: str, text: str) -> None:
    """Move the state into the alarm and remember it as the last one."""
    st.update(phase="alarm", since=now, until=now + data["actions"]["duration"] * 60)
    st["last"] = {"at": now, "mode": st["mode"], "name": name, "text": text}


def _trigger(hit: dict[str, Any]) -> str | None:
    """A detector reported a hit: list it and move on – armed → entry delay (a detector with delay) or alarm, entry
    delay → alarm for a detector without delay. Returns "entry", "alarm", "more" (listed, nothing new) or None."""
    now = hit["at"]

    def run(data: dict[str, Any]) -> str | None:
        """Decide under the lock of the store."""
        st = data["state"]
        if st["phase"] not in store.WATCHING or st["test"]:
            return None
        if any(t["device"] == hit["device"] and t["signal"] == hit["signal"] and now - t["at"] < REPEAT
               for t in st["triggers"]):
            return None
        st["triggers"] = (st["triggers"] + [{k: v for k, v in hit.items() if k != "delay"}])[-store.MAX_TRIGGERS:]
        entry = data["modes"][st["mode"]]["entry"] if st["mode"] in data["modes"] else 0
        if st["phase"] == "armed" and hit["delay"] and entry > 0:
            st.update(phase="entry", since=now, until=now + entry)
            return "entry"
        if st["phase"] == "armed" or (st["phase"] == "entry" and not hit["delay"]):
            _to_alarm(st, data, now, hit["name"], hit["text"])
            return "alarm"
        return "more"
    what = store.change(run)
    if what is None:
        return None
    line = f"{hit['name']} {hit['text']}"
    if what == "entry":
        events.log("alarm", f"Eingangsverzögerung läuft – {line}")
    elif what == "alarm":
        events.log("alarm", f"Alarm – {line}")
        _start_reaction(line)
    else:
        events.log("alarm", f"Weiterer Melder – {line}")
    _note(store.get())
    return what


def _open_now(data: dict[str, Any], mode: str) -> list[str]:
    """Detectors of a mode that are open right now (last merged state) – they do not count until they closed once."""
    merge = core.last_merge()
    rows = {d.get("id"): d for d in (core.effective(merge.rows) if merge else [])}
    out = []
    for s in data["sensors"]:
        d = rows.get(s["device"])
        if d and mode in s["modes"] and "open" in s["signals"] and d.get("open") is True and d.get("online"):
            out.append(_place(d))
    return out[:store.MAX_OPEN]


def arm(mode: str, by: str = "user") -> dict[str, Any]:
    """Arm in a mode: the exit delay begins (or the system is armed at once without one). Raises AlarmError for an
    unknown or switched-off mode, one without detectors or a system that is armed already."""
    home, now = demo.active(), time.time()

    def run(data: dict[str, Any]) -> dict[str, Any]:
        """Set the new state under the lock of the store."""
        if mode not in store.MODES or not data["modes"][mode]["on"]:
            raise store.AlarmError("Diesen Modus gibt es nicht.", 404)
        if data["state"]["phase"] != "off":
            raise store.AlarmError("Die Alarmanlage ist schon scharf.", 409)
        if not any(mode in s["modes"] and s["signals"] for s in data["sensors"]):
            raise store.AlarmError(f"Im Modus „{store.MODE_NAMES[mode]}“ ist noch kein Melder eingerichtet.")
        leave = data["modes"][mode]["exit"]
        data["state"] = {**store.idle_state(data["state"]["last"]), "phase": "exit" if leave else "armed", "mode": mode,
                         "by": by if by in store.SOURCES else "user", "since": now, "until": now + leave if leave else 0.0,
                         "open": _open_now(data, mode)}
        return data
    data = store.change(run)
    _seen[home].clear()        # the first look after arming only remembers
    st = data["state"]
    events.log("alarm", f"Scharf geschaltet: {store.MODE_NAMES[mode]}" + _by(by)
               + (f" – offen: {', '.join(st['open'])}" if st["open"] else ""))
    _note(data)
    kick()
    return data


def disarm(by: str = "user") -> dict[str, Any]:
    """Disarm from any phase: the state is off (the last alarm stays), what an alarm switched goes back."""
    home = demo.active()

    def run(data: dict[str, Any]) -> tuple[dict[str, Any], str]:
        """Set the state to off under the lock of the store; returns the phase it had."""
        was = data["state"]["phase"]
        data["state"] = store.idle_state(data["state"]["last"])
        return data, was
    data, was = store.change(run)
    _seen[home].clear()
    if was != "off":
        events.log("alarm", "Unscharf geschaltet" + _by(by) + (" – Alarm beendet" if was == "alarm" else ""))
    if was == "alarm":
        _background(_undo, _reacting[home])
    _note(data)
    return data


def raise_alarm(name: str, by: str = "flow") -> dict[str, Any]:
    """An alarm at once, armed or not (flow node "Alarmanlage" → "Alarm auslösen", e.g. a panic button). After its
    duration an armed system stays armed, a disarmed one is off again. Nothing new while an alarm runs already."""
    now = time.time()

    def run(data: dict[str, Any]) -> bool:
        """Move into the alarm under the lock of the store."""
        st = data["state"]
        if st["phase"] == "alarm":
            return False
        if st["phase"] == "off":
            st.update(by=by if by in store.SOURCES else "flow")
        st["triggers"] = (st["triggers"] + [{"device": "", "name": name[:store.MAX_TEXT], "signal": "flow",
                                             "text": "hat den Alarm ausgelöst", "at": now}])[-store.MAX_TRIGGERS:]
        _to_alarm(st, data, now, name[:store.MAX_TEXT], "hat den Alarm ausgelöst")
        return True
    if store.change(run):
        events.log("alarm", f"Alarm – {name} hat ihn ausgelöst")
        _start_reaction(f"{name} hat den Alarm ausgelöst")
    data = store.get()
    _note(data)
    kick()
    return data


def run_test() -> dict[str, Any]:
    """A test alarm from the disarmed system: TEST_SECONDS of everything a real alarm does (the push says "Probealarm"),
    then off again. Raises AlarmError while the system is armed."""
    now = time.time()

    def run(data: dict[str, Any]) -> dict[str, Any]:
        """Start the test under the lock of the store."""
        if data["state"]["phase"] != "off":
            raise store.AlarmError("Ein Probealarm geht nur, solange die Alarmanlage unscharf ist.", 409)
        data["state"] = {**store.idle_state(data["state"]["last"]), "phase": "alarm", "by": "test", "since": now,
                         "until": now + TEST_SECONDS, "test": True}
        return data
    data = store.change(run)
    events.log("alarm", "Probealarm gestartet")
    _start_reaction("Probealarm", test=True)
    _note(data)
    kick()
    return data


def restored() -> None:
    """After a restore of a backup: the system is disarmed, whatever state the backup carried – an alarm of another
    day must not go off, and the memory of the detectors starts anew."""
    def run(data: dict[str, Any]) -> None:
        """Set the state to off, the last alarm stays."""
        data["state"] = store.idle_state(data["state"]["last"])
    store.change(run)
    home = demo.active()
    _seen[home].clear()
    _watching[home] = False


def _by(by: str) -> str:
    """Suffix for the event log that says who armed or disarmed."""
    return {"flow": " (Flow)", "home": " (Zuhause/Abwesend)", "schedule": " (Zeitplan)"}.get(by, "")


def home_changed(state: str) -> None:
    """The home was set to at home or away (core.apply_home): arm the mode chosen for "Abwesend", disarm on
    "Zuhause" if that is switched on. Never raises – the home state does not depend on the alarm system."""
    try:
        data = store.get()
        phase = data["state"]["phase"]
        if state == "AWAY" and data["auto"]["away"] and phase == "off":
            arm(data["auto"]["away"], "home")
        elif state == "PRESENT" and data["auto"]["home"] and phase != "off":
            disarm("home")
    except store.AlarmError as exc:
        events.log("alarm", f"Nicht scharf geschaltet: {exc}")
    except Exception as exc:
        tasks.report(TASK, type(exc).__name__, "Scharfschalten mit Zuhause/Abwesend gescheitert")


def _schedule(home: bool, data: dict[str, Any], now: float) -> None:
    """The daily times of the modes, looked at once per minute: at `from` a disarmed system is armed in that mode, at
    `to` it is disarmed again if the schedule armed it and it is still in that mode (never out of an alarm)."""
    minute = datetime.fromtimestamp(now).strftime("%H:%M")
    if minute == _minute[home]:
        return
    first, _minute[home] = not _minute[home], minute
    if first:
        return        # the minute of the start is not due: a restart must not arm or disarm a second time
    st = data["state"]
    for mode in store.MODES:
        plan = data["modes"][mode]["schedule"]
        if not plan["on"] or not data["modes"][mode]["on"] or plan["from"] == plan["to"]:
            continue
        try:
            if minute == plan["from"] and st["phase"] == "off":
                arm(mode, "schedule")
                return
            if minute == plan["to"] and st["mode"] == mode and st["by"] == "schedule" and st["phase"] in ("exit", "armed"):
                disarm("schedule")
                return
        except store.AlarmError as exc:
            events.log("alarm", f"Zeitplan {store.MODE_NAMES[mode]}: {exc}")


def _timers(now: float) -> str | None:
    """Move a phase on whose time is up: exit → armed, entry → alarm, alarm → armed again (off after a test or an
    alarm without a mode). Returns what happened – "armed", "alarm", "ended" (armed again), "over" (off again) or
    "tested" – or None."""
    def run(data: dict[str, Any]) -> str | None:
        """Decide under the lock of the store."""
        st = data["state"]
        if st["phase"] not in ("exit", "entry", "alarm") or now < st["until"]:
            return None
        if st["phase"] == "exit":
            st.update(phase="armed", since=now, until=0.0)
            return "armed"
        if st["phase"] == "entry":
            first = st["triggers"][-1] if st["triggers"] else {"name": "Melder", "text": ""}
            _to_alarm(st, data, now, first["name"], first["text"])
            return "alarm"
        if st["test"] or st["mode"] not in store.MODES:
            data["state"] = store.idle_state(st["last"])
            return "tested" if st["test"] else "over"
        st.update(phase="armed", since=now, until=0.0)
        return "ended"
    return store.change(run)


# ---------------------------------------------------------------- what an alarm does
def _start_reaction(line: str, test: bool = False) -> None:
    """Begin what an alarm does, in the background: nothing here may hold up the detectors."""
    home = demo.active()
    old = _reacting[home]
    if old is not None and not old.done():
        return
    _reacting[home] = _background(_react, line, test)


def _lamp(d: dict[str, Any], rooms: list[str]) -> bool:
    """A lamp an alarm may switch: reachable, switchable, not locked, in one of the chosen rooms ([] = everywhere)."""
    return (d.get("kind") == "light" and bool(d.get("online")) and bool(d.get("control_item")) and not d.get("locked")
            and (not rooms or d.get("room_id") in rooms))


async def _switch(d: dict[str, Any], state: dict[str, Any]) -> bool:
    """One command of the alarm through the switching path of core (device lock, event log). Never raises: a locked
    or unreachable device is left out."""
    try:
        await core.apply_device(d, state, SOURCE)
        pause = plugins.command_interval(d)
        if pause:
            await asyncio.sleep(pause)
        return True
    except HTTPException:
        return False     # locked, unreachable or refused by the plugin: the other devices still follow
    except Exception as exc:
        tasks.report(TASK, type(exc).__name__, "Schalten im Alarm gescheitert")
        return False


def _in_alarm() -> bool:
    """Is the alarm of this home still running?"""
    return store.get()["state"]["phase"] == "alarm"


async def _react(line: str, test: bool = False) -> None:
    """What an alarm does: the push, then – unless the mode is silent – lamps on (or blinking until the alarm ends)
    and the chosen devices on. What they were before is kept in `_before` for `_undo`."""
    home = demo.active()
    data = store.get()
    acts, st = data["actions"], data["state"]
    mode = data["modes"].get(st["mode"]) or {}
    if acts["push"] and not home:
        title = "Probealarm" if test else "Alarm"
        where = f" ({store.MODE_NAMES[st['mode']]})" if st["mode"] in store.MODE_NAMES else ""
        tasks.fire(push.send_all(title, line + where, url="/#home"), "push")
    if mode.get("silent") and not test:
        return
    try:
        devices = await core.all_devices()
    except HTTPException:
        return        # no device list right now: the push is out, nothing can be switched
    before = _before[home]
    lamps = [d for d in devices if acts["lights"] != "none" and _lamp(d, acts["rooms"])]
    chosen = [d for d in devices if d.get("id") in acts["devices"] and d.get("online") and d.get("control")
              and d.get("kind") in ("switch", "media", "light")]
    for d in lamps + chosen:
        before.setdefault(str(d["id"]), {"on": d.get("on"), "brightness": d.get("brightness"),
                                         "playing": d.get("playing"), "volume": d.get("volume")})
    for d in chosen:
        if not _in_alarm():
            return
        if d.get("kind") == "media":
            await _switch(d, {"playing": True, "volume": acts["volume"]})
        elif d not in lamps:
            await _switch(d, {"on": True})
    on = True
    while _in_alarm():
        for d in lamps:
            if not _in_alarm():
                return
            await _switch(d, {"on": True, "brightness": 100} if on and d.get("light") else {"on": on})
        if acts["lights"] != "blink":
            return
        on = not on
        await asyncio.sleep(BLINK)


async def _undo(task: asyncio.Task | None = None) -> None:
    """The alarm is over: stop what still runs and set every device back to what it was before – lamps to their
    brightness or off, sockets as they were, speakers quiet again if they were. `task` is the reaction of the alarm
    that ended (the caller names it): a new alarm that began in the meantime keeps its own."""
    home = demo.active()
    task = task if task is not None else _reacting[home]
    if task is not None and not task.done():
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass       # the reaction was stopped on purpose
        except Exception as exc:
            tasks.report(TASK, type(exc).__name__, "Reaktion des Alarms gescheitert")
    if _reacting[home] is task:
        _reacting[home] = None
    before, _before[home] = _before[home], {}
    if not before:
        return
    try:
        devices = {str(d.get("id")): d for d in await core.all_devices()}
    except HTTPException:
        return        # no device list right now: nothing can be set back
    for did, was in before.items():
        d = devices.get(did)
        if d is None or not d.get("online") or not d.get("control"):
            continue
        if d.get("kind") == "media":
            back: dict[str, Any] = {} if was.get("playing") else {"playing": False}
            if isinstance(was.get("volume"), (int, float)):
                back["volume"] = was["volume"]
            if back:
                await _switch(d, back)
        elif was.get("on") and d.get("light") and isinstance(was.get("brightness"), (int, float)):
            await _switch(d, {"on": True, "brightness": was["brightness"]})
        elif isinstance(was.get("on"), bool):
            await _switch(d, {"on": was["on"]})


# ---------------------------------------------------------------- one round
async def _round(home: bool) -> None:
    """One round for the home of the running task: the schedule, the timers, then – while armed – the detectors."""
    now = time.time()
    data = store.get()
    _schedule(home, data, now)
    moved = _timers(now)
    if moved:
        data = store.get()
        if moved == "armed":
            _seen[home].clear()
            events.log("alarm", f"Scharf: {store.MODE_NAMES.get(data['state']['mode'], '')}")
        elif moved == "alarm":
            last = data["state"]["last"] or {}
            line = f"{last.get('name', '')} {last.get('text', '')}".strip()
            events.log("alarm", f"Alarm – {line} (nicht rechtzeitig unscharf geschaltet)")
            _start_reaction(line)
        else:
            events.log("alarm", {"tested": "Probealarm beendet", "over": "Alarm beendet"}.get(moved, "Alarm beendet – weiter scharf"))
            _background(_undo, _reacting[home])
        _note(data)
    data = store.get()
    st = data["state"]
    _watching[home] = st["phase"] in store.WATCHING
    if not _watching[home] or st["test"] or st["mode"] not in store.MODES:
        return
    devices = core.effective(await core.merged_devices(max_age=TICK - 0.5))
    merge = core.last_merge()
    down = set() if home else {i["id"] for i in core.integrations() if not i.get("connected")}
    for hit in _scan(home, data, devices, time.time(), bool(merge is None or merge.complete), down):
        _trigger(hit)


async def tick() -> None:
    """One round for the home of the running request or task (real or demo). A round that is running already is
    repeated once afterwards instead of running twice."""
    home = demo.active()
    if home in _running:
        _again.add(home)
        return
    _running.add(home)
    try:
        while True:
            _again.discard(home)
            await _round(home)
            if home not in _again:
                return
    finally:
        _running.discard(home)


def _background(work, *args) -> asyncio.Task | None:
    """Start `work(*args)` as a one-off task. Without a running event loop (a script, a test that calls `arm`
    directly) nothing starts – the next round of the loop catches up."""
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return None
    return tasks.fire(work(*args), TASK)


def kick() -> None:
    """Run a round at once after the state changed – in the background, the request does not wait."""
    _background(tick)


async def loop() -> None:
    """Long runner of the real home (tasks.spawn): a round every TICK seconds while the system is armed, every IDLE
    seconds otherwise (only the schedule is due then – no device is asked). A failed round is reported, the next one
    follows."""
    while True:
        await asyncio.sleep(TICK if _watching[False] or store.get()["state"]["phase"] != "off" else IDLE)
        try:
            await tick()
        except Exception as exc:
            tasks.report(TASK, type(exc).__name__)
