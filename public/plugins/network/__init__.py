"""Network plugin: presence by reachability in the home network, and computers it can wake.

What it does
    * The user names devices in the home network by address and port, for example a phone.
    * Every few seconds the plugin tries to open a TCP connection to each of them. Any answer
      counts: an accepted connection *and* a refused one both prove that the device is switched
      on and in the network. Only silence means "not there".
    * Each target is a ComfyOS device of the kind "presence" with the state ``present``.
      Flows can react to it ("when the phone comes home …").
    * A target with a MAC address is a device of the kind "computer" instead: ``on`` while it answers, and
      switching it on sends Wake on LAN (``wake.py``). ComfyOS cannot switch it off.

Why "away" takes a while
    Phones sleep to save power and then do not answer every attempt. A target therefore counts
    as away only after it has been silent for ``away_after`` minutes; "present" is reported at
    the first answer. A computer does not doze while it is on: it counts as off after
    ``OFF_AFTER_MISSES`` attempts without an answer, made in quick succession. Right after a start, and for a newly added target, the state is unknown
    until the first answer or until that time has passed, so neither looks like someone leaving.

What it cannot do
    It does not send ICMP pings (they need special rights on most systems) and it never contacts
    addresses outside the home network – ComfyOS blocks those for this plugin.

Files
    wake.py     Wake on LAN: MAC addresses, the magic packet, the neighbour table (no network)
    routes.py   endpoints for the settings tile (list, create, delete, change, check now)
"""
from __future__ import annotations

import asyncio
import re
import sys
import time
import uuid
from dataclasses import asdict, dataclass
from typing import Any, Callable, Mapping

from plugin_api import (
    STATE_ON,
    STATE_PRESENT,
    STATE_WAKE,
    WAKE_FAILED,
    WAKE_STARTING,
    Capability,
    ConnectionRefused,
    Device,
    DeviceUnreachable,
    Plugin,
    PluginContext,
    PluginError,
)

from . import wake
from .routes import build_router

EGRESS_KEY = "hosts"                            # see manifest.json -> egress
DEVICE_ID_PREFIX = "network:"                   # device id: network:<key of the target>
MAX_TARGETS = 30
MAX_NAME_LENGTH = 60
# Windows knocks on a closed port again and again and only reports it after about two seconds
PROBE_TIMEOUT_SECONDS = 3.5 if sys.platform == "win32" else 2.0
DEFAULT_INTERVAL_SECONDS = 30
DEFAULT_AWAY_AFTER_MINUTES = 10
DEFAULT_PORT = 80
MODEL_TEXT = "Erreichbarkeit im Heimnetz"
COMPUTER_MODEL_TEXT = "Computer mit Wake on LAN"
OFF_AFTER_MISSES = 3                            # a computer is off after this many attempts in a row without an answer
FAST_CHECK_SECONDS = 5                          # pace while a computer starts or has just stopped answering
WAKE_TIMEOUT_SECONDS = 120                      # a woken computer that has not answered by then did not start
WAKE_FAILED_SECONDS = 600                       # how long the device says so
WAKE_PACKETS = 3                                # UDP gets lost: the magic packet goes out several times
WAKE_PAUSE_SECONDS = 0.2
WAKE_REPEAT_SECONDS = 5                         # the same computer gets no further packets this soon

NOT_LOCAL_TEXT = "Die Adresse liegt nicht im Heimnetz. Geprüft werden nur Geräte zu Hause."

# Settings this plugin stores
SETTING_INTERVAL = "interval"
SETTING_AWAY_AFTER = "away_after"
SETTING_TARGETS = "targets"

_HOST_PATTERN = re.compile(r"^[A-Za-z0-9.\-:\[\]]{1,120}$")
_KEY_PATTERN = re.compile(r"^[a-z0-9]{4,16}$")


@dataclass(frozen=True)
class Target:
    """One device in the home network whose reachability is watched."""

    key: str                                    # short random id; part of the device id
    name: str
    host: str
    port: int
    mac: str = ""                               # "AA:BB:CC:DD:EE:FF" = a computer to wake; empty = presence

    @property
    def is_computer(self) -> bool:
        """True for a computer ComfyOS can wake, False for a device whose presence is watched."""
        return bool(self.mac)


@dataclass
class TargetState:
    """What the plugin knows about a target right now."""

    since: float                                # clock time watching began (plugin start or target created)
    is_present: bool | None = None              # None = not known yet (no answer since then, wait time not over); a computer: on
    last_answer_at: float | None = None         # time.time() of the last answer
    problem: str | None = None                  # why the target cannot be checked, e.g. "not in the home network"
    misses: int = 0                             # attempts in a row without an answer
    woken_at: float | None = None               # clock time of the last wake-up that is still open or has failed
    wake: str | None = None                     # WAKE_STARTING, WAKE_FAILED or None
    packets_at: float | None = None             # clock time the magic packets last went out


def device_id_of(target: Target) -> str:
    """Return the ComfyOS device id of a target."""
    return DEVICE_ID_PREFIX + target.key


def checked_target(key: str, values: Mapping[str, Any]) -> Target:
    """Build a Target from user input or stored data. Raises PluginError with a message for the user."""
    name = " ".join(str(values.get("name") or "").split())[:MAX_NAME_LENGTH]
    host = str(values.get("host") or "").strip()
    port = values.get("port", DEFAULT_PORT)
    if not _KEY_PATTERN.match(key):
        raise PluginError("Ungültige Kennung.")
    if not name:
        raise PluginError("Bitte einen Namen angeben.")
    if not _HOST_PATTERN.match(host):
        raise PluginError("Bitte eine Adresse im Heimnetz angeben, z. B. 192.168.178.40.")
    if isinstance(port, bool) or not isinstance(port, int) or not 1 <= port <= 65535:
        raise PluginError("Der Port muss zwischen 1 und 65535 liegen.")
    mac = str(values.get("mac") or "").strip()
    if mac:
        mac = wake.normalized_mac(mac)
    return Target(key=key, name=name, host=host, port=port, mac=mac)


class NetworkPlugin(Plugin):
    """Watches devices in the home network and reports each as present or away."""

    def __init__(self, context: PluginContext) -> None:
        """Start without targets; ``start()`` loads them from the settings and begins watching."""
        super().__init__(context)
        self._targets: list[Target] = []
        self._states: dict[str, TargetState] = {}       # by target key
        self._watch_task: asyncio.Task[None] | None = None
        self._wake_lock = asyncio.Lock()                # one wake-up at a time: many at once do not flood the network
        self.clock: Callable[[], float] = time.time     # tests replace it to let time pass
        self.neighbour_table = wake.NEIGHBOUR_TABLE     # tests replace it

    # -- life cycle ---------------------------------------------------------

    async def start(self) -> None:
        """Load the targets and start checking them in the background."""
        self._targets = self._load_targets()
        self._states = {target.key: self._new_state() for target in self._targets}
        self._watch_task = asyncio.create_task(self._watch())

    async def stop(self) -> None:
        """Stop checking."""
        if self._watch_task is not None:
            self._watch_task.cancel()
            try:
                await self._watch_task
            except asyncio.CancelledError:
                pass
        self._watch_task = None

    def status(self) -> dict[str, Any]:
        """Report how many of the watched devices are present and how many computers are on."""
        parts = []
        for is_computer, word in ((False, "anwesend"), (True, "Computern an")):
            targets = [target for target in self._targets if target.is_computer == is_computer]
            if targets:
                there = sum(1 for target in targets if self.state_of(target).is_present)
                parts.append(f"{there} von {len(targets)} {word}")
        return {"configured": bool(self._targets), "connected": True, "live": True,
                "message": ", ".join(parts) or "Noch kein Gerät eingetragen."}

    # -- settings -----------------------------------------------------------

    def _number_setting(self, key: str, default: int, minimum: int, maximum: int) -> int:
        """Return a numeric setting within its limits, or the default if it is not a number."""
        value = self.context.settings.get(key)
        is_number = isinstance(value, (int, float)) and not isinstance(value, bool)
        return int(max(minimum, min(maximum, value))) if is_number else default

    @property
    def interval_seconds(self) -> int:
        """Seconds between two rounds of checks."""
        return self._number_setting(SETTING_INTERVAL, DEFAULT_INTERVAL_SECONDS, 10, 600)

    @property
    def away_after_seconds(self) -> int:
        """Seconds of silence after which a target counts as away."""
        return self._number_setting(SETTING_AWAY_AFTER, DEFAULT_AWAY_AFTER_MINUTES, 1, 120) * 60

    def _load_targets(self) -> list[Target]:
        """Read the targets from the settings; entries that are no longer valid are skipped."""
        stored = self.context.settings.get(SETTING_TARGETS)
        targets: list[Target] = []
        for entry in stored if isinstance(stored, list) else []:
            if not isinstance(entry, Mapping) or len(targets) >= MAX_TARGETS:
                continue
            try:
                targets.append(checked_target(str(entry.get("key") or ""), entry))
            except PluginError:
                continue
        return targets

    def _store_targets(self, targets: list[Target]) -> None:
        """Save the watched devices and keep the state of those that remain."""
        self.context.settings.set(SETTING_TARGETS, [asdict(target) for target in targets])
        self._targets = targets
        self._states = {target.key: self._states.get(target.key) or self._new_state() for target in targets}

    # -- targets ------------------------------------------------------------

    @property
    def targets(self) -> list[Target]:
        """The targets the user entered."""
        return list(self._targets)

    def state_of(self, target: Target) -> TargetState:
        """Return what is known about a target."""
        state = self._states.get(target.key)
        if state is None:
            state = self._states[target.key] = self._new_state()
        return state

    def _new_state(self) -> TargetState:
        """Return the state of a target that is watched from now on: unknown until it answers or the wait is over."""
        return TargetState(since=self.clock())

    def find_target(self, key: str) -> Target | None:
        """Return the target with this key, or None."""
        return next((target for target in self._targets if target.key == key), None)

    def add_target(self, values: Mapping[str, Any]) -> Target:
        """Create a target from user input. Raises PluginError when the input is not usable."""
        if len(self._targets) >= MAX_TARGETS:
            raise PluginError(f"Höchstens {MAX_TARGETS} Geräte.")
        target = self._local_target(uuid.uuid4().hex[:8], values)
        self._store_targets(self._targets + [target])
        self.context.devices_changed()
        return target

    def change_target(self, key: str, values: Mapping[str, Any]) -> Target | None:
        """Replace what the user entered for a target; its device keeps its id. Returns None when there is no such
        target. Raises PluginError when the input is not usable."""
        old = self.find_target(key)
        if old is None:
            return None
        target = self._local_target(key, values)
        if (target.host, target.port, target.is_computer) != (old.host, old.port, old.is_computer):
            self._states.pop(key, None)             # what was known belongs to another address or another meaning
        elif target.mac != old.mac:                 # a wake-up of the old MAC address says nothing about the new one
            state = self.state_of(old)
            state.wake = state.woken_at = state.packets_at = None
        self._store_targets([target if entry.key == key else entry for entry in self._targets])
        self.context.devices_changed()
        return target

    def _local_target(self, key: str, values: Mapping[str, Any]) -> Target:
        """Build a target from user input, only with an address in the home network. Raises PluginError otherwise."""
        target = checked_target(key, values)
        if not self.context.is_local_host(target.host):
            raise PluginError(NOT_LOCAL_TEXT)
        return target

    def remove_target(self, key: str) -> bool:
        """Delete a target. Returns False when there is none with this key."""
        remaining = [target for target in self._targets if target.key != key]
        if len(remaining) == len(self._targets):
            return False
        self._store_targets(remaining)
        self.context.devices_changed()
        return True

    # -- checking -----------------------------------------------------------

    async def _watch(self) -> None:
        """Check every target again and again until the plugin stops; computers whose state is open more often."""
        while True:
            await self.check_all()
            waited = 0
            while waited < self.interval_seconds:
                pause = min(FAST_CHECK_SECONDS, self.interval_seconds - waited)
                await asyncio.sleep(pause)
                waited += pause
                await self.check_unsettled()

    async def check_unsettled(self) -> None:
        """Check the computers that are starting or did not answer the last attempt but do not count as off yet."""
        await asyncio.gather(*(self.check(target) for target in list(self._targets) if self._is_unsettled(target)))

    def _is_unsettled(self, target: Target) -> bool:
        """Tell whether the next answer of a computer is worth asking for soon."""
        state = self.state_of(target)
        return target.is_computer and (state.wake == WAKE_STARTING or 0 < state.misses < OFF_AFTER_MISSES)

    async def check_all(self) -> None:
        """Check every target once, all at the same time."""
        await asyncio.gather(*(self.check(target) for target in list(self._targets)))

    async def check(self, target: Target) -> bool | None:
        """Try to reach a target and update its state. Returns True (answered), False (silent) or None (not allowed)."""
        state = self.state_of(target)
        answered: bool | None
        problem: str | None = None
        try:
            _, writer = await self.context.open_stream(EGRESS_KEY, target.host, target.port, timeout=PROBE_TIMEOUT_SECONDS)
            writer.close()
            answered = True
        except ConnectionRefused:
            answered = True                         # the port is closed, but the device said so: it is there
        except DeviceUnreachable:
            answered = False
        except PluginError as error:                # ComfyOS refuses the address (not in the home network)
            answered = None
            problem = str(error)
        if not self._is_current(target, state):
            return answered                         # changed or deleted meanwhile: the answer belongs to the old entry
        state.problem = problem
        if target.is_computer:
            self._note_computer(target, state, answered)
        else:
            self._note_answer(target, state, answered)
        return answered

    def _is_current(self, target: Target, state: TargetState) -> bool:
        """Tell whether ``state`` still belongs to a target of this address and meaning (not changed, not deleted)."""
        return self.find_target(target.key) is not None and self._states.get(target.key) is state

    def _note_computer(self, target: Target, state: TargetState, answered: bool | None) -> None:
        """Work out on/off and the progress of a wake-up from an answer and tell ComfyOS what changed."""
        now = self.clock()
        before = (state.is_present, state.wake)
        if answered:
            state.last_answer_at = now
            state.misses = 0
            state.is_present, state.wake, state.woken_at, state.packets_at = True, None, None, None
        else:
            state.misses += 1
            if answered is False and state.misses >= OFF_AFTER_MISSES:
                state.is_present = False
            waited = now - state.woken_at if state.woken_at is not None else 0
            if state.wake == WAKE_STARTING and waited >= WAKE_TIMEOUT_SECONDS:
                state.wake = WAKE_FAILED
                self.context.event(f"„{target.name}“ hat nach dem Aufwecken nicht geantwortet")
            elif state.wake == WAKE_FAILED and waited >= WAKE_FAILED_SECONDS:
                state.wake, state.woken_at = None, None
        if (state.is_present, state.wake) != before:
            self.context.device_changed(device_id_of(target), self._computer_state(state))

    def _note_answer(self, target: Target, state: TargetState, answered: bool | None) -> None:
        """Work out present/away from an answer and tell ComfyOS when it changed."""
        now = self.clock()
        was_present = state.is_present
        if answered:
            state.last_answer_at = now
            state.is_present = True
        elif answered is False:
            silent_since = state.last_answer_at if state.last_answer_at is not None else state.since
            if now - silent_since >= self.away_after_seconds:
                state.is_present = False
        if state.is_present is not None and state.is_present != was_present:
            self.context.device_changed(device_id_of(target), {STATE_PRESENT: state.is_present})

    # -- devices ------------------------------------------------------------

    async def devices(self) -> list[Device]:
        """Return one device per watched target: a presence or a computer."""
        return [self._device(target) for target in self._targets]

    @staticmethod
    def _computer_state(state: TargetState) -> dict[str, Any]:
        """Return the state of a computer as ComfyOS knows it."""
        known = {STATE_ON: state.is_present} if state.is_present is not None else {}
        return {**known, STATE_WAKE: state.wake}

    def _device(self, target: Target) -> Device:
        """Convert a target to a ComfyOS device with its last answer and any problem reaching it. A computer that is
        off stays ``online``: being off is a normal state, not a lost contact."""
        state = self.state_of(target)
        last_answer = "noch nie"
        if state.last_answer_at is not None:
            last_answer = time.strftime("%d.%m. %H:%M", time.localtime(state.last_answer_at))
        if target.is_computer:
            kind, model = "computer", COMPUTER_MODEL_TEXT
            values = self._computer_state(state)
            capability = Capability(STATE_ON, "bool", writable=True)
        else:
            kind, model = "presence", MODEL_TEXT
            values = {STATE_PRESENT: state.is_present} if state.is_present is not None else {}
            capability = Capability(STATE_PRESENT, "bool")
        return Device(
            id=device_id_of(target),
            name=target.name,
            kind=kind,
            online=state.problem is None,
            status_detail=state.problem,
            state=values,
            capabilities=[capability],
            model=model,
            details={"Adresse": f"{target.host}:{target.port}", "Zuletzt erreichbar": last_answer},
            discovered=True,                        # the tile adopts a target right after it was created
        )

    # -- commands -----------------------------------------------------------

    async def command(self, device_id: str, state: Mapping[str, Any], source: str) -> Mapping[str, Any]:
        """Wake a computer. Raises PluginError for anything else: Wake on LAN has no way to switch off."""
        target = next((entry for entry in self._targets if device_id_of(entry) == device_id), None)
        if target is None or not target.is_computer:
            raise PluginError("Dieses Gerät lässt sich nicht aufwecken.")
        if state.get(STATE_ON) is not True:
            raise PluginError(f"{target.name} lässt sich nur aufwecken – ausschalten geht nur am Computer selbst.")
        current = self.state_of(target)
        async with self._wake_lock:
            since_last = None if current.packets_at is None else self.clock() - current.packets_at
            if since_last is None or not 0 <= since_last < WAKE_REPEAT_SECONDS:     # several people or flows at once
                await self._send_magic_packet(target)
                current.packets_at = self.clock()
        if not self._is_current(target, current):
            raise PluginError(f"{target.name} wurde gerade geändert oder gelöscht.")
        if not current.is_present:                  # a computer that is already on ignores the packet
            current.wake, current.woken_at = WAKE_STARTING, self.clock()
        return self._computer_state(current)

    async def _send_magic_packet(self, target: Target) -> None:
        """Send the magic packet to every device of the home network; only the computer with this MAC reacts."""
        packet = wake.magic_packet(target.mac)
        channel = await self.context.open_datagram(EGRESS_KEY, broadcast=True)
        try:
            for number in range(WAKE_PACKETS):
                if number:
                    await asyncio.sleep(WAKE_PAUSE_SECONDS)
                channel.send(packet, (wake.BROADCAST_ADDRESS, wake.WAKE_PORT))
        finally:
            channel.close()

    async def find_mac(self, host: str, port: int) -> str:
        """Find the MAC address of a computer that is on: contact it, then read the neighbour table of the system
        (Linux only). Raises PluginError that says where to look instead."""
        address = host.strip("[]")
        if not self.context.is_local_host(host):
            raise PluginError(NOT_LOCAL_TEXT)
        try:
            _, writer = await self.context.open_stream(EGRESS_KEY, host, port, timeout=PROBE_TIMEOUT_SECONDS)
            peer = writer.get_extra_info("peername")        # a host entered by name: the address behind it
            address = str(peer[0]) if peer else address
            writer.close()
        except DeviceUnreachable:
            pass                                    # a closed port or silence still leaves an entry in the table
        mac = wake.neighbour_mac(address, self.neighbour_table)
        if mac is None:
            raise PluginError(wake.MAC_HELP)
        return mac

    # -- endpoints ----------------------------------------------------------

    def routes(self) -> Any:
        """Return the plugin's own routes (adding and removing watched devices)."""
        return build_router(self)


def setup(context: PluginContext) -> Plugin:
    """Entry point named in manifest.json. Checking starts later, in ``start()``."""
    return NetworkPlugin(context)
