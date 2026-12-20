"""Pinboard ("Pinnwand", data/memos.json, since 0.35): boards with notes, lists, Kanban columns and shopping lists for the
household – messages to each other or private notes behind a PIN.

    { "version": 1,
      "rev": 17,                                        # counts every change – pages reload when it moves on
      "folders": [ {"id": "f1a2b3c4d5", "name": "Familie"} ],
      "boards": [ { "id": "b1a2b3c4d5", "name": "Einkauf",
                    "folder": "",                       # id of its folder, "" = without a folder
                    "layout": "shopping",               # list | kanban | notes | shopping (LAYOUTS)
                    "notify": true,                     # new entries as a push message (Pro, devices with push)
                    "columns": [ {"id": "c1a2b3c4d5", "name": "Offen"} ],   # Kanban – kept when the layout changes
                    "recent": ["Milch", "Eier"],        # what was put on a shopping list lately (suggestions)
                    "cards": [ { "id": "n1a2b3c4d5", "title": "", "text": "Milch",
                                 "col": "",              # column of the Kanban layout ("" = the first)
                                 "done": false, "pinned": false,
                                 "color": "",            # "" or s1…s8 (the series colours of the interface)
                                 "due": "",              # "" or YYYY-MM-DD
                                 "created": 1.8e9, "updated": 1.8e9,
                                 "dev": "k3j9x2",        # random mark of the browser that wrote it last (no person)
                                 "lock": {"salt", "nonce", "data"} } ] } ],   # private note (below)
      "devices": { "k3j9x2": {"sub": "<push subscription id>", "push": false} } }

**No persons.** ComfyOS has one password and no users (decision of the operator for 0.35): an entry carries no author,
only the random mark `dev` of the browser that wrote it, so that a page counts only what *others* added as new, and a
push message never goes back to the device it came from.

**Private notes** carry `lock` instead of a text: the text is encrypted with AES-GCM under a key derived from the PIN
(PBKDF2-SHA256, `ITERATIONS`, own salt per note). Without the PIN nobody reads it – not the interface, not a backup, not
this file; a forgotten PIN cannot be recovered (only the note deleted). The title stays readable. Wrong PINs are slowed
down per note like a login (`FAILS_PER_LOCK`, doubling pause). The PIN itself is never stored, logged or sent back.

Nothing is converted: a file with another `version` counts as outdated – the interface says so and starts empty; the
next change replaces it (rule "no conversion of old data", like widgets_store).
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import secrets
import threading
import time
from typing import Any

from . import jsonfile
from .paths import DATA_DIR, ensure_dirs

MEMOS_FILE = DATA_DIR / "memos.json"
VERSION = 1
LAYOUTS = ("list", "kanban", "notes", "shopping")
COLORS = ("", "s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8")
MAX_FOLDERS = 20
MAX_BOARDS = 40
MAX_CARDS = 200                 # per board
MAX_COLUMNS = 8
MAX_RECENT = 30
MAX_DEVICES = 20                # browsers that told which push subscription is theirs
MAX_NAME = 40
MAX_TITLE = 80
MAX_TEXT = 1000
MAX_ADD = 30                    # entries added in one go (a pasted shopping list)
PIN_LEN = (4, 32)
ITERATIONS = 200_000
FAILS_PER_LOCK, LOCK_BASE, LOCK_MAX = 5, 60, 3600
KANBAN_START = ("Offen", "In Arbeit", "Erledigt")

_ID = re.compile(r"^[A-Za-z0-9_-]{1,24}$")
_DEV = re.compile(r"^[a-z0-9]{4,16}$")
_DUE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_lock = threading.Lock()
_pin_lock = threading.Lock()          # PIN attempts one after another (_open)
_fails: dict[str, list[float]] = {}   # card id -> [failed attempts, blocked until, number of blocks]


class MemoError(ValueError):
    """A change that cannot be made – the text is meant for the user. `status` is the HTTP status of the route."""
    def __init__(self, message: str, status: int = 400):
        """Text for the user and the status the route answers with."""
        super().__init__(message)
        self.status = status


# ---------------------------------------------------------------- checking
def new_id(prefix: str) -> str:
    """Fresh id for a folder ("f"), board ("b"), column ("c") or card ("n")."""
    return prefix + secrets.token_hex(5)


def valid_id(value: Any) -> bool:
    """Is it an id by the fixed pattern (also for the link of a load in the floor plan)?"""
    return isinstance(value, str) and bool(_ID.match(value))


def valid_dev(value: Any) -> bool:
    """Is it the random mark of a browser?"""
    return isinstance(value, str) and bool(_DEV.match(value))


def _name(value: Any, limit: int = MAX_NAME) -> str:
    """One line: single spaces, cut to `limit`."""
    return " ".join(str(value or "").split())[:limit]


def _text(value: Any) -> str:
    """Text of a note: line breaks stay, at most two empty lines in a row, no spaces at the ends, cut to MAX_TEXT."""
    text = str(value or "").replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()[:MAX_TEXT]


def _num(value: Any, default: float = 0.0) -> float:
    """A time stamp or 0 for everything that is not a finite number."""
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value != value or abs(value) > 1e11:
        return default
    return float(value)


def _due(value: Any) -> str:
    """A date as YYYY-MM-DD or ""."""
    if not isinstance(value, str) or not _DUE.match(value):
        return ""
    try:
        time.strptime(value, "%Y-%m-%d")
    except ValueError:
        return ""
    return value


def _lockbox(raw: Any) -> dict[str, str] | None:
    """The encrypted part of a private note, checked for form only (it can only be read with the PIN)."""
    if not isinstance(raw, dict):
        return None
    salt, nonce, data = raw.get("salt"), raw.get("nonce"), raw.get("data")
    if not (isinstance(salt, str) and re.fullmatch(r"[0-9a-f]{32}", salt) and isinstance(nonce, str)
            and re.fullmatch(r"[0-9a-f]{24}", nonce) and isinstance(data, str) and 0 < len(data) <= 8000
            and re.fullmatch(r"[A-Za-z0-9+/=]+", data)):
        return None
    return {"salt": salt, "nonce": nonce, "data": data}


def _card(raw: Any, columns: list[dict], seen: set[str]) -> dict[str, Any] | None:
    """One entry, checked and limited; None if it is no object."""
    if not isinstance(raw, dict):
        return None
    cid = raw.get("id") if valid_id(raw.get("id")) and raw.get("id") not in seen else new_id("n")
    seen.add(cid)
    cols = {c["id"] for c in columns}
    card: dict[str, Any] = {"id": cid, "title": _name(raw.get("title"), MAX_TITLE), "text": _text(raw.get("text")),
                            "col": raw.get("col") if raw.get("col") in cols else "",
                            "done": raw.get("done") is True, "pinned": raw.get("pinned") is True,
                            "color": raw.get("color") if raw.get("color") in COLORS else "",
                            "due": _due(raw.get("due")), "created": _num(raw.get("created")),
                            "updated": _num(raw.get("updated")), "dev": raw.get("dev") if valid_dev(raw.get("dev")) else ""}
    box = _lockbox(raw.get("lock"))
    if box:
        card["text"] = ""
        card["lock"] = box
    return card


def _columns(raw: Any) -> list[dict[str, str]]:
    """Columns of the Kanban layout: unique ids, a name each, at most MAX_COLUMNS."""
    out, seen = [], set()
    for c in raw if isinstance(raw, list) else []:
        if not isinstance(c, dict) or len(out) >= MAX_COLUMNS:
            continue
        cid = c.get("id") if valid_id(c.get("id")) and c.get("id") not in seen else new_id("c")
        seen.add(cid)
        out.append({"id": cid, "name": _name(c.get("name")) or f"Spalte {len(out) + 1}"})
    return out


def _board(raw: Any, folders: set[str], seen: set[str], cards_seen: set[str]) -> dict[str, Any] | None:
    """One board, checked and limited; None if it is no object."""
    if not isinstance(raw, dict):
        return None
    bid = raw.get("id") if valid_id(raw.get("id")) and raw.get("id") not in seen else new_id("b")
    seen.add(bid)
    columns = _columns(raw.get("columns"))
    layout = raw.get("layout") if raw.get("layout") in LAYOUTS else "list"
    if layout == "kanban" and not columns:
        columns = _columns([{"name": n} for n in KANBAN_START])
    recent = []
    for item in raw.get("recent") if isinstance(raw.get("recent"), list) else []:
        word = _name(item, MAX_TITLE)
        if word and word.lower() not in (r.lower() for r in recent) and len(recent) < MAX_RECENT:
            recent.append(word)
    cards = [c for c in (_card(x, columns, cards_seen) for x in (raw.get("cards") if isinstance(raw.get("cards"), list) else [])[:MAX_CARDS]) if c]
    return {"id": bid, "name": _name(raw.get("name")) or "Pinnwand",
            "folder": raw.get("folder") if raw.get("folder") in folders else "",
            "layout": layout, "notify": raw.get("notify") is not False,
            "columns": columns, "recent": recent, "cards": cards}


def clean(raw: Any) -> dict[str, Any]:
    """The whole document, checked and limited (what is stored and what loading gives)."""
    raw = raw if isinstance(raw, dict) else {}
    folders, fseen = [], set()
    for f in raw.get("folders") if isinstance(raw.get("folders"), list) else []:
        if isinstance(f, dict) and len(folders) < MAX_FOLDERS:
            fid = f.get("id") if valid_id(f.get("id")) and f.get("id") not in fseen else new_id("f")
            fseen.add(fid)
            folders.append({"id": fid, "name": _name(f.get("name")) or "Ordner"})
    bseen: set[str] = set()
    cseen: set[str] = set()
    boards = [b for b in (_board(x, fseen, bseen, cseen) for x in (raw.get("boards") if isinstance(raw.get("boards"), list) else [])[:MAX_BOARDS]) if b]
    devices: dict[str, dict[str, Any]] = {}
    for dev, d in (raw.get("devices") if isinstance(raw.get("devices"), dict) else {}).items():
        if valid_dev(dev) and isinstance(d, dict) and len(devices) < MAX_DEVICES:
            devices[dev] = {"sub": str(d.get("sub") or "")[:24], "push": d.get("push") is not False}
    rev = int(_num(raw.get("rev")))
    return {"version": VERSION, "rev": max(0, rev), "folders": folders, "boards": boards, "devices": devices}


# ---------------------------------------------------------------- file
def outdated() -> bool:
    """Is there a file in a format this version does not read (another `version`)? It is neither converted nor shown."""
    data = jsonfile.read(MEMOS_FILE, {})
    return bool(data) and data.get("version") != VERSION


def _load() -> dict[str, Any]:
    """Content of memos.json, checked. A missing, unreadable or outdated file gives an empty pinboard."""
    data = jsonfile.read(MEMOS_FILE, {})
    if data.get("version") != VERSION:
        return clean({})
    return clean(data)


def _save(data: dict[str, Any]) -> None:
    """Write memos.json atomically, as it is (`change` moves `rev` on). Private: notes are nobody else's business."""
    ensure_dirs()
    jsonfile.write(MEMOS_FILE, data, private=True)


def view_card(c: dict[str, Any]) -> dict[str, Any]:
    """An entry for the interface: a private note without its encrypted part and with an empty text."""
    out = {k: v for k, v in c.items() if k != "lock"}
    if "lock" in c:
        out["locked"] = True
        out["text"] = ""
    return out


def view(data: dict[str, Any] | None = None, dev: str = "") -> dict[str, Any]:
    """The pinboard for the interface: folders, boards with their entries (private ones without text), the state of
    this browser (`me`: push on, its subscription known) – never the marks of the other browsers."""
    data = data if data is not None else get()
    me = data["devices"].get(dev) if valid_dev(dev) else None
    return {"rev": data["rev"], "folders": data["folders"],
            "boards": [{**b, "cards": [view_card(c) for c in b["cards"]]} for b in data["boards"]],
            "me": {"push": me["push"] if me else True, "linked": bool(me and me["sub"])},
            "outdated": outdated(),
            "limits": {"boards": MAX_BOARDS, "folders": MAX_FOLDERS, "cards": MAX_CARDS, "columns": MAX_COLUMNS,
                       "text": MAX_TEXT, "title": MAX_TITLE}}


def get() -> dict[str, Any]:
    """The stored pinboard (with the encrypted parts – only for the store and the routes)."""
    with _lock:
        return _load()


def change(fn) -> Any:
    """Run `fn(data)` on the stored pinboard under the lock and save afterwards; every change moves `rev` on. Returns
    what `fn` returns; a MemoError leaves the file untouched."""
    with _lock:
        data = _load()
        result = fn(data)
        data["rev"] += 1
        _save(data)
        return result


# ---------------------------------------------------------------- lookups
def board_of(data: dict[str, Any], bid: str) -> dict[str, Any]:
    """The board with this id – or MemoError 404."""
    b = next((x for x in data["boards"] if x["id"] == bid), None)
    if b is None:
        raise MemoError("Dieses Board gibt es nicht mehr.", 404)
    return b


def card_of(board: dict[str, Any], cid: str) -> dict[str, Any]:
    """The entry with this id on a board – or MemoError 404."""
    c = next((x for x in board["cards"] if x["id"] == cid), None)
    if c is None:
        raise MemoError("Diesen Eintrag gibt es nicht mehr.", 404)
    return c


# ---------------------------------------------------------------- folders and boards
def add_folder(name: str) -> dict[str, Any]:
    """Create a folder at the end."""
    def run(data):
        """Append the folder unless the limit is reached."""
        if len(data["folders"]) >= MAX_FOLDERS:
            raise MemoError(f"Höchstens {MAX_FOLDERS} Ordner.")
        folder = {"id": new_id("f"), "name": _name(name) or "Ordner"}
        data["folders"].append(folder)
        return folder
    return change(run)


def rename_folder(fid: str, name: str) -> None:
    """Give a folder another name."""
    def run(data):
        """Rename or 404."""
        f = next((x for x in data["folders"] if x["id"] == fid), None)
        if f is None:
            raise MemoError("Diesen Ordner gibt es nicht mehr.", 404)
        f["name"] = _name(name) or f["name"]
    change(run)


def delete_folder(fid: str) -> None:
    """Delete a folder; its boards stay and are then without a folder."""
    def run(data):
        """Drop the folder and free its boards."""
        if not any(f["id"] == fid for f in data["folders"]):
            raise MemoError("Diesen Ordner gibt es nicht mehr.", 404)
        data["folders"] = [f for f in data["folders"] if f["id"] != fid]
        for b in data["boards"]:
            if b["folder"] == fid:
                b["folder"] = ""
    change(run)


def arrange(folders: list[str], boards: list[str]) -> None:
    """New order of the folders and boards (ids; unknown ones are ignored, missing ones keep their place at the end)."""
    def run(data):
        """Sort both lists by the given ids."""
        def order(items, ids):
            """Items in the order of `ids`, the rest after them as they were."""
            rank = {v: i for i, v in enumerate(ids)}
            return sorted(items, key=lambda x: rank.get(x["id"], len(rank) + items.index(x)))
        data["folders"] = order(data["folders"], folders)
        data["boards"] = order(data["boards"], boards)
    change(run)


def add_board(name: str, layout: str, folder: str = "", bid: str | None = None) -> dict[str, Any]:
    """Create a board (at the end of the list). A Kanban board starts with three columns."""
    def run(data):
        """Append the board unless the limit is reached."""
        if len(data["boards"]) >= MAX_BOARDS:
            raise MemoError(f"Höchstens {MAX_BOARDS} Boards.")
        new = _board({"id": bid or new_id("b"), "name": name, "layout": layout, "folder": folder,
                      "notify": True}, {f["id"] for f in data["folders"]}, {b["id"] for b in data["boards"]}, set())
        data["boards"].append(new)
        return new
    return change(run)


def update_board(bid: str, fields: dict[str, Any]) -> dict[str, Any]:
    """Change name, folder, layout, push or columns of a board. Columns: the given list replaces the old one (ids kept);
    entries of a removed column move to the first one."""
    def run(data):
        """Apply the fields that are given."""
        b = board_of(data, bid)
        if "name" in fields:
            b["name"] = _name(fields["name"]) or b["name"]
        if "folder" in fields:
            b["folder"] = fields["folder"] if fields["folder"] in {f["id"] for f in data["folders"]} else ""
        if "notify" in fields:
            b["notify"] = fields["notify"] is not False
        if "columns" in fields:
            cols = _columns(fields["columns"])
            if not cols:
                raise MemoError("Ein Kanban-Board braucht mindestens eine Spalte.")
            b["columns"] = cols
        if fields.get("layout") in LAYOUTS:
            b["layout"] = fields["layout"]
            if b["layout"] == "kanban" and not b["columns"]:
                b["columns"] = _columns([{"name": n} for n in KANBAN_START])
        ids = {c["id"] for c in b["columns"]}
        for c in b["cards"]:
            if c["col"] not in ids:
                c["col"] = ""
        return b
    return change(run)


def delete_board(bid: str) -> None:
    """Delete a board with all its entries."""
    def run(data):
        """Drop the board."""
        board_of(data, bid)
        data["boards"] = [b for b in data["boards"] if b["id"] != bid]
    change(run)


# ---------------------------------------------------------------- entries
def _remember(board: dict[str, Any], words: list[str]) -> None:
    """Shopping list: put what was just added at the front of the suggestions (no doubles, at most MAX_RECENT)."""
    for word in words:
        word = _name(word, MAX_TITLE)
        if not word:
            continue
        board["recent"] = [word] + [r for r in board["recent"] if r.lower() != word.lower()]
    board["recent"] = board["recent"][:MAX_RECENT]


def add_cards(bid: str, items: list[dict[str, Any]], dev: str = "") -> list[dict[str, Any]]:
    """Add entries to a board (at the top of a list, at the end of a Kanban column). Several at once for a shopping
    list. A private note gets its PIN in `pin` – it is encrypted at once and the PIN forgotten."""
    def run(data):
        """Check the entries and put them on the board."""
        b = board_of(data, bid)
        room = MAX_CARDS - len(b["cards"])
        if room <= 0:
            raise MemoError(f"Höchstens {MAX_CARDS} Einträge je Board – erledigte löschen schafft Platz.")
        now = time.time()
        seen = {c["id"] for c in b["cards"]}
        made = []
        for item in items[:min(MAX_ADD, room)]:
            card = _card({**{k: v for k, v in item.items() if k not in ("id", "lock")}, "created": now, "updated": now,
                          "dev": dev}, b["columns"], seen)
            if card is None or not (card["text"] or card["title"]):
                continue
            pin = item.get("pin")
            if pin:
                _seal(card, card["text"], str(pin))
            made.append(card)
        if not made:
            raise MemoError("Der Eintrag ist leer.")
        if b["layout"] == "kanban":
            first = b["columns"][0]["id"] if b["columns"] else ""
            for c in made:
                c["col"] = c["col"] or first
            b["cards"].extend(made)
        else:
            b["cards"][0:0] = made
        if b["layout"] == "shopping":
            _remember(b, [c["text"] for c in reversed(made)])
        return made
    return change(run)


def update_card(bid: str, cid: str, fields: dict[str, Any], dev: str = "") -> dict[str, Any]:
    """Change an entry: title, text, column, done, pinned, colour, due date, place (`before` = id of the entry it goes
    in front of, "" = at the end). A private note needs its PIN for a new text or to unlock it (`lock: false`); `lock:
    true` with a PIN makes a note private."""
    def run(data):
        """Apply the fields that are given."""
        b = board_of(data, bid)
        c = card_of(b, cid)
        pin = str(fields.get("pin") or "")
        content = False
        if "title" in fields:
            c["title"] = _name(fields["title"], MAX_TITLE)
            content = True
        if "text" in fields:
            if "lock" in c:
                _seal(c, _text(fields["text"]), pin, check=True)
            else:
                c["text"] = _text(fields["text"])
            content = True
        if fields.get("lock") is True and "lock" not in c:
            _seal(c, c["text"], pin)
            content = True
        elif fields.get("lock") is False and "lock" in c:
            c["text"] = _open(c, pin)
            del c["lock"]
            content = True
        if "col" in fields and fields["col"] in {x["id"] for x in b["columns"]}:
            c["col"] = fields["col"]
        for key in ("done", "pinned"):
            if key in fields:
                c[key] = fields[key] is True
        if "color" in fields and fields["color"] in COLORS:
            c["color"] = fields["color"]
        if "due" in fields:
            c["due"] = _due(fields["due"])
        if "before" in fields:
            b["cards"].remove(c)
            at = next((i for i, x in enumerate(b["cards"]) if x["id"] == fields["before"]), len(b["cards"]))
            b["cards"].insert(at, c)
        if not (c["title"] or c["text"] or "lock" in c):
            raise MemoError("Der Eintrag ist leer.")
        c["updated"] = time.time()
        if valid_dev(dev):
            c["dev"] = dev
        return {"card": c, "content": content}
    return change(run)


def delete_card(bid: str, cid: str) -> None:
    """Delete an entry (a private one too – that needs no PIN: deleting is the way out of a forgotten one)."""
    def run(data):
        """Drop the entry."""
        b = board_of(data, bid)
        card_of(b, cid)
        b["cards"] = [c for c in b["cards"] if c["id"] != cid]
        _fails.pop(cid, None)
    change(run)


def clear_done(bid: str) -> int:
    """Remove every entry of a board that is ticked off. Returns how many."""
    def run(data):
        """Keep what is not done."""
        b = board_of(data, bid)
        before = len(b["cards"])
        b["cards"] = [c for c in b["cards"] if not c["done"]]
        return before - len(b["cards"])
    return change(run)


def open_card(bid: str, cid: str, pin: str) -> str:
    """Read the text of a private note with its PIN (nothing is written – only a failed attempt is counted)."""
    with _lock:
        c = card_of(board_of(_load(), bid), cid)
    if "lock" not in c:
        return c["text"]
    return _open(c, pin)


# ---------------------------------------------------------------- private notes
def _key(pin: str, salt: bytes) -> bytes:
    """Key of a private note from its PIN (PBKDF2-SHA256 with the salt of the note)."""
    return hashlib.pbkdf2_hmac("sha256", pin.encode("utf-8"), salt, ITERATIONS)


def _check_pin(pin: str) -> None:
    """A PIN has PIN_LEN characters."""
    if not (PIN_LEN[0] <= len(pin) <= PIN_LEN[1]):
        raise MemoError(f"Die PIN braucht {PIN_LEN[0]} bis {PIN_LEN[1]} Zeichen.")


def _seal(card: dict[str, Any], text: str, pin: str, check: bool = False) -> None:
    """Encrypt the text of a note with the PIN and keep only the result. `check`: the note is private already – the
    PIN must open it first (a new text needs the old PIN)."""
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    if check:
        _open(card, pin)
    _check_pin(pin)
    salt, nonce = os.urandom(16), os.urandom(12)
    blob = AESGCM(_key(pin, salt)).encrypt(nonce, json.dumps({"text": text}, ensure_ascii=False).encode("utf-8"),
                                          card["id"].encode("ascii"))
    card["lock"] = {"salt": salt.hex(), "nonce": nonce.hex(), "data": base64.b64encode(blob).decode("ascii")}
    card["text"] = ""


def locked_for(cid: str) -> int:
    """Seconds a private note still refuses every PIN after too many wrong ones (0 = free)."""
    entry = _fails.get(cid)
    return max(0, int(entry[1] - time.time())) if entry else 0


def _failed(cid: str) -> None:
    """Count a wrong PIN; the fifth in a row blocks the note for a while (doubling up to an hour)."""
    from . import events
    entry = _fails.setdefault(cid, [0, 0.0, 0])
    entry[0] += 1
    if entry[0] < FAILS_PER_LOCK:
        return
    entry[0] = 0
    entry[2] += 1
    entry[1] = time.time() + min(LOCK_MAX, LOCK_BASE * 2 ** (int(entry[2]) - 1))
    events.log("security", "Pinnwand: PIN einer privaten Notiz mehrfach falsch – Notiz vorübergehend gesperrt")
    if len(_fails) > 500:   # keep memory small
        for k in [k for k, v in _fails.items() if v[1] < time.time()][:250]:
            _fails.pop(k, None)


def _open(card: dict[str, Any], pin: str) -> str:
    """Decrypt a private note. A wrong PIN counts as a failed attempt; MemoError 403 (wrong) or 429 (blocked)."""
    from cryptography.exceptions import InvalidTag
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    # one attempt at a time: the routes run this in threads, and parallel guesses must not all pass the check of
    # the pause before the first of them is counted
    with _pin_lock:
        wait = locked_for(card["id"])
        if wait:
            raise MemoError(f"Zu viele falsche Versuche – versuch es in {max(1, wait // 60)} min erneut.", 429)
        box = card["lock"]
        try:
            raw = AESGCM(_key(str(pin or ""), bytes.fromhex(box["salt"]))).decrypt(
                bytes.fromhex(box["nonce"]), base64.b64decode(box["data"]), card["id"].encode("ascii"))
        except (InvalidTag, ValueError):
            _failed(card["id"])
            raise MemoError("Die PIN stimmt nicht.", 403)
        _fails.pop(card["id"], None)
    try:
        return _text(json.loads(raw.decode("utf-8")).get("text"))
    except (ValueError, AttributeError):
        return ""   # sealed by this store, so this does not happen; an empty text is the harmless answer


# ---------------------------------------------------------------- push per browser
def set_device(dev: str, sub: str | None, push_on: bool | None) -> dict[str, Any]:
    """Remember the push subscription of a browser (`sub`, its id in push.json) and whether it wants messages of the
    pinboard. The oldest entry makes room beyond MAX_DEVICES."""
    if not valid_dev(dev):
        raise MemoError("Unbekanntes Gerät.")

    def run(data):
        """Update the entry of this browser."""
        cur = data["devices"].pop(dev, {"sub": "", "push": True})
        if sub is not None:
            cur["sub"] = str(sub)[:24]
        if push_on is not None:
            cur["push"] = bool(push_on)
        data["devices"][dev] = cur
        while len(data["devices"]) > MAX_DEVICES:
            data["devices"].pop(next(iter(data["devices"])))
        return {"push": cur["push"], "linked": bool(cur["sub"])}
    return change(run)


def skipped_subs(senders: set[str]) -> set[str]:
    """Push subscriptions that must not get a message of the pinboard: those of browsers that switched it off, and
    those of the browsers that wrote what the message reports."""
    devices = get()["devices"]
    return {d["sub"] for dev, d in devices.items() if d["sub"] and (not d["push"] or dev in senders)}


# ---------------------------------------------------------------- push messages (Pro)
BUNDLE_SECONDS = 20.0           # new entries of a board within this time go out as one message
_pending: dict[str, dict[str, Any]] = {}   # board id -> {"name", "lines", "senders"}


def notify(board: dict[str, Any], cards: list[dict[str, Any]], dev: str = "") -> None:
    """New or changed entries of a board: after BUNDLE_SECONDS one push message to every device with push – not to
    the one that wrote, not to those that switched the pinboard off. Only with `notify` on the board and the Pro
    feature `memo_push`; never from the demo. The text of a private note never goes out."""
    from . import demo, entitlements, push, tasks
    if demo.active() or not board.get("notify") or not cards:
        return
    if "memo_push" not in entitlements.granted():
        if entitlements.enforcing():
            return
        entitlements.shadow("memo_push", "Pinnwand per Push ist eine Pro-Funktion.")
    if not push.count():
        return
    lines = ["Neue private Notiz" if c.get("lock") else (c["title"] or c["text"].split("\n")[0])[:MAX_TITLE] for c in cards]
    waiting = _pending.get(board["id"])
    if waiting:
        waiting["lines"] += lines
        waiting["senders"].add(dev)
        return
    _pending[board["id"]] = {"name": board["name"], "lines": lines, "senders": {dev}}
    tasks.fire(_send_later(board["id"]), "pinnwand-push", quiet=True)


async def _send_later(bid: str) -> None:
    """Wait for further entries, then send the bundle of a board as one message."""
    import asyncio
    from . import push
    await asyncio.sleep(BUNDLE_SECONDS)
    bundle = _pending.pop(bid, None)
    if not bundle:
        return
    lines = list(dict.fromkeys(bundle["lines"]))
    body = ", ".join(lines[:3]) + (f" und {len(lines) - 3} weitere" if len(lines) > 3 else "")
    await push.send_all(bundle["name"], body, url=f"/#memos?board={bid}", skip=skipped_subs(bundle["senders"]))
