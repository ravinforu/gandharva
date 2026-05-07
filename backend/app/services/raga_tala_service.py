"""
Raga and Tala classifiers using signal-processing feature extraction.

Raga classification
-------------------
Strategy: extract the per-semitone chroma energy distribution from the full audio,
then compute cosine similarity against each raga's characteristic note-weight profile.
The 12-element profile vector encodes which swara (scale degrees) are emphasised in
that raga.  Index mapping follows librosa's chroma order:
  0=C  1=C#  2=D  3=D#  4=E  5=F  6=F#  7=G  8=G#  9=A  10=A#  11=B

Tala classification
-------------------
Strategy:
1. Get beat positions from librosa.beat.beat_track.
2. Build a sparse "beat presence" signal and compute autocorrelation.
3. The autocorrelation peak beyond lag-1 identifies the dominant inter-beat
   grouping (cycle length in beats).
4. Score each known tala against (a) how well the inferred cycle length matches
   the tala's beat count and (b) how well the tempo sits in the tala's typical
   range.  Combine into a confidence score and return top candidates.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np


# ─── Raga profiles ────────────────────────────────────────────────────────────
# Each vector has 12 floats.  Indices of active / emphasised swaras are set to 1.0;
# the rest are 0.0.  Ragas with vivadi (two versions of a note) or gamaka-dominated
# notes get fractional weights (0.5) for the weaker variant.
# Profiles are L2-normalised at runtime.

_RAW_RAGA_PROFILES: dict[str, list[float]] = {
    # ── Carnatic ──────────────────────────────────────────────────────────────
    # Shankarabharanam  Sa Ri2 Ga3 Ma1 Pa Dha2 Ni3  (major scale)
    "Shankarabharanam":  [1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 1],
    # Kalyani  Sa Ri2 Ga3 Ma2 Pa Dha2 Ni3  (#4 = F#)
    "Kalyani":           [1, 0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1],
    # Charukesi  Sa Ri2 Ga3 Ma1 Pa Dha1 Ni3  (b6 = Ab)
    "Charukesi":         [1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 0, 1],
    # Bhairavi  Sa Ri1 Ga2 Ma1 Pa Dha1 Ni2  (natural minor / blues-ish)
    "Bhairavi":          [1, 1, 0, 1, 0, 1, 0, 1, 1, 0, 1, 0],
    # Todi  Sa Ri1 Ga2 Ma2 Pa Dha1 Ni3
    "Todi":              [1, 1, 0, 1, 0, 0, 1, 1, 1, 0, 0, 1],
    # Mohanam  Sa Ri2 Ga3 Pa Dha2  (pentatonic major)
    "Mohanam":           [1, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0],
    # Hindolam / Malkauns  Sa Ga2 Ma1 Dha1 Ni2  (pentatonic minor)
    "Hindolam":          [1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0],
    # Hamsadhwani  Sa Ri2 Ga3 Pa Ni3
    "Hamsadhwani":       [1, 0, 1, 0, 1, 0, 0, 1, 0, 0, 0, 1],
    # Natabhairavi  Sa Ri2 Ga2 Ma1 Pa Dha1 Ni2  (natural minor)
    "Natabhairavi":      [1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0],
    # Kharaharapriya  Sa Ri2 Ga2 Ma1 Pa Dha2 Ni2  (Dorian)
    "Kharaharapriya":    [1, 0, 1, 1, 0, 1, 0, 1, 0, 1, 1, 0],
    # Harikambhoji  Sa Ri2 Ga3 Ma1 Pa Dha2 Ni2  (Mixolydian)
    "Harikambhoji":      [1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0],
    # Mayamalavagowla  Sa Ri1 Ga3 Ma1 Pa Dha1 Ni3  (double harmonic)
    "Mayamalavagowla":   [1, 1, 0, 0, 1, 1, 0, 1, 1, 0, 0, 1],
    # Purvi  Sa Ri1 Ga3 Ma2 Pa Dha1 Ni3
    "Purvi":             [1, 1, 0, 0, 1, 0, 1, 1, 1, 0, 0, 1],
    # Durga  Sa Ri2 Ma1 Pa Dha2  (suspended pentatonic)
    "Durga":             [1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 0],
    # ── Hindustani ────────────────────────────────────────────────────────────
    # Yaman  (= Kalyani)  Sa Re Ga Ma(t) Pa Dha Ni
    "Yaman":             [1, 0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1],
    # Bhairav  Sa Re(k) Ga Pa Dha(k) Ni  (double harmonic)
    "Bhairav":           [1, 1, 0, 0, 1, 1, 0, 1, 1, 0, 0, 1],
    # Darbari Kanada  Sa Re Ga(k) Ma Pa Dha(k) Ni(k)
    "Darbari Kanada":    [1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0],
    # Kafi  Sa Re Ga(k) Ma Pa Dha Ni(k)  (Dorian)
    "Kafi":              [1, 0, 1, 1, 0, 1, 0, 1, 0, 1, 1, 0],
    # Marwa  Sa Re(k) Ga Ma(t) Dha Ni  (no Pa)
    "Marwa":             [1, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1],
    # Kedar  Sa Re Ga Ma Ma(t) Pa Dha Ni
    "Kedar":             [1, 0, 1, 0, 1, 1, 1, 1, 0, 1, 0, 1],
    # Desh  Sa Re Ga Ma Pa Dha Ni(k)  (Khamaj-adjacent)
    "Desh":              [1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0],
    # Bhimpalasi  Sa Re Ga(k) Ma Pa Dha Ni(k)
    "Bhimpalasi":        [1, 0, 1, 1, 0, 1, 0, 1, 0, 1, 1, 0],
}

# Pre-normalise all raga vectors once at import time
_RAGA_PROFILES: dict[str, np.ndarray] = {}
for _name, _vec in _RAW_RAGA_PROFILES.items():
    _arr = np.array(_vec, dtype=float)
    norm = np.linalg.norm(_arr)
    _RAGA_PROFILES[_name] = _arr / norm if norm > 0 else _arr


# ─── Tala profiles ────────────────────────────────────────────────────────────
# beat_counts: typical beats in one avarta/cycle
# tempo_min/max: plausible BPM range (approximate — talas can be performed at
# multiple speeds; these cover the most common renditions).

_TALA_PROFILES: list[dict[str, Any]] = [
    # ── Carnatic ──────────────────────────────────────────────────────────────
    {"name": "Adi Tala",       "beat_counts": [8],       "tempo_min": 50,  "tempo_max": 160},
    {"name": "Rupaka Tala",    "beat_counts": [6],        "tempo_min": 50,  "tempo_max": 140},
    {"name": "Khanda Chapu",   "beat_counts": [5],        "tempo_min": 70,  "tempo_max": 180},
    {"name": "Misra Chapu",    "beat_counts": [7],        "tempo_min": 50,  "tempo_max": 140},
    {"name": "Sankeerna Chapu","beat_counts": [9],        "tempo_min": 50,  "tempo_max": 120},
    {"name": "Dhruva Tala",    "beat_counts": [14],       "tempo_min": 30,  "tempo_max": 80},
    {"name": "Matya Tala",     "beat_counts": [9],        "tempo_min": 40,  "tempo_max": 100},
    {"name": "Ata Tala",       "beat_counts": [14],       "tempo_min": 30,  "tempo_max": 80},
    # ── Hindustani ────────────────────────────────────────────────────────────
    {"name": "Teentaal",       "beat_counts": [16],       "tempo_min": 30,  "tempo_max": 130},
    {"name": "Ektaal",         "beat_counts": [12],       "tempo_min": 30,  "tempo_max": 100},
    {"name": "Jhaptaal",       "beat_counts": [10],       "tempo_min": 40,  "tempo_max": 120},
    {"name": "Rupaktal",       "beat_counts": [7],        "tempo_min": 50,  "tempo_max": 140},
    {"name": "Dadra",          "beat_counts": [6],        "tempo_min": 80,  "tempo_max": 200},
    {"name": "Keherwa",        "beat_counts": [8],        "tempo_min": 70,  "tempo_max": 200},
    {"name": "Deepchandi",     "beat_counts": [14],       "tempo_min": 25,  "tempo_max": 70},
    {"name": "Tilwada",        "beat_counts": [16],       "tempo_min": 25,  "tempo_max": 70},
    {"name": "Jhoomra",        "beat_counts": [14],       "tempo_min": 25,  "tempo_max": 70},
    {"name": "Dhamar",         "beat_counts": [14],       "tempo_min": 25,  "tempo_max": 80},
    {"name": "Chautal",        "beat_counts": [12],       "tempo_min": 30,  "tempo_max": 90},
    {"name": "Brahmataal",     "beat_counts": [28],       "tempo_min": 15,  "tempo_max": 50},
]


# ─── Raga classifier ──────────────────────────────────────────────────────────

def classify_raga(y: np.ndarray, sr: int, top_n: int = 5) -> list[dict[str, Any]]:
    """Return top-n raga candidates with cosine-similarity confidence scores.

    Uses the mean CQT chroma profile of the audio as the feature vector.
    Confidence values are softmax-normalised cosine similarities so that they
    sum to ~1 across all returned candidates (relative, not absolute probability).
    """
    # CQT chroma captures harmonic content more accurately than STFT chroma
    chroma = _safe_chroma(y, sr)                # (12,)
    chroma_norm = np.linalg.norm(chroma)
    if chroma_norm < 1e-8:
        # Silent audio — return uniform low confidence
        n = len(_RAGA_PROFILES)
        names = list(_RAGA_PROFILES.keys())[:top_n]
        return [{"name": n, "confidence": round(1.0 / len(_RAGA_PROFILES), 3)} for n in names]

    chroma_unit = chroma / chroma_norm

    # Compute cosine similarities
    scores: list[tuple[str, float]] = []
    for name, profile in _RAGA_PROFILES.items():
        sim = float(np.dot(chroma_unit, profile))   # both unit-length → cosine
        scores.append((name, sim))

    scores.sort(key=lambda x: x[1], reverse=True)
    top = scores[:top_n]

    # Softmax over top scores for relative confidence
    vals = np.array([s for _, s in top])
    exp_vals = np.exp((vals - vals.max()) * 6)   # temperature-scaled softmax
    soft = exp_vals / exp_vals.sum()

    return [
        {"name": name, "confidence": round(float(conf), 4)}
        for (name, _), conf in zip(top, soft)
    ]


def _safe_chroma(y: np.ndarray, sr: int) -> np.ndarray:
    """Compute mean chroma from CQT; fall back to STFT chroma on error."""
    try:
        import librosa
        chroma = librosa.feature.chroma_cqt(y=y, sr=sr, bins_per_octave=36)
        return chroma.mean(axis=1)
    except Exception:
        try:
            import librosa
            chroma = librosa.feature.chroma_stft(y=y, sr=sr)
            return chroma.mean(axis=1)
        except Exception:
            return np.ones(12, dtype=float) / 12.0


# ─── Tala classifier ──────────────────────────────────────────────────────────

def classify_tala(
    y: np.ndarray,
    sr: int,
    tempo_bpm: float,
    top_n: int = 5,
) -> list[dict[str, Any]]:
    """Return top-n tala candidates.

    Feature extraction
    ------------------
    1. Extract beat frames → build a sparse binary beat signal.
    2. Compute normalised autocorrelation of that signal.
    3. Find the dominant periodicity peak (the lag that maximises autocorr
       beyond lag-1).  Convert the lag (in frames) to a beat-cycle length.

    Scoring
    -------
    For each tala, two sub-scores are multiplied:
    - beat_score  : how close the inferred cycle length is to the tala's
                    beat count (Gaussian-like decay).
    - tempo_score : whether the tempo falls inside the tala's typical range;
                    smoothly penalised outside.
    Final scores are softmax-normalised.
    """
    import librosa

    # Get beat frames
    _, beat_frames = librosa.beat.beat_track(y=y, sr=sr)

    inferred_cycle = _infer_beat_cycle(beat_frames)

    scores: list[tuple[str, float]] = []
    for tala in _TALA_PROFILES:
        beat_score = _beat_count_score(inferred_cycle, tala["beat_counts"])
        tempo_score = _tempo_range_score(tempo_bpm, tala["tempo_min"], tala["tempo_max"])
        scores.append((tala["name"], beat_score * tempo_score))

    scores.sort(key=lambda x: x[1], reverse=True)
    top = scores[:top_n]

    vals = np.array([s for _, s in top])
    if vals.max() < 1e-8:
        # No meaningful signal — return uniform
        return [{"name": n, "confidence": round(1.0 / len(_TALA_PROFILES), 4)} for n, _ in top]

    exp_vals = np.exp((vals - vals.max()) * 4)
    soft = exp_vals / exp_vals.sum()

    return [
        {"name": name, "confidence": round(float(conf), 4)}
        for (name, _), conf in zip(top, soft)
    ]


def _infer_beat_cycle(beat_frames: np.ndarray, max_cycle: int = 32) -> float:
    """Infer cycle length (in beats) using beat-position autocorrelation."""
    if len(beat_frames) < 4:
        return 8.0   # default assumption

    # Build a beat-count signal (1 at each beat index, 0 elsewhere)
    n_beats = len(beat_frames)
    beat_signal = np.zeros(n_beats)
    beat_signal[:] = 1.0   # all present (we care about inter-beat spacing)

    # Compute inter-onset intervals in frames
    iois = np.diff(beat_frames.astype(float))
    if iois.size == 0:
        return 8.0

    # Build autocorrelation of a "beat index" signal that encodes relative
    # beat positions within a window.  We compute acf on the normalised IOI
    # sequence to find repeating groupings.
    acf_len = min(max_cycle, len(iois))
    acf = np.zeros(acf_len)
    for lag in range(1, acf_len):
        if lag >= len(iois):
            break
        acf[lag] = float(np.corrcoef(iois[:-lag], iois[lag:])[0, 1])

    # Find the first significant peak in acf[2:]
    acf_search = acf[2:]
    if acf_search.size == 0 or np.isnan(acf_search).all():
        return 8.0

    acf_search = np.nan_to_num(acf_search)
    best_lag = int(np.argmax(acf_search)) + 2   # +2 because we sliced from index 2

    # The dominant period represents beat groupings of size `best_lag`
    # clamp to sensible range
    cycle = max(4.0, min(float(best_lag), float(max_cycle)))
    return cycle


def _beat_count_score(inferred: float, beat_counts: list[int], sigma: float = 2.5) -> float:
    """Gaussian score: how close inferred cycle is to any of the tala's beat counts."""
    best = min(abs(inferred - bc) for bc in beat_counts)
    return math.exp(-0.5 * (best / sigma) ** 2)


def _tempo_range_score(tempo: float, t_min: float, t_max: float) -> float:
    """1.0 inside [t_min, t_max], smoothly decays outside using a soft penalty."""
    if t_min <= tempo <= t_max:
        return 1.0
    margin = (t_max - t_min) * 0.3   # 30% of range as soft margin
    margin = max(margin, 10.0)
    dist = min(abs(tempo - t_min), abs(tempo - t_max))
    return math.exp(-0.5 * (dist / margin) ** 2)


# ─── Raga metadata (static musicological facts) ───────────────────────────────
# Each entry carries human-readable detail used by the analysis endpoint.

_RAGA_METADATA: dict[str, dict[str, Any]] = {
    "Shankarabharanam": {
        "system": "Carnatic", "melakarta": 29,
        "arohanam": "S R2 G3 M1 P D2 N3 Ṡ",
        "avarohanam": "Ṡ N3 D2 P M1 G3 R2 S",
        "western_equivalent": "Ionian (major scale)",
        "mood": ["serene", "devotional", "joyful"],
        "rasa": "Shanta",
    },
    "Kalyani": {
        "system": "Carnatic", "melakarta": 65,
        "arohanam": "S R2 G3 M2 P D2 N3 Ṡ",
        "avarohanam": "Ṡ N3 D2 P M2 G3 R2 S",
        "western_equivalent": "Lydian mode",
        "mood": ["bright", "expansive", "romantic"],
        "rasa": "Shringara",
    },
    "Charukesi": {
        "system": "Carnatic", "melakarta": 26,
        "arohanam": "S R2 G3 M1 P D1 N3 Ṡ",
        "avarohanam": "Ṡ N3 D1 P M1 G3 R2 S",
        "western_equivalent": "Harmonic major variant",
        "mood": ["pathos", "devotional", "melancholic"],
        "rasa": "Karuna",
    },
    "Bhairavi": {
        "system": "Carnatic", "melakarta": 20,
        "arohanam": "S R1 G2 M1 P D1 N2 Ṡ",
        "avarohanam": "Ṡ N2 D1 P M1 G2 R1 S",
        "western_equivalent": "Natural minor / Aeolian",
        "mood": ["sad", "devotional", "tender"],
        "rasa": "Karuna / Bhakti",
    },
    "Todi": {
        "system": "Carnatic", "melakarta": 45,
        "arohanam": "S R1 G2 M2 P D1 N3 Ṡ",
        "avarohanam": "Ṡ N3 D1 P M2 G2 R1 S",
        "western_equivalent": "Phrygian dominant / Neapolitan minor variant",
        "mood": ["melancholic", "profound", "devotional"],
        "rasa": "Karuna / Shanta",
    },
    "Mohanam": {
        "system": "Carnatic",
        "arohanam": "S R2 G3 P D2 Ṡ",
        "avarohanam": "Ṡ D2 P G3 R2 S",
        "western_equivalent": "Major pentatonic",
        "mood": ["bright", "folk", "light"],
        "rasa": "Shringara / Hasya",
    },
    "Hindolam": {
        "system": "Carnatic",
        "arohanam": "S G2 M1 D1 N2 Ṡ",
        "avarohanam": "Ṡ N2 D1 M1 G2 S",
        "western_equivalent": "Minor pentatonic",
        "mood": ["melancholic", "deep", "introspective"],
        "rasa": "Karuna / Shanta",
    },
    "Hamsadhwani": {
        "system": "Carnatic",
        "arohanam": "S R2 G3 P N3 Ṡ",
        "avarohanam": "Ṡ N3 P G3 R2 S",
        "western_equivalent": "Pentatonic major (no 4th/6th)",
        "mood": ["auspicious", "devotional", "light"],
        "rasa": "Bhakti / Shanta",
    },
    "Natabhairavi": {
        "system": "Carnatic", "melakarta": 20,
        "arohanam": "S R2 G2 M1 P D1 N2 Ṡ",
        "avarohanam": "Ṡ N2 D1 P M1 G2 R2 S",
        "western_equivalent": "Natural minor / Aeolian",
        "mood": ["devotional", "calm", "melancholic"],
        "rasa": "Shanta / Karuna",
    },
    "Kharaharapriya": {
        "system": "Carnatic", "melakarta": 22,
        "arohanam": "S R2 G2 M1 P D2 N2 Ṡ",
        "avarohanam": "Ṡ N2 D2 P M1 G2 R2 S",
        "western_equivalent": "Dorian mode",
        "mood": ["devotional", "soulful", "deep"],
        "rasa": "Bhakti / Karuna",
    },
    "Harikambhoji": {
        "system": "Carnatic", "melakarta": 28,
        "arohanam": "S R2 G3 M1 P D2 N2 Ṡ",
        "avarohanam": "Ṡ N2 D2 P M1 G3 R2 S",
        "western_equivalent": "Mixolydian mode",
        "mood": ["romantic", "light", "folk"],
        "rasa": "Shringara",
    },
    "Mayamalavagowla": {
        "system": "Carnatic", "melakarta": 15,
        "arohanam": "S R1 G3 M1 P D1 N3 Ṡ",
        "avarohanam": "Ṡ N3 D1 P M1 G3 R1 S",
        "western_equivalent": "Double harmonic major",
        "mood": ["devotional", "solemn", "classical"],
        "rasa": "Bhakti / Shanta",
    },
    "Purvi": {
        "system": "Carnatic", "melakarta": 51,
        "arohanam": "S R1 G3 M2 P D1 N3 Ṡ",
        "avarohanam": "Ṡ N3 D1 P M2 G3 R1 S",
        "western_equivalent": "Phrygian dominant #4",
        "mood": ["evening", "yearning", "serious"],
        "rasa": "Vipralambha Shringara",
    },
    "Durga": {
        "system": "Carnatic",
        "arohanam": "S R2 M1 P D2 Ṡ",
        "avarohanam": "Ṡ D2 P M1 R2 S",
        "western_equivalent": "Sus2 pentatonic",
        "mood": ["powerful", "devotional", "victorious"],
        "rasa": "Vira / Bhakti",
    },
    "Yaman": {
        "system": "Hindustani", "thaat": "Kalyan",
        "arohanam": "Ni Re Ga Ma(t) Pa Dha Ni Ṡ",
        "avarohanam": "Ṡ Ni Dha Pa Ma(t) Ga Re Sa",
        "western_equivalent": "Lydian mode",
        "mood": ["romantic", "evening", "peaceful"],
        "rasa": "Shringara / Shanta",
        "time_of_day": "Evening (first prahar of night)",
    },
    "Bhairav": {
        "system": "Hindustani", "thaat": "Bhairav",
        "arohanam": "Sa Re(k) Ga Ma Pa Dha(k) Ni Sa",
        "avarohanam": "Sa Ni Dha(k) Pa Ma Ga Re(k) Sa",
        "western_equivalent": "Double harmonic major",
        "mood": ["solemn", "morning", "devotional"],
        "rasa": "Shanta / Bhakti",
        "time_of_day": "Early morning",
    },
    "Darbari Kanada": {
        "system": "Hindustani", "thaat": "Asavari",
        "arohanam": "Sa Re Ga(k) Ma Pa Dha(k) Ni(k) Sa",
        "avarohanam": "Sa Ni(k) Dha(k) Pa Ma Ga(k) Re Sa",
        "western_equivalent": "Aeolian with lowered 3rd/6th/7th",
        "mood": ["serious", "grave", "late night"],
        "rasa": "Karuna / Shanta",
        "time_of_day": "Late night (second prahar)",
    },
    "Kafi": {
        "system": "Hindustani", "thaat": "Kafi",
        "arohanam": "Sa Re Ga(k) Ma Pa Dha Ni(k) Sa",
        "avarohanam": "Sa Ni(k) Dha Pa Ma Ga(k) Re Sa",
        "western_equivalent": "Dorian mode",
        "mood": ["romantic", "light", "spring"],
        "rasa": "Shringara",
        "time_of_day": "Midnight",
    },
    "Marwa": {
        "system": "Hindustani", "thaat": "Marwa",
        "arohanam": "Sa Re(k) Ga Ma(t) Dha Ni Sa",
        "avarohanam": "Sa Ni Dha Ma(t) Ga Re(k) Sa",
        "western_equivalent": "Lydian b2 (no Pa)",
        "mood": ["evening", "tense", "serious"],
        "rasa": "Vipralambha Shringara",
        "time_of_day": "Sunset (evening)",
    },
    "Kedar": {
        "system": "Hindustani", "thaat": "Kalyan",
        "arohanam": "Sa Ma Pa Ma(t) Pa Ni Sa",
        "avarohanam": "Sa Ni Dha Pa Ma Ga Re Sa",
        "western_equivalent": "Lydian with both 4ths",
        "mood": ["devotional", "serene", "night"],
        "rasa": "Bhakti / Shanta",
        "time_of_day": "First quarter of night",
    },
    "Desh": {
        "system": "Hindustani", "thaat": "Khamaj",
        "arohanam": "Sa Re Ga Ma Pa Dha Ni(k) Sa",
        "avarohanam": "Sa Ni(k) Dha Pa Ma Ga Re Sa",
        "western_equivalent": "Mixolydian",
        "mood": ["patriotic", "light", "folk"],
        "rasa": "Shringara / Vira",
        "time_of_day": "Night",
    },
    "Bhimpalasi": {
        "system": "Hindustani", "thaat": "Kafi",
        "arohanam": "Sa Ga(k) Ma Pa Ni(k) Sa",
        "avarohanam": "Sa Ni(k) Dha Pa Ma Ga(k) Re Sa",
        "western_equivalent": "Minor pentatonic (ascending) / Dorian (descending)",
        "mood": ["devotional", "afternoon", "tender"],
        "rasa": "Bhakti / Karuna",
        "time_of_day": "Afternoon (second prahar of day)",
    },
}


def get_raga_detail(raga_name: str) -> dict[str, Any]:
    """Return musicological metadata for a detected raga.  Returns {} if unknown."""
    return dict(_RAGA_METADATA.get(raga_name, {}))


# ─── Chord detection ──────────────────────────────────────────────────────────
# Note names for all 12 pitch classes (librosa chroma order)
_NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]

# Chord templates: 12-element binary vectors (root = index 0)
_CHORD_TEMPLATES: dict[str, list[float]] = {
    "maj":  [1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0],  # root, M3, P5
    "min":  [1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0],  # root, m3, P5
    "7":    [1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],  # dominant 7
    "maj7": [1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1],  # major 7
    "min7": [1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0],  # minor 7
    "dim":  [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0],  # diminished
    "sus4": [1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0],  # sus4
}

# Pre-normalised templates shifted for every root
_CHORD_MODELS: dict[str, np.ndarray] = {}
for _quality, _tmpl in _CHORD_TEMPLATES.items():
    for _root in range(12):
        _vec = np.roll(np.array(_tmpl, dtype=float), _root)
        norm = np.linalg.norm(_vec)
        _CHORD_MODELS[f"{_NOTE_NAMES[_root]}{_quality}"] = _vec / norm if norm > 0 else _vec


def detect_chords(y: np.ndarray, sr: int, hop_length: int = 4096) -> list[dict[str, Any]]:
    """
    Return a list of chord events [{chord, start_sec, end_sec, confidence}].
    Uses chroma short-time features and per-frame template matching.
    Results are deduplicated — consecutive identical chords are merged.
    """
    try:
        import librosa

        # Use STFT chroma at coarser hop for efficiency
        chroma = librosa.feature.chroma_stft(y=y, sr=sr, hop_length=hop_length)  # (12, T)
        times = librosa.frames_to_time(
            np.arange(chroma.shape[1]), sr=sr, hop_length=hop_length
        )

        chords: list[dict[str, Any]] = []
        prev_chord = None
        seg_start = float(times[0])
        seg_conf = 0.0
        n_frames = 0

        for i, frame_chroma in enumerate(chroma.T):
            norm = np.linalg.norm(frame_chroma)
            if norm < 1e-6:
                frame_unit = frame_chroma
            else:
                frame_unit = frame_chroma / norm

            best_name, best_sim = "", -1.0
            for chord_name, template in _CHORD_MODELS.items():
                sim = float(np.dot(frame_unit, template))
                if sim > best_sim:
                    best_sim = sim
                    best_name = chord_name

            t = float(times[i])
            if best_name != prev_chord:
                if prev_chord is not None:
                    chords.append({
                        "chord":      prev_chord,
                        "start_sec":  round(seg_start, 2),
                        "end_sec":    round(t, 2),
                        "confidence": round(seg_conf / max(n_frames, 1), 3),
                    })
                prev_chord = best_name
                seg_start  = t
                seg_conf   = best_sim
                n_frames   = 1
            else:
                seg_conf += best_sim
                n_frames += 1

        # Flush last segment
        if prev_chord is not None:
            chords.append({
                "chord":      prev_chord,
                "start_sec":  round(seg_start, 2),
                "end_sec":    round(float(times[-1]) + hop_length / sr, 2),
                "confidence": round(seg_conf / max(n_frames, 1), 3),
            })

        # Condense: keep only top-16 most confident unique chords appearing
        chord_freq: dict[str, float] = {}
        for c in chords:
            chord_freq[c["chord"]] = chord_freq.get(c["chord"], 0) + c["confidence"]
        top_chords = sorted(chord_freq.keys(), key=lambda k: -chord_freq[k])[:16]
        return [c for c in chords if c["chord"] in top_chords][:64]

    except Exception:
        return []


# ─── Swara mapping ────────────────────────────────────────────────────────────
# Maps the dominant chromatic pitch classes to Carnatic swara names.
# Assumes Sa (tonic) = the most prominent pitch class.

_SWARA_LABELS = ["Sa", "Ri1", "Ri2/Ga1", "Ga2", "Ga3", "Ma1", "Ma2", "Pa", "Dha1", "Dha2/Ni1", "Ni2", "Ni3"]


def extract_swara_distribution(y: np.ndarray, sr: int) -> dict[str, Any]:
    """
    Return the per-swara energy distribution relative to the tonic (most prominent pitch).
    Output: {tonic: "C", swaras: [{swara, note, energy_pct}], active_swaras: [...]}
    """
    try:
        chroma = _safe_chroma(y, sr)     # (12,)
        tonic_idx = int(np.argmax(chroma))
        tonic_note = _NOTE_NAMES[tonic_idx]
        total = float(chroma.sum()) or 1.0

        swaras = []
        for offset in range(12):
            idx     = (tonic_idx + offset) % 12
            label   = _SWARA_LABELS[offset]
            energy  = float(chroma[idx])
            swaras.append({
                "swara":      label,
                "note":       _NOTE_NAMES[idx],
                "energy_pct": round(energy / total * 100, 1),
            })

        # Active swaras = those with > 5% of total energy
        active = [s["swara"] for s in swaras if s["energy_pct"] > 5.0]

        return {"tonic": tonic_note, "swaras": swaras, "active_swaras": active}
    except Exception:
        return {"tonic": "?", "swaras": [], "active_swaras": []}


# ─── Mood / Rasa estimation ───────────────────────────────────────────────────
# Heuristic mood detection from audio features: spectral centroid, RMS energy,
# tempo, and top raga candidate.

_RAGA_RASA: dict[str, str] = {r: m.get("rasa", "") for r, m in _RAGA_METADATA.items()}

def estimate_mood(
    y: np.ndarray,
    sr: int,
    tempo_bpm: float,
    raga_name: str,
) -> dict[str, Any]:
    """Return mood and rasa estimates from signal features + raga metadata."""
    try:
        import librosa

        spectral_centroid = float(librosa.feature.spectral_centroid(y=y, sr=sr).mean())
        rms               = float(librosa.feature.rms(y=y).mean())
        zcr               = float(librosa.feature.zero_crossing_rate(y).mean())

        # Normalise features into rough descriptors
        brightness = "bright" if spectral_centroid > 2500 else "dark"
        energy     = "energetic" if rms > 0.05 else ("moderate" if rms > 0.01 else "calm")
        tempo_feel = "fast" if tempo_bpm > 120 else ("medium" if tempo_bpm > 70 else "slow")
        texture    = "percussive" if zcr > 0.1 else "melodic"

        # Build mood list from these heuristics
        moods: list[str] = [energy, brightness, texture, tempo_feel]

        # Prefer raga-derived rasa if available
        rasa = _RAGA_RASA.get(raga_name, "")
        if not rasa:
            # Generic fallback
            if energy == "calm" and brightness == "dark":
                rasa = "Karuna (melancholy)"
            elif energy == "energetic" and tempo_feel == "fast":
                rasa = "Vira (heroic)"
            elif energy == "moderate" and brightness == "bright":
                rasa = "Shringara (romantic)"
            else:
                rasa = "Shanta (peaceful)"

        return {
            "moods": moods,
            "rasa":  rasa,
            "spectral_centroid_hz": round(spectral_centroid, 1),
            "rms_energy": round(rms, 5),
            "tempo_feel": tempo_feel,
        }
    except Exception:
        return {"moods": [], "rasa": "", "spectral_centroid_hz": 0.0, "rms_energy": 0.0, "tempo_feel": ""}


# ─── Pitch contour ────────────────────────────────────────────────────────────

def extract_pitch_contour(
    f0: np.ndarray,
    sr: int,
    hop_length: int = 512,
    target_points: int = 400,
) -> list[dict[str, Any]]:
    """
    Down-sample an F0 trajectory to `target_points` for UI rendering.
    Returns [{time_sec, hz, note}] for each sampled frame where pitch is detected.
    """
    try:
        import librosa

        valid_mask = ~np.isnan(f0)
        n_frames   = len(f0)
        step       = max(1, n_frames // target_points)

        contour = []
        for i in range(0, n_frames, step):
            t  = librosa.frames_to_time(i, sr=sr, hop_length=hop_length)
            hz = float(f0[i]) if valid_mask[i] else None
            note = librosa.hz_to_note(hz) if hz and hz > 0 else None
            contour.append({
                "time_sec": round(float(t), 3),
                "hz":       round(hz, 2) if hz else None,
                "note":     note,
            })

        return contour
    except Exception:
        return []


# ── Instrument / vocal detection ──────────────────────────────────────────────

# Frequency-band energy ratios used as heuristic instrument detectors.
# Each tuple: (label, low_hz, high_hz, rms_threshold_relative)
_BAND_DETECTORS: list[tuple[str, float, float]] = [
    ("bass",          40.0,   250.0),
    ("mid_strings",   200.0,  2000.0),
    ("wind_brass",    400.0,  4000.0),
    ("high_strings",  1500.0, 6000.0),
    ("percussion",    40.0,   300.0),
    ("hi_freq",       5000.0, 16000.0),
]

# Minimum fraction of total RMS energy in a band to count as "present".
_BAND_THRESHOLD = 0.08


def _band_rms(y: np.ndarray, sr: int, low_hz: float, high_hz: float) -> float:
    """Return RMS energy of y band-passed between low_hz and high_hz."""
    try:
        from scipy.signal import butter, sosfilt

        nyq = sr / 2.0
        low  = max(low_hz  / nyq, 1e-6)
        high = min(high_hz / nyq, 1.0 - 1e-6)
        if low >= high:
            return 0.0
        sos = butter(4, [low, high], btype="band", output="sos")
        filtered = sosfilt(sos, y)
        return float(np.sqrt(np.mean(filtered ** 2)))
    except Exception:
        return 0.0


def detect_instruments_vocal(y: np.ndarray, sr: int) -> dict:
    """Heuristic instrument and vocal presence detection using spectral analysis.

    Returns
    -------
    dict with keys:
        instrument_hints : list[str]   — probable instruments present
        vocal_present    : bool        — True if vocal-range energy + harmonic patterns detected
        vocal_confidence : float       — 0-1
        details          : dict        — raw band RMS values for debugging
    """
    try:
        total_rms = float(np.sqrt(np.mean(y ** 2))) or 1e-6

        band_rms: dict[str, float] = {}
        for label, low, high in _BAND_DETECTORS:
            band_rms[label] = _band_rms(y, sr, low, high)

        # ── Vocal presence heuristic ─────────────────────────────────────────
        # Human voice: 100 Hz – 3.5 kHz, high ZCR relative to total energy,
        # and a notable harmonic-to-noise ratio.
        vocal_band_rms = _band_rms(y, sr, 150.0, 3500.0)
        zcr_mean = float(np.mean(librosa.feature.zero_crossing_rate(y)))
        harmonic = librosa.effects.harmonic(y, margin=3.0)
        percussive = librosa.effects.percussive(y, margin=3.0)
        harm_rms = float(np.sqrt(np.mean(harmonic ** 2))) or 1e-9
        perc_rms = float(np.sqrt(np.mean(percussive ** 2))) or 1e-9
        hnr = harm_rms / (perc_rms + 1e-9)  # harmonic-to-noise proxy

        # Vocals have high harmonic ratio + vocal band energy above threshold
        vocal_score = min(
            0.5 * min(hnr / 3.0, 1.0) + 0.5 * min((vocal_band_rms / total_rms) / 0.3, 1.0),
            1.0,
        )
        vocal_present = vocal_score > 0.35

        # ── Instrument heuristics ─────────────────────────────────────────────
        instrument_hints: list[str] = []

        # Percussion: transient density + strong sub-bass + high-perc energy
        transient_density = len(librosa.onset.onset_detect(y=y, sr=sr)) / (len(y) / sr + 1e-6)
        if transient_density > 1.5 or (band_rms["percussion"] / total_rms) > _BAND_THRESHOLD:
            instrument_hints.append("percussion / tabla")

        # Bass instruments
        if (band_rms["bass"] / total_rms) > _BAND_THRESHOLD * 1.5:
            instrument_hints.append("bass / tanpura")

        # Mid-range strings (veena, sitar, violin)
        if (band_rms["mid_strings"] / total_rms) > _BAND_THRESHOLD * 2:
            instrument_hints.append("strings / veena / sitar")

        # Wind / brass / flute
        if (band_rms["wind_brass"] / total_rms) > _BAND_THRESHOLD * 2.5:
            instrument_hints.append("wind / flute / brass")

        # High-frequency shimmer (cymbals, upper strings)
        if (band_rms["hi_freq"] / total_rms) > _BAND_THRESHOLD:
            instrument_hints.append("high-freq / cymbals")

        if vocal_present:
            instrument_hints.insert(0, "vocals")

        return {
            "instrument_hints": instrument_hints,
            "vocal_present":    vocal_present,
            "vocal_confidence": round(vocal_score, 3),
            "details": {
                k: round(v / total_rms, 4) for k, v in band_rms.items()
            },
        }
    except Exception:
        return {
            "instrument_hints": [],
            "vocal_present":    False,
            "vocal_confidence": 0.0,
            "details":          {},
        }

