from pathlib import Path
import threading
from typing import Callable

import librosa
import numpy as np

from app.services.raga_tala_service import (
    classify_raga,
    classify_tala,
    detect_chords,
    detect_instruments_vocal,
    estimate_mood,
    extract_pitch_contour,
    extract_swara_distribution,
    get_raga_detail,
)


def _estimate_key(y: np.ndarray, sr: int) -> str:
    chroma = librosa.feature.chroma_cqt(y=y, sr=sr)
    strength = chroma.mean(axis=1)
    note_names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
    return note_names[int(np.argmax(strength))]


def _build_result(y: np.ndarray, sr: int, f0: np.ndarray, tempo_bpm: float) -> dict:
    """Assemble the full analysis result dict from pre-computed features."""
    valid_f0 = f0[~np.isnan(f0)]
    pitch_mean = float(np.mean(valid_f0)) if valid_f0.size > 0 else 0.0
    pitch_std  = float(np.std(valid_f0))  if valid_f0.size > 0 else 0.0

    points = librosa.util.normalize(y)
    step = max(1, len(points) // 1200)
    waveform_points = points[::step][:1200].astype(float).tolist()

    key = _estimate_key(y, sr)
    raga_candidates = classify_raga(y, sr)
    tala_candidates = classify_tala(y, sr, tempo_bpm)

    top_raga = raga_candidates[0]["name"] if raga_candidates else ""
    raga_detail    = get_raga_detail(top_raga)
    swara_dist     = extract_swara_distribution(y, sr)
    mood_result    = estimate_mood(y, sr, tempo_bpm, top_raga)
    chord_events          = detect_chords(y, sr)
    instrument_detection  = detect_instruments_vocal(y, sr)
    pitch_contour         = extract_pitch_contour(f0, sr)

    # Unique chord progression (ordered by first appearance)
    seen: set[str] = set()
    chord_progression: list[str] = []
    for ev in chord_events:
        c = ev["chord"]
        if c not in seen:
            seen.add(c)
            chord_progression.append(c)

    return {
        "tempo_bpm":        tempo_bpm,
        "key_estimate":     key,
        "pitch_hz_mean":    pitch_mean,
        "pitch_hz_std":     pitch_std,
        "waveform_points":  waveform_points,
        "raga_candidates":  raga_candidates,
        "tala_candidates":  tala_candidates,
        # ── New fields ──────────────────────────────────────────────────
        "raga_detail":        raga_detail,
        "swara_distribution": swara_dist,
        "mood":               mood_result,
        "chord_events":          chord_events,
        "chord_progression":     chord_progression,
        "pitch_contour":         pitch_contour,
        "instrument_detection":  instrument_detection,
    }


def analyze_audio(file_path: str) -> dict:
    path = Path(file_path)
    if not path.exists():
        raise FileNotFoundError(f"Audio not found: {file_path}")

    y, sr = librosa.load(path.as_posix(), sr=22050, mono=True)
    if y.size == 0:
        raise ValueError("Empty audio file")

    tempo_bpm, _ = librosa.beat.beat_track(y=y, sr=sr)
    f0, _, _ = librosa.pyin(
        y,
        fmin=librosa.note_to_hz("C2"),
        fmax=librosa.note_to_hz("C7"),
    )

    return _build_result(y, sr, f0, float(tempo_bpm))


def analyze_audio_with_progress(
    file_path: str,
    progress: Callable[[float, str], None],
    cancel_event: threading.Event,
) -> dict:
    progress(0.05, "loading audio")
    if cancel_event.is_set():
        raise RuntimeError("cancelled")

    path = Path(file_path)
    if not path.exists():
        raise FileNotFoundError(f"Audio not found: {file_path}")

    y, sr = librosa.load(path.as_posix(), sr=22050, mono=True)
    if y.size == 0:
        raise ValueError("Empty audio file")

    progress(0.2, "estimating tempo")
    if cancel_event.is_set():
        raise RuntimeError("cancelled")
    tempo_bpm, _ = librosa.beat.beat_track(y=y, sr=sr)

    progress(0.4, "tracking pitch")
    if cancel_event.is_set():
        raise RuntimeError("cancelled")
    f0, _, _ = librosa.pyin(
        y,
        fmin=librosa.note_to_hz("C2"),
        fmax=librosa.note_to_hz("C7"),
    )

    progress(0.6, "detecting chords and swaras")
    if cancel_event.is_set():
        raise RuntimeError("cancelled")

    progress(0.8, "ranking raga/tala and estimating mood")
    if cancel_event.is_set():
        raise RuntimeError("cancelled")

    result = _build_result(y, sr, f0, float(tempo_bpm))

    progress(1.0, "analysis complete")
    return result
