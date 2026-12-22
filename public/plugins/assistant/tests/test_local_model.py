"""Tests for the local model of the AI assistant: every server is played by a function, nothing is connected.

    python public/plugins/assistant/tests/test_local_model.py [path-to-comfyos]

Covered: addresses, the search on one host (usual ports only, key only on request), causes and remedies, the test
with a harmless tool, servers without tools or without a system role, hidden reasoning, odd tool calls, a context
window that is too small, the key that belongs to one host, the computer that is off, the endpoints of the tile, a system
prompt that stays the same, and answers as a stream with the progress the panel follows.
"""
import asyncio
import json
import socket
import ssl
import sys
from pathlib import Path

ROOT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT / "public" / "sdk"))
sys.path.insert(0, str(ROOT / "public" / "plugins"))

import httpx  # noqa: E402
from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from plugin_api import Capability, DeviceView, PluginError  # noqa: E402
from testing import FakeContext  # noqa: E402

import assistant  # noqa: E402
from assistant import house, local  # noqa: E402

KEY = "lm-" + "test" * 4                       # put together at run time (secret scan)
HOST = "192.0.2.20"
BASE = f"http://{HOST}:11434/v1"
FOREIGN = "secret detail from the server"


def lamps(number: int) -> list[DeviceView]:
    """A home with this many lamps in four rooms."""
    on = Capability("on", writable=True)
    return [DeviceView(id=f"hue:{n}", name=f"Lampe am Fenster {n}", kind="light", plugin="hue", room_id=f"r{n % 4}", room=f"Zimmer {n % 4}",
                       controllable=True, state={"on": False, "brightness": 30}, capabilities=[on]) for n in range(number)]


def make(handler, devices: list[DeviceView] | None = None, **settings) -> tuple[assistant.AssistantPlugin, FakeContext]:
    """Plugin set up for a local model that `handler` plays."""
    context = FakeContext("assistant", http_handler=handler, secrets=["anthropic_key", "openai_key", "mistral_key", "local_key", "local_key_host"],
                          access=("devices", "rooms", "scenes", "home", "weather"))
    context.device_views = lamps(2) if devices is None else devices
    values = {"provider": "local", "local_url": BASE, "local_exact": True, "local_model": "qwen3:8b", "mode": "direct", **settings}
    for name, value in values.items():
        context.settings.set(name, value)
    return assistant.setup(context), context


def message(content=None, finish: str = "stop", usage: dict | None = None, **more) -> httpx.Response:
    """An answer in the chat format."""
    return httpx.Response(200, json={"choices": [{"finish_reason": finish, "message": {"role": "assistant", "content": content, **more}}],
                                     **({"usage": usage} if usage else {})})


def error(status: int, text: str) -> httpx.Response:
    """An error in the usual shape, with text that must never reach the user."""
    return httpx.Response(status, json={"error": {"message": f"{text} {FOREIGN}"}})


class Script:
    """Answers one request after the other and keeps what was sent; an exception in the list is raised."""

    def __init__(self, *answers) -> None:
        """`answers` in their order; the last one repeats."""
        self.answers = list(answers)
        self.bodies: list[dict] = []
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        """Answer one request."""
        self.requests.append(request)
        self.bodies.append(json.loads(request.content) if request.content else {})
        answer = self.answers.pop(0) if len(self.answers) > 1 else self.answers[0]
        if isinstance(answer, Exception):
            raise answer
        return answer


def run(coro):
    """Run a coroutine to its end."""
    return asyncio.run(coro)


def problem(coro) -> str:
    """The text of the PluginError a coroutine raises – never with words of the server."""
    try:
        run(coro)
    except PluginError as caught:
        assert FOREIGN not in str(caught), caught
        return str(caught)
    raise AssertionError("no error")


def connect_error(cause: Exception) -> httpx.ConnectError:
    """A failed connection as httpx reports it: the real cause is further down."""
    middle = OSError("All connection attempts failed")
    middle.__cause__ = cause
    outer = httpx.ConnectError("failed")
    outer.__cause__ = middle
    return outer


# ------------------------------------------------------------------ 1) Addresses
first = {address: local.candidates(address)[0][0] for address in
         (HOST, f"{HOST}:1234", f"http://{HOST}:1234/", f"http://{HOST}:1234/v1", f"http://{HOST}:1234/v1/chat/completions",
          f"https://{HOST}", f"{HOST}:3000/api", f"{HOST}:3000/api/v1", "pc.fritz.box:8080/llm", "[fd00::5]:8000")}
assert first == {HOST: BASE, f"{HOST}:1234": f"http://{HOST}:1234/v1", f"http://{HOST}:1234/": f"http://{HOST}:1234/v1",
                 f"http://{HOST}:1234/v1": f"http://{HOST}:1234/v1", f"http://{HOST}:1234/v1/chat/completions": f"http://{HOST}:1234/v1",
                 f"https://{HOST}": f"https://{HOST}/v1", f"{HOST}:3000/api": f"http://{HOST}:3000/api/v1",
                 f"{HOST}:3000/api/v1": f"http://{HOST}:3000/api/v1", "pc.fritz.box:8080/llm": "http://pc.fritz.box:8080/llm/v1",
                 "[fd00::5]:8000": "http://[fd00::5]:8000/v1"}, first
assert len(local.candidates(HOST)) == len(local.USUAL_PORTS) and len(local.candidates(f"{HOST}:1234")) == 1
assert local.api_base(f"http://{HOST}:3000/api") == f"http://{HOST}:3000/api" and local.api_base(f"http://{HOST}:11434") == BASE
for bad in ("", "ftp://x", "http://", f"http://user:pw@{HOST}", f"{HOST}:99999", f"{HOST}:0", "http://[fe80::1", "a b", f"{HOST}/?x=1", "x\\y"):
    try:
        local.parse_address(bad)
        raise AssertionError(f"{bad!r} was accepted")
    except PluginError as caught:
        assert "aussehen" in str(caught)
print("1 addresses: with and without scheme, port, /v1, other base paths; no user names, no other schemes")


# ------------------------------------------------------------------ 2) Search on one host
def machine(request: httpx.Request) -> httpx.Response:
    """A computer with Ollama, Open WebUI (web page under /v1, key for /api) and a web server on port 80."""
    port, path = request.url.port or 80, request.url.path
    if port == 11434:
        return httpx.Response(200, json={"object": "list", "data": [{"id": "nomic-embed-text:latest", "owned_by": "library"},
                                                                    {"id": "qwen3:8b", "owned_by": "library"}, {"id": 7}, "x", {"id": "a\nb"}]})
    if port == 3000 and path.startswith("/api/"):
        if request.headers.get("authorization") != f"Bearer {KEY}":
            return error(401, "Not authenticated")
        return httpx.Response(200, json={"data": [{"id": "llama3.1"}]})
    if port in (3000, 80):
        return httpx.Response(200, text="<html></html>")
    raise connect_error(ConnectionRefusedError())


plugin, context = make(machine)
servers = run(plugin.find_models(HOST, KEY))
assert {request.url.host for request in context.requests} == {HOST}, "another machine was asked"
assert {request.url.port or 80 for request in context.requests} == set(local.USUAL_PORTS)
assert all((request.url.port, request.url.path) == (3000, "/api/models") for request in context.requests if "authorization" in request.headers), \
    "the key went to a server that did not ask for one"
assert [(server["program"], [(model["name"], model["chat"]) for model in server["models"]]) for server in servers] == [
    ("Ollama", [("qwen3:8b", True), ("nomic-embed-text:latest", False)]), ("Open WebUI", [("llama3.1", True)])], servers
assert servers[1]["url"] == f"http://{HOST}:3000/api"
assert "Schlüssel" in problem(make(machine)[0].find_models(f"{HOST}:3000", ""))
assert "Heimnetz" in problem(plugin.find_models("203.0.113.5", "")) and "Heimnetz" in problem(plugin.find_models("api.example.com", ""))
for name, chat in (("bge-m3", False), ("text-embedding-nomic", False), ("whisper-1", False), ("mistral-small", True), ("qwen3:8b", True)):
    assert bool(local.NOT_FOR_CHAT.search(name)) != chat, name
for _ in range(assistant.RATE_LIMIT):
    assistant.count(plugin.searches) if len(plugin.searches) < assistant.RATE_LIMIT else None
assert "Zu viele" in problem(plugin.find_models(HOST, "")) and not plugin.recent, "searches have a limit of their own"
print("2 search: only the entered host, only the usual ports, key only where it is asked for, embedding models last")

# ------------------------------------------------------------------ 3) Causes and remedies
for answer, word in ((connect_error(ConnectionRefusedError()), "Heimnetz frei"), (httpx.ConnectTimeout("x"), "Ruhezustand"),
                     (connect_error(OSError(113, "no route")), "Ruhezustand"), (connect_error(socket.gaierror()), "IP-Adresse"),
                     (connect_error(ssl.SSLCertVerificationError()), "Zertifikat"), (httpx.ReadTimeout("x"), "rechtzeitig"),
                     (error(401, "bad key"), "Schlüssel"), (error(404, "page not found"), "Pfad"),
                     (error(404, 'model "x" not found, try pulling it first'), "gibt es dort nicht"),
                     (error(400, "No models loaded. Please load a model"), "kein Modell geladen"), (error(503, "Loading model"), "gerade geladen"),
                     (error(500, "model requires more system memory"), "Speicher"), (httpx.Response(307, headers={"location": "http://203.0.113.5/"}), "leitet"),
                     (httpx.Response(200, text="<html>"), "nicht wie ein Modell-Programm"), (httpx.Response(200, content=b"[" * 200000), "nicht wie"),
                     (httpx.Response(200, content=b"x" * (assistant.providers.MAX_RESPONSE + 1)), "abgebrochen")):
    script = Script(answer)
    plugin, context = make(script)
    text = problem(plugin.ask("Hallo", []))
    assert word in text, (word, text)
    assert plugin.status()["connected"] is False and len(script.requests) <= 2, "a redirect was followed or a failure repeated"
for answer, word in ((connect_error(ConnectionRefusedError()), "Heimnetz frei"), (httpx.ConnectTimeout("x"), "Firewall"),
                     (httpx.Response(200, json={"object": "list", "data": None}), "noch kein Modell"), (httpx.Response(200, text="<html>"), "Heimnetz frei")):
    assert word in problem(make(Script(answer))[0].find_models(HOST, "")), word
print("3 every failure names cause and remedy, never the server's words; redirects are not followed, answers are limited")

# ------------------------------------------------------------------ 4) The test: answers? switches?
ready = message(None, "tool_calls", tool_calls=[{"function": {"name": "report_ready", "arguments": {"word": "ready"}}}])
script = Script(message("<think>hm</think>OK"), ready)
plugin, context = make(script)
lines = run(plugin.test())
assert [entry["level"] for entry in lines] == ["ok"] * 3 and " s." in lines[1]["text"] and "kann schalten" in lines[2]["text"], lines
assert "tools" not in script.bodies[0] and [tool["function"]["name"] for tool in script.bodies[1]["tools"]] == ["report_ready"]
assert "Lampe" not in json.dumps(script.bodies) and context.commands == [] and len(plugin.recent) == 1, "the test tells nothing about the home"
lines = run(make(Script(message("OK"), error(400, "x does not support tools"), message("no")))[0].test())
assert lines[-1]["level"] == "warn" and "nur antworten" in lines[-1]["text"], lines
lines = run(make(Script(message("OK"), message("ready")))[0].test())
assert lines[-1]["level"] == "warn" and "nicht ausgeführt" in lines[-1]["text"]
print("4 test: reachable, seconds, tools – a model without tools is named as such")

# ------------------------------------------------------------------ 5) Servers with habits
for refusal in (error(400, "registry/gemma:2b does not support tools"), error(500, "tools param requires --jinja flag"),
                error(400, '"auto" tool choice requires --enable-auto-tool-choice'), error(422, "bad request")):
    script = Script(refusal, message("Zwei Lampen."))
    plugin, context = make(script)
    answer = run(plugin.ask("Mach das Licht an", []))
    assert answer.text == "Zwei Lampen." and answer.notes == [local.NOTE_NO_TOOLS] and context.commands == []
    assert "tools" in script.bodies[0] and "tools" not in script.bodies[1] and "no tools" in script.bodies[1]["messages"][0]["content"]
script = Script(error(400, "System role not supported"), message("Hallo."))
assert run(make(script)[0].ask("Hallo", [])).text == "Hallo." and [entry["role"] for entry in script.bodies[1]["messages"]] == ["user"]

for raw, clean in (("<think>geheim</think>\nJa.", "Ja."), ("geheim</think>Ja.", "Ja."), ("<think>geheim", "(keine Antwort)"), ("[THINK]geheim[/THINK]Ja.", "Ja."),
                   ([{"type": "text", "text": "Ja."}], "Ja.")):
    answer = run(make(Script(message(raw, reasoning_content="geheim", reasoning="geheim")))[0].ask("Hallo", []))
    assert answer.text == clean, (raw, answer.text)
answer = run(make(Script(message("<think>geheim", "length")))[0].ask("Hallo", []))
assert local.NOTE_ONLY_THOUGHTS in answer.notes

calls = [{"function": {"name": "set_device", "arguments": {"device": "G1", "on": True}}},
         {"id": "", "function": {"name": "set_device", "arguments": '{"device": "G2", "on": true}'}}]
script = Script(message("<think>geheim</think>", "stop", tool_calls=calls), message("An."))
plugin, context = make(script)
assert run(plugin.ask("Alles an", [])).text == "An." and [command[1] for command in context.commands] == [{"on": True}] * 2
sent = script.bodies[1]["messages"][-3:]
ids = [call["id"] for call in sent[0]["tool_calls"]]
assert len(set(ids)) == 2 and all(ids) and [entry["tool_call_id"] for entry in sent[1:]] == ids and "geheim" not in json.dumps(sent)
assert all(isinstance(call["function"]["arguments"], str) and call["type"] == "function" for call in sent[0]["tool_calls"])

call = '{"name": "set_device", "arguments": {"device": "G1", "on": true}}'
for text, switched in ((call, True), (f"<tool_call>\n{call}\n</tool_call>", True), (f"Ich sende {call}", False), (f"<tool_call>{call}</tool_call> ok", False),
                       (call.replace("set_device", "delete_all"), False), (call.replace("}}", '}, "x": 1}'), False), ("[" * 5000, False)):
    plugin, context = make(Script(message(text), message("Fertig.")))
    run(plugin.ask("Licht an", []))
    assert bool(context.commands) == switched, text[:80]
plugin, context = make(Script(message(call), message("Fertig.")), mode="ask")
assert run(plugin.ask("Licht an", [])).pending and context.commands == [], "a call written as text waits for the confirmation too"
plugin, context = make(Script(message(call), message("Fertig.")), mode="read")
run(plugin.ask("Licht an", []))
assert context.commands == [], "a call written as text switched in the read-only mode"
print("5 no tools, no system role, reasoning, arguments as an object, missing ids, calls as text – all permissions stay")

# ------------------------------------------------------------------ 6) Context window
script = Script(message("Ok."))
run(make(script, lamps(80))[0].ask("Hallo", []))       # (without the states 60 lamps still fit as JSON)
prompt = script.bodies[0]["messages"][0]["content"]
assert "G1 | Lampe am Fenster 0 | light | R1 | on\n" in prompt and '"devices"' not in prompt and "brightness=" not in prompt, prompt[-600:]
assert "(State: G1 on=false, brightness=30; " in script.bodies[0]["messages"][-1]["content"], "the state goes with the question"
script = Script(error(400, "the request exceeds the available context size, try increasing it"), message("Ok."))
answer = run(make(script, lamps(80))[0].ask("Hallo", []))
assert answer.notes == [local.NOTE_CONTEXT] and "get_devices" in script.bodies[1]["messages"][0]["content"]
assert "Lampe am Fenster" not in script.bodies[1]["messages"][0]["content"] and script.bodies[1]["max_tokens"] == local.SHORT_OUTPUT_TOKENS
assert local.NO_STATE in script.bodies[1]["messages"][-1]["content"] and "brightness=" not in json.dumps(script.bodies[1]), \
    "the shortest prompt still carries the state of every device"
script = Script(message("Falsch.", usage={"prompt_tokens": 2040, "completion_tokens": 5}), message("Ok.", usage={"prompt_tokens": 900, "completion_tokens": 5}))
answer = run(make(script, lamps(140))[0].ask("Hallo", []))
assert answer.text == "Ok." and answer.notes == [local.NOTE_CONTEXT], "a prompt cut without a word was not noticed"
answer = run(make(Script(message("Ok.", usage={"prompt_tokens": 1500, "completion_tokens": 5})))[0].ask("Hallo", []))
assert answer.notes == [], "a false alarm about the context window"
assert "Kontextfenster" in problem(make(Script(error(400, "maximum context length is 2048")))[0].ask("Hallo", []))
snap = house.build(lamps(1), [], house.Permissions(True, frozenset({"light"}), False, False, frozenset()), True)
assert "Fenster" not in snap.lines(house.Permissions(True, frozenset({"light"}), False, False, frozenset())) + snap.outline(), "names left in the short form"
print("6 context window: short lines for a large home, rooms only when it is still too much, a note how to raise it")


# ------------------------------------------------------------------ 7) The key belongs to one host
def headers_after(plugin: assistant.AssistantPlugin, script: Script) -> str | None:
    """Authorization of the next question."""
    run(plugin.ask("Hallo", []))
    return script.requests[-1].headers.get("authorization")


script = Script(message("Ok."))
plugin, context = make(script)
run(plugin.save_local(BASE, True, "qwen3:8b", KEY, ""))
assert headers_after(plugin, script) == f"Bearer {KEY}"
context.settings.set("local_url", "http://192.0.2.99:11434/v1")             # e.g. from a backup
assert headers_after(plugin, script) is None and run(plugin.local_setup())["has_key"] is False, "the key went to another host"
context.settings.set("local_url", BASE)
run(plugin.save_local("http://192.0.2.99:1234", False, "m", "", ""))
assert context.secrets.get("local_key") is None and context.settings.get("local_url") == "http://192.0.2.99:1234/v1"
assert KEY not in json.dumps(run(plugin.local_setup()))
plugin, context = make(script)
context.secrets.set("local_key", KEY)                                       # stored before 0.45, without a host
assert headers_after(plugin, script) is None
run(plugin.start())
assert headers_after(plugin, script) == f"Bearer {KEY}"
old, context = make(script, local_url=f"http://{HOST}:11434", local_exact=False, local_model="", model="qwen2.5")
run(old.ask("Hallo", []))
assert str(script.requests[-1].url) == BASE + "/chat/completions" and script.bodies[-1]["model"] == "qwen2.5", "the set-up of 0.44 still works"
assert "Port" in problem(old.save_local(HOST, False, "m", "", "")) and "Heimnetz" in problem(old.save_local("https://203.0.113.5", False, "m", "", ""))
print("7 the key only goes to the host it was entered for; a set-up from 0.44 keeps working")

# ------------------------------------------------------------------ 8) The computer is off
computer = DeviceView(id="network:pc", name="Arbeitszimmer-PC", kind="computer", plugin="network", controllable=True, state={"on": False},
                      capabilities=[Capability("on", writable=True)])
script = Script(httpx.ConnectTimeout("x"))
plugin, context = make(script, [*lamps(1), computer], local_computer="network:pc")
app = FastAPI()
app.include_router(plugin.routes())
client = TestClient(app)
reply = client.post("/ask", json={"text": "Hallo"}).json()
assert reply["wake"] and "Arbeitszimmer-PC" in reply["answer"] and "ist aus" in reply["answer"], reply
assert context.commands == [], "the computer was woken without being asked"
assert "aufgeweckt" in client.post("/wake").json()["answer"] and context.commands == [("network:pc", {"on": True})]
assert "ist aus" in problem(plugin.run_flow_action("ask", "Hallo"))
assert "Arbeitszimmer" not in json.dumps(script.bodies), "the model learns nothing about the computer"
computer.state.pop("on")
assert "vermutlich aus" in client.post("/ask", json={"text": "Hallo"}).json()["answer"], "an unknown state was reported as off"
computer.state["on"] = True
assert client.post("/ask", json={"text": "Hallo"}).status_code == 400
computer.state.update(on=False, wake="starting")
assert "startet gerade" in client.post("/ask", json={"text": "Hallo"}).json()["detail"]
computer.state["wake"], computer.locked = None, True
assert client.post("/ask", json={"text": "Hallo"}).status_code == 400 and client.post("/wake").status_code == 400, "a locked computer was offered"
print("8 the computer is off: named, woken only on request and through the ordinary command")

# ------------------------------------------------------------------ 9) Endpoints of the tile
plugin, context = make(machine, [*lamps(1), computer], provider="anthropic", local_url="", local_model="")
app = FastAPI()
app.include_router(plugin.routes())
client = TestClient(app)
assert client.get("/local").json() == {"address": "", "model": "", "has_key": False, "active": False, "computer": "",
                                       "computers": [{"id": "network:pc", "name": "Arbeitszimmer-PC"}]}
found = client.post("/local/search", json={"address": HOST}).json()["servers"]
body = {"address": found[0]["url"], "exact": True, "model": "qwen3:8b", "computer": "network:pc", "key": KEY}
assert client.put("/local", json=body).json() == {"ok": True} and plugin.provider == "local" and plugin.configured()
assert KEY not in client.get("/local").text and client.get("/local").json()["has_key"]
for change in ({"address": "x" * 301}, {"key": "a\nb"}, {"key": "ä"}, {"model": ""}, {"model": "x" * 201}):
    assert client.put("/local", json={**body, **change}).status_code == 422, change
assert client.put("/local", json={**body, "computer": "hue:0"}).status_code == 400
assert client.put("/local", json={**body, "address": "http://203.0.113.5:80/v1"}).status_code == 400
assert client.get("/ask/progress", params={"id": "k" * 16}).json() == {"running": False, "steps": [], "text": "", "thoughts": ""}
for key in ("short", "k" * 41, "k" * 15 + "/", ""):
    assert client.get("/ask/progress", params={"id": key}).status_code == 422, key
assert client.post("/ask", json={"text": "Hallo", "progress": "a b" * 8}).status_code == 422
print("9 endpoints: set-up without the key, search, choice, progress; inputs are limited")


# ------------------------------------------------------------------ 10) A prompt that stays the same, the answer as a stream
def stream(*chunks) -> httpx.Response:
    """An answer as a stream of events: a dict is one chunk, a str a line as it is (a comment)."""
    lines = [chunk if isinstance(chunk, str) else "data: " + json.dumps(chunk) for chunk in chunks] + ["data: [DONE]"]
    return httpx.Response(200, headers={"content-type": "text/event-stream"}, content=("\n\n".join(lines) + "\n\n").encode())


def delta(finish: str = "", **values) -> dict:
    """One chunk of a streamed answer."""
    return {"choices": [{"index": 0, "delta": values, "finish_reason": finish or None}]}


script = Script(message("Ok."))
plugin, context = make(script)
run(plugin.ask("Hallo", []))
context.device_views[0].state["on"] = True
run(plugin.ask("Hallo", []))
first, second = (body["messages"][0]["content"] for body in script.bodies)
assert first == second and "Now:" not in first and '"state"' not in first, "the system prompt changes with the time or a lamp"
question = script.bodies[1]["messages"][-1]["content"]
assert question.startswith("(Now: ") and "(State: G1 on=true, brightness=30; G2 on=false, brightness=30)" in question and question.endswith("\n\nHallo"), question
assert "stream" not in script.bodies[1], "streamed although nobody listens"

KEY_OF_PANEL = "k" * 16
seen = []


def watching(request: httpx.Request) -> httpx.Response:
    """The server; before each answer the panel looks at the progress."""
    seen.append(plugin.progress_of(KEY_OF_PANEL))
    return script(request)


script = Script(stream(delta(role="assistant", content=""), delta(content="Moment, "), delta(reasoning_content="G1 ist aus"), ": still working",
                       delta(tool_calls=[{"index": 0, "id": "c1", "type": "function", "function": {"name": "set_device", "arguments": '{"device": '}}]),
                       delta(tool_calls=[{"index": 0, "function": {"arguments": '"G1", "on": true}'}}]), delta("tool_calls"),
                       {"choices": [], "usage": {"prompt_tokens": 900, "completion_tokens": 9}}),
                stream(delta(content="<think>kurz</think>Die Lampe "), delta(content="ist an."), delta("stop")))
plugin, context = make(watching)
answer = run(plugin.ask("Mach die Lampe am Fenster 0 an", [], watch=KEY_OF_PANEL))
assert answer.text == "Die Lampe ist an." and context.commands == [("hue:0", {"on": True})], (answer.text, context.commands)
assert script.bodies[0]["stream"] is True and script.bodies[0]["stream_options"] == {"include_usage": True}
assert seen[0]["running"] and seen[0]["steps"] == ["Frage an Qwen3:8b gesendet"] and seen[0]["text"] == "", seen[0]
assert seen[1]["steps"] == ["Frage an Qwen3:8b gesendet", "Schaltet: Lampe am Fenster 0: an", "Ergebnis an Qwen3:8b zurückgegeben"], seen[1]
assert seen[1]["text"] == "Moment," and seen[1]["thoughts"] == "Lampe am Fenster 0 ist aus", seen[1]
assert plugin.progress_of(KEY_OF_PANEL)["running"] is False and not plugin.watched, "the progress outlived its request"
progress = assistant.Progress(text="Gut.<think>Ich prüfe G1")
assert progress.public()["text"] == "Gut." and progress.public()["thoughts"] == "Ich prüfe G1"
assert assistant.Progress(text='{"name": "set_device"').public()["text"] == "", "a tool call written as text was shown"

for refusal in (error(400, "stream is not supported"), stream(delta(content="Mo"), {"error": {"message": "broken", "type": "server_error"}})):
    script = Script(refusal, message("Ok."))
    plugin, context = make(script)
    assert run(plugin.ask("Hallo", [], watch=KEY_OF_PANEL)).text == "Ok."
    assert script.bodies[0]["stream"] and "stream" not in script.bodies[1] and "tools" in script.bodies[1], "a server that cannot stream lost its tools"
script = Script(message("Ok."))
assert run(make(script)[0].ask("Hallo", [], watch=KEY_OF_PANEL)).text == "Ok.", "a server that ignores the stream"
script = Script(message("Ok."))
run(make(script)[0].test())
assert script.bodies and all("stream" not in body for body in script.bodies), "the test of the connection streams"
print("10 the system prompt stays the same, time and state go with the question; streamed answers, progress, servers without a stream")
