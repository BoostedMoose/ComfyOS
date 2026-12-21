"""Alarm system ("Alarmanlage", since 0.44): its settings, arming and disarming, the test alarm, the devices that can
be detectors and the code to disarm. Every change of the state goes to the open pages as `{"type": "alarm", "state": …}`
– never to plugins.
"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from .. import alarm, alarm_store as als, core, events

router = APIRouter()


class SensorIn(BaseModel):
    """A detector as the interface sends it. The store checks everything again (signals, modes)."""
    device: str = Field(min_length=1, max_length=160)
    signals: list[str] = Field(default_factory=list, max_length=len(als.SIGNALS))
    delay: bool = False
    modes: list[str] = Field(default_factory=list, max_length=len(als.MODES))


class ScheduleIn(BaseModel):
    """The daily times of a mode."""
    on: bool = False
    from_: str = Field(default="23:00", alias="from", max_length=5)
    to: str = Field(default="06:00", max_length=5)


class ModeIn(BaseModel):
    """One mode: offered at all, its delays in seconds, silent alarm, daily times."""
    on: bool = True
    exit: int = Field(default=0, ge=0, le=als.DELAY_MAX)
    entry: int = Field(default=30, ge=0, le=als.DELAY_MAX)
    silent: bool = False
    schedule: ScheduleIn = Field(default_factory=ScheduleIn)


class ActionsIn(BaseModel):
    """What an alarm does."""
    push: bool = True
    lights: str = Field(default="on", max_length=10)
    rooms: list[str] = Field(default_factory=list, max_length=als.MAX_ROOMS)
    devices: list[str] = Field(default_factory=list, max_length=als.MAX_DEVICES)
    volume: int = Field(default=60, ge=1, le=100)
    duration: int = Field(default=5, ge=als.DURATION[0], le=als.DURATION[1])
    tamper: bool = False


class AutoIn(BaseModel):
    """Arming with the home state."""
    away: str = Field(default="", max_length=10)
    home: bool = False


class ConfigIn(BaseModel):
    """All settings at once (the interface sends them together)."""
    sensors: list[SensorIn] = Field(default_factory=list, max_length=als.MAX_SENSORS)
    modes: dict[str, ModeIn] = Field(default_factory=dict, max_length=len(als.MODES))
    actions: ActionsIn = Field(default_factory=ActionsIn)
    auto: AutoIn = Field(default_factory=AutoIn)


class ArmIn(BaseModel):
    """The mode to arm in."""
    mode: str = Field(min_length=1, max_length=10)


class DisarmIn(BaseModel):
    """The code, if one is set."""
    pin: str | None = Field(None, max_length=als.PIN_LENGTH[1])


class PinIn(BaseModel):
    """A new code (None removes it) – with the ComfyOS password, because the code protects against whoever stands in
    front of an open session."""
    password: str = Field(min_length=1, max_length=200)
    pin: str | None = Field(None, max_length=als.PIN_LENGTH[1])


def _fail(exc: als.AlarmError) -> HTTPException:
    """The error of the store as the answer of the route."""
    return HTTPException(exc.status, str(exc))


@router.get("/api/alarm")
async def alarm_view():
    """Settings and state of the alarm system."""
    return als.view()


@router.get("/api/alarm/devices")
async def alarm_devices():
    """Every device that can be a detector, with the signals it offers."""
    return {"devices": alarm.candidates(await core.all_devices())}


@router.put("/api/alarm/config")
async def alarm_config(body: ConfigIn):
    """Replace detectors, modes, actions and automatic arming – only while the system is disarmed (409 otherwise)."""
    try:
        als.save_config(body.model_dump(by_alias=True))
    except als.AlarmError as exc:
        raise _fail(exc)
    alarm.publish()
    return als.view()


@router.post("/api/alarm/arm")
async def alarm_arm(body: ArmIn):
    """Arm in a mode. The answer names the detectors that are open right now – they do not count until they closed."""
    try:
        alarm.arm(body.mode)
    except als.AlarmError as exc:
        raise _fail(exc)
    return als.view()


@router.post("/api/alarm/disarm")
async def alarm_disarm(body: DisarmIn, request: Request):
    """Disarm – with the code if one is set (a test alarm ends without). A wrong code is 403; after five in a row the
    keypad is blocked for a while (429) and the event log says so."""
    st = als.get()["state"]
    if als.has_pin() and st["phase"] != "off" and not st["test"]:
        wait = als.pin_blocked()
        if wait:
            raise HTTPException(429, f"Zu viele falsche Codes. Bitte {wait} s warten.")
        if not als.check_pin(body.pin or ""):
            wait = als.pin_blocked()
            if wait:
                events.log("security", f"Alarmanlage: Code-Eingabe von {core.client_ip(request)[:45]} für {wait} s gesperrt")
            raise HTTPException(403, "Der Code stimmt nicht.")
    alarm.disarm()
    return als.view()


@router.post("/api/alarm/test")
async def alarm_test():
    """A test alarm of a few seconds from the disarmed system (409 while it is armed)."""
    try:
        alarm.run_test()
    except als.AlarmError as exc:
        raise _fail(exc)
    return als.view()


@router.put("/api/alarm/pin")
async def alarm_pin(body: PinIn, request: Request):
    """Set or remove the code to disarm – asks for the ComfyOS password again. Not in the demo home."""
    core.step_up(request, body.password, "Alarmanlagen-Code")
    try:
        als.set_pin(body.pin)
    except als.AlarmError as exc:
        raise _fail(exc)
    events.log("security", "Alarmanlage: Code " + ("gesetzt" if body.pin else "entfernt"))
    alarm.publish()
    return {"ok": True, "pin": als.has_pin()}
