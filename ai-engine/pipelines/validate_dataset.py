#!/usr/bin/env python3
"""Validate Gandharva dataset entries against the metadata schema.

Usage:
    python validate_dataset.py --data-dir <path>

Each item in <data-dir> must have a paired audio file and a JSON sidecar with
the same stem, e.g.:

    data-dir/
        charukesi_01.wav
        charukesi_01.json    ← metadata following metadata_schema.json
        bhairavi_01.mp3
        bhairavi_01.json

Exit code 0 = all valid.  Exit code 1 = one or more errors.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

# Required fields per metadata_schema.json
_REQUIRED_FIELDS = {"title", "artist", "genre", "license", "usage_rights"}
_AUDIO_EXTENSIONS = {".wav", ".mp3", ".flac", ".aif", ".aiff", ".ogg", ".m4a"}
_ALLOWED_LICENSES = {
    "CC0-1.0", "CC-BY-4.0", "CC-BY-SA-4.0", "Apache-2.0", "MIT",
    "ODbL-1.0", "public-domain",
}


def validate_item(audio_path: Path, meta_path: Path) -> list[str]:
    """Return a list of error strings (empty = valid)."""
    errors: list[str] = []

    # ── Audio file checks ────────────────────────────────────────────────────
    if not audio_path.exists():
        errors.append(f"[audio] missing: {audio_path}")
        return errors  # no point checking metadata
    if audio_path.stat().st_size == 0:
        errors.append(f"[audio] zero-byte file: {audio_path}")

    # ── Metadata checks ──────────────────────────────────────────────────────
    if not meta_path.exists():
        errors.append(f"[meta] missing sidecar JSON: {meta_path}")
        return errors
    try:
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        errors.append(f"[meta] invalid JSON in {meta_path.name}: {exc}")
        return errors

    for field in _REQUIRED_FIELDS:
        if not meta.get(field):
            errors.append(f"[meta] required field missing or empty: '{field}' in {meta_path.name}")

    license_val = meta.get("license", "")
    if license_val and license_val not in _ALLOWED_LICENSES:
        errors.append(
            f"[meta] unrecognised license '{license_val}' in {meta_path.name}. "
            f"Allowed: {', '.join(sorted(_ALLOWED_LICENSES))}"
        )

    usage = meta.get("usage_rights", "")
    if not usage:
        errors.append(f"[meta] usage_rights must not be empty in {meta_path.name}")

    return errors


def validate_directory(data_dir: Path) -> tuple[int, int]:
    """Validate all audio+sidecar pairs under *data_dir*.

    Returns (ok_count, error_count).
    """
    audio_files = [
        f for f in data_dir.rglob("*")
        if f.is_file() and f.suffix.lower() in _AUDIO_EXTENSIONS
    ]

    if not audio_files:
        print(f"WARNING: no audio files found under {data_dir}", file=sys.stderr)
        return 0, 0

    ok = 0
    errors = 0
    for audio in sorted(audio_files):
        meta = audio.with_suffix(".json")
        item_errors = validate_item(audio, meta)
        if item_errors:
            errors += 1
            print(f"FAIL  {audio.name}")
            for e in item_errors:
                print(f"      {e}")
        else:
            ok += 1
            print(f"OK    {audio.name}")

    print(f"\n{'─'*50}")
    print(f"Result: {ok} valid, {errors} invalid out of {ok + errors} items.")
    return ok, errors


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate Gandharva dataset entries.")
    parser.add_argument("--data-dir", required=True, help="Root directory of dataset items.")
    args = parser.parse_args()

    data_dir = Path(args.data_dir)
    if not data_dir.is_dir():
        print(f"ERROR: not a directory: {data_dir}", file=sys.stderr)
        return 1

    _, error_count = validate_directory(data_dir)
    return 0 if error_count == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
