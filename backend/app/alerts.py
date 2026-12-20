"""Watchers at work (since 0.36): compare the devices with the watchers of alerts_store, raise a notice ("Hinweis") when
a condition has held long enough and end it when it is gone.

One round (`tick`, every TICK seconds; right after a change of the watchers too):

    1. `findings` – pure: per watcher and device (or plugin) whether its condition holds right now – True, False or None
       (unknown: the device reports no value, has no contact, …). None changes nothing: a notice stays, a running
       wait goes on.
    2. `_step` – the timers: a condition has to hold `hold` minutes without a break (`_pending`); a change of its
       signature (another target, another fault) starts the wait anew. A notice ends when its condition has been gone
       END_MINUTES (an alarm at once) – that way a value near its limit does not send a push every few minutes.
    3. Store the notices, log them, send one push for the new ones (to every browser with push that did not switch the
       watchers off) and tell the open pages.

"Obwohl sonst alles passt": the heating watchers leave out what explains the deviation – a window open in the room, a
target below MIN_HEAT (off or frost protection), an outdoor temperature above the target (summer), a thermostat that
closed its valve. A new target starts the wait anew, so a switching point of the heating plan never raises a notice.

The demo home runs its own round in `core.demo_live_loop` with a state of its own (`_pending`/`_clearing` per home); it
writes data/demo/alerts.json and never sends a push.
"""
from __future__ import annotations

import asyncio
import time
from typing import Any

from . import alerts_store, core, demo, events, heating_sync, home_store, push, tasks, weather

TICK = 30.0              # s – how often the watchers compare
TASK = "wächter"         # name of the background task and of its reports
END_MINUTES = 10         # a notice ends after its condition has been gone this long
MIN_HEAT = 10.0          # °C – a target below this means off or frost protection: nobody waits for warmth
OUTDOOR_WARM = 15.0      # °C – from here on an open window while heating is no waste worth a notice
PUSH_BUNDLE = 3          # more new notices than this in one round go out as one message

# per home (False = real, True = demo): key -> (since, signature) of a condition that holds but has not raised yet,
# key -> since when the condition of a raised notice is gone
_pending: dict[bool, dict[str, tuple[float, Any]]] = {False: {}, True: {}}
_clearing: dict[bool, dict[str, float]] = {False: {}, True: {}}
_running: set[bool] = set()
_again: set[bool] = set()


# ---------------------------------------------------------------- texts
def num(v: float, unit: str = "") -> str:
    """A value as the interface writes it: decimal comma, a tenth for small numbers, the unit after a space."""
    text = f"{v:.1f}" if abs(v) < 100 and v != int(v) else f"{v:.0f}"
    return text.replace(".", ",") + (f" {unit}" if unit else "")


def duration(minutes: int) -> str:
    """Minutes as "20 min", "2 h", "1 h 30 min", "2 Tage"."""
    if minutes < 60:
        return f"{minutes} min"
    if minutes >= 1440 and minutes % 1440 == 0:
        days = minutes // 1440
        return f"{days} Tag" if days == 1 else f"{days} Tage"
    h, m = divmod(minutes, 60)
    return f"{h} h" + (f" {m} min" if m else "")


def _place(d: dict[str, Any]) -> str:
    """Room and name of a device, e.g. "Bad · Thermostat"."""
    name = str(d.get("name") or d.get("id") or "Gerät")
    return f"{d['room']} · {name}" if d.get("room") else name


# ---------------------------------------------------------------- conditions
def _number(v: Any) -> float | None:
    """A reported value as a number, None if it is none."""
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def _low_battery(d: dict[str, Any]) -> bool:
    """The rule of the interface (HO.lowBattery): reported as weak or at most 20 %."""
    level = _number(d.get("battery"))
    return d.get("low_battery") is True or (level is not None and level <= 20)


def context(devices: list[dict[str, Any]], away: bool, outdoor: float | None,
            plugins: list[dict[str, Any]], complete: bool = True, sync: dict[str, Any] | None = None) -> dict[str, Any]:
    """What the conditions need besides the device itself: home or away, outdoor temperature, rooms with an open
    window, the highest target per room, the plugins and their connection, whether the device list is complete and
    the state of the heating sync (`heating_sync.public_status()`; None = not asked, as in the demo)."""
    open_rooms = {d.get("room_id") for d in devices
                  if d.get("kind") == "contact" and d.get("open") is True and d.get("online") and d.get("room_id")}
    heat: dict[str, float] = {}
    for d in devices:
        target = _number(d.get("target"))
        if d.get("kind") == "thermostat" and d.get("online") and d.get("room_id") and target is not None:
            heat[d["room_id"]] = max(target, heat.get(d["room_id"], target))
    down = {p["id"] for p in plugins if not p.get("connected")}
    return {"away": away, "outdoor": outdoor, "open_rooms": open_rooms, "heat": heat, "plugins": plugins,
            "down": down, "complete": complete, "sync": sync or {}}


def _check(rule: dict[str, Any], p: dict[str, Any], d: dict[str, Any], ctx: dict[str, Any]
           ) -> tuple[bool | None, Any, str]:
    """Condition of one watcher at one device: (holds?, signature, detail text). `p` = the parameters in force for this
    device (the watcher with the device's own values)."""
    kind, online = rule["type"], d.get("online") is True
    if kind == "offline":
        if d.get("plugin") in ctx["down"]:
            return None, None, ""          # the whole plugin is gone: its own notice says so
        return (d.get("online") is False), None, "kein Kontakt"
    if kind == "battery":
        level = _number(d.get("battery"))
        return _low_battery(d), None, "Batterie schwach" + (f" ({num(level, '%')})" if level is not None else "")
    if not online:
        return None, None, ""
    if kind == "alarm":
        return (d.get("alarm") is True if d.get("alarm") is not None else None), None, "meldet Alarm"
    if kind == "fault":
        errs = [str(e) for e in d.get("errors") or []]
        return bool(errs), tuple(errs), (errs[0] if errs else "")
    if kind in ("below_target", "above_target"):
        t, target, delta = _number(d.get("temperature")), _number(d.get("target")), p.get("delta")
        if t is None or target is None or delta is None:
            return None, None, ""
        detail = f"{num(t, '°C')} bei Soll {num(target, '°C')}"
        if kind == "below_target":
            if target < MIN_HEAT or d.get("room_id") in ctx["open_rooms"]:
                return False, target, detail
            return t < target - delta, target, detail
        valve = _number(d.get("valve"))
        if valve is not None:
            explained = valve <= 0
        else:
            explained = target < MIN_HEAT or ctx["outdoor"] is None or ctx["outdoor"] >= target
        return (t > target + delta and not explained), target, detail
    if kind == "window_heating":
        if d.get("open") is None:
            return None, None, ""
        heating = (ctx["heat"].get(d.get("room_id")) or 0) >= MIN_HEAT
        warm = ctx["outdoor"] is not None and ctx["outdoor"] >= OUTDOOR_WARM
        return (d["open"] is True and heating and not warm), None, "offen, während der Raum geheizt wird"
    if kind in ("away_open", "away_on"):
        key = "open" if kind == "away_open" else "on"
        if d.get(key) is None:
            return None, None, ""
        word = "offen" if key == "open" else "an"
        return (ctx["away"] and d[key] is True), None, f"{word}, obwohl niemand zuhause ist"
    if kind == "range":
        prop = rule["prop"]
        label, unit = alerts_store.PROPS[prop][:2]
        v = _number(d.get(prop))
        if v is None:
            return None, None, ""
        low, high = p.get("below"), p.get("above")
        if low is not None and v < low:
            return True, None, f"{label} {num(v, unit)} (unter {num(low, unit)})"
        if high is not None and v > high:
            return True, None, f"{label} {num(v, unit)} (über {num(high, unit)})"
        return False, None, f"{label} {num(v, unit)}"
    if kind == "state":
        prop, want = rule["prop"], p.get("value", True)
        v = d.get(prop)
        if not isinstance(v, bool):
            return None, None, ""
        words = alerts_store.STATES[prop]
        return v is want, None, words[0] if want else words[1]
    return None, None, ""


def _watched(rule: dict[str, Any], d: dict[str, Any]) -> bool:
    """Does the watcher look at this device? Chosen devices, otherwise the device types ([] = every type)."""
    if rule["devices"]:
        return d.get("id") in rule["devices"]
    return not rule["kinds"] or d.get("kind") in rule["kinds"]


def findings(devices: list[dict[str, Any]], rules: list[dict[str, Any]], ctx: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Per watcher that is on and per device it looks at (or per plugin): the condition right now. Pure – no clock, no
    file. key "<rule>|<device id>" -> {rule, device, cond, sig, hold, title, place, detail, level}."""
    out: dict[str, dict[str, Any]] = {}
    for rule in rules:
        if not rule["on"]:
            continue
        title = alerts_store.rule_name(rule)
        if rule["type"] == "plugin":
            for pl in ctx["plugins"]:
                cond = None if pl.get("connecting") else not pl.get("connected")
                out[f"{rule['id']}|plugin:{pl['id']}"] = {
                    "rule": rule["id"], "device": "", "cond": cond, "sig": None, "hold": rule["hold"], "title": title,
                    "place": str(pl.get("name") or pl["id"]), "detail": "Verbindung gestört", "level": "warn"}
            continue
        if rule["type"] == "sync":
            # the heating sync of a plugin (Magenta): only while one is configured; no result yet = unknown. Never the
            # plugin's error text – a fixed line (rule "error texts of foreign code name the kind only")
            st = ctx["sync"]
            if st.get("configured"):
                ok = st.get("ok")
                out[f"{rule['id']}|sync:heating"] = {
                    "rule": rule["id"], "device": "", "cond": None if ok is None else ok is False, "sig": None,
                    "hold": rule["hold"], "title": title,
                    "place": str(st.get("name") or "Heizungsabgleich")[:alerts_store.MAX_NAME],
                    "detail": "Abgleich gestört", "level": "warn"}
            continue
        for d in devices:
            if not d.get("id") or d.get("link_missing") or not _watched(rule, d):
                continue
            own = rule["exceptions"].get(d["id"]) or {}
            if own.get("off"):
                continue
            p = {**rule, **own}
            cond, sig, detail = _check(rule, p, d, ctx)
            if rule["type"] in ("range", "state") and d.get("online") is True and d.get(rule["prop"]) is None:
                continue                      # the device does not report this value at all
            out[f"{rule['id']}|{d['id']}"] = {
                "rule": rule["id"], "device": d["id"], "cond": cond, "sig": sig, "hold": int(p.get("hold", rule["hold"])),
                "title": title, "place": _place(d), "detail": detail,
                "level": "bad" if rule["type"] == "alarm" else "warn"}
    return out


def _step(home: bool, found: dict[str, dict[str, Any]], active: dict[str, dict[str, Any]], now: float,
          complete: bool = True) -> tuple[list[str], list[str]]:
    """Move the timers on and decide: (keys to raise, keys to end). A notice whose watcher no longer looks at it ends
    at once – unless the device list is incomplete (a plugin did not answer): then it waits; a notice of a plugin or
    of the heating sync does not depend on the device list."""
    pending, clearing = _pending[home], _clearing[home]
    raise_, end = [], []
    for key, f in found.items():
        cond = f["cond"]
        if cond is None:
            continue
        if cond:
            clearing.pop(key, None)
            if key in active:
                pending.pop(key, None)
                continue
            since, sig = pending.get(key, (None, None))
            if since is None or sig != f["sig"]:
                pending[key] = (now, f["sig"])
                since = now
            if now - since >= f["hold"] * 60:
                pending.pop(key, None)
                raise_.append(key)
        else:
            pending.pop(key, None)
            if key in active:
                gone = clearing.setdefault(key, now)
                wait = 0 if f["level"] == "bad" else END_MINUTES * 60
                if now - gone >= wait:
                    clearing.pop(key, None)
                    end.append(key)
    for key in list(active):
        if key not in found and (complete or key.split("|", 1)[1].startswith(("plugin:", "sync:"))):
            end.append(key)
    for memo in (pending, clearing):
        for key in [k for k in memo if k not in found]:
            memo.pop(key)
    return raise_, end


# ---------------------------------------------------------------- one round
def text(a: dict[str, Any]) -> str:
    """One line for the log and the push: "Bad · Thermostat: 18,9 °C bei Soll 21,5 °C"."""
    return f"{a['place']}: {a['detail']}" if a.get("detail") else a["place"]


def publish(data: dict[str, Any] | None = None) -> None:
    """Tell the open pages which notices are raised (never the plugins – nothing changed at a device)."""
    core.publish({"type": "alerts", "active": alerts_store.active_view(data)}, to_plugins=False)


async def _send(new: list[dict[str, Any]], rules: dict[str, dict[str, Any]]) -> None:
    """One push for the new notices of watchers with push – to every browser with push except those that switched the
    watchers off. More than PUSH_BUNDLE go out as one message."""
    items = [a for a in new if rules.get(a["rule"], {}).get("push")]
    if not items or not push.count():
        return
    if len(items) == 1:
        a = items[0]
        hold = a.get("hold", rules[a["rule"]]["hold"])   # the device's own waiting time if it has one
        body = text(a) + (f" – seit {duration(hold)}." if hold else "")
        title = a["title"]
    elif len(items) <= PUSH_BUNDLE:
        title, body = f"{len(items)} neue Hinweise", "; ".join(f"{a['title']}: {text(a)}" for a in items)
    else:
        title = f"{len(items)} neue Hinweise"
        body = "; ".join(f"{a['title']}: {a['place']}" for a in items[:PUSH_BUNDLE]) + f" und {len(items) - PUSH_BUNDLE} weitere"
    await push.send_all(title, body, url="/#home", skip=alerts_store.muted())


async def _round(home: bool, now: float | None = None) -> dict[str, int]:
    """One comparison of the home of the running task: fetch devices, decide, store, log, push, tell the pages."""
    now = now or time.time()
    devices = core.effective(await core.merged_devices(max_age=TICK / 2))
    merge = core.last_merge()
    data = alerts_store.get()
    rules = {r["id"]: r for r in data["rules"]}
    # the heating sync only for the real home and only while its watcher is on (the demo has no sync)
    sync = None if home or not any(r["type"] == "sync" and r["on"] for r in data["rules"]) else heating_sync.public_status()
    ctx = context(devices, home_store.get().get("state") == "AWAY", weather.outdoor_temperature(),
                  [] if home else core.integrations(), complete=bool(merge is None or merge.complete), sync=sync)
    found = findings(devices, data["rules"], ctx)
    active = data["active"]
    raise_, end = _step(home, found, active, now, ctx["complete"])
    if not raise_ and not end:
        return {"raised": 0, "ended": 0}
    new = []
    for key in raise_:
        f = found[key]
        active[key] = {"rule": f["rule"], "device": f["device"], "since": now, "dismissed": False, "title": f["title"],
                       "place": f["place"], "detail": f["detail"], "level": f["level"]}
        new.append({**active[key], "hold": f["hold"]})   # the waiting time in force for the push text, not stored
        events.log("alert", f"{f['title']}: {text(f)}")
    for key in end:
        gone = active.pop(key, None)
        if gone and key in found:
            events.log("alert", f"Behoben – {gone['title']}: {gone['place']}")
    alerts_store.set_active(active)
    publish()
    if new and not home:
        await _send(new, rules)
    return {"raised": len(raise_), "ended": len(end)}


async def tick() -> dict[str, int]:
    """Compare the watchers with the devices of the home of the running request or task (real or demo). A round that
    is running already is repeated once afterwards instead of running twice."""
    home = demo.active()
    if home in _running:
        _again.add(home)
        return {"raised": 0, "ended": 0}
    _running.add(home)
    out = {"raised": 0, "ended": 0}
    try:
        while True:
            _again.discard(home)
            r = await _round(home)
            out = {k: out[k] + r[k] for k in out}
            if home not in _again:
                return out
    finally:
        _running.discard(home)


def forget(removed: list[dict[str, Any]]) -> None:
    """After "Löschen" (since 0.38.0): the timers of these notices start from nothing – one whose condition still holds
    comes again after the waiting time of its watcher, with a push, as if it were new. Each one is logged."""
    home = demo.active()
    for a in removed:
        _pending[home].pop(a["key"], None)
        _clearing[home].pop(a["key"], None)
        events.log("alert", f"Gelöscht – {a['title']}: {a['place']}")


def kick() -> None:
    """Compare at once after the watchers changed – in the background, the request does not wait."""
    tasks.fire(tick(), TASK)


async def loop() -> None:
    """Long runner of the real home (tasks.spawn): compare every TICK seconds – the first time one TICK after the
    start, when the plugins have reported their devices. A failed round is reported, the next one follows."""
    while True:
        await asyncio.sleep(TICK)
        try:
            await tick()
        except Exception as exc:
            tasks.report(TASK, type(exc).__name__)
