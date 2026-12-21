"""ComfyOS Flow – every node of the catalogue in every role: runs with default values, without devices and with
nonsense without the engine stumbling. Errors of a node end up at the flow (last_error), never as an exception in the round.

    python tests/flow/test_flow_nodes.py [path-to-comfyos]
"""
import asyncio
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))   # tests/ – shared scaffolding (support)
from support import boot  # noqa: E402

ROOT, tmp = boot.isolate("nodes")

from app import flow_catalog as fc, flow_engine as fe, flows_store, scenes_store  # noqa: E402

DEV = {
    "m": {"id": "m", "name": "Melder", "kind": "motion", "room": "Flur", "room_id": "r1", "online": True, "motion": True, "battery": 5, "temperature": 19.5},
    "l": {"id": "l", "name": "Lampe", "kind": "light", "room": "Flur", "room_id": "r1", "online": True, "on": False, "brightness": 30, "control_item": "x",
          "light": {"caps": {"effects": []}}},
    "t": {"id": "t", "name": "Heizung", "kind": "thermostat", "room": "Bad", "room_id": "r2", "online": False, "temperature": 21.0, "target": 20.0,
          "control_item": "y", "errors": ["Gerätefehler E1"], "valve": 40},
    "c": {"id": "c", "name": "Rollladen", "kind": "cover", "room": "Bad", "room_id": "r2", "online": True, "position": 0, "control_item": "z"},
    "s": {"id": "s", "name": "Rauch", "kind": "smoke", "room": "Flur", "room_id": "r1", "online": True, "alarm": True},
    "p": {"id": "p", "name": "Lautsprecher", "kind": "media", "room": "Flur", "room_id": "r1", "online": True, "playing": False, "volume": 20,
          "control_item": "p"},
}
calls = []
NOW = [datetime(2026, 11, 16, 12, 0, 0).timestamp()]


async def fake_sleep(s):
    """Replacement for the waiting of the engine: waits until the test clock has been set that far."""
    until = NOW[0] + s
    while NOW[0] < until:
        await asyncio.sleep(0)


fe._sleep = fake_sleep
fe.clock = lambda: NOW[0]
scenes_store.active_map = lambda: {"room:r1": "abend"}
scenes_store.scene = lambda sid: {"id": sid, "name": "Abend"} if sid == "abend" else None
eng = fe.engine


async def hook(*a, **k):
    """Replacement for every action of the core: records the call."""
    calls.append(a)
    return {"switched": 1, "stopped": 1}


async def devices():
    """The devices of this test."""
    return [dict(d) for d in DEV.values()]


def hooks():
    """Connect the engine with the replacement functions of this test."""
    eng.hooks.update(devices=devices, publish=lambda m: None, push=lambda *a: calls.append(a),
                     **{k: hook for k in ("apply_device", "apply_lights", "apply_home", "apply_routine", "apply_scene", "stop_scene",
                                          "set_lock", "switch_locked", "plugin_action", "alarm")})


def N(id_, type_, **config):
    """Baustein eines Flows."""
    return {"id": id_, "type": type_, "x": 0, "y": 0, "config": config}


def E(a, ap, b, bp):
    """Connection between two ports of a flow."""
    return {"from": a, "fromPort": ap, "to": b, "toPort": bp}


def fresh():
    """Empty state: no flows, engine reset, no recorded calls."""
    flows_store.reset()
    eng.reset()
    hooks()
    calls.clear()


def mk(name, nodes, edges):
    """Create a flow and switch it on; returns its id."""
    nodes, edges = flows_store.clean_graph(nodes, edges)
    edges, _ = fc.normalize(nodes, edges)
    fid = flows_store.create(name, nodes, edges, enabled=True)["id"]
    eng.reload()
    return fid


async def settle():
    """Give the engine time to finish what was triggered."""
    for _ in range(40):
        await asyncio.sleep(0)


ALL = {"devices": list(DEV), "rooms": ["r1", "gibtsnicht"], "groups": ["gibtsnicht"]}
# sensible settings per node (everything else: defaults of the catalogue)
GOOD = {
    "device_state": {"target": ALL, "prop": "motion"}, "device_signal": {"target": {}}, "reachable": {"target": {}},
    "stale": {"target": ALL}, "scene": {"scene": "abend"}, "variable": {"name": "x"},
    "set_device": {"target": ALL}, "set_scene": {"scene": "abend", "target": ALL}, "set_routine": {"routine": "nacht"},
    "playback": {"target": ALL, "do": "favorite", "favorite": "Radio"},
    "lock": {"target": ALL, "switch": "off"}, "set_var": {"name": "x", "op": "add", "window": 10},
    "http": {"url": "https://example.com/x"}, "plugin_action": {"action": "ki/ask", "var": "antwort"}, "timer": {"wait": 5}, "rate": {"wait": 5}, "random": {"mode": "delay", "min": 1, "max": 2},
}
JUNK = {"target": "kein objekt", "prop": 7, "value": "abc", "wait": "x", "name": None, "scene": 5, "days": "mo", "at": "25:99",
        "from": [], "to": {}, "every": -1, "n": "viele", "p": None, "gap": "?", "times": 10 ** 9, "below": [], "state": 3,
        "text": 12, "url": "", "flow": "gibtsnicht", "routine": "", "do": "quatsch", "mode": "quatsch", "cmp": "quatsch", "signal": "quatsch"}


async def run():
    """Run every node of the catalogue in every role – with defaults, sensible and nonsensical
    settings."""
    seen_trigger, seen_cond, seen_signal = set(), set(), set()

    def http_client(allow_local=False):
        import httpx
        return httpx.AsyncClient(transport=httpx.MockTransport(lambda req: httpx.Response(200)))
    fe.http_client = http_client

    for label, cfg_of in (("Vorgaben", lambda t: {}), ("sinnvoll", lambda t: GOOD.get(t, {})), ("Unsinn", lambda t: dict(JUNK))):
        for t, sp in fc.SPECS.items():
            roles = fc.roles(sp)
            # 1) Trigger role, or logic with a query of its own: run a round, start by hand
            if "trigger" in roles or (not roles and "poll" in fe.HANDLERS[t]):
                fresh()
                nodes = [N("x", t, **cfg_of(t), **({"role": "trigger"} if roles else {})), N("a", "inspect")]
                edges = [E("x", p["id"], "a", "in") for p in fc.out_ports(nodes[0])]
                if not roles:        # hold time: needs a condition
                    nodes.append(N("c", "time", role="condition"))
                    edges.append(E("c", "val", "x", "c1"))
                fid = mk(f"{t}/{label}", nodes, edges)
                await eng.tick()
                NOW[0] += 61
                await eng.tick()
                for p in fc.out_ports(nodes[0]):
                    ctx = await eng.fire_node(fid, "x", p["id"])
                    assert ctx is not None and "last_error" not in eng.info(fid), (t, label, eng.info(fid))
                    assert eng.state[f"{fid}/a"].get("at"), (t, label, "the output does not reach the next node")
                await settle()
                seen_trigger.add(t)
            # 2) Condition role (and yes/no logic): returns yes, no or unknown – never an exception
            if "condition" in roles or (not roles and "state" in fe.HANDLERS[t]):
                fresh()
                nodes = [N("p", "play"), N("w", "when"), N("x", t, **cfg_of(t), **({"role": "condition"} if roles else {})), N("a", "inspect"),
                         N("c", "time", role="condition")]
                edges = [E("p", "out", "w", "in"), E("x", "val", "w", "c1"), E("w", "yes", "a", "in"), E("w", "no", "a", "in")]
                if not roles:
                    edges.append(E("c", "val", "x", "c"))
                fid = mk(f"{t}/{label}", nodes, edges)
                await eng.tick()
                ctx = await eng.fire_node(fid, "p")
                assert ctx is not None and "last_error" not in eng.info(fid), (t, label, eng.info(fid))
                assert [p for p in ctx.path if p[0] == "c"], (t, label, "the condition was not checked")
                seen_cond.add(t)
            # 3) Nodes with a signal input: every signal at every input; errors stay at the flow, the engine keeps running
            if not roles and "signal" in fe.HANDLERS[t]:
                fresh()
                x = N("x", t, **cfg_of(t))
                if t == "set_flow" and label == "sinnvoll":      # needs a real second flow as the target
                    x["config"]["flow"] = mk("Ziel", [N("p", "play")], [])
                nodes = [N("p", "play"), x, N("a", "inspect"), N("c", "time", role="condition")]
                edges = [E("x", p["id"], "a", "in") for p in fc.out_ports(x)]
                for i, p in enumerate(q for q in fc.ports_for(x, [])[0]):
                    if p["kind"] == "signal":
                        nodes.append(N(f"p{i}", "play"))
                        edges.append(E(f"p{i}", "out", "x", p["id"]))
                    else:
                        edges.append(E("c", "val", "x", p["id"]))
                fid = mk(f"{t}/{label}", nodes, edges)
                await eng.tick()
                for n in [n for n in nodes if n["type"] == "play" and n["id"] != "p"]:
                    ctx = await eng.fire_node(fid, n["id"])
                    assert ctx is not None, (t, label)
                    if label == "sinnvoll":
                        assert "last_error" not in eng.info(fid), (t, label, eng.info(fid))
                NOW[0] += 30
                await settle()
                await eng.tick()
                await settle()
                seen_signal.add(t)
            eng.flush()
    every = set(fc.SPECS)
    assert seen_trigger | seen_cond | seen_signal == every, every - (seen_trigger | seen_cond | seen_signal)
    both = [t for t, sp in fc.SPECS.items() if len(fc.roles(sp)) == 2]
    assert set(both) <= seen_trigger & seen_cond and len(both) == 14, both     # 14 since "Alarmanlage" (0.44)
    print(f"1 {len(seen_trigger)} triggers, {len(seen_cond)} conditions, {len(seen_signal)} logic/actions:"
          "with defaults, sensible values and nonsense without a crash")

    # 2) A node whose query fails does not hold up the other flows
    fresh()
    boom = mk("Kaputt", [N("x", "time", at="18:00")], [])
    good = mk("Gut", [N("i", "interval", every=10), N("a", "inspect")], [E("i", "out", "a", "in")])
    real = fe.HANDLERS["time"]["poll"]
    fe.HANDLERS["time"]["poll"] = lambda ctx, n: 1 / 0
    try:
        await eng.tick()
        NOW[0] += 12
        await eng.tick()
        await settle()
    finally:
        fe.HANDLERS["time"]["poll"] = real
    assert "division" in eng.info(boom)["last_error"] and eng.state[f"{good}/a"].get("at"), (eng.info(boom), eng.state.get(f"{good}/a"))
    print("2 if the query of a node fails, the error is at the flow – other flows keep running")

    # 3) A slow action holds up no other flow and no round; the interval keeps its rhythm
    fresh()
    gate = asyncio.Event()

    async def slow_action(ref, text):
        """Plugin action that only answers once the test lets it."""
        await gate.wait()
        return "fertig"
    eng.hooks["plugin_action"] = slow_action
    slow = mk("Langsam", [N("i", "interval", every=10), N("k", "plugin_action", action="ki/ask")], [E("i", "out", "k", "in")])
    mk("Takt", [N("i", "interval", every=10), N("v", "set_var", name="takt", op="add", value=1)], [E("i", "out", "v", "in")])
    await eng.tick()
    for _ in range(20):                       # 60 s in rounds of 3 s
        NOW[0] += 3
        await asyncio.wait_for(eng.tick(), 5)  # never waits for the slow flow
        await settle()
    assert eng.var("takt") == 6, ("the interval drifted or was held up by the slow flow", eng.var("takt"))
    assert eng.queued.get(slow, 0) >= 1, eng.queued
    gate.set()
    await settle()
    await settle()
    print("3 a slow action holds up no round and no other flow; 'Alle 10 s' fires six times in 60 s")

    # 4) Room switching that reaches no lamp is an error; ending a scene needs rooms or groups; HTTP has a deadline
    fresh()

    async def failing_lights(on, rooms):
        """Room switching where every lamp fails."""
        return {"switched": 0, "failed": ["Lampe: nicht erreichbar"]}
    eng.hooks["apply_lights"] = failing_lights
    fid = mk("Raum", [N("p", "play"), N("s", "set_device", do="switch", target={"rooms": ["r1"]}, to="on")], [E("p", "out", "s", "in")])
    await eng.fire_node(fid, "p")
    assert "nicht erreichbar" in eng.info(fid).get("last_error", "") and eng.cur["l"]["on"] is False, (eng.info(fid), eng.cur["l"])
    fid = mk("Szene aus", [N("p", "play"), N("s", "set_scene", do="stop", target={"devices": ["l"]})], [E("p", "out", "s", "in")])
    await eng.fire_node(fid, "p")
    assert "Räume oder Gruppen" in eng.info(fid).get("last_error", ""), eng.info(fid)
    import httpx
    from app import flow_nodes

    async def hang(request):
        """Server that never answers."""
        await asyncio.sleep(3600)
    fe.http_client = lambda allow_local=False: httpx.AsyncClient(transport=httpx.MockTransport(hang))
    flow_nodes.HTTP_DEADLINE = 0.05
    fid = mk("Http", [N("p", "play"), N("h", "http", url="https://example.com/x")], [E("p", "out", "h", "in")])
    await eng.fire_node(fid, "p")
    assert "Zeitüberschreitung" in eng.info(fid).get("last_error", ""), eng.info(fid)
    await settle()
    print("4 room switching without a reachable lamp, ending a scene on single lamps and a hanging HTTP call end with an error")

    # 5) Alarm system (since 0.44): the condition follows state and mode, "Scharf" also holds in entry delay and alarm,
    #    a test alarm never counts; the action hands mode, "disarm" or "trigger" to the core and passes its refusal on
    from app import alarm_store

    def holds(phase, armed_in="", /, test=False, **config):
        """Does the condition "Alarmanlage" hold in this state of the alarm system (its phase and the mode it is armed in)?"""
        alarm_store.change(lambda d: d.update(state={**alarm_store.idle_state(), "phase": phase, "mode": armed_in, "test": test}))
        return flow_nodes._alarm(None, N("a", "alarm", **config))
    assert holds("alarm", "away") and holds("alarm", "away", mode="away") and not holds("alarm", "away", mode="night")
    assert not holds("armed", "away") and not holds("off") and not holds("alarm", test=True), "the default state is the alarm"
    assert all(holds(phase, "home", state="armed") for phase in ("armed", "entry", "alarm")) and not holds("exit", "home", state="armed")
    assert holds("entry", "home", state="entry") and not holds("armed", "home", state="entry")
    assert holds("off", state="off") and holds("exit", "away", state="off") and holds("alarm", test=True, state="off")
    assert not holds("armed", "night", state="off") and holds("armed", "night", state="quatsch") is False
    alarm_store.change(lambda d: d.update(state=alarm_store.idle_state()))
    fresh()
    for do in ("night", "disarm", "trigger"):
        fid = mk("Alarm", [N("p", "play"), N("s", "set_alarm", do=do)], [E("p", "out", "s", "in")])
        await eng.fire_node(fid, "p")
        assert calls[-1] == (do, "Alarm") and not eng.info(fid).get("last_error"), (calls[-1:], eng.info(fid))

    async def refusing(action, name):
        """An alarm system that cannot be armed."""
        raise alarm_store.AlarmError("Im Modus „Nacht“ ist noch kein Melder eingerichtet.")
    eng.hooks["alarm"] = refusing
    fid = mk("Alarm zu", [N("p", "play"), N("s", "set_alarm", do="night")], [E("p", "out", "s", "in")])
    await eng.fire_node(fid, "p")
    assert "Alarmanlage: Im Modus „Nacht“" in eng.info(fid).get("last_error", ""), eng.info(fid)
    fid = mk("Alarm Unsinn", [N("p", "play"), N("s", "set_alarm", do="quatsch")], [E("p", "out", "s", "in")])
    await eng.fire_node(fid, "p")
    assert "unbekannte Aktion" in eng.info(fid).get("last_error", ""), eng.info(fid)
    await settle()
    print("5 alarm system: the condition follows state and mode and ignores a test alarm; the action arms, disarms and "
          "raises an alarm through the core and ends with its refusal as the error of the flow")


asyncio.run(run())
print("\nOK test_flow_nodes")
