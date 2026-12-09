"""Endpoints of the assistant, mounted under ``/api/plugins/assistant/``.

They serve the panel in the top bar (ask, confirm, discard) and the tile under System (test the
connection, choose the rooms the assistant may see). Every route requires a signed-in user – the
core enforces that for all plugin routes. Nothing of a conversation is stored.
"""
from __future__ import annotations

from typing import TYPE_CHECKING, Any, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from plugin_api import PluginError

if TYPE_CHECKING:
    from . import AssistantPlugin

MAX_ROOMS = 200


class Message(BaseModel):
    """One earlier message of the conversation, as the panel keeps it."""

    role: Literal["user", "assistant"]
    text: str = Field(max_length=4000)


class AskRequest(BaseModel):
    """Body of ``POST /ask``: the question and the conversation so far."""

    text: str = Field(min_length=1, max_length=2000)
    history: list[Message] = Field(default_factory=list, max_length=12)


class PendingRequest(BaseModel):
    """Body of ``POST /confirm`` and ``POST /discard``."""

    id: str = Field(min_length=1, max_length=40, pattern=r"^[A-Za-z0-9_-]+$")


class RoomsRequest(BaseModel):
    """Body of ``PUT /rooms``: the rooms the assistant may see; empty = all."""

    rooms: list[str] = Field(default_factory=list, max_length=MAX_ROOMS)


def build_router(plugin: "AssistantPlugin") -> APIRouter:
    """Create the router for one plugin instance. Called once from ``AssistantPlugin.routes()``."""
    router = APIRouter()

    @router.post("/ask")
    async def ask(request: AskRequest) -> dict[str, Any]:
        """Ask the assistant; switching happens at once or waits for ``/confirm`` – as set under System."""
        try:
            answer = await plugin.ask(request.text, [(message.role, message.text) for message in request.history])
        except PluginError as error:
            raise HTTPException(400, str(error))
        return answer.public()

    @router.post("/confirm")
    async def confirm(request: PendingRequest) -> dict[str, Any]:
        """Carry out what the assistant proposed."""
        try:
            return (await plugin.confirm(request.id)).public()
        except PluginError as error:
            raise HTTPException(400, str(error))

    @router.post("/discard")
    async def discard(request: PendingRequest) -> dict[str, Any]:
        """Drop what the assistant proposed."""
        plugin.discard(request.id)
        return {"ok": True}

    @router.post("/test")
    async def test() -> dict[str, Any]:
        """Check key, model and address with one tiny question."""
        try:
            return {"ok": True, "message": await plugin.test()}
        except PluginError as error:
            raise HTTPException(400, str(error))

    @router.get("/rooms")
    async def rooms() -> dict[str, Any]:
        """The rooms of the home and which of them the assistant may see."""
        chosen = plugin.context.settings.get("rooms", [])
        chosen = [str(room) for room in chosen] if isinstance(chosen, list) else []
        found: dict[str, str] = {}
        for view in await plugin.context.all_devices():
            if view.room_id:
                found.setdefault(str(view.room_id), str(view.room or view.room_id))
        return {"all": not chosen, "rooms": [{"id": room_id, "name": name, "allowed": not chosen or room_id in chosen}
                                             for room_id, name in sorted(found.items(), key=lambda item: item[1].lower())]}

    @router.put("/rooms")
    async def save_rooms(request: RoomsRequest) -> dict[str, Any]:
        """Store the approved rooms (only rooms that exist)."""
        known = {str(view.room_id) for view in await plugin.context.all_devices() if view.room_id}
        chosen = [room for room in dict.fromkeys(request.rooms) if room in known]
        if not chosen:
            raise HTTPException(400, "Mindestens einen Raum wählen – sonst den Assistenten ausschalten.")
        plugin.context.settings.set("rooms", [] if set(chosen) == known else chosen)
        return {"ok": True, "rooms": chosen}

    return router
