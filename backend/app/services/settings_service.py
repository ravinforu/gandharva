from __future__ import annotations

import json
from pathlib import Path

from app.core.config import MODELS_DIR, ROOT_DIR

SETTINGS_PATH = ROOT_DIR / "settings.json"


def _default_settings() -> dict:
    return {
        "telemetry_opt_in": False,
        "preferred_compute_mode": "cpu",
        "model_path": MODELS_DIR.as_posix(),
        "allow_network_for_metadata": True,
        "privacy_notice_acknowledged": False,
    }


def _ensure_settings() -> None:
    if not SETTINGS_PATH.exists():
        SETTINGS_PATH.write_text(json.dumps(_default_settings(), indent=2), encoding="utf-8")


def get_settings() -> dict:
    _ensure_settings()
    return json.loads(SETTINGS_PATH.read_text(encoding="utf-8"))


def update_settings(changes: dict) -> dict:
    current = get_settings()
    current.update(changes)
    SETTINGS_PATH.write_text(json.dumps(current, indent=2), encoding="utf-8")
    return current
