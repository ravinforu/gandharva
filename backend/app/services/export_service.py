from __future__ import annotations

import json
import shutil
import zipfile
from datetime import datetime, timezone
from pathlib import Path

from app.core.config import PROJECTS_DIR


def export_project_bundle(project_id: str, formats: list[str], include_zip: bool) -> dict:
    project_dir = PROJECTS_DIR / project_id
    if not project_dir.exists():
        raise FileNotFoundError(f"Project not found: {project_id}")

    ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    export_dir = project_dir / "exports" / f"export_{ts}"
    export_dir.mkdir(parents=True, exist_ok=True)

    copied_files: list[str] = []
    warnings: list[str] = []

    for folder_name in ["mix", "stems", "lyrics", "analysis", "midi"]:
        src_dir = project_dir / folder_name
        if not src_dir.exists():
            continue
        dst_dir = export_dir / folder_name
        dst_dir.mkdir(parents=True, exist_ok=True)
        for file in src_dir.glob("**/*"):
            if file.is_file():
                dst = dst_dir / file.name
                shutil.copy2(file, dst)
                copied_files.append(dst.as_posix())

    normalized_formats = {fmt.lower() for fmt in formats}
    unsupported = normalized_formats - {"wav", "flac", "mp3", "zip", "project"}
    if unsupported:
        warnings.append(f"Unsupported export formats ignored: {', '.join(sorted(unsupported))}")

    manifest = {
        "project_id": project_id,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "formats_requested": sorted(normalized_formats),
        "copied_files": copied_files,
        "warnings": warnings,
    }
    manifest_path = export_dir / "export_manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    zip_path = None
    if include_zip or "zip" in normalized_formats:
        zip_path = project_dir / "exports" / f"export_{ts}.zip"
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
            for file in export_dir.glob("**/*"):
                if file.is_file():
                    zf.write(file, arcname=file.relative_to(export_dir))

    return {
        "export_dir": export_dir.as_posix(),
        "zip_path": zip_path.as_posix() if zip_path else None,
        "warnings": warnings,
        "manifest": manifest_path.as_posix(),
    }
