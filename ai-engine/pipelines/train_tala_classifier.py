#!/usr/bin/env python3
"""Train a tala classifier from extracted features.

Usage:
    python train_tala_classifier.py --features features.npz --out-dir models/

Trains a Random Forest classifier on tala labels from extract_features.py.
Tala classification relies primarily on rhythmic features (tempo, ZCR, RMS
envelope) so the classifier complements the autocorrelation-based approach in
raga_tala_service.py rather than replacing it.

Output files:
    tala_classifier.pkl      — serialised sklearn Pipeline
    tala_label_encoder.pkl   — serialised LabelEncoder
    tala_classifier_report.txt
"""

from __future__ import annotations

import argparse
import pickle
import sys
from pathlib import Path

import numpy as np

# Feature vector indices for rhythm-prominent features
# In the 101-dim vector produced by extract_features.py:
#   0-79   MFCC mean+std (40 × 2)
#   80-91  chroma mean (12)
#   92-99  spectral/rms/zcr stats (8)
#   100    tempo BPM
_RHYTHM_INDICES = list(range(92, 101))  # zcr, rms, spectral stats + tempo


def _load_features(npz_path: Path) -> tuple[np.ndarray, np.ndarray]:
    data = np.load(npz_path, allow_pickle=True)
    X = data["X"].astype(np.float32)
    y_raw = data["y_tala"]
    mask = np.array([bool(label) for label in y_raw])
    if not mask.any():
        raise ValueError("No labelled tala samples found in the feature file.")
    return X[mask], y_raw[mask]


def train(features_path: Path, out_dir: Path) -> None:
    try:
        from sklearn.ensemble import RandomForestClassifier
        from sklearn.model_selection import StratifiedKFold, cross_val_score
        from sklearn.pipeline import Pipeline
        from sklearn.preprocessing import LabelEncoder, StandardScaler
        from sklearn.metrics import classification_report
    except ImportError:
        print("ERROR: scikit-learn is required. Install with: pip install scikit-learn", file=sys.stderr)
        sys.exit(1)

    print(f"Loading features from {features_path} …")
    X, y_raw = _load_features(features_path)

    le = LabelEncoder()
    y = le.fit_transform(y_raw)
    classes = le.classes_
    print(f"  {X.shape[0]} samples, {X.shape[1]} features, {len(classes)} tala classes")
    print(f"  Classes: {', '.join(classes)}")

    pipe = Pipeline([
        ("scaler", StandardScaler()),
        ("clf",    RandomForestClassifier(
            n_estimators=300,
            max_depth=8,
            min_samples_leaf=2,
            random_state=42,
            n_jobs=-1,
        )),
    ])

    n_splits = min(5, min(np.bincount(y)))
    if n_splits >= 2:
        cv = StratifiedKFold(n_splits=n_splits, shuffle=True, random_state=42)
        scores = cross_val_score(pipe, X, y, cv=cv, scoring="accuracy")
        print(f"\n  {n_splits}-fold CV accuracy: {scores.mean():.3f} ± {scores.std():.3f}")
    else:
        print("  WARNING: too few samples per class for cross-validation; training on full set.")

    print("\nFitting final model …")
    pipe.fit(X, y)

    y_pred = pipe.predict(X)
    report = classification_report(y, y_pred, target_names=classes, zero_division=0)
    print(report)

    out_dir.mkdir(parents=True, exist_ok=True)
    with (out_dir / "tala_classifier.pkl").open("wb") as fh:
        pickle.dump(pipe, fh)
    with (out_dir / "tala_label_encoder.pkl").open("wb") as fh:
        pickle.dump(le, fh)
    (out_dir / "tala_classifier_report.txt").write_text(report, encoding="utf-8")

    print(f"\nModel saved → {out_dir / 'tala_classifier.pkl'}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Train Gandharva tala classifier.")
    parser.add_argument("--features", required=True)
    parser.add_argument("--out-dir",  required=True)
    args = parser.parse_args()

    features_path = Path(args.features)
    if not features_path.exists():
        print(f"ERROR: features file not found: {features_path}", file=sys.stderr)
        return 1

    try:
        train(features_path, Path(args.out_dir))
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    sys.exit(main())
