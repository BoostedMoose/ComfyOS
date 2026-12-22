"""KI-Assistent: a language model answers questions about the home and switches – only through ComfyOS.

The plugin has no devices of its own. It reads the home with the permissions of its manifest
(``devices``, ``rooms``, ``scenes``, ``home``, ``weather``) and hands the model a small set of tools
(``house.tool_specs``). Every switching request is checked against the settings, translated back to
the real ids and sent through ``context.command`` & co. – so the device lock and the event log apply
as everywhere, and the log names the assistant as the one who switched.

Privacy:
  * Only the chosen provider is asked, and only when the user asks or a flow asks (no background traffic).
  * The model never sees ids, addresses, the place or exact coordinates (weather: whole degrees),
    presence devices or labelled capabilities; names can be replaced by stand-ins (``house.Snapshot``).
  * Conversations are not stored – neither on disk nor in the log. Waiting confirmations live in memory
    for a few minutes.
  * The API key of a provider only ever goes to that provider's host (one secret per provider). The key of the local
    model belongs to the host it was entered for; with another host it counts as not entered.
"""
from __future__ import annotations

import asyncio
import json
import secrets
import time
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from plugin_api import DeviceLocked, DeviceView, FlowAction, Plugin, PluginContext, PluginError

from . import house, local, providers

MAX_ROUNDS = 6                    # model rounds per request (each tool result is one more round)
MAX_ACTIONS = 10                  # switching requests per request
MAX_QUESTION = 2000               # characters of a question
MAX_HISTORY = 12                  # earlier messages a request may carry
RATE_WINDOW = 600.0               # s
RATE_LIMIT = 30                   # requests per window (chat and flows together) – protects the user's budget
PENDING_TTL = 300.0               # s a confirmation waits
FLOW_DEADLINE = 80.0              # s for a whole flow request – the core cancels a flow action after 90 s
MAX_TOOL_RESULT = 20000           # characters of one tool result
WEATHER_HOURS = 6
LARGE_HOME = 6000                 # characters of the home as JSON from which a local model gets the short lines instead
TEST_DEADLINE = 280.0             # s for both questions of the test of a local model
TEST_TOKENS = 1024                # answer limit of the test – reasoning counts against it
SLOW_ANSWER = 20.0                # s from which the test explains that the first answer takes longer
READ_STEPS = {"get_devices": "Liest die Geräte", "get_weather": "Liest das Wetter", "get_home_state": "Liest Zuhause/Abwesend"}
MAX_STEPS = 24                    # steps of one request the panel shows
MAX_SHOWN = 8000                  # characters of the answer and of the reasoning kept while they are written
SHOWN_THOUGHTS = 600              # characters of the reasoning the panel shows (the latest)
MAX_WATCHED = 8                   # requests whose progress is kept at the same time
TEST_TOOL = {"name": "report_ready", "description": "Harmless test: report that you can use tools. Changes nothing.",
             "schema": {"type": "object", "required": ["word"], "properties": {"word": {"type": "string", "description": "The word: ready"}}}}

SYSTEM_PROMPT = """You are the assistant of ComfyOS, a smart home hub. You help the people living here with their home.
Always answer in German, address the user with "du", keep it short (one to three sentences unless asked for more).

Rules:
- You only know the home through the data below and your tools. Never invent devices, rooms or values.
- Refer to devices, rooms and scenes by their name, never by their id.
- Only switch when the user clearly asks for it, or when a flow instruction asks for it. Never switch on your own initiative.
- Use set_room_lights for a whole room, set_device for single devices. Use get_weather for weather, sun times and darkness.
- If a tool says something is not possible (locked, not allowed, unknown), tell the user plainly. Do not try another way.
- {mode_rule}
- Do not ask for or guess the address or location of the home; you only know the weather.
- The time and the current state of the devices stand at the start of the user's latest message; get_devices reads them again.

Home (ids are only valid in this conversation):
{home}"""
MODE_RULES = {"ask": "Switching requests are only proposed; the user confirms them afterwards in the app. Say briefly what "
                     "will happen once confirmed, e.g. \"Ich schalte die Lampe ein, sobald du bestätigst.\"",
              "direct": "Switching requests are carried out at once. Say briefly what you did.",
              "read": "You cannot switch anything. If asked to, say that switching is turned off in the settings.",
              "flow": "You were started by an automation (flow), nobody reads along live. Do what the instruction says, then "
                      "answer with one short sentence for the event log."}
WEEKDAYS = ("Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag")


@dataclass
class Pending:
    """Switching requests that wait for the user's confirmation."""

    actions: list[house.Action]
    snap: house.Snapshot
    created: float = field(default_factory=time.monotonic)


@dataclass
class Answer:
    """Result of one request: the text, what was done, what waits for confirmation."""

    text: str
    done: list[str] = field(default_factory=list)
    failed: list[str] = field(default_factory=list)
    pending_id: str | None = None
    pending: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)

    def public(self) -> dict[str, Any]:
        """The answer for the panel."""
        return {"answer": self.text, "done": self.done, "failed": self.failed, "notes": self.notes,
                "pending": {"id": self.pending_id, "actions": self.pending} if self.pending_id else None}


@dataclass
class Progress:
    """What the panel shows while a request runs (since 0.47): the steps so far, the answer while it is written and the
    reasoning, if the model shows it. Lives in memory only as long as its request."""

    steps: list[str] = field(default_factory=list)
    text: str = ""
    thoughts: str = ""
    snap: house.Snapshot | None = None           # translates aliases back to the real names
    created: float = field(default_factory=time.monotonic)

    def step(self, text: str) -> None:
        """Note a step (at most MAX_STEPS are kept)."""
        if len(self.steps) < MAX_STEPS:
            self.steps.append(text)

    def hear(self, kind: str, piece: str) -> None:
        """A piece of the answer or of the reasoning, as the model writes it."""
        if kind == "thoughts":
            self.thoughts = (self.thoughts + piece)[-MAX_SHOWN:]
        elif len(self.text) < MAX_SHOWN:
            self.text += piece

    def next_round(self) -> None:
        """What the model writes after a tool is a new paragraph."""
        if self.text.strip():
            self.text = self.text.rstrip() + "\n\n"

    def public(self) -> dict[str, Any]:
        """The progress for the panel: real names, the reasoning in tags moved out of the text, a tool call the model
        writes as text never shown."""
        text, inline = local.split_thoughts(self.text)
        if text.lstrip().startswith("{") or "<tool_call>" in text:
            text = ""
        thoughts = " ".join(" ".join(part.split()) for part in (self.thoughts, inline) if part.strip())
        if self.snap is not None:
            text, thoughts = self.snap.from_model(text), self.snap.from_model(thoughts)
        return {"steps": list(self.steps), "text": text[:providers.MAX_ANSWER], "thoughts": thoughts[-SHOWN_THOUGHTS:]}


class ComputerOff(PluginError):
    """The computer of the local model is off; ``can_wake`` says whether ComfyOS may wake it now."""

    def __init__(self, text: str, can_wake: bool) -> None:
        """``text`` is for the user and names the computer."""
        super().__init__(text)
        self.can_wake = can_wake


class AssistantPlugin(Plugin):
    """The assistant: settings, limits and the loop between model and home."""

    def __init__(self, context: PluginContext) -> None:
        """No connection is opened here; the model is only asked on request."""
        super().__init__(context)
        self.pending: dict[str, Pending] = {}
        self.recent: list[float] = []             # times of the recent requests (rate limit)
        self.searches: list[float] = []           # times of the recent searches for local models (same limit, counted apart)
        self.last_ok: bool | None = None          # outcome of the last request (None = none yet)
        self.last_problem = ""
        self.lock = asyncio.Lock()                # one request at a time – also keeps the rate count honest
        self.search_lock = asyncio.Lock()
        self.watched: dict[str, Progress] = {}    # progress of running requests by the key the panel chose

    async def start(self) -> None:
        """A key of the local model stored before 0.45 belongs to the address it was used with."""
        url = str(self.context.settings.get("local_url", "") or "")
        if url and self.context.secrets.get("local_key") and not self.context.secrets.get("local_key_host"):
            try:
                self.context.secrets.set("local_key_host", local.host_of(url))
            except PluginError:
                pass                              # an unusable address: the key stays unused until the model is set up anew

    # -- settings ---------------------------------------------------------------
    @property
    def provider(self) -> str:
        """The chosen provider."""
        value = self.context.settings.get("provider", "anthropic")
        return value if value in providers.PROVIDER_NAMES else "anthropic"

    def model(self) -> str:
        """Model name: the setting, otherwise the provider's default. Raises PluginError for a local model without one."""
        name = self.local_model() if self.provider == "local" else clean_name(self.context.settings.get("model"), 80)
        name = name or providers.DEFAULT_MODELS[self.provider]
        if not name:
            raise PluginError("Für das lokale Modell fehlt der Modellname (unter System → Plugins → KI-Assistent).")
        return name

    def local_model(self) -> str:
        """Name of the local model. Before 0.45 it was in the field shared by all providers."""
        return clean_name(self.context.settings.get("local_model") or self.context.settings.get("model"), local.MAX_MODEL_NAME)

    def key(self) -> str:
        """API key of the chosen provider (empty for a local model without key)."""
        if self.provider == "local":
            return self.local_key(str(self.context.settings.get("local_url", "") or ""))
        return str(self.context.secrets.get(providers.SECRET_OF[self.provider], "") or "")

    def local_key(self, address: str) -> str:
        """The stored key of the local model – only for the host it was entered for, otherwise empty."""
        stored = str(self.context.secrets.get("local_key", "") or "")
        return stored if stored and self.context.secrets.get("local_key_host") == local.host_of(address) else ""

    def local_base(self) -> str:
        """Base of the local model's API. It only ever lives in the home network. Raises PluginError."""
        address = str(self.context.settings.get("local_url", "") or "")
        self.check_home(address)
        return address if self.context.settings.get("local_exact") else local.api_base(address)

    def check_home(self, address: str) -> None:
        """Raises PluginError unless the address of a local model is usable and in the home network."""
        if not self.context.is_local_host(local.parse_address(address)[1]):
            raise PluginError("Das lokale Modell muss im Heimnetz stehen – diese Adresse liegt außerhalb.")

    def configured(self) -> bool:
        """Is the chosen provider set up: a key for a cloud provider, address and model for the local one?"""
        if self.provider == "local":
            return bool(str(self.context.settings.get("local_url", "") or "").strip() and self.local_model())
        return bool(self.key())

    # -- the local model ----------------------------------------------------------
    async def computers(self) -> list[DeviceView]:
        """Computers ComfyOS can wake, from any plugin."""
        return [view for view in await self.context.all_devices() if view.kind == "computer" and view.controllable]

    async def local_setup(self) -> dict[str, Any]:
        """What is set up for the local model, for the tile (never the key)."""
        address = str(self.context.settings.get("local_url", "") or "")
        try:
            has_key = bool(address and self.local_key(address))
        except PluginError:
            has_key = False                       # an unusable address from before 0.45
        return {"address": address, "model": self.local_model() if address else "", "has_key": has_key, "active": self.provider == "local",
                "computer": str(self.context.settings.get("local_computer", "") or ""),
                "computers": [{"id": view.id, "name": view.name} for view in await self.computers()]}

    async def find_models(self, address: str, key: str) -> list[dict[str, Any]]:
        """Look for model servers on the entered host – on request only. Raises PluginError with cause and remedy."""
        self.check_home(address)
        if self.search_lock.locked():
            raise PluginError("Es läuft schon eine Suche.")
        async with self.search_lock:
            count(self.searches)
            async with self.context.http("local", timeout=local.SEARCH_TIMEOUT) as client:
                servers = await local.find_servers(client, address, key or self.local_key(address))
        return [server.public() for server in servers]

    async def save_local(self, address: str, exact: bool, model: str, key: str, computer: str) -> None:
        """Store the local model and choose it as provider. ``exact``: the address is a base ``find_models`` returned. A key
        of another host is forgotten. Raises PluginError."""
        self.check_home(address)
        scheme, _, port, _ = local.parse_address(address)
        if not exact and not port and scheme == "http":
            raise PluginError("Bitte auf „Modelle suchen“ tippen oder die Adresse mit Port eintragen, etwa 192.168.178.20:11434.")
        model = clean_name(model, local.MAX_MODEL_NAME)
        if not model:
            raise PluginError("Bitte ein Modell wählen.")
        if computer and computer not in {view.id for view in await self.computers()}:
            raise PluginError("Diesen Computer gibt es nicht mehr.")
        if key:
            self.context.secrets.set("local_key", key)
            self.context.secrets.set("local_key_host", local.host_of(address))
        elif not self.local_key(address):
            self.context.secrets.delete("local_key")
            self.context.secrets.delete("local_key_host")
        for name, value in (("local_url", address if exact else local.api_base(address)), ("local_exact", True), ("local_model", model),
                            ("local_computer", computer), ("provider", "local")):
            self.context.settings.set(name, value)
        self.last_ok, self.last_problem = None, ""

    async def _local_computer(self) -> DeviceView | None:
        """The computer the local model runs on, if the user named one."""
        chosen = self.context.settings.get("local_computer")
        return next((view for view in await self.computers() if view.id == chosen), None) if chosen else None

    async def _explain_silence(self, problem: local.ModelProblem) -> PluginError:
        """A computer that does not answer: say so if ComfyOS knows that it is off."""
        view = await self._local_computer() if problem.kind == "unreachable" else None
        if view is None or view.state.get("on") is True:
            return problem
        if view.state.get("wake") == "starting":
            return ComputerOff(f"„{view.name}“ startet gerade. Frag in ein, zwei Minuten noch einmal.", False)
        text = "ist aus" if view.state.get("on") is False else "antwortet nicht und ist vermutlich aus"
        return ComputerOff(f"„{view.name}“ {text}. Darauf läuft dein Modell.", not view.locked)

    async def wake(self) -> str:
        """Wake the computer of the local model – the user tapped the button. Raises PluginError."""
        view = await self._local_computer()
        if view is None:
            raise PluginError("Es ist kein Computer für das lokale Modell gewählt.")
        try:
            await self.context.command(view.id, {"on": True})
        except DeviceLocked:
            raise PluginError(f"„{view.name}“ ist gesperrt.") from None
        return f"„{view.name}“ wird aufgeweckt. Frag in ein, zwei Minuten noch einmal."

    def status(self) -> dict[str, Any]:
        """Connection pill and privacy page: configured, whether the last request worked, which target is in use."""
        provider, configured = self.provider, self.configured()
        mode = {"ask": "erst fragen", "direct": "schaltet direkt", "read": "schaltet nie"}.get(self.context.settings.get("mode", "ask"), "erst fragen")
        egress = {}
        for key in ("anthropic", "openai", "mistral"):
            egress[key] = (["on", "eingeschaltet – nur wenn du oder ein Flow fragt"] if key == provider and configured
                           else ["off", "nicht gewählt" if key != provider else "kein Schlüssel eingetragen"])
        message = (f"{providers.PROVIDER_NAMES[provider]} · {mode}" if configured
                   else f"{providers.PROVIDER_NAMES[provider]}: noch nicht eingerichtet")
        if self.last_ok is False and self.last_problem:
            message = self.last_problem
        return {"configured": configured, "connected": self.last_ok is not False, "live": False, "message": message,
                "name": "KI-Assistent", "egress": egress}

    def routes(self) -> Any:
        """Endpoints of the tile and the panel."""
        from .routes import build_router
        return build_router(self)

    # -- flows ------------------------------------------------------------------
    def flow_actions(self) -> list[FlowAction]:
        """One action: ask the assistant."""
        if not self.configured():
            return []
        return [FlowAction(id="ask", label="KI fragen",
                           hint="Der Text geht an den KI-Assistenten, die Antwort kann in eine Variable. Schalten nur, "
                                "wenn es unter System → Plugins → KI-Assistent für Flows erlaubt ist.")]

    async def run_flow_action(self, action_id: str, text: str) -> str:
        """Ask the assistant for a flow: switching happens at once (if allowed for flows), the answer comes back."""
        if action_id != "ask":
            raise PluginError("Unbekannte Aktion.")
        answer = await self.ask(text, [], in_flow=True)
        summary = answer.text
        if answer.failed:
            summary += " (nicht möglich: " + "; ".join(answer.failed) + ")"
        return summary.strip()

    # -- one request --------------------------------------------------------------
    def _count_request(self) -> None:
        """Rate limit across chat and flows. Raises PluginError when it is reached."""
        count(self.recent)

    def _drop_old_pending(self) -> None:
        """Forget confirmations nobody gave in time."""
        now = time.monotonic()
        for pending_id in [key for key, item in self.pending.items() if now - item.created > PENDING_TTL]:
            del self.pending[pending_id]

    async def snapshot(self, permissions: house.Permissions) -> house.Snapshot:
        """Read the home for one request."""
        views = await self.context.all_devices()
        scenes = await self.context.scenes() if permissions.scenes else []
        return house.build(views, scenes, permissions, house.obfuscate_for(self.context.settings, self.provider))

    def system_prompts(self, snap: house.Snapshot, permissions: house.Permissions, in_flow: bool) -> list[str]:
        """The system prompt, for a local model followed by shorter ones for a small context window. A large home goes to a
        local model as short lines from the start."""
        homes = [json.dumps(snap.overview(permissions), ensure_ascii=False)]
        if self.provider == "local":
            homes += [snap.lines(permissions), snap.outline()]
            if len(homes[0]) > LARGE_HOME:
                del homes[0]
        return [self.system_prompt(home, permissions, in_flow) for home in homes]

    def system_prompt(self, home: str, permissions: house.Permissions, in_flow: bool) -> str:
        """Instructions and the home – what stays the same from request to request, so that the model server can reuse
        it (since 0.47: the time and the state are in the question, ``situation``)."""
        mode = "flow" if in_flow else self.context.settings.get("mode", "ask")
        if not permissions.switching:
            mode = "read" if not in_flow else "flow"
        return SYSTEM_PROMPT.format(mode_rule=MODE_RULES.get(mode, MODE_RULES["ask"]), home=home)

    @staticmethod
    def situation(snap: house.Snapshot) -> str:
        """What changes all the time, put in front of the question: the time and the state of the devices."""
        now = datetime.now()
        return f"(Now: {WEEKDAYS[now.weekday()]}, {now.strftime('%d.%m.%Y %H:%M')})\n({snap.state_note()})\n\n"

    async def ask(self, question: str, history: list[tuple[str, str]], in_flow: bool = False, watch: str = "") -> Answer:
        """Run one request from question to answer. ``watch``: the key under which the panel follows its progress
        (``progress_of``). Raises PluginError with a text for the user."""
        question = str(question or "").strip()[:MAX_QUESTION]
        if not question:
            raise PluginError("Bitte eine Frage eingeben.")
        if not self.configured():
            raise PluginError("Der KI-Assistent ist noch nicht eingerichtet (System → Plugins → KI-Assistent).")
        model = self.model()
        base = self.local_base() if self.provider == "local" else ""
        progress = self._watch(watch) if watch and not in_flow else None
        try:
            return await self._ask(question, history, in_flow, model, base, progress)
        finally:
            if progress is not None:
                self.watched.pop(watch, None)

    async def _ask(self, question: str, history: list[tuple[str, str]], in_flow: bool, model: str, base: str,
                   progress: Progress | None) -> Answer:
        """``ask`` once the request is checked."""
        # A flow must be done before the core gives up on it (90 s) – waiting for the panel's request counts too.
        deadline = time.monotonic() + FLOW_DEADLINE if in_flow else None
        if progress is not None and self.lock.locked():
            progress.step("Wartet auf eine andere Frage")
        try:
            await asyncio.wait_for(self.lock.acquire(), FLOW_DEADLINE if in_flow else None)
        except asyncio.TimeoutError:
            raise PluginError("Der KI-Assistent ist gerade mit einer anderen Frage beschäftigt.") from None
        try:
            self._count_request()
            self._drop_old_pending()
            permissions = house.Permissions.from_settings(self.context.settings, in_flow)
            direct = in_flow or self.context.settings.get("mode", "ask") == "direct"
            snap = await self.snapshot(permissions)
            # the time and the state go with the question: the system prompt stays the same and the server can reuse it
            talk = [(role, snap.to_model(text)) for role, text in history[-MAX_HISTORY:]] + \
                   [("user", self.situation(snap) + snap.to_model(question))]
            timeout = local.LOCAL_TIMEOUT if base else providers.CLOUD_TIMEOUT
            if progress is not None:
                progress.snap = snap
            try:
                async with self.context.http(self.provider, timeout=timeout) as client:
                    prompts, tools = self.system_prompts(snap, permissions, in_flow), house.tool_specs(permissions, snap)
                    if base:
                        chat = local.LocalChat(client, model, self.key(), prompts[0], talk, tools, base, prompts[1:])
                    else:
                        chat = providers.open_chat(self.provider, client, model, self.key(), prompts[0], talk, tools)
                    chat.deadline = deadline
                    if progress is not None:
                        chat.listen = progress.hear
                    answer = await self._loop(chat, snap, permissions, direct, progress)
            except PluginError as error:
                if isinstance(error, local.ModelProblem):
                    error = await self._explain_silence(error)
                self.last_ok, self.last_problem = False, str(error)[:300]
                raise error from None
            self.last_ok, self.last_problem = True, ""
            return answer
        finally:
            self.lock.release()

    def _watch(self, key: str) -> Progress:
        """Start the progress of a request under the key the panel chose; the oldest give way when too many run."""
        while len(self.watched) >= MAX_WATCHED:
            del self.watched[min(self.watched, key=lambda name: self.watched[name].created)]
        progress = self.watched[key] = Progress()
        return progress

    def progress_of(self, key: str) -> dict[str, Any]:
        """The progress of a running request for the panel; ``running`` False once it is over (or never was)."""
        progress = self.watched.get(key)
        return {"running": True, **progress.public()} if progress else {"running": False, "steps": [], "text": "", "thoughts": ""}

    def model_name(self) -> str:
        """The model as the panel names it: the provider, or the name of the local model (its last part, short)."""
        if self.provider != "local":
            return providers.PROVIDER_NAMES[self.provider]
        name = self.local_model().replace("\\", "/").rsplit("/", 1)[-1].removesuffix(".gguf")[:40] or "Modell"
        return name[:1].upper() + name[1:]

    async def _loop(self, chat: providers.Chat, snap: house.Snapshot, permissions: house.Permissions, direct: bool,
                    progress: Progress | None = None) -> Answer:
        """The rounds between model and tools; ``progress`` hears the steps."""
        answer = Answer(text="")
        planned: list[house.Action] = []
        name = self.model_name()
        for number in range(MAX_ROUNDS):
            if progress is not None:
                progress.next_round()
                progress.step(f"Frage an {name} gesendet" if not number else f"Ergebnis an {name} zurückgegeben")
            try:
                reply = await chat.ask()
            except PluginError as error:
                if not answer.done:
                    raise
                # what was switched in earlier rounds stays switched – say so instead of losing it with the error
                raise PluginError(f"{error} Schon erledigt: {'; '.join(answer.done)}.") from None
            if reply.stop == "refusal":
                answer.text = "Das möchte das Modell nicht beantworten."
                break
            if reply.stop != "tools" or not reply.calls:
                answer.text = reply.text.strip() or "(keine Antwort)"
                if reply.stop == "length":
                    answer.notes.append("Die Antwort wurde gekürzt.")
                break
            results = [await self._run_tool(call, snap, permissions, direct, planned, answer, progress) for call in reply.calls]
            chat.add_results(reply, results)
        else:
            answer.text = "Ich bin nicht zu einem Ergebnis gekommen – bitte die Frage einfacher stellen."
        # real names are often longer than stand-ins; the panel sends the answer back as history (at most 4000 characters)
        answer.text = snap.from_model(answer.text)[:providers.MAX_ANSWER]
        answer.notes.extend(chat.notes)
        if planned:
            pending_id = secrets.token_urlsafe(12)
            self.pending[pending_id] = Pending(planned, snap)
            answer.pending_id, answer.pending = pending_id, [action.text for action in planned]
        return answer

    async def _run_tool(self, call: providers.ToolCall, snap: house.Snapshot, permissions: house.Permissions, direct: bool,
                        planned: list[house.Action], answer: Answer, progress: Progress | None = None) -> providers.ToolResult:
        """Run one tool call. Every problem becomes an error result the model can read – never an exception."""
        def result(content: Any, is_error: bool = False) -> providers.ToolResult:
            text = content if isinstance(content, str) else json.dumps(content, ensure_ascii=False)
            return providers.ToolResult(call.call_id, call.name, text[:MAX_TOOL_RESULT], is_error)

        def step(text: str) -> None:
            """Tell the panel what happens now."""
            if progress is not None and text:
                progress.step(text)

        step(READ_STEPS.get(call.name, ""))
        try:
            if call.arguments.get("_unreadable"):
                raise ValueError("The arguments were not valid JSON.")
            if call.name == "get_devices":
                room = str(call.arguments.get("room") or "").strip()
                room_alias = snap.room(room).alias if room else None
                fresh = await self.snapshot(permissions)
                lines, size, more = [], 0, 0
                for alias, entry in snap.devices.items():
                    if room_alias and entry.room_alias != room_alias:
                        continue
                    newer = next((item for item in fresh.devices.values() if item.real_id == entry.real_id), entry)
                    entry.view = newer.view            # keep the alias, take the new state
                    line = snap.device_line(entry, permissions)
                    size += len(json.dumps(line, ensure_ascii=False)) + 2
                    if more or len(lines) >= house.MAX_DEVICES_IN_PROMPT or size > MAX_TOOL_RESULT - 500:
                        more += 1                      # whole lines only – never JSON cut in the middle
                        continue
                    lines.append(line)
                if more:
                    return result({"devices": lines, "more_devices": more, "note": "Not all devices fit. Ask for one room at a time."})
                return result({"devices": lines})
            if call.name == "get_weather":
                return result(await self._weather())
            if call.name == "get_home_state":
                if not permissions.home:
                    raise ValueError("Not allowed.")
                return result({"state": await self.context.home_state()})
            if call.name not in house.WRITE_TOOLS:
                raise ValueError(f"Unknown tool {call.name[:40]!r}.")
            if len(planned) + len(answer.done) + len(answer.failed) >= MAX_ACTIONS:
                raise ValueError(f"At most {MAX_ACTIONS} changes per request.")
            action = house.plan_action(call.name, call.arguments, snap, permissions)
            if not direct:
                planned.append(action)
                step(f"Schlägt vor: {action.text}")
                return result({"status": "proposed", "note": "Waits for the user's confirmation."})
            step(f"Schaltet: {action.text}")
            problem = await self.execute(action, snap)
            if problem:
                step(f"Nicht geklappt: {action.text} – {problem}")
                answer.failed.append(f"{action.text} – {problem}")
                return result({"status": "failed", "reason": snap.to_model(problem)}, is_error=True)
            answer.done.append(action.text)
            return result({"status": "done"})
        except ValueError as error:
            return result({"error": str(error)}, is_error=True)
        except PluginError as error:
            return result({"error": snap.to_model(str(error))[:300]}, is_error=True)

    async def _weather(self) -> dict[str, Any]:
        """Weather for the model: without place or address, coordinates in whole degrees."""
        try:
            view = await self.context.weather()
        except PluginError:
            return {"available": False}
        out: dict[str, Any] = {"available": view.available, "sunrise": view.sunrise, "sunset": view.sunset, "dark_now": view.dark}
        if view.latitude is not None and view.longitude is not None:
            out["approximate_coordinates"] = {"latitude": view.latitude, "longitude": view.longitude}
        if view.available:
            out.update(temperature_c=view.temperature, feels_like_c=view.apparent, humidity_percent=view.humidity,
                       wind_kmh=view.wind_kmh, condition=view.condition, today_max_c=view.today_max, today_min_c=view.today_min,
                       next_hours=[{"time": hour.time, "temperature_c": hour.temperature, "rain_chance_percent": hour.rain_chance,
                                    "condition": hour.condition} for hour in view.hours[:WEATHER_HOURS]],
                       warnings=list(view.warnings))
        else:
            # never the core's text: it may name the place of the address (e.g. "Ort „…“ nicht gefunden")
            out["reason"] = "Weather is not available (turned off, no address set, or the service cannot be reached)."
        return out

    async def execute(self, action: house.Action, snap: house.Snapshot) -> str:
        """Carry out one checked action through ComfyOS. Returns "" or a short German reason why it failed."""
        try:
            if action.tool == "set_device":
                await self.context.command(action.target, action.values)
            elif action.tool == "set_room_lights":
                on, brightness = action.values["on"], action.values.get("brightness")
                restricted = bool(house.Permissions.from_settings(self.context.settings, False).rooms)
                if action.target:
                    await self.context.room_lights(action.target, on, brightness)
                elif restricted:            # "all" with approved rooms only: room by room
                    for entry in snap.rooms.values():
                        await self.context.room_lights(entry.real_id, on, brightness)
                else:
                    await self.context.room_lights(None, on, brightness)
            elif action.tool == "set_scene":
                await self.context.house_scene(action.target, action.values["active"])
            elif action.tool == "set_home_state":
                await self.context.home(action.values["state"])
        except DeviceLocked:
            return "gesperrt"
        except PluginError as error:
            return str(error)[:160] or "nicht möglich"
        return ""

    async def confirm(self, pending_id: str) -> Answer:
        """Carry out confirmed actions. The permissions are checked again – a setting may have changed meanwhile."""
        self._drop_old_pending()
        item = self.pending.pop(str(pending_id), None)
        if item is None:
            raise PluginError("Diese Rückfrage ist abgelaufen – bitte noch einmal fragen.")
        permissions = house.Permissions.from_settings(self.context.settings, False)
        answer = Answer(text="")
        for action in item.actions:
            if not permissions.switching or (action.tool == "set_device" and not self._still_allowed(action, item.snap, permissions)) \
                    or (action.tool == "set_room_lights" and "light" not in permissions.kinds) \
                    or (action.tool == "set_scene" and not permissions.scenes) or (action.tool == "set_home_state" and not permissions.home):
                answer.failed.append(f"{action.text} – nicht mehr erlaubt")
                continue
            problem = await self.execute(action, item.snap)
            (answer.failed if problem else answer.done).append(f"{action.text} – {problem}" if problem else action.text)
        answer.text = "Erledigt." if not answer.failed else "Nicht alles hat geklappt."
        return answer

    def _still_allowed(self, action: house.Action, snap: house.Snapshot, permissions: house.Permissions) -> bool:
        """Is the device kind of a confirmed action still allowed?"""
        entry = next((item for item in snap.devices.values() if item.real_id == action.target), None)
        return entry is not None and entry.view.kind in permissions.kinds

    def discard(self, pending_id: str) -> None:
        """Drop a confirmation the user declined."""
        self.pending.pop(str(pending_id), None)

    async def test(self) -> list[dict[str, str]]:
        """Ask the model a tiny question, a local one also for a harmless tool call. Returns what works as lines for the
        user (``level`` "ok" or "warn"). Raises PluginError with the cause if nothing does."""
        if not self.configured():
            raise PluginError("Erst Anbieter und Schlüssel eintragen und speichern – oder das lokale Modell einrichten.")
        model = self.model()
        base = self.local_base() if self.provider == "local" else ""
        async with self.lock:
            self._count_request()
            timeout = local.LOCAL_TIMEOUT if base else providers.CLOUD_TIMEOUT
            try:
                async with self.context.http(self.provider, timeout=timeout) as client:
                    if base:
                        lines = await self._test_local(client, model, base)
                    else:
                        chat = providers.open_chat(self.provider, client, model, self.key(), "Answer with the single word: OK",
                                                   [("user", "Test")], [])
                        name = providers.PROVIDER_NAMES[self.provider]
                        lines = [line("ok", f"{name} antwortet ({model}).") if (await chat.ask()).text.strip() else
                                 line("warn", f"{name} ist erreichbar, gab aber keinen Text zurück.")]
            except PluginError as error:
                if isinstance(error, local.ModelProblem):
                    error = await self._explain_silence(error)
                self.last_ok, self.last_problem = False, str(error)[:300]
                raise error from None
            self.last_ok, self.last_problem = True, ""
        return lines

    async def _test_local(self, client: Any, model: str, base: str) -> list[dict[str, str]]:
        """The test of a local model: does it answer, how fast, and can it switch (call a tool)?"""
        deadline = time.monotonic() + TEST_DEADLINE

        async def ask(system: str, question: str, tools: list[dict[str, Any]]) -> tuple[local.LocalChat, providers.Reply, float]:
            """One question in a conversation of its own, with the seconds it took."""
            chat = local.LocalChat(client, model, self.key(), system, [("user", question)], tools, base)
            chat.deadline, chat.max_tokens = deadline, TEST_TOKENS
            started = time.monotonic()
            return chat, await chat.ask(), time.monotonic() - started

        _, reply, seconds = await ask("Answer with the single word: OK", "Test", [])
        lines = [line("ok", f"Verbunden mit {local.place_of(base)}.")]
        if not reply.text:
            lines.append(line("warn", "Das Modell gab keinen Text zurück – es denkt zu lange nach oder ist nicht für Gespräche gedacht."))
        elif seconds > SLOW_ANSWER:
            lines.append(line("ok", f"{model} antwortet in {seconds:.0f} s. Die erste Antwort dauert länger, weil das Modell geladen wird."))
        else:
            lines.append(line("ok", f"{model} antwortet in {f'{max(seconds, 0.1):.1f}'.replace('.', ',')} s."))
        try:
            chat, reply, _ = await ask("You are being tested. Call the tool report_ready with the word \"ready\". Do not answer in text.",
                                       "Call report_ready now.", [TEST_TOOL])
        except PluginError as error:
            return [*lines, line("warn", f"Schalten ließ sich nicht prüfen: {error}")]
        if any(call.name == TEST_TOOL["name"] for call in reply.calls):
            lines.append(line("ok", "Das Modell kann schalten – was es darf, legst du oben fest."))
        elif chat.tools_refused:
            lines.append(line("warn", "Das Modell kann nur antworten, nicht schalten: Es nimmt keine Schaltbefehle (Tools) an. Nimm ein Modell "
                                      "mit Tool-Unterstützung. Manche Programme brauchen dafür einen Schalter beim Start: llama.cpp --jinja, "
                                      "vLLM --enable-auto-tool-choice mit --tool-call-parser."))
        else:
            lines.append(line("warn", "Das Modell hat den Probebefehl nicht ausgeführt. Antworten klappt, Schalten vermutlich nicht "
                                      "zuverlässig – ein Modell mit Tool-Unterstützung passt besser."))
        return lines


def line(level: str, text: str) -> dict[str, str]:
    """One line of the test's result."""
    return {"level": level, "text": text}


def clean_name(value: Any, length: int) -> str:
    """A model name from the settings in one line."""
    return " ".join(str(value or "").split())[:length]


def count(moments: list[float]) -> None:
    """Note a request in the list of the recent ones. Raises PluginError when the limit is reached."""
    now = time.monotonic()
    moments[:] = [moment for moment in moments if now - moment < RATE_WINDOW]
    if len(moments) >= RATE_LIMIT:
        raise PluginError(f"Zu viele Anfragen – höchstens {RATE_LIMIT} in {int(RATE_WINDOW // 60)} Minuten.")
    moments.append(now)


def setup(context: PluginContext) -> Plugin:
    """Entry point of the plugin."""
    return AssistantPlugin(context)
