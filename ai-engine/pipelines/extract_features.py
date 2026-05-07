#!/usr/bin/env python3
"""Extract audio features from a dataset directory for classifier training.

Usage:
    python extract_features.py --data-dir <path> --out-dir <path>

For each valid audio+sidecar pair the script extracts:
    - 40-dim MFCC statistics (mean + std) → 80 values
    - 12-dim chroma mean                  → 12 values
    - Spectral centroid mean/std          →  2 values
    - Spectral bandwidth mean/std         →  2 values
    - RMS energy mean/std                 →  2 values
    - Zero-crossing rate mean/std         →  2 values
    - Tempo (BPM)                         →  1 value
    Total feature vector: 101 values

Output: {out-dir}/features.npz with arrays:
    X        — float32 (N, 101)
    y_raga   — str     (N,) raga labels (empty string if unlabelled)
    y_tala   — str     (N,) tala labels
    files    — str     (N,) source audio paths
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

_AUDIO_EXTENSIONS = {".wav", ".mp3", ".flac", ".aif", ".aiff", ".ogg", ".m4a"}


def _try_import_librosa():
    try:
        import librosa  # noqa: PLC0415
        return librosa
    except ImportError:
        print("ERROR: librosa is required. Install with: pip install librosa", file=sys.stderr)
        sys.exit(1)


def extract_features(audio_path: Path, librosa) -> np.ndarray:
    """Return a 1-D float32 feature vector for one audio file."""
    y, sr = librosa.load(audio_path, sr=22050, mono=True, duration=60.0)

    mfcc = librosa.feature.mfcc(y=y, sr=sr, n_mfcc=40)
    mfcc_feat = np.concatenate([mfcc.mean(axis=1), mfcc.std(axis=1)])  # (80,)

    chroma = librosa.feature.chroma_cqt(y=y, sr=sr)
    chroma_feat = chroma.mean(axis=1)  # (12,)

    sc = librosa.feature.spectral_centroid(y=y, sr=sr)
    sb = librosa.feature.spectral_bandwidth(y=y, sr=sr)
    rms = librosa.feature.rms(y=y)
    zcr = librosa.feature.zero_crossing_rate(y)
    band_feats = np.array([
        sc.mean(), sc.std(),
        sb.mean(), sb.std(),
        rms.mean(), rms.std(),
        zcr.mean(), zcr.std(),
    ])  # (8,)

    tempo_arr, _ = librosa.beat.beat_track(y=y, sr=sr)
    tempo = float(tempo_arr) if np.ndim(tempo_arr) == 0 else float(tempo_arr[0])
    tempo_feat = np.array([tempo])  # (1,)

    return np.concatenate([mfcc_feat, chroma_feat, band_feats, tempo_feat]).astype(np.float32)


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract features from Gandharva dataset.")
    parser.add_argument("--data-dir", required=True)
    parser.add_argument("--out-dir",  required=True)
    args = parser.parse_args()

    librosa = _try_import_librosa()

    data_dir = Path(args.data_dir)
    out_dir  = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    audio_files = sorted(
        f for f in data_dir.rglob("*")
        if f.is_file() and f.suffix.lower() in _AUDIO_EXTENSIONS
    )

    if not audio_files:
        print(f"ERROR: no audio files found in {data_dir}", file=sys.stderr)
        return 1

    X_list: list[np.ndarray] = []
    raga_labels: list[str] = []
    tala_labels: list[str] = []
    file_paths: list[str]  = []

    for idx, audio in enumerate(audio_files, 1):
        print(f"[{idx}/{len(audio_files)}] {audio.name} … ", end="", flush=True)
        try:
            feat = extract_features(audio, librosa)
        except Exception as exc:
            print(f"SKIP ({exc})")
            continue

        meta_path = audio.with_suffix(".json")
        raga = ""
        tala = ""
        if meta_path.exists():
            try:
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
                raga = meta.get("raga", "") or ""
                tala = meta.get("tala", "") or ""
            except Exception:
                pass

        X_list.append(feat)
        raga_labels.append(raga)
        tala_labels.append(tala)
        file_paths.append(audio.as_posix())
        print("OK")

    if not X_list:
        print("ERROR: no features extracted.", file=sys.stderr)
        return 1

    X = np.stack(X_list)  # (N, 101)
    out_path = out_dir / "features.npz"
    np.savez(
        out_path,
        X=X,
        y_raga=np.array(raga_labels, dtype=object),
        y_tala=np.array(tala_labels, dtype=object),
        files=np.array(file_paths, dtype=object),
    )
    print(f"\nSaved {X.shape[0]} samples × {X.shape[1]} features → {out_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
