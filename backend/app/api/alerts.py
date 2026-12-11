"""Watchers ("Wächter", since 0.36): the watchers themselves, the notices they raised, hiding and (since 0.38.0)
deleting notices and push per browser. Every change of the notices goes to the open pages as `{"type": "alerts", "active": […]}` – never to plugins.
"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from .. import alerts, alerts_store as als, push

router = APIRouter()


class ExceptionIn(BaseModel):
    """Own values of one device for a watcher – or `off` for this device alone."""
    off: bool | None = None
    below: float | None = Field(None, ge=-1e6, le=1e6)
    above: float | None = Field(None, ge=-1e6, le=1e6)
    delta: float | None = Field(None, ge=0, le=100)
    value: bool | None = None
    hold: int | None = Field(None, ge=0, le=als.HOLD_MAX)


class RuleIn(BaseModel):
    """A watcher as the interface sends it. The store checks everything again (types, values, ranges)."""
    id: str = Field(default="", max_length=24)
    type: str = Field(default="range", max_length=20)
    name: str = Field(default="", max_length=als.MAX_NAME)
    on: bool = True
    push: bool = False
    hold: int = Field(default=30, ge=0, le=als.HOLD_MAX)
    prop: str | None = Field(default=None, max_length=20)
    below: float | None = Field(None, ge=-1e6, le=1e6)
    above: float | None = Field(None, ge=-1e6, le=1e6)
    delta: float | None = Field(None, ge=0, le=100)
    value: bool | None = None
    kinds: list[str] = Field(default_factory=list, max_length=len(als.KINDS))
    devices: list[str] = Field(default_factory=list, max_length=als.MAX_DEVICES)
    exceptions: dict[str, ExceptionIn] = Field(default_factory=dict, max_length=als.MAX_EXCEPTIONS)


class RulesIn(BaseModel):
    """All watchers at once (the list of the interface)."""
    rules: list[RuleIn] = Field(max_length=als.MAX_RULES)


class DismissIn(BaseModel):
    """The notice to hide."""
    key: str = Field(min_length=3, max_length=200)


class ClearIn(BaseModel):
    """The notice to delete – or all of them."""
    key: str | None = Field(None, min_length=3, max_length=200)
    all: bool = False


class DeviceIn(BaseModel):
    """Push of the watchers on this browser: its push address and the wish (None = only ask)."""
    endpoint: str = Field(min_length=12, max_length=1000)
    push: bool | None = None


def _fail(exc: als.AlertError) -> HTTPException:
    """The error of the store as the answer of the route."""
    return HTTPException(exc.status, str(exc))


@router.get("/api/alerts")
async def alerts_view():
    """Watchers, raised notices and what a watcher can compare."""
    return als.view()


@router.put("/api/alerts/rules")
async def alerts_rules(body: RulesIn):
    """Replace the watchers. Notices of a watcher that is gone or off end with it; the watchers compare at once."""
    try:
        als.save_rules([r.model_dump(exclude_none=True) for r in body.rules])
    except als.AlertError as exc:
        raise _fail(exc)
    alerts.publish()
    alerts.kick()
    return als.view()


@router.post("/api/alerts/dismiss")
async def alerts_dismiss(body: DismissIn):
    """Hide a notice until its condition is gone (on every device). 404 if there is no such notice."""
    if not als.dismiss(body.key):
        raise HTTPException(404, "Diesen Hinweis gibt es nicht mehr.")
    alerts.publish()
    return {"ok": True}


@router.post("/api/alerts/clear")
async def alerts_clear(body: ClearIn):
    """Delete one notice (`key`) or all (`all`, since 0.38.0): gone on every device; while its condition still holds its
    watcher raises it again after its waiting time. 404 if there is no such notice."""
    if not body.all and not body.key:
        raise HTTPException(400, "Kein Hinweis gewählt.")
    gone = als.remove(None if body.all else body.key)
    if not body.all and not gone:
        raise HTTPException(404, "Diesen Hinweis gibt es nicht mehr.")
    alerts.forget(gone)
    alerts.publish()
    return {"ok": True, "removed": len(gone)}


@router.put("/api/alerts/device")
async def alerts_device(body: DeviceIn):
    """Push of the watchers on this browser: `push` switches it, without it the route only answers. `linked` says
    whether this browser has push switched on at all (System → Benachrichtigungen)."""
    sub = push.id_for(body.endpoint)
    if sub is None:
        return {"linked": False, "push": False}
    if body.push is not None:
        try:
            als.set_mute(sub, body.push)
        except als.AlertError as exc:
            raise _fail(exc)
    return {"linked": True, "push": sub not in als.muted()}
