# KI-Assistent (AI assistant)

Talk to your home: a language model answers questions about devices, rooms, scenes and the weather and
switches on request. Supported: Claude (Anthropic), ChatGPT (OpenAI), Mistral and a local model in the home
network (anything with an OpenAI-compatible API: Ollama, LM Studio, llama.cpp, vLLM, LocalAI, Jan, KoboldCpp,
text-generation-webui, Open WebUI, LiteLLM).

## How it works

- The plugin has no devices. It reads the home through its permissions (`devices`, `rooms`, `scenes`, `home`,
  `weather`, API revision 9) and offers the model a few tools (`house.py`). Every change goes through
  `context.command`, `room_lights`, `house_scene` or `home` – the device lock and the event log apply.
- What the model may switch is decided by the settings, never by the model: lamps, sockets, speakers and
  scenes by default; covers, set points (5–30 °C) and at home/away only when switched on. Write tools the
  user did not allow are not even offered.
- Modes: "Erst fragen" (proposals wait for "Ausführen" in the panel), "Direkt schalten", "Nur antworten".
  Flows (node "Plugin-Aktion" → "KI fragen") only switch with "Darf in Flows schalten".
- Limits: 6 model rounds and 10 changes per request, 30 requests in 10 minutes, 2000 characters per question.
  A flow request ends after 80 s (the core cancels flow actions after 90 s); what was switched until then is
  named in the error.
- The system prompt holds only what stays the same (rules, rooms, devices with what they may set, scenes); the time
  and the state of the devices go in front of the latest question. So the model server can reuse the start of the
  prompt from one request to the next (since 1.2.0).
- While it waits, the panel shows the steps (sent, reading, switching) and – from a local model – the answer as it is
  written and its reasoning, if the model shows any (`GET ask/progress`, polled; since 1.2.0).

## Local model

The tile asks for an address only. "Modelle suchen" looks for `/v1/models` (or `/api/models`) on that host, without a port on
the usual ones. "Übernehmen und testen" checks answer, speed and tool calls and names cause and remedy of a failure. The tile
also explains how to open each program for the home network. An answer may take 4 minutes (the model is loading).
A question from the panel asks for a stream (`stream: true`); a server that refuses it is asked again without one.

## Privacy

- Only the chosen provider is contacted, only when someone asks (panel, "Verbindung testen", a flow).
- The model never gets ids, addresses, the place name or exact coordinates (weather: whole degrees), presence
  devices, labelled capabilities or anything a plugin keeps about a device. With "Namen verschleiern" (default
  for cloud providers) names are replaced by stand-ins ("Lampe 3", "Raum 2"); answers are translated back. A
  name several devices share becomes all their stand-ins ("Lampe 1 oder Lampe 4"), so the model picks by room.
- One API key per provider, each only sent to its own host. The local model must be in the home network;
  its key belongs to the host it was entered for.
- Conversations are not stored; the panel keeps them in the open page only.

## Files

| File | Content |
|---|---|
| `__init__.py` | plugin, request loop, confirmations, rate limit, status, flow action |
| `house.py` | snapshot with aliases and stand-ins, permissions, tools, checking of write calls |
| `providers.py` | Messages API (Claude) and the OpenAI chat format (ChatGPT, Mistral) |
| `local.py` | local model: search, causes of failures, `LocalChat` for the habits of the servers |
| `routes.py` | `ask`, `confirm`, `discard`, `wake`, `test`, `local`, `local/search`, `rooms` under `/api/plugins/assistant/` |
| `static/settings.js` | tile (test, local model with help, approved rooms) and the panel in the top bar |

Tests: `tests/test_assistant.py`, `tests/test_local_model.py`.
