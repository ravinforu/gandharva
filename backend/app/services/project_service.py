import json
import uuid
from datetime import datetime, timezone
from pathlib import Path

from app.core.config import PROJECTS_DIR


def _project_path(project_id: str) -> Path:
    return PROJECTS_DIR / project_id


def create_project(name: str) -> dict:
    project_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    folder = _project_path(project_id)
    for part in ["mix", "stems", "midi", "lyrics", "analysis", "exports", "assets"]:
        (folder / part).mkdir(parents=True, exist_ok=True)

    payload = {
        "id": project_id,
        "name": name,
        "created_at": now,
        "updated_at": now,
        "prompt": "",
        "lyrics": "",
        "selected_raga": "",
        "selected_tala": "",
        "selected_genre": "",
        "model_used": "",
        "generation_settings": {},
        "timeline": [],
        "mixer_settings": {},
        "analysis_result": None,
        "export_history": [],
        "job_history": [],
    }
    with (folder / "project.json").open("w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)
    return payload


def list_projects() -> list[dict]:
    projects: list[dict] = []
    for project_json in PROJECTS_DIR.glob("*/project.json"):
        try:
            data = json.loads(project_json.read_text(encoding="utf-8"))
            projects.append(
                {
                    "id": data["id"],
                    "name": data["name"],
                    "updated_at": data.get("updated_at", data.get("created_at")),
                }
            )
        except Exception:
            continue
    projects.sort(key=lambda x: x["updated_at"], reverse=True)
    return projects


def get_project(project_id: str) -> dict:
    p = _project_path(project_id) / "project.json"
    if not p.exists():
        raise FileNotFoundError(f"Project not found: {project_id}")
    text = p.read_text(encoding="utf-8").strip()
    # Strip any duplicate JSON objects concatenated in the file (corruption guard)
    # json.loads will raise on "extra data"; find the first valid object boundary
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        decoder = json.JSONDecoder()
        obj, _ = decoder.raw_decode(text)
        return obj


def update_project(project_id: str, changes: dict) -> dict:
    current = get_project(project_id)
    current.update(changes)
    current["updated_at"] = datetime.now(timezone.utc).isoformat()
    p = _project_path(project_id) / "project.json"
    p.write_text(json.dumps(current, indent=2), encoding="utf-8")
    return current


def append_job_history(project_id: str, entry: dict) -> dict:
    current = get_project(project_id)
    history = current.get("job_history")
    if not isinstance(history, list):
        history = []
    history.append(entry)
    current["job_history"] = history
    current["updated_at"] = datetime.now(timezone.utc).isoformat()
    p = _project_path(project_id) / "project.json"
    p.write_text(json.dumps(current, indent=2), encoding="utf-8")
    return current


def list_stem_files(project_id: str) -> list[dict]:
    project_dir = _project_path(project_id)
    if not project_dir.exists():
        raise FileNotFoundError(f"Project not found: {project_id}")

    stems_dir = project_dir / "stems"
    stems_dir.mkdir(parents=True, exist_ok=True)

    out: list[dict] = []
    for f in stems_dir.glob("**/*"):
        if not f.is_file():
            continue
        stat = f.stat()
        out.append(
            {
                "stem_id": f.stem,
                "file_name": f.name,
                "path": f.as_posix(),
                "updated_at": datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat(),
                "size_bytes": int(stat.st_size),
            }
        )

    out.sort(key=lambda item: item["updated_at"], reverse=True)
    return out


def update_mixer_settings(project_id: str, channels: dict, selected_stem_id: str | None) -> dict:
    project = get_project(project_id)
    current = project.get("mixer_settings", {})
    if not isinstance(current, dict):
        current = {}

    current["channels"] = channels
    current["selected_stem_id"] = selected_stem_id
    current["updated_at"] = datetime.now(timezone.utc).isoformat()

    return update_project(project_id, {"mixer_settings": current})
