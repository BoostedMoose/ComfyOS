"""The local model in the home network: finding its server, talking to it, naming what is wrong.

Every program that runs language models at home (Ollama, LM Studio, llama.cpp, vLLM, LocalAI, Jan, KoboldCpp,
text-generation-webui, Open WebUI, proxies such as LiteLLM) speaks the chat format of OpenAI, each with its own
habits. ``LocalChat`` evens them out: no tool support, reasoning inside the answer, tool calls without ids or written
as text, a context window too small for the description of the home.

``find_servers`` asks one host the user entered – with an address without a port only on ``USUAL_PORTS``. It never
looks at other machines. The key goes along only where the server asks for one.

What a server writes into an error is used to recognise the cause and is never shown (``MODEL_TEXTS`` is).
"""
from __future__ import annotations

import asyncio
import json
import re
import socket
import ssl
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urlsplit

import httpx

from plugin_api import PluginError

from .providers import MAX_ANSWER, MAX_RESPONSE, AnswerTooLarge, OpenAIChat, Reply, ToolCall, ToolResult, read_limited

LOCAL_TIMEOUT = 240.0              # s for one answer: the first one waits until the model is loaded; browsers give up at 300 s
SEARCH_TIMEOUT = httpx.Timeout(6.0, connect=3.0)
# Default ports: Ollama, LM Studio, llama.cpp (today, before), vLLM, Jan, KoboldCpp, text-generation-webui, LiteLLM,
# Open WebUI, a reverse proxy
USUAL_PORTS = {11434: "Ollama", 1234: "LM Studio", 9931: "llama.cpp", 8080: "", 8000: "", 1337: "Jan", 5001: "KoboldCpp",
               5000: "", 4000: "LiteLLM", 3000: "Open WebUI", 80: ""}
OWNERS = {"library": "Ollama", "llamacpp": "llama.cpp", "vllm": "vLLM", "koboldcpp": "KoboldCpp"}      # "owned_by" of a model
MAX_MODELS = 200
MAX_MODEL_NAME = 200               # llama.cpp names a model by the path of its file
SHORT_OUTPUT_TOKENS = 1024         # answer limit once the context window has proved too small
CONTEXT_SIZES = (2048, 4096, 8192, 16384, 32768)

NOT_FOR_CHAT = re.compile(r"embed|rerank|whisper|minilm|(^|[/:_-])(bge|gte|e5|tts)[-_:]", re.IGNORECASE)
ENDPOINT = re.compile(r"/(chat/completions|completions|models)$")
VERSIONED = re.compile(r"/(v\d+|api)$")
# What an error of a server is about
ABOUT_CONTEXT = re.compile(r"context (length|size|window)|n_ctx|exceed_context|maximum context|prompt is too long")
ABOUT_NOTHING_LOADED = re.compile(r"no models? (is |are )?(currently )?loaded|model is not loaded")
ABOUT_MISSING_MODEL = re.compile(r"model.*(not found|not exist|unknown)|(unknown|invalid|no such) model")
ABOUT_TOOLS = re.compile(r"\btools?\b|tool[_-]c|function.call")
ABOUT_SYSTEM_ROLE = re.compile(r"system role|system message|only user(,)? and assistant roles")
ABOUT_MEMORY = re.compile(r"out of memory|more system memory|insufficient memory|cuda error|vram")

THOUGHTS = re.compile(r"<(think|thinking|thought|reasoning)>.*?</\1>|\[THINK\].*?\[/THINK\]", re.IGNORECASE | re.DOTALL)
THOUGHTS_END = re.compile(r"</(?:think|thinking|thought|reasoning)>|\[/THINK\]", re.IGNORECASE)
THOUGHTS_START = re.compile(r"<(?:think|thinking|thought|reasoning)>|\[THINK\]", re.IGNORECASE)
TEXT_CALL = re.compile(r"<tool_call>\s*(\{.*?\})\s*</tool_call>", re.DOTALL)
STATE_LINE = re.compile(r"^\(State: .*\)$", re.MULTILINE)      # the state in the latest message (assistant.situation)
NO_STATE = "(State: not listed here – call get_devices.)"

NO_TOOLS_RULE = ("\n\nImportant: in this conversation you have no tools. You can answer from the data above, but you cannot switch or "
                 "change anything. If asked to, say plainly that this model cannot switch. Never claim to have switched something.")
NOTE_NO_TOOLS = "Dieses Modell kann nur antworten, nicht schalten."
NOTE_CONTEXT = ("Das Kontextfenster des Modells ist klein für dein Zuhause – die Antwort kann unvollständig sein. Stell im "
                "Modell-Programm mindestens 16.000 Token ein (Ollama: Einstellungen → „Context length“).")
NOTE_ONLY_THOUGHTS = "Das Modell hat nur nachgedacht und ist nicht bis zur Antwort gekommen – ein Modell ohne langes Nachdenken passt besser."

# Cause and remedy for the user; {place} = host and port as entered
MODEL_TEXTS = {
    "refused": "Unter {place} nimmt kein Modell-Programm Verbindungen an. Läuft es? Oft ist es nur auf dem eigenen Computer "
               "erreichbar – gib es für das Heimnetz frei (Ollama: „Expose Ollama to the network“, LM Studio: „Serve on Local Network“). Nutzt es "
               "einen eigenen Port, trag ihn mit ein.",
    "unreachable": "{place} antwortet nicht. Ist der Computer aus oder im Ruhezustand? Stimmt die Adresse? Sonst blockiert "
                   "meist seine Firewall den Port.",
    "slow": "Das Modell hat nicht rechtzeitig geantwortet. Vielleicht lädt es noch – versuch es gleich noch einmal. Bleibt es "
            "dabei, ist das Modell zu groß für den Computer.",
    "name": "Der Name in {place} ist im Heimnetz nicht bekannt. Trag die IP-Adresse des Computers ein.",
    "blocked": "{place} liegt nicht im Heimnetz. Ein lokales Modell spricht ComfyOS nur zu Hause an.",
    "tls": "Die sichere Verbindung zu {place} klappt nicht: Das Zertifikat wird nicht anerkannt. Nimm im Heimnetz eine Adresse mit http://.",
    "aborted": "{place} hat die Verbindung abgebrochen. Läuft das Modell-Programm noch?",
    "key": "{place} verlangt einen gültigen Schlüssel. Trag ihn unter „Schlüssel“ ein.",
    "context": "Dein Zuhause passt nicht in das Kontextfenster des Modells. Stell im Modell-Programm mindestens 16.000 Token ein "
               "(Ollama: Einstellungen → „Context length“).",
    "no_model": "Das Programm läuft, aber es ist kein Modell geladen. Lade dort eines und versuch es noch einmal.",
    "loading": "Das Modell wird gerade geladen. Versuch es in einer Minute noch einmal.",
    "model": "Dieses Modell gibt es dort nicht (mehr). Tippe unter „Lokales Modell“ auf „Modelle suchen“ und wähle eines aus.",
    "tools": "Das Modell nimmt keine Schaltbefehle an.",
    "system": "Das Modell kommt mit den Anweisungen von ComfyOS nicht zurecht. Nimm ein anderes Modell.",
    "path": "Unter {place} antwortet ein Programm, aber nicht unter diesem Pfad. Tippe auf „Modelle suchen“ oder prüfe die Adresse.",
    "redirect": "{place} leitet auf eine andere Adresse weiter. Trag die Zieladresse direkt ein, zum Beispiel mit https://.",
    "busy": "Das Modell ist gerade ausgelastet. Versuch es gleich noch einmal.",
    "memory": "Der Speicher des Computers reicht für dieses Modell nicht. Nimm ein kleineres.",
    "rejected": "Das Modell-Programm hat die Anfrage nicht angenommen.",
    "failed": "Im Modell-Programm ist ein Fehler aufgetreten. Starte es neu oder nimm ein anderes Modell.",
    "unreadable": "{place} antwortet, aber nicht wie ein Modell-Programm. Prüfe Adresse und Port.",
    "empty": "Das Programm unter {place} läuft, bietet aber noch kein Modell an. Lade dort eines und such noch einmal.",
}


class ModelProblem(PluginError):
    """A local model that cannot be used right now; ``kind`` is a key of ``MODEL_TEXTS``."""

    def __init__(self, kind: str, place: str) -> None:
        """``place`` is host and port as the user knows them."""
        super().__init__(MODEL_TEXTS[kind].format(place=place))
        self.kind = kind


@dataclass
class Server:
    """A program that offers models under an address of the host the user entered."""

    url: str                                     # base of the API, such as http://192.168.178.20:11434/v1
    program: str                                 # its name if it can be told, otherwise ""
    models: list[str] = field(default_factory=list)      # models for conversations first

    def public(self) -> dict[str, Any]:
        """The server for the tile; ``chat`` is False for models that cannot hold a conversation."""
        return {"url": self.url, "program": self.program, "place": place_of(self.url),
                "models": [{"name": name, "chat": not NOT_FOR_CHAT.search(name)} for name in self.models]}


# ---------------------------------------------------------------- Addresses
def parse_address(address: str) -> tuple[str, str, int | None, str]:
    """Scheme, host, port (None = not given) and path of what the user entered: with or without http(s), port and path;
    a full endpoint (…/chat/completions) counts as its base. Raises PluginError for anything else."""
    problem = PluginError("Die Adresse muss wie 192.168.178.20 oder http://192.168.178.20:11434 aussehen.")
    raw = str(address or "").strip()
    if not raw or re.search(r"[\s\\]", raw):
        raise problem
    try:
        parts = urlsplit(raw if "://" in raw else "http://" + raw)
        port = parts.port                        # raises ValueError for a port that is no number or out of range
        httpx.URL(raw if "://" in raw else "http://" + raw)
    except (ValueError, httpx.InvalidURL):
        raise problem from None                  # the user gets the hint, not an internal error
    if parts.scheme not in ("http", "https") or not parts.hostname or parts.query or parts.fragment or "@" in parts.netloc or port == 0:
        raise problem
    return parts.scheme, parts.hostname, port, ENDPOINT.sub("", parts.path.rstrip("/")).rstrip("/")


def origin_of(scheme: str, host: str, port: int | None) -> str:
    """Address without a path; an IPv6 address gets its brackets back."""
    shown = f"[{host}]" if ":" in host else host
    return f"{scheme}://{shown}" + (f":{port}" if port else "")


def place_of(url: str) -> str:
    """Host and port of an address for messages."""
    return urlsplit(url).netloc


def host_of(address: str) -> str:
    """The host a key belongs to. Raises PluginError for an unusable address."""
    return parse_address(address)[1].lower().rstrip(".")


def api_base(address: str) -> str:
    """Base of the API for an address entered by hand: "/v1" is added unless the path names a version (or is the "/api"
    of Open WebUI)."""
    scheme, host, port, path = parse_address(address)
    return origin_of(scheme, host, port) + (path if VERSIONED.search(path) else path + "/v1")


def candidates(address: str) -> list[list[str]]:
    """Bases to try, grouped by origin – always on the one host that was entered."""
    scheme, host, port, path = parse_address(address)
    ports = [port] if port or scheme == "https" else list(USUAL_PORTS)
    if re.search(r"/v\d+$", path):
        paths = [path]
    else:
        paths = [path + "/v1", path or "/api"]
    return [[origin_of(scheme, host, number) + one for one in paths] for number in ports]


# ---------------------------------------------------------------- Causes
def cause_of(error: Exception) -> str:
    """What a failed connection means (key of ``MODEL_TEXTS``)."""
    if type(error).__name__ == "EgressBlocked":  # ComfyOS refused: the name does not point into the home network
        return "blocked"
    link: BaseException | None = error
    for _ in range(10):                          # httpx wraps the error of the socket several times
        if link is None:
            break
        if isinstance(link, ConnectionRefusedError):
            return "refused"
        if isinstance(link, socket.gaierror):
            return "name"
        if isinstance(link, ssl.SSLError):
            return "tls"
        link = link.__cause__ or link.__context__
    if isinstance(error, (httpx.ConnectError, httpx.ConnectTimeout)):
        return "unreachable"
    return "slow" if isinstance(error, (httpx.TimeoutException, asyncio.TimeoutError)) else "aborted"


def cause_of_status(status: int, body: bytes) -> str:
    """What an HTTP error of a model server means. Its text only decides the kind and goes nowhere else."""
    text = body[:4000].decode("utf-8", "replace").lower()
    if status in (401, 403):
        return "key"
    if 300 <= status < 400:
        return "redirect"
    if status == 503 and "loading" in text:
        return "loading"
    for kind, pattern in (("context", ABOUT_CONTEXT), ("no_model", ABOUT_NOTHING_LOADED), ("model", ABOUT_MISSING_MODEL),
                          ("tools", ABOUT_TOOLS), ("system", ABOUT_SYSTEM_ROLE), ("memory", ABOUT_MEMORY)):
        if pattern.search(text):
            return kind
    if status in (404, 405):
        return "path"
    if status in (429, 503):
        return "busy"
    return "failed" if status >= 500 else "rejected"


# ---------------------------------------------------------------- Search
def read_models(data: Any) -> tuple[list[str], str] | None:
    """Model names (for conversations first) and the program from an answer to ``/models``; None if it is no model list."""
    if not isinstance(data, dict) or "data" not in data or not isinstance(data["data"], (list, type(None))):
        return None
    names: list[str] = []
    program = ""
    for entry in (data["data"] or [])[:MAX_MODELS]:
        name = entry.get("id") if isinstance(entry, dict) else None
        if isinstance(name, str) and 0 < len(name) <= MAX_MODEL_NAME and name.isprintable() and name not in names:
            names.append(name)
            program = program or OWNERS.get(str(entry.get("owned_by")), "")
    return sorted(names, key=lambda name: bool(NOT_FOR_CHAT.search(name))), program


async def _ask_models(client: httpx.AsyncClient, base: str, key: str) -> Server | str:
    """Ask one base for its models: the server, or why not (key of ``MODEL_TEXTS``). The key is only sent after the server
    has asked for one."""
    for headers in ({}, {"Authorization": f"Bearer {key}"}) if key else ({},):
        status, body = await read_limited(client, "GET", base + "/models", headers)
        if status not in (401, 403):
            break
    if status >= 300:
        return cause_of_status(status, body)
    try:
        found = read_models(json.loads(body))
    except (ValueError, RecursionError):
        found = None                             # a web page: this port belongs to something else
    if found is None:
        return "unreadable"
    names, program = found
    return Server(base, program or USUAL_PORTS.get(urlsplit(base).port or 0, ""), names) if names else "empty"


async def _ask_origin(client: httpx.AsyncClient, bases: list[str], key: str) -> Server | str:
    """Try the paths of one port one after the other; the first with models wins, otherwise the most telling cause."""
    causes = []
    for base in bases:
        try:
            result = await asyncio.wait_for(_ask_models(client, base, key), SEARCH_TIMEOUT.read * 2)
        except (httpx.HTTPError, asyncio.TimeoutError) as error:
            return cause_of(error)
        if isinstance(result, Server):
            return result
        causes.append(result)
    return worst(causes)


def worst(causes: list[str]) -> str:
    """The cause that helps the user most when several addresses failed."""
    order = ("blocked", "name", "key", "empty", "no_model", "loading", "tls", "redirect", "busy", "failed", "slow", "aborted", "rejected",
             "path", "unreadable", "refused", "unreachable")
    return min(causes, key=lambda cause: order.index(cause) if cause in order else len(order))


async def find_servers(client: httpx.AsyncClient, address: str, key: str) -> list[Server]:
    """All model servers on the entered host. Raises ModelProblem with the most helpful cause if there is none."""
    groups = candidates(address)
    results = await asyncio.gather(*(_ask_origin(client, bases, key) for bases in groups))
    servers = [result for result in results if isinstance(result, Server)]
    if servers:
        return servers
    cause = worst([result for result in results if isinstance(result, str)])
    if len(groups) > 1 and cause in ("path", "unreadable", "rejected", "aborted", "redirect"):
        cause = "refused"                        # some web server of the machine, but no model program
    failed = groups[results.index(cause)][0] if len(groups) == 1 or cause not in ("refused", "unreachable", "name", "blocked") else ""
    raise ModelProblem(cause, place_of(failed) if failed else parse_address(address)[1])


# ---------------------------------------------------------------- Reading answers
def without_thoughts(text: str) -> str:
    """The answer without the reasoning some servers leave in it – also when only its end or only its start is there."""
    text = THOUGHTS.sub("", text)
    text = THOUGHTS_END.split(text)[-1]
    return THOUGHTS_START.split(text)[0].strip()


def text_of(content: Any) -> str:
    """Text of a message: a string or a list of text parts."""
    if isinstance(content, list):
        return "".join(part["text"] for part in content if isinstance(part, dict) and isinstance(part.get("text"), str))
    return content if isinstance(content, str) else ""


def arguments_of(raw: Any) -> dict[str, Any]:
    """Arguments of a tool call: JSON text as in the format, or the object itself."""
    if isinstance(raw, str):
        try:
            raw = json.loads(raw or "{}")
        except (ValueError, RecursionError):
            return {"_unreadable": True}
    return {} if raw is None else raw if isinstance(raw, dict) else {"_unreadable": True}


def split_thoughts(text: str) -> tuple[str, str]:
    """An answer being written, split into what it says so far and its reasoning so far – a block still open counts as
    reasoning to its end."""
    thoughts = [match.group(0) for match in THOUGHTS.finditer(text)]
    text = THOUGHTS.sub("", text)
    ends = THOUGHTS_END.split(text)
    if len(ends) > 1:                            # the server put the opening tag into the prompt: only the end is there
        thoughts.extend(ends[:-1])
        text = ends[-1]
    start = THOUGHTS_START.search(text)
    if start:
        thoughts.append(text[start.end():])
        text = text[:start.start()]
    clean = " ".join(THOUGHTS_END.sub(" ", THOUGHTS_START.sub(" ", part)) for part in thoughts)
    return text.strip(), " ".join(clean.split())


class Pieces:
    """The events of a streamed answer ("data: {…}" lines), put together into one answer of the chat format. ``listen``
    hears the text and the reasoning while they come."""

    def __init__(self, listen: Any) -> None:
        """``listen(kind, piece)`` with kind "text" or "thoughts"."""
        self.listen = listen
        self.text: list[str] = []
        self.calls: dict[int, dict[str, Any]] = {}
        self.finish: Any = None
        self.usage: dict[str, Any] | None = None
        self.error: dict[str, Any] | None = None

    def add(self, line: str) -> None:
        """One line of the stream; comments, empty lines and the end mark change nothing."""
        if not line.startswith("data:"):
            return
        data = line[5:].strip()
        if not data or data == "[DONE]":
            return
        try:
            chunk = json.loads(data)
        except (ValueError, RecursionError):
            return                               # a line the server garbled: the rest still counts
        if not isinstance(chunk, dict):
            return
        if isinstance(chunk.get("error"), (dict, str)):
            self.error = {"error": chunk["error"]}
            return
        if isinstance(chunk.get("usage"), dict):
            self.usage = chunk["usage"]
        choices = chunk.get("choices")
        for choice in choices if isinstance(choices, list) else []:
            delta = choice.get("delta") if isinstance(choice, dict) and isinstance(choice.get("delta"), dict) else {}
            if isinstance(delta.get("content"), str) and delta["content"]:
                self.text.append(delta["content"])
                self.listen("text", delta["content"])
            thought = next((delta[key] for key in ("reasoning_content", "reasoning") if isinstance(delta.get(key), str) and delta[key]), "")
            if thought:
                self.listen("thoughts", thought)
            calls = delta.get("tool_calls")
            for call in calls if isinstance(calls, list) else []:
                if isinstance(call, dict):
                    self._call(call)
            if isinstance(choice, dict) and choice.get("finish_reason"):
                self.finish = choice["finish_reason"]

    def _call(self, call: dict[str, Any]) -> None:
        """A piece of a tool call: the first one names it, the others add to its arguments."""
        index = call["index"] if isinstance(call.get("index"), int) else len(self.calls)
        slot = self.calls.setdefault(index, {"id": "", "type": "function", "function": {"name": "", "arguments": ""}})
        if isinstance(call.get("id"), str) and call["id"]:
            slot["id"] = call["id"]
        function = call.get("function") if isinstance(call.get("function"), dict) else {}
        name = function.get("name")
        if isinstance(name, str) and name and name != slot["function"]["name"]:     # some servers repeat the whole name
            slot["function"]["name"] += name
        arguments = function.get("arguments")
        if isinstance(arguments, str):
            slot["function"]["arguments"] += arguments
        elif isinstance(arguments, dict):
            slot["function"]["arguments"] = json.dumps(arguments)

    def answer(self) -> dict[str, Any]:
        """The whole answer as a server sends it without streaming."""
        message: dict[str, Any] = {"role": "assistant", "content": "".join(self.text)}
        if self.calls:
            message["tool_calls"] = [self.calls[index] for index in sorted(self.calls)]
        return {"choices": [{"index": 0, "message": message, "finish_reason": self.finish}], **({"usage": self.usage} if self.usage else {})}


async def read_stream(client: httpx.AsyncClient, url: str, headers: dict[str, str], body: dict[str, Any], timeout: Any,
                      listen: Any) -> tuple[int, bytes | dict[str, Any]]:
    """Send a request that asks for a stream. A stream of events comes back put together as one answer, heard by
    ``listen`` on the way; anything else (an error, a server that does not stream) as it is. An error in the middle of the
    stream counts as a failure of the server."""
    async with client.stream("POST", url, headers=headers, json=body, timeout=timeout) as response:
        size = 0
        if response.status_code >= 300 or "text/event-stream" not in response.headers.get("content-type", "").lower():
            parts = []
            async for part in response.aiter_bytes():
                size += len(part)
                if size > MAX_RESPONSE:
                    raise AnswerTooLarge("answer too large")
                parts.append(part)
            return response.status_code, b"".join(parts)
        pieces = Pieces(listen)
        async for line in response.aiter_lines():
            size += len(line) + 1
            if size > MAX_RESPONSE:
                raise AnswerTooLarge("answer too large")
            pieces.add(line)
        if pieces.error is not None:
            return 500, json.dumps(pieces.error).encode()
        return response.status_code, pieces.answer()


def calls_in_text(text: str, names: set[str]) -> list[ToolCall]:
    """Tool calls a model wrote as text. Only if the message is nothing else – one JSON object or <tool_call> blocks – and
    every call names an offered tool; anything else stays text. They are checked like every other call afterwards."""
    blocks = TEXT_CALL.findall(text)
    if blocks and TEXT_CALL.sub("", text).strip():
        return []
    calls = []
    for block in blocks or [text]:
        try:
            data = json.loads(block)
        except (ValueError, RecursionError):
            return []
        if not isinstance(data, dict) or data.get("name") not in names or len(data) != 2:
            return []
        arguments = data.get("arguments", data.get("parameters"))
        if not isinstance(arguments, dict):
            return []
        calls.append(ToolCall("", data["name"], arguments))
    return calls


class LocalChat(OpenAIChat):
    """A conversation with a local model. ``shorter`` holds further system prompts, each with a shorter description of
    the home, for a context window that is too small."""

    def __init__(self, client: httpx.AsyncClient, model: str, key: str, system: str, history: list[tuple[str, str]],
                 tools: list[dict[str, Any]], base: str, shorter: list[str] | None = None) -> None:
        """``base`` is the base of the API (``api_base``)."""
        super().__init__(client, model, key, system, history, tools, "local", base + "/chat/completions")
        self.shorter = list(shorter or [])
        self.tools_refused = False
        self.is_first_round = True
        self.stream = True                       # stream while someone listens, until the server refuses it
        self._calls_made = 0

    # -- errors -----------------------------------------------------------------
    def network_error(self, error: Exception) -> PluginError:
        """Cause and remedy of a failed connection."""
        return ModelProblem(cause_of(error), place_of(self.url))

    def status_error(self, status: int, body: bytes) -> PluginError:
        """Cause and remedy of an HTTP error."""
        return ModelProblem(cause_of_status(status, body), place_of(self.url))

    def unreadable(self) -> PluginError:
        """The answer is no JSON object."""
        return ModelProblem("unreadable", place_of(self.url))

    # -- one round --------------------------------------------------------------
    def streams(self) -> bool:
        """Is the answer asked for as a stream? Only while someone listens (the panel), never in the test or a flow."""
        return self.stream and self.listen is not None

    def body(self) -> dict[str, Any]:
        """The request for one round, as a stream with its usage at the end when someone listens."""
        body = super().body()
        if self.streams():
            body.update(stream=True, stream_options={"include_usage": True})
        return body

    async def _send(self, url: str, headers: dict[str, str], body: dict[str, Any],
                    timeout: httpx.Timeout | None) -> tuple[int, bytes | dict[str, Any]]:
        """One request; as a stream when someone listens."""
        if not self.streams():
            return await super()._send(url, headers, body, timeout)
        return await read_stream(self.client, url, headers, body, timeout, self.listen)

    async def ask(self) -> Reply:
        """One round. What this server cannot do is left out and tried again: tools, a system message, a long prompt."""
        for _ in range(6):                       # each of the ways out below exists only once or twice
            try:
                data = await self._post(self.url, self.body(), self.headers())
            except ModelProblem as problem:
                if not self._make_easier(problem.kind):
                    raise
                continue
            if self._is_cut_off(data):
                self.note(NOTE_CONTEXT)
                if self.is_first_round and self.shorter:
                    self._shorten()
                    continue
            break
        self.is_first_round = False
        return self.read(data)

    def _make_easier(self, kind: str) -> bool:
        """Change the request so that the server may take it. Returns False if nothing is left to change."""
        if kind == "context" and self.shorter:
            self._shorten()
            self.note(NOTE_CONTEXT)
            return True
        if not self.is_first_round:
            return False
        if kind in ("rejected", "failed", "unreadable") and self.streams():
            self.stream = False                  # a server that cannot stream answers in one piece – try that first
            return True
        if kind == "system" and self.messages[0]["role"] == "system" and len(self.messages) > 1:
            system = self.messages.pop(0)["content"]
            self.messages[0] = {"role": "user", "content": f"{system}\n\n{self.messages[0]['content']}"}
            self.shorter = []
            return True
        if kind in ("tools", "rejected", "failed") and self.tools:
            self.tools, self.tools_refused = [], True
            self.messages[0] = {**self.messages[0], "content": self.messages[0]["content"] + NO_TOOLS_RULE}
            self.note(NOTE_NO_TOOLS)
            return True
        return False

    def _shorten(self) -> None:
        """Take the next shorter description of the home and leave more room for the prompt."""
        system = self.shorter.pop(0)
        self.messages[0] = {"role": "system", "content": system + (NO_TOOLS_RULE if self.tools_refused else "")}
        self.max_tokens = min(self.max_tokens, SHORT_OUTPUT_TOKENS)
        if not self.shorter:                     # the shortest lists no devices: their state would not fit either
            latest = next((message for message in reversed(self.messages) if message["role"] == "user"), None)
            if latest is not None:
                latest["content"] = STATE_LINE.sub(lambda match: NO_STATE, latest["content"], count=1)

    def _is_cut_off(self, data: dict[str, Any]) -> bool:
        """Did the context window run full? Ollama then drops the start of the prompt without a word: it reports about as
        many tokens as a usual window holds, and far fewer than the text must have. Or the answer ends before its limit."""
        usage = data.get("usage") if isinstance(data.get("usage"), dict) else {}
        prompt, answer = (value if isinstance(value, int) and value > 0 else 0
                          for value in (usage.get("prompt_tokens"), usage.get("completion_tokens")))
        if not prompt:
            return False
        sent = len(json.dumps([self.messages, self.tools], ensure_ascii=False))
        if prompt < sent / 5 and any(size * 0.9 <= prompt <= size for size in CONTEXT_SIZES):
            return True
        choices = data.get("choices")
        first = choices[0] if isinstance(choices, list) and choices and isinstance(choices[0], dict) else {}
        is_full = (prompt + answer + 20) % 1024 <= 40       # windows are set in steps of 1024
        return first.get("finish_reason") == "length" and 0 < answer < self.max_tokens * 0.9 and is_full

    def read(self, data: dict[str, Any]) -> Reply:
        """The model's reply: without reasoning, with tool calls in one shape whatever the server made of them."""
        choices = data.get("choices") if isinstance(data.get("choices"), list) else []
        first = choices[0] if choices and isinstance(choices[0], dict) else {}
        message = first.get("message") if isinstance(first.get("message"), dict) else {}
        text = without_thoughts(text_of(message.get("content")))
        calls = []
        tool_calls = message.get("tool_calls") if self.tools else None
        for call in tool_calls if isinstance(tool_calls, list) else []:
            function = call.get("function") if isinstance(call, dict) else None
            if isinstance(function, dict) and isinstance(function.get("name"), str):
                calls.append(ToolCall(str(call.get("id") or ""), function["name"], arguments_of(function.get("arguments"))))
        if not calls and self.tools:
            calls = calls_in_text(text, {tool["name"] for tool in self.tools})
            text = "" if calls else text
        seen: set[str] = set()
        for call in calls:                       # some servers send no ids, or the same one for every call
            if not call.call_id or call.call_id in seen:
                self._calls_made += 1
                call.call_id = f"call_{self._calls_made}"
            seen.add(call.call_id)
        stop = "tools" if calls else {"length": "length", "content_filter": "refusal"}.get(first.get("finish_reason"), "end")
        if stop == "length" and not text:
            self.note(NOTE_ONLY_THOUGHTS)
        return Reply(text=text[:MAX_ANSWER], calls=calls, stop=stop)

    def add_results(self, reply: Reply, results: list[ToolResult]) -> None:
        """The tool calls in the shape of the format – not as they came –, then one tool message per result."""
        self.messages.append({"role": "assistant", "content": reply.text, "tool_calls": [
            {"id": call.call_id, "type": "function",
             "function": {"name": call.name, "arguments": json.dumps(call.arguments, ensure_ascii=False)}} for call in reply.calls]})
        for result in results:
            self.messages.append({"role": "tool", "tool_call_id": result.call_id, "content": result.content})
