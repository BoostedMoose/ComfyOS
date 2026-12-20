"""The two ways of talking to a language model: the Messages format of Anthropic (Claude) and the chat format of
OpenAI, which Mistral and local servers (Ollama, LM Studio, llama.cpp) speak too.

Both run the same loop: send the conversation and the tools, run the tool calls the model asks for, send their
results back – until the model answers in text. The requests go only through ``context.http(<egress key>)``, so
only to the host the manifest declares for the chosen provider (the local model only into the home network).

Error texts name what happened (key rejected, limit reached, service overloaded), never what the service
answered – that text is foreign.
"""
from __future__ import annotations

import json
import re
import time
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urlsplit

import httpx

from plugin_api import PluginError

ANTHROPIC_URL = "https://api.anthropic.com/v1/messages"
ANTHROPIC_VERSION = "2023-06-01"
OPENAI_URL = "https://api.openai.com/v1/chat/completions"
MISTRAL_URL = "https://api.mistral.ai/v1/chat/completions"
DEFAULT_MODELS = {"anthropic": "claude-opus-5-5", "openai": "gpt-5-mini", "mistral": "mistral-large-latest", "local": ""}
PROVIDER_NAMES = {"anthropic": "Claude", "openai": "ChatGPT", "mistral": "Mistral", "local": "Lokales Modell"}
SECRET_OF = {"anthropic": "anthropic_key", "openai": "openai_key", "mistral": "mistral_key", "local": "local_key"}
MAX_OUTPUT_TOKENS = 4096          # Mistral and local models
REASONING_OUTPUT_TOKENS = 16000   # Claude and ChatGPT: their hidden reasoning counts against the limit as well
CLOUD_TIMEOUT = 120.0             # an answer arrives in one piece: a round with reasoning takes longer than a minute
# Model families that reason and accept the high limit; any other name the user enters keeps the plain one (older
# models refuse a limit above their own).
REASONING_MODELS = re.compile(r"^(gpt-5|o\d|claude-(opus|sonnet|haiku|fable|mythos)-[4-9])")


def output_tokens(model: str) -> int:
    """The answer limit to ask for: the high one only for models whose hidden reasoning counts against it."""
    return REASONING_OUTPUT_TOKENS if REASONING_MODELS.match(str(model or "").lower()) else MAX_OUTPUT_TOKENS
LOCAL_TIMEOUT = 120.0              # a model on a small machine in the home network takes its time
MAX_ANSWER = 4000                  # characters of a text answer that are kept


@dataclass
class ToolCall:
    """A tool the model wants to run."""

    call_id: str
    name: str
    arguments: dict[str, Any]


@dataclass
class Reply:
    """One answer of the model: text, tool calls and why it stopped ("tools", "end", "length", "refusal")."""

    text: str
    calls: list[ToolCall] = field(default_factory=list)
    stop: str = "end"


@dataclass
class ToolResult:
    """What a tool returned, for the model."""

    call_id: str
    name: str
    content: str
    is_error: bool = False


def local_base(url: str) -> str:
    """Base address of the local model from the setting: "http://host:port" without a trailing "/v1". Raises
    PluginError for anything that is not an http(s) address."""
    raw = str(url or "").strip().rstrip("/")
    if raw.endswith("/v1"):
        raw = raw[:-3]
    problem = PluginError("Die Adresse des lokalen Modells muss wie http://192.168.178.20:11434 aussehen.")
    try:
        parts = urlsplit(raw)
        parts.port                    # raises ValueError for a port that is no number or out of range
    except ValueError:
        raise problem from None       # e.g. an unclosed IPv6 bracket – the user gets the hint, not an internal error
    if parts.scheme not in ("http", "https") or not parts.hostname or parts.query or parts.fragment:
        raise problem
    return raw


def http_error(status: int, provider: str) -> PluginError:
    """German text for an HTTP status of a model service."""
    name = PROVIDER_NAMES.get(provider, provider)
    if status in (401, 403):
        return PluginError(f"{name}: Der Schlüssel wurde abgelehnt.")
    if status == 404:
        return PluginError(f"{name}: Das Modell gibt es dort nicht – bitte den Modellnamen prüfen.")
    if status == 429:
        return PluginError(f"{name}: Anfragelimit oder Guthaben erreicht – später erneut versuchen.")
    if status in (400, 422):
        return PluginError(f"{name}: Die Anfrage wurde nicht angenommen (Antwort {status}).")
    return PluginError(f"{name} ist gerade nicht erreichbar (Antwort {status}).")


class Chat:
    """One conversation with a model. Subclasses build the wire format."""

    provider = ""

    def __init__(self, client: httpx.AsyncClient, model: str, key: str, system: str,
                 history: list[tuple[str, str]], tools: list[dict[str, Any]]) -> None:
        """``history`` is the conversation so far as (role, text), the last entry the user's question;
        ``tools`` come from ``house.tool_specs``."""
        self.client = client
        self.model = model
        self.key = key
        self.system = system
        self.tools = tools
        self.deadline: float | None = None       # time.monotonic() by which every request must be answered (flows)
        self.messages: list[dict[str, Any]] = []
        self.add_history(history)

    def add_history(self, history: list[tuple[str, str]]) -> None:
        """Put the conversation so far into the wire format."""
        raise NotImplementedError

    async def ask(self) -> Reply:
        """Send the conversation and return the model's reply. Raises PluginError."""
        raise NotImplementedError

    def add_results(self, reply: Reply, results: list[ToolResult]) -> None:
        """Append the reply with its tool calls and the results of those calls."""
        raise NotImplementedError

    async def _post(self, url: str, body: dict[str, Any], headers: dict[str, str]) -> dict[str, Any]:
        """Send one request; translate network and HTTP errors into PluginError. With a deadline the request only gets
        the time that is left (never more than the client's own timeout)."""
        options: dict[str, Any] = {}
        if self.deadline is not None:
            left = self.deadline - time.monotonic()
            if left <= 0:
                raise PluginError(f"{PROVIDER_NAMES[self.provider]} hat nicht rechtzeitig geantwortet.")
            options["timeout"] = min(left, self.client.timeout.read or left)
        try:
            response = await self.client.post(url, json=body, headers=headers, **options)
        except httpx.TimeoutException:
            raise PluginError(f"{PROVIDER_NAMES[self.provider]} hat nicht rechtzeitig geantwortet.")
        except httpx.HTTPError as error:
            raise PluginError(f"{PROVIDER_NAMES[self.provider]} ist nicht erreichbar ({type(error).__name__}).")
        if response.status_code >= 400:
            raise http_error(response.status_code, self.provider)
        try:
            data = response.json()
        except ValueError:
            raise PluginError(f"{PROVIDER_NAMES[self.provider]}: Die Antwort war unlesbar.")
        if not isinstance(data, dict):
            raise PluginError(f"{PROVIDER_NAMES[self.provider]}: Die Antwort war unlesbar.")
        return data


def merged(history: list[tuple[str, str]]) -> list[tuple[str, str]]:
    """Conversation with alternating roles that starts with the user (both formats expect that)."""
    out: list[tuple[str, str]] = []
    for role, text in history:
        if not text.strip():
            continue
        if out and out[-1][0] == role:
            out[-1] = (role, out[-1][1] + "\n\n" + text)
        elif out or role == "user":
            out.append((role, text))
    return out


class AnthropicChat(Chat):
    """Claude through the Messages API (``POST /v1/messages``)."""

    provider = "anthropic"

    def add_history(self, history: list[tuple[str, str]]) -> None:
        """Messages with plain text content."""
        self.messages = [{"role": role, "content": text} for role, text in merged(history)]

    async def ask(self) -> Reply:
        """One round; the whole content of the answer (thinking blocks included) stays for the next round unchanged."""
        body: dict[str, Any] = {"model": self.model, "max_tokens": output_tokens(self.model), "system": self.system,
                                "messages": self.messages}
        if self.tools:
            body["tools"] = [{"name": tool["name"], "description": tool["description"], "input_schema": tool["schema"]}
                             for tool in self.tools]
        data = await self._post(ANTHROPIC_URL, body, {"x-api-key": self.key, "anthropic-version": ANTHROPIC_VERSION})
        content = data.get("content") if isinstance(data.get("content"), list) else []
        self._last_content = content
        text = "".join(str(block.get("text") or "") for block in content if isinstance(block, dict) and block.get("type") == "text")
        calls = [ToolCall(str(block.get("id") or ""), str(block.get("name") or ""),
                          block.get("input") if isinstance(block.get("input"), dict) else {})
                 for block in content if isinstance(block, dict) and block.get("type") == "tool_use"]
        reason = data.get("stop_reason")
        stop = {"tool_use": "tools", "max_tokens": "length", "refusal": "refusal"}.get(reason, "end")
        return Reply(text=text[:MAX_ANSWER], calls=calls if stop == "tools" else [], stop=stop)

    def add_results(self, reply: Reply, results: list[ToolResult]) -> None:
        """The assistant turn as it came, then all results in one user turn."""
        self.messages.append({"role": "assistant", "content": self._last_content})
        self.messages.append({"role": "user", "content": [
            {"type": "tool_result", "tool_use_id": result.call_id, "content": result.content, **({"is_error": True} if result.is_error else {})}
            for result in results]})


class OpenAIChat(Chat):
    """ChatGPT, Mistral and local servers through the chat format of OpenAI (``POST …/v1/chat/completions``)."""

    def __init__(self, client: httpx.AsyncClient, model: str, key: str, system: str, history: list[tuple[str, str]],
                 tools: list[dict[str, Any]], provider: str, url: str) -> None:
        """``provider`` is "openai", "mistral" or "local"; ``url`` the full address of the chat endpoint."""
        self.provider = provider
        self.url = url
        super().__init__(client, model, key, system, history, tools)

    def add_history(self, history: list[tuple[str, str]]) -> None:
        """System message first, then the conversation."""
        self.messages = [{"role": "system", "content": self.system}] + [{"role": role, "content": text} for role, text in merged(history)]

    async def ask(self) -> Reply:
        """One round."""
        body: dict[str, Any] = {"model": self.model, "messages": self.messages}
        if self.provider == "openai":
            body["max_completion_tokens"] = output_tokens(self.model)
        else:
            body["max_tokens"] = MAX_OUTPUT_TOKENS
        if self.tools:
            body["tools"] = [{"type": "function", "function": {"name": tool["name"], "description": tool["description"],
                                                               "parameters": tool["schema"]}} for tool in self.tools]
            body["tool_choice"] = "auto"
        data = await self._post(self.url, body, {"Authorization": f"Bearer {self.key}"} if self.key else {})
        choices = data.get("choices") if isinstance(data.get("choices"), list) else []
        first = choices[0] if choices and isinstance(choices[0], dict) else {}
        message = first.get("message") if isinstance(first.get("message"), dict) else {}
        self._last_message = message
        calls = []
        tool_calls = message.get("tool_calls")
        for call in tool_calls if isinstance(tool_calls, list) else []:
            if not isinstance(call, dict):
                continue                  # a home-grown server may send anything; only well-formed calls count
            function = call.get("function") if isinstance(call.get("function"), dict) else {}
            try:
                arguments = json.loads(function.get("arguments") or "{}")
            except (TypeError, ValueError):
                arguments = {"_unreadable": True}
            calls.append(ToolCall(str(call.get("id") or ""), str(function.get("name") or ""),
                                  arguments if isinstance(arguments, dict) else {"_unreadable": True}))
        reason = first.get("finish_reason")
        stop = "tools" if calls else {"length": "length", "content_filter": "refusal"}.get(reason, "end")
        content = message.get("content")
        return Reply(text=str(content or "")[:MAX_ANSWER] if isinstance(content, str) else "", calls=calls, stop=stop)

    def add_results(self, reply: Reply, results: list[ToolResult]) -> None:
        """The assistant message with its tool calls, then one tool message per result."""
        message = {"role": "assistant", "content": self._last_message.get("content") or "",
                   "tool_calls": [call for call in self._last_message.get("tool_calls") or [] if isinstance(call, dict)]}
        self.messages.append(message)
        for result in results:
            entry = {"role": "tool", "tool_call_id": result.call_id, "content": result.content}
            if self.provider == "mistral":
                entry["name"] = result.name
            self.messages.append(entry)


def open_chat(provider: str, client: httpx.AsyncClient, model: str, key: str, system: str,
              history: list[tuple[str, str]], tools: list[dict[str, Any]], local_url: str = "") -> Chat:
    """The right conversation for the chosen provider."""
    if provider == "anthropic":
        return AnthropicChat(client, model, key, system, history, tools)
    if provider == "openai":
        return OpenAIChat(client, model, key, system, history, tools, provider, OPENAI_URL)
    if provider == "mistral":
        return OpenAIChat(client, model, key, system, history, tools, provider, MISTRAL_URL)
    if provider == "local":
        return OpenAIChat(client, model, key, system, history, tools, provider, local_base(local_url) + "/v1/chat/completions")
    raise PluginError("Unbekannter Modell-Anbieter.")
