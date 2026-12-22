"""Watchers ("Wächter", data/alerts.json, since 0.36): rules that report when something stays outside its range for a
while – a room that does not get warm although the window is shut, humidity that stays high, a device without contact,
a window open while everybody is away – and the notices ("Hinweise") they raised.

    { "version": 1,
      "rules": [ { "id": "heat_low",                 # built-in ids (DEFAULTS) or "c" + random for an own watcher
                   "type": "below_target",           # TYPES
                   "name": "",                       # own watchers only – a built-in one takes its name from DEFAULTS
                   "on": true, "push": true,
                   "hold": 120,                      # minutes the condition has to hold before the notice comes
                   "kinds": ["thermostat"],          # device types it watches ([] = every type that reports the value)
                   "devices": [],                    # single devices instead of types (then `kinds` does not count)
                   "prop": null, "below": null, "above": null, "value": null, "delta": 1.5,   # parameters (PARAMS)
                   "exceptions": { "<device id>": {"off": true} | {"delta": 3, "hold": 240} } } ],
      "mute": ["<push subscription id>"],            # browsers that want no push of the watchers
      "active": { "<rule id>|<device id>": { "rule", "device", "since", "dismissed",
                                              "title", "place", "detail", "level" } } }

**Built-in and own watchers.** `DEFAULTS` are the watchers every installation has; they cannot be deleted, only switched
off, and keep their type and value. A built-in watcher the file does not know yet (a newer version brought it) is added
with its defaults – additive, nothing of the user changes. Own watchers (`CUSTOM_TYPES`) compare one value of a device
with a range (`range`) or with a yes/no state (`state`).

**Per type, per device.** A watcher holds for device types (`kinds`) or for chosen devices (`devices`). Every device can
be uncoupled from it (`exceptions`): its own values for the parameters of the watcher, or `off` for this device alone.

**Notices** (`active`) are kept so that a restart does not send a push twice; `alerts.py` raises and ends them. A
notice can be hidden (`dismissed`) – it stays until its condition is gone.

Nothing is converted: a file with another `version` counts as outdated – the interface says so and the defaults apply;
the next change replaces it (rule "no conversion of old data", like widgets_store).
"""
from __future__ import annotations

import math
import re
import secrets
import threading
from typing import Any

from . import jsonfile, push
from .paths import DATA_DIR, ensure_dirs

ALERTS_FILE = DATA_DIR / "alerts.json"
VERSION = 1
TYPES = ("below_target", "above_target", "window_heating", "range", "state", "alarm", "offline", "battery", "fault",
         "away_open", "away_on", "plugin", "sync")
CUSTOM_TYPES = ("range", "state")
KINDS = ("thermostat", "contact", "motion", "light", "switch", "sensor", "smoke", "media", "cover", "presence",
         "computer", "button", "unknown")
# value -> (label, unit, lowest, highest) – numbers a `range` watcher can compare
PROPS: dict[str, tuple[str, str, float, float]] = {
    "temperature": ("Temperatur", "°C", -60.0, 120.0),
    "humidity": ("Luftfeuchte", "%", 0.0, 100.0),
    "power_w": ("Leistung", "W", 0.0, 100_000.0),
    "illuminance": ("Umgebungslicht", "lx", 0.0, 200_000.0),
    "battery": ("Batterie", "%", 0.0, 100.0),
    "valve": ("Ventil", "%", 0.0, 100.0),
}
# value -> (word when true, word when false) – yes/no states a `state` watcher can compare
STATES: dict[str, tuple[str, str]] = {
    "on": ("eingeschaltet", "ausgeschaltet"),
    "open": ("offen", "geschlossen"),
    "motion": ("Bewegung", "keine Bewegung"),
    "present": ("anwesend", "abwesend"),
}
# type -> the parameters the user sets for it (and per device in `exceptions`); `hold` belongs to every type
PARAMS: dict[str, tuple[str, ...]] = {
    "below_target": ("delta",), "above_target": ("delta",), "range": ("below", "above"), "state": ("value",),
}
# types that watch no device: a plugin's connection, the heating sync of a plugin (since 0.41.0)
PLUGIN_TYPES = ("plugin", "sync")
DELTA = (0.5, 10.0)             # K – how far from the target a room may stay
HOLD_MAX = 10_080               # minutes – a week
MAX_RULES = 61                  # one more with the built-in "sync" (0.41.0): room for 47 own watchers as before
MAX_DEVICES = 50                # chosen devices per watcher
MAX_EXCEPTIONS = 100            # devices with their own values per watcher
MAX_MUTE = 20                   # as many as push.MAX_SUBS
MAX_ACTIVE = 300
MAX_NAME = 60
MAX_TEXT = 200

# id -> the built-in watcher (name, type and the values it starts with)
DEFAULTS: dict[str, dict[str, Any]] = {
    "heat_low": {"name": "Raum wird nicht warm", "type": "below_target", "on": True, "push": True, "hold": 120,
                 "kinds": ["thermostat"], "delta": 1.5},
    "heat_high": {"name": "Raum wird zu warm", "type": "above_target", "on": True, "push": True, "hold": 180,
                  "kinds": ["thermostat"], "delta": 2.0},
    "window_heat": {"name": "Fenster offen beim Heizen", "type": "window_heating", "on": True, "push": True, "hold": 20,
                    "kinds": ["contact"]},
    "frost": {"name": "Frostgefahr", "type": "range", "prop": "temperature", "on": True, "push": True, "hold": 30,
              "kinds": ["thermostat"], "below": 7.0},
    "humid_high": {"name": "Luftfeuchte hoch", "type": "range", "prop": "humidity", "on": True, "push": True,
                   "hold": 120, "above": 65.0},
    "humid_low": {"name": "Luft zu trocken", "type": "range", "prop": "humidity", "on": False, "push": False,
                  "hold": 360, "below": 30.0},
    "smoke": {"name": "Rauchmelder-Alarm", "type": "alarm", "on": True, "push": True, "hold": 0},
    "offline": {"name": "Gerät ohne Kontakt", "type": "offline", "on": True, "push": False, "hold": 60},
    "battery": {"name": "Batterie schwach", "type": "battery", "on": True, "push": False, "hold": 0},
    "fault": {"name": "Gerät meldet Fehler", "type": "fault", "on": True, "push": False, "hold": 10},
    "away_open": {"name": "Fenster offen bei Abwesenheit", "type": "away_open", "on": True, "push": True, "hold": 5,
                  "kinds": ["contact"]},
    "away_on": {"name": "Licht an bei Abwesenheit", "type": "away_on", "on": True, "push": True, "hold": 30,
                "kinds": ["light"]},
    "plugin": {"name": "Verbindung gestört", "type": "plugin", "on": True, "push": True, "hold": 30},
    # since 0.41.0: took over from the former key figure "Geräte online" ("Magenta-Sync gestört")
    "sync": {"name": "Heizungsabgleich gestört", "type": "sync", "on": True, "push": False, "hold": 30},
}

_ID = re.compile(r"^[A-Za-z0-9_-]{1,24}$")
_SUB = re.compile(r"^[A-Za-z0-9_-]{1,24}$")
_lock = threading.Lock()


class AlertError(ValueError):
    """A change that cannot be made – the text is meant for the user. `status` is the HTTP status of the route."""
    def __init__(self, message: str, status: int = 400):
        """Text for the user and the status the route answers with."""
        super().__init__(message)
        self.status = status


# ---------------------------------------------------------------- checking
def _text(v: Any, limit: int) -> str:
    """One line of text, spaces folded, cut to `limit`."""
    return " ".join(str(v or "").split())[:limit]


def _num(v: Any, lo: float, hi: float) -> float | None:
    """A finite number within [lo, hi] (rounded to a tenth), None for anything else."""
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
        return None
    return round(min(hi, max(lo, float(v))), 1)


def _hold(v: Any, fallback: int) -> int:
    """Minutes between 0 and HOLD_MAX; the fallback for anything else."""
    n = _num(v, 0, HOLD_MAX)
    return int(n) if n is not None else fallback


def device_id_ok(v: Any) -> bool:
    """A device id as the device list gives it: text up to 160 characters without control characters."""
    return isinstance(v, str) and 0 < len(v) <= 160 and v.isprintable()


def _params(kind: str, prop: str | None, raw: dict[str, Any], base: dict[str, Any] | None = None) -> dict[str, Any]:
    """The parameters of a type, checked – missing ones from `base` (the defaults of the watcher)."""
    base = base or {}
    out: dict[str, Any] = {}
    for key in PARAMS.get(kind, ()):
        v = raw.get(key, base.get(key))
        if key == "delta":
            out[key] = _num(v, *DELTA) if v is not None else None
        elif key in ("below", "above"):
            lo, hi = PROPS[prop][2:] if prop in PROPS else (-1e6, 1e6)
            out[key] = _num(v, lo, hi)
        elif key == "value":
            out[key] = v if isinstance(v, bool) else True
    return out


def _exception(kind: str, prop: str | None, raw: Any) -> dict[str, Any] | None:
    """Own values of one device for a watcher: `{"off": true}` or the parameters it changes (with `hold`). None if
    nothing is left."""
    if not isinstance(raw, dict):
        return None
    if raw.get("off") is True:
        return {"off": True}
    out = {k: v for k, v in _params(kind, prop, raw).items() if k in raw and v is not None}
    if "hold" in raw and _num(raw.get("hold"), 0, HOLD_MAX) is not None:
        out["hold"] = _hold(raw["hold"], 0)
    return out or None


def clean_rule(raw: Any) -> dict[str, Any] | None:
    """A watcher, checked and limited. A built-in one keeps its type and value; an own one needs a type of
    CUSTOM_TYPES and a value of PROPS or STATES. None if it cannot be a watcher."""
    if not isinstance(raw, dict):
        return None
    rid = str(raw.get("id") or "")
    base = DEFAULTS.get(rid)
    if base:
        kind, prop = base["type"], base.get("prop")
    else:
        kind = raw.get("type")
        prop = raw.get("prop")
        if kind not in CUSTOM_TYPES or prop not in (PROPS if kind == "range" else STATES):
            return None
        if not _ID.match(rid):
            rid = "c" + secrets.token_hex(5)
    start = base or {}
    rule = {"id": rid, "type": kind, "name": "" if base else (_text(raw.get("name"), MAX_NAME) or "Eigener Wächter"),
            "on": raw["on"] if isinstance(raw.get("on"), bool) else start.get("on", True),
            "push": raw["push"] if isinstance(raw.get("push"), bool) else start.get("push", False),
            "hold": _hold(raw.get("hold"), start.get("hold", 30)), "prop": prop}
    rule.update(_params(kind, prop, raw, start))
    if kind in PLUGIN_TYPES:
        rule["kinds"], rule["devices"] = [], []
    else:
        kinds = raw.get("kinds") if isinstance(raw.get("kinds"), list) else start.get("kinds", [])
        rule["kinds"] = [k for k in KINDS if k in kinds]
        devices = raw.get("devices") if isinstance(raw.get("devices"), list) else []
        rule["devices"] = list(dict.fromkeys(d for d in devices if device_id_ok(d)))[:MAX_DEVICES]
    exc = raw.get("exceptions") if isinstance(raw.get("exceptions"), dict) and kind not in PLUGIN_TYPES else {}
    rule["exceptions"] = {}
    for did, val in list(exc.items())[:MAX_EXCEPTIONS]:
        own = _exception(kind, prop, val)
        if device_id_ok(did) and own:
            rule["exceptions"][did] = own
    return rule


def _active(raw: Any, rules: dict[str, dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """Raised notices of watchers that still exist and are on, checked."""
    out: dict[str, dict[str, Any]] = {}
    if not isinstance(raw, dict):
        return out
    for key, a in list(raw.items())[:MAX_ACTIVE]:
        if not isinstance(key, str) or not isinstance(a, dict) or "|" not in key:
            continue
        rule = rules.get(str(a.get("rule")))
        if not rule or not rule["on"] or key.split("|", 1)[0] != rule["id"]:
            continue
        since = _num(a.get("since"), 0, 1e11)
        out[key] = {"rule": rule["id"], "device": str(a.get("device") or "")[:160], "since": since or 0.0,
                    "dismissed": a.get("dismissed") is True, "title": _text(a.get("title"), MAX_NAME),
                    "place": _text(a.get("place"), MAX_TEXT), "detail": _text(a.get("detail"), MAX_TEXT),
                    "level": "bad" if a.get("level") == "bad" else "warn"}
    return out


def clean(raw: Any) -> dict[str, Any]:
    """The whole file, checked: every built-in watcher once (in the order of DEFAULTS, missing ones with their
    defaults), then the own ones; push mutes and notices of watchers that are still on."""
    raw = raw if isinstance(raw, dict) else {}
    rules, seen = [], set()
    for r in (raw.get("rules") if isinstance(raw.get("rules"), list) else [])[:MAX_RULES * 2]:
        rule = clean_rule(r)
        if rule and rule["id"] not in seen:
            seen.add(rule["id"])
            rules.append(rule)
    builtin = {r["id"]: r for r in rules if r["id"] in DEFAULTS}
    own = [r for r in rules if r["id"] not in DEFAULTS][:MAX_RULES - len(DEFAULTS)]
    rules = [builtin.get(rid) or clean_rule({"id": rid}) for rid in DEFAULTS] + own
    mute = raw.get("mute") if isinstance(raw.get("mute"), list) else []
    mute = sorted({m for m in mute if isinstance(m, str) and _SUB.match(m)})[:MAX_MUTE]
    return {"version": VERSION, "rules": rules, "mute": mute,
            "active": _active(raw.get("active"), {r["id"]: r for r in rules})}


# ---------------------------------------------------------------- file
def outdated() -> bool:
    """Is there a file in a format this version does not read (another `version`)? It is neither converted nor used."""
    data = jsonfile.read(ALERTS_FILE, {})
    return bool(data) and data.get("version") != VERSION


def _load() -> dict[str, Any]:
    """Content of alerts.json, checked. A missing, unreadable or outdated file gives the built-in watchers."""
    data = jsonfile.read(ALERTS_FILE, {})
    return clean(data if data.get("version") == VERSION else {})


def _save(data: dict[str, Any]) -> None:
    """Write alerts.json atomically."""
    ensure_dirs()
    jsonfile.write(ALERTS_FILE, data)


def get() -> dict[str, Any]:
    """The watchers, the push mutes and the raised notices."""
    with _lock:
        return _load()


def change(fn) -> Any:
    """Run `fn(data)` on the stored state under the lock and save it afterwards. Returns what `fn` returns; an
    AlertError leaves the file untouched."""
    with _lock:
        data = _load()
        result = fn(data)
        _save(clean(data))
        return result


def save_rules(rules: list[Any]) -> list[dict[str, Any]]:
    """Replace the watchers (the interface sends them all). Built-in ones it leaves out come back with their defaults;
    notices of a watcher that is gone or off end with it. Returns the stored watchers."""
    if not isinstance(rules, list) or len(rules) > MAX_RULES:
        raise AlertError(f"Höchstens {MAX_RULES} Wächter.")
    own = [r for r in rules if isinstance(r, dict) and str(r.get("id") or "") not in DEFAULTS]
    if len(own) > MAX_RULES - len(DEFAULTS):
        raise AlertError(f"Höchstens {MAX_RULES - len(DEFAULTS)} eigene Wächter.")

    def run(data: dict[str, Any]) -> list[dict[str, Any]]:
        """Swap the watchers, keep mutes and the notices that still belong to a watcher."""
        data["rules"] = rules
        cleaned = clean(data)
        data.update(cleaned)
        return cleaned["rules"]
    return change(run)


def set_active(active: dict[str, dict[str, Any]]) -> None:
    """Store the raised notices (alerts.py, after a notice came or ended)."""
    def run(data: dict[str, Any]) -> None:
        """Swap the notices."""
        data["active"] = active
    change(run)


def dismiss(key: str) -> bool:
    """Hide a notice until its condition is gone. False if there is no such notice."""
    def run(data: dict[str, Any]) -> bool:
        """Mark the notice as hidden."""
        a = data["active"].get(key)
        if not a:
            return False
        a["dismissed"] = True
        return True
    return change(run)


def remove(key: str | None = None) -> list[dict[str, Any]]:
    """Delete notices – one (`key`) or all (None) – so that their watchers raise them anew while the condition holds
    (since 0.38.0, "Löschen"; "Ausblenden" keeps a notice hidden until its condition is gone). Returns the deleted
    notices with their key."""
    def run(data: dict[str, Any]) -> list[dict[str, Any]]:
        """Take the notices out of the list."""
        keys = list(data["active"]) if key is None else [key] if key in data["active"] else []
        return [dict(data["active"].pop(k), key=k) for k in keys]
    return change(run)


def set_mute(sub_id: str, push_on: bool) -> bool:
    """Push of the watchers on or off for one push subscription. Returns whether it is on now."""
    if not _SUB.match(sub_id or ""):
        raise AlertError("Unbekanntes Gerät.", 404)
    live = None if push_on else {s["id"] for s in push.subscriptions()}

    def run(data: dict[str, Any]) -> bool:
        """Add or remove the subscription from the mutes."""
        mute = set(data["mute"]) - {sub_id}
        if not push_on:
            if len(mute) >= MAX_MUTE:
                mute &= live      # browsers whose subscription is gone (expired, renewed, signed off) free their place
            if len(mute) >= MAX_MUTE:
                raise AlertError("Zu viele Geräte.")
            mute.add(sub_id)
        data["mute"] = sorted(mute)
        return push_on
    return change(run)


def muted() -> set[str]:
    """Push subscriptions that want no push of the watchers."""
    return set(get()["mute"])


def rule_name(rule: dict[str, Any]) -> str:
    """Name of a watcher: an own one carries it, a built-in one takes it from DEFAULTS."""
    base = DEFAULTS.get(rule.get("id", ""))
    return base["name"] if base else (rule.get("name") or "Eigener Wächter")


def active_view(data: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """The raised notices for the interface, newest first: key, watcher, its type, device, since, hidden, text."""
    data = data if data is not None else get()
    types = {r["id"]: r["type"] for r in data["rules"]}
    out = [{"key": k, **a, "type": types.get(a["rule"], "")} for k, a in data["active"].items()]
    out.sort(key=lambda a: -a["since"])
    return out


def view(data: dict[str, Any] | None = None) -> dict[str, Any]:
    """Everything the interface needs: watchers (with the defaults of the built-in ones), notices, what can be compared,
    limits and whether the stored file is outdated. The push mutes stay out – a browser asks for its own."""
    data = data if data is not None else get()
    rules = [{**r, "name": rule_name(r), "builtin": r["id"] in DEFAULTS,
              "defaults": clean_rule({"id": r["id"]}) if r["id"] in DEFAULTS else None} for r in data["rules"]]
    return {"rules": rules, "active": active_view(data), "outdated": outdated(),
            "props": {k: {"label": v[0], "unit": v[1], "min": v[2], "max": v[3]} for k, v in PROPS.items()},
            "states": {k: {"on": v[0], "off": v[1]} for k, v in STATES.items()},
            "kinds": list(KINDS), "params": {k: list(v) for k, v in PARAMS.items()},
            "limits": {"rules": MAX_RULES, "own": MAX_RULES - len(DEFAULTS), "devices": MAX_DEVICES,
                       "exceptions": MAX_EXCEPTIONS, "hold": HOLD_MAX, "delta": list(DELTA), "name": MAX_NAME}}
