"""Pinboard ("Pinnwand", since 0.35): folders, boards and their entries, private notes, push per browser.

Every change goes to the open pages as `{"type": "memos", "board", "dev"}` – without content, and never to plugins
(`to_plugins=False`): notes of the household are nobody else's business. The pages then read the pinboard anew.
"""
from __future__ import annotations

import asyncio
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from .. import core, entitlements, memos_store as ms, push

router = APIRouter()

Layout = Literal["list", "kanban", "notes", "shopping"]


def _fail(exc: ms.MemoError) -> HTTPException:
    """The error of the store as the answer of the route."""
    return HTTPException(exc.status, str(exc))


def _changed(board: str = "", dev: str = "") -> None:
    """Tell the open pages that the pinboard changed (no content, no plugins)."""
    core.publish({"type": "memos", "board": board, "dev": dev if ms.valid_dev(dev) else ""}, to_plugins=False)


class FolderIn(BaseModel):
    """Name of a folder."""
    name: str = Field(min_length=1, max_length=80)


class OrderIn(BaseModel):
    """Order of folders and boards (ids)."""
    folders: list[str] = Field(default_factory=list, max_length=ms.MAX_FOLDERS * 2)
    boards: list[str] = Field(default_factory=list, max_length=ms.MAX_BOARDS * 2)


class BoardIn(BaseModel):
    """A new board: name, layout and folder."""
    name: str = Field(min_length=1, max_length=80)
    layout: Layout = "list"
    folder: str = Field(default="", max_length=24)


class ColumnIn(BaseModel):
    """A column of a Kanban board (id empty for a new one)."""
    id: str = Field(default="", max_length=24)
    name: str = Field(default="", max_length=80)


class BoardPatch(BaseModel):
    """Changed settings of a board – only what is given is changed."""
    name: str | None = Field(default=None, max_length=80)
    folder: str | None = Field(default=None, max_length=24)
    layout: Layout | None = None
    notify: bool | None = None
    columns: list[ColumnIn] | None = Field(default=None, max_length=ms.MAX_COLUMNS)


class CardIn(BaseModel):
    """A new entry. `pin` makes it a private note at once."""
    title: str = Field(default="", max_length=200)
    text: str = Field(default="", max_length=4000)
    col: str = Field(default="", max_length=24)
    color: str = Field(default="", max_length=4)
    due: str = Field(default="", max_length=10)
    pinned: bool = False
    pin: str = Field(default="", max_length=64)


class CardsIn(BaseModel):
    """Entries to add (several at once for a shopping list) and the mark of the browser."""
    items: list[CardIn] = Field(min_length=1, max_length=ms.MAX_ADD)
    dev: str = Field(default="", max_length=16)


class CardPatch(BaseModel):
    """Changed fields of an entry – only what is given is changed. `pin` opens a private note for a new text or for
    `lock: false`; with `lock: true` it makes a note private."""
    title: str | None = Field(default=None, max_length=200)
    text: str | None = Field(default=None, max_length=4000)
    col: str | None = Field(default=None, max_length=24)
    done: bool | None = None
    pinned: bool | None = None
    color: str | None = Field(default=None, max_length=4)
    due: str | None = Field(default=None, max_length=10)
    before: str | None = Field(default=None, max_length=24)
    lock: bool | None = None
    pin: str = Field(default="", max_length=64)
    dev: str = Field(default="", max_length=16)


class PinIn(BaseModel):
    """The PIN of a private note."""
    pin: str = Field(min_length=1, max_length=64)


class DeviceIn(BaseModel):
    """This browser: its mark, its push address (to find its subscription) and whether it wants messages of the
    pinboard."""
    dev: str = Field(min_length=4, max_length=16)
    endpoint: str | None = Field(default=None, max_length=1000)
    push: bool | None = None


def _given(model: BaseModel, *leave: str) -> dict[str, Any]:
    """The fields the request really sent (None means "not given"), without the ones named."""
    return {k: v for k, v in model.model_dump(exclude_unset=True).items() if k not in leave and v is not None}


@router.get("/api/memos")
async def memos(dev: str = Query(default="", max_length=16)):
    """The pinboard: folders, boards, entries (private ones without text) and the push state of this browser."""
    return ms.view(dev=dev)


@router.post("/api/memos/folders")
async def folder_add(body: FolderIn):
    """Create a folder."""
    try:
        folder = ms.add_folder(body.name)
    except ms.MemoError as exc:
        raise _fail(exc)
    _changed()
    return folder


@router.put("/api/memos/folders/{fid}")
async def folder_rename(fid: str, body: FolderIn):
    """Rename a folder."""
    try:
        ms.rename_folder(fid, body.name)
    except ms.MemoError as exc:
        raise _fail(exc)
    _changed()
    return {"ok": True}


@router.delete("/api/memos/folders/{fid}")
async def folder_delete(fid: str):
    """Delete a folder – its boards stay, without a folder."""
    try:
        ms.delete_folder(fid)
    except ms.MemoError as exc:
        raise _fail(exc)
    _changed()
    return {"ok": True}


@router.put("/api/memos/order")
async def order(body: OrderIn):
    """New order of folders and boards."""
    ms.arrange(body.folders, body.boards)
    _changed()
    return {"ok": True}


@router.post("/api/memos/boards")
async def board_add(body: BoardIn):
    """Create a board."""
    try:
        board = ms.add_board(body.name, body.layout, body.folder)
    except ms.MemoError as exc:
        raise _fail(exc)
    _changed(board["id"])
    return board


@router.put("/api/memos/boards/{bid}")
async def board_update(bid: str, body: BoardPatch):
    """Change name, folder, layout, push or columns of a board."""
    fields = _given(body)
    try:
        board = ms.update_board(bid, fields)
    except ms.MemoError as exc:
        raise _fail(exc)
    _changed(bid)
    return {**board, "cards": [ms.view_card(c) for c in board["cards"]]}


@router.delete("/api/memos/boards/{bid}")
async def board_delete(bid: str):
    """Delete a board with all its entries."""
    try:
        ms.delete_board(bid)
    except ms.MemoError as exc:
        raise _fail(exc)
    _changed(bid)
    return {"ok": True}


@router.post("/api/memos/boards/{bid}/cards")
async def cards_add(bid: str, body: CardsIn):
    """Add entries – one note, or several items of a shopping list at once. Devices with push hear of it (Pro). The
    store runs in a thread: sealing a private note derives a key from its PIN, which takes a moment."""
    try:
        made = await asyncio.to_thread(ms.add_cards, bid, [i.model_dump() for i in body.items], body.dev)
        board = ms.board_of(ms.get(), bid)
    except ms.MemoError as exc:
        raise _fail(exc)
    ms.notify(board, made, body.dev)
    _changed(bid, body.dev)
    return {"cards": [ms.view_card(c) for c in made]}


@router.put("/api/memos/boards/{bid}/cards/{cid}")
async def card_update(bid: str, cid: str, body: CardPatch):
    """Change an entry: content, column, done, pinned, colour, due date, place, private or not. In a thread, like
    adding: a private note derives its key from the PIN."""
    try:
        out = await asyncio.to_thread(ms.update_card, bid, cid, _given(body, "dev"), body.dev)
    except ms.MemoError as exc:
        raise _fail(exc)
    _changed(bid, body.dev)
    return ms.view_card(out["card"])


@router.delete("/api/memos/boards/{bid}/cards/{cid}")
async def card_delete(bid: str, cid: str):
    """Delete an entry."""
    try:
        ms.delete_card(bid, cid)
    except ms.MemoError as exc:
        raise _fail(exc)
    _changed(bid)
    return {"ok": True}


@router.post("/api/memos/boards/{bid}/clear")
async def board_clear(bid: str):
    """Remove every entry of a board that is ticked off."""
    try:
        n = ms.clear_done(bid)
    except ms.MemoError as exc:
        raise _fail(exc)
    _changed(bid)
    return {"removed": n}


@router.post("/api/memos/boards/{bid}/cards/{cid}/open")
async def card_open(bid: str, cid: str, body: PinIn):
    """Read a private note with its PIN. Wrong PINs are slowed down per note. Deriving the key runs in a thread – it
    must not hold up the server."""
    try:
        return {"text": await asyncio.to_thread(ms.open_card, bid, cid, body.pin)}
    except ms.MemoError as exc:
        raise _fail(exc)


@router.put("/api/memos/device")
async def device(body: DeviceIn):
    """This browser: which push subscription is its own (so that it hears nothing of what it wrote itself) and whether
    it wants messages of the pinboard. Switching them on needs Pro; switching off always works."""
    if body.push is True:
        entitlements.gate("memo_push")
    sub = (push.id_for(body.endpoint) or "") if body.endpoint else None
    try:
        return ms.set_device(body.dev, sub, body.push)
    except ms.MemoError as exc:
        raise _fail(exc)
