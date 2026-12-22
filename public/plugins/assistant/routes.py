"""Endpoints of the assistant, mounted under ``/api/plugins/assistant/``.

They serve the panel in the top bar (ask and follow its progress, confirm, discard, wake the computer of the local model) and the
tile under System (set up the local model, test the connection, choose the rooms the assistant may see). Every route requires a signed-in user – the
core enforces that for all plugin routes. Nothing of a conversation is stored.
"""
from __future__ import annotations

from typing import TYPE_CHECKING, Any, Literal

from fastapi import APIRouter, HTTPException, Query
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
    # the key under which the panel follows the progress (``GET /ask/progress``, since 0.47); empty = nobody follows
    progress: str = Field(default="", max_length=40, pattern=r"^([A-Za-z0-9_-]{16,40})?$")


class PendingRequest(BaseModel):
    """Body of ``POST /confirm`` and ``POST /discard``."""

    id: str = Field(min_length=1, max_length=40, pattern=r"^[A-Za-z0-9_-]+$")


class SearchRequest(BaseModel):
    """Body of ``POST /local/search``: the host to ask for models; an empty key = the stored one, if it belongs there."""

    address: str = Field(min_length=1, max_length=300)
    key: str = Field(default="", max_length=400, pattern=r"^[\x21-\x7e]*$")


class LocalRequest(SearchRequest):
    """Body of ``PUT /local``: the local model to use from now on."""

    exact: bool = False                          # the address came from the search
    model: str = Field(min_length=1, max_length=200)
    computer: str = Field(default="", max_length=200)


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
            answer = await plugin.ask(request.text, [(message.role, message.text) for message in request.history],
                                      watch=request.progress)
        except PluginError as error:
            if getattr(error, "can_wake", False):            # the computer of the local model is off: offer to wake it
                return {"answer": str(error), "wake": True}
            raise HTTPException(400, str(error))
        return answer.public()

    @router.get("/ask/progress")
    async def progress(key: str = Query(alias="id", min_length=16, max_length=40, pattern=r"^[A-Za-z0-9_-]+$")) -> dict[str, Any]:
        """What a running request has done so far: steps, the answer as it is written, the reasoning if the model shows
        it. The panel asks every moment while it waits."""
        return plugin.progress_of(key)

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

    @router.post("/wake")
    async def wake() -> dict[str, Any]:
        """Wake the computer the local model runs on."""
        try:
            return {"answer": await plugin.wake()}
        except PluginError as error:
            raise HTTPException(400, str(error))

    @router.post("/test")
    async def test() -> dict[str, Any]:
        """Check key, model and address with one tiny question, a local model also with a harmless tool."""
        try:
            return {"ok": True, "lines": await plugin.test()}
        except PluginError as error:
            raise HTTPException(400, str(error))

    @router.get("/local")
    async def local_setup() -> dict[str, Any]:
        """What is set up for the local model, and the computers ComfyOS can wake."""
        return await plugin.local_setup()

    @router.post("/local/search")
    async def search(request: SearchRequest) -> dict[str, Any]:
        """Ask the entered host for its models."""
        try:
            return {"servers": await plugin.find_models(request.address, request.key)}
        except PluginError as error:
            raise HTTPException(400, str(error))

    @router.put("/local")
    async def save_local(request: LocalRequest) -> dict[str, Any]:
        """Use this local model from now on."""
        try:
            await plugin.save_local(request.address, request.exact, request.model, request.key, request.computer)
        except PluginError as error:
            raise HTTPException(400, str(error))
        return {"ok": True}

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
