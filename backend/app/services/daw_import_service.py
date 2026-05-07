"""DAW project-file import helpers.

Supported formats:
- Ableton Live (.als)  — gzipped XML; extracts AudioClip sample references + track names.
- Reaper (.rpp)        — plain-text S-expression; extracts SOURCE WAV lines.
- Logic Pro (.logicx)  — macOS bundle (directory); parses binary plist for audio file refs.

Each parser returns a normalised dict:
    {
        "format": "ableton" | "reaper" | "logic",
        "project_name": str,
        "tracks": [{"name": str, "type": str, "clips": [{"name": str, "sample_path": str | None}]}],
        "audio_references": [str],   # deduplicated list of discovered audio file paths
        "raw_errors": [str],         # non-fatal parsing warnings
    }
"""

from __future__ import annotations

import gzip
import plistlib
import re
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any


# ──────────────────────────────────────────────────────────────────────────────
# Ableton Live (.als)
# ──────────────────────────────────────────────────────────────────────────────

def _parse_als(file_path: Path) -> dict[str, Any]:
    errors: list[str] = []
    try:
        with gzip.open(file_path, "rb") as fh:
            raw = fh.read()
    except Exception as exc:
        raise ValueError(f"Cannot decompress .als file: {exc}") from exc

    try:
        root = ET.fromstring(raw)
    except ET.ParseError as exc:
        raise ValueError(f"Cannot parse Ableton XML: {exc}") from exc

    project_name = file_path.stem
    tracks: list[dict] = []
    audio_refs: list[str] = []

    # Ableton tracks are under /Ableton/LiveSet/Tracks/AudioTrack (and MidiTrack etc.)
    live_set = root.find("LiveSet")
    if live_set is None:
        errors.append("No LiveSet element found; file may be malformed.")
        return _normalise("ableton", project_name, tracks, audio_refs, errors)

    tracks_elem = live_set.find("Tracks")
    if tracks_elem is None:
        errors.append("No Tracks element found.")
        return _normalise("ableton", project_name, tracks, audio_refs, errors)

    for track_elem in tracks_elem:
        track_type = track_elem.tag  # AudioTrack, MidiTrack, ReturnTrack, MasterTrack
        name_elem = track_elem.find("Name/EffectiveName")
        track_name = name_elem.get("Value", "Unnamed") if name_elem is not None else "Unnamed"

        clips: list[dict] = []
        # Audio clips live under ArrangerAutomation/Events/AudioClip or
        # ClipSlotList/ClipSlot/ClipSlot/AudioClip (session view)
        for clip_elem in track_elem.iter("AudioClip"):
            clip_name_elem = clip_elem.find("Name")
            clip_name = clip_name_elem.get("Value", "clip") if clip_name_elem is not None else "clip"

            sample_ref = clip_elem.find(".//SampleRef/FileRef")
            sample_path: str | None = None
            if sample_ref is not None:
                # Relative path is stored in RelativePath; absolute in Path
                rel_path_elems = sample_ref.findall("RelativePathElement")
                rel_parts = [e.get("Dir", "") for e in rel_path_elems]
                name_elem2 = sample_ref.find("Name")
                fname = name_elem2.get("Value", "") if name_elem2 is not None else ""
                if rel_parts or fname:
                    sample_path = "/".join(filter(None, rel_parts + [fname])) or None
                if sample_path:
                    audio_refs.append(sample_path)

            clips.append({"name": clip_name, "sample_path": sample_path})

        tracks.append({"name": track_name, "type": track_type, "clips": clips})

    return _normalise("ableton", project_name, tracks, audio_refs, errors)


# ──────────────────────────────────────────────────────────────────────────────
# Reaper (.rpp)
# ──────────────────────────────────────────────────────────────────────────────

_RPP_TRACK_NAME_RE = re.compile(r'^\s*NAME\s+"([^"]*)"', re.IGNORECASE)
_RPP_SOURCE_FILE_RE = re.compile(r'^\s*FILE\s+"([^"]*)"', re.IGNORECASE)
_RPP_TRACK_START_RE = re.compile(r'^\s*<TRACK\b', re.IGNORECASE)
_RPP_ITEM_START_RE  = re.compile(r'^\s*<ITEM\b',  re.IGNORECASE)
_RPP_BLOCK_END_RE   = re.compile(r'^\s*>')


def _parse_rpp(file_path: Path) -> dict[str, Any]:
    errors: list[str] = []
    try:
        lines = file_path.read_text(encoding="utf-8", errors="replace").splitlines()
    except Exception as exc:
        raise ValueError(f"Cannot read .rpp file: {exc}") from exc

    project_name = file_path.stem
    tracks: list[dict] = []
    audio_refs: list[str] = []

    current_track: dict | None = None
    current_item: dict | None = None
    depth = 0
    track_depth = -1
    item_depth = -1

    for line in lines:
        if _RPP_TRACK_START_RE.match(line):
            current_track = {"name": "Unnamed", "type": "audio", "clips": []}
            track_depth = depth + 1
            depth += 1
            continue
        if _RPP_ITEM_START_RE.match(line) and current_track is not None:
            current_item = {"name": "item", "sample_path": None}
            item_depth = depth + 1
            depth += 1
            continue
        if line.strip().startswith("<"):
            depth += 1
            continue
        if _RPP_BLOCK_END_RE.match(line):
            if depth == item_depth and current_item is not None and current_track is not None:
                current_track["clips"].append(current_item)
                current_item = None
                item_depth = -1
            elif depth == track_depth and current_track is not None:
                tracks.append(current_track)
                current_track = None
                track_depth = -1
            depth = max(0, depth - 1)
            continue

        if current_track is not None:
            m = _RPP_TRACK_NAME_RE.match(line)
            if m:
                current_track["name"] = m.group(1)
        if current_item is not None:
            m = _RPP_SOURCE_FILE_RE.match(line)
            if m:
                current_item["sample_path"] = m.group(1)
                audio_refs.append(m.group(1))
                fname = Path(m.group(1)).stem
                current_item["name"] = fname

    return _normalise("reaper", project_name, tracks, audio_refs, errors)


# ──────────────────────────────────────────────────────────────────────────────
# Logic Pro (.logicx) — macOS bundle
# ──────────────────────────────────────────────────────────────────────────────

def _parse_logicx(file_path: Path) -> dict[str, Any]:
    errors: list[str] = []
    project_name = file_path.stem
    tracks: list[dict] = []
    audio_refs: list[str] = []

    if not file_path.is_dir():
        raise ValueError(".logicx path must be a directory bundle.")

    # Primary data file is usually projectData or a .plist inside the bundle
    candidates = list(file_path.rglob("*.plist")) + list(file_path.rglob("projectData"))
    if not candidates:
        errors.append("No plist/projectData found in .logicx bundle.")
        return _normalise("logic", project_name, tracks, audio_refs, errors)

    plist_data: dict = {}
    for candidate in candidates:
        try:
            with candidate.open("rb") as fh:
                plist_data = plistlib.load(fh)
            break
        except Exception as exc:
            errors.append(f"Could not parse {candidate.name}: {exc}")

    # Logic plist structure varies by version; do a best-effort recursive search
    # for keys that contain audio file references.
    def _walk(obj: Any, depth: int = 0) -> None:
        if depth > 12:
            return
        if isinstance(obj, dict):
            name = obj.get("name") or obj.get("trackName") or obj.get("audioFileName") or ""
            path = obj.get("path") or obj.get("audioFilePath") or obj.get("mediaPath") or ""
            if path and isinstance(path, str):
                audio_refs.append(path)
                tracks.append({
                    "name": name or Path(path).stem,
                    "type": "audio",
                    "clips": [{"name": Path(path).stem, "sample_path": path}],
                })
            for v in obj.values():
                _walk(v, depth + 1)
        elif isinstance(obj, list):
            for item in obj:
                _walk(item, depth + 1)

    _walk(plist_data)

    if not tracks:
        # Fallback: list media files in the bundle
        for media in file_path.rglob("*.wav"):
            audio_refs.append(media.as_posix())
            tracks.append({
                "name": media.stem,
                "type": "audio",
                "clips": [{"name": media.stem, "sample_path": media.as_posix()}],
            })
        for media in file_path.rglob("*.aif"):
            audio_refs.append(media.as_posix())
            tracks.append({
                "name": media.stem,
                "type": "audio",
                "clips": [{"name": media.stem, "sample_path": media.as_posix()}],
            })

    return _normalise("logic", project_name, tracks, audio_refs, errors)


# ──────────────────────────────────────────────────────────────────────────────
# Public API
# ──────────────────────────────────────────────────────────────────────────────

def _normalise(
    fmt: str,
    project_name: str,
    tracks: list[dict],
    audio_refs: list[str],
    errors: list[str],
) -> dict[str, Any]:
    seen: set[str] = set()
    deduped = [r for r in audio_refs if r not in seen and not seen.add(r)]  # type: ignore[func-returns-value]
    return {
        "format": fmt,
        "project_name": project_name,
        "tracks": tracks,
        "audio_references": deduped,
        "raw_errors": errors,
    }


def import_daw_project(file_path: str) -> dict[str, Any]:
    """Parse a DAW project file and return normalised track/clip data.

    Raises ValueError for unrecognised or malformed files.
    """
    p = Path(file_path)
    ext = p.suffix.lower()

    if ext == ".als":
        return _parse_als(p)
    if ext == ".rpp":
        return _parse_rpp(p)
    if ext == ".logicx":
        return _parse_logicx(p)

    raise ValueError(
        f"Unsupported DAW project format: '{ext}'. "
        "Supported: .als (Ableton), .rpp (Reaper), .logicx (Logic Pro)."
    )
