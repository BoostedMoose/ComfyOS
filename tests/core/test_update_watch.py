"""ComfyOS – notice of a new version (since 0.40.2): the daily search is off by default, asks GitHub only when
switched on, remembers what it finds, sends one push per version and stays out of the demo.

    python tests/core/test_update_watch.py [path-to-comfyos]

Checked without internet: the search goes against a replaced `updater.check_github`, the push against a replaced
`push.send_all`.
"""
import asyncio
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))   # tests/ – shared scaffolding (support)
from support import boot  # noqa: E402

ROOT, tmp = boot.isolate("update_watch")

from app import auth, demo, main, push, update_watch as uw, updater  # noqa: E402
from app.paths import app_version  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

asked: list[float] = []
pushed: list[tuple[str, str, str]] = []
answer = {"version": "999.1.0"}


def fake_check() -> dict:
    """Stands in for the request to GitHub: counts it and answers with `answer` (or fails, if that is an error)."""
    asked.append(time.time())
    if isinstance(answer.get("error"), Exception):
        raise answer["error"]
    return dict(answer)


async def fake_push(title: str, body: str, url: str = "/#flow", skip=None) -> dict:
    """Stands in for the push: notes what would have gone out."""
    pushed.append((title, body, url))
    return {"sent": 1, "failed": 0, "removed": 0}


updater.check_github = fake_check
push.send_all = fake_push

# 1) off by default: nothing known, a round asks nobody
assert uw.view() == {"auto": False, "checked": 0.0, "available": None} and uw.hint() is None
asyncio.run(uw.check())
assert asked == [] and not uw.UPDATE_FILE.exists(), asked
print("1 off by default: no hint, no file, a round asks nobody")

# 2) unreadable content gives the default; versions are checked
assert uw.clean({"version": 7, "auto": True}) == uw.clean(None) == {"version": 1, "auto": False, "checked": 0.0, "latest": None, "pushed": None}
assert uw.clean({"version": 1, "auto": "yes", "checked": True, "latest": "<b>", "pushed": "v1.2.3"}) == \
    {"version": 1, "auto": False, "checked": 0.0, "latest": None, "pushed": "1.2.3"}
print("2 the file is checked: foreign content gives the default")

# 3) switched on through the route: searches, remembers, one push per version – never a second one
with TestClient(main.app) as client:
    client.cookies.set(auth.COOKIE, auth.create_session("pytest"))
    assert client.post("/api/update/auto", json={"on": "vielleicht"}).status_code in (400, 422)
    assert client.post("/api/update/auto", json={"on": True}).json()["auto"] is True
    for _ in range(100):                      # the search right after switching on runs in the background
        if pushed:
            break
        time.sleep(0.05)
    assert len(asked) == 1 and pushed == [("ComfyOS", "ComfyOS 999.1.0 ist verfügbar.", "/#settings?show=update")], (asked, pushed)
    assert client.get("/api/update").json()["watch"]["available"] == "999.1.0"
    assert client.get("/api/overview").json()["update"] == {"version": "999.1.0"}
    egr = {c["id"]: c for c in client.get("/api/system/egress").json()["connections"]}
    assert egr["updates"]["state"] == "on", egr["updates"]
    asyncio.run(uw.check())
    assert len(asked) == 2 and len(pushed) == 1, (asked, pushed)
    answer["version"] = "999.2.0"
    asyncio.run(uw.check())
    assert len(pushed) == 2 and uw.hint() == {"version": "999.2.0"}, pushed
    print("3 switched on: one search, the hint for the home page, one push per new version")

    # 4) the installed version is no news; a search by hand records too, without a push
    answer["version"] = app_version()
    assert client.get("/api/update/github").status_code == 200
    assert uw.hint() is None and len(pushed) == 2
    answer["version"] = "999.3.0"
    assert client.get("/api/update/github").status_code == 200
    assert uw.hint() == {"version": "999.3.0"} and len(pushed) == 2, pushed
    print("4 nothing newer – no hint; a search by hand is remembered, without a push")

    # 5) a failed search keeps what is known and waits RETRY; the loop only searches when a day has passed
    answer["error"] = updater.UpdateError("offline")
    before = len(asked)
    asyncio.run(uw.check())
    data = uw._load()
    assert len(asked) == before + 1 and data["latest"] == "999.3.0" and 0 < time.time() - data["checked"] - (uw.DAY - uw.RETRY) < 60, data
    answer.pop("error")
    print("5 a failed search keeps the known version and is tried again later")

    # 6) the demo sees nothing and changes nothing
    token = demo._flag.set(True)
    try:
        assert uw.hint() is None and uw.view() == {"auto": False, "checked": 0.0, "available": None}
        assert uw.record("999.9.0") is None
    finally:
        demo._flag.reset(token)
    assert uw.hint() == {"version": "999.3.0"}
    print("6 in the demo: no hint, nothing remembered")

    # 7) switched off: a round asks nobody again
    assert client.post("/api/update/auto", json={"on": False}).json()["auto"] is False
    before = len(asked)
    asyncio.run(uw.check())
    assert len(asked) == before
    print("7 switched off again: no request")

print("OK")
