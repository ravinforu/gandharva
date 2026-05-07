from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

from app.core.config import MODELS_DIR

REGISTRY_PATH = MODELS_DIR / "registry.json"


def _default_registry() -> dict:
    return {
        "installed": [
            {
                "id": "musicgen-small-local",
                "name": "MusicGen Small Local",
                "type": "generation",
                "version": "1.0.0",
                "path": "huggingface://facebook/musicgen-small",
                "size_mb": 1400,
                "license": "CC-BY-NC 4.0",
                "cpu_compatible": True,
                "gpu_compatible": True,
                "expected_performance": "Usable on high-end CPU, better on GPU",
            },
            {
                "id": "analysis-baseline-v1",
                "name": "Analysis Baseline",
                "type": "analysis",
                "version": "1.0.0",
                "path": "builtin://analysis-baseline-v1",
                "size_mb": 120,
                "license": "MIT",
                "cpu_compatible": True,
                "gpu_compatible": True,
                "expected_performance": "Fast on CPU, near real-time",
            },
            {
                "id": "stem-separation-demucs",
                "name": "Demucs Stem Separator",
                "type": "separation",
                "version": "1.0.0",
                "path": "python://demucs",
                "size_mb": 350,
                "license": "MIT",
                "cpu_compatible": True,
                "gpu_compatible": True,
                "expected_performance": "Moderate on CPU, fast on GPU",
            },
        ],
        "selected": {
            "analysis": "analysis-baseline-v1",
            "separation": "stem-separation-demucs",
            "generation": "musicgen-small-local",
            "lyrics": "",
        },
    }


def _ensure_registry() -> None:
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    if not REGISTRY_PATH.exists():
        REGISTRY_PATH.write_text(json.dumps(_default_registry(), indent=2), encoding="utf-8")


def _read_registry() -> dict:
    _ensure_registry()
    return json.loads(REGISTRY_PATH.read_text(encoding="utf-8"))


def _write_registry(registry: dict) -> None:
    REGISTRY_PATH.write_text(json.dumps(registry, indent=2), encoding="utf-8")


def get_registry() -> dict:
    return _read_registry()


def import_model(item: dict) -> dict:
    registry = _read_registry()
    installed = registry["installed"]
    now = datetime.now(timezone.utc).isoformat()

    existing = next((m for m in installed if m["id"] == item["id"]), None)
    if existing:
        # Update: append changelog entry
        changelog = list(existing.get("changelog", []))
        if existing.get("version") != item.get("version", existing.get("version")):
            changelog.append({
                "version":      item.get("version", existing.get("version", "")),
                "updated_at":   now,
                "notes":        f"Updated from v{existing.get('version', '?')}",
            })
        item.setdefault("installed_at", existing.get("installed_at", now))
        item["updated_at"] = now
        item["changelog"]  = changelog
    else:
        # New install
        item.setdefault("installed_at", now)
        item["updated_at"] = now
        item["changelog"] = [{
            "version":    item.get("version", ""),
            "updated_at": now,
            "notes":      "Initial import",
        }]

    filtered = [m for m in installed if m["id"] != item["id"]]
    filtered.append(item)
    registry["installed"] = filtered
    _write_registry(registry)
    return registry


def select_model(purpose: str, model_id: str) -> dict:
    registry = _read_registry()
    model_ids = {m["id"] for m in registry["installed"]}
    if model_id not in model_ids:
        raise ValueError(f"Model not found: {model_id}")
    registry["selected"][purpose] = model_id
    _write_registry(registry)
    return registry


def remove_model(model_id: str) -> dict:
    registry = _read_registry()
    registry["installed"] = [m for m in registry["installed"] if m["id"] != model_id]
    for purpose, selected_id in list(registry["selected"].items()):
        if selected_id == model_id:
            registry["selected"][purpose] = ""
    _write_registry(registry)
    return registry


def get_selected_model_id(purpose: str) -> str:
    registry = _read_registry()
    return str(registry.get("selected", {}).get(purpose, ""))


def get_model_by_id(model_id: str) -> dict | None:
    registry = _read_registry()
    for item in registry.get("installed", []):
        if item.get("id") == model_id:
            return item
    return None


def get_model_history(model_id: str) -> list[dict]:
    """Return the version changelog for a model (newest first)."""
    model = get_model_by_id(model_id)
    if model is None:
        return []
    changelog = list(model.get("changelog", []))
    changelog.reverse()
    return changelog
