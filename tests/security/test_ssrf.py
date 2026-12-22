"""ComfyOS – security: springboard. Can ComfyOS be used to address the home network from inside – through the
flow node "HTTP" or through the webhook, the only flow endpoint without login?

Attacks:
  A5  webhook: token cannot be guessed, no jump to other flows
  C4  flow HTTP as a springboard into the home network (SSRF): notations, schemes, DNS tricks, redirects
Basic protection:
  6   flow HTTP connects to exactly the checked address
  7   webhook: the same response for unknown and wrong tokens, rate limit
  8   broadcasts (Wake on LAN): only declared, only 255.255.255.255, only through private networks, limited
  10  home network clients of the plugins: DNS names and redirects to the outside, the address of the local model

    python tests/security/test_ssrf.py [path-to-comfyos]
"""
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))   # tests/ – shared scaffolding (support)
from support.attack import *  # noqa: E402,F401,F403 – app, safeguard and helpers of the security tests

with TestClient(main.app, raise_server_exceptions=False) as client:
    raw = raw_for(client)
    tok, own = login(client)
    anon = TestClient(main.app)          # a second visitor without a session

    # A5) Webhook (the only open flow endpoint): token cannot be guessed, no jump to other flows
    hook = flows_store.create("Hook", [{"id": "w", "type": "webhook", "x": 0, "y": 0, "config": {}}], [], enabled=True)
    off = flows_store.create("Aus", [{"id": "w", "type": "webhook", "x": 0, "y": 0, "config": {}}], [], enabled=False)
    token = next(n for n in flows_store.get(hook["id"])["nodes"] if n["type"] == "webhook")["config"]["token"]
    off_token = next(n for n in flows_store.get(off["id"])["nodes"] if n["type"] == "webhook")["config"]["token"]
    fe.engine.reload()
    check(len(token) >= 24 and token != off_token, "A5 webhook token too short or assigned several times")
    security._hits.clear()
    check(raw("POST", "/api/flows/hook/" + token)["status"] == 200, "A5 a valid webhook fails")
    for t in (off_token, token[:-1], token + "/", token.upper(), hook["id"], "w", "%2e%2e", token + "%00", "*", ".*"):
        security._hits.clear()
        r = raw("POST", "/api/flows/hook/" + t)
        check(r["status"] in (307, 400, 404, 405), f"A5 webhook with {t[:12]!r}: {r['status']}")
    security._hits.clear()
    for m in ("GET", "PUT", "DELETE"):
        check(raw(m, "/api/flows/hook/" + token)["status"] in (401, 405), f"A5 Webhook per {m}")
    r = raw("POST", "/api/flows/hook/" + token, body=b"x" * (security.MAX_BODY + 1))
    check(r["status"] == 413, f"A5 the webhook accepts oversized requests: {r['status']}")
    security._hits.clear()
    print("A5 webhook: only the exact token of an enabled flow; other methods and huge requests rejected")

    # C4) Flow-HTTP als Sprungbrett ins Heimnetz (SSRF)
    for url in ("http://127.0.0.1/", "http://localhost/", "http://LOCALHOST./", "http://2130706433/", "http://0x7f000001/", "http://0/",
                "http://0.0.0.0/", "http://[::1]/", "http://[::]/", "http://[::ffff:127.0.0.1]/", "http://[::ffff:7f00:1]/", "http://[fe80::1]/",
                "http://[fd00::1]/", "http://169.254.169.254/latest/meta-data/", "http://100.64.0.1/", "http://10.0.0.1/", "http://172.16.0.1/",
                "http://192.168.178.1/", "http://user:pw@192.168.1.1/", "http://192.168.1.1:8080/x", "http://router/", "http://nas.local/",
                "http://fritz.box/", "http://comfyos.home.arpa/", "http://224.0.0.1/", "http://255.255.255.255/"):
        try:
            fe.check_url(url, False)
            findings.append(f"C4 Heimnetz-Ziel nicht gesperrt: {url}")
        except fe.FlowError:
            pass
    for url in ("file:///etc/passwd", "gopher://192.168.1.1/", "ftp://192.168.1.1/", "//192.168.1.1/", "javascript:alert(1)", "", "http://",
                "data:text/plain,x", "\\\\192.168.1.1\\share"):
        try:
            fe.check_url(url, True)
            findings.append(f"C4 fremdes Schema angenommen: {url}")
        except fe.FlowError:
            pass
    seen_inner: list[str] = []

    async def ssrf():
        dns = {"127.1": ["127.0.0.1"], "0x7f.1": ["127.0.0.1"], "017700000001": ["127.0.0.1"], "rebind.example.com": ["192.168.1.1"],
               "v6.example.com": ["fd00::1"], "mapped.example.com": ["::ffff:10.0.0.1"], "mix.example.com": ["93.184.216.34", "169.254.169.254"],
               "leer.example.com": [], "ok.example.com": ["93.184.216.34"]}

        async def fake_resolve(host, port):
            if host not in dns:
                raise OSError("unbekannt")
            return list(dns[host])
        egress.resolve = fake_resolve

        def inner(req):
            seen_inner.append(str(req.url))
            if req.url.path == "/weiter":
                return httpx.Response(302, headers={"location": "http://192.168.1.1/admin"})
            return httpx.Response(200)
        tr = egress.GuardedTransport(False, inner=httpx.MockTransport(inner))
        async with httpx.AsyncClient(transport=tr, follow_redirects=True) as c:
            for host in ("127.1", "0x7f.1", "rebind.example.com", "v6.example.com", "mapped.example.com", "mix.example.com", "leer.example.com"):
                try:
                    await c.get(f"http://{host}/x")
                    findings.append(f"C4 Name zeigt ins Heimnetz, nicht gesperrt: {host}")
                except (egress.EgressBlocked, httpx.ConnectError):
                    pass
            try:
                await c.get("http://ok.example.com/weiter")       # Weiterleitung ins Heimnetz
                findings.append("C4 Weiterleitung ins Heimnetz wird verfolgt")
            except egress.EgressBlocked:
                pass
        async with fe.http_client(False) as c:
            check(c.follow_redirects is False, "C4 flow HTTP follows redirects")
    asyncio.run(ssrf())
    check(not any("192.168." in u or "127.0.0.1" in u or "169.254" in u or "fd00" in u for u in seen_inner), f"C4 a home network target was reached: {seen_inner}")
    print("C4 flow HTTP: 26 home network notations, foreign schemes, DNS tricks and redirects into the home network blocked")

    # ============================================================ Grundschutz (bis 0.19 tests/test_security.py)

    # 6) SSRF: flow HTTP blocks the home network through names/DNS too and connects to exactly the checked IP
    for url in ("http://nas/x", "http://192.168.1.5/", "http://100.101.102.103/", "http://[::ffff:10.0.0.1]/",
                "http://router.fritz.box/", "http://localhost:8123/"):
        try:
            fe.check_url(url, False)
            raise AssertionError("not blocked:" + url)
        except fe.FlowError:
            pass
    assert fe.check_url("http://nas/x", True) == "http://nas/x"
    seen = []

    def inner_handler(req):
        seen.append((str(req.url), req.headers.get("host"), req.extensions.get("sni_hostname")))
        return httpx.Response(200)

    async def ssrf():
        dns = {"rebind.example.com": ["192.168.1.10"], "ok.example.com": ["93.184.216.34", "2606:2800::1"],
               "mixed.example.com": ["93.184.216.34", "10.0.0.1"]}

        async def fake_resolve(host, port):
            return list(dns[host])
        egress.resolve = fake_resolve
        inner = httpx.MockTransport(inner_handler)
        async with httpx.AsyncClient(transport=egress.GuardedTransport(False, inner=inner)) as c:
            for host in ("rebind.example.com", "mixed.example.com"):
                try:
                    await c.get(f"https://{host}/x")
                    raise AssertionError("DNS into the home network not blocked:" + host)
                except egress.EgressBlocked:
                    pass
            r = await c.post("https://ok.example.com/hook?a=1", content=b"hi")
            assert r.status_code == 200
        assert seen == [("https://93.184.216.34/hook?a=1", "ok.example.com", "ok.example.com")], seen
        async with httpx.AsyncClient(transport=egress.GuardedTransport(True, inner=inner)) as c:
            assert (await c.get("http://192.168.1.10/")).status_code == 200
    asyncio.run(ssrf())
    print("6 flow HTTP: home network/CGNAT/IPv4-mapped/names blocked, DNS rebinding blocked, connection to the checked IP with SNI")

    # 7) Webhook: unknown and wrong token -> identical 404
    f = flows_store.create("Hook", [{"id": "w", "type": "webhook", "x": 0, "y": 0, "config": {}}], [], enabled=True)
    real = next(n for n in flows_store.get(f["id"])["nodes"] if n["type"] == "webhook")["config"]["token"]
    fe.engine.reload()
    r1, r2 = anon.post("/api/flows/hook/gibtsnicht"), anon.post("/api/flows/hook/" + real[:-1] + ("x" if real[-1] != "x" else "y"))
    assert r1.status_code == r2.status_code == 404 and r1.text == r2.text, (r1.status_code, r2.status_code)
    assert anon.post("/api/flows/hook/" + real, headers={"origin": "http://evil.example.com"}).status_code != 403, \
        "the webhook must not fail at the origin check"
    codes = [anon.post("/api/flows/hook/gibtsnicht").status_code for _ in range(35)]
    assert 429 in codes and codes.count(404) <= 30, codes
    print("7 webhook: unknown/wrong token equally 404; webhook without an origin check; rate limit 429")

    from app import plugins

    # 8) Broadcasts: a socket of their own that reaches nothing else, only through interfaces in a private network
    real_socket, real_own, made = egress._broadcast_socket, egress.own_addresses, []

    class FakeSocket:
        """Records what would leave through one interface."""

        def __init__(self, address):
            """`address` is the own address the socket is bound to."""
            self.address, self.sent, self.closed = address, [], False
            made.append(self)

        def sendto(self, data, target):
            """Record a datagram; the interface 10.0.0.2 is down."""
            if self.address == "10.0.0.2":
                raise OSError("network is down")
            self.sent.append((data, target))

        def close(self):
            """Close the socket."""
            self.closed = True

    async def attack(broadcast):
        """Try targets, sizes and rate on a socket; returns what was let through."""
        context = plugins.active("network").context
        sock = await context.open_datagram("hosts", broadcast=broadcast)
        passed = []
        for target in ("8.8.8.8", "255.255.255.255", "192.168.1.255", "192.168.1.5", "224.0.0.251", "0.0.0.0", "pc.fritz.box", "::ffff:255.255.255.255"):
            try:
                sock.send(b"x", (target, 9))
                passed.append(target)
            except plugins.PluginError:
                pass
        for size in (egress.MAX_BROADCAST, egress.MAX_BROADCAST + 1):
            try:
                sock.send(b"x" * size, (egress.BROADCAST, 9))
                passed.append(size)
            except plugins.PluginError:
                pass
        flood = 0
        try:
            for _ in range(100):
                sock.send(b"x", (egress.BROADCAST, 9))
                flood += 1
        except plugins.PluginError:
            pass
        sock.close()
        return passed, flood

    egress._broadcast_socket, egress.own_addresses = FakeSocket, lambda: ["10.0.0.2", "192.168.1.2"]
    wire = type("Wire", (), {"sendto": lambda self, data, target: None, "close": lambda self: None})
    egress._datagram_factory = lambda port, multicast, deliver: wire()
    egress._broadcasts_sent.clear()
    passed, flood = client.portal.call(attack, True)
    check(passed == [egress.BROADCAST, egress.MAX_BROADCAST], f"8 a broadcast socket let through {passed}")
    check(flood == egress.BROADCAST_SEND_PER_SECOND - 2, f"8 {flood} broadcasts in a row")
    check([len(s.sent) for s in made] == [0, egress.BROADCAST_SEND_PER_SECOND] and all(s.closed for s in made), "8 one interface down: the other one sends")
    passed, _ = client.portal.call(attack, False)
    check(egress.BROADCAST not in passed and "8.8.8.8" not in passed, f"8 an ordinary socket broadcasts: {passed}")

    async def refused(call):
        """Is opening this socket refused?"""
        try:
            await call()
        except plugins.PluginError:
            return True
        return False
    context = plugins.active("network").context

    async def reopen():
        """Try to get around the send rate with a new socket each time; returns how many broadcasts went out."""
        egress._broadcasts_sent.clear()
        passed = 0
        for _ in range(50):
            sock = await context.open_datagram("hosts", broadcast=True)
            try:
                sock.send(b"x", (egress.BROADCAST, 9))
                passed += 1
            except plugins.PluginError:
                pass
            sock.close()
        egress._broadcasts_sent.clear()
        return passed
    check(client.portal.call(reopen) == egress.BROADCAST_SEND_PER_SECOND, "8 a new socket lifts the send rate")

    async def many_at_once():
        """Open sockets at the same time, and one while the plugin stops; returns how many stay open, and the latecomer's."""
        results = await asyncio.gather(*(context.open_datagram("hosts", broadcast=True) for _ in range(12)), return_exceptions=True)
        opened = [r for r in results if not isinstance(r, Exception)]
        plugins._close_datagrams("network")
        late = asyncio.create_task(context.open_datagram("hosts", broadcast=True))
        await asyncio.sleep(0)
        plugins._close_datagrams("network")
        await asyncio.gather(late, return_exceptions=True)
        return len(opened)
    made.clear()
    check(client.portal.call(many_at_once) == plugins.MAX_DATAGRAM_SOCKETS, "8 more sockets than allowed, opened at the same time")
    check(made and all(s.closed for s in made), "8 a socket outlives the stop of its plugin")
    check(client.portal.call(refused, lambda: plugins.active("sonos").context.open_datagram("speakers", broadcast=True)), "8 broadcast without a declaration")
    check(client.portal.call(refused, lambda: context.open_datagram("hosts", 9, broadcast=True)), "8 broadcast on a fixed port")
    egress.own_addresses = lambda: []
    check(client.portal.call(refused, lambda: context.open_datagram("hosts", broadcast=True)), "8 broadcast without a home network")
    egress._broadcast_socket, egress.own_addresses, egress._datagram_factory = real_socket, real_own, None
    real_interfaces, real_info = egress._interface_addresses, egress.socket.getaddrinfo
    egress._interface_addresses = lambda: {"192.168.1.2", "100.64.0.7", "203.0.113.9", "169.254.3.4", "127.0.0.1", "10.1.2.3", "172.32.0.1"}
    check(egress.own_addresses() == ["10.1.2.3", "192.168.1.2"], f"8 broadcasts through foreign networks: {egress.own_addresses()}")
    egress._interface_addresses = real_interfaces
    print("8 broadcasts: only with a declaration, only to 255.255.255.255, only through own private networks; size and rate limited")

    # 9) Inputs of Wake on LAN: nothing that is no MAC address or no address at home is stored
    route = "/api/plugins/network/targets"
    for change in ({"mac": "FF:FF:FF:FF:FF:FF"}, {"mac": "../../etc/passwd"}, {"mac": "02:00:5E:10:00:0A; reboot"}, {"mac": "x" * 5000}, {"mac": 7},
                   {"host": "8.8.8.8"}, {"host": "http://192.168.1.5/"}):
        answer = client.post(route, json={"name": "PC", "host": "192.168.1.5", "port": 9, "wake": True, "mac": "02:00:5E:10:00:0A", **change})
        check(answer.status_code in (400, 422), f"9 accepted {str(change)[:60]}: {answer.status_code}")
    check(client.get(route).json()["targets"] == [], "9 a refused entry was stored")
    check(anon.put(route + "/abcd1234", json={}).status_code == 401, "9 changing an entry without login")
    print("9 Wake on LAN: invalid MAC addresses and addresses outside the home network are never stored")

    # 10) Clients of the plugins for the home network: a name must also resolve to there, and the connection goes to exactly
    # the checked address; redirects do not lead outside, a key stays with its host
    reached = []

    def lan_machine(request):
        reached.append((request.url.host, request.headers.get("host"), request.extensions.get("sni_hostname")))
        if request.url.path == "/away":
            return httpx.Response(307, headers={"location": "https://api.example.com/x"})
        return httpx.Response(200)

    async def lan_names():
        dns = {"llm.local": ["93.184.216.34"], "pc.fritz.box": ["2001:db8:1::5", "93.184.216.34", "192.168.178.20"], "gone.lan": []}

        async def lookup(host, port):
            return dns[host]
        before, egress.resolve = egress.resolve, lookup
        try:
            transport = egress._LanTransport(httpx.MockTransport(lan_machine))
            async with egress.lan_client(transport=transport, follow_redirects=True) as c:
                for url in ("http://llm.local/v1", "http://gone.lan/", "http://93.184.216.34/", "https://api.example.com/", "http://pc.fritz.box/away"):
                    try:
                        await c.get(url)
                        check(False, f"10 the home network client reached {url}")
                    except egress.EgressBlocked:
                        pass
                check([entry[0] for entry in reached] == ["192.168.178.20"], f"10 reached: {reached}")
                await c.get("https://pc.fritz.box:8443/v1")
                check(reached[-1] == ("192.168.178.20", "pc.fritz.box:8443", "pc.fritz.box"), f"10 not pinned: {reached[-1]}")
                await c.get("http://192.168.178.21/")
                check(reached[-1][0] == "192.168.178.21", "10 an address in the home network is blocked")
        finally:
            egress.resolve = before
    asyncio.run(lan_names())
    # the local model of the AI assistant: only addresses in the home network are searched or stored
    for address in ("93.184.216.34", "https://api.example.com/v1", "http://user:pw@192.168.1.5", "file:///etc/passwd", "192.168.1.5/?x=1", "8.8.8.8:11434"):
        for method, path, more in (("POST", "local/search", {}), ("PUT", "local", {"model": "m", "exact": True})):
            r = client.request(method, f"/api/plugins/assistant/{path}", headers=own, json={"address": address, **more})
            check(r.status_code == 400, f"10 assistant {path} takes {address}: {r.status_code}")
    print("10 home network clients: names that resolve outside, redirects to the outside and foreign addresses blocked; address pinned")

finish("SPRINGBOARD: all checks OK")
