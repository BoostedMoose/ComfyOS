"""Updates by upload or GitHub release."""
from __future__ import annotations

import asyncio
import time
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from .. import core, update_watch, updater
from ..paths import APP_ROOT, app_version

router = APIRouter()


class UpdateApply(BaseModel):
    """Install an uploaded update package (`force`: an older version too)."""
    file: str = Field(min_length=1, max_length=200)
    force: bool = False


class UpdateGithub(BaseModel):
    """Update from GitHub: which version, install right away or only download."""
    tag: str | None = Field(default=None, max_length=64)
    install: bool = True
    force: bool = False


class UpdateAuto(BaseModel):
    """Switch the daily search for a new version on or off."""
    on: bool


# ---------------------------------------------------------------- Update
@router.get("/api/update")
async def update_status():
    """Current version, folder of the installation, packages lying ready, backups of earlier versions and the daily
    search (`watch`: switched on?, last search, newer version known)."""
    return {"current": app_version(), "folder": str(APP_ROOT.parent), "candidates": updater.candidates(),
            "backups": updater.backups(), "watch": update_watch.view()}


@router.post("/api/update/auto")
async def update_auto(body: UpdateAuto):
    """Switch the daily search for a new version on or off (off by default – ComfyOS never asks GitHub by itself)."""
    return update_watch.set_auto(body.on)


@router.post("/api/update/upload")
async def update_upload(request: Request):
    """Upload an update package. It is limited in size on reception and checked afterwards – an unusable
    package is deleted at once."""
    target = APP_ROOT.parent / f"comfyos-upload-{time.strftime('%Y%m%d-%H%M%S')}.zip"
    size = 0
    try:
        with open(target, "wb") as fh:
            async for chunk in request.stream():
                size += len(chunk)
                if size > updater.MAX_ZIP_BYTES:
                    raise HTTPException(413, "Datei zu groß.")
                fh.write(chunk)
    except BaseException:
        # too big, connection dropped (tab closed, Wi-Fi gone), disk full: a partial package must not stay behind
        target.unlink(missing_ok=True)
        raise
    info = updater.inspect_zip(target)
    if not info.get("ok"):
        target.unlink(missing_ok=True)
        raise HTTPException(400, info.get("error") or "Kein gültiges ComfyOS-Paket.")
    info.pop("files", None)
    return info


@router.get("/api/update/github")
async def update_github_check():
    """Ask GitHub for a newer version at the user's request. The answer is remembered for the hint on the home page."""
    try:
        info = await asyncio.to_thread(updater.check_github)
    except updater.UpdateError as exc:
        raise HTTPException(502, str(exc))
    update_watch.record(info.get("version"))
    return info


@router.post("/api/update/github")
async def update_github_install(body: UpdateGithub):
    """Download a version from GitHub, check it and – if wanted – install it; ComfyOS restarts afterwards."""
    if updater.busy():
        raise HTTPException(409, "Ein Update wird gerade installiert. Bitte warten, bis es fertig ist.")
    try:
        info = await asyncio.to_thread(updater.download_github, body.tag)
        if not body.install:
            return info
        result = await asyncio.to_thread(updater.apply, Path(info["path"]), body.force)
    except updater.UpdateError as exc:
        raise HTTPException(409 if isinstance(exc, updater.UpdateBusy) else 400, str(exc))
    core.restart_soon()
    return {**result, "release": info.get("tag"), "verified": info.get("verified"), "restarting": True}


@router.post("/api/update/apply")
async def update_apply(body: UpdateApply):
    """Install an uploaded package and restart. Of the request only the file name counts, never a path."""
    path = APP_ROOT.parent / Path(body.file).name
    try:
        result = await asyncio.to_thread(updater.apply, path, body.force)
    except updater.UpdateError as exc:
        raise HTTPException(409 if isinstance(exc, updater.UpdateBusy) else 400, str(exc))
    core.restart_soon()
    return {**result, "restarting": True}
