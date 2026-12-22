"""Tests for the network plugin. They run without ComfyOS; no real connection is opened.

    python public/plugins/network/tests/test_network_plugin.py [path-to-comfyos]

Covered: user input (name, address, port), which answers count as "present", the waiting time
before "away", the unknown state after a start or after adding a target, addresses outside the home network,
the endpoints of the tile and the stored targets; Wake on LAN: MAC spellings, the magic packet, on/off/starting
with their times, what is refused, looking up the MAC address.
"""
import asyncio
import sys
import tempfile
from pathlib import Path

ROOT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT / "public" / "sdk"))
sys.path.insert(0, str(ROOT / "public" / "plugins"))

from fastapi import HTTPException  # noqa: E402
from plugin_api import PluginError  # noqa: E402
from testing import FakeContext, memory_stream_pair  # noqa: E402

import network  # noqa: E402

# How each fake host answers a connection attempt: "open", "refused" or "silent".
answers: dict[str, str] = {}
attempts: list[tuple[str, int]] = []


async def fake_network(host: str, port: int) -> tuple:
    """Stand in for the home network: answer the way ``answers`` says."""
    attempts.append((host, port))
    answer = answers.get(host, "silent")
    if answer == "refused":
        raise ConnectionRefusedError("port closed")
    if answer == "silent":
        raise asyncio.TimeoutError()
    plugin_end, _ = memory_stream_pair()
    return plugin_end


class FakeClock:
    """A clock tests can move forward."""

    def __init__(self) -> None:
        """Start at a fixed point in time."""
        self.now = 1_000_000.0

    def __call__(self) -> float:
        """Return the current fake time in seconds."""
        return self.now

    def advance(self, seconds: float) -> None:
        """Let ``seconds`` pass."""
        self.now += seconds


# ---------------------------------------------------------------------------
# 1) user input
# ---------------------------------------------------------------------------
phone = network.checked_target("abcd1234", {"name": "  Handy   Anna ", "host": " 192.0.2.40 ", "port": 62078})
assert (phone.name, phone.host, phone.port) == ("Handy Anna", "192.0.2.40", 62078) and network.device_id_of(phone) == "network:abcd1234"
assert network.checked_target("abcd1234", {"name": "Drucker", "host": "drucker.fritz.box"}).port == 80
for bad_input, word in (({"name": "", "host": "192.0.2.1"}, "Namen"), ({"name": "X", "host": ""}, "Adresse"),
                        ({"name": "X", "host": "http://192.0.2.1/"}, "Adresse"), ({"name": "X", "host": "a b"}, "Adresse"),
                        ({"name": "X", "host": "192.0.2.1", "port": 0}, "Port"), ({"name": "X", "host": "192.0.2.1", "port": 70000}, "Port"),
                        ({"name": "X", "host": "192.0.2.1", "port": "80"}, "Port"), ({"name": "X", "host": "192.0.2.1", "port": True}, "Port")):
    try:
        network.checked_target("abcd1234", bad_input)
        raise AssertionError(f"accepted {bad_input}")
    except PluginError as error:
        assert word in str(error), (bad_input, str(error))
print("1 input: name, address and port are checked; nothing that looks like a URL or contains spaces")


# ---------------------------------------------------------------------------
# 2) present, away, unknown
# ---------------------------------------------------------------------------
async def call_route(plugin: network.NetworkPlugin, method: str, path: str, **arguments: object) -> dict:
    """Call one of the plugin's endpoints directly (without HTTP)."""
    route = next(route for route in plugin.routes().routes if route.path == path and method in route.methods)
    return await route.endpoint(**arguments)


async def check_plugin() -> None:
    """Walk the plugin through its life against a fake network: targets only in the home network, presence with a
    waiting time, the tile's endpoints, restart, limits."""
    context = FakeContext("network", stream_handler=fake_network)
    plugin = network.setup(context)
    clock = FakeClock()
    plugin.clock = clock
    assert plugin.status()["configured"] is False and await plugin.devices() == []
    assert plugin.interval_seconds == 30 and plugin.away_after_seconds == 600
    context.settings.set("away_after", 5)
    context.settings.set("interval", 9999)
    assert plugin.away_after_seconds == 300 and plugin.interval_seconds == 600        # limited to sensible values

    # an address outside the home network is refused before anything is sent
    try:
        plugin.add_target({"name": "Fremd", "host": "8.8.8.8", "port": 80})
        raise AssertionError("accepted an address outside the home network")
    except PluginError as error:
        assert "Heimnetz" in str(error)
    assert attempts == [] and plugin.targets == []

    answers.update({"192.0.2.40": "open", "192.0.2.41": "refused", "192.0.2.42": "silent"})
    clock.advance(3600)                                                     # targets are added long after the plugin began
    phone = plugin.add_target({"name": "Handy Anna", "host": "192.0.2.40", "port": 62078})
    laptop = plugin.add_target({"name": "Laptop", "host": "192.0.2.41", "port": 80})
    tablet = plugin.add_target({"name": "Tablet", "host": "192.0.2.42", "port": 80})
    assert context.reloads == 3 and len(context.settings.get("targets")) == 3

    # an open port and a refused connection both prove the device is there; silence does not make it "away" at once
    await plugin.check_all()
    assert sorted(attempts) == [("192.0.2.40", 62078), ("192.0.2.41", 80), ("192.0.2.42", 80)]
    assert context.streams[0][2]["egress_key"] == "hosts"
    devices = {device.name: device for device in await plugin.devices()}
    assert devices["Handy Anna"].state == {"present": True} and devices["Laptop"].state == {"present": True}
    assert devices["Tablet"].state == {}, "a device that has not answered yet is unknown, not away"
    assert all(device.kind == "presence" and device.online and device.discovered for device in devices.values())
    assert devices["Handy Anna"].details["Adresse"] == "192.0.2.40:62078" and devices["Tablet"].details["Zuletzt erreichbar"] == "noch nie"
    assert sorted(context.changes) == sorted([(network.device_id_of(laptop), {"present": True}), (network.device_id_of(phone), {"present": True})])
    assert plugin.status() == {"configured": True, "connected": True, "live": True, "message": "2 von 3 anwesend"}

    # the phone falls asleep: still present until the waiting time is over, then away – reported once
    context.changes.clear()
    answers["192.0.2.40"] = "silent"
    clock.advance(120)
    await plugin.check_all()
    assert plugin.state_of(phone).is_present is True and context.changes == []
    clock.advance(200)
    await plugin.check_all()
    assert plugin.state_of(phone).is_present is False and plugin.state_of(tablet).is_present is False
    assert sorted(context.changes) == sorted([(network.device_id_of(phone), {"present": False}), (network.device_id_of(tablet), {"present": False})])
    await plugin.check_all()
    assert len(context.changes) == 2, "the same state was reported twice"

    # it answers again: present at the first answer
    context.changes.clear()
    answers["192.0.2.40"] = "refused"
    await plugin.check_all()
    assert context.changes == [(network.device_id_of(phone), {"present": True})]

    # the tile's endpoints
    listed = await call_route(plugin, "GET", "/targets")
    assert [(item["name"], item["present"]) for item in listed["targets"]] == [("Handy Anna", True), ("Laptop", True), ("Tablet", False)]
    assert listed["away_after_minutes"] == 5 and listed["targets"][0]["device_id"] == network.device_id_of(phone)
    checked = await call_route(plugin, "POST", "/targets/{key}/check", key=tablet.key)
    assert checked["answered"] is False and checked["present"] is False
    answers["192.0.2.42"] = "open"
    assert (await call_route(plugin, "POST", "/targets/{key}/check", key=tablet.key))["present"] is True
    assert (await call_route(plugin, "DELETE", "/targets/{key}", key=laptop.key)) == {"ok": True}
    assert [target.name for target in plugin.targets] == ["Handy Anna", "Tablet"]
    assert not plugin.remove_target("gibtsnicht")

    # a stored address that ComfyOS refuses is shown as a problem, never as "away"
    context.settings.set("targets", context.settings.get("targets") + [{"key": "ffff0000", "name": "Fremd", "host": "8.8.8.8", "port": 80},
                                                                       {"key": "x", "name": "kaputt"}, "junk"])
    await plugin.start()
    assert [target.name for target in plugin.targets] == ["Handy Anna", "Tablet", "Fremd"]      # invalid entries are skipped
    await asyncio.sleep(0.05)                                                                   # the first round of checks runs at once
    foreign = next(device for device in await plugin.devices() if device.name == "Fremd")
    assert foreign.online is False and "Heimnetz" in foreign.status_detail and foreign.state == {}
    restarted = {device.name: device for device in await plugin.devices()}
    assert restarted["Handy Anna"].state == {"present": True} and restarted["Tablet"].state == {"present": True}

    # after a restart a silent device is unknown first, so a restart never looks like someone leaving
    await plugin.stop()
    answers["192.0.2.40"] = "silent"
    context.changes.clear()
    await plugin.start()
    await asyncio.sleep(0.05)
    assert plugin.state_of(phone).is_present is None and not any(device_id == network.device_id_of(phone) for device_id, _ in context.changes)
    await plugin.stop()

    # the number of targets is limited
    for number in range(network.MAX_TARGETS - len(plugin.targets)):
        plugin.add_target({"name": f"Gerät {number}", "host": "192.0.2.50", "port": 80})
    try:
        plugin.add_target({"name": "Zu viel", "host": "192.0.2.50", "port": 80})
        raise AssertionError("accepted more targets than allowed")
    except PluginError:
        pass


asyncio.run(check_plugin())
print("2 presence: open and refused count as present, away only after the waiting time, unknown after a start, "
      "nothing outside the home network, endpoints, stored targets, limit")



# ---------------------------------------------------------------------------
# 3) computers: Wake on LAN
# ---------------------------------------------------------------------------
MAC = "02:00:5E:10:00:0A"
wake = network.wake


def refused(call: object, word: str) -> None:
    """Expect that a call raises PluginError with this word in its message."""
    try:
        call()
    except PluginError as error:
        assert word in str(error), (word, str(error))
        return
    raise AssertionError(f"not refused: {word}")


for spelling in (MAC, MAC.lower(), MAC.replace(":", "-"), MAC.replace(":", ""), f"  {MAC} "):
    assert wake.normalized_mac(spelling) == MAC, spelling
for bad_mac in ("", "02:00:5E:10:00", MAC + ":0B", "02:00-5E:10:00:0A", "02:00:5E:10:00:0G", "0200.5E10.000A", MAC + "\n0", "٠٢:00:5E:10:00:0A"):
    refused(lambda: wake.normalized_mac(bad_mac), "MAC-Adresse")
for shared_mac in ("FF:FF:FF:FF:FF:FF", "00:00:00:00:00:00", "01:00:5E:00:00:01"):
    refused(lambda: wake.normalized_mac(shared_mac), "keinem einzelnen")
packet = wake.magic_packet(MAC)
assert packet == bytes([255] * 6) + bytes([2, 0, 0x5E, 0x10, 0, 0x0A]) * 16 and len(packet) == 102


async def check_computers() -> None:
    """Wake a computer against a fake network and follow its state; nothing but the magic packet is sent."""
    network.WAKE_PAUSE_SECONDS = 0
    context = FakeContext("network", stream_handler=fake_network, udp=True)
    plugin = network.setup(context)
    clock = FakeClock()
    plugin.clock = clock
    answers["192.0.2.60"] = "silent"
    body = {"name": "PC", "host": "192.0.2.60", "port": 445, "wake": True, "mac": "02-00-5e-10-00-0a"}
    request = route_model(plugin)
    created = await call_route(plugin, "POST", "/targets", request=request(**body))
    computer = plugin.targets[0]
    device_id = network.device_id_of(computer)
    assert created["mac"] == MAC and created["answered"] is False and context.settings.get("targets")[0]["mac"] == MAC

    # silent: unknown at first, off after a few attempts – online all the time, never a problem
    device = (await plugin.devices())[0]
    assert device.kind == "computer" and "on" not in device.state and device.capabilities[0].writable
    context.changes.clear()
    for _ in range(network.OFF_AFTER_MISSES):
        await plugin.check_unsettled()
    assert context.changes == [(device_id, {"on": False, "wake": None})], context.changes
    device = (await plugin.devices())[0]
    assert device.online is True and device.status_detail is None and device.problems == [] and "present" not in device.state
    assert plugin.status()["message"] == "0 von 1 Computern an"
    attempts.clear()
    await plugin.check_unsettled()
    assert attempts == [], "a computer that is off is only asked at the normal pace"

    # switching off is refused, and nothing is sent
    for state in ({"on": False}, {"brightness": 10}, {}, {"on": 1}):
        try:
            await plugin.command(device_id, state, "test")
            raise AssertionError(f"accepted {state}")
        except PluginError as error:
            assert "nur aufwecken" in str(error)
    assert context.datagrams == []

    # waking: the packet goes out several times, only as a broadcast; "starting" until the first answer
    assert await plugin.command(device_id, {"on": True}, "test") == {"on": False, "wake": "starting"}
    channel = context.datagrams[0]
    assert channel.broadcast and channel.closed and channel.sent == [(packet, ("255.255.255.255", 9))] * network.WAKE_PACKETS
    context.changes.clear()
    clock.advance(30)
    await plugin.check_unsettled()
    assert context.changes == [] and attempts == [("192.0.2.60", 445)], "a starting computer is asked more often"
    answers["192.0.2.60"] = "refused"
    await plugin.check_unsettled()
    assert context.changes == [(device_id, {"on": True, "wake": None})]
    assert await plugin.command(device_id, {"on": True}, "test") == {"on": True, "wake": None}, "already on: nothing starts"

    # one missed answer does not switch it off, several do
    answers["192.0.2.60"] = "silent"
    context.changes.clear()
    await plugin.check_all()
    assert plugin.state_of(computer).is_present is True and context.changes == []
    await plugin.check_unsettled()
    await plugin.check_unsettled()
    assert context.changes == [(device_id, {"on": False, "wake": None})]

    # it never answers: said once, and forgotten after a while
    context.changes.clear()
    context.events.clear()
    await plugin.command(device_id, {"on": True}, "test")
    clock.advance(network.WAKE_TIMEOUT_SECONDS - 1)
    await plugin.check_all()
    assert context.changes == []
    clock.advance(1)
    await plugin.check_all()
    await plugin.check_all()
    assert context.changes == [(device_id, {"on": False, "wake": "failed"})] and len(context.events) == 1
    assert "nicht geantwortet" in str(context.events[0])
    clock.advance(network.WAKE_FAILED_SECONDS)
    await plugin.check_all()
    assert context.changes[-1] == (device_id, {"on": False, "wake": None})

    # an entry changes its meaning: presence without a MAC address, a computer with one; the device id stays
    plain = await call_route(plugin, "PUT", "/targets/{key}", key=computer.key, request=request(**{**body, "wake": False}))
    assert plain["mac"] == "" and (await plugin.devices())[0].kind == "presence" and plain["device_id"] == device_id
    try:
        await plugin.command(device_id, {"on": True}, "test")
        raise AssertionError("woke a presence device")
    except PluginError:
        pass

    # an empty MAC address is looked up in the neighbour table once the computer was contacted
    with tempfile.TemporaryDirectory() as folder:
        plugin.neighbour_table = Path(folder) / "arp"
        head = "IP address       HW type     Flags       HW address            Mask     Device\n"
        plugin.neighbour_table.write_text(head + "192.0.2.60  0x1  0x0  00:00:00:00:00:00  *  eth0\n", encoding="ascii")
        blank = request(**{**body, "mac": " "})
        await expect_status(400, call_route(plugin, "PUT", "/targets/{key}", key=computer.key, request=blank))
        assert plugin.targets[0].mac == "", "a failed lookup changes nothing"
        plugin.neighbour_table.write_text(head + f"192.0.2.6  0x1  0x2  02:00:00:00:00:01  *  eth0\n192.0.2.60  0x1  0x2  {MAC.lower()}  *  eth0\n",
                                          encoding="ascii")
        found = await call_route(plugin, "PUT", "/targets/{key}", key=computer.key, request=blank)
        assert found["mac"] == MAC and (await plugin.devices())[0].kind == "computer"
        plugin.neighbour_table = Path(folder) / "missing"                       # Windows and macOS have no such file
        await expect_status(400, call_route(plugin, "POST", "/targets", request=blank))
    await expect_status(400, call_route(plugin, "POST", "/targets", request=request(**{**body, "host": "8.8.8.8"})))
    await expect_status(400, call_route(plugin, "POST", "/targets", request=request(**{**body, "mac": "keine"})))
    await expect_status(404, call_route(plugin, "PUT", "/targets/{key}", key="gibtsnicht", request=request(**body)))
    assert len(plugin.targets) == 1 and not any(host == "8.8.8.8" for host, _ in attempts)

    # entries from before Wake on LAN stay presences; a stored MAC address that is invalid drops the entry
    context.settings.set("targets", [{"key": "aaaa1111", "name": "Alt", "host": "192.0.2.61", "port": 80},
                                     {"key": "bbbb1111", "name": "Kaputt", "host": "192.0.2.62", "port": 80, "mac": "FF:FF:FF:FF:FF:FF"}])
    await plugin.start()
    assert [(target.name, target.is_computer) for target in plugin.targets] == [("Alt", False)]
    await plugin.stop()


async def check_overlaps() -> None:
    """Several wake-ups at once, and entries that change or vanish while something is under way."""
    network.WAKE_PAUSE_SECONDS = 0.001
    release = asyncio.Event()

    async def slow_network(host: str, port: int) -> tuple:
        """A host that answers only once ``release`` is set; every other one stays silent."""
        if host != "192.0.2.70":
            raise asyncio.TimeoutError()
        await release.wait()
        return memory_stream_pair()[0]

    context = FakeContext("network", stream_handler=slow_network, udp=True)
    plugin = network.setup(context)
    clock = FakeClock()
    plugin.clock = clock
    values = {"name": "PC", "host": "192.0.2.71", "port": 445, "mac": MAC}
    many = [plugin.add_target({**values, "mac": f"02:00:5E:10:01:{number:02X}"}) for number in range(6)]

    # one socket at a time, and the same computer is woken once however many people ask
    results = await asyncio.gather(*(plugin.command(network.device_id_of(target), {"on": True}, "test") for target in many + many))
    assert all(result == {"wake": "starting"} for result in results) and len(context.datagrams) == len(many), len(context.datagrams)
    clock.advance(network.WAKE_REPEAT_SECONDS)
    await plugin.command(network.device_id_of(many[0]), {"on": True}, "test")
    assert len(context.datagrams) == len(many) + 1, "a later wake-up sends again"

    # a corrected MAC address starts afresh; a new name does not
    plugin.change_target(many[0].key, {**values, "name": "Neu", "mac": many[0].mac})
    assert plugin.state_of(many[0]).wake == "starting"
    plugin.change_target(many[0].key, {**values, "mac": MAC})
    assert plugin.state_of(many[0]).wake is None

    # an answer that arrives after the address changed or the entry was deleted says nothing about the new entry
    for change in (lambda key: plugin.change_target(key, values), plugin.remove_target):
        release.clear()
        phone = plugin.add_target({"name": "Handy", "host": "192.0.2.70", "port": 80})
        context.changes.clear()
        attempt = asyncio.create_task(plugin.check(phone))
        await asyncio.sleep(0)
        change(phone.key)
        release.set()
        assert await attempt is True and context.changes == [], context.changes
        assert phone.key not in plugin._states or plugin.state_of(phone).is_present is None

    # deleted while the packets go out: no state is left behind
    clock.advance(network.WAKE_REPEAT_SECONDS)
    waking = asyncio.create_task(plugin.command(network.device_id_of(many[1]), {"on": True}, "test"))
    await asyncio.sleep(0)
    plugin.remove_target(many[1].key)
    try:
        await waking
        raise AssertionError("woke an entry that is gone")
    except PluginError as error:
        assert "gelöscht" in str(error)
    assert many[1].key not in plugin._states and all(channel.closed for channel in context.datagrams)

    # a foreign address is named as the reason, not the MAC address that cannot be found
    try:
        await plugin.find_mac("8.8.8.8", 445)
        raise AssertionError("looked up a foreign address")
    except PluginError as error:
        assert "nicht im Heimnetz" in str(error)


def route_model(plugin: network.NetworkPlugin) -> type:
    """Return the request model of the tile's form."""
    route = next(route for route in plugin.routes().routes if route.path == "/targets" and "POST" in route.methods)
    return route.body_field.field_info.annotation


async def expect_status(status: int, call: object) -> None:
    """Expect that an endpoint answers with this HTTP error."""
    try:
        await call
    except HTTPException as error:
        assert error.status_code == status, (status, error.detail)
        return
    raise AssertionError(f"no error {status}")


asyncio.run(check_computers())
asyncio.run(check_overlaps())
print("3 computers: MAC spellings, magic packet only as a broadcast, off is no fault, starting/failed with their times, "
      "never switched off, MAC lookup, old entries")

print("ALL NETWORK PLUGIN TESTS OK")
