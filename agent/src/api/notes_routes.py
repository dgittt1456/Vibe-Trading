"""Personal notes — a small, file-backed scratchpad the user writes themselves.

Notes are plain text the user keeps next to their research: they live in
``<runtime_root>/notes/notes.json`` and are never read by the agent loop, so
nothing here grants tool access or trading authority. The store is a single
JSON document written atomically, which is enough for a local single-user app.
"""

from __future__ import annotations

import json
import os
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

from fastapi import Depends, FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from src.config.paths import get_runtime_root

#: Upper bounds keep one note and the whole store small enough to rewrite in place.
MAX_TITLE_LENGTH = 200
MAX_BODY_LENGTH = 20_000
MAX_NOTES = 500


class NoteIn(BaseModel):
    """Body of a note create request."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field("", max_length=MAX_TITLE_LENGTH)
    body: str = Field("", max_length=MAX_BODY_LENGTH)


class NotePatch(BaseModel):
    """Body of a note update request; omitted fields are left untouched."""

    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(None, max_length=MAX_TITLE_LENGTH)
    body: str | None = Field(None, max_length=MAX_BODY_LENGTH)


def _notes_path() -> Path:
    """Return the notes document path under the runtime root."""
    return get_runtime_root() / "notes" / "notes.json"


def _now() -> str:
    """Return the current UTC time as an ISO-8601 string."""
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _read_notes() -> list[dict[str, Any]]:
    """Load stored notes, treating a missing or unreadable file as empty."""
    path = _notes_path()
    if not path.is_file():
        return []
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    items = raw.get("notes") if isinstance(raw, dict) else None
    if not isinstance(items, list):
        return []
    return [note for note in items if isinstance(note, dict) and isinstance(note.get("id"), str)]


def _write_notes(notes: list[dict[str, Any]]) -> None:
    """Replace the notes document atomically.

    Args:
        notes: The full list of notes to persist.

    Raises:
        OSError: If the document could not be written.
    """
    path = _notes_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    handle, tmp = tempfile.mkstemp(dir=str(path.parent), prefix=".notes-", suffix=".json")
    try:
        with os.fdopen(handle, "w", encoding="utf-8") as fh:
            json.dump({"notes": notes}, fh, ensure_ascii=False)
        os.replace(tmp, path)
    except OSError:
        Path(tmp).unlink(missing_ok=True)
        raise


def _new_note(title: str, body: str) -> dict[str, Any]:
    """Build a note record with a fresh id and timestamps."""
    stamp = _now()
    return {
        "id": f"note_{uuid.uuid4().hex[:12]}",
        "title": title.strip(),
        "body": body,
        "created_at": stamp,
        "updated_at": stamp,
    }


def _find(notes: list[dict[str, Any]], note_id: str) -> int:
    """Return the index of *note_id* or raise a 404."""
    for index, note in enumerate(notes):
        if note.get("id") == note_id:
            return index
    raise HTTPException(status_code=404, detail="Note not found")


def register_notes_routes(app: FastAPI, require_auth: Callable[..., Any] | None = None) -> None:
    """Mount the notes routes onto ``app``.

    Args:
        app: The FastAPI application.
        require_auth: Auth dependency; omitted only in tests.
    """
    dependencies = [Depends(require_auth)] if require_auth is not None else []

    @app.get("/notes", dependencies=dependencies)
    async def list_notes_endpoint() -> dict[str, Any]:
        """Return every stored note, newest first."""
        notes = _read_notes()
        notes.sort(key=lambda note: str(note.get("updated_at") or ""), reverse=True)
        return {"status": "ok", "notes": notes}

    @app.post("/notes", dependencies=dependencies)
    async def create_note_endpoint(payload: NoteIn) -> dict[str, Any]:
        """Create a note and return it."""
        notes = _read_notes()
        if len(notes) >= MAX_NOTES:
            raise HTTPException(
                status_code=400,
                detail=f"Too many notes: delete some before adding more (limit {MAX_NOTES}).",
            )
        note = _new_note(payload.title, payload.body)
        notes.append(note)
        try:
            _write_notes(notes)
        except OSError as exc:
            raise HTTPException(status_code=503, detail="Cannot save notes.") from exc
        return {"status": "ok", "note": note}

    @app.put("/notes/{note_id}", dependencies=dependencies)
    async def update_note_endpoint(note_id: str, payload: NotePatch) -> dict[str, Any]:
        """Update a note's title and/or body."""
        notes = _read_notes()
        index = _find(notes, note_id)
        note = dict(notes[index])
        if payload.title is not None:
            note["title"] = payload.title.strip()
        if payload.body is not None:
            note["body"] = payload.body
        note["updated_at"] = _now()
        notes[index] = note
        try:
            _write_notes(notes)
        except OSError as exc:
            raise HTTPException(status_code=503, detail="Cannot save notes.") from exc
        return {"status": "ok", "note": note}

    @app.delete("/notes/{note_id}", dependencies=dependencies)
    async def delete_note_endpoint(note_id: str) -> dict[str, Any]:
        """Delete a note."""
        notes = _read_notes()
        index = _find(notes, note_id)
        removed = notes.pop(index)
        try:
            _write_notes(notes)
        except OSError as exc:
            raise HTTPException(status_code=503, detail="Cannot save notes.") from exc
        return {"status": "ok", "deleted": removed.get("id")}
