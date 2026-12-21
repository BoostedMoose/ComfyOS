"""Alarm system ("Alarmanlage", data/alarm.json, since 0.44): which devices are detectors ("Melder"), the three modes
it can be armed in, what happens in an alarm, when it arms by itself – and its state, kept in the file so that a
restart (a power cut) leaves an armed home armed.

    { "version": 1,
      "sensors": [ { "device": "<device id>",
                     "signals": ["open"],            # SIGNALS – what of this device counts as a hit
                     "delay": true,                  # a hit starts the entry delay instead of the alarm at once
                     "modes": ["away", "night"] } ], # MODES in which the detector is watched
      "modes": { "away": { "on": true,               # offered in the interface
                           "exit": 60, "entry": 30,  # seconds: time to leave after arming, time to disarm after a hit
                           "silent": false,          # an alarm only sends the push – no light, no devices
                           "schedule": {"on": false, "from": "23:00", "to": "06:00"} },   # arms and disarms daily
                 "home": {…}, "night": {…} },
      "actions": { "push": true,
                   "lights": "on",                   # LIGHTS: none | on | blink
                   "rooms": [],                      # room ids the lamps are taken from ([] = the whole home)
                   "devices": ["<device id>"],       # sockets and speakers switched on for the alarm
                   "volume": 60,                     # % for the speakers among them
                   "duration": 5,                    # minutes an alarm lasts; then everything goes back, still armed
                   "tamper": false },                # a detector that loses contact counts as a hit
      "auto": { "away": "away",                      # mode armed when the home is set to "Abwesend" ("" = none)
                "home": false },                     # disarm when the home is set to "Zuhause"
      "state": { "phase": "off",                     # PHASES: off | exit | armed | entry | alarm
                 "mode": "", "by": "", "since": 0.0, "until": 0.0, "test": false,
                 "open": ["Flur · Haustür"],         # detectors that were open when it was armed (they do not count
                                                     # until they closed once)
                 "triggers": [ {"device", "name", "signal", "text", "at"} ],   # hits since it was armed
                 "last": {"at", "mode", "name", "text"} | null } }             # the last alarm, kept after disarming

**Every device can be a detector** – that is the point for a home without security devices: a contact that opens and
a motion detector, but also a lamp or socket somebody switches by hand, a socket whose power rises, a button that is
pressed, a speaker that starts to play, a blind that moves. What ComfyOS switched itself never counts (alarm.py).

**The code** to disarm is no part of this file: only its salted hash lies in the secret store
(`settings_store.set_secret`), never in a backup, a log or an answer. The demo home has none.

Nothing is converted: a file with another `version` counts as outdated – the interface says so and nothing is armed;
the next change replaces it (rule "no conversion of old data", like alerts_store).
"""
from __future__ import annotations

import hashlib
import hmac
import math
import re
import secrets
import threading
import time
from typing import Any

from . import demo, jsonfile, settings_store
from .paths import DATA_DIR, ensure_dirs

ALARM_FILE = DATA_DIR / "alarm.json"
VERSION = 1
MODES = ("away", "home", "night")
MODE_NAMES = {"away": "Abwesend", "home": "Zuhause", "night": "Nacht"}
PHASES = ("off", "exit", "armed", "entry", "alarm")
WATCHING = ("armed", "entry", "alarm")       # phases in which detectors are looked at
# signal -> what it means in words (the event log, the push, the interface)
SIGNALS: dict[str, str] = {
    "open": "wurde geöffnet",
    "motion": "meldet Bewegung",
    "alarm": "meldet Alarm",
    "button": "Taste gedrückt",
    "on": "wurde geschaltet",
    "power": "Verbrauch gestiegen",
    "playing": "Wiedergabe gestartet",
    "position": "wurde bewegt",
}
TAMPER = "offline"                           # the hit of a detector that lost contact (`actions.tamper`)
TAMPER_TEXT = "hat keinen Kontakt mehr"
LIGHTS = ("none", "on", "blink")
SOURCES = ("user", "flow", "home", "schedule", "test")   # who armed (`state.by`)
DELAY_MAX = 600                 # s – exit and entry delay
DURATION = (1, 60)              # minutes an alarm lasts
MAX_SENSORS = 100
MAX_DEVICES = 20                # devices switched on for an alarm
MAX_ROOMS = 40
MAX_TRIGGERS = 20               # hits kept since arming
MAX_OPEN = 10
MAX_TEXT = 120
PIN_SECRET = "alarm:pin"        # name in the secret store: "<salt hex>$<hash hex>"
PIN_LENGTH = (4, 8)
PIN_ITERATIONS = 200_000
FAILS_PER_LOCK = 5              # wrong codes in a row before the keypad is blocked
LOCK_SECONDS = 60               # first block; doubles up to LOCK_MAX
LOCK_MAX = 3600

DEFAULT_MODES: dict[str, dict[str, Any]] = {
    "away": {"on": True, "exit": 60, "entry": 30, "silent": False},
    "home": {"on": True, "exit": 0, "entry": 30, "silent": False},
    "night": {"on": True, "exit": 0, "entry": 30, "silent": False},
}
DEFAULT_SCHEDULE = {"on": False, "from": "23:00", "to": "06:00"}
DEFAULT_ACTIONS: dict[str, Any] = {"push": True, "lights": "on", "rooms": [], "devices": [], "volume": 60,
                                   "duration": 5, "tamper": False}

_TIME = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
_PIN = re.compile(r"^\d{%d,%d}$" % PIN_LENGTH)
_lock = threading.Lock()
_fails = [0, 0.0, 0]            # wrong codes in a row, blocked until, number of blocks so far


class AlarmError(ValueError):
    """A change that cannot be made – the text is meant for the user. `status` is the HTTP status of the route."""
    def __init__(self, message: str, status: int = 400):
        """Text for the user and the status the route answers with."""
        super().__init__(message)
        self.status = status


# ---------------------------------------------------------------- checking
def _text(v: Any, limit: int = MAX_TEXT) -> str:
    """One line of text, spaces folded, cut to `limit`."""
    return " ".join(str(v or "").split())[:limit]


def _int(v: Any, lo: int, hi: int, fallback: int) -> int:
    """A whole number within [lo, hi]; the fallback for anything else."""
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
        return fallback
    return int(min(hi, max(lo, round(v))))


def _stamp(v: Any) -> float:
    """A point in time (seconds since 1970), 0 for anything else."""
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
        return 0.0
    return round(min(1e11, max(0.0, float(v))), 3)


def device_id_ok(v: Any) -> bool:
    """A device id as the device list gives it: text up to 160 characters without control characters."""
    return isinstance(v, str) and 0 < len(v) <= 160 and v.isprintable()


def _ids(raw: Any, limit: int) -> list[str]:
    """Device or room ids, each once, at most `limit`."""
    return list(dict.fromkeys(v for v in (raw if isinstance(raw, list) else []) if device_id_ok(v)))[:limit]


def _sensors(raw: Any) -> list[dict[str, Any]]:
    """The detectors, each device once. One without a signal or without a mode is kept – it simply never counts."""
    out, seen = [], set()
    for s in (raw if isinstance(raw, list) else [])[:MAX_SENSORS * 2]:
        if not isinstance(s, dict) or not device_id_ok(s.get("device")) or s["device"] in seen:
            continue
        seen.add(s["device"])
        signals = s.get("signals") if isinstance(s.get("signals"), list) else []
        modes = s.get("modes") if isinstance(s.get("modes"), list) else []
        out.append({"device": s["device"], "signals": [k for k in SIGNALS if k in signals],
                    "delay": s.get("delay") is True, "modes": [m for m in MODES if m in modes]})
        if len(out) >= MAX_SENSORS:
            break
    return out


def _schedule(raw: Any) -> dict[str, Any]:
    """The daily times of a mode; anything that is no time falls back to the default."""
    raw = raw if isinstance(raw, dict) else {}
    out = dict(DEFAULT_SCHEDULE)
    out["on"] = raw.get("on") is True
    for key in ("from", "to"):
        if isinstance(raw.get(key), str) and _TIME.match(raw[key]):
            out[key] = raw[key]
    return out


def _modes(raw: Any) -> dict[str, dict[str, Any]]:
    """All three modes, each with its values (missing ones from DEFAULT_MODES)."""
    raw = raw if isinstance(raw, dict) else {}
    out = {}
    for key in MODES:
        m, base = raw.get(key) if isinstance(raw.get(key), dict) else {}, DEFAULT_MODES[key]
        out[key] = {"on": m["on"] if isinstance(m.get("on"), bool) else base["on"],
                    "exit": _int(m.get("exit"), 0, DELAY_MAX, base["exit"]),
                    "entry": _int(m.get("entry"), 0, DELAY_MAX, base["entry"]),
                    "silent": m.get("silent") is True, "schedule": _schedule(m.get("schedule"))}
    return out


def _actions(raw: Any) -> dict[str, Any]:
    """What an alarm does, checked."""
    raw = raw if isinstance(raw, dict) else {}
    base = DEFAULT_ACTIONS
    return {"push": raw["push"] if isinstance(raw.get("push"), bool) else base["push"],
            "lights": raw["lights"] if raw.get("lights") in LIGHTS else base["lights"],
            "rooms": _ids(raw.get("rooms"), MAX_ROOMS), "devices": _ids(raw.get("devices"), MAX_DEVICES),
            "volume": _int(raw.get("volume"), 1, 100, base["volume"]),
            "duration": _int(raw.get("duration"), DURATION[0], DURATION[1], base["duration"]),
            "tamper": raw.get("tamper") is True}


def _auto(raw: Any) -> dict[str, Any]:
    """Arming with the home state, checked."""
    raw = raw if isinstance(raw, dict) else {}
    return {"away": raw["away"] if raw.get("away") in MODES else "", "home": raw.get("home") is True}


def _trigger(raw: Any) -> dict[str, Any] | None:
    """One hit of the list, checked. None if it is none."""
    if not isinstance(raw, dict):
        return None
    signal = raw.get("signal")
    if signal not in SIGNALS and signal not in (TAMPER, "flow"):
        return None
    return {"device": str(raw.get("device") or "")[:160], "name": _text(raw.get("name")), "signal": signal,
            "text": _text(raw.get("text")), "at": _stamp(raw.get("at"))}


def idle_state(last: dict[str, Any] | None = None) -> dict[str, Any]:
    """The state of a disarmed system (with the last alarm, if there was one)."""
    return {"phase": "off", "mode": "", "by": "", "since": 0.0, "until": 0.0, "test": False, "open": [],
            "triggers": [], "last": last}


def _state(raw: Any) -> dict[str, Any]:
    """The state, checked: an unknown phase or mode means disarmed; hits and the last alarm limited."""
    raw = raw if isinstance(raw, dict) else {}
    last = raw.get("last") if isinstance(raw.get("last"), dict) else None
    if last is not None:
        last = {"at": _stamp(last.get("at")), "mode": last["mode"] if last.get("mode") in MODES else "",
                "name": _text(last.get("name")), "text": _text(last.get("text"))}
    phase, mode = raw.get("phase"), raw.get("mode")
    test = raw.get("test") is True
    # armed needs a mode; an alarm may run without one (a test, an alarm raised by a flow while disarmed)
    if phase not in PHASES or phase == "off" or (mode not in MODES and phase != "alarm"):
        return idle_state(last)
    triggers = [t for t in (_trigger(x) for x in (raw.get("triggers") if isinstance(raw.get("triggers"), list) else []))
                if t][-MAX_TRIGGERS:]
    was_open = [_text(x) for x in (raw.get("open") if isinstance(raw.get("open"), list) else [])[:MAX_OPEN] if _text(x)]
    return {"phase": phase, "mode": mode if mode in MODES else "", "by": raw["by"] if raw.get("by") in SOURCES else "user",
            "since": _stamp(raw.get("since")), "until": _stamp(raw.get("until")), "test": test, "open": was_open,
            "triggers": triggers, "last": last}


def clean(raw: Any) -> dict[str, Any]:
    """The whole file, checked and limited."""
    raw = raw if isinstance(raw, dict) else {}
    return {"version": VERSION, "sensors": _sensors(raw.get("sensors")), "modes": _modes(raw.get("modes")),
            "actions": _actions(raw.get("actions")), "auto": _auto(raw.get("auto")), "state": _state(raw.get("state"))}


# ---------------------------------------------------------------- file
def outdated() -> bool:
    """Is there a file in a format this version does not read (another `version`)? It is neither converted nor used."""
    data = jsonfile.read(ALARM_FILE, {})
    return bool(data) and data.get("version") != VERSION


def _load() -> dict[str, Any]:
    """Content of alarm.json, checked. A missing, unreadable or outdated file gives an empty, disarmed system."""
    data = jsonfile.read(ALARM_FILE, {})
    return clean(data if data.get("version") == VERSION else {})


def _save(data: dict[str, Any]) -> None:
    """Write alarm.json atomically."""
    ensure_dirs()
    jsonfile.write(ALARM_FILE, data)


def get() -> dict[str, Any]:
    """Detectors, modes, actions, automatic arming and the state."""
    with _lock:
        return _load()


def change(fn) -> Any:
    """Run `fn(data)` on the stored state under the lock and save it afterwards. Returns what `fn` returns; an
    AlarmError leaves the file untouched."""
    with _lock:
        data = _load()
        result = fn(data)
        _save(clean(data))
        return result


def save_config(raw: dict[str, Any]) -> dict[str, Any]:
    """Replace detectors, modes, actions and automatic arming (the interface sends them all) – only while the system
    is disarmed, so that nobody takes the detectors out of an armed home. The state stays. Returns the stored file."""
    def run(data: dict[str, Any]) -> dict[str, Any]:
        """Swap everything but the state."""
        if data["state"]["phase"] != "off":
            raise AlarmError("Die Alarmanlage ist scharf – zum Ändern erst unscharf schalten.", 409)
        for key in ("sensors", "modes", "actions", "auto"):
            data[key] = raw.get(key)
        data.update(clean(data))
        return data
    return change(run)


# ---------------------------------------------------------------- the code to disarm
def has_pin() -> bool:
    """Is a code set? Never in the demo home – it has no secrets of its own and must not read the real one."""
    return not demo.active() and bool(settings_store.get_secret(PIN_SECRET))


def _derive(pin: str, salt: bytes) -> bytes:
    """The stored form of a code: PBKDF2 over the digits with its salt."""
    return hashlib.pbkdf2_hmac("sha256", pin.encode("utf-8"), salt, PIN_ITERATIONS)


def set_pin(pin: str | None) -> None:
    """Set the code (4–8 digits) or remove it (None). Only its salted hash is kept, in the secret store."""
    if demo.active():
        raise AlarmError("In der Demo-Wohnung gibt es keinen Code.", 403)
    if pin is None:
        settings_store.delete_secret(PIN_SECRET)
        return
    if not isinstance(pin, str) or not _PIN.match(pin):
        raise AlarmError(f"Der Code hat {PIN_LENGTH[0]} bis {PIN_LENGTH[1]} Ziffern.")
    salt = secrets.token_bytes(16)
    settings_store.set_secret(PIN_SECRET, salt.hex() + "$" + _derive(pin, salt).hex())
    _fails[:] = [0, 0.0, 0]


def pin_blocked() -> int:
    """Seconds the keypad is still blocked after too many wrong codes (0 = free)."""
    return max(0, int(math.ceil(_fails[1] - time.time())))


def check_pin(pin: Any) -> bool:
    """Is this the code? Without a code set everything passes. A wrong one is counted: the fifth in a row blocks the
    keypad for a minute, doubling up to an hour – the caller logs that (`pin_blocked` says for how long)."""
    stored = None if demo.active() else settings_store.get_secret(PIN_SECRET)
    if not stored:
        return True
    try:
        salt_hex, want_hex = str(stored).split("$", 1)
        salt, want = bytes.fromhex(salt_hex), bytes.fromhex(want_hex)
    except ValueError:
        return False       # an unreadable entry never opens: set the code anew with the ComfyOS password
    ok = isinstance(pin, str) and bool(_PIN.match(pin)) and hmac.compare_digest(_derive(pin, salt), want)
    if ok:
        _fails[0] = 0
        _fails[2] = 0
        return True
    _fails[0] += 1
    if _fails[0] >= FAILS_PER_LOCK:
        _fails[0] = 0
        _fails[1] = time.time() + min(LOCK_MAX, LOCK_SECONDS * 2 ** _fails[2])
        _fails[2] += 1
    return False


# ---------------------------------------------------------------- for the interface
def state_view(data: dict[str, Any] | None = None) -> dict[str, Any]:
    """The state as the pages get it (also in the live message): phase, mode with its name, the times, the hits –
    and the clock of the server, so that a countdown is right on a device whose clock is not."""
    data = data if data is not None else get()
    st = data["state"]
    return {**st, "mode_name": MODE_NAMES.get(st["mode"], ""), "now": round(time.time(), 3), "pin": has_pin(),
            "ready": any(s["signals"] and s["modes"] for s in data["sensors"])}


def view(data: dict[str, Any] | None = None) -> dict[str, Any]:
    """Everything the interface needs: the settings, the state, the words for signals and modes, the limits and
    whether the stored file is outdated."""
    data = data if data is not None else get()
    return {"sensors": data["sensors"], "modes": data["modes"], "actions": data["actions"], "auto": data["auto"],
            "state": state_view(data), "outdated": outdated(), "pin": has_pin(),
            "mode_names": dict(MODE_NAMES), "signals": dict(SIGNALS),
            "limits": {"sensors": MAX_SENSORS, "devices": MAX_DEVICES, "delay": DELAY_MAX, "duration": list(DURATION),
                       "pin": list(PIN_LENGTH)}}
