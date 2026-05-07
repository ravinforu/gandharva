from __future__ import annotations

import math
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.core.config import PROJECTS_DIR
from app.services.generation_adapter_service import generate_with_adapter
from app.services.model_service import get_selected_model_id
from app.services.settings_service import get_settings


def _slug(value: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "_", value.strip().lower())
    return cleaned.strip("_") or "stem"


def _default_stems(instrumentation: list[str], vocal_style: str | None) -> list[str]:
    stems = ["drums_percussion", "bass", "keys_pads"]
    if vocal_style:
        stems.insert(0, "lead_vocal")
    for item in instrumentation:
        name = _slug(item)
        if name and name not in stems:
            stems.append(name)
    return stems


def _build_timeline(action: str, duration_sec: int, sections_payload: list[dict], target_section: str | None, extend_by_sec: int) -> list[dict]:
    if sections_payload:
        timeline = [dict(s) for s in sections_payload]
    else:
        timeline = [
            {"name": "intro", "start": 0, "end": max(2, math.floor(duration_sec * 0.15))},
            {"name": "pallavi", "start": max(2, math.floor(duration_sec * 0.15)), "end": max(5, math.floor(duration_sec * 0.4))},
            {"name": "charanam", "start": max(5, math.floor(duration_sec * 0.4)), "end": duration_sec},
        ]

    if action == "regenerate" and target_section:
        for section in timeline:
            if section.get("name") == target_section:
                section["regenerated_at"] = datetime.now(timezone.utc).isoformat()

    if action == "extend":
        base_end = max((int(s.get("end", 0)) for s in timeline), default=duration_sec)
        timeline.append(
            {
                "name": "extension",
                "start": base_end,
                "end": base_end + max(1, int(extend_by_sec)),
            }
        )

    if action == "variation":
        timeline.append({"name": "variation", "start": 0, "end": duration_sec})

    return timeline


def generate_song_plan(payload: dict[str, Any], progress, cancel_event) -> dict:
    project_id = payload["project_id"]
    project_dir = PROJECTS_DIR / project_id
    if not project_dir.exists():
        raise FileNotFoundError(f"Project not found: {project_id}")

    prompt = payload.get("prompt", "")
    action = payload.get("action", "generate")
    extend_by_sec = int(payload.get("extend_by_sec", 8))
    base_duration_sec = int(payload.get("duration_sec", 30))
    duration_sec = base_duration_sec + extend_by_sec if action == "extend" else base_duration_sec
    base_title = payload.get("title") or f"generated_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}"
    suffix = f"_{action}" if action != "generate" else ""
    title = f"{base_title}{suffix}"

    progress(0.15, "preparing prompt conditioning")
    if cancel_event.is_set():
        raise RuntimeError("cancelled")

    timeline = _build_timeline(
        action,
        duration_sec,
        payload.get("sections") or [],
        payload.get("target_section"),
        extend_by_sec,
    )

    progress(0.4, "assembling generation plan")
    if cancel_event.is_set():
        raise RuntimeError("cancelled")

    mix_dir = project_dir / "mix"
    out_wav = mix_dir / f"{title}.wav"

    model_id = payload.get("model_id") or get_selected_model_id("generation") or "musicgen-small-local"
    compute_mode = payload.get("compute_mode") or get_settings().get("preferred_compute_mode", "cpu")
    conditioning_audio_path = payload.get("conditioning_audio_path") or None
    adapter_result = generate_with_adapter(
        prompt, duration_sec, out_wav, model_id, compute_mode, progress, cancel_event,
        action=action, conditioning_audio_path=conditioning_audio_path,
    )

    stem_mode = bool(payload.get("stem_mode", False))
    stems_requested = payload.get("stems") or _default_stems(payload.get("instrumentation") or [], payload.get("vocal_style"))
    generated_stems: list[str] = []

    if stem_mode and stems_requested:
        stems_dir = project_dir / "stems"
        stems_dir.mkdir(parents=True, exist_ok=True)
        total = len(stems_requested)
        for idx, stem in enumerate(stems_requested, start=1):
            if cancel_event.is_set():
                raise RuntimeError("cancelled")
            stem_name = _slug(stem)
            stem_prompt = f"{prompt}. Isolated stem focus: {stem_name.replace('_', ' ')}"
            stem_out = stems_dir / f"{title}_{stem_name}.wav"
            generate_with_adapter(stem_prompt, duration_sec, stem_out, model_id, compute_mode, lambda _p, _m: None, cancel_event)
            generated_stems.append(stem_out.as_posix())
            loop_progress = 0.5 + (idx / total) * 0.35
            progress(min(0.9, loop_progress), f"generated stem {idx}/{total}: {stem_name}")

    lyrics_dir = project_dir / "lyrics"
    lyrics_dir.mkdir(parents=True, exist_ok=True)
    lyrics_text = payload.get("lyrics") or "[Auto-lyrics placeholder]"
    (lyrics_dir / f"{title}.txt").write_text(lyrics_text, encoding="utf-8")

    progress(0.8, "writing project artifacts")
    if cancel_event.is_set():
        raise RuntimeError("cancelled")

    generation_result = {
        "action": action,
        "title": title,
        "prompt": prompt,
        "mix_path": out_wav.as_posix(),
        "duration_sec": duration_sec,
        "sections": timeline,
        "target_section": payload.get("target_section"),
        "stem_mode": stem_mode,
        "stems_requested": stems_requested,
        "stems_generated": generated_stems,
        "model_id": model_id,
        "compute_mode": compute_mode,
        "status": adapter_result.get("status", "unknown"),
        "adapter": adapter_result.get("adapter", "unknown"),
        "adapter_details": adapter_result,
    }

    progress(1.0, "generation plan complete")
    return generation_result
