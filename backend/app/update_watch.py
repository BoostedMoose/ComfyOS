"""Notice of a new version (since 0.40.2): look for a release once a day – only if the user switched that on.

ComfyOS never asks GitHub by itself: a fresh installation builds no connection to the internet. The switch
"Automatisch nach Updates suchen" of the system page (off by default; it says beforehand what GitHub sees: the IP
address and the installed version) allows one request a day through the egress target `updates` – the same request as
the button "Nach Updates suchen". What it finds is kept in data/update.json:

    {"version": 1, "auto": bool, "checked": <time of the last search>, "latest": "<newest version seen>" | None,
     "pushed": "<version a push was sent for>" | None}

A newer version shows as a hint on the home page (`hint`, part of /api/overview; every browser hides it for itself until
the next version) and goes out once as a push to the devices with notifications. A search by hand records its result too,
without a push. The file is state of this installation and no part of a backup. In the demo nothing is searched and
nothing is shown.
"""
from __future__ import annotations

import asyncio
import threading
import time
from typing import Any

from . import demo, events, jsonfile, push, tasks, updater
from .paths import DATA_DIR, app_version, ensure_dirs

UPDATE_FILE = DATA_DIR / "update.json"
VERSION = 1
TASK = "update-suche"
DAY = 24 * 3600.0        # s – one search a day
RETRY = 6 * 3600.0       # s – after a failed search the next try
TICK = 1800.0            # s – how often the loop looks whether a search is due
FIRST = 120.0            # s – the first look after the start

_lock = threading.Lock()


def _version(v: Any) -> str | None:
    """A version as text ("0.41.0"), or None for anything else."""
    text = str(v or "").strip().lstrip("vV")[:32]
    return text if text and updater.parse_version(text) > updater.parse_version("0") else None


def clean(raw: Any) -> dict[str, Any]:
    """The content of update.json, checked; anything unreadable gives the default (search switched off)."""
    raw = raw if isinstance(raw, dict) and raw.get("version") == VERSION else {}
    checked = raw.get("checked")
    return {"version": VERSION, "auto": raw.get("auto") is True,
            "checked": float(checked) if isinstance(checked, (int, float)) and not isinstance(checked, bool) else 0.0,
            "latest": _version(raw.get("latest")), "pushed": _version(raw.get("pushed"))}


def _load() -> dict[str, Any]:
    """Content of update.json, checked."""
    return clean(jsonfile.read(UPDATE_FILE, {}))


def _save(data: dict[str, Any]) -> None:
    """Write update.json atomically."""
    ensure_dirs()
    jsonfile.write(UPDATE_FILE, clean(data))


def _newer(data: dict[str, Any]) -> str | None:
    """The newest version seen, if it is newer than the installed one."""
    latest = data.get("latest")
    return latest if latest and updater.parse_version(latest) > updater.parse_version(app_version()) else None


def view() -> dict[str, Any]:
    """For the system page: is the daily search on, when was the last one, and which newer version is known."""
    if demo.active():
        return {"auto": False, "checked": 0.0, "available": None}
    with _lock:
        data = _load()
    return {"auto": data["auto"], "checked": data["checked"], "available": _newer(data)}


def hint() -> dict[str, str] | None:
    """For the home page: the newer version that is known, or None (always None in the demo)."""
    if demo.active():
        return None
    with _lock:
        found = _newer(_load())
    return {"version": found} if found else None


def set_auto(on: bool) -> dict[str, Any]:
    """Switch the daily search on or off. Switching it on searches right away, in the background."""
    with _lock:
        data = _load()
        changed = data["auto"] != bool(on)
        data["auto"] = bool(on)
        if changed and on:
            data["checked"] = 0.0
        _save(data)
    if changed:
        events.log("system", "Automatische Suche nach Updates " + ("eingeschaltet" if on else "ausgeschaltet"))
        if on and not demo.active():
            tasks.fire(check(), TASK)
    return view()


def record(version: Any, when: float | None = None) -> str | None:
    """Remember the newest version a search found (by hand or by itself). Returns it if it is newer than the
    installed one and no push went out for it yet. In the demo nothing is remembered."""
    if demo.active():
        return None
    with _lock:
        data = _load()
        data["latest"] = _version(version)
        data["checked"] = time.time() if when is None else when
        _save(data)
        found = _newer(data)
        return found if found and found != data["pushed"] else None


def _mark_pushed(version: str) -> None:
    """A push went out for this version – never a second one."""
    with _lock:
        data = _load()
        data["pushed"] = version
        _save(data)


async def check() -> None:
    """One search, if the daily search is on: ask GitHub, remember the answer and – once per new version – log it and
    send a push. A failed search is tried again after RETRY."""
    with _lock:
        if not _load()["auto"]:
            return
    try:
        info = await asyncio.to_thread(updater.check_github)
    except updater.UpdateError:
        with _lock:   # no answer (offline, limit reached): leave what is known, try again later
            data = _load()
            data["checked"] = time.time() - DAY + RETRY
            _save(data)
        return
    fresh = record(info.get("version"))
    if not fresh:
        return
    _mark_pushed(fresh)
    events.log("update", f"ComfyOS {fresh} ist verfügbar")
    await push.send_all("ComfyOS", f"ComfyOS {fresh} ist verfügbar.", url="/#settings?show=update")


async def loop() -> None:
    """Long runner of the real home (tasks.spawn): every TICK look whether the daily search is on and due. Without the
    switch it never touches the network. A failed round is reported, the next one follows."""
    await asyncio.sleep(FIRST)
    while True:
        try:
            with _lock:
                data = _load()
            if data["auto"] and time.time() - data["checked"] >= DAY:
                await check()
        except Exception as exc:
            tasks.report(TASK, type(exc).__name__)
        await asyncio.sleep(TICK)
