"""What the language model sees of the home, and what it may do there.

The model never sees an id of ComfyOS or of a plugin: every device, room and scene gets a short
alias (``G3``, ``R2``, ``S1``) that is valid for one request only. With names obfuscated it does not
see the user's names either, only stand-ins such as „Lampe 3“ or „Raum 2“; ``Snapshot.to_model``
and ``Snapshot.from_model`` translate texts in both directions.

Left out on purpose: presence devices (who is at home), buttons, unknown devices, labelled
capabilities, the address and everything a plugin keeps about a device. What the model may
switch is decided here, from the plugin's settings – never by the model.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from typing import Any, Mapping

from plugin_api import DeviceView, SceneView

# What the model may see: device kind -> the word used for a stand-in name
KIND_WORDS = {"light": "Lampe", "switch": "Steckdose", "thermostat": "Thermostat", "sensor": "Sensor", "contact": "Kontakt",
              "motion": "Bewegungsmelder", "smoke": "Rauchmelder", "cover": "Rollladen", "media": "Lautsprecher"}
# Names that are plain words for a kind of device: nothing private, and replacing them would bend ordinary questions
GENERIC_NAMES = {word.lower() for word in KIND_WORDS.values()} | {"licht", "gerät"}
# State keys the model reads (never "present")
READ_KEYS = ("on", "brightness", "target", "temperature", "humidity", "open", "motion", "alarm", "position", "playing",
             "volume", "muted", "power_w", "illuminance", "valve")
# What may be written per kind, and the setting that allows it
WRITE_KEYS = {"light": ("on", "brightness"), "switch": ("on",), "cover": ("position",), "thermostat": ("target",),
              "media": ("playing", "volume", "muted")}
PERMISSION_OF_KIND = {"light": "allow_lights", "switch": "allow_switches", "cover": "allow_covers",
                      "thermostat": "allow_heating", "media": "allow_media"}
PERMISSION_DEFAULTS = {"allow_lights": True, "allow_switches": True, "allow_media": True, "allow_scenes": True,
                       "allow_covers": False, "allow_heating": False, "allow_home": False, "allow_flows": False}
TARGET_MIN, TARGET_MAX = 5.0, 30.0
MAX_DEVICES_IN_PROMPT = 150
MAX_NAMED_TWINS = 4               # a name shared by more entries is replaced by the plain kind word


@dataclass
class Permissions:
    """What the user allows the assistant, read from the settings for one request."""

    switching: bool                              # write tools at all (mode is not "read"; in flows: allow_flows)
    kinds: frozenset[str]                        # device kinds it may switch
    scenes: bool
    home: bool
    rooms: frozenset[str]                        # room ids it may see; empty = all rooms

    @staticmethod
    def from_settings(settings: Any, in_flow: bool) -> "Permissions":
        """Read the permissions from the plugin's settings. A flow switches only with ``allow_flows``."""
        def allowed(key: str) -> bool:
            return bool(settings.get(key, PERMISSION_DEFAULTS[key]))
        mode = settings.get("mode", "ask")
        switching = mode != "read" and (allowed("allow_flows") if in_flow else True)
        rooms = settings.get("rooms", [])
        return Permissions(switching=switching,
                           kinds=frozenset(kind for kind, key in PERMISSION_OF_KIND.items() if allowed(key)),
                           scenes=allowed("allow_scenes"), home=allowed("allow_home"),
                           rooms=frozenset(str(room) for room in rooms) if isinstance(rooms, list) else frozenset())


@dataclass
class Entry:
    """A device, room or scene under its alias."""

    alias: str
    real_id: str
    real_name: str
    shown_name: str                              # the name the model sees (stand-in or real)
    view: DeviceView | None = None
    room_alias: str | None = None
    scene: SceneView | None = None


@dataclass
class Snapshot:
    """The home as the model sees it during one request."""

    devices: dict[str, Entry] = field(default_factory=dict)
    rooms: dict[str, Entry] = field(default_factory=dict)
    scenes: dict[str, Entry] = field(default_factory=dict)
    obfuscated: bool = False

    # -- translation ------------------------------------------------------------
    def _pairs(self) -> list[Entry]:
        """All entries: devices, rooms, scenes."""
        return [*self.devices.values(), *self.rooms.values(), *self.scenes.values()]

    def _stand_ins(self) -> dict[str, str]:
        """Real name (lower case) -> what the model reads instead. A name only one entry carries becomes its stand-in. A
        name several devices, rooms or scenes share must not point at one of them: it becomes all their stand-ins
        ("Lampe 1 oder Lampe 4") – the room in the same sentence tells the model which one is meant – and for many
        devices of one kind just the kind word ("Lampe")."""
        groups: dict[str, list[tuple[Entry, str]]] = {}
        for entries, word in ((self.devices.values(), ""), (self.rooms.values(), "Raum"), (self.scenes.values(), "Szene")):
            for entry in entries:
                if entry.real_name.strip():
                    kind_word = word or (KIND_WORDS.get(entry.view.kind, "Gerät") if entry.view else "Gerät")
                    groups.setdefault(entry.real_name.strip().lower(), []).append((entry, kind_word))
        out: dict[str, str] = {}
        for name, members in groups.items():
            if len(members) == 1:
                if name not in GENERIC_NAMES:     # "Licht" in a question means light, not the one device called so
                    out[name] = members[0][0].shown_name
            elif len(members) <= MAX_NAMED_TWINS:
                out[name] = " oder ".join(entry.shown_name for entry, _ in members)
            else:
                words = {kind_word for _, kind_word in members}
                out[name] = words.pop() if len(words) == 1 else "Gerät"
        return out

    def to_model(self, text: str) -> str:
        """The user's text as the model may see it: with names obfuscated, real names become stand-ins – in one pass, so
        a stand-in is never replaced again by a shorter name ("Lampe 1" when a device is called "Lampe")."""
        if not self.obfuscated:
            return text
        stand_ins = self._stand_ins()
        if not stand_ins:
            return text
        names = sorted(stand_ins, key=len, reverse=True)       # "Lampe 10" before "Lampe 1"
        pattern = re.compile(r"(?<![\w])(?:" + "|".join(re.escape(name) for name in names) + r")(?![\w])", re.IGNORECASE)

        def swap(match: re.Match) -> str:
            """The stand-in of the name found (case-insensitive, like the pattern)."""
            found = match.group(0)
            return stand_ins.get(found.lower()) or next(stand_ins[name] for name in names
                                                        if re.fullmatch(re.escape(name), found, re.IGNORECASE))
        return pattern.sub(swap, text)

    def from_model(self, text: str) -> str:
        """The model's text as the user should read it: aliases and stand-ins become the real names again."""
        entries = self._pairs()
        for entry in sorted(entries, key=lambda item: -len(item.alias)):
            text = _replace_word(text, entry.alias, entry.real_name)
        if self.obfuscated:
            for entry in sorted(entries, key=lambda item: -len(item.shown_name)):
                text = _replace_word(text, entry.shown_name, entry.real_name)
        return text

    def device_label(self, entry: Entry) -> str:
        """The real name of a device for the user – with its room when another device carries the same name."""
        name = entry.real_name.strip().lower()
        twin = any(other is not entry and other.real_name.strip().lower() == name for other in self.devices.values())
        room = self.rooms.get(entry.room_alias or "")
        return f"{entry.real_name} ({room.real_name})" if twin and room else entry.real_name

    def device(self, alias: Any) -> Entry:
        """Device by alias. Raises ValueError with a text for the model."""
        entry = self.devices.get(str(alias).strip().upper())
        if entry is None:
            raise ValueError(f"Unknown device {str(alias)[:20]!r}. Use an id from the device list.")
        return entry

    def room(self, alias: Any) -> Entry:
        """Room by alias. Raises ValueError with a text for the model."""
        entry = self.rooms.get(str(alias).strip().upper())
        if entry is None:
            raise ValueError(f"Unknown room {str(alias)[:20]!r}. Use an id from the room list.")
        return entry

    def scene(self, alias: Any) -> Entry:
        """Scene by alias. Raises ValueError with a text for the model."""
        entry = self.scenes.get(str(alias).strip().upper())
        if entry is None:
            raise ValueError(f"Unknown scene {str(alias)[:20]!r}. Use an id from the scene list.")
        return entry

    # -- what the model reads ----------------------------------------------------
    def device_line(self, entry: Entry, permissions: Permissions, with_state: bool = True) -> dict[str, Any]:
        """One device for the model: alias, name, kind, room, state and what it may set. Without its state (and whether
        it is online) for the description of the home that stays the same from request to request."""
        view = entry.view
        line: dict[str, Any] = {"id": entry.alias, "name": entry.shown_name, "kind": view.kind, "room": entry.room_alias}
        if with_state:
            line["state"] = state_of(view)
            if not view.online:
                line["offline"] = True
        if view.locked:
            line["locked"] = True
        settable = writable_keys(view, permissions)
        if settable:
            line["can_set"] = list(settable)
        return line

    def overview(self, permissions: Permissions) -> dict[str, Any]:
        """Rooms, devices and scenes for the start of a conversation – without what changes all the time (state, online,
        running scenes: ``state_note``), so that the start of the prompt stays the same and the model server can reuse it."""
        devices = list(self.devices.values())[:MAX_DEVICES_IN_PROMPT]
        out: dict[str, Any] = {"rooms": [{"id": entry.alias, "name": entry.shown_name} for entry in self.rooms.values()],
                               "devices": [self.device_line(entry, permissions, with_state=False) for entry in devices]}
        if len(self.devices) > len(devices):
            out["more_devices"] = len(self.devices) - len(devices)
        if self.scenes:
            out["scenes"] = [{"id": entry.alias, "name": entry.shown_name} for entry in self.scenes.values()]
        return out

    def lines(self, permissions: Permissions) -> str:
        """The overview for a small model: one short line per room, device and scene instead of JSON."""
        out = ["Rooms: " + "; ".join(f"{entry.alias} = {plain(entry.shown_name)}" for entry in self.rooms.values()),
               "Devices, one per line: id | name | kind | room | can_set (| locked)"]
        devices = list(self.devices.values())[:MAX_DEVICES_IN_PROMPT]
        for entry in devices:
            line = self.device_line(entry, permissions, with_state=False)
            out.append(" | ".join((entry.alias, plain(entry.shown_name), entry.view.kind, entry.room_alias or "-",
                                   ",".join(line.get("can_set", [])) or "-") + ((" | locked",) if line.get("locked") else ())))
        if len(self.devices) > len(devices):
            out.append(f"{len(self.devices) - len(devices)} more devices: ask get_devices for a room.")
        return "\n".join(out + self._scene_lines())

    def state_note(self) -> str:
        """What changes all the time, in one line for the user's latest message: the state of every device listed (offline
        ones marked) and the scenes that run."""
        parts = []
        for entry in list(self.devices.values())[:MAX_DEVICES_IN_PROMPT]:
            values = [f"{key}={json.dumps(value, ensure_ascii=False)}" for key, value in state_of(entry.view).items()]
            parts.append(f"{entry.alias} " + (", ".join(values + ([] if entry.view.online else ["offline"])) or "-"))
        running = [entry.alias for entry in self.scenes.values() if entry.scene and entry.scene.active]
        return "State: " + ("; ".join(parts) or "no devices") + (f". Running scenes: {', '.join(running)}" if running else "")

    def outline(self) -> str:
        """Only rooms and scenes – for a context window that does not even hold the lines."""
        counts = {alias: sum(1 for entry in self.devices.values() if entry.room_alias == alias) for alias in self.rooms}
        out = [f"{alias} = {plain(entry.shown_name)} ({counts[alias]} devices)" for alias, entry in self.rooms.items()]
        return "\n".join(["Rooms (the devices are not listed here: call get_devices with the id of a room before you answer or switch):",
                          *out, *self._scene_lines()])

    def _scene_lines(self) -> list[str]:
        """The scenes in one line, or nothing."""
        scenes = [f"{entry.alias} = {plain(entry.shown_name)}" for entry in self.scenes.values()]
        return ["Scenes: " + "; ".join(scenes)] if scenes else []


def state_of(view: DeviceView) -> dict[str, Any]:
    """The values of a device the model reads."""
    return {key: view.state[key] for key in READ_KEYS if key in view.state}


def plain(name: str) -> str:
    """A name in one line, without the separator of ``Snapshot.lines``."""
    return " ".join(name.replace("|", "/").split())


def _replace_word(text: str, old: str, new: str) -> str:
    """Replace ``old`` as a whole word (not inside "Lampe 10" when looking for "Lampe 1")."""
    pattern = re.compile(r"(?<![\w])" + re.escape(old) + r"(?![\w])")
    return pattern.sub(lambda match: new, text)


def writable_keys(view: DeviceView, permissions: Permissions) -> tuple[str, ...]:
    """State keys the model may set on this device: allowed for its kind, a capability it really has (labelled
    capabilities never), and only for a switchable, unlocked device."""
    if not permissions.switching or view.kind not in permissions.kinds or not view.controllable or view.locked:
        return ()
    declared = {cap.key for cap in view.capabilities if cap.writable and not cap.label}
    have = declared if view.capabilities else set(view.state)
    return tuple(key for key in WRITE_KEYS.get(view.kind, ()) if key in have)


def obfuscate_for(settings: Any, provider: str) -> bool:
    """Obfuscate names? "auto" = yes for every cloud provider, no for the local model."""
    choice = settings.get("obfuscate", "auto")
    if choice in ("on", "off"):
        return choice == "on"
    return provider != "local"


def build(views: list[DeviceView], scenes: list[SceneView], permissions: Permissions, obfuscated: bool) -> Snapshot:
    """Put the snapshot together: only visible kinds, only approved rooms, aliases in a stable order."""
    snap = Snapshot(obfuscated=obfuscated)
    restricted = bool(permissions.rooms)
    visible = [view for view in views if view.kind in KIND_WORDS and (not restricted or view.room_id in permissions.rooms)]
    room_names: dict[str, str] = {}
    for view in visible:
        if view.room_id:
            room_names.setdefault(str(view.room_id), str(view.room or "Raum"))
    for number, (room_id, name) in enumerate(sorted(room_names.items(), key=lambda item: item[1].lower()), start=1):
        alias = f"R{number}"
        snap.rooms[alias] = Entry(alias=alias, real_id=room_id, real_name=name, shown_name=f"Raum {number}" if obfuscated else name)
    alias_of_room = {entry.real_id: alias for alias, entry in snap.rooms.items()}
    counters: dict[str, int] = {}
    ordered = sorted(visible, key=lambda view: (alias_sort(alias_of_room.get(str(view.room_id or ""), "")), view.name.lower()))
    for number, view in enumerate(ordered, start=1):
        counters[view.kind] = counters.get(view.kind, 0) + 1
        alias = f"G{number}"
        shown = f"{KIND_WORDS[view.kind]} {counters[view.kind]}" if obfuscated else view.name
        snap.devices[alias] = Entry(alias=alias, real_id=view.id, real_name=view.name, shown_name=shown, view=view,
                                    room_alias=alias_of_room.get(str(view.room_id or "")))
    if permissions.scenes:
        usable = [scene for scene in scenes if not restricted or (scene.rooms and set(scene.rooms) <= permissions.rooms)]
        for number, scene in enumerate(sorted(usable, key=lambda item: item.name.lower()), start=1):
            alias = f"S{number}"
            snap.scenes[alias] = Entry(alias=alias, real_id=scene.id, real_name=scene.name,
                                       shown_name=f"Szene {number}" if obfuscated else scene.name, scene=scene)
    return snap


def alias_sort(alias: str) -> tuple[int, int]:
    """Sort key of a room alias: rooms in their order, devices without a room last."""
    return (0, int(alias[1:])) if alias[1:].isdigit() else (1, 0)


# ---------------------------------------------------------------- Tools
def tool_specs(permissions: Permissions, snap: Snapshot) -> list[dict[str, Any]]:
    """The tools the model gets for this request, in a neutral form (name, description, JSON schema). Write tools
    only exist when switching is allowed – the model cannot even ask for what it may not do."""
    specs: list[dict[str, Any]] = [
        {"name": "get_devices", "description": "Read the current state of the devices, optionally of one room.",
         "schema": {"type": "object", "properties": {"room": {"type": "string", "description": "Room id such as R1; empty = all rooms"}}}},
        {"name": "get_weather", "description": "Read the weather at home: current values, the next hours, official warnings, "
                                               "today's sunrise and sunset and whether it is dark now.",
         "schema": {"type": "object", "properties": {}}},
    ]
    if permissions.home:
        specs.append({"name": "get_home_state", "description": "Read whether the household is set to at home or away.",
                      "schema": {"type": "object", "properties": {}}})
    if not permissions.switching:
        return specs
    if permissions.kinds:
        specs.append({"name": "set_device", "description": "Set values of one device. Only keys listed in its can_set are allowed: "
                      "on (true/false), brightness (1–100 %), position (0 = open … 100 = closed), target (°C, 5–30), "
                      "playing (true/false), volume (0–100 %), muted (true/false).",
                      "schema": {"type": "object", "required": ["device"], "properties": {
                          "device": {"type": "string", "description": "Device id such as G3"},
                          "on": {"type": "boolean"}, "brightness": {"type": "number", "minimum": 1, "maximum": 100},
                          "position": {"type": "number", "minimum": 0, "maximum": 100},
                          "target": {"type": "number", "minimum": TARGET_MIN, "maximum": TARGET_MAX},
                          "playing": {"type": "boolean"}, "volume": {"type": "number", "minimum": 0, "maximum": 100},
                          "muted": {"type": "boolean"}}}})
    if "light" in permissions.kinds:
        specs.append({"name": "set_room_lights", "description": "Switch all lamps of one room (or of every room the assistant may "
                      "see, with room \"all\") on or off, optionally dimmed.",
                      "schema": {"type": "object", "required": ["room", "on"], "properties": {
                          "room": {"type": "string", "description": "Room id such as R2, or \"all\""},
                          "on": {"type": "boolean"}, "brightness": {"type": "number", "minimum": 1, "maximum": 100}}}})
    if permissions.scenes and snap.scenes:
        specs.append({"name": "set_scene", "description": "Start a lighting scene in its rooms, or end it and restore the light from before.",
                      "schema": {"type": "object", "required": ["scene", "active"], "properties": {
                          "scene": {"type": "string", "description": "Scene id such as S1"}, "active": {"type": "boolean"}}}})
    if permissions.home:
        specs.append({"name": "set_home_state", "description": "Set the household to at home (PRESENT) or away (AWAY); the heating "
                      "plan for that state becomes active.",
                      "schema": {"type": "object", "required": ["state"], "properties": {
                          "state": {"type": "string", "enum": ["PRESENT", "AWAY"]}}}})
    return specs


WRITE_TOOLS = ("set_device", "set_room_lights", "set_scene", "set_home_state")


@dataclass
class Action:
    """A change the model asked for, checked and translated to the real ids – ready to run or to confirm."""

    tool: str
    target: str                                  # real id of device, room or scene ("" for the whole home)
    values: dict[str, Any]
    text: str                                    # German sentence for the user, with real names


def number(value: Any, low: float, high: float, what: str) -> float:
    """A number from the model within limits. Raises ValueError with a text for the model."""
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value != value:
        raise ValueError(f"{what} must be a number.")
    if not low <= float(value) <= high:
        raise ValueError(f"{what} must be between {low:g} and {high:g}.")
    return float(value)


def plan_action(name: str, args: Mapping[str, Any], snap: Snapshot, permissions: Permissions) -> Action:
    """Check a write call of the model against the snapshot and the permissions and translate it. Raises ValueError
    with a text the model gets back (it may then correct itself)."""
    if not permissions.switching or name not in WRITE_TOOLS:
        raise ValueError("Switching is not allowed.")
    if name == "set_device":
        entry = snap.device(args.get("device"))
        view = entry.view
        allowed = writable_keys(view, permissions)
        if view.locked:
            raise ValueError("The device is locked by the user.")
        values: dict[str, Any] = {}
        for key in WRITE_KEYS.get(view.kind, ()) + ("on", "brightness", "position", "target", "playing", "volume", "muted"):
            if key not in args or key in values:
                continue
            if key not in allowed:
                raise ValueError(f"{key} cannot be set on this device.")
            if key in ("on", "playing", "muted"):
                if not isinstance(args[key], bool):
                    raise ValueError(f"{key} must be true or false.")
                values[key] = args[key]
            elif key == "target":
                values[key] = round(number(args[key], TARGET_MIN, TARGET_MAX, "target") * 2) / 2
            else:
                values[key] = round(number(args[key], 1 if key == "brightness" else 0, 100, key))
        if not values:
            raise ValueError("Nothing to set: give at least one key from can_set.")
        return Action(name, view.id, values, f"{snap.device_label(entry)}: {describe(values)}")
    if name == "set_room_lights":
        if not isinstance(args.get("on"), bool):
            raise ValueError("on must be true or false.")
        brightness = None if args.get("brightness") is None else round(number(args["brightness"], 1, 100, "brightness"))
        values = {"on": args["on"], "brightness": brightness}
        if str(args.get("room") or "").strip().lower() == "all":
            return Action(name, "", values, f"Licht überall: {describe(values)}")
        entry = snap.room(args.get("room"))
        return Action(name, entry.real_id, values, f"Licht {entry.real_name}: {describe(values)}")
    if name == "set_scene":
        entry = snap.scene(args.get("scene"))
        if not isinstance(args.get("active"), bool):
            raise ValueError("active must be true or false.")
        return Action(name, entry.real_id, {"active": args["active"]},
                      f"Szene {entry.real_name} {'starten' if args['active'] else 'beenden'}")
    state = str(args.get("state") or "").upper()
    if state not in ("PRESENT", "AWAY"):
        raise ValueError("state must be PRESENT or AWAY.")
    return Action(name, "", {"state": state}, "Zuhause" if state == "PRESENT" else "Abwesend")


def describe(values: Mapping[str, Any]) -> str:
    """Values of an action in plain German: "an, 40 %", "Soll 21 °C"."""
    parts = []
    if "on" in values:
        parts.append("an" if values["on"] else "aus")
    if values.get("brightness") is not None:
        parts.append(f"{values['brightness']:g} %")
    if "position" in values:
        parts.append("auf" if values["position"] == 0 else "zu" if values["position"] == 100 else f"Position {values['position']:g} %")
    if "target" in values:
        parts.append(f"Soll {values['target']:g} °C")
    if "playing" in values:
        parts.append("abspielen" if values["playing"] else "anhalten")
    if "volume" in values:
        parts.append(f"Lautstärke {values['volume']:g} %")
    if "muted" in values:
        parts.append("stumm" if values["muted"] else "Ton an")
    return ", ".join(parts)
