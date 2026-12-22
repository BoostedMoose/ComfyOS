"""The two ways of talking to a language model: the Messages format of Anthropic (Claude) and the chat format of
OpenAI, which Mistral speaks too. Local servers do as well, each with its own habits: ``local.py``.

Both run the same loop: send the conversation and the tools, run the tool calls the model asks for, send their
results back – until the model answers in text. The requests go only through ``context.http(<egress key>)``, so
only to the host the manifest declares for the chosen provider (the local model only into the home network).

Error texts name what happened (key rejected, limit reached, service overloaded), never what the service
answered – that text is foreign.
"""
from __future__ import annotations

import asyncio
import json
import re
import time
from dataclasses import dataclass, field
from typing import Any, Callable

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
MAX_ANSWER = 4000                  # characters of a text answer that are kept
MAX_RESPONSE = 4 * 1024 * 1024     # bytes of an answer that are read at all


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


class AnswerTooLarge(httpx.HTTPError):
    """The service sent more than ``MAX_RESPONSE``."""


async def read_limited(client: httpx.AsyncClient, method: str, url: str, headers: dict[str, str],
                       **options: Any) -> tuple[int, bytes]:
    """Send a request and return status and body. Raises httpx.HTTPError, also for a body that is too large."""
    async with client.stream(method, url, headers=headers, **options) as response:
        parts, size = [], 0
        async for part in response.aiter_bytes():
            size += len(part)
            if size > MAX_RESPONSE:
                raise AnswerTooLarge("answer too large")
            parts.append(part)
        return response.status_code, b"".join(parts)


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
        self.notes: list[str] = []               # what the user should know about the answer
        # hears the answer while it is written: listen("text" | "thoughts", piece) – only a local model streams
        self.listen: Callable[[str, str], None] | None = None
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

    def note(self, text: str) -> None:
        """Remember a remark for the user (once)."""
        if text not in self.notes:
            self.notes.append(text)

    def network_error(self, error: Exception) -> PluginError:
        """The error for the user when no answer came."""
        name = PROVIDER_NAMES[self.provider]
        if isinstance(error, (httpx.TimeoutException, asyncio.TimeoutError)):
            return PluginError(f"{name} hat nicht rechtzeitig geantwortet.")
        return PluginError(f"{name} ist nicht erreichbar ({type(error).__name__}).")

    def status_error(self, status: int, body: bytes) -> PluginError:
        """The error for the user when the service answered with an error; its text is never shown."""
        return http_error(status, self.provider)

    def unreadable(self) -> PluginError:
        """The error for the user when the answer is no JSON object."""
        return PluginError(f"{PROVIDER_NAMES[self.provider]}: Die Antwort war unlesbar.")

    async def _post(self, url: str, body: dict[str, Any], headers: dict[str, str]) -> dict[str, Any]:
        """Send one request; translate network and HTTP errors into PluginError. With a deadline the request only gets
        the time that is left (never more than the client's own timeout)."""
        limit = self.client.timeout.read
        if self.deadline is not None:
            left = self.deadline - time.monotonic()
            if left <= 0:
                raise self.network_error(httpx.ReadTimeout("no time left"))
            limit = min(left, limit or left)
        timeout = httpx.Timeout(limit, connect=min(self.client.timeout.connect or limit, limit)) if limit else None
        try:
            # the timeout of the client counts from byte to byte; a server that trickles must not hold the request
            status, content = await asyncio.wait_for(self._send(url, headers, body, timeout), limit)
        except (httpx.HTTPError, asyncio.TimeoutError) as error:
            raise self.network_error(error) from None
        if status >= 300:
            raise self.status_error(status, content)
        if isinstance(content, dict):
            return content
        try:
            data = json.loads(content)
        except (ValueError, RecursionError):
            raise self.unreadable() from None
        if not isinstance(data, dict):
            raise self.unreadable()
        return data

    async def _send(self, url: str, headers: dict[str, str], body: dict[str, Any],
                    timeout: httpx.Timeout | None) -> tuple[int, bytes | dict[str, Any]]:
        """Status and body of one request; a subclass that streams returns the answer already put together."""
        return await read_limited(self.client, "POST", url, headers, json=body, timeout=timeout)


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
    """ChatGPT and Mistral through the chat format of OpenAI (``POST …/v1/chat/completions``); base of ``LocalChat``."""

    def __init__(self, client: httpx.AsyncClient, model: str, key: str, system: str, history: list[tuple[str, str]],
                 tools: list[dict[str, Any]], provider: str, url: str) -> None:
        """``provider`` is "openai", "mistral" or "local"; ``url`` is the full address of the chat endpoint."""
        self.provider = provider
        self.url = url
        self.max_tokens = output_tokens(model) if provider == "openai" else MAX_OUTPUT_TOKENS
        super().__init__(client, model, key, system, history, tools)

    def add_history(self, history: list[tuple[str, str]]) -> None:
        """System message first, then the conversation."""
        self.messages = [{"role": "system", "content": self.system}] + [{"role": role, "content": text} for role, text in merged(history)]

    def body(self) -> dict[str, Any]:
        """The request for one round."""
        body: dict[str, Any] = {"model": self.model, "messages": self.messages}
        body["max_completion_tokens" if self.provider == "openai" else "max_tokens"] = self.max_tokens
        if self.tools:
            body["tools"] = [{"type": "function", "function": {"name": tool["name"], "description": tool["description"],
                                                               "parameters": tool["schema"]}} for tool in self.tools]
            body["tool_choice"] = "auto"
        return body

    def headers(self) -> dict[str, str]:
        """The key, if there is one."""
        return {"Authorization": f"Bearer {self.key}"} if self.key else {}

    async def ask(self) -> Reply:
        """One round."""
        data = await self._post(self.url, self.body(), self.headers())
        choices = data.get("choices") if isinstance(data.get("choices"), list) else []
        first = choices[0] if choices and isinstance(choices[0], dict) else {}
        message = first.get("message") if isinstance(first.get("message"), dict) else {}
        self._last_message = message
        calls = []
        tool_calls = message.get("tool_calls")
        for call in tool_calls if isinstance(tool_calls, list) else []:
            if not isinstance(call, dict):
                continue                  # only well-formed calls count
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
              history: list[tuple[str, str]], tools: list[dict[str, Any]]) -> Chat:
    """The right conversation for a cloud provider (the local model: ``local.LocalChat``)."""
    if provider == "anthropic":
        return AnthropicChat(client, model, key, system, history, tools)
    if provider == "openai":
        return OpenAIChat(client, model, key, system, history, tools, provider, OPENAI_URL)
    if provider == "mistral":
        return OpenAIChat(client, model, key, system, history, tools, provider, MISTRAL_URL)
    raise PluginError("Unbekannter Modell-Anbieter.")
